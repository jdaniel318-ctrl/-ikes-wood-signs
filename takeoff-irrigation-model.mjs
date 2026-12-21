import {partition} from './takeoff-mylot-areas.mjs?v=r65';
// Preliminary takeoff in the same street-facing feet as the active estimate.
// The raster bounds the work on tablets. It represents mapped lawn, not soil,
// uniform precipitation, pressure loss, property rights or installation depth.
export const defaults={radius:21,gpm:10,flow:3,waste:10,bed:3,target:5};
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

// Square-ended planting strips, in the same local feet as the house. The
// normal inputs are rectangles. Split a concave outline by edge to retain
// its recesses. Adjacent house parts can overlap, so count their union once.
function strips(p,width){
 const turn=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 function offset(points){
  const corners=points.flatMap(([x,y])=>[[x+width,y+width],[x-width,y+width],[x-width,y-width],[x+width,y-width]]);
  corners.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const half=ps=>{
   const line=[];
   for(const a of ps){
    while(line.length>1&&turn(line.at(-2),line.at(-1),a)<=0)line.pop();
    line.push(a);
   }
   return line.slice(0,-1);
  };
  return half(corners).concat(half(corners.reverse()));
 }
 const n=p.length;
 // A rotated plan is transformed back into house coordinates. Its nominally
 // vertical sides can differ by ~1e-13 ft. Sorting them by X and applying
 // an epsilon to the hull turns used to bevel entire 6 ft corners. Use the
 // enclosing bounds only for true axis-aligned box parts, and never shave
 // a shallow positive turn from a general polygon.
 if(n===4){
  const xs=p.map(pt=>pt[0]),ys=p.map(pt=>pt[1]);
  const x=Math.min(...xs),X=Math.max(...xs),y=Math.min(...ys),Y=Math.max(...ys);
  const corners=[[x,y],[X,y],[X,Y],[x,Y]];
  if(X-x>1e-7&&Y-y>1e-7&&corners.every(([a,b])=>p.some(([i,j])=>Math.abs(i-a)<1e-8&&Math.abs(j-b)<1e-8)))
   return [[[x-width,y-width],[X+width,y-width],[X+width,Y+width],[x-width,Y+width]]];
 }
 const signs=p.map((a,i)=>turn(a,p[(i+1)%n],p[(i+2)%n]));
 return signs.some(x=>x>1e-7)&&signs.some(x=>x< -1e-7)?edges(p).map(offset):[offset(p)];
}
function gridFor(q,s){
 const lot=q.boundary,solid=[...q.parts.map(p=>p.points),...(q.inlets||[]).map(p=>p?.poly)];
 const paved=[q.drive,...q.walks,...(q.sidewalks||[])],polys=[lot,...solid,...paved];
 if(!polys.every(polygon)||polys.reduce((s,p)=>s+p.length,0)>2000)return null;
 const walls=[lot,...solid].flatMap(edges),hard=paved.flatMap(edges),all=walls.concat(hard);
 const beds=s.bed?q.parts.flatMap(p=>strips(p.points,s.bed)):[];
 const bedEdges=beds.flatMap(edges),barriers=all.concat(bedEdges);
 const xs=lot.map(p=>p[0]),ys=lot.map(p=>p[1]),x0=Math.min(...xs),y0=Math.min(...ys);
 const w=Math.max(...xs)-x0,h=Math.max(...ys)-y0;
 if(!(w>1&&h>1&&w<=800&&h<=800&&w*h<=150000))return null;
 const step=Math.max(.75,Math.sqrt(w*h/44000)),cols=Math.ceil(w/step)+2,rows=Math.ceil(h/step)+2,N=rows*cols;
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
 return {w,h,x0,y0,polys:polys.concat(beds),step,cols,N,xy,index,cell,grass,near,classify,walls,all,beds,barriers,solid,paved};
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
function layHeads(g,s,network,man,source){
 const {xy,index,cell,grass,polys,step,cols,N}=g;
 const tries=new Map(),heads=[],picks=[],wet=new Uint16Array(N);
 const minThrow=Math.max(2,Math.min(s.radius*.45,4));
 function seed(i,a=0,edge=false){
  if(cell[i]!==1||!finite(network.cost[i])||dist(xy(i),xy(man))<2.5||dist(xy(i),source)<2.5)return;
  if(!tries.has(i))tries.set(i,{i,a,edge});
 }
 // Use the perimeter to propose positions, without committing a head to
 // every edge, building corner and turn of the driveway.
 for(const p of polys)for(const [a,b] of edges(p)){
  const length=dist(a,b);
  if(length<.01)continue;
  const dx=(b[0]-a[0])/length,dy=(b[1]-a[1])/length,n=Math.min(500,Math.max(1,Math.ceil(length/Math.max(2.5,2*step))));
  for(let j=0;j<=n;j++)for(const side of [-1,1]){
   const t=j===0?step*.6:j===n?length-step*.6:j*length/n;
   const i=index(a[0]+dx*t-side*dy*step*.7,a[1]+dy*t+side*dx*step*.7);
   seed(i,Math.atan2(dy,dx)/rad,true);
  }
 }
 const stride=Math.max(2,Math.round(Math.min(4,s.radius/3)/step));
 for(const i of grass){
  const x=i%cols,y=Math.floor(i/cols);
  const border=cell[i+cols]!==1||cell[i-cols]!==1||cell[i-1]!==1||cell[i+1]!==1;
  if(border?(x+y)%stride===0:x%stride===0&&y%stride===0)seed(i,0,border);
 }
 if(tries.size>4000||grass.length*step*step/(s.radius*s.radius)>520)return null;
 const candidates=[];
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
   const samples=[],r=head.radius,above=Math.ceil(r/step),r2=(r/step)**2;
   for(let v=-above;v<=above;v++)for(let u=-above;u<=above;u++){
    if(u*u+v*v>r2)continue;
    if(head.arc!==360&&(u||v)&&((Math.atan2(v,u)/rad-head.angle+720+1e-8)%360)>head.arc+1e-6)continue;
    const j=i+v*cols+u;
    if(cell[j]===1)samples.push(j);
   }
   samplesHeld+=samples.length;
   if(samplesHeld>6000000)return null;
   if(samples.length)candidates.push({head,samples:Uint32Array.from(samples),edge});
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
  for(const j of c.samples){
   if(!wet[j])dry++;
   else if(wet[j]===1)single++;
  }
  if(dry*step*step<Math.min(16,s.radius*s.radius*.06)||dry<c.samples.length*.115)return 0;
  return Math.ceil((dry+single*.13)*(c.edge?1.18:1)/(1+c.head.arc/480));
 }
 for(let i=candidates.length-1;i>=0;i--)enqueue(candidates[i],score(candidates[i]));
 while(top>0){
  const c=pool[top]?.pop();
  if(!c){top--;continue;}
  const h=c.head;
  if(heads.some(p=>Math.hypot(p.x-h.x,p.y-h.y)<Math.min(p.radius,h.radius)*.72))continue;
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
   for(const j of c.samples)score+=!wet[j]?1:wet[j]===1 ? .065 : 0;
   return score;
  }
  let winner=original,high=benefit(original)+3/(step*step);
  for(const c of candidates){
   const test=c.head;
   if(test.flow>h.flow||(h.x-test.x)**2+(h.y-test.y)**2>(h.radius*.75)**2)continue;
   if(heads.some(p=>h!==p&&(p.x-test.x)**2+(p.y-test.y)**2<(Math.min(p.radius,test.radius)*.68)**2))continue;
   const gain=benefit(c);
   if(gain>high){winner=c;high=gain;}
  }
  for(const j of winner.samples)wet[j]++;
  picks[k]=winner;heads[k]=winner.head;
 }
 return heads;
}

