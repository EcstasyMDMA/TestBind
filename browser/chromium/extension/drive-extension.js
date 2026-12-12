"use strict";
(()=>{
 const api=globalThis.browser??globalThis.chrome, trigger=document.getElementById("drive-extension");
 const fields=["authenticationInfo","websiteContent","personallyIdentifyingInfo"];
 const scope="https://www.googleapis.com/*", slot="testbind_drive_connection_v1";
 const handleOK=value=>typeof value==="string"&&/^[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{20,5000}$/u.test(value);
 let origin,cached=null,connecting=false;
 try{
   origin=new URL(globalThis.TESTBIND_AUTH_ORIGIN);
   if(origin.protocol!=="https:"||origin.origin!==globalThis.TESTBIND_AUTH_ORIGIN)return;
 }catch{return;}
 if(!api?.identity?.launchWebAuthFlow||!api?.storage?.local||!trigger)return;
 const local=api.storage.local;
 const b64=buf=>btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");
 const rand=n=>b64(crypto.getRandomValues(new Uint8Array(n)));
 const LOCK="testbind-drive-sync", LEGACY="legacy";
 const generationOK=value=>typeof value==="string"&&/^[A-Za-z0-9_-]{22}$/u.test(value);
 const sharedJob=job=>globalThis.navigator?.locks?navigator.locks.request(LOCK,job):job();
 async function read(){
   const value=(await local.get(slot))[slot];
   if(value?.origin!==origin.origin||!handleOK(value.handle))return null;
   const generation=generationOK(value.generation)?value.generation:LEGACY;
   return {handle:value.handle,generation,confirmed:generation!==LEGACY&&value.confirmed===true};
 }
 const save=record=>local.set({[slot]:{origin:origin.origin,...record}});
 function pause(){if(typeof TestBindDriveTimer!=="undefined")TestBindDriveTimer.pauseBrowser();}
 const changed=(a,b)=>a?.handle!==b?.handle||a?.generation!==b?.generation;
 const switched=()=>Error("Подключение Google изменилось. Проверь аккаунт и повтори синхронизацию.");
 async function clear(expected){
   if(expected&&changed(await read(),expected))return;
   cached=null;pause();await local.remove(slot);
 }
 async function disconnect(){pause();return sharedJob(()=>clear());}
 async function connection(){
   const current=await read();
   return current?{generation:current.generation,confirmed:current.confirmed}:null;
 }
 async function confirm(generation){
   const current=await read();
   if(!current||current.generation!==generation)throw switched();
   if(!current.confirmed)await save({...current,generation:generation===LEGACY?rand(16):generation,confirmed:true});
 }
 function guard(generation){
   const abort=new AbortController();let closed=false;
   async function check(){
     if(closed||abort.signal.aborted||(await read())?.generation!==generation)throw switched();
   }
   const monitor=(changes,area)=>{
     if(area==="local"&&Object.hasOwn(changes,slot)){
       const change=changes[slot],a=change.oldValue,b=change.newValue;
       if(!b||(a?.generation??LEGACY)!==(b.generation??LEGACY))abort.abort();
     }
   };
   api.storage.onChanged?.addListener(monitor);
   return {check,async fetch(url,init={}){
     await check();
     const signal=init.signal?AbortSignal.any([init.signal,abort.signal]):abort.signal;
     return fetch(url,{...init,signal});
   },close(){
     closed=true;abort.abort();api.storage.onChanged?.removeListener(monitor);
   }};
 }
 api.storage.onChanged?.addListener((changes,area)=>{
   if(area!=="local"||!Object.hasOwn(changes,slot))return;
   const {oldValue,newValue}=changes[slot];
   if(!newValue||(oldValue?.generation??LEGACY)!==(newValue.generation??LEGACY)){
     cached=null;pause();
   }
 });
 async function broker(path,body){
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),18000);
   try{
     const response=await fetch(new URL(path,origin),{method:"POST",credentials:"omit",redirect:"error",
       referrerPolicy:"no-referrer",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),signal:controller.signal});
     const data=await response.json().catch(()=>null);
     return {status:response.status,ok:response.ok,data};
   }catch{throw Error("Не удалось связаться с сервисом входа TestBind. Подключение не сброшено.");}
   finally{clearTimeout(timer);}
 }
 function token(data){
   if(typeof data?.token!=="string"||data.token.length<8||data.token.length>8192||/\s/u.test(data.token)||
       !Number.isFinite(data.expires_in)||data.expires_in<=0)throw Error("Google не выдал доступ к Drive.");
   return {value:data.token,until:Date.now()+Math.min(3600,data.expires_in)*1000};
 }
 async function connect(){
   if(connecting)throw Error("Окно входа уже открывается.");
   connecting=true;pause();
   try{
     const origins=[origin.origin+"/*",scope];
     const permission={origins,...(api.runtime.getBrowserInfo?{data_collection:fields}:{})};
     if(!await api.permissions.request(permission))throw Error("Firefox не выдал разрешение на подключение Google.");
     return await sharedJob(async ()=>{
     await clear();
     const nonce=rand(32),verifier=rand(48);
     const challenge=b64(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier)));
     const redirect=api.identity.getRedirectURL();
     if(new URL(redirect).hostname.endsWith(".chromiumapp.org")){
       const probe=new URL("/oauth/capabilities",origin);
       probe.searchParams.set("redirect_uri",redirect);
       let ready;
       try{
         const response=await fetch(probe,{credentials:"omit",redirect:"error",
           referrerPolicy:"no-referrer",signal:AbortSignal.timeout(10000)});
         ready=response.ok&&(await response.json()).browser_return===true;
       }catch{}
       if(!ready)throw Error("Обнови сервер TestBind на Netlify до версии с поддержкой Chromium.");
     }
     const start=new URL("/oauth/start",origin);
     start.search=new URLSearchParams({nonce,challenge,redirect_uri:redirect}).toString();
     // Check backend capability before opening the browser's dedicated consent window.
     const check=await broker("/oauth/refresh",{});
     if(check.status!==401||check.data?.error!=="session_expired")
       throw Error("Сервис входа TestBind ещё не обновлён до версии с сохранением подключения.");
     let returned;
     try{returned=await api.identity.launchWebAuthFlow({url:start.href,interactive:true});}
     catch{throw Error("Окно доступа Google закрыто или вход не завершён.");}
     const yes=new URL(returned), expected=new URL(redirect);
     if(yes.origin!==expected.origin||yes.pathname!==expected.pathname||yes.username||yes.password||
        Boolean(yes.hash)===Boolean(yes.search))throw Error("Firefox вернул неожиданный адрес входа.");
     const params=yes.hash?new URLSearchParams(yes.hash.slice(1)):yes.searchParams;
     const state=params.get("state"), code=params.get("code");
     let claims;
     try{
       if(!/^[A-Za-z0-9_-]{15,700}\.[A-Za-z0-9_-]{43}$/u.test(state??"")||params.getAll("state").length!==1)throw Error();
       claims=JSON.parse(atob(state.split(".")[0].replace(/-/g,"+").replace(/_/g,"/")));
     }catch{throw Error("Firefox не передал ответ Google.");}
     if(claims.nonce!==nonce||claims.challenge!==challenge||claims.persistent!==true)
       throw Error("Ответ Google не соответствует запросу TestBind.");
     if(params.has("error")||!code||params.getAll("code").length!==1)throw Error("Доступ Google не предоставлен.");
     const {ok,data,status}=await broker("/oauth/exchange",{state,code,verifier});
     if(!ok)throw Error(data?.error==="offline_access_missing"
       ?"Google не разрешил сохранить подключение. Повтори подключение и подтверди доступ."
       :"Сервис TestBind не подтвердил вход Google (код "+status+").");
     const fresh=token(data);
     if(!handleOK(data.session))throw Error("Сервис не вернул сохранённое подключение.");
     const generation=rand(16);
     await save({handle:data.session,generation,confirmed:false});
     cached={...fresh,generation,handle:data.session};
     });
   }finally{connecting=false;}
 }
 async function authorize(generation){
   const current=await read();
   if(!current)throw Error("Сначала подключи Google.");
   if(generation!==undefined&&current.generation!==generation)throw switched();
   const session=current.handle;
   if(cached&&cached.generation===current.generation&&cached.handle===session&&cached.until>Date.now()+60_000)return cached.value;
   const {ok,data,status}=await broker("/oauth/refresh",{session});
   if(changed(await read(),current))throw switched();
   if(status===401&&data?.error==="session_expired"){
     await clear(current);throw Error("Доступ Google истёк. Нажми «Подключить Google» один раз.");
   }
   if(!ok)throw Error("Не удалось обновить доступ Google (код "+status+").");
   const fresh=token(data);
   if(data.session!=null&&!handleOK(data.session))throw Error("Сервис не смог обновить подключение.");
   const handle=data.session??session;
   if(handle!==session)await save({...current,handle});
   cached={...fresh,generation:current.generation,handle};
   return fresh.value;
 }
 globalThis.TestBindBrowserDriveSession={connect,disconnect,linked:async()=>Boolean(await read()),connection,confirm,guard};
 globalThis.authorizeTestBindBrowserDrive=authorize;
 trigger.hidden=false;trigger.onclick=()=>globalThis.showTestBindDrive();
})();
