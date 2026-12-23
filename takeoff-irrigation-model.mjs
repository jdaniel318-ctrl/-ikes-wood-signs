import {tune} from './takeoff-irrigation-tune.mjs?v=r84';
import {packedOrder} from './takeoff-irrigation-group.mjs?v=r84';
import {refits,replay,bySeed,changesFrom} from './takeoff-irrigation-refit.mjs?v=r84';
import {partition} from './takeoff-mylot-areas.mjs?v=r65';
// Preliminary takeoff in the same street-facing feet as the active estimate.
// The raster bounds the work on tablets. It represents mapped lawn, not soil,
// uniform precipitation, pressure loss, property rights or installation depth.
export const defaults={radius:21,gpm:10,flow:3,waste:10,bed:3,target:5,scope:'full',reachTarget:95,rearFeet:30};
export const bounds={radius:[4,30],gpm:[1,100],flow:[.1,20],waste:[0,50],bed:[0,12],target:[1,20]};
const finite=Number.isFinite, round=x=>Math.round(x*1e6)/1e6;
const point=p=>Array.isArray(p)&&p.length===2&&p.every(finite);
const polygon=p=>Array.isArray(p)&&p.length>=3&&p.every(point);
const rad=Math.PI/180,dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function inside(x,y,p){
 let odd=false;
 for(let i=0,j=p.length-1;i<p.length;j=i++){
  const a=p[i][0],b=p[i][1],c=p[j][0],d=p[j][1];
  if((b>y)!==(d>y)&&x<a+(y-b)*(c-a)/(d-b))odd=!odd;
 }
 return odd;
}
function edges(p){
 return p.map((a,i)=>[a,p[(i+1)%p.length]]);
}
function on(x,y,edge){
 const a=edge[0],b=edge[1];
 return Math.abs((x-a[0])*(b[1]-a[1])-(y-a[1])*(b[0]-a[0]))<1e-7&&
  (x-a[0])*(x-b[0])<=0&&(y-a[1])*(y-b[1])<=0;
}
function crosses(a0,b0,segs){
 const x=a0[0],y=a0[1],u=b0[0],v=b0[1];
 for(let i=0;i<segs.length;i++){
  const p=segs[i][0],q=segs[i][1],a=p[0],b=p[1],c=q[0],d=q[1];
  const denom=(u-x)*(d-b)-(v-y)*(c-a);
  if(!denom)continue;
  const t=((a-x)*(d-b)-(b-y)*(c-a))/denom;
  if(t<=0||t>=1)continue;
  const s=((a-x)*(v-y)-(b-y)*(u-x))/denom;
  if(s>=0&&s<=1)return true;
 }
 return false;
}

// In the lot drawing +Y points toward the street. Sweep the union of house
// parts in X and extend only its frontmost face. No side or rear returns.
// Split a front face at a recess, garage or stoop. The surface partition
// gives paving priority so the drive and walk never become planting area.
function frontStrips(parts,width){
 const lines=[],cuts=new Set();
 for(const part of parts){
  for(let [[x,y],[u,v]] of edges(part.points)){
   // Avoid sliver strips from the inverse rotation back to house coordinates.
   x=round(x);y=round(y);u=round(u);v=round(v);
   if(x===u)continue;
   if(x>u)[x,u,y,v]=[u,x,v,y];
   const k=(v-y)/(u-x);
   lines.push({x,u,k,at:t=>y+(t-x)*k});
   cuts.add(x);cuts.add(u);
  }
 }
 // A sloped edge can take over the front between two vertices.
 for(let i=0;i<lines.length;i++){
  const a=lines[i];
  if(!a.k)continue;
  for(let j=0;j<lines.length;j++){
   const b=lines[j];
   if(a.k===b.k||b.k&&j<i)continue;
   const l=Math.max(a.x,b.x),r=Math.min(a.u,b.u);
   if(l>=r)continue;
   const cross=l+(b.at(l)-a.at(l))/(a.k-b.k);
   if(cross>l&&cross<r)cuts.add(round(cross));
   if(cuts.size>2000)return null;
  }
 }
 const xs=[...cuts].sort((a,b)=>a-b),front=[];
 for(let i=1;i<xs.length;i++){
  const x=xs[i-1],u=xs[i],mid=(x+u)/2;
  let face;
  for(const line of lines)if(line.x<=mid&&line.u>=mid&&(!face||line.at(mid)>face.at(mid)))face=line;
  if(!face)continue;
  const y=face.at(x),v=face.at(u),last=front.at(-1);
  if(last&&last.u===x&&Math.abs(last.v-y)<1e-7&&Math.abs(face.k-last.k)<1e-8){
   last.u=u;last.v=v;
  }else front.push({x,y,u,v,k:face.k});
 }
 return front.map(({x,y,u,v})=>[[x,y],[u,v],[u,v+width],[x,y+width]]);
}
// The house's local axes turn with the selected placement. Street is +Y.
// The bed, garage and porch never move the main body's reference walls.
function cutLine(body,s){
 const {front,back}=extent(body);
 return s.scope==='full'?null:s.scope==='front'?front:s.scope==='sides'?back:back-s.rearFeet;
}
function frontOf(poly,cut){
 const clipped=[];
 for(const [a,b] of edges(poly)){
  if(a[1]>=cut)clipped.push(a);
  if((a[1]>cut&&b[1]<cut)||(a[1]<cut&&b[1]>cut))
   clipped.push([a[0]+(b[0]-a[0])*(cut-a[1])/(b[1]-a[1]),cut]);
 }
 return clipped;
}
function gridFor(q,s,cutY){
 const lot=q.boundary,house=q.parts.map(p=>p.points),solid=[...house,...(q.inlets||[]).map(p=>p?.poly)];
 const paved=[q.drive,...q.walks,...(q.sidewalks||[])],polys=[lot,...solid,...paved];
 if(!polys.every(polygon)||polys.reduce((s,p)=>s+p.length,0)>2000)return null;
 const walls=[lot,...solid].flatMap(edges),hard=paved.flatMap(edges),all=walls.concat(hard);
 const beds=s.bed?frontStrips(q.parts,s.bed):[];
 if(!beds)return null;
 const bedEdges=beds.flatMap(edges),barriers=all.concat(bedEdges);
 const xs=lot.map(p=>p[0]),ys=lot.map(p=>p[1]),x0=Math.min(...xs),y0=Math.min(...ys);
 const w=Math.max(...xs)-x0,h=Math.max(...ys)-y0;
 if(!(w>1&&h>1&&w<=800&&h<=800&&w*h<=150000))return null;
 // An edge setback consumes a disproportionate share of a smaller lawn.
 // For partial scopes use a finer grid within the original tablet budget.
 const clipped=cutY!=null&&cutY>y0;
 const step=Math.max(clipped ? .5 : .75,Math.sqrt(w*h/44000)),cols=Math.ceil(w/step)+2,rows=Math.ceil(h/step)+2,N=rows*cols;
 const points=Array.from({length:N},(_,i)=>[x0+(i%cols-.5)*step,y0+(Math.floor(i/cols)-.5)*step]);
 const xy=i=>points[i];
 const index=(x,y)=>x<x0||x>=x0+w||y<y0||y>=y0+h?-1:(1+Math.floor((y-y0)/step))*cols+1+Math.floor((x-x0)/step);
 // 0 outside/structure, 1 lawn, 2 hardscape, 3 planting strip (pipe only). Heads may only occupy 1.
 const cell=new Uint8Array(N),grass=[];
 function classify(x,y){
  if(!inside(x,y,lot)||solid.some(p=>inside(x,y,p))||walls.some(e=>on(x,y,e)))return 0;
  if(paved.some(p=>inside(x,y,p))||hard.some(e=>on(x,y,e)))return 2;
  return beds.some(p=>inside(x,y,p))||bedEdges.some(e=>on(x,y,e))?3:1;
 }
 for(let i=0;i<N;i++){
  cell[i]=classify(points[i][0],points[i][1]);
  if(cell[i]===1)grass.push(i);
 }
 const near=p=>{
  let max=Infinity;
  let best=-1;
  for(const i of grass){
   const a=xy(i),d=dist(a,p);
   // A source on the grid midpoint should always snap to the same side.
   if(d<max-1e-9||Math.abs(d-max)<=1e-9){best=i;max=Math.min(max,d);}
  }
  return best;
 };
 // Retain the full physical routing grid and all service connection sites.
 // The cut only limits head selection and spray. It never creates a pipe
 // obstacle, paved crossing or new planting bed.
 let turf=cell,selected=grass;
 if(clipped){
  turf=cell.slice();selected=[];
  for(const i of grass){
   if(points[i][1]<cutY)turf[i]=0;
   else selected.push(i);
  }
  const cut=[[x0,cutY],[x0+w,cutY]];
  barriers.push(cut);polys.push(cut);
 }
 return {w,h,x0,y0,polys:polys.concat(beds),step,cols,N,xy,index,cell,turf,grass:selected,lawn:grass,
  near,classify,walls,all,beds,barriers,solid,paved,house,foundation:house.flatMap(edges),clipped,cutY};
}

