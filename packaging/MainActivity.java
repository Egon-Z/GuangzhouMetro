package com.egon.guangzhoumetro;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.*;
import java.nio.charset.StandardCharsets;

public final class MainActivity extends Activity {
    private static final String HOME = "https://appassets.androidplatform.net/";
    private WebView web;
    private ValueCallback<Uri[]> chooser;
    private String backup;
    private Updates updates;
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout frame = new FrameLayout(this);
        web = new WebView(this);
        frame.setBackgroundColor(0xff172738);
        frame.addView(web, new FrameLayout.LayoutParams(-1, -1));
        frame.setOnApplyWindowInsetsListener((v, insets) -> {
            if (android.os.Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() |
                    WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(bars.left,bars.top,bars.right,bars.bottom);
            }
            return insets;
        });
        setContentView(frame);
        WebSettings prefs = web.getSettings();
        prefs.setJavaScriptEnabled(true);
        prefs.setDomStorageEnabled(true);
        prefs.setAllowFileAccess(false);
        prefs.setAllowContentAccess(false);
        prefs.setBlockNetworkLoads(true);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest req) {
                return !req.getUrl().toString().startsWith(HOME);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (chooser != null) chooser.onReceiveValue(null);
                chooser = cb;
                Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"application/json","text/plain","application/octet-stream"});
                for (String accept : p.getAcceptTypes()) {
                    if (accept.startsWith("image/")) {
                        pick.removeExtra(Intent.EXTRA_MIME_TYPES);
                        pick.setType("image/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE,
                            p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                        break;
                    }
                }
                try { startActivityForResult(pick, 1); }
                catch (RuntimeException e) { chooser.onReceiveValue(null); chooser = null; }
                return true;
            }
        });
        updates = new Updates(this, web);
        web.addJavascriptInterface(updates, "MetroUpdates");
        web.addJavascriptInterface(new Exporter(), "MetroBackup");
        updates.start();
    }
    String asset(String name) throws IOException {
        try (BufferedReader in = new BufferedReader(new InputStreamReader(getAssets().open(name),StandardCharsets.UTF_8))) {
            StringBuilder page = new StringBuilder();
            String line;
            while ((line = in.readLine()) != null) page.append(line).append('\n');
            return page.toString();
        }
    }
    void load(String page) {
        web.loadDataWithBaseURL(HOME, page, "text/html", "UTF-8", HOME);
    }
    private void report(String text) { Toast.makeText(this,text,Toast.LENGTH_LONG).show(); }
    public final class Exporter {
        @JavascriptInterface public void save(String json) {
            runOnUiThread(() -> {
                if (backup != null || isFinishing()) return;
                backup = json;
                Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("application/json").putExtra(Intent.EXTRA_TITLE,"广州地铁打卡备份.json");
                try { startActivityForResult(save,2); }
                catch (RuntimeException e) { backup=null; report("无法打开文件选择器"); }
            });
        }
    }
    @Override protected void onActivityResult(int code,int result,Intent data) {
        super.onActivityResult(code,result,data);
        if (code == 3) updates.permissionResult();
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (uri != null && !"content".equals(uri.getScheme())) uri = null;
        if (code == 1 && chooser != null) {
            java.util.ArrayList<Uri> files = new java.util.ArrayList<>();
            if (result == RESULT_OK && data != null && data.getClipData() != null) {
                android.content.ClipData clip = data.getClipData();
                for (int i=0; i<clip.getItemCount() && i<4; i++) {
                    Uri item = clip.getItemAt(i).getUri();
                    if (item != null && "content".equals(item.getScheme())) files.add(item);
                }
            } else if (uri != null) files.add(uri);
            chooser.onReceiveValue(files.isEmpty() ? null : files.toArray(new Uri[0]));
            chooser = null;
        }
        if (code == 2 && backup != null) {
            if (uri != null) try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                out.write(backup.getBytes(StandardCharsets.UTF_8));
                out.flush();
                report("备份已保存");
            } catch (Exception e) { report("备份保存失败，请重试"); }
            backup = null;
        }
    }
    @Override public void onBackPressed() {
        web.evaluateJavascript("(function(){const d=document.querySelector('#photo-viewer[open]')||document.querySelector('dialog[open]');if(d){d.close();return true}if(document.querySelector('#map-stage.expanded')){document.getElementById('fullscreen').click();return true}if(location.hash&&location.hash!=='#home'){history.back();return true}return false})()",
            handled -> { if (!"true".equals(handled)) finish(); });
    }
    @Override protected void onDestroy() {
        if (chooser != null) chooser.onReceiveValue(null);
        web.destroy();
        super.onDestroy();
    }
}
