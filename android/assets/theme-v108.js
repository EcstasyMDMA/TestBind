"use strict";

const DEFAULT_NEON="#56F5C2";
const cleanNeon=raw=>/^#?[\dA-F]{6}$/i.test(String(raw??"").trim())?"#"+String(raw).trim().replace(/^#/,"").toUpperCase():null;
const colorRgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const colorHex=rgb=>"#"+rgb.map(v=>Math.round(v).toString(16).padStart(2,"0")).join("").toUpperCase();
const blendTheme=(a,b,t)=>a.map((v,i)=>Math.round(v*(1-t)+b[i]*t));
const luminance=c=>c.map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((s,x,i)=>s+x*[.2126,.7152,.0722][i],0);
const ratioTheme=(a,b)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
function neonPalette(hex){
  const rgb=colorRgb(hex);
  const bg=blendTheme([7,7,9],rgb,.012),panel=blendTheme([14,14,17],rgb,.021);
  const wash=blendTheme([22,22,25],rgb,.050),outline=blendTheme([57,57,63],rgb,.115);
  let ink=rgb;
  for(let n=0;n<20&&Math.min(ratioTheme(ink,bg),ratioTheme(ink,panel),ratioTheme(ink,wash),ratioTheme(ink,[9,10,16]))<4.8;n++){
    ink=blendTheme(rgb,[255,255,255],(n+1)*.05);
  }
  return {bg:colorHex(bg),panel:colorHex(panel),wash:colorHex(wash),outline:colorHex(outline),ink:colorHex(ink),glow:"rgba("+ink.join(",")+",.22)"};
}
let selectedChrome=["#FFF8EC",false,"#4C436F","#302633","#675B59","#EEE6F0"];
globalThis.refreshThemeChrome=()=>globalThis.CardsHtml?.setChrome?.(...selectedChrome);
function initLook(){
  prefs.neon=cleanNeon(prefs.neon)||DEFAULT_NEON;
  const panel=$("#theme-panel"),trigger=$("#theme-settings"), status=$("#neon-status"),picker=$("#neon-picker"),hex=$("#neon-hex");
  const slider=$("#text-scale"),scaleValue=$("#text-scale-value");
  const normalizeScale=value=>Math.max(90,Math.min(140,Math.round(value/5)*5));
  prefs.textScale=typeof prefs.textScale==="number"&&Number.isFinite(prefs.textScale)?
    normalizeScale(prefs.textScale):prefs.big?120:100;
  slider.value=prefs.textScale;
  function applyTextScale(){
    document.documentElement.style.setProperty("--text-scale",prefs.textScale+"%");
    scaleValue.value=prefs.textScale+"%";
    slider.setAttribute("aria-valuetext",prefs.textScale+" процентов");
  }
  slider.oninput=()=>{prefs.textScale=normalizeScale(Number(slider.value));prefs.big=prefs.textScale>=120;applyTextScale();};
  slider.onchange=()=>save("prefs",prefs);
  applyTextScale();
  function apply(){
    const html=document.documentElement;
    for(const [id,key] of [["theme","dark"],["contrast","contrast"]]){
      html.classList.toggle(key,Boolean(prefs[key]));$("#"+id).setAttribute("aria-pressed",String(Boolean(prefs[key])));
    }
    const p=neonPalette(prefs.neon);
    for(const [key,value] of Object.entries(p))html.style.setProperty("--neon-"+key,value);
    $("#neon-fields").hidden=!prefs.dark;
    $("#theme").textContent=prefs.dark?"Тёмная · Неон":"Светлая · Бумага";
    picker.value=prefs.neon;hex.value=prefs.neon;syncNeonMenuChip(prefs.neon);
    panel.querySelectorAll("[data-neon]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.neon===prefs.neon)));
    const style=getComputedStyle(html);
    const token=key=>style.getPropertyValue("--"+key).trim();
    selectedChrome=[token("panel"),Boolean(prefs.dark),token("ink"),token("text"),token("muted"),token("wash")];
    const meta=$('meta[name=theme-color]');if(meta)meta.content=selectedChrome[0];
    globalThis.refreshThemeChrome();
  }
  function selectColor(value){
    const color=cleanNeon(value);
    if(!color){hex.setAttribute("aria-invalid","true");status.textContent="Введи шесть шестнадцатеричных знаков, например #B080FF.";status.classList.add("error");return;}
    hex.removeAttribute("aria-invalid");status.classList.remove("error");
    prefs.neon=color;apply();save("prefs",prefs);
    status.textContent=neonPalette(color).ink===color?"Неон сохранён.":"Цвет сохранён. Для текста оттенок осветлён, чтобы его было видно.";
  }
  trigger.onclick=()=>{panel.hidden=!panel.hidden;trigger.setAttribute("aria-expanded",String(!panel.hidden));};
  panel.onkeydown=e=>{if(e.key==="Escape"){panel.hidden=true;trigger.setAttribute("aria-expanded","false");trigger.focus();}};
  for(const [id,key] of [["theme","dark"],["contrast","contrast"]]){
    $("#"+id).onclick=()=>{prefs[key]=!prefs[key];apply();save("prefs",prefs);};
  }
  $("#neon-form").onsubmit=e=>{e.preventDefault();selectColor(hex.value);};
  picker.onchange=()=>selectColor(picker.value);
  installNeonMenu(picker);
  panel.querySelectorAll("[data-neon]").forEach(b=>b.onclick=()=>selectColor(b.dataset.neon));
  apply();
}