// Build one least-cost tree. Hardscape carries an entry penalty, so a small
// detour through grass wins over a sleeve. Never tunnel through a foundation.
function paths(g,base){
 const {cols,N,cell,walls,xy}=g;
 const prev=new Int32Array(N).fill(-1),cost=new Float64Array(N).fill(Infinity);
 const heap=[];
 function add(i,value){
  let k=heap.length;
  while(k){
   const p=(k-1)>>1;
   if(heap[p].value<=value)break;
   heap[k]=heap[p];k=p;
  }
  heap[k]={i,value};
 }
 cost[base]=0;add(base,0);
 let expanded=0;
 function relax(){
 while(heap.length){
  const {i,value}=heap[0],last=heap.pop();
  if(heap.length){
   let k=0;
   while(k*2+1<heap.length){
    let c=k*2+1;
    if(c+1<heap.length&&heap[c+1].value<heap[c].value)c++;
    if(heap[c].value>=last.value)break;
    heap[k]=heap[c];k=c;
   }
   heap[k]=last;
  }
  if(cost[i]!==value)continue;
  expanded++;
  for(const d of [1,-1,cols,-cols]){
   const j=i+d;
   if(!cell[j])continue;
   const next=value+1+(prev[i]>=0&&i-prev[i]!==d?1.8:0)+(cell[j]===2?(cell[i]===2?2:22):0);
   if(next>=cost[j]||crosses(xy(i),xy(j),walls))continue;
   prev[j]=i;cost[j]=next;add(j,next);
  }
 }
 }
 relax();
 // Attach the nearest head, then offer all points of its branch as free
 // connection points to later heads. This concentrates each paved crossing
 // along a single corridor. Stop refining when the raster work limit is hit.
 function consolidate(heads){
  const left=new Set(heads.map(h=>h.i));
  while(left.size&&expanded<6*N){
   let tip=-1,low=Infinity;
   for(const i of left)if(cost[i]<low){low=cost[i];tip=i;}
   left.delete(tip);
   for(let i=tip;i!==base&&cost[i]>0;i=prev[i]){
    cost[i]=0;
    add(i,0);
   }
   if(heap.length)relax();
  }
 }
 return {prev,cost,consolidate};
}

// Valves and water have independent site coordinates. Snap only the short
// stubs to the routing mesh, preserving the exact picked endpoints in plan.
function serviceNode(g,p){
 let best=-1,limit=2*g.step;
 const [x,y]=p;
 for(let i=0;i<g.N;i++){
  if(g.cell[i]!==1&&g.cell[i]!==3)continue;
  const a=g.xy(i);
  if(Math.abs(x-a[0])>limit||Math.abs(y-a[1])>limit)continue;
  const d=dist(p,a);
  if(d>=limit||crosses(p,a,g.all))continue;
  limit=d;best=i;
  if(!d)break;
 }
 return best;
}
const extent=p=>{
 const xs=p.map(a=>a[0]),ys=p.map(a=>a[1]);
 return {left:Math.min(...xs),right:Math.max(...xs),back:Math.min(...ys),front:Math.max(...ys)};
};
const tripLength=points=>round(points.slice(1).reduce((n,p,k)=>n+dist(points[k],p),0));
const edgeKey=(i,j)=>Math.min(i,j)*2+Number(Math.abs(i-j)>1);
function addPoint(run,p){
 if(!run.length||dist(run.at(-1),p)>1e-7)run.push(p);
}
function serviceRoute(g,prev,start,man,manifold,stub,trenches){
 const points=[],{xy,cell}=g;
 let turns=0,crossings=0,sleeve=0,prior=0;
 for(const p of stub)addPoint(points,p);
 addPoint(points,xy(start));
 for(let i=start;i!==man;i=prev[i]){
  const j=prev[i];
  if(j<0)return null;
  trenches.add(edgeKey(i,j));
  if(prior&&j-i!==prior){addPoint(points,xy(i));turns++;}
  prior=j-i;
  if(cell[i]===2||cell[j]===2)sleeve+=g.step;
  if(cell[j]===2&&cell[i]!==2)crossings++;
 }
 addPoint(points,xy(man));addPoint(points,manifold);
 return {points,turns,crossings,sleeve,length:tripLength(points)};
}
// Bring cable out through the garage-side wall, then follow the outdoor
// routing mesh. Only the indoor lead may run inside the footprint.
function cableExit(q,g,garage,controller,right,network){
 const limit=Math.ceil((garage.front-garage.back)/g.step);
 for(let i=0;i<=limit;i++)for(const delta of i?[i,-i]:[0]){
  const y=controller[1]+delta*g.step;
  if(y<=garage.back||y>=garage.front)continue;
  let edge=right?garage.right:garage.left;
  for(const part of q.parts)for(const [[x,a],[u,b]] of edges(part.points)){
   if((a>y)===(b>y))continue;
   const exit=x+(y-a)*(u-x)/(b-a);
   edge=right?Math.max(edge,exit):Math.min(edge,exit);
  }
  const wall=[edge,y],test=[edge+(right?1:-1)*.01,y];
  if(![1,3].includes(g.classify(...test)))continue;
  const index=serviceNode(g,test);
  if(index<0||!finite(network.cost[index]))continue;
  const [x]=g.xy(index);
  if(right?x<edge:x>edge)continue;
  return {index,wall,lead:[controller,[controller[0],y],wall]};
 }
 return null;
}
function connections(q,s,g,body){
 const garagePart=q.parts.find(p=>p.kind==='garage');
 if(!garagePart)return {error:'Choose a foundation with a mapped garage in Lot quantities.'};
 const garage=extent(garagePart.points),home=extent(body);
 const right=q.garage==='Right'||q.garage!=='Left'&&garage.left+garage.right>=home.left+home.right;
 const west=Math.min(garage.left,home.left),east=Math.max(garage.right,home.right);
 const controller=s.controller??[
  right?garage.right-Math.min(2,(garage.right-garage.left)/2):garage.left+Math.min(2,(garage.right-garage.left)/2),
  garage.back+Math.min(4,(garage.front-garage.back)/2)
 ];
 if(!point(controller)||!inside(...controller,garagePart.points)||edges(garagePart.points).some(e=>on(...controller,e)))
  return {error:'Place the controller inside the garage.'};
 const source=s.source??g.xy(g.near([right?east+2:west-2,home.front-6]));
 if(!point(source)||![1,3].includes(g.classify(...source)))return {error:'Place the water source inside the property, off structures and paving.'};
 let manifold=s.manifold;
 if(manifold==null){
  const target=[right?west-3:east+3,home.front-6];
  let best=Infinity;
  for(const index of g.lawn){
   const p=g.xy(index);
   if(right?p[0]>=home.left:p[0]<=home.right)continue;
   const d=dist(p,target);
   if(d>=best-1e-9||dist(source,p)<2)continue;
   best=d;manifold=p;
  }
  if(!manifold)return {error:'No available lawn opposite the garage. Set the valve location on the lot.'};
 }
 if(!point(manifold)||![1,3].includes(g.classify(...manifold)))return {error:'Place the valves on the lawn or in a front bed, off structures and paving.'};
 if(dist(source,manifold)<.25)return {error:'Choose separate supply and valve locations.'};
 const man=serviceNode(g,manifold),start=serviceNode(g,source);
 if(man<0||start<0)return {error:'Move the supply or valves farther from paving and structures to route the mainline.'};
 const network=paths(g,man),trenches=new Set();
 const main=serviceRoute(g,network.prev,start,man,manifold,[source],trenches);
 if(!main)return {error:'No unobstructed mainline route between supply and valves. Check the lot or change locations.'};
 const exit=cableExit(q,g,garage,controller,right,network);
 if(!exit)return {error:'Cannot route a cable from the garage side. Check garage access and valve placement.'};
 const cable=serviceRoute(g,network.prev,exit.index,man,manifold,exit.lead,trenches);
 const stubs=dist(manifold,g.xy(man))+dist(source,g.xy(start))+dist(exit.wall,g.xy(exit.index));
 return {source,manifold,controller,man,network,main,cable,trenches,stubs};
}

