package com.aday.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.webkit.WebViewAssetLoader;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * a day —— 装在手机里的网页应用。
 *
 * 网页全部打包在 assets/web/ 里，通过 WebViewAssetLoader 用
 * https://appassets.androidplatform.net/assets/... 这个「安全来源」加载。
 *
 * 为什么不用 file:///android_asset：
 *   file:// 的源是不透明的（opaque origin），localStorage 有可能被拒绝，
 *   数据会存不住。用 appassets 这个 https 源，storage 才稳。
 */
public class MainActivity extends Activity {

    private static final int REQ_IMPORT_FILE = 1001;
    private static final String APP_ORIGIN = "appassets.androidplatform.net";
    private static final String START_URL =
            "https://" + APP_ORIGIN + "/assets/web/index.html";

    private WebView web;
    private ValueCallback<Uri[]> pendingFileCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        web = new WebView(this);
        web.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);        // localStorage：数据就存在这里
        s.setAllowFileAccess(false);         // 不需要碰文件系统
        s.setDatabaseEnabled(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setTextZoom(100);                  // 不跟随系统字体放大，避免布局走样

        final WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return assetLoader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                // 站内（appassets）自己处理，其他交给系统浏览器
                if (url != null && APP_ORIGIN.equals(url.getHost())) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, url));
                } catch (Exception ignored) {
                }
                return true;
            }
        });

        // 「导入 JSON」需要打开系统文件选择器
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view,
                                             ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (pendingFileCallback != null) {
                    pendingFileCallback.onReceiveValue(null);
                }
                pendingFileCallback = callback;

                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                try {
                    startActivityForResult(Intent.createChooser(intent, "选择备份文件"), REQ_IMPORT_FILE);
                    return true;
                } catch (Exception e) {
                    pendingFileCallback = null;
                    Toast.makeText(MainActivity.this, "打不开文件选择器", Toast.LENGTH_SHORT).show();
                    return false;
                }
            }
        });

        // 网页里的导出按钮通过这个桥接保存文件
        web.addJavascriptInterface(new Bridge(), "AndroidBridge");

        web.loadUrl(START_URL);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_IMPORT_FILE) {
            Uri[] result = null;
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                result = new Uri[]{data.getData()};
            }
            if (pendingFileCallback != null) {
                pendingFileCallback.onReceiveValue(result);
                pendingFileCallback = null;
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    /**
     * 返回键：先回到「今天」，再退出 App —— 免得在别的页面按一下就整个关掉。
     */
    @Override
    public void onBackPressed() {
        if (web == null) {
            super.onBackPressed();
            return;
        }
        String js = "(function(){"
                + "var a=document.querySelector('#tabs button.active');"
                + "if(a&&a.dataset.view!=='today'){"
                + "  var t=document.querySelector('#tabs button[data-view=\"today\"]');"
                + "  if(t){t.click();return 'stayed';}"
                + "}"
                + "return 'exit';"
                + "})()";

        web.evaluateJavascript(js, new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String value) {
                if (value == null || !value.contains("stayed")) {
                    finish();
                }
            }
        });
    }

    /** 给网页用的原生方法 */
    public class Bridge {

        /**
         * 把 JSON 写进系统的「下载 / a day」目录。
         * Android 10 及以上用 MediaStore，不需要任何权限。
         */
        @JavascriptInterface
        public void exportJson(final String filename, final String content) {
            String message;
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.MediaColumns.DISPLAY_NAME, filename);
                    values.put(MediaStore.MediaColumns.MIME_TYPE, "application/json");
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH,
                            Environment.DIRECTORY_DOWNLOADS + "/a day");

                    Uri uri = getContentResolver()
                            .insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) throw new IllegalStateException("无法创建文件");

                    OutputStream out = getContentResolver().openOutputStream(uri);
                    if (out == null) throw new IllegalStateException("无法写入文件");
                    out.write(content.getBytes(StandardCharsets.UTF_8));
                    out.close();

                    message = "已保存到「下载 / a day / " + filename + "」\n\n"
                            + "可以用文件管理 App 找到它，拷到别处备份。";
                } else {
                    File dir = new File(getExternalFilesDir(null), "备份");
                    if (!dir.exists() && !dir.mkdirs()) throw new IllegalStateException("无法创建目录");
                    File file = new File(dir, filename);
                    FileOutputStream out = new FileOutputStream(file);
                    out.write(content.getBytes(StandardCharsets.UTF_8));
                    out.close();
                    message = "已保存到：\n" + file.getAbsolutePath();
                }
            } catch (Exception e) {
                message = "保存失败：" + e.getMessage();
            }

            final String text = message;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    new AlertDialog.Builder(MainActivity.this)
                            .setTitle("导出备份")
                            .setMessage(text)
                            .setPositiveButton("好", null)
                            .show();
                }
            });
        }
    }
}
