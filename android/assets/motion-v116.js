"use strict";

// Decoration only: actions never wait for the animation to finish.
const reducedMotion=matchMedia("(prefers-reduced-motion: reduce)");
const runningMotion=new WeakMap(), activeMotion=new Set();
const motionEasing="cubic-bezier(.19,.77,.27,1)";
reducedMotion.addEventListener?.("change",event=>{
  if(event.matches)for(const a of activeMotion)a.cancel();
});
function motion(el,frames,duration){
  if(!el||reducedMotion.matches||typeof el.animate!=="function")return;
  runningMotion.get(el)?.cancel();
  const a=el.animate(frames,{duration,easing:motionEasing});
  runningMotion.set(el,a);activeMotion.add(a);
  const clear=()=>{activeMotion.delete(a);if(runningMotion.get(el)===a)runningMotion.delete(el);};
  a.addEventListener("finish",clear,{once:true});a.addEventListener("cancel",clear,{once:true});
}
function softEnter(el,offset=10,duration=245){
  motion(el,[{opacity:.62,transform:"translateY("+offset+"px)"},{opacity:1,transform:"translateY(0)"}],duration);
}
function animatePane(el,direction){
  motion(el,[{opacity:.55,transform:"translate("+Math.sign(direction)*18+"px, 5px)"},{opacity:1,transform:"translate(0, 0)"}],280);
}
function animateFolderView(){
  softEnter(document.querySelector("#saved-list"),11,265);
  softEnter(document.querySelector(".test-folder-current-actions"),6,215);
}
function animateQuestion(s){
  const before=s.motionIndex;
  if(before===s.idx)return; // Feedback must not replay the question entrance.
  s.motionIndex=s.idx;
  if(!Number.isInteger(before)){softEnter(document.querySelector("#question"),8,215);return;}
  animatePane(document.querySelector("#question"),s.idx-before);
  const fill=document.querySelector(".fill > span");
  motion(fill,[{transform:"scaleX("+((before+1)/(s.idx+1))+")"},{transform:"scaleX(1)"}],235);
}
