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
