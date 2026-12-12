"use strict";

let authorStudyKind=null;
const isStoredCards=entry=>entry?.studyKind==="cards";
const cardPairQuestions=pairs=>pairs.map(([question,answer])=>({type:"free",question,accepted:[answer]}));
const supportsFlashcards=list=>Boolean(list?.length)&&list.every(q=>q.type!=="point");
function cardDraftAsTest(list){
  // The back of a card is a known correct choice; distractors come only from other cards.
  const normalize=text=>text.normalize("NFKC").trim().replace(/\s+/gu," ").toLocaleLowerCase("ru");
  const pool=new Map(), groups=new Map(), ordered=[];
  for(const q of list){
    if(!q.free){ordered.push({original:q});continue;}
    const key=JSON.stringify([normalize(q.q),q.image??null,q.block??null,q.questionMarkup??null]);
    let group=groups.get(key);
    if(!group){group={q,answers:new Map()};groups.set(key,group);ordered.push(group);}
    for(const [i,label] of q.accepted.entries()){
      const k=normalize(label), image=i===0?q.answerImage??null:null;
      const value={label,image};
      if(!group.answers.has(k)||image&&!group.answers.get(k).image)group.answers.set(k,value);
      if(!pool.has(k)||image&&!pool.get(k).image)pool.set(k,value);
    }
  }
  return ordered.map((group,id)=>{
    if(group.original)return {...group.original,id};
    const {q,answers}=group;
    const name=q.q.slice(0,60)+(q.q.length>60?"…":"");
    if(answers.size>11)throw Error("У «"+name+"» больше 11 верных ответов. Раздели карточки на несколько вопросов.");
    const other=[...pool].filter(([k])=>!answers.has(k)).map(([,a])=>({...a,right:false}));
    if(!other.length)throw Error("Для «"+name+"» нет неверного варианта. Добавь карточку с другим ответом или задай варианты в конструкторе тестов.");
    const mixed=shuffled([...answers.values()].map(a=>({...a,right:true})).concat(shuffled(other).slice(0,Math.max(1,4-answers.size))));
    const {free,accepted,answerImage,...base}=q;
    const options=mixed.map(({label,image},k)=>({k,label,image}));
    return {...base,id,options,correct:mixed.flatMap((a,k)=>a.right?[k]:[])};
  });
}
function cardDraftAsFree(list){
  return list.map(q=>{
    if(q.free)return q;
    if(q.oral||["order","match","point"].includes(q.type)||!q.options?.length)
      throw Error("Этот набор содержит задания, которые нельзя перевести в свободный ответ без потери данных.");
    const keys=q.options.filter(x=>q.correct.includes(x.k));
    const accepted=unique(keys.map(x=>x.label.trim()).filter(Boolean));
    if(!accepted.length)throw Error("Для свободного ответа нужен текст на обороте карточки.");
    if(keys.filter(x=>x.image).length>1)
      throw Error("Несколько изображений правильного ответа можно сохранить только в тесте с вариантами.");
    return {...q,free:true,accepted,answerImage:keys.find(x=>x.image)?.image??null,options:[],correct:[]};
  });
}
function chooseStudyKind(preferCards=false,title="В каком виде сохранить?"){
  return new Promise(resolve=>{
    const {dialog,trigger}=themedDialog(title,"","card-save-kind");
    const actions=keyNode("div",null,"card-save-choices");
    const choices=[["cards","Как карточки","Переворачивай карточки и повторяй ответы."],
      ["quiz","Тест с вариантами","Выбирай один или несколько ответов из списка."]];
    if(preferCards)choices.push(["free","Тест со свободным ответом","Вводи ответ самостоятельно."]);
    if(!preferCards)choices.reverse();
    for(const [value,title,note] of choices){
      const b=folderButton("",()=>dialog.close(value),value===(preferCards?"cards":"quiz")?"primary":"");
      b.dataset.studyKind=value;b.append(keyNode("strong",title),keyNode("small",note));actions.append(b);
    }
    const controls=keyNode("div",null,"theme-modal-actions");
    controls.append(folderButton("Отмена",()=>dialog.close()));
    dialog.append(actions,controls);
    dialog.addEventListener("close",()=>{
      const value=dialog.returnValue;dialog.remove();if(trigger?.isConnected)trigger.focus({preventScroll:true});
      resolve(["cards","quiz","free"].includes(value)?value:null);
    },{once:true});
    document.body.append(dialog);dialog.showModal();
  });
}
function flashcardFaces(list){
  if(!supportsFlashcards(list))throw Error("Задания с выбором места на картинке доступны только в режиме теста.");
  const part=(text,image)=>({text:text??"",image:image??null});
  return list.map(q=>{
    const face={front:[part(q.q,q.image)],back:[],hint:q.block||q.section||"",explanation:q.explanation||""};
    if(q.oral)face.back=[part(q.answer)];
    else if(q.free)face.back=q.accepted.map((x,i)=>part(x,i===0?q.answerImage:null));
    else if(q.type==="order")face.back=q.steps.map((x,i)=>part((i+1)+". "+x));
    else if(q.type==="match")face.back=q.left.flatMap(x=>[part(x.text,x.image),part(q.right[x.match]?"→ "+q.right[x.match]:"",q.rightImages?.[x.match])]);
    else face.back=q.options.filter(x=>q.correct.includes(x.k)).map(x=>part(x.label,x.image));
    return face;
  });
}
// Self-contained: portable HTML uses the same viewer without outside dependencies.
function mountFlashcards(host,all){
  const node=(tag,text,cls)=>{
    const el=document.createElement(tag);if(text!=null)el.textContent=text;if(cls)el.className=cls;return el;
  };
  const button=(title,action,cls)=>{
    const el=node("button",title,cls);el.type="button";el.addEventListener("click",action);return el;
  };
  const bar=node("div",null,"flash-progress"), counter=node("strong"), result=node("small",null,"muted");
  result.setAttribute("role","status");bar.append(counter,result);
  const deckView=node("div",null,"flash-deck-view"), stage=node("div",null,"flash-stage");
  const fan=node("div",null,"flash-fan");fan.setAttribute("aria-hidden","true");
  const leaves=[0,1,2].map(()=>node("span",null,"flash-fan-leaf"));fan.append(...leaves);
  const motion=node("div",null,"flash-motion"), rotator=node("div",null,"flash-turntable");
  function makeSide(backFace){
    const el=node("div",null,"flash-face "+(backFace?"flash-side-back":"flash-side-front"));
    const flag=node("small",null,"badge"),hint=node("p",null,"flash-hint"),parts=node("div",null,"flash-parts");
    el.append(flag,hint,parts);return {el,flag,hint,parts};
  }
  const front=makeSide(false), reverse=makeSide(true);
  rotator.append(front.el,reverse.el);motion.append(rotator);stage.append(fan,motion);deckView.append(stage);
  const sideStatus=node("span",null,"flash-sr");sideStatus.setAttribute("role","status");deckView.append(sideStatus);
  const flip=button("Показать ответ",flipCard,"primary");
  function flipCard(){if(finished)return;back=!back;draw();}
  stage.onclick=event=>{
    if(finished||!event.target.closest('.flash-face[aria-hidden="false"]')||document.getSelection()?.toString())return;
    flipCard();
  };
  const controls=node("div",null,"flash-controls");
  const prev=button("‹ Назад",()=>step(-1)),next=button("Дальше ›",()=>step(1));controls.append(prev,flip,next);
  const review=node("div",null,"flash-review");
  review.append(button("Не помню",()=>mark(false),"flash-again"),button("Знаю",()=>mark(true),"flash-known"));
  const extra=node("div",null,"flash-extras");
  const mix=button("Перемешать",()=>{
    const xs=[...all];for(let i=xs.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[xs[j],xs[i]]=[xs[i],xs[j]];}
    reset(xs,true);
  });
  const repeat=button("Повторить незнакомые",()=>reset(all.filter(card=>marked.get(card)===false),false));
  const restore=button("Все карточки",()=>reset(all,true));extra.append(mix,repeat,restore);
  host.replaceChildren(bar,deckView,controls,review,extra);
  let pile=all,index=0,back=false,finished=false,subset=false,lastCard,lastFinished,movement;
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  const marked=new Map();
  function reset(cards,allCards){
    if(!cards.length)return;
    if(allCards)marked.clear();subset=!allCards;
    pile=cards.slice();index=0;back=false;finished=false;draw(1);flip.focus();
  }
  function step(by){
    if(finished&&by<0){finished=false;back=false;draw(-1);flip.focus();return;}
    if(finished||index+by<0)return;
    if(index+by===pile.length){finished=true;back=false;draw(1);(repeat.hidden?restore:repeat).focus();return;}
    index+=by;back=false;draw(by);if(document.activeElement===prev&&prev.disabled)flip.focus();
  }
  function mark(value){
    if(!back||finished)return;
    marked.set(pile[index],value);step(1);if(!finished)flip.focus();
  }
  function renderPart(content,answerSide){
    const row=node("div",null,"flash-part");
    if(content.text)row.append(node("div",content.text));
    if(content.image&&/^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z\d+/=]+$/i.test(content.image)){
      const img=node("img");img.src=content.image;img.alt=answerSide?"К ответу":"К вопросу";row.append(img);
    }
    return row;
  }
  function paintFace(face,card,answerSide){
    face.flag.textContent=finished?"Итог":answerSide?"Ответ":"Вопрос";
    face.hint.textContent=finished?"":card.hint;face.hint.hidden=!face.hint.textContent;
    if(finished){
      face.parts.replaceChildren(node("p",marked.size && all.some(c=>marked.get(c)===false)?
        "Повтори карточки, которые не вспомнил.":"Можно начать сначала или перемешать набор."));
    }else{
      const body=(answerSide?card.back:card.front).map(value=>renderPart(value,answerSide));
      face.parts.replaceChildren(...body);
      if(answerSide&&card.explanation)face.parts.append(node("small",card.explanation,"muted flash-explanation"));
    }
    face.el.scrollTop=0;
  }
  function draw(direction=0){
    const card=pile[index], again=all.filter(c=>marked.get(c)===false).length, learnt=marked.size-again;
    counter.textContent=finished?"Просмотр закончен":"Карточка "+(index+1)+" из "+pile.length;
    result.textContent="Знаю: "+learnt+" · На повтор: "+again;
    const turn=back&&!finished;
    if(lastCard!==card||lastFinished!==finished||direction){
      paintFace(front,card,false);paintFace(reverse,card,true);
      lastCard=card;lastFinished=finished;
    }
    // Reset orientation without a flash of the previous card when advancing.
    if(direction)rotator.classList.add("flash-no-turn");
    rotator.classList.toggle("is-flipped",turn);
    front.el.setAttribute("aria-hidden",String(turn));reverse.el.setAttribute("aria-hidden",String(!turn));
    if(direction){
      void rotator.offsetWidth;rotator.classList.remove("flash-no-turn");
      movement?.cancel();
      if(!reduced.matches&&motion.animate){
        movement=motion.animate([{transform:"translateX("+Math.sign(direction)*10+"px) translateY(3px)",opacity:.64},
          {transform:"translateX(0) translateY(0)",opacity:1}],{duration:235,easing:"cubic-bezier(.22,.67,.29,1)"});
      }
    }
    stage.classList.toggle("flash-finished",finished);
    const count=finished?0:Math.min(3,pile.length-index-1);
    stage.classList.toggle("fan-capable",pile.length>1);
    leaves.forEach((leaf,i)=>leaf.hidden=i>=count);
    sideStatus.textContent=turn?"Показан ответ":"";
    flip.textContent=back?"Показать вопрос":"Показать ответ";
    flip.hidden=finished;next.hidden=finished;prev.disabled=!finished&&index===0;
    next.textContent=index===pile.length-1?"Закончить":"Дальше ›";
    review.hidden=finished||!back;repeat.hidden=again===0;restore.hidden=!finished&&!subset;
  }
  host.addEventListener("keydown",e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
    if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();step(e.key==="ArrowLeft"?-1:1);}
  });
  draw();return flip;
}
function showFlashcards(entry,list){
  const {dialog,trigger}=themedDialog(entry.name,"Сначала вспомни ответ, затем переверни карточку.","flash-dialog");
  const host=keyNode("div",null,"flash-player");
  const actions=keyNode("div",null,"theme-modal-actions");actions.append(folderButton("К моим наборам",()=>dialog.close()));dialog.append(host,actions);
  const flip=mountFlashcards(host,flashcardFaces(list));
  dialog.addEventListener("close",()=>{dialog.remove();if(trigger?.isConnected)trigger.focus({preventScroll:true});},{once:true});
  document.body.append(dialog);dialog.showModal();flip.focus({preventScroll:true});
}
const cardMeta=entry=>({studyKind:"cards",name:creditText(entry.name,80),...(entry.creator?{creator:creditText(entry.creator,100)}:{}),...(entry.creatorDetails?{creatorDetails:cleanCreatorDetails(entry.creatorDetails)}:{})});
async function makePortableCards(entry){
  const items=portableQuestions(entry), faces=flashcardFaces(parse(JSON.stringify(items)).items);
  const source=await fetch("./flashcards-v128.css",{credentials:"omit"});if(!source.ok)throw Error("Не удалось открыть оформление карточек.");
  const embed=value=>JSON.stringify(value).replace(/[<>&]/g,c=>"\\u"+c.charCodeAt(0).toString(16).padStart(4,"0"));
  const payload={...cardMeta(entry),questions:items,...(entryTestCredits(entry).length?{credits:entryTestCredits(entry)}:{})};
  const pageStyle='html{color-scheme:light dark;--panel:light-dark(#fff8ec,#111);--line:light-dark(#d9c9b6,#555);--ink:light-dark(#4c436f,#56f5c2);--wash:light-dark(#eee6f0,#132521);--ok:light-dark(#285d44,#89ecc9);--warn:light-dark(#794a27,#ffd68c)}body{max-width:44rem;padding:1rem;margin:auto;font:1rem/1.45 system-ui}button{font:inherit;padding:.45rem;border-radius:.65rem;border:1px solid var(--line);cursor:pointer}button.primary{background:var(--ink);color:light-dark(white,#090910)}';
  const html='<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(entry.name)+'</title><style>'+pageStyle+await source.text()+'</style><main><h1>'+esc(entry.name)+'</h1><div id="flash" class="flash-player"></div></main><script type="application/json" id="cards-test">'+embed(payload)+'</script><script>'+mountFlashcards.toString()+'\nmountFlashcards(document.getElementById("flash"),'+embed(faces)+');</script></html>';
  return new File([html],portableFileName(entry.name)+".html",{type:"text/html"});
}
function sourceCardMeta(value,filename){
  if(!isStoredCards(value))return {};
  return {...cardMeta(value),name:value.name||filename.replace(/\.[^.]+$/,"").slice(0,80)||"Карточки"};
}
