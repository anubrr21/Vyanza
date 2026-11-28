package app.bhojvolve;

import android.app.Activity;
import android.content.Intent;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Bundle;
import android.view.HapticFeedbackConstants;
import android.webkit.*;
import java.io.*;
import java.nio.charset.StandardCharsets;

public class Main extends Activity {
  static final String HOST = "bhojvolve.invalid";
  static final int LEAF = 0xFF0A0D16;
  static final int PAPER = 0xFFF4F1EB;
  WebView w;
  String pending;
  ValueCallback<Uri[]> chooser;

  @Override public void onCreate(Bundle b) {
    super.onCreate(b);
    color(systemDark());
    open();
  }

  void open() {
    w = new WebView(this);
    w.setBackgroundColor(systemDark() ? LEAF : PAPER);
    w.setOverScrollMode(android.view.View.OVER_SCROLL_NEVER);
    setContentView(w);
    WebSettings s = w.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(true);
    w.addJavascriptInterface(new Phone(), "Phone");
    w.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !HOST.equals(r.getUrl().getHost()); }
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
        Uri u = r.getUrl();
        if ("blob".equals(u.getScheme()) || "data".equals(u.getScheme())) return null;
        String p = u.getPath();
        if (HOST.equals(u.getHost()) && p != null && !p.contains("..")) try {
          String m = p.endsWith(".js") ? "text/javascript" : p.endsWith(".css") ? "text/css" : p.endsWith(".svg") ? "image/svg+xml" : "text/html";
          return new WebResourceResponse(m, "utf-8", getAssets().open(p.substring(1)));
        } catch (IOException e) { }
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, new ByteArrayInputStream(new byte[0]));
      }
      @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
        if (v == w) { chooser = null; v.destroy(); open(); }
        return true;
      }
    });
    w.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
        if (chooser != null) chooser.onReceiveValue(null);
        chooser = cb;
        if (!launch(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), 2)) { cb.onReceiveValue(null); chooser = null; }
        return true;
      }
    });
    w.loadUrl("https://" + HOST + "/index.html");
  }

  boolean systemDark() { return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES; }
  void color(boolean dark) {
    int c = dark ? LEAF : PAPER;
    getWindow().setStatusBarColor(c);
    getWindow().setNavigationBarColor(c);
    getWindow().getDecorView().setSystemUiVisibility(dark ? 0 : android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | android.view.View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
    if (w != null) w.setBackgroundColor(c);
  }
  @Override public void onConfigurationChanged(Configuration c) { super.onConfigurationChanged(c); w.evaluateJavascript("window.systemTheme&&systemTheme()", null); }

  boolean launch(Intent i, int code) {
    try { startActivityForResult(i, code); return true; }
    catch (Exception e) { say("No file picker found on this phone"); return false; }
  }
  void say(String msg) { w.evaluateJavascript("toast('" + msg + "')", null); }

  class Phone {
    @JavascriptInterface public void save(String s) {
      runOnUiThread(() -> {
        pending = s;
        launch(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
          .setType("application/json").putExtra(Intent.EXTRA_TITLE, "vyanza-backup.json"), 1);
      });
    }
    @JavascriptInterface public boolean dark() { return systemDark(); }
    @JavascriptInterface public void paint(boolean dark) { runOnUiThread(() -> color(dark)); }
    @JavascriptInterface public void haptic() { runOnUiThread(() -> w.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY)); }
  }

  @Override protected void onActivityResult(int q, int r, Intent d) {
    Uri u = r == RESULT_OK && d != null ? d.getData() : null;
    if (q == 2 && chooser != null) { chooser.onReceiveValue(u == null ? null : new Uri[]{u}); chooser = null; }
    if (q == 1 && u != null) {
      String data = pending;
      pending = null;
      if (data == null) { say("Backup was interrupted. Please export again."); return; }
      try (OutputStream o = getContentResolver().openOutputStream(u, "wt")) { o.write(data.getBytes(StandardCharsets.UTF_8)); say("Backup saved"); }
      catch (Exception e) { say("Backup failed"); }
    }
  }

  @Override public void onBackPressed() { if (w.canGoBack()) w.goBack(); else super.onBackPressed(); }
  @Override protected void onPause() { super.onPause(); w.onPause(); }
  @Override protected void onResume() { super.onResume(); w.onResume(); }
}
