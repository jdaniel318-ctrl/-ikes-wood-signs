import {sheetDescription} from './takeoff-drawings.mjs?v=fieldbook27';
import {loadConcreteBasis} from './takeoff-scope.mjs?v=r38';
let register;
export function loadRegister(){
 register??=fetch(new URL('./takeoff-atlas-register.json?v=r38',import.meta.url)).then(r=>{
  if(!r.ok)throw Error('The quantities register could not be loaded.');return r.json();
 }).catch(e=>{register=null;throw e;});
 return register;
}
const sourceCache=new WeakMap();
async function match(src,register){
 if(src.type!=='pdf')return null;
 const cached=sourceCache.get(src);if(cached?.data===src.data)return cached.promise;
 const length=src.data.length-src.data.indexOf(',')-1;
 const candidates=register.sources.filter(s=>4*Math.ceil(s.bytes/3)===length);
 const promise=(async()=>{
  if(!candidates.length)return null;
  const payload=src.data.slice(src.data.indexOf(',')+1);
  let bytes;
  if(typeof Uint8Array.fromBase64==='function')bytes=Uint8Array.fromBase64(payload);
  else{
   // Read the current source bytes even if a viewer still holds a previous revision.
   bytes=new Uint8Array(candidates[0].bytes+2);
   let offset=0;
   for(let i=0;i<payload.length;i+=65536){
    const chunk=atob(payload.slice(i,i+65536));
    for(let j=0;j<chunk.length;j++)bytes[offset++]=chunk.charCodeAt(j);
   }
   bytes=bytes.subarray(0,offset);
  }
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  const hex=[...new Uint8Array(hash)].map(n=>n.toString(16).padStart(2,'0')).join('');
  return candidates.find(r=>r.sha256===hex)||null;
 })();sourceCache.set(src,{data:src.data,promise});
 try{return await promise;}catch(e){sourceCache.delete(src);throw e;}
}
export async function atlasBasis(project){
 const [data,templates]=await Promise.all([loadRegister(),loadConcreteBasis()]);
 const matches=await Promise.all(project.sources.map(s=>match(s,data)));
 const pages=new Map(),blocked=new Set(),sources=new Map();
 for(const s of project.sheets){
  const num=matches[s.source]?.pages[s.page];
  if(num){pages.set(s,num);if(!sources.has(num)||s.marks.length)sources.set(num,s);}
  else{
   const code=sheetDescription(s).code.match(/^C[-.](\d+)$/i);
   if(code)blocked.add(Number(code[1]));
  }
 }
 for(const num of blocked){if(sources.has(num))sources.delete(num);else blocked.delete(num);}
 for(const [s,num] of pages)if(blocked.has(num))pages.delete(s);
 return {data,templates,pages,sources,blocked,gradeHash:matches[sources.get(9)?.source]?.sha256};
}
const previews=new WeakMap();
export async function sheetImage(p,s,getDoc,crop){
 const src=p.sources[s.source],key=s.page+'|'+(crop||[]).join(',');
 let cache=previews.get(src);if(!cache||cache.data!==src.data){cache=new Map();cache.data=src.data;previews.set(src,cache);}
 if(cache.has(key))return cache.get(key);
 const task=(async()=>{
  const source=await getDoc(src),pg=src.type==='pdf'?await source.getPage(s.page):null;
  const full=pg?pg.getViewport({scale:1}):source;
  const [x,y,w,h]=crop||[0,0,full.width,full.height],factor=Math.min(2.3,1500/w,1300/h);
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(w*factor));canvas.height=Math.max(1,Math.round(h*factor));
  const ctx=canvas.getContext('2d');
  try{
   if(pg)await pg.render({canvasContext:ctx,viewport:pg.getViewport({scale:factor}),transform:[1,0,0,1,-x*factor,-y*factor]}).promise;
   else ctx.drawImage(source,x,y,w,h,0,0,canvas.width,canvas.height);
   return {src:canvas.toDataURL('image/jpeg',.88),view:[x,y,w,h]};
  }finally{canvas.width=canvas.height=1;}
 })();cache.set(key,task);if(cache.size>12)cache.delete(cache.keys().next().value);
 try{return await task;}catch(e){cache.delete(key);throw e;}
}
