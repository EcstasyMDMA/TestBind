"use strict";

let uiThemeDialogId=0;
function themedDialog(title,description,kind){
  const n=++uiThemeDialogId, trigger=document.activeElement;
  const dialog=document.createElement("dialog");dialog.className="theme-modal "+kind;
  const header=document.createElement("div");header.className="theme-modal-heading";
  const h=document.createElement("h2");h.id="theme-dialog-title-"+n;h.textContent=title;
  dialog.setAttribute("aria-labelledby",h.id);header.append(h);
  if(description){
    const p=document.createElement("p");p.id="theme-dialog-description-"+n;p.textContent=description;
    dialog.setAttribute("aria-describedby",p.id);header.append(p);
  }
  dialog.append(header);
  dialog.addEventListener("pointerdown",e=>{
    if(e.target!==dialog)return;
    const rect=dialog.getBoundingClientRect();
    if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)dialog.close();
  });
  return {dialog,trigger};
}
function themedConfirm(message,{title="Подтверди действие",confirmLabel,ok=confirmLabel??"Продолжить",danger=false,destructive=danger}={}){
  if(typeof HTMLDialogElement==="undefined"||!HTMLDialogElement.prototype.showModal)
    return Promise.resolve(window.confirm(message));
  return new Promise(resolve=>{
    const {dialog,trigger}=themedDialog(title,message,"theme-confirm");
    const actions=document.createElement("div");actions.className="theme-modal-actions";
    const cancel=document.createElement("button");cancel.type="button";cancel.textContent="Отмена";cancel.autofocus=true;
    const yes=document.createElement("button");yes.type="button";yes.textContent=ok;
    yes.className=destructive?"theme-danger":"primary";
    cancel.onclick=()=>dialog.close();yes.onclick=()=>dialog.close("yes");
    actions.append(cancel,yes);dialog.append(actions);
    dialog.addEventListener("close",()=>{const accepted=dialog.returnValue==="yes";dialog.remove();if(trigger?.isConnected)trigger.focus({preventScroll:true});resolve(accepted);},{once:true});
    document.body.append(dialog);dialog.showModal();cancel.focus();
  });
}
function themedFolderPicker({title="Выбери папку",choices,current}){
  if(typeof HTMLDialogElement==="undefined"||!HTMLDialogElement.prototype.showModal)return Promise.resolve(null);
  return new Promise(resolve=>{
    const {dialog,trigger}=themedDialog(title,"","theme-folder-picker");
    const header=document.createElement("div");header.className="theme-folder-level";header.hidden=true;
    const list=document.createElement("div");list.className="theme-folder-list";
    const actions=document.createElement("div");actions.className="theme-modal-actions";
    const cancel=document.createElement("button");cancel.type="button";cancel.textContent="Закрыть";cancel.onclick=()=>dialog.close();actions.append(cancel);
    const lookup=new Map(choices.filter(c=>c.folder).map(c=>[c.value,c]));
    const parentOf=c=>lookup.has(c.parent)?c.parent:null;
    const children=id=>choices.filter(c=>(c.folder?parentOf(c):null)===id);
    let picked=null, level=null, rows=[];
    const pick=c=>{if(!c.disabled){picked=String(c.value);dialog.close();}};
    function draw(focusValue){
      header.hidden=level===null;header.replaceChildren();list.replaceChildren();rows=[];
      const active=lookup.get(level);
      if(active){
        const back=document.createElement("button");back.type="button";back.textContent="‹ Назад";
        back.onclick=()=>{level=parentOf(active);draw(active.value);};
        const name=document.createElement("strong");name.textContent=active.label;
        const choose=document.createElement("button");choose.type="button";choose.className="theme-folder-choose-level";
        choose.textContent="Выбрать эту папку";choose.disabled=Boolean(active.disabled);choose.onclick=()=>pick(active);
        header.append(back,name,choose);
      }
      for(const choice of children(level)){
        const row=document.createElement("button");row.type="button";row.className="theme-folder-choice";
        const descendants=choice.folder&&children(choice.value).length>0;
        row.classList.toggle("current",choice.value===current);row.disabled=Boolean(choice.disabled&&!descendants);
        const icon=document.createElement("span");icon.className="theme-folder-icon";icon.setAttribute("aria-hidden","true");icon.textContent=choice.icon??"▰";
        const label=document.createElement("span");label.className="theme-folder-name";label.textContent=choice.label;
        row.append(icon,label);
        if(choice.count!=null){const count=document.createElement("small");count.className="theme-folder-count";count.textContent=String(choice.count);count.setAttribute("aria-label","Тестов: "+choice.count);row.append(count);}
        if(choice.value===current){
          const selected=document.createElement("span");selected.className="theme-folder-picked";selected.setAttribute("aria-label","Выбрано сейчас");selected.textContent="✓";row.append(selected);
          row.setAttribute("aria-current","true");
        }
        if(descendants){
          const chevron=document.createElement("span");chevron.className="theme-folder-branch";chevron.setAttribute("aria-hidden","true");chevron.textContent="›";row.append(chevron);
          row.setAttribute("aria-description","Нажми, чтобы показать подпапки. Удерживай, чтобы выбрать папку.");
          bindFolderHold(row,()=>pick(choice));
        }
        const open=()=>{level=choice.value;draw();};
        row.onclick=descendants?open:()=>pick(choice);
        row.addEventListener("keydown",e=>{if(e.key==="ArrowRight"&&descendants){e.preventDefault();open();}});
        list.append(row);rows.push({row,value:choice.value});
      }
      list.scrollTop=0;
      if(dialog.open)(rows.find(x=>x.value===focusValue)?.row??rows.find(x=>!x.row.disabled)?.row??cancel).focus({preventScroll:true});
    }
    list.onkeydown=e=>{
      if(e.key==="ArrowLeft"&&level!==null){e.preventDefault();const c=lookup.get(level);level=parentOf(c);draw(c.value);return;}
      if(!["ArrowUp","ArrowDown","Home","End"].includes(e.key))return;
      e.preventDefault();const enabled=rows.map(x=>x.row).filter(x=>!x.disabled),ix=enabled.indexOf(document.activeElement);
      const n=e.key==="Home"?0:e.key==="End"?enabled.length-1:e.key==="ArrowUp"?Math.max(0,ix-1):Math.min(enabled.length-1,ix+1);
      enabled[n]?.focus();
    };
    draw();dialog.append(header,list,actions);
    dialog.addEventListener("close",()=>{dialog.remove();if(trigger?.isConnected)trigger.focus({preventScroll:true});resolve(picked);},{once:true});
    document.body.append(dialog);dialog.showModal();
    (rows.find(x=>x.value===current&&!x.row.disabled)?.row??rows.find(x=>!x.row.disabled)?.row??cancel).focus({preventScroll:true});
  });
}
function themedFolderTrigger(choices,current,title,label,onChange){
  if(typeof HTMLDialogElement==="undefined"||!HTMLDialogElement.prototype.showModal){
    const select=document.createElement("select");
    select.setAttribute("aria-label",label);
    for(const choice of choices){const option=new Option(choice.count==null?choice.label:choice.label+" ("+choice.count+")",choice.value);option.disabled=Boolean(choice.disabled);select.add(option);}
    select.value=current;select.onchange=()=>onChange(select.value);return select;
  }
  const button=document.createElement("button");button.type="button";button.className="theme-folder-trigger";
  button.setAttribute("aria-haspopup","dialog");button.setAttribute("aria-label",label);
  const icon=document.createElement("span");icon.className="theme-folder-icon";icon.textContent="▰";icon.setAttribute("aria-hidden","true");
  const text=document.createElement("span");text.className="theme-folder-name";
  const chevron=document.createElement("span");chevron.textContent="⌄";chevron.setAttribute("aria-hidden","true");
  button.append(icon,text,chevron);
  button.onclick=async()=>{const next=await themedFolderPicker({title,choices,current});if(next!==null&&next!==current)onChange(next);};
  const item=choices.find(o=>o.value===current);
  text.textContent=item?.path??item?.label??choices[0]?.label??"Папка";
  button.title=text.textContent;
  return button;
}
function upgradeFolderSelector(select,title){
  if(typeof HTMLDialogElement==="undefined"||!HTMLDialogElement.prototype.showModal)return;
  let previous=select.nextElementSibling;
  if(!previous?.classList.contains("theme-folder-trigger"))previous=null;
  const choices=[...select.options].map(o=>({
    value:o.value,label:o.dataset.folderLabel??o.text,path:o.text,disabled:o.disabled,
    ...(o.dataset.folderLabel?{folder:true,parent:o.dataset.folderParent||null}:{})
  }));
  const button=themedFolderTrigger(choices,select.value,title,select.getAttribute("aria-label")||title,value=>{
    select.value=value;
    select.dispatchEvent(new Event("change",{bubbles:true}));
    upgradeFolderSelector(select,title)?.focus({preventScroll:true});
  });
  select.hidden=true;
  if(previous)previous.replaceWith(button);else select.after(button);
  return button;
}
