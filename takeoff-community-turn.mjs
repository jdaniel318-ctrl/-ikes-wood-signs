import {fitRatio,trackPlan,viewMatrix,toMatrix,clamp,anchored,angleKey} from './takeoff-turn.mjs?v=r41';

// Pan the two home layers together. Their original viewBox is still in sheet units.
export function communityTurn(enabled){
 const el=id=>document.getElementById(id);
 const stage=el('acMap'),svg=el('acParcels'),base=el('acBasemap');
 const reset=el('acStraight'),fit=el('acFit');
 let sheet=null,u=.5,v=.5,zoom=1,angle=0;
 function matrix(){
  const w=stage.clientWidth,h=stage.clientHeight;
  if(!sheet||!w||!h)return null;
  return {...viewMatrix(w,h,u*w,v*h,zoom,angle),zoom};
 }
 function paint(){
  const m=matrix(),moved=!!m&&(zoom!==1||!!angle||Math.abs(u-.5)+Math.abs(v-.5)>.001);
  svg.style.transform=base.style.transform=moved?'matrix('+toMatrix(m).join(',')+')':'';
  fit.hidden=!moved;angleKey(reset,angle);
 }
 function change(pt,x,y,next,t){
  const w=stage.clientWidth,h=stage.clientHeight;
  if(!sheet||!w||!h)return;
  zoom=clamp(next,Math.min(zoom,fitRatio(w,h,w,h,t)),8);angle=t;
  const [cx,cy]=anchored(w,h,pt,x,y,zoom,t);
  u=clamp(cx/w,0,1);v=clamp(cy/h,0,1);
  paint();
 }
 const motion=trackPlan(stage,{current:()=>enabled()?matrix():null,change,coast:()=>true});
 function home(){
  motion.reset();u=v=.5;zoom=1;angle=0;paint();
 }
 reset.onclick=()=>motion.straighten();
 fit.onclick=home;
 new ResizeObserver(()=>{motion.reset();paint();}).observe(stage);
 return {
  sync(s){if(sheet!==s){sheet=s;home();}},
  pose(s){
   if(s!==sheet||fit.hidden)return null;
   motion.reset();
   const box=svg.viewBox.baseVal;
   return {angle,zoom,cx:box.x+u*box.width,cy:box.y+v*box.height};
  }
 };
}
