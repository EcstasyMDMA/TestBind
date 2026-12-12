"use strict";

const PDF_OCR_LIMIT=8;
let activePdfOcr=null;
function ocrRange(raw,count){
  const words=raw.trim().split(/[,;]/);
  if(!raw.trim())throw Error("Укажи номера страниц, например 1–3, 5.");
  const output=new Set();
  for(const word of words){
    const part=word.trim().match(/^(\d+)\s*(?:[-–—−]\s*(\d+))?$/u);
    if(!part)throw Error("Введи номер или диапазон, например 1–3, 5.");
    const a=Number(part[1]), b=Number(part[2]??part[1]);
    if(a<1||b<a||b>count)throw Error("Номера страниц должны быть от 1 до "+count+".");
    for(let i=a;i<=b;i++){
      output.add(i);
      if(output.size>PDF_OCR_LIMIT)throw Error("За один раз можно распознать до "+PDF_OCR_LIMIT+" страниц.");
    }
  }
  return [...output].sort((a,b)=>a-b);
}
function rangeHint(nums){
  const parts=[];
  for(let i=0;i<nums.length;){
    const first=nums[i++];let last=first;
    while(nums[i]===last+1)last=nums[i++];
    parts.push(last===first?String(first):first+"–"+last);
  }
  return parts.join(", ");
}
function pdfOcrPanel(entry){return $("#source-files")?.querySelector('[data-source-id="'+entry.id+'"] .pdf-ocr-v104')}
function showPdfOcrState(entry){
  const panel=pdfOcrPanel(entry);
  if(!panel)return;
  const state=entry.pdf, running=activePdfOcr?.entry===entry;
  panel.querySelector("[data-pdf-status]").textContent=state.ocrStatus??"";
  panel.querySelector("[data-pdf-error]").textContent=state.ocrError??"";
  panel.querySelector("[data-pdf-run]").disabled=Boolean(activePdfOcr);
  panel.querySelector("[data-pdf-cancel]").hidden=!running;
  panel.querySelector("[data-pdf-reset]").hidden=!state.pages.some(p=>p.text&&p.useOcr);
  panel.querySelector("[data-pdf-reset]").disabled=Boolean(activePdfOcr);
  panel.querySelector("[data-pdf-range]").disabled=running;
  panel.querySelector("[data-pdf-swap]").disabled=running;
  const meter=panel.querySelector("progress");
  meter.hidden=!running;
  if(running&&Number.isFinite(state.ocrProgress))meter.value=state.ocrProgress;
  else if(running)meter.removeAttribute("value");
}
function syncPdfOcrPanels(){
  for(const entry of sourceFiles)if(entry.pdf)showPdfOcrState(entry);
}
function stopPdfOcr(entry){
  if(activePdfOcr?.entry===entry)activePdfOcr.ctrl.abort();
}
function drawPdfOcr(entry){
  const state=entry.pdf, pages=state.pages, unread=pages.flatMap((p,i)=>!p.text&&!p.ocr?[i+1]:[]);
  const initial=rangeHint(unread.slice(0,PDF_OCR_LIMIT));
  const box=document.createElement("details");box.className="source-extra pdf-ocr-v104";
  box.open=state.ocrOpen??!entry.text;
  const applyId="pdf-ocr-range-"+entry.id;
  box.innerHTML='<summary>Распознать страницы PDF</summary><form novalidate><small data-pdf-info></small>'+
    '<label class="pdf-ocr-range" for="'+applyId+'"><span>Номера страниц</span><input id="'+applyId+'" type="text" data-pdf-range autocomplete="off" placeholder="Например, 1–3, 5" maxlength="80"></label>'+
    '<label class="pdf-ocr-choice"><input data-pdf-swap type="checkbox"><span>Распознать и страницы с текстом. Исходный текст можно вернуть.</span></label>'+
    '<div class="pdf-ocr-buttons"><button class="primary" data-pdf-run>Распознать</button><button type="button" data-pdf-cancel hidden>Отменить</button><button type="button" data-pdf-reset hidden>Вернуть исходный текст</button></div>'+
    '<progress hidden max="1" aria-label="Ход распознавания"></progress><p role="status" data-pdf-status></p><p class="error" role="alert" data-pdf-error></p></form>';
  const recognized=pages.filter(page=>page.ocr).length;
  if(recognized)box.querySelector("summary").textContent="Ещё страницы PDF · распознано: "+recognized;
  const input=box.querySelector("[data-pdf-range]"), swap=box.querySelector("[data-pdf-swap]");
  input.value=state.ocrRange??initial;
  swap.checked=Boolean(state.ocrReplace);
  box.querySelector("[data-pdf-info]").textContent="Страниц: "+pages.length+
    (unread.length?" · без текста: "+unread.length:" · все страницы читаются")+". До "+PDF_OCR_LIMIT+" страниц за раз, без интернета.";
  box.ontoggle=()=>{state.ocrOpen=box.open};
  input.oninput=()=>{state.ocrRange=input.value;state.ocrError="";showPdfOcrState(entry)};
  swap.onchange=()=>{state.ocrReplace=swap.checked;state.ocrError="";showPdfOcrState(entry)};
  box.querySelector("[data-pdf-cancel]").onclick=()=>stopPdfOcr(entry);
  box.querySelector("[data-pdf-reset]").onclick=()=>{
    if(activePdfOcr)return;
    for(const page of pages)if(page.text)page.useOcr=false;
    state.ocrReplace=false;state.ocrStatus="Исходный текст возвращён. Распознанный текст сканов остался.";
    state.ocrError="";refreshPdfSource(entry);
  };
  box.querySelector("form").onsubmit=e=>{
    e.preventDefault();
    state.ocrRange=input.value;state.ocrReplace=swap.checked;
    state.ocrError="";
    try{
      if(activePdfOcr||sourceBusy)throw Error("Дождись завершения текущего импорта.");
      const selected=ocrRange(input.value,pages.length);
      const wanted=selected.filter(n=>!pages[n-1].text||swap.checked);
      if(!wanted.length)throw Error("У этих страниц уже есть текст. Чтобы распознать их заново, отметь галочку.");
      void runPdfOcr(entry,wanted,selected.length-wanted.length,swap.checked);
    }catch(error){state.ocrError=error.message;showPdfOcrState(entry)}
  };
  queueMicrotask(()=>showPdfOcrState(entry));
  return box;
}
function refreshPdfSource(entry,open=false){
  if(!sourceFiles.includes(entry))return;
  const hadText=Boolean(entry.text);
  entry.text=pdfPageText(entry.pdf.pages);
  if(!hadText&&entry.text)entry.on=true;
  if(!$("#source-tray"))return;
  drawSources();noteSourceChange();refreshFileReview(open);
}
function boundedOcr(promise,limit,ctrl){
  return new Promise((resolve,reject)=>{
    let settled=false,timer;
    const finish=(fn,value)=>{
      if(settled)return;
      settled=true;clearTimeout(timer);ctrl.signal.removeEventListener("abort",stop);
      fn(value);
    };
    const stop=()=>finish(reject,new DOMException("Остановлено","AbortError"));
    Promise.resolve(promise).then(value=>finish(resolve,value),error=>finish(reject,error));
    if(ctrl.signal.aborted){stop();return}
    timer=setTimeout(()=>finish(reject,Error("Страница распознаётся слишком долго. Попробуй меньше страниц.")),limit);
    ctrl.signal.addEventListener("abort",stop,{once:true});
  });
}
async function runPdfOcr(entry,wanted,skipped,replace){
  const state=entry.pdf, ctrl=new AbortController();
  const job={entry,ctrl};activePdfOcr=job;
  state.ocrOpen=true;state.ocrStatus="Открываю PDF и запускаю распознавание…";state.ocrProgress=NaN;
  syncPdfOcrPanels();
  let task,worker,renderer,processed=0,changed=false;
  let rejectWorker;
  const failure=new Promise((_,reject)=>{rejectWorker=reject});
  failure.catch(()=>{});
  const stop=()=>{
    renderer?.cancel();
    void worker?.terminate().catch(()=>{});
    void task?.destroy().catch(()=>{});
  };
  ctrl.signal.addEventListener("abort",stop,{once:true});
  try{
    const bytes=new Uint8Array(await boundedOcr(state.file.arrayBuffer(),45000,ctrl));
    task=await openLocalPdf(bytes);
    if(ctrl.signal.aborted)throw new DOMException("Остановлено","AbortError");
    const doc=await boundedOcr(task.promise,45000,ctrl);
    if(doc.numPages!==state.pages.length)throw Error("Число страниц PDF изменилось.");
    const base=globalThis.browser?.runtime?.getURL("")??globalThis.chrome?.runtime?.getURL("")??new URL(".",location.href).href;
    let activePage=0;
    const creating=Tesseract.createWorker(["rus","eng"],1,{
      workerPath:base+"vendor/worker.min.js",corePath:base+"vendor/tesseract-core-lstm.wasm.js",
      langPath:base+"vendor/lang",gzip:false,workerBlobURL:false,cacheMethod:"none",
      errorHandler:message=>rejectWorker(Error(String(message))),
      logger:m=>{
        if(ctrl.signal.aborted||activePdfOcr!==job||activePage===0||m.status!=="recognizing text")return;
        const percent=Math.max(0,Math.min(1,Number(m.progress)||0));
        state.ocrProgress=(processed+percent)/wanted.length;
        showPdfOcrState(entry);
      }
    });
    try{worker=await boundedOcr(Promise.race([creating,failure]),60000,ctrl)}
    catch(e){void creating.then(w=>w.terminate(),()=>{}).catch(()=>{});throw e}
    const blank=[];
    for(const number of wanted){
      activePage=number;
      state.ocrStatus="Страница "+number+" · "+(processed+1)+" из "+wanted.length;
      state.ocrProgress=processed/wanted.length;showPdfOcrState(entry);
      const page=await boundedOcr(doc.getPage(number),45000,ctrl), vp=page.getViewport({scale:1});
      if(!Number.isFinite(vp.width*vp.height)||vp.width<=0||vp.height<=0)throw Error("Неверный размер страницы "+number+".");
      const scale=Math.min(3,2400/Math.max(vp.width,vp.height),Math.sqrt(3300000/(vp.width*vp.height)));
      const viewport=page.getViewport({scale}), canvas=document.createElement("canvas");
      canvas.width=Math.max(1,Math.ceil(viewport.width));canvas.height=Math.max(1,Math.ceil(viewport.height));
      try{
        const context=canvas.getContext("2d",{alpha:false});if(!context)throw Error("Не удалось открыть изображение страницы.");
        renderer=page.render({canvasContext:context,viewport,background:"white"});
        try{await boundedOcr(renderer.promise,45000,ctrl)}catch(e){renderer.cancel();throw e}finally{renderer=null}
        const {data}=await boundedOcr(Promise.race([worker.recognize(canvas),failure]),80000,ctrl);
        const text=(data?.text??"").replace(/\0/g,"").trim();
        if(text){
          const original=state.pages[number-1], prior={...original};
          original.ocr=text;original.useOcr=Boolean(original.text&&replace);
          if(pdfPageText(state.pages).length>1500000){
            Object.assign(original,prior);
            throw Error("Суммарный текст PDF слишком длинный. Раздели его на части.");
          }
          changed=true;
        }else blank.push(number);
        processed++;
      }finally{canvas.width=canvas.height=1;page.cleanup();}
    }
    const parts=[];
    if(processed>blank.length)parts.push("Распознано: "+(processed-blank.length)+".");
    if(skipped)parts.push("Страниц с исходным текстом пропущено: "+skipped+".");
    if(blank.length)parts.push("Не нашли текст на страницах "+rangeHint(blank)+".");
    state.ocrStatus=parts.join(" ");
    if(!blank.length)state.ocrRange=undefined;
  }catch(e){
    if(ctrl.signal.aborted||e.name==="AbortError")state.ocrStatus=processed?"Остановлено. Текст завершённых страниц сохранён.":"Распознавание отменено.";
    else{state.ocrError=explainPdfError(e)?.message||"Не удалось распознать PDF.";state.ocrStatus=changed?"Текст завершённых страниц сохранён.":"";}
  }finally{
    ctrl.signal.removeEventListener("abort",stop);
    try{await worker?.terminate()}catch{}
    try{await task?.destroy()}catch{}
    if(activePdfOcr===job)activePdfOcr=null;
    if(changed){
      refreshPdfSource(entry,!ctrl.signal.aborted&&!state.ocrError);
      const ready=$("#import-output"),panel=pdfOcrPanel(entry);
      if(!ctrl.signal.aborted&&!state.ocrError&&ready&&!ready.hidden&&panel){
        state.ocrOpen=false;panel.open=false;
      }
    }
    syncPdfOcrPanels();
  }
}
