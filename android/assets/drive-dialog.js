"use strict";
(()=>{
 globalThis.showTestBindDrive=()=>{
   if(document.querySelector(".testbind-drive-dialog[open]"))return;
   const {dialog}=themedDialog("Google Drive","Синхронизация библиотеки между устройствами","testbind-drive-dialog");
   const timer=TestBindDriveTimer, accountSession=globalThis.TestBindBrowserDriveSession;
   const account=folderElement("p","","muted");if(accountSession)dialog.append(account);
   const privacy=folderElement("details",null,"guidebox drive-privacy");
   privacy.append(folderElement("summary","Какие данные синхронизируются"),
     folderElement("p","TestBind синхронизирует папки, тесты и карточки, включая изображения и сведения об авторах. Черновики, оригиналы HTML и оформление остаются на устройстве."),
     folderElement("p","Явные удаления повторятся на других обновлённых устройствах. При удалении только папки её содержимое сохраняется. Разные версии теста могут остаться отдельными копиями."));
   const scheduleBox=folderElement("div",null,"field-row drive-schedule");
   const label=folderElement("label","Автосинхронизация");label.htmlFor="drive-sync-interval";
   const select=folderElement("select");select.id=label.htmlFor;
   for(const min of timer.options){
     const option=folderElement("option",min?"Каждые "+min+" мин":"Выключена");option.value=String(min);select.append(option);
   }
   const latest=folderElement("p",null,"muted drive-schedule-status");latest.id="drive-sync-info";
   latest.setAttribute("role","status");select.setAttribute("aria-describedby",latest.id);
   scheduleBox.append(label,select);
   const status=folderElement("p",null,"status");status.setAttribute("role","status");
   const actions=folderElement("div",null,"theme-modal-actions");
   let busy=false,ready= !accountSession,disposed=false;
   function error(e){status.classList.add("error");status.textContent=e?.message||"Не удалось выполнить действие.";}
   function plain(text){status.classList.remove("error");status.textContent=text;}
   function time(value){return new Intl.DateTimeFormat("ru",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}).format(value);}
   function renderTimer(){
     const s=timer.status();select.value=String(s.minutes);select.disabled=busy||s.running;if(typeof syncOneThemedSelect==="function")syncOneThemedSelect(select);
     latest.textContent=(s.success?"Последняя синхронизация: "+time(s.success)+". ":"")+
       (s.minutes
         ? (s.running?"Идёт синхронизация.":s.next>Date.now()?"Следующая попытка: "+time(s.next)+".":"Продолжится в открытой библиотеке.")+
           (s.lastError?" "+s.lastError:" Пока открыта библиотека.")
         : "По таймеру TestBind работает только в открытой библиотеке.");
     sync.disabled=busy||s.running;
   }
   select.onchange=()=>{try{timer.settings(Number(select.value));}catch(e){error(e);renderTimer();}};
   const sync=folderButton("Объединить и сохранить",async()=>{
     if(busy)return;busy=true;renderTimer();close.disabled=true;
     plain(accountSession?"Проверяю подключение Google…":"Запрашиваю разрешение у Google…");
     try{
       if(globalThis.prepareTestBindBrowserDrive)await globalThis.prepareTestBindBrowserDrive();
       const r=await timer.run({update:plain});
       if(!r)throw Error("Другая вкладка уже синхронизируется.");
       const {addedTests=0,addedFolders=0,removedTests=0,removedFolders=0}=r;
       const updates=[addedTests+addedFolders?"Добавлено: "+(addedTests+addedFolders)+".":"",
         removedTests+removedFolders?"Удалено: "+(removedTests+removedFolders)+".":""].filter(Boolean).join(" ");
       plain("Сохранено в Drive: "+r.total+"."+(updates?" "+updates:" Изменений на этом устройстве нет."));
     }catch(e){error(e);}
     finally{busy=false;close.disabled=false;await refreshAccount().catch(()=>{});}
   },"primary");
   const connect=accountSession?folderButton("Подключить Google",async()=>{
     if(busy)return;busy=true;renderTimer();connect.disabled=true;
     plain("Открываю защищённое окно Google…");
     try{await accountSession.connect();plain("Google подключён. Теперь можно синхронизировать.");}
     catch(e){error(e);}
     finally{busy=false;connect.disabled=false;await refreshAccount().catch(()=>{});}
   },"primary"):null;
   const disconnect=accountSession?folderButton("Отключить",async()=>{
     if(busy)return;busy=true;renderTimer();
     try{await accountSession.disconnect();timer.settings(0);plain("Google отключён на этом браузере.");}
     catch(e){error(e);}
     finally{busy=false;await refreshAccount().catch(()=>{});}
   }):null;
   async function refreshAccount(){
     if(accountSession){
       ready=await accountSession.linked();
       account.textContent=ready?"Google подключён.":"Сначала подключи Google. Это не отправит библиотеку.";
       connect.hidden=ready;disconnect.hidden=!ready;
     }
     sync.hidden=!ready;
     scheduleBox.hidden=latest.hidden=!ready||!timer.available();
     if(!disposed)renderTimer();
   }
   const close=folderButton("Закрыть",()=>dialog.close());
   dialog.addEventListener("cancel",e=>{if(busy)e.preventDefault();});
   dialog.addEventListener("close",()=>{
     disposed=true;document.removeEventListener(timer.signal,renderTimer);dialog.remove();
   },{once:true});
   if(accountSession){connect.hidden=disconnect.hidden=sync.hidden=true;actions.append(connect,disconnect);}
   actions.append(close,sync);
   scheduleBox.hidden=latest.hidden=true;
   dialog.append(scheduleBox,latest,privacy,status,actions);
   document.addEventListener(timer.signal,renderTimer);
   document.body.append(dialog);dialog.showModal();close.focus();
   refreshAccount().catch(error);
 };
})();
