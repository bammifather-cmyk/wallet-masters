package com.oattrades.messages;

import android.annotation.SuppressLint;
import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.IntentFilter;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.speech.tts.TextToSpeech;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.widget.Toast;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceError;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.view.View;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.ProgressBar;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewFeature;

public class MainActivity extends AppCompatActivity {

    private static final String APP_URL = "https://wallet-masters.onrender.com/messages";
    // The offline copy is loaded against this base so it sees the same phone storage the live page
    // writes, which is where the messages are kept.
    private static final String APP_BASE = "https://wallet-masters.onrender.com/messages/";
    private boolean showingOffline = false;
    private static final int FILE_CHOOSER_REQUEST = 1001;
    private WebView webView;
    private ProgressBar progressBar;
    private ValueCallback<Uri[]> filePathCallback;
    private TextToSpeech tts; // native speech engine (cash-out voice announcement)
    private static final String VERSION_URL = "https://wallet-masters.onrender.com/api/oat-app/app-version";
    // Messages is a standalone utility app: it always loads the live page, so it never
    // needs to pull an OAT Trades wrapper update.
    private static final boolean UPDATE_CHECK_ENABLED = false;
    private static final String APK_MIME = "application/vnd.android.package-archive";
    private static final long VERSION_CHECK_INTERVAL_MS = 10 * 60 * 1000L;
    private long lastVersionCheck = 0L;
    private long updateDownloadId = -1L;
    private boolean installPending = false;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        // Native text-to-speech engine. The web layer's speechSynthesis does NOT work
        // inside Android WebView (no engine is exposed to WebView), so the webapp calls
        // OATNative.speak(text) through the JS bridge and we speak via the OS engine.
        tts = new TextToSpeech(this, status -> {
            if (status == TextToSpeech.SUCCESS) {
                try { tts.setLanguage(java.util.Locale.US); } catch (Exception ignored) {}
            }
        });

