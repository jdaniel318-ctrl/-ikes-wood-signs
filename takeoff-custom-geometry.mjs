// All sheet points are in the plan's own coordinate system, with Y down.
// Model X is right from the street, Y is toward the rear, both in feet.
import {checkHome,frontDirection,inside} from './takeoff-setbacks.mjs?v=lotgauge13';
import {propertyMeasures} from './takeoff-property-measures.mjs?v=curbrelief23';

const labels={front:'Front',a:'Side A',b:'Side B',street:'Street side',rear:'Rear',other:'Other frontage',apex:'Rear tip'};
const roleKeys={'Front':'front','Side A':'a','Side B':'b','Side street':'street','Rear':'rear','Other frontage':'other'};
const radians=Math.PI/180;
const finite=Number.isFinite;
const point=p=>Array.isArray(p)&&p.length===2&&p.every(finite);
const setback=(lot,role)=>lot.rules[role==='other'?'front':role==='apex'?'rear':role];
const wrap=a=>a-360*Math.floor((a+180)/360);

function scenario(lot,scale,model,reverse){
 const p=lot?.points,r=lot?.roles;
 if(!Array.isArray(p)||p.length<3||p.length>2000||!p.every(point)||!Array.isArray(r)||r.length!==p.length||
    !r.includes('front')||!lot.rules||r.some(k=>!['front','rear','street','a','b'].includes(k)||!finite(lot.rules[k])||lot.rules[k]<0)||
    (lot.apex!=null&&(!Number.isInteger(lot.apex)||!p[lot.apex]||!finite(lot.rules.rear)||lot.rules.rear<0)))
   throw Error('Check the lot boundary and assign the yard edges first.');
 if(!finite(scale)||scale<=0)throw Error('Set a scale for the lot plan first.');
 const parts=model?.parts;
 if(!Array.isArray(parts)||!parts.length||parts.length>12||
    parts.some(v=>!v||![v.x,v.y,v.w,v.d].every(finite)||v.w<=0||v.d<=0))
   throw Error('Check the foundation dimensions.');
 const f=frontDirection(lot);
 if(!f.indices.length)throw Error('Mark the primary frontage first.');
 const width=Math.max(...parts.map(b=>b.x+b.w)),depth=Math.max(...parts.map(b=>b.y+b.d));
 const boxes=parts.map(b=>{
   const x=reverse?width-b.x-b.w:b.x;
   return {x,y:b.y,x2:x+b.w,y2:b.y+b.d,cx:x+.5*b.w,cy:b.y+.5*b.d,w:b.w,d:b.d,kind:b.kind};
 });
 let tip=null;
 if(lot.apex!=null){
   const q=p[lot.apex];let nx=-f.chord[1],ny=f.chord[0];
   if((f.origin[0]-q[0])*nx+(f.origin[1]-q[1])*ny<0){nx=-nx;ny=-ny;}
   tip={q,nx,ny};
 }
 return {f,boxes,width,depth,tip};
}

export function evaluateFit(lot,scale,model,reverse,pose){
 if(!point(pose?.origin)||!finite(pose.angle))throw Error('Choose a valid placement.');
 const {boxes,tip}=scenario(lot,scale,model,reverse);
 const a=pose.angle*radians,c=Math.cos(a)/scale,s=Math.sin(a)/scale;
 const at=(x,y)=>[pose.origin[0]+x*c+y*s,pose.origin[1]+x*s-y*c];
 const rings=[],nearest=new Map();
 let fits=true,inLot=true;
 function record(role,distance,from,to,kind){
   const previous=nearest.get(role);
   if(previous&&previous.distance<=distance)return;
   const required=setback(lot,role);
   nearest.set(role,{role,label:labels[role],distance,setback:required,clearance:distance-required,from,to,kind});
 }
 // Exact R44 segment checks guard every part, including overlaps and concave lots.
 // Contours and the search samples never decide whether a design fits.
 for(const b of boxes){
   const ring=[at(b.x,b.y),at(b.x2,b.y),at(b.x2,b.y2),at(b.x,b.y2)];
   rings.push(ring);
   const home={center:at(b.cx,b.cy),angle:pose.angle,width:b.w,depth:b.d};
   const status=checkHome(lot,home,scale);
   if(!status.inLot)inLot=false;
   if(!status.fits)fits=false;
   for(const w of propertyMeasures(lot,home,scale)){
     if(w.role==='Rear tip')continue;
     record(roleKeys[w.role],w.feet,w.b,w.a,b.kind);
   }
   // For a pointed rear, the setback is perpendicular to the line across the tip.
   // A point-to-tip radial measurement can overstate this clearance.
   if(tip)for(const v of ring){
     const d=(v[0]-tip.q[0])*tip.nx+(v[1]-tip.q[1])*tip.ny;
     record('apex',d*scale,v,[v[0]-d*tip.nx,v[1]-d*tip.ny],b.kind);
   }
 }
 const rows=['front','rear','apex','a','b','street','other'].map(r=>nearest.get(r)).filter(Boolean);
 const margin=Math.min(...rows.map(v=>v.clearance));
 return {fits:fits&&inLot&&margin>=-1e-6,inLot,margin,rows,rings};
}

