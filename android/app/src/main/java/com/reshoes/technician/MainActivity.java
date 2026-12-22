package com.reshoes.technician;

import android.Manifest;
import android.accounts.AccountManager;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothSocket;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.Settings;
import android.util.Base64;
import android.content.ClipData;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.Nullable;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;
import androidx.webkit.WebViewAssetLoader;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

public class MainActivity extends AppCompatActivity {
    private static final String ASSET_HOST = "appassets.androidplatform.net";
    private static final String PREFS_GOOGLE_AUTH = "reshoes_google_auth";
    private static final String KEY_CONNECTED_GMAIL = "connected_gmail";
    private static final UUID SPP_UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private String pendingGeoOrigin;
    private GeolocationPermissions.Callback pendingGeoCallback;
    private ActivityResultLauncher<Intent> fileChooserLauncher;
    private ActivityResultLauncher<Intent> googleAccountPickerLauncher;
    private ActivityResultLauncher<String[]> permissionLauncher;

    private final Object thermalLock = new Object();
    private BluetoothSocket activeThermalSocket = null;
    private OutputStream activeThermalOutput = null;
    private String activeThermalName = "";
    private String activeThermalAddress = "";
    private String lastThermalError = "";

    private boolean hasBluetoothConnectPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return ContextCompat.checkSelfPermission(this, Manifest.permission.BLUETOOTH_CONNECT)
                == PackageManager.PERMISSION_GRANTED;
        }
        return true;
    }

    private void requestBluetoothPermissionsIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && permissionLauncher != null) {
            List<String> missing = new ArrayList<>();
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.BLUETOOTH_CONNECT)
                != PackageManager.PERMISSION_GRANTED) {
                missing.add(Manifest.permission.BLUETOOTH_CONNECT);
            }
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.BLUETOOTH_SCAN)
                != PackageManager.PERMISSION_GRANTED) {
                missing.add(Manifest.permission.BLUETOOTH_SCAN);
            }
            if (!missing.isEmpty()) {
                runOnUiThread(() -> permissionLauncher.launch(missing.toArray(new String[0])));
            }
        }
    }

    private boolean hasFineLocationPermission() {
        return ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION)
            == PackageManager.PERMISSION_GRANTED;
    }

    private boolean hasCoarseLocationPermission() {
        return ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION)
            == PackageManager.PERMISSION_GRANTED;
    }

    private boolean hasAnyLocationPermission() {
        return hasFineLocationPermission() || hasCoarseLocationPermission();
    }

    private boolean isLocationServiceEnabled() {
        try {
            LocationManager lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
            if (lm == null) return false;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                return lm.isLocationEnabled();
            }
            boolean gps = false;
            boolean network = false;
            try {
                gps = lm.isProviderEnabled(LocationManager.GPS_PROVIDER);
            } catch (Exception ignored) {
            }
            try {
                network = lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
            } catch (Exception ignored) {
            }
            return gps || network;
        } catch (Exception ignored) {
            return false;
        }
    }

    private void requestLocationPermissionsIfNeeded() {
        if (permissionLauncher == null) return;
        List<String> missing = new ArrayList<>();
        if (!hasFineLocationPermission()) {
            missing.add(Manifest.permission.ACCESS_FINE_LOCATION);
        }
        if (!hasCoarseLocationPermission()) {
            missing.add(Manifest.permission.ACCESS_COARSE_LOCATION);
        }
        if (!missing.isEmpty()) {
            runOnUiThread(() -> permissionLauncher.launch(missing.toArray(new String[0])));
        }
    }

    private class AndroidLocationBridge {
        @JavascriptInterface
        public boolean isSupported() {
            return true;
        }

        @JavascriptInterface
        public boolean hasLocationPermission() {
            return hasAnyLocationPermission();
        }

        @JavascriptInterface
        public boolean isGpsEnabled() {
            return isLocationServiceEnabled();
        }

        @JavascriptInterface
        public String getLocationStatus() {
            JSONObject out = new JSONObject();
            try {
                LocationManager lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
                boolean gps = false;
                boolean network = false;
                if (lm != null) {
                    try {
                        gps = lm.isProviderEnabled(LocationManager.GPS_PROVIDER);
                    } catch (Exception ignored) {
                    }
                    try {
                        network = lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
                    } catch (Exception ignored) {
                    }
                }
                boolean enabled = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? (lm != null && lm.isLocationEnabled())
                    : (gps || network);
                boolean fine = hasFineLocationPermission();
                boolean coarse = hasCoarseLocationPermission();
                out.put("supported", lm != null);
                out.put("fineGranted", fine);
                out.put("coarseGranted", coarse);
                out.put("hasPermission", fine || coarse);
                out.put("gpsProviderEnabled", gps);
                out.put("networkProviderEnabled", network);
                out.put("isLocationEnabled", enabled);
            } catch (Exception ignored) {
                try {
                    out.put("supported", false);
                    out.put("hasPermission", false);
                    out.put("isLocationEnabled", false);
                } catch (Exception ignored2) {
                }
            }
            return out.toString();
        }

        @JavascriptInterface
        public void requestLocationPermissions() {
            requestLocationPermissionsIfNeeded();
        }

        @JavascriptInterface
        public void openLocationSettings() {
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS);
                    startActivity(intent);
                } catch (Exception ignored) {
                    try {
                        Intent fallback = new Intent(Settings.ACTION_SETTINGS);
                        startActivity(fallback);
                    } catch (Exception ignored2) {
                    }
                }
            });
        }
    }

    private class AndroidHapticsBridge {
        @JavascriptInterface
        public void impact(String style) {
            if (webView == null) return;
            final String safeStyle = style != null ? style.toLowerCase(Locale.ROOT) : "light";
            runOnUiThread(() -> {
                if (webView == null) return;
                int constant = HapticFeedbackConstants.KEYBOARD_TAP;
                if ("medium".equals(safeStyle)) {
                    constant = HapticFeedbackConstants.CONTEXT_CLICK;
                } else if ("success".equals(safeStyle)) {
                    constant = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                        ? HapticFeedbackConstants.CONFIRM
                        : HapticFeedbackConstants.VIRTUAL_KEY;
                } else if ("warning".equals(safeStyle)) {
                    constant = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                        ? HapticFeedbackConstants.REJECT
                        : HapticFeedbackConstants.LONG_PRESS;
                }
                webView.performHapticFeedback(
                    constant,
                    HapticFeedbackConstants.FLAG_IGNORE_GLOBAL_SETTING
                );
            });
        }
    }

    private void closeThermalSocketLocked() {
        try {
            if (activeThermalOutput != null) {
                activeThermalOutput.close();
            }
        } catch (Exception ignored) {
        }
        try {
            if (activeThermalSocket != null) {
                activeThermalSocket.close();
            }
        } catch (Exception ignored) {
        }
        activeThermalOutput = null;
        activeThermalSocket = null;
        activeThermalName = "";
        activeThermalAddress = "";
    }

    private static boolean looksLikeThermalPrinter(String name) {
        if (name == null) return false;
        String lower = name.toLowerCase(Locale.ROOT);
        return lower.contains("rpp")
            || lower.contains("mpt")
            || lower.contains("eppos")
            || lower.contains("panda")
            || lower.contains("xprinter")
            || lower.contains("xp-")
            || lower.contains("zjiang")
            || lower.contains("zj-")
            || lower.contains("vsc")
            || lower.contains("kassen")
            || lower.contains("blueprint")
            || lower.contains("printer")
            || lower.contains("thermal")
            || lower.contains("pos");
    }

    private class AndroidThermalBridge {
        @JavascriptInterface
        public boolean isSupported() {
            return BluetoothAdapter.getDefaultAdapter() != null;
        }

        @JavascriptInterface
        public boolean hasBluetoothPermission() {
            return hasBluetoothConnectPermission();
        }

        @JavascriptInterface
        public void requestPermissions() {
            requestBluetoothPermissionsIfNeeded();
        }

        @JavascriptInterface
        public String getStatus() {
            synchronized (thermalLock) {
                JSONObject out = new JSONObject();
                try {
                    boolean connected = activeThermalSocket != null
                        && activeThermalSocket.isConnected()
                        && activeThermalOutput != null;
                    out.put("connected", connected);
                    out.put("deviceName", connected ? activeThermalName : "");
                    out.put("deviceAddress", connected ? activeThermalAddress : "");
                    out.put("lastError", lastThermalError);
                    out.put("hasPermission", hasBluetoothConnectPermission());
                } catch (Exception ignored) {
                }
                return out.toString();
            }
        }

        @JavascriptInterface
        @SuppressLint("MissingPermission")
        public String listPairedPrinters() {
            JSONObject out = new JSONObject();
            JSONArray list = new JSONArray();
            try {
                BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
                if (adapter == null) {
                    out.put("ok", false);
                    out.put("error", "Perangkat Android ini tidak memiliki adapter Bluetooth.");
                    out.put("printers", list);
                    return out.toString();
                }
                if (!adapter.isEnabled()) {
                    out.put("ok", false);
                    out.put("error", "Bluetooth belum aktif. Nyalakan Bluetooth Android terlebih dahulu.");
                    out.put("printers", list);
                    return out.toString();
                }
                if (!hasBluetoothConnectPermission()) {
                    requestBluetoothPermissionsIfNeeded();
                    out.put("ok", false);
                    out.put("error", "Izin Bluetooth Android diperlukan. Setujui dialog izin lalu tekan tombol lagi.");
                    out.put("printers", list);
                    return out.toString();
                }

                Set<BluetoothDevice> bonded = adapter.getBondedDevices();
                List<BluetoothDevice> sorted = bonded != null ? new ArrayList<>(bonded) : Collections.emptyList();
                sorted.sort((a, b) -> {
                    boolean la = looksLikeThermalPrinter(a.getName());
                    boolean lb = looksLikeThermalPrinter(b.getName());
                    if (la != lb) return la ? -1 : 1;
                    String na = a.getName() != null ? a.getName() : "";
                    String nb = b.getName() != null ? b.getName() : "";
                    return na.compareToIgnoreCase(nb);
                });

                for (BluetoothDevice dev : sorted) {
                    JSONObject item = new JSONObject();
                    String name = dev.getName() != null && !dev.getName().trim().isEmpty()
                        ? dev.getName().trim()
                        : "Bluetooth Device";
                    item.put("name", name);
                    item.put("address", dev.getAddress());
                    item.put("isPrinterLikely", looksLikeThermalPrinter(name));
                    list.put(item);
                }
                out.put("ok", true);
                out.put("printers", list);
            } catch (Exception e) {
                try {
                    out.put("ok", false);
                    out.put("error", e.getMessage() != null ? e.getMessage() : "Gagal membaca daftar printer Bluetooth.");
                    out.put("printers", list);
                } catch (Exception ignored) {
                }
            }
            return out.toString();
        }

        @JavascriptInterface
        @SuppressLint("MissingPermission")
        public String connectPrinter(final String targetAddress) {
            synchronized (thermalLock) {
                JSONObject out = new JSONObject();
                try {
                    BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
                    if (adapter == null) {
                        throw new IllegalStateException("Adapter Bluetooth tidak tersedia.");
                    }
                    if (!adapter.isEnabled()) {
                        throw new IllegalStateException("Bluetooth belum aktif. Aktifkan Bluetooth terlebih dahulu.");
                    }
                    if (!hasBluetoothConnectPermission()) {
                        requestBluetoothPermissionsIfNeeded();
                        throw new SecurityException("Izin Bluetooth diperlukan. Izinkan akses Bluetooth lalu coba lagi.");
                    }

                    String addr = targetAddress != null ? targetAddress.trim() : "";
                    BluetoothDevice chosen = null;
                    Set<BluetoothDevice> bonded = adapter.getBondedDevices();
                    if (bonded != null) {
                        for (BluetoothDevice dev : bonded) {
                            if (!addr.isEmpty() && dev.getAddress().equalsIgnoreCase(addr)) {
                                chosen = dev;
                                break;
                            }
                        }
                        if (chosen == null && addr.isEmpty()) {
                            for (BluetoothDevice dev : bonded) {
                                if (looksLikeThermalPrinter(dev.getName())) {
                                    chosen = dev;
                                    break;
                                }
                            }
                            if (chosen == null && bonded.size() == 1) {
                                chosen = bonded.iterator().next();
                            }
                        }
                    }

                    if (chosen == null) {
                        throw new IllegalStateException(
                            addr.isEmpty()
                                ? "Tidak ditemukan printer thermal ter-pair otomatis. Pair printer di Pengaturan Bluetooth Android lalu pilih perangkatnya."
                                : "Printer dengan alamat " + addr + " belum ter-pair di Android."
                        );
                    }

                    if (activeThermalSocket != null
                        && activeThermalSocket.isConnected()
                        && chosen.getAddress().equalsIgnoreCase(activeThermalAddress)
                        && activeThermalOutput != null) {
                        out.put("ok", true);
                        out.put("deviceName", activeThermalName);
                        out.put("deviceAddress", activeThermalAddress);
                        return out.toString();
                    }

                    closeThermalSocketLocked();
                    try {
                        adapter.cancelDiscovery();
                    } catch (Exception ignored) {
                    }

                    BluetoothSocket socket = chosen.createRfcommSocketToServiceRecord(SPP_UUID);
                    socket.connect();
                    OutputStream os = socket.getOutputStream();

                    activeThermalSocket = socket;
                    activeThermalOutput = os;
                    activeThermalName = chosen.getName() != null && !chosen.getName().trim().isEmpty()
                        ? chosen.getName().trim()
                        : chosen.getAddress();
                    activeThermalAddress = chosen.getAddress();
                    lastThermalError = "";

                    out.put("ok", true);
                    out.put("deviceName", activeThermalName);
                    out.put("deviceAddress", activeThermalAddress);
                } catch (Exception e) {
                    closeThermalSocketLocked();
                    String msg = e.getMessage() != null ? e.getMessage() : "Gagal terhubung ke printer Bluetooth.";
                    lastThermalError = msg;
                    try {
                        out.put("ok", false);
                        out.put("error", msg);
                    } catch (Exception ignored) {
                    }
                }
                return out.toString();
            }
        }

        @JavascriptInterface
        public String disconnectPrinter() {
            synchronized (thermalLock) {
                closeThermalSocketLocked();
                lastThermalError = "";
                return "{\"ok\":true}";
            }
        }

        @JavascriptInterface
        public String printEscPosBase64(final String addressOrEmpty, final String base64Payload) {
            synchronized (thermalLock) {
                JSONObject out = new JSONObject();
                try {
                    String preferredAddr = addressOrEmpty != null ? addressOrEmpty.trim() : "";
                    boolean needReconnect = activeThermalSocket == null
                        || !activeThermalSocket.isConnected()
                        || activeThermalOutput == null
                        || (!preferredAddr.isEmpty() && !preferredAddr.equalsIgnoreCase(activeThermalAddress));

                    if (needReconnect) {
                        String connRaw = connectPrinter(!preferredAddr.isEmpty() ? preferredAddr : activeThermalAddress);
                        JSONObject connJson = new JSONObject(connRaw);
                        if (!connJson.optBoolean("ok", false)) {
                            out.put("ok", false);
                            out.put("error", connJson.optString("error", "Printer Bluetooth belum terhubung."));
                            return out.toString();
                        }
                    }

                    byte[] bytes = Base64.decode(base64Payload, Base64.DEFAULT);
                    int chunkSize = 512;
                    for (int offset = 0; offset < bytes.length; offset += chunkSize) {
                        int len = Math.min(chunkSize, bytes.length - offset);
                        activeThermalOutput.write(bytes, offset, len);
                        activeThermalOutput.flush();
                        if (offset + len < bytes.length) {
                            Thread.sleep(15);
                        }
                    }
                    lastThermalError = "";
                    out.put("ok", true);
                    out.put("deviceName", activeThermalName);
                    out.put("deviceAddress", activeThermalAddress);
                } catch (Exception e) {
                    closeThermalSocketLocked();
                    String msg = e.getMessage() != null ? e.getMessage() : "Gagal mengirim ESC/POS ke printer thermal.";
                    lastThermalError = msg;
                    try {
                        out.put("ok", false);
                        out.put("error", msg);
                    } catch (Exception ignored) {
                    }
                }
                return out.toString();
            }
        }
    }

    private class AndroidPrintBridge {
        @JavascriptInterface
        public void printDocument(final String jobTitle) {
            runOnUiThread(() -> {
                if (webView == null || isFinishing() || isDestroyed()) return;
                PrintManager printManager = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                if (printManager == null) return;
                String safeTitle = (jobTitle != null && !jobTitle.trim().isEmpty())
                    ? jobTitle.trim()
                    : "ReShoes Technician";
                PrintDocumentAdapter adapter = webView.createPrintDocumentAdapter(safeTitle);
                printManager.print(safeTitle, adapter, new PrintAttributes.Builder().build());
            });
        }
    }

    private class AndroidNetworkBridge {
        private final String defaultServerUrl;

        AndroidNetworkBridge(String defaultServerUrl) {
            this.defaultServerUrl = defaultServerUrl != null ? defaultServerUrl.trim() : "";
        }

        @JavascriptInterface
        public String getDefaultServerUrl() {
            return this.defaultServerUrl;
        }

        @JavascriptInterface
        public String probeHealth(final String endpointUrl) {
            JSONObject out = new JSONObject();
            HttpURLConnection conn = null;
            try {
                if (endpointUrl == null || (!endpointUrl.startsWith("http://") && !endpointUrl.startsWith("https://"))) {
                    out.put("ok", false);
                    out.put("errorType", "IllegalArgumentException");
                    out.put("errorMessage", "URL harus diawali http:// atau https://");
                    return out.toString();
                }

                URL url = new URL(endpointUrl);
                conn = (HttpURLConnection) url.openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(5000);
                conn.setReadTimeout(5000);
                conn.setRequestMethod("GET");
                conn.setRequestProperty("Accept", "application/json");

                int status = conn.getResponseCode();
                String location = conn.getHeaderField("Location");
                String corsOrigin = conn.getHeaderField("Access-Control-Allow-Origin");

                InputStream stream = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
                StringBuilder body = new StringBuilder();
                if (stream != null) {
                    try (BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
                        char[] buf = new char[256];
                        int read = reader.read(buf);
                        if (read > 0) {
                            body.append(buf, 0, read);
                        }
                    }
                }

                out.put("ok", status >= 200 && status < 300);
                out.put("statusCode", status);
                if (location != null) out.put("location", location);
                if (corsOrigin != null) out.put("corsOrigin", corsOrigin);
                out.put("body", body.toString());
            } catch (Exception e) {
                try {
                    out.put("ok", false);
                    out.put("errorType", e.getClass().getSimpleName());
                    out.put("errorMessage", e.getMessage() != null ? e.getMessage() : e.toString());
                } catch (Exception ignored) {
                    return "{\"ok\":false}";
                }
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
            return out.toString();
        }

        @JavascriptInterface
        public boolean openExternalBrowser(String targetUrl) {
            if (targetUrl == null) return false;
            final String clean = targetUrl.trim();
            if (!clean.startsWith("https://")) return false;
            try {
                final Uri uri = Uri.parse(clean);
                String scheme = uri.getScheme();
                if (scheme == null || !"https".equalsIgnoreCase(scheme) || uri.getHost() == null || uri.getHost().isEmpty()) {
                    return false;
                }
                Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                intent.addCategory(Intent.CATEGORY_BROWSABLE);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) return;
                    try {
                        startActivity(intent);
                    } catch (Exception ignored) {
                    }
                });
                return true;
            } catch (Exception ignored) {
                return false;
            }
        }
    }

    private void emitAndroidGoogleAuthResult(JSONObject payload) {
        if (webView == null || isFinishing() || isDestroyed()) return;
        final String jsonLiteral = JSONObject.quote(payload.toString());
        runOnUiThread(() -> {
            if (webView == null || isFinishing() || isDestroyed()) return;
            webView.evaluateJavascript(
                "if (typeof window.__RESHOES_ON_ANDROID_GOOGLE_AUTH__ === 'function') { window.__RESHOES_ON_ANDROID_GOOGLE_AUTH__(JSON.parse(" + jsonLiteral + ")); }",
                null
            );
        });
    }

    private class AndroidGoogleAuthBridge {
        @JavascriptInterface
        public boolean isSupported() {
            return true;
        }

        @JavascriptInterface
        public String getConnectedAccount() {
            JSONObject out = new JSONObject();
            try {
                SharedPreferences prefs = getSharedPreferences(PREFS_GOOGLE_AUTH, Context.MODE_PRIVATE);
                String savedEmail = prefs.getString(KEY_CONNECTED_GMAIL, "");
                boolean hasEmail = savedEmail != null && !savedEmail.trim().isEmpty();
                out.put("connected", hasEmail);
                out.put("email", hasEmail ? savedEmail.trim().toLowerCase(Locale.ROOT) : "");
                out.put("accountType", "com.google");
                out.put("packageName", getPackageName());
            } catch (Exception ignored) {
            }
            return out.toString();
        }

        @JavascriptInterface
        public void choosePhoneGoogleAccount() {
            runOnUiThread(() -> {
                try {
                    if (googleAccountPickerLauncher == null) {
                        JSONObject err = new JSONObject();
                        err.put("ok", false);
                        err.put("error", "Pemilih akun Gmail Android belum siap.");
                        emitAndroidGoogleAuthResult(err);
                        return;
                    }
                    Intent intent = AccountManager.newChooseAccountIntent(
                        null,
                        null,
                        new String[]{"com.google"},
                        "Pilih akun Gmail di HP untuk masuk ke ReShoes Banjarbaru",
                        null,
                        null,
                        null
                    );
                    googleAccountPickerLauncher.launch(intent);
                } catch (Exception e) {
                    try {
                        JSONObject err = new JSONObject();
                        err.put("ok", false);
                        err.put("error", e.getMessage() != null ? e.getMessage() : "Gagal membuka akun Gmail di HP.");
                        emitAndroidGoogleAuthResult(err);
                    } catch (Exception ignored) {
                    }
                }
            });
        }

        @JavascriptInterface
        public String disconnectAccount() {
            SharedPreferences prefs = getSharedPreferences(PREFS_GOOGLE_AUTH, Context.MODE_PRIVATE);
            prefs.edit().remove(KEY_CONNECTED_GMAIL).apply();
            return "{\"ok\":true}";
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(@Nullable Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        permissionLauncher = registerForActivityResult(
            new ActivityResultContracts.RequestMultiplePermissions(),
            results -> {
                if (pendingGeoCallback != null && pendingGeoOrigin != null) {
                    boolean granted = hasAnyLocationPermission();
                    GeolocationPermissions.Callback cb = pendingGeoCallback;
                    String orig = pendingGeoOrigin;
                    pendingGeoCallback = null;
                    pendingGeoOrigin = null;
                    cb.invoke(orig, granted, false);
                }
            }
        );

        fileChooserLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> {
                if (filePathCallback == null) return;
                Uri[] results = null;
                Intent data = result.getData();
                if (result.getResultCode() == Activity.RESULT_OK && data != null) {
                    ClipData clipData = data.getClipData();
                    if (clipData != null && clipData.getItemCount() > 0) {
                        results = new Uri[clipData.getItemCount()];
                        for (int i = 0; i < clipData.getItemCount(); i++) {
                            results[i] = clipData.getItemAt(i).getUri();
                        }
                    } else if (data.getData() != null) {
                        results = new Uri[] { data.getData() };
                    } else {
                        results = WebChromeClient.FileChooserParams.parseResult(
                            result.getResultCode(),
                            data
                        );
                    }
                }
                filePathCallback.onReceiveValue(results);
                filePathCallback = null;
            }
        );

        googleAccountPickerLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> {
                JSONObject out = new JSONObject();
                try {
                    if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
                        String email = result.getData().getStringExtra(AccountManager.KEY_ACCOUNT_NAME);
                        String accountType = result.getData().getStringExtra(AccountManager.KEY_ACCOUNT_TYPE);
                        String cleanEmail = email != null ? email.trim().toLowerCase(Locale.ROOT) : "";
                        if (!cleanEmail.isEmpty()) {
                            getSharedPreferences(PREFS_GOOGLE_AUTH, Context.MODE_PRIVATE)
                                .edit()
                                .putString(KEY_CONNECTED_GMAIL, cleanEmail)
                                .apply();
                            out.put("ok", true);
                            out.put("email", cleanEmail);
                            out.put("accountType", accountType != null ? accountType : "com.google");
                            out.put("packageName", getPackageName());
                        } else {
                            out.put("ok", false);
                            out.put("error", "Akun Gmail tidak ditemukan di perangkat.");
                        }
                    } else {
                        out.put("ok", false);
                        out.put("cancelled", true);
                        out.put("error", "Pemilihan akun Gmail di HP dibatalkan.");
                    }
                } catch (Exception e) {
                    try {
                        out.put("ok", false);
                        out.put("error", e.getMessage() != null ? e.getMessage() : "Gagal membaca akun Gmail HP.");
                    } catch (Exception ignored) {
                    }
                }
                emitAndroidGoogleAuthResult(out);
            }
        );

        webView = new WebView(this);
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setOverScrollMode(View.OVER_SCROLL_ALWAYS);
        setContentView(webView);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setGeolocationEnabled(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setLoadsImagesAutomatically(true);
        settings.setAllowFileAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);

        final String defaultServerUrl = getString(R.string.default_server_url);
        webView.addJavascriptInterface(new AndroidGoogleAuthBridge(), "__RESHOES_GOOGLE_AUTH_BRIDGE__");
        webView.addJavascriptInterface(new AndroidThermalBridge(), "__RESHOES_THERMAL_BRIDGE__");
        webView.addJavascriptInterface(new AndroidPrintBridge(), "__RESHOES_PRINT_BRIDGE__");
        webView.addJavascriptInterface(new AndroidLocationBridge(), "__RESHOES_LOCATION_BRIDGE__");
        webView.addJavascriptInterface(new AndroidNetworkBridge(defaultServerUrl), "__RESHOES_NET_BRIDGE__");
        webView.addJavascriptInterface(new AndroidHapticsBridge(), "__RESHOES_HAPTICS_BRIDGE__");

        final WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
            .addPathHandler("/", new WebViewAssetLoader.AssetsPathHandler(this))
            .build();

        webView.setWebViewClient(new WebViewClient() {
            @Nullable
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (ASSET_HOST.equals(url.getHost())) {
                    WebResourceResponse res = assetLoader.shouldInterceptRequest(url);
                    if (res != null) return res;
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (ASSET_HOST.equals(uri.getHost())) {
                    return false;
                }
                String path = uri.getPath() != null ? uri.getPath() : "";
                if (path.startsWith("/__/auth/handler")) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(defaultServerUrl != null && !defaultServerUrl.trim().isEmpty() ? defaultServerUrl.trim() : "https://reshoesbanjarbaru.ai.studio")));
                    } catch (Exception ignored) {
                    }
                    return true;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {
                    return false;
                }
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                String safeDefaultUrl = JSONObject.quote(defaultServerUrl != null ? defaultServerUrl.trim() : "");
                String bridgeInit =
                    "window.__RESHOES_NATIVE_APK__ = true;" +
                    "window.__RESHOES_DEFAULT_SERVER_URL__ = " + safeDefaultUrl + ";" +
                    "(function(){" +
                    "  var hosts = [" + safeDefaultUrl + ", 'https://firebasestorage.googleapis.com'];" +
                    "  for (var i = 0; i < hosts.length; i++) {" +
                    "    var h = hosts[i]; if (!h) continue;" +
                    "    if (!document.querySelector('link[rel=\"preconnect\"][href=\"' + h + '\"]')) {" +
                    "      var l = document.createElement('link'); l.rel = 'preconnect'; l.href = h; l.crossOrigin = 'anonymous'; document.head.appendChild(l);" +
                    "      var d = document.createElement('link'); d.rel = 'dns-prefetch'; d.href = h; document.head.appendChild(d);" +
                    "    }" +
                    "  }" +
                    "})();" +
                    "if (window.__RESHOES_PRINT_BRIDGE__) {" +
                    "  window.print = function() {" +
                    "    window.__RESHOES_PRINT_BRIDGE__.printDocument(document.title || 'ReShoes Banjarbaru');" +
                    "  };" +
                    "}";
                view.evaluateJavascript(bridgeInit, null);
                super.onPageFinished(view, url);
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                Uri origin = request.getOrigin();
                if (origin != null && ASSET_HOST.equals(origin.getHost())) {
                    List<String> granted = new ArrayList<>();
                    boolean needsCameraPermission = false;
                    for (String res : request.getResources()) {
                        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)) {
                            if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.CAMERA)
                                == PackageManager.PERMISSION_GRANTED) {
                                granted.add(res);
                            } else {
                                needsCameraPermission = true;
                            }
                        }
                    }
                    if (!granted.isEmpty()) {
                        request.grant(granted.toArray(new String[0]));
                        return;
                    }
                    if (needsCameraPermission && permissionLauncher != null) {
                        runOnUiThread(() -> permissionLauncher.launch(new String[] { Manifest.permission.CAMERA }));
                    }
                }
                request.deny();
            }

            @Override
            public void onGeolocationPermissionsShowPrompt(
                final String origin,
                final GeolocationPermissions.Callback callback
            ) {
                if (hasAnyLocationPermission()) {
                    callback.invoke(origin, true, false);
                    return;
                }
                if (permissionLauncher != null) {
                    if (pendingGeoCallback != null && pendingGeoOrigin != null) {
                        pendingGeoCallback.invoke(pendingGeoOrigin, false, false);
                    }
                    pendingGeoOrigin = origin;
                    pendingGeoCallback = callback;
                    runOnUiThread(() -> permissionLauncher.launch(new String[] {
                        Manifest.permission.ACCESS_FINE_LOCATION,
                        Manifest.permission.ACCESS_COARSE_LOCATION
                    }));
                    return;
                }
                callback.invoke(origin, false, false);
            }

            @Override
            public boolean onShowFileChooser(
                WebView webView,
                ValueCallback<Uri[]> callback,
                FileChooserParams fileChooserParams
            ) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                try {
                    // Request missing runtime media/camera permissions proactively (non-blocking)
                    List<String> missingPerms = new ArrayList<>();
                    if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.CAMERA)
                        != PackageManager.PERMISSION_GRANTED) {
                        missingPerms.add(Manifest.permission.CAMERA);
                    }
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                        if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.READ_MEDIA_IMAGES)
                            != PackageManager.PERMISSION_GRANTED) {
                            missingPerms.add(Manifest.permission.READ_MEDIA_IMAGES);
                        }
                    } else if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.READ_EXTERNAL_STORAGE)
                        != PackageManager.PERMISSION_GRANTED) {
                        missingPerms.add(Manifest.permission.READ_EXTERNAL_STORAGE);
                    }
                    if (!missingPerms.isEmpty() && permissionLauncher != null) {
                        runOnUiThread(() -> permissionLauncher.launch(missingPerms.toArray(new String[0])));
                    }

                    Intent baseIntent = fileChooserParams.createIntent();
                    Intent chooser = Intent.createChooser(baseIntent, "Pilih atau Ambil Foto Sepatu");
                    fileChooserLauncher.launch(chooser);
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
                return true;
            }
        });

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (webView == null) {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                    return;
                }
                final OnBackPressedCallback self = this;
                webView.evaluateJavascript(
                    "(function(){ return typeof window.__RESHOES_HANDLE_ANDROID_BACK__ === 'function' ? Boolean(window.__RESHOES_HANDLE_ANDROID_BACK__()) : false; })()",
                    value -> {
                        if ("true".equals(value)) {
                            return;
                        }
                        if (webView != null && webView.canGoBack()) {
                            webView.goBack();
                        } else {
                            self.setEnabled(false);
                            getOnBackPressedDispatcher().onBackPressed();
                        }
                    }
                );
            }
        });

        webView.loadUrl("https://" + ASSET_HOST + "/index.html");
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.post(() -> {
                if (webView != null) {
                    webView.evaluateJavascript("window.dispatchEvent(new Event('reshoes:app-resume'));", null);
                }
            });
        }
    }

    @Override
    protected void onDestroy() {
        synchronized (thermalLock) {
            closeThermalSocketLocked();
        }
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
