"use strict";

// File-format implementation based on the documented non-password MyTestX
// 10.2 layout by iamschmuck. License: vendor/MYTEST-MTF-LICENSE.txt.
const MTF_BODY_MAX=16*1024*1024;
const mtfUtf16=new TextDecoder("utf-16le",{fatal:true,ignoreBOM:true});
async function mtfBody(bytes){
  if(bytes.length<36)throw Error("Файл MTF слишком короткий.");
  const out=new Uint8Array(bytes.length);
  let state=0x0101;
  for(let i=0;i<bytes.length;i++){
    const k=state&255,value=bytes[i]^k;
    out[i]=value;
    state=(((value+k)&255)*0x6ca9+0xce1c)&65535;
  }
  let version;
  const header=new DataView(out.buffer), n=header.getUint32(14,true), offset=18+n*2;
  try{
    if(n<1||n>64||offset+6>out.length||mtfUtf16.decode(out.subarray(0,14))!=="MyTestX")throw Error();
    version=mtfUtf16.decode(out.subarray(18,offset));
    if(!/^10\.2\.0\.\d+(?:\s.*)?$/u.test(version))throw Error();
  }catch{throw Error("Не удалось распознать MTF MyTestX 10.2 без пароля. Для другой версии или защищённого теста используй экспорт редактора.");}
  if(out[offset]!==0x78||((out[offset]<<8)+out[offset+1])%31)throw Error("Некорректный архив в MTF.");
  let inflater;
  try{inflater=new DecompressionStream("deflate");}
  catch{throw Error("Для MTF нужен свежий Android System WebView.");}
  const reader=new Blob([out.subarray(offset)]).stream().pipeThrough(inflater).getReader();
  let total=0;
  const pieces=[];
  try{
    while(true){
      const {done,value}=await reader.read();if(done)break;
      total+=value.length;
      if(total>MTF_BODY_MAX){await reader.cancel();throw Error("MTF слишком большой после распаковки.");}
      pieces.push(value);
    }
  }catch(e){throw Error(e.message==="MTF слишком большой после распаковки."?e.message:"Не удалось распаковать MTF: файл повреждён.")}
  const body=new Uint8Array(total);let at=0;
  for(const x of pieces){body.set(x,at);at+=x.length;}
  return body;
}
async function importMyTestMtf(bytes){
  const body=await mtfBody(bytes), n=body.length, data=new DataView(body.buffer);
  const u32=i=>i>=0&&i+4<=n?data.getUint32(i,true):-1;
  const rtf=[123,0,92,0,114,0,116,0,102,0,49,0];
  const packets=[];let previousEnd=0;
  for(let i=9;i+rtf.length<=n;i++){
    if(body[i]!==rtf[0]||!rtf.every((v,k)=>body[i+k]===v))continue;
    const size=u32(i-4),end=i+2*size;
    if(size<rtf.length/2||end>n)continue;
    let raw;try{raw=mtfUtf16.decode(body.subarray(i,end));}catch{continue}
    if(!raw.trimEnd().endsWith("}"))continue;
    const role=u32(i-8),gap=i-4-previousEnd;
    const item={type:body[i-9],start:i,end,question:role===5&&gap>=30,marked:role===10&&gap>=30,
      media:/\\(?:pict|object|nonshppict|shppict)\b/i.test(raw),text:readRtf(raw,"windows-1251")};
    packets.push(item);
    if(packets.length>65000)throw Error("В MTF слишком много элементов.");
    previousEnd=end;i=end-1;
  }
  const quizzes=[];let q;
  for(const p of packets){
    if(p.question){if(q)q.bound=p.start-9;q={...p,items:[],bound:n};quizzes.push(q);}
    else if(q)q.items.push(p);
  }
  if(!quizzes.length||quizzes.length>1200)throw Error("В MTF нет распознанных заданий или их больше 1200.");
  // Exact stored 32-bit flags/permutations. No positional guesses if absent.
  function storedArray(start,end,length,valid,unique,accept=()=>true){
    if(length<1||length>40)return null;
    const candidates=new Map();
    for(let i=start;i+4+4*length<=end;i++){
      if(u32(i)!==10)continue;
      const values=Array.from({length},(_,j)=>u32(i+4+4*j));
      if(values.every(valid)&&accept(values)&&(!unique||new Set(values).size===length))
        candidates.set(values.join(","),values);
    }
    return candidates.size===1?candidates.values().next().value:null;
  }
  const rows=[];let skipped=0,letterTasks=0;
  for(const q of quizzes){
    if(!safeText(q.text)||q.media||q.items.some(x=>x.media||!safeText(x.text))){skipped++;continue;}
    const question=q.text,items=q.items,opts=items.map(x=>x.text);
    let row=null;
    if([1,2].includes(q.type)&&items.length>=2&&items.length<=12){
      const p=items[items.length-1].end;
      const flags=storedArray(p,Math.min(q.bound,p+512),items.length,v=>v===0||v===1,false,
        v=>q.type===1?v.reduce((a,b)=>a+b,0)===1:v.some(Boolean));
      if(flags)row={question,options:opts,correct:flags.flatMap((x,i)=>x?[i]:[])};
    }else if(q.type===3&&items.length>=2&&items.length<=40){
      row={type:"order",question,steps:opts};
    }else if(q.type===4){
      const starts=items.flatMap((item,i)=>item.marked?[i]:[]);
      const matches=[];
      if(starts[0]===0)for(const split of starts.slice(1)){
        if(split<2||split>=items.length||items.length-split>40)continue;
        const right=opts.slice(split),perm=storedArray(items[split-1].end,items[split].start-4,split,x=>x>=1&&x<=right.length,true);
        if(perm)matches.push({type:"match",question,left:opts.slice(0,split).map((text,i)=>({text,match:perm[i]-1})),right});
      }
      if(matches.length===1)row=matches[0];
    }else if(q.type===9&&!items.length){
      // 10.2 word-reordering record: a single UTF-16 answer at the end
      // of the settings record, followed by a five-byte empty suffix.
      const p=q.end+53,len=u32(p),end=p+4+2*len;
      if(body[p-1]===1&&len>=2&&len<=80&&end+5===q.bound&&body.subarray(end,end+5).every(x=>x===0)){
        try{
          const word=mtfUtf16.decode(body.subarray(p+4,end));
          if(/^[\p{L}\p{M}][\p{L}\p{M} -]*$/u.test(word)){
            const letters=Array.from(word.replace(/[ -]/gu,""));
            const pivot=letters.findIndex(x=>x!==letters[0]);
            const shuffled=pivot>0?[...letters.slice(pivot),...letters.slice(0,pivot)]:letters;
            row={type:"free",question:question+"\n\nБуквы: "+shuffled.join(" "),accepted:[word]};letterTasks++;
          }
        }catch{}
      }
    }
    if(row)rows.push(row);else skipped++;
  }
  if(!rows.length)throw Error("В MTF не найдено заданий с поддерживаемым типом и однозначным ключом.");
  return {rows,skipped,letterTasks};
}
