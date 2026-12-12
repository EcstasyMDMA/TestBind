"use strict";

/* Pure reconciliation; no credentials, storage, or network.
   Only explicitly recorded IDs are deleted; an absent entry does not count. */
const TestBindSyncMerge=(()=>{
  const FORMAT="testbind-drive-library",SCHEMA=1;
  const ID=/^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$/u;
  const plain=(value,n)=>typeof value==="string"&&value.length<=n&&value.trim()&&
    !/[\u0000-\u001f\u007f]/u.test(value)?value.trim():"";
  function invalid(text="Копия TestBind повреждена. Локальные тесты не изменены."){throw Error(text);}
  const TYPES=["folders","tests"];
  function idsOf(raw,max){
    if(raw===undefined)return [];
    if(!Array.isArray(raw)||raw.length>max||raw.some(id=>typeof id!=="string"||!ID.test(id)))invalid();
    return [...new Set(raw)].sort();
  }
  const aliasesOf=(row)=>idsOf(row.syncAliases,150);
  const identity=row=>[row.id,...aliasesOf(row)];
  function deleted(raw){
    if(raw!==undefined&&(!raw||typeof raw!=="object"||Array.isArray(raw)))invalid();
    return {folders:idsOf(raw?.folders,12000),tests:idsOf(raw?.tests,12000)};
  }
  const attachAliases=(row,ids)=>{
    const kept=idsOf([...new Set(ids.filter(x=>x!==row.id))],150);
    if(kept.length)row.syncAliases=kept;
    return row;
  };
  function shape(raw,normalizeQuestions,normalizeMetadata){
    if(!raw||raw.format!==FORMAT||raw.schema!==SCHEMA||!Array.isArray(raw.folders)||!Array.isArray(raw.tests)||
      raw.folders.length>800||raw.tests.length>1200)invalid();
    const folders=[],tests=[],ids=new Map(),uq=new Set();
    for(const f of raw.folders){
      if(!f||typeof f.id!=="string"||!ID.test(f.id)||ids.has(f.id)||!plain(f.name,80)||
        f.parentId!=null&&(typeof f.parentId!=="string"||!ID.test(f.parentId)))invalid();
      const row={id:f.id,name:plain(f.name,80),parentId:f.parentId??null};
      attachAliases(row,aliasesOf(f));folders.push(row);ids.set(f.id,row);
    }
    for(const folder of folders){
      let cursor=folder, seen=new Set([folder.id]);
      while(cursor.parentId){
        if(seen.has(cursor.parentId)||!ids.has(cursor.parentId)||seen.size>=80)invalid();
        seen.add(cursor.parentId);cursor=ids.get(cursor.parentId);
      }
    }
    let total=0;
    for(const t of raw.tests){
      if(!t||typeof t.id!=="string"||!ID.test(t.id)||uq.has(t.id)||!plain(t.name,80)||
         t.folderId!=null&&(!ids.has(t.folderId))||
         !Array.isArray(t.questions)||!t.questions.length||t.questions.length>1200||
         ![undefined,"quiz","cards"].includes(t.studyKind))invalid();
      total+=t.questions.length;
      if(total>100000)invalid("В копии больше 100 000 вопросов. Синхронизация остановлена.");
      const questions=normalizeQuestions(t.questions);
      if(!Array.isArray(questions)||questions.length!==t.questions.length)invalid();
      const meta=normalizeMetadata(t);
      tests.push(attachAliases({id:t.id,name:plain(t.name,80),folderId:t.folderId??null,studyKind:t.studyKind??"quiz",questions,meta},aliasesOf(t)));
      uq.add(t.id);
    }
    return {format:FORMAT,schema:SCHEMA,folders,tests,deleted:deleted(raw.deleted)};
  }
  const stable=value=>Array.isArray(value)?value.map(stable):
    value&&typeof value==="object"?Object.fromEntries(Object.keys(value).sort().map(k=>[k,stable(value[k])])):value;
  const canonical=value=>JSON.stringify(stable(value));
  const key=s=>s.normalize("NFC").toLocaleLowerCase("ru");
  const signature=t=>canonical({studyKind:t.studyKind,questions:t.questions,meta:t.meta??{}});
  function uniqueList(raw,parent,kind,rows,field){
    const reserved=new Set(rows.filter(r=>r[field]===parent&&(!kind||r.studyKind===kind)).map(r=>key(r.name)));
    let name=raw, i=1;
    while(reserved.has(key(name))){
      const suffix=" ("+(++i)+")";name=raw.slice(0,80-suffix.length).trimEnd()+suffix;
    }
    return name;
  }
  // New folders match the existing path by name. When a named test differs,
  // keep the local version and add a separately named copy of the remote version.
  function unionDeletion(copies){
    const sets={folders:new Set(),tests:new Set()};
    for(const copy of copies)for(const type of TYPES)for(const id of deleted(copy.deleted)[type])sets[type].add(id);
    for(const type of TYPES){
      const graph=new Map();
      for(const copy of copies)for(const row of copy[type]){
        const siblings=aliasesOf(row);
        if(siblings.length){
          const direct=graph.get(row.id)??[];direct.push(...siblings);graph.set(row.id,direct);
          for(const alias of siblings){const back=graph.get(alias)??[];back.push(row.id);graph.set(alias,back);}
        }
      }
      for(const id of sets[type])for(const alias of graph.get(id)??[])sets[type].add(alias);
    }
    return deleted(Object.fromEntries(TYPES.map(t=>[t,[...sets[t]]])));
  }
  function prune(copy,journal){
    const dropF=new Set(journal.folders),dropT=new Set(journal.tests);
    const parentOf=new Map(copy.folders.map(f=>[f.id,f.parentId]));
    function parent(id){
      for(let steps=0;id&&dropF.has(id)&&steps<800;steps++)id=parentOf.get(id)??null;
      return id??null;
    }
    const folders=copy.folders.filter(f=>!dropF.has(f.id)).map(f=>({...f,parentId:parent(f.parentId)}));
    const tests=copy.tests.filter(t=>!dropT.has(t.id)).map(t=>({...t,folderId:parent(t.folderId)}));
    return {...copy,folders,tests,deleted:journal};
  }
  function merge(local,remote,newId){
    const journal=unionDeletion([local,remote]);
    local=prune(local,journal);remote=prune(remote,journal);
    const folders=local.folders.map(f=>({...f})), tests=local.tests.map(t=>({...t}));
    const remap=new Map(), folderById=new Map(remote.folders.map(f=>[f.id,f]));
    const testIds=new Set([...journal.tests,...tests.map(t=>t.id)]), folderIds=new Set([...journal.folders,...folders.map(f=>f.id)]);
    let addedFolders=0,addedTests=0,duplicates=0;
    const uniqueId=(hint,ids)=>{
      if(ID.test(hint)&&!ids.has(hint)){ids.add(hint);return hint}
      for(let i=0;i<16;i++){
        const fresh=newId();if(typeof fresh==="string"&&ID.test(fresh)&&!ids.has(fresh)){ids.add(fresh);return fresh;}
      }
      return invalid("Не удалось создать новый идентификатор. Локальные тесты не изменены.");
    };
    function place(f){
      if(remap.has(f.id))return remap.get(f.id);
      const parentId=f.parentId===null?null:place(folderById.get(f.parentId));
      const same=folders.find(x=>x.parentId===parentId&&key(x.name)===key(f.name));
      const id=same?.id??uniqueId(f.id,folderIds);
      if(!same){folders.push(attachAliases({id,name:f.name,parentId}, id===f.id?aliasesOf(f):[]));addedFolders++;}
      else if(folders.every(x=>x===same||!identity(x).some(k=>identity(f).includes(k))))
        attachAliases(same,[...identity(same),...identity(f)]);
      remap.set(f.id,id);return id;
    }
    for(const f of remote.folders)place(f);
    for(const t of remote.tests){
      const folderId=t.folderId===null?null:remap.get(t.folderId);
      const stem=t.name, sig=signature(t);
      const match=tests.find(x=>x.folderId===folderId&&x.studyKind===t.studyKind&&
        (x.id===t.id||key(x.name)===key(stem)||x.name===conflictName(stem)||
          x.name.startsWith(conflictName(stem)+" ("))&&signature(x)===sig);
      if(match){
        if(tests.every(x=>x===match||!identity(x).some(k=>identity(t).includes(k))))
          attachAliases(match,[...identity(match),...identity(t)]);
        duplicates++;continue;
      }
      const collision=tests.some(x=>x.folderId===folderId&&x.studyKind===t.studyKind&&key(x.name)===key(stem));
      const name=uniqueList(collision?conflictName(stem):stem,folderId,t.studyKind,tests,"folderId");
      const id=uniqueId(t.id,testIds),{syncAliases,...rest}=t;
      const independent=tests.every(x=>!identity(x).some(k=>identity(t).includes(k)));
      tests.push(attachAliases({...rest,id,name,folderId},id===t.id&&independent?syncAliases??[]:[]));addedTests++;
    }
    if(folders.length>800||tests.length>1200)invalid("Объединённая библиотека превышает лимит. Локальные тесты не изменены.");
    return {copy:{format:FORMAT,schema:SCHEMA,folders,tests,deleted:journal},addedFolders,addedTests,duplicates};
  }
  function conflictName(stem){const suffix=" · копия";return stem.slice(0,80-suffix.length).trimEnd()+suffix;}
  return {FORMAT,SCHEMA,shape,merge,canonical,deleted,unionDeletion,prune,identity};
})();
if(typeof module==="object"&&module.exports)module.exports=TestBindSyncMerge;
