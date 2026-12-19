package com.egon.guangzhoumetro;

import android.app.Activity;
import android.content.*;
import android.content.pm.*;
import android.database.Cursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.Settings;
import android.webkit.*;
import android.widget.Toast;
import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import javax.net.ssl.HttpsURLConnection;
import org.json.*;

public final class Updates {
    private static final String REPO = "https://github.com/Egon-Z/GuangzhouMetro";
    private static final String LATEST = "https://api.github.com/repos/Egon-Z/GuangzhouMetro/releases/latest";
    private static final String ASSET = "GuangzhouMetro.apk";
    private static final String MIME = "application/vnd.android.package-archive";
    private static final Uri APK = Uri.parse("content://com.egon.guangzhoumetro.update/update.apk");
    private final MainActivity activity;
    private HotPage hot;
    private String embedded, active, waiting;
    private final Runnable rollback = () -> rollbackPage();

    void start() {
        try {
            embedded = activity.asset("map.html");
            String shell = activity.getPackageManager().getPackageInfo(activity.getPackageName(),0).versionName;
            hot = new HotPage(activity.getFilesDir(),shell,activity.asset("hot-public.txt"),"3.3.0");
            active = hot.page;
        } catch (Exception ignored) { hot = null; }
        if (active != null) trial(active,hot.current);
        else if (embedded != null) activity.load(embedded);
    }
    private void trial(String page, String version) {
        waiting = version;
        web.postDelayed(rollback,15000);
        activity.load(page);
    }
    private void rollbackPage() {
        if (waiting == null || activity.isDestroyed() || activity.isFinishing()) return;
        web.removeCallbacks(rollback);
        waiting = null;
        if (!hot.staged()) active = null;
        hot.rollback(active);
        Toast.makeText(activity,"更新加载失败，已恢复原版",Toast.LENGTH_LONG).show();
        activity.load(active != null ? active : embedded);
    }
    private void ready(String version) {
        if (!version.equals(waiting)) return;
        web.removeCallbacks(rollback);
        try {
            hot.commit();
            active = hot.page;
            waiting = null;
        } catch (IOException e) { rollbackPage(); }
    }
    private final WebView web;
    private boolean busy;
    private String tag, digest;

    Updates(MainActivity activity, WebView web) { this.activity = activity; this.web = web; }

