"use strict";

/* Inert reader for the SGMU trainers' explicitly displayed percentage grades.
   This file does not run, copy into executable DOM, or interpret other page code. */
function extractHtmlGrading(raw){
  if(typeof raw!=="string"||!raw.length||raw.length>12*1024*1024)return null;
  try{
    const root=document.createElement("template");root.innerHTML=raw;
    if(!root.content.querySelector("#grade-message"))return null;
    const found=[];
    for(const script of root.content.querySelectorAll("script:not([src])")){
      const type=(script.getAttribute("type")??"").trim().toLowerCase();
      if(!["","text/javascript","application/javascript","module"].includes(type))continue;
      const source=script.textContent;
      if(!source.includes("grade-message")||!source.includes("textContent"))continue;
      const rows=parseGradingSource(source);
      if(rows)found.push(rows);
    }
    if(!found.length)return null;
    const canonical=JSON.stringify(found[0]);
    return found.every(x=>JSON.stringify(x)===canonical)?found[0]:null;
  }catch{return null;}

  function parseGradingSource(source){
    const tokens=staticTokens(source);
    if(!tokens)return null;
    const v=i=>tokens[i]?.v;
    const same=(i,sequence)=>sequence.every((s,j)=>v(i+j)===s);
    const isId=i=>tokens[i]?.kind==="id";
    const vars=new Set();
    for(let i=0;i<tokens.length-7;i++){
      if(["const","let","var"].includes(v(i))&&isId(i+1)&&same(i+2,["=","document",".","getElementById","("])&&
         tokens[i+7]?.kind==="string"&&v(i+7)==="grade-message"&&v(i+8)===")")vars.add(v(i+1));
    }
    if(!vars.size)return null;
    const candidates=[];
    for(let i=0;i<tokens.length-4;i++){
      if(!vars.has(v(i))||!same(i+1,[".","textContent","="]))continue;
      const k=i+4, expr=tokens[k];
      if(expr?.kind==="string"&&!expr.v&&v(k+1)===";")continue; // clear stale result
      if(expr?.kind==="template"&&v(k+1)===";"){
        const match=expr.v.match(/^([^$]*?)\$\{\s*([A-Za-z_$][\w$]*)\s*\(\s*percent\s*\)\s*\}([^$]*)$/us);
        if(!match||!roundedPercentNear(i))return null;
        const rules=gradeRules(match[2]);
        if(!rules)return null;
        for(const row of rules){row.message=(match[1]+row.grade+match[3]).trim();if(row.message.length>1200)return null}
        candidates.push(rules);
      }else if(isId(k)&&same(k+1,["["])&&isId(k+2)&&same(k+3,["]",";"])){
        // Source: const grade = computeGrade(percent); gradeDiv.textContent = gradeMessages[grade];
        const alias=v(k+2);
        if(!["const","let","var"].includes(v(i-8))||!same(i-7,[alias,"="])||
           !isId(i-5)||!same(i-4,["(","percent",")",";"])||!roundedPercentNear(i-8))return null;
        const rules=gradeRules(v(i-5)), messages=gradeMessages(v(k));
        if(!rules||!messages||!rules.every(row=>messages.has(row.grade)))return null;
        for(const row of rules)row.message=messages.get(row.grade);
        candidates.push(rules);
      }else return null;
    }
    if(!candidates.length)return null;
    const encoded=JSON.stringify(candidates[0]);
    return candidates.every(rows=>JSON.stringify(rows)===encoded)?candidates[0]:null;

    function roundedPercentNear(i){
      const previous=tokens.slice(Math.max(0,i-250),i).map(t=>t.kind==="string"||t.kind==="template"?"@":t.v).join(" ");
      return /\b(?:const|let|var) percent = (?:(?:\w+(?: > 0)?) \? )?Math \. round \( (?:\( )?score \/ (?:total|questionsAttempted)(?: \))? \* 100 \)/u.test(previous);
    }
    function gradeValue(i){
      if(tokens[i]?.kind==="num"&&/^\d{1,3}$/u.test(v(i)))return v(i);
      if(tokens[i]?.kind==="string"&&v(i).trim()&&v(i).trim().length<=80)return v(i).trim();
      return null;
    }
    function gradeRules(name){
      const declarations=[];
      for(let i=0;i<tokens.length-6;i++)if(same(i,["function",name,"("])&&isId(i+3)&&same(i+4,[")","{"]))declarations.push(i);
      if(declarations.length!==1)return null;
      const start=declarations[0], key=v(start+3), rules=[];
      let last=Infinity, i=start+6;
      while(v(i)==="if"){
        if(!same(i+1,["(",key])||![" >=",">="].includes(v(i+3))||tokens[i+4]?.kind!=="num"||v(i+5)!==")")return null;
        const cutoff=Number(v(i+4));
        if(!Number.isInteger(cutoff)||cutoff<=0||cutoff>100||cutoff>=last)return null;
        i+=6;
        const block=v(i)==="{";
        if(block)i++;
        if(v(i++)!=="return")return null;
        const grade=gradeValue(i++);
        if(grade===null||v(i++)!==";"||(block&&v(i++)!=="}"))return null;
        rules.push({min:cutoff,grade,message:""});last=cutoff;
        if(rules.length>12)return null;
        if(same(i,["else","if"]))i++;
      }
      if(v(i)==="else")i++;
      const block=v(i)==="{";
      if(block)i++;
      if(!rules.length||v(i++)!=="return")return null;
      const grade=gradeValue(i++);
      if(grade===null||v(i++)!==";"||(block&&v(i++)!=="}")||v(i)!=="}")return null;
      return [...rules,{min:0,grade,message:""}];
    }
    function gradeMessages(name){
      const assignments=[];
      for(let i=0;i<tokens.length-3;i++)if(["const","let","var"].includes(v(i))&&same(i+1,[name,"=","{"]))assignments.push(i+4);
      if(assignments.length!==1)return null;
      const map=new Map();let i=assignments[0];
      while(v(i)!=="}"){
        const grade=gradeValue(i++);
        if(grade===null||map.has(grade)||v(i++)!==":"||tokens[i]?.kind!=="string"||v(i).length>1200)return null;
        map.set(grade,v(i++));
        if(v(i)===",")i++;
        else if(v(i)!=="}")return null;
        if(map.size>16)return null;
      }
      return map;
    }
  }

  function staticTokens(source){
    const tokens=[];
    let i=0;
    const identifier=/[A-Za-z_$][A-Za-z0-9_$]*/y;
    const numeric=/(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;
    const spaces=/\s+/y;
    const punctuation=/^(?:>=|<=|===|!==|=>|==|!=|&&|\|\||\?\?|\+\+|--)/u;
    while(i<source.length){
      const item=token(tokens.at(-1),0);
      if(!item)continue;
      tokens.push(item);
      if(tokens.length>100000)return null;
    }
    return tokens;

    function token(previous,depth){
      if(depth>35)throw Error("Nested HTML source");
      spaces.lastIndex=i;
      const ws=spaces.exec(source);
      if(ws){i=spaces.lastIndex;return null}
      const c=source[i];
      if(c==="/"&&source[i+1]==="/"){
        i+=2;while(i<source.length&&!/[\r\n]/u.test(source[i]))i++;return null;
      }
      if(c==="/"&&source[i+1]==="*"){
        const end=source.indexOf("*/",i+2);
        if(end<0)throw Error("Unfinished comment");
        i=end+2;return null;
      }
      if(c==="'"||c==='"'||c==="`")return quoted(c,depth);
      if(c==="/"&&(!previous||["=","(","[",",",":",";","!","?","{","return","case","&&","||"].includes(previous.v))){
        let bracket=false;
        for(i++;i<source.length;i++){
          const d=source[i];
          if(d==="\n"||d==="\r")throw Error("Unfinished regex");
          if(d==="\\"){i++;continue}
          if(d==="["){bracket=true;continue}
          if(d==="]"){bracket=false;continue}
          if(d==="/"&&!bracket){i++;while(/[A-Za-z]/u.test(source[i]??""))i++;return {kind:"regex",v:"@"}}
        }
        throw Error("Unfinished regex");
      }
      identifier.lastIndex=numeric.lastIndex=i;
      const a=identifier.exec(source),n=a?null:numeric.exec(source);
      if(a||n){i+= (a??n)[0].length;return {kind:a?"id":"num",v:(a??n)[0]}}
      const p=source.slice(i,i+3).match(punctuation)?.[0]??c;
      i+=p.length;return {kind:"punct",v:p};
    }
    function quoted(quote,depth){
      const start=++i, template=quote==="`";
      while(i<source.length){
        const c=source[i];
        if(c===quote){
          const end=i++;
          return {kind:template?"template":"string",v:end-start<=3000?decode(source.slice(start,end)):"@"};
        }
        if(c==="\\"){i+=2;continue}
        if(template&&c==="$"&&source[i+1]==="{"){
          let previous={v:"{"}, braces=1;i+=2;
          while(i<source.length&&braces){
            const inner=token(previous,depth+1);
            if(!inner)continue;
            if(inner.kind==="punct"&&inner.v==="{")braces++;
            if(inner.kind==="punct"&&inner.v==="}")braces--;
            previous=inner;
          }
          if(braces)throw Error("Unfinished template interpolation");
        }else i++;
      }
      throw Error("Unfinished literal");
    }
    function decode(value){
      const escaped={"n":"\n","r":"\r","t":"\t","b":"\b","f":"\f","v":"\v","0":"\0"};
      return value.replace(/\\(u\{[0-9a-fA-F]{1,6}\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|\r\n|[\s\S])/gu,(_,code)=>{
        if(code.startsWith("u{"))return String.fromCodePoint(Number.parseInt(code.slice(2,-1),16));
        if(code.length>1&&(code[0]==="x"||code[0]==="u"))return String.fromCharCode(Number.parseInt(code.slice(1),16));
        if(code==="\n"||code==="\r"||code==="\r\n")return "";
        return Object.hasOwn(escaped,code)?escaped[code]:code;
      });
    }
  }
}
