"use strict";

const CREDIT_LIMIT=9;
function creditText(value,max){
  return typeof value==="string"?value.replace(/[\p{Cc}\p{Cf}]/gu," ").replace(/\s+/gu," ").trim().slice(0,max):"";
}
function creditPayment(value){
  return typeof value==="string"?value.replace(/[\p{Cc}\p{Cf}]/gu,c=>c==="\n"?"\n":" ").trim().slice(0,500):"";
}
function creatorImageValue(value){
  return typeof value==="string"&&value.length<=160000&&safeDiagram(value)?value:"";
}
function cleanCreatorDetails(value){
  if(!value||typeof value!=="object")return null;
  const image=creatorImageValue(value.image),payment=creditPayment(value.payment);
  return image||payment?{image,payment}:null;
}
function cleanTestCredits(value){
  if(!Array.isArray(value))return [];
  const out=[],seen=new Set();
  for(const x of value.slice(0,CREDIT_LIMIT)){
    if(!x||typeof x!=="object")continue;
    const title=creditText(x.title,160), author=creditText(x.author,220);
    const contact=creditText(x.contact,64), note=creditText(x.note,500);
    const phone=typeof x.phone==="string"&&/^\+?\d{10,15}$/.test(x.phone)?x.phone:"";
    const qr=typeof x.qr==="string"&&x.qr.length<=160000&&safeDiagram(x.qr)?x.qr:"";
    const image=creatorImageValue(x.image),payment=creditPayment(x.payment);
    if(!(author||contact||phone||qr||image||payment))continue;
    const row={title,author,contact,note,phone,qr,...(image?{image}:{}),...(payment?{payment}:{})}, key=JSON.stringify(row);
    if(!seen.has(key)){seen.add(key);out.push(row);}
  }
  return out;
}
function entryTestCredits(entry){
  const creator=creditText(entry?.creator,100);
  const details=cleanCreatorDetails(entry?.creatorDetails);
  const author=creator||details?{title:entry.name,author:creator,...details}:null;
  return cleanTestCredits([...(author?[author]:[]),...(Array.isArray(entry?.credits)?entry.credits:[])]);
}
function extractHtmlCredits(raw){
  if(typeof raw!=="string"||!raw.length||raw.length>HTML_LIMIT)return [];
  // These data never enter the live DOM as HTML. Links and executable content are not reused.
  const t=document.createElement("template");t.innerHTML=raw;
  const doc=t.content;
  const embedded=doc.querySelectorAll('script[type="application/json"]#testbind-credits');
  if(embedded.length===1){try{return cleanTestCredits(JSON.parse(embedded[0].textContent))}catch{return []}}
  const note=doc.querySelector("#author-note"), support=doc.querySelector("#about-trainer #support-content");
  const title=doc.querySelector("title")?.textContent??"";
  let author=doc.querySelector('meta[name="author" i]')?.getAttribute("content")??"";
  if(note){
    const copy=note.cloneNode(true);
    copy.querySelectorAll("a,svg,script,style,.feedback-links").forEach(n=>n.remove());
    copy.querySelectorAll("br").forEach(n=>n.replaceWith("\n"));
    const explicit=copy.textContent.split(/\r?\n/u).map(l=>l.trim()).find(l=>/^(?:Сделал[аи]?\s+|Автор\s*[:—–-])/iu.test(l));
    if(explicit)author=explicit.replace(/^(?:Сделал[аи]?\s+|Автор\s*[:—–-]\s*)/iu,"");
  }
  let contact="";
  for(const a of note?.querySelectorAll(".feedback-links a[href]")??[]){
    try{
      const u=new URL(a.getAttribute("href"));
      if(u.origin==="https://t.me"&&/^\/[a-z0-9_]{5,32}$/iu.test(u.pathname)){
        contact="@"+u.pathname.slice(1);break;
      }
    }catch{}
  }
  const phone=support?.querySelector("#copy-phone")?.textContent.match(/^\s*Скопировать номер\s*:\s*(\+?\d[\d ()-]{8,24}\d)\s*$/iu)?.[1].replace(/[^\d+]/g,"")??"";
  const img=[...support?.querySelectorAll("img[alt][src]")??[]].find(i=>/\bQR\b/i.test(i.alt));
  return cleanTestCredits([{title,author,contact,note:support?.querySelector("p")?.textContent??"",phone,qr:img?.getAttribute("src")??""}]);
}
function creditCell(tag,text,cls){
  const el=document.createElement(tag);
  if(text)el.textContent=text;
  if(cls)el.className=cls;
  return el;
}
function testCreditsButton(value){
  const credits=cleanTestCredits(value);
  if(!credits.length)return null;
  const button=creditCell("button",credits.some(x=>x.phone||x.qr||x.payment)?"Об авторе и поддержке":"Об авторе","test-credits-trigger");
  button.type="button";button.setAttribute("aria-haspopup","dialog");
  button.onclick=()=>showTestCredits(credits);
  return button;
}
function testCreditCopy(value,multiline){
  const controls=creditCell("div",null,"test-credits-copy");
  const field=creditCell(multiline?"textarea":"input");field.value=value;field.readOnly=true;
  field.setAttribute("aria-label",multiline?"Реквизиты из файла":"Номер из исходного файла");
  if(multiline)field.rows=Math.min(5,Math.max(2,value.split("\n").length));
  const copy=creditCell("button",multiline?"Скопировать реквизиты":"Скопировать номер");copy.type="button";
  const status=creditCell("small");status.setAttribute("role","status");
  copy.onclick=async()=>{
    try{await navigator.clipboard.writeText(value);status.textContent=multiline?"Реквизиты скопированы":"Номер скопирован";}
    catch{field.focus();field.select();status.textContent="Текст выделен для копирования";}
  };
  controls.append(field,copy,status);return controls;
}
function showTestCredits(credits){
  const {dialog,trigger}=themedDialog("Об авторе","Сведения указаны автором или взяты из исходного файла. TestBind не проверяет реквизиты.","test-credits-dialog");
  for(const row of credits){
    const section=creditCell("section",null,"test-credits-source");
    if(row.title)section.append(creditCell("h3",row.title));
    if(row.author)section.append(creditCell("p","Автор: "+row.author));
    if(row.contact)section.append(creditCell("p","Обратная связь: "+row.contact));
    if(row.image){
      const image=creditCell("img");image.alt="Фото или QR-код, добавленные автором";
      image.src=row.image;image.decoding="async";section.append(image);
    }
    if(row.phone||row.qr||row.payment){
      section.append(creditCell("strong","Поддержать автора"));
      if(row.note)section.append(creditCell("p",row.note));
      if(row.qr){
        const image=creditCell("img");image.alt="QR-код для поддержки из оригинала";
        image.src=row.qr;image.decoding="async";section.append(image);
      }
      if(row.payment)section.append(testCreditCopy(row.payment,true));
      if(row.phone){
        section.append(testCreditCopy(row.phone,false));
      }
    }
    dialog.append(section);
  }
  const actions=creditCell("div",null,"theme-modal-actions");
  const close=creditCell("button","Закрыть","primary");close.type="button";close.onclick=()=>dialog.close();
  actions.append(close);dialog.append(actions);
  dialog.addEventListener("close",()=>{dialog.remove();if(trigger?.isConnected)trigger.focus({preventScroll:true})},{once:true});
  document.body.append(dialog);dialog.showModal();
  close.focus({preventScroll:true});
}
const shelfCreditsCache=new Map();
let shelfCreditsObserver=null;
function resetShelfCredits(){
  shelfCreditsObserver?.disconnect();shelfCreditsObserver=null;
}
function attachShelfCredit(row,actions,id){
  if(typeof globalThis.CardsHtml?.readOfflineCreditsSource!=="function")return;
  const add=()=>{
    if(!row.isConnected)return;
    if(!shelfCreditsCache.has(id)){
      let credits=[];
      try{credits=extractHtmlCredits(globalThis.CardsHtml.readOfflineCreditsSource(id));}catch{}
      shelfCreditsCache.set(id,credits);
    }
    const button=testCreditsButton(shelfCreditsCache.get(id));
    if(button)actions.append(button);
  };
  if(!globalThis.IntersectionObserver){queueMicrotask(add);return;}
  if(!shelfCreditsObserver)shelfCreditsObserver=new IntersectionObserver((entries,watch)=>{
    for(const entry of entries)if(entry.isIntersecting){
      watch.unobserve(entry.target);entry.target.renderShelfCredit?.();delete entry.target.renderShelfCredit;
    }
  },{rootMargin:"90px"});
  row.renderShelfCredit=add;shelfCreditsObserver.observe(row);
}
function portableTestCreditsMarkup(credits){
  if(!credits.length)return "";
  const rows=credits.map(x=>'<div class="source-credit">'+
    (x.title?'<strong>'+esc(x.title)+'</strong>':'')+
    (x.author?'<p>Автор: '+esc(x.author)+'</p>':'')+
    (x.contact?'<p>Обратная связь: '+esc(x.contact)+'</p>':'')+
    (x.note?'<p>'+esc(x.note)+'</p>':'')+
    (x.image?'<img alt="Фото или QR-код от автора" src="'+esc(x.image)+'">':'')+
    (x.payment?'<p class="source-payment">Реквизиты для поддержки:<br>'+esc(x.payment)+'</p>':'')+
    (x.qr?'<img alt="QR-код для поддержки из оригинала" src="'+esc(x.qr)+'">':'')+
    (x.phone?'<p>Номер из оригинала: <b>'+esc(x.phone)+'</b></p>':'')+'</div>').join("");
  return '<details class="shared-source-credits"><summary>Об авторе'+(credits.some(x=>x.qr||x.phone||x.payment)?' и поддержке':'')+'</summary><small>Сведения указаны автором или взяты из исходного файла. TestBind не проверяет реквизиты.</small>'+rows+'</details>';
}
