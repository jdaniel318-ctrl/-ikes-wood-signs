import {sheetKind} from './takeoff-sheet-routing.mjs?v=sheetpilot7';
// PDF page coordinates everywhere in this module use the same viewport as the plan canvas.
const length=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const multiply=(a,b)=>[
 a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],
 a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]
];
const point=(m,x,y)=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];
const midpoint=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
function curve(a,b,c,d,add,depth=0){
 if(depth>=10||length(a,b)+length(b,c)+length(c,d)-length(a,d)<.025){add(a,d);return;}
 const ab=midpoint(a,b),bc=midpoint(b,c),cd=midpoint(c,d),abc=midpoint(ab,bc),bcd=midpoint(bc,cd),m=midpoint(abc,bcd);
 curve(a,ab,abc,m,add,depth+1);curve(m,bcd,cd,d,add,depth+1);
}

// DrawOPS in the bundled PDF.js 5.6 vector stream are move, line, cubic, quadratic and close.
function pathSegments(data,matrix,add){
 let a,start;
 for(let i=0;i<data.length;){
  const kind=data[i++];if(kind===4){if(a&&start)add(a,start);a=start;continue;}
  if(kind<0||kind>3)return;
  const p=point(matrix,data[i++],data[i++]);
  if(kind===0){start=p;a=p;continue;}
  if(!a)return;
  if(kind===1){add(a,p);a=p;continue;}
  const q=point(matrix,data[i++],data[i++]);
  if(kind===2){const r=point(matrix,data[i++],data[i++]);curve(a,p,q,r,add);a=r;}
  else{curve(a,[(a[0]+2*p[0])/3,(a[1]+2*p[1])/3],[(q[0]+2*p[0])/3,(q[1]+2*p[1])/3],q,add);a=q;}
 }
}
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
function dark(color){
 return typeof color==='string'&&/^#[a-f\d]{6}$/i.test(color)&&
 (parseInt(color.slice(1,3),16)*.21+parseInt(color.slice(3,5),16)*.72+parseInt(color.slice(5),16)*.07)<115;
}
export async function strokes(page,lib){
 const view=page.getViewport({scale:1}),op=lib.OPS,list=await page.getOperatorList({annotationMode:lib.AnnotationMode.DISABLE});
 let state={matrix:view.transform,width:1,color:'#000000',dashed:false,alpha:1};
 const stack=[],groups=new Map();
 for(let i=0;i<list.fnArray.length;i++){
  if(i&&i%35000===0)await tick();
  const f=list.fnArray[i],a=list.argsArray[i];
  switch(f){
   case op.save:stack.push({...state});break;
   case op.restore:case op.paintFormXObjectEnd:state=stack.pop()||state;break;
   case op.paintFormXObjectBegin:stack.push({...state});if(a[0])state.matrix=multiply(state.matrix,a[0]);break;
   case op.transform:state.matrix=multiply(state.matrix,a);break;
   case op.setLineWidth:state.width=a[0];break;
   case op.setStrokeRGBColor:state.color=a[0];break;
   case op.setStrokeColorN:case op.setStrokeTransparent:state.color='';break;
   case op.setDash:state.dashed=!!a[0].length;break;
   case op.setGState:for(const [key,val] of a[0]){
    if(key==='LW')state.width=val;
    if(key==='D')state.dashed=!!val[0].length;
    if(key==='CA')state.alpha=val;
   }break;
   case op.constructPath:{
    if(a[0]!==op.stroke&&a[0]!==op.closeStroke)break;
    if(state.dashed||state.alpha<.5||!dark(state.color))break;
    const m=state.matrix,weight=Math.round(state.width*Math.sqrt(Math.abs(m[0]*m[3]-m[1]*m[2]))*20)/20;
    if(!groups.has(weight))groups.set(weight,[]);
    const edges=groups.get(weight),data=a[1]?.[0];
    if(!ArrayBuffer.isView(data)&&!Array.isArray(data))break;
    if(edges.length<45000)pathSegments(data,m,(p,q)=>{if(p.every(Number.isFinite)&&q.every(Number.isFinite)&&length(p,q)>.08)edges.push([p,q]);});
   }
  }
 }
 return groups;
}
function labelGroups(items,view){
 const groups=new Map();
 for(const item of items){
  const match=/^(?:lot\s*[#-]?\s*)?([1-9]\d{0,4})$/i.exec(item.str?.trim());if(!match)continue;
  const m=item.transform,w=Math.hypot(m[0],m[1]),h=Math.hypot(m[2],m[3]);if(!w||!h)continue;
  const p=point(view.transform,m[4]+m[0]/w*item.width*.5+m[2]*.35,m[5]+m[1]/w*item.width*.5+m[3]*.35);
  const size=h*view.scale*view.userUnit,key=item.fontName+'@'+Math.round(size*2);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push({n:Number(match[1]),p,size});
 }
 return [...groups.values()].filter(g=>g.length>=3);
}
// Read ordinary PDF text in chunks. The bundled getTextContent() uses async
// iteration over a ReadableStream, which isn't available on every browser.
export async function sheetText(page){
 if(page.isPureXfa || typeof page.streamTextContent!=='function'){
  return (await page.getTextContent()).items.filter(item=>item.str?.trim());
 }
 const reader=page.streamTextContent().getReader();
 const items=[];
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)return items;
   for(const item of value.items)if(item.str?.trim())items.push(item);
  }
 }finally{reader.releaseLock();}
}
export async function sheetInfo(page){
 const view=page.getViewport({scale:1}),items=await sheetText(page);
 const groups=labelGroups(items,view);
 const tokens=items.map(i=>({text:i.str.trim(),p:point(view.transform,i.transform[4],i.transform[5]),h:i.height*view.userUnit}));
 function nearTitle(t){return t.p[0]>view.width*.68||t.p[1]>view.height*.86;}
 const anchor=tokens.filter(t=>/^scale\s*:?$/i.test(t.text));
 const rates=new Set();
 const parse=t=>{const m=/^(?:scale\s*:\s*)?1\s*["″”]\s*=\s*(\d+(?:\.\d+)?)\s*['′’](?:\s*-?\s*0\s*["″”])?$/i.exec(t);return m&&Number(m[1]);};
 for(const t of tokens){const ft=parse(t.text);if(ft>0&&(anchor.some(a=>length(a.p,t.p)<Math.max(a.h,t.h)*9)||(/^scale\s*:/i.test(t.text)&&nearTitle(t))))rates.add(ft);}
 const codes=tokens.filter(t=>/^[A-Z]{1,3}[-.]\d{1,3}(?:\.\d+)?$/i.test(t.text)&&nearTitle(t)).sort((a,b)=>b.h-a.h);
 const code=codes.length&&codes.filter(t=>Math.abs(t.h-codes[0].h)<.01).every(t=>t.text===codes[0].text)?codes[0].text:'';
 // A sheet index can name every discipline. Limit title matching to the plan border.
 const titleTokens=tokens.filter(t=>t.p[0]>view.width*.90 || t.p[1]>view.height*.92)
  .sort((a,b)=>b.h-a.h);
 const kind=titleTokens.map(t=>sheetKind(t.text)).find(Boolean)||'';
 const labelCount=Math.max(0,...groups.map(g=>new Set(g.map(label=>label.n)).size));
 return {code,feetPerInch:rates.size===1?[...rates][0]:null,groups,kind,labelCount};
}

