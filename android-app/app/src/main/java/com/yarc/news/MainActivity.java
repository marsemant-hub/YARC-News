package com.yarc.news;

import android.annotation.SuppressLint;
import android.graphics.Color;
import android.graphics.drawable.ClipDrawable;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Message;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;

public class MainActivity extends AppCompatActivity {
    private WebView webView;
    private SwipeRefreshLayout swipeRefresh;

    // Dedicated native built-in browser overlay (clean full-screen, keeps main YARC News state/scroll intact!)
    private LinearLayout browserOverlay;
    private WebView browserWebView;
    private ProgressBar browserProgress;

    private String appHost = "";
    private String startUrl = "";

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, false);
        window.setStatusBarColor(Color.parseColor("#0b0f17"));
        window.setNavigationBarColor(Color.parseColor("#0b0f17"));
        WindowInsetsControllerCompat insetsController = WindowCompat.getInsetsController(window, window.getDecorView());
        if (insetsController != null) {
            insetsController.setAppearanceLightStatusBars(false);
            insetsController.setAppearanceLightNavigationBars(false);
        }

        startUrl = BuildConfig.YARC_URL;
        if (!startUrl.contains("apk=1")) {
            startUrl += (startUrl.contains("?") ? "&apk=1" : "?apk=1");
        }
        if (!startUrl.contains("native_insets=1")) {
            startUrl += "&native_insets=1";
        }
        try {
            Uri baseUri = Uri.parse(startUrl);
            appHost = baseUri.getHost() != null ? baseUri.getHost().toLowerCase() : "";
        } catch (Exception ignored) {
        }

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#0b0f17"));

        // Layer 0: Main YARC News WebView + SwipeRefresh
        swipeRefresh = new SwipeRefreshLayout(this);
        swipeRefresh.setColorSchemeColors(Color.parseColor("#38bdf8"));
        swipeRefresh.setProgressBackgroundColorSchemeColor(Color.parseColor("#111722"));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#0b0f17"));
        configureWebSettings(webView.getSettings(), true);
        webView.addJavascriptInterface(new NativeBrowserBridge(), "YarcNativeBrowser");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";
                if (!"http".equals(scheme) && !"https".equals(scheme)) {
                    return true;
                }
                String host = uri.getHost() != null ? uri.getHost().toLowerCase() : "";
                boolean isExternal = !appHost.isEmpty() && !host.equals(appHost);
                if (isExternal) {
                    openBuiltInBrowser(uri.toString(), host);
                    return true;
                }
                return false;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                swipeRefresh.setRefreshing(false);
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                return captureWindowAndOpenInBuiltInBrowser(resultMsg);
            }
        });

        webView.setOnScrollChangeListener((View v, int scrollX, int scrollY, int oldX, int oldY) ->
                swipeRefresh.setEnabled(scrollY == 0));

        swipeRefresh.setOnRefreshListener(() -> webView.reload());
        swipeRefresh.addView(webView);
        root.addView(swipeRefresh, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        // Layer 1: Dedicated Native Built-In Browser Overlay
        browserOverlay = buildBuiltInBrowserOverlay();
        browserOverlay.setVisibility(View.GONE);
        root.addView(browserOverlay, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        setContentView(root);

        // Apply guaranteed status bar height immediately, then refine with exact WindowInsets (Android 15+ edge-to-edge safe!)
        int fallbackTop = getStatusBarHeightFallback();
        root.setPadding(0, fallbackTop, 0, 0);
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, windowInsets) -> {
            Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            int safeTop = Math.max(bars.top, fallbackTop);
            v.setPadding(bars.left, safeTop, bars.right, bars.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        ViewCompat.requestApplyInsets(root);

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (browserOverlay.getVisibility() == View.VISIBLE) {
                    if (browserWebView.canGoBack()) {
                        browserWebView.goBack();
                    } else {
                        closeBuiltInBrowser();
                    }
                    return;
                }
                if (webView.canGoBack()) {
                    webView.goBack();
                } else {
                    finish();
                }
            }
        });

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(startUrl);
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebSettings(WebSettings settings, boolean appendAppUa) {
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportMultipleWindows(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        if (appendAppUa) {
            settings.setUserAgentString(settings.getUserAgentString() + " YARC-Android-APK");
        }
    }

    private LinearLayout buildBuiltInBrowserOverlay() {
        LinearLayout container = new LinearLayout(this);
        container.setOrientation(LinearLayout.VERTICAL);
        container.setBackgroundColor(Color.parseColor("#0b0f17"));
        container.setClickable(true);
        container.setFocusable(true);

        browserProgress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        browserProgress.setMax(100);
        ClipDrawable clip = new ClipDrawable(new ColorDrawable(Color.parseColor("#38bdf8")), Gravity.START, ClipDrawable.HORIZONTAL);
        browserProgress.setProgressDrawable(clip);
        browserProgress.setVisibility(View.GONE);

        browserWebView = new WebView(this);
        browserWebView.setBackgroundColor(Color.parseColor("#0b0f17"));
        configureWebSettings(browserWebView.getSettings(), false);
        browserWebView.getSettings().setBuiltInZoomControls(true);
        browserWebView.getSettings().setDisplayZoomControls(false);

        browserWebView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";
                if ("http".equals(scheme) || "https".equals(scheme)) {
                    return false; // Stay inside built-in browser!
                }
                return true;
            }
        });

        browserWebView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                if (newProgress >= 100) {
                    browserProgress.setVisibility(View.GONE);
                } else {
                    browserProgress.setVisibility(View.VISIBLE);
                    browserProgress.setProgress(newProgress);
                }
            }

            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                return captureWindowAndOpenInBuiltInBrowser(resultMsg);
            }
        });

        container.addView(browserProgress, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, dp(2)));
        container.addView(browserWebView, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));
        return container;
    }

    private boolean captureWindowAndOpenInBuiltInBrowser(Message resultMsg) {
        if (resultMsg == null || !(resultMsg.obj instanceof WebView.WebViewTransport)) {
            return false;
        }
        WebView tempWebView = new WebView(this);
        tempWebView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";
                if ("http".equals(scheme) || "https".equals(scheme)) {
                    openBuiltInBrowser(uri.toString(), uri.getHost() != null ? uri.getHost() : "");
                }
                view.destroy();
                return true;
            }
        });
        WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
        transport.setWebView(tempWebView);
        resultMsg.sendToTarget();
        return true;
    }

    private void openBuiltInBrowser(String url, String title) {
        if (url == null || (!url.startsWith("http://") && !url.startsWith("https://"))) return;
        runOnUiThread(() -> {
            browserProgress.setVisibility(View.VISIBLE);
            browserProgress.setProgress(15);
            browserOverlay.setVisibility(View.VISIBLE);
            browserWebView.stopLoading();
            browserWebView.clearHistory();
            browserWebView.loadUrl(url);
        });
    }

    private void closeBuiltInBrowser() {
        runOnUiThread(() -> {
            browserWebView.stopLoading();
            browserWebView.loadUrl("about:blank");
            browserWebView.clearHistory();
            browserProgress.setVisibility(View.GONE);
            browserOverlay.setVisibility(View.GONE);
        });
    }

    private class NativeBrowserBridge {
        @JavascriptInterface
        public void open(String url, String title) {
            openBuiltInBrowser(url, title);
        }
    }

    private int getStatusBarHeightFallback() {
        int resId = getResources().getIdentifier("status_bar_height", "dimen", "android");
        if (resId > 0) {
            return getResources().getDimensionPixelSize(resId);
        }
        return dp(28);
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics()));
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        webView.saveState(outState);
    }
}
