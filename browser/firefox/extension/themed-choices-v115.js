"use strict";

const themedSelectControls=new WeakMap();
const canThemeMenus=()=>typeof HTMLDialogElement!=="undefined"&&typeof HTMLDialogElement.prototype.showModal==="function";
function menuLabel(select){
  const explicit=select.getAttribute("aria-label");
  if(explicit)return explicit;
  const labelledBy=select.getAttribute("aria-labelledby");
  if(labelledBy){
    const words=labelledBy.split(/\s+/).map(id=>document.getElementById(id)?.textContent??"").join(" ").trim();
    if(words)return words;
  }
  const label=[...(select.labels??[])][0];
  if(label){
    const copy=label.cloneNode(true);copy.querySelectorAll("select,button").forEach(e=>e.remove());
    const text=copy.textContent.trim().replace(/\s+/g," ");
    if(text)return text;
  }
  return "Выбор варианта";
}
function themedOptionMenu(select,button){
  const {dialog}=themedDialog(menuLabel(select),"","theme-option-menu");
  const options=[...select.options];
  const list=document.createElement("div");list.className="theme-option-list";
  function pick(option){
    dialog.close();
    if(!select.isConnected||select.disabled||option.disabled||option.closest("optgroup")?.disabled)return;
    const i=[...select.options].indexOf(option);
    if(i<0||i===select.selectedIndex)return;
    select.selectedIndex=i;syncOneThemedSelect(select);
    select.dispatchEvent(new Event("input",{bubbles:true}));
    select.dispatchEvent(new Event("change",{bubbles:true}));
    syncOneThemedSelect(select);
  }
  const rows=options.map((option,i)=>{
    const row=document.createElement("button");row.type="button";row.className="theme-option-choice";
    row.disabled=option.disabled||Boolean(option.closest("optgroup")?.disabled);
    const text=document.createElement("span");text.textContent=option.text.trim();
    const mark=document.createElement("span");mark.className="theme-option-check";mark.setAttribute("aria-hidden","true");
    if(i===select.selectedIndex){row.classList.add("current");row.setAttribute("aria-current","true");mark.textContent="✓";}
    row.onclick=()=>pick(option);
    row.append(text,mark);list.append(row);return {row,text:text.textContent.toLocaleLowerCase("ru")};
  });
  const noMatch=document.createElement("p");noMatch.className="muted";noMatch.textContent="Ничего не нашлось.";noMatch.hidden=true;
  if(rows.length>=10){
    const find=document.createElement("input");find.type="search";find.className="theme-option-search";find.placeholder="Найти в списке";find.setAttribute("aria-label","Найти в списке");find.autocomplete="off";
    find.oninput=()=>{
      const words=find.value.toLocaleLowerCase("ru").replace(/ё/g,"е").trim().split(/\s+/);
      let matching=0;
      for(const {row,text} of rows){row.hidden=!words.every(w=>text.replace(/ё/g,"е").includes(w));if(!row.hidden)matching++;}
      noMatch.hidden=matching!==0;list.scrollTop=0;
    };
    find.onkeydown=e=>{if(e.key==="ArrowDown"){e.preventDefault();rows.find(x=>!x.row.hidden&&!x.row.disabled)?.row.focus();}};
    dialog.append(find);
  }
  list.onkeydown=e=>{
    if(!["ArrowUp","ArrowDown","Home","End"].includes(e.key))return;
    e.preventDefault();
    const enabled=rows.map(x=>x.row).filter(x=>!x.hidden&&!x.disabled), current=enabled.indexOf(document.activeElement);
    const n=e.key==="Home"?0:e.key==="End"?enabled.length-1:e.key==="ArrowUp"?Math.max(0,current-1):Math.min(enabled.length-1,current+1);
    enabled[n]?.focus();
  };
  const actions=document.createElement("div");actions.className="theme-modal-actions";
  const close=document.createElement("button");close.type="button";close.textContent="Закрыть";close.onclick=()=>dialog.close();actions.append(close);
  dialog.append(list,noMatch,actions);
  button.setAttribute("aria-expanded","true");
  dialog.addEventListener("close",()=>{
    dialog.remove();button.setAttribute("aria-expanded","false");
    if(button.isConnected)button.focus({preventScroll:true});

  },{once:true});
  document.body.append(dialog);dialog.showModal();
  (rows.find(x=>x.row.classList.contains("current")&&!x.row.disabled)?.row??rows.find(x=>!x.row.disabled)?.row??close).focus();
}
function syncOneThemedSelect(select){
  if(!select?.isConnected||select.tagName!=="SELECT"||select.id==="author-folder"||select.multiple||select.size>1||!canThemeMenus())return select;
  let ui=themedSelectControls.get(select);
  if(!ui){
    const trigger=document.createElement("button");trigger.type="button";trigger.className="theme-select-trigger";
    trigger.setAttribute("aria-haspopup","dialog");trigger.setAttribute("aria-expanded","false");
    const value=document.createElement("span");value.className="theme-select-value";
    const chev=document.createElement("span");chev.textContent="⌄";chev.setAttribute("aria-hidden","true");
    trigger.append(value,chev);ui={trigger,value};themedSelectControls.set(select,ui);
    select.classList.add("theme-original-select");select.setAttribute("aria-hidden","true");select.tabIndex=-1;
    select.after(trigger);
    trigger.onclick=()=>themedOptionMenu(select,trigger);
    select.addEventListener("change",()=>syncOneThemedSelect(select));
  }
  const label=menuLabel(select), value=select.selectedOptions[0]?.text.trim()||"Выбрать";
  if(ui.value.textContent!==value)ui.value.textContent=value;
  ui.trigger.setAttribute("aria-label",label+": "+value);
  ui.trigger.disabled=select.disabled||![...select.options].some(o=>!o.disabled&&!o.closest("optgroup")?.disabled);
  ui.trigger.hidden=select.hidden;return ui.trigger;
}
function initThemedChoices(){
  if(!canThemeMenus())return;
  function scan(node){
    if(node.nodeType!==1)return;
    if(node.tagName==="SELECT")syncOneThemedSelect(node);
    else node.querySelectorAll("select").forEach(syncOneThemedSelect);
  }
  scan(document.body);
  const observer=new MutationObserver(records=>{
    const dirty=new Set();
    for(const r of records){
      const parent=r.target.nodeType===1?r.target:r.target.parentElement;
      if(r.type==="attributes"){
        if(["SELECT","OPTION","OPTGROUP"].includes(parent?.tagName))dirty.add(parent.closest("select"));
        continue;
      }
      dirty.add(parent?.closest("select"));
      r.addedNodes.forEach(scan);
    }
    dirty.forEach(syncOneThemedSelect);
  });
  observer.observe(document.body,{subtree:true,childList:true,attributes:true,
    attributeFilter:["aria-label","aria-labelledby","disabled","hidden","label","selected"]});
}
let themedNeonChip=null;
function syncNeonMenuChip(hex){
  if(themedNeonChip)themedNeonChip.style.setProperty("--picked-color",hex);
}
function installNeonMenu(picker){
  if(!canThemeMenus())return;
  picker.classList.add("theme-original-select");picker.setAttribute("aria-hidden","true");picker.tabIndex=-1;
  const trigger=document.createElement("button");trigger.type="button";trigger.className="theme-neon-chip";
  trigger.setAttribute("aria-label","Открыть палитру неона");trigger.setAttribute("aria-haspopup","dialog");
  trigger.append(document.createElement("span"));themedNeonChip=trigger;picker.after(trigger);
  trigger.onclick=()=>{
    const {dialog}=themedDialog("Цвет неона","Настрой красный, зелёный и синий каналы. Выбранный HEX обновляется сразу.","theme-neon-palette");
    const current=colorRgb(picker.value),form=document.createElement("form");
    const sample=document.createElement("div");sample.className="theme-neon-sample";
    const hex=document.createElement("output");sample.append(hex);form.append(sample);
    const sliders=["Красный","Зелёный","Синий"].map((name,i)=>{
      const label=document.createElement("label");label.textContent=name;
      const range=document.createElement("input");range.type="range";range.min="0";range.max="255";range.value=current[i];
      range.setAttribute("aria-label",name);
      const value=document.createElement("span");value.className="theme-channel-value";
      label.append(value,range);form.append(label);return {range,value};
    });
    const getHex=()=>colorHex(sliders.map(x=>Number(x.range.value)));
    const display=()=>{const value=getHex();sample.style.setProperty("--picked-color",value);hex.value=value;for(const x of sliders)x.value.textContent=x.range.value;};
    for(const x of sliders)x.range.oninput=display;
    const actions=document.createElement("div");actions.className="theme-modal-actions";
    const cancel=document.createElement("button");cancel.type="button";cancel.textContent="Отмена";cancel.onclick=()=>dialog.close();
    const yes=document.createElement("button");yes.type="submit";yes.textContent="Применить";yes.className="primary";
    actions.append(cancel,yes);form.append(actions);dialog.append(form);display();
    form.onsubmit=e=>{e.preventDefault();picker.value=getHex();dialog.close();picker.dispatchEvent(new Event("change",{bubbles:true}));};
    dialog.addEventListener("close",()=>{dialog.remove();if(trigger.isConnected)trigger.focus({preventScroll:true});},{once:true});
    document.body.append(dialog);dialog.showModal();sliders[0].range.focus();
  };
  syncNeonMenuChip(picker.value);
}
