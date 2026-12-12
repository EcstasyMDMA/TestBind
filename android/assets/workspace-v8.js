"use strict";

const workspacePanes=["library","import","create"];
let activePane="library", authorItems=[], editId=-1, detectedPending=[];
function pane(next){
  const previous=activePane;
  activePane=next;
  for(const name of workspacePanes){
    $("#pane-"+name).hidden=name!==next;
    const b=$("#tab-"+name);b.setAttribute("aria-selected",String(name===next));b.tabIndex=name===next?0:-1;
  }
  if(next==="create"){refreshAuthorFolders();if(createKind==="cards")refreshCardAuthorFolder();}
  const nextIndex=workspacePanes.indexOf(next);
  $("#workspace-tabs").dataset.active=nextIndex;
  if(previous!==next)animatePane($("#pane-"+next), nextIndex-workspacePanes.indexOf(previous));
}
function arrangeWorkspace(){
  const lib=$("#storage-work"), imp=$("#work-import"), config=$("#work-setup");
  root.querySelector(".intro").remove();
  root.querySelector(".work-nav").remove();
  const tabs=document.createElement("nav");tabs.className="app-tabs";tabs.id="workspace-tabs";tabs.setAttribute("role","tablist");tabs.setAttribute("aria-label","Разделы");
  const frame=document.createElement("div");frame.className="tab-frame";
  const panes={};
  for(const [name,title,icon] of [["library","Мои тесты","▤"],["import","Импорт","⇩"],["create","Создать","＋"]]){
    const b=document.createElement("button");b.type="button";b.id="tab-"+name;b.setAttribute("role","tab");b.setAttribute("aria-controls","pane-"+name);
    b.innerHTML='<span aria-hidden="true">'+icon+'</span>'+title;b.onclick=()=>pane(name);tabs.append(b);
    const section=document.createElement("section");section.id="pane-"+name;section.setAttribute("role","tabpanel");section.setAttribute("aria-labelledby",b.id);panes[name]=section;frame.append(section);
  }
  const quick=$("#saved-name").parentElement;
  const saveStatus=$("#saved-status");
  const heading=document.createElement("header");heading.className="library-intro";
  heading.innerHTML='<span class="badge">Учёба в своём темпе</span><h1>Мои тесты и карточки</h1><p class="muted">Сохранённые наборы хранятся на этом устройстве.</p><div class="actions"><button id="empty-import" class="primary">Импортировать</button><button id="empty-create">Создать тест</button></div>';
  panes.library.append(heading);
  const ls=document.createElement("p");ls.id="library-status";ls.setAttribute("role","status");panes.library.append(ls);
  lib.querySelector("h2").remove();lib.querySelector("p.muted").remove();lib.removeAttribute("aria-labelledby");lib.setAttribute("aria-label","Список сохранённых тестов");
  panes.library.append(lib);

  imp.querySelector("h2").innerHTML="Импорт материала";
  const bar=imp.querySelector(".actions");
  // Keep the quick path visible; specialized sources and AI are one expandable group.
  const sourceTray=$("#source-tray");
  bar.after(sourceTray);
  const review=document.createElement("div");review.className="import-review";
  review.innerHTML='<p id="auto-bank" class="status" role="status"></p><button id="fix-import" hidden>Проверить ключи</button>';
  sourceTray.after(review);
  const options=document.createElement("details");options.className="guidebox advanced-import";options.id="legacy-import-options";
  options.innerHTML="<summary>Другие способы импорта</summary>";
  for(const id of ["demo","load-current"])options.append($("#"+id));
  const oldPrimary=$("#fromText").parentElement;oldPrimary.after(options);
  const configDetails=document.createElement("details");configDetails.className="settings-details";
  configDetails.innerHTML="<summary>Настройки перед запуском</summary>";
  configDetails.append(config);imp.append(configDetails);
  const start=$("#start");start.textContent="Начать";
  quick.classList.add("import-save");
  quick.insertBefore(start,quick.querySelector("#saved-save"));
  quick.querySelector("#saved-save").textContent="Сохранить";
  imp.append(quick,saveStatus);
  panes.import.append(imp);
  panes.create.innerHTML=[
    '<div class="panel"><span class="badge">Конструктор</span><h1 class="question">Создать тест</h1><label for="author-name">Название</label><input id="author-name" maxlength="80" placeholder="Например, гистология"><label for="author-creator">Автор <small class="muted">необязательно</small></label><input id="author-creator" maxlength="100" autocomplete="off" placeholder="Имя или ник">',
    '<div id="author-questions"></div><form id="author-form"><div class="field-row"><label for="author-type">Тип вопроса</label><select id="author-type"><option value="single">Один правильный</option><option value="multi">Несколько правильных</option><option value="free">Свободный ответ</option><option value="match">Сопоставление</option><option value="point">Указать место на картинке</option><option value="order">Порядок действий</option></select></div>',
    '<label for="author-prompt">Вопрос</label><textarea id="author-prompt" rows="2" placeholder="Напиши вопрос"></textarea><div id="author-question-image"></div><div id="author-answers"></div>',
    '<div class="actions"><button id="author-add" type="submit" class="primary">Добавить вопрос</button><button id="author-cancel" type="button" hidden>Отменить правку</button></div></form>',
    '<div class="actions rule"><button id="author-save" class="primary">Сохранить</button><button id="author-run">Начать</button></div><p id="author-status" role="status"></p></div>'
  ].join("");
  root.replaceChildren(frame,tabs);
  $("#empty-import").onclick=()=>pane("import");$("#empty-create").onclick=()=>{showCreateKind("test");pane("create");};
  $("#fix-import").onclick=async()=>{
    if(!detectedPending.length)return;
    if(authorItems.length&&!await themedConfirm("Добавить распознанные вопросы к черновику конструктора?",{title:"Добавить вопросы?",confirmLabel:"Добавить"}))return;
    if(authorItems.length+detectedPending.length>1200){$("#auto-bank").textContent="В конструкторе уже слишком много вопросов.";return}
    authorItems.push(...detectedPending.map(q=>({...q})));detectedPending=[];
    $("#fix-import").hidden=true;drawAuthorQuestions();showCreateKind("test");pane("create");authorStatus("Отметь верные варианты в вопросах без ключа.");
  };
  tabs.onkeydown=e=>{
    const names=workspacePanes, at=names.indexOf(activePane);
    let next;
    if(e.key==="ArrowRight")next=names[(at+1)%3];if(e.key==="ArrowLeft")next=names[(at+2)%3];
    if(next){e.preventDefault();pane(next);$("#tab-"+next).focus();}
  };
  installAuthor();installCardAuthor(panes.create);pane(activePane);
}
function serializeQuestion(v){
  const group={...questionBlockData(v.block),...safeQuestionMarkupData(v)};
  if(v.type)return {...structuredTask(v),...group};
  if(v.oral)return {type:"oral",section:v.section,question:v.q,answer:v.answer,...group};
  if(v.free)return {type:"free",question:v.q,accepted:v.accepted,...(v.answerImage?{answerImage:v.answerImage}:{}),...(v.image?{image:v.image}:{}),...(v.explanation?{explanation:v.explanation}:{}),...group};
  return {question:v.q,options:v.options.map(x=>x.label),correct:v.correct,...(v.options.some(x=>x.image)?{optionImages:v.options.map(x=>x.image??null)}:{}),...(v.explanation?{explanation:v.explanation}:{}),...(v.image?{image:v.image}:{}),...group};
}
async function saveNamedTest(name,formatted,folderId=defaultSavedTestFolder(),grading=null,credits=[],creator="",creatorDetails=null,studyKind="quiz"){
  const folders=readTestFolders();
  const destination=validTestFolder(folderId,folders)?.id??null;
  const cards=studyKind==="cards";
  const entries=localTestList(),old=entries.find(x=>isStoredCards(x)===cards&&x.name.toLocaleLowerCase("ru")===name.toLocaleLowerCase("ru")&&
    (validTestFolder(x.folderId,folders)?.id??null)===destination);
  if(old&&!await themedConfirm(cards?"В этой папке уже есть карточки с таким названием.":"В этой папке уже есть тест с таким названием.",{title:cards?"Заменить набор карточек?":"Заменить тест?",confirmLabel:"Заменить"}))return false;
  if((!old||old.bankKey)&&entries.filter(x=>!x.bankKey).length>=60)throw Error("Сохранено 60 тестов. Удали один, чтобы добавить новый.");
  const scale=cleanImportedGrading(grading), sources=cleanTestCredits(credits), byline=creditText(creator,100),details=cleanCreatorDetails(creatorDetails);
  writeTestList([{id:old?.id??Date.now().toString(36)+Math.random().toString(36).slice(2,8),name,questions:formatted,...(cards?{studyKind:"cards"}:{}),...(destination?{folderId:destination}:{}),...(scale?{grading:scale}:{}),...(sources.length?{credits:sources}:{}),...(byline?{creator:byline}:{}),...(details?{creatorDetails:details}:{})},...localTestList().filter(x=>x.id!==old?.id)]);
  if(old)removeSavedBankBody(old);
  return true;
}

