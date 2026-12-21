// Preliminary takeoff in the same street-facing feet as the active estimate.
// The raster bounds the work on tablets. It represents mapped lawn, not soil,
// uniform precipitation, pressure loss, property rights or installation depth.
export const defaults={radius:12,gpm:10,flow:3,waste:10};
export const bounds={radius:[4,30],gpm:[1,100],flow:[.1,20],waste:[0,50]};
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
function gridFor(q){
 const lot=q.boundary,solid=[...q.parts.map(p=>p.points),...(q.inlets||[]).map(p=>p?.poly)];
 const paved=[q.drive,...q.walks,...(q.sidewalks||[])],polys=[lot,...solid,...paved];
 if(!polys.every(polygon)||polys.reduce((s,p)=>s+p.length,0)>2000)return null;
 const walls=[lot,...solid].flatMap(edges),hard=paved.flatMap(edges),all=walls.concat(hard);
 const xs=lot.map(p=>p[0]),ys=lot.map(p=>p[1]),x0=Math.min(...xs),y0=Math.min(...ys);
 const w=Math.max(...xs)-x0,h=Math.max(...ys)-y0;
 if(!(w>1&&h>1&&w<=800&&h<=800&&w*h<=150000))return null;
 const step=Math.max(.75,Math.sqrt(w*h/44000)),cols=Math.ceil(w/step)+2,rows=Math.ceil(h/step)+2,N=rows*cols;
 const points=Array.from({length:N},(_,i)=>[x0+(i%cols-.5)*step,y0+(Math.floor(i/cols)-.5)*step]);
 const xy=i=>points[i];
 const index=(x,y)=>x<x0||x>=x0+w||y<y0||y>=y0+h?-1:(1+Math.floor((y-y0)/step))*cols+1+Math.floor((x-x0)/step);
 // 0 outside/structure, 1 lawn, 2 hardscape. Heads may only occupy 1.
 const cell=new Uint8Array(N),grass=[];
 function classify(x,y){
  if(!inside(x,y,lot)||solid.some(p=>inside(x,y,p))||walls.some(e=>on(x,y,e)))return 0;
  return paved.some(p=>inside(x,y,p))||hard.some(e=>on(x,y,e))?2:1;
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
   if(d<max){best=i;max=d;}
  }
  return best;
 };
 return {w,h,x0,y0,polys,step,cols,N,xy,index,cell,grass,near,classify,walls,all};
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

