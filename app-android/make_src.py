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
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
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
    private static final String APP_VERSION = "1.9";
    private WebView web;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // 明确不要「内容画到系统栏底下」：Android 11+ 用 setDecorFitsSystemWindows，
        // 更老的清除 LAYOUT_FULLSCREEN。这样系统自己把内容让到状态栏/手势条里面，
        // 比在 WebView 上手算 padding 可靠（不同机型、刘海屏、手势导航都不一样）。
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(true);
        } else {
            getWindow().getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        }

        // 状态栏 / 手势条的底色和图标颜色，跟着页面是浅色还是深色走
        applyBars(false);

        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#F6F7F5"));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);      // localStorage / sessionStorage 必须打开
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);       // 不需要 file:// 权限，全部走拦截器
        s.setSupportZoom(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);

        // 内容不要顶到状态栏下面，也不要被底部手势条压住。
        // 正常情况下上面那句 setDecorFitsSystemWindows(true) 已经让系统处理了，
        // 这里再兜一次底：万一某台机器仍然下发非零 insets，就补上对应的留白。
        web.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                int top = 0, bottom = 0;
                if (Build.VERSION.SDK_INT >= 30) {
                    android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars());
                    top = bars.top;
                    bottom = bars.bottom;
                } else {
                    top = insets.getSystemWindowInsetTop();
                    bottom = insets.getSystemWindowInsetBottom();
                }
                v.setPadding(0, top, 0, bottom);
                return insets;
            }
        });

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

    /**
     * 状态栏 / 手势条：底色取页面底色，图标反着来。
     * 浅色页面 → 米白底 + 深色图标；深色页面 → 墨绿底 + 白色图标。
     * （之前用系统默认的深色半透明栏 + 白图标，压在米白页面上又脏又挤。）
     */
    private void applyBars(boolean dark) {
        if (Build.VERSION.SDK_INT < 21) return;

        int barColor = Color.parseColor(dark ? "#101917" : "#F6F7F5");
        getWindow().setStatusBarColor(barColor);
        getWindow().setNavigationBarColor(barColor);

        int flags = 0;
        if (!dark) {
            if (Build.VERSION.SDK_INT >= 23) {
                flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;       // 深色图标
            }
            if (Build.VERSION.SDK_INT >= 26) {
                flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            }
        }
        getWindow().getDecorView().setSystemUiVisibility(flags);
    }

    private class LocalClient extends WebViewClient {

        @Override
        public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            // 页面渲染完再看一眼当前是浅色还是深色，把状态栏/手势条对齐
            view.evaluateJavascript(
                    "document.documentElement.getAttribute('data-theme')||''",
                    new android.webkit.ValueCallback<String>() {
                        @Override
                        public void onReceiveValue(String value) {
                            applyBars(value != null && value.contains("dark"));
                        }
                    });
        }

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
                    // 1) <html data-app="1.4">：页面靠这个知道自己在 App 里，并显示版本号
                    // 2) 没选过外观就设浅色（和设计稿一致），之后用户在设置里切就以他的为准
                    html = html.replace("<html lang=\"zh-CN\">",
                            "<html lang=\"zh-CN\" data-app=\"" + APP_VERSION + "\">"
                                    + "<script>try{if(!localStorage.getItem('jryi.theme'))"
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
    android:versionCode="10"
    android:versionName="1.9">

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
