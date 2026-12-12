"use strict";

const UNIVERSAL_PROMPT="Сделай тест для TestBind строго по приложенным материалам. Если данных или ключа не хватает либо ответ спорный, сначала уточни. Не выдумывай факты, варианты от имени источника, ответы и координаты. В готовых заданиях сохрани формулировки, порядок и типы.\n\nВерни quiz.json в UTF-8: массив вопросов, без Markdown и текста вокруг. Используй нужные форматы:\n• Выбор: {\"question\":\"Вопрос\",\"options\":[\"А\",\"Б\"],\"correct\":[0]}. Для нескольких верных укажи все индексы.\n• Свободный ответ: {\"type\":\"free\",\"question\":\"Вопрос\",\"accepted\":[\"Ответ\",\"Синоним\"]}.\n• Пары: {\"type\":\"match\",\"question\":\"Найди пары\",\"left\":[{\"text\":\"А\",\"match\":0},{\"text\":\"Б\",\"match\":1}],\"right\":[\"Пара А\",\"Пара Б\"]}.\n• Порядок: {\"type\":\"order\",\"question\":\"Расставь шаги\",\"steps\":[\"Первый\",\"Второй\"]}.\n• Точка: {\"type\":\"point\",\"question\":\"Укажи область\",\"image\":\"DATA\",\"regions\":[[[10,10],[80,10],[80,60],[10,60]]]}. Контур: [x,y] в пикселях исходника от верхнего левого угла.\n• Устный билет: {\"type\":\"oral\",\"question\":\"Вопрос\",\"section\":\"Билет 1\",\"answer\":\"Ответ\"}. В отдельный файл, не смешивай с другими типами.\n\nИндексы correct и match с нуля. Для блоков добавь block (до 60 символов). Картинки image и optionImages (по порядку вариантов, null без картинки) встраивай как data:image/png, jpeg или webp с base64, не оставляй DATA. Переносы в question сохраняй через \\n. Для жирного, курсива и списков можно добавить questionMarkup с тем же текстом и тегами <strong>, <em>, <br>, <p>, <ul>, <ol>, <li>, без стилей и скриптов.\n\nЕсли исходник задаёт оценки, вместо массива верни объект {\"questions\":[...],\"grading\":[{\"min\":95,\"grade\":\"5\",\"message\":\"Текст из источника\"}]} со всеми исходными порогами в процентах. Не придумывай шкалу. Примеры в файл не включай.";

