"use strict";

let selectedChrome="#FFF8EC";
globalThis.refreshThemeChrome=()=>globalThis.CardsHtml?.setChrome?.(selectedChrome,prefs.dark===true);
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
    selectedChrome=prefs.dark?p.bg:"#FFF8EC";
    const meta=$('meta[name=theme-color]');if(meta)meta.content=selectedChrome;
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
