"use strict";
(async()=>{
 const api=globalThis.browser??globalThis.chrome;
 const id=new URLSearchParams(location.search).get("transfer");
 if(!id||!/^[a-f0-9]{32}$/.test(id)||!api?.storage?.local)return;
 history.replaceState(null,"",location.pathname);
 const key="transfer-"+id;
 try{
   const data=(await api.storage.local.get(key))[key];
   await api.storage.local.remove(key);
   if(typeof data?.text!=="string"||!data.text.trim()||data.text.length>300000||typeof data.at!=="number"||Math.abs(Date.now()-data.at)>300000)return;
   if(data.quizlet===true){
      pane("import");
      const info=data.set??{};
      const name=typeof info.title==="string"?info.title.replace(/[\u0000-\u001f/\\]/g," ").trim().slice(0,80):"";
      const pairs=parseCardPairs(data.text,"\t","\n");
      const draft={studyKind:"cards",name:name||"Quizlet",questions:cardPairQuestions(pairs)};
      const [added]=await addSources([new File([JSON.stringify(draft)],(name||"Quizlet")+".json",{type:"application/json"})],{autoReview:false});
      if(!added||added.error)throw Error("Не удалось подготовить черновик.");
      const warnings=["Текстовых пар из Quizlet: "+pairs.length+"."];
      if(Number(info.skipped)>0)warnings.push("Пропущено неполных или повторных: "+Number(info.skipped)+".");
      if(Number(info.images)>0)warnings.push("Картинки не перенесены.");
      if(info.limited===true)warnings.push("Достигнут предел импорта.");
      if(info.more===true)warnings.push("Это не весь набор: раскрой «Показать ещё» на Quizlet и повтори импорт.");
      $("#ocrStatus").textContent=warnings.join(" ");
      if(pendingFileReview){pendingFileReview.importNotes=warnings.join(" ");await openFileReview(pendingFileReview,false);}
   }else{
      await globalThis.receiveAndroidShare(data.text);
      const status=document.getElementById("ocrStatus");
      if(status)status.textContent="Выделенный текст перенесён. Проверь черновик перед сохранением.";
   }
 }catch{
   const status=document.getElementById("ocrStatus");
   if(status)status.textContent="Не удалось перенести данные из вкладки. Можно вставить их вручную.";
 }
})();
