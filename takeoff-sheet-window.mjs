// Keep one modest overview per open sheet. Render only the screen-sized PDF
// crop at high zoom. Coordinates and distances always refer to the source.
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const sizeCanvas=(canvas,w,h)=>{canvas.width=Math.max(1,Math.round(w));canvas.height=Math.max(1,Math.round(h));};
export function sheetWindow(stage,events){
 const base=stage.querySelector('.fp-sheet'),detail=stage.querySelector('.fp-sharp');
 const pending=new Map();
 let src=null,view=null,generation=0,render=null,timer=0,detailID=0,job=null,raf=0;
 let width=1,height=1,scale=1,originX=0,originY=0;
 let zoom=1,cx=0,cy=0,down=null,last=null;
 const snapshot=()=>src?{cx,cy,zoom}:null;
 const at=(x,y)=>[(x-originX)/scale,(y-originY)/scale];
 function cancelRefine(){
  clearTimeout(timer);detailID++;job?.cancel();job=null;detail.hidden=true;
 }
 function resetMotion(){down=last=null;pending.clear();}
 function clear(){
  generation++;render?.cancel();render=null;cancelRefine();resetMotion();cancelAnimationFrame(raf);raf=0;
  src=view=null;sizeCanvas(base,1,1);sizeCanvas(detail,1,1);base.hidden=true;
 }
 function position(){
  if(!src||!stage.clientWidth||!stage.clientHeight)return;
  width=stage.clientWidth;height=stage.clientHeight;
  scale=Math.min((width-12)/src.w,(height-12)/src.h)*zoom;
  const halfW=Math.min(width/scale,src.w)/2,halfH=Math.min(height/scale,src.h)/2;
  cx=clamp(cx,halfW,src.w-halfW);cy=clamp(cy,halfH,src.h-halfH);
  originX=width/2-cx*scale;originY=height/2-cy*scale;
  base.style.transform='translate3d('+originX+'px,'+originY+'px,0) scale('+(scale*src.w/base.width)+','+(scale*src.h/base.height)+')';
  cancelRefine();
  if(!raf)raf=requestAnimationFrame(()=>{
   raf=0;
   if(!src)return;
   events.draw({width,height,originX,originY,scale,zoom});
   if(!pending.size)timer=setTimeout(sharpen,180);
  });
 }
 async function sharpen(){
  if(!src||!view||pending.size||!stage.clientWidth)return;
  const ratio=Math.min(devicePixelRatio||1,2,Math.sqrt(3500000/(width*height)));
  if(scale*ratio<=base.width/src.w*1.03&&scale*ratio<=base.height/src.h*1.03)return;
  const id=++detailID,tile=document.createElement('canvas');
  sizeCanvas(tile,width*ratio,height*ratio);
  const rx=tile.width/width,ry=tile.height/height,ctx=tile.getContext('2d');
  let task;
  try{
   if(src.page){
    task=src.page.render({canvasContext:ctx,viewport:view,transform:[rx*scale,0,0,ry*scale,rx*originX,ry*originY]});
    job=task;await task.promise;
   }else{
    ctx.setTransform(rx*scale,0,0,ry*scale,rx*originX,ry*originY);
    ctx.drawImage(src.image,0,0);
   }
   if(id!==detailID||!src)return;
   sizeCanvas(detail,tile.width,tile.height);
   const ink=detail.getContext('2d');
   ink.save();ink.beginPath();ink.rect(originX*rx,originY*ry,scale*src.w*rx,scale*src.h*ry);ink.clip();
   ink.drawImage(tile,0,0);ink.restore();detail.hidden=false;
  }catch{/* The overview remains visible during cancellation or tile failure. */}
  finally{if(job===task)job=null;sizeCanvas(tile,1,1);}
 }
 function zoomAt(amount,x=width/2,y=height/2,oldX=x,oldY=y){
  if(!src)return;
  const [sx,sy]=at(oldX,oldY),next=clamp(amount,1,24),factor=scale*next/zoom;
  cx=sx-(x-width/2)/factor;cy=sy-(y-height/2)/factor;zoom=next;position();
 }
 function fit(box){
  if(!src)return;
  zoom=1;cx=src.w/2;cy=src.h/2;
  if(box){
   const [l,t,r,b]=box;
   cx=(l+r)/2;cy=(t+b)/2;
   const k=Math.min((stage.clientWidth-12)/src.w,(stage.clientHeight-12)/src.h);
   zoom=clamp(Math.min((stage.clientWidth-38)/(r-l),(stage.clientHeight-38)/(b-t))/k,1,24);
  }
  position();
 }
 async function open(load,state,box){
  clear();const id=generation;
  const source=await load();
  if(generation!==id)return;
  const {page,image}=source,v=page?page.getViewport({scale:1}):{width:image.naturalWidth,height:image.naturalHeight};
  const w=v.width,h=v.height,ratio=Math.min(2300/Math.max(w,h),Math.sqrt(3200000/(w*h)),page?Infinity:1);
  if(!(w>0&&h>0))throw Error('No drawing area');
  const tmp=document.createElement('canvas');sizeCanvas(tmp,w*ratio,h*ratio);
  let task;
  try{
   if(page){
    task=page.render({canvasContext:tmp.getContext('2d'),viewport:v,transform:[tmp.width/w,0,0,tmp.height/h,0,0]});
    render=task;await task.promise;
   }else tmp.getContext('2d').drawImage(image,0,0,tmp.width,tmp.height);
   if(generation!==id)return;
   sizeCanvas(base,tmp.width,tmp.height);base.getContext('2d').drawImage(tmp,0,0);
   src={...source,w,h};view=v;base.hidden=false;
   if(state){({cx,cy,zoom}=state);position();}
   else fit(box);
   return {w,h};
  }finally{if(render===task)render=null;sizeCanvas(tmp,1,1);}
 }
 function point(e){
  const b=stage.getBoundingClientRect();return {x:e.clientX-b.left,y:e.clientY-b.top};
 }
 function midpoint(){
  const [a,b=a]=pending.values();
  return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,span:Math.hypot(b.x-a.x,b.y-a.y)};
 }
 stage.addEventListener('pointerdown',e=>{
  if(!src||e.button!==0||pending.size>=2||e.target.closest('button'))return;
  const p=point(e);
  stage.setPointerCapture(e.pointerId);pending.set(e.pointerId,p);last=midpoint();
  down=pending.size===1?{...p,t:performance.now()}:null;
 });
 stage.addEventListener('pointermove',e=>{
  if(!pending.has(e.pointerId)||!src)return;
  const p=point(e);pending.set(e.pointerId,p);
  if(down&&Math.hypot(p.x-down.x,p.y-down.y)<6)return;
  down=null;
  const next=midpoint(),ratio=last.span>2&&next.span>2?next.span/last.span:1;
  zoomAt(zoom*ratio,next.x,next.y,last.x,last.y);last=next;
 });
 function end(e){
  if(!pending.has(e.pointerId))return;
  const p=point(e),tap=e.type==='pointerup'&&down&&performance.now()-down.t<800&&Math.hypot(p.x-down.x,p.y-down.y)<7;
  pending.delete(e.pointerId);last=pending.size?midpoint():null;down=null;
  if(tap&&src){
   const [x,y]=at(p.x,p.y);
   if(x>=0&&y>=0&&x<=src.w&&y<=src.h)events.tap([x,y],scale);
  }else if(!pending.size)position();
 }
 for(const type of ['pointerup','pointercancel','lostpointercapture'])stage.addEventListener(type,end);
 stage.addEventListener('wheel',e=>{
  if(!src)return;e.preventDefault();const p=point(e);zoomAt(zoom*Math.exp(-clamp(e.deltaY,-90,90)*.003),p.x,p.y);
 },{passive:false});
 stage.addEventListener('contextmenu',e=>e.preventDefault());
 for(const type of ['gesturestart','gesturechange','gestureend'])stage.addEventListener(type,e=>e.preventDefault(),{passive:false});
 const resize=new ResizeObserver(()=>{resetMotion();position();});resize.observe(stage);
 window.addEventListener('blur',resetMotion);
 return {open,clear,fit,snapshot,step:k=>zoomAt(zoom*k),pan:(x,y)=>zoomAt(zoom,width/2+x,height/2+y)};
}
