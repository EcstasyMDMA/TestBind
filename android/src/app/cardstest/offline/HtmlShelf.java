package app.cardstest.offline;

import android.content.Context;
import android.util.AtomicFile;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Arrays;
import java.util.Comparator;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

final class HtmlShelf {
    static final int MAX_FILE = 12 * 1024 * 1024;
    private static final long MAX_TOTAL = 96L * 1024 * 1024;
    private static final int MAX_ITEMS = 60;
    private final File location;

    HtmlShelf(Context context) {
        location = new File(context.getNoBackupFilesDir(), "html-shelf-v1");
    }
    private static boolean validId(String id) { return id != null && id.matches("[a-f0-9]{64}"); }
    private File page(String id){return new File(location,id+".html");}
    private File label(String id){return new File(location,id+".name");}
    static String safeFilename(String name){
        if(name==null)return "Тренажёр.html";
        String clean=name.replaceAll("[\\p{Cntrl}/\\\\:*?\"<>|]","_").trim();
        if(clean.isEmpty()||clean.equals(".")||clean.equals(".."))return "Тренажёр.html";
        clean=clean.replaceFirst("(?i)\\.x?html?$","");
        if(clean.length()>100)clean=clean.substring(0,100);
        return (clean.isEmpty()?"Тренажёр":clean)+".html";
    }
    private static String hash(byte[] data){
        try {
            byte[] out=MessageDigest.getInstance("SHA-256").digest(data);
            StringBuilder id=new StringBuilder(64);
            for(byte b:out)id.append(String.format(Locale.ROOT,"%02x",b&255));
            return id.toString();
        }catch(NoSuchAlgorithmException e){throw new AssertionError(e);}
    }
    private static void write(File dest,byte[] content) throws IOException {
        AtomicFile file=new AtomicFile(dest);
        FileOutputStream out=null;
        try{out=file.startWrite();out.write(content);file.finishWrite(out);}
        catch(IOException e){if(out!=null)file.failWrite(out);throw e;}
    }
    private File[] items(){
        File[] pages=location.listFiles((dir,name)->name.matches("[a-f0-9]{64}\\.html"));
        if(pages==null)return new File[0];
        Arrays.sort(pages,Comparator.comparingLong(File::lastModified).reversed().thenComparing(File::getName));
        return pages;
    }
    synchronized String save(String name,byte[] bytes) throws IOException {
        if(bytes==null||bytes.length==0||bytes.length>MAX_FILE)throw new IOException("HTML должен быть не больше 12 МБ.");
        if(!location.isDirectory()&&!location.mkdirs())throw new IOException("Не удалось открыть хранилище HTML.");
        final String id=hash(bytes);
        if(contains(id))return id;
        File[] existing=items();
        long total=0;for(File f:existing)total+=f.length();
        if(existing.length>=MAX_ITEMS||total+bytes.length>MAX_TOTAL)
            throw new IOException("Хранилище HTML заполнено. Удали ненужный тренажёр.");
        write(label(id),safeFilename(name).getBytes(StandardCharsets.UTF_8));
        write(page(id),bytes);
        return id;
    }
    boolean contains(String id){return validId(id)&&page(id).isFile()&&page(id).length()>0&&page(id).length()<=MAX_FILE;}
    String name(String id){
        if(validId(id))try{
            File meta=label(id);
            if(meta.isFile()&&meta.length()<1024)return safeFilename(new String(Files.readAllBytes(meta.toPath()),StandardCharsets.UTF_8));
        }catch(IOException ignored){}
        return "Тренажёр.html";
    }
    FileInputStream open(String id) throws IOException {
        if(!contains(id))throw new IOException("Копия HTML не найдена.");
        return new FileInputStream(page(id));
    }
    byte[] read(String id) throws IOException {
        if(!contains(id))throw new IOException("Копия HTML не найдена.");
        return Files.readAllBytes(page(id).toPath());
    }
    // Bounded preview for the trusted library UI. Do not load or execute the saved page.
    String readCreditsSource(String id) throws IOException {
        final int previewLimit = 128 * 1024;
        final int manifestLimit = 1450 * 1024;
        final String manifest = "<script type=\"application/json\" id=\"testbind-credits\">";
        try(FileInputStream in=open(id);ByteArrayOutputStream data=new ByteArrayOutputStream()){
            byte[] buffer=new byte[16384];
            int limit=previewLimit, n;
            while(data.size()<limit&&(n=in.read(buffer,0,Math.min(buffer.length,limit-data.size())))>0){
                data.write(buffer,0,n);
            }
            String preview=new String(data.toByteArray(),StandardCharsets.UTF_8);
            int at=preview.indexOf(manifest);
            if(at>=0&&preview.indexOf("</script>",at+manifest.length())<0){
                while(data.size()<manifestLimit&&(n=in.read(buffer,0,Math.min(buffer.length,manifestLimit-data.size())))>0){
                    data.write(buffer,0,n);
                }
                preview=new String(data.toByteArray(),StandardCharsets.UTF_8);
            }
            if(at>=0){
                int close=preview.indexOf("</script>",at+manifest.length());
                if(close>=0)return preview.substring(at,close+9);
            }
            return preview;
        }
    }
    synchronized JSONArray list(){
        JSONArray rows=new JSONArray();
        for(File f:items()){
            String id=f.getName().substring(0,64);
            if(!contains(id))continue;
            try{rows.put(new JSONObject().put("id",id).put("name",name(id)).put("size",f.length()));}
            catch(JSONException ignored){}
        }
        return rows;
    }
    synchronized boolean remove(String id){
        if(!contains(id)||!page(id).delete())return false;
        label(id).delete();return true;
    }
}
