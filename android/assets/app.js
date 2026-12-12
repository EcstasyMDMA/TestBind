
"use strict";
const $=s=>document.querySelector(s), root=$("#root");

let deck=[], session=null, stage="home", lastMistakes=[], dir=false, lastText="", showReview=false;
const demo="UTC\tВсемирное координированное время\nPNG\tФормат изображений со сжатием без потерь\nHTML\tЯзык разметки веб-страниц\nCSS\tЯзык описания внешнего вида веб-страниц\nGit\tСистема контроля версий\nSSH\tПротокол защищённого удалённого доступа";
const labels={good:"Верно",partial:"Частично",bad:"Неверно",blank:"Без ответа",answered:"Ответ выбран"};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function read(k,f){try{return JSON.parse(localStorage.getItem("kart-test-v1-"+k))??f}catch{return f}}
function save(k,v){try{localStorage.setItem("kart-test-v1-"+k,JSON.stringify(v))}catch{}}
let prefs={mode:"train",partialCredit:true,shuffleQ:false,shuffleA:true,dark:false,big:false,contrast:false,...read("prefs",{})};
initLook();initTouchSounds();
function shuffled(list){const a=[...list];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function unique(a){return [...new Set(a)]}
const safeText=x=>typeof x==="string"&&x.trim().length>0&&x.length<=4000;
function parse(raw){
  const txt=raw.replace(/^\uFEFF/,"").trim();
  if(!txt)throw Error("Вставь карточки или загрузи файл.");
  if(txt.length>1500000)throw Error("Файл слишком большой: предел 1,5 млн символов.");
  if(txt.startsWith("[") || txt.startsWith("{")){
    let j;try{j=JSON.parse(txt)}catch{throw Error("JSON не разобрался: проверь кавычки и запятые.")}
    const grading=!Array.isArray(j)&&j&&Array.isArray(j.questions)?cleanImportedGrading(j.grading):null;
    const credits=!Array.isArray(j)&&j&&Array.isArray(j.questions)?cleanTestCredits(j.credits):[];
    const study=j?.studyKind==="cards"&&Array.isArray(j.questions)?cardMeta(j):null;
    if(!Array.isArray(j)&&j&&Array.isArray(j.questions))j=j.questions;
    const assessment={...(grading?{grading}:{}),...(credits.length?{credits}:{}),...study};
    if(!Array.isArray(j)||!j.length||j.length>1200)throw Error("Нужен JSON-массив из 1–1200 вопросов.");
    if(j.some(q=>q?.type==="oral")){
      return {type:"quiz",...assessment,items:j.map((q,i)=>{
        if(q?.type!=="oral"||!safeText(q.question)||!safeText(q.section)||typeof q.answer!=="string"||!q.answer.trim()||q.answer.length>50000)
          throw Error("Билет, вопрос "+(i+1)+": проверь поля question, section и answer. Не смешивай билеты и вопросы с вариантами в одном наборе.");
        return {id:i,q:q.question.trim(),section:q.section.trim(),answer:q.answer.trim(),oral:true,options:[],correct:[],...questionBlockData(q.block),...safeQuestionMarkupData(q)};
      })};
    }
    return {type:"quiz",...assessment,items:j.map((q,i)=>{
      const special=structuredTask(q);
      if(special)return {...special,id:i,q:special.question,options:[],correct:[],...questionBlockData(q.block),...safeQuestionMarkupData(q)};
      if(q?.type==="free"){
        if(!safeText(q.question)||!Array.isArray(q.accepted)||!q.accepted.length||q.accepted.length>20||
           !q.accepted.every(safeText)||(q.explanation!=null&&!safeText(q.explanation)))
          throw Error("Вопрос "+(i+1)+": добавь допустимые свободные ответы.");
        if((q.image!=null&&!safeDiagram(q.image))||(q.answerImage!=null&&!safeDiagram(q.answerImage)))throw Error("Некорректное изображение в вопросе "+(i+1)+".");
        return {id:i,q:q.question.trim(),image:q.image??null,answerImage:q.answerImage??null,free:true,accepted:unique(q.accepted.map(x=>x.trim())),options:[],correct:[],explanation:q.explanation??"",...questionBlockData(q.block),...safeQuestionMarkupData(q)};
      }
      if(!q||!safeText(q.question)||!Array.isArray(q.options)||q.options.length<2||q.options.length>12||
         !Array.isArray(q.correct)||!q.correct.length||!q.correct.every(x=>Number.isInteger(x)&&x>=0&&x<q.options.length)||
         (q.explanation!=null&&!safeText(q.explanation)))throw Error("Вопрос "+(i+1)+": проверь question, варианты и индексы correct (с нуля).");
      const images=checkedImageList(q.optionImages,q.options.length);
      const options=[], seen=new Map(), correct=[];
      const key=new Set(q.correct);
      q.options.forEach((x,j)=>{
        const label=typeof x==="string"?x.trim():"",image=images?.[j]??null;
        const identity=JSON.stringify([label,image]);
        if(!textOrImage(x,image))throw Error("Вопрос "+(i+1)+": вариант должен содержать текст или изображение.");
        if(seen.has(identity)){
          if(key.has(j)||seen.get(identity))
            throw Error("Вопрос "+(i+1)+": в ключе есть одинаковые варианты. Уточни правильный ответ в редакторе.");
          return; // Exact duplicates marked incorrect add no answer choice.
        }
        seen.set(identity,key.has(j));
        const k=options.length;options.push({k,label,image});if(key.has(j))correct.push(k);
      });
      if(options.length<2)throw Error("Вопрос "+(i+1)+": нужны хотя бы два разных варианта.");
      if(q.image!=null&&!safeDiagram(q.image))throw Error("Некорректное изображение в вопросе "+(i+1)+".");
      return {id:i,q:q.question.trim(),image:q.image??null,options,correct,explanation:q.explanation??"",...questionBlockData(q.block),...safeQuestionMarkupData(q)};
    })};
  }
  const lines=txt.split(/\r?\n/).map((s,i)=>[s,i+1]).filter(x=>x[0].trim());
  if(lines.length>1200)throw Error("На один набор можно загрузить до 1200 карточек.");
  const pairs=lines.map(([s,i])=>{const sep=s.includes("\t")?"\t":";";const n=s.indexOf(sep);const a=s.slice(0,n).trim(),b=s.slice(n+1).trim();if(n<1||!safeText(a)||!safeText(b))throw Error("Строка "+i+": нужен термин и определение, разделённые табуляцией или точкой с запятой.");return [a,b]});
  return {type:"pairs",items:pairs};
}
function questions(data,reverse){
  if(data.type==="quiz")return data.items;
  const answers=unique(data.items.map(p=>p[reverse?0:1]));
  const byQ=new Map();
  for(const p of data.items){const a=p[reverse?1:0], b=p[reverse?0:1];if(!byQ.has(a))byQ.set(a,new Set());byQ.get(a).add(b)}
  if(answers.length<2)throw Error("Нужны хотя бы два разных ответа. Для своего теста с вариантами загрузи JSON.");
  return [...byQ].map(([q,valid],id)=>{
    const correct=[...valid]; if(correct.length>11)throw Error("Слишком много разных определений для одной карточки: "+q.slice(0,80));
    const pool=shuffled(answers.filter(x=>!valid.has(x))).slice(0,Math.max(1,4-correct.length));
    if(!pool.length)throw Error("Все ответы относятся к одной карточке: добавь карточки с другими определениями.");
    const options=shuffled([...correct,...pool]).map((label,k)=>({k,label}));
    return {id,q,options,correct:options.filter(x=>valid.has(x.label)).map(x=>x.k),explanation:""};
  });
}
function home(){
  stage="home";
  root.innerHTML=`<section class="intro"><span class="badge">УЧИСЬ В СВОЁМ ТЕМПЕ</span><h1>TestBind</h1><p class="muted">Загрузи карточки, пройди тренировку или экзамен и повтори вопросы, в которых ошибся.</p></section>
  <nav class="work-nav" aria-label="Разделы тренажёра"><button data-workspace="work-import">1 · Импорт</button><button data-workspace="work-setup">2 · Тест</button><button data-workspace="storage-work">3 · Мои тесты</button></nav><div class="grid"><section class="panel workspace-panel" id="work-import" tabindex="-1"><h2><span class="step">1</span>Материал</h2><label for="import"><small>Вставь конспект или выбери файл: Word (.docx), RTF, TXT, CSV, TSV, Markdown, JSON и HTML-тесты. Фото и скриншоты можно распознать отдельно.</small></label>
  <textarea id="import" placeholder="Конспект, карточки или JSON"></textarea><div class="actions"><button id="filePick">Добавить файлы</button><input id="file" type="file" multiple accept=".docx,.doc,.odt,.ods,.pptx,.fb2,.log,.text,.rtf,.txt,.rxt,.tsv,.csv,.md,.markdown,.json,.mtf,.html,.htm,.pdf,image/png,image/jpeg,image/webp,image/bmp,image/gif" hidden><button id="demo">Пример</button><button id="load-current">Открыть готовый тест</button><button id="imgPick">Картинка → текст</button><input id="photo" type="file" accept="image/png,image/jpeg,image/webp,image/bmp,image/gif" hidden></div><div class="actions rule primary-actions"><label for="count">Вопросов в черновике:</label><input type="number" id="count" inputmode="numeric" min="1" max="120" step="1" value="10"><button id="fromText" class="primary">Сделать тест из текста</button><button id="fromTickets">Разобрать билеты</button><button id="showGuide">Инструкция для ИИ</button></div><p id="ocrStatus" role="status"></p><section id="source-tray" class="source-tray" hidden aria-labelledby="source-title"><div class="source-heading"><h3 id="source-title">Загруженные файлы</h3><span id="source-count" class="badge"></span></div><div id="source-files"></div></section><details id="draft-panel" class="guidebox" hidden><summary id="draft-caption">Готовый черновик</summary><label class="sr" for="draft-content">JSON черновика</label><textarea id="draft-content" spellcheck="false"></textarea><div class="actions"><button id="draft-clear">Снять черновик</button></div></details><div id="guideBox" class="guidebox" hidden><label for="guide">Запрос для выбранной тобой нейросети. Ничего никуда не отправляется автоматически.</label><div class="actions"><label for="guide-format">Формат файла от ИИ</label><select id="guide-format"><option value="html">HTML</option><option value="json">JSON</option></select></div><textarea id="guide"></textarea><button id="copyGuide">Скопировать запрос</button><small id="guideNote" role="status"></small></div><p class="error" id="err" role="alert"></p><p class="status" id="deckStatus" role="status"></p></section>
  <section class="panel workspace-panel" id="work-setup" tabindex="-1"><h2><span class="step">2</span>Параметры теста</h2><label class="pick"><input name="mode" value="train" type="radio"> <span><strong>Тренировка</strong><br><small>Проверка после каждого вопроса.</small></span></label><label class="pick"><input name="mode" value="exam" type="radio"> <span><strong>Экзамен</strong><br><small>Ответы видны после завершения.</small></span></label>
  <div class="rule"><input type="checkbox" id="shuffleQ" hidden><label class="pick"><input type="checkbox" id="shuffleA"> Перемешать ответы</label><label class="pick"><input type="checkbox" id="reverse"> Спрашивать определение, отвечать термином</label></div>
  <label class="pick" id="ticket-scope" hidden>Билет <select id="ticket-choice"><option value="">Все билеты</option></select></label><p><small id="bank-size"></small></p><div class="actions"><button id="start" class="primary">Начать тест</button></div></section></div><section class="panel test-library workspace-panel" id="storage-work" tabindex="-1" aria-labelledby="saved-label"><h2 id="saved-label"><span class="step">3</span>Мои тесты</h2><p class="muted">Сохрани готовый тест на этом устройстве. После закрытия приложения он останется здесь.</p><div class="actions"><label class="sr" for="saved-name">Название теста</label><input id="saved-name" maxlength="80" placeholder="Название теста"><button id="saved-save">Сохранить текущий тест</button></div><p id="saved-status" role="status"></p><div id="saved-list"></div></section>`;
  $("#import").value=lastText; $("#import").addEventListener("input",()=>{$("#deckStatus").textContent="";$("#err").textContent=""});
  (root.querySelector('[name=mode][value='+prefs.mode+']')??root.querySelector('[name=mode][value=train]')).checked=true;
  root.querySelectorAll("[name=mode]").forEach(el=>el.onchange=()=>{prefs.mode=el.value;save("prefs",prefs)});
  for(const k of ["shuffleQ","shuffleA"]){$("#"+k).checked=prefs[k];$("#"+k).onchange=e=>{prefs[k]=e.target.checked;save("prefs",prefs)}}
  $("#reverse").checked=dir;$("#reverse").onchange=e=>dir=e.target.checked;
  $("#filePick").onclick=()=>$("#file").click();
  $("#file").onchange=async e=>{const files=Array.from(e.target.files);e.target.value="";await addSources(files)};
  $("#demo").onclick=()=>{$("#import").value=demo;load(false)};
  $("#start").onclick=()=>load(true);bindNewInputs();bindSavedTests();bindMobileLayout();bindSourceTray();arrangeWorkspace();installV9();installHtmlShelf();drawSavedTests();
}
function load(launch){
  try{
    lastText=$("#import").value;deck=preparedBank();setTicketSelect();showBankSize();
    if($("#import-output"))$("#import-output").hidden=false;
    $("#err").textContent="";$("#deckStatus").textContent="В наборе "+deck.length+" вопросов.";
    if(launch){
      const t=$("#ticket-choice").value;
      const available=t?deck.filter(q=>q.section===t):deck;
      runDeckWithBlockPicker(available,$("#start"),{
        begin:part=>start(part,prefs.mode,{preserveOrder:true,grading:workGrading}),
        onError:e=>$("#err").textContent=e.message
      });
    }
  }catch(e){$("#err").textContent=e.message;$("#deckStatus").textContent=""}
}
function start(list,mode,{preserveOrder=false,grading=null,partialCredit=prefs.partialCredit!==false}={}){
  const order=(!preserveOrder&&prefs.shuffleQ?shuffled(list):list).map(q=>({...q,options:prefs.shuffleA?shuffled(q.options):q.options}));
  for(const q of order){if(q.type==="order")q.orderSeed=shuffled(q.steps.map((_,i)=>i));if(q.type==="match")q.matchOrder=shuffled(q.right.map((_,i)=>i));}
  session={order,preserveOrder,partialCredit,grading:cleanImportedGrading(grading),mode:order[0]?.oral?"oral":mode,idx:0,sel:new Map(),locked:new Set(),oralMarks:new Map(),oralRevealed:new Set(),start:Date.now(),ended:0};stage="test";showReview=false;if(order[0]?.oral)oralTest();else test();
}
function grade(q,selected){
  if(!selected?.size)return "blank";
  if(q.type){const result=gradeSpecial(q,selected);return session?.partialCredit===false&&result==="partial"?"bad":result;}
  if(q.free){const v=normalizeFree([...selected][0]);return q.accepted.some(x=>normalizeFree(x)===v)?"good":"bad";}
  const right=Array.from(selected).filter(a=>q.correct.includes(a)).length;
  if(right===q.correct.length&&right===selected.size)return "good";
  if(session?.partialCredit!==false&&right>0&&q.correct.length>1)return "partial";
  return "bad";
}
function test(){
  const s=session, q=s.order[s.idx], sel=s.sel.get(q.id)??new Set(), checked=s.mode==="train"&&s.locked.has(q.id), result=grade(q,sel), total=s.order.length;
  const freeValue=q.free?([...sel][0]??""):"";
  const vis=i=>{const z=s.order[i];return s.mode==="train"&&s.locked.has(z.id)?grade(z,s.sel.get(z.id)):s.sel.get(z.id)?.size?"answered":"blank"};
  root.innerHTML=`<div class="grid"><section class="panel"><div class="badge">${s.mode==="train"?"Тренировка":"Экзамен"} · вопрос ${s.idx+1} из ${total}</div>${q.block?'<div><small class="block-question-tag">'+esc(q.block)+'</small></div>':""}<div class="fill" aria-hidden="true"><span style="width:${100*(s.idx+1)/total}%"></span></div><div id="question" tabindex="-1" role="heading" aria-level="1" class="question"></div>${q.image&&q.type!=="point"?'<img class="quiz-diagram" src="'+esc(q.image)+'" alt="Иллюстрация к вопросу">':""}<p class="muted">${q.type==="point"?"Нажми на нужную область изображения.":q.type==="order"?"Расставь пункты в правильном порядке.":q.type==="match"?"Подбери пару к каждому пункту.":q.free?"Введи короткий ответ. Регистр и лишние пробелы не важны.":q.correct.length>1?"Выбери все правильные варианты.":"Выбери один вариант."}</p><fieldset class="answer-fieldset"><legend class="sr">Варианты ответа</legend><div class="options">${q.type?'<div id="structured-response" class="structured-response"></div>':q.free?('<label class="sr" for="free-input">Ответ</label><input id="free-input" type="text" maxlength="4000" value="'+esc(freeValue)+'" '+(checked?"disabled":"")+'>'+(checked?'<small>Ожидалось: '+esc(q.accepted.join("; "))+'</small>'+quizImageHTML(q.answerImage,'Иллюстрация к верному ответу','quiz-answer-image'):"")):q.options.map(x=>{
    const f=checked?(q.correct.includes(x.k)?"good":sel.has(x.k)?"bad":""):sel.has(x.k)?"chosen":"";
    const hint=f==="good"?(sel.has(x.k)?"✓ Верный ответ":"✓ Верный · не выбран"):f==="bad"?"× Твой ответ неверный":"";
    return '<label class="opt '+f+'"><input name="answer" '+(q.correct.length>1?'type="checkbox"':'type="radio"')+' value="'+x.k+'" '+(sel.has(x.k)?"checked":"")+' '+(checked?"disabled":"")+'><span class="quiz-option-body">'+esc(optionCaption(x))+(hint?' <small class="answer-grade-tag">'+hint+'</small>':'') +quizImageHTML(x.image,x.label?'Иллюстрация к варианту '+(x.k+1):'','quiz-option-image')+'</span></label>';
  }).join("")}</div></fieldset><div class="status" id="feedback" aria-live="polite" data-grade="${checked?result:""}">${checked?labels[result]+(q.explanation?" · "+esc(q.explanation):""):""}</div><div class="actions"><button id="prev" ${s.idx===0?"disabled":""}>Назад</button>${s.mode==="train"&&!checked?'<button id="check" class="primary" '+(!sel.size?"disabled":"")+'>Проверить</button>':""}<button id="next" ${s.idx+1===total?"disabled":""}>Дальше</button><button id="finish" ${s.idx+1===total?'class="primary"':""}>Завершить</button></div></section>
  <aside class="panel"><h2>Навигация</h2><small id="marked">${s.sel.size} из ${total} с ответом</small><div class="nav">${s.order.map((_,i)=>'<button data-idx="'+i+'" aria-label="Вопрос '+(i+1)+', '+labels[vis(i)]+'" aria-current="'+(i===s.idx)+'" class="nav-'+vis(i)+'">'+(i+1)+'</button>').join("")}</div><button id="backHome">К импорту</button></aside></div>`;
  drawQuestionLayout($("#question"),q);
  if(checked&&$("#free-input"))$("#free-input").dataset.grade=result;
  animateQuestion(s);
  function move(i){s.idx=i;test();$("#question").focus()}
  root.querySelectorAll("[data-idx]").forEach(el=>el.onclick=()=>move(Number(el.dataset.idx)));
  root.querySelectorAll("[name=answer]").forEach(el=>el.onchange=()=>{
    const set=new Set([...root.querySelectorAll("[name=answer]:checked")].map(x=>Number(x.value)));
    if(set.size)s.sel.set(q.id,set);else s.sel.delete(q.id);
    root.querySelectorAll("[name=answer]").forEach(input=>input.closest("label").classList.toggle("chosen",input.checked));
    if($("#check"))$("#check").disabled=!set.size;
    $("#marked").textContent=s.sel.size+" из "+total+" с ответом";
    const n=root.querySelector("[data-idx='"+s.idx+"']");n.className="nav-"+vis(s.idx);n.setAttribute("aria-label","Вопрос "+(s.idx+1)+", "+labels[vis(s.idx)]);
  });
  if(q.type)drawStructured(q,sel,checked,set=>{
    if(set.size)s.sel.set(q.id,set);else s.sel.delete(q.id);
    if($("#check"))$("#check").disabled=!set.size;
    $("#marked").textContent=s.sel.size+" из "+total+" с ответом";
  });
  if($("#free-input"))$("#free-input").oninput=e=>{
    const value=e.target.value;
    if(value.trim())s.sel.set(q.id,new Set([value]));else s.sel.delete(q.id);
    if($("#check"))$("#check").disabled=!value.trim();
    $("#marked").textContent=s.sel.size+" из "+total+" с ответом";
  };
  if($("#check"))$("#check").onclick=()=>{s.locked.add(q.id);test();$("#feedback").setAttribute("tabindex","-1");$("#feedback").focus()};
  $("#prev").onclick=()=>move(s.idx-1);$("#next").onclick=()=>move(s.idx+1);
  $("#finish").onclick=async()=>{
    const left=total-s.sel.size;
    if(left&&!await themedConfirm("Осталось без ответа: "+left+".",{title:"Завершить попытку?",confirmLabel:"Завершить"}))return;
    if(session!==s)return;
    s.earlyGrade=left>0;s.ended=Date.now();resultPage();softEnter(root.firstElementChild);
  };
  $("#backHome").onclick=async()=>{if(!s.sel.size||await themedConfirm("Ответы в этой попытке не сохранятся.",{title:"Выйти из теста?",confirmLabel:"Выйти"}))if(session===s)home()};
}
function finishToLibrary(){
  session=null;showReview=false;lastMistakes=[];
  home();pane("library");$("#tab-library").focus();
}
function resultPage(){
  stage="results";const s=session, counts={good:0,partial:0,bad:0,blank:0};
  const all=s.order.map(q=>{const sel=s.sel.get(q.id),g=grade(q,sel);counts[g]++;return {q,sel,g}});
  lastMistakes=all.filter(x=>x.g!=="good").map(x=>x.q);
  const percent=Math.round(100*counts.good/s.order.length), secs=Math.floor((s.ended-s.start)/1000);
  root.innerHTML=`<div class="panel"><span class="badge">Попытка завершена</span><h1 class="question">Результат</h1><div class="huge">${percent}%</div><p class="muted">${counts.good} из ${s.order.length} полностью верно · ${Math.floor(secs/60)} мин ${secs%60} с</p><section id="imported-result-grade" class="imported-test-grade" hidden></section><div class="stats">${Object.entries(counts).filter(([k])=>s.partialCredit!==false||k!=="partial").map(([k,v])=>'<div class="stat" data-grade="'+k+'"><b>'+v+'</b>'+labels[k]+'</div>').join("")}</div>
    <div class="actions"><button id="retry" class="primary" ${lastMistakes.length?"":"disabled"}>Повторить ошибки (${lastMistakes.length})</button><button id="review">${showReview?"Свернуть разбор":"Разобрать ответы"}</button><button id="again">Пройти заново</button><button id="home" class="primary">Окончить тест</button></div>${showReview?'<ol class="list rule review-list">'+all.map(({q,sel,g})=>'<li data-grade="'+g+'"><strong>'+esc(q.q)+'</strong><br><span class="review-grade">'+labels[g]+'</span> · Твой ответ: '+esc(describeAnswer(q,sel)||"—")+'<br><span class="review-key">Верный ответ: '+esc(describeAnswer(q,sel,true))+'</span>'+(q.explanation?"<br>"+esc(q.explanation):"")+'</li>').join("")+'</ol>':""}</div>`;
  drawTestGrade($("#imported-result-grade"),s.grading,counts.good,s.earlyGrade?s.sel.size:s.order.length,s.earlyGrade);
  appendReviewDiagrams(all);
  $("#retry").onclick=()=>start(lastMistakes,"train",{preserveOrder:s.preserveOrder,partialCredit:s.partialCredit});$("#review").onclick=()=>{showReview=!showReview;resultPage();$("#review").focus()};
  $("#again").onclick=()=>start(s.order,s.mode,{preserveOrder:s.preserveOrder,grading:s.grading,partialCredit:s.partialCredit});$("#home").onclick=finishToLibrary;
}

const EXT=globalThis.browser??globalThis.chrome;
function simpleTextToQuiz(text,n){
  if(text.length>1500000)throw Error("Слишком много текста для одного набора.");
  const explicit=[];
  let pending=null, saw=false;
  const flush=()=>{
    if(!pending)return;
    if(pending.options.length<2||!pending.correct.length)throw Error("У каждого блока нужны хотя бы два варианта и хотя бы один вариант с +.");
    explicit.push(pending);
  };
  for(const raw of text.split(/\r?\n/)){
    const s=raw.trim();
    if(/^\?\s+/.test(s)){saw=true;flush();pending={question:s.slice(1).trim(),options:[],correct:[]};}
    else if(pending&&/^[+-]\s+/.test(s)){
      if(s[0]==="+")pending.correct.push(pending.options.length);
      pending.options.push(s.slice(1).trim());
    }else if(pending&&/^!\s+/.test(s))pending.explanation=s.slice(1).trim();
  }
  flush();
  if(saw)return explicit.slice(0,n);
  const mix=text.replace(/\r/g,"").split(/\n\s*\n|(?<=[.!?])\s+(?=[А-ЯЁA-Z0-9])|\n/g)
    .map(s=>s.trim().replace(/\s+/g," ")).filter(s=>s.length>=28&&s.length<=540);
  const words=s=>Array.from(s.matchAll(/[\p{L}][\p{L}\p{M}-]{4,}/gu)).map(m=>({w:m[0],i:m.index}));
  const stop=new Set("который которые которая также только очень между через кроме после перед можно нужно должно используется является находятся состоит именно любого своего одной одном этого этими several these those where while being during which called because".split(" "));
  const norm=w=>w.toLocaleLowerCase("ru");
  const usable=w=>!stop.has(norm(w))&&!/^(это|так)/iu.test(w);
  const lex=unique(mix.flatMap(s=>words(s).map(m=>norm(m.w))).filter(usable));
  if(lex.length<4||mix.length===0)throw Error("Для пропусков нужно больше связного текста: хотя бы одно полное предложение и 4 разных содержательных слова. Можно использовать формат ? / + / − или инструкцию для ИИ.");
  const result=[];
  for(const line of mix){
    const candidates=words(line).filter(m=>m.i>0&&usable(m.w)).sort((a,b)=>b.w.length-a.w.length);
    for(const m of candidates){
      const key=norm(m.w), present=new Set(words(line).map(x=>norm(x.w))), same=w=>/^\p{Script=Cyrillic}/u.test(w)===/^\p{Script=Cyrillic}/u.test(key);
      let options=lex.filter(w=>same(w)&&!present.has(w)&&!w.startsWith(key.slice(0,4))&&Math.abs(w.length-key.length)<=5);
      if(options.length<2)options=lex.filter(w=>same(w)&&w!==key&&!w.startsWith(key.slice(0,4)));
      if(options.length<2)continue;
      const choices=shuffled([key,...shuffled(options).slice(0,3)]);
      const q="Вставь пропущенное слово: "+line.slice(0,m.i)+"_____ "+line.slice(m.i+m.w.length).trimStart();
      if(!result.some(x=>x.question===q))result.push({question:q,options:choices,correct:[choices.indexOf(key)],explanation:"В исходном тексте: "+line});
      break;
    }
    if(result.length>=n)break;
  }
  if(!result.length)throw Error("Не получилось подобрать варианты. Добавь материал или используй формат ? / + / −.");
  return result;
}
async function extractImage(file){
  if(!file||!/^image\/(jpeg|png|webp|bmp|gif)$/i.test(file.type))throw Error("Выбери изображение PNG, JPEG, WebP, BMP или GIF.");
  if(file.size>15*1024*1024)throw Error("Изображение больше 15 МБ.");
  const src=await createImageBitmap(file);
  const scale=Math.min(1,2500/Math.max(src.width,src.height)), c=document.createElement("canvas");
  c.width=Math.max(1,Math.floor(src.width*scale));c.height=Math.max(1,Math.floor(src.height*scale));
  const ctx=c.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(src,0,0,c.width,c.height);src.close();
  let worker;
  try{
    const base=location.href.startsWith("file:")?new URL(".",location.href).href:EXT?.runtime?.getURL("")??new URL(".",location.href).href;
    let rejectWorker;
    const failed=new Promise((_,reject)=>{rejectWorker=reject});
    failed.catch(()=>{});
    worker=await Promise.race([Tesseract.createWorker(["rus","eng"],1,{workerPath:base+"vendor/worker.min.js",corePath:base+"vendor/tesseract-core-lstm.wasm.js",langPath:base+"vendor/lang",gzip:false,workerBlobURL:false,cacheMethod:"none",errorHandler:msg=>rejectWorker(new Error(String(msg))),logger:m=>{const st=$("#ocrStatus");if(st)st.textContent="Распознаю текст… "+Math.round(100*(m.progress||0))+"%";}}),failed]);
    const o=await Promise.race([worker.recognize(c),failed]);
    const txt=o.data.text.trim();
    if(!txt)throw Error("Текст не найден. Попробуй чёткое фото или обрежь лишнее.");
    return txt;
  }finally{if(worker)await worker.terminate();}
}
function bindNewInputs(){
  $("#imgPick").onclick=()=>$("#photo").click();
  const handle=file=>{if(file)addSources([file]);};
  $("#photo").onchange=e=>{const f=e.target.files[0];e.target.value="";handle(f)};
  $("#import").addEventListener("paste",e=>{const f=[...(e.clipboardData?.files??[])].find(x=>x.type.startsWith("image/"));if(f){e.preventDefault();handle(f)}});
  $("#fromText").onclick=()=>{
    try{
      const raw=notesFromTray();
      if(!raw)throw Error("Добавь текст или картинку.");
      if(chosenFiles().length){refreshFileReview(true);return;}
      const labeled=labeledQuestions(raw);
      if(labeled.length){autoDetectAfterLoad();return;}
      if(raw.startsWith("[")||raw.startsWith("{")){load(false);return}
      const draft=simpleTextToQuiz(raw,generationCount());
      setWorkDraft(JSON.stringify(draft,null,2));
      load(false);
      $("#ocrStatus").textContent="Черновик в формате JSON. Проверь ответ и варианты перед стартом.";
    }catch(e){$("#err").textContent=e.message}
  };

}
function parseCardPairs(input, field, row){
  const s=String(input).replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n").trim();
  if(s.length>1500000)throw Error("Слишком большой набор: максимум 1,5 млн символов.");
  if(!s)throw Error("Вставь карточки или загрузи текстовый файл.");
  if(/^https?:\/\/[^\s]+$/i.test(s))throw Error("Это ссылка, а не карточки. Вставь текст карточек.");
  if(!field||!row||field===row)throw Error("Разделители карточек и полей должны отличаться.");
  let cells=[], current="", quoted=false, raw=[];
  for(let i=0;i<s.length;){
    if(s[i]==='"'&&(quoted||current.length===0)){
      if(quoted && s[i+1]==='"'){current+='"';i+=2;continue}
      if(quoted && i+1<s.length && !s.startsWith(field,i+1) && !s.startsWith(row,i+1)){current+='"';i++;continue}
      quoted=!quoted;i++;continue;
    }
    if(!quoted&&s.startsWith(row,i)){
      cells.push(current.trim());raw.push(cells);cells=[];current="";i+=row.length;
      continue;
    }
    if(!quoted&&cells.length===0&&s.startsWith(field,i)){
      cells.push(current.trim());current="";i+=field.length;
      continue;
    }
    current+=s[i++];
  }
  if(quoted)throw Error("В экспорте есть незакрытая кавычка. Проверь разделители и текст.");
  cells.push(current.trim());raw.push(cells);
  raw=raw.filter(a=>a.some(Boolean));
  if(!raw.length||raw.length>1200)throw Error("Поддерживается до 1200 карточек за раз.");
  const bad=raw.findIndex(a=>a.length!==2||!a.every(safeText));
  if(bad>=0)throw Error("Карточка №"+(bad+1)+": не нашла пару из термина и определения. Проверь выбранные разделители.");
  const seen=new Set();
  return raw.filter(a=>{const k=JSON.stringify(a);if(seen.has(k))return false;seen.add(k);return true});
}
globalThis.receiveAndroidShare=async(txt)=>{
  if(stage==="test"&&!await themedConfirm("Текущая попытка не сохранится.",{title:"Открыть переданный текст?",confirmLabel:"Открыть"}))return;
  if(!$("#import"))home();
  if(!txt)return;
  pane("import");
  $("#import").value=txt;lastText=txt;
  syncTextEditor();
  if(/^https:\/\/\S+$/i.test(txt.trim())){$("#html-url").value=txt.trim();$("#import").value="";syncTextEditor();$("#url-details").open=true;syncOriginalLink();return;}
  $("#ocrStatus").textContent="Текст из «Поделиться» получен.";
  refreshFileReview(true);
};


home();
initThemedChoices();
