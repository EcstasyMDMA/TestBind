"use strict";

const BLOCK_TITLE_LIMIT=60;
function normalizedBlock(value){
  return typeof value==="string"?value.replace(/[\s\u0000-\u001f\u007f]+/g," ").trim().normalize("NFC").slice(0,BLOCK_TITLE_LIMIT):"";
}
function questionBlockData(value){
  const block=normalizedBlock(value);
  return block?{block}:{};
}
function blockChoices(questions){
  const groups=new Map();let unassigned=0;
  for(const q of questions){
    if(q.block)groups.set(q.block,(groups.get(q.block)??0)+1);
    else unassigned++;
  }
  if(!groups.size)return [];
  return [
    {label:"Весь тест",count:questions.length,match:()=>true},
    ...[...groups].map(([label,count])=>({label,count,match:q=>q.block===label})),
    ...(unassigned?[{label:"Без блока",count:unassigned,match:q=>!q.block}]:[])
  ];
}
function runDeckWithBlockPicker(list,trigger,{
  grading=null,
  begin=part=>start(part,prefs.mode,{preserveOrder:true,grading}),
  onError=e=>{const status=$("#library-status");if(status)status.textContent=e.message;}
}={}){
  if(!list.length)throw Error("Нет вопросов для запуска.");
  const blocks=blockChoices(list);
  const choices=blocks.length?blocks:[{label:"Весь тест",count:list.length,match:()=>true}];
  document.querySelector(".attempt-block-picker")?.close();
  const dialog=document.createElement("dialog");dialog.className="attempt-block-picker";dialog.setAttribute("aria-labelledby","attempt-block-title");
  const form=document.createElement("form");
  const title=document.createElement("h2");title.id="attempt-block-title";title.textContent="Как пройти тест";
  const label=document.createElement("label");label.textContent="Какие блоки";label.htmlFor="attempt-block";
  const select=document.createElement("select");select.id="attempt-block";
  choices.forEach((c,i)=>select.add(new Option(c.label+" · "+c.count,String(i))));
  if(!blocks.length){label.hidden=true;select.hidden=true;}
  const modes=document.createElement("fieldset");modes.className="attempt-mode-choices";
  const legend=document.createElement("legend");legend.className="sr";legend.textContent="Режим прохождения";
  function modeChoice(value,text){
    const wrap=document.createElement("label");wrap.className="attempt-mode-option";
    const radio=document.createElement("input");radio.type="radio";radio.name="attempt-plan";radio.value=value;
    wrap.append(radio,document.createTextNode(text));return {wrap,radio};
  }
  const all=modeChoice("all","Все вопросы подряд"),short=modeChoice("short","Короткий тест");
  all.radio.checked=true;modes.append(legend,all.wrap,short.wrap);
  const countWrap=document.createElement("div");countWrap.className="attempt-count-wrap";countWrap.hidden=true;
  const countLabel=document.createElement("label");countLabel.textContent="Количество вопросов";countLabel.htmlFor="short-attempt-count";
  const count=document.createElement("input");count.type="number";count.inputMode="numeric";count.id="short-attempt-count";count.min=1;count.step=1;count.required=true;
  const hint=document.createElement("small");hint.className="muted";hint.id="short-attempt-hint";hint.setAttribute("role","status");count.setAttribute("aria-describedby",hint.id);
  countWrap.append(countLabel,count,hint);
  const partial=document.createElement("input");partial.type="checkbox";partial.id="attempt-partial-credit";
  partial.checked=prefs.partialCredit!==false;
  const partialLabel=document.createElement("label");partialLabel.className="pick";
  partialLabel.append(partial,document.createTextNode("Частично верные ответы"));
  partialLabel.hidden=list.every(q=>q.oral);
  const actions=document.createElement("div");actions.className="actions";
  const go=document.createElement("button");go.className="primary";go.type="submit";go.textContent="Начать тест";
  const cancel=document.createElement("button");cancel.type="button";cancel.textContent="Отмена";cancel.onclick=()=>dialog.close();
  actions.append(go,cancel);form.append(title,label,select,modes,countWrap,partialLabel,actions);dialog.append(form);
  const current=()=>list.filter(choices[Number(select.value)].match);
  let plan;
  function updateHint(){
    const n=Number(count.value);
    hint.textContent=Number.isInteger(n)&&n>=1&&n<=Number(count.max)?shortAttemptHint(plan,n):"Выбери число от 1 до "+count.max+".";
  }
  function syncScope(){
    const pool=current();plan=planShortAttempt(pool);count.max=pool.length;
    count.value=blocks.length&&select.value==="0"?plan.blocks:Math.min(10,pool.length);
    updateHint();
  }
  function syncMode(){countWrap.hidden=!short.radio.checked;count.disabled=!short.radio.checked;}
  select.onchange=syncScope;count.oninput=updateHint;all.radio.onchange=short.radio.onchange=syncMode;
  syncScope();syncMode();
  let launched=false;
  dialog.addEventListener("close",()=>{dialog.remove();if(!launched&&trigger?.isConnected)trigger.focus();},{once:true});
  form.onsubmit=e=>{
    e.preventDefault();
    try{
      const subset=current();if(!subset.length)return;
      const part=short.radio.checked?planShortAttempt(subset,Number(count.value)).items:subset;
      if(!partialLabel.hidden){prefs.partialCredit=partial.checked;save("prefs",prefs);}
      launched=true;dialog.close();begin(part);
    }catch(error){onError(error);if(trigger?.isConnected)trigger.focus();}
  };
  document.body.append(dialog);dialog.showModal();(blocks.length?syncOneThemedSelect(select):all.radio)?.focus();
}
