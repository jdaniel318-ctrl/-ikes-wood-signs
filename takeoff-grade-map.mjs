import {trackPlan,viewMatrix,anchored,sourcePoint,angleKey} from './takeoff-turn.mjs?v=r40';
import {included,delta} from './takeoff-grade-model.mjs?v=r40';
const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
const lerp=(a,b,t)=>a.map((v,i)=>Math.round(v+(b[i]-v)*t));
const colours=[[171,70,24],[248,178,96],[245,245,231],[111,203,195],[6,100,118]];
const height=[[58,77,140],[76,164,183],[145,208,166],[246,221,151],[195,109,62]];
function palette(v,colors){
 const f=clamp(v,0,3.99999),i=Math.floor(f);
 return lerp(colors[i],colors[i+1],f-i);
}
const path=pts=>new Path2D('M'+pts.map(p=>p.join(' ')).join('L')+'Z');
const feet=x=>x.toFixed(2)+' ft';
function turn(u,v,radians){
 const co=Math.cos(radians),si=Math.sin(radians);
 return [co*u-si*v,si*u+co*v];
}
function rotatedBox(w,h,radians){
 const co=Math.abs(Math.cos(radians)),si=Math.abs(Math.sin(radians));
 return [co*w+si*h,si*w+co*h];
}
export function gradeMap(root,g){
 const $=k=>root.querySelector(k),cv=$('canvas'),c=cv.getContext('2d');
 const img=document.createElement('canvas');img.width=g.w;img.height=g.h;
 const ic=img.getContext('2d'),pixels=ic.createImageData(g.w,g.h);
 const cells=new Map(g.cells.map(r=>[r[1]*g.w+r[0],r]));
 const outlines=[path(g.outer),path(g.hole)],roads=g.roads.map(path);
 const marks=[[88,55],[106,166],[142,109],[257,127],[379,74]];
 let x=g.w/2,y=g.h/2,zoom=1,scale=1,angle=0,mode='diff',opt,point=null,zone=null;
 let full=false,fitRegion=null;
 const street=$('[data-g-street]'),reset=$('[data-g-angle]');
 // Grid coordinates and elevations stay fixed. Rotate only the view, keeping
 // text upright and using the inverse transform for gestures and grade probes.
 function offset(u,v,r){
  return turn(u-r.left-r.width/2,v-r.top-r.height/2,-angle);
 }
 const fit=(w,h)=>Math.min((w-22)/g.w,(h-25)/g.h);
 // On a wide screen a quarter turn can leave the map taller than the view.
 // Permit pinching back out to reveal all four corners while it is turned.
 function minZoom(r){
  if(!angle)return Math.min(1,zoom);
  const [rw,rh]=rotatedBox(g.w,g.h,angle);
  return Math.min(1,Math.min((r.width-22)/rw,(r.height-25)/rh)/fit(r.width,r.height));
 }
 const bounds=g.labels.map(()=>[Infinity,Infinity,0,0]);
 for(const [a,b,,,,,i] of g.cells){
  const r=bounds[i];r[0]=Math.min(r[0],a);r[1]=Math.min(r[1],b);r[2]=Math.max(r[2],a+1);r[3]=Math.max(r[3],b+1);
 }
 function legend(){
  $('.gb-key').innerHTML=mode==='diff'?'<span>Cut 5+ ft</span><i></i><span>Fill 5+ ft</span><span class="gb-grey">Excluded</span>':
  '<span>138 ft</span><i class="gb-height"></i><span>158 ft</span><span class="gb-grey">Excluded</span>';
 }
 function read(){
  const r=point;
  $('.gb-read').innerHTML=!r?(full?'<span>Tap to compare grades. Drag to pan. Pinch or twist with two fingers.</span>':'<span>Tap the map to compare grades. Zoom in to drag.</span>'):
  '<b>'+g.labels[r[6]]+'</b>'+(r[7]===2?' · Outside comparison coverage':
  '<span>Existing <b>'+feet(r[2]/100)+'</b></span><span>Proposed <b>'+feet(r[3]/100)+'</b></span>'+
  (included(r,opt)?'<span class="'+(delta(r,opt)<0?'gb-minus':'gb-plus')+'"><b>'+(delta(r,opt)<0?'Cut ':'Fill ')+feet(Math.abs(delta(r,opt)))+'</b></span>':'<span>Excluded</span>')+
  (r[7]===1?'<span>Edge / sparse</span>':'')+
  (opt.strip||opt.subgrade&&r[5]+r[8]?'<small>Cut / fill includes selected adjustments.</small>':''));
 }
 function paint(){
  const rect=cv.getBoundingClientRect(),w=rect.width,h=rect.height;
  if(w<=22||h<=25)return;
  const dpr=Math.min(3,devicePixelRatio||1,Math.sqrt(7500000/(w*h)));
  const pw=Math.round(w*dpr),ph=Math.round(h*dpr);
  if(cv.width!==pw||cv.height!==ph){cv.width=pw;cv.height=ph;}
  c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w+1,h+1);
  if(fitRegion){
   const [l,t,r,b]=fitRegion;
   x=(l+r)/2;y=(t+b)/2;
   const [rw,rh]=rotatedBox(r-l,b-t,angle);
   zoom=clamp(.91*Math.min(w/rw,h/rh)/fit(w,h),minZoom(rect),12);
  }
  scale=fit(w,h)*zoom;
  angleKey(reset,angle);
  if(full){
   // Permit dragging along either rotated edge without losing the entire map.
   const ax=clamp(x,0,g.w),ay=clamp(y,0,g.h);
   const distance=Math.hypot(x-ax,y-ay),limit=.35*Math.min(w,h)/scale;
   if(distance>limit){x=ax+(x-ax)*limit/distance;y=ay+(y-ay)*limit/distance;}
  }else{
   const bound=(a,ext,size)=>size/scale>=ext?ext/2:clamp(a,size/(2*scale)-10,ext-size/(2*scale)+10);
   x=bound(x,g.w,w);y=bound(y,g.h,h);
  }
  function onScreen(gx,gy){
   const [u,v]=turn((gx-x)*scale,(gy-y)*scale,angle);
   return [w/2+u,h/2+v];
  }
  c.save();c.translate(w/2,h/2);c.rotate(angle);c.scale(scale,scale);c.translate(-x,-y);c.imageSmoothingEnabled=zoom<2;
  c.drawImage(img,0,0);
  c.lineJoin='round';
  c.lineWidth=1.1/scale;c.strokeStyle='#47617b';
  outlines.forEach(a=>c.stroke(a));
  c.strokeStyle='#ffffffcf';c.lineWidth=2.45/scale;
  roads.forEach(a=>{c.fillStyle='#ffffff1b';c.fill(a);c.stroke(a)});
  c.strokeStyle='#27364cd6';c.lineWidth=1.05/scale;
  roads.forEach(a=>c.stroke(a));c.restore();
  const font=w<480?10.5:12;
  c.font='600 '+font+'px Arial, sans-serif';c.textAlign='center';c.textBaseline='middle';
  // Keep street names clear of the probe, compass, zoom controls and scale.
  const placed=point?[[...onScreen(point[0]+.5,point[1]+.5),18]]:[];
  for(const [i,[gx,gy]] of marks.entries()){
   if(zone!=null&&i!==zone)continue;
   const title=w<480?g.labels[i].split(' ')[0]:g.labels[i];
   const l=c.measureText(title).width+12;
   const [u,ty]=onScreen(gx,gy);
   if(u<0||u>w||ty<0||ty>h)continue;
   const a=clamp(u,l/2+3,w-l/2-3),top=clamp(ty,13,h-13);
   const v=[top,top-26,top+26].find(y=>y>=12&&y<=h-12&&
    !(y>h-44&&a-l/2<w*.18+20)&&!(y>h-80&&a+l/2>w-182)&&
    !(angle&&y<75&&a+l/2>w-125)&&
    !placed.some(([px,py,pw])=>Math.abs(px-a)<(l+pw)/2+3&&Math.abs(py-y)<23));
   if(v==null)continue;
   placed.push([a,v,l]);
   c.beginPath();c.roundRect(a-l/2,v-10,l,20,6);c.fillStyle='#ffffffeb';c.fill();c.strokeStyle='#2135583d';c.lineWidth=.7;c.stroke();
   c.fillStyle='#20354b';c.fillText(title,a,v+.5);
  }
  if(point){
   const [u,v]=onScreen(point[0]+.5,point[1]+.5);
   c.beginPath();c.arc(u,v,6.5,0,Math.PI*2);c.strokeStyle='white';c.lineWidth=5;c.stroke();c.lineWidth=2.4;c.strokeStyle='#232e59';c.stroke();
  }
  const length=[500,200,100,50,20,10,5].find(n=>n*scale/5<.18*w)||5;
  const end=16+length*scale/5;
  c.font='600 11px Arial, sans-serif';c.fillStyle='#2d415d';c.fillRect(16,h-13,end-16,2);c.fillRect(16,h-17,1,5);c.fillRect(end,h-17,1,5);c.fillText(length+' ft',(16+end)/2,h-24);
  cv.style.touchAction=full||zoom>1?'none':'pan-y';
 }
 function refresh(settings){
  street.value=String(zone??-1);opt=settings;
  for(const r of g.cells){
   const offset=(r[1]*g.w+r[0])*4;
   let rgb=mode==='diff'?palette(2+2*Math.sign(delta(r,opt))*Math.sqrt(Math.abs(delta(r,opt))/5),colours):
    palette((r[mode==='existing'?2:3]/100-138)/5,height);
   if(!included(r,opt))rgb=[161,170,187];
   if(zone!=null&&zone!==r[6])rgb=lerp(rgb,[239,242,249],.84);
   pixels.data.set([...rgb,255],offset);
  }
  ic.putImageData(pixels,0,0);legend();read();paint();
 }
 function camera(){
  const r=cv.getBoundingClientRect();
  if(!opt||r.width<=22||r.height<=25)return null;
  return {...viewMatrix(r.width,r.height,x,y,scale,angle),zoom};
 }
 const motion=trackPlan(cv,{
  current:camera,coast:()=>full,
  change(pt,u,v,next,t){
   const r=cv.getBoundingClientRect();
   if(!full&&zoom<=1&&next<=1)return;
   fitRegion=null;angle=full?t:0;
   zoom=clamp(next,Math.min(minZoom(r),zoom),12);
   [x,y]=anchored(r.width,r.height,pt,u,v,fit(r.width,r.height)*zoom,angle);
   paint();
  },
  tap(u,v){
   const m=camera();if(!m)return;
   const [a,b]=sourcePoint(m,u,v).map(Math.floor);
   point=(a>=0&&a<g.w&&b>=0&&b<g.h)?cells.get(b*g.w+a):null;
   read();paint();
  }
 });
 const clearGesture=motion.reset;
 cv.addEventListener('wheel',e=>{
  if(!full||motion.moving()||!e.deltaY)return;
  e.preventDefault();
  const r=cv.getBoundingClientRect(),[u,v]=offset(e.clientX,e.clientY,r);
  const z=clamp(zoom*Math.exp(-e.deltaY*(e.deltaMode===0?.003:.06)),minZoom(r),12);
  const adjustment=(1/zoom-1/z)/fit(r.width,r.height);
  fitRegion=null;x+=u*adjustment;y+=v*adjustment;zoom=z;paint();
 },{passive:false});
 reset.onclick=motion.straighten;
 const ro=new ResizeObserver(()=>{clearGesture();paint();});ro.observe(cv);
 return {refresh,close(){motion.destroy();ro.disconnect();},
  screen(on){
   full=on;clearGesture();
   if(!on)angle=0;
   read();paint();
  },
  layer(k){mode=k;for(const b of root.querySelectorAll('[data-g-layer]'))b.setAttribute('aria-pressed',b.dataset.gLayer===mode);refresh(opt);},
  scale(s){
   clearGesture();fitRegion=null;
   if(s==='all'){zone=null;point=null;angle=0;zoom=1;x=g.w/2;y=g.h/2;}
   else{
    if(point&&s==='+'){x=point[0]+.5;y=point[1]+.5;}
    zoom=clamp(zoom*(s==='+'?1.65:1/1.65),minZoom(cv.getBoundingClientRect()),12);
   }
   refresh(opt);
  },
  zone(i){
   clearGesture();zone=i;point=null;fitRegion=bounds[i];refresh(opt);
  }
 };
}