// Compute a safe radius for each 15° slice. The closest point on a barrier
// within a slice is an endpoint, a perpendicular foot, or a slice-edge
// intersection. Testing all three catches thin obstacles between rays.
function clearances(g,x,y,a,limit){
 const slices=new Float64Array(24).fill(limit),r2=limit*limit;
 const steps=Array.from({length:24},(_,j)=>[Math.cos((a+j*15)*rad),Math.sin((a+j*15)*rad)]);
 const check=(dx,dy)=>{
  const n=dx*dx+dy*dy;
  if(n>=r2)return;
  const k=(Math.atan2(dy,dx)/rad-a+720)%360/15;
  const j=Math.floor(k+1e-8)%24,m=Math.floor(k+24-1e-8)%24;
  const d=Math.sqrt(n);
  slices[j]=Math.min(slices[j],d);slices[m]=Math.min(slices[m],d);
 };
 for(const [p,q] of g.barriers){
  const dx=p[0]-x,dy=p[1]-y,ex=q[0]-x,ey=q[1]-y;
  if(Math.min(dx,ex)>=limit||Math.max(dx,ex)<=-limit||Math.min(dy,ey)>=limit||Math.max(dy,ey)<=-limit)continue;
  const u=ex-dx,v=ey-dy,len=u*u+v*v;
  if(!len)continue;
  const t=Math.max(0,Math.min(1,-(dx*u+dy*v)/len)),cx=dx+t*u,cy=dy+t*v;
  if(cx*cx+cy*cy>=r2)continue;
  check(dx,dy);check(ex,ey);check(cx,cy);
  const cross=dx*v-dy*u;
  for(let j=0;j<24;j++){
   const [vx,vy]=steps[j],det=vx*v-vy*u;
   if(Math.abs(det)<1e-12)continue;
   const d=cross/det,f=(dx*vy-dy*vx)/det;
   if(f< -1e-9||f>1+1e-9||d<0||d>=limit)continue;
   slices[j]=Math.min(slices[j],d);
   const k=(j+23)%24;slices[k]=Math.min(slices[k],d);
  }
 }
 return slices;
}
// Planning clearances in feet. The sod target and planting area stay intact.
// Test the nearest point of every mapped wall, including returns and corners.
const wallClearance=.5,pairClearance=4;
function nearWall(g,x,y){
 for(const [[a,b],[c,d]] of g.foundation){
  const u=c-a,v=d-b;
  const t=Math.max(0,Math.min(1,((x-a)*u+(y-b)*v)/(u*u+v*v||1)));
  if((x-a-u*t)**2+(y-b-v*t)**2<wallClearance**2-1e-8)return true;
 }
 return false;
}
function tooClose(a,b,ratio=0){
 const limit=Math.max(pairClearance,ratio*Math.min(a.radius,b.radius));
 return (a.x-b.x)**2+(a.y-b.y)**2<limit*limit-1e-8;
}
function layHeads(g,s,network,manifold,source,refine=false){
 const {xy,index,turf:cell,grass,polys,step,cols,N}=g;
 const tries=new Map(),heads=[],picks=[],wet=new Uint16Array(N);
 const minThrow=Math.max(2,Math.min(s.radius*.45,4));
 function seed(i,a=0,edge=false){
  if(cell[i]!==1||!finite(network.cost[i])||dist(xy(i),manifold)<2.5||dist(xy(i),source)<2.5)return;
  if(!tries.has(i)&&!nearWall(g,...xy(i)))tries.set(i,{i,a,edge});
 }
 // Use the perimeter to propose positions, without committing a head to
 // every edge, building corner and turn of the driveway. Add half a
 // cell to the nominal setback, then check each snapped point exactly.
 const spacing=refine?Math.max(1,step):Math.max(2.5,2*step);
 for(const p of polys)for(const [a,b] of edges(p)){
  const length=dist(a,b);
  if(length<.01)continue;
  const dx=(b[0]-a[0])/length,dy=(b[1]-a[1])/length,n=Math.min(500,Math.max(1,Math.ceil(length/spacing)));
  const offset=g.house.includes(p)?wallClearance+step*.5:step*(refine ? .5 : .7);
  for(let j=0;j<=n;j++)for(const side of [-1,1]){
   const t=j===0?step*.6:j===n?length-step*.6:j*length/n;
   const i=index(a[0]+dx*t-side*dy*offset,a[1]+dy*t+side*dx*offset);
   seed(i,Math.atan2(dy,dx)/rad,true);
  }
 }
 const stride=Math.max(2,Math.round(Math.min(refine?3:4,s.radius/3)/step));
 for(const i of grass){
  const x=i%cols,y=Math.floor(i/cols);
  const border=cell[i+cols]!==1||cell[i-cols]!==1||cell[i-1]!==1||cell[i+1]!==1;
  if(border?(x+y)%stride===0:x%stride===0&&y%stride===0)seed(i,0,border);
 }
 if(tries.size>4000||grass.length*step*step/(s.radius*s.radius)>520)return null;
 // All placements use the same mesh. Reuse a single sample buffer
 // and test arc boundaries with the same half planes as sampleReach.
 const candidates=[],span=Math.ceil(s.radius/step),scratch=new Uint32Array((2*span+1)**2);
 let samplesHeld=0;
 for(const {i,a,edge} of tries.values()){
  const [x,y]=xy(i),slices=clearances(g,x,y,a,s.radius);
  const arcs=[],sizes=[];
  for(let j=0;j<24;j++){
   let reach=s.radius;
   for(let k=1;k<=24;k++){
    reach=Math.min(reach,slices[(j+k-1)%24]);
    if(reach<minThrow)break;
    if(k%6)continue;
    // Treat the input as a full-circle flow allowance. A shorter radius
    // never silently frees up additional supply.
    const flow=round(k*s.flow/24),radius=Math.floor(reach*4)/4;
    if(flow>s.gpm)continue;
    const score=radius*radius*k;
    if(score>(sizes[k]||0)){
     sizes[k]=score;arcs[k]={x,y,i,radius,angle:(a+j*15+360)%360,arc:k*15,flow};
    }
   }
  }
  for(const head of arcs){
   if(!head)continue;
   const r=head.radius,above=Math.floor(r/step),r2=(r/step)**2;
   const ux=Math.cos(head.angle*rad),uy=Math.sin(head.angle*rad);
   const vx=Math.cos((head.angle+head.arc)*rad),vy=Math.sin((head.angle+head.arc)*rad);
   let size=0;
   for(let v=-above;v<=above;v++){
    const line=i+v*cols,dx=Math.floor(Math.sqrt(r2-v*v));
    for(let u=-dx;u<=dx;u++){
     const j=line+u;
     if(cell[j]!==1)continue;
     if(head.arc!==360){
      const start=ux*v-uy*u>=-1e-8,end=vx*v-vy*u<=1e-8;
      if(head.arc<=180?!(start&&end):!(start||end))continue;
     }
     scratch[size++]=j;
    }
   }
   samplesHeld+=size;
   if(samplesHeld>6000000)return null;
   if(size)candidates.push({head,samples:scratch.slice(0,size),edge});
  }
 }
 // Prioritize large uninterrupted pieces of turf. A smaller amount of
 // overlap is useful, but an already covered area does not earn a third pass.
 const pool=[];
 let top=0;
 function enqueue(c,n){
  (pool[n]??=[]).push(c);top=Math.max(top,n);
 }
 function score(c){
  let dry=0,single=0;
  for(let i=0;i<c.samples.length;i++){
   const count=wet[c.samples[i]];
   if(!count)dry++;
   else if(count===1)single++;
  }
  if(dry*step*step<Math.min(16,s.radius*s.radius*.06)||dry<c.samples.length*.115)return 0;
  return Math.ceil((dry+single*.13)*(c.edge?1.18:1)/(1+c.head.arc/480));
 }
 for(let i=candidates.length-1;i>=0;i--)enqueue(candidates[i],score(candidates[i]));
 while(top>0){
  const c=pool[top]?.pop();
  if(!c){top--;continue;}
  const h=c.head;
  if(heads.some(p=>tooClose(p,h,.72)))continue;
  const left=score(c);
  if(left<top){if(left)enqueue(c,left);continue;}
  heads.push(h);picks.push(c);
  for(const j of c.samples)wet[j]++;
  if(heads.length>340)return null;
 }
 // Relocate to a better nearby position before spending any more on heads.
 // Keep each replacement at or below the original flow, without trading
 // overlap for a tiny increase in reach.
 for(let pass=0;pass<2;pass++)for(let k=picks.length-1;k>=0;k--){
  const original=picks[k],h=original.head;
  for(const j of original.samples)wet[j]--;
  function benefit(c){
   let score=0;
   for(let i=0;i<c.samples.length;i++){
    const count=wet[c.samples[i]];
    if(!count)score++;
    else if(count===1)score+=.065;
   }
   return score;
  }
  let winner=original,high=benefit(original)+3/(step*step);
  for(const c of candidates){
   const test=c.head;
   if(test.flow>h.flow||(h.x-test.x)**2+(h.y-test.y)**2>(h.radius*.75)**2)continue;
   if(heads.some(p=>h!==p&&tooClose(p,test,.68)))continue;
   const gain=benefit(c);
   if(gain>high){winner=c;high=gain;}
  }
  for(const j of winner.samples)wet[j]++;
  picks[k]=winner;heads[k]=winner.head;
 }
 return {heads,spares:candidates.map(c=>c.head)};
}

