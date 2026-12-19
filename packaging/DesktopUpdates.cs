using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

sealed class DesktopUpdates {
    const string Repo = "https://github.com/Egon-Z/GuangzhouMetro";
    const string Latest = "https://api.github.com/repos/Egon-Z/GuangzhouMetro/releases/latest";
    const string Asset = "GuangzhouMetro.exe";
    const int Limit = 32 * 1024 * 1024;
    readonly Form form;
    readonly CoreWebView2 core;
    readonly JavaScriptSerializer json = new JavaScriptSerializer();
    readonly HttpClient client = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false });
    string url, digest;
    Version target;
    bool busy;

    readonly Func<HotPage> getHot;
    public DesktopUpdates(Form window, CoreWebView2 browser, Func<HotPage> pages) {
        getHot = pages;
        form = window;
        core = browser;
        ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
        client.DefaultRequestHeaders.UserAgent.ParseAdd("GuangzhouMetro/3.3.1");
        client.Timeout = TimeSpan.FromSeconds(40);
        client.MaxResponseContentBufferSize = Limit;
        form.FormClosed += (s,e) => client.Dispose();
    }
    public class Release {
        public string tag_name { get; set; }
        public string body { get; set; }
        public bool draft { get; set; }
        public bool prerelease { get; set; }
        public Attachment[] assets { get; set; }
    }
    public class Attachment {
        public string name { get; set; }
        public string digest { get; set; }
    }
    async Task<byte[]> Get(string address) {
        Uri uri = new Uri(address);
        for (int i=0; i<5; i++) {
            if (uri.Scheme != "https" || !uri.IsDefaultPort ||
                (uri.Host != "github.com" && uri.Host != "api.github.com" &&
                 uri.Host != "release-assets.githubusercontent.com" && uri.Host != "objects.githubusercontent.com"))
                throw new InvalidDataException();
            using (var response = await client.GetAsync(uri)) {
                if ((int)response.StatusCode == 200) return await response.Content.ReadAsByteArrayAsync();
                if ((int)response.StatusCode < 300 || (int)response.StatusCode >= 400 || response.Headers.Location == null)
                    throw new IOException();
                uri = new Uri(uri, response.Headers.Location);
            }
        }
        throw new IOException();
    }
    void Reply(object data) {
        if (!form.IsDisposed) core.ExecuteScriptAsync("window.metroUpdateResult(" + json.Serialize(data) + ")");
    }
    async Task Check() {
        url = null;
        var info = json.Deserialize<Release>(System.Text.Encoding.UTF8.GetString(await Get(Latest)));
        if (info.draft || info.prerelease || !Regex.IsMatch(info.tag_name, @"\Av(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\z"))
            throw new InvalidDataException();
        target = new Version(info.tag_name.Substring(1) + ".0");
        var hot = getHot();
        if (hot != null && target <= new Version(hot.Current + ".0")) {
            Reply(new {tag=info.tag_name});
            return;
        }
        if (hot != null && Array.Exists(info.assets, a => a.name == hot.Asset)) {
            var bytes = await Get(Repo + "/releases/download/" + info.tag_name + "/" + hot.Asset);
            hot.Stage(bytes,info.tag_name);
            Reply(new {tag=info.tag_name,notes=info.body,hot=true});
            return;
        }
        if (target > Assembly.GetExecutingAssembly().GetName().Version) {
            var asset = Array.Find(info.assets, a => a.name == Asset);
            if (asset == null || !Regex.IsMatch(asset.digest ?? "", @"\Asha256:[a-f0-9]{64}\z")) {
                Reply(new {error="新版缺少 Windows 安装包或校验值，请稍后再试。"});
                return;
            }
            digest = asset.digest.Substring(7);
            url = Repo + "/releases/download/" + info.tag_name + "/" + Asset;
        }
        Reply(new {tag=info.tag_name, notes=info.body});
    }
    static string Hash(byte[] bytes) {
        using (var sha = SHA256.Create()) return BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-", "").ToLowerInvariant();
    }
    async Task Install() {
        if (url == null) throw new InvalidDataException();
        var bytes = await Get(url);
        if (Hash(bytes) != digest) throw new InvalidDataException();
        string current = Application.ExecutablePath;
        string stage = current + "." + Guid.NewGuid().ToString("N") + ".exe";
        string backup = stage + ".bak";
        try {
            using (var output = new FileStream(stage,FileMode.CreateNew,FileAccess.Write)) output.Write(bytes,0,bytes.Length);
            using (var file = new FileStream(stage,FileMode.Open,FileAccess.Read,FileShare.Read)) {
                if (Hash(File.ReadAllBytes(stage)) != digest || AssemblyName.GetAssemblyName(stage).Version != target)
                    throw new InvalidDataException();
                using (var probe = Process.Start(new ProcessStartInfo(stage,"--self-test") {UseShellExecute=false})) {
                    if (!await Task.Run(() => probe.WaitForExit(30000)) || probe.ExitCode != 0)
                        throw new InvalidDataException();
                }
            }
            if (form.IsDisposed) return;
            // 同目录重命名，运行中的旧 EXE 保留为备份。
            File.Move(current, backup);
            try {
                File.Move(stage,current);
                try {
                    if (Process.Start(new ProcessStartInfo(current) {UseShellExecute=false}) == null) throw new IOException();
                } catch { File.Move(current,stage); throw; }
            } catch { File.Move(backup,current); throw; }
            form.Close();
        } finally {
            try { File.Delete(stage); } catch (IOException) {}
        }
    }
    public async void Handle(string action) {
        if (action == "log" || action == "repo") {
            try { Process.Start(Repo + (action == "log" ? "/blob/main/CHANGELOG.md" : "")); }
            catch { Reply(new {error="无法打开浏览器。"}); }
            return;
        }
        if (busy) return;
        busy = true;
        try {
            if (action == "check") await Check();
            else if (action == "install") await Install();
        } catch (Exception) {
            bool install = action == "install";
            Reply(new {install=install, error=install ? "更新失败，请检查网络和目录写入权限，或从更新日志手动下载。" : "暂时无法检查更新，请联网后重试。"});
        } finally { busy = false; }
    }
}
