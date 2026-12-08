package io.github.lucky7lee.tankclash;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.IntentSender;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.util.DisplayMetrics;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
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
import android.widget.Toast;

import androidx.annotation.NonNull;

import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.AdSize;
import com.google.android.gms.ads.AdView;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.interstitial.InterstitialAd;
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback;
import com.google.android.gms.ads.rewarded.RewardedAd;
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback;
import com.google.android.play.core.appupdate.AppUpdateInfo;
import com.google.android.play.core.appupdate.AppUpdateManager;
import com.google.android.play.core.appupdate.AppUpdateManagerFactory;
import com.google.android.play.core.appupdate.AppUpdateOptions;
import com.google.android.play.core.install.model.AppUpdateType;
import com.google.android.play.core.install.model.UpdateAvailability;

import java.io.IOException;
import java.io.InputStream;
import java.util.Locale;

public class MainActivity extends Activity {

    private static final String APP_START_URL = "https://appassets.androidplatform.net/assets/index.html";
    private static final int REQ_CODE_PLAY_UPDATE = 1042;

    // =========================================================================
    // Google AdMob Production Ad Unit IDs
    // =========================================================================
    private static final String ADMOB_BANNER_UNIT_ID = "ca-app-pub-6785485516818041/1382021853";
    private static final String ADMOB_INTERSTITIAL_UNIT_ID = "ca-app-pub-6785485516818041/6578508218";
    private static final String ADMOB_REWARDED_UNIT_ID = "ca-app-pub-6785485516818041/3652961979";

    private WebView webView;
    private FrameLayout bannerContainer;
    private AdView bannerAdView;
    private InterstitialAd interstitialAd;
    private RewardedAd rewardedAd;
    private AppUpdateManager appUpdateManager;
    private boolean updatePromptHandledThisSession = false;
    private boolean isLoadingInterstitial = false;
    private boolean isLoadingRewarded = false;
    private long lastBackPressTime = 0;
    private String appLang = "en";

    private String getLocalizedMsg(String key) {
        if ("ko".equals(appLang)) {
            if ("back_exit".equals(key)) return "뒤로 버튼을 한 번 더 누르면 게임을 종료합니다.";
            if ("reward_need_full".equals(key)) return "광고를 끝까지 시청해야 보급품을 받을 수 있습니다.";
            if ("reward_loading".equals(key)) return "광고를 불러오는 중입니다. 잠시 후 다시 시도해 주세요!";
            if ("update_title".equals(key)) return "새 버전 업데이트 안내";
            if ("update_body".equals(key)) return "탱크 클래시(Tank Clash)의 새로운 버전이 Google Play에 출시되었습니다. 지금 업데이트 화면으로 이동할까요?";
            if ("update_go".equals(key)) return "Google Play 업데이트";
            if ("update_later".equals(key)) return "나중에";
        } else if ("es".equals(appLang)) {
            if ("back_exit".equals(key)) return "Pulsa Atrás otra vez para salir del juego.";
            if ("reward_need_full".equals(key)) return "Mira el anuncio completo para recibir el suministro.";
            if ("reward_loading".equals(key)) return "Cargando anuncio. ¡Inténtalo de nuevo en un momento!";
            if ("update_title".equals(key)) return "Nueva actualización disponible";
            if ("update_body".equals(key)) return "Hay una nueva versión de Tank Clash disponible en Google Play. ¿Deseas ir a actualizar ahora?";
            if ("update_go".equals(key)) return "Actualizar en Play";
            if ("update_later".equals(key)) return "Más tarde";
        } else {
            if ("back_exit".equals(key)) return "Press Back again to exit the game.";
            if ("reward_need_full".equals(key)) return "Watch the full ad to receive your supply bonus.";
            if ("reward_loading".equals(key)) return "Loading ad. Please try again in a moment!";
            if ("update_title".equals(key)) return "Update Available";
            if ("update_body".equals(key)) return "A newer version of Tank Clash is available on Google Play. Would you like to update now?";
            if ("update_go".equals(key)) return "Update on Google Play";
            if ("update_later".equals(key)) return "Later";
        }
        return "";
    }

