"use strict";
const TestBindDriveLibrary=(()=>{
 const core=TestBindSyncMerge, transport=TestBindDriveTransport;
 const nonce=()=>crypto.randomUUID();
 const CACHE="testbind-sync-device-1", DELETIONS="testbind-sync-deletions-1";
 function readDeleted(){return core.deleted(JSON.parse(localStorage.getItem(DELETIONS)??"null")??undefined);}
 function revert(key,value){if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);}
 function withDeletion(folders,tests,apply){
   const previous=localStorage.getItem(DELETIONS), journal=readDeleted();
   const next=core.deleted({folders:[...new Set([...journal.folders,...folders.flatMap(core.identity)])],
     tests:[...new Set([...journal.tests,...tests.flatMap(core.identity)])]});
   localStorage.setItem(DELETIONS,JSON.stringify(next));
   try{return apply();}catch(error){revert(DELETIONS,previous);throw error;}
 }
 function deviceId(){
   let id=localStorage.getItem(CACHE);
   if(!id||!/^[0-9a-f-]{36}$/u.test(id)){id=nonce();localStorage.setItem(CACHE,id);}
   return id;
 }
 function scrubMeta(t){
   const meta=t.meta??t;
   const grading=cleanImportedGrading(meta.grading),credits=cleanTestCredits(meta.credits);
   const creator=creditText(meta.creator,100),creatorDetails=cleanCreatorDetails(meta.creatorDetails);
   return {...(grading?{grading}:{}),...(credits.length?{credits}:{}),...(creator?{creator}:{}),...(creatorDetails?{creatorDetails}:{})};
 }
 const validate=raw=>core.shape(raw,rows=>parse(JSON.stringify(rows)).items.map(serializeQuestion),scrubMeta);
 function raw(){return [localStorage.getItem(TEST_FOLDERS_KEY),localStorage.getItem(TESTS_KEY),localStorage.getItem(DELETIONS)];}
 function still(before){return raw().every((s,i)=>s===before[i]);}
 async function capture(){
   const before=raw(),folders=readTestFolders().map(f=>({id:f.id,name:f.name,
     parentId:testFolderParent(f,readTestFolders()),syncAliases:f.syncAliases})), tests=[];
   const valid=new Set(folders.map(f=>f.id));
   for(const entry of localTestList()){
     const t=await hydrateStoredTest(entry);
     tests.push({id:t.id,name:t.name,folderId:valid.has(t.folderId)?t.folderId:null,
       studyKind:isStoredCards(t)?"cards":"quiz",questions:t.questions,meta:scrubMeta(t),syncAliases:t.syncAliases});
   }
   if(!still(before))throw Error("Библиотека изменилась во время синхронизации. Попробуй ещё раз.");
   return {before,copy:validate({format:core.FORMAT,schema:core.SCHEMA,folders,tests,deleted:readDeleted()})};
 }
 async function apply(before,copy,current,device){
   if(!still(before))throw Error("Библиотека изменилась. Ни один локальный тест не заменён.");
   const originalF=readTestFolders(), originalT=localTestList();
   const byF=new Map(originalF.map(f=>[f.id,f])), byT=new Map(originalT.map(t=>[t.id,t]));
   const addT=copy.tests.filter(t=>!byT.has(t.id)), key="drive-sync-"+device;
   const folders=copy.folders.map(f=>{
     const {parentId,syncAliases,...previous}=byF.get(f.id)??{};
     return {...previous,id:f.id,name:f.name,...(f.parentId?{parentId:f.parentId}:{}),...(f.syncAliases?{syncAliases:f.syncAliases}:{})};
   });
   const entries=copy.tests.map(t=>{
     const {folderId,syncAliases,...previous}=byT.get(t.id)??{};
     return {...(byT.has(t.id)?previous:{id:t.id,name:t.name,questionCount:t.questions.length,bankKey:key,...t.meta,
         ...(t.studyKind==="cards"?{studyKind:"cards"}:{})}),
       ...(t.folderId?{folderId:t.folderId}:{}),...(t.syncAliases?{syncAliases:t.syncAliases}:{})};
   });
   const removed=originalT.filter(t=>!entries.some(row=>row.id===t.id));
   const same=(x,y)=>core.canonical(x)===core.canonical(y);
   const folderChanged=!same(folders,originalF),testsChanged=!same(entries,originalT),journalChanged=!same(copy.deleted,readDeleted());
   if(!folderChanged&&!testsChanged&&!journalChanged)return;
   // Write bodies first. No existing records or body keys are replaced.
   if(addT.length)await bankBodyTransaction("readwrite",db=>{for(const t of addT)db.add({id:t.id,bankKey:key,questions:t.questions});});
   try{
     if(!still(before))throw Error("Библиотека изменилась. Локальные тесты остались на месте.");
     try{
       if(folderChanged)writeTestFolders(folders);
       if(testsChanged)writeTestList(entries);
       if(journalChanged)localStorage.setItem(DELETIONS,JSON.stringify(copy.deleted));
     }catch(e){
       revert(TEST_FOLDERS_KEY,before[0]);revert(TESTS_KEY,before[1]);revert(DELETIONS,before[2]);throw e;
     }
   }catch(e){
     if(addT.length)await bankBodyTransaction("readwrite",db=>{for(const t of addT){const r=db.get(t.id);r.onsuccess=()=>{if(r.result?.bankKey===key)db.delete(t.id);};}}).catch(()=>{});
     throw e;
   }
   if(removed.length)removeDeletedFolderBodies(removed,entries);
   if((folderChanged||testsChanged)&&typeof drawSavedTests==="function"&&!document.hidden&&document.querySelector("#saved-list"))drawSavedTests();
 }
 async function synchronize(token,update,fetcher,guard=async()=>{}){
   const id=deviceId(),{before,copy}=await capture(), cloud=transport.connect(token,fetcher);
   update("Проверяю копии в Google Drive…");
   const records=await cloud.list();
   const latest=records.filter((f,i)=>records.findIndex(x=>x.device===f.device)===i);
   if(latest.reduce((sum,f)=>sum+f.size,0)>4*transport.LIMIT)throw Error("Облачные копии слишком велики для объединения за один раз.");
   const remote=[];
   for(const file of latest)remote.push(validate(await cloud.read(file)));
   const journal=core.unionDeletion([copy,...remote]);
   let merged=core.prune(copy,journal);
   for(const snapshot of remote)merged=core.merge(merged,core.prune(snapshot,journal),nonce).copy;
   // An alias learned on this run can link an existing tombstone to another copy.
   merged=core.prune(merged,core.unionDeletion([merged,...remote]));
   const originalF=new Set(copy.folders.map(x=>x.id)),originalT=new Set(copy.tests.map(x=>x.id));
   const finalF=new Set(merged.folders.map(x=>x.id)),finalT=new Set(merged.tests.map(x=>x.id));
   const diff=(a,b)=>[...a].filter(x=>!b.has(x)).length;
   const json=core.canonical(merged), digest=await folderBankDigest(json);
   if(!still(before))throw Error("Библиотека изменилась. Попробуй ещё раз.");
   update("Сохраняю копию…");
   await guard();
   await cloud.store({device:id,digest,json,existing:latest.find(f=>f.device===id)});
   await guard();
   await apply(before,merged,copy,id);
   return {addedTests:diff(finalT,originalT),addedFolders:diff(finalF,originalF),removedTests:diff(originalT,finalT),removedFolders:diff(originalF,finalF),total:merged.tests.length};
 }
 return {synchronize,capture,apply,validate,withDeletion};
})();
