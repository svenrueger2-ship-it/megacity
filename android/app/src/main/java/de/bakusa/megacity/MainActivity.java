package de.bakusa.megacity;

// PROJECT MEGACITY – Android shell.
// The game is the same single HTML file as in the browser. Live updates work like in FUSSBALL MANAGER 2027:
// on start (forced, before playing) and every 10 minutes the release "live" on GitHub is checked; a newer
// index.html is downloaded, verified with SHA-256 and used immediately – no new APK needed.
// If the shell itself must change (manifest.shellApi > SHELL_API) the player is offered the new APK.

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ContentValues;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.Display;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;

public class MainActivity extends Activity {
    /** bump when the Java shell changes in a way old game files / old shells cannot handle */
    static final int SHELL_API = 1;
    static final String REPO = "svenrueger2-ship-it/megacity";
    static final String LIVE = "https://github.com/" + REPO + "/releases/download/live/";
    /** single update source: the GitHub release "live" */
    static final String[] MIRRORS = { LIVE };
    static final String APK_URL = LIVE + "MEGACITY-Android.apk";
    /** a new version must report "ready" within this time, otherwise the previous version is restored */
    static final long HEALTH_MS = 45000;
    static final String HOST = "appassets.androidplatform.net";
    static final long CHECK_EVERY_MS = 10 * 60 * 1000;

    private WebView web;
    private FrameLayout root;
    private LinearLayout splash;
    private TextView splashText;
    private ProgressBar splashBar;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final AtomicBoolean checking = new AtomicBoolean(false);
    private boolean started = false;
    private long lastBack = 0, lastCheck = 0;
    private int remoteShellApi = 0;