    private void initDefaultAppLanguage() {
        try {
            String lang = Locale.getDefault().getLanguage();
            if (lang != null) {
                String lower = lang.toLowerCase(Locale.ROOT);
                if (lower.startsWith("ko")) appLang = "ko";
                else if (lower.startsWith("es")) appLang = "es";
                else appLang = "en";
            }
        } catch (Exception ignored) {
            appLang = "en";
        }
    }

    private void openPlayStoreUpdatePage() {
        final String pkg = getPackageName();
        try {
            Intent marketIntent = new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + pkg));
            marketIntent.setPackage("com.android.vending");
            marketIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(marketIntent);
        } catch (Exception e1) {
            try {
                Intent webIntent = new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=" + pkg));
                webIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(webIntent);
            } catch (Exception ignored) {
            }
        }
    }

    private void showPlayStoreFallbackDialog() {
        if (isFinishing() || isDestroyed()) return;
        runOnUiThread(() -> {
            if (isFinishing() || isDestroyed()) return;
            try {
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle(getLocalizedMsg("update_title"))
                        .setMessage(getLocalizedMsg("update_body"))
                        .setCancelable(true)
                        .setPositiveButton(getLocalizedMsg("update_go"), (dialog, which) -> openPlayStoreUpdatePage())
                        .setNegativeButton(getLocalizedMsg("update_later"), (dialog, which) -> dialog.dismiss())
                        .show();
            } catch (Exception ignored) {
            }
        });
    }

    // Permanent Google Play In-App Update check on launch (automatically detects any future Play Store release!)
    private void checkForPlayStoreUpdate() {
        try {
            if (appUpdateManager == null) {
                appUpdateManager = AppUpdateManagerFactory.create(this);
            }
            appUpdateManager.getAppUpdateInfo().addOnSuccessListener(appUpdateInfo -> {
                if (isFinishing() || isDestroyed()) return;
                if (appUpdateInfo.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE) {
                    if (updatePromptHandledThisSession) return;
                    updatePromptHandledThisSession = true;
                    if (appUpdateInfo.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE)) {
                        try {
                            appUpdateManager.startUpdateFlowForResult(
                                    appUpdateInfo,
                                    MainActivity.this,
                                    AppUpdateOptions.newBuilder(AppUpdateType.IMMEDIATE).build(),
                                    REQ_CODE_PLAY_UPDATE
                            );
                        } catch (IntentSender.SendIntentException e) {
                            showPlayStoreFallbackDialog();
                        }
                    } else {
                        showPlayStoreFallbackDialog();
                    }
                }
            });
        } catch (Exception ignored) {
        }
    }

    private void resumeInProgressPlayUpdate() {
        if (appUpdateManager == null) return;
        try {
            appUpdateManager.getAppUpdateInfo().addOnSuccessListener(appUpdateInfo -> {
                if (isFinishing() || isDestroyed()) return;
                if (appUpdateInfo.updateAvailability() == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS) {
                    try {
                        appUpdateManager.startUpdateFlowForResult(
                                appUpdateInfo,
                                MainActivity.this,
                                AppUpdateOptions.newBuilder(AppUpdateType.IMMEDIATE).build(),
                                REQ_CODE_PLAY_UPDATE
                        );
                    } catch (IntentSender.SendIntentException ignored) {
                    }
                }
            });
        } catch (Exception ignored) {
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_CODE_PLAY_UPDATE && resultCode != RESULT_OK) {
            // If user backed out of Google Play immediate update screen, offer clean Play Store redirect option
            showPlayStoreFallbackDialog();
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        try {
            requestWindowFeature(Window.FEATURE_NO_TITLE);
        } catch (Exception ignored) {
        }
        super.onCreate(savedInstanceState);
        initDefaultAppLanguage();

        // Keep screen on during artillery battles and match dark navy theme
        try {
            Window window = getWindow();
            if (window != null) {
                window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                window.setStatusBarColor(Color.parseColor("#0B1220"));
                window.setNavigationBarColor(Color.parseColor("#0B1220"));
                window.getDecorView().setBackgroundColor(Color.parseColor("#0B1220"));
            }
        } catch (Exception ignored) {
        }

        LinearLayout rootLayout = new LinearLayout(this);
        rootLayout.setOrientation(LinearLayout.VERTICAL);
        rootLayout.setBackgroundColor(Color.parseColor("#0B1220"));
        rootLayout.setFitsSystemWindows(true);
        rootLayout.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#0B1220"));
        webView.setHorizontalScrollBarEnabled(false);
        webView.setVerticalScrollBarEnabled(false);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setTextZoom(100);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);

        // Expose native bridge for AdMob Banner / Interstitial / Rewarded Ads & Android detection
        webView.addJavascriptInterface(new TankClashBridge(), "TankClashAndroid");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if (request == null) {
                    return null;
                }
                Uri url = request.getUrl();
                if (url != null && "appassets.androidplatform.net".equals(url.getHost())) {
                    String path = url.getPath();
                    if (path != null && path.startsWith("/assets/")) {
                        String assetPath = path.substring("/assets/".length());
                        while (assetPath.startsWith("/")) {
                            assetPath = assetPath.substring(1);
                        }
                        if (assetPath.isEmpty() || assetPath.endsWith("/")) {
                            assetPath = "index.html";
                        }
                        try {
                            InputStream is = getAssets().open(assetPath);
                            String mime = getMimeType(assetPath);
                            String encoding = isBinaryMimeType(mime) ? null : "UTF-8";
                            return new WebResourceResponse(mime, encoding, is);
                        } catch (IOException e) {
                            return new WebResourceResponse("text/plain", "UTF-8", null);
                        }
                    }
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (request == null) {
                    return false;
                }
                Uri url = request.getUrl();
                if (url != null && "appassets.androidplatform.net".equals(url.getHost())) {
                    return false;
                }
                // Ignore background/iframe sub-resource navigations so ad or analytics frames never launch external intents
                if (!request.isForMainFrame()) {
                    return false;
                }
                if (url != null) {
                    String scheme = url.getScheme();
                    if ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)) {
                        try {
                            Intent browserIntent = new Intent(Intent.ACTION_VIEW, url);
                            startActivity(browserIntent);
                        } catch (Exception ignored) {
                        }
                    }
                }
                return true;
            }
        });

        webView.setWebChromeClient(new WebChromeClient());

        // 1. Add WebView taking all available height above the bottom banner
        LinearLayout.LayoutParams webParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1.0f
        );
        rootLayout.addView(webView, webParams);

        // 2. Add Bottom AdMob Banner Container (Shown on Menu / Setup / Lobby / Waiting Room)
        bannerContainer = new FrameLayout(this);
        bannerContainer.setBackgroundColor(Color.parseColor("#090F1C"));
        LinearLayout.LayoutParams bannerWrapParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        rootLayout.addView(bannerContainer, bannerWrapParams);

        setContentView(rootLayout);

        // Initialize AdMob SDK and preload Banner, Interstitial, and Rewarded Ads
        initAdMobAds();

        // Check Google Play for newer versions automatically on launch
        checkForPlayStoreUpdate();

        webView.loadUrl(APP_START_URL);
    }

    private void initAdMobAds() {
        try {
            MobileAds.initialize(this, initializationStatus -> {
                runOnUiThread(() -> {
                    setupBannerAd();
                    preloadInterstitialAd();
                    preloadRewardedAd();
                });
            });
        } catch (Exception ignored) {
        }
    }

    private int lastBannerWidthDp = -1;

    private AdSize getFullWidthAdaptiveBannerAdSize() {
        try {
            DisplayMetrics outMetrics = getResources().getDisplayMetrics();
            float density = outMetrics.density > 0 ? outMetrics.density : 1.0f;
            float adWidthPixels = bannerContainer != null ? bannerContainer.getWidth() : 0;
            if (adWidthPixels <= 0) {
                adWidthPixels = outMetrics.widthPixels;
            }
            int adWidthDp = Math.max(320, (int) (adWidthPixels / density));
            lastBannerWidthDp = adWidthDp;
            return AdSize.getCurrentOrientationAnchoredAdaptiveBannerAdSize(this, adWidthDp);
        } catch (Exception ignored) {
            return AdSize.BANNER;
        }
    }

    private void setupBannerAd() {
        if (bannerContainer == null) return;
        try {
            if (bannerAdView != null) {
                bannerAdView.destroy();
                bannerAdView = null;
            }
            bannerAdView = new AdView(this);
            bannerAdView.setAdUnitId(ADMOB_BANNER_UNIT_ID);
            AdSize adaptiveSize = getFullWidthAdaptiveBannerAdSize();
            bannerAdView.setAdSize(adaptiveSize);

            FrameLayout.LayoutParams adParams = new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                    Gravity.CENTER
            );
            bannerContainer.removeAllViews();
            bannerContainer.addView(bannerAdView, adParams);

            AdRequest adRequest = new AdRequest.Builder().build();
            bannerAdView.loadAd(adRequest);
        } catch (Exception ignored) {
        }
    }

    @Override
    public void onConfigurationChanged(@NonNull Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (bannerContainer != null) {
            bannerContainer.post(() -> {
                try {
                    DisplayMetrics dm = getResources().getDisplayMetrics();
                    float density = dm.density > 0 ? dm.density : 1.0f;
                    int curWidthDp = Math.max(320, (int) (dm.widthPixels / density));
                    if (curWidthDp != lastBannerWidthDp) {
                        setupBannerAd();
                    }
                } catch (Exception ignored) {
                }
            });
        }
    }

    private void preloadInterstitialAd() {
        if (isLoadingInterstitial || interstitialAd != null) return;
        isLoadingInterstitial = true;
        AdRequest adRequest = new AdRequest.Builder().build();
        InterstitialAd.load(
                this,
                ADMOB_INTERSTITIAL_UNIT_ID,
                adRequest,
                new InterstitialAdLoadCallback() {
                    @Override
                    public void onAdLoaded(@NonNull InterstitialAd ad) {
                        interstitialAd = ad;
                        isLoadingInterstitial = false;
                    }

                    @Override
                    public void onAdFailedToLoad(@NonNull LoadAdError loadAdError) {
                        interstitialAd = null;
                        isLoadingInterstitial = false;
                    }
                }
        );
    }

    private void preloadRewardedAd() {
        if (isLoadingRewarded || rewardedAd != null) return;
        isLoadingRewarded = true;
        AdRequest adRequest = new AdRequest.Builder().build();
        RewardedAd.load(
                this,
                ADMOB_REWARDED_UNIT_ID,
                adRequest,
                new RewardedAdLoadCallback() {
                    @Override
                    public void onAdLoaded(@NonNull RewardedAd ad) {
                        rewardedAd = ad;
                        isLoadingRewarded = false;
                        notifyJsRewardedState(true);
                    }

                    @Override
                    public void onAdFailedToLoad(@NonNull LoadAdError loadAdError) {
                        rewardedAd = null;
                        isLoadingRewarded = false;
                        notifyJsRewardedState(false);
                    }
                }
        );
    }

    private void notifyJsRewardedState(final boolean ready) {
        if (webView == null) return;
        webView.post(() -> {
            if (webView != null) {
                webView.evaluateJavascript(
                        "window.onNativeRewardedReady && window.onNativeRewardedReady(" + ready + ");",
                        null
                );
            }
        });
    }

    private void notifyJsInterstitialClosed(final String callbackId, final boolean shown) {
        if (webView == null) return;
        final String safeId = callbackId == null ? "" : callbackId.replace("'", "");
        webView.post(() -> {
            if (webView != null) {
                webView.evaluateJavascript(
                        "window.onNativeAdClosed && window.onNativeAdClosed('" + safeId + "', 'interstitial', " + shown + ");",
                        null
                );
            }
        });
    }

    private void notifyJsRewardEarned(final String rewardType, final boolean earned) {
        if (webView == null) return;
        final String safeType = rewardType == null ? "supply" : rewardType.replace("'", "");
        webView.post(() -> {
            if (webView != null) {
                webView.evaluateJavascript(
                        "window.onNativeRewardEarned && window.onNativeRewardEarned('" + safeType + "', " + earned + ");",
                        null
                );
            }
        });
    }

    private static boolean isBinaryMimeType(String mime) {
        if (mime == null) return true;
        return mime.startsWith("image/") || "application/octet-stream".equals(mime);
    }

    private static String getMimeType(String path) {
        String lower = path.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".html") || lower.endsWith(".htm")) return "text/html";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".json") || lower.endsWith(".webmanifest")) return "application/json";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".ico")) return "image/x-icon";
        return "application/octet-stream";
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        webView.evaluateJavascript(
                "(function(){ return !!(window.handleAndroidBack && window.handleAndroidBack()); })()",
                result -> {
                    if ("true".equals(result)) {
                        return;
                    }
                    long now = System.currentTimeMillis();
                    if (now - lastBackPressTime < 2000) {
                        finish();
                    } else {
                        lastBackPressTime = now;
                        Toast.makeText(
                                MainActivity.this,
                                getLocalizedMsg("back_exit"),
                                Toast.LENGTH_SHORT
                        ).show();
                    }
                }
        );
    }

    public class TankClashBridge {
        @JavascriptInterface
        public boolean isNativeApp() {
            return true;
        }

        @JavascriptInterface
        public String getDeviceLanguage() {
            try {
                return Locale.getDefault().toLanguageTag();
            } catch (Exception e) {
                return Locale.getDefault().getLanguage();
            }
        }

        @JavascriptInterface
        public void setAppLanguage(final String lang) {
            if ("ko".equals(lang) || "es".equals(lang) || "en".equals(lang)) {
                appLang = lang;
            } else {
                appLang = "en";
            }
        }

        @JavascriptInterface
        public void setBannerVisible(final boolean visible) {
            runOnUiThread(() -> {
                if (bannerContainer != null) {
                    bannerContainer.setVisibility(visible ? View.VISIBLE : View.GONE);
                }
            });
        }

        @JavascriptInterface
        public boolean isRewardedAdReady() {
            return rewardedAd != null;
        }

        @JavascriptInterface
        public void showInterstitialAd(final String callbackId) {
            runOnUiThread(() -> {
                if (interstitialAd != null) {
                    InterstitialAd adToShow = interstitialAd;
                    interstitialAd = null;
                    adToShow.setFullScreenContentCallback(new FullScreenContentCallback() {
                        @Override
                        public void onAdDismissedFullScreenContent() {
                            preloadInterstitialAd();
                            notifyJsInterstitialClosed(callbackId, true);
                        }

                        @Override
                        public void onAdFailedToShowFullScreenContent(@NonNull AdError adError) {
                            preloadInterstitialAd();
                            notifyJsInterstitialClosed(callbackId, false);
                        }
                    });
                    adToShow.show(MainActivity.this);
                } else {
                    preloadInterstitialAd();
                    notifyJsInterstitialClosed(callbackId, false);
                }
            });
        }

        @JavascriptInterface
        public void showRewardedAd(final String rewardType) {
            runOnUiThread(() -> {
                if (rewardedAd != null) {
                    RewardedAd adToShow = rewardedAd;
                    rewardedAd = null;
                    final boolean[] earnedFlag = {false};

                    adToShow.setFullScreenContentCallback(new FullScreenContentCallback() {
                        @Override
                        public void onAdDismissedFullScreenContent() {
                            preloadRewardedAd();
                            if (!earnedFlag[0]) {
                                Toast.makeText(
                                        MainActivity.this,
                                        getLocalizedMsg("reward_need_full"),
                                        Toast.LENGTH_SHORT
                                ).show();
                            }
                            notifyJsRewardEarned(rewardType, earnedFlag[0]);
                        }

                        @Override
                        public void onAdFailedToShowFullScreenContent(@NonNull AdError adError) {
                            preloadRewardedAd();
                            notifyJsRewardEarned(rewardType, false);
                        }
                    });

                    adToShow.show(MainActivity.this, rewardItem -> {
                        earnedFlag[0] = true;
                    });
                } else {
                    preloadRewardedAd();
                    Toast.makeText(
                            MainActivity.this,
                            getLocalizedMsg("reward_loading"),
                            Toast.LENGTH_SHORT
                    ).show();
                    notifyJsRewardEarned(rewardType, false);
                }
            });
        }
    }

    @Override
    protected void onPause() {
        if (bannerAdView != null) {
            bannerAdView.pause();
        }
        super.onPause();
        if (webView != null) {
            webView.onPause();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
        }
        if (bannerAdView != null) {
            bannerAdView.resume();
        }
        resumeInProgressPlayUpdate();
    }

    @Override
    protected void onDestroy() {
        if (bannerAdView != null) {
            bannerAdView.destroy();
            bannerAdView = null;
        }
        if (webView != null) {
            try {
                webView.evaluateJavascript("window.onAppForceClosing && window.onAppForceClosing();", null);
            } catch (Exception ignored) {
            }
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
