"use strict";

const HTML_LIMIT=12*1024*1024;
const safeDiagram=v=>typeof v==="string"&&v.length<=700000&&/^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(v);
function plainHTML(value){
  value=String(value??"");
  if(!/<[a-z][a-z0-9:-]*(?:\s|\/?>)|&(?:#\d+|#x[0-9a-f]+|[a-z][a-z0-9]+);/i.test(value))return value.trim();
  const t=document.createElement("template");
  t.innerHTML=value;
  t.content.querySelectorAll("script,style,iframe,object,noscript,svg").forEach(n=>n.remove());
  t.content.querySelectorAll("br,p,h1,h2,h3,h4,li,div,tr,section").forEach(n=>n.append("\n"));
  return t.content.textContent.trim();
}
// The public anatomy trainer embeds a strict JSON object, not an API.
// Read only that data. Never evaluate imported scripts or fetch HTML subresources.
function anatomyTrainer(doc,pageTitle){
  const scripts=[...doc.querySelectorAll("script:not([src])")];
  const candidates=scripts.flatMap(s=>{
    if(!["","text/javascript","application/javascript"].includes((s.getAttribute("type")??"").toLowerCase().trim()))return [];
    const m=s.textContent.match(/^\s*const\s+D\s*=\s*(\{[\s\S]*\})\s*;\s*$/u);
    if(!m)return [];
    try{const d=JSON.parse(m[1]);return Array.isArray(d?.title)&&Array.isArray(d?.files)&&Array.isArray(d?.tests)&&d?.imgs&&typeof d.imgs==="object"&&
      d.files.every(f=>typeof f?.name==="string"&&Array.isArray(f.q))?[d]:[];}catch{return [];}
  });
  if(candidates.length!==1)return null;
  const d=candidates[0];
  if(!d.files.length||d.files.length>120||!d.tests.length||d.tests.length>20||
     d.files.reduce((n,f)=>n+f.q.length,0)>4800)return null;
  const grades=thresholds=>{
    if(!Array.isArray(thresholds)||thresholds.length!==3||!thresholds.every((x,i)=>Number.isInteger(x)&&x>(thresholds[i-1]??0)&&x<=100))return null;
    return cleanImportedGrading([{min:0,grade:2},...thresholds.map((min,i)=>({min,grade:i+3}))]);
  };
  const entries=new Map(),bad=new Set();
  function convert(q){
    if(!q||!safeText(q.t)||!Array.isArray(q.o)||q.o.length<2||q.o.length>12||
      !q.o.every(safeText)||!Array.isArray(q.a)||!q.a.length||!q.a.every(k=>Number.isInteger(k)&&k>=1&&k<=q.o.length)||
      new Set(q.a).size!==q.a.length)return null;
    const image=typeof q.img==="string"&&q.img&&Object.hasOwn(d.imgs,q.img)?d.imgs[q.img]:null;
    if(q.img&&!safeDiagram(image))return null;
    // The original renders both prompt and options as literal text; preserve numbering and line breaks.
    return {question:q.t.trim(),options:q.o.map(x=>x.trim()),correct:q.a.map(k=>k-1),...(image?{image}:{})};
  }
  function idOf(q){return typeof q?.id==="string"&&q.id.length<=160&&q.id?q.id:Number.isSafeInteger(q?.id)?String(q.id):null;}
  let invalid=0;
  for(const file of d.files)for(const q of file.q){
    const id=idOf(q);if(id===null){invalid++;continue;}
    if(bad.has(id))continue;
    const row=convert(q);
    const existing=entries.get(id);
    if(!row||existing&&JSON.stringify(existing)!==JSON.stringify(row)){bad.add(id);entries.delete(id);continue;}
    if(!existing)entries.set(id,row);
  }
  if(!entries.size||entries.size>1200)return null;
  const title=creditText(d.title[1],80)||pageTitle;
  const plainId=x=>typeof x==="string"?x:Number.isSafeInteger(x)?String(x):null;
  const sections=[], topics=new Map();
  for(const f of d.files){
    // The original includes exam pools again in files; don't make those extra topic tests.
    if(Object.hasOwn(f,"pick"))continue;
    const name=creditText(f.name,80)||"Раздел "+(sections.length+1);
    const seen=new Set(), rows=[];
    for(const q of f.q){
      const id=idOf(q);
      if(!entries.has(id)||seen.has(id))continue;
      seen.add(id);
      const row={...entries.get(id),...questionBlockData(name)};
      rows.push(row);
      if(!topics.has(id))topics.set(id,row);
    }
    if(rows.length)sections.push({name,rows});
  }
  const bank=[...entries].map(([id,row])=>topics.get(id)??row);
  const exams=[];
  for(const t of d.tests){
    if(!t||!Array.isArray(t.groups)||!t.groups.length||t.groups.length>200||!Number.isInteger(t.total)||t.total<1||t.total>120)continue;
    const usedInExam=new Set(), examGroups=[];
    let count=0, ok=true;
    for(const g of t.groups){
      if(!g||!Array.isArray(g.ids)||!Number.isInteger(g.pick)||g.pick<1||g.pick>g.ids.length||g.ids.length>1200){ok=false;break;}
      const rows=[];
      for(const value of g.ids){
        const id=plainId(value);
        if(!entries.has(id)||usedInExam.has(id)){ok=false;break;}
        usedInExam.add(id);
        rows.push({...entries.get(id),block:"Блок "+(examGroups.length+1)});
      }
      if(!ok)break;
      count+=g.pick;examGroups.push({rows,pick:g.pick});
    }
    if(ok&&count===t.total)exams.push({name:"Экзамен · "+(creditText(t.name,58)||"часть "+(exams.length+1)),rows:examGroups.flatMap(g=>g.rows),
      exam:{count,groups:examGroups},grading:grades(t.grades)});
  }
  const institution=creditText(d.title[0],220);
  return {title,groups:[{name:"Все разделы",rows:bank},...exams,...sections],total:bank.length,skipped:bad.size+invalid,preferAll:true,
    grading:grades(d.grades),credits:institution?[{title,author:institution}]:[]};
}

function externalTrainer(raw){
  const t=document.createElement("template");
  t.innerHTML=raw;
  const title=t.content.querySelector("title")?.textContent?.trim().slice(0,80)||"Тест из HTML";
  const anatomy=anatomyTrainer(t.content,title);
  if(anatomy)return anatomy;
  for(const script of t.content.querySelectorAll("script:not([src])")){
    const code=script.textContent;
    let data;
    if(script.id==="trainer-data"&&script.type==="application/json")data=JSON.parse(code);
    else{
      const compact=code.match(/\bconst\s+encodedData\s*=\s*'([A-Za-z0-9+/=]+)'\s*;/);
      const parts=code.match(/\bconst\s+base64Segments\s*=\s*\[([^\]]+)\]\s*;/);
      if(!compact&&!parts)continue;
      const tokens=parts?.[1].match(/['"][A-Za-z0-9+/=]+['"]/g);
      if(parts&&(!tokens||parts[1].replace(/['"][A-Za-z0-9+/=]+['"]|[\s,]/g,"")))continue;
      const blob=compact?.[1]??tokens.map(s=>s.slice(1,-1)).join("");
      if(blob.length>HTML_LIMIT)throw Error("Этот тренажёр больше 12 МБ.");
      data=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Uint8Array.from(atob(blob),c=>c.charCodeAt(0))));
    }
    if(!data||typeof data!=="object")continue;
    const bank=[], groups=[], hierarchy=[];
    let skipped=0;
    function convert(q){
      if(!q||typeof q!=="object")return null;
      const id=q.imageId??q.finalPromptImageId;
      let image=id&&data.images&&Object.hasOwn(data.images,id)?data.images[id]:null;
      if(typeof image==="string"&&!image.startsWith("data:")){
        const mime=(q.imageMime??q.finalPromptImageMime)==="jpg"?"jpeg":(q.imageMime??q.finalPromptImageMime??"webp");
        image="data:image/"+mime+";base64,"+image;
      }
      if(id&&!safeDiagram(image))return null;
      const prompt=questionSourcePrompt(q.q??q.text??"");
      const question=prompt.question||(image?"Вопрос на изображении":"");
      if(!safeText(question))return null;
      const common={...prompt,question,...(image?{image}:{})};
      let special;
      if(q.type==="TYPE_TASK_IMAGE_POINT"&&Array.isArray(q.regions)){
        const regions=q.regions.map(r=>[...String(r).matchAll(/\((-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\)/g)].map(m=>[Number(m[1]),Number(m[2])]));
        special={...common,type:"point",regions};
      }
      if(q.type==="TYPE_TASK_CHOICE_ORDER"&&Array.isArray(q.items)){
        const steps=q.items.slice().sort((a,b)=>a.order-b.order).map(x=>plainHTML(x.text));
        special={...common,type:"order",steps};
      }
      if(q.type==="TYPE_TASK_CHOICE_COLLATION"&&Array.isArray(q.left)&&Array.isArray(q.right)){
        special={...common,type:"match",left:q.left.map(x=>({text:plainHTML(x.text),match:x.match})),right:q.right.map(plainHTML)};
      }
      if(special){try{return {...structuredTask(special),...safeQuestionMarkupData(common)}}catch{return null;}}
      if(["TYPE_TASK_ENTER_TEXT","TYPE_TASK_ENTER_NUM","TYPE_TASK_WORD"].includes(q.type)){
        const accepted=(Array.isArray(q.answer)?q.answer:[q.answer]).filter(v=>v!=null).map(plainHTML).filter(safeText).slice(0,20);
        return accepted.length?{...common,type:"free",accepted}:null;
      }
      const opts=new Map();
      const rawOptions=q.answers??q.options;
      if(!Array.isArray(rawOptions)||rawOptions.length<2||rawOptions.length>12)return null;
      for(let i=0;i<rawOptions.length;i++){
        const x=rawOptions[i], label=plainHTML(typeof x==="string"?x:x?.text);
        const key=Array.isArray(q.correct)?q.correct.includes(i):x?.correct===true;
        if(!label&&!key)continue;
        if(!safeText(label)||(opts.has(label)&&opts.get(label)!==key))return null;
        opts.set(label,key);
      }
      const options=[...opts.keys()],correct=options.flatMap((s,i)=>opts.get(s)?[i]:[]);
      return options.length>=2&&correct.length?{question,options,correct,...(image?{image}:{})}:null;
    }
    const htmlBlock=where=>questionBlockData(where.join(" / ").slice(-BLOCK_TITLE_LIMIT));
    function visit(node,path=[],parent=null){
      if(!node||typeof node!=="object")return [];
      if(path.length>12)throw Error("В HTML больше 12 уровней вложенности.");
      const name=String(node.title??"Раздел").trim().slice(0,80)||"Раздел", where=[...path,name];
      const branch={name,rows:[],children:[],fileParts:[]};
      const fileGroups=Array.isArray(node.fileGroups)?node.fileGroups:[];
      const children=Array.isArray(node.groups)?node.groups:[];
      const covered=new Set(fileGroups.flatMap(file=>Array.isArray(file?.questions)?file.questions.map(q=>JSON.stringify(q)):[]));
      const own=Array.isArray(node.questions)?node.questions.filter(q=>!covered.has(JSON.stringify(q))):[];
      const qs=own.flatMap(q=>{const v=convert(q);if(!v){skipped++;return []}return [{...v,...htmlBlock(where)}]});
      branch.rows=qs;
      const files=fileGroups.map(x=>{
        const rows=visit(x,where,branch.children);
        if(rows.length)branch.fileParts.push({branch:branch.children.at(-1),rows});
        return rows;
      }).filter(x=>x.length);
      const child=children.flatMap(x=>visit(x,where,branch.children));
      const all=[...qs,...child,...files.flat()];
      if(all.length&&parent)parent.push(branch);
      if(all.length&&all.length<=1200&&JSON.stringify(all).length<=1480000)
        groups.push({name:where.join(" / "),rows:all,...(files.length?{sample:files}:{})});
      else if(qs.length){
        let page=[],size=0,part=0;
        const flush=()=>{if(page.length)groups.push({name:where.join(" / ")+" · часть "+(++part),rows:page});page=[];size=0};
        for(const q of qs){const n=JSON.stringify(q).length+1;if(size+n>1450000||page.length>=1200)flush();page.push(q);size+=n}flush();
      }
      return all;
    }
    const sections=Array.isArray(data)?data:data?.sections;
    if(!Array.isArray(sections)||sections.length>400)continue;
    const nested=sections.some(s=>s&&(s.groups?.length||s.fileGroups?.length));
    for(const s of sections)bank.push(...visit(s,[],nested?hierarchy:null));
    const final=Array.isArray(data.finalQuestions)?data.finalQuestions.map(convert):null;
    const histo=Array.isArray(data)?sections.map(s=>s.questions?.map(q=>{const v=convert(q);return v?{...v,...htmlBlock([String(s.title??"Раздел")])}:null;}).filter(Boolean)??[]).filter(s=>s.length):null;
    if(!bank.length)continue;
    if(bank.length<=1200&&JSON.stringify(bank).length<=1480000)groups.unshift({name:"Все разделы",rows:bank});
    if(!groups.length)continue;
    return {title,groups,total:bank.length,skipped,preferAll:!final&&groups[0].rows===bank,final,histo,hierarchy:hierarchy.length?hierarchy:null};
  }
  return null;
}
const PDF_PAGE_LIMIT=180;
async function openLocalPdf(bytes){
  const lib=await import("./vendor/pdf/legacy/build/pdf.min.mjs");
  const base=new URL("./vendor/pdf/",location.href);
  lib.GlobalWorkerOptions.workerSrc=new URL("legacy/build/pdf.worker.min.mjs",base).href;
  return lib.getDocument({data:bytes,isEvalSupported:false,useSystemFonts:false,disableFontFace:true,
    enableXfa:false,cMapUrl:new URL("cmaps/",base).href,cMapPacked:true,isOffscreenCanvasSupported:false,
    maxImageSize:45000000,canvasMaxAreaInBytes:32000000});
}
function explainPdfError(e){
  return e?.name==="PasswordException"?new Error("PDF защищён паролем. Открой его и сохрани доступную копию."):e;
}
async function inspectPdfPages(bytes){
  const task=await openLocalPdf(bytes),pages=[];let total=0;
  try{
    const doc=await task.promise;
    if(doc.numPages>PDF_PAGE_LIMIT)throw Error("В PDF больше "+PDF_PAGE_LIMIT+" страниц. Раздели его на части.");
    for(let i=1;i<=doc.numPages;i++){
      const p=await doc.getPage(i),{items}=await p.getTextContent();
      const lines=[];let line="",prev=null;
      for(const x of items){
        if(typeof x.str!=="string")continue;
        if(line&&prev&&Math.abs(prev.transform[5]-x.transform[5])>Math.max(2,x.height*.4)){lines.push(line);line=""}
        if(line&&prev&&x.transform[4]-(prev.transform[4]+prev.width)>Math.max(.7,x.height*.13)&&!line.endsWith(" ")&&!x.str.startsWith(" "))line+=" ";
        line+=x.str;prev=x;
        if(x.hasEOL){lines.push(line);line="";prev=null}
      }
      if(line)lines.push(line);
      const text=lines.join("\n").trim();p.cleanup();
      pages.push({text,ocr:"",useOcr:false});
      total+=text.length;if(total>1500000)throw Error("В PDF слишком много текста. Раздели его на части.");
    }
    return pages;
  }catch(e){throw explainPdfError(e)}
  finally{await task.destroy().catch(()=>{})}
}
function pdfPageText(pages){
  return pages.map(p=>p.useOcr&&p.ocr?p.ocr:p.text||p.ocr).filter(Boolean).join("\n\n");
}
let lastDocumentNote="";
function readableXML(raw,which){
  if(/<!DOCTYPE|<!ENTITY/i.test(raw))throw Error("Документ с внешними определениями XML не поддерживается.");
  const x=new DOMParser().parseFromString(raw,"application/xml");
  if(x.getElementsByTagNameNS("*","parsererror").length)throw Error("Текстовая разметка повреждена.");
  let ns="*", names=["p","h","subtitle","v"];
  if(which==="odt"||which==="ods"){const name="urn:oasis:names:tc:opendocument:xmlns:office:1.0";ns="urn:oasis:names:tc:opendocument:xmlns:text:1.0";names=["p","h"];const body=x.getElementsByTagNameNS(name,"body")[0];if(!body)return "";return [...body.getElementsByTagNameNS(ns,"*")].filter(n=>names.includes(n.localName)).map(n=>n.textContent.trim()).filter(Boolean).join("\n")}
  if(which==="pptx"){ns="http://schemas.openxmlformats.org/drawingml/2006/main";names=["p"]}
  const scope=which==="fb2"?x.getElementsByTagNameNS("*","body")[0]:x;
  return scope?[...scope.getElementsByTagNameNS(ns,"*")].filter(n=>names.includes(n.localName)).map(n=>n.textContent.trim()).filter(Boolean).join("\n"):"";
}
// Compatibility adapter for the audited SGMU biochemistry trainer.
// Only JSON and a data-only edit table are read. Offsets are valid only for this
// exact hashed data revision. Never evaluate downloaded JavaScript.
async function biochemistryTrainer(raw){
  if(typeof raw!=="string"||raw.length>HTML_LIMIT||!raw.includes("const encodedProteinData"))return null;
  const t=document.createElement("template");t.innerHTML=raw;
  const candidates=[...t.content.querySelectorAll("script:not([src])")].map(s=>s.textContent.match(/^([\s\S]*?)\nlet currentRun = \[\];/))
    .filter(m=>m?.[1].includes("const colloquiums = ["));
  if(candidates.length!==1)return null;
  const src=candidates[0][1];
  if(await folderBankDigest(src)!=="ca591cfd35c3d86426c42d7fa270b20552abf6bab128d4f95905f4239cf1e990")
    throw Error("Эта редакция тренажёра по биохимии изменилась. Открой оригинал, чтобы не импортировать устаревшие ответы.");
  const recipe=[[[985298,19],[30,203468],null,[[38,-2,0,1,2],[43,-2,0,2,3],[44,-2,0,1,2,4],[49,-2,2,4],[138,-2,0,3,4],[158,-2,0,1,3],[166,-2,4,5]]],[[985363,22],[203528,67708],[31,32],[[7,-2,0,1,2,3,4],[16,-2,0],[22,-2,2],[55,-2,0,1,3,5],[60,-2,0,2]]],[[985430,35],[271272,133336],null,[[2,0,984714,25],[2,1,-1,0],[26,-2,1],[32,-2,0,1,2,3]]],[[985515,37],[404814,458660],null,[[70,-2,0,3],[115,-2,0,3]]],[[985605,39],[864067,113084],null,[[1,-2,0,1,2],[4,-2,0,3],[9,-2,1,3],[41,-2,0],[43,0,978573,31],[43,1,978644,48],[43,2,978732,28],[43,3,978800,23],[49,0,978976,91],[49,1,979107,93],[49,2,979240,79],[60,2,979559,57],[60,3,979656,79],[60,-2,1,2,3],[64,2,979888,117],[64,3,980045,80],[67,-2,1,2],[72,-2,0,1],[74,-1,980689,26],[74,0,980755,56],[74,2,980851,25],[74,3,980916,58],[108,0,981131,27],[108,1,981199,13],[108,2,981253,26],[108,3,981320,11],[108,4,981372,26],[117,0,981199,13],[117,1,981320,11],[117,3,981661,13],[131,-2,3,5],[156,0,982046,45],[156,1,982132,54],[156,3,982227,46],[156,4,982314,48],[164,-1,982508,86],[164,0,982635,7],[192,0,982799,55],[192,1,982895,68],[192,2,983004,62],[192,3,983107,69]]]];
  const take=([start,len])=>src.slice(start,start+len);
  const groups=recipe.map(([heading,encoded,drop,patches],section)=>{
    const data=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Uint8Array.from(atob(take(encoded)),c=>c.charCodeAt(0))));
    const source=section===4?data.questions.map(([,text,,correct,options])=>({text,options:options.map((text,i)=>({text,correct:correct.includes(i+1)}))})):data.questions;
    if(drop)source.splice(...drop);
    for(const [i,field,...value] of patches){
      const q=source[i];
      if(field===-2)q.options.forEach((x,j)=>{x.correct=value.includes(j)});
      else if(field===-1)q.text=take(value);
      else if(value[0]===-1)q.options[field].text=q.options[field].text.replace(/^6\s+/,"");
      else q.options[field].text=take(value);
    }
    const name=take(heading);
    const rows=source.map(q=>{
      const options=q.options.map(o=>o.text),correct=q.options.flatMap((o,i)=>o.correct===true?[i]:[]);
      if(!safeText(q.text)||options.length<2||options.length>12||!options.every(safeText)||!correct.length||q.image&&!safeDiagram(q.image))
        throw Error("В тренажёре найден неподдерживаемый вопрос. Открой оригинал, чтобы не потерять данные.");
      return {question:q.text,options,correct,...(q.image?{image:q.image}:{}),...questionBlockData(name)};
    });
    return {name,rows};
  });
  const title=creditText(t.content.querySelector("title")?.textContent,80)||"Тренажёр по биохимии";
  const bank=groups.flatMap(x=>x.rows);
  return {title,groups:[{name:"Все разделы",rows:bank},...groups],total:bank.length,skipped:0,preferAll:true,
    hierarchy:groups.map(g=>({...g,children:[],fileParts:[]})),
    grading:cleanImportedGrading([{min:0,grade:2},{min:60,grade:3},{min:80,grade:4},{min:90,grade:5}])};
}
