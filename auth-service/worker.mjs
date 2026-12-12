const SCOPE="https://www.googleapis.com/auth/drive.appdata";
const AUTHORIZE="https://accounts.google.com/o/oauth2/v2/auth", TOKEN="https://oauth2.googleapis.com/token";
const FIREFOX_RETURN="https://ce0478e3e685a0fcdf460886dcc43c846ae8fa18.extensions.allizom.org/";
const CHROMIUM_DEV_RETURN="https://hffebemhocafapfcgbjeilgjplokedhd.chromiumapp.org/";
const SESSION_TTL=30*24*60*60_000, SESSION_AAD=new TextEncoder().encode("TestBind Firefox Google session v1");
const TTL=10*60_000, DIGEST=/^[A-Za-z0-9_-]{43}$/u, OPAQUE=/^[A-Za-z0-9_-]{15,700}\.[A-Za-z0-9_-]{43}$/u;
const headers={"Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff",
 "Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'"};
const send=(body,status=200,type="text/plain; charset=utf-8")=>new Response(body,{status,headers:{...headers,"Content-Type":type}});
const json=(body,status=200)=>send(JSON.stringify(body),status,"application/json; charset=utf-8");
const redirect=url=>new Response(null,{status:303,headers:{...headers,Location:String(url)}});
const b64=value=>btoa(String.fromCharCode(...new Uint8Array(value))).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");
const bytes=value=>Uint8Array.from(atob(value.replace(/-/g,"+").replace(/_/g,"/")),x=>x.charCodeAt(0));
const text=new TextEncoder(), decoder=new TextDecoder("utf-8",{fatal:true});
function pin(env){
 const u=new URL(env.TESTBIND_ORIGIN);
 if(u.origin!==env.TESTBIND_ORIGIN||u.protocol!=="https:"||u.username||u.password||u.port)throw Error("origin");
 return u.origin;
}
async function key(env){
 if(typeof env.TESTBIND_STATE_KEY!=="string"||env.TESTBIND_STATE_KEY.length<43)throw Error("key");
 return crypto.subtle.importKey("raw",text.encode(env.TESTBIND_STATE_KEY),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
}
async function makeState(claims,env){
 const encoded=b64(text.encode(JSON.stringify(claims)));
 return encoded+"."+b64(await crypto.subtle.sign("HMAC",await key(env),text.encode(encoded)));
}
async function readState(state,env,now){
 if(typeof state!=="string"||!OPAQUE.test(state))return null;
 try{
   const [data,mac]=state.split(".");
   if(!await crypto.subtle.verify("HMAC",await key(env),bytes(mac),text.encode(data)))return null;
   const c=JSON.parse(decoder.decode(bytes(data)));
   return DIGEST.test(c.nonce)&&DIGEST.test(c.challenge)&&Number.isSafeInteger(c.time)&&c.time<=now&&now-c.time<=TTL?c:null;
 }catch{return null;}
}
async function sessionKey(env){
 const raw=await crypto.subtle.importKey("raw",text.encode(env.TESTBIND_STATE_KEY),"HKDF",false,["deriveKey"]);
 return crypto.subtle.deriveKey({name:"HKDF",hash:"SHA-256",salt:text.encode(pin(env)),info:SESSION_AAD},raw,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
async function seal(refresh,until,env){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 return b64(iv)+"."+b64(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:SESSION_AAD},await sessionKey(env),text.encode(JSON.stringify({refresh,until}))));
}
async function unseal(value,env,now){
 if(typeof value!=="string"||!/^[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{20,5000}$/u.test(value))return null;
 try{
  const [iv,blob]=value.split(".");
  const c=JSON.parse(decoder.decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes(iv),additionalData:SESSION_AAD},await sessionKey(env),bytes(blob))));
  return codeOk(c.refresh)&&Number.isSafeInteger(c.until)&&c.until>now?c:null;
 }catch{return null;}
}
function allowedBrowserReturn(url,env){
 if(url===FIREFOX_RETURN||url===CHROMIUM_DEV_RETURN)return true;
 const store=env.TESTBIND_CHROMIUM_STORE_RETURN;
 return typeof store==="string"&&/^https:\/\/[a-p]{32}\.chromiumapp\.org\/$/u.test(store)&&url===store;
}
function codeOk(code){return typeof code==="string"&&code.length>0&&code.length<=2500&&!/[\x00-\x20\x7f]/u.test(code);}
async function smallBody(req,limit=4096){
 const type=req.headers.get("content-type")?.split(";",1)[0].trim();
 if(type!=="application/json"||Number(req.headers.get("content-length"))>limit||!req.body)return null;
 const decoder=new TextDecoder("utf-8",{fatal:true}), reader=req.body.getReader();let n=0,result="";
 for(;;){const {value,done}=await reader.read();if(done)break;
   n+=value.byteLength;if(n>limit){await reader.cancel();return null;}
   result+=decoder.decode(value,{stream:true});
 }
 try{return JSON.parse(result+decoder.decode());}catch{return null;}
}
function validGrant(got,allowOriginalScope=false){
 const expires=Number(got?.expires_in);
 return typeof got?.access_token==="string"&&got.access_token.length>=8&&got.access_token.length<=8192&&!/\s/u.test(got.access_token)
   && ((allowOriginalScope&&got.scope==null)||(typeof got.scope==="string"&&got.scope.split(/\s+/u).includes(SCOPE)))
   && typeof got.token_type==="string"&&got.token_type.toLowerCase()==="bearer"&&Number.isFinite(expires)&&expires>0;
}
const finishMarkup='<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>TestBind · Google Drive</title><h1>TestBind</h1><p>Вернись на вкладку TestBind, чтобы закончить подключение. Если расширение не запущено, закрой эту вкладку и попробуй ещё раз.</p></html>';
export function createWorker({fetcher=fetch,clock=Date.now}={}){
 return {async fetch(req,env){
  try{
   const url=new URL(req.url), origin=pin(env);
   if(url.origin!==origin)return send("Not found",404);
   const callback=origin+"/oauth/callback";
   if(req.method==="GET"&&url.pathname==="/oauth/capabilities"){
     const allowed=allowedBrowserReturn(url.searchParams.get("redirect_uri"),env);
     return json({browser_return:allowed},allowed?200:400);
   }
   if(req.method==="GET"&&url.pathname==="/oauth/finish")
     return send(finishMarkup,200,"text/html; charset=utf-8");
   if(typeof env.GOOGLE_CLIENT_ID!=="string"||!/^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/u.test(env.GOOGLE_CLIENT_ID)||
      typeof env.GOOGLE_CLIENT_SECRET!=="string"||!env.GOOGLE_CLIENT_SECRET)return json({error:"unconfigured"},503);
   if(req.method==="GET"&&url.pathname==="/oauth/start"){
     const nonce=url.searchParams.get("nonce"),challenge=url.searchParams.get("challenge");
     const returnTo=url.searchParams.get("redirect_uri");
     if(returnTo!==null&&!allowedBrowserReturn(returnTo,env))return json({error:"invalid_return"},400);
     const persistent=returnTo!==null;
     if(!nonce||!challenge||!DIGEST.test(nonce)||!DIGEST.test(challenge))return json({error:"invalid_request"},400);
     const auth=new URL(AUTHORIZE);
     auth.search=new URLSearchParams({client_id:env.GOOGLE_CLIENT_ID,redirect_uri:callback,response_type:"code",
       scope:SCOPE,state:await makeState({nonce,challenge,time:clock(),...(persistent?{persistent:true,returnTo}:{})},env),code_challenge:challenge,
       code_challenge_method:"S256",access_type:persistent?"offline":"online",prompt:persistent?"consent select_account":"select_account"}).toString();
     return redirect(auth);
   }
   if(req.method==="GET"&&url.pathname==="/oauth/callback"){
     const state=url.searchParams.get("state"), code=url.searchParams.get("code");
     const claims=await readState(state,env,clock());
     if(!claims)return json({error:"invalid_state"},400);
     const destination=claims.persistent===true?(claims.returnTo??FIREFOX_RETURN):null;
     if(destination!==null&&!allowedBrowserReturn(destination,env))return json({error:"invalid_return"},400);
     const finish=new URL(destination??"/oauth/finish",origin);
     const reply=new URLSearchParams({state,...(!url.searchParams.has("error")&&codeOk(code)?{code}:{error:"not_authorized"})});
     if(claims.persistent===true)finish.search=reply.toString();else finish.hash=reply.toString();
     return redirect(finish);
   }
   if(req.method==="POST"&&url.pathname==="/oauth/exchange"){
     const data=await smallBody(req);
     if(!data||!codeOk(data.code)||typeof data.verifier!=="string"||!/^[A-Za-z0-9_-]{43,86}$/u.test(data.verifier))
       return json({error:"invalid_request"},400);
     const claims=await readState(data.state,env,clock());
     const challenge=b64(await crypto.subtle.digest("SHA-256",text.encode(data.verifier)));
     if(!claims||challenge!==claims.challenge)return json({error:"invalid_state"},400);
     const payload=new URLSearchParams({code:data.code,code_verifier:data.verifier,client_id:env.GOOGLE_CLIENT_ID,
       client_secret:env.GOOGLE_CLIENT_SECRET,redirect_uri:callback,grant_type:"authorization_code"});
     const upstream=await fetcher(TOKEN,{method:"POST",body:payload,redirect:"error",signal:AbortSignal.timeout(10_000),
       headers:{"Content-Type":"application/x-www-form-urlencoded","Accept":"application/json"}});
     if(!upstream.ok)return json({error:"google_exchange_failed"},502);
     const got=await upstream.json();
     const expires=Number(got.expires_in);
     if(!validGrant(got))return json({error:"scope_missing"},403);
     if(claims.persistent===true&&!codeOk(got.refresh_token))return json({error:"offline_access_missing"},403);
     const session=claims.persistent===true?await seal(got.refresh_token,clock()+SESSION_TTL,env):null;
     return json({token:got.access_token,expires_in:Math.min(3600,expires),...(session?{session}:{})});
   }
   if(req.method==="POST"&&url.pathname==="/oauth/refresh"){
     const data=await smallBody(req,7000), current=await unseal(data?.session,env,clock());
     if(!current)return json({error:"session_expired"},401);
     const payload=new URLSearchParams({refresh_token:current.refresh,client_id:env.GOOGLE_CLIENT_ID,
       client_secret:env.GOOGLE_CLIENT_SECRET,grant_type:"refresh_token"});
     const upstream=await fetcher(TOKEN,{method:"POST",body:payload,redirect:"error",signal:AbortSignal.timeout(10_000),
       headers:{"Content-Type":"application/x-www-form-urlencoded","Accept":"application/json"}});
     if(!upstream.ok){
       let kind=null;
       try{kind=(await upstream.json()).error;}catch{}
       if(upstream.status===400&&kind==="invalid_grant")return json({error:"session_expired"},401);
       return json({error:"google_exchange_failed"},502);
     }
     const got=await upstream.json();
     if(!validGrant(got,true))return json({error:"scope_missing"},403);
     const session=codeOk(got.refresh_token)?await seal(got.refresh_token,current.until,env):null;
     return json({token:got.access_token,expires_in:Math.min(3600,Number(got.expires_in)),...(session?{session}:{})});
   }
   return send("Not found",404);
  }catch{return json({error:"service_unavailable"},503);}
 }};
}
export default createWorker();