// Some CAD exports draw a dashed property or right-of-way line as many short solid strokes.
function joinPlotGaps(segments,width){
 const gap=Math.min(7,Math.max(1.25,width*4)),bins=new Map(),ends=[];
 const cellKey=(x,y)=>x+','+y;
 for(const [a,b] of segments){
  const len=length(a,b);if(len<.1)continue;
  for(const [p,q] of [[a,b],[b,a]]){
   const k=cellKey(Math.floor(p[0]/gap),Math.floor(p[1]/gap));
   const e={p,v:[(p[0]-q[0])/len,(p[1]-q[1])/len]};
   if(!bins.has(k))bins.set(k,[]);bins.get(k).push(e);ends.push(e);
  }
 }
 const bridges=[],limit=Math.cos(Math.PI/24);
 for(const e of ends){
  const [x,y]=e.p;
  let best=null,min=gap,joined=false;
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const f of bins.get(cellKey(Math.floor(x/gap)+i,Math.floor(y/gap)+j))||[]){
   if(f===e)continue;
   const dx=f.p[0]-x,dy=f.p[1]-y,d=Math.hypot(dx,dy);
   if(d<.09){joined=true;continue;}
   if(d>=min)continue;
   if((dx*e.v[0]+dy*e.v[1])/d>limit&&(-dx*f.v[0]-dy*f.v[1])/d>limit){min=d;best=f;}
  }
  if(!joined&&best)e.partner=best;
 }
 for(const e of ends)if(e.partner?.partner===e&&!e.used){bridges.push([e.p,e.partner.p]);e.partner.used=true;}
 return segments.concat(bridges);
}

