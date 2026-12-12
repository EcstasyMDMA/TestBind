"use strict";

const TEST_BANK_DB="testbind-folder-banks-v1", TEST_BANK_BODY="tests";
let testBankConnection=null, folderBankSaving=false;
async function folderBankDigest(text){
  if(!globalThis.crypto?.subtle)throw Error("Нельзя проверить повторы импорта в этом окружении.");
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("");
}
function folderBankDb(){
  if(!testBankConnection)testBankConnection=new Promise((resolve,reject)=>{
    const req=indexedDB.open(TEST_BANK_DB,1);
    req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(TEST_BANK_BODY))req.result.createObjectStore(TEST_BANK_BODY,{keyPath:"id"})};
    req.onsuccess=()=>{req.result.onversionchange=()=>{req.result.close();testBankConnection=null};resolve(req.result)};
    req.onerror=()=>reject(Error("Не удалось открыть локальное хранилище больших тестов."));
    req.onblocked=()=>reject(Error("Хранилище занято. Закрой другие окна приложения и повтори."));
  }).catch(error=>{testBankConnection=null;throw error});
  return testBankConnection;
}
async function bankBodyTransaction(mode,apply){
  const db=await folderBankDb();
  return await new Promise((resolve,reject)=>{
    let tx;
    try{
      tx=db.transaction(TEST_BANK_BODY,mode);const result=apply(tx.objectStore(TEST_BANK_BODY));
      tx.oncomplete=()=>resolve(result?.result);
      tx.onerror=tx.onabort=()=>reject(Error("Не удалось "+(mode==="readwrite"?"записать в":"прочитать")+" хранилище больших тестов. Проверь, хватает ли места на устройстве."));
    }catch(e){try{tx?.abort()}catch{}reject(e)}
  });
}
async function hydrateStoredTest(entry){
  if(Array.isArray(entry.questions))return entry;
  if(!entry.bankKey||!Number.isInteger(entry.questionCount))throw Error("Не удалось прочитать сохранённый тест.");
  const saved=await bankBodyTransaction("readonly",store=>store.get(entry.id));
  if(!saved||saved.bankKey!==entry.bankKey||!Array.isArray(saved.questions)||saved.questions.length!==entry.questionCount)
    throw Error("Файл вопросов недоступен. Исходный HTML можно импортировать заново после удаления повреждённого теста.");
  return {...entry,questions:saved.questions,...(entry.bankMeta?{credits:await storedBankCredits(entry)}:{})};
}
async function storedBankCredits(entry){
  if(!entry.bankMeta)return [];
  const header=await bankBodyTransaction("readonly",store=>store.get(entry.bankMeta));
  if(!header||header.bankKey!==entry.bankKey)throw Error("Сведения об авторе не удалось прочитать.");
  return cleanTestCredits(header.credits);
}
function savedBankCreditsButton(entry){
  if(!entry.bankMeta)return null;
  const b=folderElement("button","Об авторе","test-credits-trigger");
  b.type="button";b.setAttribute("aria-haspopup","dialog");
  b.onclick=async()=>{
    b.disabled=true;
    try{const credits=await storedBankCredits(entry);b.disabled=false;showTestCredits(credits);}
    catch(e){const status=$("#library-status");if(status){status.textContent=e.message;status.classList.add("error");}}
    finally{b.disabled=false;}
  };
  return b;
}
function removeSavedBankBody(entry){
  if(entry.bankKey&&!Array.isArray(entry.questions)){
    let last=false;
    try{last=entry.bankMeta&&!localTestList().some(x=>x.bankMeta===entry.bankMeta)}catch{}
    void bankBodyTransaction("readwrite",store=>{store.delete(entry.id);if(last)store.delete(entry.bankMeta)}).catch(()=>{});
  }
}
// In the source format, fileGroups are the parts of one quiz, not library folders.
function bankFileLayout(branch){
  const files=branch.fileParts??[], fileNodes=new Set(files.map(part=>part.branch));
  const sections=branch.children.filter(child=>!fileNodes.has(child));
  if(!files.length)return {rows:branch.rows,sections};
  const used=new Set();
  function distinctBlock(raw){
    const title=raw.trim().slice(0,BLOCK_TITLE_LIMIT)||"Блок";
    let next=title,i=1;
    while(used.has(next)){const suffix=" ("+(++i)+")";next=title.slice(0,BLOCK_TITLE_LIMIT-suffix.length)+suffix;}
    used.add(next);return next;
  }
  const rows=[...branch.rows];
  if(rows.length){
    const block=distinctBlock("Основные вопросы");
    for(let i=0;i<rows.length;i++)rows[i]={...rows[i],block};
  }
  for(const {branch:file,rows:partRows} of files){
    const raw=file.name.replace(/\.txt$/iu,"").trim();
    const block=distinctBlock(/^\d+$/u.test(raw)?"Блок "+raw:raw);
    rows.push(...partRows.map(q=>({...q,block})));
  }
  return {rows,sections};
}
function importedBankPlan(entry,folders){
  const maxRows=1200,maxChars=1450000;
  let counter=0;
  const random=[...crypto.getRandomValues(new Uint8Array(12))].map(x=>x.toString(16).padStart(2,"0")).join("");
  const id=prefix=>prefix+random+(counter++).toString(36);
  const props={bankKey:entry.hierarchyKey};
  const addFolders=[], records=[], bodies=[];
  const takeName=(list,parent,raw,limit)=>{
    const base=raw.slice(0,limit);
    let name=base,i=1;
    const same=value=>value.trim().normalize("NFC").toLocaleLowerCase("ru");
    while(list.some(f=>(f.parentId??null)===parent&&same(f.name)===same(name))){
      const suffix=" ("+(++i)+")";name=base.slice(0,limit-suffix.length).trimEnd()+suffix;
    }
    return name;
  };
  function folder(name,parentId){
    const item={id:id("nbf"),name:takeName([...folders,...addFolders],parentId,name,80),...(parentId?{parentId}:{}),...props};
    addFolders.push(item);
    if(addFolders.length+folders.length>800)throw Error("Папки не добавлены: после импорта их будет больше 800.");
    return item.id;
  }
  const sourceTitle=entry.trainer.title;
  const name=/^Тренаж[её]р по физиологии$/iu.test(sourceTitle.trim())?"Физиология":sourceTitle;
  const rootId=folder(name,null);
  addFolders[0].bankLayout=2;
  const grading=cleanImportedGrading(entry.grading),credits=cleanTestCredits(entry.credits);
  const bankMeta=credits.length?id("nbm"):"";
  const metadata={...props,...(grading?{grading}:{}),...(bankMeta?{bankMeta}:{})};
  if(bankMeta)bodies.push({id:bankMeta,bankKey:entry.hierarchyKey,credits});
  function addTest(raw,rows,folderId){
    if(!rows.length)return;
    const chunks=[];
    let items=[], chars=2;
    for(const q of rows){
      const size=JSON.stringify(q).length+1;
      if(size>maxChars-2)throw Error("Один из вопросов не помещается в тест. Ничего не сохранено.");
      if(items.length&&(chars+size>maxChars||items.length>=maxRows)){chunks.push(items);items=[];chars=2;}
      items.push(q);chars+=size;
    }
    if(items.length)chunks.push(items);
    for(let i=0;i<chunks.length;i++){
      if(records.length>=600)throw Error("В этом HTML больше 600 отдельных тестов. Ничего не сохранено.");
      const suffix=chunks.length>1?" · "+(i+1)+"/"+chunks.length:"";
      const name=takeName(records.map(x=>({...x,parentId:x.folderId})),folderId,raw.slice(0,80-suffix.length)+suffix,80);
      const key=id("nbt");
      records.push({id:key,name,folderId,questionCount:chunks[i].length,...metadata});
      bodies.push({id:key,bankKey:entry.hierarchyKey,questions:chunks[i]});
    }
  }
  function visit(branch,parent,topic=false){
    const {rows,sections}=bankFileLayout(branch);
    const grouped=topic||sections.length>0;
    const destination=grouped?folder(branch.name,parent):parent;
    if(rows.length)addTest(grouped&&!branch.fileParts.length?"Все вопросы":branch.name,rows,destination);
    for(const child of sections)visit(child,destination);
  }
  for(const branch of entry.trainer.hierarchy)visit(branch,rootId,true);
  const savedCount=records.reduce((n,x)=>n+x.questionCount,0);
  if(!records.length||savedCount!==entry.trainer.total)throw Error("Не удалось перенести весь распознанный банк. Ничего не сохранено.");
  return {rootId,addFolders,records,bodies,savedCount};
}
// Upgrade only intact legacy folders whose exact source records still match.
async function upgradeBankFileGroups(entry,root,folders,tests){
  const belongs=f=>f.bankKey===entry.hierarchyKey;
  const sourceChildren=(id,name)=>folders.filter(f=>belongs(f)&&f.parentId===id&&f.name===name);
  const groups=[], added=[], bodies=[], obsolete=new Set(), vacant=new Set();
  let skipped=0, updated=0;
  function scan(branch,parent){
    const {sections}=bankFileLayout(branch);
    const legacy=sourceChildren(parent,branch.name);
    const files=branch.fileParts;
    if(files.length&&!sections.length&&!branch.rows.length&&files.every(f=>!f.branch.children.length)){
      if(legacy.length===1)groups.push({branch,parent,folder:legacy[0]});
      return;
    }
    if(legacy.length===1)for(const child of sections)scan(child,legacy[0].id);
  }
  for(const branch of entry.trainer.hierarchy){
    const top=sourceChildren(root.id,branch.name);
    if(top.length!==1)continue;
    const {sections}=bankFileLayout(branch);
    for(const child of sections)scan(child,top[0].id);
  }
  for(const {branch,folder,parent} of groups){
    const old=tests.filter(t=>t.folderId===folder.id);
    const {rows}=bankFileLayout(branch);
    const tooLarge=rows.length>1200||JSON.stringify(rows).length>1450000;
    const names=new Set(branch.fileParts.map(f=>f.branch.name));
    if(tooLarge||names.size!==old.length||old.some(t=>!belongs(t)||!names.has(t.name)||t.questions)||
      folders.some(f=>f.parentId===folder.id)||
      tests.some(t=>t.folderId===parent&&normalizeTestFolderName(t.name)===normalizeTestFolderName(branch.name))){
      skipped++;continue;
    }
    // Verify both metadata and bodies before replacing anything; user edits remain intact.
    let matched=true;
    for(const part of branch.fileParts){
      const found=old.find(t=>t.name===part.branch.name);
      if(!found||part.rows.length!==found.questionCount){matched=false;break;}
      const data=await bankBodyTransaction("readonly",store=>store.get(found.id));
      if(data?.bankKey!==entry.hierarchyKey||JSON.stringify(data.questions)!==JSON.stringify(part.rows)){matched=false;break;}
    }
    if(!matched){skipped++;continue;}
    const id="nbt"+[...crypto.getRandomValues(new Uint8Array(12))].map(x=>x.toString(16).padStart(2,"0")).join("");
    added.push({...old[0],id,name:branch.name,folderId:parent,questionCount:rows.length});
    bodies.push({id,bankKey:entry.hierarchyKey,questions:rows});
    old.forEach(t=>obsolete.add(t.id));
    vacant.add(folder.id);updated++;
  }
  if(!updated)return {duplicate:true,rootId:root.id,skipped};
  const folderRaw=localStorage.getItem(TEST_FOLDERS_KEY),testRaw=localStorage.getItem(TESTS_KEY);
  if(JSON.stringify(readTestFolders())!==JSON.stringify(folders)||
    JSON.stringify(localTestList())!==JSON.stringify(tests))
    throw Error("Библиотека изменилась. Повтори импорт.");
  await bankBodyTransaction("readwrite",store=>{for(const body of bodies)store.add(body)});
  try{
    if(localStorage.getItem(TEST_FOLDERS_KEY)!==folderRaw||localStorage.getItem(TESTS_KEY)!==testRaw)
      throw Error("Библиотека изменилась. Повтори импорт.");
    writeTestFolders(folders.filter(f=>!vacant.has(f.id)).map(f=>f.id===root.id&&!skipped?{...f,bankLayout:2}:f));
    try{writeTestList([...added,...tests.filter(t=>!obsolete.has(t.id))])}
    catch(e){localStorage.setItem(TEST_FOLDERS_KEY,folderRaw);throw e;}
  }catch(e){
    await bankBodyTransaction("readwrite",store=>{for(const body of bodies)store.delete(body.id)}).catch(()=>{});
    throw e;
  }
  await bankBodyTransaction("readwrite",store=>{for(const id of obsolete)store.delete(id)}).catch(()=>{});
  return {rootId:root.id,updated,skipped};
}
async function saveFolderBank(entry){
  const beforeFolders=readTestFolders(),beforeTests=localTestList();
  const sameFolder=beforeFolders.find(x=>x.bankKey===entry.hierarchyKey);
  const sameTest=beforeTests.find(x=>x.bankKey===entry.hierarchyKey);
  if(sameFolder||sameTest){
    if(sameFolder&&!sameFolder.bankLayout)
      return upgradeBankFileGroups(entry,sameFolder,beforeFolders,beforeTests);
    return {duplicate:true,rootId:sameFolder?.id??validTestFolder(sameTest.folderId,beforeFolders)?.id??""};
  }
  const plan=importedBankPlan(entry,beforeFolders);
  if(beforeTests.length+plan.records.length>1200)throw Error("В библиотеке будет больше 1200 тестов. Банк не добавлен.");
  await bankBodyTransaction("readwrite",store=>{for(const body of plan.bodies)store.add(body)});
  const rollbackFolders=localStorage.getItem(TEST_FOLDERS_KEY);
  try{
    const currentFolders=readTestFolders(),currentTests=localTestList();
    if(currentFolders.some(x=>x.bankKey===entry.hierarchyKey)||currentTests.some(x=>x.bankKey===entry.hierarchyKey))
      throw Error("Этот банк уже импортирован.");
    if(currentFolders.length!==beforeFolders.length||currentTests.length!==beforeTests.length)
      throw Error("Библиотека изменилась в другом окне. Повтори импорт.");
    writeTestFolders([...currentFolders,...plan.addFolders]);
    try{writeTestList([...plan.records,...currentTests])}
    catch(e){if(rollbackFolders===null)localStorage.removeItem(TEST_FOLDERS_KEY);else localStorage.setItem(TEST_FOLDERS_KEY,rollbackFolders);throw e}
  }catch(e){
    await bankBodyTransaction("readwrite",store=>{for(const body of plan.bodies)store.delete(body.id)}).catch(()=>{});
    throw e;
  }
  return plan;
}
function nativeBankFolderAction(entry){
  const action=folderElement("button","Сохранить папками","primary source-extra bank-folder-import");
  action.type="button";
  action.onclick=async()=>{
    if(folderBankSaving)return;
    folderBankSaving=true; action.disabled=true;action.textContent="Сохраняю папки…";
    try{
      const report=await saveFolderBank(entry);
      testFolderView=report.rootId;testFolderForm=null;pane("library");drawSavedTests();
      testFolderMessage(report.updated?
        "Блоки объединены внутри тестов: "+report.updated+"."+(report.skipped?" Изменённые папки не тронуты: "+report.skipped+".":""):
        report.duplicate?(report.skipped?"Изменённые папки оставлены без изменений.":"Этот банк уже есть в библиотеке. Копия не создавалась."):
        "Готово: "+report.records.length+" тестов · "+report.savedCount+" вопросов."+(
          entry.trainer.skipped?" Не удалось прочитать "+entry.trainer.skipped+" вопросов в исходном HTML.":""));
    }catch(error){
      const alert=$("#err");if(alert)alert.textContent=error.message||"Не удалось сохранить папки.";
    }finally{folderBankSaving=false;action.disabled=false;action.textContent="Сохранить папками";}
  };
  return action;
}
