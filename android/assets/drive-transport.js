"use strict";

/* Client for TestBind's own Google Drive app data. Transport is injectable for tests.
   Credentials stay in the closure and are never persisted or transferred elsewhere. */
const TestBindDriveTransport=(()=>{
 const API="https://www.googleapis.com/drive/v3/";
 const UP="https://www.googleapis.com/upload/drive/v3/";
 const NAME="testbind-library-v1.json";
 const LIMIT=24*1024*1024, SAFE=/^[A-Za-z0-9_-]{1,160}$/u;
 async function textBounded(res,limit=LIMIT){
   const n=Number(res.headers.get("content-length"));
   if(n>limit)throw Error("Облачная копия больше допустимого размера.");
   const reader=res.body?.getReader();
   if(!reader)throw Error("Google Drive не вернул данные.");
   const decoder=new TextDecoder("utf-8",{fatal:true}), parts=[];let size=0;
   for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;
     if(size>limit){await reader.cancel();throw Error("Облачная копия больше допустимого размера.");}
     parts.push(decoder.decode(value,{stream:true}));}
   parts.push(decoder.decode());return parts.join("");
 }
 function connect(token,fetcher=fetch){
   if(typeof token!=="string"||!token||token.length>8192||/[\s\p{Cc}]/u.test(token))
      throw Error("Нет разрешения Google Drive.");
   async function call(url,init={},bytes=LIMIT){
     const ctrl=new AbortController(), timeout=setTimeout(()=>ctrl.abort(),35000);
     try{
       const res=await fetcher(url,{credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",...init,
         signal:ctrl.signal,headers:{...init.headers,Authorization:"Bearer "+token}});
       if(!res.ok){
         if(res.status===401)throw Error("Доступ Google Drive истёк. Подключись заново.");
         if(res.status===403)throw Error("Нет доступа к Google Drive. Проверь разрешение и включён ли Drive API у TestBind.");
         if(res.status===429)throw Error("Google Drive временно ограничил запросы. Повтори позже.");
         throw Error("Google Drive не ответил на запрос (код "+res.status+").");
       }
       return JSON.parse(await textBounded(res,bytes));
     }catch(e){if(e.name==="AbortError")throw Error("Google Drive не ответил вовремя.");if(e instanceof TypeError)throw Error("Не удалось связаться с Google Drive. Проверь интернет и попробуй ещё раз.");throw e;}
     finally{clearTimeout(timeout);}
   }
   async function list(){
     const q=new URLSearchParams({spaces:"appDataFolder",
        q:"trashed = false and name = '"+NAME+"' and appProperties has { key='testbind' and value='sync-v1' }",
        fields:"nextPageToken,files(id,modifiedTime,size,appProperties)",pageSize:"60",orderBy:"modifiedTime desc"});
     const data=await call(API+"files?"+q,{},256*1024);
     if(data.nextPageToken)throw Error("Слишком много облачных копий. Новые данные не записаны.");
     if(!Array.isArray(data.files))throw Error("Google Drive вернул неполный список копий.");
     return data.files.map(f=>{
       const device=f?.appProperties?.device,digest=f?.appProperties?.digest;
       if(!SAFE.test(f?.id??"")||!SAFE.test(device??"")||!/^[a-f0-9]{64}$/.test(digest??"")||
          !Number.isFinite(Date.parse(f.modifiedTime))||!Number.isSafeInteger(Number(f.size))||
          Number(f.size)<2||Number(f.size)>LIMIT)throw Error("Облачная копия TestBind не распознана. Новые данные не записаны.");
       return {id:f.id,device,digest,modifiedTime:f.modifiedTime,size:Number(f.size)};
     });
   }
   function read(file){
     if(!SAFE.test(file?.id??""))throw Error("Облачный идентификатор не распознан.");
     return call(API+"files/"+encodeURIComponent(file.id)+"?alt=media");
   }
   async function store({device,digest,json,existing=null}){
     if(!SAFE.test(device??"")||!/^[a-f0-9]{64}$/.test(digest??"")||typeof json!=="string"||
        new Blob([json]).size>LIMIT)throw Error("Копия TestBind не подходит для загрузки.");
     if(existing&&(existing.device!==device||!SAFE.test(existing.id??"")))throw Error("Нельзя перезаписать копию другого устройства.");
     if(existing?.digest===digest)return existing.id;
     const boundary="testbind_"+[...crypto.getRandomValues(new Uint8Array(16))].map(n=>n.toString(16).padStart(2,"0")).join("");
     const metadata={name:NAME,mimeType:"application/json",appProperties:{testbind:"sync-v1",device,digest},
       ...(existing?{}:{parents:["appDataFolder"]})};
     const body=new Blob(["--"+boundary+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n",
       JSON.stringify(metadata),"\r\n--"+boundary+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n",json,
       "\r\n--"+boundary+"--\r\n"]);
     const data=await call(UP+"files"+(existing?"/"+encodeURIComponent(existing.id):"")+"?uploadType=multipart&fields=id",
       {method:existing?"PATCH":"POST",headers:{"Content-Type":"multipart/related; boundary="+boundary},body},4096);
     if(!SAFE.test(data?.id??""))throw Error("Google Drive не подтвердил запись.");
     return data.id;
   }
   return {list,read,store};
 }
 return {connect,LIMIT};
})();
if(typeof module==="object"&&module.exports)module.exports=TestBindDriveTransport;
