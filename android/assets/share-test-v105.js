"use strict";

const hasNativeTestShare=()=>typeof globalThis.CardsHtml?.shareGenerated==="function";
const portableFileName=s=>String(s??"").replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g,"_").replace(/\.(?:x?html?|json)$/i,"").trim().slice(0,95)||"Тест";
let portableTestTemplate;
function portableQuestions(entry){
  // Normalize against the existing parser and export only the selected deck.
  return parse(JSON.stringify(entry.questions)).items.map(serializeQuestion);
}
function makePortableJSON(entry){
  // Keep the compact array supported by the existing import flow, including on older builds.
  const questions=portableQuestions(entry),grading=cleanImportedGrading(entry.grading),credits=entryTestCredits(entry);
  const cards=isStoredCards(entry);
  const text=JSON.stringify(cards||grading||credits.length?{questions,...(cards?cardMeta(entry):{}),...(grading?{grading}:{}),...(credits.length?{credits}:{})}:questions);
  if(text.length>1500000)throw Error("JSON больше 1,5 млн символов. Раздели тест на несколько наборов.");
  return new File([text+"\n"],portableFileName(entry.name)+".json",{type:"application/json"});
}
async function makePortableTest(entry){
  if(isStoredCards(entry))return makePortableCards(entry);
  const items=portableQuestions(entry);
  if(!portableTestTemplate){
    const res=await fetch("./shared-test-template.html",{credentials:"omit"});
    if(!res.ok)throw Error("Не удалось открыть шаблон HTML.");
    portableTestTemplate=await res.text();
  }
  const safeEmbedded=value=>JSON.stringify(value).replace(/[<>&]/g,s=>"\\u"+s.charCodeAt(0).toString(16).padStart(4,"0"));
  const data=safeEmbedded(items),grade=safeEmbedded(cleanImportedGrading(entry.grading));
  const plan=planShortAttempt.toString()+"\n"+shortAttemptHint.toString()+"\n"+presentImportedGrade.toString()+"\n"+[cleanQuestionMarkup,safeQuestionMarkupData,questionLayout,drawQuestionLayout].map(fn=>fn.toString()).join("\n");
  const credits=entryTestCredits(entry);
  const fields={TITLE:esc(entry.name),BANK:data,GRADE:grade,PLAN:plan,CREDITS:safeEmbedded(credits),CREDIT_MARKUP:portableTestCreditsMarkup(credits)};
  const text=portableTestTemplate.replace(/%%(TITLE|BANK|PLAN|GRADE|CREDITS|CREDIT_MARKUP)%%/g,(_,tag)=>fields[tag]);
  return new File([text],portableFileName(entry.name)+".html",{type:"text/html"});
}
async function encodeSharedFile(file){
  if(!file.size||file.size>HTML_LIMIT)throw Error("Файл больше 12 МБ.");
  const arr=new Uint8Array(await file.arrayBuffer());const buffer=[];
  for(let i=0;i<arr.length;i+=16384)buffer.push(String.fromCharCode(...arr.subarray(i,i+16384)));
  return btoa(buffer.join(""));
}
function testShareButton(entry){
  const native=hasNativeTestShare();
  const options=document.createElement("details");options.className="test-share-options";
  const label=document.createElement("summary");label.textContent=native?"Поделиться":"Скачать";
  options.append(label);
  const formats=document.createElement("div");formats.className="test-share-formats";
  for(const [format,hint] of [["HTML","Открыть в браузере"],["JSON","Импортировать в приложение"]]){
    const button=document.createElement("button");button.type="button";
    button.textContent=format+" · "+hint;
    button.onclick=async()=>{
      if(options.dataset.busy)return;
      options.dataset.busy="true";button.disabled=true;
      const status=$("#library-status");if(status){status.textContent="";status.classList.remove("error");}
      try{
        const saved=await hydrateStoredTest(entry);
        const file=format==="JSON"?makePortableJSON(saved):await makePortableTest(saved);
        if(native){
          const problem=globalThis.CardsHtml.shareGenerated(file.name,await encodeSharedFile(file));
          if(problem)throw Error(problem);
        }else{
          downloadTestFile(file);
          if(status)status.textContent=format==="JSON"?"JSON передан на скачивание. Добавь его через «Импорт».":"HTML передан на скачивание. Его можно открыть в браузере.";
        }
        options.open=false;
      }catch(e){if(status){status.textContent=e.message||"Не удалось подготовить файл.";status.classList.add("error");}}
      finally{delete options.dataset.busy;button.disabled=false;}
    };
    formats.append(button);
  }
  options.append(formats);return options;
}
