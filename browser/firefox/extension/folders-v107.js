"use strict";

const TEST_FOLDERS_KEY="kart-test-v1-folders", NO_TEST_FOLDER="@none", ALL_TEST_FOLDERS="@all";
let testFolderView="", testFolderForm=null;
function folderElement(tag,text,cls){
  const node=document.createElement(tag);
  if(text)node.textContent=text;
  if(cls)node.className=cls;
  return node;
}
function readTestFolders(){
  const raw=localStorage.getItem(TEST_FOLDERS_KEY);
  if(!raw)return [];
  const rows=JSON.parse(raw);
  if(!Array.isArray(rows)||!rows.every(f=>f&&typeof f.id==="string"&&typeof f.name==="string"&&f.name.trim()))
    throw Error("Не удалось прочитать список папок.");
  return rows;
}
function writeTestFolders(rows){
  try{localStorage.setItem(TEST_FOLDERS_KEY,JSON.stringify(rows));}
  catch{throw Error("Не удалось сохранить папки на этом устройстве.");}
}
function validTestFolder(id,folders){return folders.find(f=>f.id===id);}
function testFolderParent(f,folders){return f?.id!==f?.parentId?validTestFolder(f?.parentId,folders)?.id??null:null}
function testFolderTrail(folder,folders){
  const chain=[],seen=new Set();
  for(let f=folder;f&&!seen.has(f.id);f=validTestFolder(testFolderParent(f,folders),folders)){seen.add(f.id);chain.unshift(f);}
  return chain;
}
function testFolderPath(folder,folders){return testFolderTrail(folder,folders).map(f=>f.name).join(" › ")}
const normalizeTestFolderName=s=>s.normalize("NFC").trim().toLocaleLowerCase("ru");
function testFolderChildren(id,folders){return folders.filter(f=>testFolderParent(f,folders)===id)}
function defaultSavedTestFolder(){
  try{return validTestFolder(testFolderView,readTestFolders())?.id??null;}
  catch{return null}
}
function testFolderMessage(message,error=false){
  const status=$("#test-folder-status");
  if(status){status.textContent=message;status.classList.toggle("error",error);}
}
function changeTestFolderView(value,focusId){
  const changed=testFolderView!==value;
  testFolderView=value;testFolderForm=null;testFolderMessage("");drawSavedTests();
  if(changed)animateFolderView();
  if(focusId)document.getElementById(focusId)?.focus({preventScroll:true});
}
function folderButton(text,handler,cls){
  const node=folderElement("button",text,cls);node.type="button";node.onclick=handler;return node;
}
function safeReparentChildren(all,current,target){
  const children=testFolderChildren(current.id,all), moving=new Set(children.map(f=>f.id));
  const reserved=new Set(all.filter(f=>f.id!==current.id&&!moving.has(f.id)&&testFolderParent(f,all)===target).map(f=>normalizeTestFolderName(f.name)));
  const renamed=new Map();
  for(const f of children){
    let name=f.name,i=1;
    while(reserved.has(normalizeTestFolderName(name))){
      const suffix=" ("+(++i)+")";name=f.name.slice(0,80-suffix.length).trimEnd()+suffix;
    }
    renamed.set(f.id,name);reserved.add(normalizeTestFolderName(name));
  }
  return all.filter(f=>f.id!==current.id).map(f=>{
    if(!moving.has(f.id))return f;
    const {parentId,...rest}=f;
    return {...rest,name:renamed.get(f.id),...(target?{parentId:target}:{})};
  });
}
function folderDescendants(id,folders){
  const result=new Set([id]), queue=[id];
  for(const parent of queue)for(const child of testFolderChildren(parent,folders)){
    if(!result.has(child.id)){result.add(child.id);queue.push(child.id);}
  }
  return result;
}
function deletionScope(id,folders,tests,withContents){
  const found=validTestFolder(id,folders);
  if(!found)throw Error("Эта папка уже удалена.");
  const parent=testFolderParent(found,folders);
  const branch=withContents?folderDescendants(id,folders):new Set([id]);
  const contained=tests.filter(test=>branch.has(test.folderId));
  return {found,parent,branch,contained};
}
function folderScopeSignature(scope){
  return JSON.stringify([scope.found.name,scope.parent,[...scope.branch].sort(),
    scope.contained.map(t=>[t.id,t.folderId,t.name,t.questionCount??t.questions?.length]).sort((a,b)=>a[0].localeCompare(b[0]))]);
}
function removeDeletedFolderBodies(deleted,remaining){
  const liveMeta=new Set(remaining.map(t=>t.bankMeta).filter(Boolean));
  const keys=new Set();
  for(const t of deleted)if(t.bankKey&&!Array.isArray(t.questions)){
    keys.add(t.id);
    if(t.bankMeta&&!liveMeta.has(t.bankMeta))keys.add(t.bankMeta);
  }
  if(keys.size)void bankBodyTransaction("readwrite",store=>{for(const key of keys)store.delete(key)}).catch(()=>{});
}
async function confirmFolderDeletion(id,withContents,origin){
  try{
    const preview=deletionScope(id,readTestFolders(),localTestList(),withContents);
    const label=withContents?"Удалить папку с содержимым":"Удалить папку";
    const message=withContents?
      "Папка «"+preview.found.name+"» будет удалена и с других устройств после синхронизации. Подпапок: "+(preview.branch.size-1)+". Тестов: "+preview.contained.length+".":
      "Удалится только папка «"+preview.found.name+"». Тесты и подпапки останутся и поднимутся на один уровень. Синхронизация перенесёт это изменение.";
    if(!await themedConfirm(message,{title:label+"?",confirmLabel:label,danger:true})){
      if(origin?.isConnected)origin.focus({preventScroll:true});
      return;
    }
    const folders=readTestFolders(),tests=localTestList(),current=deletionScope(id,folders,tests,withContents);
    if(folderScopeSignature(current)!==folderScopeSignature(preview))throw Error("Содержимое папки изменилось. Проверь его и повтори удаление.");
    const {parent,branch,contained,found}=current;
    const remainingFolders=withContents?folders.filter(f=>!branch.has(f.id)):safeReparentChildren(folders,found,parent);
    const remainingTests=withContents?tests.filter(t=>!branch.has(t.folderId)):tests.map(t=>{
      if(t.folderId!==id)return t;
      const {folderId,...rest}=t;return parent?{...rest,folderId:parent}:rest;
    });
    TestBindDriveLibrary.withDeletion(folders.filter(f=>branch.has(f.id)),withContents?contained:[],()=>{
      writeTestFolders(remainingFolders);
      try{if(contained.length)writeTestList(remainingTests)}
      catch(e){writeTestFolders(folders);throw e}
    });
    if(withContents)removeDeletedFolderBodies(contained,remainingTests);
    changeTestFolderView(branch.has(testFolderView)?parent??"":testFolderView,"test-folder-filter");
    testFolderMessage(withContents?"Папка и её содержимое удалены.":"Папка удалена. Тесты и подпапки сохранены.");
  }catch(e){testFolderMessage(e.message,true);}
}
function showFolderDeleteMenu(id,origin){
  if(document.querySelector(".test-folder-delete-menu[open], .theme-confirm[open]"))return;
  try{
    const {found}=deletionScope(id,readTestFolders(),[],false);
    const {dialog}=themedDialog(found.name,"","test-folder-delete-menu");
    const options=folderElement("div",null,"test-folder-delete-choices");
    let picked=null;
    for(const [all,label,note] of [[false,"Удалить папку","Тесты и подпапки поднимутся на уровень выше."],[true,"Удалить папку с содержимым","Все вложенные тесты и подпапки будут удалены."]]){
      const option=folderButton("",()=>{picked=all;dialog.close();},all?"theme-danger":"");
      option.append(folderElement("strong",label),folderElement("small",note));options.append(option);
    }
    const controls=folderElement("div",null,"theme-modal-actions");
    const close=folderButton("Отмена",()=>dialog.close());controls.append(close);
    dialog.append(options,controls);
    dialog.addEventListener("close",()=>{
      dialog.remove();
      if(origin?.isConnected)origin.focus({preventScroll:true});
      if(picked!==null)void confirmFolderDeletion(id,picked,origin);
    },{once:true});
    document.body.append(dialog);dialog.showModal();close.focus({preventScroll:true});
  }catch(e){testFolderMessage(e.message,true);}
}
function bindFolderHold(button,onHold){
  let timer=0, scope, held=false, suppressed=false;
  function release(){
    clearTimeout(timer);timer=0;
    scope?.abort();scope=null;
  }
  function action(){
    suppressed=true;
    if(button.isConnected)onHold();
  }
  button.addEventListener("pointerdown",event=>{
    if(event.button!==0||!event.isPrimary)return;
    release();held=false;suppressed=false;
    const key=event.pointerId,x=event.clientX,y=event.clientY;
    scope=new AbortController();
    const opts={signal:scope.signal,passive:true};
    window.addEventListener("pointerup",e=>{
      if(e.pointerId!==key)return;
      release();
      if(held){suppressed=true;setTimeout(action,0);}
    },opts);
    window.addEventListener("pointercancel",e=>{if(e.pointerId===key)release()},opts);
    window.addEventListener("pointermove",e=>{
      if(e.pointerId===key&&Math.hypot(e.clientX-x,e.clientY-y)>10)release();
    },opts);
    window.addEventListener("scroll",release,{...opts,capture:true});
    timer=setTimeout(()=>{held=true},520);
  });
  button.addEventListener("contextmenu",event=>{
    event.preventDefault();
    if(event.pointerType==="touch"||event.sourceCapabilities?.firesTouchEvents){
      // Wait for release, so the same gesture cannot click a dialog button.
      if(scope)held=true;
      return;
    }
    release();action();
  });
  button.addEventListener("keydown",event=>{
    if(event.key==="ContextMenu"||(event.shiftKey&&event.key==="F10")){event.preventDefault();action();}
    else if(event.key==="Enter"||event.key===" ")suppressed=false;
  });
  button.addEventListener("click",event=>{
    if(suppressed){suppressed=false;event.preventDefault();event.stopImmediatePropagation();}
  },true);
}
function folderPickerChoice(f,folders,extra={}){
  return {value:f.id,label:f.name,path:testFolderPath(f,folders),parent:testFolderParent(f,folders),folder:true,...extra};
}
function drawFolderNavigation(list,tests){
  let toolbar=$("#test-folder-tools");
  if(!toolbar){
    toolbar=folderElement("div",null,"test-folder-tools");toolbar.id="test-folder-tools";
    const note=folderElement("p",null,"test-folder-status");note.id="test-folder-status";
    note.setAttribute("role","status");list.before(toolbar,note);
  }
  toolbar.replaceChildren();
  let folders;
  try{folders=readTestFolders();}catch(e){testFolderMessage(e.message,true);return {visible:tests,folders:[]};}
  const current=validTestFolder(testFolderView,folders);
  if(!current&&![NO_TEST_FOLDER,ALL_TEST_FOLDERS].includes(testFolderView))testFolderView="";
  const parent=current?.id??null, children=testFolderChildren(parent,folders);
  const filters=folderElement("div",null,"test-folder-filters");
  const choices=[
    {label:"Библиотека",value:"",icon:"▦"},
    {label:"Все тесты",value:ALL_TEST_FOLDERS,icon:"☷",count:tests.length},
    {label:"Без папки",value:NO_TEST_FOLDER,icon:"—",count:tests.filter(x=>!validTestFolder(x.folderId,folders)).length},
    ...folders.map(f=>folderPickerChoice(f,folders,{count:tests.filter(x=>x.folderId===f.id).length}))
  ];
  const select=themedFolderTrigger(choices,testFolderView,"Папки с тестами","Папка в библиотеке",value=>changeTestFolderView(value,"test-folder-filter"));
  select.id="test-folder-filter";select.hidden=!folders.length&&!testFolderView;
  const add=folderButton("＋ Папка",()=>{
    testFolderForm={mode:"new",parentId:parent};testFolderMessage("");drawSavedTests();$("#test-folder-name")?.focus();
  });
  add.id="test-folder-add";filters.append(select,add);toolbar.append(filters);

  const trail=folderElement("nav",null,"test-folder-trail");trail.setAttribute("aria-label","Путь к папке");
  if(current){
    trail.append(folderButton("Библиотека",()=>changeTestFolderView("")));
    for(const f of testFolderTrail(current,folders)){
      trail.append(folderElement("span","›"));
      if(f.id===current.id){const selected=folderElement("strong",f.name);selected.setAttribute("aria-current","location");trail.append(selected);}
      else trail.append(folderButton(f.name,()=>changeTestFolderView(f.id)));
    }
    toolbar.append(trail);
  }

  if(children.length&&![NO_TEST_FOLDER,ALL_TEST_FOLDERS].includes(testFolderView)){
    const grid=folderElement("div",null,"test-folder-cards");
    for(const f of children){
      const row=folderButton("",()=>changeTestFolderView(f.id),"test-folder-card");
      row.dataset.openFolder=f.id;
      bindFolderHold(row,()=>showFolderDeleteMenu(f.id,row));
      const icon=folderElement("span","▰","test-folder-card-icon");icon.setAttribute("aria-hidden","true");
      const text=folderElement("span");
      const n1=testFolderChildren(f.id,folders).length,n2=tests.filter(x=>x.folderId===f.id).length;
      text.append(folderElement("strong",f.name),folderElement("small",[
        n1?"Подпапок: "+n1:"",n2?"Тестов: "+n2:""
      ].filter(Boolean).join(" · ")||"Пустая папка"));
      row.append(icon,text);grid.append(row);
    }
    toolbar.append(grid);
  }

  if(current){
    const tools=folderElement("div",null,"test-folder-actions test-folder-current-actions");
    tools.setAttribute("role","group");tools.setAttribute("aria-label","Управление папкой "+current.name);
    const rename=folderButton("Переименовать",()=>{
      testFolderForm={mode:"rename",id:current.id};testFolderMessage("");drawSavedTests();$("#test-folder-name")?.focus();
    });
    const destinations=[{label:"Библиотека",value:"",icon:"▦"},...folders.filter(f=>
      !testFolderTrail(f,folders).some(x=>x.id===current.id)).map(f=>folderPickerChoice(f,folders))];
    const move=themedFolderTrigger(destinations,testFolderParent(current,folders)??"","Куда переместить папку","Переместить папку «"+current.name+"»",value=>{
      try{
        const all=readTestFolders(),f=validTestFolder(current.id,all),dest=value&&validTestFolder(value,all);
        if(!f||value&&!dest)throw Error("Папка уже удалена.");
        if(dest&&testFolderTrail(dest,all).some(x=>x.id===f.id))throw Error("Нельзя переместить папку внутрь неё самой.");
        if(all.some(x=>x.id!==f.id&&testFolderParent(x,all)===(dest?.id??null)&&normalizeTestFolderName(x.name)===normalizeTestFolderName(f.name)))
          throw Error("В выбранном месте уже есть папка с таким названием.");
        const {parentId,...noParent}=f;
        writeTestFolders(all.map(x=>x.id===f.id?{...noParent,...(dest?{parentId:dest.id}:{})}:x));
        drawSavedTests();testFolderMessage(dest?"Папка перемещена в «"+dest.name+"».":"Папка перемещена в библиотеку.");
      }catch(e){testFolderMessage(e.message,true)}
    });
    const moveTitle=move.querySelector(".theme-folder-name");if(moveTitle)moveTitle.textContent="Переместить папку";
    if(destinations.length===1&&!current.parentId)move.hidden=true;
    const remove=folderButton("Удаление",()=>showFolderDeleteMenu(current.id,remove),"test-folder-delete");
    remove.setAttribute("aria-haspopup","dialog");
    tools.append(rename,move,remove);toolbar.append(tools);
  }

  if(testFolderForm){
    const old=testFolderForm.mode==="rename"?validTestFolder(testFolderForm.id,folders):null;
    const where=old?testFolderParent(old,folders):testFolderForm.parentId??null;
    const form=folderElement("form",null,"test-folder-form");
    const label=folderElement("label",old?"Новое название":"Название новой папки");label.htmlFor="test-folder-name";
    const name=folderElement("input");name.id="test-folder-name";name.type="text";name.maxLength=80;name.required=true;
    name.autocomplete="off";name.placeholder="Например, Гистология";name.value=old?.name??"";
    const save=folderElement("button",old?"Сохранить название":"Создать папку","primary");save.type="submit";
    const cancel=folderButton("Отмена",()=>{testFolderForm=null;testFolderMessage("");drawSavedTests();$("#test-folder-add")?.focus();});
    form.onsubmit=e=>{
      e.preventDefault();
      try{
        const value=name.value.trim().replace(/\s+/gu," ");
        if(!value)throw Error("Введи название папки.");
        const normalized=normalizeTestFolderName(value),all=readTestFolders();
        if(where&&!validTestFolder(where,all))throw Error("Родительская папка уже удалена.");
        if(all.some(f=>f.id!==old?.id&&testFolderParent(f,all)===where&&normalizeTestFolderName(f.name)===normalized))
          throw Error("Папка с таким названием уже есть в этом разделе.");
        if(!old&&all.length>=800)throw Error("Можно создать не больше 800 папок.");
        if(old&&!validTestFolder(old.id,all))throw Error("Эта папка уже удалена.");
        const id=old?.id??("f"+Date.now().toString(36)+Math.random().toString(36).slice(2,9));
        writeTestFolders(old?all.map(f=>f.id===id?{...f,name:value}:f):[...all,{id,name:value,...(where?{parentId:where}:{})}]);
        changeTestFolderView(id,"test-folder-filter");testFolderMessage(old?"Название обновлено.":"Папка создана.");
      }catch(e){testFolderMessage(e.message,true);name.focus();}
    };
    form.append(label,name,save,cancel);toolbar.append(form);
  }
  const visible=testFolderView===ALL_TEST_FOLDERS?tests:
    current?tests.filter(x=>x.folderId===current.id):tests.filter(x=>!validTestFolder(x.folderId,folders));
  return {visible,folders};
}
function savedRowFolderInfo(entry,folders){
  if(testFolderView!==ALL_TEST_FOLDERS)return null;
  const folder=validTestFolder(entry.folderId,folders);
  return folder?folderElement("small",testFolderPath(folder,folders),"test-folder-badge"):null;
}
function savedRowMoveMenu(entry,folders){
  if(!folders.length)return null;
  const choices=[{label:"Без папки",value:"",icon:"—"},...folders.map(f=>folderPickerChoice(f,folders))];
  const move=themedFolderTrigger(choices,validTestFolder(entry.folderId,folders)?.id??"","Переместить тест","Переместить тест «"+entry.name+"» в папку",value=>{
    try{
      const latest=readTestFolders(), destination=validTestFolder(value,latest);
      if(value&&!destination)throw Error("Эта папка уже удалена.");
      const all=localTestList();
      if(!all.some(test=>test.id===entry.id))throw Error("Этот тест уже удалён.");
      writeTestList(all.map(test=>{
        if(test.id!==entry.id)return test;
        const {folderId,...rest}=test;
        return destination?{...rest,folderId:destination.id}:rest;
      }));
      drawSavedTests();
      testFolderMessage(destination?"Тест перемещён в «"+destination.name+"».":"Тест теперь без папки.");
      ($("#test-folder-filter")?.hidden?$("#test-folder-add"):$("#test-folder-filter"))?.focus();
    }catch(e){testFolderMessage(e.message,true);}
  });
  const buttonTitle=move.querySelector(".theme-folder-name");
  if(buttonTitle)buttonTitle.textContent="В папку";
  move.classList.add("test-folder-move");
  return move;
}
