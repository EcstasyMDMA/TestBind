"use strict";
const api=globalThis.browser??globalThis.chrome;
const url=api.runtime.getURL("index.html");
document.querySelector("#quizletLogin").onclick=async()=>{
  try{await api.tabs.create({url:"https://quizlet.com/login"});window.close()}
  catch{document.querySelector("#note").textContent="Не удалось открыть Quizlet. Открой quizlet.com в браузере."}
};
document.querySelector("#open").onclick=async()=>{await api.tabs.create({url});window.close()};
document.querySelector("#selected").onclick=()=>transfer(false);
document.querySelector("#quizlet").onclick=()=>transfer(true);
async function transfer(fromQuizlet){
  const note=document.querySelector("#note");
  const button=document.querySelector(fromQuizlet?"#quizlet":"#selected");
  if(button.disabled)return;
  button.disabled=true;
  note.textContent=fromQuizlet?"Проверяю открытый набор…":"Читаю выделение…";
  try{
    const [tab]=await api.tabs.query({active:true,currentWindow:true});
    if(tab?.id==null)throw Error("Не удалось найти активную вкладку.");
    const [result]=await api.scripting.executeScript({target:{tabId:tab.id},func:fromQuizlet?readQuizletPage:()=>window.getSelection()?.toString().trim()??""});
    const payload=result?.result;
    if(fromQuizlet&&payload?.kind!=="quizlet"){note.textContent="Открой страницу конкретного набора на quizlet.com, затем снова нажми импорт.";return;}
    if(fromQuizlet&&!payload?.pairs?.length){note.textContent="Не нашла доступных текстовых пар. Если набор закрыт, войди на самом Quizlet, открой список терминов и повтори импорт.";return;}
    const text=fromQuizlet?payload.pairs.map(x=>x.map(v=>'"'+v.replace(/"/g,'""')+'"').join("\t")).join("\n"):payload;
    if(!text){note.textContent="Сначала выдели текст на странице.";return}
    if(text.length>300000){note.textContent="Выдели меньше текста.";return}
    const id=Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,"0")).join("");
    const key="transfer-"+id;
    const previous=await api.storage.local.get(null);
    const expired=Object.keys(previous).filter(k=>k.startsWith("transfer-")&&Date.now()-(previous[k]?.at??0)>300000);
    if(expired.length)await api.storage.local.remove(expired);
    const set=fromQuizlet?{title:payload.title,count:payload.pairs.length,skipped:payload.skipped,images:payload.images,limited:payload.limited,more:payload.more}:null;
    await api.storage.local.set({[key]:{text,at:Date.now(),quizlet:fromQuizlet,set}});
    try{await api.tabs.create({url:url+"?transfer="+id});}catch(e){await api.storage.local.remove(key);throw e}
    window.close();
  }catch{note.textContent=fromQuizlet?
    "Не удалось прочитать вкладку. Открой набор Quizlet в обычной вкладке и нажми значок TestBind там.":
    "На этой вкладке не удалось прочитать выделение. Можно вставить текст в тренажёр вручную.";
  }finally{button.disabled=false;}
};
