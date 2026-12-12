"use strict";

let touchAudio=null, touchClips=null, touchPending=false, touchLast=-Infinity;
function makeTouchClip(audio,answer){
  const rate=audio.sampleRate;
  const clip=audio.createBuffer(1,Math.ceil(rate*(answer?.032:.026)),rate);
  const wave=clip.getChannelData(0);
  let seed=answer?4049:977, smooth=0;
  for(let i=0;i<wave.length;i++){
    const t=i/rate, frac=i/(wave.length-1);
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    smooth=.74*smooth+.26*(seed/2147483648-1);
    const envelope=Math.sin(Math.PI*frac)**1.4*Math.exp(-70*t);
    const thock=Math.sin(2*Math.PI*(answer?820:530)*t);
    wave[i]=envelope*(.09*smooth+.073*thock);
  }
  return clip;
}
function playTouchClick(answer=false){
  if(prefs.uiSounds===false||document.hidden||touchPending||performance.now()-touchLast<55)return;
  try{
    const Context=window.AudioContext||window.webkitAudioContext;
    if(!Context)return;
    if(!touchAudio||touchAudio.state==="closed"){
      touchAudio=new Context();touchClips=null;
    }
    const audio=touchAudio;
    const play=()=>{
      if(document.hidden||prefs.uiSounds===false||audio.state!=="running")return;
      touchClips??=[makeTouchClip(audio,false),makeTouchClip(audio,true)];
      const event=audio.createBufferSource();event.buffer=touchClips[Number(answer)];
      event.connect(audio.destination);event.onended=()=>event.disconnect();event.start();
      touchLast=performance.now();
    };
    if(audio.state==="running")play();
    else{
      touchPending=true;
      const started=performance.now();
      audio.resume().then(()=>{if(performance.now()-started<300)play()}).catch(()=>{}).finally(()=>{touchPending=false});
    }
  }catch{touchPending=false;}
}
function initTouchSounds(){
  const control=$("#ui-sounds");
  control.checked=prefs.uiSounds!==false;
  control.addEventListener("change",e=>{
    prefs.uiSounds=control.checked;save("prefs",prefs);
    if(e.isTrusted&&control.checked)playTouchClick();
  });
  document.addEventListener("click",e=>{
    if(!e.isTrusted||e.button!==0||!(e.target instanceof Element))return;
    const button=e.target.closest("button,[role=button],summary");
    if(!button||button.matches(":disabled,[aria-disabled=true]")||button.closest("[inert]"))return;
    playTouchClick(Boolean(button.closest("#structured-response")));
  },true);
  document.addEventListener("change",e=>{
    if(!e.isTrusted||!(e.target instanceof Element)||e.target===control||e.target.matches(":disabled"))return;
    if(e.target.matches("#root input:is([type=checkbox],[type=radio]), #structured-response select, .attempt-block-picker input:is([type=checkbox],[type=radio])"))
      playTouchClick(Boolean(e.target.closest(".answer-fieldset,#structured-response")));
  },true);
}