// Audit reach on a finer grid offset from the candidate locations. Testing
// only the head placement grid counts entire cells along radial edges as
// wet. Scan the actual lawn polygons instead, once per centered sample row.
function sampleReach(g,surfaces,heads,track=false){
 const dx=g.step/2,W=Math.ceil(g.w/dx),H=Math.ceil(g.h/dx);
 const rows=Array.from({length:H},()=>[]),hits=new Uint16Array(W*H);
 const gaps=[];
 let total=0,dry=0,multi=0;
 const col=x=>Math.max(0,Math.ceil((x-g.x0)/dx-.5)),row=y=>Math.max(0,Math.ceil((y-g.y0)/dx-.5));
 for(const poly of surfaces.cells.remaining){
  const ys=poly.map(a=>a[1]),end=Math.min(H,row(Math.max(...ys)));
  for(let j=row(Math.min(...ys));j<end;j++){
   const y=g.y0+(j+.5)*dx;
   let lo=Infinity,hi=-Infinity;
   for(let i=0;i<poly.length;i++){
    const [a,b]=poly[i],[c,d]=poly[(i+1)%poly.length];
    if((b>y)===(d>y))continue;
    const x=a+(y-b)*(c-a)/(d-b);
    lo=Math.min(lo,x);hi=Math.max(hi,x);
   }
   if(hi>lo)rows[j].push([col(lo),Math.min(W,col(hi))]);
  }
 }
 const samples=track?[]:null,mask=track?new Uint8Array(W*H):null;
 if(track)for(let j=0;j<H;j++)for(const [a,b] of rows[j])mask.fill(1,j*W+a,j*W+b);
 function footprint({x,y,radius:r,angle,arc},record=false,stride=1){
  const touched=track?[]:null;
  const i0=col(x-r),i1=Math.min(W,col(x+r)+1),j1=Math.min(H,row(y+r)+1);
  const ux=Math.cos(angle*rad),uy=Math.sin(angle*rad),vx=Math.cos((angle+arc)*rad),vy=Math.sin((angle+arc)*rad);
  for(let j=row(y-r);j<j1;j+=stride)for(let i=i0;i<i1;i+=stride){
   const a=g.x0+(i+.5)*dx-x,b=g.y0+(j+.5)*dx-y;
   if(a*a+b*b>r*r)continue;
   const start=ux*b-uy*a>=-1e-9,end=vx*b-vy*a<=1e-9;
   if(arc===360||(arc<=180?start&&end:start||end)){
    const n=j*W+i;
    if(record)hits[n]++;
    if(track&&mask[n])touched.push(n);
   }
  }
  return touched;
 }
 for(const h of heads){
  const points=footprint(h,true);
  if(track)samples.push(points);
 }
 // Merge equal consecutive rows to keep vector exports compact.
 let above=new Map();
 for(let j=0;j<H;j++){
  const line=new Map();
  let left=-1,right=-1;
  function finish(){
   if(left<0)return;
   const key=left*W+right;
   let block=above.get(key);
   if(block)block[3]+=dx;
   else{
    block=[g.x0+left*dx,g.y0+j*dx,(right-left)*dx,dx];gaps.push(block);
   }
   line.set(key,block);left=-1;
  }
  for(const [a,b] of rows[j])for(let i=a;i<b;i++){
   const n=hits[j*W+i];total++;
   if(n){if(n>1)multi++;finish();continue;}
   if(i!==right)finish();
   dry++;if(left<0)left=i;right=i+1;
  }
  finish();above=line;
 }
 return track?{total,dry,multi,gaps,hits,samples,footprint}:{total,dry,multi,gaps};
}

// The standard layout only trims for a deliberately lower reach target.
// In protected comparisons, retain every double-covered point. Bound the
// local loss and number of deletions, then repeat the fine-grid audit.
function trimHeads(g,s,surfaces,heads,plan,protect=false){
 if((!protect&&s.reachTarget>=95)||!reached(s,plan)||heads.length<4||heads.length>60||plan.total>120000)return plan;
 const {hits,samples}=sampleReach(g,surfaces,heads,true);
 let budget=allowedDry(s,plan)-plan.dry;
 const saved=heads.slice(),cap=Math.ceil(heads.length/8),local=Math.floor(plan.total*.018);
 for(let pass=0;pass<cap;pass++){
  let best=Infinity,index=-1,cost=0;
  for(let i=0;i<heads.length;i++){
   let loss=0,double=0;
   for(const j of samples[i]){
    if(hits[j]===1)loss++;
    else if(hits[j]===2)double++;
   }
   // A protected optimization must keep every location with double
   // coverage at least double-covered. A third spray is expendable.
   if(loss>budget||loss>local||(protect&&double))continue;
   const score=(loss+.25*double)/heads[i].flow;
   if(score<best){best=score;index=i;cost=loss;}
  }
  if(index<0)break;
  budget-=cost;
  for(const j of samples[index])hits[j]--;
  heads.splice(index,1);samples.splice(index,1);
 }
 if(saved.length===heads.length)return plan;
 const audit=sampleReach(g,surfaces,heads);
 if(reached(s,audit))return audit;
 heads.splice(0,heads.length,...saved);
 return plan;
}
// Test smaller arcs at verified, reachable nozzle sites on exactly the same
// sample mesh. Pass one protects every double-hit location. In pass two a
// small portion of the overlap may move, while its total can only increase.
// Only smaller arcs can replace an existing head. No change to supply,
// assumed nozzle flow, installed head count or the irrigated area is allowed.
function lowerDemand(c,before){
 const {g,s,surfaces,spares}=c,heads=before.heads.slice();
 const guard={reachTarget:Math.max(95,s.reachTarget)};
 if(!reached(guard,before.plan)||before.wallRisk||before.pairRisk||heads.length>50||
    before.plan.total>100000||spares.length>4500)return [before,before];
 const metrics=sampleReach(g,surfaces,heads,true);
 const {hits,samples,total,footprint}=metrics,critical=new Uint8Array(hits.length);
 const seen=new Map(),out=[];
 let dry=metrics.dry,remaining=Math.floor(.025*total),work=0;
 const maxLoss=Math.floor(.006*total),cap=allowedDry(guard,metrics);
 // Bound scratch memory on a tablet, skipping later trials deterministically.
 let cached=0;
 for(const shift of [false,true]){
  let moves=0;
  for(let k=heads.length-1;k>=0&&moves<6;k--){
   const h=heads[k];
   if(h.arc===90)continue;
   const points=samples[k];
   let one=0,two=0;
   for(const j of points){
    if(--hits[j]===0)one++;
    else if(hits[j]===1){two++;critical[j]=1;}
   }
   let best;
   for(const test of spares){
    if(test.flow>=h.flow||(test.x-h.x)**2+(test.y-h.y)**2>Math.min(15,h.radius*.9)**2)continue;
    const minReach=one-Math.min(cap-dry,maxLoss);
    const span=test.radius*2/g.step;
    if(Math.PI*span*span*test.arc/360+4*span+3<two+minReach)continue;
    if(heads.some(p=>p!==h&&tooClose(test,p,.58)))continue;
    // A sparse screen discards unlikely sites only. A passed site must
    // still meet each limit again on the complete offset sample grid.
    const coarse=footprint(test,false,5);
    let open=0,twice=0;
    for(let j=0;j<coarse.length;j++){
     if(!hits[coarse[j]])open++;
     else if(hits[coarse[j]]===1)twice++;
    }
    if(open*25+75<minReach*.7||twice*25+75<two*.7)continue;
    let spray=seen.get(test);
    if(!spray){
     if(cached>1200000)continue;
     spray=footprint(test);
     seen.set(test,spray);cached+=spray.length;
    }
    if(spray.length<two+minReach)continue;
    if((work+=spray.length)>5000000)break;
    let wet=0,multi=0,kept=0;
    for(let i=0;i<spray.length;i++){
     const j=spray[i];
     if(!hits[j])wet++;
     else if(hits[j]===1){multi++;kept+=critical[j];}
    }
    const loss=one-wet,moved=two-kept;
    if(wet<minReach||multi<two||moved>(shift?remaining:0))continue;
    const score=loss+.25*moved-.08*(multi-two)+Math.hypot(test.x-h.x,test.y-h.y);
    if(!best||test.flow<best.test.flow||test.flow===best.test.flow&&score<best.score)
     best={test,spray,score,loss,moved};
   }
   for(const j of points)critical[j]=0;
   if(best){
    heads[k]=best.test;samples[k]=best.spray;dry+=best.loss;remaining-=best.moved;moves++;
   }
   for(const j of samples[k])hits[j]++;
  }
  const previous=out[0]||before;
  if(!moves){out.push(previous);continue;}
  // Re-run the complete audit independently of the incremental test.
  const plan=sampleReach(g,surfaces,heads);
  if(!reached(guard,plan)||plan.total!==total||plan.multi<before.plan.multi){out.push(previous);continue;}
  out.push({...before,heads:heads.slice(),plan,...zoneRange(heads,c.body,s)});
 }
 return out;
}