// Sweep one angle at a time in the model coordinate frame. For a given
// lateral offset X, each finite lot edge excludes a range of origin depths Y.
// Intersect the edge's setback capsule (round ends included) with each
// component's X span. Subtract these forbidden intervals, keeping every
// surviving band, even on a concave parcel.
function exclude(open,x,box,e,r){
 const l=x+box.x,h=x+box.x2;
 if(l>=e.bx+r-1e-10||h<=e.ax-r+1e-10)return;
 let lo=Infinity,hi=-Infinity;
 const da=Math.max(0,l-e.ax,e.ax-h),db=Math.max(0,l-e.bx,e.bx-h);
 if(da<=r){
   const dy=Math.sqrt(Math.max(0,r*r-da*da));
   lo=e.ay-dy;hi=e.ay+dy;
 }
 if(db<=r){
   const dy=Math.sqrt(Math.max(0,r*r-db*db));
   lo=Math.min(lo,e.by-dy);hi=Math.max(hi,e.by+dy);
 }
 if(e.dx>1e-10){
   const u=e.nx*r,v=e.ny*r;
   const a=Math.max(l,e.ax+u),b=Math.min(h,e.bx+u);
   if(b>=a)hi=Math.max(hi,e.ay+v+((e.dy>0?b:a)-(e.ax+u))*e.slope);
   const m=Math.max(l,e.ax-u),n=Math.min(h,e.bx-u);
   if(n>=m)lo=Math.min(lo,e.ay-v+((e.dy>0?m:n)-(e.ax-u))*e.slope);
 }
 if(!finite(lo)||!finite(hi))return;
 lo-=box.y2;hi-=box.y;
 for(let j=open.length-2;j>=0;j-=2){
   const a=open[j],b=open[j+1];
   if(lo>=b||hi<=a)continue;
   if(lo<a-1e-9){
     if(hi>b+1e-9)open.splice(j,2);
     else open[j]=Math.min(hi,b);
   }else if(hi>b+1e-9)open[j+1]=Math.max(lo,a);
   else open.splice(j+1,1,Math.max(lo,a),Math.min(hi,b),b);
 }
}