        webView = findViewById(R.id.webView);
        progressBar = findViewById(R.id.progressBar);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);          // keeps login sessions
        settings.setDatabaseEnabled(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportZoom(false);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);

        // Dark-safe: the webapp manages its own theme
        if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) {
            WebSettingsCompat.setAlgorithmicDarkeningAllowed(settings, false);
        }

        // Native bridge: the webapp calls OATNative.saveReceipt(dataUrl) /
        // OATNative.shareReceipt(dataUrl) to store a canvas-rendered receipt PNG
        // into the phone gallery (and optionally fire the Android share sheet).
        webView.addJavascriptInterface(new OATNative(), "OATNative");

        // Route <a download> of data: URLs (receipt "Save to phone" fallback)
        // to the gallery too; http(s) downloads go to the system DownloadManager.
        webView.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) -> {
            if (url != null && url.startsWith("data:")) {
                saveReceiptPng(url, false);
            } else {
                try {
                    DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                    req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                    DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                    if (dm != null) dm.enqueue(req);
                } catch (Exception ignored) {}
            }
        });

        // File picker support: lets <input type="file" accept="image/*"> open the
        // gallery/camera chooser — required for profile pictures and KYC ID photos.
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                              FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                try {
                    Intent intent = params.createIntent();
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    startActivityForResult(
                        Intent.createChooser(intent, "Select photo"), FILE_CHOOSER_REQUEST);
                } catch (ActivityNotFoundException e) {
                    filePathCallback = null;
                    return false;
                }
                return true;
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            // Bammi, 2027-01-01: with no network the phone showed Android's "Webpage not available"
            // page with the site address, which he never wants to see. A failed load now swaps in the
            // app's own offline copy of the Messages screen, which draws the messages saved on the
            // phone, in the same look.
            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) showOffline(view);
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                if (request != null && request.isForMainFrame() && response != null && response.getStatusCode() >= 500) {
                    showOffline(view);
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String host = uri.getHost() != null ? uri.getHost() : "";
                // Keep the OAT Trades app inside the WebView; open anything else externally
                if (host.contains("wallet-masters.onrender.com") || host.contains("wallet-masters.com")) {
                    return false; // load in-app
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {}
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                progressBar.setVisibility(View.GONE);
                view.setVisibility(View.VISIBLE);
                if (url != null && url.startsWith("http")) showingOffline = false;
                openFromIntent(getIntent());
            }
        });

        // In-app auto-update (Bammi, 2026-09-27): listen for the APK download to
        // finish so we can fire the installer, and check for a new version now.
        ContextCompat.registerReceiver(this, new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                long id = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1);
                if (id == updateDownloadId && updateDownloadId != -1) launchApkInstall();
            }
        }, new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE), ContextCompat.RECEIVER_NOT_EXPORTED);
        checkForUpdate();

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(APP_URL);
        }
    }

    /** Swaps a failed load for the app's own offline Messages screen. Never Android's error page,
     *  never the site address. If the bundled copy cannot be read for any reason, a plain in-app
     *  card with Try Again is shown instead. */
    private void showOffline(WebView view) {
        if (showingOffline) return;
        showingOffline = true;
        String html = null;
        try {
            java.io.InputStream in = getAssets().open("messages_offline.html");
            java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
            in.close();
            html = bo.toString("UTF-8");
        } catch (Exception ignored) {}
        if (html == null || html.trim().isEmpty()) {
            html = "<!doctype html><meta name=viewport content='width=device-width,initial-scale=1'>"
                 + "<body style='margin:0;background:#0b0f17;color:#e6ecf6;font-family:system-ui;display:flex;"
                 + "align-items:center;justify-content:center;height:100vh;text-align:center'>"
                 + "<div><div style='font-size:17px;font-weight:600;margin-bottom:8px'>Network not stable</div>"
                 + "<div style='font-size:13px;color:#9aa6b8;margin-bottom:18px'>Your messages show again when the connection returns.</div>"
                 + "<button onclick='OATNative.retry()' style='padding:11px 22px;border:0;border-radius:11px;background:#1f6feb;color:#fff;font-size:14px'>Try Again</button></div>";
        }
        try { view.loadDataWithBaseURL(APP_BASE, html, "text/html", "UTF-8", null); } catch (Exception ignored) {}
        view.setVisibility(View.VISIBLE);
        progressBar.setVisibility(View.GONE);
    }

    @Override
    protected void onResume() {
        super.onResume();
        NotifyService.start(this);
        try {
            android.app.NotificationManager nm = (android.app.NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (Build.VERSION.SDK_INT >= 23) for (android.service.notification.StatusBarNotification n : nm.getActiveNotifications()) {
                nm.cancel(n.getId());
            }
        } catch (Exception ignored) {}
        // User came back from the "install unknown apps" toggle with the APK ready:
        // continue the update automatically. Otherwise run the version check.
        if (installPending && canInstallPackages() && updateApkFile().exists()) {
            installPending = false;
            launchApkInstall();
        } else {
            checkForUpdate();
        }
    }

    /** Asks the server for the latest wrapper versionCode and pops the update dialog if newer. */
    private void checkForUpdate() {
        if (!UPDATE_CHECK_ENABLED) return;
        final long now = System.currentTimeMillis();
        if (now - lastVersionCheck < VERSION_CHECK_INTERVAL_MS) return;
        lastVersionCheck = now;
        new Thread(() -> {
            try {
                java.net.URL url = new java.net.URL(VERSION_URL);
                javax.net.ssl.HttpsURLConnection con =
                    (javax.net.ssl.HttpsURLConnection) url.openConnection();
                con.setConnectTimeout(8000);
                con.setReadTimeout(8000);
                java.util.Scanner sc = new java.util.Scanner(con.getInputStream())
                    .useDelimiter("\\A");
                String body = sc.hasNext() ? sc.next() : "";
                sc.close();
                con.disconnect();
                org.json.JSONObject o = new org.json.JSONObject(body);
                int latestCode = o.getInt("latestCode");
                String latestName = o.optString("latestName", "");
                String apkUrl = o.optString("apkUrl", "");
                if (latestCode > installedVersionCode() && !apkUrl.isEmpty()) {
                    runOnUiThread(() -> showUpdateDialog(latestName, apkUrl));
                }
            } catch (Exception ignored) {}
        }).start();
    }

    /** Non-cancelable "new version available" dialog — the user can never miss an update. */
    private void showUpdateDialog(String versionName, String apkUrl) {
        androidx.appcompat.app.AlertDialog.Builder b = new androidx.appcompat.app.AlertDialog.Builder(this);
        b.setCancelable(false);
        b.setTitle("Update Available");
        b.setMessage("A new version of OAT Trades" + (versionName.isEmpty() ? "" : " (v" + versionName + ")")
            + " is available.\n\nTap Update Now to download the new version, install it and the app will"
            + " reopen automatically.");
        b.setPositiveButton("Update Now", (d, w) -> startApkDownload(apkUrl));
        b.show();
    }

    /** Downloads the new APK inside the app (no browser, no file manager). */
    private void startApkDownload(String apkUrl) {
        try {
            DownloadManager.Request req = new DownloadManager.Request(Uri.parse(apkUrl));
            req.setTitle("OAT Trades update");
            req.setDescription("Downloading new version…");
            req.setMimeType(APK_MIME);
            req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            req.setDestinationInExternalFilesDir(this, "Updates", "oat-update.apk");
            DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
            if (dm == null) throw new Exception("no DownloadManager");
            updateDownloadId = dm.enqueue(req);
            Toast.makeText(this, "Downloading update…", Toast.LENGTH_SHORT).show();
        } catch (Exception e) {
            // Fallback: open the APK link in the browser so the user can still update
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(apkUrl)));
            } catch (Exception ignored) {}
        }
    }

    /** The versionCode of THIS installed wrapper (from the OS package manager). */
    private int installedVersionCode() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionCode;
        } catch (Exception e) {
            return Integer.MAX_VALUE; // never prompt if we can't read our own version
        }
    }

    /** Where the downloaded update APK lands (app-private, no storage permission needed). */
    private java.io.File updateApkFile() {
        java.io.File dir = getExternalFilesDir("Updates");
        return new java.io.File(dir != null ? dir : getFilesDir(), "oat-update.apk");
    }

    private boolean canInstallPackages() {
        return Build.VERSION.SDK_INT < 26 || getPackageManager().canRequestPackageInstalls();
    }

    /** Fires the Android installer on the downloaded APK. */
    private void launchApkInstall() {
        try {
            if (!canInstallPackages()) {
                // One-time Android security toggle: let this app install updates itself.
                installPending = true;
                Toast.makeText(this,
                    "Tap \"Allow from this source\", then the update continues automatically",
                    Toast.LENGTH_LONG).show();
                startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getPackageName())));
                return;
            }
            java.io.File apk = updateApkFile();
            if (!apk.exists()) return;
            Uri uri = FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", apk);
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(uri, APK_MIME);
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (Exception e) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(
                    "https://github.com/bammifather-cmyk/wallet-masters/releases/download/oat-latest/app-release.apk")));
            } catch (Exception ignored) {}
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILE_CHOOSER_REQUEST) {
            if (filePathCallback != null) {
                filePathCallback.onReceiveValue(
                    WebChromeClient.FileChooserParams.parseResult(resultCode, data));
                filePathCallback = null;
            }
        } else {
            super.onActivityResult(requestCode, resultCode, data);
        }
    }

    @Override
    protected void onDestroy() {
        if (tts != null) {
            try { tts.stop(); tts.shutdown(); } catch (Exception ignored) {}
            tts = null;
        }
        super.onDestroy();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        webView.saveState(outState);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    /** JS bridge for the branded trade-receipt image. */
    private class OATNative {

        /** The last session reply the background check saved, so the offline screen can draw his
         *  messages even on a phone that has never managed to load the page online. */
        @JavascriptInterface
        public String offlineCache() {
            try {
                android.content.SharedPreferences sp =
                        getSharedPreferences(NotifyService.PREFS, MODE_PRIVATE);
                String raw = sp.getString("cache_session", "");
                if (raw == null || raw.isEmpty()) return "";
                org.json.JSONObject o = new org.json.JSONObject(raw);
                o.put("cached_at", sp.getLong("cache_at", 0L));
                return o.toString();
            } catch (Exception e) { return ""; }
        }

        @JavascriptInterface
        public void retry() {
            runOnUiThread(() -> {
                showingOffline = false;
                try { webView.loadUrl(APP_URL); } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public void saveReceipt(String dataUrl) {
            saveReceiptPng(dataUrl, false);
        }

        @JavascriptInterface
        public void shareReceipt(String dataUrl) {
            saveReceiptPng(dataUrl, true);
        }

        /** Page-driven instant alert: the WebView already polls every 8s while it is alive,
         *  so this shows the notification the moment a message appears instead of waiting
         *  for the next alarm. */
        @android.webkit.JavascriptInterface
        public void notifyNow(String sender, String body, long id) {
            try {
                // Bammi, 2027-01-01: the alert already arrived (push or the background check), so when he
                // opens the app it must not pop up a second time. Ids already shown are refused here.
                android.content.SharedPreferences prefs = getSharedPreferences(NotifyService.PREFS, MODE_PRIVATE);
                if (id > 0) {
                    String seen = prefs.getString("seen_ids", "");
                    if (seen != null && !seen.isEmpty()) {
                        for (String p : seen.split(",")) if (p.equals(String.valueOf(id))) return;
                    }
                }
                NotifyService.makeChannels(MainActivity.this);
                NotifyService.notifyMessage(MainActivity.this, sender == null ? "Messages" : sender,
                        body == null ? "" : body, id);
                NotifyService.rememberSeen(getSharedPreferences(NotifyService.PREFS, MODE_PRIVATE), id);
            } catch (Throwable ignored) {}
        }

        /** Every alert this phone has already shown, so the page never raises one of them again. */
        @JavascriptInterface
        public String seenIds() {
            try {
                android.content.SharedPreferences sp = getSharedPreferences(NotifyService.PREFS, MODE_PRIVATE);
                String raw = sp.getString("seen_ids", "");
                return raw == null ? "" : raw;
            } catch (Throwable e) { return ""; }
        }

        /** Marks a message id as already notified so the alarm does not repeat it. */
        @android.webkit.JavascriptInterface
        public void noteSeen(long id) {
            try {
                android.content.SharedPreferences sp = getSharedPreferences(NotifyService.PREFS, MODE_PRIVATE);
                long last = sp.getLong("last_id", -1);
                if (id > last) sp.edit().putLong("last_id", id).apply();
                NotifyService.rememberSeen(sp, id);
            } catch (Throwable ignored) {}
        }

        /** The Messages page calls this after login/logout so the background watcher knows whose inbox to watch. */
        @JavascriptInterface
        public void setMessagesUser(String uid) {
            android.content.SharedPreferences sp = getSharedPreferences(NotifyService.PREFS, MODE_PRIVATE);
            String clean = uid == null ? "" : uid.trim();
            if (clean.isEmpty()) {
                sp.edit().clear().apply();
                NotifyService.cancel(MainActivity.this);
            } else {
                if (!clean.equals(sp.getString("uid", ""))) sp.edit().putString("uid", clean).putLong("last_id", -1).apply();
                runOnUiThread(() -> { askNotifyPermission(); askDeliveryPermissions(); });
                NotifyService.start(MainActivity.this);
                NotifyService.registerPush(MainActivity.this);   // push: additive, polling unchanged
            }
        }

        /** The installed build, so the server can tell 3.21 from 3.22 from 3.23 without guessing. */
        @JavascriptInterface
        public int appVersionCode() { return installedVersionCode(); }

        /** "connected" once this phone holds a push token, "waiting" until it does. */
        @JavascriptInterface
        public String pushStatus() {
            try {
                android.content.SharedPreferences sp = getSharedPreferences(NotifyService.PREFS, MODE_PRIVATE);
                String tok = sp.getString("push_token", "");
                return (tok != null && !tok.isEmpty()) ? "connected" : "waiting";
            } catch (Throwable t) { return "waiting"; }
        }

        /** Whether this phone can actually wake the app to deliver an alert while it is closed. */
        @JavascriptInterface
        public String deliveryStatus() {
            try {
                org.json.JSONObject o = new org.json.JSONObject();
                boolean notif = Build.VERSION.SDK_INT < 33
                    || checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) == android.content.pm.PackageManager.PERMISSION_GRANTED;
                try {
                    android.app.NotificationManager nm = (android.app.NotificationManager) getSystemService(NOTIFICATION_SERVICE);
                    if (nm != null && Build.VERSION.SDK_INT >= 24 && !nm.areNotificationsEnabled()) notif = false;
                } catch (Throwable ignored) {}
                boolean exact = true;
                try {
                    if (Build.VERSION.SDK_INT >= 31) {
                        android.app.AlarmManager am = (android.app.AlarmManager) getSystemService(ALARM_SERVICE);
                        exact = am != null && am.canScheduleExactAlarms();
                    }
                } catch (Throwable ignored) {}
                boolean battery = false;
                try {
                    android.os.PowerManager pm = (android.os.PowerManager) getSystemService(POWER_SERVICE);
                    battery = pm != null && pm.isIgnoringBatteryOptimizations(getPackageName());
                } catch (Throwable ignored) {}
                o.put("notifications", notif);
                o.put("exact", exact);
                o.put("battery", battery);
                return o.toString();
            } catch (Throwable t) { return "{}"; }
        }

        /** Opens the system screens that make background alerts reliable. */
        @JavascriptInterface
        public void fixDelivery() {
            runOnUiThread(() -> { askNotifyPermission(); askDeliveryPermissions(); });
        }

        /** Speaks the cash-out line aloud, e.g. "Successfully cashed out 80,000 USDT". */
        @JavascriptInterface
        public void speak(final String text) {
            if (tts == null) return;
            try {
                runOnUiThread(() -> {
                    try {
                        tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "oat_cashout");
                    } catch (Exception ignored) {}
                });
            } catch (Exception ignored) {}
        }
    }

    /** Exact alarms and an unrestricted battery are what let a closed app be woken every
     *  20 seconds. Both are one-time system dialogs. */
    private void askDeliveryPermissions() {
        try {
            if (Build.VERSION.SDK_INT >= 31) {
                android.app.AlarmManager am = (android.app.AlarmManager) getSystemService(ALARM_SERVICE);
                if (am != null && !am.canScheduleExactAlarms()) {
                    startActivity(new Intent(android.provider.Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                            android.net.Uri.parse("package:" + getPackageName())));
                }
            }
            android.os.PowerManager pm = (android.os.PowerManager) getSystemService(POWER_SERVICE);
            if (pm != null && !pm.isIgnoringBatteryOptimizations(getPackageName())) {
                startActivity(new Intent(android.provider.Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                        android.net.Uri.parse("package:" + getPackageName())));
            }
        } catch (Exception ignored) {}
    }

    private void askNotifyPermission() {
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, 7001);
        }
    }

    /** Opens the conversation that a tapped notification belongs to. */
    private void openFromIntent(Intent in) {
        if (in == null) return;
        String sender = in.getStringExtra(NotifyService.EXTRA_SENDER);
        if (sender == null || sender.isEmpty() || webView == null) return;
        final String js = "window.__openSender && window.__openSender(" + org.json.JSONObject.quote(sender) + ")";
        pendingOpen = js;
        webView.evaluateJavascript(js, null);
        in.removeExtra(NotifyService.EXTRA_SENDER);
    }
    private String pendingOpen = null;

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        openFromIntent(intent);
    }

    /** Decodes a data:image/png;base64 URL, saves it to the gallery, optionally opens the share sheet. */
    private void saveReceiptPng(String dataUrl, boolean share) {
        try {
            String b64;
            int comma = dataUrl.indexOf(',');
            if (comma < 0) return;
            b64 = dataUrl.substring(comma + 1);
            byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
            final Bitmap bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
            if (bmp == null) return;

            final Uri uri = storeImage(bmp);
            if (uri == null) return;

            runOnUiThread(() -> {
                if (share) {
                    Intent send = new Intent(Intent.ACTION_SEND);
                    send.setType("image/png");
                    send.putExtra(Intent.EXTRA_STREAM, uri);
                    send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivity(Intent.createChooser(send, "Share OAT Trades receipt"));
                } else {
                    Toast.makeText(MainActivity.this, "Receipt saved to your gallery", Toast.LENGTH_LONG).show();
                }
            });
        } catch (Exception e) {
            runOnUiThread(() -> Toast.makeText(MainActivity.this,
                    "Could not save receipt", Toast.LENGTH_SHORT).show());
        }
    }

    /** Saves a bitmap to Pictures/OATTrades; MediaStore on API 29+, legacy path below. */
    private Uri storeImage(Bitmap bmp) {
        String name = "OAT-Trades-Receipt-" + System.currentTimeMillis() + ".png";
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues cv = new ContentValues();
                cv.put(MediaStore.Images.Media.DISPLAY_NAME, name);
                cv.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
                cv.put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/OATTrades");
                cv.put(MediaStore.Images.Media.IS_PENDING, 1);
                Uri dir = MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
                Uri uri = getContentResolver().insert(dir, cv);
                if (uri == null) return null;
                java.io.OutputStream os = getContentResolver().openOutputStream(uri);
                bmp.compress(Bitmap.CompressFormat.PNG, 100, os);
                if (os != null) os.close();
                cv.clear();
                cv.put(MediaStore.Images.Media.IS_PENDING, 0);
                getContentResolver().update(uri, cv, null, null);
                return uri;
            } else {
                java.io.File dir = new java.io.File(
                        getExternalFilesDir(Environment.DIRECTORY_PICTURES), "OATTrades");
                if (!dir.exists()) dir.mkdirs();
                java.io.File file = new java.io.File(dir, name);
                java.io.FileOutputStream fos = new java.io.FileOutputStream(file);
                bmp.compress(Bitmap.CompressFormat.PNG, 100, fos);
                fos.close();
                // make it visible in the gallery
                android.media.MediaScannerConnection.scanFile(this,
                        new String[]{file.getAbsolutePath()}, new String[]{"image/png"}, null);
                return FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", file);
            }
        } catch (Exception e) {
            return null;
        }
    }
}
