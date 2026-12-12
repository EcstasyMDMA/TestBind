"use strict";

const naturalIndex=(n,max)=>Number.isInteger(n)&&n>=0&&n<max;
function checkedImageList(images,length){
  if(images==null)return null;
  if(!Array.isArray(images)||images.length!==length||!images.every(v=>v===null||safeDiagram(v)))throw Error("Некорректные изображения в вариантах ответа.");
  return images;
}
const textOrImage=(s,image)=>typeof s==="string"&&s.length<=4000&&(s.trim().length>0||!!image);
const optionCaption=o=>o.label||("Изображение "+(o.k+1));
const matchRightCaption=(q,k)=>q.right[k]||("Изображение "+(q.matchOrder?.indexOf(k)>=0?q.matchOrder.indexOf(k)+1:k+1));
function quizImageHTML(image,alt,cls){
  return image?'<img loading="lazy" decoding="async" class="'+cls+'" src="'+esc(image)+'" alt="'+esc(alt)+'">':"";
}
function matchGrade(q,picked,key){
  if(picked===key)return true;
  return !q.rightImages?.[key]&&!q.rightImages?.[picked]&&q.right[picked]===q.right[key];
}
function structuredTask(q){
  if(!["point","order","match"].includes(q?.type))return null;
  if(!safeText(q.question)||(q.image!=null&&!safeDiagram(q.image)))throw Error("Неверный текст или изображение специального задания.");
  const output={type:q.type,question:q.question.trim(),...(q.image?{image:q.image}:{})};
  if(q.type==="point"){
    const coordinate=n=>typeof n==="number"&&Number.isFinite(n)&&Math.abs(n)<=100000;
    if(!q.image||!Array.isArray(q.regions)||!q.regions.length||q.regions.length>40||
      !q.regions.every(r=>Array.isArray(r)&&r.length>=3&&r.length<=100&&r.every(p=>Array.isArray(p)&&p.length===2&&p.every(coordinate))))
      throw Error("Нет корректной активной области на изображении.");
    output.regions=q.regions;
  }
  if(q.type==="order"){
    if(!Array.isArray(q.steps)||q.steps.length<2||q.steps.length>40||!q.steps.every(safeText))throw Error("Нет корректной последовательности.");
    output.steps=q.steps.map(v=>v.trim());
  }
  if(q.type==="match"){
    if(!Array.isArray(q.right)||!q.right.length||q.right.length>40||
      !Array.isArray(q.left)||!q.left.length||q.left.length>40)
      throw Error("Нет корректных пар для сопоставления.");
    const rightImages=checkedImageList(q.rightImages,q.right.length);
    if(!q.right.every((txt,i)=>textOrImage(txt,rightImages?.[i]))||
      !q.left.every(e=>e&&naturalIndex(e.match,q.right.length)&&(e.image==null||safeDiagram(e.image))&&textOrImage(e.text,e.image)))
      throw Error("В каждой паре нужен текст или изображение и верный индекс.");
    output.left=q.left.map(e=>({text:e.text.trim(),match:e.match,...(e.image?{image:e.image}:{})}));
    output.right=q.right.map(txt=>txt.trim());
    if(rightImages?.some(Boolean))output.rightImages=rightImages;
  }
  return output;
}
function pointInRegion(x,y,ps){
  let inside=false;
  for(let i=0,j=ps.length-1;i<ps.length;j=i++){
    const [ax,ay]=ps[j],[bx,by]=ps[i], cross=(x-ax)*(by-ay)-(y-ay)*(bx-ax);
    if((ax!==bx||ay!==by)&&Math.abs(cross)<1e-5&&x>=Math.min(ax,bx)&&x<=Math.max(ax,bx)&&y>=Math.min(ay,by)&&y<=Math.max(ay,by))return true;
    if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax)inside=!inside;
  }
  return inside;
}
function gradeSpecial(q,sel){
  if(!sel?.size)return "blank";
  const values=[...sel];
  if(q.type==="point"){
    const [x,y]=String(values[0]).split(",").map(Number);
    return q.regions.some(p=>pointInRegion(x,y,p))?"good":"bad";
  }
  if(q.type==="order")return values.length===q.steps.length&&values.every((n,i)=>q.steps[n]===q.steps[i])?"good":"bad";
  const map=new Map(values.map(v=>v.split(":").map(Number)));
  const right=q.left.filter((a,i)=>map.has(i)&&matchGrade(q,map.get(i),a.match)).length;
  return right===q.left.length?"good":right?"partial":"bad";
}
function drawPointTask(holder,q,selected,checked,onSet){
  const img=document.createElement("img");img.alt="Изображение для отметки ответа";img.src=q.image;img.draggable=false;
  const canvas=document.createElement("div");canvas.className="point-canvas";canvas.tabIndex=checked?-1:0;
  canvas.setAttribute("role","group");canvas.setAttribute("aria-label","Нажми на нужную область изображения. С клавиатуры используй стрелки и Enter.");
  const mark=document.createElement("span");mark.className="point-mark";mark.hidden=true;
  const label=document.createElement("small");label.className="point-label";label.setAttribute("aria-live","polite");
  const point=selected?[...selected][0].split(",").map(Number):null;let keyboard=null;
  function paint(x,y){
    if(!img.naturalWidth||!img.naturalHeight)return;
    mark.hidden=false;mark.style.left=x/img.naturalWidth*100+"%";mark.style.top=y/img.naturalHeight*100+"%";
  }
  function place(x,y,fromUser){
    const px=Math.round(x*100)/100,py=Math.round(y*100)/100;
    paint(px,py);if(fromUser&&typeof playTouchClick==="function")playTouchClick(true);onSet(new Set([px+","+py]));label.textContent="Точка выбрана.";
  }
  function onLoad(){
    if(point){paint(...point);label.textContent="Точка выбрана."}
    if(!checked||!img.naturalWidth)return;
    const ns="http://www.w3.org/2000/svg", overlay=document.createElementNS(ns,"svg");
    overlay.setAttribute("viewBox","0 0 "+img.naturalWidth+" "+img.naturalHeight);overlay.setAttribute("aria-hidden","true");overlay.classList.add("point-regions");
    for(const p of q.regions){const shape=document.createElementNS(ns,"polygon");shape.setAttribute("points",p.map(x=>x.join(",")).join(" "));shape.setAttribute("vector-effect","non-scaling-stroke");overlay.append(shape)}
    canvas.insertBefore(overlay,mark);
  }
  img.addEventListener("load",onLoad,{once:true});
  canvas.append(img,mark);holder.append(canvas,label);
  if(!checked){
    canvas.onclick=e=>{if(!img.naturalWidth)return;const rect=img.getBoundingClientRect();place((e.clientX-rect.left)*img.naturalWidth/rect.width,(e.clientY-rect.top)*img.naturalHeight/rect.height,e.isTrusted);};
    canvas.onkeydown=e=>{
      if(!img.naturalWidth||!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Enter"," "].includes(e.key))return;e.preventDefault();
      keyboard??=point??[img.naturalWidth/2,img.naturalHeight/2];
      if(e.key==="Enter"||e.key===" "){place(...keyboard,e.isTrusted);return}
      const step=e.shiftKey?1:Math.max(1,Math.round(img.naturalWidth/45));
      keyboard=[Math.min(img.naturalWidth,Math.max(0,keyboard[0]+(e.key==="ArrowLeft"?-step:e.key==="ArrowRight"?step:0))),
        Math.min(img.naturalHeight,Math.max(0,keyboard[1]+(e.key==="ArrowUp"?-step:e.key==="ArrowDown"?step:0)))];paint(...keyboard);
    };
  }
}
function drawStructured(q,sel,checked,onSet){
  const e=$("#structured-response");if(!e)return;
  if(q.type==="point"){drawPointTask(e,q,sel.size?sel:null,checked,onSet);return}
  if(q.type==="order"){
    let data=sel.size?[...sel]:q.orderSeed;
    function draw(focusIndex,dir){
      e.replaceChildren();
      for(const [i,index] of data.entries()){
        const row=document.createElement("div");row.className="task-row";
        const text=document.createElement("span");text.textContent=(i+1)+". "+q.steps[index];row.append(text);
        if(!checked)for(const d of [-1,1]){
          const b=document.createElement("button");b.type="button";b.textContent=d===-1?"↑":"↓";
          b.setAttribute("aria-label","Пункт "+(i+1)+(d===-1?" выше":" ниже"));
          b.dataset.move=i+":"+d;b.disabled=i+d<0||i+d>=data.length;
          b.onclick=()=>{data=data.slice();[data[i],data[i+d]]=[data[i+d],data[i]];onSet(new Set(data));draw(i+d,d)};row.append(b);
        }else row.classList.add(q.steps[index]===q.steps[i]?"task-good":"task-bad");
        e.append(row);
      }
      if(!checked&&!sel.size){const confirm=document.createElement("button");confirm.textContent="Оставить этот порядок";confirm.onclick=()=>{onSet(new Set(data));confirm.remove()};e.append(confirm)}
      if(checked){const key=document.createElement("small");key.textContent="Верный порядок: "+q.steps.join(" → ");e.append(key)}
      if(focusIndex!=null)e.querySelector('[data-move="'+focusIndex+':'+dir+'"]:not(:disabled)')?.focus();
    }
    draw();return;
  }
  const picked=new Map([...sel].map(x=>x.split(":").map(Number)));
  const hasImages=Boolean(q.rightImages?.some(Boolean));
  const numbered=k=>hasImages?(q.matchOrder.indexOf(k)+1)+". "+(q.right[k]||"Изображение"):q.right[k];
  if(hasImages){
    const gallery=document.createElement("section");gallery.className="quiz-match-gallery";
    gallery.setAttribute("aria-label","Варианты для сопоставления");
    for(const k of q.matchOrder){
      const fig=document.createElement("figure");fig.className="quiz-picture-card";
      fig.innerHTML=quizImageHTML(q.rightImages[k],"","quiz-option-image");
      const cap=document.createElement("figcaption");cap.textContent=numbered(k);
      fig.append(cap);gallery.append(fig);
    }
    const intro=document.createElement("small");intro.textContent="Выбери номер подходящего варианта для каждого пункта.";
    e.append(intro,gallery);
  }
  for(const [i,a] of q.left.entries()){
    const row=document.createElement("label");row.className="task-row match-row";
    const text=document.createElement("span");text.textContent=a.text||("Пункт "+(i+1));
    const select=document.createElement("select");select.setAttribute("aria-label","Пара: "+text.textContent);select.add(new Option("Выбрать пару",""));
    for(const k of q.matchOrder)select.add(new Option(numbered(k),k));
    select.value=picked.has(i)?String(picked.get(i)):"";select.disabled=checked;
    select.onchange=()=>{if(select.value==="")picked.delete(i);else picked.set(i,Number(select.value));onSet(new Set([...picked].map(([n,k])=>n+":"+k)));};
    row.append(text);
    if(a.image)row.insertAdjacentHTML("beforeend",quizImageHTML(a.image,"Иллюстрация к пункту "+(i+1),"quiz-option-image"));
    row.append(select);
    if(checked){
      row.classList.add(matchGrade(q,picked.get(i),a.match)?"task-good":"task-bad");
      const hint=document.createElement("small");hint.textContent="Верно: "+numbered(a.match);row.append(hint);
    }
    e.append(row);
  }
}

function describeAnswer(q,choice,correct=false){
  if(q.type==="point")return correct?"См. область на изображении":choice?.size?"Точка на изображении":"";
  if(q.type==="order")return (correct?q.steps:[...(choice??[])].map(i=>q.steps[i])).join(" → ");
  if(q.type==="match"){
    const m=correct?q.left.map((l,i)=>[i,l.match]):[...(choice??[])].map(s=>s.split(":").map(Number));
    return m.map(([i,k])=>(q.left[i].text||("Пункт "+(i+1)))+" → "+matchRightCaption(q,k)).join("; ");
  }
  return q.free?(correct?q.accepted:[...(choice??[])]).join("; "):q.options.filter(x=>correct?q.correct.includes(x.k):choice?.has(x.k)).map(optionCaption).join("; ");
}
function appendReviewDiagrams(all){
  if(!showReview)return;
  const rows=root.querySelectorAll(".review-list > li");
  for(const [i,{q,sel}] of all.entries()){
    const li=rows[i];if(!li)continue;
    if(q.type==="point"){drawPointTask(li,q,sel,true,()=>{});continue;}
    li.insertAdjacentHTML("beforeend",quizImageHTML(q.image,"Иллюстрация к вопросу","quiz-diagram"));
    li.insertAdjacentHTML("beforeend",quizImageHTML(q.answerImage,"Иллюстрация к верному ответу","quiz-answer-image"));
    const pics=[];
    if(q.type==="match"){
      for(const [n,e] of q.left.entries())if(e.image)pics.push({image:e.image,caption:e.text||("Пункт "+(n+1))});
      const selected=new Set([...(sel??[])].map(v=>Number(v.split(":")[1])));
      const keys=new Set(q.left.map(e=>e.match));
      q.rightImages?.forEach((image,k)=>{if(image&&(selected.has(k)||keys.has(k)))pics.push({image,caption:(keys.has(k)?"Верно: ":"Выбрано: ")+matchRightCaption(q,k)});});
    }else if(!q.free){
      for(const o of q.options)if(o.image&&(sel?.has(o.k)||q.correct.includes(o.k)))pics.push({image:o.image,caption:(q.correct.includes(o.k)?"Верно: ":"Выбрано: ")+optionCaption(o)});
    }
    if(!pics.length)continue;
    const gallery=document.createElement("div");gallery.className="quiz-match-gallery";
    for(const {image,caption} of pics){
      const fig=document.createElement("figure");fig.className="quiz-picture-card";
      fig.innerHTML=quizImageHTML(image,"","quiz-option-image");
      const cap=document.createElement("figcaption");cap.textContent=caption;fig.append(cap);gallery.append(fig);
    }
    li.append(gallery);
  }
}