// Exact distances for scoring valid bands, in feet. For two disjoint
// segments the closest pair includes an endpoint of at least one segment.
function sqToEdge(x,y,e){
 const u=x-e.ax,v=y-e.ay;
 const t=Math.max(0,Math.min(1,(u*e.dx+v*e.dy)*e.inv));
 return (u-t*e.dx)**2+(v-t*e.dy)**2;
}
function dist(x,y,boxes,e){
 let best=Infinity;
 for(const b of boxes){
   const l=x+b.x,h=x+b.x2,u=y+b.y,v=y+b.y2;
   best=Math.min(best,Math.max(0,l-e.ax,e.ax-h)**2+Math.max(0,u-e.ay,e.ay-v)**2,
       Math.max(0,l-e.bx,e.bx-h)**2+Math.max(0,u-e.by,e.by-v)**2,
       sqToEdge(l,u,e),sqToEdge(l,v,e),sqToEdge(h,u,e),sqToEdge(h,v,e));
 }
 return Math.sqrt(best);
}
function makeFrame(lot,scale,ctx,angle){
 const {f,boxes,width,depth,tip}=ctx;
 const c=Math.cos(angle*radians),s=Math.sin(angle*radians);
 const local=p=>{
   const u=(p[0]-f.origin[0])*scale,v=(p[1]-f.origin[1])*scale;
   return [c*u+s*v,s*u-c*v];
 };
 const pose=(x,y)=>({origin:[f.origin[0]+(c*x+s*y)/scale,f.origin[1]+(s*x-c*y)/scale],angle:wrap(angle)});
 const p=lot.points.map(local),primary=new Set(f.indices);
 const edges=p.map((q,i)=>{
   let [ax,ay]=q,[bx,by]=p[(i+1)%p.length];
   if(ax>bx){[ax,bx]=[bx,ax];[ay,by]=[by,ay];}
   const dx=bx-ax,dy=by-ay,len=Math.hypot(dx,dy)||1;
   const role=lot.roles[i]==='front'&&!primary.has(i)?'other':lot.roles[i];
   return {ax,ay,bx,by,dx,dy,inv:1/(len*len),nx:-dy/len,ny:dx/len,slope:dx?dy/dx:0,role,d:setback(lot,role)};
 });
 const xs=p.map(v=>v[0]),ys=p.map(v=>v[1]);
 const l=Math.min(...xs),h=Math.max(...xs)-width,u=Math.min(...ys),v=Math.max(...ys)-depth;
 let apex=null;
 if(tip){
   const nx=c*tip.nx+s*tip.ny,ny=s*tip.nx-c*tip.ny;
   const [x,y]=local(tip.q);
   const support=Math.min(...boxes.map(b=>nx*(nx>0?b.x:b.x2)+ny*(ny>0?b.y:b.y2)));
   apex={nx,ny,base:support-x*nx-y*ny-lot.rules.rear};
 }
 return {angle,pose,p,edges,l,h,u,v,apex};
}
// Ranking compares only placements that meet the current safety band.
// Keep the front one foot inside its line where possible, center the usable
// side yards and avoid needless turns. On a corner, modestly favor extra
// street-side room without sacrificing the interior side buffer.
function score(frame,ctx,x,y,frontGoal,turn){
 const {boxes,width}=ctx;
 let front=Infinity,interior=Infinity,a=Infinity,b=Infinity,street=Infinity;
 for(const e of frame.edges){
   const margin=dist(x,y,boxes,e)-e.d;
   if(e.role==='front')front=Math.min(front,margin);
   else{
     interior=Math.min(interior,margin);
     if(e.role==='a')a=Math.min(a,margin);
     if(e.role==='b')b=Math.min(b,margin);
     if(e.role==='street')street=Math.min(street,margin);
   }
 }
 if(frame.apex){
   const {nx,ny,base}=frame.apex;
   interior=Math.min(interior,nx*x+ny*y+base);
 }
 let imbalance=Math.abs(x+width/2);
 if(finite(a)&&finite(b))imbalance=Math.abs(a-b);
 else if(finite(street)&&finite(Math.min(a,b))){
   const side=Math.min(a,b),reserve=Math.min(4,Math.max(0,(street+side-2)*.25));
   imbalance=Math.abs(street-reserve-side);
 }
 const gap=Math.abs(front-1);
 if(frontGoal<0)return -Math.min(front,interior)+.0001*(gap+imbalance+Math.abs(turn));
 return (frontGoal<.5?Math.max(0,1-Math.min(front,interior))*40:0)
     +Math.max(0,gap-1e-7)*8+imbalance*.25+Math.abs(turn)*.15
     +Math.max(0,1.5-interior)*.65;
}

function chordBearing(lot,f){
 // Pick the direction along the front that places the rear *inside* the
 // property. A change of polygon winding must never reverse the garage.
 let area=0;
 for(let i=0;i<lot.points.length;i++){
   const a=lot.points[i],b=lot.points[(i+1)%lot.points.length];
   area+=(a[0]-f.origin[0])*(b[1]-f.origin[1])-(a[1]-f.origin[1])*(b[0]-f.origin[0]);
 }
 return wrap(Math.atan2(f.chord[1],f.chord[0])/radians+(area>0?180:0));
}

