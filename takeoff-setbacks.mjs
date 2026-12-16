export const defaultRules = {front:35, street:15, rear:30, a:7.5, b:7.5};
export const edgeNames = {front:'Front', street:'Side street', rear:'Rear', a:'Side A', b:'Side B'};
const norm = Math.hypot;
const cross = (a,b,c) => (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
export function inside(p,ring) {
 let yes=false;
 for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
  const a=ring[i],b=ring[j];
  if((a[1]>p[1])!==(b[1]>p[1]) && p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])yes=!yes;
 }
 return yes;
}
function dist2(x,y,a,b) {
 const dx=b[0]-a[0],dy=b[1]-a[1];
 const t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1)));
 return (x-a[0]-t*dx)**2+(y-a[1]-t*dy)**2;
}
export function nearestEdge(p,lot) {
 let best=Infinity,edge=0;
 lot.points.forEach((a,i)=>{const d=dist2(...p,a,lot.points[(i+1)%lot.points.length]);if(d<best){best=d;edge=i;}});
 return edge;
}
export function ready(lot) {
 if(lot.needsPlanReview)return 'Review the PDF boundary and assign yard edges before confirming this lot.';
 const roles=lot.roles;
 if(roles.every(r=>r==='front'))return 'Mark the primary frontage and the remaining yard edges.';
 if(!roles.includes('front'))return 'Mark the front street edge.';
 if(roles.includes('unset'))return 'Assign a yard to each property edge.';
 if(!roles.includes('rear') && lot.apex==null && !lot.through)return 'Mark a rear edge, a pointed rear or a through lot.';
 if(lot.through && roles.filter((r,i)=>r==='front'&&roles[(i+roles.length-1)%roles.length]!=='front').length<2)return 'Through lots need two separate frontages marked Front.';
 if(lot.preset==='petersburg2022'){
  const r=lot.rules;
  if(r.front<35 || r.street<15 || r.rear<30 || r.a<6 || r.b<6)return 'Use at least 35 ft front, 15 ft side street, 30 ft rear and 6 ft on each interior side.';
  if(r.a+r.b<15-1e-8)return 'Both interior side yards must total at least 15 ft.';
 }
 return '';
}
export function frontDirection(lot) {
 // Join consecutive front segments, including the run that crosses the closing vertex.
 const p=lot.points,r=lot.roles,n=p.length;
 const starts=r.map((v,i)=>v==='front'&&r[(i+n-1)%n]!=='front'?i:-1).filter(i=>i>=0);
 let best=0,chord=[1,0],origin=p[0],indices=[];
 for(const i of starts){
  let j=i,len=0;const run=[];
  do {run.push(j);const k=(j+1)%n;len+=norm(p[k][0]-p[j][0],p[k][1]-p[j][1]);j=k;} while(j!==i && r[j]==='front');
  const dx=p[j][0]-p[i][0],dy=p[j][1]-p[i][1],d=norm(dx,dy);
  if(len>best&&d>0){best=len;indices=run;chord=[dx/d,dy/d];origin=[(p[i][0]+p[j][0])/2,(p[i][1]+p[j][1])/2];}
 }
 return {chord,origin,indices};
}
export function frontAngle(lot) {
 const {chord}=frontDirection(lot);return Math.round(Math.atan2(chord[1],chord[0])*180/Math.PI*10)/10;
}
function geometry(lot,scale){
 const front=frontDirection(lot),primary=new Set(front.indices);
 const edges=lot.points.map((p,i)=>({a:p,b:lot.points[(i+1)%lot.points.length],d:lot.rules[lot.roles[i]]/scale,primary:primary.has(i)}));
 let tip=null;
 if(lot.apex!=null){
  const p=lot.points[lot.apex],{chord,origin}=front;
  let nx=-chord[1],ny=chord[0];
  if((origin[0]-p[0])*nx+(origin[1]-p[1])*ny<0){nx=-nx;ny=-ny;}
  tip={p,nx,ny,d:lot.rules.rear/scale};
 }
 return {edges,tip};
}
function tipClearance(p,t){return (p[0]-t.p[0])*t.nx+(p[1]-t.p[1])*t.ny-t.d;}
export function rect(home,scale) {
 const rad=home.angle*Math.PI/180,c=Math.cos(rad),s=Math.sin(rad);
 return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>{
  const x=i*home.width/(2*scale),y=j*home.depth/(2*scale);
  return [home.center[0]+x*c-y*s,home.center[1]+x*s+y*c];
 });
}
function segDist(a,b,c,d) {
 if(cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0)return 0;
 return Math.sqrt(Math.min(dist2(...a,c,d),dist2(...b,c,d),dist2(...c,a,b),dist2(...d,a,b)));
}
// A concave lot can cut through the house even when all four corners are inside.
function entersHouse(a,b,ring){
 const origin=ring[0];
 let start=0,end=1;
 for(const corner of [ring[1],ring[3]]){
  const dx=corner[0]-origin[0],dy=corner[1]-origin[1],size=dx*dx+dy*dy;
  const position=((a[0]-origin[0])*dx+(a[1]-origin[1])*dy)/size;
  const change=((b[0]-a[0])*dx+(b[1]-a[1])*dy)/size;
  const lo=1e-10,hi=1-lo;
  if(Math.abs(change)<1e-12){if(position<=lo||position>=hi)return false;continue;}
  const t0=(lo-position)/change,t1=(hi-position)/change;
  start=Math.max(start,Math.min(t0,t1));end=Math.min(end,Math.max(t0,t1));
  if(end<=start)return false;
 }
 return true;
}
export function checkHome(lot,home,scale,geom=geometry(lot,scale)){
 const ring=rect(home,scale),{edges,tip}=geom;
 const margins={};
 let crossedBoundary=false;
 let frontMargin=Infinity,otherMargin=Infinity,otherRole, min=Infinity,role='';
 for(let i=0;i<edges.length;i++){
  const {a,b,d}=edges[i];let gap=Infinity;
  for(let j=0;j<4;j++)gap=Math.min(gap,segDist(a,b,ring[j],ring[(j+1)%4]));
  if(gap===0&&entersHouse(a,b,ring))crossedBoundary=true;
  const v=(gap-d)*scale;
  const yard=edges[i].primary?'Front':lot.roles[i]==='front'?'Other frontage':edgeNames[lot.roles[i]];
  margins[yard]=Math.min(margins[yard]??Infinity,v);
  if(edges[i].primary)frontMargin=Math.min(frontMargin,v);
  else if(v<otherMargin){otherMargin=v;otherRole=lot.roles[i]==='front'?'Other frontage':edgeNames[lot.roles[i]];}
  if(v<min){min=v;role=edgeNames[lot.roles[i]];}
 }
 if(tip)for(const p of ring){const v=tipClearance(p,tip)*scale;margins['Rear tip']=Math.min(margins['Rear tip']??Infinity,v);if(v<otherMargin){otherMargin=v;otherRole='Rear tip';}if(v<min){min=v;role='Rear tip';}}
 const inLot=!crossedBoundary&&ring.every(p=>inside(p,lot.points));
 return {fits:inLot&&min>=-1e-6,margin:min,role,inLot,frontMargin,otherMargin,otherRole,margins};
}
// Contour the signed distance to finite property edges. The green line is sampled;
// actual house checks use direct distances between every rectangle and lot edge.
export function contours(lot,scale){
 if(!scale||ready(lot))return [];
 const {edges,tip}=geometry(lot,scale),p=lot.points;
 const xs=p.map(v=>v[0]),ys=p.map(v=>v[1]),left=Math.min(...xs),top=Math.min(...ys);
 const width=Math.max(...xs)-left,height=Math.max(...ys)-top;
 const step=Math.max(.6/scale,Math.max(width,height)/260);
 const x0=left-2*step,y0=top-2*step,nx=Math.ceil(width/step)+5,ny=Math.ceil(height/step)+5;
 const z=new Float64Array(nx*ny);
 for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
  const px=x0+x*step,py=y0+y*step;let margin=Infinity,inlot=false;
  for(const {a,b,d} of edges){
   if((a[1]>py)!==(b[1]>py)&&px<(b[0]-a[0])*(py-a[1])/(b[1]-a[1])+a[0])inlot=!inlot;
   margin=Math.min(margin,Math.sqrt(dist2(px,py,a,b))-d);
  }
  if(tip)margin=Math.min(margin,tipClearance([px,py],tip));
  z[y*nx+x]=inlot?margin:-Math.max(.000001,Math.abs(margin));
 }
 const coords=new Map(),links=new Map();
 function link(a,b){if(!links.has(a))links.set(a,[]);links.get(a).push(b);}
 for(let y=0;y+1<ny;y++)for(let x=0;x+1<nx;x++){
  const i=y*nx+x,ids=[i,i+1,i+nx+1,i+nx],hits=[];
  for(let j=0;j<4;j++){
   const a=ids[j],b=ids[(j+1)%4];
   if((z[a]>0)===(z[b]>0))continue;
   const key=Math.min(a,b)*2+(Math.abs(a-b)>1?1:0);hits.push(key);
   if(!coords.has(key)){
    const t=z[a]/(z[a]-z[b]);coords.set(key,[x0+((a%nx)*(1-t)+(b%nx)*t)*step,y0+(Math.floor(a/nx)*(1-t)+Math.floor(b/nx)*t)*step]);
   }
  }
  if(hits.length===4 && (z[i]>0)!==(ids.reduce((s,k)=>s+z[k],0)>0))hits.unshift(hits.pop());
  for(let j=0;j<hits.length;j+=2){link(hits[j],hits[j+1]);link(hits[j+1],hits[j]);}
 }
 const used=new Set(),rings=[];
 for(const start of links.keys()){
  if(used.has(start))continue;
  const ring=[];let cur=start;
  while(!used.has(cur)){used.add(cur);ring.push(coords.get(cur));cur=links.get(cur).find(v=>!used.has(v))??start;}
  if(ring.length>=3)rings.push(ring);
 }
 return rings;
}
export function validLot(lot){
 const pt=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
 const h=lot?.home;
 const validHome=h=>h&&pt(h.center)&&Number.isFinite(h.width)&&h.width>0&&Number.isFinite(h.depth)&&h.depth>0&&Number.isFinite(h.angle);
 const kept=lot?.keptPlacement;
 return !!lot && typeof lot.name==='string' && Array.isArray(lot.points)&&lot.points.length>=3&&lot.points.length<=2000&&lot.points.every(pt)&&
  Array.isArray(lot.roles)&&lot.roles.length===lot.points.length&&lot.roles.every(r=>r==='unset'||Object.hasOwn(edgeNames,r))&&
  !!lot.rules&&Object.keys(defaultRules).every(k=>Number.isFinite(lot.rules[k])&&lot.rules[k]>=0)&&
  (lot.apex==null||(Number.isInteger(lot.apex)&&lot.apex>=0&&lot.apex<lot.points.length))&&
  (!h||validHome(h))&&(!kept||((typeof kept.modelId==='string'||kept.modelId===null)&&validHome(kept.home)));
}

