package com.fusheng.yiji;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.util.Log;
import android.view.View;
import android.view.WindowManager;
import android.database.Cursor;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.HashMap;
import java.util.Map;

public class MainActivity extends Activity {

    private static final String TAG = "FSYJ";
    private static final String HOST = "app.local";
    private static final String BASE = "https://" + HOST + "/";

    private static final int REQ_SAVE = 1101;
    private static final int REQ_OPEN = 1102;
    private static final int REQ_IMAGE = 1103;
    private static final int REQ_PERM = 1104;

    private WebView web;
    private LocationHelper locHelper;

    private OutputStream outStream;
    private InputStream inStream;
    private File pendingPick;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        int paper = Color.parseColor("#F5F1E7");
        getWindow().setStatusBarColor(paper);
        getWindow().setNavigationBarColor(paper);

        web = new WebView(this);
        web.setBackgroundColor(paper);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);

        int flags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        if (Build.VERSION.SDK_INT >= 26) {
            flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        }
        web.setSystemUiVisibility(flags);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setLoadWithOverviewMode(false);
        s.setUseWideViewPort(false);
        if (Build.VERSION.SDK_INT >= 29 && Build.VERSION.SDK_INT <= 32) {
            try {
                s.setForceDark(WebSettings.FORCE_DARK_OFF);
            } catch (Throwable ignored) {
            }
        }

        web.addJavascriptInterface(new Bridge(), "Android");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if (u == null || !HOST.equals(u.getHost())) {
                    return null;
                }
                String path = u.getPath();
                if (path == null || path.isEmpty() || "/".equals(path)) {
                    path = "/index.html";
                }
                if (path.contains("..")) {
                    return textResponse(403, "forbidden");
                }
                String asset = "web" + path;
                try {
                    InputStream is = getAssets().open(asset);
                    String mime = mimeOf(asset);
                    Map<String, String> h = new HashMap<>();
                    h.put("Cache-Control", "no-store");
                    h.put("X-Content-Type-Options", "nosniff");
                    return new WebResourceResponse(mime, isText(mime) ? "utf-8" : null, 200, "OK", h, is);
                } catch (IOException e) {
                    return textResponse(404, "not found: " + asset);
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if (u != null && HOST.equals(u.getHost())) {
                    return false;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, u));
                } catch (Throwable ignored) {
                }
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                Log.d(TAG, "page finished " + url);
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage m) {
                Log.d(TAG, "js: " + m.message() + " @" + m.lineNumber());
                return true;
            }

            @Override
            public void onGeolocationPermissionsShowPrompt(String origin,
                                                           android.webkit.GeolocationPermissions.Callback callback) {
                callback.invoke(origin, false, false);
            }

            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                request.deny();
            }
        });

        setContentView(web);
        web.loadUrl(BASE + "index.html");
    }

    private WebResourceResponse textResponse(int code, String body) {
        Map<String, String> h = new HashMap<>();
        h.put("Cache-Control", "no-store");
        return new WebResourceResponse("text/plain", "utf-8", code, "x", h,
                new ByteArrayInputStream(body.getBytes()));
    }

    private static boolean isText(String mime) {
        return mime.startsWith("text/") || mime.contains("json") || mime.contains("javascript")
                || mime.contains("xml") || mime.contains("svg");
    }

    private static String mimeOf(String path) {
        String p = path.toLowerCase();
        if (p.endsWith(".html") || p.endsWith(".htm")) return "text/html";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "application/javascript";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".webp")) return "image/webp";
        if (p.endsWith(".gif")) return "image/gif";
        if (p.endsWith(".woff2")) return "font/woff2";
        if (p.endsWith(".ttf")) return "font/ttf";
        if (p.endsWith(".txt")) return "text/plain";
        return "application/octet-stream";
    }

    // ---------------- JS bridge plumbing ----------------

    private void js(final String code) {
        if (web == null) return;
        web.post(new Runnable() {
            @Override
            public void run() {
                try {
                    web.evaluateJavascript(code, null);
                } catch (Throwable t) {
                    Log.w(TAG, "js eval failed", t);
                }
            }
        });
    }

    private static String q(String s) {
        return JSONObject.quote(s == null ? "" : s);
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript(
                "(function(){try{return (window.__onBack&&window.__onBack())?1:0}catch(e){return 0}})()",
                new android.webkit.ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if (!"1".equals(value)) {
                            finish();
                        }
                    }
                });
    }

    // ---------------- location ----------------

    private boolean hasLocationPermission() {
        return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private void requestLocationPermission() {
        requestPermissions(new String[]{
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION}, REQ_PERM);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        super.onRequestPermissionsResult(code, perms, results);
        if (code == REQ_PERM) {
            boolean granted = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
            js("window.__onPermission(" + granted + ")");
        }
    }

    private void locate() {
        if (!hasLocationPermission()) {
            js("window.__onLocation({ok:false,error:'no-permission'})");
            return;
        }
        locHelper = new LocationHelper(this);
        locHelper.request(new LocationHelper.Callback() {
            @Override
            public void onSuccess(double lat, double lng, float acc, String provider, boolean cached) {
                js("window.__onLocation({ok:true,lat:" + lat + ",lng:" + lng
                        + ",acc:" + acc + ",provider:" + q(provider) + ",cached:" + cached + "})");
            }

            @Override
            public void onError(String reason) {
                js("window.__onLocation({ok:false,error:" + q(reason) + "})");
            }
        });
    }

    // ---------------- file save (chunked) ----------------

    private void saveBegin(String name) {
        String safe = name == null || name.trim().isEmpty() ? "fusheng-yiji.zip" : name.trim();
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("application/zip");
        i.putExtra(Intent.EXTRA_TITLE, safe);
        try {
            startActivityForResult(i, REQ_SAVE);
        } catch (Throwable t) {
            js("window.__onSaveReady(false," + q("无法打开保存对话框") + ")");
        }
    }

    private void saveChunk(String b64) {
        if (outStream == null) return;
        try {
            byte[] data = Base64.decode(b64, Base64.NO_WRAP);
            outStream.write(data);
        } catch (Throwable t) {
            Log.w(TAG, "write chunk failed", t);
        }
    }

    private void saveEnd() {
        boolean ok = true;
        String err = "";
        try {
            if (outStream != null) {
                outStream.flush();
                outStream.close();
            }
        } catch (Throwable t) {
            ok = false;
            err = String.valueOf(t.getMessage());
        }
        outStream = null;
        js("window.__onSaveDone(" + ok + "," + q(err) + ")");
    }

    // ---------------- file read (chunked) ----------------

    private void openBegin() {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("*/*");
        try {
            startActivityForResult(i, REQ_OPEN);
        } catch (Throwable t) {
            js("window.__onOpenReady(false," + q("无法打开文件选择器") + ")");
        }
    }

    private String readChunk(int len) {
        if (inStream == null) return "";
        if (len <= 0 || len > 4 * 1024 * 1024) len = 512 * 1024;
        try {
            byte[] buf = new byte[len];
            int n = 0;
            while (n < len) {
                int r = inStream.read(buf, n, len - n);
                if (r < 0) break;
                n += r;
            }
            if (n <= 0) return "";
            return Base64.encodeToString(buf, 0, n, Base64.NO_WRAP);
        } catch (Throwable t) {
            Log.w(TAG, "read chunk failed", t);
            return "";
        }
    }

    private void openEnd() {
        try {
            if (inStream != null) inStream.close();
        } catch (Throwable ignored) {
        }
        inStream = null;
        if (pendingPick != null) {
            try {
                pendingPick.delete();
            } catch (Throwable ignored) {
            }
            pendingPick = null;
        }
    }

    // ---------------- image picker ----------------

    private void pickImage() {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("image/*");
        try {
            startActivityForResult(i, REQ_IMAGE);
        } catch (Throwable t) {
            js("window.__onImagePicked(false," + q("") + "," + q("") + "," + q("无法打开相册") + ")");
        }
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);

        if (req == REQ_SAVE) {
            if (res != RESULT_OK || data == null || data.getData() == null) {
                js("window.__onSaveReady(false," + q("已取消") + ")");
                return;
            }
            try {
                outStream = new BufferedOutputStream(
                        getContentResolver().openOutputStream(data.getData()), 64 * 1024);
                js("window.__onSaveReady(true," + q("") + ")");
            } catch (Throwable t) {
                js("window.__onSaveReady(false," + q(String.valueOf(t.getMessage())) + ")");
            }
            return;
        }

        if (req == REQ_OPEN) {
            if (res != RESULT_OK || data == null || data.getData() == null) {
                js("window.__onOpenReady(false," + q("已取消") + ")");
                return;
            }
            try {
                inStream = new BufferedInputStream(
                        getContentResolver().openInputStream(data.getData()), 64 * 1024);
                js("window.__onOpenReady(true," + q(nameOf(data.getData())) + ")");
            } catch (Throwable t) {
                js("window.__onOpenReady(false," + q(String.valueOf(t.getMessage())) + ")");
            }
            return;
        }

        if (req == REQ_IMAGE) {
            if (res != RESULT_OK || data == null || data.getData() == null) {
                js("window.__onImagePicked(false," + q("") + "," + q("") + "," + q("已取消") + ")");
                return;
            }
            Uri uri = data.getData();
            File cache = null;
            try {
                String mime = getContentResolver().getType(uri);
                if (mime == null) mime = "image/jpeg";

                cache = new File(getCacheDir(), "fsyj-pick-" + System.currentTimeMillis());
                InputStream is = getContentResolver().openInputStream(uri);
                FileOutputStream fos = new FileOutputStream(cache);
                byte[] buf = new byte[64 * 1024];
                int n;
                long total = 0;
                while ((n = is.read(buf)) > 0) {
                    total += n;
                    if (total > 64L * 1024 * 1024) {
                        throw new IOException("图片超过 64MB");
                    }
                    fos.write(buf, 0, n);
                }
                fos.flush();
                fos.close();
                is.close();

                // 交给 JS 分块读取，避免超大 base64 字符串撑爆 JS 调用
                openEnd();
                inStream = new BufferedInputStream(new FileInputStream(cache), 64 * 1024);
                pendingPick = cache;

                js("window.__onImagePicked(true," + q(nameOf(uri)) + "," + q(mime) + "," + q("") + ")");
            } catch (Throwable t) {
                if (cache != null) {
                    try {
                        cache.delete();
                    } catch (Throwable ignored) {
                    }
                }
                js("window.__onImagePicked(false," + q("") + "," + q("") + "," + q(String.valueOf(t.getMessage())) + ")");
            }
        }
    }

    private String nameOf(Uri uri) {
        String name = "file";
        Cursor c = null;
        try {
            c = getContentResolver().query(uri, null, null, null, null);
            if (c != null && c.moveToFirst()) {
                int idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String v = c.getString(idx);
                    if (v != null && !v.isEmpty()) name = v;
                }
            }
        } catch (Throwable ignored) {
        } finally {
            if (c != null) c.close();
        }
        return name;
    }

    @Override
    protected void onDestroy() {
        openEnd();
        if (web != null) {
            web.removeJavascriptInterface("Android");
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    // ---------------- bridge object ----------------

    class Bridge {
        @JavascriptInterface
        public String platform() {
            return "android";
        }

        @JavascriptInterface
        public int sdkInt() {
            return Build.VERSION.SDK_INT;
        }

        @JavascriptInterface
        public String appVersion() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            } catch (Throwable t) {
                return "1.0.0";
            }
        }

        @JavascriptInterface
        public void toast(final String msg) {
            runOnUiThread(new Runnable() {
                public void run() {
                    Toast.makeText(MainActivity.this, msg, Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public void vibrate(int ms) {
            try {
                Vibrator v = (Vibrator) getSystemService(VIBRATOR_SERVICE);
                if (v == null || !v.hasVibrator()) return;
                if (Build.VERSION.SDK_INT >= 26) {
                    v.vibrate(VibrationEffect.createOneShot(Math.max(1, ms), VibrationEffect.DEFAULT_AMPLITUDE));
                } else {
                    v.vibrate(Math.max(1, ms));
                }
            } catch (Throwable ignored) {
            }
        }

        @JavascriptInterface
        public boolean hasLocationPermission() {
            return MainActivity.this.hasLocationPermission();
        }

        @JavascriptInterface
        public void requestLocationPermission() {
            runOnUiThread(new Runnable() { public void run() { MainActivity.this.requestLocationPermission(); } });
        }

        @JavascriptInterface
        public void getLocation() {
            runOnUiThread(new Runnable() { public void run() { MainActivity.this.locate(); } });
        }

        @JavascriptInterface
        public void saveBegin(String name) {
            runOnUiThread(new Runnable() { public void run() { MainActivity.this.saveBegin(name); } });
        }

        @JavascriptInterface
        public void saveChunk(String b64) {
            MainActivity.this.saveChunk(b64);
        }

        @JavascriptInterface
        public void saveEnd() {
            runOnUiThread(new Runnable() { public void run() { MainActivity.this.saveEnd(); } });
        }

        @JavascriptInterface
        public void openBegin() {
            runOnUiThread(new Runnable() { public void run() { MainActivity.this.openBegin(); } });
        }

        @JavascriptInterface
        public String readChunk(int len) {
            return MainActivity.this.readChunk(len);
        }

        @JavascriptInterface
        public void openEnd() {
            runOnUiThread(new Runnable() { public void run() { MainActivity.this.openEnd(); } });
        }

        @JavascriptInterface
        public void pickImage() {
            runOnUiThread(new Runnable() { public void run() { MainActivity.this.pickImage(); } });
        }
    }
}
