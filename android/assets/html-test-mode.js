"use strict";

function importHTMLTest(raw){
  if(raw.length>1500000)throw Error("HTML-тест превышает допустимый размер текста.");
  // A template has inert contents: nothing imported is attached to the live DOM.
  const template=document.createElement("template");
  template.innerHTML=raw;
  const content=template.content;
  const payloads=content.querySelectorAll('script[type="application/json"]#cards-test');
  if(payloads.length>1)throw Error("В HTML найдено несколько блоков cards-test. Оставь один.");
  if(payloads.length===1){
    const text=payloads[0].textContent.trim();
    const parsed=parse(text);
    if(parsed.type!=="quiz")throw Error("В блоке cards-test нужен JSON-массив вопросов.");
    const items=parsed.items.map(serializeQuestion);
    return JSON.stringify(isStoredCards(parsed)?{...cardMeta(parsed),questions:items,...(parsed.credits?.length?{credits:parsed.credits}:{})}:items);
  }
  const blocks=[...content.querySelectorAll("[data-quiz-question]")];
  if(!blocks.length)throw Error("Нет читаемого ключа. Нужен JSON-блок cards-test либо вопросы с атрибутами data-quiz-question и data-correct. Код чужой страницы не запускается.");
  const text=el=>{
    if(!el)return "";
    const copy=el.cloneNode(true);
    copy.querySelectorAll("script,style,noscript,svg,iframe,object").forEach(x=>x.remove());
    return copy.textContent.replace(/\s+/g," ").trim();
  };
  const draft=blocks.map((b,i)=>{
    const prompt=b.querySelector("[data-prompt],h2,h3,legend");
    const layout=prompt?cleanQuestionMarkup(prompt.innerHTML):null;
    const question=layout?.text??text(prompt);
    const opts=[...b.querySelectorAll("[data-option]")].filter(x=>x.closest("[data-quiz-question]")===b);
    const correct=opts.flatMap((x,k)=>x.getAttribute("data-correct")==="true"?[k]:[]);
    if(!question||!correct.length)throw Error("Вопрос "+(i+1)+": не найден текст или отметка data-correct=\"true\".");
    const explanation=text(b.querySelector("[data-explanation]"));
    const block=b.closest("[data-block]")?.getAttribute("data-block");
    return {question,...(layout?.markup?{questionMarkup:layout.markup}:{}), options:opts.map(text), correct, ...(explanation?{explanation}:{}),...questionBlockData(block)};
  });
  const result=JSON.stringify(draft,null,2);parse(result);
  return result;
}
function generationCount(){
  const raw=$("#count").value.trim();
  const i=Number(raw);
  if(!raw||!Number.isInteger(i)||i<1||i>120)throw Error("Укажи целое число от 1 до 120 для черновика.");
  return i;
}
function showBankSize(){
  const t=$("#ticket-choice").value;
  const n=deck.filter(q=>!t||q.section===t).length;
  $("#bank-size").textContent=n?"Доступно вопросов: "+n+". Количество можно выбрать при запуске.":"Количество вопросов выбирается при запуске.";
}
function bindMobileLayout(){
  $("#ticket-choice").onchange=showBankSize;
  showBankSize();
  for(const a of document.querySelectorAll("[data-workspace]")){
    a.onclick=()=>{
      const section=$("#"+a.dataset.workspace);
      section.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"start"});
      section.focus({preventScroll:true});
    };
  }
}