// Rotate the lot once. Each candidate footprint is then an axis-aligned rectangle.
function placementTest(lot,spec,scale,geom){
 const angle=spec.angle*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
 const local=([x,y])=>[c*x+s*y,-s*x+c*y];
 const {edges,tip}=geom,hx=spec.width/(2*scale),hy=spec.depth/(2*scale);
 const pad=1e-6/scale;
 const boundaries=edges.map(e=>{
  const a=local(e.a),b=local(e.b),dx=b[0]-a[0],dy=b[1]-a[1];
  return {a,b,dx,dy,len2:dx*dx+dy*dy,d:Math.max(0,e.d-pad),
   left:Math.min(a[0],b[0]),right:Math.max(a[0],b[0]),top:Math.min(a[1],b[1]),bottom:Math.max(a[1],b[1])};
 });
 const tipSupport=tip?hx*Math.abs(tip.nx*c+tip.ny*s)+hy*Math.abs(-tip.nx*s+tip.ny*c):0;
 return center=>{
  if(!inside(center,lot.points)||(tip&&tipClearance(center,tip)-tipSupport < -pad))return false;
  const [x,y]=local(center),x0=x-hx,x1=x+hx,y0=y-hy,y1=y+hy;
  for(const e of boundaries){
   if(e.right<x0-e.d||e.left>x1+e.d||e.bottom<y0-e.d||e.top>y1+e.d)continue;
   const d2=e.d*e.d;
   for(const [px,py] of [e.a,e.b]){
    if(Math.max(x0-px,0,px-x1)**2+Math.max(y0-py,0,py-y1)**2<d2)return false;
   }
   // A segment can cross the box even with both endpoints outside.
   if(e.right>=x0&&e.left<=x1&&e.bottom>=y0&&e.top<=y1&&
    Math.abs(e.dx*(y-e.a[1])-e.dy*(x-e.a[0]))<=Math.abs(e.dx)*hy+Math.abs(e.dy)*hx)return false;
   for(const px of [x0,x1])for(const py of [y0,y1]){
    const t=((px-e.a[0])*e.dx+(py-e.a[1])*e.dy)/(e.len2||1);
    if(t>0&&t<1&&(px-e.a[0]-t*e.dx)**2+(py-e.a[1]-t*e.dy)**2<d2)return false;
   }
  }
  return true;
 };
}
// Sliding a rectangle against a setback line is equivalent to moving its center
// around the convex hull of the frontage segment minus the four corner offsets.
// The circular joins also cover the ends of curved or angled front segments.
function centerHull(edge,offsets){
 const points=[edge.a,edge.b].flatMap(([x,y])=>offsets.map(([dx,dy])=>[x-dx,y-dy]));
 points.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 function chain(sorted){
  const h=[];for(const p of sorted){
   while(h.length>=2 && cross(h[h.length-2],h[h.length-1],p)<=1e-10)h.pop();
   h.push(p);
  }
  return h.slice(0,-1);
 }
 return chain(points).concat(chain(points.reverse()));
}
function sampleOffset(hull,radius,spacing,emit){
 const normals=hull.map((a,i)=>{
  const b=hull[(i+1)%hull.length],dx=b[0]-a[0],dy=b[1]-a[1],len=norm(dx,dy)||1;
  return [dy/len,-dx/len];
 });
 for(const [i,a] of hull.entries()){
  const b=hull[(i+1)%hull.length],n=normals[i],prior=normals[(i+hull.length-1)%hull.length];
  const count=Math.max(1,Math.min(400,Math.ceil(norm(b[0]-a[0],b[1]-a[1])/spacing)));
  for(let j=0;j<=count;j++){
   const t=j/count;emit(a[0]+(b[0]-a[0])*t+radius*n[0],a[1]+(b[1]-a[1])*t+radius*n[1]);
  }
  const angle=Math.atan2(prior[1],prior[0]),end=Math.atan2(n[1],n[0]);
  const arc=(end-angle+2*Math.PI)%(2*Math.PI);
  const steps=Math.min(400,Math.ceil(arc*radius/spacing));
  for(let j=1;j<steps;j++){
   const t=angle+arc*j/steps;emit(a[0]+radius*Math.cos(t),a[1]+radius*Math.sin(t));
  }
 }
}
const EPS=1e-6;
// Account for coordinate roundoff without letting display rounding decide approval.
const limitEpsilon=1e-10;
export const inFrontBand=value=>value>=.5-limitEpsilon && value<=1+limitEpsilon;
export function frontScore(value){
 if(inFrontBand(value))return Math.max(0,1-value);
 // Every placement in the preferred band outranks any fallback.
 return 1+(value<.5?.5-value:value-1);
}
export function frontClearance(value){
 const ft=Math.max(0,value);
 const nearBound=[.5,1].some(b=>Math.abs(ft-b)>limitEpsilon&&Math.abs(ft-b)<.005);
 let amount=ft.toFixed(nearBound?4:2);
 if(nearBound&&[.5,1].includes(Number(amount)))amount=(ft<Number(amount)?'<':'>')+amount;
 const band=inFrontBand(value),low=value<=.5+limitEpsilon;
 const note=low?(band?'At 6 in (warning)':'Below 6 in'):band?'Preferred':'Beyond 1 ft';
 return {band,low,note,label:'Front '+amount+' ft · '+note};
}
// Preferences are measured from the setback envelope, after the required yards.
export function placementKind(check){
 if(!check?.fits)return 'unplaced';
 if(check.otherMargin<1-limitEpsilon||check.frontMargin<.5-limitEpsilon)return 'tight';
 return check.frontMargin>1+limitEpsilon?'deeper':'standard';
}
function rankPlacement(check,turn){
 const kind=placementKind(check),f=check.frontMargin;
 const sides=['Side A','Side B','Side street'].map(k=>check.margins[k]).filter(Number.isFinite);
 const sideRoom=sides.length>=2?Math.min(...sides):check.otherMargin;
 const frontDistance=Math.abs(1-f);
 if(kind==='tight'){
  const preferred=inFrontBand(f);
  return [2,preferred?0:1,preferred?Math.max(0,1-check.otherMargin):frontDistance,
   preferred?frontDistance:Math.max(0,1-check.otherMargin),Math.abs(turn),-sideRoom,-check.otherMargin];
 }
 return [kind==='standard'?0:1,frontDistance,Math.abs(turn),-sideRoom,-check.otherMargin];
}
function betterRank(candidate,current){
 if(!current)return true;
 for(let i=0;i<candidate.length;i++){
  const delta=candidate[i]-current[i];if(Math.abs(delta)>EPS)return delta<0;
 }
 return false;
}
export function betterPlacement(a,angleA,b,angleB,alignment){
 return !b||betterRank(rankPlacement(a,angleA-alignment),rankPlacement(b,angleB-alignment));
}
export function findPlacement(lot,spec,scale){
 const offsets=rect({...spec,center:[0,0]},scale),geom=geometry(lot,scale);
 const xs=lot.points.map(p=>p[0]),ys=lot.points.map(p=>p[1]);
 const minX=Math.min(...xs)-Math.min(...offsets.map(p=>p[0])),maxX=Math.max(...xs)-Math.max(...offsets.map(p=>p[0]));
 const minY=Math.min(...ys)-Math.min(...offsets.map(p=>p[1])),maxY=Math.max(...ys)-Math.max(...offsets.map(p=>p[1]));
 if(maxX<minX||maxY<minY)return null;
 const fits=placementTest(lot,spec,scale,geom);
 let best=null,bestRank=null;
 function consider(x,y){
  if(x<minX-EPS||x>maxX+EPS||y<minY-EPS||y>maxY+EPS)return;
  const center=[x,y];if(!fits(center))return;
  const home={...spec,center},check=checkHome(lot,home,scale,geom);
  if(!check.fits)return;
  const rank=rankPlacement(check,0);
  if(betterRank(rank,bestRank)){best=home;bestRank=rank;}
 }
 const frontHulls=geom.edges.filter(e=>e.primary).map(e=>centerHull(e,offsets));
 function traceFront(target){
  for(const hull of frontHulls)sampleOffset(hull,(lot.rules.front+target)/scale,.12/scale,consider);
 }
 traceFront(1);
 if(bestRank?.[0]===0&&bestRank[1]<EPS)return best;
 for(const target of [.875,.75,.625,.501,.5,0])traceFront(target);
 // Follow the one-foot side/rear limits so a narrow deeper option can be
 // found between grid points. The grid also covers the interior and rear tips.
 for(const edge of geom.edges){
  if(!edge.primary)sampleOffset(centerHull(edge,offsets),edge.d+1/scale,.35/scale,consider);
 }
 const subdiv=span=>Math.max(1,Math.min(145,Math.ceil(span*scale)));
 const nx=subdiv(maxX-minX),ny=subdiv(maxY-minY);
 for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++)consider(minX+i*(maxX-minX)/nx,minY+j*(maxY-minY)/ny);
 if(best){
  for(let step=.5;step>=.00005;step/=2){
   for(let pass=0;pass<12;pass++){
    const old=best,[x,y]=old.center;
    for(const dx of [-1,0,1])for(const dy of [-1,0,1])if(dx||dy)consider(x+dx*step/scale,y+dy*step/scale);
    if(old===best)break;
   }
  }
 }
 return best;
}
