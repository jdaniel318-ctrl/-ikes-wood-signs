import {included,delta} from './takeoff-grade-model.mjs?v=r39';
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
export function gradeMap(root,g){
 const $=k=>root.querySelector(k),cv=$('canvas'),c=cv.getContext('2d');
 const img=document.createElement('canvas');img.width=g.w;img.height=g.h;
 const ic=img.getContext('2d'),pixels=ic.createImageData(g.w,g.h);
 const cells=new Map(g.cells.map(r=>[r[1]*g.w+r[0],r]));
 const outlines=[path(g.outer),path(g.hole)],roads=g.roads.map(path);
 const marks=[[88,55],[106,166],[142,109],[257,127],[379,74]];
 let x=g.w/2,y=g.h/2,zoom=1,scale=1,dx=0,dy=0,mode='diff',opt,point=null,zone=null,drag=null;
 let full=false,fitRegion=null,tick=0;
 const street=$('[data-g-street]'),pointers=new Map();
 const fit=(w,h)=>Math.min((w-22)/g.w,(h-25)/g.h);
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
  $('.gb-read').innerHTML=!r?(full?'<span>Tap to compare grades. Pinch to zoom and drag to pan.</span>':'<span>Tap the map to compare grades. Zoom in to drag.</span>'):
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
   zoom=clamp(.91*Math.min(w/(r-l),h/(b-t))/fit(w,h),1,12);
  }
  scale=fit(w,h)*zoom;
  const bound=(a,ext,size)=>size/scale>=ext?ext/2:clamp(a,size/(2*scale)-10,ext-size/(2*scale)+10);
  x=bound(x,g.w,w);y=bound(y,g.h,h);dx=w/2-x*scale;dy=h/2-y*scale;
  c.save();c.translate(dx,dy);c.scale(scale,scale);c.imageSmoothingEnabled=zoom<2;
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
  const placed=[];
  for(const [i,[gx,gy]] of marks.entries()){
   if(zone!=null&&i!==zone)continue;
   const title=w<480?g.labels[i].split(' ')[0]:g.labels[i];
   const l=c.measureText(title).width+12;
   const u=gx*scale+dx,v=gy*scale+dy;
   if(u<0||u>w||v<0||v>h||placed.some(([a,b,t])=>Math.abs(a-u)<(l+t)/2+2&&Math.abs(b-v)<22))continue;
   const a=clamp(u,l/2+2,w-l/2-2);
   placed.push([a,v,l]);
   c.beginPath();c.roundRect(a-l/2,v-10,l,20,6);c.fillStyle='#ffffffeb';c.fill();c.strokeStyle='#2135583d';c.lineWidth=.7;c.stroke();
   c.fillStyle='#20354b';c.fillText(title,a,v+.5);
  }
  if(point){
   const u=(point[0]+.5)*scale+dx,v=(point[1]+.5)*scale+dy;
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
 function select(e){
  const rect=cv.getBoundingClientRect(),a=Math.floor((e.clientX-rect.left-dx)/scale),b=Math.floor((e.clientY-rect.top-dy)/scale);
  point=(a>=0&&a<g.w&&b>=0&&b<g.h)?cells.get(b*g.w+a):null;
  read();paint();
 }
 // Track the map coordinate under the starting midpoint through the entire
 // gesture, including the transition from two fingers back to one.
 function metric(){
  const [a,b]=pointers.values();
  return b?{u:(a.u+b.u)/2,v:(a.v+b.v)/2,d:Math.max(1,Math.hypot(a.u-b.u,a.v-b.v))}:{...a,d:0};
 }
 function start(moved){
  const {u,v,d}=metric(),r=cv.getBoundingClientRect();
  drag={u,v,d,r,zoom,scale,moved,gx:x+(u-r.left-r.width/2)/scale,gy:y+(v-r.top-r.height/2)/scale};
 }
 function drawSoon(){
  if(!tick)tick=requestAnimationFrame(()=>{tick=0;paint();});
 }
 function clearGesture(){
  pointers.clear();drag=null;
  if(tick)cancelAnimationFrame(tick);tick=0;
 }
 cv.onpointerdown=e=>{
  if(pointers.size>=2||e.button!==0)return;
  if(pointers.size)paint();
  pointers.set(e.pointerId,{u:e.clientX,v:e.clientY});
  start(pointers.size>1);
  if(e.isTrusted)cv.setPointerCapture(e.pointerId);
 };
 cv.onpointermove=e=>{
  if(!drag||!pointers.has(e.pointerId))return;
  pointers.set(e.pointerId,{u:e.clientX,v:e.clientY});
  const {u,v,d}=metric();
  if(!drag.moved&&Math.hypot(drag.u-u,drag.v-v)<=5)return;
  drag.moved=true;
  if(!d&&zoom<=1)return;
  fitRegion=null;
  const r=drag.r;
  zoom=clamp(d?drag.zoom*d/drag.d:drag.zoom,1,12);
  const k=drag.scale*zoom/drag.zoom;
  x=drag.gx-(u-r.left-r.width/2)/k;
  y=drag.gy-(v-r.top-r.height/2)/k;
  drawSoon();
 };
 cv.onpointerup=e=>{
  if(!pointers.delete(e.pointerId))return;
  if(pointers.size){paint();start(true);return;}
  if(drag&&!drag.moved)select(e);drag=null;
 };
 cv.onpointercancel=cv.onlostpointercapture=e=>{if(pointers.has(e.pointerId))clearGesture();};
 cv.addEventListener('wheel',e=>{
  if(!full||pointers.size||!e.deltaY)return;
  e.preventDefault();
  const r=cv.getBoundingClientRect(),u=e.clientX-r.left-r.width/2,v=e.clientY-r.top-r.height/2;
  const z=clamp(zoom*Math.exp(-e.deltaY*(e.deltaMode===0?.003:.06)),1,12);
  const adjustment=(1/zoom-1/z)/fit(r.width,r.height);
  fitRegion=null;x+=u*adjustment;y+=v*adjustment;zoom=z;drawSoon();
 },{passive:false});
 const ro=new ResizeObserver(()=>{clearGesture();paint();});ro.observe(cv);
 return {refresh,close(){clearGesture();ro.disconnect();},
  screen(on){full=on;clearGesture();read();paint();},
  layer(k){mode=k;for(const b of root.querySelectorAll('[data-g-layer]'))b.setAttribute('aria-pressed',b.dataset.gLayer===mode);refresh(opt);},
  scale(s){
   clearGesture();fitRegion=null;
   if(s==='all'){zone=null;point=null;zoom=1;x=g.w/2;y=g.h/2;}
   else{
    if(point&&s==='+'){x=point[0]+.5;y=point[1]+.5;}
    zoom=clamp(zoom*(s==='+'?1.65:1/1.65),1,12);
   }
   refresh(opt);
  },
  zone(i){
   clearGesture();zone=i;point=null;fitRegion=bounds[i];refresh(opt);
  }
 };
}
