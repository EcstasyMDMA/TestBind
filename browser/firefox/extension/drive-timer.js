"use strict";
// Foreground only: an idle library tab checks Drive without opening an account prompt.
const TestBindDriveTimer=(()=>{
  const KEY="testbind-drive-timer-v1", signal="testbind-drive-timer-change";
  const options=Object.freeze([0,5,15,30,60]), MINUTE=60_000;
  let timeout=0, running=false, nativePending=null, lastError="";
  function read(){
    let p;
    try{p=JSON.parse(localStorage.getItem(KEY)||"{}");}catch{p={};}
    return {minutes:options.includes(p?.minutes)?p.minutes:0,
      since:Number.isSafeInteger(p?.since)&&p.since>0?p.since:0,
      success:Number.isSafeInteger(p?.success)&&p.success>0?p.success:0};
  }
  function write(next){localStorage.setItem(KEY,JSON.stringify(next));}
  function emit(){document.dispatchEvent(new Event(signal));}
  function settings(minutes){
    if(!options.includes(minutes))throw Error("Выбери интервал из списка.");
    const o=read();write({...o,minutes,since:Date.now()});
    lastError="";schedule();emit();
  }
  function pauseBrowser(){
    settings(0);
  }
  async function pauseUntilConfirmed(){
    const browserSession=globalThis.TestBindBrowserDriveSession;
    if(browserSession?.connection&&!((await browserSession.connection())?.confirmed)&&read().minutes)pauseBrowser();
  }
  function available(){
    return !!globalThis.TestBindBrowserDriveSession || typeof globalThis.CardsHtml?.authorizeDriveSilently==="function";
  }
  function openAndIdle(){
    try{
      return available()&&!document.hidden&&navigator.onLine!==false&&stage==="home"&&activePane==="library"
        &&!document.querySelector("dialog[open]");
    }catch{return false;}
  }
  function nextAt(p){
    const now=Date.now(),period=p.minutes*MINUTE;
    return p.since>now+period?now-1:p.since+period;
  }
  function schedule(){
    clearTimeout(timeout);
    const p=read();
    if(!p.minutes||running||!available()||document.hidden)return;
    const pending=nextAt(p)-Date.now();
    timeout=setTimeout(tick,pending>0?pending:10_000);
  }
  async function tick(){
    clearTimeout(timeout);
    const p=read();
    if(!p.minutes||running)return;
    if(Date.now()<nextAt(p)||!openAndIdle()){schedule();return;}
    try{await run({automatic:true});}catch{}finally{schedule();}
  }
  function authorizeNative(quiet){
    return new Promise((resolve,reject)=>{
      if(nativePending){reject(Error("Дождись ответа Google."));return;}
      const nonce=crypto.randomUUID(), timer=setTimeout(()=>{
        nativePending=null;reject(Error("Google не ответил. Попробуй ещё раз."));
      },quiet?25_000:120_000);
      nativePending={nonce,resolve,reject,timer};
      try{
        const bridge=globalThis.CardsHtml;
        if(quiet)bridge.authorizeDriveSilently(nonce);else bridge.authorizeDrive(nonce);
      }catch{
        clearTimeout(timer);nativePending=null;reject(Error("Не удалось запросить разрешение Google."));
      }
    });
  }
  globalThis.finishTestBindDrive=(nonce,token,error)=>{
    const p=nativePending;if(!p||nonce!==p.nonce)return;
    clearTimeout(p.timer);nativePending=null;
    if(error||!token)p.reject(Error(error||"Разрешение Google Drive не выдано."));else p.resolve(token);
  };
  async function run({automatic=false,update=()=>{},confirmedGeneration=null}={}){
    if(running){if(automatic)return null;throw Error("Синхронизация уже идёт.");}
    running=true;emit();
    const job=async lock=>{
      if(!lock||automatic&&!openAndIdle())return null;
      const p=read();
      // A second window may have just run the same scheduled check.
      if(automatic&&(!p.minutes||Date.now()<nextAt(p)))return null;
      let guard;
      try{
        const browserSession=globalThis.TestBindBrowserDriveSession;
        const connection=browserSession?.connection?await browserSession.connection():null;
        if(browserSession?.connection){
          if(!connection?.confirmed&&automatic){pauseBrowser();return null;}
          if(!connection)throw Error("Сначала подключи Google.");
          if(!connection.confirmed&&confirmedGeneration!==connection.generation)
            throw Error("Подтверди отправку библиотеки в этой сессии Google.");
          if(confirmedGeneration!=null&&confirmedGeneration!==connection.generation)
            throw Error("Подключение Google изменилось. Проверь аккаунт и повтори синхронизацию.");
          guard=browserSession.guard(connection.generation);
        }
        if(automatic&&browserSession&&!await browserSession.linked())
          throw Error("Сначала подключи Google.");
        const token=typeof globalThis.authorizeTestBindBrowserDrive==="function"
          ? await globalThis.authorizeTestBindBrowserDrive(connection?.generation) : await authorizeNative(automatic);
        if(automatic&&(!openAndIdle()||!read().minutes))return null;
        await guard?.check();
        const result=await TestBindDriveLibrary.synchronize(token,update,guard?.fetch,guard?.check);
        await guard?.check();
        if(connection&&!connection.confirmed&&!automatic)await browserSession.confirm(connection.generation);
        const latest=read(),now=Date.now();write({...latest,since:now,success:now});
        lastError="";return result;
      }catch(e){
        const message=e instanceof Error?e.message:"Не удалось синхронизировать библиотеку.";
        if(automatic){
          const latest=read();write({...latest,since:Date.now()});
          lastError=message;
        }
        throw e;
      }finally{guard?.close();}
    };
    try{
      return navigator.locks
        ? await navigator.locks.request("testbind-drive-sync",{ifAvailable:automatic},job)
        : await job(true);
    }finally{running=false;schedule();emit();}
  }
  function status(){
    const p=read();
    return {...p,running,lastError,next:p.minutes?nextAt(p):0};
  }
  for(const evt of ["focus","online"])window.addEventListener(evt,tick);
  document.addEventListener("visibilitychange",tick);
  window.addEventListener("storage",e=>{if(e.key===KEY){schedule();emit();}});
  document.addEventListener("DOMContentLoaded",()=>{
    pauseUntilConfirmed().catch(()=>pauseBrowser()).finally(schedule);
  },{once:true});
  return {options,available,status,settings,pauseBrowser,run,signal};
})();