// Test rays every 15 degrees. Fit an inward spray sector and shorten its
// throw at obstructions. Sampled limits need verification on narrow strips.
function layHeads(g,s,network,man,source){
 const {xy,index,cell,grass,polys,step,cols,N}=g;
 const tries=new Map(),heads=[],wet=new Uint8Array(N);
 const minThrow=Math.max(2,Math.min(s.radius*.45,4)),jump=step*.5;
 const seed=(i,a=0,edge=false)=>{
  if(cell[i]!==1||!finite(network.cost[i])||i===man||dist(xy(i),source)<.85)return;
  if(!tries.has(i))tries.set(i,{i,a,edge});
 };
 // Evenly spaced targets just inside each perimeter. Generate on both
 // normals so polygon winding and overlapping house parts do not matter.
 for(const p of polys)for(const [a,b] of edges(p)){
  const length=dist(a,b);
  if(length<.01)continue;
  const dx=(b[0]-a[0])/length,dy=(b[1]-a[1])/length,n=Math.min(500,Math.max(1,Math.ceil(length/s.radius)));
  for(let j=0;j<=n;j++)for(const side of [-1,1]){
   const t=j===0?step*.6:j===n?length-step*.6:j*length/n;
   const i=index(a[0]+dx*t-side*dy*step*.7,a[1]+dy*t+side*dx*step*.7);
   seed(i,Math.atan2(dy,dx)/rad,true);
  }
 }
 const stride=Math.max(2,Math.round(s.radius/(3*step)));
 for(const i of grass){
  const x=i%cols,y=Math.floor(i/cols);
  const border=cell[i+cols]!==1||cell[i-cols]!==1||cell[i-1]!==1||cell[i+1]!==1;
  if(border?(x+y)%stride===0:x%stride===0&&y%stride===0)seed(i);
 }
 if(tries.size>4000||grass.length*step*step/(s.radius*s.radius)>520)return null;
 const candidates=[];
 for(const {i,a,edge} of tries.values()){
  const [x,y]=xy(i),rays=[];
  for(let k=0;k<24;k++){
   const t=(a+15*k)*rad,dx=Math.cos(t),dy=Math.sin(t);
   let d=0;
   while(d<s.radius){
    const n=Math.min(s.radius,d+jump);
    if(cell[index(x+n*dx,y+n*dy)]!==1)break;
    d=n;
   }
   rays.push(d);
  }
  let best=0,head;
  for(let j=0;j<24;j++){
   let reach=s.radius;
   for(let k=0;k<=24;k++){
    reach=Math.min(reach,rays[(j+k)%24]);
    if(reach<minThrow)break;
    if(!k||k%6)continue;
    const flow=round(k*s.flow/24),radius=Math.floor(reach*4)/4;
    if(flow>s.gpm)continue;
    const score=radius*radius*k;
    if(score>best){
     best=score;head={x,y,i,radius,angle:(a+j*15+360)%360,arc:k*15,flow};
    }
   }
  }
  if(!head)continue;
  const samples=[],r=head.radius,above=Math.ceil(r/step);
  let spill=0;
  const kx=i%cols,ky=Math.floor(i/cols);
  for(let v=-above;v<=above;v++)for(let u=-above;u<=above;u++){
   if((u*u+v*v)*step*step>r*r)continue;
   if(head.arc!==360&&(u||v)&&((Math.atan2(v,u)/rad-head.angle+720)%360)>head.arc+1e-6)continue;
   const j=i+v*cols+u;
   if(kx+u<0||kx+u>=cols||ky+v<0||j>=N||cell[j]!==1){spill++;continue;}
   samples.push(j);
  }
  if(samples.length&&spill<=Math.max(1,samples.length*.035))candidates.push({head,samples,edge,spill});
 }
 let spill=0;
 function take(c){
  heads.push(c.head);spill+=c.spill;
  for(const j of c.samples)wet[j]=1;
 }
 function close(h,fraction){
  return heads.some(p=>Math.hypot(p.x-h.x,p.y-h.y)<Math.min(p.radius,h.radius)*fraction);
 }
 // First lay out regular runs. Then fill interior and irregular strips by
 // greatest remaining sampled lawn area. Do not chase tiny isolated gaps.
 for(const c of candidates){
  if(!c.edge||close(c.head,.67))continue;
  if(c.samples.filter(j=>!wet[j]).length>=c.samples.length*.33)take(c);
  if(heads.length>340)return null;
 }
 // Bucket by remaining cells. Each candidate's score can only drop.
 const pool=[];
 let top=0;
 function enqueue(c,n){
  (pool[n]??=[]).push(c);top=Math.max(top,n);
 }
 // Reverse insertion preserves source drawing order when scores tie.
 for(let i=candidates.length-1;i>=0;i--)enqueue(candidates[i],candidates[i].samples.length);
 while(top*step*step>=4){
  const c=pool[top]?.pop();
  if(!c){top--;continue;}
  if(close(c.head,.5))continue;
  let left=0;
  for(const j of c.samples)left+=1-wet[j];
  if(left<Math.max(4,c.samples.length*.13))continue;
  if(left<top){enqueue(c,left);continue;}
  take(c);
  if(heads.length>340)return null;
 }
 return {heads,coverage:100*grass.reduce((sum,i)=>sum+wet[i],0)/grass.length,spill};
}