function circuitOrder(heads,body){
 const ordered=heads.slice();
 // Order zones clockwise starting at the street.
 // The rotation break keeps opposite street strips off the same circuit.
 const xs=body.map(p=>p[0]),ys=body.map(p=>p[1]);
 const mid=(Math.max(...xs)+Math.min(...xs))/2,midY=(Math.max(...ys)+Math.min(...ys))/2;
 function center(h){
  const t=(h.angle+h.arc/2)*rad,r=h.arc===360?0:h.radius*.45;
  return [h.x+r*Math.cos(t),h.y+r*Math.sin(t)];
 }
 function bearing(h){
  const [x,y]=center(h);
  return (Math.atan2(y-midY,x-mid)/rad+270)%360;
 }
 ordered.sort((a,b)=>bearing(a)-bearing(b));
 function needed(limit){
  let n=1,load=0;
  for(const h of ordered){
   if(h.flow>limit)return Infinity;
   if(round(load+h.flow)>limit){n++;load=0;}
   load=round(load+h.flow);
  }
  return n;
 }
 return {ordered,needed,center,xs,ys,mid};
}
// Count samples, avoiding a rounded percentage pass at the threshold.
const allowedDry=(s,p)=>Math.floor(p.total*(1000-Math.round(s.reachTarget*10))/1000);
const reached=(s,p)=>p.dry<=allowedDry(s,p);
// Try a few additional heads only to close a reach shortfall within the
// requested circuit budget. Roll back unproductive additions.
function closeGaps(g,s,body,surfaces,result,plan,repair=false){
 const {heads,spares}=result;
 if(reached(s,plan)||plan.dry*spares.length>12000000)return plan;
 const limit=Math.max(s.target,circuitOrder(heads,body).needed(s.gpm));
 const count=heads.length,dx=g.step/2,cellArea=dx*dx;
 let audit=plan;
 for(let i=0;i<(repair?6:3)&&heads.length<340;i++){
  let best=0,choice;
  const target=audit.dry-allowedDry(s,audit);
  for(const h of spares){
   if(heads.some(p=>tooClose(p,h,repair ? .45 : g.clipped ? .5 : .67)))continue;
   const {x,y,radius:r,angle,arc}=h;
   const ux=Math.cos(angle*rad),uy=Math.sin(angle*rad);
   const vx=Math.cos((angle+arc)*rad),vy=Math.sin((angle+arc)*rad);
   let dry=0;
   for(const [l,t,w,d] of audit.gaps){
    if(l>x+r||t>y+r||l+w<x-r||t+d<y-r)continue;
    for(let b=t-y+dx/2;b<t-y+d;b+=dx)for(let a=l-x+dx/2;a<l-x+w;a+=dx){
     if(a*a+b*b>r*r)continue;
     const start=ux*b-uy*a>=-1e-9,end=vx*b-vy*a<=1e-9;
     if(arc===360||(arc<=180?start&&end:start||end))dry++;
    }
   }
   const spray=Math.PI*r*r*arc/360;
   if(dry*cellArea<(repair ? Math.max(2,spray*.025) : g.clipped?Math.max(6,spray*.06):Math.max(10,spray*.12)))continue;
   // Prefer a small, low-flow arc once the remaining gap can be closed.
   const score=dry>=target?1+dry*cellArea/spray/(1+h.flow):dry/target;
   if(score<=best)continue;
   if(circuitOrder([...heads,h],body).needed(s.gpm)>limit)continue;
   choice=h;best=score;
  }
  if(!choice)break;
  heads.push(choice);
  audit=sampleReach(g,surfaces,heads);
  if(reached(s,audit))return audit;
 }
 heads.length=count;
 return plan;
}