function faceRings(segments,tolerance){
 // Snap plotting noise, then split lines at adjoining parcel vertices (T junctions).
 const nodes=[],near=new Map(),grid=new Map(),edges=new Map();
 const cell=Math.max(6,60*tolerance),key=(x,y)=>x+','+y;
 function vertex(p){
  const x=Math.floor(p[0]/tolerance),y=Math.floor(p[1]/tolerance);
  for(let i=x-1;i<=x+1;i++)for(let j=y-1;j<=y+1;j++)for(const n of near.get(key(i,j))||[])if(length(nodes[n],p)<=tolerance)return n;
  const id=nodes.length;nodes.push(p);
  for(const [map,k] of [[near,key(x,y)],[grid,key(Math.floor(p[0]/cell),Math.floor(p[1]/cell))]]){
   if(!map.has(k))map.set(k,[]);map.get(k).push(id);
  }
  return id;
 }
 for(const [a,b] of segments){
  const u=vertex(a),v=vertex(b);if(u!==v)edges.set(u<v?key(u,v):key(v,u),[u,v]);
 }
 function cellsOnLine(a,b){
  const dx=b[0]-a[0],dy=b[1]-a[1],steps=Math.ceil(length(a,b)/cell),cells=new Set();
  if(steps>10000)return cells;
  for(let s=0;s<=steps;s++){
   const x=Math.floor((a[0]+dx*s/steps)/cell),y=Math.floor((a[1]+dy*s/steps)/cell);
   for(let i=x-1;i<=x+1;i++)for(let j=y-1;j<=y+1;j++)cells.add(key(i,j));
  }
  return cells;
 }
 // CAD parcels can terminate at the intersection of two strokes that extend past the corner.
 let comparisons=0;
 const segmentCells=new Map();
 for(const edge of edges.values()){
  const a=nodes[edge[0]],b=nodes[edge[1]],dx=b[0]-a[0],dy=b[1]-a[1],seen=new Set();
  for(const k of cellsOnLine(a,b)){
   const nearby=segmentCells.get(k)||[];
   for(const other of nearby){
    // Leave overly dense detail drawings available for manual tracing.
    if(++comparisons>3500000)return [];
    if(seen.has(other)||edge.includes(other[0])||edge.includes(other[1]))continue;
    seen.add(other);const c=nodes[other[0]],d=nodes[other[1]],sx=d[0]-c[0],sy=d[1]-c[1],det=dx*sy-dy*sx;
    if(Math.abs(det)<1e-7)continue;
    const t=((c[0]-a[0])*sy-(c[1]-a[1])*sx)/det,u=((c[0]-a[0])*dy-(c[1]-a[1])*dx)/det;
    if(t>0&&t<1&&u>0&&u<1)vertex([a[0]+t*dx,a[1]+t*dy]);
   }
   nearby.push(edge);segmentCells.set(k,nearby);
  }
 }
 const links=nodes.map(()=>new Set());
 for(const [u,v] of edges.values()){
  const a=nodes[u],b=nodes[v],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
  const splits=[[0,u],[1,v]],cells=cellsOnLine(a,b);
  for(const k of cells)for(const n of grid.get(k)||[]){
   if(++comparisons>5500000)return [];
   if(n===u||n===v)continue;
   const px=nodes[n][0]-a[0],py=nodes[n][1]-a[1],t=(px*dx+py*dy)/(len*len);
   if(t>0&&t<1&&Math.abs(px*dy-py*dx)<=tolerance*len)splits.push([t,n]);
  }
  splits.sort((a,b)=>a[0]-b[0]);
  for(let i=1;i<splits.length;i++){const a=splits[i-1][1],b=splits[i][1];links[a].add(b);links[b].add(a);}
 }
 const leaves=links.flatMap((adj,i)=>adj.size===1?[i]:[]);
 while(leaves.length){const i=leaves.pop();for(const j of links[i]){links[j].delete(i);if(links[j].size===1)leaves.push(j);}links[i].clear();}
 const sorted=links.map((adj,i)=>[...adj].sort((a,b)=>Math.atan2(nodes[a][1]-nodes[i][1],nodes[a][0]-nodes[i][0])-Math.atan2(nodes[b][1]-nodes[i][1],nodes[b][0]-nodes[i][0])));
 const done=new Set(),rings=[];
 for(let i=0;i<sorted.length;i++)for(const j of sorted[i]){
  if(done.has(key(i,j)))continue;
  let u=i,v=j;const ids=[];let area=0;
  while(!done.has(key(u,v))){
   done.add(key(u,v));ids.push(u);const a=nodes[u],b=nodes[v];area+=a[0]*b[1]-b[0]*a[1];
   const adj=sorted[v],next=adj[(adj.indexOf(u)+adj.length-1)%adj.length];u=v;v=next;
  }
  if(area>0&&ids.length>=3&&ids.length<=420&&new Set(ids).size===ids.length&&u===i&&v===j)rings.push({points:ids.map(id=>nodes[id]),area:area/2});
 }
 return rings;
}
function inside([x,y],ring){
 let yes=false;
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const a=ring[i],b=ring[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])yes=!yes;
 }
 return yes;
}
function match(rings,labels){
 const byNumber=new Map();
 for(const {points,area} of rings){
  const size=labels[0].size;
  if(area<size*size*5||area>size*size*2500)continue;
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
  const hits=labels.filter(({p})=>p[0]>x0&&p[0]<x1&&p[1]>y0&&p[1]<y1&&inside(p,points));
  if(hits.length!==1)continue;
  const n=hits[0].n;
  byNumber.set(n,byNumber.has(n)?null:{number:n,points});
 }
 return [...byNumber.values()].filter(Boolean).sort((a,b)=>a.number-b.number);
}
function lineDistance(p,a,b){
 const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.min(1,Math.max(0,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));
 return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy);
}
export function simplifyRing(points){
 const first=points[0],far=points.reduce((best,p,i)=>length(p,first)>length(points[best],first)?i:best,0);
 function chain(arr){
  let best=.13,split=0;
  for(let i=1;i<arr.length-1;i++){const d=lineDistance(arr[i],arr[0],arr.at(-1));if(d>best){best=d;split=i;}}
  if(!split)return [arr[0],arr.at(-1)];
  return [...chain(arr.slice(0,split+1)).slice(0,-1),...chain(arr.slice(split))];
 }
 return chain(points.slice(0,far+1)).slice(0,-1).concat(chain([...points.slice(far),first]).slice(0,-1));
}
function turnsBack(points){
 return points.some((b,i)=>{
  const a=points[(i+points.length-1)%points.length],c=points[(i+1)%points.length];
  return ((a[0]-b[0])*(c[0]-b[0])+(a[1]-b[1])*(c[1]-b[1]))/(length(a,b)*length(b,c)||1)>Math.cos(Math.PI/9);
 });
}