// Audit reach on a finer grid offset from the candidate locations. Testing
// only the head placement grid counts entire cells along radial edges as
// wet. Scan the actual lawn polygons instead, once per centered sample row.
function sampleReach(g,surfaces,heads){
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
 for(const {x,y,radius:r,angle,arc} of heads){
  const i0=col(x-r),i1=Math.min(W,col(x+r)+1),j1=Math.min(H,row(y+r)+1);
  const ux=Math.cos(angle*rad),uy=Math.sin(angle*rad),vx=Math.cos((angle+arc)*rad),vy=Math.sin((angle+arc)*rad);
  for(let j=row(y-r);j<j1;j++)for(let i=i0;i<i1;i++){
   const a=g.x0+(i+.5)*dx-x,b=g.y0+(j+.5)*dx-y;
   if(a*a+b*b>r*r)continue;
   const start=ux*b-uy*a>=-1e-9,end=vx*b-vy*a<=1e-9;
   if(arc===360||(arc<=180?start&&end:start||end))hits[j*W+i]++;
  }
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
 return {total,dry,multi,gaps};
}

// Compute both direct feeds and a shared trench tree once. A trench can
// carry several laterals. Count a run once per valve circuit.
function routingTrees(network,heads){
 const {prev}=network;
 const direct=prev.slice();
 network.consolidate(heads);
 return {prev,direct};
}
function zoneRoute(g,links,source,man,heads,s,body){
 const {xy,cell,step}=g,{prev,direct}=links,ordered=heads.slice();
 const zones=[],pipes=[];
 const manifold=xy(man),main=dist(source,manifold);
 if(main>0)pipes.push({points:[source,manifold],zone:0,length:main});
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
 // Keep the crew's target when practical. Split only for flow beyond
 // that, and avoid forcing tiny lawns to buy nearly empty circuits.
 const count=ordered.length,totalFlow=ordered.reduce((n,h)=>n+h.flow,0);
 const goal=Math.max(1,Math.min(s.target,Math.floor(count/3),Math.ceil(totalFlow/(s.gpm*.55))));
 // For this branch order, filling to the limit gives the minimum zone
 // count. Then find the smallest peak demand with that many circuits.
 function needed(limit){
  let n=1,load=0;
  for(const h of ordered){
   if(h.flow>limit)return Infinity;
   if(round(load+h.flow)>limit){n++;load=0;}
   load=round(load+h.flow);
  }
  return n;
 }
 const target=Math.max(goal,needed(s.gpm));
 let low=0,high=s.gpm;
 for(let j=0;j<28;j++){
  const cap=(low+high)/2;
  if(needed(cap)>target)low=cap;
  else high=cap;
 }
 // For a fixed count and peak demand, choose a compact route, favor
 // contiguous sections and avoid duplicate sleeves where possible.
 const plans=Array.from({length:count+1},()=>new Map());
 plans[0].set(0,{zones:0,cost:0});
 for(let from=0;from<count;from++)for(const feed of [direct,prev]){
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
   const penalty=(maxX-minX+maxY-minY)*.65+Math.pow(flow/s.gpm,2)*85+(j===from?30:0);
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
 let lateral=0,tees=0,elbows=0,terminal=0,sleeve=0,crossings=0;
 for(const z of zones){
  const prev=feeds[z.id];
  const tips=new Set(ordered.filter(h=>h.zone===z.id).map(h=>h.i)),tree=new Map();
  const used=new Set();
  for(const start of tips)for(let i=start;i!==man&&!used.has(i);i=prev[i]){
   const j=prev[i];
   used.add(i);
   if(!tree.has(j))tree.set(j,[]);
   tree.get(j).push(i);
   if(cell[i]===2||cell[j]===2){
    sleeve+=step;
    if(cell[j]!==2)crossings++;
   }
  }
  z.length=round(used.size*step);lateral+=z.length;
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
 return {manifold,zones,pipes,main,lateral,tees,elbows,terminal,sleeve,crossings};
}
function takeoff(heads,net,s){
 const {main,lateral,zones,tees,terminal,elbows,sleeve,crossings}=net;
 const z=zones.length,items=[];
 const add=(name,qty,unit,note)=>{if(qty>0)items.push({name,qty,unit,note});};
 const order=(name,ft)=>add(name,Math.ceil(ft*(1+s.waste/100)),'ft',ft.toFixed(1)+' ft drawn plus '+s.waste+'% allowance. Confirm sizing.');
 add('Supply connection kit',1,'set','Allowance for tie-in and adapters. Confirm the source.');
 add('Isolation valve',1,'ea','Source shutoff allowance.');
 add('Backflow prevention assembly',1,'set','Allowance only. Confirm type, size and testing with the local water authority.');
 order('Mainline pipe',main);
 order('Zone lateral pipe',lateral);
 add('Crossing sleeve',Math.ceil(sleeve+crossings*2),'ft',crossings+' crossing allowance(s) with 1 ft each end. Verify route and permissions.');
 add('Valve manifold',1,'set',z+' outlets. Include adapters, unions and header fittings.');
 add('Zone valve',z,'ea','One electric valve per zone.');
 add('Valve box',z,'ea','One box per valve allowance. Confirm grouping.');
 add('Branch / head tee',tees,'ea','One per additional branch or inline riser.');
 add('90° elbow',elbows,'ea','Drawn lateral turns. Adjust for flexible pipe.');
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
 add('Irrigation controller',1,'ea','At least '+z+' stations. Controller assumed at source.');
 add('Rain sensor',1,'ea','Allowance. Check controller compatibility.');
 add('Control cable',Math.ceil(main*1.1+10),'ft',z+' zones plus common. Includes 10% and 10 ft for connections.');
 add('Waterproof wire connectors',z*2,'ea','Two per valve allowance.');
 return items;
}
export function planIrrigation(q,settings={},compare=false){
 const s={...defaults,...settings},warnings=[];
 for(const [key,[lo,hi]] of Object.entries(bounds)){
  if(!finite(s[key])||s[key]<lo||s[key]>hi)return {error:'Check irrigation settings. Values must be within the stated limits.'};
 }
 if(s.gpm<s.flow/4)return {error:'A quarter-circle spray exceeds the available zone flow. Check nozzle flow and water supply.'};
 if(q?.sodSF===0||q?.settings?.coverage===0)return {error:'No sod in this lot estimate. Check the sod allowance first.'};
 if(!Array.isArray(q?.parts)||!q.parts.length||!q.parts.every(p=>polygon(p?.points))||!polygon(q.boundary)||!polygon(q.drive)||
    !Array.isArray(q.walks)||!Array.isArray(q.sidewalks??[])||!Array.isArray(q.inlets??[])||q.status==='hold')
  return {error:'Check lot boundaries, house fit and driveway before planning irrigation.'};
 if(!Number.isInteger(s.target))return {error:'Choose a whole number of zones.'};
 const g=gridFor(q,s);
 if(!g?.grass.length)return {error:'No measurable lawn found, or the lot exceeds the draft layout limit.'};
 const {xy,near,classify,all,grass}=g;
 const body=(q.parts.find(p=>p.kind==='body')||q.parts[0]).points;
 const xs=body.map(p=>p[0]),ys=body.map(p=>p[1]);
 const target=[q.garage==='Right'?Math.max(...xs)+2:Math.min(...xs)-2,Math.max(...ys)-6];
 const source=s.source==null?xy(near(target)):s.source;
 if(!point(source)||![1,3].includes(classify(...source)))return {error:'Place the water source inside the property, off structures and paving.'};
 let man=-1,score=Infinity;
 for(const i of grass){
  const p=xy(i),d=dist(source,p);
  const rank=Math.abs(d-4)+Math.abs(p[0]-source[0])*.3;
  if(d<.25||rank>=score||crosses(source,p,all))continue;
  score=rank;man=i;
 }
 if(man<0)return {error:'No space for a valve manifold beside this source. Try a different supply point.'};
 const network=paths(g,man);
 const heads=layHeads(g,s,network,man,source);
 if(!heads)return {error:'Too many heads for a single draft. Check the lot scale, nozzle radius and supply.'};
 if(!heads.length)return {error:'No suitable spray locations found. Check the source, flow and nozzle settings.'};
 let surfaces;
 try{surfaces=partition(q.boundary,{solid:g.solid,paved:g.paved,beds:g.beds});}
 catch{return {error:'Check the lot outline and mapped surface boundaries.'};}
 const area=round(surfaces.remaining),bedSF=round(surfaces.inside.beds);
 const plan=sampleReach(g,surfaces,heads);
 if(!plan.total||area<=0)return {error:'No measurable sod remains after deductions. Check the bed width.'};
 const links=routingTrees(network,heads);
 const net=zoneRoute(g,links,source,man,heads,s,body);
 // Keep sprays and geometry fixed while comparing valve counts. Never
 // mutate the chosen circuit assignments or include alternatives in totals.
 const options=compare?[5,6].map(target=>{
  const n=target===s.target?net:zoneRoute(g,links,source,man,heads.map(h=>({...h})),{...s,target},body);
  return {target,count:n.zones.length,peak:Math.max(...n.zones.map(z=>z.flow)),pipe:round(n.main+n.lateral)};
 }):[];
 const unreached=round(area*plan.dry/plan.total),overlap=Math.floor(1000*plan.multi/plan.total)/10;
 const coverage=Math.floor((plan.total-plan.dry)*1000/plan.total)/10;
 const omitted=round(area*grass.filter(i=>!finite(network.cost[i])).length/grass.length);
 if(s.source==null)warnings.push('Assumed supply point. Verify the water connection and valve location.');
 if(omitted)warnings.push('Isolated lawn sections need a separate route.');
 if(coverage<100)warnings.push('About '+Math.max(1,Math.round(unreached))+' sq ft beyond sampled reach. Check narrow sod strips, corners and head-to-head spacing.');
 if(net.zones.length>s.target)warnings.push('Above the '+s.target+'-zone target to keep each circuit within the flow allowance.');
 if(net.zones.length<s.target)warnings.push('Fewer zones than requested for this head count and flow. Review the proposed groupings.');
 if(s.bed)warnings.push('Verify the '+s.bed+' ft foundation planting strip against actual bed edges.');

 if(net.crossings)warnings.push('Check '+net.crossings+' paved crossing(s), sleeve sizes and permissions.');
 if(!q.sidewalks?.length)warnings.push('No public sidewalk mapped. Verify crossings.');
 if(q.settings?.exclude>0||q.settings?.coverage<100)warnings.push('Verify the irrigated area. The drawing excludes mapped surfaces and planting strips only. Other sod deductions have no mapped location.');
 if(q.status==='review'||q.siteIssues?.length)warnings.push('Check placement and site notes in Lot quantities.');
 warnings.push('Flow is a planning allowance by arc. Check every nozzle at working pressure and verify precipitation rates before setting run times.');
 warnings.push('Verify pressure, usable flow, pipe sizes, utility locations and backflow requirements before ordering.');
 return {source,heads:heads.map(({i,...h})=>h),pipes:net.pipes,manifold:net.manifold,zones:net.zones,
  materials:takeoff(heads,net,s),warnings,area,coverage,omitted,beds:g.beds,bedSF,overlap,unreached,gaps:plan.gaps,options};
}
