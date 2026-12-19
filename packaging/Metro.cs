using System;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("广州地铁打卡")]
[assembly: AssemblyCompany("Egon")]
[assembly: AssemblyProduct("广州地铁打卡")]
[assembly: AssemblyVersion("3.3.1.0")]

static class Launcher {
    public static readonly string Home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Egon", "GuangzhouMetro");
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode)] static extern IntPtr LoadLibrary(string path);
    public static byte[] Bytes(string name) {
        using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
        using (var copy = new MemoryStream()) { stream.CopyTo(copy); return copy.ToArray(); }
    }
    [STAThread] static int Main(string[] args) {
        bool test = args.Length == 1 && args[0] == "--self-test";
        try {
            SetProcessDPIAware();
            Application.EnableVisualStyles();
            var dir = Directory.CreateDirectory(Path.Combine(Home,"runtime","1.0.2903.40")).FullName;
            var path = Path.Combine(dir,"WebView2Loader.dll");
            var loader = Bytes("WebView2Loader.dll");
            if (!File.Exists(path) || !System.Linq.Enumerable.SequenceEqual(File.ReadAllBytes(path),loader))
                File.WriteAllBytes(path,loader);
            if (LoadLibrary(path) == IntPtr.Zero) throw new Exception("无法载入 WebView2Loader");
            AppDomain.CurrentDomain.AssemblyResolve += delegate(object sender, ResolveEventArgs e) {
                string n = new AssemblyName(e.Name).Name;
                if (n == "Microsoft.Web.WebView2.Core" || n == "Microsoft.Web.WebView2.WinForms")
                    return Assembly.Load(Bytes(n+".dll"));
                return null;
            };
            return Run(test);
        } catch (Exception e) {
            if (!test) MessageBox.Show(e.Message, "广州地铁打卡");
            return 1;
        }
    }
    static int Run(bool test) {
        var f = new MapWindow(test);
        Application.Run(f);
        return f.Result;
    }
}
class MapWindow : Form {
    const string Url = "https://metro.egon.invalid/";
    readonly WebView2 web = new WebView2();
    readonly bool testing;
    public int Result;
    HotPage hot;
    byte[] active, showing;
    string waiting;
    readonly Timer watchdog = new Timer {Interval = 15000};

    void Trial(byte[] page, string version) {
        waiting = version;
        showing = page;
        watchdog.Start();
    }
    void Rollback() {
        watchdog.Stop();
        waiting = null;
        showing = hot.Staged ? active : null;
        active = showing;
        hot.Rollback(active);
        web.CoreWebView2.Reload();
        MessageBox.Show("更新加载失败，已恢复原版",Text);
    }
    void HandleUpdate(DesktopUpdates updates, string action) {
        if (waiting != null) {
            if (action == "ready:" + waiting) {
                watchdog.Stop();
                try {
                    hot.Commit();
                    active = showing;
                    waiting = null;
                } catch (Exception) { Rollback(); }
            }
            return;
        }
        if (action == "apply" && hot != null && hot.Staged) {
            Trial(hot.Page,hot.Expected);
            web.CoreWebView2.Reload();
        } else if (action != null && !action.StartsWith("ready:")) updates.Handle(action);
    }
    public MapWindow(bool test) {
        testing = test;
        Text = "广州地铁打卡";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        Size = new Size(1180,820);
        MinimumSize = new Size(400,480);
        if (test) { ShowInTaskbar = false; Opacity = 0; Result = 2; }
        web.Dock = DockStyle.Fill;
        Controls.Add(web);
        Shown += Start;
    }
    async void Start(object sender, EventArgs args) {
        try {
            var env = await CoreWebView2Environment.CreateAsync(null, testing ? Path.Combine(Path.GetTempPath(), "EgonMetroTest") : Path.Combine(Launcher.Home, "Profile"));
            await web.EnsureCoreWebView2Async(env);
            var core = web.CoreWebView2;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.NewWindowRequested += (s,e) => e.Handled = true;
            core.NavigationStarting += (s,e) => e.Cancel = !e.Uri.StartsWith(Url, StringComparison.Ordinal);
            core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += (s,e) => {
                if (e.Request.Uri.Split('#')[0] == Url)
                    e.Response = env.CreateWebResourceResponse(showing == null ? Assembly.GetExecutingAssembly().GetManifestResourceStream("map.html") : new MemoryStream(showing,false),200,"OK","Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store");
                else if (e.Request.Uri.StartsWith("https:") || e.Request.Uri.StartsWith("http:"))
                    e.Response = env.CreateWebResourceResponse(null,404,"Not Found","");
            };
            if (testing) core.NavigationCompleted += async (s,e) => {
                for (int i=0; i<60; i++) {
                    string ok = await core.ExecuteScriptAsync("document.querySelectorAll('.station-group').length>300 && Number(document.querySelector('#home-total').textContent)>300 && !!window.localStorage && !!window.metroUpdateResult && !!window.MetroUpdates");
                    if (ok == "true") {
                        await core.ExecuteScriptAsync(@"if (!window.albumCheck) {
                            window.albumCheck = 'pending';
                            (async () => {
                                const canvas = document.createElement('canvas');
                                const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/png'));
                                const photo = await compressPhoto(blob);
                                const [key] = await albums('add', [[photo]]);
                                const [saved] = await albums('get', [key]);
                                await albums('delete', [key]);
                                window.albumCheck = validAlbum(saved) && saved[0] === photo ? 'ok' : 'error';
                            })().catch(e => window.albumCheck = e.name + ':' + e.message);
                        }");
                        if (await core.ExecuteScriptAsync("window.albumCheck === 'ok'") == "true") { Result = 0; break; }
                    }
                    await System.Threading.Tasks.Task.Delay(150);
                }
                if (Result != 0) File.WriteAllText(Path.Combine(Launcher.Home, "self-test.log"),
                    await core.ExecuteScriptAsync("JSON.stringify([window.albumCheck,typeof compressPhoto,document.querySelectorAll('.station-group').length,typeof window.metroUpdateResult])"));
                Close();
            };
            await core.AddScriptToExecuteOnDocumentCreatedAsync(
                "window.MetroUpdates={send:action=>window.chrome.webview.postMessage(action)};" +
                (testing ? "window.metroSelfTest=true;" : ""));
            if (!testing) {
                hot = new HotPage(Launcher.Home,Assembly.GetExecutingAssembly().GetName().Version.ToString(3),
                    System.Text.Encoding.ASCII.GetString(Launcher.Bytes("hot-public.txt")), "3.3.0");
                active = hot.Page;
                watchdog.Tick += (s,e) => Rollback();
                FormClosed += (s,e) => watchdog.Dispose();
                if (active != null) Trial(active,hot.Current);
                var updates = new DesktopUpdates(this, core, () => hot);
                core.WebMessageReceived += (s,e) => {
                    if (e.Source.Split('#')[0] == Url) HandleUpdate(updates,e.TryGetWebMessageAsString());
                };
            }
            core.Navigate(Url);
        } catch (Exception ex) {
            Result = 3;
            if (!testing) MessageBox.Show("请确认已安装 Microsoft Edge WebView2 Runtime。\n" + ex.Message, Text);
            Close();
        }
    }
}
