"use strict";

// Kept standalone so the same sampler can be bundled into an exported HTML test.
function planShortAttempt(list,count=0,random=Math.random){
  const named=new Map(),unassigned=[];
  for(const item of list){
    if(!item.block){unassigned.push(item);continue;}
    if(!named.has(item.block))named.set(item.block,[]);
    named.get(item.block).push(item);
  }
  const pools=[...named.values(),...(unassigned.length?[unassigned]:[])];
  if(!count)return {blocks:pools.length,hasNamed:named.size>0,items:[]};
  if(!Number.isInteger(count)||count<1||count>list.length)throw Error("Выбери число вопросов от 1 до "+list.length+".");
  const out=[];
  while(out.length<count){
    for(const pool of pools){
      if(!pool.length)continue;
      const k=Math.floor(random()*pool.length),item=pool[k];
      pool[k]=pool[pool.length-1];pool.pop();
      out.push(item);
      if(out.length===count)break;
    }
  }
  return {blocks:pools.length,hasNamed:named.size>0,items:out};
}
function shortAttemptHint(plan,count){
  if(!plan.hasNamed||plan.blocks<=1)return "Случайные вопросы из выбранного набора, без повторов.";
  if(count<plan.blocks)return "По одному случайному вопросу из первых "+count+" блоков, в их порядке.";
  if(count===plan.blocks)return "По одному случайному вопросу из каждого блока, в их порядке.";
  return "Сначала по одному из каждого блока. Затем ещё в том же порядке, без повторов.";
}