export async function findLots(page,lib,info){
 if(!info.groups.length)return [];
 const viewport=page.getViewport({scale:1});
 const onSheet=p=>p[0]>=0&&p[0]<=viewport.width&&p[1]>=0&&p[1]<=viewport.height;
 const groups=await strokes(page,lib);
 const widths=[...groups.keys()].filter(w=>groups.get(w).length>=3&&groups.get(w).length<=8000).sort((a,b)=>b-a).slice(0,7);
 for(const w of widths)groups.set(w,joinPlotGaps(groups.get(w),w));
 let best=[],score=0,chosen=null,style=null;
 for(let i=0;i<widths.length;i++){
  const combined=[];
  for(let j=i;j<Math.min(i+3,widths.length);j++){
   combined.push(...groups.get(widths[j]));if(combined.length>9000)break;
   const rings=faceRings(combined,.14);
   for(const labels of info.groups){
    const candidates=match(rings,labels);
    const adjacent=candidates.filter((c,k)=>k&&c.number===candidates[k-1].number+1).length;
    if(candidates.length>=3&&adjacent>=2){
     const rank=adjacent*2+candidates.length;
     if(rank>score){score=rank;best=candidates;chosen=labels;style=widths.slice(i,j+1);}
    }
   }
   await tick();
  }
 }
 if(!chosen)return [];
 const outlines=new Map();
 function collect(candidates){
  for(const c of candidates){
   if(outlines.has(c.number))continue;
   const points=simplifyRing(c.points);
   if(points.length>=3&&points.every(onSheet)&&!turnsBack(points))outlines.set(c.number,{number:c.number,points});
  }
 }
 collect(best);
 // Retry unresolved junctions up to half a plotted stroke's width. Retain the tighter solution when available.
 const segments=style.flatMap(w=>groups.get(w)),maxSnap=Math.min(.9,Math.max(...style)/2);
 for(const tolerance of [.28,.48,.84].filter(t=>t<=maxSnap)){
  collect(match(faceRings(segments,tolerance),chosen));await tick();
 }
 return [...outlines.values()].sort((a,b)=>a.number-b.number);
}
