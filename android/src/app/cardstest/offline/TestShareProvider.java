package app.cardstest.offline;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

public final class TestShareProvider extends ContentProvider {
    private static File cache(Context context){return new File(context.getCacheDir(),"html-share-v1");}
    private static String authority(Context context){return context.getPackageName()+".htmlshare";}
    private static boolean token(String id){return id!=null&&id.matches("[0-9a-f]{32}");}
    static String mimeFor(String name){return jsonName(name)?"application/json":"text/html";}
    private static boolean jsonName(String name){return name!=null&&name.toLowerCase(java.util.Locale.ROOT).endsWith(".json");}
    private static String safeShareName(String name){
        if(!jsonName(name))return HtmlShelf.safeFilename(name);
        String clean=name.substring(0,name.length()-5).replaceAll("[\\p{Cntrl}/\\\\:*?\"<>|]","_").trim();
        if(clean.isEmpty()||clean.equals(".")||clean.equals(".."))clean="Тест";
        if(clean.length()>100)clean=clean.substring(0,100);
        return clean+".json";
    }
    static synchronized Uri prepare(Context context,String name,byte[] data) throws IOException {
        if(data==null||data.length==0||data.length>HtmlShelf.MAX_FILE)throw new IOException("Нужен файл до 12 МБ.");
        File base=cache(context);
        if(!base.isDirectory()&&!base.mkdirs())throw new IOException("Не удалось подготовить файл.");
        File[] other=base.listFiles((dir,id)->token(id));long now=System.currentTimeMillis();
        if(other!=null){
            java.util.Arrays.sort(other,java.util.Comparator.comparingLong(File::lastModified).reversed());
            for(int i=0;i<other.length;i++){
                File d=other[i];
                if(i>=16||now-d.lastModified()>48L*60*60*1000){
                    File[] expired=d.listFiles();if(expired!=null)for(File f:expired)if(f.isFile())f.delete();
                    d.delete();
                }
            }
        }
        String id=UUID.randomUUID().toString().replace("-","");
        String safe=safeShareName(name);
        File sub=new File(base,id);
        if(!sub.mkdir())throw new IOException("Не удалось подготовить файл.");
        File file=new File(sub,safe);
        try(FileOutputStream out=new FileOutputStream(file)){out.write(data);}
        catch(IOException e){file.delete();sub.delete();throw e;}
        return new Uri.Builder().scheme("content").authority(authority(context)).appendPath(id).appendPath(safe).build();
    }
    private File resolve(Uri uri){
        Context c=getContext();
        if(c==null||!"content".equals(uri.getScheme())||!authority(c).equals(uri.getAuthority()))return null;
        List<String> s=uri.getPathSegments();
        if(s.size()!=2||!token(s.get(0))||!s.get(1).equals(safeShareName(s.get(1))))return null;
        File f=new File(new File(cache(c),s.get(0)),s.get(1));
        return f.isFile()&&f.length()<=HtmlShelf.MAX_FILE?f:null;
    }
    @Override public boolean onCreate(){return true;}
    @Override public String getType(Uri uri){File f=resolve(uri);return f==null?null:mimeFor(f.getName());}
    @Override public Cursor query(Uri uri,String[] projection,String selection,String[] args,String sort){
        File f=resolve(uri);
        if(f==null)return null;
        if(projection==null)projection=new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE};
        ArrayList<String> keys=new ArrayList<>();ArrayList<Object> values=new ArrayList<>();
        for(String p:projection){
            if(OpenableColumns.DISPLAY_NAME.equals(p)){keys.add(p);values.add(f.getName());}
            if(OpenableColumns.SIZE.equals(p)){keys.add(p);values.add(f.length());}
        }
        MatrixCursor cursor=new MatrixCursor(keys.toArray(new String[0]),1);cursor.addRow(values.toArray());return cursor;
    }
    @Override public ParcelFileDescriptor openFile(Uri uri,String mode) throws FileNotFoundException {
        File f=resolve(uri);
        if(f==null||!"r".equals(mode))throw new FileNotFoundException();
        return ParcelFileDescriptor.open(f,ParcelFileDescriptor.MODE_READ_ONLY);
    }
    @Override public Uri insert(Uri uri,ContentValues values){throw new UnsupportedOperationException();}
    @Override public int update(Uri uri,ContentValues values,String selection,String[] args){throw new UnsupportedOperationException();}
    @Override public int delete(Uri uri,String selection,String[] args){throw new UnsupportedOperationException();}
}