    // 只授予系统安装器读取这一份 APK 的临时权限。
    public static final class ApkProvider extends ContentProvider {
        @Override public boolean onCreate() { return true; }
        @Override public String getType(Uri uri) { return APK.equals(uri) ? MIME : null; }
        @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
            if (!APK.equals(uri) || !"r".equals(mode)) throw new FileNotFoundException();
            return ParcelFileDescriptor.open(new File(getContext().getCacheDir(), ASSET), ParcelFileDescriptor.MODE_READ_ONLY);
        }
        @Override public Cursor query(Uri u,String[] p,String s,String[] a,String o) { return null; }
        @Override public Uri insert(Uri u,ContentValues v) { throw new UnsupportedOperationException(); }
        @Override public int delete(Uri u,String s,String[] a) { throw new UnsupportedOperationException(); }
        @Override public int update(Uri u,ContentValues v,String s,String[] a) { throw new UnsupportedOperationException(); }
    }

    private void reply(String key,String value,String notes,boolean install) {
        activity.runOnUiThread(() -> {
            busy = false;
            if (activity.isFinishing() || activity.isDestroyed()) return;
            if (install) Toast.makeText(activity,value,Toast.LENGTH_LONG).show();
            web.evaluateJavascript("window.metroUpdateResult({" + key + ":" + JSONObject.quote(value)
                + ",hot:" + ("tag".equals(key) && hot != null && hot.staged()) + ",notes:" + JSONObject.quote(notes) + "})",null);
        });
    }
    private void fail(boolean install) {
        reply("error", install ? "更新未完成，请检查网络、安装权限或从更新日志手动下载。" : "暂时无法检查更新，请联网后重试。","",install);
    }
    private void fetch(String address,OutputStream out,int limit) throws Exception {
        URL url = new URL(address);
        for (int i=0;i<5;i++) {
            String host = url.getHost();
            if (!"https".equals(url.getProtocol()) || (url.getPort()!=-1 && url.getPort()!=443) ||
                !("github.com".equals(host) || "api.github.com".equals(host) ||
                "release-assets.githubusercontent.com".equals(host) || "objects.githubusercontent.com".equals(host)))
                throw new IOException();
            HttpsURLConnection c = (HttpsURLConnection)url.openConnection();
            try {
                c.setRequestProperty("User-Agent","GuangzhouMetro/3.3.1");
                c.setInstanceFollowRedirects(false);
                c.setConnectTimeout(12000);
                c.setReadTimeout(20000);
                int code = c.getResponseCode();
                if (code >= 300 && code < 400) {
                    url = new URL(url,c.getHeaderField("Location"));
                    continue;
                }
                if (code != 200) throw new IOException();
                try (InputStream in = c.getInputStream()) {
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n=in.read(buf))!=-1) {
                        limit -= n;
                        if (limit < 0) throw new IOException();
                        out.write(buf,0,n);
                    }
                }
                return;
            } finally { c.disconnect(); }
        }
        throw new IOException();
    }

    private void check() throws Exception {
        digest = null;
        ByteArrayOutputStream data = new ByteArrayOutputStream();
        fetch(LATEST,data,1024*1024);
        JSONObject release = new JSONObject(new String(data.toByteArray(),StandardCharsets.UTF_8));
        tag = release.getString("tag_name");
        if (release.getBoolean("draft") || release.getBoolean("prerelease") ||
            !tag.matches("v(0|[1-9][0-9]{0,4})(\\.(0|[1-9][0-9]{0,4})){2}")) throw new IOException();
        if (hot != null) {
            if (!HotPage.newer(tag,hot.current)) {
                reply("tag",tag,"",false);
                return;
            }
            JSONArray files = release.getJSONArray("assets");
            for (int j=0;j<files.length();j++) {
                if (!hot.asset.equals(files.getJSONObject(j).getString("name"))) continue;
                ByteArrayOutputStream content = new ByteArrayOutputStream();
                fetch(REPO + "/releases/download/" + tag + "/" + hot.asset,content,HotPage.LIMIT);
                hot.stage(content.toByteArray(),tag);
                reply("tag",tag,release.optString("body",""),false);
                return;
            }
        }
        String[] version = tag.substring(1).split("\\.");
        String[] local = activity.getPackageManager().getPackageInfo(activity.getPackageName(),0).versionName.split("\\.");
        for (int i=0;i<3;i++) {
            int diff = Integer.parseInt(version[i])-Integer.parseInt(local[i]);
            if (diff < 0) break;
            if (diff == 0) continue;
            JSONArray assets = release.getJSONArray("assets");
            for (int j=0;j<assets.length();j++) {
                JSONObject item = assets.getJSONObject(j);
                String hash = item.optString("digest","");
                if (ASSET.equals(item.getString("name")) && hash.matches("sha256:[a-f0-9]{64}")) digest = hash.substring(7);
            }
            if (digest == null) {
                reply("error","新版缺少 Android 安装包或校验值，请稍后再试。","",false);
                return;
            }
            break;
        }
        reply("tag",tag,release.optString("body",""),false);
    }

    private void download() throws Exception {
        if (digest == null) throw new IOException();
        File tmp = File.createTempFile("metro-", ".apk",activity.getCacheDir());
        try {
            MessageDigest sha = MessageDigest.getInstance("SHA-256");
            try (OutputStream out = new java.security.DigestOutputStream(new FileOutputStream(tmp),sha)) {
                fetch(REPO + "/releases/download/" + tag + "/" + ASSET,out,32*1024*1024);
            }
            StringBuilder hex = new StringBuilder();
            for (byte b:sha.digest()) hex.append(String.format(java.util.Locale.ROOT,"%02x",b&255));
            if (!digest.equals(hex.toString())) throw new IOException();
            PackageManager pm = activity.getPackageManager();
            PackageInfo local = pm.getPackageInfo(activity.getPackageName(),PackageManager.GET_SIGNATURES);
            PackageInfo next = pm.getPackageArchiveInfo(tmp.getPath(),PackageManager.GET_SIGNATURES);
            if (next == null || !local.packageName.equals(next.packageName) || !tag.equals("v"+next.versionName) ||
                next.versionCode <= local.versionCode || next.signatures == null || next.signatures.length == 0 ||
                !Arrays.equals(local.signatures,next.signatures)) throw new IOException();
            if (!tmp.renameTo(new File(activity.getCacheDir(),ASSET))) throw new IOException();
        } finally { tmp.delete(); }
        activity.runOnUiThread(() -> {
            if (activity.isFinishing() || activity.isDestroyed()) return;
            try {
                if (!activity.getPackageManager().canRequestPackageInstalls()) {
                    activity.startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:"+activity.getPackageName())),3);
                } else permissionResult();
            } catch (RuntimeException e) { fail(true); }
        });
    }
    void permissionResult() {
        if (!busy || digest == null || !activity.getPackageManager().canRequestPackageInstalls()) { fail(true); return; }
        try {
            activity.startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(APK,MIME)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
            reply("message","请在系统安装界面确认更新。","",false);
        } catch (RuntimeException e) { fail(true); }
    }
    @JavascriptInterface public void send(String action) {
        activity.runOnUiThread(() -> {
            if (activity.isFinishing() || activity.isDestroyed()) return;
            if ("repo".equals(action) || "log".equals(action)) {
                try { activity.startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(REPO+("log".equals(action)?"/blob/main/CHANGELOG.md":"")))); }
                catch (RuntimeException e) { Toast.makeText(activity,"无法打开浏览器",Toast.LENGTH_SHORT).show(); }
                return;
            }
            if (action != null && action.startsWith("ready:")) {
                ready(action.substring(6));
                return;
            }
            if (waiting != null || busy) return;
            if ("apply".equals(action)) {
                if (hot != null && hot.staged()) trial(hot.page,hot.version());
                else fail(true);
                return;
            }
            if (!("install".equals(action) || "check".equals(action))) return;
            busy = true;
            boolean install = "install".equals(action);
            new Thread(() -> {
                try { if (install) download(); else check(); }
                catch (Exception e) { fail(install); }
            }).start();
        });
    }
}
