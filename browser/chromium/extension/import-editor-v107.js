"use strict";

let pendingFileReview=null, authorFileNotes="",authorFromLibrary=false,authorGrading=null,authorCredits=[];
const REVIEW_CHARS=1500000;
let choosingImportKind=false, authorImportKind=null;

function summarizeFileReview(){
  const files=chosenFiles();
  const inputs=files.map(f=>({name:f.name,text:f.text,kind:f.kind,entry:f}));
  const own=$("#import").value.trim();
  if(own)inputs.push({name:"Вставленный текст",text:own,kind:"text"});
  const items=[],pairs=[],notes=[],credits=[];let pairSource=false, storedSource=null;let grading=inputs.length===1?inputs[0].entry?.grading??null:null;
  for(const s of inputs){
    if(!s.text)continue;
    if(s.kind==="quiz"){
      const parsed=parse(s.text);items.push(...parsed.items.map(serializeQuestion));credits.push(...(s.entry?.credits??parsed.credits??[]));
      if(inputs.length===1&&(isStoredCards(s.entry)||isStoredCards(parsed)))storedSource=isStoredCards(s.entry)?s.entry:parsed;
      continue;
    }
    if(s.kind==="pairs"){pairs.push(...pairDataForFile(s.entry));pairSource=true;continue;}
    if(s.entry==null&&s.text.includes("\t")&&!/^[\[{]/.test(s.text.trim())){
      try{pairs.push(...parseCardPairs(s.text,"\t","\n"));pairSource=true;continue;}catch{}
    }
    const labeled=labeledQuestions(s.text);
    if(labeled.length){items.push(...labeled);continue;}
    let parsed;
    if(s.text.length<=REVIEW_CHARS)try{parsed=parse(s.text)}catch{}
    if(parsed?.type==="pairs"){pairs.push(...parsed.items);pairSource=true;}
    else if(parsed?.type==="quiz"){items.push(...parsed.items.map(serializeQuestion));credits.push(...(parsed.credits??[]));if(inputs.length===1){grading=parsed.grading??null;if(isStoredCards(parsed))storedSource=parsed;}}
    else notes.push({name:s.name,text:s.text});
  }
  const purePairs=pairSource&&pairs.length&&!items.length&&!notes.length;
  if(pairs.length){
    const uniquePairs=[...new Map(pairs.map(x=>[JSON.stringify(x),x])).values()];
    items.push(...cardPairQuestions(uniquePairs));
  }
  if(items.length>1200||JSON.stringify(items).length>REVIEW_CHARS)throw Error("Слишком большой набор. Выбери меньше файлов или меньший раздел.");
  if(items.some(q=>q.type==="oral")&&items.some(q=>q.type!=="oral"))throw Error("Открой устные билеты и остальные вопросы отдельно: сними отметку с одного типа.");
  const text=notes.map(s=>notes.length>1?s.name+"\n"+s.text:s.text).join("\n\n");
  const sourceTitle=$("#saved-name")?.dataset.automatic&&files.some(f=>f.trainer&&f.on)?$("#saved-name").dataset.automatic:
    files.length===1?(files[0].trainer?files[0].name:files[0].name.replace(/\.[^.]+$/,"")):files.length?"Импортированный тест":"Тест из текста";
  const title=storedSource?.name|| (purePairs&&!files.length?"Карточки из текста":sourceTitle);
  return {items,grading,credits:cleanTestCredits(credits),text:text.slice(0,REVIEW_CHARS),
    title:title.slice(0,80)||"Импортированный тест",truncated:text.length>REVIEW_CHARS,
    ...(purePairs||storedSource?{studyKind:"cards"}:{}),
    creator:storedSource?.creator,creatorDetails:storedSource?.creatorDetails};
}
function installFileReview(){
  const review=document.createElement("section");review.id="file-review";review.className="file-review";review.hidden=true;
  review.innerHTML='<p id="file-review-status" role="status"></p><button id="review-file-edit" type="button" class="primary">Открыть в редакторе</button>';
  $("#import-output").before(review);
  $("#review-file-edit").onclick=()=>openFileReview(pendingFileReview,true);
}
function refreshFileReview(open=false){
  if(!$("#file-review"))return;
  pendingFileReview=null;
  const panel=$("#file-review"),status=$("#file-review-status"),action=$("#review-file-edit");
  panel.hidden=true;action.hidden=false;action.textContent="Открыть в редакторе";status.classList.remove("error");
  if(workDraft&&workDraft===lastAutoDraft){setWorkDraft("");lastAutoDraft="";}
  if(!chosenFiles().length&&!$("#import").value.trim())return;
  $("#auto-bank").textContent="";$("#fix-import").hidden=true;detectedPending=[];
  // A file import must not enable the quick start/save flow before review.
  $("#import-output").hidden=true;$("#import-advanced").hidden=true;
  try{
    const draft=summarizeFileReview();
    if(!draft.items.length&&!draft.text)return;
    pendingFileReview=draft;
    const missing=draft.items.filter(q=>q.correct?.length===0).length;
    status.textContent=draft.items.length?"Вопросов для проверки: "+draft.items.length+(missing?". Без ключа: "+missing+".":"."):"Текст извлечён. Его можно открыть в редакторе.";
    panel.hidden=false;
    if(isStoredCards(draft)){
      action.textContent="Выбрать режим импорта";
      status.textContent="Карточек для проверки: "+draft.items.length+".";
      if(open&&activePane==="import")void openFileReview(draft,false);
      return;
    }
    if(open&&activePane==="import"){
      if(!authorItems.length&&!authorFileNotes&&!authorName&&!authorCreator&&!authorCreatorDetails&&!pendingAuthorQuestion())openFileReview(draft,false);
      else status.textContent+=" В редакторе уже есть черновик.";
    }
  }catch(e){panel.hidden=false;action.hidden=true;status.textContent=e.message;status.classList.add("error");}
}
async function openFileReview(draft,manual){
  if(!draft||choosingImportKind)return false;
  if(isStoredCards(draft)&&!draft.fromLibrary){
    choosingImportKind=true;
    try{
      const kind=await chooseStudyKind(true,"Как импортировать набор?");
      if(!kind||stage!=="home")return false;
      if(kind==="cards"&&canEditCardCollection({studyKind:"cards",questions:draft.items}))
        return await importIntoCardEditor(draft);
      const items=kind==="quiz"||kind==="free"?
        (kind==="quiz"?cardDraftAsTest:cardDraftAsFree)(parse(JSON.stringify(draft.items)).items).map(serializeQuestion):draft.items;
      return await openReviewedDraft({...draft,items,studyKind:kind,importKindFixed:kind},true);
    }catch(e){
      const status=$("#file-review-status");if(status){status.textContent=e.message;status.classList.add("error");}
      return false;
    }finally{choosingImportKind=false;}
  }
  return openReviewedDraft(draft,manual);
}
async function openReviewedDraft(draft,manual){
  if(authorLoaders){$("#file-review-status").textContent="Дождись загрузки картинки в редакторе.";return;}
  if(manual&&(authorItems.length||authorFileNotes||authorName||authorCreator||authorCreatorDetails||pendingAuthorQuestion())&&!await themedConfirm("Сохранённые тесты не изменятся.",{title:"Заменить черновик редактора?",confirmLabel:"Заменить"}))return;
  authorItems=draft.items.slice();authorStudyKind=isStoredCards(draft)?"cards":null;authorImportKind=draft.importKindFixed??null;
  authorFromLibrary=Boolean(draft.fromLibrary);authorGrading=cleanImportedGrading(draft.grading);authorCredits=cleanTestCredits(draft.credits);
  authorFolderChoice=authorFromLibrary?(draft.folderId??""):null;authorName=draft.title;$("#author-name").value=authorName;
  authorCreator=creditText(draft.creator,100);$("#author-creator").value=authorCreator;
  authorCreatorDetails=cleanCreatorDetails(draft.creatorDetails);syncCreatorDetails(Boolean(authorCreatorDetails));
  const byline=$("#author-creator").previousElementSibling;
  byline.firstChild.textContent=authorCredits.length?"Автор своей версии ":"Автор ";
  authorFileNotes=draft.text;syncAuthorFileNotes(Boolean(draft.text),draft.truncated);
  clearAuthorEdit();drawAuthorQuestions();showCreateKind("test");pane("create");
  const incomplete=authorItems.findIndex(q=>q.correct?.length===0);
  if(authorItems.length)beginAuthorEdit(incomplete<0?0:incomplete,false);
  const title=$("#author-file-tools");title.hidden=false;
  title.querySelector("strong").textContent=authorStudyKind==="cards"?"Проверь карточки перед сохранением":authorFromLibrary?"Редактируешь сохранённый тест":authorItems.length?"Проверь импортированные вопросы":"Текст извлечён. Проверь его перед созданием вопросов";
  $("#author-back-files").textContent=authorFromLibrary?"К моим тестам":"К источникам";
  authorStatus(incomplete>=0?"Для части вопросов нет ключа. Отметь правильные ответы.":draft.importNotes??"");
  title.focus();return true;
}
function syncAuthorFileNotes(open=false,truncated=false){
  const box=$("#author-file-notes");
  if(!box)return;
  box.hidden=!authorFileNotes;
  box.open=open;
  $("#author-file-text").value=authorFileNotes;
  $("#author-file-text-limit").hidden=!truncated;
}
function installAuthorFileReview(){
  const tools=document.createElement("div");tools.id="author-file-tools";tools.className="file-review";tools.hidden=true;tools.tabIndex=-1;
  tools.innerHTML='<strong>Проверь импортированные вопросы</strong><button id="author-back-files" type="button">К источникам</button>';
  const notes=document.createElement("details");notes.id="author-file-notes";notes.className="file-review";notes.hidden=true;
  notes.innerHTML='<summary>Извлечённый текст</summary><label class="sr" for="author-file-text">Извлечённый текст</label><textarea id="author-file-text" rows="8"></textarea><p id="author-file-text-limit" hidden>Текст сокращён. Полные исходные файлы доступны в импорте.</p><div class="actions"><label for="review-gen-count">Число вопросов</label><input id="review-gen-count" type="number" inputmode="numeric" min="1" max="120" value="10"><button id="review-gen" type="button">Сделать вопросы из текста</button></div>';
  $("#author-questions").before(tools,notes);
  tools.querySelector("button").onclick=()=>pane(authorFromLibrary?"library":"import");
  tools.querySelector("button").textContent=authorFromLibrary?"К моим тестам":"К источникам";
  $("#author-file-text").oninput=e=>authorFileNotes=e.target.value;
  $("#review-gen").onclick=async()=>{
    try{
      const text=authorFileNotes.trim();
      if(!text)throw Error("Добавь текст, чтобы сделать вопросы.");
      const generated=simpleTextToQuiz(text,Math.max(1,Math.min(120,Number($("#review-gen-count").value)||10)));
      parse(JSON.stringify(generated));
      if(generated.length+authorItems.length>1200||JSON.stringify([...authorItems,...generated]).length>REVIEW_CHARS)throw Error("Черновик слишком большой. Возьми меньше материала.");
      if(authorLoaders)throw Error("Подожди загрузку изображения.");
      if(authorItems.some(q=>q.type==="oral"))throw Error("Для этих вопросов создай отдельный тест, не смешивай их с устными билетами.");
      if(pendingAuthorQuestion()&&!await themedConfirm("Правки открытого вопроса не сохранятся.",{title:"Открыть новые вопросы?",confirmLabel:"Открыть"}))return;
      const start=authorItems.length;
      authorItems.push(...generated);drawAuthorQuestions();beginAuthorEdit(start,false);
      notes.open=false;authorStatus("Проверь вопросы, прежде чем сохранять тест.");
      $("#author-form").scrollIntoView({block:"start"});
    }catch(e){authorStatus(e.message,true);}
  };
  syncAuthorFileNotes();
  if(authorFileNotes||authorItems.length&&pendingFileReview)tools.hidden=false;
}
