import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createWorker} from '../auth-service/worker.mjs';
const origin="https://testbind-auth.example", scope="https://www.googleapis.com/auth/drive.appdata";
let now=1830000000000,calls=0,grant=scope;const approved=new Map();
const env={TESTBIND_ORIGIN:origin,GOOGLE_CLIENT_ID:"12345-test.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET:"mock-service-only",TESTBIND_STATE_KEY:"mock.".repeat(18)};
const b64=a=>Buffer.from(a).toString("base64url");
const sha=async v=>b64(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v)));
const worker=createWorker({clock:()=>now,fetcher:async(url,init)=>{
  calls++;assert.equal(url,"https://oauth2.googleapis.com/token");assert.equal(init.redirect,"error");
  assert.equal(init.body.get("client_secret"),env.GOOGLE_CLIENT_SECRET);
  if(init.body.get("grant_type")==="refresh_token"){
    if(grant==="expired")return Response.json({error:"invalid_grant"},{status:400});
    assert.equal(init.body.get("refresh_token"),"test_google_refresh");
    return Response.json({access_token:"mock_drive_refreshed",token_type:"Bearer",expires_in:3600});
  }
  assert.equal(init.body.get("redirect_uri"),origin+"/oauth/callback");
  const code=init.body.get("code");
  assert.equal(await sha(init.body.get("code_verifier")),approved.get(code));
  if(!approved.delete(code))return new Response('{}',{status:403});
  return Response.json({access_token:"mock_drive_token",token_type:"Bearer",scope:grant,expires_in:3600,refresh_token:"test_google_refresh"});
}});
const go=(url,init)=>worker.fetch(new Request(new URL(url,origin),init),env);
const post=body=>go("/oauth/exchange",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
let serial=0;
async function consent(startUrl){
 const start=await go(startUrl);assert.equal(start.status,303);
 const google=new URL(start.headers.get("location"));assert.equal(google.origin,"https://accounts.google.com");
 const state=google.searchParams.get("state");
 assert.equal(google.searchParams.get("scope"),scope);assert.equal(google.searchParams.get("access_type"),"online");
 assert.equal(google.searchParams.get("code_challenge_method"),"S256");
 const code="mock/"+(++serial);approved.set(code,google.searchParams.get("code_challenge"));
 const result=await go("/oauth/callback?"+new URLSearchParams({state,code}));
 assert.equal(result.status,303);
 const finish=result.headers.get("location");assert(finish.startsWith(origin+"/oauth/finish#"));
 const page=await go(finish);assert.equal(page.status,200);
 assert(!/script/i.test(await page.text()));
 return {state,code,finish};
}
const verifier=b64(crypto.getRandomValues(new Uint8Array(48))), nonce=b64(crypto.getRandomValues(new Uint8Array(32)));
const challenge=await sha(verifier);
const {state,code}=await consent("/oauth/start?"+new URLSearchParams({nonce,challenge}));
assert.equal((await post({state,code,verifier:"x".repeat(64)})).status,400);assert.equal(calls,0);
const tampered=(state[0]==="A"?"B":"A")+state.slice(1);
assert.equal((await post({state:tampered,code,verifier})).status,400);assert.equal(calls,0);
const ok=await post({state,code,verifier});assert.equal(ok.headers.get("cache-control"),"no-store");
assert.deepEqual(await ok.json(),{token:"mock_drive_token",expires_in:3600});
now+=610000;assert.equal((await post({state,code,verifier})).status,400);
assert.equal((await go("https://other.example/oauth/start")).status,404);
assert.equal((await go("/oauth/start?nonce=incorrect&challenge=incorrect")).status,400);
console.log("PASS worker: signed state, PKCE, allowed host, correct token endpoint, no refresh token, expiry and rejection of invalid requests");

const firefox="https://"+Buffer.from(await crypto.subtle.digest("SHA-1",new TextEncoder().encode("cards-to-test@offline.invalid"))).toString("hex")+".extensions.allizom.org/";
const call=(path,data)=>go(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
async function authorizePopup(start){
 const response=await go(start);assert.equal(response.status,303);
 const google=new URL(response.headers.get("location"));
 assert.equal(google.searchParams.get("redirect_uri"),origin+"/oauth/callback");
 assert.equal(google.searchParams.get("access_type"),"offline");
 const state=google.searchParams.get("state"),code="popup/"+(++serial);
 approved.set(code,google.searchParams.get("code_challenge"));
 const done=await go("/oauth/callback?"+new URLSearchParams({state,code}));
 const returned=new URL(done.headers.get("location"));
 assert.equal(returned.origin+"/",firefox);assert.equal(returned.searchParams.get("code"),code);
 return returned.href;
}
assert.equal((await go("/oauth/start?"+new URLSearchParams({nonce,challenge,redirect_uri:"https://other.example/"}))).status,400);
let launches=0, permission, stored={}, responseStatus=200;
function client(){
 const trigger={}, context=vm.createContext({URL,URLSearchParams,TextEncoder,Uint8Array,btoa,atob,crypto,setTimeout,clearTimeout,AbortController,
 document:{getElementById:()=>trigger}, TESTBIND_AUTH_ORIGIN:origin,
 browser:{runtime:{getBrowserInfo:()=>{}}, permissions:{request:async p=>(permission=p,true)},
 identity:{getRedirectURL:()=>firefox,launchWebAuthFlow:async({url,interactive})=>{assert(interactive);launches++;return authorizePopup(url)}},
 storage:{local:{get:async k=>({[k]:stored[k]}),set:async o=>Object.assign(stored,o),remove:async k=>{delete stored[k]}}}},
 fetch:async(url,init)=>{if(responseStatus!==200)throw Error("offline fixture");return go(url,init)}});
 vm.runInContext(fs.readFileSync(new URL("../browser/chromium/extension/drive-extension.js",import.meta.url),"utf8"),context);
 assert.equal(trigger.hidden,false);return context;
}
let clientA=client(),session=clientA.TestBindBrowserDriveSession;
assert.equal(await session.linked(),false);
await session.connect();assert.equal(launches,1);assert.deepEqual([...permission.origins],[origin+"/*","https://www.googleapis.com/*"]);
const raw=Object.values(stored)[0];
assert(!JSON.stringify(raw).includes("test_google_refresh"));assert(!JSON.stringify(raw).includes("mock_drive_token"));
assert.equal(await clientA.authorizeTestBindBrowserDrive(),"mock_drive_token");assert.equal(launches,1);
const bad=raw.handle.split(".");bad[1]=(bad[1][0]==="a"?"b":"a")+bad[1].slice(1);
assert.equal((await call("/oauth/refresh",{session:bad.join(".")})).status,401);
let clientB=client();assert.equal(await clientB.TestBindBrowserDriveSession.linked(),true);
responseStatus=502;
await assert.rejects(clientB.authorizeTestBindBrowserDrive(),/Подключение не сброшено/);
assert.equal(await clientB.TestBindBrowserDriveSession.linked(),true);
responseStatus=200;
assert.equal(await clientB.authorizeTestBindBrowserDrive(),"mock_drive_refreshed");assert.equal(launches,1);
grant="expired";
let clientC=client();await assert.rejects(clientC.authorizeTestBindBrowserDrive(),/Доступ Google истёк/);
assert.equal(await clientC.TestBindBrowserDriveSession.linked(),false);assert.equal(launches,1);
grant=scope;await clientC.TestBindBrowserDriveSession.connect();assert.equal(launches,2);
await clientC.TestBindBrowserDriveSession.disconnect();assert.equal(await clientC.TestBindBrowserDriveSession.linked(),false);
console.log("PASS Firefox popup contract, encrypted session, renewal after restart without popup, fallback on outage, expiry, disconnect");
const publicKey=Buffer.from(fs.readFileSync(new URL("../browser/chromium/chromium-dev-public-key.txt",import.meta.url),"utf8").trim(),"base64");
const keyHash=Buffer.from(await crypto.subtle.digest("SHA-256",publicKey)).toString("hex").slice(0,32);
const chromeId=[...keyHash].map(x=>"abcdefghijklmnop"[parseInt(x,16)]).join("");
const chromeReturn="https://"+chromeId+".chromiumapp.org/";
const chromeStore="https://"+"b".repeat(32)+".chromiumapp.org/";
const prod={...env,TESTBIND_CHROMIUM_STORE_RETURN:chromeStore};
const withEnv=(url,opts=undefined,e=prod)=>worker.fetch(new Request(new URL(url,origin),opts),e);
for(const callback of [firefox,chromeReturn,chromeStore]){
 const probe=await withEnv("/oauth/capabilities?"+new URLSearchParams({redirect_uri:callback}));
 assert.equal(probe.status,200);assert.equal((await probe.json()).browser_return,true);
 const begin=await withEnv("/oauth/start?"+new URLSearchParams({nonce,challenge,redirect_uri:callback}));
 assert.equal(begin.status,303);
 const url=new URL(begin.headers.get("location"));
 assert.equal(url.searchParams.get("redirect_uri"),origin+"/oauth/callback");
 const state=url.searchParams.get("state");
 const returnTo=await withEnv("/oauth/callback?"+new URLSearchParams({state,error:"access_denied"}));
 const finished=new URL(returnTo.headers.get("location"));
 assert.equal(finished.origin+finished.pathname,callback);
 assert.equal(finished.searchParams.get("error"),"not_authorized");
}
const arbitrary="https://"+"c".repeat(32)+".chromiumapp.org/";
for(const bad of [arbitrary,chromeReturn+"other","https://unrelated.example/",chromeReturn+"?random=1"]){
 const begin=await withEnv("/oauth/start?"+new URLSearchParams({nonce,challenge,redirect_uri:bad}));
 assert.equal(begin.status,400);
}
console.log("PASS shared broker: Firefox, unpacked Chromium, exact configured store ID; all other destinations rejected");

let chromePermissions,chromeOpened=0,chromeFetches=0;
const chromiumStore={};
const chromiumContext=vm.createContext({URL,URLSearchParams,TextEncoder,Uint8Array,btoa,atob,crypto,setTimeout,clearTimeout,AbortController,AbortSignal,
 document:{getElementById:()=>({})}, TESTBIND_AUTH_ORIGIN:origin,
 chrome:{runtime:{},permissions:{request:async p=>(chromePermissions=p,true)},
 identity:{getRedirectURL:()=>chromeReturn,launchWebAuthFlow:async({url,interactive})=>{
    assert.equal(interactive,true);chromeOpened++;
    const done=await withEnv(url);const u=new URL(done.headers.get("location"));
    const state=u.searchParams.get("state"),code="chrome-example";
    approved.set(code,u.searchParams.get("code_challenge"));
    const next=await withEnv("/oauth/callback?"+new URLSearchParams({state,code}));
    return next.headers.get("location");
 }},
 storage:{local:{get:async k=>({[k]:chromiumStore[k]}),set:async o=>Object.assign(chromiumStore,o),remove:async k=>{delete chromiumStore[k]}}}},
 fetch:async(url,init)=>{chromeFetches++;return withEnv(url,init)}});
vm.runInContext(fs.readFileSync(new URL("../browser/chromium/extension/drive-extension.js",import.meta.url),"utf8"),chromiumContext);
await chromiumContext.TestBindBrowserDriveSession.connect();
assert.equal(chromeOpened,1);assert.equal(chromeFetches,3);
assert.equal("data_collection" in chromePermissions,false);
assert.equal(chromePermissions.origins.length,2);
assert.equal((await chromiumContext.TestBindBrowserDriveSession.connection()).confirmed,false);
assert.equal(await chromiumContext.authorizeTestBindBrowserDrive(),"mock_drive_token");
console.log("PASS Chromium API fixture: callback capability probe, popup, exchange, protected initial sync");
