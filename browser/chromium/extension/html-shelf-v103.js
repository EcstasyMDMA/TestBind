"use strict";

const hasHtmlShelf=()=>typeof globalThis.CardsHtml?.listOffline==="function"&&typeof globalThis.CardsHtml?.saveOffline==="function";
async function storeHtmlOffline(file){
  if(!file?.size||file.size>HTML_LIMIT)throw Error("Выбери HTML-файл до 12 МБ.");
  const bytes=new Uint8Array(await file.arrayBuffer());const pieces=[];
  for(let i=0;i<bytes.length;i+=16384)pieces.push(String.fromCharCode(...bytes.subarray(i,i+16384)));
  const error=globalThis.CardsHtml.saveOffline(file.name,btoa(pieces.join("")));
  if(error)throw Error(error);
}
function showHtmlShelf(message=""){
  const status=$("#html-shelf-status");if(status){status.textContent=message;status.classList.remove("error");}
  drawHtmlShelf();
  if($("#tab-library"))pane("library");
}
function drawHtmlShelf(){
  const list=$("#html-shelf-items"),status=$("#html-shelf-status");if(!list||!hasHtmlShelf())return;
  resetShelfCredits();list.replaceChildren();let files;
  try{files=JSON.parse(globalThis.CardsHtml.listOffline());}
  catch{status.textContent="Не удалось открыть список HTML.";status.classList.add("error");return}
  if(!files.length){const empty=document.createElement("small");empty.textContent="Скачанные HTML-тренажёры появятся здесь.";list.append(empty);return}
  for(const entry of files){
    const row=document.createElement("article");row.className="html-shelf-row";
    const title=document.createElement("strong");title.textContent=entry.name;
    const size=document.createElement("small");size.textContent="Оригинал · "+sourceSize(entry.size);
    const actions=document.createElement("div");actions.className="actions";
    const open=document.createElement("button");open.type="button";open.textContent="Открыть";open.className="primary";
    const exportFile=document.createElement("button");exportFile.type="button";exportFile.textContent="Сохранить копию";
    const remove=document.createElement("button");remove.type="button";remove.textContent="Удалить";
    open.onclick=()=>globalThis.CardsHtml.runOffline(entry.id);
    exportFile.onclick=()=>globalThis.CardsHtml.exportOffline(entry.id);
    remove.onclick=async()=>{
      if(!await themedConfirm("Внешние копии «"+entry.name+"» не изменятся.",{title:"Удалить HTML из приложения?",confirmLabel:"Удалить",danger:true}))return;
      if(globalThis.CardsHtml.removeOffline(entry.id)){shelfCreditsCache.delete(entry.id);showHtmlShelf("HTML удалён из приложения.");}
      else{status.textContent="Не удалось удалить HTML.";status.classList.add("error");}
    };
    actions.append(open);
    if(typeof globalThis.CardsHtml.shareOffline==="function"){
      const share=document.createElement("button");share.type="button";share.textContent="Поделиться HTML";
      share.onclick=()=>{const problem=globalThis.CardsHtml.shareOffline(entry.id);if(problem){status.textContent=problem;status.classList.add("error")}};
      actions.append(share);
    }
    actions.append(exportFile,remove);row.append(title,size,actions);list.append(row);attachShelfCredit(row,actions,entry.id);
  }
}
function installHtmlShelf(){
  if(!hasHtmlShelf())return;
  const panel=document.createElement("section");panel.className="panel html-shelf";
  panel.innerHTML='<h2>Оригиналы HTML</h2><p class="muted">Скачанные по ссылке HTML-тесты сохраняются здесь автоматически. Автономные страницы можно открыть без интернета.</p><div id="html-shelf-items"></div><p id="html-shelf-status" role="status"></p><button id="shelf-pick" type="button">Добавить HTML-файл</button><input id="shelf-file" hidden type="file" accept=".html,.htm,.xhtml,text/html,application/xhtml+xml">';
  $("#pane-library").append(panel);
  const input=$("#shelf-file"), button=$("#shelf-pick"), status=$("#html-shelf-status");
  button.onclick=()=>input.click();
  input.onchange=async()=>{
    const file=input.files[0];input.value="";if(!file)return;
    button.disabled=true;status.textContent="";
    try{
      if(!/\.(?:html?|xhtml)$/i.test(file.name))throw Error("Нужен файл .html, .htm или .xhtml.");
      await storeHtmlOffline(file);showHtmlShelf("HTML сохранён.");
    }catch(e){status.textContent=e.message;status.classList.add("error");}
    finally{button.disabled=false;}
  };
  drawHtmlShelf();
}