// A corner return can pull the full frontage chord toward the side street.
// Find a continuous, nearly straight run around the length-weighted median
// direction. A series of tiny curve segments mustn't outvote the long face.
// Use the original chord on rounded or divided fronts without a clear run.
function frontageTurn(lot,scale,f){
 if(f.indices.length<2)return 0;
 const edges=[],[cx,cy]=f.chord;
 let total=0;
 for(const i of f.indices){
   const a=lot.points[i],b=lot.points[(i+1)%lot.points.length];
   const x=b[0]-a[0],y=b[1]-a[1],len=Math.hypot(x,y);
   if(!len)continue;
   const angle=Math.atan2(cx*y-cy*x,cx*x+cy*y)/radians;
   total+=len;
   edges.push({x,y,len,angle});
 }
 if(!edges.length)return 0;
 let mid=0,length=0;
 for(const edge of edges.slice().sort((a,b)=>a.angle-b.angle)){
   length+=edge.len;mid=edge.angle;
   if(length>=total/2)break;
 }
 let x=0,y=0,best=0,turn=0;
 for(const edge of edges){
   if(Math.abs(edge.angle-mid)>2.5){x=y=0;continue;}
   x+=edge.x;y+=edge.y;
   const span=Math.hypot(x,y);
   if(span>best){
     best=span;
     turn=Math.atan2(cx*y-cy*x,cx*x+cy*y)/radians;
   }
 }
 return best>=total*.55&&best*scale>=20&&Math.abs(turn)<=25&&Math.abs(turn)>.01?turn:0;
}
export function streetBearing(lot,scale){
 const f=frontDirection(lot);
 return wrap(chordBearing(lot,f)+frontageTurn(lot,scale,f));
}

