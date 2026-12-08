import os, shutil, io

BUILD = r"C:\Users\JXGM\jinriyi-build"
SITE = r"C:\Users\JXGM\Desktop\今日宜"
APP = os.path.join(BUILD, "app")

for d in [
    os.path.join(APP, "src", "com", "guzheyu", "jinriyi"),
    os.path.join(APP, "res", "values"),
    os.path.join(APP, "assets"),
]:
    os.makedirs(d, exist_ok=True)

# ---------- 1. Java 源码 ----------
java = r'''package com.guzheyu.jinriyi;

import android.app.Activity;
import android.os.Build;
import android.os.Bundle;
import android.webkit.GeolocationPermissions;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;

/**
 * 今日宜 · 安卓壳
 *
 * 做法：站点的文件全部打包进 APK 的 assets/www 里，
 * 再把 https://app.local/* 的请求拦下来、映射到这些本地文件。
 *
 * 为什么不用 file:// 直接打开：
 *   1. file:// 是「不透明来源」，fetch 外部接口和 Service Worker 都不工作；
 *   2. 用 https 假域名 + 拦截器，页面看到的来源是 https://app.local，
 *      localStorage、fetch 天气接口都按正常网页处理。
 */
public class MainActivity extends Activity {

    private static final String HOST = "app.local";
    private WebView web;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);      // localStorage / sessionStorage 必须打开
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);       // 不需要 file:// 权限，全部走拦截器
        s.setSupportZoom(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);

        web.setWebViewClient(new LocalClient());
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onGeolocationPermissionsShowPrompt(String origin,
                                                           GeolocationPermissions.Callback cb) {
                cb.invoke(origin, true, false);    // 允许「用当前位置」拿定位
            }
        });
        setContentView(web);
        web.loadUrl("https://" + HOST + "/index.html");

        // Android 6 起定位要运行时授权，进 App 就问一次（拒绝也不影响别的功能）
        if (Build.VERSION.SDK_INT >= 23) {
            requestPermissions(new String[]{
                    android.Manifest.permission.ACCESS_COARSE_LOCATION,
                    android.Manifest.permission.ACCESS_FINE_LOCATION}, 1);
        }
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) {
            web.goBack();                  // 站内返回（比如知识卡回首页）
        } else {
            super.onBackPressed();
        }
    }

    private class LocalClient extends WebViewClient {

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            String host = request.getUrl().getHost();
            if (host == null || !host.equals(HOST)) {
                return null;               // 天气接口这类外部请求，照常走网络
            }
            String path = request.getUrl().getPath();
            if (path == null || path.isEmpty() || path.equals("/")) {
                path = "/index.html";
            }
            try {
                InputStream in = MainActivity.this.getAssets().open("www" + path);
                String mime = mimeOf(path);

                // HTML 里塞一句：App 默认浅色（和设计稿一致）。
                // 只在用户还没选过外观时生效，之后在设置里切换就不再被覆盖。
                if ("text/html".equals(mime)) {
                    String html = readAll(in);
                    in.close();
                    html = html.replace("<html lang=\"zh-CN\">",
                            "<html lang=\"zh-CN\"><script>try{if(!localStorage.getItem('jryi.theme'))"
                                    + "localStorage.setItem('jryi.theme','light')}catch(e){}</script>");
                    return new WebResourceResponse(mime, "utf-8",
                            new ByteArrayInputStream(html.getBytes("UTF-8")));
                }
                return new WebResourceResponse(mime, "utf-8", in);
            } catch (IOException e) {
                return null;               // 找不到就让 WebView 给 404
            }
        }

        private String readAll(InputStream in) throws IOException {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) {
                out.write(buf, 0, n);
            }
            return new String(out.toByteArray(), "UTF-8");
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            String host = request.getUrl().getHost();
            if (host != null && host.equals(HOST)) {
                return false;              // 站内页面自己处理
            }
            try {                          // 站外链接（知识卡的出处）交给系统浏览器
                startActivity(new android.content.Intent(
                        android.content.Intent.ACTION_VIEW, request.getUrl()));
            } catch (Exception ignored) {
            }
            return true;
        }
    }

    private static String mimeOf(String path) {
        String p = path.toLowerCase();
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "application/javascript";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".webmanifest")) return "application/manifest+json";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".ico")) return "image/x-icon";
        return "text/plain";
    }
}
'''
io.open(os.path.join(APP, "src", "com", "guzheyu", "jinriyi", "MainActivity.java"),
        "w", encoding="utf-8", newline="\n").write(java)

# ---------- 2. AndroidManifest ----------
manifest = '''<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="com.guzheyu.jinriyi"
    android:versionCode="2"
    android:versionName="1.1">

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />

    <application
        android:label="@string/app_name"
        android:icon="@mipmap/ic_launcher"
        android:allowBackup="true"
        android:supportsRtl="true"
        android:theme="@android:style/Theme.DeviceDefault.NoActionBar">

        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:screenOrientation="portrait"
            android:configChanges="orientation|screenSize|keyboardHidden">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
'''
io.open(os.path.join(APP, "AndroidManifest.xml"), "w", encoding="utf-8", newline="\n").write(manifest)

# ---------- 3. strings ----------
strings = '''<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">今日宜</string>
</resources>
'''
io.open(os.path.join(APP, "res", "values", "strings.xml"), "w", encoding="utf-8", newline="\n").write(strings)

# ---------- 4. 图标 ----------
from PIL import Image
src = os.path.join(SITE, "img", "icon-512.png")
icon = Image.open(src).convert("RGBA")
densities = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
for name, size in densities.items():
    d = os.path.join(APP, "res", "mipmap-" + name)
    os.makedirs(d, exist_ok=True)
    icon.resize((size, size), Image.LANCZOS).save(os.path.join(d, "ic_launcher.png"), "PNG")
print("图标:", list(densities))

# ---------- 5. 站点拷进 assets/www ----------
www = os.path.join(APP, "assets", "www")
if os.path.isdir(www):
    shutil.rmtree(www)
os.makedirs(www)
for item in ["index.html", "card.html", "checkin.html", "record.html", "profile.html",
             "settings.html", "manifest.webmanifest"]:
    shutil.copy2(os.path.join(SITE, item), os.path.join(www, item))
for d in ["css", "js", "data", "img"]:
    shutil.copytree(os.path.join(SITE, d), os.path.join(www, d))
print("assets/www 文件数:", sum(len(f) for _, _, f in os.walk(www)))
print("源文件就绪:", APP)
