"use strict";

// Only a small, attribute-free formatting vocabulary is accepted. The same
// reader is included in the offline export, which can be edited independently.
function cleanQuestionMarkup(raw){
  if(typeof raw!=="string"||raw.length>20000||!raw.trim())return null;
  const template=document.createElement("template");template.innerHTML=raw;
  const output=document.createElement("div"), plain=[];
  const stable={b:"strong",strong:"strong",i:"em",em:"em",u:"u",s:"s",del:"s",sup:"sup",sub:"sub",code:"code",br:"br",p:"p",div:"div",ul:"ul",ol:"ol",li:"li",blockquote:"blockquote"};
  const forbidden=new Set(["script","style","noscript","template","iframe","object","embed","svg","math","button","input","textarea","select","audio","video"]);
  const blocks=new Set(["p","div","ul","ol","li","blockquote"]);
  let nodes=0,formatted=false;
  function visit(node,to,depth){
    if(++nodes>650||depth>24)throw Error("Слишком сложное оформление вопроса.");
    if(node.nodeType===3){to.append(document.createTextNode(node.data));plain.push(node.data);return;}
    if(node.nodeType!==1||node.namespaceURI!=="http://www.w3.org/1999/xhtml")return;
    const tag=node.localName;
    if(forbidden.has(tag))return;
    const accepted=Object.hasOwn(stable,tag)?stable[tag]:null;
    if(!accepted){for(const child of node.childNodes)visit(child,to,depth+1);return;}
    const el=document.createElement(accepted);
    formatted=true;to.append(el);
    if(accepted==="br"){plain.push("\n");return;}
    if(blocks.has(accepted))plain.push("\n");
    for(const child of node.childNodes)visit(child,el,depth+1);
    if(blocks.has(accepted))plain.push("\n");
  }
  try{for(const node of template.content.childNodes)visit(node,output,0);}catch{return null;}
  const text=plain.join("").replace(/\r\n?/g,"\n").replace(/[^\S\n]+\n/g,"\n").replace(/\n[^\S\n]+/g,"\n").replace(/\n{3,}/g,"\n\n").trim();
  return text.length&&text.length<=4000?{text,markup:formatted?output.innerHTML.trim():""}:null;
}
function questionSourcePrompt(source){
  if(typeof source!=="string")return {question:""};
  if(!/<[a-z][a-z0-9:-]*(?:\s|\/?>)|&(?:#\d+|#x[\da-f]+|[a-z][a-z0-9]+);/i.test(source))return {question:source.trim()};
  const clean=cleanQuestionMarkup(source);
  if(!clean)return {question:plainHTML(source)};
  return {question:clean.text,...(clean.markup?{questionMarkup:clean.markup}:{})};
}
function safeQuestionMarkupData(q,plain=q?.q??q?.question){
  if(!q?.questionMarkup||typeof plain!=="string")return {};
  const clean=cleanQuestionMarkup(q.questionMarkup);
  const squeezed=s=>s.replace(/\s+/gu," ").trim();
  return clean?.markup&&squeezed(clean.text)===squeezed(plain)?{questionMarkup:clean.markup}:{};
}
function questionLayout(q){
  const text=String(q?.q??q?.question??"");
  const encode=s=>String(s).replace(/[&<>]/g,c=>c==="&"?"&amp;":c==="<"?"&lt;":"&gt;");
  const legend=text.match(/(^|\s)([АA]\s*\+\s*\+\s*\+\s*,\s*Б\s*\+\s*\+\s*[-−]\s*,\s*В\s*\+\s*[-−]\s*[-−]\s*,\s*Г\s*[-−]\s*\+\s*[-−]\s*,\s*Д\s*[-−]\s*[-−]\s*[-−])(?=\s|$)/u);
  if(legend){
    const start=text.slice(0,legend.index).trim();
    const end=text.slice(legend.index+legend[0].length).trim();
    if(start&&end)return {rich:true,html:
      '<div class="question-instruction">'+encode(start)+'</div><div class="question-scheme">'+
      legend[2].split(",").map(line=>'<strong>'+encode(line.trim())+'</strong>').join("")+
      '</div><div class="question-statement"><em>'+encode(end)+'</em></div>'};
  }
  const markup=safeQuestionMarkupData(q,text).questionMarkup;
  return {rich:Boolean(markup||text.includes("\n")),html:markup??encode(text),literal:!markup};
}
function drawQuestionLayout(element,model){
  const layout=questionLayout(model);
  element.classList.add("question-layout");
  element.classList.toggle("question-layout-rich",layout.rich);
  element.classList.toggle("question-layout-literal",Boolean(layout.literal));
  element.innerHTML=layout.html;
}