export function searchFit(lot,scale,model,reverse){
 const ctx=scenario(lot,scale,model,reverse),{boxes,f,width,depth}=ctx;
 const bearing=chordBearing(lot,f),target=frontageTurn(lot,scale,f);
 const base=makeFrame(lot,scale,ctx,bearing);
 const budget=boxes.length*lot.points.length;
 const coarse=budget>300;
 const turns=[0];
 for(const off of (coarse?[5,10,15,25,40]:[1,2,3,4,5,6,7,8,9,10,12,14,16,18,20,24,28,32,36,40,45]))turns.push(off,-off);
 // Include alignment to long sides and the back, even when the front
 // chord on a curved lot isn't parallel to the intended house.
 for(const e of base.edges.slice().sort((a,b)=>a.inv-b.inv).slice(0,4)){
   let angle=Math.atan2(-e.dy,e.dx)/radians;
   if(e.role==='a'||e.role==='b'||e.role==='street')angle+=90;
   angle=wrap(angle);
   if(angle>90)angle-=180;
   if(angle< -90)angle+=180;
   if(Math.abs(angle)<55&&!turns.some(t=>Math.abs(t-angle)<.01))turns.push(angle);
 }
 if(!coarse&&f.indices.length>=6)turns.push(50,-50,55,-55);
 // Keep all prior search angles, including the full chord. Do not change
 // the primary setback edges or assume that a parallel placement will fit.
 if(target&&!turns.some(t=>Math.abs(t-target)<.001))turns.unshift(target);
 const frames=turns.map(t=>t?makeFrame(lot,scale,ctx,bearing+t):base);
 let best=null;
 function sweep(frame,x,frontGoal,sideGoal,focusY,step=0){
   let {u,v,apex}=frame;
   if(apex){
     const target=sideGoal-apex.nx*x-apex.base;
     if(apex.ny<-1e-10)v=Math.min(v,target/apex.ny);
     else if(apex.ny>1e-10)u=Math.max(u,target/apex.ny);
     else if(target>1e-8)return;
   }
   if(u>v+1e-8)return;
   const open=[u,v];
   for(const e of frame.edges){
     const r=Math.max(1e-8,e.d+(e.role==='front'?frontGoal:sideGoal));
     for(const b of boxes){
       exclude(open,x,b,e,r);
       if(!open.length)return;
     }
   }
   for(let i=0;i<open.length;i+=2){
     const y=open[i],mid=(y+open[i+1])/2;
     if(!boxes.every(b=>inside([x+b.cx,mid+b.cy],frame.p)))continue;
     const turn=frame.angle-bearing-(frontGoal<0?0:target);
     const consider=depthAt=>{
       const cost=score(frame,ctx,x,depthAt,frontGoal,turn);
       if(!best||cost<best.cost-1e-8)best={x,y:depthAt,frame,cost};
     };
     if(frontGoal<0){
       // Last resort: first stay inside the actual parcel, then find the
       // closest setback fit. This also catches narrow solutions between
       // search angles. Each trial is still checked with exact distances.
       const clamp=d=>Math.max(y,Math.min(open[i+1],d));
       if(finite(focusY)){
         consider(clamp(focusY));consider(clamp(focusY-step));consider(clamp(focusY+step));
       }else{
         consider(mid);
         const front=y+lot.rules.front+1,rear=open[i+1]-lot.rules.rear;
         consider(clamp(front));consider(clamp((front+rear)/2));
       }
       continue;
     }
     consider(y);
     if(frontGoal<.5&&open[i+1]>y+.001){
       consider(mid);
       consider(Math.min(y+1,open[i+1]));
     }
   }
 }
 const spacing=coarse?Math.max(.5,budget/800):.275;
 const attempts=[[1,1],[.501,1],[0,0]];
 for(const [frontGoal,sideGoal] of attempts){
   best=null;
   for(const frame of frames){
     if(frame.h<frame.l-1e-8||frame.v<frame.u-1e-8)continue;
     if(best&&best.cost<Math.abs(frame.angle-bearing-target)*.15)continue;
     const passes=Math.max(1,Math.min(coarse?100:420,Math.ceil((frame.h-frame.l)/spacing)));
     // Include contact X positions explicitly on straight sides. A legal
     // exact-width fit can be much narrower than the sampling interval.
     if(!coarse)for(const e of frame.edges){
       if(e.dx>1e-7)continue;
       const d=e.d+(e.role==='front'?frontGoal:sideGoal);
       for(const x of [e.ax+d,e.ax-d-width]){
         if(x>=frame.l&&x<=frame.h)sweep(frame,x,frontGoal,sideGoal);
       }
     }
     sweep(frame,(frame.l+frame.h)/2,frontGoal,sideGoal);
     for(let i=0;i<=passes;i++)sweep(frame,frame.l+(frame.h-frame.l)*(i/passes),frontGoal,sideGoal);
     // Finish centering the parallel option before comparing its cost
     // against adjacent angles sampled on slightly different X grids.
     if(target&&frame===best?.frame&&Math.abs(frame.angle-bearing-target)<.001){
       for(let step=spacing/2;step>.001;step/=2){
         const x=best.x;
         sweep(frame,x-step,frontGoal,sideGoal);
         sweep(frame,x+step,frontGoal,sideGoal);
       }
     }
   }
   if(!best)continue;
   for(let step=spacing/2;step>.0001;step/=2){
     const {frame,x}=best;
     sweep(frame,x-step,frontGoal,sideGoal);
     sweep(frame,x+step,frontGoal,sideGoal);
   }
   const pose=best.frame.pose(best.x,best.y);
   if(evaluateFit(lot,scale,model,reverse,pose).fits)return pose;
 }
 // If the regular search missed, maximize the smallest clearance over
 // a modest grid of poses inside the parcel. A red preview should show a
 // useful near miss, not a house dropped arbitrarily on top of a boundary.
 best=null;
 const probeStep=coarse?6:2;
 for(const frame of frames){
   if(frame.h<frame.l||frame.v<frame.u)continue;
   if(!coarse&&Math.abs(frame.angle-bearing)%4>1e-6)continue;
   const steps=Math.max(1,Math.min(coarse?14:50,Math.ceil((frame.h-frame.l)/probeStep)));
   for(let j=0;j<=steps;j++)sweep(frame,frame.l+(frame.h-frame.l)*(j/steps),-Infinity,-Infinity);
 }
 if(best){
   for(let step=probeStep;step>.002;step/=2){
     for(let pass=0;pass<4;pass++){
       const prev=best;
       for(const turn of [0,step,-step]){
         const frame=turn?makeFrame(lot,scale,ctx,prev.frame.angle+turn):prev.frame;
         if(Math.abs(frame.angle-bearing)>55)continue;
         const c=Math.cos(turn*radians),s=Math.sin(turn*radians);
         const x=prev.x+width/2,y=prev.y+depth/2;
         const u=x*c-y*s-width/2,v=x*s+y*c-depth/2;
         for(const dx of [0,-step,step]){
           if(u+dx>=frame.l&&u+dx<=frame.h)sweep(frame,u+dx,-Infinity,-Infinity,v,step);
         }
       }
       if(prev===best)break;
     }
   }
   return best.frame.pose(best.x,best.y);
 }
 // A trial position is still useful for a red conflict preview. Never infer
 // infeasibility from the finite angle search or publish an unchecked fit.
 const widthCenter=(base.l+base.h)/2;
 const depthCenter=(base.u+base.v)/2;
 const desired=lot.rules.front+1;
 const frontFill=base.v-lot.rules.rear;
 const y=base.u<=base.v?Math.max(base.u,Math.min(base.v,(desired+frontFill)/2)):depthCenter;
 return base.pose(widthCenter,y);
}

// Shared with the grade search so both placements use the same edge geometry.
export {scenario,makeFrame,exclude,dist,chordBearing};
