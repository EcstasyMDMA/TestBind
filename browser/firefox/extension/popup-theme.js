"use strict";
(()=>{
  const key="kart-test-v1-prefs", html=document.documentElement;
  const systemDark=matchMedia("(prefers-color-scheme: dark)");
  function apply(){
    let own;
    try{own=JSON.parse(localStorage.getItem(key));}catch{}
    const dark=typeof own?.dark==="boolean"?own.dark:systemDark.matches;
    const palette=neonPalette(cleanNeon(own?.neon)??DEFAULT_NEON);
    html.classList.toggle("dark",dark);
    html.classList.toggle("contrast",own?.contrast===true);
    for(const [name,value] of Object.entries(palette))html.style.setProperty("--neon-"+name,value);
  }
  apply();
  addEventListener("storage",event=>{if(event.key===key||event.key===null)apply();});
  systemDark.addEventListener("change",apply);
})();