// Visit one branch at a time for geographically related zones. A shared trench
// can hold separate zone pipes. Count each edge once per zone, not per head.
function route(g,network,source,man,heads,s){
 const {xy,cell,step}=g,{prev}=network;
 const direct=prev.slice();
 network.consolidate(heads);
 const seen=new Set(),children=new Map(),ordered=[];
 for(const head of heads)for(let i=head.i;i!==man&&!seen.has(i);i=prev[i]){
  seen.add(i);
  if(!children.has(prev[i]))children.set(prev[i],[]);
  children.get(prev[i]).push(i);
 }
 const byCell=new Map(heads.map(h=>[h.i,h])),stack=[man];
 while(stack.length){
  const i=stack.pop();
  if(byCell.has(i))ordered.push(byCell.get(i));
  if(children.has(i))stack.push(...children.get(i));
 }
 const zones=[],pipes=[];
 const manifold=xy(man),main=dist(source,manifold);
 if(main>0)pipes.push({points:[source,manifold],zone:0,length:main});
 // Cut contiguous branches into flow-limited zones. Compare direct feeds
 // against shared branches. Penalize duplicate sleeves and long detours,
 // and preserve the fewest zones where the same traversal permits it.
 const count=ordered.length,best=new Array(count+1);
 best[0]={zones:0,cost:0};
 for(let from=0;from<count;from++)for(const feed of [direct,prev]){
  const used=new Set();
  let flow=0,cost=0;
  for(let j=from;j<count;j++){
   flow=round(flow+ordered[j].flow);
   if(flow>s.gpm)break;
   for(let i=ordered[j].i;i!==man&&!used.has(i);i=feed[i]){
    used.add(i);
    const paved=cell[i]===2,next=cell[feed[i]]===2;
    cost+=step*(paved||next?2:1)+(paved&&!next?24:0);
   }
   const z=best[from].zones+1,sum=best[from].cost+cost,b=best[j+1];
   if(!b||z<b.zones||(z===b.zones&&sum<b.cost))best[j+1]={zones:z,cost:sum,feed,flow,from};
  }
 }
 const feeds=[];
 for(let end=count;end>0;){
  const {zones:id,from,feed,flow}=best[end];
  feeds[id]=feed;
  zones.unshift({id,flow,heads:end-from,length:0});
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
 for(const arc of [90,180,270,360]){
  const hs=heads.filter(h=>h.arc===arc);
  if(!hs.length)continue;
  const radii=hs.map(h=>h.radius),lo=Math.min(...radii),hi=Math.max(...radii);
  add(arc+'° spray nozzle',hs.length,'ea','Throw '+(lo===hi?lo:lo+'–'+hi)+' ft. Verify matched precipitation and flow.');
 }
 add('Irrigation controller',1,'ea','At least '+z+' stations. Controller assumed at source.');
 add('Rain sensor',1,'ea','Allowance. Check controller compatibility.');
 add('Control cable',Math.ceil(main*1.1+10),'ft',z+' zones plus common. Includes 10% and 10 ft for connections.');
 add('Waterproof wire connectors',z*2,'ea','Two per valve allowance.');
 return items;
}
export function planIrrigation(q,settings={}){
 const s={...defaults,...settings},warnings=[];
 for(const [key,[lo,hi]] of Object.entries(bounds)){
  if(!finite(s[key])||s[key]<lo||s[key]>hi)return {error:'Check irrigation settings. Values must be within the stated limits.'};
 }
 if(s.gpm<s.flow/4)return {error:'A quarter-circle spray exceeds the available zone flow. Check nozzle flow and water supply.'};
 if(!Array.isArray(q?.parts)||!q.parts.length||!q.parts.every(p=>polygon(p?.points))||!polygon(q.boundary)||!polygon(q.drive)||
    !Array.isArray(q.walks)||!Array.isArray(q.sidewalks??[])||!Array.isArray(q.inlets??[])||q.status==='hold')
  return {error:'Check lot boundaries, house fit and driveway before planning irrigation.'};
 const g=gridFor(q);
 if(!g?.grass.length)return {error:'No measurable lawn found, or the lot exceeds the draft layout limit.'};
 const {xy,near,classify,all,grass,step}=g;
 const body=(q.parts.find(p=>p.kind==='body')||q.parts[0]).points;
 const xs=body.map(p=>p[0]),ys=body.map(p=>p[1]);
 const target=[q.garage==='Right'?Math.max(...xs)+2:Math.min(...xs)-2,Math.max(...ys)-6];
 const source=s.source==null?xy(near(target)):s.source;
 if(!point(source)||classify(...source)!==1)return {error:'Place the water source on open lawn inside the property.'};
 let man=-1,score=Infinity;
 for(const i of grass){
  const p=xy(i),d=dist(source,p);
  const rank=Math.abs(d-4)+Math.abs(p[0]-source[0])*.3;
  if(d<.25||rank>=score||crosses(source,p,all))continue;
  score=rank;man=i;
 }
 if(man<0)return {error:'No space for a valve manifold beside this source. Try a different supply point.'};
 const network=paths(g,man);
 const plan=layHeads(g,s,network,man,source);
 if(!plan)return {error:'Too many heads for a single draft. Check the lot scale, nozzle radius and supply.'};
 if(!plan.heads.length)return {error:'No suitable spray locations found. Check the source, flow and nozzle settings.'};
 const {heads,spill}=plan,net=route(g,network,source,man,heads,s);
 const area=finite(q.rawSF)&&q.rawSF>0?q.rawSF:grass.length*step*step;
 const coverage=Math.floor(plan.coverage*10)/10;
 const omitted=grass.filter(i=>!finite(network.cost[i])).length*step*step;
 if(s.source==null)warnings.push('Assumed supply point. Verify the water connection and valve location.');
 if(omitted)warnings.push('Isolated lawn sections need a separate route.');
 if(coverage<100)warnings.push('Review spray gaps on narrow strips and at corners. Consider strip nozzles or drip.');
 if(spill)warnings.push('Some spray may reach paving or lot edges. Adjust arcs and throws.');
 if(net.crossings)warnings.push('Check '+net.crossings+' paved crossing(s), sleeve sizes and permissions.');
 if(!q.sidewalks?.length)warnings.push('No public sidewalk mapped. Verify crossings.');
 if(q.settings?.exclude>0||q.settings?.coverage<100)warnings.push('Uses all mapped lawn. Unlocated sod deductions and coverage adjustments are excluded.');
 if(q.status==='review'||q.siteIssues?.length)warnings.push('Check placement and site notes in Lot quantities.');
 warnings.push('Verify pressure, usable flow, pipe sizes, utility locations and backflow requirements before ordering.');
 return {source,heads:heads.map(({i,...h})=>h),pipes:net.pipes,manifold:net.manifold,zones:net.zones,
  materials:takeoff(heads,net,s),warnings,area,coverage,omitted};
}
