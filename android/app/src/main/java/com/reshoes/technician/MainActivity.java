package com.reshoes.technician;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.JavascriptInterface;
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
import androidx.webkit.WebViewAssetLoader;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

public class MainActivity extends AppCompatActivity {
    private static final String ASSET_HOST = "appassets.androidplatform.net";
    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private ActivityResultLauncher<Intent> fileChooserLauncher;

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

    private static class AndroidNetworkBridge {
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
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(@Nullable Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        fileChooserLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> {
                if (filePathCallback == null) return;
                Uri[] results = WebChromeClient.FileChooserParams.parseResult(
                    result.getResultCode(),
                    result.getData()
                );
                filePathCallback.onReceiveValue(results);
                filePathCallback = null;
            }
        );

        webView = new WebView(this);
        setContentView(webView);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);

        final String defaultServerUrl = getString(R.string.default_server_url);
        webView.addJavascriptInterface(new AndroidPrintBridge(), "__RESHOES_PRINT_BRIDGE__");
        webView.addJavascriptInterface(new AndroidNetworkBridge(defaultServerUrl), "__RESHOES_NET_BRIDGE__");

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
                    fileChooserLauncher.launch(fileChooserParams.createIntent());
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
                if (webView.canGoBack()) {
                    webView.goBack();
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                }
            }
        });

        webView.loadUrl("https://" + ASSET_HOST + "/index.html");
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
