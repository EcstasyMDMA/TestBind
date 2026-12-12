"use strict";

function cleanImportedGrading(rows){
  if(!Array.isArray(rows)||!rows.length||rows.length>16)return null;
  const scale=[], seen=new Set();
  for(const row of rows){
    if(!row||typeof row.min!=="number"||!Number.isFinite(row.min)||row.min<0||row.min>100||seen.has(row.min))return null;
    let grade=(typeof row.grade==="string"||typeof row.grade==="number")?String(row.grade).trim():"";
    let message=typeof row.message==="string"?row.message.trim():"";
    if(grade.length>140||message.length>1500||!(grade||message))return null;
    if(/^[\u0000-\u001F\u007F]/u.test(grade))return null;
    seen.add(row.min);scale.push({min:row.min,grade,message});
  }
  return scale.sort((a,b)=>b.min-a.min);
}
function presentImportedGrade(scale,correct,total){
  if(!scale?.length)return null;
  const percent=total?Math.round(100*correct/total):0;
  return scale.find(rule=>percent>=rule.min)??null;
}
function extractTestGrading(html){
  try{
    const t=document.createElement("template");t.innerHTML=html;
    const tags=t.content.querySelectorAll('script[type="application/json"]#cards-grading,script[type="application/json"]#testbind-grading');
    if(tags.length>1)return null;
    if(tags.length===1)return cleanImportedGrading(JSON.parse(tags[0].textContent));
    return cleanImportedGrading(extractHtmlGrading(html));
  }catch{return null;}
}
function drawTestGrade(target,scale,correct,total,early=false){
  const row=presentImportedGrade(scale,correct,total);
  if(!target||!row)return;
  target.hidden=false;
  const title=row.grade?"Оценка: "+row.grade:"";
  const covers=row.message===title||row.grade&&row.message.toLowerCase().includes(("оценка "+row.grade).toLowerCase());
  if(title&&!covers){const h=document.createElement("strong");h.textContent=title;target.append(h);}
  if(row.message){
    const text=document.createElement("p");text.textContent=row.message;target.append(text);
  }
  if(early){
    const note=document.createElement("small");note.textContent=total?"Оценка по отвеченным вопросам: "+total+".":"Оценка за попытку без ответов.";target.append(note);
  }
}
