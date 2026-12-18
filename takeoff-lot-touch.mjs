// Track pointers on the stable viewport. The SVG house and its handle are
// replaced as measurements are drawn, including while a finger is down.
const locationOf=e=>({x:e.clientX,y:e.clientY});
const midpoint=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
const distance=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y);
const bearing=(a,b)=>Math.atan2(b.y-a.y,b.x-a.x);
const difference=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
const degrees=radians=>radians*180/Math.PI;

export function lotTouch({view,active,home,geometry,toSheet,preview,rotated,finish,screen,getZoom,sizeChange,sizing,beforeTouch}) {
  const fingers=new Map();
  let start=null,phase=null,frame=0,timer=0;
  function coversHouse(p) {
    const box=geometry(),matrix=box?.getScreenCTM();
    if(!matrix)return false;
    return box.isPointInFill(new DOMPoint(p.x,p.y).matrixTransform(matrix.inverse()));
  }
  function beginPhase(target) {
    const [a,b]=fingers.values();
    const current=home();
    if(b){
      const mid=midpoint(a,b);
      phase={kind:'pair',startAngle:bearing(a,b),span:Math.max(1,distance(a,b)),mid,
        eligible:!sizing()&&(phase?.kind==='move'||phase?.kind==='handle'||coversHouse(a)||coversHouse(b)||coversHouse(mid)),
        base:current,anchor:screen.anchor(mid),zoom:getZoom()};
      return;
    }
    const handle=!!target.closest('[data-turn-handle]');
    const grip=sizing()&&target.closest('[data-size-grip]')?.dataset.sizeGrip;
    const kind=grip?'resize':handle?'handle':coversHouse(a)?'move':'pan';
    const box=geometry(),matrix=box?.getScreenCTM();
    const pivot=matrix&&new DOMPoint(...current.center).matrixTransform(matrix);
    // A warning, sidebar reflow or keyboard dismissal can resize the plan.
    // Convert all displacements with the transform from the initial contact.
    const inverse=matrix?.inverse();
    const project=inverse?p=>{
     const q=new DOMPoint(p.x,p.y).matrixTransform(inverse);return [q.x,q.y];
    }:toSheet;
    phase={kind,project,grip:grip&&grip.split(',').map(Number),base:current,point:a,sheet:project(a),pivot,angle:pivot?bearing(pivot,a):0,anchor:screen.anchor(a),began:performance.now()};
  }
  function unschedule() {
    if(frame)cancelAnimationFrame(frame);
    if(timer)clearTimeout(timer);
    frame=timer=0;
  }
  function draw() {
    unschedule();
    if(!phase||phase.kind==='wait')return;
    const [a,b]=fingers.values();
    if(!a)return;
    if(b){
      const mid=midpoint(a,b),span=distance(a,b);
      if(span<4)return;
      const angle=difference(bearing(a,b),phase.startAngle);
      if(!phase.intent){
        const twist=Math.abs(angle)*phase.span/2;
        const pinch=Math.abs(span-phase.span)/2,pan=distance(mid,phase.mid);
        if(Math.max(twist,pinch,pan)<4)return;
        phase.intent=phase.eligible&&twist>pinch*1.2&&twist>pan*.85?'rotate':'camera';
      }
      if(phase.intent==='rotate')preview(rotated(phase.base,phase.base.angle+degrees(angle)));
      else screen.camera(phase.anchor,mid,phase.zoom*span/phase.span);
      return;
    }
    if(!phase.moved&&distance(a,phase.point)<3)return;
    phase.moved=true;
    if(phase.kind==='pan'){screen.camera(phase.anchor,a);return;}
    if(phase.kind==='handle'){
      if(distance(a,phase.pivot)<8)return;
      preview(rotated(phase.base,phase.base.angle+degrees(difference(bearing(phase.pivot,a),phase.angle))));
      return;
    }
    const p=phase.project(a);
    if(phase.kind==='resize'){
      preview(sizeChange(phase.base,phase.sheet,p,phase.grip));
      return;
    }
    preview({...phase.base,center:phase.base.center.map((v,i)=>v+p[i]-phase.sheet[i])});
  }
  function reset(abort) {
    unschedule();
    const ids=[...fingers.keys()],original=start;
    fingers.clear();start=null;phase=null;
    for(const id of ids)if(view.hasPointerCapture(id))view.releasePointerCapture(id);
    if(original)finish(original,abort);
  }
  view.addEventListener('pointerdown',e=>{
    if(!active()||(e.pointerType!=='touch'&&e.button!==0))return;
    e.preventDefault();
    if(fingers.has(e.pointerId)||fingers.size>=2)return;
    if(!fingers.size){beforeTouch?.();start=home();}
    else {
      if(frame)draw();
      // A first fingertip can slide slightly while the second lands for a pinch.
      if(['move','resize'].includes(phase.kind)&&performance.now()-phase.began<200&&distance(phase.point,[...fingers.values()][0])<12)preview(start);
    }
    fingers.set(e.pointerId,locationOf(e));
    // Programmatic pointer events, unlike hardware pointers, cannot be captured.
    if(e.isTrusted)view.setPointerCapture(e.pointerId);
    beginPhase(e.target);
  },{passive:false});
  view.addEventListener('pointermove',e=>{
    if(!fingers.has(e.pointerId)||phase.kind==='wait')return;
    e.preventDefault();fingers.set(e.pointerId,locationOf(e));
    if(fingers.size===1&&phase.kind!=='resize'){draw();return;}
    if(!frame){
      // Combine both contacts for intent detection, including in throttled webviews.
      frame=requestAnimationFrame(draw);
      timer=setTimeout(draw,32);
    }
  },{passive:false});
  view.addEventListener('pointerup',e=>{
    if(!fingers.has(e.pointerId))return;
    // Only movement samples change the drawing. A lift may report a stale
    // location, and the other contact may already have left the screen.
    if(frame)draw();
    if(fingers.size===1){reset(false);return;}
    fingers.delete(e.pointerId);phase={kind:'wait'};
    if(view.hasPointerCapture(e.pointerId))view.releasePointerCapture(e.pointerId);
  });
  for(const type of ['pointercancel','lostpointercapture']){
    view.addEventListener(type,e=>{if(fingers.has(e.pointerId))reset(true);});
  }
  window.addEventListener('blur',()=>{if(start)reset(true);});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&start)reset(true);});
  // iPad Safari also emits proprietary viewport gestures in an embedded page.
  for(const type of ['gesturestart','gesturechange','gestureend']){
    view.addEventListener(type,e=>{if(active())e.preventDefault();},{passive:false});
  }
  return {cancel:()=>reset(true),busy:()=>fingers.size>0};
}
