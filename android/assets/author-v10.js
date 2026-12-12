"use strict";

const AUTHOR_LIMIT=12;
let authorName="", authorCreator="", authorCreatorDetails=null, authorImage=null, authorAnswerImage=null, authorRegions=[], authorPairRows=[], authorLoaders=0, authorEditStart="", authorLastType="single";
const questionType=q=>q.type||((q.correct?.length??0)<=1?"single":"multi");
const authorLabels={single:"Один верный",multi:"Несколько верных",free:"Свободный ответ",match:"Сопоставление",point:"Место на картинке",order:"Порядок действий",oral:"Устный билет"};

function authorStatus(message,bad=false){
  const n=$("#author-status");if(!n)return;
  n.textContent=message;n.classList.toggle("error",bad);
}
function authorField(type,description){
  const e=document.createElement("input");e.type="text";e.maxLength=4000;
  e.placeholder=description;e.value=type??"";e.setAttribute("aria-label",description);return e;
}
async function authorImageData(file,{sharp=false}={}){
  if(!file||file.size>12*1024*1024)throw Error("Выбери картинку до 12 МБ.");
  const url=URL.createObjectURL(file), image=new Image();
  try{
    image.src=url;await image.decode();
    if(!image.naturalWidth||!image.naturalHeight)throw Error("Пустое изображение.");
    const canvas=document.createElement("canvas");
    const factor=Math.min(1,(sharp?1120:1600)/Math.max(image.naturalWidth,image.naturalHeight));
    canvas.width=Math.max(1,Math.round(image.naturalWidth*factor));
    canvas.height=Math.max(1,Math.round(image.naturalHeight*factor));
    for(let i=0;i<5;i++){
      const ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
      if(sharp){
        const png=canvas.toDataURL("image/png");
        if(creatorImageValue(png))return png;
      }
      const data=canvas.toDataURL("image/webp",.88-i*.08);
      if(safeDiagram(data)&&data.length<=(sharp?160000:320000))return data;
      canvas.width=Math.max(1,Math.round(canvas.width*.8));canvas.height=Math.max(1,Math.round(canvas.height*.8));
    }
    throw Error("Не получилось уменьшить изображение. Попробуй более компактный файл.");
  }catch(e){if(e.name==="EncodingError")throw Error("Картинка не открылась. Попробуй PNG, JPEG или WebP.");throw e}
  finally{URL.revokeObjectURL(url)}
}
function pictureField(caption,value,onchange,{preview=true,onBusy=()=>{},encode=authorImageData,report=authorStatus}={}){
  const box=document.createElement("div");box.className="author-picture";
  const pick=document.createElement("button");pick.type="button";pick.className="picture-pick";
  const input=document.createElement("input");input.type="file";input.hidden=true;input.accept="image/png,image/jpeg,image/webp,image/gif,image/bmp";
  input.setAttribute("aria-label",caption);
  const remove=document.createElement("button");remove.type="button";remove.className="picture-remove";remove.textContent="×";remove.setAttribute("aria-label","Убрать: "+caption);
  const thumb=document.createElement("img");thumb.alt=caption;
  function paint(){
    pick.textContent=value?"Заменить фото":"＋ "+caption;pick.setAttribute("aria-label",value?"Заменить: "+caption:caption);
    remove.hidden=!value;thumb.hidden=!value||!preview;
    if(value&&preview)thumb.src=value;else thumb.removeAttribute("src");
  }
  pick.onclick=()=>input.click();
  remove.onclick=()=>{value=null;paint();onchange(null)};
  input.onchange=async()=>{
    const file=input.files[0];input.value="";if(!file)return;
    authorLoaders++;
    updateAuthorButtons();
    pick.disabled=true;remove.disabled=true;onBusy(true);
    try{const img=await encode(file);if(box.isConnected){value=img;paint();onchange(img);report("");}}
    catch(e){if(box.isConnected)report(e.message,true)}
    finally{authorLoaders=Math.max(0,authorLoaders-1);updateAuthorButtons();pick.disabled=false;remove.disabled=false;onBusy(false);}
  };
  paint();box.append(pick,input,remove,thumb);return box;
}
function updateAuthorButtons(){
  for(const id of ["author-add","author-save","author-run"]){const el=$("#"+id);if(el)el.disabled=authorLoaders>0;}
}
function drawAuthorsPicture(){
  const place=$("#author-question-image");
  const isPoint=$("#author-type").value==="point";
  if($("#author-type").value==="oral"){place.replaceChildren();return;}
  place.replaceChildren(pictureField("Картинка вопроса",authorImage,newImage=>{
    if(authorImage!==newImage)authorRegions=[];
    authorImage=newImage;
    if($("#author-type").value==="point")renderPointEditor();
  },{preview:!isPoint}));
}
function renderPointEditor(){
  const area=$("#author-answers");area.replaceChildren();
  const help=document.createElement("p");help.className="muted";help.textContent=authorImage?
    "Отметь два противоположных угла верной области. Можно добавить несколько областей.":
    "Добавь картинку вопроса, чтобы отметить правильную область.";
  area.append(help);
  if(!authorImage)return;
  const frame=document.createElement("div");frame.className="point-canvas author-point";
  const img=new Image();img.src=authorImage;img.alt="Изображение: выбери углы верной области";img.draggable=false;
  const live=document.createElement("small");live.setAttribute("role","status");live.className="author-region-status";
  const tools=document.createElement("div");tools.className="actions";
  const undo=document.createElement("button");undo.type="button";undo.textContent="Убрать последнюю область";tools.append(undo);
  let first=null, overlay=null;
  function paint(){
    if(!img.naturalWidth)return;
    overlay?.remove();
    const ns="http://www.w3.org/2000/svg";overlay=document.createElementNS(ns,"svg");
    overlay.classList.add("point-regions");overlay.setAttribute("viewBox","0 0 "+img.naturalWidth+" "+img.naturalHeight);
    overlay.setAttribute("aria-hidden","true");frame.append(overlay);
    for(const points of authorRegions){
      const shape=document.createElementNS(ns,"polygon");shape.setAttribute("points",points.map(p=>p.join(",")).join(" "));
      shape.setAttribute("vector-effect","non-scaling-stroke");overlay.append(shape);
    }
    if(first){
      const dot=document.createElementNS(ns,"circle");dot.setAttribute("cx",first[0]);dot.setAttribute("cy",first[1]);dot.setAttribute("r",Math.max(3,Math.floor(img.naturalWidth/100)));
      overlay.append(dot);
    }
    live.textContent=first?"Отметь второй угол.":authorRegions.length?"Отмечено областей: "+authorRegions.length:"Областей пока нет.";
    undo.disabled=!first&&!authorRegions.length;
  }
  img.addEventListener("load",paint,{once:true});
  frame.tabIndex=0;frame.setAttribute("aria-label","Подсказка: стрелками перемести курсор, Enter отмечает угол.");
  undo.onclick=()=>{if(first)first=null;else authorRegions.pop();paint()};
  function place(x,y){
    if(!img.naturalWidth||authorRegions.length>=40)return;
    if(!first){first=[x,y];paint();return}
    if(Math.abs(x-first[0])<2||Math.abs(y-first[1])<2){live.textContent="Слишком маленькая область. Выбери второй угол дальше.";return}
    authorRegions.push([first,[x,first[1]],[x,y],[first[0],y]]);first=null;paint();
  }
  frame.onclick=e=>{
    if(!img.naturalWidth)return;
    const rect=img.getBoundingClientRect();
    const x=Math.round(Math.max(0,Math.min(img.naturalWidth,(e.clientX-rect.left)*img.naturalWidth/rect.width)));
    const y=Math.round(Math.max(0,Math.min(img.naturalHeight,(e.clientY-rect.top)*img.naturalHeight/rect.height)));
    place(x,y);
  };
  let keyPoint=null;
  frame.onkeydown=e=>{
    if(!["ArrowUp","ArrowDown","ArrowLeft","ArrowRight","Enter"," "].includes(e.key)||!img.naturalWidth)return;
    e.preventDefault();
    keyPoint??=[Math.floor(img.naturalWidth/2),Math.floor(img.naturalHeight/2)];
    if(e.key==="Enter"||e.key===" "){place(...keyPoint);return}
    const step=e.shiftKey?1:Math.max(3,Math.floor(img.naturalWidth/35));
    keyPoint=[Math.min(img.naturalWidth,Math.max(0,keyPoint[0]+(e.key==="ArrowLeft"?-step:e.key==="ArrowRight"?step:0))),
              Math.min(img.naturalHeight,Math.max(0,keyPoint[1]+(e.key==="ArrowUp"?-step:e.key==="ArrowDown"?step:0)))];
    paint();
    const mark=document.createElementNS("http://www.w3.org/2000/svg","circle");
    mark.classList.add("key-cursor");mark.setAttribute("cx",keyPoint[0]);mark.setAttribute("cy",keyPoint[1]);mark.setAttribute("r",Math.max(4,img.naturalWidth/65));
    overlay.append(mark);
  };
  frame.append(img);area.append(frame,live,tools);if(img.complete)paint();
}
function readOptionRows(){
  return [...$("#author-answers").querySelectorAll(".author-answer-row")].map(x=>({
    text:x.querySelector("input[type=text]").value,
    correct:x.querySelector('input[name="author-correct"]').checked,
    image:x.picture??null
  }));
}
function drawOptionRows(initial,explanation=$("#author-explanation")?.value){
  const area=$("#author-answers");area.replaceChildren();
  const note=document.createElement("small");note.textContent="Отметь правильные ответы. У варианта может быть текст, картинка или и то и другое.";area.append(note);
  const rows=initial??[{},{},{}];
  rows.forEach((v,i)=>{
    const row=document.createElement("div");row.className="author-answer-row";row.picture=v.image??null;
    const correct=document.createElement("input");correct.type=$("#author-type").value==="single"?"radio":"checkbox";correct.checked=!!v.correct;correct.name="author-correct";
    correct.setAttribute("aria-label","Вариант "+(i+1)+" верный");
    const label="Вариант "+(i+1), txt=authorField(v.text,label);
    const del=document.createElement("button");del.type="button";del.textContent="×";del.disabled=rows.length<=2;del.setAttribute("aria-label","Убрать "+label);
    del.onclick=()=>drawOptionRows(readOptionRows().filter((_,j)=>j!==i));
    row.append(correct,txt,del,pictureField("Фото варианта "+(i+1),row.picture,v=>row.picture=v));area.append(row);
  });
  const add=document.createElement("button");add.type="button";add.textContent="Ещё вариант";add.disabled=rows.length>=AUTHOR_LIMIT;
  add.onclick=()=>drawOptionRows([...readOptionRows(),{}]);area.append(add);appendExplanation(area,{explanation});
}
function appendExplanation(area,q){
  const extra=document.createElement("details");extra.className="author-explanation";
  const label=document.createElement("summary");label.textContent="Пояснение к ответу";
  const input=document.createElement("textarea");input.id="author-explanation";input.rows=2;input.maxLength=4000;
  input.setAttribute("aria-label","Пояснение к ответу");input.value=q?.explanation??"";
  extra.open=Boolean(input.value);extra.append(label,input);area.append(extra);
}
function makePairs(q){
  if(!q)return [{},{}];
  return q.left.map((l,i)=>({left:l.text,li:l.image,right:q.right[l.match],ri:q.rightImages?.[l.match]}));
}
function drawMatchAuthor(){
  const area=$("#author-answers");area.replaceChildren();
  const note=document.createElement("small");note.textContent="Заполни верные пары. При прохождении правая колонка перемешается.";area.append(note);
  for(const [i,pair] of authorPairRows.entries()){
    const row=document.createElement("div");row.className="author-pair";
    const line=document.createElement("div");line.className="author-pair-title";line.textContent="Пара "+(i+1);
    const del=document.createElement("button");del.type="button";del.textContent="×";del.disabled=authorPairRows.length<=1;del.setAttribute("aria-label","Убрать пару "+(i+1));
    del.onclick=()=>{authorPairRows.splice(i,1);drawMatchAuthor()};line.append(del);row.append(line);
    for(const [key,im,cap] of [["left","li","Пункт"],["right","ri","Ответ"]]){
      const cell=document.createElement("div");cell.className="author-pair-cell";
      const field=authorField(pair[key],cap+" "+(i+1));field.oninput=()=>pair[key]=field.value;
      cell.append(field,pictureField("Фото: "+cap.toLocaleLowerCase("ru")+" "+(i+1),pair[im],v=>pair[im]=v));row.append(cell);
    }
    area.append(row);
  }
  const b=document.createElement("button");b.type="button";b.textContent="Ещё пара";b.disabled=authorPairRows.length>=AUTHOR_LIMIT;
  b.onclick=()=>{authorPairRows.push({});drawMatchAuthor()};area.append(b);
}
function renderAuthorFields(q=null){
  drawAuthorsPicture();
  const kind=$("#author-type").value, area=$("#author-answers");syncOneThemedSelect($("#author-type"));authorLastType=kind;area.replaceChildren();
  if(kind==="oral"){
    const label=document.createElement("label");label.textContent="Название билета";label.htmlFor="author-oral-section";
    const title=authorField(q?.section,"Название билета");title.id="author-oral-section";
    const key=document.createElement("label");key.textContent="Ответ из конспекта";key.htmlFor="author-oral-answer";
    const answer=document.createElement("textarea");answer.id="author-oral-answer";answer.rows=6;answer.maxLength=50000;answer.value=q?.answer??"";
    const fields=document.createElement("div");fields.className="author-oral-fields";
    fields.append(label,title,key,answer);area.append(fields);return;
  }
  if(kind==="point"){renderPointEditor();return}
  if(kind==="match"){authorPairRows=makePairs(q);drawMatchAuthor();return}
  if(kind==="free"||kind==="order"){
    const label=document.createElement("label");label.textContent=kind==="free"?"Допустимые ответы, по одному на строку":"Верный порядок, один шаг на строку";label.htmlFor="author-free";
    const field=document.createElement("textarea");field.id="author-free";field.rows=3;
    field.placeholder=kind==="free"?"Например: альфа-амилаза":"Первый шаг\nВторой шаг";
    field.value=(q?.accepted??q?.steps??[]).join("\n");area.append(label,field);
    if(kind==="free"){area.append(pictureField("Картинка к верному ответу",authorAnswerImage,v=>authorAnswerImage=v));appendExplanation(area,q);}
    return;
  }
  drawOptionRows(q?.options.map((text,k)=>({text,correct:q.correct?.includes(k),image:q.optionImages?.[k]})),q?.explanation);
}
let authorBlockDeck=null, authorBlockNames=[];
const authorBlockText=value=>typeof value==="string"?value.trim().normalize("NFC").replace(/\s+/gu," "):"";
function syncAuthorBlockModel(){
  if(authorBlockDeck!==authorItems){authorBlockDeck=authorItems;authorBlockNames=[];}
  for(const item of authorItems){
    const block=authorBlockText(item.block);
    if(block&&block.length<=60&&!authorBlockNames.includes(block))authorBlockNames.push(block);
  }
}
function refreshAuthorBlocks(value=$("#author-block")?.value??"", manager=$("#author-block-choose")?.value??""){
  syncAuthorBlockModel();
  const select=$("#author-block"), existing=$("#author-block-choose");
  if(!select||!existing)return;
  select.replaceChildren(new Option("Без блока",""));
  existing.replaceChildren(new Option("Выбери блок",""));
  for(const name of authorBlockNames){
    select.add(new Option(name,name));existing.add(new Option(name,name));
  }
  select.value=authorBlockNames.includes(authorBlockText(value))?authorBlockText(value):"";
  existing.value=authorBlockNames.includes(manager)?manager:"";
  $("#author-block-rename").disabled=!existing.value;
  $("#author-block-delete").disabled=!existing.value;
  $("#author-block-manage").hidden=!authorBlockNames.length;
  $("#author-block-input-row").hidden=!authorBlockNames.length;
  syncOneThemedSelect(select);syncOneThemedSelect(existing);
}
function installAuthorBlocks(){
  const editor=$("#author-form"), selector=document.createElement("label");
  selector.id="author-block-input-row";selector.className="author-block-picker";
  selector.textContent="Блок вопроса";
  const blockInput=document.createElement("select");blockInput.id="author-block";selector.append(blockInput);
  editor.querySelector('label[for="author-prompt"]').before(selector);

  const controls=document.createElement("details");controls.id="author-block-controls";controls.className="author-block-controls";
  const summary=document.createElement("summary");summary.textContent="Блоки внутри теста";
  const help=document.createElement("small");help.textContent="Например, «Сердце» и «Сосуды». Выбери блок, когда добавляешь или редактируешь вопрос.";
  const create=document.createElement("form");create.className="author-block-line";
  const name=document.createElement("input");name.id="author-block-name";name.type="text";name.maxLength=60;
  name.placeholder="Название блока";name.setAttribute("aria-label","Название блока");name.autocomplete="off";
  const add=document.createElement("button");add.type="submit";add.textContent="Добавить блок";
  const manage=document.createElement("div");manage.id="author-block-manage";manage.className="author-block-line";
  const existing=document.createElement("select");existing.id="author-block-choose";
  existing.setAttribute("aria-label","Какой блок изменить");
  const rename=document.createElement("button");rename.type="button";rename.id="author-block-rename";rename.textContent="Переименовать";
  const remove=document.createElement("button");remove.type="button";remove.id="author-block-delete";remove.textContent="Удалить";
  const message=document.createElement("small");message.id="author-block-message";message.setAttribute("role","status");
  const say=(text,bad=false)=>{message.textContent=text;message.classList.toggle("error",bad);};
  const subject=()=>existing.value;
  function checkedName(exception=""){
    const value=authorBlockText(name.value);
    if(!value||value.length>60)throw Error("Введи название блока до 60 символов.");
    if(authorBlockNames.some(x=>x!==exception&&x.toLocaleLowerCase("ru")===value.toLocaleLowerCase("ru")))throw Error("Блок с таким названием уже есть.");
    return value;
  }
  function changeBlock(old,next){
    const clean=editId>=0&&!pendingAuthorQuestion(), selected=blockInput.value;
    for(const [i,q] of authorItems.entries()){
      if(authorBlockText(q.block)!==old)continue;
      const {block,...rest}=q;
      authorItems[i]=next?{...rest,block:next}:rest;
    }
    authorBlockNames=authorBlockNames.flatMap(x=>x!==old?[x]:next?[next]:[]);
    refreshAuthorBlocks(selected===old?next:selected,next);
    if(clean)authorEditStart=authorEditorSignature();
    drawAuthorQuestions();
  }
  create.onsubmit=e=>{
    e.preventDefault();
    try{
      const value=checkedName();
      authorBlockNames.push(value);
      refreshAuthorBlocks(value,value);name.value="";say("Блок добавлен и выбран для текущего вопроса.");
    }catch(error){say(error.message,true);name.focus();}
  };
  existing.onchange=()=>{refreshAuthorBlocks(blockInput.value,subject());say(subject()?"Чтобы переименовать блок, введи новое название выше.":"");};
  rename.onclick=()=>{
    try{
      const old=subject();if(!old)return;
      const next=checkedName(old);if(next===old){say("Название не изменилось.");return;}
      changeBlock(old,next);name.value="";say("Блок переименован.");
    }catch(error){say(error.message,true);name.focus();}
  };
  remove.onclick=async()=>{
    const old=subject();if(!old||!await themedConfirm("Вопросы из блока «"+old+"» останутся в тесте без блока.",{title:"Удалить блок?",confirmLabel:"Удалить",danger:true}))return;
    changeBlock(old,"");say("Блок удалён. Вопросы остались в тесте.");
  };
  create.append(name,add);manage.append(existing,rename,remove);controls.append(summary,help,create,manage,message);
  $("#author-questions").before(controls);
  refreshAuthorBlocks();
}
function clearAuthorEdit(type="single",block=""){
  editId=-1;authorEditStart="";authorImage=null;authorRegions=[];authorAnswerImage=null;
  $("#author-prompt").value="";$("#author-type").value=type;$("#author-add").textContent="Добавить вопрос";
  $("#author-cancel").hidden=true;$("#author-editor-entry").textContent="Новый вопрос";refreshAuthorBlocks(block);renderAuthorFields();
}
function drawAuthorQuestions(){
  refreshAuthorBlocks();
  const list=$("#author-questions");list.replaceChildren();
  if(!authorItems.length){const p=document.createElement("p");p.className="muted";p.textContent="Добавь первый вопрос ниже.";list.append(p);return}
  authorItems.forEach((q,i)=>{
    const line=document.createElement("article");line.className="author-question";
    const t=document.createElement("strong");t.textContent=(i+1)+". "+q.question;
    const status=document.createElement("small");status.textContent=q.correct?.length===0?"Нужен правильный ответ":authorLabels[questionType(q)]??"Вопрос";
    const edit=document.createElement("button");edit.type="button";edit.textContent="Править";
    edit.onclick=async()=>{
      if(i===editId){$("#author-editor-entry").focus();return;}
      if(pendingAuthorQuestion()&&!await themedConfirm("Текущие правки вопроса не сохранятся.",{title:"Открыть другой вопрос?",confirmLabel:"Открыть"}))return;
      beginAuthorEdit(i,true);
    };
    if(i===editId){line.classList.add("current");edit.setAttribute("aria-current","true");}
    const del=document.createElement("button");del.type="button";del.textContent="Убрать";
    del.onclick=()=>{authorItems.splice(i,1);if(editId===i)clearAuthorEdit();else if(editId>i)editId--;drawAuthorQuestions()};
    const block=authorBlockText(q.block);
    if(block)status.textContent+=" · Блок: "+block;
    line.append(t,status,edit,del);list.append(line);
  });
}
function beginAuthorEdit(i,focus){
  const q=authorItems[i];if(!q)return;
  editId=i;authorImage=q.image??null;authorAnswerImage=q.answerImage??null;
  authorRegions=(q.regions??[]).map(r=>r.map(p=>p.slice()));
  $("#author-prompt").value=q.question;$("#author-type").value=questionType(q);refreshAuthorBlocks(q.block??"");renderAuthorFields(q);
  $("#author-add").textContent="Сохранить вопрос";$("#author-cancel").hidden=false;
  $("#author-editor-entry").textContent="Вопрос "+(i+1)+" из "+authorItems.length;
  authorEditStart=authorEditorSignature();
  drawAuthorQuestions();
  if(focus)$("#author-editor-entry").focus();
}
function authorEditorSignature(){
  const controls=[...$("#author-form").querySelectorAll('input:not([type=file]),textarea,select')];
  return JSON.stringify([controls.map(el=>el.type==="radio"||el.type==="checkbox"?el.checked:el.value),
    authorImage,authorAnswerImage,authorRegions,authorPairRows,readOptionRows().map(r=>r.image)]);
}
function collectAuthorQuestion(){
  const kind=$("#author-type").value;
  const question=$("#author-prompt").value.trim()||(authorImage?(kind==="point"?"Укажи нужное место на картинке":"Вопрос по изображению"):"");
  if(!safeText(question))throw Error("Напиши вопрос.");
  if(kind==="oral")return {type:"oral",question,section:$("#author-oral-section").value.trim(),answer:$("#author-oral-answer").value.trim()};
  const common={question,...(authorImage?{image:authorImage}:{})};
  const explanation=$("#author-explanation")?.value.trim();
  if(explanation)common.explanation=explanation;
  if(kind==="point"){
    if(!authorImage||!authorRegions.length)throw Error("Добавь картинку и отметь хотя бы одну верную область.");
    return {...common,type:"point",regions:authorRegions.map(r=>r.map(p=>p.slice()))};
  }
  if(kind==="match"){
    const before=authorItems[editId];
    if(before?.type==="match"&&JSON.stringify(makePairs(before))===JSON.stringify(authorPairRows)){
      const {image,...original}=before;
      return {...original,...common};
    }
    const nonempty=authorPairRows.filter(r=>r.left?.trim()||r.right?.trim()||r.li||r.ri);
    const label=(r,k)=>r[k]?.trim()??"";
    if(nonempty.length<1||nonempty.some(r=>(!label(r,"left")&&!r.li)||(!label(r,"right")&&!r.ri)))throw Error("Заполни обе стороны хотя бы одной пары. Можно использовать картинки без текста.");
    const a=nonempty.map(r=>[label(r,"left"),r.li??null]),b=nonempty.map(r=>[label(r,"right"),r.ri??null]);
    if(new Set(a.map(x=>JSON.stringify(x))).size!==a.length||new Set(b.map(x=>JSON.stringify(x))).size!==b.length)throw Error("Сделай пункты и ответы различимыми.");
    return {...common,type:"match",left:a.map(([text,image],match)=>({text,match,...(image?{image}:{})})),right:b.map(r=>r[0]),...(b.some(r=>r[1])?{rightImages:b.map(r=>r[1])}:{})};
  }
  if(kind==="free"||kind==="order"){
    const rows=$("#author-free").value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    return kind==="order"?{...common,type:"order",steps:rows}:{...common,type:"free",accepted:unique(rows),...(authorAnswerImage?{answerImage:authorAnswerImage}:{})};
  }
  const all=readOptionRows();
  if(all.some(q=>q.correct&&!q.text.trim()&&!q.image))throw Error("Заполни отмеченный правильный вариант или добавь к нему картинку.");
  const rows=all.filter(q=>q.text.trim()||q.image), optionImages=rows.map(q=>q.image??null);
  const options=rows.map(q=>q.text.trim()),correct=rows.flatMap((q,i)=>q.correct?[i]:[]);
  if(options.length<2||!correct.length)throw Error("Добавь два варианта и отметь правильный ответ.");
  return {...common,options,correct,...(optionImages.some(Boolean)?{optionImages}:{})};
}
function pendingAuthorQuestion(){
  if(editId>=0)return authorEditStart!==authorEditorSignature();
  if($("#author-prompt").value.trim()||authorImage)return true;
  switch($("#author-type").value){
    case "point":return false;
    case "oral":return Boolean($("#author-oral-section").value.trim()||$("#author-oral-answer").value.trim());
    case "match":return authorPairRows.some(r=>r.left?.trim()||r.right?.trim()||r.li||r.ri);
    case "free":case "order":return !!($("#author-free").value.trim()||authorAnswerImage);
    default:return readOptionRows().some(r=>r.text.trim()||r.correct||r.image);
  }
}
function commitAuthorQuestion(){
  if(authorLoaders)throw Error("Подожди, пока откроется картинка.");
  if(editId>=0&&!pendingAuthorQuestion()&&authorItems[editId].correct?.length!==0){
    clearAuthorEdit($("#author-type").value);drawAuthorQuestions();authorStatus("Вопрос без изменений.");return;
  }
  const editing=editId>=0;
  const item=collectAuthorQuestion(),block=authorBlockText($("#author-block")?.value);
  const previous=editing?authorItems[editId]:null;
  delete item.questionMarkup;
  if(previous?.question===item.question)Object.assign(item,safeQuestionMarkupData(previous));
  delete item.block;if(block)item.block=block;
  parse(JSON.stringify([item]));
  if(editId>=0)authorItems[editId]=item;else if(authorItems.length<1200)authorItems.push(item);else throw Error("Слишком много вопросов.");
  const kind=$("#author-type").value;clearAuthorEdit(kind,block);drawAuthorQuestions();authorStatus(editing?"Вопрос обновлён.":"Вопрос добавлен.");
}
function preparedAuthorItems(){
  if(!authorItems.length)throw Error("Добавь хотя бы один вопрос.");
  const missing=authorItems.findIndex(q=>q.correct?.length===0);
  if(missing>=0){beginAuthorEdit(missing,true);throw Error("Отметь верный ответ в вопросе "+(missing+1)+".");}
  return parse(JSON.stringify(authorItems)).items;
}
let authorFolderChoice=null;
function refreshAuthorFolders(){
  const select=$("#author-folder");if(!select)return;
  let folders;try{folders=readTestFolders();}catch{folders=[];}
  const wanted=authorFolderChoice??defaultSavedTestFolder()??"";
  select.replaceChildren(new Option("Без папки",""));
  for(const f of folders){
    const option=new Option(testFolderPath(f,folders),f.id);
    option.dataset.folderLabel=f.name;option.dataset.folderParent=testFolderParent(f,folders)??"";
    select.add(option);
  }
  select.value=validTestFolder(wanted,folders)?.id??"";
  select.parentElement.hidden=!folders.length;
  if(folders.length)upgradeFolderSelector(select,"Папка для сохранения");
}
function installCreatorDetails(){
  const panel=document.createElement("details");panel.className="creator-details";panel.id="creator-details";
  const summary=document.createElement("summary");summary.textContent="Фото и реквизиты автора";
  const body=document.createElement("div");body.className="creator-details-body";
  const notice=document.createElement("small");notice.className="muted";
  notice.textContent="Фото или QR и реквизиты попадут в файл, если ты поделишься тестом.";
  const holder=document.createElement("div");holder.id="creator-picture";
  const label=document.createElement("label");label.htmlFor="creator-payment";label.textContent="Реквизиты для поддержки";
  const field=document.createElement("textarea");field.id="creator-payment";field.rows=3;field.maxLength=500;
  field.placeholder="Например, банк и номер телефона";
  field.oninput=()=>{authorCreatorDetails=cleanCreatorDetails({...authorCreatorDetails,payment:field.value});};
  body.append(notice,holder,label,field);panel.append(summary,body);$("#author-creator").after(panel);
  syncCreatorDetails(Boolean(authorCreatorDetails));
}
function syncCreatorDetails(open){
  const panel=$("#creator-details");if(!panel)return;
  panel.open=open;$("#creator-payment").value=authorCreatorDetails?.payment??"";
  const holder=$("#creator-picture");
  holder.replaceChildren(pictureField("Фото или QR-код автора",authorCreatorDetails?.image,image=>{
    authorCreatorDetails=cleanCreatorDetails({...authorCreatorDetails,image,payment:$("#creator-payment").value});
  },{encode:file=>authorImageData(file,{sharp:true})}));
}
function installAuthor(){
  const folder=document.createElement("label");folder.className="author-folder-label";folder.textContent="Папка для сохранения";
  const location=document.createElement("select");location.id="author-folder";folder.append(location);
  $("#author-save").parentElement.before(folder);
  location.onchange=()=>authorFolderChoice=location.value;
  refreshAuthorFolders();
  $("#author-type").add(new Option("Устный билет","oral"));
  const heading=document.createElement("h2");heading.id="author-editor-entry";heading.tabIndex=-1;
  $("#author-form").prepend(heading);
  installAuthorFileReview();
  installAuthorBlocks();
  $("#author-name").value=authorName;$("#author-name").oninput=e=>authorName=e.target.value;
  $("#author-creator").value=authorCreator;$("#author-creator").oninput=e=>authorCreator=e.target.value;
  installCreatorDetails();
  $("#author-type").onchange=()=>{
    const kind=$("#author-type").value;
    if(["single","multi"].includes(kind)&&["single","multi"].includes(authorLastType)){
      const rows=readOptionRows();let chosen=false;
      if(kind==="single")for(const row of rows)if(row.correct){row.correct=!chosen;chosen=true;}
      drawOptionRows(rows);authorLastType=kind;return;
    }
    authorPairRows=[];
    if(editId>=0){authorStatus("При смене типа задай новые ответы. Сохранённый вопрос не изменится, пока не нажмёшь «Сохранить вопрос».");}
    renderAuthorFields();
  };
  $("#author-cancel").onclick=()=>{clearAuthorEdit();drawAuthorQuestions();authorStatus("");};
  clearAuthorEdit();drawAuthorQuestions();updateAuthorButtons();
  $("#author-form").onsubmit=e=>{e.preventDefault();try{commitAuthorQuestion()}catch(e){authorStatus(e.message,true)}};
  $("#author-save").onclick=async()=>{
    try{
      const title=authorName.trim();if(!title)throw Error("Введи название набора.");
      if(pendingAuthorQuestion())commitAuthorQuestion();
      const destination=$("#author-folder").value||null;
      const items=preparedAuthorItems(),fromCards=authorStudyKind==="cards";
      const kind=supportsFlashcards(items)?await chooseStudyKind(fromCards):"quiz";
      if(!kind)return;
      const savedItems=kind==="quiz"&&fromCards?cardDraftAsTest(items):kind==="free"&&fromCards?cardDraftAsFree(items):items;
      if(!await saveNamedTest(title,savedItems.map(serializeQuestion),destination,kind==="quiz"?authorGrading:null,authorCredits,authorCreator,authorCreatorDetails,kind))return;
      if(destination)testFolderView=destination;
      else if(defaultSavedTestFolder())testFolderView=NO_TEST_FOLDER;
      if(!$("#author-file-tools").hidden){
        authorItems=[];authorStudyKind=null;authorName="";authorCreator="";authorCreatorDetails=null;$("#author-creator").value="";syncCreatorDetails(false);authorFileNotes="";authorFromLibrary=false;authorGrading=null;authorCredits=[];authorFolderChoice=null;$("#author-name").value="";
        $("#author-file-tools").hidden=true;syncAuthorFileNotes();clearAuthorEdit();drawAuthorQuestions();authorStatus("");
      }
      drawSavedTests();pane("library");$("#library-status").textContent=kind==="cards"?"Карточки «"+title+"» сохранены.":"Тест «"+title+"» сохранён.";
    }catch(e){authorStatus(e.message,true)}
  };
  $("#author-run").onclick=()=>{
    try{
      if(pendingAuthorQuestion())commitAuthorQuestion();
      deck=preparedAuthorItems();if(authorStudyKind==="cards")deck=cardDraftAsTest(deck);runDeckWithBlockPicker(deck,$("#author-run"),{grading:authorGrading,onError:e=>authorStatus(e.message,true)});
    }catch(e){authorStatus(e.message,true)}
  };
}
