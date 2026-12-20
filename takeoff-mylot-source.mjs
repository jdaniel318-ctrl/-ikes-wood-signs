// Lot traces and PDF.js at scale 1 share the same sheet coordinates.
// Leave the sheet upright. Only the proposed surface geometry is transformed.
import {sheetInfo} from './takeoff-plan-reader.mjs?v=planview11';

const labels=new WeakMap(),drawings=new WeakMap();
const point=p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]);
const ring=p=>Array.isArray(p)&&p.length>=3&&p.every(point);
function bounds(points){
 let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity;
 for(const [u,v] of points){x=Math.min(x,u);y=Math.min(y,v);r=Math.max(r,u);b=Math.max(b,v);}
 return {x,y,r,b,w:r-x,h:b-y,cx:(x+r)*.5,cy:(y+b)*.5};
}
function inside([x,y],points){
 let yes=false;
 for(let i=0,j=points.length-1;i<points.length;j=i++){
  const [a,b]=points[i],[u,v]=points[j];
  if((b>y)!==(v>y)&&x<a+(u-a)*(y-b)/(v-b))yes=!yes;
 }
 return yes;
}
function edgeDistance([x,y],points){
 let near=Infinity;
 for(let i=0,j=points.length-1;i<points.length;j=i++){
  const [a,b]=points[i],[u,v]=points[j],dx=u-a,dy=v-b;
  const t=Math.min(1,Math.max(0,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1)));
  near=Math.min(near,Math.hypot(a+dx*t-x,b+dy*t-y));
 }
 return near;
}
// Match by containment rather than searching for a bare number. Plans often
// repeat numbers in other phases, utility callouts and stationing.
function printed(info,lot){
 if(!info?.groups?.length||!ring(lot?.points))return null;
 const groups=info.groups.map(g=>({items:g,count:new Set(g.map(a=>a.n)).size})).sort((a,b)=>b.count-a.count);
 const main=groups[0];
 if(main.count<3||main.count===groups[1]?.count)return null;
 const found=main.items.filter(a=>point(a.p)&&inside(a.p,lot.points));
 if(found.length!==1)return null;
 const a=found[0];
 if(!Number.isInteger(a.n)||!(a.size>0)||edgeDistance(a.p,lot.points)<.45*a.size)return null;
 const numbers=new Set(main.items.map(i=>i.n));
 if(!numbers.has(a.n-1)&&!numbers.has(a.n+1))return null;
 return a;
}
export function matchLabel(info,row){
 const lot=row?.lot,number=/^(?:lot\s*#?\s*)?0*(\d+)$/i.exec(String(lot?.name??'').trim());
 const label=number&&printed(info,lot);
 return label?label.n===Number(number[1])?'match':'mismatch':'unknown';
}
async function sheetPage(host,row){
 const p=host?.project,s=p?.sheets?.[row?.sheetIndex],source=p?.sources?.[s?.source];
 if(source?.type!=='pdf'||!host?.sourceDoc)return null;
 const doc=await host.sourceDoc(source);
 return doc.getPage(s.page);
}
function pageInfo(page){
 if(!page)return Promise.resolve(null);
 if(!labels.has(page))labels.set(page,sheetInfo(page).catch(()=>{labels.delete(page);return null;}));
 return labels.get(page);
}
export async function sourceInfo(host,row){
 try{return await pageInfo(await sheetPage(host,row));}catch{return null;}
}
function anchor(points){
 const b=bounds(points);
 let best=null,d=-1;
 for(let y=1;y<10;y++)for(let x=1;x<10;x++){
  const pt=[b.x+x*b.w/10,b.y+y*b.h/10];
  if(!inside(pt,points))continue;
  const gap=edgeDistance(pt,points)-.18*Math.hypot(pt[0]-b.cx,pt[1]-b.cy);
  if(gap>d){d=gap;best=pt;}
 }
 return best;
}
function fitFrame(points,width,height){
 const b=bounds(points),d=Math.max(b.w,b.h,.001);
 const k=Math.min(width/(2.55*d),height/(2.35*d));
 const x=width/2-b.cx*k,y=height/2-b.cy*k;
 return {x,y,k,xy:([u,v])=>[k*u+x,k*v+y]};
}
function paint(canvas,row,rows,q,overlay,view,paper,info){
 const ctx=canvas.getContext('2d'),{width,height}=canvas;
 const {xy,k,ratio}=view,lot=row.lot,match=matchLabel(info,row),label=printed(info,lot);
 const color=match==='mismatch'?'#b34824':'#2655b1';
 ctx.save();
 ctx.setTransform(ratio,0,0,ratio,0,0);
 ctx.lineCap=ctx.lineJoin='round';
 function trace(points){
  const [x,y]=points[0];ctx.moveTo(x,y);
  for(let i=1;i<points.length;i++)ctx.lineTo(...points[i]);
  ctx.closePath();
 }
 function shape(points,fill,line,weight){
  ctx.beginPath();trace(points);
  if(fill){ctx.fillStyle=fill;ctx.fill();}
  if(line){ctx.strokeStyle=line;ctx.lineWidth=weight;ctx.stroke();}
 }
 const selected=lot.points.map(xy);
 const w=width/ratio,h=height/ratio;
 // Provide immediate vector context before the full plan has loaded or
 // when a source PDF is unavailable. Never borrow a different sheet.
 if(paper){
  ctx.beginPath();ctx.rect(0,0,w,h);trace(selected);
  ctx.fillStyle='rgba(238,244,252,.48)';ctx.fill('evenodd');
 }else{
  ctx.fillStyle='#e8eef6';ctx.fillRect(0,0,w,h);
  for(const other of rows){
   if(other.sheetIndex!==row.sheetIndex||other.lotIndex===row.lotIndex||!ring(other.lot?.points))continue;
   const poly=other.lot.points.map(xy),bb=bounds(poly);
   if(bb.r<0||bb.b<0||bb.x>w||bb.y>h)continue;
   shape(poly,'#fff','#a5b5ce',1.15);
   const pos=anchor(poly),name=String(other.lot.name||'').replace(/^lot\s+/i,'');
   ctx.font='600 14px Inter, sans-serif';ctx.textBaseline='middle';ctx.textAlign='center';ctx.fillStyle='#49617f';
   if(pos&&pos[0]>16&&pos[0]<w-16&&pos[1]>12&&pos[1]<h-12)ctx.fillText(name,...pos,Math.max(20,bb.w-8));
  }
 }
 shape(selected,paper?'rgba(82,157,254,.14)':'#d6e8ff','#fff',6);
 shape(selected,null,color,3);
 const pose=row.t?.pose;
 if(overlay&&match!=='mismatch'&&q&&q.status!=='hold'&&point(pose?.origin)&&Number.isFinite(pose?.angle)&&row.scale>0){
  // Inverse of the local coordinate frame used by the takeoff engine.
  const c=Math.cos(pose.angle*Math.PI/180)/row.scale,s=Math.sin(pose.angle*Math.PI/180)/row.scale;
  const site=([u,v])=>xy([pose.origin[0]+u*c-v*s,pose.origin[1]+u*s+v*c]);
  ctx.save();
  if(label&&paper){
   const [u,v]=xy(label.p),r=label.size*k;
   const rx=r*(label.n<10 ? .56 : .85);
   ctx.beginPath();ctx.rect(0,0,w,h);ctx.moveTo(u+rx,v);
   ctx.ellipse(u,v,rx,r*.61,0,0,Math.PI*2);ctx.clip('evenodd');
  }
  if(ring(q.drive))shape(q.drive.map(site),'#387de67a','#22519d',1.35);
  for(const walk of q.walks||[])if(ring(walk))shape(walk.map(site),'#ffae32bb','#a25c06',1);
  for(const part of q.parts||[])if(ring(part.points))shape(part.points.map(site),part.kind==='garage'?'#b1ddff9c':'#15366565','#203f69',1.5);
  ctx.restore();
 }
 if(!paper){
  const pos=anchor(selected);
  if(pos){
   const name=String(lot.name||'');
   ctx.font='bold 16px Inter, sans-serif';ctx.textBaseline='middle';ctx.textAlign='center';
   ctx.lineWidth=5;ctx.strokeStyle='#fff';ctx.fillStyle=color;
   ctx.strokeText(name,...pos,Math.max(24,bounds(selected).w*.75));
   ctx.fillText(name,...pos,Math.max(24,bounds(selected).w*.75));
  }
 }
 ctx.restore();
}
const release=canvas=>{if(canvas){canvas.width=1;canvas.height=1;}};
export function drawSource(element,host,row,rows,q,options={}){
 drawings.get(element)?.();
 const wrap=document.createElement('div'),status=document.createElement('span');
 wrap.style.cssText='position:relative;display:block;width:100%;height:100%;overflow:hidden;background:#f1f5fb;isolation:isolate';
 status.style.cssText='position:absolute;top:10px;left:10px;z-index:1;font:650 12px/1.4 Inter,-apple-system,sans-serif;max-width:calc(100% - 20px);padding:6px 10px;border-radius:9px;box-shadow:0 2px 6px #20386014;background:#fff;color:#24436e;border:1px solid #cad7ed;pointer-events:none';
 status.setAttribute('role','status');wrap.append(status);element.replaceChildren(wrap);
 let stopped=false,observer,job,current,previous='',ticket=0,timer;
 function cleanup(){
  if(stopped)return;
  stopped=true;observer?.disconnect();clearTimeout(timer);job?.cancel();release(current);
  wrap.remove();
  if(drawings.get(element)===cleanup){
   drawings.delete(element);
   delete element.dataset.sourceState;delete element.dataset.sourceLabel;
  }
 }
 drawings.set(element,cleanup);
 const state=(value,match,text)=>{
  element.dataset.sourceLabel=match;element.dataset.sourceState=value;
  status.textContent=text;
  status.style.color=match==='mismatch'||value==='fallback'?'#8b421e':match==='match'?'#195a49':'#24436e';
 };
 if(!ring(row?.lot?.points)){
  state('fallback','unknown','Lot outline unavailable');
  return cleanup;
 }
 const lot=row.lot.name,code=row.code||'Plan';
 const valid=t=>!stopped&&t===ticket&&wrap.parentNode===element;
 function place(canvas){
  canvas.style.cssText='position:absolute;inset:0;display:block;width:100%;height:100%;margin:0;border:none;pointer-events:none';
  canvas.setAttribute('role','img');
  canvas.setAttribute('aria-label',code+' · '+lot+' highlighted with neighboring lots in sheet orientation');
  if(current){current.remove();release(current);}
  current=canvas;wrap.prepend(canvas);
 }
 async function render(){
  if(stopped||!wrap.parentNode)return;
  const w=wrap.clientWidth,h=wrap.clientHeight;
  if(w<5||h<5)return;
  const size=w+'x'+h;
  if(size===previous)return;
  previous=size;
  const t=++ticket;
  job?.cancel();job=null;
  const ratio=Math.min(Math.max(2,devicePixelRatio||1),2.5,2300/Math.max(w,h),Math.sqrt(3800000/(w*h)));
  const view={...fitFrame(row.lot.points,w,h),ratio};
  const newCanvas=()=>{const a=document.createElement('canvas');a.width=Math.round(w*ratio);a.height=Math.round(h*ratio);return a;};
  const vector=newCanvas();
  paint(vector,row,rows,q,false,view,false,null);place(vector);
  state('loading','unknown','Opening '+code+'…');
  let paper,task;
  try{
   const page=await sheetPage(host,row);
   if(!valid(t))return;
   if(!page)throw Error('No PDF');
   const viewport=page.getViewport({scale:1});
   const b=bounds(row.lot.points);
   if(b.r<0||b.b<0||b.x>viewport.width||b.y>viewport.height)throw Error('Outside sheet');
   const info=await pageInfo(page);if(!valid(t))return;
   paper=newCanvas();
   const k=view.k*ratio;
   job=task=page.render({canvasContext:paper.getContext('2d'),viewport,
    transform:[k,0,0,k,view.x*ratio,view.y*ratio]});
   await task.promise;
   if(!valid(t))return;
   paint(paper,row,rows,q,options.overlay,view,true,info);place(paper);paper=null;
   const match=matchLabel(info,row),label=printed(info,row.lot);
   state('ready',match,match==='match'?code+' · Printed '+lot+' matches':
    match==='mismatch'?code+' · Printed lot '+label.n+' differs from '+lot:code+' · Verify lot number on sheet');
  }catch{
   if(valid(t)){
    if(options.overlay)paint(vector,row,rows,q,true,view,false,null);
    state('fallback','unknown','Source PDF unavailable · Traced lots');
   }
  }finally{
   release(paper);if(job===task)job=null;
  }
 }
 const update=()=>{clearTimeout(timer);timer=setTimeout(render,90);};
 if(typeof ResizeObserver==='function'){observer=new ResizeObserver(update);observer.observe(wrap);}
 render();return cleanup;
}
