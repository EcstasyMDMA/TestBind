package app.cardstest.offline;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.ClipData;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONObject;

public final class MainActivity extends Activity implements GoogleAccountEntry.Display {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START = "https://" + HOST + "/assets/index.html";
    private static final int PICK = 221, SAVE_HTML = 222, OPEN_HTML = 223;
    private static final int MAX_HTML = 12 * 1024 * 1024;
    private static final String POLICY = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self' https:; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'";
    private WebView view;
    private GoogleAccountEntry googleAccount;
    // UI-thread only. The page may accept only the currently presented action, once.
    private String accountSheetTicket;
    private Runnable accountSheetAccept, removeAccountBack;
    private FrameLayout chromeRoot;
    private int chromePanel=SystemBars.PAPER, chromeText=0xff302633, chromeMuted=0xff675b59,
            chromeInk=0xff4c436f, chromeWash=0xffeee6f0;
    private boolean chromeDark;
    private ValueCallback<Uri[]> pending;
    private String sharedText;
    private boolean screenReady;
    private byte[] pendingHtml;
    private boolean choosingHtml;
    private boolean local(Uri uri) {
        return "https".equals(uri.getScheme()) && HOST.equals(uri.getHost()) &&
            (uri.getPort() == -1 || uri.getPort() == 443) && uri.getUserInfo() == null;
    }
    private boolean readyHtmlUi(){
        return view!=null && START.equals(view.getUrl()) && !isFinishing() && !isDestroyed();
    }
    private void notice(String text){
        Toast.makeText(this,text,Toast.LENGTH_SHORT).show();
    }
    private void htmlNotice(String text){
        if(readyHtmlUi())
            view.evaluateJavascript("globalThis.afterAndroidHtmlSave("+JSONObject.quote(text)+");",null);
    }
    @android.annotation.TargetApi(33)
    private static class AccountBackApi33 {
        static Runnable install(Activity activity, Runnable dismiss) {
            android.window.OnBackInvokedDispatcher dispatcher = activity.getOnBackInvokedDispatcher();
            android.window.OnBackInvokedCallback callback = dismiss::run;
            dispatcher.registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_OVERLAY, callback);
            return () -> dispatcher.unregisterOnBackInvokedCallback(callback);
        }
    }
    private void clearAccountSheet() {
        accountSheetTicket = null;
        accountSheetAccept = null;
        if (removeAccountBack != null) {
            Runnable remove = removeAccountBack; removeAccountBack = null; remove.run();
        }
    }
    @Override public void presentGoogleAccount(String state, String name, String account, String error, Runnable accept) {
        if (!readyHtmlUi() || accountSheetTicket != null) return;
        final String request = java.util.UUID.randomUUID().toString();
        accountSheetTicket = request;
        accountSheetAccept = accept;
        if (Build.VERSION.SDK_INT >= 33) removeAccountBack = AccountBackApi33.install(this, this::dismissAccountSheet);
        // Serialize display-only strings as JSON data, not executable text or HTML.
        String args = new org.json.JSONArray().put(request).put(state).put(name == null ? "" : name)
                .put(account == null ? "" : account).put(error == null ? "" : error).toString()
                .replace(String.valueOf((char) 0x2028), "\\u2028").replace(String.valueOf((char) 0x2029), "\\u2029");
        view.evaluateJavascript("typeof globalThis.presentTestBindGoogleAccount==='function' && " +
                "globalThis.presentTestBindGoogleAccount.apply(null," + args + ")", mounted -> {
            if (request.equals(accountSheetTicket) && !"true".equals(mounted)) {
                clearAccountSheet();
                if (readyHtmlUi()) notice("Не удалось открыть окно аккаунта TestBind.");
            }
        });
    }
    private void dismissAccountSheet() {
        String request = accountSheetTicket;
        if (request == null) return;
        clearAccountSheet(); // Cancel first: a late close/click from this page cannot accept anything.
        if (readyHtmlUi()) view.evaluateJavascript("globalThis.dismissTestBindGoogleAccount?.(" +
                JSONObject.quote(request) + ");", null);
    }
    @Override public void onBackPressed() {
        if (accountSheetTicket != null) { dismissAccountSheet(); return; }
        super.onBackPressed();
    }
    // Only the packaged, non-framable UI can call this bridge. Remote and local
    // test content is never navigated to or executed by this WebView.
    public final class HtmlActions {
        @JavascriptInterface public boolean hasGoogleAccount(){
            return googleAccount!=null && googleAccount.enabled();
        }
        @JavascriptInterface public void openGoogleAccount(){
            runOnUiThread(()->{
                if(readyHtmlUi() && hasGoogleAccount())googleAccount.show();
            });
        }
        @JavascriptInterface public void finishGoogleAccountDialog(String request, boolean accepted) {
            if (request == null || request.length() != 36) return;
            runOnUiThread(() -> {
                if (!readyHtmlUi() || !request.equals(accountSheetTicket)) return;
                Runnable action = accountSheetAccept;
                clearAccountSheet();
                if (accepted && action != null) action.run();
            });
        }
        @JavascriptInterface public void authorizeDrive(String nonce) {
            requestDriveAccess(nonce,true);
        }
        @JavascriptInterface public void authorizeDriveSilently(String nonce) {
            requestDriveAccess(nonce,false);
        }
        private void requestDriveAccess(String nonce, boolean allowPrompt) {
            if(nonce==null||!nonce.matches("[a-f0-9-]{36}"))return;
            runOnUiThread(()->{
                if(!readyHtmlUi()||googleAccount==null||!googleAccount.enabled())return;
                googleAccount.authorizeDrive(allowPrompt,(token,error)->{
                    if(!readyHtmlUi())return;
                    String arg=new org.json.JSONArray().put(nonce).put(token==null?"":token).put(error==null?"":error).toString();
                    view.evaluateJavascript("globalThis.finishTestBindDrive?.apply(null,"+arg+")",null);
                });
            });
        }

        @JavascriptInterface public void setChrome(String panel, boolean dark,
                String ink, String text, String muted, String wash) {
            String[] values={panel,ink,text,muted,wash};
            final int[] colors=new int[values.length];
            for (int i=0;i<values.length;i++) {
                if(values[i]==null || !values[i].matches("#[A-Fa-f0-9]{6}")) return;
                colors[i]=android.graphics.Color.parseColor(values[i]);
            }
            runOnUiThread(()->{
                if(!readyHtmlUi()||chromeRoot==null)return;
                boolean persist=chromePanel!=colors[0] || chromeDark!=dark;
                chromePanel=colors[0];chromeDark=dark;
                chromeInk=colors[1];chromeText=colors[2];chromeMuted=colors[3];chromeWash=colors[4];
                SystemBars.paint(getWindow(),chromeRoot,chromePanel,chromeDark);
                if(persist) getPreferences(MODE_PRIVATE).edit().putInt("chrome-panel",chromePanel)
                        .putBoolean("chrome-dark",chromeDark).apply();
            });
        }

        @JavascriptInterface public void openOriginal(String url){
            if(url==null||url.length()>8192)return;
            Uri uri=Uri.parse(url);
            if(!"https".equals(uri.getScheme())||uri.getHost()==null||local(uri)||
               uri.getUserInfo()!=null||(uri.getPort()!=-1&&uri.getPort()!=443))return;
            runOnUiThread(()->{
                if(!readyHtmlUi())return;
                try{startActivity(new Intent(Intent.ACTION_VIEW,uri).addCategory(Intent.CATEGORY_BROWSABLE));}
                catch(ActivityNotFoundException e){notice("Не найден браузер для этой ссылки.");}
            });
        }
        @JavascriptInterface public void openLocal(){
            runOnUiThread(()->{
                if(!readyHtmlUi()||choosingHtml||pending!=null)return;
                Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("text/html");i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                try{choosingHtml=true;startActivityForResult(i,OPEN_HTML);}
                catch(ActivityNotFoundException e){choosingHtml=false;notice("Нет приложения для выбора файла.");}
            });
        }
        @JavascriptInterface public void savePage(String filename,String encoded){
            byte[] bytes=decodePage(encoded);
            if(bytes!=null)runOnUiThread(()->chooseHtmlDestination(filename,bytes));
        }
        @JavascriptInterface public String listOffline(){
            return new HtmlShelf(MainActivity.this).list().toString();
        }
        @JavascriptInterface public String readOfflineCreditsSource(String id){
            try{return new HtmlShelf(MainActivity.this).readCreditsSource(id);}
            catch(IOException e){return "";}
        }
        @JavascriptInterface public String saveOffline(String filename,String encoded){
            byte[] bytes=decodePage(encoded);
            if(bytes==null)return "Не удалось прочитать HTML размером до 12 МБ.";
            try{new HtmlShelf(MainActivity.this).save(filename,bytes);return "";}
            catch(IOException e){return e.getMessage()!=null?e.getMessage():"Не удалось сохранить HTML.";}
        }
        @JavascriptInterface public boolean removeOffline(String id){
            return new HtmlShelf(MainActivity.this).remove(id);
        }
        @JavascriptInterface public void runOffline(String id){
            runOnUiThread(()->{
                if(!readyHtmlUi())return;
                if(!new HtmlShelf(MainActivity.this).contains(id)){notice("Копия HTML не найдена.");return;}
                startActivity(new Intent(MainActivity.this,HtmlPracticeActivity.class)
                        .putExtra("offline-html-id",id).putExtra("chrome-dark",chromeDark)
                        .putExtra("chrome-colors",new int[]{chromePanel,chromeInk,chromeText,chromeMuted,chromeWash}));
            });
        }
        @JavascriptInterface public String shareGenerated(String filename,String encoded){
            byte[] data=decodePage(encoded);
            return data==null?"Файл не прочитан или больше 12 МБ.":prepareTestShare(filename,data);
        }
        @JavascriptInterface public String shareOffline(String id){
            final HtmlShelf shelf=new HtmlShelf(MainActivity.this);
            try{return prepareTestShare(shelf.name(id),shelf.read(id));}
            catch(IOException e){return "Копия HTML не найдена.";}
        }
        @JavascriptInterface public void exportOffline(String id){
            final HtmlShelf shelf=new HtmlShelf(MainActivity.this);
            try{
                final byte[] bytes=shelf.read(id);final String title=shelf.name(id);
                runOnUiThread(()->chooseHtmlDestination(title,bytes));
            }catch(IOException e){runOnUiThread(()->notice("Копия HTML не найдена."));}
        }
    }
    private String prepareTestShare(String filename, byte[] bytes){
        final Uri target;
        try{target=TestShareProvider.prepare(this,filename,bytes);}
        catch(IOException e){return "Не удалось подготовить файл для отправки.";}
        runOnUiThread(()->{
            if(!readyHtmlUi())return;
            String mime=TestShareProvider.mimeFor(target.getLastPathSegment());
            Intent send=new Intent(Intent.ACTION_SEND).setType(mime);
            send.putExtra(Intent.EXTRA_STREAM,target);
            send.setClipData(ClipData.newRawUri("Файл теста",target));
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            try{startActivity(Intent.createChooser(send,"Поделиться тестом"));}
            catch(ActivityNotFoundException e){notice("Нет приложения для отправки этого файла.");}
        });
        return "";
    }
    private static byte[] decodePage(String encoded){
        if(encoded==null||encoded.isEmpty()||encoded.length()>((MAX_HTML+2)/3)*4)return null;
        try{
            byte[] data=Base64.decode(encoded,Base64.NO_WRAP);
            return data.length>0&&data.length<=MAX_HTML?data:null;
        }catch(IllegalArgumentException e){return null;}
    }
    private void chooseHtmlDestination(String filename, byte[] bytes){
        if(!readyHtmlUi()||pendingHtml!=null)return;
        Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("text/html");i.putExtra(Intent.EXTRA_TITLE,HtmlShelf.safeFilename(filename));
        i.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        try{pendingHtml=bytes;startActivityForResult(i,SAVE_HTML);}
        catch(ActivityNotFoundException e){pendingHtml=null;notice("Системное окно сохранения недоступно.");htmlNotice("Сохранение недоступно.");}
    }

    private WebResourceResponse blocked() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
            new HashMap<>(), new ByteArrayInputStream(new byte[0]));
    }
    private WebResourceResponse publicAnatomyData(WebResourceRequest request) {
        Uri u=request.getUrl();
        // This path is data-only and cannot be navigated to or used as an asset.
        if (request.isForMainFrame() || !"GET".equals(request.getMethod()) || u.getEncodedQuery()!=null
                || !PublicAnatomySource.ROUTE.equals(u.getEncodedPath())) return blocked();
        boolean marked=false;
        for (Map.Entry<String,String> header : request.getRequestHeaders().entrySet()) {
            if (PublicAnatomySource.REQUEST_HEADER.equalsIgnoreCase(header.getKey())
                    && PublicAnatomySource.REQUEST_VALUE.equals(header.getValue())) {marked=true;break;}
        }
        if (!marked) return blocked();
        PublicAnatomySource.Response source;
        try { source=PublicAnatomySource.fetch(); }
        catch (IOException e) { source=new PublicAnatomySource.Response(502,null); }
        Map<String,String> headers=new HashMap<>();
        headers.put("Cache-Control","no-store");
        headers.put("X-Content-Type-Options","nosniff");
        headers.put("Content-Security-Policy","sandbox; default-src 'none'");
        return new WebResourceResponse("text/plain","UTF-8",source.status,source.status==200?"OK":"Source unavailable",headers,
                new ByteArrayInputStream(source.data==null?new byte[0]:source.data));
    }
    private WebResourceResponse asset(Uri uri) {
        String p=uri.getPath();
        if (!local(uri) || p == null || !p.startsWith("/assets/") || p.contains("..") ||
            !p.matches("/assets/[a-zA-Z0-9/_.-]+")) return blocked();
        String f=p.substring(8);
        String mime=f.endsWith(".html")?"text/html": (f.endsWith(".js") || f.endsWith(".mjs"))?"text/javascript":
            f.endsWith(".css")?"text/css":f.endsWith(".woff")?"font/woff":f.endsWith(".otf")?"font/otf":"application/octet-stream";
        Map<String,String> headers = new HashMap<>();
        headers.put("X-Content-Type-Options","nosniff");
        if(f.endsWith(".html") ||  (f.endsWith(".js") || f.endsWith(".mjs"))) headers.put("Content-Security-Policy",POLICY);
        try {
            return new WebResourceResponse(mime, mime.startsWith("text/")?"UTF-8":null, 200, "OK", headers, getAssets().open(f));
        } catch (IOException e) {
            return blocked();
        }
    }

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        googleAccount=GoogleAccountEntry.load(this);
        FrameLayout parent=new FrameLayout(this);
        chromeRoot=parent;
        chromePanel=getPreferences(MODE_PRIVATE).getInt("chrome-panel",SystemBars.PAPER);
        chromeDark=getPreferences(MODE_PRIVATE).getBoolean("chrome-dark",false);
        SystemBars.install(getWindow(),parent);
        view=new WebView(this);
        view.setBackgroundColor(chromePanel);
        parent.addView(view,new FrameLayout.LayoutParams(-1,-1));
        setContentView(parent);
        SystemBars.paint(getWindow(),parent,chromePanel,chromeDark);
        WebSettings s=view.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true); // for user-selected content:// URIs only
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setBlockNetworkLoads(false); // CORS-only HTTPS document requests, never remote navigation
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setSupportMultipleWindows(false);
        view.addJavascriptInterface(new HtmlActions(),"CardsHtml");
        view.setWebViewClient(new WebViewClient(){
            @Override public void onPageStarted(WebView v,String url,android.graphics.Bitmap icon){
                clearAccountSheet();
                super.onPageStarted(v,url,icon);
            }
            @Override public void onPageFinished(WebView v,String url){
                if(START.equals(url)){screenReady=true;v.evaluateJavascript("globalThis.refreshThemeChrome?.();",null);deliverShare();}
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                Uri u=req.getUrl();
                return !local(u) || !"/assets/index.html".equals(u.getPath());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
                Uri uri=req.getUrl();
                if(local(uri)){
                    if(PublicAnatomySource.ROUTE.equals(uri.getPath()))return publicAnatomyData(req);
                    return asset(uri);
                }
                if(req.isForMainFrame() || !"https".equals(uri.getScheme()))return blocked();
                return "GET".equals(req.getMethod()) || DriveRequests.permits(uri.getEncodedAuthority(),
                        uri.getEncodedPath(), req.getMethod()) ? null : blocked();
            }
        });
        view.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> out, FileChooserParams params) {
                if(pending!=null)pending.onReceiveValue(null);
                pending=out;
                Intent picker=new Intent(Intent.ACTION_OPEN_DOCUMENT);
                picker.addCategory(Intent.CATEGORY_OPENABLE);
                picker.setType("*/*");
                String[] types=params.getAcceptTypes();
                boolean images=types!=null&&types.length>0;
                if(images)for(String accept:types)if(accept==null||!accept.startsWith("image/")){images=false;break;}
                if(images)picker.setType("image/*");
                // Leave document picker unfiltered: providers sometimes assign nonstandard MIME types.
                // The selected filename and contents are validated on the offline page.
                picker.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, !images &&
                    params.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
                picker.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                try{startActivityForResult(picker,PICK);}
                catch(ActivityNotFoundException e){pending=null;out.onReceiveValue(null);}
                return true;
            }
        });
        takeShare(getIntent());
        view.loadUrl(START);
    }

    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if(focused&&chromeRoot!=null)SystemBars.paint(getWindow(),chromeRoot,chromePanel,chromeDark);
    }

    @Override protected void onNewIntent(Intent incoming) {
        super.onNewIntent(incoming);
        setIntent(incoming);
        takeShare(incoming);
        deliverShare();
    }
    private void takeShare(Intent incoming){
        if(incoming==null || !Intent.ACTION_SEND.equals(incoming.getAction()) ||
            !"text/plain".equals(incoming.getType()))return;
        CharSequence text=incoming.getCharSequenceExtra(Intent.EXTRA_TEXT);
        if(text!=null&&text.length()<=300000)sharedText=text.toString();
        incoming.removeExtra(Intent.EXTRA_TEXT);
    }
    private void deliverShare(){
        if(!screenReady||sharedText==null||view==null)return;
        String text=sharedText;
        sharedText=null;
        view.evaluateJavascript("globalThis.receiveAndroidShare("+JSONObject.quote(text)+");",null);
    }
    @Override protected void onActivityResult(int code,int result,Intent data){
        super.onActivityResult(code,result,data);
        if(googleAccount!=null&&googleAccount.onDriveActivityResult(code,result,data))return;
        if(code==SAVE_HTML){
            byte[] copy=pendingHtml;pendingHtml=null;
            Uri dest=result==RESULT_OK&&data!=null?data.getData():null;
            if(dest==null||copy==null||!"content".equals(dest.getScheme())){htmlNotice("Сохранение отменено.");return;}
            new Thread(()->{
                try(OutputStream output=getContentResolver().openOutputStream(dest,"w")){
                    if(output==null)throw new IOException("No output stream");
                    output.write(copy);output.flush();
                    runOnUiThread(()->{notice("HTML сохранён");htmlNotice("HTML сохранён.");});
                }catch(IOException|SecurityException e){runOnUiThread(()->{notice("Не удалось записать HTML.");htmlNotice("Не удалось записать HTML.");});}
            },"save-original-html").start();
            return;
        }
        if(code==OPEN_HTML){
            choosingHtml=false;
            Uri selected=result==RESULT_OK&&data!=null?data.getData():null;
            if(selected==null||!"content".equals(selected.getScheme()))return;
            Intent open=new Intent(Intent.ACTION_VIEW).setDataAndType(selected,"text/html");
            open.setClipData(ClipData.newRawUri("HTML",selected));
            open.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            try{startActivity(open);}
            catch(ActivityNotFoundException|SecurityException e){notice("Не найдено приложение, которое открывает HTML-файлы.");}
            return;
        }
        if(code!=PICK||pending==null)return;
        ValueCallback<Uri[]> cb=pending;pending=null;
        if(result!=RESULT_OK||data==null){cb.onReceiveValue(null);return;}
        java.util.ArrayList<Uri> uris=new java.util.ArrayList<>();
        ClipData clips=data.getClipData();
        if(clips!=null){
            for(int i=0;i<clips.getItemCount()&&uris.size()<12;i++){
                Uri u=clips.getItemAt(i).getUri();
                if(u!=null&&"content".equals(u.getScheme())&&!uris.contains(u))uris.add(u);
            }
        }
        Uri u=data.getData();
        if(uris.size()<12&&u!=null&&"content".equals(u.getScheme())&&!uris.contains(u))uris.add(u);
        cb.onReceiveValue(uris.isEmpty()?null:uris.toArray(new Uri[0]));
    }

    @Override protected void onDestroy(){
        clearAccountSheet();
        if(googleAccount!=null)googleAccount.close();
        if(pending!=null){pending.onReceiveValue(null);pending=null;}
        if(view!=null){view.destroy();view=null;}
        super.onDestroy();
    }
}
