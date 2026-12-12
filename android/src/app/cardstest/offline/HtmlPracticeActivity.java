package app.cardstest.offline;

import android.app.Activity;
import android.os.Bundle;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.ViewGroup;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;

public final class HtmlPracticeActivity extends Activity {
    // Deliberately separate synthetic origin AND WebView data directory, with
    // no bridge, file access, subframes, downloads, navigations or network.
    static final String POLICY = "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-src 'none'; object-src 'none'; worker-src 'none'";
    private static boolean initialized=false;
    private WebView viewer;
    private int dp(int value){return Math.round(value*getResources().getDisplayMetrics().density);}

    private WebResourceResponse denied(){
        return new WebResourceResponse("text/plain","utf-8",403,"Blocked",
            java.util.Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
    }

    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        String id=getIntent().getStringExtra("offline-html-id");
        HtmlShelf shelf=new HtmlShelf(this);
        if(!shelf.contains(id)){Toast.makeText(this,"Копия HTML не найдена.",Toast.LENGTH_SHORT).show();finish();return;}
        if(!initialized){WebView.setDataDirectorySuffix("isolated_html_v1");initialized=true;}
        String offline="https://offline-test.invalid/"+id+"/index.html";
        int[] palette=getIntent().getIntArrayExtra("chrome-colors");
        if(palette==null||palette.length!=5)
            palette=new int[]{SystemBars.PAPER,0xff4c436f,0xff302633,0xff675b59,0xffeee6f0};
        int panel=palette[0], ink=palette[1], text=palette[2], muted=palette[3], wash=palette[4];
        boolean dark=getIntent().getBooleanExtra("chrome-dark",false);
        LinearLayout outer=new LinearLayout(this);outer.setOrientation(LinearLayout.VERTICAL);
        SystemBars.install(getWindow(),outer);
        LinearLayout bar=new LinearLayout(this);bar.setGravity(Gravity.CENTER_VERTICAL);bar.setBackgroundColor(panel);
        bar.setPadding(dp(8),dp(6),dp(12),dp(6));
        android.widget.Button back=new android.widget.Button(this);
        back.setText("Назад");back.setAllCaps(false);back.setTextColor(ink);back.setOnClickListener(v->finish());
        android.graphics.drawable.GradientDrawable face=new android.graphics.drawable.GradientDrawable();
        face.setCornerRadius(dp(10));face.setColor(wash);
        back.setBackground(new android.graphics.drawable.RippleDrawable(
                android.content.res.ColorStateList.valueOf((ink&0x00ffffff)|0x33000000),face,null));
        LinearLayout.LayoutParams backParams=new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT,dp(48));
        backParams.setMarginEnd(dp(10));bar.addView(back,backParams);
        LinearLayout info=new LinearLayout(this);info.setOrientation(LinearLayout.VERTICAL);
        TextView title=new TextView(this);title.setText(shelf.name(id));title.setMaxLines(1);title.setEllipsize(TextUtils.TruncateAt.END);
        title.setTextColor(text);title.setTextSize(15);
        TextView badge=new TextView(this);badge.setText("Оригинал HTML · офлайн");badge.setTextColor(muted);badge.setTextSize(12);
        info.addView(title);info.addView(badge);bar.addView(info,new LinearLayout.LayoutParams(0,ViewGroup.LayoutParams.WRAP_CONTENT,1f));
        outer.addView(bar);
        viewer=new WebView(this);
        // Keep the downloaded HTML appearance untouched, including its default canvas.
        WebSettings settings=viewer.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(false); // The only allowed intercepted request below is fulfilled from private storage.
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setSafeBrowsingEnabled(false); // This synthetic origin makes no outbound HTTP requests.
        settings.setMediaPlaybackRequiresUserGesture(true);
        viewer.setDownloadListener((u,agent,cd,mime,length)->{});
        viewer.setWebChromeClient(new WebChromeClient(){
            @Override public void onPermissionRequest(PermissionRequest r){r.deny();}
            @Override public void onGeolocationPermissionsShowPrompt(String origin,android.webkit.GeolocationPermissions.Callback callback){callback.invoke(origin,false,false);}
        });
        viewer.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest req){return true;}
            @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest req){
                if(!req.isForMainFrame()||!"GET".equals(req.getMethod())||!offline.equals(req.getUrl().toString()))return denied();
                Map<String,String> headers=new HashMap<>();
                headers.put("Content-Security-Policy",POLICY);
                headers.put("X-Content-Type-Options","nosniff");
                headers.put("Cache-Control","no-store");
                headers.put("Referrer-Policy","no-referrer");
                headers.put("X-DNS-Prefetch-Control","off");
                try{
                    // Let HTML's own BOM or charset meta declare the encoding.
                    return new WebResourceResponse("text/html",null,200,"OK",headers,shelf.open(id));
                }catch(IOException e){return denied();}
            }
            @Override public void onPageFinished(WebView w,String url){if(offline.equals(url))settings.setBlockNetworkLoads(true);}
            @Override public boolean onRenderProcessGone(WebView w,RenderProcessGoneDetail detail){finish();return true;}
        });
        outer.addView(viewer,new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,0,1f));
        setContentView(outer);
        SystemBars.paint(getWindow(),outer,panel,dark);
        viewer.loadUrl(offline);
    }

    @Override protected void onDestroy(){
        if(viewer!=null){if(viewer.getParent() instanceof ViewGroup)((ViewGroup)viewer.getParent()).removeView(viewer);viewer.destroy();viewer=null;}
        super.onDestroy();
    }
}
