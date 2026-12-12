"use strict";

let createKind="test", cardsSaving=false, cardImageLoads=0;
function blankCardAuthor(){
  return {title:"",folder:null,items:[],index:-1,front:"",back:"",image:null,answerImage:null,entry:null};
}
let cardAuthor=blankCardAuthor();
function cardAuthorPending(){
  const {front,back,image,answerImage,index,items}=cardAuthor,old=items[index];
  return old?front.trim()!==old.question||back.trim()!==old.accepted[0]||image!==(old.image??null)||answerImage!==(old.answerImage??null):
    Boolean(front.trim()||back.trim()||image||answerImage);
}
function cardAuthorStatus(text,error=false){
  const line=$("#card-author-status");if(!line)return;line.textContent=text;line.classList.toggle("error",error);
}
function cardAuthorSetBusy(){
  for(const n of document.querySelectorAll("#card-author-add,#card-author-save,#card-author-cancel,#card-author-list button")){
    n.disabled=cardsSaving||cardImageLoads>0;
  }
}
function showCreateKind(kind){
  createKind=kind==="cards"?"cards":"test";
  for(const name of ["test","cards"]){
    const on=name===createKind;
    const btn=$("#create-kind-"+name), view=$("#create-mode-"+name);
    if(btn){btn.setAttribute("aria-selected",String(on));btn.tabIndex=on?0:-1;}
    if(view)view.hidden=!on;
  }
  if(createKind==="cards")refreshCardAuthorFolder();
}
function refreshCardAuthorFolder(){
  const host=$("#card-author-folder");if(!host)return;
  let folders=[];try{folders=readTestFolders();}catch{}
  const pick=cardAuthor.folder??defaultSavedTestFolder()??"";
  const choices=[{label:"Без папки",value:""},...folders.map(x=>folderPickerChoice(x,folders))];
  host.replaceChildren(themedFolderTrigger(choices,validTestFolder(pick,folders)?.id??"","Папка для карточек","Папка для карточек",id=>{
    cardAuthor.folder=id;refreshCardAuthorFolder();host.querySelector("button,select")?.focus({preventScroll:true});
  }));
}
function loadCardAuthorFields(index=-1){
  const draft=cardAuthor, q=draft.items[index];
  draft.index=q?index:-1;draft.front=q?.question??"";draft.back=q?.accepted?.[0]??"";
  draft.image=q?.image??null;draft.answerImage=q?.answerImage??null;
  paintCardAuthorFields();
}
function paintCardAuthorFields(){
  const d=cardAuthor;
  $("#card-author-title").value=d.title;$("#card-author-front").value=d.front;$("#card-author-back").value=d.back;
  $("#card-author-add").textContent=d.index<0?"Добавить карточку":"Сохранить карточку";
  $("#card-author-cancel").hidden=d.index<0;
  const opts={onBusy:yes=>{cardImageLoads=Math.max(0,cardImageLoads+(yes?1:-1));cardAuthorSetBusy();},report:cardAuthorStatus};
  $("#card-author-front-image").replaceChildren(pictureField("Картинка на лицевой стороне",d.image,img=>d.image=img,opts));
  $("#card-author-back-image").replaceChildren(pictureField("Картинка на обороте",d.answerImage,img=>d.answerImage=img,opts));
  paintCardAuthorList();
}
function paintCardAuthorList(){
  const d=cardAuthor,host=$("#card-author-list");host.replaceChildren();
  $("#card-author-count").textContent="Карточек в черновике: "+d.items.length;
  for(const [i,q] of d.items.entries()){
    const row=keyNode("li",null,"card-author-row"), summary=keyNode("div");
    const front=q.question.length>110?q.question.slice(0,110)+"…":q.question;
    const back=q.accepted[0].length>80?q.accepted[0].slice(0,80)+"…":q.accepted[0];
    summary.append(keyNode("strong",(i+1)+". "+front),keyNode("small",back,"muted"));
    const action=keyNode("div",null,"card-author-row-actions");
    const edit=folderButton("Изменить",async()=>{
      if(d.index!==i&&cardAuthorPending()&&!await themedConfirm("Введённый текст текущей карточки не сохранится.",{title:"Открыть другую карточку?",confirmLabel:"Открыть"}))return;
      if(d.index!==i)loadCardAuthorFields(i);
      $("#card-author-front").focus();cardAuthorStatus("");
    });
    const remove=folderButton("Убрать",()=>{
      d.items.splice(i,1);
      if(i===d.index)loadCardAuthorFields();
      else{if(i<d.index)d.index--;paintCardAuthorList();}
      $("#card-author-front").focus({preventScroll:true});cardAuthorStatus("Карточка убрана из черновика.");
    });
    edit.setAttribute("aria-label","Изменить карточку "+(i+1));remove.setAttribute("aria-label","Убрать карточку "+(i+1));
    action.append(edit,remove);row.append(summary,action);host.append(row);
  }
  cardAuthorSetBusy();
}
function commitManualCard(){
  if(cardImageLoads)throw Error("Подожди, пока загрузится картинка.");
  const d=cardAuthor,front=d.front.trim(),back=d.back.trim();
  if(!front||!back){$("#card-author-"+(!front?"front":"back")).focus();throw Error("Заполни текст на обеих сторонах карточки.");}
  if(d.index<0&&d.items.length>=1200)throw Error("В наборе может быть до 1200 карточек.");
  const q={type:"free",question:front,accepted:[back],...(d.image?{image:d.image}:{}),...(d.answerImage?{answerImage:d.answerImage}:{})};
  parse(JSON.stringify([q]));
  if(d.index>=0)d.items[d.index]=q;else d.items.push(q);
  loadCardAuthorFields();cardAuthorStatus("Карточка добавлена в черновик.");
}
function canEditCardCollection(saved){
  return isStoredCards(saved)&&saved.questions?.length&&saved.questions.every(q=>q.type==="free"&&q.accepted?.length===1&&!q.block&&!q.explanation&&!q.questionMarkup);
}
async function editCardCollection(saved){
  if(cardsSaving||cardImageLoads)return false;
  if((cardAuthor.items.length||cardAuthor.title.trim()||cardAuthorPending())&&
    !await themedConfirm("Текущий черновик карточек не сохранится.",{title:"Открыть сохранённый набор?",confirmLabel:"Открыть"}))return false;
  cardAuthor={...blankCardAuthor(),title:saved.name,folder:saved.folderId??"",items:saved.questions.map(q=>({...q,accepted:[...q.accepted]})),entry:saved};
  home();showCreateKind("cards");pane("create");$("#card-author-title").focus({preventScroll:true});return true;
}
async function importIntoCardEditor(draft){
  if(cardsSaving||cardImageLoads)throw Error("Дождись завершения редактирования карточек.");
  if((cardAuthor.items.length||cardAuthor.title.trim()||cardAuthorPending())&&
    !await themedConfirm("Другой черновик карточек не сохранится.",{title:"Заменить черновик карточек?",confirmLabel:"Заменить"}))return false;
  cardAuthor={...blankCardAuthor(),title:draft.title,folder:draft.folderId??null,
    items:draft.items.map(q=>({...q,accepted:[...q.accepted]})),
    entry:{credits:draft.credits,creator:draft.creator,creatorDetails:draft.creatorDetails},
    importKindFixed:true};
  loadCardAuthorFields();showCreateKind("cards");pane("create");
  cardAuthorStatus(draft.importNotes||"Проверь карточки, затем сохрани набор.");
  $("#card-author-title").focus({preventScroll:true});
  return true;
}
function installCardAuthor(paneHost){
  const test=keyNode("section");test.id="create-mode-test";test.setAttribute("role","tabpanel");test.setAttribute("aria-labelledby","create-kind-test");
  test.append(...paneHost.childNodes);
  const nav=keyNode("div",null,"create-kind");nav.setAttribute("role","tablist");nav.setAttribute("aria-label","Что создать");
  for(const [mode,label] of [["test","Тест"],["cards","Карточки"]]){
    const b=folderButton(label,()=>showCreateKind(mode));b.id="create-kind-"+mode;b.setAttribute("role","tab");b.setAttribute("aria-controls","create-mode-"+mode);nav.append(b);
  }
  nav.onkeydown=e=>{
    if(!["ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;
    e.preventDefault();e.stopPropagation();
    showCreateKind(e.key==="Home"?"test":e.key==="End"?"cards":createKind==="cards"?"test":"cards");
    $("#create-kind-"+createKind).focus();
  };
  const c=keyNode("section",null,"panel card-author");c.id="create-mode-cards";c.setAttribute("role","tabpanel");c.setAttribute("aria-labelledby","create-kind-cards");
  c.innerHTML='<h1 class="question">Создать карточки</h1><label for="card-author-title">Название набора</label><input id="card-author-title" maxlength="80" placeholder="Например, препараты по гистологии"><form id="card-author-form"><div class="card-author-faces"><div><label for="card-author-front">Лицевая сторона</label><textarea id="card-author-front" maxlength="4000" rows="3" placeholder="Вопрос или термин"></textarea><div id="card-author-front-image"></div></div><div><label for="card-author-back">Оборотная сторона</label><textarea id="card-author-back" maxlength="4000" rows="3" placeholder="Ответ или определение"></textarea><div id="card-author-back-image"></div></div></div><div class="actions"><button id="card-author-add" class="primary" type="submit">Добавить карточку</button><button id="card-author-cancel" type="button" hidden>Отменить правку</button></div></form><p id="card-author-count" class="muted" role="status"></p><ol id="card-author-list"></ol><div class="card-author-save-area"><div id="card-author-folder"></div><button id="card-author-save" class="primary" type="button">Сохранить набор</button></div><p id="card-author-status" role="status"></p>';
  paneHost.append(nav,test,c);
  $("#card-author-title").oninput=e=>cardAuthor.title=e.target.value;
  $("#card-author-front").oninput=e=>cardAuthor.front=e.target.value;
  $("#card-author-back").oninput=e=>cardAuthor.back=e.target.value;
  $("#card-author-cancel").onclick=()=>{loadCardAuthorFields();cardAuthorStatus("");};
  $("#card-author-form").onsubmit=e=>{
    e.preventDefault();
    try{const changed=cardAuthor.index>=0;commitManualCard();if(changed)cardAuthorStatus("Карточка обновлена.");$("#card-author-front").focus();}
    catch(err){cardAuthorStatus(err.message,true);}
  };
  $("#card-author-save").onclick=async()=>{
    if(cardsSaving||cardImageLoads)return;
    cardsSaving=true;cardAuthorSetBusy();
    try{
      const title=cardAuthor.title.trim();
      if(!title){$("#card-author-title").focus();throw Error("Введи название набора.");}
      if(cardAuthorPending())commitManualCard();
      if(!cardAuthor.items.length)throw Error("Добавь хотя бы одну карточку.");
      const parsed=parse(JSON.stringify(cardAuthor.items)).items;
      const kind=await chooseStudyKind(true);if(!kind)return;
      const items=kind==="quiz"?cardDraftAsTest(parsed).map(serializeQuestion):cardAuthor.items;
      const folder=cardAuthor.folder??defaultSavedTestFolder(), old=cardAuthor.entry;
      if(!await saveNamedTest(title,items,folder,null,old?.credits,old?.creator,old?.creatorDetails,kind))return;
      if(folder)testFolderView=folder;else if(defaultSavedTestFolder())testFolderView=NO_TEST_FOLDER;
      cardAuthor=blankCardAuthor();paintCardAuthorFields();drawSavedTests();pane("library");
      $("#library-status").textContent=kind==="cards"?"Карточки «"+title+"» сохранены.":"Тест «"+title+"» сохранён.";
    }catch(err){cardAuthorStatus(err.message,true);}
    finally{cardsSaving=false;cardAuthorSetBusy();}
  };
  paintCardAuthorFields();showCreateKind(createKind);
}