let lastAutoDraft="";
function rebuildAutoDraft(){
  const previous=workDraft;
  if(workDraft&&workDraft===lastAutoDraft)setWorkDraft("");
  autoDetectAfterLoad();
  const status=$("#auto-bank"), source=$("#ocrStatus");
  if(status?.textContent?.startsWith("Готово:")){
    lastAutoDraft=workDraft;
    source.textContent="";
    status.textContent="";
  }else if(!workDraft&&!status?.textContent){
    try{
      const normalized=preparedBank(false).map(serializeQuestion);
      const json=JSON.stringify(normalized);parse(json);
      setWorkDraft(json,"Готовый тест");
      lastAutoDraft=workDraft;
      if(!$("#saved-name").value)$("#saved-name").value=chosenFiles().length===1?chosenFiles()[0].name.replace(/\.[^.]+$/,"").slice(0,80):"Карточки";
      source.textContent="";status.textContent="";
      load(false);
    }catch(_){}
  }
  if(!workDraft&&previous===lastAutoDraft)lastAutoDraft="";
  if($("#import-output"))$("#import-output").hidden=!workDraft;
  if($("#import-advanced"))$("#import-advanced").hidden=!workDraft;
}
function syncTextEditor(){
  const editor=$("#import");
  if(!editor||!$("#text-toggle"))return;
  const has=!!editor.value.trim(), state=$("#text-area").dataset.open;
  $("#text-area").hidden=state==="closed"||(!has&&state!=="yes");
  $("#text-toggle").setAttribute("aria-expanded",String(!$("#text-area").hidden));
  $("#text-toggle").textContent=has?"Показать текст":"Текст";
  $("#text-apply").hidden=!has;
}
async function copyPrompt(){
  const button=$("#copy-prompt"), note=$("#copy-feedback"), fallback=$("#prompt-fallback");
  let copied=false;
  try{await navigator.clipboard.writeText(UNIVERSAL_PROMPT);copied=true;}catch{
    const ta=document.createElement("textarea");ta.value=UNIVERSAL_PROMPT;ta.className="clipboard-helper";
    document.body.append(ta);ta.select();
    try{copied=document.execCommand("copy")}catch{}
    ta.remove();
  }
  if(!copied){fallback.hidden=false;fallback.value=UNIVERSAL_PROMPT;fallback.focus();fallback.select();note.textContent="Выделила промпт. Скопируй его вручную.";return}
  fallback.hidden=true;note.textContent="Скопировано";button.focus({preventScroll:true});
}
function trainerLink(raw){
  let u;
  try{u=new URL(raw.trim())}catch{throw Error("Вставь полную HTTPS-ссылку на тест.")}
  if(u.protocol!=="https:"||u.username||u.password||u.port)throw Error("Поддерживаются только обычные HTTPS-ссылки.");
  return u;
}
async function downloadTrainer(raw){
  const url=trainerLink(raw);
  url.hash="";
  const anatomyNative=typeof globalThis.CardsHtml?.openOriginal==="function"&&
    url.href==="https://classy-halva-b9ab1e.netlify.app/";
  const resource=anatomyNative?new URL("/assets/public-anatomy-source.html",location.href):url;
  const sourceHeaders=anatomyNative?{"X-TestBind-Public-Source":"anatomy-v1"}:undefined;
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),25000);
  try{
    let res;
    try{res=await fetch(resource,{mode:anatomyNative?"same-origin":"cors",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",headers:sourceHeaders,signal:ctrl.signal})}
    catch(e){if(e.name==="AbortError")throw Error("Сайт не ответил вовремя. Попробуй ещё раз.");throw Error("Сайт не дал прочитать HTML. Сохрани страницу в браузере как HTML, затем выбери «Файл или фото» здесь, чтобы извлечь вопросы.");}
    if(!res.ok){
      if(anatomyNative){
        if(res.status===413)throw Error("HTML предэкзамена больше 2 МБ. Сохрани страницу в браузере и добавь её как файл.");
        throw Error("Сайт предэкзамена не отдал HTML (ошибка "+res.status+"). Попробуй позже или добавь сохранённый файл.");
      }
      throw Error("Сайт вернул ошибку "+res.status+". Проверь ссылку.");
    }
    if(!anatomyNative&&!/^text\/html(?:\b|;)|^application\/xhtml\+xml(?:\b|;)/i.test(res.headers.get("content-type")||""))throw Error("По ссылке нет HTML-страницы. Загрузи документ через «Добавить файлы».");
    if(Number(res.headers.get("content-length"))>HTML_LIMIT)throw Error("HTML больше 12 МБ.");
    const reader=res.body.getReader(),parts=[];let size=0;
    for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>HTML_LIMIT){await reader.cancel();throw Error("HTML больше 12 МБ.");}parts.push(value)}
    let name=anatomyNative?"Предэкзамен по анатомии":url.pathname.split("/").pop()||"Тест";
    try{name=decodeURIComponent(name)}catch{}
    const stem=name.replace(/\.x?html?$/i,"").replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g,"_").trim().slice(0,100);
    return new File(parts,(stem||"Тест")+".html",{type:"text/html",lastModified:0});
  }finally{clearTimeout(timer)}
}
function syncOriginalLink(){
  const input=$("#html-url"), open=$("#url-open");if(!input||!open)return;
  try{open.href=trainerLink(input.value).href;open.removeAttribute("aria-disabled");open.tabIndex=0;}
  catch{open.removeAttribute("href");open.setAttribute("aria-disabled","true");open.tabIndex=-1;}
}
async function saveOriginalHTML(file){
  if(typeof globalThis.CardsHtml?.savePage==="function"){
    const bytes=new Uint8Array(await file.arrayBuffer());
    const pieces=[];
    for(let i=0;i<bytes.length;i+=16384)pieces.push(String.fromCharCode(...bytes.subarray(i,i+16384)));
    globalThis.CardsHtml.savePage(file.name,btoa(pieces.join("")));
    return false;
  }
  downloadTestFile(file);return true;
}
function downloadTestFile(file){
  const link=document.createElement("a");const blob=URL.createObjectURL(file);
  link.href=blob;link.download=file.name;document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(blob),60000);
}
function installV9(){
  const p=$("#work-import"), before=$("#import"), oldActions=$("#filePick").parentElement;
  const top=document.createElement("div");top.className="import-top";
  p.querySelector("h2").replaceWith(top);
  const oldLabel=p.querySelector('label[for="import"]');if(oldLabel){oldLabel.className="sr";oldLabel.textContent="Текст с вопросами";}
  top.innerHTML='<h1>Импорт теста</h1><p class="muted">Добавь файл, вставь ссылку или текст с вопросами.</p>';
  const dock=document.createElement("div");dock.className="import-dock import-sources";
  const pick=$("#filePick");dock.append(pick,$("#file"));
  pick.classList.add("primary");pick.textContent="Файл или фото";
  dock.insertAdjacentHTML("beforeend",'<button id="link-toggle" type="button" aria-controls="url-details" aria-expanded="false">Ссылка</button><button id="text-toggle" type="button" aria-controls="text-area">Текст</button>');
  const formats=document.createElement("small");formats.className="formats";formats.textContent="PDF (включая сканы), Word, HTML, JSON, MTF, TXT и фото";
  const url=document.createElement("details");url.id="url-details";url.className="url-details";
  url.innerHTML='<summary class="sr">Действия по ссылке</summary><form id="url-form"><input id="html-url" type="url" aria-label="Ссылка на HTML-тест" placeholder="Вставь HTTPS-ссылку" required><div class="link-modes"><a id="url-open" class="button-link" target="_blank" rel="noopener noreferrer">Открыть оригинал ↗</a><button type="button" id="url-download">Скачать HTML</button><button type="submit" id="url-import" class="primary">Импортировать вопросы</button></div></form><small id="link-explain">Скачивание сохраняет только HTML. Внешние картинки и скрипты могут требовать интернет.</small><small id="url-info" role="status"></small><button type="button" id="open-local-html" hidden>Открыть скачанный HTML</button>';
  const ea=document.createElement("div");ea.id="text-area";ea.hidden=true;
  const used=Boolean(before.value.trim());
  before.replaceWith(dock,formats,url,ea);ea.append(before);
  ea.insertAdjacentHTML("beforeend",'<div class="actions"><button id="text-apply" class="primary">Открыть в редакторе</button><button id="text-hide">Свернуть</button></div>');
  oldActions.remove();$("#imgPick")?.remove();
  // IDs expected by the common file and OCR pipeline, not visible controls.
  if(!$("#photo")){const photo=document.createElement("input");photo.type="file";photo.id="photo";photo.hidden=true;ea.append(photo)}
  const duplicate=document.createElement("button");duplicate.id="imgPick";duplicate.hidden=true;ea.append(duplicate);
  const oldTools=$("#fromText").parentElement, tools=document.createElement("details");tools.className="settings-details text-tools";
  tools.innerHTML="<summary>Сделать вопросы из конспекта</summary>";
  oldTools.before(tools);tools.append(oldTools);
  $("#fromTickets").hidden=true;$("#showGuide").remove();$("#guideBox").remove();
  const prompt=document.createElement("aside");prompt.className="ai-quick";
  prompt.innerHTML='<div><strong>Промпт для ИИ</strong><small>Скопируй промпт и приложи материалы в нейросети. При необходимости укажи число вопросов. Полученный quiz.json загрузи сюда.</small><small id="copy-feedback" role="status"></small></div><button id="copy-prompt" type="button">Скопировать</button><textarea id="prompt-fallback" aria-label="Промпт для ИИ" readonly hidden></textarea>';
  const ocr=$("#ocrStatus"), error=$("#err"), tray=$("#source-tray"), review=$(".import-review");
  ea.after(error,ocr,tray,review);
  $("#fix-import").textContent="Указать правильные ответы";
  const result=document.createElement("section");result.id="import-output";result.className="import-output";
  const status=$("#saved-status"), save=$("#saved-name").parentElement, details=$("#work-setup").parentElement, draft=$("#draft-panel");
  save.before(result);result.append(save,status);
  const title=document.createElement("h2");title.textContent="Тест готов";result.prepend(title);
  const actions=document.createElement("div");actions.className="import-ready-buttons";
  const saveButton=save.querySelector("#saved-save");
  actions.append(save.querySelector("#start"),saveButton);save.prepend(actions);
  $("#saved-name").placeholder="Название теста для сохранения";
  const prepared=$("#deckStatus");result.insertBefore(prepared,save);
  details.querySelector("summary").textContent="Режим и число вопросов";
  const advanced=document.createElement("div");advanced.id="import-advanced";
  draft.querySelector("summary").textContent="Готовый тест (JSON)";
  const secondary=document.createElement("div");secondary.id="import-secondary";
  result.after(secondary,advanced);advanced.append(details,draft);
  for(const d of [$("#load-current"),$("#demo")])d.hidden=true;
  const extras=document.createElement("details");extras.className="import-extras-v10";
  extras.innerHTML="<summary>Конспекты и промпт для ИИ</summary>";
  extras.append(tools,prompt);
  $("#legacy-import-options").hidden=true;
  advanced.after(extras);
  before.rows=9;
  $("#copy-prompt").onclick=copyPrompt;
  $("#link-toggle").onclick=()=>{url.open=!url.open;if(url.open){ea.dataset.open="closed";syncTextEditor();syncOriginalLink();$("#html-url").focus();}};
  url.ontoggle=()=>$("#link-toggle").setAttribute("aria-expanded",String(url.open));
  $("#text-toggle").onclick=()=>{url.open=false;ea.dataset.open=ea.hidden?"yes":"closed";syncTextEditor();if(!ea.hidden)before.focus()};
  $("#text-hide").onclick=()=>{ea.dataset.open="closed";syncTextEditor();$("#text-toggle").focus();};
  before.addEventListener("input",()=>{if(!before.value.trim())ea.dataset.open="no";syncTextEditor();});
  $("#text-apply").onclick=()=>{
    if(/^https:\/\/\S+$/i.test(before.value.trim())){
      $("#html-url").value=before.value.trim();url.open=true;ea.dataset.open="closed";before.value="";syncTextEditor();syncOriginalLink();$("#html-url").focus();return;
    }
    refreshFileReview(true);
  };
  const address=$("#html-url"), open=$("#url-open"), download=$("#url-download"), importButton=$("#url-import"), info=$("#url-info");
  address.addEventListener("input",()=>{syncOriginalLink();info.textContent="";});
  open.onclick=e=>{
    if(!open.hasAttribute("href")){e.preventDefault();return}
    if(typeof globalThis.CardsHtml?.openOriginal==="function"){e.preventDefault();globalThis.CardsHtml.openOriginal(open.href);}
  };
  if(hasHtmlShelf()){
    $("#open-local-html").hidden=false;$("#open-local-html").textContent="Добавить скачанный HTML";
    $("#open-local-html").onclick=()=>$("#shelf-file")?.click();
  }else if(typeof globalThis.CardsHtml?.openLocal==="function"){
    $("#open-local-html").hidden=false;$("#open-local-html").onclick=()=>globalThis.CardsHtml.openLocal();
  }
  if(hasHtmlShelf()){$("#link-explain").textContent="«Скачать HTML» сразу добавит страницу в «Мои тесты → Оригиналы HTML». Если нужны внешние картинки или скрипты, открой оригинал в браузере.";download.textContent="Скачать HTML";}
  let linkBusy=false;
  async function byLink(mode){
    if(sourceBusy||linkBusy)return;
    linkBusy=true;error.textContent="";info.classList.remove("error");info.textContent=mode==="save"?"Получаю HTML…":"Извлекаю вопросы…";
    importButton.disabled=true;download.disabled=true;pick.disabled=true;$("#clear-import").dataset.linkBusy="true";syncImportClear();
    try{
      const source=await downloadTrainer(address.value);
      if(mode==="save"){
        if(hasHtmlShelf()){await storeHtmlOffline(source);info.textContent="";url.open=false;showHtmlShelf("HTML добавлен в хранилище. Нажми «Открыть», чтобы запустить.");return;}
        const started=await saveOriginalHTML(source);
        info.textContent=started?"Файл передан на скачивание.":"Выбери папку в системном окне сохранения.";
      }else{
        const added=await addSources([source]);info.textContent="";
        if(added?.some(x=>!x.error)||added?.length===0&&!error.textContent)url.open=false;
      }
    }catch(e){info.classList.add("error");info.textContent=e.message||"Не удалось получить HTML.";}
    finally{linkBusy=false;importButton.disabled=false;download.disabled=false;pick.disabled=false;const clear=$("#clear-import");if(clear)delete clear.dataset.linkBusy;syncImportClear();}
  }
  $("#url-form").onsubmit=e=>{e.preventDefault();byLink("import");};
  download.onclick=()=>byLink("save");
  syncOriginalLink();
  $("#draft-clear").addEventListener("click",()=>{lastAutoDraft="";result.hidden=true;advanced.hidden=true;});
  result.hidden=!workDraft;
  advanced.hidden=result.hidden;
  installFileReview();installClearImport(dock);syncTextEditor();drawSources();
  if(chosenFiles().length||used&&activePane==="import")refreshFileReview();
}
globalThis.afterAndroidHtmlSave=message=>{
  const el=$("#url-info");if(el)el.textContent=message;
};
