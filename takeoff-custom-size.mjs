import {frontDirection,frontAngle,findPlacement,rect,placementKind,checkHome} from './takeoff-setbacks.mjs?v=lotgauge13';
import {mark} from './takeoff-property-measures.mjs?v=curbrelief23';

export const sameSize=(a,b)=>a.width===b.width&&a.depth===b.depth;

// Grips are expressed in the house's own axes. The unchanged edge/corner
// stays fixed in plan space, even if the home was previously turned.
export function sizeAt(home,scale,width,depth,sx,sy){
 const a=home.angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
 const dx=sx*(width-home.width)/(2*scale),dy=sy*(depth-home.depth)/(2*scale);
 return {...home,width,depth,center:[home.center[0]+dx*c-dy*s,home.center[1]+dx*s+dy*c]};
}
export function resizeBox(home,scale,from,to,[sx,sy],increment){
 const a=home.angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
 const dx=(to[0]-from[0])*scale,dy=(to[1]-from[1])*scale;
 const snap=(old,delta,sign)=>{
  if(!sign)return old;
  const next=Number((Math.round((old+sign*delta)/increment)*increment).toFixed(2));
  return Math.max(increment,next);
 };
 return sizeAt(home,scale,snap(home.width,dx*c+dy*s,sx),snap(home.depth,dy*c-dx*s,sy),sx,sy);
}
export function typedSize(home,lot,scale,width,depth){
 const {origin}=frontDirection(lot),a=home.angle*Math.PI/180;
 const inward=(home.center[1]-origin[1])*Math.cos(a)-(home.center[0]-origin[0])*Math.sin(a);
 // Width grows evenly on both sides, depth extends away from the frontage.
 return sizeAt(home,scale,width,depth,0,inward>=0?1:-1);
}
export function trialHome(yards,scale,plans){
 const spec=[...plans].sort((a,b)=>a.width*a.depth-b.width*b.depth)[0]||{width:32,depth:40};
 const angle=frontAngle(yards);
 // A shallow lot can often keep the community's usual width. Test that
 // width at shorter depths before shrinking both axes. Try the reverse
 // on a narrow site. These rectangles are never a change to a model.
 const frequency=new Map();
 for(const m of plans)frequency.set(m.width,(frequency.get(m.width)||0)+1);
 const common=[...frequency.keys()].sort((a,b)=>frequency.get(b)-frequency.get(a))[0]||spec.width;
 const tried=new Set();
 let alternate=null,warning=null;
 const shorter=(x,k)=>Math.max(1,Math.round(x*k*2)/2);
 for(const k of [1,.875,.75,.625,.5]){
  const w=shorter(spec.width,k),d=shorter(spec.depth,k);
  for(const [width,depth] of [[common,d],[spec.width,d],[w,spec.depth],[w,d]]){
   const id=width+'x'+depth;
   if(tried.has(id))continue;
   tried.add(id);
   const home=findPlacement(yards,{width,depth,angle},scale);
   if(!home)continue;
   const check=checkHome(yards,home,scale);
   if(placementKind(check)==='standard'){
    if(check.frontMargin>.5+1e-10)return home;
    warning??=home;
   }else alternate??=home;
  }
 }
 if(warning||alternate)return warning||alternate;
 const center=[0,1].map(i=>{
  const axis=yards.points.map(p=>p[i]);return (Math.min(...axis)+Math.max(...axis))/2;
 });
 return {center,angle,width:spec.width,depth:spec.depth};
}
export function sizeGrips(parent,home,scale,unit,color){
 const corners=rect(home,scale);
 const dirs=[[-1,-1],[1,-1],[1,1],[-1,1]];
 const w=home.width/(unit*scale),d=home.depth/(unit*scale);
 const layer=mark(parent,'g',{'data-size-handles':'','aria-label':'Adjust footprint size'});
 for(let k=0;k<8;k++){
  const i=k%4,j=(i+1)%4,edge=k>=4;
  const midpoint=(a,b)=>a.map((v,n)=>(v+b[n])/2);
  const [x,y]=edge?midpoint(corners[i],corners[j]):corners[i];
  const [sx,sy]=edge?midpoint(dirs[i],dirs[j]):dirs[i];
  const g=mark(layer,'g',{'data-size-grip':sx+','+sy,
   transform:'translate('+x+' '+y+') rotate('+home.angle+') scale('+unit+')',
   cursor:'grab','aria-label':edge?(sx?'Change width':'Change depth'):'Change width and depth'});
  const hitW=Math.min(46,Math.max(10,w*.48)),hitH=Math.min(46,Math.max(10,d*.48));
  mark(g,'rect',{x:-hitW/2,y:-hitH/2,width:hitW,height:hitH,fill:'transparent','pointer-events':'all'});
  const gw=Math.min(edge?(sx?11:24):16,hitW*.85),gh=Math.min(edge?(sy?11:24):16,hitH*.85);
  mark(g,'rect',{x:-gw/2,y:-gh/2+1,width:gw,height:gh,rx:edge?5:4,fill:'#182741',opacity:.26,stroke:'white','stroke-width':5,'pointer-events':'none'});
  mark(g,'rect',{x:-gw/2,y:-gh/2,width:gw,height:gh,rx:edge?5:4,fill:edge?color:'#fff',stroke:edge?'white':color,'stroke-width':2.5,'pointer-events':'none'});
  if(!edge)mark(g,'circle',{r:2.25,fill:color,'pointer-events':'none'});
 }
}
