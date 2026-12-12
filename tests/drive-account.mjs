import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const base="https://drive-fixture.invalid",redirect="https://returned.extensions.allizom.org/",slot="testbind_drive_connection_v1";
const timerKey="testbind-drive-timer-v1", handle=(letter)=>letter.repeat(16)+"."+letter.repeat(43);
let now=1_900_000_000_000, chosen="a", expired=false, failSync=false, accounts=[], writes=[], uploads=[], handles={a:handle("a"),b:handle("b")};
const appStore=new Map, sessions={}, listeners=new Set;
let enteredPending;const pending=new Promise(resolve=>{enteredPending=resolve;});
let serial=Promise.resolve();
const locks={request(_name,settings,fn){
  if(typeof settings==="function")fn=settings;
  const next=serial.then(()=>fn({}));serial=next.catch(()=>{});return next;
}};
function mutate(key,value){
  const oldValue=sessions[key];if(value===undefined)delete sessions[key];else sessions[key]=structuredClone(value);
  for(const cb of listeners)cb({[key]:{oldValue,newValue:sessions[key]}},"local");
}
const browser={runtime:{getBrowserInfo:()=>({})},permissions:{request:async()=>true},storage:{
  local:{get:async k=>({[k]:structuredClone(sessions[k])}),set:async o=>{for(const [k,v] of Object.entries(o))mutate(k,v);},remove:async k=>{mutate(k,undefined);}},
  onChanged:{addListener:f=>listeners.add(f),removeListener:f=>listeners.delete(f)}},identity:{getRedirectURL:()=>redirect,launchWebAuthFlow:async ({url})=>{
    const p=new URL(url).searchParams;const claims={nonce:p.get("nonce"),challenge:p.get("challenge"),persistent:true};
    const state=Buffer.from(JSON.stringify(claims)).toString("base64url")+"."+("P".repeat(43));
    const s=new URL(redirect);s.search=new URLSearchParams({state,code:"code-"+chosen});return s.href;
  }}};
const doc=new EventTarget();Object.assign(doc,{hidden:false,querySelector:()=>null,getElementById:()=>({})});
const page=new EventTarget();
const sandbox={console,document:doc,window:page,browser,navigator:{locks,onLine:true},stage:"home",activePane:"library",
  TESTBIND_AUTH_ORIGIN:base,URL,URLSearchParams,crypto,btoa,atob,TextEncoder,AbortController,AbortSignal,Event,
  Date:{now:()=>now},setTimeout:()=>1,clearTimeout(){},localStorage:{getItem:k=>appStore.get(k)??null,setItem:(k,v)=>appStore.set(k,v)},
  fetch:async (input,init)=>{
    const url=new URL(input);
    if(url.origin==="https://api.fixture.invalid"){
      if(init.signal.aborted)throw init.signal.reason;
      if(url.pathname==="/pending")return new Promise((_resolve,reject)=>{
        init.signal.addEventListener("abort",()=>reject(init.signal.reason),{once:true});enteredPending();
      });
      if(init.method==="POST")writes.push(init.headers.Authorization);
      return Response.json({});
    }
    const args=JSON.parse(init.body);
    if(url.pathname==="/oauth/refresh"){
      const who=Object.keys(handles).find(x=>handles[x]===args.session);
      if(!who||expired)return Response.json({error:"session_expired"},{status:401});
      accounts.push(who);return Response.json({token:"fixture-token-"+who,expires_in:3600});
    }
    if(url.pathname==="/oauth/exchange"){
      const who=args.code.slice(-1);accounts.push(who);
      return Response.json({token:"fixture-token-"+who,expires_in:3600,session:handles[who]});
    }
    throw Error("Unexpected fixture URL");
  },TestBindDriveLibrary:{async synchronize(token,_update,request,guard){
    assert.equal(typeof request,"function");assert.equal(typeof guard,"function");
    if(failSync)throw Error("Fixture cloud error");
    uploads.push(token);
    await guard();
    await request("https://api.fixture.invalid/list", {signal:new AbortController().signal});
    return {total:1};
  }}};
function make(){
 const c=vm.createContext({...sandbox});
 for(const file of ["drive-timer.js","drive-extension.js"])vm.runInContext(fs.readFileSync(new URL("../browser/chromium/extension/"+file,import.meta.url),"utf8"),c);
 return {session:c.TestBindBrowserDriveSession,timer:vm.runInContext("TestBindDriveTimer",c)};
}
function due(){now+=5*60_000;}
mutate(slot,{origin:base,handle:handles.a}); // upgraded profile, prior unbound timer setting exists
appStore.set(timerKey,JSON.stringify({minutes:5,since:now-500000,success:now-600000}));
const a=make();
assert.equal((await a.session.connection()).generation,"legacy");
assert.equal(await a.timer.run({automatic:true}),null);
assert.equal(a.timer.status().minutes,0);assert.equal(uploads.length,0);assert.equal(accounts.length,0);
await assert.rejects(a.timer.run(),/Подтверди отправку/);
failSync=true;await assert.rejects(a.timer.run({confirmedGeneration:"legacy"}),/Fixture cloud error/);failSync=false;
assert.equal((await a.session.connection()).confirmed,false);
assert.equal((await a.timer.run({confirmedGeneration:"legacy"})).total,1);
const generationA=(await a.session.connection()).generation;assert.notEqual(generationA,"legacy");
assert.equal((await a.session.connection()).confirmed,true);
a.timer.settings(5);due();assert.equal((await a.timer.run({automatic:true})).total,1);
assert.deepEqual(uploads,["fixture-token-a","fixture-token-a"]);
const stale=a.session.guard(generationA);
await stale.check();
const pendingRequest=stale.fetch("https://api.fixture.invalid/pending");
const aborted=assert.rejects(pendingRequest,error=>error.name==="AbortError");
await pending;
expired=true;now+=3600000;
await assert.rejects(a.timer.run({automatic:true}),/Доступ Google истёк/);
assert.equal(await a.session.connection(),null);
assert.equal(a.timer.status().minutes,0);
await aborted;
await assert.rejects(stale.fetch("https://api.fixture.invalid/write",{method:"POST",headers:{Authorization:"fixture-token-a"}}),/Подключение Google изменилось/);
assert.deepEqual(writes,[]);stale.close();
expired=false;chosen="b";await a.session.connect();
const connectionB=await a.session.connection();assert.notEqual(connectionB.generation,generationA);assert.equal(connectionB.confirmed,false);
a.timer.settings(5);due();assert.equal(await a.timer.run({automatic:true}),null);assert.equal(a.timer.status().minutes,0);
await assert.rejects(a.timer.run({confirmedGeneration:generationA}),/Подтверди отправку/);
assert.equal(uploads.length,2);
await a.timer.run({confirmedGeneration:connectionB.generation});assert.equal(uploads.at(-1),"fixture-token-b");
assert.equal(a.timer.status().minutes,0);
await a.session.disconnect();assert.equal(await a.session.connection(),null);
console.log("PASS legacy upgrade, two account generations, explicit first upload, failed upload unconfirmed, old timer off, expiry, stale writes rejected, manual disconnect");
