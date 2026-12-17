import {included,delta} from './takeoff-grade-model.mjs?v=r38';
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
 function legend(){
  $('.gb-key').innerHTML=mode==='diff'?'<span>Cut 5+ ft</span><i></i><span>Fill 5+ ft</span><span class="gb-grey">Excluded</span>':
  '<span>138 ft</span><i class="gb-height"></i><span>158 ft</span><span class="gb-grey">Excluded</span>';
 }
 function read(){
  const r=point;
  $('.gb-read').innerHTML=!r?'<span>Tap the map to compare grades. Zoom in to drag.</span>':
  '<b>'+g.labels[r[6]]+'</b>'+(r[7]===2?' · Outside comparison coverage':
  '<span>Existing <b>'+feet(r[2]/100)+'</b></span><span>Proposed <b>'+feet(r[3]/100)+'</b></span>'+
  (included(r,opt)?'<span class="'+(delta(r,opt)<0?'gb-minus':'gb-plus')+'"><b>'+(delta(r,opt)<0?'Cut ':'Fill ')+feet(Math.abs(delta(r,opt)))+'</b></span>':'<span>Excluded</span>')+
  (r[7]===1?'<span>Edge / sparse</span>':'')+
  (opt.strip||opt.subgrade&&r[5]+r[8]?'<small>Cut / fill includes selected adjustments.</small>':''));
 }
 function paint(){
  const rect=cv.getBoundingClientRect(),w=rect.width,h=rect.height;
  if(!w||!h)return;
  const dpr=Math.min(3,devicePixelRatio||1);
  cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr);c.scale(dpr,dpr);
  scale=Math.min((w-22)/g.w,(h-25)/g.h)*zoom;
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
  cv.style.touchAction=zoom>1?'none':'pan-y';
 }
 function refresh(settings){
  opt=settings;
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
 cv.onpointerdown=e=>{
  if(!e.isPrimary)return;
  drag={u:e.clientX,v:e.clientY,x,y,moved:false};
  cv.setPointerCapture(e.pointerId);
 };
 cv.onpointermove=e=>{
  if(!drag||!e.isPrimary)return;
  if(Math.hypot(drag.u-e.clientX,drag.v-e.clientY)>5)drag.moved=true;
  if(!drag.moved||zoom<=1)return;
  x=drag.x+(drag.u-e.clientX)/scale;y=drag.y+(drag.v-e.clientY)/scale;paint();
 };
 cv.onpointerup=e=>{if(e.isPrimary){if(drag&&!drag.moved)select(e);drag=null;}};
 cv.onpointercancel=()=>drag=null;
 const ro=new ResizeObserver(paint);ro.observe(cv);
 return {refresh,close:()=>ro.disconnect(),
  layer(k){mode=k;for(const b of root.querySelectorAll('[data-g-layer]'))b.setAttribute('aria-pressed',b.dataset.gLayer===mode);refresh(opt);},
  scale(s){
   if(s==='all'){zone=null;point=null;zoom=1;x=g.w/2;y=g.h/2;}
   else{if(point&&s==='+'){x=point[0]+.5;y=point[1]+.5;}zoom=clamp(zoom*(s==='+'?1.65:1/1.65),1,8);if(zoom===1)zone=null;}
   refresh(opt);
  },
  zone(i){
   zone=i;point=null;
   const sub=g.cells.filter(r=>r[6]===i),xs=sub.map(r=>r[0]),ys=sub.map(r=>r[1]);
   const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
   x=(left+right)/2;y=(top+bottom)/2;
   const {width:w,height:h}=cv.getBoundingClientRect();
   zoom=clamp(.91*Math.min(w/(right-left+1),h/(bottom-top+1))/(scale/zoom),1,6);
   refresh(opt);
  }
 };
}
