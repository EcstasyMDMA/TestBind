"use strict";

const QUESTION_FEED_BATCH=16;
function keyNode(tag,text,cls){
  const e=document.createElement(tag);
  if(text!=null)e.textContent=text;
  if(cls)e.className=cls;
  return e;
}
function keyImage(host,src,alt){
  if(!src)return;
  const img=keyNode("img",null,"saved-key-image");
  img.src=src;img.alt=alt;img.loading="lazy";img.decoding="async";host.append(img);
}
function renderKeyQuestion(q,number){
  const item=keyNode("article",null,"panel saved-key-item");
  item.append(keyNode("span","Вопрос "+number,"badge"));
  if(q.block)item.append(keyNode("small",q.block,"block-question-tag"));
  const prompt=keyNode("div");prompt.setAttribute("role","heading");prompt.setAttribute("aria-level","2");
  prompt.className="saved-key-prompt";drawQuestionLayout(prompt,q);item.append(prompt);
  if(q.type!=="point")keyImage(item,q.image,"Изображение к вопросу");
  if(q.oral){
    item.append(keyNode("p",q.section,"muted"),keyNode("span","Ответ из конспекта","saved-key-label"),
                keyNode("div",q.answer,"saved-key-answer saved-key-verbatim"));
  }else if(q.type==="point"){
    const figure=keyNode("div",null,"saved-key-points");
    item.append(keyNode("p","✓ Верная область отмечена зелёным","saved-key-label"),figure);
    drawPointTask(figure,q,null,true,()=>{});
    figure.querySelector(".point-canvas")?.setAttribute("aria-label","Изображение с выделенной верной областью");
  }else if(q.type==="match"){
    item.append(keyNode("p","✓ Верные пары","saved-key-label"));
    const list=keyNode("ul",null,"saved-key-list");
    q.left.forEach((left,i)=>{
      const right=q.right[left.match], row=keyNode("li",null,"saved-key-answer saved-key-pair");
      const l=keyNode("div",left.text||null), r=keyNode("div",right||null);
      keyImage(l,left.image,left.text?"Изображение к пункту "+(i+1):"Пункт "+(i+1));
      keyImage(r,q.rightImages?.[left.match],right?"Изображение к ответу "+(i+1):"Ответ "+(i+1));
      row.append(l,keyNode("span","→","saved-key-arrow"),r);list.append(row);
    });
    item.append(list);
  }else if(q.type==="order"){
    item.append(keyNode("p","✓ Верная последовательность","saved-key-label"));
    const list=keyNode("ol",null,"saved-key-sequence");
    q.steps.forEach(step=>list.append(keyNode("li",step,"saved-key-answer")));item.append(list);
  }else if(q.free){
    item.append(keyNode("p",q.accepted.length===1?"✓ Верный ответ":"✓ Допустимые ответы","saved-key-label"));
    const list=keyNode("ul",null,"saved-key-list");
    q.accepted.forEach(text=>list.append(keyNode("li",text,"saved-key-answer")));
    item.append(list);keyImage(item,q.answerImage,"Изображение к верному ответу");
  }else{
    const list=keyNode("ul",null,"saved-key-list");
    list.setAttribute("aria-label","Варианты ответа");
    for(const option of q.options){
      const correct=q.correct.includes(option.k), row=keyNode("li",null,correct?"saved-key-answer":"saved-key-option");
      row.append(keyNode("span",optionCaption(option)));
      if(correct)row.append(keyNode("small","✓ Верный ответ","saved-key-label"));
      keyImage(row,option.image,option.label?"Изображение к варианту "+(option.k+1):"Изображение "+(option.k+1));
      list.append(row);
    }
    item.append(list);
  }
  if(q.explanation)item.append(keyNode("p",q.explanation,"saved-key-explanation muted"));
  return item;
}
function questionSearchKey(value){
  return (typeof value==="string"?value:"").normalize("NFKC").toLocaleLowerCase("ru").replace(/ё/g,"е");
}
function showSavedQuestions(entry){
  const questionsList=questions(parse(JSON.stringify(entry.questions)),false),scopes=blockChoices(questionsList);
  const indexed=questionsList.map((q,i)=>({q,number:i+1,prompt:questionSearchKey(q.q)}));
  let matches=[],shown=0,observer=null,matchIndex=0,activeMatch=null;
  function stopFeed(){observer?.disconnect();observer=null;}
  function goBack(){
    stopFeed();home();pane("library");
    const trigger=[...root.querySelectorAll("[data-saved-key]")].find(button=>button.dataset.savedKey===entry.id);
    (trigger??$("#tab-library")).focus();
  }
  async function editSaved(){
    if(canEditCardCollection(entry)){if(await editCardCollection(entry))stopFeed();return;}
    if((authorItems.length||authorFileNotes||authorName||authorCreator||authorCreatorDetails)&&!await themedConfirm("Текущий черновик редактора не сохранится.",{title:"Открыть сохранённый тест?",confirmLabel:"Открыть"}))return;
    stopFeed();home();
    openFileReview({items:questionsList.map(serializeQuestion),text:"",title:entry.name,grading:entry.grading,credits:entry.credits,creator:entry.creator,creatorDetails:entry.creatorDetails,fromLibrary:true,folderId:entry.folderId??null,studyKind:entry.studyKind},false);
  }
  stage="keyPreview";
  const screen=keyNode("section",null,"saved-key-screen");
  const head=keyNode("div",null,"panel saved-key-head");
  const heading=keyNode("h1",entry.name,"question");heading.tabIndex=-1;
  const nav=keyNode("div",null,"actions");
  const back=keyNode("button","К моим тестам");back.type="button";back.id="saved-key-back";back.onclick=goBack;
  const edit=keyNode("button",isStoredCards(entry)?"Редактировать карточки":"Редактировать тест");edit.type="button";edit.id="saved-key-edit";edit.onclick=editSaved;
  nav.append(back,edit);
  const credits=testCreditsButton(entryTestCredits(entry));if(credits)nav.append(credits);
  head.append(nav,keyNode("span","Вопросы и ответы","badge"),heading);
  const tools=keyNode("div",null,"saved-key-tools");tools.setAttribute("role","search");tools.setAttribute("aria-label","Поиск по вопросам");
  const searchLabel=keyNode("label","Поиск по тексту вопроса");searchLabel.htmlFor="saved-key-search";
  const searchRow=keyNode("div",null,"saved-key-search-row");
  const search=keyNode("input");search.type="search";search.id="saved-key-search";search.placeholder="Например, тонкая кишка";
  search.maxLength=180;search.autocomplete="off";search.setAttribute("aria-controls","saved-key-feed");
  const clear=keyNode("button","Сбросить");clear.type="button";clear.hidden=true;clear.setAttribute("aria-label","Сбросить поиск");
  clear.onclick=()=>{search.value="";applyFilters();search.focus({preventScroll:true});};
  search.addEventListener("keydown",e=>{
    if(e.key!=="Enter"||e.isComposing||matchNav.hidden)return;
    e.preventDefault();jumpToMatch(matchIndex+(activeMatch?(e.shiftKey?-1:1):0));
  });
  search.oninput=applyFilters;searchRow.append(search,clear);tools.append(searchLabel,searchRow);
  let select;
  if(scopes.length){
    const picker=keyNode("label","Блок для просмотра","preview-block-filter");select=keyNode("select");
    scopes.forEach((c,i)=>select.add(new Option(c.label+" · "+c.count,String(i))));
    select.onchange=applyFilters;picker.append(select);tools.append(picker);
  }
  const result=keyNode("p",null,"muted saved-key-count");result.setAttribute("role","status");result.setAttribute("aria-atomic","true");
  tools.append(result);head.append(tools);
  const matchNav=keyNode("nav",null,"saved-key-match-nav");
  matchNav.hidden=true;matchNav.setAttribute("aria-label","Переход по совпадениям");
  const previous=keyNode("button","↑","saved-key-match-arrow"), next=keyNode("button","↓","saved-key-match-arrow");
  previous.type=next.type="button";
  previous.setAttribute("aria-label","Предыдущее совпадение");next.setAttribute("aria-label","Следующее совпадение");
  previous.onclick=()=>jumpToMatch(matchIndex-1);next.onclick=()=>jumpToMatch(matchIndex+1);
  const position=keyNode("span",null,"saved-key-match-position");position.setAttribute("role","status");position.setAttribute("aria-atomic","true");
  const jump=keyNode("button","К вопросу","saved-key-match-jump");jump.type="button";jump.onclick=()=>jumpToMatch(matchIndex);
  matchNav.append(position,previous,next,jump);
  const list=keyNode("div",null,"saved-key-grid");list.id="saved-key-feed";
  const empty=keyNode("p","В тексте вопросов совпадений нет.","panel muted saved-key-empty");empty.hidden=true;
  const tail=keyNode("div",null,"saved-key-more");
  const more=keyNode("button","Показать ещё");more.type="button";more.onclick=()=>appendChunk(true);
  tail.append(more);
  screen.append(head,matchNav,list,empty,tail);
  root.replaceChildren(screen);window.scrollTo(0,0);heading.focus({preventScroll:true});softEnter(head,3,155);
  applyFilters();

  function appendChunk(explicit=false){
    if(!screen.isConnected){stopFeed();return;}
    const start=shown,end=Math.min(shown+QUESTION_FEED_BATCH,matches.length),batch=document.createDocumentFragment();
    for(let i=start;i<end;i++){const row=matches[i];batch.append(renderKeyQuestion(row.q,row.number));}
    const first=batch.firstElementChild;
    list.append(batch);shown=end;tail.hidden=shown>=matches.length;
    if(tail.hidden)stopFeed();
    else if(observer){observer.unobserve(tail);observer.observe(tail);}
    if(explicit&&first){
      first.tabIndex=-1;first.focus({preventScroll:true});first.scrollIntoView({block:"nearest"});
    }
  }
  function syncMatchNav(){
    if(matchNav.hidden)return;
    position.textContent=(matchIndex+1)+" / "+matches.length;
    position.setAttribute("aria-label","Совпадение "+(matchIndex+1)+" из "+matches.length);
    previous.disabled=matchIndex===0;next.disabled=matchIndex===matches.length-1;
  }
  function jumpToMatch(to){
    if(!screen.isConnected||matchNav.hidden||to<0||to>=matches.length)return;
    while(shown<=to)appendChunk();
    const item=list.children[to];if(!item)return;
    activeMatch?.removeAttribute("aria-current");
    activeMatch=item;matchIndex=to;
    item.setAttribute("aria-current","true");syncMatchNav();
    item.style.scrollMarginTop=Math.ceil(matchNav.getBoundingClientRect().height)+16+"px";
    item.scrollIntoView({block:"start",behavior:"auto"});
  }
  function applyFilters(){
    stopFeed();
    const terms=[...new Set(questionSearchKey(search.value).match(/[\p{L}\p{M}\p{N}]+/gu)??[])];
    const group=select?scopes[Number(select.value)]:null;
    matches=indexed.filter(r=>(!group||group.match(r.q))&&terms.every(word=>r.prompt.includes(word)));
    shown=0;matchIndex=0;activeMatch=null;list.replaceChildren();clear.hidden=!search.value;
    matchNav.hidden=!(terms.length&&matches.length);syncMatchNav();empty.hidden=Boolean(matches.length);
    result.textContent=(terms.length?"Найдено: ":"Вопросов: ")+matches.length;
    appendChunk();
    if(!tail.hidden&&globalThis.IntersectionObserver){
      observer=new IntersectionObserver((entries,source)=>{if(source===observer&&entries.some(e=>e.isIntersecting))appendChunk();},{rootMargin:"0px 0px 430px"});
      observer.observe(tail);
    }
  }
}
