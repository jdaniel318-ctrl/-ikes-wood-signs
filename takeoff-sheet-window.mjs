// Keep one modest overview per open sheet. Render only the screen-sized PDF
// crop at high zoom. Coordinates and distances always refer to the source.
import {fitRatio,viewMatrix,clamp,sourcePoint,anchored,toMatrix,trackPlan} from './takeoff-turn.mjs?v=r42';
const sizeCanvas=(canvas,w,h)=>{canvas.width=Math.max(1,Math.round(w));canvas.height=Math.max(1,Math.round(h));};
export function sheetWindow(stage,events){
 const base=stage.querySelector('.fp-sheet'),detail=stage.querySelector('.fp-sharp');

 let src=null,view=null,generation=0,render=null,timer=0,detailID=0,job=null,raf=0;
 let width=1,height=1,scale=1,zoom=1,cx=0,cy=0,angle=0,transform=null;
 const snapshot=()=>src?{cx,cy,zoom,angle}:null;
 function cancelRefine(){
  clearTimeout(timer);detailID++;job?.cancel();job=null;detail.hidden=true;
 }
 function resetMotion(){motions.reset();}
 function clear(){
  generation++;render?.cancel();render=null;cancelRefine();resetMotion();cancelAnimationFrame(raf);raf=0;
  src=view=transform=null;sizeCanvas(base,1,1);sizeCanvas(detail,1,1);base.hidden=true;
 }
 function minimum(t){
  return Math.min(zoom,fitRatio(width-12,height-12,src.w,src.h,t));
 }
 function position(immediate=false){
  if(!src||!stage.clientWidth||!stage.clientHeight)return;
  width=stage.clientWidth;height=stage.clientHeight;
  scale=Math.min((width-12)/src.w,(height-12)/src.h)*zoom;
  // Keep the camera center on paper. Using the same bounds for all angles
  // prevents a jump when crossing zero or turning back upright.
  cx=clamp(cx,0,src.w);cy=clamp(cy,0,src.h);
  transform={...viewMatrix(width,height,cx,cy,scale,angle),zoom,minZoom:minimum(angle)};
  cancelRefine();
  if(immediate){
   if(raf)cancelAnimationFrame(raf);
   draw();
  }else if(!raf)raf=requestAnimationFrame(draw);
 }
 function draw(){
   raf=0;
   if(!src)return;
   base.style.transform='matrix('+toMatrix(transform,src.w/base.width,src.h/base.height).join(',')+')';
   events.draw(transform);
   if(!motions.moving())timer=setTimeout(sharpen,180);
 }
 async function sharpen(){
  if(!src||!view||motions.moving()||!stage.clientWidth)return;
  const ratio=Math.min(devicePixelRatio||1,2,Math.sqrt(3500000/(width*height)));
  if(scale*ratio<=base.width/src.w*1.03&&scale*ratio<=base.height/src.h*1.03)return;
  const id=++detailID,tile=document.createElement('canvas');
  sizeCanvas(tile,width*ratio,height*ratio);
  const rx=tile.width/width,ry=tile.height/height,ctx=tile.getContext('2d');
  const {a,b,originX,originY}=transform;
  const tileTransform=[rx*a,ry*b,-rx*b,ry*a,rx*originX,ry*originY];
  let task;
  try{
   if(src.page){
    task=src.page.render({canvasContext:ctx,viewport:view,transform:tileTransform});
    job=task;await task.promise;
   }else{
    ctx.setTransform(...tileTransform);
    ctx.drawImage(src.image,0,0);
   }
   if(id!==detailID||!src)return;
   sizeCanvas(detail,tile.width,tile.height);
   const ink=detail.getContext('2d');
   ink.save();ink.beginPath();ink.setTransform(...tileTransform);ink.rect(0,0,src.w,src.h);ink.clip();ink.setTransform(1,0,0,1,0,0);
   ink.drawImage(tile,0,0);ink.restore();detail.hidden=false;
  }catch{/* The overview remains visible during cancellation or tile failure. */}
  finally{if(job===task)job=null;sizeCanvas(tile,1,1);}
 }
 function change(pt,x,y,amount,turn){
  if(!src||!transform)return;
  const next=clamp(amount,minimum(turn),24);
  [cx,cy]=anchored(width,height,pt,x,y,scale*next/zoom,turn);
  zoom=next;angle=turn;position(true);
 }
 function zoomAt(amount,x=width/2,y=height/2,oldX=x,oldY=y){
  motions.reset();
  if(transform)change(sourcePoint(transform,oldX,oldY),x,y,amount,angle);
 }
 function fit(box){
  if(!src)return;
  motions.reset();
  angle=0;zoom=1;cx=src.w/2;cy=src.h/2;
  if(box){
   const [l,t,r,b]=box;
   cx=(l+r)/2;cy=(t+b)/2;
   const k=Math.min((stage.clientWidth-12)/src.w,(stage.clientHeight-12)/src.h);
   zoom=clamp(Math.min((stage.clientWidth-38)/(r-l),(stage.clientHeight-38)/(b-t))/k,1,24);
  }
  position();
 }
 async function open(load,state,box,homePose){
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
   if(state){({cx,cy,zoom,angle=0}=state);position();}
   else{
    fit(box);
    if(homePose){
     angle=homePose.angle;
     zoom=clamp(zoom*homePose.zoom,minimum(angle),24);cx=homePose.cx;cy=homePose.cy;position();
    }
   }
   return {w,h};
  }finally{if(render===task)render=null;sizeCanvas(tmp,1,1);}
 }
 function point(e){
  const b=stage.getBoundingClientRect();return {x:e.clientX-b.left,y:e.clientY-b.top};
 }
 const motions=trackPlan(stage,{current:()=>transform,change,settle:position,coast:events.coast,
  tap(u,v){
   if(!transform||!src)return;
   const [x,y]=sourcePoint(transform,u,v);
   if(x>=0&&y>=0&&x<=src.w&&y<=src.h)events.tap([x,y],scale);
  }
 });
 stage.addEventListener('wheel',e=>{
  if(!src)return;e.preventDefault();const p=point(e);zoomAt(zoom*Math.exp(-clamp(e.deltaY,-90,90)*.003),p.x,p.y);
 },{passive:false});
 stage.addEventListener('contextmenu',e=>e.preventDefault());
 const resize=new ResizeObserver(()=>{resetMotion();position();});resize.observe(stage);

 return {open,clear,fit,snapshot,straighten:motions.straighten,step:k=>zoomAt(zoom*k),pan:(x,y)=>zoomAt(zoom,width/2+x,height/2+y)};
}
