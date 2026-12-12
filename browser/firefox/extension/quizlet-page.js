"use strict";

// Executed only on demand in the active tab, in an isolated world. No requests,
// page state, accounts or hidden flashcards: read the rendered terms list only.
function readQuizletPage(){
  if(location.protocol!=="https:"||!/(^|\.)quizlet\.com$/i.test(location.hostname))return {kind:"other"};
  if(!/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?\d+(?:\/|$)/i.test(location.pathname))return {kind:"not-set"};
  const textVisible=e=>{
    if(!e||!e.getClientRects().length||e.closest("[hidden],[inert],[aria-hidden=true]"))return false;
    if(e.checkVisibility&&!e.checkVisibility({opacityProperty:true,visibilityProperty:true,checkOpacity:true,checkVisibilityCSS:true}))return false;
    const cs=getComputedStyle(e);
    return cs.visibility==="visible"&&cs.opacity!=="0";
  };
  const find=(box,selector)=>Array.from(box.querySelectorAll(selector)).find(textVisible);
  const clean=e=>e?.innerText.replace(/\r\n?/g,"\n").trim()??"";
  const list=Array.from(document.querySelectorAll('[data-testid="terms-list"]')).find(textVisible);
  const current=':scope > .SetPageTermsList-term, :scope > [aria-label="Term"], :scope > [data-testid="set-page-term"]';
  const legacy='[data-testid="term-card"],[data-testid="flashcard-row"],[data-testid="set-page-term"],.SetPageTerm';
  const rows=list?Array.from(list.querySelectorAll(current)):Array.from(document.querySelectorAll(legacy));
  const pairs=[],seen=new Set();
  let rendered=0,skipped=0,images=0,limited=false,chars=0;
  const limit=260000;
  for(const row of rows){
    if(!textVisible(row))continue;
    rendered++;
    if(row.querySelector("img"))images++;
    const sides=Array.from(row.querySelectorAll('[data-testid="set-page-term-card-side"]')).filter(textVisible);
    const x=sides.length===2?find(sides[0],".TermText,[data-testid='term-text']"):find(row,"[data-testid='term-text'],[data-testid='term-word'],.SetPageTerm-wordText,.SetPageTerm-wordText_i");
    const y=sides.length===2?find(sides[1],".TermText,[data-testid='definition-text']"):find(row,"[data-testid='definition-text'],[data-testid='term-definition'],.SetPageTerm-definitionText,.SetPageTerm-definitionText_i");
    const pair=[clean(x),clean(y)];
    if(x===y||!pair.every(s=>s&&s.length<=4000)){skipped++;continue;}
    const key=JSON.stringify(pair);
    if(seen.has(key)){skipped++;continue;}
    if(pairs.length>=1200||chars+key.length>limit){limited=true;continue;}
    seen.add(key);pairs.push(pair);chars+=key.length;
  }
  const title=clean(find(document,"h1")).slice(0,80);
  const nearby=list?.parentElement;
  const more=!!nearby&&Array.from(nearby.querySelectorAll("button")).some(b=>textVisible(b)&&
    /^(see more|show more|load more|показать ещё|показать еще|показать больше|ещё|еще)$/i.test(clean(b)));
  return {kind:"quizlet",pairs,rendered,skipped,images,limited,more,title};
}
