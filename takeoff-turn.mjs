// Coordinates are screen-right and screen-down. Angles are clockwise radians.
// All hit tests, PDF tiles, and overlays use this same similarity transform.
export const wrap=t=>Math.atan2(Math.sin(t),Math.cos(t));
export const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
// At a quarter turn a wide plan can be taller than the viewport. Allow
// pinching back until the rotated bounds fit without changing the angle.
export function fitRatio(w,h,sw,sh,t){
 if(!t||w<=0||h<=0)return 1;
 const c=Math.abs(Math.cos(t)),s=Math.abs(Math.sin(t));
 return Math.min(1,Math.min(w/(c*sw+s*sh),h/(s*sw+c*sh))/Math.min(w/sw,h/sh));
}
export const screenPoint=(m,u,v)=>[m.originX+m.a*u-m.b*v,m.originY+m.b*u+m.a*v];
export function sourcePoint(m,x,y){
 const d=m.a*m.a+m.b*m.b,dx=x-m.originX,dy=y-m.originY;
 return [(m.a*dx+m.b*dy)/d,(m.a*dy-m.b*dx)/d];
}
export function viewMatrix(width,height,cx,cy,scale,angle){
 const a=scale*Math.cos(angle),b=scale*Math.sin(angle);
 return {width,height,scale,angle,a,b,originX:width/2-a*cx+b*cy,originY:height/2-b*cx-a*cy};
}
export const toMatrix=(m,sx=1,sy=1)=>[m.a*sx,m.b*sx,-m.b*sy,m.a*sy,m.originX,m.originY];
// Keep the plan point under the gesture midpoint as zoom and angle change.
export function anchored(width,height,pt,x,y,scale,angle){
 const dx=(x-width/2)/scale,dy=(y-height/2)/scale;
 const c=Math.cos(angle),s=Math.sin(angle);
 return [pt[0]-c*dx-s*dy,pt[1]+s*dx-c*dy];
}
export function angleKey(button,t){
 const deg=Math.round(wrap(t)*180/Math.PI);
 button.hidden=Math.abs(t)<1e-6;
 if(button.hidden)return;
 const text=(deg<0?'−':'')+Math.abs(deg)+'°';
 if(!button.classList.contains('plan-angle')){
  button.classList.add('plan-angle');
  const needle=document.createElement('i');needle.setAttribute('aria-hidden','true');
  button.replaceChildren(needle,document.createElement('span'));
  button.title='Return to original orientation';
 }
 button.firstElementChild.style.transform='rotate('+t+'rad)';
 if(button.dataset.angle===text)return;
 button.dataset.angle=text;button.querySelector('span').textContent=text;
 button.setAttribute('aria-label','Reset rotation · '+text);
}
function metric(points){
 const [a,b=a]=points.values(),x=b.x-a.x,y=b.y-a.y;
 return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,span:Math.hypot(x,y),angle:Math.atan2(y,x)};
}
// One anchor per contact change avoids scale drift as the two fingers report
// their positions on separate events. A gesture can never finish as a tap.
export function trackPlan(stage,actions){
 const fingers=new Map();
 let session=null,block=false,queued=0,needsMove=false,animation=0;
 const reduced=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 function stop(){
  if(animation)cancelAnimationFrame(animation);
  animation=0;
 }
 // Interruptible ease-out. Never coast from a pinch or during a measurement.
 function animate(ms,step){
  stop();
  const start=performance.now();
  function tick(now){
   const t=clamp((now-start)/ms,0,1);
   animation=t<1?requestAnimationFrame(tick):0;
   step(1-(1-t)**3);
   if(!animation)actions.settle?.();
  }
  if(reduced())tick(start+ms);
  else animation=requestAnimationFrame(tick);
 }
 function straighten(){
  reset();
  const m=actions.current();
  if(!m||!m.angle)return;
  const x=m.width/2,y=m.height/2,pt=sourcePoint(m,x,y);
  animate(220,k=>actions.change(pt,x,y,m.zoom,m.angle*(1-k)));
 }
 function drift(d){
  if(!d?.used||d.wasPair||!actions.coast?.()||reduced()||performance.now()-d.time>70)return false;
  const speed=Math.hypot(d.vx,d.vy),m=actions.current();
  if(!m||speed<.32)return false;
  const x=m.width/2,y=m.height/2,pt=sourcePoint(m,x,y);
  const gain=Math.min(65,125/speed);
  animate(195,k=>actions.change(pt,x+d.vx*gain*k,y+d.vy*gain*k,m.zoom,m.angle));
  return true;
 }
 function locate(e){
  const r=stage.getBoundingClientRect();return {x:e.clientX-r.left-stage.clientLeft,y:e.clientY-r.top-stage.clientTop};
 }
 function begin(used){
  const start=metric(fingers),m=actions.current();
  session=m?{...start,start:performance.now(),anchor:sourcePoint(m,start.x,start.y),
   zoom:m.zoom,turn:m.angle,used,twist:false,wasPair:fingers.size>1||used,
   prevX:start.x,prevY:start.y,time:performance.now(),vx:0,vy:0}:null;
 }
 function reset(){
  stop();
  if(queued)cancelAnimationFrame(queued);
  queued=0;fingers.clear();session=null;needsMove=false;
 }
 function move(){
  queued=0;
  if(!needsMove||!session||!fingers.size)return;
  needsMove=false;
  const p=metric(fingers),d=session;
  if(!d.used&&Math.hypot(p.x-d.x,p.y-d.y)<6)return;
  d.used=true;block=true;
  if(fingers.size===1&&!d.wasPair){
   const now=performance.now(),dt=Math.max(9,now-d.time);
   d.vx=d.vx*.35+.65*(p.x-d.prevX)/dt;d.vy=d.vy*.35+.65*(p.y-d.prevY)/dt;
   d.prevX=p.x;d.prevY=p.y;d.time=now;
  }
  const pair=fingers.size===2;
  if(pair&&p.span<12)return;
  if(pair&&d.span<12){begin(true);return;}
  const delta=pair?wrap(p.angle-d.angle):0;
  if(pair&&Math.abs(delta)>=Math.PI/45)d.twist=true;
  // Ramp out of the 4° dead zone so a deliberate turn never jumps.
  const gain=clamp((Math.abs(delta)-Math.PI/45)/(Math.PI/18),0,1);
  const angle=wrap(d.turn+(d.twist?delta*gain:0));
  actions.change(d.anchor,p.x,p.y,d.zoom*(pair?p.span/d.span:1),angle);
 }
 function flush(){if(queued)cancelAnimationFrame(queued);move();}
 stage.addEventListener('pointerdown',e=>{
  if(e.button!==0||!actions.current()||e.target.closest('button'))return;
  if(fingers.size>=2)return;
  const interrupted=!!animation;
  stop();
  flush();
  if(!fingers.size)block=interrupted;
  fingers.set(e.pointerId,locate(e));
  if(fingers.size===2)block=true;
  begin(interrupted||fingers.size===2);
  // Keep dashboard taps on the original lot, even when panning uses capture.
  if(!actions.tap&&fingers.size===1){try{e.target.setPointerCapture(e.pointerId);}catch{}}
  if(actions.tap||fingers.size===2){
   for(const id of fingers.keys())try{stage.setPointerCapture(id);}catch{}
  }
 });
 stage.addEventListener('pointermove',e=>{
  if(!session||!fingers.has(e.pointerId))return;
  fingers.set(e.pointerId,locate(e));needsMove=true;
  if(!queued)queued=requestAnimationFrame(move);
 });
 function end(e){
  if(!fingers.has(e.pointerId))return;
  if(e.type==='lostpointercapture'&&e.target!==stage&&stage.hasPointerCapture(e.pointerId))return;
  if(e.type!=='pointerup'){block=true;reset();actions.settle?.();return;}
  flush();
  const pt=locate(e),tap=session&&!session.used&&performance.now()-session.start<800&&Math.hypot(pt.x-session.x,pt.y-session.y)<7;
  fingers.delete(e.pointerId);
  if(fingers.size){begin(true);return;}
  const prior=session;session=null;
  if(tap)actions.tap?.(pt.x,pt.y,e.pointerType);
  else if(!drift(prior)){
   const m=actions.current();
   if(m?.angle&&Math.abs(m.angle)<Math.PI/360)straighten();
   else actions.settle?.();
  }
 }
 for(const name of ['pointerup','pointercancel','lostpointercapture'])stage.addEventListener(name,end);
 stage.addEventListener('click',e=>{if(block&&e.detail){e.stopImmediatePropagation();e.preventDefault();}},{capture:true});
 for(const name of ['gesturestart','gesturechange','gestureend'])stage.addEventListener(name,e=>e.preventDefault(),{passive:false});
 window.addEventListener('blur',reset);
 const hide=()=>{if(document.hidden)reset();};
 document.addEventListener('visibilitychange',hide);
 function destroy(){
  reset();window.removeEventListener('blur',reset);
  document.removeEventListener('visibilitychange',hide);
 }
 return {reset,straighten,destroy,moving:()=>fingers.size>0||!!animation};
}
