"use strict";

function syncImportClear(){
  const button=$("#clear-import");
  if(!button)return;
  button.disabled=sourceBusy||button.dataset.linkBusy==="true"||button.dataset.confirming==="true";
}
function installClearImport(dock){
  const row=document.createElement("div");row.id="import-reset-row";row.className="actions";
  const message=document.createElement("small");message.id="import-reset-notice";message.setAttribute("role","status");
  const button=document.createElement("button");button.id="clear-import";button.textContent="Очистить импорт";button.type="button";
  row.append(message,button);dock.after(row);
  for(const id of ["import","html-url"])$("#"+id).addEventListener("input",()=>message.textContent="");
  button.onclick=async()=>{
    if(button.disabled)return;
    if(!sourceFiles.length&&!$("#import").value.trim()&&!$("#html-url").value.trim()&&!workDraft){
      message.textContent="Импорт уже пуст.";return;
    }
    button.dataset.confirming="true";syncImportClear();
    try{
      const okay=await themedConfirm("Файлы, вставленный текст, ссылка и черновик импорта будут очищены. Сохранённые тесты и черновик во вкладке «Создать» останутся.",{title:"Очистить импорт?",confirmLabel:"Очистить",danger:true});
      if(!okay||!button.isConnected)return;
      for(const entry of sourceFiles)stopPdfOcr(entry);
      sourceFiles=[];pendingFileReview=null;detectedPending=[];lastAutoDraft="";lastText="";
      $("#import").value="";$("#text-area").dataset.open="closed";syncTextEditor();
      $("#html-url").value="";$("#url-details").open=false;syncOriginalLink();
      const name=$("#saved-name");name.value="";delete name.dataset.automatic;
      for(const id of ["err","ocrStatus","url-info","deckStatus","auto-bank","saved-status","file-review-status"]){
        const element=$("#"+id);if(element){element.textContent="";element.classList.remove("error");}
      }
      $("#fix-import").hidden=true;setWorkDraft("");deck=[];setTicketSelect();showBankSize();
      for(const id of ["file","photo"]){const input=$("#"+id);if(input)input.value="";}
      drawSources();refreshFileReview();message.textContent="Импорт очищен.";
    }finally{delete button.dataset.confirming;syncImportClear();}
  };
}
