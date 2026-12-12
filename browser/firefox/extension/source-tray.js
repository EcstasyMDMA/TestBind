"use strict";

const SOURCES_MAX=12,SOURCES_BYTES_MAX=24*1024*1024,SOURCES_CHARS_MAX=1500000;
let sourceFiles=[], sourceSequence=0, sourceBusy=false, workDraft="",workGrading=null,workCredits=[],workCreator="",workCreatorDetails=null;
const chosenFiles=()=>sourceFiles.filter(x=>x.on&&!x.error);
function sourceSize(x){return x>=1048576?(x/1048576).toFixed(1)+" МБ":Math.max(1,Math.round(x/1024))+" КБ"}
function formatFile(f){return f.name.split(".").pop().toUpperCase()}
function drawSources(){
  const tray=$("#source-tray");if(!tray)return;
  tray.hidden=!sourceFiles.length;
  $("#source-title").textContent="Загруженное";
  $("#source-count").textContent=sourceFiles.length+" "+(sourceFiles.length===1?"источник":"источников");
  const list=$("#source-files"), secondary=$("#import-secondary");list.replaceChildren();secondary?.replaceChildren();
  for(const entry of sourceFiles){
  const row=document.createElement("article");row.className="source-row";row.dataset.sourceId=entry.id;
    const lower=sourceFiles.length===1&&entry.trainer&&secondary?secondary:row;
    const core=document.createElement("label");core.className="source-label";
    const on=document.createElement("input");on.type="checkbox";on.checked=entry.on;on.disabled=Boolean(entry.error||(entry.pdf&&!entry.text)||(entry.pick===-1&&!entry.customSelection));
    on.setAttribute("aria-label","Использовать "+entry.name);
    on.onchange=()=>{entry.on=on.checked;drawSources();noteSourceChange();refreshFileReview()};
    const head=document.createElement("span");head.className="source-title";
    const title=document.createElement("strong");title.textContent=entry.name;
    const sub=document.createElement("small");sub.textContent=entry.ext.toUpperCase()+" · "+sourceSize(entry.size)+" · "+(entry.error?"не импортирован":entry.kind==="quiz"?"тест":entry.kind==="pairs"?"карточки":"материал");
    if(sourceFiles.length===1)on.hidden=true;
    head.append(title,sub);core.append(on,head);
    const remove=document.createElement("button");remove.textContent="×";remove.setAttribute("aria-label","Убрать "+entry.name);remove.className="source-remove";
    remove.onclick=()=>{stopPdfOcr(entry);sourceFiles=sourceFiles.filter(z=>z.id!==entry.id);drawSources();noteSourceChange();refreshFileReview()};
    row.append(core,remove);
    if(entry.error){
      const msg=document.createElement("small");msg.className="error";msg.textContent=entry.error;row.append(msg);
    }else{
      if(entry.pdf)row.append(drawPdfOcr(entry));
      if(entry.note){const n=document.createElement("small");n.className="source-extra";n.textContent=entry.note;row.append(n);}
      if(entry.trainer){
        const {groups}=entry.trainer;
        if(entry.trainer.hierarchy)row.append(nativeBankFolderAction(entry));
        const label=document.createElement("label");label.className="source-extra source-select-v10";
        label.textContent=entry.pick===-1&&!entry.customSelection?"Выбери раздел, чтобы открыть тест":"Что открыть";
        const dropdown=document.createElement("select");dropdown.setAttribute("aria-label","Раздел: "+entry.name);
        dropdown.add(new Option("Выбрать раздел…","-1"));
        for(const [i,g] of groups.entries())dropdown.add(new Option(g.name+" · "+g.rows.length,i));
        if(entry.customSelection)dropdown.add(new Option(entry.customSelection.name+" · "+entry.customSelection.count,"custom"));
        dropdown.value=entry.customSelection?"custom":String(entry.pick);
        dropdown.onchange=()=>{
          if(dropdown.value==="custom")return;
          entry.customSelection=null;entry.pick=Number(dropdown.value);entry.on=entry.pick>=0;
          entry.text=entry.on?JSON.stringify(groups[entry.pick].rows):"";
          entry.grading=entry.on?(groups[entry.pick].grading??entry.trainer.grading??entry.originalGrading):entry.originalGrading;
          if(entry.on&&(!$("#saved-name").value||$("#saved-name").dataset.automatic===$("#saved-name").value)){
            $("#saved-name").value=(groups[entry.pick].name==="Все разделы"?entry.name:groups[entry.pick].name).slice(0,80);
            $("#saved-name").dataset.automatic=$("#saved-name").value;
          }
          drawSources();refreshFileReview(!groups[entry.pick]?.exam);
          if(activePane==="import")syncOneThemedSelect($("#source-files")?.querySelector('article[data-source-id="'+entry.id+'"] select'))?.focus({preventScroll:true});
        };
        label.append(dropdown);
        row.append(label);
        async function chooseBatch(rows,name){
          try{
            if(!rows.length)throw Error("В диапазоне не осталось поддерживаемых вопросов.");
            const json=JSON.stringify(rows);parse(json);
            if(workDraft&&workDraft!==lastAutoDraft&&!await themedConfirm("Заменить текущий черновик новой выборкой?",{title:"Заменить черновик?",confirmLabel:"Заменить"}))return;
            if(workDraft&&workDraft!==lastAutoDraft)setWorkDraft("");
            entry.customSelection={name,count:rows.length};
            entry.on=true;entry.text=json;
            $("#saved-name").value=name.slice(0,80);$("#saved-name").dataset.automatic=$("#saved-name").value;
            drawSources();refreshFileReview(true);
          }catch(e){$("#err").textContent=e.message+" Попробуй меньший диапазон.";}
        }
        const selected=entry.trainer.groups[entry.pick];
        if(selected?.exam){
          const b=document.createElement("button");
          b.className="source-extra";b.textContent="Собрать билет · "+selected.exam.count+" вопросов";
          b.onclick=()=>chooseBatch(selected.exam.groups.flatMap(g=>shuffled(g.rows).slice(0,g.pick)),selected.name+" · билет");
          lower.append(b);
        }
        const sample=selected?.sample;
        if(sample?.length){
          const b=document.createElement("button");b.className="source-extra";b.textContent="По одному из каждого подраздела";
          b.onclick=()=>chooseBatch(sample.map(r=>r[Math.floor(Math.random()*r.length)]),"Физиология · случайная выборка");
          lower.append(b);
        }
        if(entry.trainer.histo){
          const b=document.createElement("button");b.className="source-extra";b.textContent="По одному из каждого раздела";
          b.onclick=()=>chooseBatch(entry.trainer.histo.map(r=>r[Math.floor(Math.random()*r.length)]),"Гистология · случайная выборка");
          lower.append(b);
        }
        if(entry.trainer.final?.length){
          const form=document.createElement("form");form.className="source-extra final-tools";
          const modes=document.createElement("details");modes.className="source-extra source-final-v10";
          const caption=document.createElement("summary");caption.textContent="Итоговый тест · "+entry.trainer.final.length+" вопросов";
          const roll=document.createElement("button");roll.type="button";roll.textContent="45 случайных";
          roll.onclick=()=>chooseBatch(shuffled(entry.trainer.final.filter(Boolean)).slice(0,45),"Итоговый тест · 45 случайных");
          const input=document.createElement("input");input.setAttribute("aria-label","Диапазон номеров");input.placeholder="Например, 1–30";input.required=true;
          const go=document.createElement("button");go.textContent="По диапазону";
          form.onsubmit=e=>{
            e.preventDefault();const m=input.value.trim().match(/^(\d+)\s*[-–—]\s*(\d+)$/);
            if(!m||Number(m[1])<1||Number(m[1])>Number(m[2])||Number(m[2])>entry.trainer.final.length){$("#err").textContent="Введи диапазон от 1 до "+entry.trainer.final.length+".";return}
            chooseBatch(entry.trainer.final.slice(Number(m[1])-1,Number(m[2])).filter(Boolean),"Итоговый тест · "+m[1]+"–"+m[2]);
          };
          form.append(roll,input,go);modes.append(caption,form);lower.append(modes);
        }
      }
      if(!entry.text&&!entry.trainer){list.append(row);continue;}
      const detail=document.createElement("details");const cap=document.createElement("summary");
      cap.textContent=entry.trainer?"О банке вопросов":"Предпросмотр";
      detail.append(cap);
      if(entry.trainer){
        const {total,skipped}=entry.trainer;
        const info=document.createElement("small");info.textContent="Доступно: "+total+" · пропущено: "+skipped;
        detail.append(info);
        if(skipped){
          const warning=document.createElement("small");warning.className="source-warning-v10";
          warning.textContent="Часть данных не удалось прочитать. Эти задания не включены в тест.";
          detail.append(warning);
        }
      }
      if(entry.text){
        const preview=document.createElement("p");const t=entry.kind==="quiz"?JSON.parse(entry.text).slice(0,5).map((q,i)=>(i+1)+". "+q.question).join("\n"):entry.text;
        preview.textContent=t.length>480?t.slice(0,480)+"…":t;detail.append(preview);
      }
      lower.append(detail);
    }
    list.append(row);
  }
}
function noteSourceChange(){
  const n=chosenFiles().length;
  $("#ocrStatus").textContent=workDraft?
    (workDraft===lastAutoDraft?"":"После правки JSON старый тест сохранён до сброса черновика."):
    (n&&chosenFiles().every(x=>x.kind!=="quiz")?"Материал загружен. Если это конспект, открой «Конспекты и промпт для ИИ».":"");
}
async function addSources(list,{autoReview=true}={}){
  if(sourceBusy)return [];
  const added=[];sourceBusy=true;
  const btn=$("#filePick");btn.disabled=true;$("#imgPick").disabled=true;syncImportClear();$("#err").textContent="";
  $("#ocrStatus").textContent="Читаю файлы…";if($("#import-reset-notice"))$("#import-reset-notice").textContent="";
  let skipped=0;
  try{
    for(const f of list){
      const existing=sourceFiles.find(x=>(x.filename??x.name)===f.name&&x.size===f.size&&x.modified===f.lastModified);
      if(existing&&!existing.error)continue;
      if(existing?.error)sourceFiles=sourceFiles.filter(x=>x!==existing);
      if(sourceFiles.length>=SOURCES_MAX||sourceFiles.reduce((n,x)=>n+x.size,0)+f.size>SOURCES_BYTES_MAX){skipped++;continue;}
      const item={id:++sourceSequence,name:f.name,filename:f.name,size:f.size,modified:f.lastModified,ext:formatFile(f),kind:"text",text:"",on:true,error:null,meta:null};
      try{
        if(f.type.startsWith("image/")||/\.(?:png|jpe?g|webp|gif|bmp)$/i.test(f.name)){
          item.text=await extractImage(f);item.meta=null;item.kind="text";
        }else{
          const {text,ext,pdf}=await readStudyFile(f);item.ext=ext;item.text=text;item.meta=lastWordMeta;item.note=lastDocumentNote;
          if(pdf){item.pdf=pdf;item.on=Boolean(text);}
        }
        const text=item.text, ext=item.ext.toLowerCase();
        if(ext==="html"||ext==="htm"){
          item.grading=extractTestGrading(text);item.credits=extractHtmlCredits(text);
          const trainer=externalTrainer(text)??await biochemistryTrainer(text);
          if(trainer){
            item.trainer=trainer;item.kind="quiz";item.name=trainer.title;
            item.originalGrading=item.grading;
            item.grading=trainer.grading??item.grading;
            item.credits=cleanTestCredits([...item.credits,...(trainer.credits??[])]);
            if(trainer.hierarchy)item.hierarchyKey=await folderBankDigest(text);
            item.pick=trainer.preferAll?0:-1;item.on=trainer.preferAll;
            item.text=item.on?JSON.stringify(trainer.groups[0].rows):"";
          }else{
            try{item.text=importHTMLTest(text);item.kind="quiz";Object.assign(item,sourceCardMeta(parse(item.text),item.filename));}
            catch(e){
              const shown=plainHTML(text);
              if(!shown||shown.length>1500000||/<script\b/i.test(text)&&!labeledQuestions(shown).length)throw e;
              item.text=shown;
            }
          }
        }
        if(ext==="json"||ext==="mtf"){
          const parsed=parse(text);
          if(parsed.type!=="quiz")throw Error("JSON должен содержать вопросы.");
          item.grading=parsed.grading??null;item.credits=parsed.credits??[];
          item.text=JSON.stringify(parsed.items.map(serializeQuestion));
          Object.assign(item,sourceCardMeta(parsed,item.filename));
          item.kind="quiz";
        }
        if(ext==="tsv"||ext==="csv")item.kind="pairs";
      }catch(e){item.error=e.message;item.on=false}
      sourceFiles.push(item);added.push(item);
    }
    drawSources();noteSourceChange();refreshFileReview(autoReview&&added.some(x=>!x.error));
    if(skipped)$("#err").textContent=skipped+" не добавлено: лимит 12 файлов и 24 МБ суммарно.";
    return added;
  }finally{sourceBusy=false;syncImportClear();if($("#filePick"))$("#filePick").disabled=false;if($("#imgPick"))$("#imgPick").disabled=false;}
}
function pairDataForFile(s){
  const first=s.text.split("\n")[0];
  const delimiter=s.ext==="tsv"?"\t":first.includes(";")&&!first.includes(",")?";":",";
  return parseCardPairs(s.text,delimiter,"\n");
}
function mergeBankItems(banks){
  const items=banks.flat();
  if(!items.length)throw Error("Не нашла готовых вопросов. Добавь материал или загрузи тест.");
  if(items.length>1200)throw Error("В объединённом тесте больше 1200 вопросов. Сними отметки с части файлов.");
  if(items.some(q=>q.oral)&&items.some(q=>!q.oral))throw Error("Билеты и тесты с вариантами нужно запускать отдельно. Сними отметки с одного типа.");
  return items.map((q,id)=>({...q,id}));
}
function preparedBank(includeDraft=true){
  if(includeDraft&&workDraft.trim())return questions(parse(workDraft),dir);
  const own=$("#import").value.trim();
  const files=chosenFiles();
  const banks=[], pairs=[];
  if(own){const data=parse(own);if(data.type==="pairs")pairs.push(...data.items);else banks.push(questions(data,dir));}
  for(const f of files){
    try{
      if(f.kind==="quiz")banks.push(questions(parse(f.text),dir));
      else if(f.kind==="pairs")pairs.push(...pairDataForFile(f));
      else{
        const data=parse(f.text);
        if(data.type==="pairs")pairs.push(...data.items);else banks.push(questions(data,dir));
      }
    }catch{throw Error("«"+f.name+"» не готовый тест. Для конспекта нажми «Сделать тест из текста» или «Разобрать билеты», либо сними отметку с файла. Для CSV/TSV проверь разделители.")}
  }
  if(pairs.length)banks.push(questions({type:"pairs",items:pairs},dir));
  return mergeBankItems(banks);
}
function notesFromTray(withLabels=false){
  const own=$("#import").value.trim();
  const files=chosenFiles().filter(x=>x.kind!=="quiz");
  const segments=[...(own?[{name:"Текст из поля",text:own}]:[]),...files];
  const text=segments.map(x=>withLabels?"=== "+x.name+" ===\n"+x.text:x.text).join("\n\n");
  if(text.length>SOURCES_CHARS_MAX)throw Error("Суммарный текст слишком длинный. Сними отметки с части файлов.");
  return text;
}
function setWorkDraft(json,caption="Готовый черновик",grading=null,credits=[],creator="",creatorDetails=null){
  workDraft=json;workGrading=cleanImportedGrading(grading);workCredits=cleanTestCredits(credits);workCreator=creditText(creator,100);workCreatorDetails=cleanCreatorDetails(creatorDetails);
  const group=$("#draft-panel");
  if(!group)return;
  group.hidden=!json;
  if($("#import-output"))$("#import-output").hidden=!json;
  if($("#import-advanced"))$("#import-advanced").hidden=!json;
  $("#draft-content").value=json;
  $("#draft-caption").textContent=caption;
  if(!json)group.open=false;
}
function bindSourceTray(){
  drawSources();
  setWorkDraft(workDraft,"Готовый черновик",workGrading,workCredits,workCreator,workCreatorDetails);
  $("#draft-content").oninput=e=>{workDraft=e.target.value;$("#deckStatus").textContent="Черновик изменён; при запуске формат проверится."};
  $("#draft-clear").onclick=()=>{setWorkDraft("");$("#deckStatus").textContent="Черновик сброшен. Материалы и файлы на месте.";noteSourceChange()};
  $("#load-current").onclick=()=>{setWorkDraft("");load(false)};
}
function combinedTickets(){
  const own=$("#import").value.trim();
  const files=chosenFiles().filter(x=>x.kind!=="quiz");
  const list=[...(own?[{name:"Текст из поля",text:own,meta:lastWordMeta}]:[]),...files];
  if(list.reduce((n,x)=>n+x.text.length,0)>SOURCES_CHARS_MAX)throw Error("Суммарный текст слишком длинный. Сними отметки с части файлов.");
  let cards=[],groups=0,uncertain=[];
  for(const s of list){
    try{
      const hints=s.meta?.text===s.text?s.meta.headings:new Set();
      const f=findTickets(s.text,hints);groups+=f.groups;
      cards.push(...f.output.map(q=>list.length>1?{...q,section:s.name.slice(0,120)+" · "+q.section}:q));
      uncertain.push(...f.uncertain.map(q=>s.name+" · "+q));
    }catch{uncertain.push(s.name);}
  }
  if(!cards.length)throw Error("Не нашла билеты в выбранных материалах. Проверь заголовки и нумерацию вопросов.");
  if(cards.length>1200)throw Error("В объединённом тесте больше 1200 вопросов. Сними отметки с части файлов.");
  return {output:cards,groups,uncertain};
}