    // ------------------------------------------------------------------ content
    private File liveDir() { return new File(getFilesDir(), "content/live"); }
    private String bundledVersion() {
        try (InputStream in = getAssets().open("version.json")) { return new JSONObject(readAll(in)).getString("version"); }
        catch (Exception e) { return "0.0.0"; }
    }
    private String liveVersion() {
        try (InputStream in = new FileInputStream(new File(liveDir(), "version.txt"))) { return readAll(in).trim(); }
        catch (Exception e) { return null; }
    }
    private boolean useLive() {
        String lv = liveVersion();
        return lv != null && cmp(lv, bundledVersion()) > 0 && new File(liveDir(), "index.html").exists();
    }
    private String activeVersion() { return useLive() ? liveVersion() : bundledVersion(); }
    private String gameUrl() { return "https://" + HOST + (useLive() ? "/live/index.html" : "/assets/index.html"); }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        Window w = getWindow();
        w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        w.addFlags(WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED);
        if (Build.VERSION.SDK_INT >= 28) w.getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        preferHighRefreshRate();
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#0B1220"));
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        buildSplash();
        setContentView(root);
        immersive();
        setupWebView();
        startupCheck();
    }

    private void preferHighRefreshRate() {
        try {
            Display d = Build.VERSION.SDK_INT >= 30 ? getDisplay() : getWindowManager().getDefaultDisplay();
            if (d == null) return;
            Display.Mode cur = d.getMode(), best = cur;
            for (Display.Mode m : d.getSupportedModes())
                if (m.getPhysicalWidth() == cur.getPhysicalWidth() && m.getPhysicalHeight() == cur.getPhysicalHeight() && m.getRefreshRate() > best.getRefreshRate()) best = m;
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.preferredDisplayModeId = best.getModeId();
            getWindow().setAttributes(lp);
        } catch (Exception ignored) { }
    }

    @SuppressWarnings("deprecation")
    private void immersive() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) { c.hide(WindowInsets.Type.systemBars()); c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        }
    }
    @Override public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); if (f) immersive(); }

    private void buildSplash() {
        splash = new LinearLayout(this);
        splash.setOrientation(LinearLayout.VERTICAL);
        splash.setGravity(Gravity.CENTER);
        splash.setBackgroundColor(Color.parseColor("#0B1220"));
        TextView pre = new TextView(this);
        pre.setText("PROJECT"); pre.setTextColor(Color.parseColor("#8FA0B5")); pre.setTextSize(13); pre.setLetterSpacing(0.5f);
        TextView logo = new TextView(this);
        logo.setText("MEGACITY"); logo.setTextColor(Color.WHITE); logo.setTextSize(42);
        logo.setTypeface(android.graphics.Typeface.create("sans-serif-black", android.graphics.Typeface.BOLD));
        splashBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        splashBar.setIndeterminate(true);
        splashText = new TextView(this);
        splashText.setTextColor(Color.parseColor("#C7D2E0")); splashText.setTextSize(14); splashText.setText("Suche nach Updates …");
        splash.addView(pre); splash.addView(logo);
        LinearLayout.LayoutParams bp = new LinearLayout.LayoutParams(dp(240), dp(8)); bp.topMargin = dp(26); splash.addView(splashBar, bp);
        LinearLayout.LayoutParams tp = new LinearLayout.LayoutParams(-2, -2); tp.topMargin = dp(12); splash.addView(splashText, tp);
        root.addView(splash, new FrameLayout.LayoutParams(-1, -1));
    }
    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    @SuppressWarnings("deprecation")
    private void setupWebView() {
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(false);
        s.setSupportZoom(false); s.setBuiltInZoomControls(false); s.setDisplayZoomControls(false);
        s.setAllowFileAccess(false); s.setAllowContentAccess(false);
        s.setOffscreenPreRaster(true);
        s.setUserAgentString(s.getUserAgentString() + " Megacity-Android/" + activeVersion());
        web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setBackgroundColor(Color.parseColor("#0B1220"));
        web.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        liveDir().mkdirs();
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return serve(r.getUrl()); }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (HOST.equals(u.getHost())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
                return true;
            }
            @Override public void onPageFinished(WebView v, String url) { super.onPageFinished(v, url); hideSplash(); }
        });
        web.setWebChromeClient(new WebChromeClient());
        web.addJavascriptInterface(new Bridge(), "MegacityAndroid");
    }

    /** serves the bundled game (/assets/…) and downloaded live updates (/live/…) under one https origin,
     *  so saves (IndexedDB) survive every update */
    private WebResourceResponse serve(Uri u) {
        if (!HOST.equals(u.getHost())) return null;
        String path = u.getPath() == null ? "" : u.getPath();
        try {
            InputStream in;
            if (path.startsWith("/assets/")) in = getAssets().open(path.substring(8));
            else if (path.startsWith("/live/")) {
                File f = new File(liveDir(), path.substring(6));
                if (!f.getCanonicalPath().startsWith(liveDir().getCanonicalPath())) return null;
                in = new FileInputStream(f);
            } else return null;
            String mime = path.endsWith(".html") ? "text/html" : path.endsWith(".json") ? "application/json" : path.endsWith(".png") ? "image/png" : "application/octet-stream";
            WebResourceResponse r = new WebResourceResponse(mime, "utf-8", in);
            Map<String, String> h = new HashMap<>(); h.put("Cache-Control", "no-cache"); h.put("Access-Control-Allow-Origin", "*");
            r.setResponseHeaders(h);
            return r;
        } catch (Exception e) { return null; }
    }

    private void hideSplash() {
        if (splash.getVisibility() != View.VISIBLE) return;
        splash.animate().alpha(0f).setDuration(350).withEndAction(new Runnable() { public void run() { splash.setVisibility(View.GONE); } }).start();
    }

    private File prevDir() { return new File(getFilesDir(), "content/live.prev"); }
    private File pendingFile() { return new File(getFilesDir(), "content/pending.txt"); }
    private File badFile() { return new File(getFilesDir(), "content/bad.txt"); }
    private final Runnable healthTimeout = new Runnable() { public void run() { rollback(); } };

    /** the new version did not start: remember it as broken and go back to the previous one */
    private void rollback() {
        String bad = readText(pendingFile());
        if (bad == null || !useLive() || !bad.equals(liveVersion())) return;
        writeText(badFile(), bad);
        pendingFile().delete();
        File broken = new File(getFilesDir(), "content/live.bad"); deleteRec(broken);
        liveDir().renameTo(broken);
        if (prevDir().exists()) prevDir().renameTo(liveDir());
        deleteRec(broken);
        Toast.makeText(this, "Update " + bad + " ist fehlerhaft – vorherige Version wiederhergestellt", Toast.LENGTH_LONG).show();
        loadGame("auto");
    }

    private void loadGame(String slot) {
        ui.removeCallbacks(healthTimeout);
        if (readText(pendingFile()) != null && useLive()) ui.postDelayed(healthTimeout, HEALTH_MS);
        String url = gameUrl() + (slot != null && !slot.isEmpty() ? "#continue=" + Uri.encode(slot) : "");
        web.loadUrl(url);
    }

    // ------------------------------------------------------------------ forced live update at start
    private void startupCheck() {
        final AtomicBoolean done = new AtomicBoolean(false);
        final Runnable go = new Runnable() { public void run() {
            if (!done.compareAndSet(false, true)) return;
            started = true; splashText.setText("Wird geladen …"); loadGame(null);
            if (remoteShellApi > SHELL_API) offerNewApk();
        } };
        ui.postDelayed(new Runnable() { public void run() { if (!done.get()) splashText.setText("Update-Server antwortet nicht – starte trotzdem …"); go.run(); } }, 9000);
        checkForUpdate(new UpdateListener() {
            @Override public void progress(final String version, final int pct) { ui.post(new Runnable() { public void run() { splashBar.setIndeterminate(false); splashBar.setProgress(pct); splashText.setText("Update " + version + " wird installiert · " + pct + " %"); } }); }
            @Override public void finished(final String installed, String title, boolean ok) { ui.post(new Runnable() { public void run() { if (installed != null) splashText.setText("✓ Auf Version " + installed + " aktualisiert"); ui.postDelayed(go, installed != null ? 700 : 0); } }); }
        });
    }

    private void offerNewApk() {
        new AlertDialog.Builder(this)
            .setTitle("Neue App-Version")
            .setMessage("Für die neuesten Inhalte wird eine neue Version der MEGACITY-App benötigt. Jetzt herunterladen? Deine Spielstände bleiben erhalten.")
            .setPositiveButton("Herunterladen", new android.content.DialogInterface.OnClickListener() { public void onClick(android.content.DialogInterface d, int i) { try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(APK_URL))); } catch (Exception ignored) { } } })
            .setNegativeButton("Später", null)
            .show();
    }

    interface UpdateListener { void progress(String version, int pct); void finished(String installedVersion, String title, boolean reachable); }

    private void checkForUpdate(final UpdateListener l) {
        if (!checking.compareAndSet(false, true)) return;
        lastCheck = System.currentTimeMillis();
        new Thread(new Runnable() { public void run() {
            String installed = null, title = null; boolean ok = false;
            try {
                JSONObject man = null; String base = LIVE;
                for (String m : MIRRORS) {
                    try { man = new JSONObject(new String(fetch(m + "manifest.json", null), StandardCharsets.UTF_8)); base = m; break; }
                    catch (Exception ignored) { }
                }
                if (man == null) throw new Exception("offline");
                ok = true;
                final String ver = man.getString("version");
                title = man.optString("title", "");
                remoteShellApi = man.optInt("shellApi", 1);
                if (cmp(ver, activeVersion()) > 0 && remoteShellApi <= SHELL_API && !ver.equals(readText(badFile()))) {
                    JSONObject f = man.getJSONObject("files").getJSONObject("index.html");
                    final int size = f.optInt("size", 1);
                    byte[] buf = fetch(base + "index.html", new Progress() { public void bytes(long n) { l.progress(ver, Math.min(99, (int) (n * 100L / Math.max(1, size)))); } });
                    if (!sha256(buf).equalsIgnoreCase(f.getString("sha256"))) throw new Exception("checksum");
                    File tmp = new File(getFilesDir(), "content/live.part"); deleteRec(tmp); tmp.mkdirs();
                    try (FileOutputStream o = new FileOutputStream(new File(tmp, "index.html"))) { o.write(buf); }
                    try (FileOutputStream o = new FileOutputStream(new File(tmp, "version.txt"))) { o.write(ver.getBytes(StandardCharsets.UTF_8)); }
                    File prev = prevDir(); deleteRec(prev);
                    if (liveDir().exists()) liveDir().renameTo(prev);   // keep the previous version for a rollback
                    tmp.renameTo(liveDir());
                    if (man.optBoolean("health", false)) writeText(pendingFile(), ver);
                    installed = ver;
                }
            } catch (Exception ignored) { }
            checking.set(false);
            l.finished(installed, title, ok);
        } }).start();
    }

    @Override protected void onResume() {
        super.onResume();
        immersive();
        if (started && System.currentTimeMillis() - lastCheck > CHECK_EVERY_MS) backgroundCheck(false);
    }
    private final Runnable periodic = new Runnable() { @Override public void run() { if (started) backgroundCheck(false); ui.postDelayed(this, CHECK_EVERY_MS); } };
    { ui.postDelayed(periodic, CHECK_EVERY_MS); }

    /** while playing: the game saves itself and reloads at the same spot */
    private void backgroundCheck(final boolean manual) {
        checkForUpdate(new UpdateListener() {
            @Override public void progress(String v, int p) { }
            @Override public void finished(final String installed, final String title, final boolean reachable) {
                ui.post(new Runnable() { public void run() {
                    if (installed != null) {
                        web.evaluateJavascript("window.__megacityLive ? window.__megacityLive({state:'installed',version:" + JSONObject.quote(installed) + ",title:" + JSONObject.quote(title == null ? "" : title) + "}) : location.reload();", null);
                    } else if (manual) {
                        if (remoteShellApi > SHELL_API) offerNewApk();
                        else Toast.makeText(MainActivity.this, reachable ? "MEGACITY ist aktuell (Version " + activeVersion() + ")" : "Update-Server nicht erreichbar", Toast.LENGTH_SHORT).show();
                    }
                } });
            }
        });
    }

    // ------------------------------------------------------------------ back button
    @Override public boolean onKeyDown(int code, KeyEvent e) {
        if (code == KeyEvent.KEYCODE_BACK) {
            web.evaluateJavascript("(function(){var p=document.querySelector('.panel.open');if(p){document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));return 'closed';}var t=document.querySelector('.tray.open');if(t){window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));return 'closed';}return 'none';})()", new android.webkit.ValueCallback<String>() { public void onReceiveValue(String r) {
                if (r != null && r.contains("none")) {
                    long now = System.currentTimeMillis();
                    if (now - lastBack < 2000) finish();
                    else { lastBack = now; Toast.makeText(MainActivity.this, "Nochmal zurück zum Beenden", Toast.LENGTH_SHORT).show(); }
                }
            } });
            return true;
        }
        return super.onKeyDown(code, e);
    }

    @Override protected void onPause() {
        super.onPause();
        // the game autosaves on visibilitychange; nothing else to do here
    }

    private class Bridge {
        /** the game booted successfully – the installed version is confirmed */
        @JavascriptInterface public void ready() { ui.post(new Runnable() { public void run() { ui.removeCallbacks(healthTimeout); pendingFile().delete(); } }); }
        @JavascriptInterface public void reloadGame(final String slot) { ui.post(new Runnable() { public void run() { loadGame(slot); } }); }
        @JavascriptInterface public void quit() { ui.post(new Runnable() { public void run() { finish(); } }); }
        @JavascriptInterface public void checkUpdate() { ui.post(new Runnable() { public void run() { backgroundCheck(true); } }); }
        @JavascriptInterface public String appVersion() { return activeVersion(); }
        @JavascriptInterface public boolean saveImage(String b64) {
            try {
                byte[] png = Base64.decode(b64, Base64.DEFAULT);
                String name = "megacity-" + System.currentTimeMillis() + ".png";
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.Images.Media.DISPLAY_NAME, name);
                    v.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
                    v.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/MEGACITY");
                    Uri uri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
                    if (uri == null) return false;
                    try (OutputStream o = getContentResolver().openOutputStream(uri)) { if (o == null) return false; o.write(png); }
                } else {
                    File dir = new File(getExternalFilesDir(Environment.DIRECTORY_PICTURES), "MEGACITY"); dir.mkdirs();
                    try (FileOutputStream o = new FileOutputStream(new File(dir, name))) { o.write(png); }
                }
                return true;
            } catch (Exception e) { return false; }
        }
    }

    // ------------------------------------------------------------------ helpers
    interface Progress { void bytes(long n); }
    private static byte[] fetch(String url, Progress p) throws Exception {
        try { return fetchOnce(url, p); } catch (Exception e) { Thread.sleep(1500); return fetchOnce(url, p); }
    }
    private static byte[] fetchOnce(String url, Progress p) throws Exception {
        String u = url + "?t=" + System.currentTimeMillis();
        for (int hop = 0; hop < 6; hop++) {
            HttpURLConnection c = (HttpURLConnection) new URL(u).openConnection();
            c.setConnectTimeout(6000); c.setReadTimeout(20000); c.setInstanceFollowRedirects(false); c.setUseCaches(false);
            int code = c.getResponseCode();
            if (code >= 300 && code < 400) { u = c.getHeaderField("Location"); c.disconnect(); continue; }
            if (code != 200) throw new Exception("HTTP " + code);
            try (InputStream in = c.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] b = new byte[65536]; int n; long tot = 0;
                while ((n = in.read(b)) > 0) { out.write(b, 0, n); tot += n; if (p != null) p.bytes(tot); }
                return out.toByteArray();
            }
        }
        throw new Exception("too many redirects");
    }
    private static String sha256(byte[] b) throws Exception {
        byte[] hsh = MessageDigest.getInstance("SHA-256").digest(b);
        StringBuilder sb = new StringBuilder(); for (byte x : hsh) sb.append(String.format("%02x", x)); return sb.toString();
    }
    private static String readText(File f) {
        try (InputStream in = new FileInputStream(f)) { String t = readAll(in).trim(); return t.isEmpty() ? null : t; } catch (Exception e) { return null; }
    }
    private static void writeText(File f, String t) {
        try (FileOutputStream o = new FileOutputStream(f)) { o.write(t.getBytes(StandardCharsets.UTF_8)); } catch (Exception ignored) { }
    }
    private static String readAll(InputStream in) throws Exception {
        ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[8192]; int n; while ((n = in.read(b)) > 0) o.write(b, 0, n);
        return new String(o.toByteArray(), StandardCharsets.UTF_8);
    }
    static int cmp(String a, String b) {
        String[] x = a.split("\\."), y = b.split("\\.");
        for (int i = 0; i < 3; i++) {
            int p = i < x.length ? Integer.parseInt(x[i].replaceAll("\\D", "")) : 0, q = i < y.length ? Integer.parseInt(y[i].replaceAll("\\D", "")) : 0;
            if (p != q) return p > q ? 1 : -1;
        }
        return 0;
    }
    private static void deleteRec(File f) { if (f == null || !f.exists()) return; File[] k = f.listFiles(); if (k != null) for (File c : k) deleteRec(c); f.delete(); }
}