// Compute both direct feeds and a shared trench tree once. A trench can
// carry several laterals. Count a run once per valve circuit.
function routingTrees(network,heads){
 const {prev}=network;
 const direct=prev.slice();
 network.consolidate(heads);
 return {prev,direct};
}
// The fixed street break can cause a spare valve when a nearby clockwise
// start would fit. Keep the same angular order and demand. Only shift that
// break when necessary to meet a lower circuit target.
function zoneOrder(heads,body,s){
 const order=circuitOrder(heads,body);
 const {ordered,needed}=order;
 if((s.target>=5&&!(s.layoutTarget>s.target))||ordered.length>80)return order;
 const initial=needed(s.gpm);
 const lower=Math.ceil(round(ordered.reduce((n,h)=>n+h.flow,0))/s.gpm);
 if(initial<=s.target||initial<=lower)return order;
 let best=initial,winning=ordered.slice();
 for(let j=1;j<ordered.length;j++){
  ordered.push(ordered.shift());
  const count=needed(s.gpm);
  if(count<best){best=count;winning=ordered.slice();}
  if(best<=s.target||best<=lower)break;
 }

 // A strictly clockwise split can strand spare flow on several circuits.
 // Try grouping from the farthest head inward on tight-flow lots, keeping
 // neighboring heads together and respecting the same valve demand.
 if(best>s.target&&best>lower&&ordered.length<=40){
  const pts=new Map(ordered.map(h=>[h,order.center(h)]));
  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const base=[order.mid,(Math.max(...order.ys)+Math.min(...order.ys))/2];
  const cap=s.gpm,ceiling=best;
  let bestScore=Infinity;
  const seeds=ordered.slice();
  for(const start of seeds){
   const pending=new Set(seeds),trial=[];
   let score=0,first=start,count=0;
   while(pending.size){
    count++;
    
    if(!first){
     let far=-1;
     for(const h of pending){
      const d=distance(pts.get(h),base);
      if(d>far){first=h;far=d;}
     }
    }
    const center=pts.get(first);
    let total=0,next=first;
    while(next){
     trial.push(next);pending.delete(next);
     total=round(total+next.flow);next=null;
     let min=Infinity;
     for(const h of pending){
      if(round(total+h.flow)>cap)continue;
      const d=distance(pts.get(h),center);
      if(d<min){next=h;min=d;}
     }
     if(next)score+=min;
    }
    first=null;
   }
   if(count<best||count===best&&score<bestScore&&count<ceiling){
    best=count;winning=trial;bestScore=score;
   }
  }
 }
 ordered.splice(0,ordered.length,...winning);
 return order;
}
function zoneRoute(g,links,service,heads,s,body,variant=0,packed){
 const {man,manifold}=service,trenches=new Set(service.trenches);
 const {xy,cell,step}=g,{prev,direct}=links;
 const zones=[],pipes=[];
 const main=service.main.length,stub=dist(manifold,xy(man));
 if(main>0)pipes.push({points:service.main.points,zone:0,length:main});
 const {ordered,needed,center,xs,ys,mid}=packed?circuitOrder(heads,body):zoneOrder(heads,body,s);
 if(packed)ordered.splice(0,ordered.length,...packed.map(i=>heads[i]));
 // Keep the crew's target when practical. Split only for flow beyond
 // that, and avoid forcing tiny lawns to buy nearly empty circuits.
 const count=ordered.length,totalFlow=ordered.reduce((n,h)=>n+h.flow,0);
 const goal=Math.max(1,Math.min(s.target,Math.floor(count/3),Math.ceil(totalFlow/(s.gpm*.55))));
 // For this branch order, filling to the limit gives the minimum zone
 // count. Then find the smallest peak demand with that many circuits.
 const target=Math.max(goal,needed(s.gpm));
 // Search compact routes up to the physical flow cap in addition to
 // R79's lowest-peak split. A shared trench variant can substantially
 // reduce crew and machine time even if a few more feet of pipe are used.
 const shared=variant===2||variant===3;
 const compact=variant===1||variant===3;
 let low=0,high=s.gpm;
 if(!compact)for(let j=0;j<28;j++){
  const cap=(low+high)/2;
  if(needed(cap)>target)low=cap;
  else high=cap;
 }
 // For a fixed count and peak demand, choose a compact route, favor
 // contiguous sections and avoid duplicate sleeves where possible.
 const plans=Array.from({length:count+1},()=>new Map());
 plans[0].set(0,{zones:0,cost:0});
 for(let from=0;from<count;from++)for(const feed of (shared?[prev]:[direct,prev])){
  const used=new Set();
  let flow=0,cost=0,minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for(let j=from;j<count;j++){
   const h=ordered[j];flow=round(flow+h.flow);
   if(flow>high)break;
   minX=Math.min(minX,h.x);minY=Math.min(minY,h.y);maxX=Math.max(maxX,h.x);maxY=Math.max(maxY,h.y);
   for(let i=h.i;i!==man&&!used.has(i);i=feed[i]){
    used.add(i);
    const paved=cell[i]===2,next=cell[feed[i]]===2;
    cost+=step*(paved||next?2:1)+(paved&&!next?24:0);
   }
   const penalty=(maxX-minX+maxY-minY)*(compact ? .28 : .65)+Math.pow(flow/s.gpm,2)*(compact?15:85)+(j===from?30:0);
   for(const prior of plans[from].values()){
    const z=prior.zones+1;
    if(z>target||count-j-1<target-z)continue;
    const sum=prior.cost+cost+penalty,b=plans[j+1].get(z);
    if(!b||sum<b.cost)
     plans[j+1].set(z,{zones:z,cost:sum,feed,flow,from,prior});
   }
  }
 }
 // Label the part of the yard watered, looking from the street.
 function section(group){
  let x=0,y=0;
  for(const h of group){
   const [a,b]=center(h);x+=a;y+=b;
  }
  x/=group.length;y/=group.length;
  const side=x<mid?'left':'right';
  if(y<Math.min(...ys))return 'Rear'+(Math.abs(x-mid)>12?' '+side:'');
  if(y>Math.max(...ys))return 'Front '+side;
  return (side==='left'?'Left':'Right')+' side';
 }
 const feeds=[];
 let end=count;
 for(let pick=plans[count].get(target);pick?.zones;pick=pick.prior){
  const {zones:id,from,feed,flow}=pick;
  feeds[id]=feed;
  zones.unshift({id,flow,heads:end-from,length:0,name:section(ordered.slice(from,end))});
  for(let i=from;i<end;i++)ordered[i].zone=id;
  end=from;
 }
 let lateral=0,tees=0,elbows=0,terminal=0,sleeve=service.main.sleeve,crossings=service.main.crossings;
 for(const z of zones){
  const prev=feeds[z.id];
  const tips=new Set(ordered.filter(h=>h.zone===z.id).map(h=>h.i)),tree=new Map();
  const used=new Set();
  for(const start of tips)for(let i=start;i!==man&&!used.has(i);i=prev[i]){
   const j=prev[i];
   used.add(i);trenches.add(edgeKey(i,j));
   if(!tree.has(j))tree.set(j,[]);
   tree.get(j).push(i);
   if(cell[i]===2||cell[j]===2){
    sleeve+=step;
    if(cell[j]!==2)crossings++;
   }
  }
  if(stub>1e-7)pipes.push({points:[manifold,xy(man)],zone:z.id,length:stub});
  z.length=round(used.size*step+stub);lateral+=z.length;
  for(const [i,branches] of tree){
   // One incoming supply, one outlet per branch and one outlet at a head.
   tees+=branches.length-1+Number(tips.has(i));
   if(branches.length===1&&i!==man&&!tips.has(i)){
    if(branches[0]-i!==i-prev[i])elbows++;
    continue;
   }
   for(let j of branches){
    const points=[xy(i)];
    while(tree.get(j)?.length===1&&!tips.has(j)){
     const next=tree.get(j)[0];
     if(next-j!==j-prev[j])points.push(xy(j));
     j=next;
    }
    points.push(xy(j));
    pipes.push({points,zone:z.id,length:round(points.slice(1).reduce((d,p,k)=>d+dist(p,points[k]),0))});
   }
  }
  for(const h of tips)if(!tree.has(h))terminal++;
 }
 return {manifold,zones,pipes,main,lateral:round(lateral),tees,elbows,terminal,sleeve,crossings,
  mainTurns:service.main.turns,wire:service.cable.points,wireLength:service.cable.length,
  trenchLength:round(trenches.size*step+service.stubs)};
}
function takeoff(heads,net,s){
 const {main,lateral,zones,tees,terminal,elbows,sleeve,crossings}=net;
 const z=zones.length,items=[];
 const add=(name,qty,unit,note)=>{if(qty>0)items.push({name,qty,unit,note});};
 const order=(name,ft)=>add(name,Math.ceil(round(ft*(1+s.waste/100))),'ft',ft.toFixed(1)+' ft drawn plus '+s.waste+'% allowance. Confirm sizing.');
 add('Supply connection kit',1,'set','Allowance for tie-in and adapters. Confirm the source.');
 add('Isolation valve',1,'ea','Source shutoff allowance.');
 add('Backflow prevention assembly',1,'set','Allowance only. Confirm type, size and testing with the local water authority.');
 order('Mainline pipe',main);
 order('Zone lateral pipe',lateral);
 add('Crossing sleeve',Math.ceil(round(sleeve+crossings*2)),'ft',crossings+' crossing allowance(s) with 1 ft each end. Verify route and permissions.');
 add('Valve manifold',1,'set',z+' outlets. Include adapters, unions and header fittings.');
 add('Zone valve',z,'ea','One electric valve per zone.');
 add('Valve box',z,'ea','One box per valve allowance. Confirm grouping.');
 add('Branch / head tee',tees,'ea','One per additional branch or inline riser.');
 add('90° elbow',elbows+net.mainTurns,'ea',net.mainTurns+' mainline and '+elbows+' lateral turns. Adjust for flexible pipe.');
 add('Terminal riser elbow',terminal,'ea','One per lateral ending at a head.');
 add('Swing joint assembly',heads.length,'ea','One connection kit per spray body.');
 add('Pop-up spray body',heads.length,'ea','One per mapped head.');
 // Break out throw ranges as well as arc. A short side-strip nozzle
 // should not be ordered as a long-range lawn nozzle with the same arc.
 for(const [low,high,label] of [[0,10,'Short'],[10,15,'Medium'],[15,Infinity,'Long']]){
  for(const arc of [90,180,270,360]){
   const hs=heads.filter(h=>h.arc===arc&&h.radius>low&&h.radius<=high);
   if(!hs.length)continue;
   const radii=hs.map(h=>h.radius),lo=Math.min(...radii),hi=Math.max(...radii);
   add(arc+'° spray nozzle · '+label.toLowerCase(),hs.length,'ea','Throw '+(lo===hi?lo:lo+'–'+hi)+' ft. Verify nozzle chart, matched precipitation and pressure.');
  }
 }
 add('Irrigation controller',1,'ea','At least '+z+' stations. Mounted in the garage.');
 add('Rain sensor',1,'ea','Allowance. Check controller compatibility.');
 add('Control cable',Math.ceil(round(net.wireLength*1.1+10)),'ft',net.wireLength.toFixed(1)+' ft garage to valves. '+z+' zones plus common. Includes 10% and 10 ft for connections.');
 add('Waterproof wire connectors',z*2,'ea','Two per valve allowance.');
 return items;
}
// A recipe fixes how a layout was generated as well as which route won.
// A 4-zone route may use a layout seeded for 5. Replaying a winner must
// never regenerate its heads from the newly selected valve count.
function validRecipe(r){
 const integer=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b;
 return r?.v===1&&integer(r.seed,1,20)&&integer(r.intent,1,20)&&integer(r.target,1,20)&&
  integer(r.variant,0,3)&&integer(r.edit,0,5)&&(r.packing===undefined||integer(r.packing,0,1))&&
  (r.edit!==5||(Array.isArray(r.moves)&&r.moves.length>0&&r.moves.length<=20))&&finite(r.seedReach)&&r.seedReach>=80&&r.seedReach<=100&&
  Math.round(r.seedReach*10)/10===r.seedReach;
}
function prepareLot(q,settings){
 const s={...defaults,...settings};
 const r=s.recipe;
 if(r!=null&&(!validRecipe(r)||(r.cap!==undefined&&(!finite(r.cap)||r.cap<=0||r.cap>s.gpm))))
  return {error:'Check the saved route. Run the optimizer again.'};
 for(const [key,[lo,hi]] of Object.entries(bounds)){
  if(!finite(s[key])||s[key]<lo||s[key]>hi)return {error:'Check irrigation settings. Values must be within the stated limits.'};
 }
 if(s.gpm<s.flow/4)return {error:'A quarter-circle spray exceeds the available zone flow. Check nozzle flow and water supply.'};
 if(q?.sodSF===0||q?.settings?.coverage===0)return {error:'No sod in this lot estimate. Check the sod allowance first.'};
 if(!Array.isArray(q?.parts)||!q.parts.length||!q.parts.every(p=>polygon(p?.points))||!polygon(q.boundary)||!polygon(q.drive)||
    !Array.isArray(q.walks)||!Array.isArray(q.sidewalks??[])||!Array.isArray(q.inlets??[])||q.status==='hold')
  return {error:'Check lot boundaries, house fit and driveway before planning irrigation.'};
 if(!Number.isInteger(s.target))return {error:'Choose a whole number of zones.'};
 if(!r&&s.layoutTarget!=null&&(!Number.isInteger(s.layoutTarget)||s.layoutTarget<s.target||s.layoutTarget>20))
  return {error:'Check the circuit allowance for the selected layout.'};
 const layout={...s,target:r?.seed??s.layoutTarget??s.target,reachTarget:r?.seedReach??s.reachTarget};
 if(!['full','front','sides','rear'].includes(s.scope))return {error:'Select an irrigation area.'};
 if(!finite(s.rearFeet)||s.rearFeet<0||s.rearFeet>1000)return {error:'Use a rear depth between 0 and 1,000 ft.'};
 if(!finite(s.reachTarget)||s.reachTarget<80||s.reachTarget>100||Math.round(s.reachTarget*10)/10!==s.reachTarget)
  return {error:'Enter a reach target from 80 to 100%, with up to one decimal.'};
 const body=(q.parts.find(p=>p.kind==='body')||q.parts[0]).points;
 const scopeLabel={full:'Full yard',front:'Front only',sides:'Front + sides',rear:'Front + sides + '+s.rearFeet+' ft rear'}[s.scope];
 const cutY=cutLine(body,s),g=gridFor(q,s,cutY);
 if(!g?.grass.length)return {error:g?.clipped?'No measurable lawn in the selected yard area. Check the depth and house placement.':'No measurable lawn found, or the lot exceeds the draft layout limit.'};
 const {grass}=g;
 const service=connections(q,s,g,body);
 if(service.error)return service;
 const {source,manifold,network}=service;
 const result=layHeads(g,layout,network,manifold,source);
 if(!result)return {error:'Too many heads for a single draft. Check the lot scale, nozzle radius and supply.'};
 let {heads,spares}=result;
 if(!heads.length)return {error:'No suitable spray locations found. Check the source, flow and nozzle settings.'};
 let surfaces,yardArea,beds=g.beds;
 try{
  surfaces=partition(q.boundary,{solid:g.solid,paved:g.paved,beds});
  yardArea=round(surfaces.remaining);
  if(g.clipped){
   // Cutting as a separate region handles corner lots and disjoint lawns.
   // Existing mapped hardscape and buildings retain priority in both areas.
   const {x0,y0,w}=g;
   const excluded=[[[x0,y0],[x0+w,y0],[x0+w,cutY],[x0,cutY]]];
   surfaces=partition(q.boundary,{solid:g.solid,paved:g.paved,excluded,beds});
   beds=beds.map(p=>frontOf(p,cutY)).filter(p=>p.length>=3);
  }
 }
 catch{return {error:'Check the lot outline and mapped surface boundaries.'};}
 const area=round(surfaces.remaining),bedSF=round(surfaces.inside.beds);
 const audit=draft=>closeGaps(g,layout,body,surfaces,draft,sampleReach(g,surfaces,draft.heads));
 let plan=audit(result);
 // On a small lot near the target, test a denser seed pattern once.
 // Keep the exact same lawn, sample grid, flow and clearance constraints.
 // Limit additions and keep the same circuit budget as the first attempt.
 if(!reached(layout,plan)&&plan.dry*1000<=plan.total*(1050-Math.round(layout.reachTarget*10))&&heads.length<=60&&grass.length<=24000){
  const next=layHeads(g,layout,network,manifold,source,true);
  if(next?.heads.length){
   const alternative=audit(next);
   if(alternative.dry<plan.dry&&next.heads.length<=heads.length+3&&
      (reached(layout,alternative)||next.heads.length<=heads.length)&&
      circuitOrder(next.heads,body).needed(s.gpm)<=Math.max(layout.target,circuitOrder(heads,body).needed(s.gpm))){
    plan=alternative;heads=next.heads;spares=next.spares;
   }
  }
 }
 if(!plan.total||area<=0)return {error:'No measurable sod remains after deductions. Check the bed width.'};
 const prior=layout.reachTarget<95?heads.slice():[];
 plan=trimHeads(g,layout,surfaces,heads,plan);
 const trimmed=prior.filter(h=>!heads.includes(h));
 const links=routingTrees(network,heads);
 const omitted=round(area*grass.filter(i=>!finite(network.cost[i])).length/grass.length);
 return {q,s,layout,g,body,service,links,heads,spares,trimmed,plan,surfaces,area,yardArea,bedSF,beds,scopeLabel,cutY,omitted};
}

