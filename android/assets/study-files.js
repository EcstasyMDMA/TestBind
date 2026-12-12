"use strict";

const DOC_MAX=12*1024*1024;
const XML_MAX=4*1024*1024;
const TESTS_KEY="kart-test-v1-saved-tests";

function decodeStudyText(bytes){
  if(bytes[0]===255&&bytes[1]===254)return new TextDecoder("utf-16le").decode(bytes);
  if(bytes[0]===254&&bytes[1]===255)return new TextDecoder("utf-16be").decode(bytes);
  try{return new TextDecoder("utf-8",{fatal:true}).decode(bytes)}
  catch{return new TextDecoder("windows-1251").decode(bytes)}
}
async function documentXmlFromZip(bytes, pick = name=>name==="word/document.xml", all=false){
  const extracted=[];let total=0;
  const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const u32=i=>dv.getUint32(i,true), u16=i=>dv.getUint16(i,true);
  let e=-1;
  for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--){
    if(u32(i)===0x06054b50&&i+22+u16(i+20)===bytes.length){e=i;break}
  }
  if(e<0||u16(e+4)!==0||u16(e+6)!==0)throw Error("Файл не похож на обычный DOCX.");
  const stop=u32(e+16)+u32(e+12), n=u16(e+10);
  if(n>4096||stop>e)throw Error("Структура DOCX не поддерживается.");
  let i=u32(e+16);
  for(let k=0;k<n;k++){
    if(i+46>stop||u32(i)!==0x02014b50)throw Error("Оглавление DOCX повреждено.");
    const nameSize=u16(i+28), jump=46+nameSize+u16(i+30)+u16(i+32);
    if(i+jump>stop)throw Error("Оглавление DOCX повреждено.");
    const name=new TextDecoder().decode(bytes.subarray(i+46,i+46+nameSize));
    if(pick(name)){
      const encryption=u16(i+8)&1, method=u16(i+10), length=u32(i+20), output=u32(i+24), off=u32(i+42);
      if((total+=output)>XML_MAX||extracted.length>=200||encryption||output>XML_MAX||length>DOC_MAX||off+30>i||u32(off)!==0x04034b50)throw Error("Документ защищён, повреждён или слишком велик.");
      const start=off+30+u16(off+26)+u16(off+28);
      if(start+length>i)throw Error("Данные документа повреждены.");
      const data=bytes.subarray(start,start+length);
      if(method===0){if(length!==output)throw Error("Размер документа не совпал.");const contents=new TextDecoder().decode(data);if(!all)return contents;extracted.push({name,contents});i+=jump;continue;}
      if(method!==8)throw Error("Этот формат сжатия DOCX не поддерживается.");
      let transform;try{transform=new DecompressionStream("deflate-raw")}catch{throw Error("Для DOCX нужен обновлённый браузер или Android System WebView. Можно сохранить документ как TXT.");}
      const reader=new Blob([data]).stream().pipeThrough(transform).getReader(), parts=[];
      let size=0;
      try{
        for(;;){
          const {done,value}=await reader.read();if(done)break;
          size+=value.length;
          if(size>XML_MAX||size>output){await reader.cancel();throw Error("Распакованный текст DOCX слишком большой или повреждён.");}
          parts.push(value);
        }
      }finally{reader.releaseLock()}
      if(size!==output)throw Error("Размер документа не совпал.");
      const contents=await new Blob(parts).text();if(!all)return contents;extracted.push({name,contents});
    }
    i+=jump;
  }
  if(all&&extracted.length)return extracted;
  throw Error("В документе не найден основной текст.");
}
let lastWordMeta=null;
async function readWord(bytes){
  const xml=await documentXmlFromZip(bytes);
  if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error("DOCX с внешними определениями XML не поддерживается.");
  const doc=new DOMParser().parseFromString(xml,"application/xml");
  if(doc.getElementsByTagNameNS("*","parsererror").length)throw Error("Текст Word повреждён.");
  const ns="http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const strict="http://purl.oclc.org/ooxml/wordprocessingml/main";
  const word=n=>n.namespaceURI===ns||n.namespaceURI===strict;
  const body=doc.getElementsByTagNameNS(ns,"body")[0]??doc.getElementsByTagNameNS(strict,"body")[0];
  if(!body)throw Error("В DOCX не найдено содержимое.");
  const headings=new Set();
  function runs(el){
    const hits=[];
    let first=true, total=0, emph=0;
    function put(v,b){
      if(first){
        const top=v.split("\n")[0].replace(/[\s\d.)]/g,"").length;
        total+=top;if(b)emph+=top;
        if(v.includes("\n"))first=false;
      }
      hits.push(v);
    }
    function walk(node,b=false){
      if(word(node)&&node.localName==="r"){
        const flag=Array.from(node.children).find(x=>word(x)&&x.localName==="rPr");
        const bold=Array.from(flag?.children??[]).find(x=>word(x)&&x.localName==="b");
        b=Boolean(bold&&!Array.from(bold.attributes).some(x=>x.localName==="val"&&/^(?:0|false|off)$/i.test(x.value)));
      }
      if(word(node)&&node.localName==="t"){put(node.textContent,b);return}
      if(word(node)&&node.localName==="tab"){put("\t",b);return}
      if(word(node)&&["br","cr"].includes(node.localName)){put("\n",b);return}
      if(word(node)&&["drawing","pict","object"].includes(node.localName)){put("\n[Рисунок или схема в исходном DOCX]\n",false);return}
      if(word(node)&&node.localName==="del")return;
      for(const kid of node.children)walk(kid,b);
    }
    walk(el);
    const text=hits.join("").trim();
    if(total>=5&&emph/total>=.65)headings.add(text.split("\n")[0].trim());
    return text;
  }
  function blocks(el,depth=0){
    if(depth>60)throw Error("Слишком сложная структура Word.");
    const out=[];
    for(const node of el.children){
      if(!word(node))continue;
      if(node.localName==="p")out.push(runs(node));
      else if(node.localName==="tbl"){
        for(const row of Array.from(node.children).filter(x=>word(x)&&x.localName==="tr")){
          const cell=Array.from(row.children).filter(x=>word(x)&&x.localName==="tc").map(x=>blocks(x,depth+1).join(" ").replace(/\s+/g," ").trim());
          if(cell.some(Boolean))out.push(cell.join("\t"));
        }
      }else if(["sdt","sdtContent","customXml","ins"].includes(node.localName))out.push(...blocks(node,depth+1));
    }
    return out;
  }
  const text=blocks(body).join("\n").trim();lastWordMeta={text,headings};return text;
}
function readRtf(bytes,defaultCp="windows-1252"){
  const unicode=typeof bytes==="string", src=unicode?bytes:new TextDecoder("windows-1252").decode(bytes);
  if(!/^\s*\{\\rtf\d/i.test(src))throw Error("Файл не похож на RTF.");
  const ignored=new Set(["fonttbl","colortbl","stylesheet","info","pict","object","objdata","header","footer","headerl","headerr","footerl","footerr","generator","fldinst","filetbl","listtable","listoverridetable","themedata","datastore","xmlnstbl","nonshppict","shppict"]);
  let st={skip:false,uc:1,cp:defaultCp}, stack=[], out=[], fallback=0;
  let reader=new TextDecoder(st.cp), readCode=st.cp;
  const put=x=>{if(fallback>0){fallback--;return}if(!st.skip)out.push(x)};
  const putByte=b=>{
    if(readCode!==st.cp){reader=new TextDecoder(st.cp);readCode=st.cp}
    put(reader.decode(Uint8Array.of(b)));
  };
  for(let i=0;i<src.length;){
    const c=src[i++];
    if(c==="{"){if(stack.length>=180)throw Error("Слишком сложная структура RTF.");stack.push(st);st={...st};continue}
    if(c==="}"){st=stack.pop()??st;continue}
    if(c==="\r"||c==="\n")continue;
    if(c!=="\\"){
      if(!unicode&&c.charCodeAt(0)>127)putByte(bytes[i-1]);else put(c);
      continue;
    }
    const token=src[i++];
    if(token==="*" ){st.skip=true;continue}
    if(token==="'"){
      const hex=src.slice(i,i+2);i+=2;
      if(/^[0-9a-f]{2}$/i.test(hex))putByte(parseInt(hex,16));
      continue;
    }
    if(!/[a-z]/i.test(token??"")||!token){
      if(token==="~")put(" ");else if(token==="_")put("‑");else if("\\{}".includes(token??"@")&&token)put(token);
      continue;
    }
    let j=i;
    while(j<src.length&&/[a-z]/i.test(src[j]))j++;
    const key=(token+src.slice(i,j)).toLowerCase();i=j;
    if(src[j]==="-")j++;
    while(j<src.length&&/\d/.test(src[j]))j++;
    const n=Number(src.slice(i,j));i=j+(src[j]===" "?1:0);
    if(ignored.has(key)){st.skip=true;continue}
    if(key==="bin"){
      if(n<0||n>src.length-i)throw Error("RTF повреждён.");
      i+=n;continue;
    }
    if(key==="ansicpg"&&[1250,1251,1252,1253,1254,1255,1256,1257,1258].includes(n)){st.cp="windows-"+n;continue}
    if(key==="uc"){st.uc=Math.max(0,Math.min(16,n));continue}
    if(st.skip)continue;
    if(key==="u"){
      fallback=0;out.push(String.fromCharCode((n+65536)&65535));fallback=st.uc;continue;
    }
    const mapped=({par:"\n",line:"\n",tab:"\t",cell:"\t",row:"\n",emdash:"—",endash:"–",bullet:"•",lquote:"‘",rquote:"’",ldblquote:"“",rdblquote:"”"})[key];
    if(mapped)put(mapped);
  }
  return out.join("").replace(/\t+\n/g,"\n").trim();
}
async function readStudyFile(f){
  if(!f)return null;
  lastWordMeta=null;lastDocumentNote="";
  if(f.size>DOC_MAX)throw Error("Файл больше 12 МБ.");
  const ext=f.name.split(".").pop().toLowerCase(), bytes=new Uint8Array(await f.arrayBuffer());
  let text,pdf;
  if(ext==="docx")text=await readWord(bytes);
  else if(ext==="rtf")text=readRtf(bytes);
  else if(ext==="mtf"){
    const {rows,skipped,letterTasks}=await importMyTestMtf(bytes);
    lastDocumentNote=[skipped?"Не импортировано заданий: "+skipped+".":"",letterTasks?"Перестановка букв перенесена как ввод слова.":""].filter(Boolean).join(" ");
    text=JSON.stringify(rows);
  }
  else if(ext==="pdf"){pdf={file:f,pages:await inspectPdfPages(bytes)};text=pdfPageText(pdf.pages);}
  else if(ext==="fb2")text=readableXML(decodeStudyText(bytes),ext);
  else if(ext==="odt"||ext==="ods"||ext==="pptx"){
    const files=await documentXmlFromZip(bytes,ext==="pptx"?n=>/^ppt\/slides\/slide\d+\.xml$/.test(n):n=>n==="content.xml",true);
    files.sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));
    text=files.map(x=>readableXML(x.contents,ext)).filter(Boolean).join("\n\n");
  }
  else if(["txt","rxt","md","markdown","log","text","csv","tsv","json","html","htm"].includes(ext))text=decodeStudyText(bytes);
  else if(ext==="doc")throw Error("Старый Word .doc пока не поддерживается. Сохрани его как .docx или .rtf.");
  else throw Error("Выбери PDF, DOCX, ODT, ODS, PPTX, FB2, RTF, TXT, CSV, TSV, Markdown, HTML, JSON, MTF или картинку.");
  text=text.trim();
  if((!text&&!pdf)||text.includes("\0"))throw Error("В файле не найден читаемый текст.");
  if(text.length>1500000&&!["html","htm"].includes(ext))throw Error("В документе слишком много текста для одного импорта.");
  return {text,ext,pdf};
}
function localTestList(){
  const raw=localStorage.getItem(TESTS_KEY);
  if(!raw)return [];
  const v=JSON.parse(raw);
  if(!Array.isArray(v))throw Error("Хранилище тестов повреждено.");
  return v;
}
function writeTestList(rows){
  const raw=JSON.stringify(rows);
  if(raw.length>2100000)throw Error("Хранилище заполнено. Удали один из сохранённых тестов.");
  try{localStorage.setItem(TESTS_KEY,raw)}
  catch{throw Error("Не удалось записать тест: браузер не дал доступ или хранилище заполнено.")}
}
function savedToast(text,isError=false){
  const el=document.querySelector("#saved-status");
  if(el){el.textContent=text;el.classList.toggle("error",isError)}
}
function drawSavedTests(){
  const list=$("#saved-list");list.replaceChildren();
  let tests;
  try{tests=localTestList()}catch(e){const warning=document.createElement("p");warning.className="error";warning.textContent=e.message;list.append(warning);return}
  const {visible,folders}=drawFolderNavigation(list,tests);
  if(!visible.length){
    const p=document.createElement("small");p.textContent=testFolderView===NO_TEST_FOLDER?"Нет тестов без папки.":testFolderView?"В этой папке нет тестов на этом уровне.":"Пока нет импортированных или созданных тестов.";list.append(p);return;
  }
  for(const entry of visible){
    const row=document.createElement("div");row.className="saved-row";
    const name=document.createElement("strong");name.textContent=entry.name;
    const cards=isStoredCards(entry);
    const sub=document.createElement("small"), n=entry.questionCount??entry.questions?.length??0;
    const one=n%10,ten=n%100;
    sub.textContent=n+(ten>=11&&ten<=14?" вопросов":one===1?" вопрос":one>=2&&one<=4?" вопроса":" вопросов");
    if(cards)sub.textContent="Карточки · "+n;
    const play=document.createElement("button");play.className="primary";play.textContent=cards?"Учить карточки":"Начать";
    play.onclick=async()=>{
      play.disabled=true;
      try{const saved=await hydrateStoredTest(entry);const items=parse(JSON.stringify(saved.questions)).items;play.disabled=false;if(cards)showFlashcards(entry,items);else{deck=items;runDeckWithBlockPicker(deck,play,{grading:saved.grading});}}
      catch(e){testFolderMessage(e.message,true);}finally{play.disabled=false;}
    };
    const loadButton=document.createElement("button");loadButton.textContent=cards?"Пройти как тест":"Настроить";
    loadButton.onclick=async()=>{
      let saved;try{saved=await hydrateStoredTest(entry);}catch(e){testFolderMessage(e.message,true);return;}
      if(cards){try{deck=cardDraftAsTest(parse(JSON.stringify(saved.questions)).items);runDeckWithBlockPicker(deck,loadButton,{grading:saved.grading});}catch(e){testFolderMessage(e.message,true);}return;}
      const encoded=JSON.stringify(saved.questions);
      if(workDraft&&workDraft!==encoded&&!await themedConfirm("Заменить текущий черновик сохранённым тестом?",{title:"Заменить черновик?",confirmLabel:"Заменить"}))return;
      setWorkDraft(encoded,entry.name,saved.grading,saved.credits,entry.creator,entry.creatorDetails);$("#saved-name").value=entry.name;
      pane("import");load(false); savedToast('Тест «'+entry.name+'» открыт. Выбери режим и нажми «Начать тест».');
    };
    const viewQuestions=document.createElement("button");viewQuestions.type="button";
    viewQuestions.className="saved-view-questions";viewQuestions.textContent=cards?"Посмотреть карточки":"Посмотреть вопросы";
    viewQuestions.dataset.savedKey=entry.id;
    viewQuestions.onclick=async()=>{viewQuestions.disabled=true;try{const saved=await hydrateStoredTest(entry);viewQuestions.disabled=false;showSavedQuestions(saved);}catch(e){testFolderMessage(e.message,true);}finally{viewQuestions.disabled=false;}};
    const remove=document.createElement("button");remove.textContent="Удалить";
    remove.onclick=async()=>{
      if(!await themedConfirm('«'+entry.name+'» исчезнет здесь и на других устройствах после синхронизации.',{title:cards?'Удалить карточки?':'Удалить тест?',confirmLabel:'Удалить',danger:true}))return;
      try{TestBindDriveLibrary.withDeletion([], [entry], ()=>writeTestList(localTestList().filter(r=>r.id!==entry.id)));removeSavedBankBody(entry);drawSavedTests();if($("#library-status"))$("#library-status").textContent=cards?"Карточки удалены.":"Тест удалён."}
      catch(e){savedToast(e.message,true)}
    };
    row.classList.add("saved-quiz-card");
    const head=folderElement("div",null,"saved-quiz-head");
    const identity=folderElement("div",null,"saved-quiz-identity");
    const meta=folderElement("div",null,"saved-quiz-meta");
    name.className="saved-quiz-title";
    meta.append(sub);
    const badge=savedRowFolderInfo(entry,folders);if(badge)meta.append(badge);
    identity.append(name,meta);

    const extras=folderElement("div",null,"saved-quiz-extras");
    extras.id="saved-quiz-extras-"+list.childElementCount;
    extras.hidden=true;
    const more=folderButton("⋯",()=>setMore(extras.hidden),"saved-quiz-more");
    more.title="Действия";
    more.setAttribute("aria-label","Действия: "+entry.name);
    more.setAttribute("aria-controls",extras.id);
    function setMore(open){
      extras.hidden=!open;
      more.setAttribute("aria-expanded",String(open));
    }
    setMore(false);
    extras.addEventListener("keydown",e=>{
      if(e.key!=="Escape")return;
      e.preventDefault();e.stopPropagation();setMore(false);more.focus();
    });
    head.append(identity,more);

    const actions=folderElement("div",null,"saved-quiz-actions");
    actions.append(play,viewQuestions);
    remove.classList.add("theme-danger");
    extras.append(loadButton,testShareButton(entry));
    const move=savedRowMoveMenu(entry,folders);if(move)extras.append(move);
    extras.append(remove);

    row.append(head,actions,extras);
    const credits=testCreditsButton(entryTestCredits(entry))||savedBankCreditsButton(entry);
    if(credits){const footer=folderElement("div",null,"saved-quiz-footer");footer.append(credits);row.append(footer);}
    list.append(row);
  }
}
function bindSavedTests(){
  drawSavedTests();
  $("#saved-save").onclick=async()=>{
    try{
      const name=$("#saved-name").value.trim();
      if(!name)throw Error("Сначала введи название теста.");
      let draft=null;try{draft=summarizeFileReview();}catch{}
      const fromCards=isStoredCards(draft);
      const q=fromCards?parse(JSON.stringify(draft.items)).items:preparedBank();
      const kind=supportsFlashcards(q)?await chooseStudyKind(fromCards):"quiz";if(!kind)return;
      const formatted=(kind==="quiz"&&fromCards?cardDraftAsTest(q):kind==="free"&&fromCards?cardDraftAsFree(q):q).map(serializeQuestion);
      if(!await saveNamedTest(name,formatted,defaultSavedTestFolder(),kind==="quiz"?workGrading:null,fromCards?draft.credits:workCredits,fromCards?draft.creator:workCreator,fromCards?draft.creatorDetails:workCreatorDetails,kind))return;
      drawSavedTests();pane("library");$("#library-status").textContent=kind==="cards"?'Карточки «'+name+'» сохранены.':'Тест «'+name+'» сохранён на устройстве.';
    }catch(e){savedToast(e.message,true)}
  };
}
