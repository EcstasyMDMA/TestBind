"use strict";

const ticketHeading=/^(?:#{1,6}\s*)?(?:билет\s*(?:(?:№|n\s*[°ºo]?)\s*)?(\d{1,3})|(\d{1,3})\.?\s+билет)(?:\s|[.:()–—-]|$)/iu;
function findTickets(raw, preferred=new Set()){
  const lines=raw.replace(/\r\n?/g,"\n").split("\n"), starts=[];
  for(let i=0;i<lines.length;i++){
    const m=lines[i].trim().match(ticketHeading);
    if(m)starts.push({i,section:"Билет "+Number(m[1]??m[2])});
  }
  if(!starts.length)throw Error("Не нашла заголовки билетов. Подойдут «Билет №2», «2 билет» или «БИЛЕТ N°2».");
  const output=[], uncertain=[];
  const questionLine=/^(\d{1,2})\s*([.)])\s+(\p{L}.*)$/u;
  const titleWords=s=>s.toLocaleLowerCase("ru").match(/\p{L}{4,}/gu)?.slice(0,5)??[];
  for(let k=0;k<starts.length;k++){
    const h=starts[k], end=starts[k+1]?.i??lines.length;
    const c=[];
    for(let i=h.i+1;i<end;i++){
      const m=lines[i].trim().match(questionLine);
      if(!m||m[3].length>430||/[→=]/.test(m[3]))continue;
      const prevEmpty=!lines[i-1]?.trim();
      const title=m[3].trim(), words=titleWords(title);
      let score=0;
      if(prevEmpty)score+=4;
      if(preferred.has(lines[i].trim()))score+=13;
      if(/^\p{Lu}/u.test(title))score+=2;
      if(/[?:]|\bроль\b/iu.test(title))score+=1;
      if(title.length<180)score+=1;
      if(title.length>265)score-=3;
      if(/^[а-яё]/u.test(title)&&m[2]===".")score-=2;
      const after=lines.slice(i+1,Math.min(end,i+5)).find(x=>x.trim());
      if(after){
        const other=titleWords(after);
        if(words.length&&other.length&&words[0]===other[0])score+=3;
      }
      c.push({i,no:Number(m[1]),mark:m[2],title,score});
    }
    const first=c.find(q=>q.no===1);
    if(!first){uncertain.push(h.section);continue}
    const selected=[first];
    for(let no=2;no<=24;no++){
      const prev=selected.at(-1), min=no<=3?4:6;
      const group=c.filter(x=>x.no===no&&x.i>=prev.i+2&&x.score>=min&&(no<=3||!preferred.size||preferred.has(lines[x.i].trim())));
      if(!group.length)break;
      group.sort((a,b)=>(b.score+(b.mark===prev.mark?1:0))-(a.score+(a.mark===prev.mark?1:0))||a.i-b.i);
      selected.push(group[0]);
    }
    selected.forEach((v,j)=>{
      const answer=lines.slice(v.i+1,selected[j+1]?.i??end).map(x=>x.trim());
      if(answer[0]?.length>20&&v.title.endsWith(answer[0]))answer.shift();
      const chunk=answer.join("\n").trim().replace(/\n{3,}/g,"\n\n");
      if(chunk){
        if(chunk.length>50000)throw Error("Ответ слишком длинный. Раздели билет на несколько вопросов.");
        output.push({type:"oral",section:h.section,question:v.title,answer:chunk});
      }
    });
  }
  if(!output.length)throw Error("Не нашла нумерованные вопросы с ответами после заголовка билета.");
  return {output,groups:new Set(output.map(q=>q.section)).size,uncertain};
}
function importTicketNotes(){
  try{
    const {output,groups,uncertain}=combinedTickets();
    setWorkDraft(JSON.stringify(output,null,2),"Билеты · "+output.length+" вопросов");load(false);
    $("#ocrStatus").textContent="Найдено билетов: "+groups+", вопросов: "+output.length+
       ". Проверь границы вопросов. Ответы взяты из конспекта без проверки фактов."+
       (uncertain.length?" Не разобраны: "+uncertain.join(", ")+".":"");
  }catch(e){$("#err").textContent=e.message}
}
function setTicketSelect(){
  const control=$("#ticket-choice");
  const prev=control.value;
  const sections=unique(deck.filter(q=>q.oral).map(q=>q.section));
  const options=[new Option("Все билеты",""),...sections.map(n=>new Option(n,n))];
  control.replaceChildren(...options);
  control.value=sections.includes(prev)?prev:"";
  $("#ticket-scope").hidden=!sections.length;
  syncOneThemedSelect(control);
}
function oralTest(){
  const s=session, q=s.order[s.idx], marked=s.oralMarks.get(q.id), revealed=s.oralRevealed.has(q.id), total=s.order.length;
  root.innerHTML=[
    '<div class="grid"><section class="panel"><div class="badge">'+esc(q.section)+(q.block&&q.block!==q.section?' · '+esc(q.block):'')+' · вопрос '+(s.idx+1)+' из '+total+'</div>',
    '<div class="fill" aria-hidden="true"><span style="width:'+(100*(s.idx+1)/total)+'%"></span></div>',
    '<div id="question" tabindex="-1" role="heading" aria-level="1" class="question"></div><p class="muted">Сформулируй ответ вслух или про себя, затем сверься с конспектом.</p>',
    revealed?'<div class="oral-answer"><strong>Ответ из конспекта</strong><div>'+esc(q.answer)+'</div></div>':'<button id="oral-reveal" class="primary">Показать ответ</button>',
    revealed?'<div class="actions"><button id="oral-know" aria-pressed="'+(marked==="good")+'">Знаю</button><button id="oral-repeat" aria-pressed="'+(marked==="bad")+'">Повторить</button></div><p class="status" id="oral-status" role="status">'+(marked==="good"?"Отмечено: знаю.":marked==="bad"?"Отмечено: повторить.":"")+'</p>':'',
    '<div class="actions rule"><button id="oral-prev" '+(s.idx===0?"disabled":"")+'>Назад</button><button id="oral-next" '+(s.idx+1===total?"disabled":"")+'>Дальше</button><button id="oral-finish">Завершить</button></div></section>',
    '<aside class="panel"><h2>Вопросы</h2><small>'+s.oralMarks.size+' из '+total+' отмечено</small><div class="nav">',
    s.order.map((v,i)=>'<button data-oral="'+i+'" aria-current="'+(i===s.idx)+'" class="nav-'+(s.oralMarks.get(v.id)??"blank")+'">'+(i+1)+'</button>').join(""),
    '</div><button id="oral-home">К импорту</button></aside></div>'
  ].join("");
  animateQuestion(s);
  drawQuestionLayout($("#question"),q);
  const go=i=>{s.idx=i;oralTest();$("#question").focus()};
  if($("#oral-reveal"))$("#oral-reveal").onclick=()=>{s.oralRevealed.add(q.id);oralTest();$("#oral-know").focus()};
  for(const [id,value] of [["oral-know","good"],["oral-repeat","bad"]]){
    if($("#"+id))$("#"+id).onclick=()=>{s.oralMarks.set(q.id,value);oralTest();$("#"+id).focus()};
  }
  root.querySelectorAll("[data-oral]").forEach(b=>b.onclick=()=>go(Number(b.dataset.oral)));
  $("#oral-prev").onclick=()=>go(s.idx-1);$("#oral-next").onclick=()=>go(s.idx+1);
  $("#oral-finish").onclick=()=>{s.ended=Date.now();oralResults();softEnter(root.firstElementChild)};
  $("#oral-home").onclick=async()=>{if(!s.oralMarks.size||await themedConfirm("Отметки в этой попытке не сохранятся.",{title:"Выйти из попытки?",confirmLabel:"Выйти"}))if(session===s)home()};
}
function oralResults(){
  stage="results";
  const s=session, known=s.order.filter(q=>s.oralMarks.get(q.id)==="good").length,
        missed=s.order.filter(q=>s.oralMarks.get(q.id)==="bad").length,
        rest=s.order.filter(q=>s.oralMarks.get(q.id)!=="good");
  root.innerHTML='<section class="panel"><span class="badge">Самопроверка</span><h2>Итоги по билетам</h2><p>Знаю: '+known+' · Повторить: '+missed+' · Не отмечено: '+(s.order.length-known-missed)+'</p><div class="actions"><button class="primary" id="oral-redo" '+(rest.length?"":"disabled")+'>Повторить неотмеченное и ошибки ('+rest.length+')</button><button id="oral-again">Пройти заново</button><button id="oral-done" class="primary">Окончить тест</button></div></section>';
  $("#oral-redo").onclick=()=>start(rest,"oral",{preserveOrder:s.preserveOrder});$("#oral-again").onclick=()=>start(s.order,"oral",{preserveOrder:s.preserveOrder});$("#oral-done").onclick=finishToLibrary;
}