// Reuse the physical raster, sampled lawn and supply tree across all
// proposals. The base network retains a predecessor for every reachable
// site, including a spare spray used to repair an uncovered corner.
function arcShapes(c){
 if(!c.arcShapes){
  const guard={reachTarget:Math.max(95,c.s.reachTarget)};
  const original=arrangement(c,reached(guard,c.plan)?0:2);
  c.arcShapes=[original,...lowerDemand(c,original)];
 }
 return c.arcShapes;
}
function arrangement(c,edit,r){
 if(edit===5){
  const seed=redesignBase(c);
  const heads=replay(c,seed,r?.moves,{tooClose,nearWall,clearances});
  return heads?auditRefit(c,heads):null;
 }
 if(edit===3||edit===4)return arcShapes(c)[edit-2];
 const {s,g,body,surfaces,spares}=c;
 const heads=c.heads.slice(),guard={...s,reachTarget:Math.max(95,s.reachTarget)};
 let plan=c.plan;
 if(edit===1)plan=trimHeads(g,guard,surfaces,heads,plan,true);
 if(edit===2){
  const repair=()=>closeGaps(g,{...guard,target:20},body,surfaces,{heads,spares},plan,true);
  plan=repair();
  if(!reached(guard,plan)&&c.trimmed.length){
   // A saved lower target may have trimmed the very heads needed to meet
   // the new floor. Restore original heads by greatest reach gain. Every
   // restored spray already passed the same placement and flow checks.
   const pending=c.trimmed.slice();
   while(pending.length&&!reached(guard,plan)){
    let best=0,next;
    for(const [i,h] of pending.entries()){
     const trial=sampleReach(g,surfaces,[...heads,h]);
     if(!next||trial.dry<next.dry){best=i;next=trial;}
    }
    if(next.dry>=plan.dry)break;
    heads.push(pending.splice(best,1)[0]);plan=next;
   }
   if(!reached(guard,plan))plan=repair();
  }
 }
 const wallRisk=heads.filter(h=>nearWall(g,h.x,h.y)).length;
 let pairRisk=0;
 for(let i=0;i<heads.length;i++)for(let j=0;j<i;j++)if(tooClose(heads[i],heads[j]))pairRisk++;
 return {heads,plan,wallRisk,pairRisk,...zoneRange(heads,body,s)};
}
function redesignBase(c){
 const guard={reachTarget:Math.max(95,c.s.reachTarget)};
 return c.refitSeed??=arrangement(c,reached(guard,c.plan)?0:2);
}
function auditRefit(c,heads){
 const plan=sampleReach(c.g,c.surfaces,heads);
 const wallRisk=heads.filter(h=>nearWall(c.g,h.x,h.y)).length;
 const pairRisk=heads.some((h,i)=>heads.some((p,j)=>j<i&&tooClose(h,p)))?1:0;
 return {heads,plan,wallRisk,pairRisk,...zoneRange(heads,c.body,c.s)};
}
function zoneRange(heads,body,s){
 const lower=zoneOrder(heads,body,{...s,target:1}).needed(s.gpm);
 const flow=heads.reduce((sum,h)=>sum+h.flow,0);
 const upper=Math.max(lower,Math.min(Math.floor(heads.length/3),Math.ceil(flow/(s.gpm*.55))));
 return {lower,upper};
}
// Keep the original lawn, nozzles and sample grid. The reserve changes
// how they are split into circuits, never the measured supply or nozzle flow.
function atCap(c,a,cap){
 if(!a||cap===undefined)return a;
 const {heads}=a;
 if(heads.some(h=>h.flow>cap)||round(heads.reduce((n,h)=>n+h.flow,0))>round(cap*20))return null;
 const range=zoneRange(heads,c.body,{...c.s,gpm:cap});
 return range.lower>20?null:{...a,...range,cap};
}
function describeRoute(c,a,recipe,compare){
 const {q,g,body,links,service,area,yardArea,scopeLabel,bedSF,beds,cutY,omitted}=c;
 const {source,manifold,controller}=service;
 const {plan,wallRisk,pairRisk}=a,heads=a.heads.map(h=>({...h})),warnings=[];
 const routing=recipe?{...c.s,gpm:recipe.cap??c.s.gpm,target:recipe.intent,layoutTarget:recipe.seed}:c.s;
 let packed;
 if(recipe?.packing!=null){
  a.orders??=[];
  packed=a.orders[recipe.packing]??=packedOrder(a.heads,body,routing.gpm,recipe.packing,
   {prev:links.prev,direct:links.direct,man:service.man,step:g.step,cell:g.cell}).map(h=>a.heads.indexOf(h));
 }
 const net=zoneRoute(g,links,service,heads,routing,body,recipe?.variant,packed);
 const s=recipe?{...routing,target:net.zones.length,reachTarget:Math.max(95,c.s.reachTarget)}:c.s;
 // Keep sprays and geometry fixed while comparing valve counts. Never
 // mutate the chosen circuit assignments or include alternatives in totals.
 const options=compare?[4,5,6].map(target=>{
  const n=target===s.target?net:zoneRoute(g,links,service,heads.map(h=>({...h})),{...s,target},body);
  return {target,count:n.zones.length,peak:Math.max(...n.zones.map(z=>z.flow)),pipe:round(n.main+n.lateral)};
 }):[];
 // Do not let a half-cell at the top of the first sample row extend
 // the visible red gap beyond the selected area.
 if(g.clipped)for(const box of plan.gaps)if(box[1]<cutY){
  box[3]-=cutY-box[1];box[1]=cutY;
 }
 const unreached=round(area*plan.dry/plan.total),overlap=Math.floor(1000*plan.multi/plan.total)/10;
 const coverage=Math.floor((plan.total-plan.dry)*1000/plan.total)/10;
 const coverageExact=100*(plan.total-plan.dry)/plan.total,overlapExact=100*plan.multi/plan.total;
 if(recipe?.edit===4||recipe?.edit===5)warnings.push('Spray overlap can move when nozzles change. Review spray patterns and coverage near edges.');
 if(wallRisk)warnings.push('Check heads less than '+(wallClearance*12)+' in from the house ('+wallRisk+').');
 if(pairRisk)warnings.push('Check head pairs less than '+pairClearance+' ft apart ('+pairRisk+').');
 if(s.source==null)warnings.push('Assumed supply point. Verify the water connection.');
 if(s.manifold==null||s.controller==null)warnings.push('Check the assumed '+[s.manifold==null&&'valves opposite the garage',s.controller==null&&'controller in the garage'].filter(Boolean).join(' and ')+'.');
 if(service.cable.crossings)warnings.push('Control cable crosses paving. Confirm conduit and any additional sleeve requirements.');
 if(omitted)warnings.push('Isolated lawn sections need a separate route.');
 if(coverage<100)warnings.push((coverage<s.reachTarget?'Below '+s.reachTarget+'% sod reach. ':'')+'About '+Math.max(1,Math.round(unreached))+' sq ft beyond sampled reach. Check narrow sod strips, corners and head-to-head spacing.');
 if(net.zones.length>s.target)warnings.push('Above the '+s.target+'-zone target to keep each circuit within the flow allowance.');
 if(net.zones.length<s.target)warnings.push('Fewer zones than requested for this head count and flow. Review the proposed groupings.');
 if(s.bed)warnings.push('Verify the '+s.bed+' ft front planting strip against actual bed edges.');

 if(net.crossings)warnings.push('Check '+net.crossings+' paved crossing(s), sleeve sizes and permissions.');
 if(!q.sidewalks?.length)warnings.push('No public sidewalk mapped. Verify crossings.');
 if(q.settings?.exclude>0||q.settings?.coverage<100)warnings.push('Verify the irrigated area. The drawing excludes mapped surfaces and planting strips only. Other sod deductions have no mapped location.');
 if(q.status==='review'||q.siteIssues?.length)warnings.push('Check placement and site notes in Lot quantities.');
 warnings.push('Flow is a planning allowance by arc. Check every nozzle at working pressure and verify precipitation rates before setting run times.');
 warnings.push('Verify pressure, usable flow, pipe sizes, utility locations and backflow requirements before ordering.');
 return {source,controller,wire:net.wire,wireLength:net.wireLength,trenchLength:net.trenchLength,
  mainLength:net.main,lateralLength:net.lateral,mainTurns:net.mainTurns,lateralTurns:net.elbows,crossings:net.crossings,
  heads:heads.map(({i,...h})=>h),pipes:net.pipes,manifold:net.manifold,zones:net.zones,
  materials:takeoff(heads,net,s),warnings,area,coverage,wallRisk,pairRisk,omitted,beds,bedSF,overlap,unreached,gaps:plan.gaps,options,
  minZones:Math.min(a.lower,net.zones.length),coverageExact,overlapExact,yardArea,cutY,scopeLabel,scope:s.scope,reachTarget:s.reachTarget,rearFeet:s.rearFeet,target:s.target};
}