function labeledQuestions(raw){
  const rs=raw.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  const items=[], keyByNum=new Map();
  let q=null, inKeys=false;
  const start=/^(?:вопрос\s*)?(\d{1,3})[.)]\s+(.+)$/iu;
  const opt=/^([A-LА-Л])[.)]\s*(.+)$/iu;
  const key=/^(?:правильн(?:ый|ые|ого)\s+)?(?:ответ(?:ы)?|ключ|answer|correct)\s*[:=–—-]\s*(.*)$/iu;
  const index=(labels,k)=>{
    const l=k.toUpperCase();
    let i=labels.indexOf(l);
    if(i>=0)return i;
    const alph=/^[A-L]$/u.test(l)?"ABCDEFGHIJKL":"АБВГДЕЖЗИЙКЛ";
    i=alph.indexOf(l);return i<labels.length?i:-1;
  };
  function atKey(str){
    if(!/^[A-LА-Л](?:(?:\s*[,;\s/]\s*)[A-LА-Л])*[.)]?\s*$/iu.test(str.trim()))return [];
    return str.match(/[A-LА-Л]/giu)??[];
  }
  function finish(){
    if(q&&q.options.length>=2&&q.options.length<=12){items.push(q);}
    q=null;
  }
  for(const s of rs){
    const k=s.match(key);
    if(k){
      if(k[1]&&q){q.keys.push(...atKey(k[1]));continue;}
      finish();inKeys=true;continue;
    }
    if(inKeys){
      const m=s.match(/^(\d{1,3})[.)\s:–—-]+\s*([A-LА-Л](?:[,;\s/]+[A-LА-Л])*)[.)]?$/iu);
      if(m)keyByNum.set(Number(m[1]),atKey(m[2]));
      continue;
    }
    const startMatch=s.match(start);
    if(startMatch){
      finish();q={no:Number(startMatch[1]),question:startMatch[2],labels:[],options:[],inline:[],keys:[]};continue;
    }
    if(!q)continue;
    const o=s.match(opt);
    if(o){
      const body=o[2];
      const marked=/(?:^✓\s*|\s+[✓✔]$|\s+\[x\]$|\s+\+)$/iu.test(body)||/^[✓✔]\s*/u.test(body);
      q.labels.push(o[1].toUpperCase());
      if(marked)q.inline.push(q.options.length);
      q.options.push(body.replace(/^[✓✔]\s*|\s+(?:[✓✔+]|\[x\])$/giu,"").trim());continue;
    }
    if(q.options.length===0)q.question+=" "+s;
    else if(!q.keys.length)q.options[q.options.length-1]+=" "+s;
  }
  finish();
  return items.filter(q=>safeText(q.question)&&q.options.every(safeText)&&new Set(q.options).size===q.options.length)
    .map(q=>{
      const listed=keyByNum.has(q.no)?keyByNum.get(q.no):q.keys;
      const decoded=unique(listed.map(k=>index(q.labels,k)));
      const invalid=decoded.some(i=>i<0);
      const marked=unique(q.inline);
      const agree=marked.length===0||decoded.length===0||
          (marked.length===decoded.length&&marked.every(i=>decoded.includes(i)));
      const correct=invalid||!agree?[]:decoded.length?decoded:marked;
      return {question:q.question,options:q.options,correct};
    });
}
function autoDetectAfterLoad(){
  const found=[];let sourceCount=0, ambiguous=false;
  for(const item of chosenFiles()){
    if(item.kind==="quiz"){found.push(...JSON.parse(item.text));sourceCount++;continue;}
    const rr=labeledQuestions(item.text);
    if(rr.length){found.push(...rr);sourceCount++;}
  }
  const own=$("#import").value.trim();
  if(own&&own.length<=1500000){
    if(own.startsWith("[")){try{const d=parse(own);if(d.type==="quiz"){found.push(...JSON.parse(own));sourceCount++;}}catch{}}
    else{const rr=labeledQuestions(own);if(rr.length){found.push(...rr);sourceCount++;}}
  }
  const msg=$("#auto-bank"), button=$("#fix-import");
  if(!msg||!button)return;
  detectedPending=[];
  button.hidden=true;
  if(!found.length){msg.textContent="";return;}
  if(found.length>1200){msg.textContent="В источниках больше 1200 вопросов. Сними отметки с части файлов.";return}
  if(found.some(q=>q.type==="oral")&&found.some(q=>q.type!=="oral")){
    msg.textContent="Не смешивай устные билеты и обычные тесты. Сними отметки с одного типа.";
    return;
  }
  const missing=found.filter(q=>!["oral","free","point","order","match"].includes(q.type)&&!q.correct?.length).length;
  if(missing){
    detectedPending=found.filter(q=>q.type!=="oral");
    button.hidden=false;
    msg.textContent="Найдено "+found.length+" вопросов. Для "+missing+" нет однозначного ключа.";
    return;
  }
  try{
    const j=JSON.stringify(found);parse(j);
    if(workDraft&&workDraft!==j){
      msg.textContent="Найдено "+found.length+" вопросов. Текущий черновик не заменён. Сними его, чтобы открыть новый.";
      return;
    }
    setWorkDraft(j,"Готовый тест · "+found.length+" вопросов");
    $("#auto-bank").textContent="Готово: "+found.length+" вопросов из "+sourceCount+" источников.";
    if(chosenFiles().length===1&&!$("#saved-name").value)$("#saved-name").value=chosenFiles()[0].name.replace(/\.[^.]+$/,"").slice(0,80);
    load(false);
  }catch(e){msg.textContent=e.message}
}
const normalizeFree=s=>String(s??"").normalize("NFKC").toLocaleLowerCase("ru").replace(/ё/g,"е").replace(/\s+/g," ").trim().replace(/[.!?]+$/,"").trim();