// Preserve the exact sampled threshold (not a rounded label), overlap,
// physical service, clearances and each individual zone's flow limit.
function passes(c,a,p){
 const threshold=Math.max(95,c.s.reachTarget);
 return reached({reachTarget:threshold},a.plan)&&a.plan.multi>=c.plan.multi&&a.plan.total===c.plan.total&&
  !p.wallRisk&&!p.pairRisk&&!p.omitted&&p.zones.length>0&&p.zones.length<=20&&
  p.zones.every(z=>z.flow>0&&z.flow<=(a.cap??c.s.gpm)&&z.heads>0)&&
  p.heads.every(h=>p.zones[h.zone-1]?.id===h.zone);
}
export function planIrrigation(q,settings={},compare=false){
 const c=prepareLot(q,settings);
 if(c.error)return c;
 const r=c.s.recipe,a=atCap(c,arrangement(c,r?.edit||0,r),r?.cap);
 if(!a)return {error:'The saved flow reserve no longer fits these heads. Run the optimizer again.'};
 const plan=describeRoute(c,a,r,compare);
 if(r&&(!passes(c,a,plan)||plan.target!==r.target))
  return {error:'This route no longer meets the saved constraints. Run the optimizer again.'};
 return plan;
}

// Each result is a physical design only. Selection requires the actual
// community order, current pack terms, tax, labor and machine rates.
export function candidatePlans(q,settings={}){
 const supply=settings.gpm??defaults.gpm;
 const caps=settings.zoneCaps===undefined?[settings.zoneCap===undefined?supply:settings.zoneCap]:settings.zoneCaps;
 if(!Array.isArray(caps)||!caps.length||caps.some(cap=>!finite(cap)||cap<=0||cap>supply))return [];
 // The site, spray geometry and base routes are common to every reserve.
 // Track each search's allowance separately so a crowded, higher-flow
 // scenario cannot use up another scenario's lower-flow alternatives.
 const runs=[...new Set(caps)].sort((a,b)=>b-a).map(limit=>({limit,seen:new Set(),budget:20}));
 const c=prepareLot(q,settings);
 if(c.error||c.omitted)return [];
 const {s,layout}=c;
 const out=[],seen=new Set();
 const threshold=Math.max(95,s.reachTarget);
 function propose(a,edit,intent,variant,group=runs,extra={}){
  if(!a||intent<1||intent>20||group.every(r=>r.seen.size>=r.budget))return;
  const recipe={v:1,seed:layout.target,seedReach:layout.reachTarget,edit,intent,variant,...(edit===5?saved:{}),...extra};
  const changes=changesFrom(original,bySeed(c,a.heads,recipe));
  if(changes){
   recipe.refit=changes;
   if(edit===4||s.recipe?.shiftedOverlap)recipe.shiftedOverlap=true;
  }else delete recipe.shiftedOverlap;
  if(a.cap!==undefined)recipe.cap=a.cap;
  const plan=describeRoute(c,a,recipe,false);
  if(!passes(c,a,plan))return;
  const peak=Math.max(...plan.zones.map(z=>z.flow));
  const fits=group.filter(r=>r.seen.size<r.budget&&peak<=r.limit);
  if(!fits.length)return;
  recipe.target=plan.target;
  const id=JSON.stringify([edit,recipe.moves,plan.heads.map(h=>h.zone),plan.pipes.map(p=>p.points)]);
  for(const r of fits)r.seen.add(id);
  if(seen.has(id))return;
  seen.add(id);
  out.push({plan,recipe});
 }
 const first=s.recipe?.edit||0;
 const a=arrangement(c,first,s.recipe);
 const saved=first===5?{moves:s.recipe.moves}:{};
 if(!a||a.wallRisk||a.pairRisk)return [];
 const original=bySeed(c,a.heads,s.recipe);
 const eligible=reached({reachTarget:threshold},a.plan);
 const shapes=[];
 if(eligible){
  propose(atCap(c,a,s.recipe?.cap),first,s.recipe?.intent??s.target,s.recipe?.variant||0,runs,s.recipe?.packing==null?{}:{packing:s.recipe.packing});
  shapes.push([a,first]);
  if(!first){
   const reduced=arrangement(c,1);
   if(reduced.heads.length<a.heads.length)shapes.push([reduced,1]);
  }
 }else if(!first){
  const fixed=arrangement(c,2);
  if(reached({reachTarget:threshold},fixed.plan))shapes.push([fixed,2]);
 }
 function search(list,group){
  for(const variant of [0,3,2,1])for(const [shape,edit] of list){
   const n=shape.lower;
   // In standard five-plus-zone plans the legacy clockwise break can
   // require an extra valve. Try the flow-limited ordering as well.
   if(n>=5)propose(shape,edit,1,variant,group);
   for(const goal of new Set([n,n+1,n+2,4,5,6,s.target]))
    if(goal>=n&&goal<=shape.upper)propose(shape,edit,goal,variant,group);
  }
 }
 // A different cap can also change a compact route's cost. Keep all
 // passing original options, then add distinct splits at the lower cap.
 search(shapes,runs);
 for(const r of runs)if(r.limit<s.gpm){
  r.budget=r.seen.size+20;
  search(shapes.map(([shape,edit])=>[atCap(c,shape,r.limit),edit]).filter(([a])=>a),[r]);
 }
 // Spend a separate, small search budget on lower-demand options at the
 // selected reserve. Legacy choices stay available and replay unchanged.
 if(settings.valueSearch===true&&shapes.length&&first<3){
  const cap=settings.valueCap??runs.at(-1).limit;
  const group=runs.find(r=>r.limit===cap);
  if(group){
   const alternatives=arcShapes(c);
   group.budget=group.seen.size+12;
   for(const edit of [3,4]){
    if(alternatives[edit-2]===alternatives[edit-3])continue;
    const target=atCap(c,alternatives[edit-2],cap);
    if(!target)continue;
    const n=target.lower;
    for(const variant of [0,3,1]){
     propose(target,edit,n>=5?1:n,variant,[group]);
     if(n<target.upper)propose(target,edit,n+1,variant,[group]);
    }
   }
  }
 }
 // Add physically independent designs for the active community minimum.
 // The full fine-grid check and per-valve audit also run on saved recipes.
 if(settings.valueSearch===true&&shapes.length){
  const cap=settings.valueCap??runs.at(-1).limit,group=runs.find(r=>r.limit===cap);
  if(group){
   group.budget=group.seen.size+32;
   function routed(shape,edit,extra={}){
    const target=atCap(c,shape,cap);
    if(!target)return;
    for(const [packing,variant] of [[0,3],[1,1],[0,0]])
     propose(target,edit,1,variant,[group],{...extra,packing});
    if(edit===5)for(const variant of [3,1,0])propose(target,edit,1,variant,[group],extra);
   }
   for(const [shape,edit] of shapes)routed(shape,edit);
   if(first<3){
    const other=arcShapes(c);
    for(const edit of [3,4])if(other[edit-2]!==other[edit-3])routed(other[edit-2],edit);
   }
   const base=redesignBase(c),guard={reachTarget:threshold};
   if(base.heads.length<=50&&base.plan.total<=100000&&c.spares.length<=4500&&
      reached(guard,base.plan)&&!base.wallRisk&&!base.pairRisk){
    const metrics=sampleReach(c.g,c.surfaces,base.heads,true);
    for(const {heads,...extra} of refits(c,base,metrics,allowedDry(guard,metrics),tooClose,cap,settings.goalZones??4)){
     const shape=auditRefit(c,heads);
     if(shape.plan.multi>=base.plan.multi&&shape.plan.multi>=a.plan.multi)routed(shape,5,extra);
    }
    const best=Math.min(...out.filter(t=>t.plan.zones.every(z=>z.flow<=cap)).map(t=>t.plan.zones.length));
    const demand=base.heads.reduce((n,h)=>n+h.flow,0),target=(best-1)*cap;
    if(best>=Math.max(2,settings.goalZones??4)&&best<=20&&demand-target<=2*s.flow+1e-6){
     const trial=tune(c,base,sampleReach(c.g,c.surfaces,base.heads,true),allowedDry(guard,metrics),
      target,{tooClose,nearWall,clearances});
     if(trial){
      const {heads,...extra}=trial,shape=auditRefit(c,heads);
      if(shape.plan.multi>=base.plan.multi&&shape.plan.multi>=a.plan.multi)routed(shape,5,extra);
     }
    }
   }
  }
 }
 return out;
}
