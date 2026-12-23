import {inferFrontages as __acf58_6} from "./takeoff-frontage.mjs?v=yardsense18";
import {sheetText as __acf58_11} from "./takeoff-plan-reader.mjs?v=planview11";
import {sheetText as __acf58_13} from "./takeoff-plan-reader.mjs?v=planview11";
import {sheetText as __acf58_16} from "./takeoff-plan-reader.mjs?v=planview11";
import {sheetInfo as __acf58_17, findLots as __acf58_18} from "./takeoff-plan-reader.mjs?v=planview11";
// takeoff-scans.mjs
const __acf58_2 = (() => {

// A small preview can still ask PDF.js to expand a whole scanned sheet into
// one temporary RGBA canvas. Budget both the worker and the main-thread path.
// The latter is used when OffscreenCanvas is unavailable. PDF.js 5.6 sends
// decoded image data in 16-row strips and paints the resulting raster in its
// original page rectangle. Do not change the PDF viewport or any coordinates.
const scanPixels=10000000;
function reducedImageContext(ctx,width,height,step){
 let scratch;
 const w=ctx.canvas.width;
 return {
  canvas:ctx.canvas,
  createImageData:(...args)=>ctx.createImageData(...args),
  putImageData(pixels,x,y){
   const lines=Math.min(height-y,pixels.height);
   if(lines<=0)return;
   if(x!==0||y%step!==0||(lines%step&&y+lines!==height)||pixels.width!==width){
    throw Error('Unsupported scan strip. Open the original drawing in Files.');
   }
   const h=Math.ceil(lines/step);
   if(!scratch||scratch.height<h)scratch=ctx.createImageData(w,h);
   const src=pixels.data,dst=scratch.data;
   // Average each block, including its partial right and bottom edges.
   // Point sampling drops fine lines and letters on black-and-white scans.
   let o=0;
   for(let t=0;t<lines;t+=step){
    const bottom=Math.min(t+step,lines);
    for(let l=0;l<width;l+=step){
     const right=Math.min(l+step,width),count=(right-l)*(bottom-t);
     let r=0,g=0,b=0,a=0;
     for(let j=t;j<bottom;j++){
      let m=(j*width+l)*4;
      for(let i=l;i<right;i++){
       r+=src[m++];g+=src[m++];b+=src[m++];a+=src[m++];
      }
     }
     dst[o++]=r/count;dst[o++]=g/count;dst[o++]=b/count;dst[o++]=a/count;
    }
   }
   ctx.putImageData(scratch,0,y/step,0,0,w,h);
  },
  // Preserve transfer maps. Refuse unrelated drawing operations that
  // require an actual full-size canvas instead of silently clipping them.
  set filter(value){ctx.filter=value;},
  drawImage(image,x,y){
   if(image!==ctx.canvas||x||y||arguments.length!==3)throw Error('Image layer too large. Open the original drawing in Files.');
   ctx.drawImage(image,0,0);
  }
 };
}
class PlanCanvasFactory{
 constructor({ownerDocument,enableHWA}){this.doc=ownerDocument;this.opts={willReadFrequently:!enableHWA};}
 create(width,height){
  const unit={canvas:this.doc.createElement('canvas')};
  this.reset(unit,width,height);
  return unit;
 }
 reset(unit,width,height){
  const {canvas}=unit;
  if(!canvas||!(width>0&&height>0&&Number.isFinite(width*height)))throw Error('Invalid PDF drawing size');
  let step=1;
  while(Math.ceil(width/step)*Math.ceil(height/step)>scanPixels||Math.max(width,height)>8192*step){
   if(step>=16)throw Error('Scan too large. Open the original drawing in Files.');
   step*=2;
  }
  canvas.width=step===1?width:Math.ceil(width/step);
  canvas.height=step===1?height:Math.ceil(height/step);
  const ctx=canvas.getContext('2d',this.opts);
  if(!ctx)throw Error('Unable to allocate a PDF drawing surface');
  unit.context=step===1?ctx:reducedImageContext(ctx,width,height,step);
 }
 destroy(unit){
  if(!unit.canvas)return;
  unit.canvas.width=unit.canvas.height=0;
  unit.canvas=unit.context=null;
 }
}
const scanOptions={CanvasFactory:PlanCanvasFactory,canvasMaxAreaInBytes:4*scanPixels};

return {scanOptions: scanOptions};
})();

// takeoff-sheet-routing.mjs
const __acf58_3 = (() => {

// Use sheet descriptions and PDF destinations. A sheet number has no fixed meaning across projects.
function sheetKind(text) {
 const name = text.replace(/_/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
 if (/\b(?:utility|utilities|waterline|sanitary|sewer)\s+(?:plan|layout)\b/.test(name))return 'utility';
 if (/\bgrading plan\b/.test(name))return 'grading';
 if (/\b(cover|index of sheets|sheet index|general notes)\b/.test(name)) return 'cover';
 if (/\b(profiles?|details?|calculations?|erosion|sediment|swppp|grading|drainage|utility layout|storm water compliance|stormwater compliance)\b/.test(name)) return 'other';
 if (/\boverall\b.*\b(plan|layout)\b|\b(overall site|overall lot)\b/.test(name)) return 'overall';
 if (/\b(record(?:ed)?|final|subdivision|preliminary) plat\b|^(?:plat|plat of subdivision)$|\b(lot|parcel) (plan|layout)\b/.test(name)) return 'plat';
 if (/\b(site|paving|roadway|street|pavement) (plan|layout)\b|\bgeometric (plan|layout)\b/.test(name)) return 'layout';
 if (/\b(development master plan|master plan|key plan)\b/.test(name)) return 'master';
 return '';
}
const labels = {cover:'Cover', overall:'Overall plan', plat:'Lot layout', layout:'Site layout', master:'Master plan'};
function sheetLabel(s) {
 if(s.pdfIntake?.drawing)return 'Page '+s.page+' · '+(s.pdfIntake.code?s.pdfIntake.code+' · ':'')+s.pdfIntake.drawing;
 if(!/ · p\. \d+$/.test(s.title||''))return s.title;
 const info=s.pdfIntake, label=labels[info?.kind];
 if (label) return (info.code || 'Page '+s.page)+' · '+label;
 return info?.code && !s.title.startsWith(info.code+' · ') ? info.code+' · '+s.title : s.title;
}

async function bookmarkSheets(doc) {
 const hints=new Map();
 let outline;
 try { outline=await doc.getOutline(); } catch { return hints; }
 const entries=[];
 function collect(items) {
  for (const item of items || []) {
   if (item.items?.length) collect(item.items);
   if (item.dest && sheetKind(item.title)) entries.push(item);
  }
 }
 collect(outline);
 for (const item of entries) {
  try {
   const dest=typeof item.dest==='string'?await doc.getDestination(item.dest):item.dest;
   if (!Array.isArray(dest)) continue;
   const index=Number.isInteger(dest[0])?dest[0]:await doc.getPageIndex(dest[0]);
   if (index<0 || index>=doc.numPages || hints.has(index+1)) continue;
   const codes=item.title.replace(/_/g,' ').match(/\b[A-Z]{1,3}[-.]\d{1,3}(?:\.\d+)?\b/gi) || [];
   hints.set(index+1,{kind:sheetKind(item.title),code:codes.at(-1)?.toUpperCase()||''});
  } catch { /* A broken bookmark does not invalidate the other destinations. */ }
 }
 return hints;
}

function preferredSheet(sheets, mode) {
 const priority = mode==='lot' ? {plat:4,overall:4,layout:3,numbered:2,master:1}
                              : {layout:4,overall:3,plat:2,master:1};
 let choice=null, bestRank=0, bestCoverage=-1;
 for (const s of sheets) {
  const info=s.pdfIntake;
  const existing=mode==='lot'?s.lots?.length:s.marks?.length;
  const regular=priority[info?.kind]||0;
  const secondary=mode==='lot'&&info?.labelCount>=6?({grading:2.8,utility:1.9,road:1.7,drainage:1.6}[info.kind]||0):0;
  const rank=existing?5:regular||secondary;
  const coverage=existing || (mode==='lot'?info?.labelCount:0) || 0;
  if (rank && (rank>bestRank || rank===bestRank && coverage>bestCoverage)) {
   choice=s;bestRank=rank;bestCoverage=coverage;
  }
 }
 return choice;
}

return {sheetKind: sheetKind, sheetLabel: sheetLabel, bookmarkSheets: bookmarkSheets, preferredSheet: preferredSheet};
})();

// takeoff-lot-evidence.mjs
const __acf58_8 = (() => {

// Build the parcel graph in source page coordinates, independently of zoom and rendered pixels.
const length=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const multiply=(a,b)=>[
 a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],
 a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]
];
const point=(m,x,y)=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];
const midpoint=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
function curve(a,b,c,d,add,depth=0){
 if(depth>=10||Math.max(lineDistance(b,a,d),lineDistance(c,a,d))<=.035){add(a,d);return;}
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
async function surveyStrokes(page,lib,minChord){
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
    if(state.dashed||state.alpha<.5||typeof state.color!=='string'||!/^#[\da-f]{6}$/i.test(state.color)||parseInt(state.color.slice(1,3),16)>224)break;
    const m=state.matrix,weight=Math.round(state.width*Math.sqrt(Math.abs(m[0]*m[3]-m[1]*m[2]))*20)/20;

    const data=a[1]?.[0];
    if((!ArrayBuffer.isView(data)&&!Array.isArray(data))||data.length<6||data.length>800)break;
    const key=weight+':'+state.color;
    // Exclude glyphs, hatches and closed symbols before constructing a graph.
    // Measure a whole Bezier by its endpoints, not the individual small chords.
    const start=point(m,data[1],data[2]),end=point(m,data[data.length-2],data[data.length-1]);
    if(!(length(start,end)>=minChord)||!Number.isFinite(start[0]+start[1]+end[0]+end[1]))break;
    const segs=[];let prev=start,valid=true;
    pathSegments(data,m,(p,q)=>{
      if(!valid||length(p,prev)>.01||segs.length>320||!Number.isFinite(q[0]+q[1]))valid=false;
      else if(length(p,q)>.001)segs.push([p,q]);
      prev=q;
    });
    if(!valid||segs.length===0||length(prev,end)>.01)break;
    if(!groups.has(key))groups.set(key,[]);
    const paths=groups.get(key);
    if(paths.length<12000)paths.push({start,end,segs,span:length(start,end)});
   }
  }
 }
 page.cleanup?.();
 return groups;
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
function simplifyRing(points){
 const first=points[0],far=points.reduce((best,p,i)=>length(p,first)>length(points[best],first)?i:best,0);
 function chain(arr){
  let best=.052,split=0;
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

const polyArea=ps=>Math.abs(ps.reduce((v,p,i)=>{const q=ps[(i+1)%ps.length];return v+p[0]*q[1]-p[1]*q[0];},0)/2);
const median=ns=>ns.slice().sort((a,b)=>a-b)[ns.length>>1];
function sortedUnique(group){
 const ns=new Set(),dupes=new Set();
 for(const {n} of group){if(ns.has(n))dupes.add(n);ns.add(n);}
 return group.filter(q=>!dupes.has(q.n)).sort((a,b)=>a.n-b.n);
}
function lotLabels(info){
 return info.groups.map(sortedUnique).filter(g=>g.length>=6&&g.length<=1200&&g.filter(({n},i)=>i&&n===g[i-1].n+1).length>=g.length*.65).sort((a,b)=>b.length-a.length)[0]||[];
}
function labelPitch(labels){
 return median(labels.map(({p},i)=>Math.min(...labels.map(({p:q},j)=>j===i?Infinity:length(p,q)))));
}
function score(paths,labels,step){
 // Prefer dividers with many distinct label pairs on opposite sides, near
 // the middle of the line. Labels that are on the same side give no support.
 let pairs=new Set();
 for(const {start:a,end:b,span:d} of paths){
  if(d<step*.8||d>step*7)continue;
  let hi,lo,xp=step*1.3,xm=xp;
  for(const {p,n} of labels){
   const s=((p[0]-a[0])*(b[0]-a[0])+(p[1]-a[1])*(b[1]-a[1]))/d;
   if(s<d*.15||s>d*.85)continue;
   const o=((p[1]-a[1])*(b[0]-a[0])-(p[0]-a[0])*(b[1]-a[1]))/d;
   if(o>.15*step&&o<xp){hi=n;xp=o;}
   if(o<-.15*step&&-o<xm){lo=n;xm=-o;}
  }
  if(hi&&lo&&Math.abs(hi-lo)===1)pairs.add(Math.min(hi,lo));
 }
 return pairs.size;
}
async function extractRings(page,lib,info,report=()=>{}){
 const labels=lotLabels(info);if(!labels.length)return [];
 const step=labelPitch(labels);if(!Number.isFinite(step)||step<4)return [];
 const groups=await surveyStrokes(page,lib,step*.52);
 const styles=[...groups].filter(([k,g])=>g.length>1&&g.length<2200&&g.reduce((a,p)=>a+p.segs.length,0)<7000).map(([k,g])=>({k,g,s:score(g,labels,step)})).sort((a,b)=>b.s-a.s);
 const anchor=styles[0];if(!anchor||anchor.s<Math.max(3,labels.length*.18))return [];
 report('Checking closed boundaries against the lot numbers…');
 const v=page.getViewport({scale:1});
 const sets=[];let best=null;
 for(const layer of styles.slice(0,20)){
   const paths=layer===anchor?anchor.g:anchor.g.concat(layer.g);
   const lines=paths.flatMap(p=>p.segs);if(lines.length>7000)continue;
   // Snap only small plotting discrepancies. No guessed street or lot edges.
   const rings=faceRings(lines,Math.min(.30,step*.005));
   const lots=match(rings,labels).map(({number,points})=>({number,points:simplifyRing(points)}))
    .filter(c=>c.points.length>=3&&c.points.length<=100&&!turnsBack(c.points)&&c.points.every(([x,y])=>x>=0&&x<=v.width&&y>=0&&y<=v.height)&&polyArea(c.points)>step*step*.7&&polyArea(c.points)<step*step*10);
   const option={lots,style:layer.k};sets.push(option);
   if(!best||lots.length>best.lots.length)best=option;
   await tick();
 }
 if(!best||best.lots.length<Math.max(3,labels.length*.32))return [];
 for(const c of best.lots){
  c.ambiguous=sets.some(o=>o!==best&&o.lots.length>=best.lots.length*.75&&o.lots.some(k=>k.number===c.number&&Math.abs(polyArea(c.points)/polyArea(k.points)-1)>.015));
 }
 return best.lots;
}

// Register reference drawings using common lot numbers, including drawings at
// a different scale. Reject mirrored, rotated, composite or poor alignments.
function registerLabels(main,other){
 const refs=new Map(other.map(o=>[o.n,o]));
 const pairs=main.filter(o=>refs.has(o.n)).map(o=>({n:o.n,a:o.p,b:refs.get(o.n).p}));
 if(pairs.length<8)return null;
 const avg=axis=>pairs.reduce((v,p)=>v+p[axis][0]/pairs.length,0);
 const xa=avg('a'),xb=avg('b'),ya=pairs.reduce((v,p)=>v+p.a[1]/pairs.length,0),yb=pairs.reduce((v,p)=>v+p.b[1]/pairs.length,0);
 let sum=0,sum2=0;
 for(const {a,b} of pairs){
  sum+=(b[0]-xb)*(a[0]-xa)+(b[1]-yb)*(a[1]-ya);
  sum2+=(b[0]-xb)**2+(b[1]-yb)**2;
 }
 const ratio=sum/sum2;
 if(!(ratio>=.1&&ratio<=10&&sum2/pairs.length>2500))return null;
 const dx=xa-xb*ratio,dy=ya-yb*ratio,project=([x,y])=>[x*ratio+dx,y*ratio+dy];
 const good=pairs.filter(({a,b})=>length(a,project(b))<=.32);
 if(good.length<8||good.length<pairs.length*.98)return null;
 return {ratio,project,ids:new Set(good.map(p=>p.n))};
}
function crosses(a,b,c,d){
 const side=([x,y],[u,v],[j,k])=>(u-x)*(k-y)-(v-y)*(j-x);
 return side(a,b,c)*side(a,b,d)<-1e-6&&side(c,d,a)*side(c,d,b)<-1e-6;
}
function disjoint(candidates,labels){
 const centroids=new Map(labels.map(l=>[l.n,l.p]));
 const invalid=new Set();
 for(let i=0;i<candidates.length;i++){
  const {points:p,number:n}=candidates[i];
  if(!inside(centroids.get(n),p))invalid.add(n);
  for(let j=0;j<i;j++){
   const {points:q,number:m}=candidates[j];
   if(n===m||inside(centroids.get(n),q)||inside(centroids.get(m),p)||p.some((a,r)=>q.some((c,t)=>crosses(a,p[(r+1)%p.length],c,q[(t+1)%q.length])))){
     invalid.add(m);invalid.add(n);
   }
  }
 }
 return invalid;
}
async function checkPage(page,lib,link,lots){
 const ink=await surveyStrokes(page,lib,1.5/link.ratio),bucket=new Map(),span=12;
 const key=(x,y)=>x+','+y;
 for(const paths of ink.values())for(const path of paths)for(const [p,q] of path.segs){
   const a=link.project(p),b=link.project(q),len=length(a,b);if(len<.08||len>10000)continue;
   const dx=(b[0]-a[0])/len,dy=(b[1]-a[1])/len;
   const stroke={a,b,dx,dy},steps=Math.ceil(len/span);
   let last;
   for(let i=0;i<=steps;i++){
    const k=key(Math.floor((a[0]+dx*len*i/steps)/span),Math.floor((a[1]+dy*len*i/steps)/span));
    if(last===k)continue;last=k;
    if(!bucket.has(k))bucket.set(k,[]);bucket.get(k).push(stroke);
   }
 }
 const onLine=(p,dx,dy)=>{
  const x=Math.floor(p[0]/span),y=Math.floor(p[1]/span);
  for(let r=0;r<=1;r++)for(let i=x-r;i<=x+r;i++)for(let j=y-r;j<=y+r;j++){
   if(r&&i===x&&j===y)continue;
   for(const t of bucket.get(key(i,j))||[]){
    if(Math.abs(t.dx*dx+t.dy*dy)<.98 && length(t.a,t.b)>2 && (dx||dy))continue;
    if(lineDistance(p,t.a,t.b)<=.32)return true;
   }
  }
  return false;
 };
 const results=[];
 for(const {points,number} of lots){
  if(!link.ids.has(number))continue;
  let count=0,hits=0;
  for(let i=0;i<points.length;i++){
   const a=points[i],b=points[(i+1)%points.length],d=length(a,b),n=Math.ceil(d/.7);
   if(d<.001)continue;
   const dx=(b[0]-a[0])/d,dy=(b[1]-a[1])/d;
   for(let j=0;j<=n;j++){
    count++;
    if(onLine([a[0]+dx*d*j/n,a[1]+dy*d*j/n],d<2?0:dx,d<2?0:dy))hits++;
   }
  }
  results.push({number,count,hits});
 }
 return results;
}
async function auditOutlines(page,lib,info,otherSheets,progress,valid){
 const labels=lotLabels(info),lots=(await extractRings(page,lib,info,progress)).filter(c=>valid(c.points));
 const invalid=disjoint(lots,labels);
 const refs=[],rates=[],checks=new Map(lots.map(c=>[c.number,[]]));
 for(const entry of otherSheets){
  const link=registerLabels(labels,lotLabels(entry.info));if(!link)continue;
  if(entry.rate>0)rates.push({page:entry.page,rate:entry.rate/link.ratio,kind:entry.kind});
  refs.push({...entry,link});
 }
 // Pick the best available coverage first, without combining fragments from
 // multiple sheets to make a single perimeter appear to match.
 const left=new Set(lots.map(c=>c.number)),sources=[],failed=[];
 for(let turn=0;turn<4&&refs.length&&left.size;turn++){
  const count=r=>Array.from(r.link.ids).filter(id=>left.has(id)).length;
  const rank=r=>count(r)*(r.kind==='lighting'?2.1:r.kind==='utility'?1.5:1);
  refs.sort((a,b)=>rank(b)-rank(a)||Number(b.kind==='lighting')-Number(a.kind==='lighting'));
  const ref=refs.shift();if(!count(ref))break;
  progress('Comparing lot lines with page '+ref.page+'…');
  let p;
  try{
   p=await ref.load();
   const results=await checkPage(p,lib,ref.link,lots);
   let total=0;
   for(const {number,count,hits} of results){
    if(count>0&&hits===count){checks.get(number).push(ref.page);left.delete(number);total++;}
   }
   sources.push({page:ref.page,code:ref.code,total});
  }catch{failed.push(ref.page);}
  finally{p?.cleanup?.();}
  await tick();
 }
 for(const c of lots){
  c.checks=checks.get(c.number);
  c.allowCross=!invalid.has(c.number)&&!c.ambiguous;
  c.matched=!!c.checks.length&&c.allowCross;
 }
 const grouped=new Map();
 for(const {rate,kind} of rates){
  const n=Math.round(rate*2)/2;
  if(n<1||n>2000||Math.abs(rate/n-1)>.001)continue;
  if(!grouped.has(n))grouped.set(n,new Set());
  grouped.get(n).add(kind);
 }
 const voters=[...grouped].map(([rate,kinds])=>({rate,weight:kinds.size})).sort((a,b)=>b.weight-a.weight);
 const rate=voters[0]?.weight>=2&&voters[0]?.weight>(voters[1]?.weight||0)?voters[0].rate:null;
 return {lots,rate,sources,failed,rates,count:labels.length,unresolved:labels.filter(l=>!lots.some(c=>c.number===l.n&&c.matched)).map(l=>l.n)};
}

return {surveyStrokes: surveyStrokes, simplifyRing: simplifyRing, polyArea: polyArea, lotLabels: lotLabels, extractRings: extractRings, registerLabels: registerLabels, disjoint: disjoint, checkPage: checkPage, auditOutlines: auditOutlines};
})();

// takeoff-yard-geometry.mjs
const __acf58_7 = (() => {
const surveyStrokes = __acf58_8.surveyStrokes;


// Measurements of repeated inset linework are suggestions only. A plan can
// show other kinds of dashed lines. Never derive a corner street rule here.
const dist=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
const key=(x,y)=>x+','+y;
function inside(x,y,points){
 let yes=false;
 for(let i=0,j=points.length-1;i<points.length;j=i++){
  const a=points[i],b=points[j];
  if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])yes=!yes;
 }
 return yes;
}
function collect(paths,scale){
 const grid=new Map();
 for(const path of paths){
  if(path.segs.length>6)continue;
  for(const [a,b] of path.segs){
   const span=dist(a,b)*scale;
   if(span<2.5||span>30)continue;
   const x=(a[0]+b[0])*.5,y=(a[1]+b[1])*.5;
   const id=key(Math.floor(x*scale/80),Math.floor(y*scale/80));
   if(!grid.has(id))grid.set(id,[]);
   grid.get(id).push({x,y,a,b,span});
  }
 }
 return grid;
}
function localDashes(pts,grid,scale){
 const xs=pts.map(p=>Math.floor(p[0]*scale/80)),ys=pts.map(p=>Math.floor(p[1]*scale/80));
 const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
 if((x1-x0+1)*(y1-y0+1)>100)return [];
 const found=[];
 for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)for(const d of grid.get(key(x,y))||[]){
  if(inside(d.x,d.y,pts))found.push(d);
  if(found.length>160)return [];
 }
 return found;
}
// Require multiple collinear dashes separated by an actual gap. Do not
// count a continuous line drawn in pieces as a dashed offset.
function offset(edge,pts,dashes,scale){
 const {p,u,v,len}=edge;
 const across=t=>((t[0]-p[0])*v-(t[1]-p[1])*u)*scale;
 const extent=Math.max(...pts.map(t=>Math.abs(across(t))));
 const observations=[];
 for(const {x,y,a,b,span} of dashes){
  const r=across(a),s=across(b);
  if(Math.abs(r-s)>Math.min(.24,.045*span))continue;
  const d=Math.abs((r+s)*.5);
  if(d<1||d>extent*.46)continue;
  const t=((x-p[0])*u+(y-p[1])*v)*scale;
  // A lot edge can be split into a short curve and a tangent.
  if(t < -len*.25||t>len*1.25)continue;
  observations.push({d,min:t-span/2,max:t+span/2});
 }
 if(observations.length<2)return null;
 observations.sort((a,b)=>a.d-b.d);
 const center=observations[Math.floor(observations.length/2)].d;
 const nominal=Math.round(center*2)/2;
 if(Math.abs(center-nominal)>.14||observations.some(x=>Math.abs(x.d-nominal)>.24))return null;
 observations.sort((a,b)=>a.min-b.min);
 let stop=observations[0].max,gaps=0;
 for(const {min,max} of observations.slice(1)){
  if(min>stop+.75)gaps++;
  stop=Math.max(stop,max);
 }
 return stop-observations[0].min>=.25*len?{nominal,gaps}:null;
}
function inspect(lot,grid,scale){
 const pts=lot.points,result={number:lot.number};
 if(!Array.isArray(pts)||pts.length<4||pts.length>420)return result;
 const dashes=localDashes(pts,grid,scale);
 if(dashes.length<4)return result;
 const edges=[];
 for(let i=0;i<pts.length;i++){
  const p=pts[i],q=pts[(i+1)%pts.length],l=dist(p,q);
  if(l*scale<20)continue;
  edges.push({p,u:(q[0]-p[0])/l,v:(q[1]-p[1])/l,len:l*scale});
 }
 if(edges.length<2||edges.length>4)return result;
 const ordered=edges.slice().sort((a,b)=>b.len-a.len);
 const [a,b,c,d]=ordered;
 const opposite=(e,f)=>e.u*f.u+e.v*f.v<-.85;
 if(!opposite(a,b)||b.len<a.len*.75||c&&b.len<c.len*1.25)return result;
 const first=offset(a,pts,dashes,scale),second=offset(b,pts,dashes,scale);
 if(!first?.gaps||!second?.gaps||first.nominal!==second.nominal)return result;
 result.sides=[first.nominal,second.nominal];
 if(!d||!opposite(c,d)||Math.abs(edges.indexOf(a)-edges.indexOf(b))!==2)return result;
 // A narrower inset may have one end too short for a complete dash gap.
 // Both sides and at least one end must show separated dashes.
 const end=offset(c,pts,dashes,scale),other=offset(d,pts,dashes,scale);
 if(end&&other&&(end.gaps||other.gaps)&&end.nominal>first.nominal&&other.nominal===end.nominal)result.end=end.nominal;
 return result;
}
async function measureYards(page,pdfLib,lots,scale){
 if(!Number.isFinite(scale)||scale<=0||!Array.isArray(lots)||lots.length<6||lots.length>1000)return null;
 if(new Set(lots.map(l=>String(l.number))).size!==lots.length)return null;
 const groups=await surveyStrokes(page,pdfLib,2.4/scale);
 const total=lots.length,minimum=Math.max(6,Math.ceil(total*.6));
 let match=null,styles=0;
 for(const [strokeKey,paths] of groups){
  if(paths.length<minimum*4)continue;
  // Skip a truncated or unusually busy drawing rather than infer a rule
  // from whichever subset of the linework happened to load first.
  if(paths.length>=12000||++styles>20)return null;
  const grid=collect(paths,scale),readings=[],counts=new Map();
  for(const lot of lots){
   const r=inspect(lot,grid,scale);
   readings.push(r);
   if(r.end){
    const k=key(r.end,r.sides[0]);counts.set(k,(counts.get(k)||0)+1);
   }
   if(readings.length%100===0)await new Promise(resolve=>setTimeout(resolve,0));
  }
  const winners=readings.filter(r=>r.end&&counts.get(key(r.end,r.sides[0]))>=minimum);
  if(!winners.length)continue;
  if(match)return null;
  const {end,sides:[side]}=winners[0];
  const exceptions=readings.filter(r=>r.end!==end||r.sides[0]!==side);
  match={values:{front:end,rear:end,a:side,b:side},support:winners.length,total,exceptions};
  Object.defineProperties(match,{groups:{value:groups},key:{value:strokeKey}});
 }
 return match;
}

// Join the measured dashes to separate frontage evidence. Only consider
// sufficiently long, straight runs assigned to a second street by the
// neighboring parcels and curb lines. Held lots never vote for a default.
function cornerEvidence(measurement,all,eligible,scale,infer){
 const {groups,key,values}=measurement;
 const grid=collect(groups.get(key),scale);
 const lines=[];
 for(const [style,paths] of groups){
  if(style===key)continue;
  for(const path of paths)for(const seg of path.segs){
   if(dist(...seg)*scale>=3)lines.push(seg);
   if(lines.length>36000)return [];
  }
 }
 if(!lines.length||lines.some(([a,b])=>dist(a,b)*scale>20000)||all.length>320||all.reduce((n,l)=>n+l.points.length,0)>6000)return [];
 const lots=all.map(({number,points})=>({number,points,roles:points.map(()=>'unset')}));
 const roles=infer(lots,scale,lines),result=[];
 for(const [i,{number,points}] of lots.entries()){
  const r=roles[i];
  if(!r||r.through||!r.roles.includes('street')||!r.roles.includes('front')||!r.roles.includes('rear'))continue;
  const dashes=localDashes(points,grid,scale);
  const close=[];
  for(let j=0;j<points.length;j++){
   const p=points[j],q=points[(j+1)%points.length],d=dist(p,q);
   if(r.roles[j]!=='street'||d*scale<35)continue;
   const m=offset({p,u:(q[0]-p[0])/d,v:(q[1]-p[1])/d,len:d*scale},points,dashes,scale);
   if(m?.gaps)close.push(m.nominal);
  }
  if(!close.length||new Set(close).size>1)continue;
  result.push({number,feet:close[0],held:!eligible.has(number),uncertain:!!r.uncertain});
 }
 return result;
}

return {measureYards: measureYards, cornerEvidence: cornerEvidence};
})();

// takeoff-yard-suggestions.mjs
const __acf58_5 = (() => {
const inferFrontages = __acf58_6;
const measureYards = __acf58_7.measureYards;
const cornerEvidence = __acf58_7.cornerEvidence;



// A drawing is supporting evidence for a preliminary study. It cannot resolve
// a conflict between two written distances or replace a saved decision.
async function drawingYards(host,p,s,candidates,included,scale){
 if(!['overall','layout','plat'].includes(s.pdfIntake?.kind)||!scale||!included.size||p.sources[s.source]?.type!=='pdf')return null;
 const available=candidates.filter(l=>included.has(l.number));
 if(available.length!==included.size||available.length<6)return null;
 const page=await (await host.sourceDoc(p.sources[s.source])).getPage(s.page);
 const result=await measureYards(page,host.pdfLib(),available,scale);
 if(!result)return null;
 const {values,exceptions,total,support}=result;
 const corners=cornerEvidence(result,candidates,included,scale,inferFrontages);
 const credible=corners.filter(c=>!c.uncertain&&!c.held);
 const streetVotes=new Set(credible.map(c=>c.feet));
 if(credible.length>=2&&streetVotes.size===1&&credible[0].feet>values.a)values.street=credible[0].feet;
 const grouped=new Map();
 for(const lot of exceptions){
  if(!lot.sides||lot.sides[0]!==lot.sides[1]||lot.sides[0]<=values.a||lot.sides[0]>=values.front)continue;
  const feet=lot.sides[0];
  if(!grouped.has(feet))grouped.set(feet,[]);
  grouped.get(feet).push(lot.number);
 }
 const wider=Array.from(grouped,([feet,lots])=>({feet,lots})).filter(g=>g.lots.length>=2);
 // Return plain summaries only, never retain operator lists or PDF references.
 return {values,exceptions:exceptions.map(x=>x.number),total,support,credible,
  held:corners.filter(c=>!c.uncertain&&c.held),wider,scale:Math.round(scale*7200)/100,
  source:s.pdfIntake?.code?'Sheet '+s.pdfIntake.code:'Page '+s.page};
}
function ranges(ns){
 const a=Array.from(new Set(ns.map(Number))).sort((a,b)=>a-b),out=[];
 for(let i=0;i<a.length;){
  let j=i;while(j+1<a.length&&a[j+1]===a[j]+1)j++;
  out.push(i===j?String(a[i]):a[i]+(i+1===j?', ':'–')+a[j]);i=j+1;
 }
 return out.join(', ');
}
function yardProposal(key,scan,drawing){
 const note=scan.values[key],measured=drawing?.values[key];
 const label=note?.sources?.slice(0,3).map(n=>n.sheet+' · '+n.text).join(' / ');
 const evidence=key==='street'&&drawing?.credible?.length?'Corner lots '+ranges(drawing.credible.map(c=>c.number)):drawing?.source;
 const message=measured!=null?evidence+' · ~'+measured+' ft':'';
 if(key==='street'&&drawing?.credible?.length){
  const corners=drawing.credible;
  if(new Set(corners.map(c=>c.feet)).size>1||note?.value!=null&&corners.some(c=>Math.abs(c.feet-note.value)>.01)){
   const details=corners.slice(0,4).map(c=>'Lot '+c.number+' · ~'+c.feet+' ft').join(' / ');
   return {text:'Check corner values · '+[label,details].filter(Boolean).join(' / '),warn:true};
  }
 }
 if(note&&(note.value==null||(measured!=null&&Math.abs(measured-note.value)>.01))){
  return {text:'Check conflicting values · '+[label,message].filter(Boolean).join(' / '),warn:true};
 }
 if(note||measured!=null){
  const text=note?label:message;
  if(scan.missed)return {text:'Verify · '+text,warn:true};
  return {value:note?note.value:measured,text,kind:note?'Printed':'Measured'};
 }
 return {text:'Check plan or plat',warn:true};
}

return {drawingYards: drawingYards, ranges: ranges, yardProposal: yardProposal};
})();

// takeoff-area-reader.mjs
const __acf58_10 = (() => {
const sheetText = __acf58_11;
// Single-line CAD lettering is stroked geometry. Templates are unitless pen
// coordinates relative to the 21-unit capital height, independent of sheet
// scale, plot rotation, parcel dimensions and lot numbers.
const pens={
 0:[6,0,3,1,1,4,0,9,0,12,1,17,3,20,6,21,8,21,11,20,13,17,14,12,14,9,13,4,11,1,8,0,6,0],
 1:[0,4,2,3,5,0,5,21],
 2:[1,5,1,4,2,2,3,1,5,0,9,0,11,1,12,2,13,4,13,6,12,8,10,11,0,21,14,21],
 3:[2,0,13,0,7,8,10,8,12,9,13,10,14,13,14,15,13,18,11,20,8,21,5,21,2,20,1,19,0,17],
 4:[10,21,10,0,0,14,15,14],
 5:[12,0,2,0,1,9,2,8,5,7,8,7,11,8,13,10,14,13,14,15,13,18,11,20,8,21,5,21,2,20,1,19,0,17],
 6:[12,3,11,1,8,0,6,0,3,1,1,4,0,9,0,14,1,18,3,20,6,21,7,21,10,20,12,18,13,15,13,14,12,11,10,9,7,8,6,8,3,9,1,11,0,14],
 7:[4,21,14,0,0,0],
 8:[5,0,2,1,1,3,1,5,2,7,4,8,8,9,11,10,13,12,14,14,14,17,13,19,12,20,9,21,5,21,2,20,1,19,0,17,0,14,1,12,3,10,6,9,10,8,12,7,13,5,13,3,12,1,9,0,5,0],
 9:[13,7,12,10,10,12,7,13,6,13,3,12,1,10,0,7,0,6,1,3,3,1,6,0,7,0,10,1,12,3,13,7,13,12,12,17,10,20,7,21,5,21,2,20,1,18],
 ',':[2,20,1,21,0,20,1,19,2,20,2,22,1,24,0,25]
};
const sPen=[14,3,12,1,9,0,5,0,2,1,0,3,0,5,1,7,2,8,4,9,10,11,12,12,13,13,14,15,14,18,12,20,9,21,5,21,2,20,0,18];
const fPen=[0,21,0,0,13,0],barPen=[0,10,8,10];
const glyphs=Object.keys(pens);
function matches(p,shape,left=0){
 return p.length===shape.length&&p.every((n,i)=>Math.abs(n-shape[i]-(i%2?0:left))<1);
}
function readSuffix(stroke){
 // The F stem supplies both axes and a scale for this one line of text.
 const stem=stroke(1);if(stem?.length!==6)return;
 const [a,b,x,y]=stem,dx=(a-x)/21,dy=(b-y)/21,sq=dx*dx+dy*dy;
 if(!(sq>0))return;
 function project(p){
  const q=[];
  for(let i=0;i<p.length;i+=2){
   const u=p[i]-x,v=p[i+1]-y;
   q.push((u*dy-v*dx)/sq,(u*dx+v*dy)/sq);
  }
  return q;
 }
 if(!matches(project(stem),fPen)||!matches(project(stroke(0)||[]),barPen)||!matches(project(stroke(2)||[]),sPen,-21))return;
 // Require a whole numeric run on the same baseline. Never substitute a
 // guessed digit or pick a number based on the area we want to check.
 let left=-21,text='';
 for(let j=3;j<=14;j++){
  const raw=stroke(j);if(!raw)break;
  const p=project(raw);
  let lo=Infinity,hi=-Infinity,top=Infinity,bottom=-Infinity;
  for(let k=0;k<p.length;k+=2){
   lo=Math.min(lo,p[k]);hi=Math.max(hi,p[k]);
   top=Math.min(top,p[k+1]);bottom=Math.max(bottom,p[k+1]);
  }
  const gap=left-hi;
  if(p.length===2&&gap>=0&&gap<27&&top>=-2&&top<28)return;
  if(gap<0||gap>(text?15:36)||bottom<0||top>26)break;
  if(gap<(text?1:15))return;
  const key=glyphs.find(key=>matches(p,pens[key],lo));
  if(!key)return;
  text=key+text;left=lo;
 }
 if(!/^(?:[1-9]\d{2,7}|[1-9]\d{0,2}(?:,\d{3}){1,2})$/.test(text))return;
 const u=(left+13)/2;
 return {p:[x+u*dy+10.5*dx,y-u*dx+10.5*dy],area:Number(text.replaceAll(',',''))};
}

async function areaLabels(page,lib){
 const {fnArray:fn,argsArray:args}=await page.getOperatorList({annotationMode:lib.AnnotationMode.DISABLE});
 const op=lib.OPS,stack=[],out=[];
 const view=page.getViewport({scale:1});
 let matrix=view.transform,alpha=1,dashed=false;
 for(let i=0;i<fn.length;i++){
  const f=fn[i],a=args[i];
  if(f===op.save||f===op.paintFormXObjectBegin){
   stack.push([matrix,alpha,dashed]);
   if(f===op.paintFormXObjectBegin&&a[0])matrix=lib.Util.transform(matrix,a[0]);
  }else if(f===op.restore||f===op.paintFormXObjectEnd){
   if(stack.length)[matrix,alpha,dashed]=stack.pop();
  }else if(f===op.setDash)dashed=!!a[0].length;
  else if(f===op.setGState){
   for(const [key,value] of a[0]){
    if(key==='CA')alpha=value;
    if(key==='D')dashed=!!value[0].length;
   }
  }
  else if(f===op.transform)matrix=lib.Util.transform(matrix,a);
  else if(f===op.constructPath&&!dashed&&alpha>=.5&&a[1]?.[0]?.length===6
    &&fn[i-1]===f&&args[i-1][1]?.[0]?.length===9
    &&fn[i-2]===f&&args[i-2][1]?.[0]?.length===sPen.length*1.5){
   // Accept only consecutive, solid single strokes in one graphics state.
   const label=readSuffix(back=>{
    const k=i-back;
    if(fn[k]!==f||args[k][0]!==op.stroke)return;
    const d=args[k][1]?.[0];if(!d||d.length<3||d[0]!==0)return;
    // Retain the origin of an unsupported stroke to catch broken prefixes.
    const origin=()=>[matrix[0]*d[1]+matrix[2]*d[2]+matrix[4],matrix[1]*d[1]+matrix[3]*d[2]+matrix[5]];
    if(d.length>120||d.length%3)return origin();
    const p=[];
    for(let j=0;j<d.length;j+=3){
     if(j&&d[j]!==1)return origin();
     const x=d[j+1],y=d[j+2];
     p.push(matrix[0]*x+matrix[2]*y+matrix[4],matrix[1]*x+matrix[3]*y+matrix[5]);
    }
    return p;
   });
   if(label&&label.p[0]>=0&&label.p[0]<=view.width&&label.p[1]>=0&&label.p[1]<=view.height)out.push(label);
  }
 }
 // Accept a complete area with an explicit unit. A bare number could be a
 // lot label, an elevation or a station and must not become area evidence.
 for(const item of await sheetText(page)){
  const match=/^((?:[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d{2,6})(?:\.\d+)?)\s*(?:SF|SQ\.?\s*FT\.?|FT²)$/i.exec(item.str?.trim());
  if(!match)continue;
  const m=item.transform,w=Math.hypot(m[0],m[1]);
  if(!w||!item.width||!item.height)continue;
  const p=view.convertToViewportPoint(m[4]+m[0]/w*item.width*.5+m[2]*.35,m[5]+m[1]/w*item.width*.5+m[3]*.35);
  if(p[0]>=0&&p[0]<=view.width&&p[1]>=0&&p[1]<=view.height)out.push({p,area:Number(match[1].replaceAll(',',''))});
 }
 return out;
}

return {areaLabels: areaLabels};
})();

// takeoff-plan-evidence.mjs
const __acf58_9 = (() => {
const polyArea = __acf58_8.polyArea;
const registerLabels = __acf58_8.registerLabels;
const lotLabels = __acf58_8.lotLabels;
const checkPage = __acf58_8.checkPage;
const areaLabels = __acf58_10.areaLabels;


const labelBand=.01;
const clean=v=>v?.trim().toUpperCase().replace(/\s+/g,' ')||'';
function single(values){const choices=[...new Set(values.filter(Boolean))];return choices.length===1?choices[0]:null;}
function titleEvidence(margin,texts,pageNumber){
 const ref=margin.find(t=>/^project\s*(?:number|no\.?|#)\s*:?$/i.test(t.s));
 const id=ref&&single(margin.filter(t=>Math.abs(t.p[1]-ref.p[1])<ref.h*1.3&&Math.abs(t.p[0]-ref.p[0])<ref.h*28&&/^[\w.-]{5,30}$/.test(t.s)&&/\d{3}/.test(t.s)).map(t=>clean(t.s)));
 const section=single(margin.map(t=>clean(t.s)).filter(s=>/^(?:SECTION|PHASE|UNIT)\s+(?:\w{1,8})$/.test(s)));
 const key=id&&section?id+' / '+section:'';
 const date=single(margin.map(t=>t.s).filter(s=>/^\d\d?\/\d\d?\/(?:19|20)\d\d$/.test(s)))||'';
 if(pageNumber>4)return {key,date};
 const words=texts.map(t=>clean(t.str));
 const get=re=>single(words.map(t=>t.match(re)?.[1]).filter(Boolean).map(t=>Number(t.replaceAll(',',''))).filter(n=>n>0&&Number.isFinite(n)));
 const total=get(/^(?:[\d.]+\s+)?(?:NO\.? OF LOTS|LOT COUNT|TOTAL LOTS|NUMBER OF LOTS)\s*:?\s*([\d,]+)$/);
 const ac=get(/^(?:[\d.]+\s+)?(?:TOTAL )?LOT AREA\s*:?\s*([\d,.]+)\s*(?:AC(?:RES?)?\.?)?$/);
 const units=words.some(t=>/\b(?:LOT|TOTAL|ROW) AREA\s*:?\s*[\d,.]+\s*AC(?:RES?)?\.?$/.test(t));
 const coverStats=total&&Number.isInteger(total)&&ac&&units?{count:total,total:ac,page:pageNumber}:null;
 return {key,date,coverStats};
}
function contains([x,y],ring){
 let yes=false;
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const a=ring[i],b=ring[j];
  if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])yes=!yes;
 }
 return yes;
}
function evaluateArea(c,scale,a){
 if(!c.matched)return 'Check lines';
 if(c.conflicting)return 'Check revision';
 if(c.areaConflict)return 'Area labels differ';
 if(!scale)return 'Verify scale';
 if(c.printedArea&&Math.abs(polyArea(c.points)*scale*scale/c.printedArea-1)>labelBand)return 'Check area';
 if(a.areaCoverage&&!c.printedArea)return 'Check area label';
 return '';
}
function workingRate(a,title){
 const readings=[title,...a.rates.map(r=>r.rate)].filter(x=>x>0&&x<10000);
 const choices=[...new Set(readings.map(r=>Math.round(r*2)/2).filter(r=>r&&readings.some(v=>Math.abs(v/r-1)<.001)))];
 const supported=a.lots.filter(l=>l.matched&&l.printedArea&&!l.areaConflict);
 a.areaCoverage=supported.length>=Math.max(6,a.count*.5);
 a.printedTotal=supported.length===a.count?supported.reduce((sum,c)=>sum+c.printedArea,0):null;
 if(a.areaCoverage){
  // Pick only a scale independently stated by a registered drawing. Never
  // stretch the site to make it equal the sum of the cover or area labels.
  const plausible=choices.filter(rate=>supported.filter(c=>Math.abs(polyArea(c.points)*(rate/72)**2/c.printedArea-1)<=labelBand).length>=supported.length*.9);
  a.rate=single(plausible);a.basis=a.rate?'areas':'ambiguous';
 }else if(a.cover&&a.cover.count===a.count&&a.lots.length===a.count&&a.lots.every(c=>c.matched)){
  const sum=a.lots.reduce((v,l)=>v+polyArea(l.points),0);
  const plausible=choices.filter(rate=>Math.abs(sum*(rate/72)**2/(a.cover.total*43560)-1)<.05);
  a.rate=single(plausible);a.basis=a.rate?'cover':'ambiguous';
 }else if(a.rate&&a.rates.some(r=>r.kind==='overall'&&Math.abs(r.rate/a.rate-1)>.01)){
  a.rate=null;a.basis='ambiguous';
 }
 a.scaleChoices=choices.sort((x,y)=>x-y);
}
async function compareSources(host,s,page,info,a,refs,all,onProgress){
 const comparable=refs.filter(x=>x.foreign),main=lotLabels(info);
 const cross=new Map();
 a.comparisons=[];a.areaSources=[];
 for(const r of refs){
  const link=registerLabels(main,lotLabels(r.info));if(!link)continue;
  r.link=link;
  if(!r.foreign)continue;
  if(r.rate>0)a.rates.push({kind:r.kind,rate:r.rate/link.ratio,page:r.page,source:r.source});
  if(link.ids.size<Math.max(8,main.length*.9))continue;
  const rank=link.ids.size+(r.kind==='overall'?2:0);
  if((cross.get(r.source)?.rank||0)<rank)cross.set(r.source,{rank,r});
 }
 // A companion PDF can corroborate or raise a conflict. Never substitute its
 // fragments for missing boundaries on this source or combine projects.
 for(const {r} of cross.values()){
  let p;
  const result={page:r.page,code:r.code,source:r.source,date:r.date,compared:0,matched:0};
  a.comparisons.push(result);
  try{
   onProgress('Comparing with file '+(r.source+1)+' · page '+r.page+'…');
   p=await r.load();
   const checks=await checkPage(p,host.pdfLib(),r.link,a.lots);
   for(const hit of checks){
    const c=a.lots.find(l=>l.number===hit.number);
    result.compared++;
    if(hit.count&&hit.hits===hit.count){
     result.matched++;c.also??=[];c.also.push(r.source);
     if(c.allowCross)c.matched=true;
    }else c.conflicting=true;
   }
  }catch{result.failed=true;}
  finally{p?.cleanup?.();}
 }
 if(!cross.size&&comparable.length)a.unaligned=true;
 const sources=all.filter(sh=>sh.source===s.source||cross.has(sh.source));
 const covers=sources.filter(sh=>sh.pdfIntake?.coverStats&&(!sh.pdfIntake.key||sh.pdfIntake.key===s.pdfIntake.key))
    .sort((x,y)=>Number(x.source!==s.source)-Number(y.source!==s.source));
 a.coverSource=covers[0]?.source;a.cover=covers[0]?.pdfIntake?.coverStats||null;
 a.coverConflict=covers.some(t=>t.pdfIntake.coverStats.count!==a.cover?.count||t.pdfIntake.coverStats.total!==a.cover?.total);
 const candidates=refs.filter(r=>r.link&&['overall','plat','layout'].includes(r.kind)&&(!r.foreign||cross.has(r.source)));
 if(['overall','layout','plat'].includes(s.pdfIntake.kind))candidates.unshift({page:s.page,source:s.source,load:async()=>page,link:{project:p=>p,ids:new Set(main.map(t=>t.n))}});
 for(const r of candidates.slice(0,4)){
  let p;
  try{
   onProgress('Comparing the printed areas on page '+r.page+'…');
   p=await r.load();
   const readings=(await areaLabels(p,host.pdfLib())).map(item=>({...item,p:r.link.project(item.p)}));
   let found=0;
   for(const c of a.lots){
    if(!r.link.ids.has(c.number))continue;
    const hits=readings.filter(item=>contains(item.p,c.points));
    const n=single(hits.map(x=>x.area));
    if(!n&&hits.length)c.areaConflict=true;
    if(!n)continue;
    if(c.printedArea&&c.printedArea!==n)c.areaConflict=true;
    else{c.printedArea=n;found++;}
   }
   if(found)a.areaSources.push({page:r.page,source:r.source,found});
  }catch{a.areaReadFailed=true;}
  finally{if(p&&p!==page)p.cleanup?.();}
 }
 workingRate(a,s.pdfIntake.printed);
 a.unresolved=main.filter(l=>!a.lots.some(c=>c.number===l.n&&c.matched&&!c.conflicting)).map(l=>l.n);
 return a;
}

return {titleEvidence: titleEvidence, evaluateArea: evaluateArea, workingRate: workingRate, compareSources: compareSources};
})();

// takeoff-sheet-check.mjs
const __acf58_12 = (() => {
const titleEvidence = __acf58_9.titleEvidence;
const compareSources = __acf58_9.compareSources;
const sheetText = __acf58_13;
const lotLabels = __acf58_8.lotLabels;
const auditOutlines = __acf58_8.auditOutlines;



const codes=/^(?:[A-Z]{1,3}[-.]?\d{1,3}(?:\.\d+)?|\d{1,2}\.\d{1,2})[A-Z]?$/i;
const disciplines=[
 ['utility',/\b(?:utilities|utility|sanitary sewer|waterline) (?:plan|layout)\b/i,'Utility plan'],
 ['grading',/\bgrading plan\b/i,'Grading plan'],
 ['lighting',/\blighting plan\b/i,'Lighting plan'],
 ['landscape',/\blandscape plan\b/i,'Landscape plan'],
 ['road',/^(?:proposed )?road plan$/i,'Road plan'],
 ['drainage',/^(?:proposed )?drainage plan$/i,'Drainage plan'],
 ['flood',/\bfloodplain map\b/i,'Floodplain map'],
 ['erosion',/\berosion.*control plan\b/i,'Erosion control plan']
];
async function describePlan(page,info,old){
 const view=page.getViewport({scale:1}),texts=await sheetText(page);
 const margin=texts.map(t=>({s:t.str.trim().replace(/\s+/g,' '),p:view.convertToViewportPoint(t.transform[4],t.transform[5]),h:t.height})).filter(({p:[x,y]})=>x>view.width*.9||y>view.height*.92).sort((a,b)=>b.h-a.h);
 const code=margin.find(({s,h,p:[x,y]})=>codes.test(s)&&x>view.width*.88&&y>view.height*.90&&h>=14)?.s;
 const row=margin.find(({s})=>s.length<80&&disciplines.some(([,re])=>re.test(s)));
 const rule=row&&disciplines.find(([,re])=>re.test(row.s));
 const primary=margin.some(t=>/^(?:overall (?:site )?plan|overall (?:lot )?layout)$/i.test(t.s));
 const scales=margin.map(t=>t.s.match(/^(?:scale\s*:?\s*)?1\s*["”″]\s*=\s*([\d.]+)\s*['’′]$/i)?.[1]).filter(Boolean);
 const candidates=new Set(scales.map(Number).filter(n=>Number.isFinite(n)&&n>0&&n<10000));
 const printed=candidates.size===1?[...candidates][0]:null;
 const labels=lotLabels(info);
 const meta={...old,...titleEvidence(margin,texts,page.pageNumber),primary,imageOnly:!texts.length,code:info.code||code||old.code||'',kind:rule?.[0]||(primary?'overall':old.kind||info.kind),
  feetPerInch:rule?null:(info.feetPerInch??old.feetPerInch??null),labelCount:info.labelCount,indexed:true,planCheck:2,
  secondary:!!rule||!!(primary&&old.secondary),printed,run:labels.length};
 if(primary&&!rule)meta.drawing='Overall plan';
 if(rule)meta.drawing=row.s.toLowerCase().replace(/^./,c=>c.toUpperCase()).replace(/Phase (iii|ii|i) /,m=>m.replace(/i/g,'I')).replace(/^Fema /,'FEMA ');
 if(!texts.length&&page.pageNumber===1&&!old.code)meta.drawing='First sheet · Check index';
 if(page.pageNumber<=4){
  const index=texts.map(t=>t.str.trim()).join(' ').replace(/\s+/g,' ');
  if(/(?:sheet index|index of (?:sheets|drawings)|drawing index|sheet list|\bindex\b)/i.test(index)){
   meta.listed=[...index.matchAll(/\b(?:sheet\s+)?([a-z]{0,3}[-.]?\d{1,3}(?:\.\d+)?)\s*(?:[:–-]\s*|\s+)(?:overall (?:site )?plan|lot layout|subdivision plat)\b/gi)].map(m=>m[1].toUpperCase()).filter(k=>codes.test(k)).slice(0,8);
  }
 }
 return meta;
}
function checkIndex(sheets){
 const keys=new Set(sheets.map(s=>s.pdfIntake?.code?.toUpperCase()));
 const missing=[...new Set(sheets.flatMap(s=>s.pdfIntake?.listed||[]))].filter(k=>!keys.has(k));
 const layout=sheets.some(s=>['plat','overall','layout'].includes(s.pdfIntake?.kind));
 for(const s of sheets){
  const m=s.pdfIntake;
  if(m?.primary&&m.kind==='overall'&&m.run>=8&&sheets.some(o=>o!==s&&o.pdfIntake?.run>=8&&['grading','road','utility','drainage'].includes(o.pdfIntake.kind))){
   m.secondary=true;m.feetPerInch=null;
  }
 }
 for(const s of sheets)if(s.pdfIntake?.secondary){
  s.pdfIntake.indexNote=missing.length?'Index entry '+missing.join(', ')+' could not be located. ':!layout?'No overall lot plan or plat identified. Check the cover index. ':'';
 }
}
async function checkSecondary(host,s,page,info,state,onProgress){
 const project=host.project(),all=project.sheets;
 const refs=[];
 for(const other of host.project().sheets){
  const m=other.pdfIntake;
  const foreign=other.source!==s.source;
  if(!m||!foreign&&other.page===s.page||foreign&&(!s.pdfIntake.key||m.key!==s.pdfIntake.key)||m.key&&s.pdfIntake.key&&m.key!==s.pdfIntake.key||m.labelCount<8||!['lighting','landscape','utility','drainage','road','grading','plat','layout','overall'].includes(m.kind))continue;
  const doc=await host.sourceDoc(project.sources[other.source]);
  const link=state(other);if(!link.info){
    try{const p=await doc.getPage(other.page);await host.inspect(other,p);}
    catch{continue;}
  }
  refs.push({page:other.page,source:other.source,foreign,date:m.date,kind:m.kind,code:m.code,info:link.info,rate:m.printed||m.feetPerInch,load:()=>doc.getPage(other.page)});
 }
 const audit=await auditOutlines(page,host.pdfLib(),info,refs.filter(r=>!r.foreign),onProgress,host.simplePolygon);
 return compareSources(host,s,page,info,audit,refs,all,onProgress);
}

return {describePlan: describePlan, checkIndex: checkIndex, checkSecondary: checkSecondary};
})();

// takeoff-plan-review.mjs
const __acf58_14 = (() => {
const evaluateArea = __acf58_9.evaluateArea;
const polyArea = __acf58_8.polyArea;


const fmt=n=>Math.round(n).toLocaleString('en-US');
const acres=v=>(v/43560).toFixed(2);
const cssColor='#116b5c';
function planReview(s,a,available,accept){
 const dlg=document.createElement('dialog');
 dlg.id='acCheck';dlg.setAttribute('aria-labelledby','acCheckTitle');
 dlg.innerHTML='<header><div><small id="acCheckCode"></small><h2 id="acCheckTitle">Review outlines</h2></div><button id="acDone" autofocus>Done</button></header>'+
 '<div class="pcBody"><section><div class="pcBar"><button id="pcPrev" aria-label="Previous lot">‹</button><select id="pcLot" aria-label="Inspect lot"></select><button id="pcNext" aria-label="Next lot">›</button><label><input id="pcLines" type="checkbox" checked> Outlines</label></div>'+
 '<div class="pcMap"><canvas id="pcCanvas" aria-label="Plan with proposed property lines"></canvas></div><div class="pcKey"><b id="pcTitle"></b><span id="pcText"></span></div></section>'+
 '<aside><div class="pcScroll"><h3 id="pcCount"></h3><p id="pcSources"></p><p id="pcMissing" hidden></p><div id="pcFlags"></div>'+
 '<div id="pcWarning"><b id="pcScaleTitle">Verify scale</b><p id="pcScaleText"></p></div>'+
 '<label class="pcRate">Working scale (ft per inch)<input type="number" min="0.01" max="10000" inputmode="decimal" step="any" id="pcRate"></label>'+
 '<div class="pcTotal"><span>Estimated lot area</span><b id="pcArea"></b></div>'+
 '<h3 id="pcCompare">Check against the cover</h3><p id="pcPrinted" hidden></p><div class="pcCols"><label>Lot count<input id="pcExpected" type="number" inputmode="numeric" min="1" step="1" placeholder="Optional"></label>'+
 '<label>Lot area (acres)<input type="number" min="0.0001" inputmode="decimal" step="any" id="pcAcres" placeholder="Optional"></label></div>'+
 '<p id="pcDelta" role="status"></p><div class="pcExamples" id="pcExamples"></div><p id="pcIndex"></p>'+
 '</div><div class="pcFooter"><label><input type="checkbox" id="pcAgree"><span id="pcConsent">I checked the scale and outlines for preliminary use.</span></label><button id="pcAccept" class="primary" disabled>Review setbacks</button></div></aside></div>';
 const q=id=>dlg.querySelector('#'+id),m=s.pdfIntake;
 const matched=a.lots.filter(c=>c.matched&&!c.conflicting),lots=[...a.lots].sort((x,y)=>x.number-y.number);
 const area=matched.reduce((sum,l)=>sum+polyArea(l.points),0);
 const pageList=a.sources.filter(x=>x.total).map(x=>x.page).sort((x,y)=>x-y);
 const scale=s.scale?s.scale*72:a.rate,conflict=a.rate&&m.printed&&a.rate!==m.printed;
 const warnings=a.rates.filter(r=>(a.rate||m.printed)&&Math.abs(r.rate-(a.rate||m.printed))>.1);
 q('acCheckCode').textContent='File '+(s.source+1)+'  /  Page '+s.page+(m.code?'  /  '+m.code:'')+'  /  '+m.drawing+(m.date?'  /  '+m.date:'');
 q('pcCount').textContent=matched.length+' of '+a.count+' outlines matched';
 const comparisons=a.comparisons.map(x=>'File '+(x.source+1)+' · page '+x.page+(x.date?' ('+x.date+')':'')+' · '+(x.failed?'unavailable':x.matched+' of '+x.compared+' match'));
 q('pcSources').textContent=[pageList.length?'Same file · PDF '+(pageList.length===1?'page ':'pages ')+pageList.join(', '):'',...comparisons,a.unaligned?'Companion drawing could not be aligned.':''].filter(Boolean).join('\n')||'No matching reference sheet found.';
 if(a.cover)q('pcCompare').textContent='Cover · File '+(a.coverSource+1)+' · page '+a.cover.page;
 if(a.printedTotal||a.areaReadFailed||a.coverConflict){
  q('pcPrinted').hidden=false;
  q('pcPrinted').textContent=[a.printedTotal?'Printed areas total '+fmt(a.printedTotal)+' sq ft ('+acres(a.printedTotal)+' acres).':'',a.coverConflict?'Cover figures differ across files.':'',a.areaReadFailed?'Some printed areas could not be checked.':''].filter(Boolean).join(' ');
 }
 if(a.unresolved.length||a.failed.length){
   q('pcMissing').hidden=false;
   q('pcMissing').textContent=(a.unresolved.length?'Held for review · '+a.unresolved.slice(0,18).join(', ')+(a.unresolved.length>18?'…':'')+'. ':'')+(a.failed.length?'Unreadable pages · '+a.failed.join(', '):'');
 }
 q('pcScaleTitle').textContent=conflict?'Scale conflict':warnings.length?'Check conflicting scales':'Confirm the scale';
 q('pcScaleText').textContent=(m.printed?'Title block · '+m.printed+' ft/in. ':'')+(a.rate?(a.basis==='areas'?'Lot areas support ':a.basis==='cover'?'Cover comparison suggests ':'Related sheets suggest ')+a.rate+' ft/in. ':'')+(s.scale?'Using the existing calibration. Recalibrate on the plan to change it.':'Verify with a known dimension before use.');
 q('pcIndex').textContent=(m.indexNote||'')+'Confirm property lines against the plat.';
 const input=q('pcRate'),confirm=q('pcAgree'),select=q('pcLot'),count=q('pcExpected'),total=q('pcAcres'),apply=q('pcAccept');
 if(scale)input.value=String(+scale.toFixed(6));input.readOnly=!!s.scale;input.required=true;
 const byArea=matched.map(l=>({n:l.number,v:polyArea(l.points)})).sort((a,b)=>a.v-b.v);
 const examples=[];
 if(byArea.length>1){
  for(const [name,entry] of [['Smallest',byArea[0]],['Largest',byArea.at(-1)]]){
   const b=document.createElement('button'),value=document.createElement('b');
   b.append(name+' · Lot '+entry.n,value);
   b.onclick=()=>{select.value=String(entry.n);q('pcLines').checked=true;render();};
   q('pcExamples').appendChild(b);examples.push({value,area:entry.v});
  }
 }
 const cached=a.userCover||a.cover||{};count.value=cached.count||'';total.value=cached.total||'';
 const canvas=q('pcCanvas'),g=canvas.getContext('2d'),source=document.querySelector('#paper canvas');
 let paths=[],estimate=null,included=[];
 const status=c=>evaluateArea(c,estimate,a);
 function flags(){
  const blocked=matched.filter(status);
  included=available.filter(c=>!status(c)).map(c=>c.number);
  const node=q('pcFlags');node.replaceChildren();
  if(!blocked.length&&!a.areaCoverage){node.hidden=true;return;}
  node.hidden=false;const b=document.createElement('b');node.append(b);
  b.textContent=(a.areaCoverage&&estimate?matched.filter(c=>c.printedArea&&!status(c)).length+' within 1% of printed area':estimate?'Check areas':'Verify working scale')+(blocked.length?' · '+blocked.length+' held':'');
  for(const c of blocked.slice(0,8)){
   if(!estimate)break;
   const bt=document.createElement('button');bt.textContent='Lot '+c.number;
   bt.onclick=()=>{select.value=String(c.number);q('pcLines').checked=true;render();};
   node.append(bt);
  }
 }
 select.add(new Option('All outlines',''));
 for(const c of lots)select.add(new Option('Lot '+c.number+(c.matched?'':' · Review'),String(c.number)));
 function render(){
  const focus=lots[select.selectedIndex-1],shown=focus?[focus]:lots;
  const coords=shown.flatMap(c=>c.points),xs=coords.map(p=>p[0]),ys=coords.map(p=>p[1]);
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(w<1||h<1||!coords.length)return;
  const dpr=Math.min(2,window.devicePixelRatio||1);
  canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);g.scale(dpr,dpr);
  const xmin=xs.reduce((a,b)=>Math.min(a,b)),ymin=ys.reduce((a,b)=>Math.min(a,b)),xmax=xs.reduce((a,b)=>Math.max(a,b)),ymax=ys.reduce((a,b)=>Math.max(a,b));
  const k=Math.min(w/(xmax-xmin),h/(ymax-ymin))*(focus ? .72 : .93);
  const tx=(w-k*(xmin+xmax))/2,ty=(h-k*(ymin+ymax))/2;
  g.fillStyle='white';g.fillRect(0,0,w,h);
  g.drawImage(source,tx,ty,k*a.width,k*a.height);
  const overlay=q('pcLines').checked;
  if(overlay){g.fillStyle=focus?'#ffffff8c':'#ffffffc7';g.fillRect(0,0,w,h);}
  paths=[];
  for(const c of lots){
   const p=new Path2D();for(const [x,y] of c.points)p.lineTo(tx+k*x,ty+k*y);p.closePath();
   paths.push([c,p]);if(!overlay)continue;
   const color=status(c)?'#bd5714':cssColor,chosen=c===focus;
   g.fillStyle=color+(chosen?'33':focus?'0c':'22');g.strokeStyle=color+(focus&&!chosen?'88':'ff');
   g.lineWidth=chosen?3:focus?1.25:1;g.fill(p);g.stroke(p);
  }
  if(overlay){
   g.textAlign='center';g.textBaseline='middle';g.lineJoin='round';g.lineWidth=3;g.strokeStyle='white';
   g.font='bold '+(focus?17:Math.max(9,Math.min(14,h/40,w/54)))+'px system-ui';
   if(focus&&estimate){
    // Dimension individual straight segments only. A row of short curve
    // chords is deliberately left alone instead of showing a spurious width.
    const pts=focus.points;
    g.save();g.font='bold 14px system-ui';g.lineWidth=5;g.fillStyle='#0c3e56';
    for(let j=0;j<pts.length;j++){
     const [x,y]=pts[j],[u,v]=pts[(j+1)%pts.length],dx=u-x,dy=v-y,d=Math.hypot(dx,dy);
     const label=(d*estimate).toFixed(1)+' ft';
     if(d*k<g.measureText(label).width+35)continue;
     g.save();
     g.translate(tx+k*(x+u)/2+14*dy/d,ty+k*(y+v)/2-14*dx/d);
     let angle=Math.atan2(dy,dx);if(angle>Math.PI/2)angle-=Math.PI;if(angle< -Math.PI/2)angle+=Math.PI;
     g.rotate(angle);g.strokeText(label,0,0);g.fillText(label,0,0);g.restore();
    }
    g.restore();
   }
   for(const c of shown){
    const [x,y]=c.center;g.fillStyle=status(c)?'#863700':'#084c45';
    g.strokeText(String(c.number),tx+k*x,ty+k*y);g.fillText(String(c.number),tx+k*x,ty+k*y);
   }
  }
  q('pcTitle').textContent=focus?'Lot '+focus.number+(estimate?' · Est. '+fmt(polyArea(focus.points)*estimate**2)+' sq ft':''):'Preliminary outlines';
  if(focus){
   const reason=status(focus);
   q('pcTitle').style.color=reason?'#9b4309':'';
   if(focus.printedArea)q('pcTitle').textContent+=' · Printed '+fmt(focus.printedArea)+' sq ft';
   const pages=[...focus.checks].sort((x,y)=>x-y);
   const diff=estimate&&focus.printedArea?Math.round(polyArea(focus.points)*estimate**2-focus.printedArea):null;
   const printed=diff===null?'':diff===0?'Areas agree to 1 sq ft. ':fmt(Math.abs(diff))+' sq ft '+(diff>0?'above':'below')+' printed area. ';
   q('pcText').textContent=printed+(reason?reason+' · Held from placement.':(pages.length?'Matched on PDF '+(pages.length>1?'pages ':'page ')+pages.join(', ')+'. ':'')+(focus.also?.length?'Matches companion file.':''));
  }else{
   q('pcTitle').style.color='';
   q('pcText').textContent='Tap a lot to inspect it. Amber outlines stay out of placement.';
  }
 }
 function change(i){select.selectedIndex=(i+lots.length+1)%(lots.length+1);render();}
 q('pcNext').onclick=()=>change(select.selectedIndex+1);q('pcPrev').onclick=()=>change(select.selectedIndex-1);
 select.onchange=q('pcLines').onchange=render;
 canvas.onclick=ev=>{
  const rect=canvas.getBoundingClientRect(),x=(ev.clientX-rect.left)*canvas.width/rect.width,y=(ev.clientY-rect.top)*canvas.height/rect.height;
  const hit=paths.find(([,p])=>g.isPointInPath(p,x,y));
  change(hit&&String(hit[0].number)!==select.value?lots.indexOf(hit[0])+1:0);
 };
 function update(){
  estimate=s.scale||(input.validity.valid?input.valueAsNumber/72:null);
  for(const ex of examples)ex.value.textContent=estimate?fmt(ex.area*estimate**2)+' sq ft':'—';
  const value=estimate?area*estimate**2:null;
  q('pcArea').textContent=value?acres(value)+' acres':'—';
  const diff=value&&total.value?Math.round(value-total.valueAsNumber*43560):null;
  const valid=[input,total,count].every(x=>x.validity.valid);
  const delta=q('pcDelta'),notes=[];
  if(count.value)notes.push(count.valueAsNumber===matched.length?'Lot count matches.':matched.length+' matched vs '+count.value+' listed.');
  if(diff!==null&&total.value){
   notes.push(diff?'Outlines are '+fmt(Math.abs(diff))+' sq ft '+(diff>0?'above':'below')+' the cover.':'Lot area matches within 1 sq ft.');
   const d=a.printedTotal?Math.round(a.printedTotal-total.valueAsNumber*43560):0;
   if(d)notes.push('Printed areas are '+fmt(Math.abs(d))+' sq ft '+(d>0?'above':'below')+'.');
  }
  const alert=!!diff||!!count.value&&count.valueAsNumber!==matched.length;
  delta.textContent=!valid?'Enter valid positive values.':notes.join(' ')||'Use the lot area only, excluding roads and open space.';
  delta.classList.toggle('warn',alert||!valid);
  flags();
  apply.textContent=included.length?'Review setbacks · '+included.length+' lots':'Review setbacks';
  q('pcConsent').textContent=!included.length?'No new matched outlines to add.':alert?'I checked the scale, outlines and differences for preliminary use.':'I checked the scale and outlines for preliminary use.';
  confirm.disabled=!included.length||!estimate||!valid;
  apply.disabled=confirm.disabled||!confirm.checked;
  a.userCover={total:total.value,count:count.value};
 }
 for(const field of [input,count,total])field.oninput=()=>{confirm.checked=false;update();if(field===input)render();};
 confirm.onchange=update;
 q('acDone').onclick=()=>dlg.close();
 apply.onclick=()=>{
  update();if(apply.disabled)return;
  dlg.close();accept({included,comparisons:a.comparisons,held:matched.filter(status).map(c=>c.number),printedTotal:a.printedTotal,scale:estimate,coverLots:count.valueAsNumber||null,coverAcres:total.valueAsNumber||null,outlineArea:area*estimate**2});
 };
 document.body.append(dlg);dlg.showModal();update();render();
 const ro=new ResizeObserver(render);ro.observe(canvas);
 dlg.onclose=()=>{ro.disconnect();canvas.width=canvas.height=1;dlg.remove();};
}

return {planReview: planReview};
})();

// takeoff-yard-reader.mjs
const __acf58_15 = (() => {
const sheetText = __acf58_16;


const roles=[
 ['street','street[ -]side|side[ -]street|exterior side|corner side|side[ (]+(?:street|exterior)\\)?'],
 ['front','front'],['rear','rear'],['a','side a|left side'],['b','side b|right side'],
 ['both','interior sides?|sides?(?:[ (]+(?:interior|each)\\)?)?']
];
const prefix='(?:(?:min(?:imum)?\\.?|required|residential|building|yard)\\s+)*';
const unit='(?:feet|foot|ft\\.?)';
const units='(?:\\(\\s*'+unit+'\\s*\\)|\\[\\s*'+unit+'\\s*\\]|in\\s+'+unit+')';
const header=new RegExp('^'+prefix+'(?:setbacks?|yards?)(?: (?:schedule|requirements|distances))?\\s*:?\\s*('+units+')?\\s*:?$','i');
const labels=roles.map(([key,r])=>[key,new RegExp('^'+prefix+'(?:(?:yards?|setbacks?)\\s*[:–-]?\\s*)?(?:'+r+')(?: (?:yard|building|setbacks?|minimum|min\\.?|required|line|width|depth|each|yards))*\\s*('+units+')?\\s*[.:=–-]*$','i')]);
const dim=/^(\d{1,3}(?:\.\d+)?)\s*(?:(feet|foot|ft\.?|['′’])(?:\s*[-–]?\s*(\d{1,2}(?:\.\d+)?)\s*(?:["″”]|in\.?|inch(?:es)?))?)?(?:\s+(?:each|minimum|min\.?|\(each\)|\(min\.?\)))?\s*[.;]?$/i;
// Only an explicit role within one unqualified yard schedule can supply a value.
// Do not treat a local restriction, a note about a particular lot or a second
// product's dimensions as defaults for the whole community.
const restricted=/\b(?:except(?:ion|ions)?|only|unless|specific|perimeter|buffer|easement|wetlands?|vegetated|flood(?:plain)?|garage|porch|decks?|accessory|detached garage|nonresidential|commercial|townhomes?|townhouses?|multifamily|fences?|pools?|proposed|existing|variance|waiver|reduced|reverse frontage|corner lots?|through lots?|interior lots?|end units?|lots?\s*(?:no\.?\s*|#\s*)?\d+|phase\s+[a-z0-9]+|section\s+\d+|type\s+[a-z0-9]+|block\s+[a-z0-9]+|zoning district)\b/i;
function rowsOf(items,rotation){
 // Rotate baselines into upright sheet space (positive Y up). Offsets are
 // immaterial for row grouping. Never concatenate text from different axes.
 const t=-rotation*Math.PI/180,c=Math.cos(t),s=Math.sin(t);
 const rows=new Map();
 for(const item of items){
  const [a,b,d,e,x,y]=item.transform,h=Math.max(1,Math.hypot(d,e));
  const dx=c*a-s*b;
  if(dx<=0||Math.abs(s*a+c*b)>.05*dx)continue;
  const X=c*x-s*y,Y=Math.round((s*x+c*y)*2)/2;
  if(!rows.has(Y))rows.set(Y,[]);
  rows.get(Y).push({x:X,end:X+Math.abs(item.width||0),h,text:item.str.trim()});
 }
 const lines=[];
 for(const [y,row] of rows){
  row.sort((a,b)=>a.x-b.x);
  let line;
  for(const token of row){
   if(!line||token.x-line.end>Math.max(40,12*token.h)){
    line={x:token.x,y,h:token.h,text:''};lines.push(line);
   }
   line.text+=(line.text?' ':'')+token.text;line.end=token.end;
   (line.cells??=[]).push(token);
  }
 }
 for(const r of lines)r.text=r.text.replace(/\.{2,}/g,' ').replace(/\s+/g,' ').trim();
 return lines.sort((a,b)=>b.y-a.y||a.x-b.x);
}
function role(text){
 for(const [key,re] of labels){
  const m=re.exec(text);
  if(m)return {key,feet:!!m[1]};
 }
}
function distance(text,feet){
 const m=dim.exec(text);
 if(!m||(!m[2]&&!feet)||Number(m[3]||0)>=12||(m[3]&&m[1].includes('.')))return;
 return Number(m[1])+Number(m[3]||0)/12;
}
function yardMentions(items,sheet,rotation=0){
 const result=[],rows=rowsOf(items,rotation);
 const near=(r,h)=>r.y<h.y&&h.y-r.y<=11*h.h&&Math.abs(r.x-h.x)<=6*h.h;
 const context=[];
 function add(key,value,text){
  for(const name of key==='both'?['a','b']:[key])result.push({key:name,value,sheet,text});
 }
 for(const row of rows){
  const line=row.text;
  if(!line)continue;
  const head=header.exec(line);
  if(head){
   const scoped=context.some(c=>c.blocked&&near(row,c)&&c.y-row.y<=3*c.h);
   context.unshift({...row,feet:!!head[1],blocked:scoped});continue;
  }
  if(restricted.test(line)||(/(?:setbacks?|yards?)\b/i.test(line)&&!/\d/.test(line)&&!row.cells.every(c=>role(c.text)))){
   context.unshift({...row,blocked:true});continue;
  }
  const h=context.find(c=>near(row,c));
  if(h?.blocked)continue;
  if(!/\d/.test(line)){
   // A horizontal table is safe only with a yard heading, one aligned
   // value per named column and no extra cells denoting another lot type.
   if(h&&row.cells.length>1){
    const names=row.cells.map(c=>role(c.text));
    if(names.every(Boolean)&&new Set(names.map(n=>n.key)).size===names.length){
     const next=rows.find(r=>r.y<row.y&&row.y-r.y<3*row.h&&Math.abs(r.x-row.x)<4*row.h);
     if(!next||next.cells.length!==names.length)continue;
     if(rows.some(r=>r.y<next.y&&next.y-r.y<3*row.h&&Math.abs(r.x-next.x)<4*row.h&&/\d/.test(r.text)))continue;
     const found=next.cells.map((cell,i)=>{
      const headerCell=row.cells[i];
      const aligned=Math.abs(cell.x-headerCell.x)<1.5*row.h ||
       Math.abs(cell.x+cell.end-headerCell.x-headerCell.end)<2*row.h;
      return aligned?distance(cell.text,h.feet||names[i].feet):null;
     });
     if(found.every(v=>v!=null))found.forEach((v,i)=>add(names[i].key,v,h.text+' · '+row.cells[i].text+' '+next.cells[i].text));
    }
   }
   continue;
  }
  const parts=line.split(/\s*[;|]\s*|,\s*(?=(?:rear|side|front|street|interior|corner|exterior|left|right)\b)/i);
  let heading=h;
  const intro=parts[0].match(/^(.+?):\s*(.+)$/),embedded=intro&&header.exec(intro[1]);
  if(embedded){heading={text:intro[1],feet:!!embedded[1]};parts[0]=intro[2];}
  const matches=[];
  for(const part of parts){
   if(!part.trim())continue;
   const m=part.trim().match(/^([^\d]+?)(\d.*)$/);
   if(!m||/[:=]\s*-\s*$/.test(m[1])||/\s-$/.test(m[1]))break;
   const label=role(m[1].trim());
   if(!label||(!heading&&!/\b(?:yards?|setbacks?)\b/i.test(part)))break;
   const value=distance(m[2],label.feet||heading?.feet);
   if(value==null)break;
   matches.push([label.key,value,heading?heading.text+' · '+part:part]);
  }
  if(matches.length===parts.filter(p=>p.trim()).length)for(const match of matches)add(...match);
 }
 return result;
}
function resolveYards(mentions){
 const values={};
 for(const found of mentions){
  const key=found.key,group=values[key]??={sources:[],value:found.value};
  if(!group.sources.some(s=>s.sheet===found.sheet&&s.text===found.text))group.sources.push(found);
  if(found.value!==group.value)group.value=null;
 }
 return values;
}
async function readProjectYards(project,sourceDoc,onProgress){
 const found=[];let missed=0,done=0;
 const pages=project.sheets.filter(s=>project.sources[s.source]?.type==='pdf');
 for(const s of pages){
  onProgress(++done,pages.length);
  try{
   const doc=await sourceDoc(project.sources[s.source]),page=await doc.getPage(s.page);
   const code=s.pdfIntake?.code;
   const detail=code?'Sheet '+code:s.title&&!/^page\s+\d+$/i.test(s.title)?s.title:'';
   const label='Page '+s.page+(detail?' · '+detail:'');
   found.push(...yardMentions(await sheetText(page),label,page.rotate||0));
  }catch{missed++;}
 }
 return {values:resolveYards(found),missed};
}

return {yardMentions: yardMentions, resolveYards: resolveYards, readProjectYards: readProjectYards};
})();

// takeoff-intake.mjs
const __acf58_4 = (() => {
const drawingYards = __acf58_5.drawingYards;
const ranges = __acf58_5.ranges;
const yardProposal = __acf58_5.yardProposal;
const evaluateArea = __acf58_9.evaluateArea;
const describePlan = __acf58_12.describePlan;
const checkIndex = __acf58_12.checkIndex;
const checkSecondary = __acf58_12.checkSecondary;
const planReview = __acf58_14.planReview;
const lotLabels = __acf58_8.lotLabels;
const readProjectYards = __acf58_15.readProjectYards;
const sheetInfo = __acf58_17;
const findLots = __acf58_18;








const $=id=>document.getElementById(id);
const yards=[['front','Front'],['rear','Rear'],['street','Side street'],['a','Side A'],['b','Side B']];
const title=n=>'Lot '+n;
const numberOf=name=>/^(?:lot\s*[#-]?\s*)?0*([1-9]\d*)$/i.exec(name.trim())?.[1];

function planIntake(host){
 const states=new WeakMap();
 const summary=s=>s?.pdfIntake;
 const state=s=>{if(!states.has(s))states.set(s,{});return states.get(s);};
 async function inspect(s,page){
  const info=await sheetInfo(page);
  state(s).info=info;
  s.pdfIntake=await describePlan(page,info,s.pdfIntake||{});
  return info.labelCount;
 }
 function notice(s){
  if(!s||s.lots?.length||host.project().sheets.some(sh=>sh.lots?.length))return;
  const m=s.pdfIntake||{},entry=state(s);
  const warning=(title,detail)=>({title,detail,warn:true});
  const check=entry.audit?describe(entry.audit,m):m.planResult;
  if(entry.error)return warning('Lot check interrupted',entry.error);
  if(!m.primary&&!['overall','layout','plat'].includes(m.kind)&&m.secondary&&m.indexNote)return warning('Overall lot layout not found',m.run>=6?'Page '+s.page+' may help with a preliminary check. For placement, use a PDF with a lot layout or plat.':'Use a PDF with a readable lot layout or plat.');
  if(check)return check;
  if(entry.found&&!entry.found.length||!m.run&&!m.labelCount&&!entry.found?.length)return warning('No usable lot outlines found','The file opened. Check Plan sheets for a numbered layout or use a clearer PDF.');
  const n=entry.found?.length||m.run||m.labelCount;
  return {title:'Check lot boundaries before placement',detail:'Page '+s.page+(m.code?' · Sheet '+m.code:'')+' · '+(entry.found?n+' proposed outlines.':n+' lot numbers. Open Lot fit to check the outlines and scale.'),warn:false};
 }
 function describe(a,m){
  const matched=a.lots.filter(c=>c.matched&&!c.conflicting);
  const held=matched.filter(c=>evaluateArea(c,a.rate/72,a)).map(c=>c.number);
  const conflict=a.rate&&m.printed&&a.rate!==m.printed;
  if(!matched.length)return {title:'No confirmed lot outlines',detail:'Lot numbers alone are insufficient. Check the layout or use a clearer file.',warn:true};
  const flags=[];
  if(!a.rate)flags.push('Confirm the scale');
  else if(conflict)flags.push('Scale conflict · check '+a.rate+' vs '+m.printed+' ft/in');
  if(a.rate&&held.length)flags.push('Held for review · '+held.slice(0,5).join(', ')+(held.length>5?'…':''));
  if(a.unresolved.length)flags.push(a.unresolved.length+' boundaries need review');
  if(a.coverConflict||a.cover&&a.printedTotal&&Math.abs(a.cover.total*43560-a.printedTotal)>218)flags.push('Check cover totals');
  if(a.failed.length||a.areaReadFailed)flags.push('Some checks unavailable');
  return {title:matched.length+' of '+a.count+' outlines matched'+(m.code?' · Sheet '+m.code:''),detail:flags.join('  •  ')||'Review the lot lines and scale before testing homes.',warn:!!flags.length};
 }
 async function checkPrimary(s,page){
  const e=state(s);if(!e.info)await inspect(s,page);
  e.found=(await findLots(page,host.pdfLib(),e.info)).filter(c=>host.simplePolygon(c.points));
  e.show=true;return e.found.length;
 }
 async function preflight(p,s,progress){
  if(!s?.pdfIntake?.secondary||!eligible(s))return null;
  const e=state(s),m=s.pdfIntake;
  const page=await (await host.sourceDoc(p.sources[s.source])).getPage(s.page);
  if(!e.info)await inspect(s,page);
  const result=await checkSecondary({...host,project:()=>p,inspect},s,page,e.info,state,text=>progress('Checking plan',text));
  const {width,height}=page.getViewport({scale:1});
  result.width=width;result.height=height;result.fileCount=p.sources.length;
  const centers=new Map(lotLabels(e.info).map(l=>[l.n,l.p]));
  for(const c of result.lots)c.center=centers.get(c.number);
  e.audit=result;e.found=result.lots.filter(c=>c.matched&&!c.conflicting);e.show=true;
  e.hold=e.found.filter(c=>evaluateArea(c,result.rate/72,result)).length;
  m.planResult=describe(result,m);page.cleanup?.();
  return {matches:e.found.length,ready:e.found.length-e.hold,detail:m.planResult.detail,title:m.planResult.title};
 }
 async function scan(s){
  const src=host.project().sources[s.source];if(src.type!=='pdf')return;
  const entry=state(s);entry.error='';
  let step='open the PDF page';
  const label=s.pdfIntake?.code||s.title;
  host.say('Reading '+label+'…');
  try{
   const page=await (await host.sourceDoc(src)).getPage(s.page);
   step='read the lot numbers';
   if(!entry.info){await inspect(s,page);checkIndex(host.project().sheets.filter(other=>other.source===s.source));}
   step='read the boundary lines';
   host.say('Reading numbered lots and linework on '+label+'…');
   if(s.pdfIntake.secondary){
    if(!eligible(s)){update();host.say('Choose a numbered layout or grading plan.');return 0;}
    step='compare the property lines';
    const report=text=>{if(host.sheet()===s){host.say(text);$('intakeMessage').textContent=text;}};
    report('Checking the linework and reading related pages…');
    const a=await checkSecondary({...host,inspect},s,page,entry.info,state,report);
    const {width,height}=page.getViewport({scale:1});
    a.width=width;a.height=height;a.fileCount=host.project().sources.length;
    const labels=new Map(lotLabels(entry.info).map(l=>[l.n,l.p]));
    for(const c of a.lots)c.center=labels.get(c.number);
    entry.audit=a;entry.found=a.lots.filter(c=>c.matched&&!c.conflicting);
    entry.hold=entry.found.filter(c=>evaluateArea(c,s.scale||a.rate/72,a)).length;
   }else entry.found=(await findLots(page,host.pdfLib(),entry.info)).filter(c=>host.simplePolygon(c.points));
   entry.show=true;
   if(entry.found.length&&!s.pdfIntake.kind)s.pdfIntake.kind='numbered';
   host.say(entry.audit?'Plan check complete. No lots added.':entry.found.length?'Finished reading the numbered outlines on '+label+'.':'Finished checking '+label+'.');
  }catch(error){
   entry.found=null;entry.audit=null;entry.show=false;
   entry.error='Could not '+step+' on '+label+'. Try checking the sheet again.';
   console.warn('Lot outline reader:',step,error);
   host.say(entry.error);
  }
  update();host.paint();return entry.found?.length||0;
 }
 function unused(s){
  const existing=new Set(host.project().sheets.flatMap(sh=>(sh.lots||[]).map(l=>numberOf(l.name))));
  return (states.get(s)?.found||[]).filter(c=>!existing.has(String(c.number)));
 }
 const eligible=s=>['overall','grading','utility','road','drainage'].includes(s.pdfIntake.kind)&&s.pdfIntake.run>=6;
 function update(){
  const s=host.sheet(),panel=$('sheetIntake');
  panel.hidden=!s||!summary(s)||!host.lotActive();
  if(panel.hidden)return;
  const e=state(s),printed=summary(s).feetPerInch;
  if(e.audit&&e.audit.fileCount!==host.project().sources.length){e.audit=e.found=null;e.show=false;}
  const free=unused(s);
  $('intakeHeading').textContent=(summary(s).code||s.title)+' · Plan review';
  $('readScale').hidden=!!s.scale||!Number.isFinite(printed)||printed<=0;
  $('readScale').textContent='Use printed scale · 1″ = '+printed+'′';
  $('readScale').disabled=host.unavailable();
  $('readLots').hidden=!!e.found||(!e.error&&s.pdfIntake.reviewed===true);
  $('readLots').disabled=host.unavailable();
  $('communityYards').hidden=!s.lots?.length;
  $('communityYards').disabled=host.unavailable();
  $('useLots').hidden=!free.length;
  $('useLots').disabled=!s.scale||host.unavailable();
  $('useLots').textContent='Add '+free.length+' outline'+(free.length===1?'':'s')+' for review';
  $('outlineVisibility').hidden=!free.length;
  $('previewLots').checked=e.show!==false;
  const m=s.pdfIntake;
  $('openCheck').hidden=true;
  $('readLots').textContent='Find lot outlines';
  $('readLots').classList.toggle('primary',!!m.secondary);
  panel.classList.toggle('acSecondary',!!m.secondary);
  if(m.secondary){
   const a=e.audit,done=m.reviewed&&s.lots?.length;
   $('useLots').hidden=$('readScale').hidden=true;
   $('readLots').textContent=a?'Recheck plan':'Check plan';
   $('readLots').hidden=!eligible(s)||!!(a&&(free.length||done));
   $('openCheck').hidden=!a?.lots.length;
   $('openCheck').disabled=host.unavailable();
   $('outlineVisibility').hidden=!!done||!free.length;
   $('intakeHeading').textContent=(m.code?'Sheet '+m.code:'Page '+s.page)+' · '+m.drawing+(a&&!done?' · '+e.found.length+' of '+a.count+' outlines matched':'');
   const note=done?'Preliminary outlines added. Confirm the lot lines and yard assignments against the plat.':
    !eligible(s)?'Use a lot layout or grading plan with numbered lots, or calibrate and trace a boundary.':
    !a?(m.indexNote||'')+'Compare the '+m.run+' lot numbers and boundaries with other sheets.':
    (a.rate&&m.printed&&a.rate!==m.printed?'Scale conflict. Title block reads '+m.printed+' ft/in. Related sheets suggest '+a.rate+' ft/in. ':'Check the scale and outlines against your plat. ')+
    (a.unresolved.length?a.unresolved.length+' unconfirmed. ':'')+(a.failed.length?'Some references could not open. ':'')+(e.hold&&a.rate?e.hold+' held for area review. ':'')+'No lots added.';
   $('intakeMessage').textContent=e.error||note;
   return;
  }
  const message=e.error||(
   e.found?(free.length?free.length+' proposed lot outlines. Check the dashed outlines against the property lines.':
    e.found.length?'The numbered outlines found here are already in this community.':
    e.info?.labelCount?'Lot numbers were found, but no matching closed boundaries were recognized. You can trace a lot from the plan.':'No group of readable lot numbers was found. You can trace a lot from the plan.') :
   s.pdfIntake.reviewed?'Outlines added. Select a lot to review its boundary and yard assignments.':'Read the numbered outlines on this sheet or trace a lot.');
  $('intakeMessage').textContent=message+(!s.scale?(printed?' Confirm the printed scale or calibrate with a known dimension.':' Set sheet scale with a known dimension.'):'');
 }
 function draw(unit){
  const s=host.sheet(),e=states.get(s);if(!e?.show)return;
  if(e.audit&&!s.pdfIntake.reviewed){
   for(const c of e.audit.lots){
    const color=evaluateArea(c,s.scale||e.audit.rate/72,e.audit)?'#a0560b':'#006c59';
    host.node('polygon',{points:c.points.map(p=>p.join(',')).join(' '),fill:color,'fill-opacity':.11,stroke:color,'stroke-width':1.3*unit,'pointer-events':'none'});
   }
   return;
  }
  for(const c of unused(s))host.node('polygon',{points:c.points.map(p=>p.join(',')).join(' '),fill:'none',stroke:'#285d8c','stroke-dasharray':4*unit+' '+3*unit,'stroke-width':1.5*unit,'pointer-events':'none'});
 }
 $('readLots').onclick=()=>host.run(()=>scan(host.sheet()));
 $('readScale').onclick=()=>{
  const s=host.sheet(),feet=summary(s)?.feetPerInch;
  if(!s||s.scale||!Number.isFinite(feet)||feet<=0||host.unavailable())return;
  s.scale=feet/72;host.changeScale();host.touch();host.paint();host.say('Using the printed scale of 1″ = '+feet+'′ on '+(summary(s).code||s.title)+'.');
 };
 $('previewLots').onchange=()=>{state(host.sheet()).show=$('previewLots').checked;host.paint();};
 const form=$('yardReviewForm'), fields=$('intakeYards'), evidence={}, edited=new Set();
 let addMode=false, dialogRun=0, staged=null,dialogSheet;
 $('openCheck').onclick=()=>{
  const s=host.sheet();if(!s||host.unavailable())return;
  const e=state(s);if(!e.audit)return;
  planReview(s,e.audit,unused(s),approval=>{
   if(s===host.sheet()&&unused(s).length&&!host.unavailable())openYards(true,approval);
  });
 };
 let yardBusy=false,dialogProject,proposals={},groupChoices=[];
 const agree=$('yrAgree');
 function syncReview(){
  const complete=!yardBusy&&yards.every(([key])=>{
   const input=form.elements[key];return Number.isFinite(input.valueAsNumber)&&input.validity.valid;
  });
  for(const choice of groupChoices){
   const enabled=['a','b'].every(key=>form.elements[key].valueAsNumber===choice.common);
   if(!enabled)choice.box.checked=false;
   choice.box.disabled=!enabled;
  }
  agree.disabled=!complete;
  $('saveYards').disabled=!complete||!agree.checked;
 }
 function markSource(key){
  const input=form.elements[key],suggestion=proposals[key],note=evidence[key];
  const changed=edited.has(key),saved=dialogProject?.intakeYards?.[key]!=null;
  const different=suggestion?.value!=null&&input.valueAsNumber!==suggestion.value;
  const origin=changed?'Edited':saved?'Saved':suggestion?.kind||'';
  input.dataset.origin=origin;
  note.dataset.warn=different||suggestion?.warn?'yes':'no';
  note.textContent=[origin,suggestion?.text,different?'Check entry':''].filter(Boolean).join(' · ');
 }
 for(const [key,label] of yards){
  const wrapper=document.createElement('label'),input=document.createElement('input'),note=document.createElement('small');
  input.name=key;input.required=true;input.type='number';input.step='any';input.min='0';input.inputMode='decimal';
  input.oninput=()=>{edited.add(key);agree.checked=false;markSource(key);syncReview();};
  evidence[key]=note;wrapper.append(label+' (ft)',input,note);fields.append(wrapper);
 }
 agree.onchange=syncReview;
 function inheritsSides(lot){
  return lot.needsPlanReview&&lot.preset==='custom'&&['a','b'].every(key=>
   lot.rules?.[key]===dialogProject.intakeYards?.[key]&&!lot.yardOverrides?.includes(key));
 }
 function offerWider(g,drawing){
  if(!['a','b'].every(key=>proposals[key]?.value===drawing.values[key]))return;
  const unreviewed=addMode?g.lots:(dialogSheet.lots||[]).filter(inheritsSides).map(l=>Number(numberOf(l.name))).filter(n=>g.lots.includes(n));
  if(!unreviewed.length)return;
  const label=document.createElement('label'),box=document.createElement('input');
  box.type='checkbox';box.onchange=()=>{agree.checked=false;syncReview();};
  label.append(box,'Use the measured '+g.feet+' ft on both sides of '+(unreviewed.length>1?'Lots ':'Lot ')+ranges(unreviewed)+' only.');
  $('yrGroups').hidden=false;$('yrGroups').append(label);
  groupChoices.push({box,feet:g.feet,lots:new Set(unreviewed),common:drawing.values.a});
 }
 function reviewEvidence(scan,drawing){
  const missing=yards.filter(([key])=>proposals[key].warn).length;
  const status=$('yardSource'),checks=[];
  const any=Object.keys(scan.values).length;
  const messages=[];
  if(scan.missed)messages.push('Could not read '+scan.missed+' sheet'+(scan.missed===1?'':'s')+'. Automatic entry paused.');
  if(any)messages.push('Check the cited plan notes.');
  if(drawing){
   messages.push('On '+drawing.source+', '+drawing.support+' of '+drawing.total+' lots show the same four offsets. Verify measured setbacks against the plat.');
   for(const g of drawing.wider){
    const prior=groupChoices.length;
    offerWider(g,drawing);
    if(prior===groupChoices.length)checks.push('Lots '+ranges(g.lots)+' show about '+g.feet+' ft on both sides. Check separately.');
   }
   if(addMode&&staged)for(const c of drawing.held)checks.push('Lot '+c.number+' stays on hold. Its apparent street side measures about '+c.feet+' ft.');
   if(drawing.exceptions.length){
    $('yrMore').hidden=false;
    $('yrDetail').textContent='Lots '+ranges(drawing.exceptions)+' have a different or incomplete pattern. Check the street side, easements and any special building lines on the plan before placement.';
   }
  }else if(!any&&!scan.missed)messages.push('No clear setback schedule or repeated dashed lines found. Enter values from the plan or plat.');
  if(missing&&missing<5)messages.push('Check the fields marked in amber.');
  status.dataset.warn=missing?'yes':'no';
  status.textContent=messages.join(' ');
  if(checks.length){$('yrChecks').textContent=checks.join(' ');$('yrChecks').hidden=false;}
 }
 async function openYards(add,approval=null){
  const s=host.sheet(),p=host.project();if(host.unavailable()||!s||!(s.scale||approval?.scale))return;
  if(add&&s.pdfIntake.secondary&&!approval)return;
  staged=approval;dialogSheet=s;dialogProject=p;
  const run=++dialogRun,scale=approval?.scale||s.scale;
  const active=()=>run===dialogRun&&host.project()===p&&host.sheet()===s&&$('yardReview').open;
  addMode=add;edited.clear();proposals={};yardBusy=true;agree.checked=false;
  groupChoices=[];$('yrGroups').replaceChildren();$('yrGroups').hidden=true;
  for(const [key] of yards){form.elements[key].value=p.intakeYards?.[key]??'';markSource(key);}
  syncReview();
  $('saveYards').textContent=add?(staged?'Add '+staged.included.length+' preliminary outlines':'Add outlines and see overview'):'Save setbacks';
  $('yrSheet').textContent='Page '+s.page+(s.pdfIntake?.code?' · Sheet '+s.pdfIntake.code:'')+' · '+Math.round(scale*7200)/100+' ft/in';
  $('yardReviewTitle').textContent=add?'Confirm preliminary setbacks':'Review community setbacks';
  $('yrChecks').hidden=$('yrMore').hidden=true;$('yrMore').open=false;
  $('yrChecks').textContent=$('yrDetail').textContent='';
  $('yrEffect').textContent='Changes apply to new and unreviewed lots using community values. Individual adjustments stay in place.';
  $('yardSource').dataset.warn='no';$('yardSource').textContent='Checking this plan for setbacks…';
  $('yardReview').showModal();$('yrScroll').scrollTop=0;
  const sheets=p.sheets.filter(sh=>sh.source===s.source);
  let scan={values:{},missed:sheets.length||1},drawing=null;
  try{
   scan=await readProjectYards({sources:p.sources,sheets},src=>{
    if(!active())throw Error('Review closed');
    return host.sourceDoc(src);
   },(i,total)=>{if(active())$('yardSource').textContent='Reading setback notes · sheet '+i+' of '+total;});
  }catch{/* Unreadable sheets require manual review. */}
  if(!active())return;
  $('yardSource').textContent='Checking dashed lines and street sides…';
  try{
   const saved=(s.lots||[]).map(l=>({number:Number(numberOf(l.name)),points:l.points})).filter(l=>l.number);
   const found=states.get(s)?.found;
   const candidates=add?found||[]:saved;
   const included=new Set(approval?.included||(add?unused(s):saved).map(c=>c.number));
   drawing=await drawingYards(host,p,s,candidates,included,scale);
  }catch{/* Written evidence can still be used without a readable drawing. */}
  if(!active())return;
  for(const [key] of yards){
   const proposal=proposals[key]=yardProposal(key,scan,drawing);
   if(proposal.value!=null&&!edited.has(key)&&p.intakeYards?.[key]==null)form.elements[key].value=proposal.value;
   markSource(key);
  }
  reviewEvidence(scan,drawing);yardBusy=false;syncReview();
 }
 $('useLots').onclick=()=>openYards(true);
 $('communityYards').onclick=()=>openYards(false);
 $('cancelYards').onclick=()=>$('yardReview').close();
 form.onsubmit=e=>{
  e.preventDefault();const s=host.sheet(),p=host.project(),rules={};
  if(yardBusy||p!==dialogProject||!$('yardReview').open||!agree.checked||agree.disabled)return;
  for(const [key] of yards){
   const value=form.elements[key].valueAsNumber;if(!Number.isFinite(value)||value<0)return;rules[key]=value;
  }
  if(!s||s!==dialogSheet||host.unavailable())return;
  let candidates=addMode?unused(s):[];
  if(addMode&&s.pdfIntake.secondary){
   if(!staged||!unused(s).length||!(staged.scale>0)||s.scale&&s.scale!==staged.scale)return;
   candidates=candidates.filter(c=>staged.included.includes(c.number)&&!evaluateArea(c,staged.scale,state(s).audit));
   if(!candidates.length||candidates.length!==staged.included.length)return;
   s.scale=staged.scale;s.pdfIntake.preliminary={...staged,matched:candidates.length,pages:state(s).audit.sources.filter(x=>x.total).map(x=>x.page)};
  }
  if(!s.scale)return;
  const selected=groupChoices.filter(g=>g.box.checked&&!g.box.disabled&&rules.a===g.common&&rules.b===g.common);
  function applyGroup(lot,n){
   const match=selected.find(g=>g.lots.has(n));if(!match)return;
   lot.rules.a=lot.rules.b=match.feet;
   lot.yardOverrides=[...new Set([...(lot.yardOverrides||[]),'a','b'])];
  }
  const old=p.intakeYards;
  if(old)for(const sh of p.sheets)for(const lot of sh.lots||[]){
   if(!lot.needsPlanReview||lot.preset!=='custom')continue;
   if(!addMode&&sh===s&&inheritsSides(lot))applyGroup(lot,Number(numberOf(lot.name)));
   for(const [key] of yards)if(lot.rules[key]===old[key]&&!lot.yardOverrides?.includes(key))lot.rules[key]=rules[key];
  }
  if(addMode){
   const lots=s.lots??=[];
   for(const c of candidates){
    const lot={name:title(c.number),points:c.points,roles:c.points.map(()=>'unset'),rules:{...rules},preset:'custom',needsPlanReview:true};
    applyGroup(lot,c.number);lots.push(lot);
   }
   s.pdfIntake.reviewed=true;state(s).show=false;
  }
  p.intakeYards=rules;
  $('yardReview').close();host.touch();host.changeScale();host.showOverview();
 };
 return {notice,preflight,checkPrimary,checkIndex,inspect,scan,draw,update,hasScan:s=>!!states.get(s)?.found};
}

return {planIntake: planIntake};
})();

// takeoff-tool.mjs
const scanOptions = __acf58_2.scanOptions;
const bookmarkSheets = __acf58_3.bookmarkSheets;
const preferredSheet = __acf58_3.preferredSheet;
const sheetLabel = __acf58_3.sheetLabel;
const planIntake = __acf58_4.planIntake;

import {quantitiesAtlas} from './takeoff-atlas.mjs?v=r73';
import {lotStudio} from './takeoff-lot-studio.mjs?v=r72';
import {planWindow,planReferences} from './takeoff-plan-glass.mjs?v=r42';
import {projectHome} from './takeoff-home.mjs?v=r72';
import {drawings, sheetDescription, el} from './takeoff-drawings.mjs?v=r70';
import {scopes, scopeTotals, applyMeasuredSheets, concreteBreakdown, loadConcreteBasis} from './takeoff-scope.mjs?v=r42';


import {openingPanel,lotBookmark} from './takeoff-recovery.mjs?v=r69';
import {communityStore} from './takeoff-communities.mjs?v=r69';
import {lotWorkspace} from './takeoff-lots.mjs?v=r73';
import {modelsOf,validPlans} from './takeoff-fit-models.mjs?v=r42';
import {validDecision} from './takeoff-layout-approval.mjs?v=r73';
import {validLot} from './takeoff-setbacks.mjs?v=lotgauge13';
import {defaults,methods,units,distance,quantities,simplePolygon} from './takeoff-model.mjs';
const $=id=>document.getElementById(id);
const ctx=document.querySelector('#paper canvas').getContext('2d');
const svg=$('marks'), NS='http://www.w3.org/2000/svg';
const fresh=()=>({version:1,name:'',sources:[],sheets:[],items:defaults.map(([name,mode])=>({name,mode,visible:true}))});
let project=fresh(), current=0, draft=null, dirty=false, busy=false, zoom=1, shape=null;
const docs=new Map(), colors=['#a53d1c','#135682','#126349','#883277','#6043a6','#805d05'];
const positive=n=>Number.isFinite(n)&&n>0;
const number=new Intl.NumberFormat('en-US',{maximumFractionDigits:2});
const say=s=>{$('status').textContent=s;};
const sheet=()=>project.sheets[current];
const recover=openingPanel();
let store=null,bookmark=null,ended=false;
const windowStamp=()=>{
 try{
  const s=parent.DarkSkyAdmiralSession?.status?.();
  return s?.reusable?s.startedAt:null;
 }catch{return null;}
};
const launchStamp=windowStamp();
let communities=new Map(),activeId=crypto.randomUUID(),revision=0,syncedSources=0;
let edits=0,saveTimer=null,saving=null,pendingWrite=null,conflict=false;
let snapshot=null;
let resumeId=location.hash==='#resume-estimate'?window.frameElement?.dataset.resumeProject:null;
function postSnapshot(value){
 if(store&&window!==parent)parent.postMessage({type:'acorn-estimate-snapshot',value},location.origin);
}
function savedSnapshot(){
 if(snapshot&&snapshot.id===activeId&&revision&&!dirty&&!conflict)postSnapshot(snapshot);
}
window.acornSummaryUpdate=(p,m)=>{
 if(!store||p!==project||!revision||!communities.has(activeId))return;
 snapshot={id:activeId,name:p.name||'Project',totalCents:m.totalCents,unpriced:m.unpriced,
   flagged:m.items.filter(i=>i.parts?.some(part=>part.flag)).length};
 savedSnapshot();
};
function recordEdit(){edits++;if(!dirty){snapshot=null;postSnapshot(null);}dirty=true;scheduleSave();controls();}
function touch(){lots.forgetPacket();recordEdit();}
const scope=scopes[0];
const dimension=new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
let basisReady=false,basisPending=false;
let atlas=null,directory=null,runMessage='',runningScope=false;
let home=null,openingName='',initialOpen=recover.embedded;
const recentLots=new WeakMap(),projectIds=new WeakMap();
const cacheKey=s=>{
 if(!project.sheets.includes(s))return null;
 const scope=store?.cacheScope(projectIds.get(project)||activeId,project.sources[s.source]);
 return scope ? JSON.stringify([...scope,s.page]) : null;
};
const studio=lotStudio();
const lots=lotWorkspace({studio,printInlets:(...args)=>refs.printInlets(...args),labelsChanged:()=>refs.refreshLabels(),cacheKey,sheet, project:()=>project, sourceDoc,pdfLib:()=>pdfLib,goToLot,rememberLot,switchTask, shape:()=>shape, say, touch, paint, controls, setZoom,
 zoom:()=>zoom, syncPlan:()=>planInk.flush(), busy:()=>busy||!!draft, svg, simplePolygon});
const planInk=planWindow(ctx.canvas);
const refs=planReferences(sourceDoc,()=>pdfLib,studio.drainage);
const intake=planIntake({sheet,project:()=>project,sourceDoc,pdfLib:()=>pdfLib,lotActive:lots.active,
 unavailable:()=>busy||!!draft||lots.locked(),simplePolygon,say,run,node,touch,paint,changeScale:lots.changeScale,showOverview:lots.showOverview});
// Selection is a view preference scoped to this open project. A shelf
// of results is sorted by name, while stored sheet lots need not be.
// Resolve an explicit tap to the original polygon, never to its list offset.
const selectedParcels=new WeakMap();
function selectParcel(row){
 const s=project.sheets[row?.sheetIndex],lot=s?.lots?.[row?.lotIndex];
 if(!lot||!row.lot)return false;
 if(row.key!=null&&row.key!==JSON.stringify([row.sheetIndex,lot.points]))return false;
 if(lot!==row.lot&&(lot.name!==row.lot.name||JSON.stringify(lot.points)!==JSON.stringify(row.lot.points)))return false;
 selectedParcels.set(project,{s,lot});
 return true;
}
function currentParcel(){
 const ref=selectedParcels.get(project);
 if(!ref)return null;
 const si=project.sheets.indexOf(ref.s),i=ref.s.lots?.indexOf(ref.lot)??-1;
 if(si<0||i<0){selectedParcels.delete(project);return null;}
 return {sheet:si,lot:i,name:ref.lot.name,original:ref.lot};
}
function rememberLot(index){
 if(index>=0&&sheet()?.lots?.[index]){
  selectParcel({sheetIndex:current,lotIndex:index,lot:sheet().lots[index]});
  const entry={sheet:current,lot:index,name:sheet().lots[index].name};
  recentLots.set(project,entry);store?.lastReview(activeId,entry);
 }
 if(revision&&store)store.rememberView(activeId,current,index,taskMode());
}
async function goToLot(sheetIndex,lotIndex){
 if(busy||draft||!lots.leaveCatalog())return;
 if(current!==sheetIndex)await run(async()=>{current=sheetIndex;sheetOptions();await drawSheet();});
 if(current===sheetIndex&&shape)lots.showLot(lotIndex);
}
function options(el,pairs){el.replaceChildren(...pairs.map(([v,t])=>new Option(t,v)));}
function modeControls(){
 $('widthLabel').hidden=$('method').value!=='strip';
 $('depthLabel').hidden=$('method').value!=='volume';
 $('hint').textContent=({strip:'Use one width per run. Trace flares separately.',line:'Length only. For a variable-width walk, also trace its footprint for area.',area:'Area only. Use Linear path for a separate length on the same item.',volume:'Prismatic estimate using the entered average depth.',count:'Tap once per fixture or structure.'})[$('method').value];
}
function layerControls(){
 const saved=$('item').value;
 options($('item'),project.items.map((item,i)=>[i,item.name]));
 if(project.items[saved])$('item').value=saved;
 $('method').value=project.items[$('item').value].mode;modeControls();
 const frag=document.createDocumentFragment();
 project.items.forEach((item,i)=>{
  const label=document.createElement('label'),box=document.createElement('input');
  box.type='checkbox';box.checked=item.visible;
  box.onchange=()=>{item.visible=box.checked;touch();paint();report();};
  label.append(box,document.createTextNode(item.name));frag.append(label);
 });$('layers').replaceChildren(frag);
}
function controls(){
 if($('fpHome')){$('fpHome').hidden=!project.sheets.length;$('fpHome').disabled=busy||!sheet();}
 if($('fpManual'))$('fpManual').disabled=busy||!shape||draft?.type==='scale'||lots.locked();
 $('fbRun').disabled=busy||!!draft||runningScope;
 $('fbTools').disabled=busy||!!draft||!project.sheets.length;
 lots.controls();intake.update();home?.schedule();
 $('measureActions').hidden=!draft || (lots.active() && draft.type!=='scale');
 for(const id of ['sheet','add','sample','open','item','method','width','depth','tag','name','create','custom'])$(id).disabled=busy||!!draft;
 for(const id of ['start','scale'])$(id).disabled=busy||!!draft||!shape;
 for(const id of ['plus','minus'])$(id).disabled=busy||!shape;
 if(lots.locked())for(const id of ['sheet','add','sample','open','scale'])$(id).disabled=true;
 if($('pcReplace'))$('pcRemove').disabled=$('pcReplace').disabled=$('add').disabled;
 for(const id of ['communityPicker','newCommunity','retrySave','copyCommunity'])$(id).disabled=busy||!!draft||lots.locked();
 $('communityPicker').disabled||=!store||!communities.size;
 $('save').disabled=busy||!!draft||lots.locked()||!(project.name||sheet()||dirty||revision||project.housePlans);$('finish').disabled=!draft||draft.type==='scale';$('undo').disabled=!draft?.points.length;$('cancel').disabled=!draft;
}
function sheetOptions(){options($('sheet'),project.sheets.map((s,i)=>[i,(project.sources.length>1?'File '+(s.source+1)+' · ':'')+sheetLabel(s)]));$('sheet').value=String(current);}
// The canvas status is hidden on Project home. Keep plan progress visible
// there, in Projects and in Quantities, including the account write.
let planUpload=null;
function uploadPanel(){
 planUpload?.close();
 const card=document.createElement('div');
 card.id='acPlanUpload';
 card.innerHTML='<div role="status" aria-atomic="true"><strong></strong><span></span></div><progress max="100" aria-label="Current step"></progress><div hidden><button type="button" hidden></button><button type="button">Dismiss</button></div>';
 document.body.append(card);
 const title=card.querySelector('strong'),info=card.querySelector('span'),meter=card.querySelector('progress');
 const actions=card.lastElementChild,[next,exit]=actions.children;
 let timer=0;
 function close(){clearTimeout(timer);card.remove();if(planUpload===api)planUpload=null;}
 function show(label,detail='',percent){
  if(title.textContent!==label)title.textContent=label;
  if(info.textContent!==detail)info.textContent=detail;
  if(Number.isFinite(percent))meter.value=percent;else meter.removeAttribute('value');
 }
 function finish(label,detail,action=''){
  show(label,detail);meter.hidden=true;actions.hidden=false;api.saving=false;
  card.dataset.state=action?'warning':'complete';
  if(action){
   next.hidden=false;next.textContent=action;
   next.onclick=()=>{close();if(action==='Projects')home.navigate('projects');else if(action==='Open Lot fit')home.navigate('lot');else $('add').click();};
  }else timer=setTimeout(close,5500);
 }
 const api={show,finish,close,saving:false};
 exit.onclick=close;planUpload=api;
 return api;
}
function readPlanFile(file,asBytes,progress){
 return new Promise((resolve,reject)=>{
  const r=new FileReader();
  let timer=0;
  const watch=()=>{clearTimeout(timer);timer=setTimeout(()=>r.abort(),90000);};
  r.onprogress=e=>{watch();if(e.lengthComputable&&e.total)progress?.(Math.floor(100*e.loaded/e.total));};
  r.onloadend=()=>clearTimeout(timer);
  r.onload=()=>resolve(r.result);
  r.onabort=r.onerror=()=>reject(Error('Could not read this file. Download it to Files, then try again.'));
  if(asBytes)r.readAsArrayBuffer(file);else r.readAsDataURL(file);
  watch();
 });
}
const blobData=(file,progress)=>readPlanFile(file,false,progress);
async function checkPlanFile(file){
 if(!file.size)throw Error('This file is empty. Choose another copy.');
 if(file.type!=='application/pdf'&&!/\.pdf$/i.test(file.name)){
  if(!/^image\/(png|jpeg|webp)$/.test(file.type))throw Error('Choose a PDF, PNG, JPEG or WebP plan.');
  return 'image';
 }
 // Some work apps export protected containers with a .pdf extension.
 // Check just the signature before reading or uploading the full document.
 const header=String.fromCharCode(...new Uint8Array(await readPlanFile(file.slice(0,1024),true)));
 if(/^\x00?MSMAMARPCRYPT/.test(header))throw Error('This file is protected by your work account. Ask the plan provider for a PDF approved for use in AcornDoor.');
 if(!header.includes('%PDF-'))throw Error('No PDF header was found. Choose a complete PDF that opens in Files.');
 return 'pdf';
}
// Keep the fast native decoder before PDF.js installs its fallback on older iPads.
const decodePlanBase64=Uint8Array.fromBase64?.bind(Uint8Array);
let pdfLib;
async function sourceDoc(src){
 if(docs.has(src))return docs.get(src);
 let doc;
 if(src.type==='pdf'){
  pdfLib??=await import('./takeoff-pdf.min.mjs');
  pdfLib.GlobalWorkerOptions.workerSrc=new URL('./takeoff-pdf.worker.min.mjs',import.meta.url).href;
  const encoded=src.data.slice(src.data.indexOf(',')+1);
  let data;
  if(decodePlanBase64)data=decodePlanBase64(encoded);
  else{
   // Keep the extra decoded string under 1 MB on older mobile browsers.
   const block=1048576;
   data=new Uint8Array(Math.floor(encoded.length*3/4)-(encoded.endsWith('==')?2:encoded.endsWith('=')?1:0));
   for(let start=0,offset=0;start<encoded.length;start+=block){
    const bytes=atob(encoded.slice(start,start+block));
    for(let i=0;i<bytes.length;i++)data[offset++]=bytes.charCodeAt(i);
    if(start&&start%(block*8)===0)await new Promise(resolve=>setTimeout(resolve,0));
   }
  }
  const loading=pdfLib.getDocument({...scanOptions,data,isEvalSupported:false,standardFontDataUrl:new URL('./',import.meta.url).href,wasmUrl:new URL('./',import.meta.url).href});
  try{doc=await loading.promise;}
  catch(error){loading.destroy().catch(()=>{});throw error;}
 }else{
  doc=new Image();doc.src=src.data;await doc.decode();
 }
 docs.set(src,doc);return doc;
}
// Keep an intentional sheet choice for each task while this community is open.
let taskViews={};
const taskMode=()=>lots.active()?'lot':'quantity';
function switchTask(mode){
 // The takeoff summary and sheet viewer have no dependency on the editing
 // canvas. Render a multi-megapixel working sheet only when tools are opened.
 if(mode==='quantity'&&document.body.dataset.measureTools!=='open')return;
 const target=taskViews[mode]||preferredSheet(project.sheets,mode);
 if(!target||target===sheet())return;
 return run(async()=>{current=project.sheets.indexOf(target);sheetOptions();await drawSheet();say('Opened '+sheetLabel(target)+' for '+(mode==='lot'?'Lot fit.':'Quantities.'));});
}
async function indexSheets(sources,sheets,progress){
 for(const [index,src] of sources.entries()){
  const recheck=!sheets.some(s=>s.source===index&&(s.lots?.length||s.pdfIntake?.reviewed));
  const pending=sheets.filter(s=>s.source===index&&src.type==='pdf'&&(!s.pdfIntake?.indexed||(recheck&&s.pdfIntake.planCheck!==2)));
  if(!pending.length)continue;
  const doc=await sourceDoc(src),hints=await bookmarkSheets(doc);
  for(const s of pending){
   progress?.('Checking sheet '+s.page+' of '+doc.numPages,src.name,100*s.page/doc.numPages);
   const hint=hints.get(s.page),old=s.pdfIntake||{};
   s.pdfIntake={...old,code:old.code||hint?.code||'',feetPerInch:old.feetPerInch??null,kind:hint?.kind||old.kind||''};
   if(hint?.kind)s.pdfIntake.indexed=true;
   say('Reading sheet '+s.page+' of '+doc.numPages+'…');
   try{const page=await doc.getPage(s.page);await intake.inspect(s,page);page.cleanup();}
   catch{ /* The sheet is still available for manual selection. */ }
  }
  intake.checkIndex(sheets.filter(s=>s.source===index));
 }
}
async function selectImported(sheets){
 const mode=taskMode();
 let target=preferredSheet(sheets,mode);
 if(!target&&mode==='lot'&&!sheets.some(s=>s.pdfIntake?.secondary)){
  const candidates=sheets.filter(s=>!s.pdfIntake?.kind&&s.pdfIntake?.labelCount>=3)
   .sort((a,b)=>b.pdfIntake.labelCount-a.pdfIntake.labelCount);
  for(const candidate of candidates){
   if(await intake.scan(candidate)){target=candidate;break;}
  }
 }
 const selected=target||(sheets.includes(sheet())?sheet():sheets[0]);
 if(!selected)return;
 current=project.sheets.indexOf(selected);sheetOptions();
 if(target){
  taskViews[mode]=target;
  if(mode==='lot'&&!target.pdfIntake?.secondary&&project.sources[target.source].type==='pdf'&&!target.lots?.length&&!target.pdfIntake?.reviewed&&!intake.hasScan(target))
   await intake.scan(target);
 }
 return !!target;
}
async function addSources(files,progress){
 const staged=[],pages=[],imported=new Set();
 let fileName='';
 try{
  // Validate the entire selection before adding files. A bad PDF in a
  // multi-file selection must not leave the project half imported.
  const kinds=[];
  for(const [i,f] of files.entries()){
   fileName=f.name;
   progress?.('Checking file '+(i+1)+' of '+files.length,f.name);
   kinds.push(await checkPlanFile(f));
  }
  for(const [i,f] of files.entries()){
   fileName=f.name;
   const type=kinds[i],file=type==='pdf'&&f.type!=='application/pdf'?f.slice(0,f.size,'application/pdf'):f;
   const label=f.name+' · '+number.format(f.size/1000000)+' MB';
   const reading=pc=>progress?.('Reading file '+(i+1)+' of '+files.length+' · '+pc+'%',label,pc);
   reading(0);
   const src={name:f.name,type,data:await blobData(file,reading)};
   const existing=[...project.sources,...staged].findIndex(other=>other.type===src.type&&other.data===src.data);
   if(existing>=0){project.sheets.filter(s=>s.source===existing).forEach(s=>imported.add(s));continue;}
   progress?.('Opening plan',label);
   store?.trackSource(src,file);
   let doc;
   try{doc=await sourceDoc(src);}
   catch(error){
    if(error.name==='PasswordException')throw Error('This PDF requires a password. Ask the plan provider for a copy approved for use in AcornDoor.');
    throw Error('The drawing could not open. Check it in Files and choose a complete, readable copy.');
   }
   const index=project.sources.length+staged.length;
   staged.push(src);
   const count=type==='pdf'?doc.numPages:1;
   if(!Number.isSafeInteger(count)||count<=0)throw Error('No pages found. Choose a different copy.');
   for(let page=1;page<=count;page++){
    const s={source:index,page,title:f.name+(type==='pdf'?' · p. '+page:''),scale:null,marks:[]};
    pages.push(s);imported.add(s);
   }
  }
  fileName='';
  await indexSheets([...project.sources,...staged],[...imported],progress);
 }catch(error){
  for(const src of staged){const doc=docs.get(src);docs.delete(src);doc?.destroy?.()?.catch?.(()=>{});}
  throw Error((fileName?fileName+' · ':'')+error.message);
 }
 for(const src of staged)project.sources.push(src);
 for(const page of pages)project.sheets.push(page);
 const added=staged.length>0;
 if(added&&!project.name.trim()){project.name=staged[0].name.replace(/\.[^.]*$/,'').slice(0,120);$('name').value=project.name;}
 try{
  progress?.(taskMode()==='lot'?'Checking lot outlines':'Checking plan sheets',imported.size+' sheet'+(imported.size===1?'':'s')+' selected');
  const routed=await selectImported([...imported]);
  return {added,routed};
 }finally{if(added)touch();}
}
async function drawSheet(){
 refs.update(null);planInk.reset();lots.changeSheet();shape=null;ctx.canvas.width=1;ctx.canvas.height=1;svg.replaceChildren();zoom=1;
 const s=sheet();if(!s)return;
 const src=project.sources[s.source],doc=await sourceDoc(src);
 let w,h,page;
 if(src.type==='pdf'){page=await doc.getPage(s.page);
  if(s.pdfIntake&&!Number.isFinite(s.pdfIntake.labelCount)){
   try{await intake.inspect(s,page);}catch{/* Keep bookmark routing for scans or unreadable text. */}
  }
  const v=page.getViewport({scale:1});w=v.width;h=v.height;}
 else{w=doc.naturalWidth;h=doc.naturalHeight;}
 const scale=Math.min(4200/Math.max(w,h),Math.sqrt(11000000/(w*h)));
 ctx.canvas.width=Math.max(1,Math.round(w*scale));ctx.canvas.height=Math.max(1,Math.round(h*scale));
 if(page){try{await page.render({canvasContext:ctx,viewport:page.getViewport({scale})}).promise;}finally{page.cleanup();}}
 else ctx.drawImage(doc,0,0,ctx.canvas.width,ctx.canvas.height);
 shape={w,h,sheet:s,pdfPage:page};svg.setAttribute('viewBox','0 0 '+w+' '+h);$('civilMarks').setAttribute('viewBox','0 0 '+w+' '+h);svg.setAttribute('preserveAspectRatio','none');
 $('view').scrollTo(0,0);setZoom(1);say(lots.active()?(s.lots?.length?'Tap a lot or select its number to test a home.':s.scale?'Trace a lot boundary to test a home.':'Set sheet scale using a dimension on this page.'):(s.scale?'Sheet calibrated. Choose an item and start a measurement.':'Set sheet scale using a dimension on this page.'));paint();report();
}
function setZoom(value){zoom=Math.min(lots.active()?30:6,Math.max(1,value));if(shape&&$('view').clientWidth){const fit=Math.min($('view').clientWidth,$('view').clientHeight*shape.w/shape.h);$('paper').style.width=fit*zoom+'px';}$('z').textContent=Math.round(zoom*100)+'%';paint();}
async function run(action){
 if(busy)return;busy=true;controls();
 try{await action();}catch(e){say('Could not complete that action. '+(e.message||'Please try again.'));}
 finally{busy=false;controls();report();}
}
function node(tag,attrs){
 const el=document.createElementNS(NS,tag);
 Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,v));svg.append(el);
}
function paint(){
 if(home?.outsideWorkspace()){home.schedule();return;}
 const selected=lots.active()&&shape?.sheet===sheet()?lots.selected():null;
 studio.show(selected,project.name,sheet());
 if(!selected)refs.update(null);
 if(home?.syncLot(lots.active()&&!selected)){
   planInk.update(shape,false);svg.replaceChildren();return;
 }
 if(shape)planInk.update(shape,lots.active());
 svg.replaceChildren();if(!shape||!lots.active())$('overviewSummary').hidden=true;if(!shape)return;
 const unit=shape.w/Math.max(1,svg.clientWidth);
 const draw=(m,active)=>{
  const p=m.points;if(!p.length)return;
  const color=active?'#a33312':colors[m.item%colors.length];
  const polygon=['area','volume'].includes(m.mode);
  if(p.length>1&&m.mode!=='count'){
   node(polygon?'polygon':'polyline',{points:p.map(a=>a.join(',')).join(' '),fill:polygon?color:'none','fill-opacity':.16,stroke:color,'stroke-width':3*unit,'stroke-linejoin':'round'});
  }
  for(const [cx,cy] of p)node('circle',{cx,cy,r:(m.mode==='count'?6:4)*unit,fill:color,stroke:'white','stroke-width':1.3*unit});
 };
 if(lots.active()){intake.draw(unit);lots.paint(unit);if(selected)refs.update(selected,shape.sheet,project.sources[sheet()?.source],project.sheets,lots.yards());if(draft?.type==='scale')draw(draft,true);return;}
 const s=sheet();for(const m of s.marks)if(project.items[m.item].visible)draw(m,false);
 if(draft)draw(draft,true);
}
function summaries(){
 const totals=new Map(),records=[];
 project.sheets.forEach((s,i)=>s.marks.forEach((m,j)=>{
  if(!project.items[m.item].visible)return;
  const q=quantities(m,s.scale),sum=totals.get(m.item)||{};
  for(const [u,v] of Object.entries(q))sum[u]=(sum[u]||0)+v;
  totals.set(m.item,sum);records.push({s,i,m,j,q});
 }));return {totals,records};
}
const formatted=q=>units.filter(k=>k in q).map(k=>number.format(q[k])+' '+k).join(' · ');
function line(parent,label,value){
 const row=document.createElement('div');row.className='line';
 const text=document.createElement('span'),qty=document.createElement('strong');
 text.textContent=label;qty.textContent=value;row.append(text,qty);parent.append(row);return row;
}
function scopeReport(){
 const summary=scopeTotals(project,scope,atlas?.pages(project)),{totals,records,sheets}=summary;
 const {net,combined}=concreteBreakdown(summary);
 $('fbConcrete').hidden=!records.length;
 $('fbCombined').textContent=combined==null?'Review area':dimension.format(combined)+' SF';
 $('fbBaseArea').textContent=totals.walkSF==null?'Unmeasured':dimension.format(totals.walkSF)+' SF';
 $('fbNetArea').textContent=net==null?'Unmeasured':dimension.format(net)+' SF';
 $('fbAreaNote').textContent=combined==null?'The combined area needs matching sidewalk traces and a net footprint for each counted ramp.':'Plan estimate across the measured sheets. Ramp area includes only concrete beyond the measured sidewalks.';
 if(net!=null&&!basisReady&&!basisPending){
  basisPending=true;loadConcreteBasis().then(()=>{basisReady=true;if(document.body.dataset.acornPage==='quantity')scopeReport();}).catch(()=>{}).finally(()=>{basisPending=false;});
 }
 const has=records.length>0;
 $('studioTakeoffTitle').textContent=scope.name;
 $('fbState').textContent=has?'Measured quantities':'No saved takeoff';
 $('fbState').dataset.filled=String(has);
 $('fbMetrics').hidden=!has;$('fbEmpty').hidden=has;$('fbSources').hidden=!has;
 $('fbCSV').hidden=!has;$('fbUpload').hidden=!!project.sheets.length;
 $('fbTools').disabled=!project.sheets.length||!!draft||busy;
 $('fbRun').classList.toggle('primary',!has);
 $('fbRun').hidden=!project.sheets.length;$('fbRun').disabled=busy||!!draft||runningScope;
 $('fbRun').textContent=runningScope?'Checking sheets…':has?'Update sidewalk takeoff':'Run sidewalk takeoff';
 $('fbRunStatus').textContent=runMessage;
 const candidates=project.sheets.filter(s=>sheetDescription(s).group==='Layout');
 const suggested=candidates.filter(s=>s.pdfIntake?.kind==='layout'||sheetDescription(s).title==='Site layout');
 const codes=(suggested.length?suggested:candidates).map(s=>sheetDescription(s).code);
 const measured=new Set(sheets.map(row=>row.s));
 const missing=suggested.filter(s=>!measured.has(s)).map(s=>sheetDescription(s).code);
 $('fbCoverage').hidden=!has||!missing.length;
 $('fbCoverage').textContent=missing.length?'Layout sheets without saved measurements · '+missing.join(', '):'';
 $('fbSuggested').textContent=codes.length?'Suggested sheets · '+codes.join(', '):project.sheets.length?'The takeoff checks the project’s plan sheets.':'Upload a community plan to begin.';
 $('fbMetrics').replaceChildren(...scope.metrics.map(([key,unit,label])=>{
  const n=totals[key+unit],cell=el('article'),value=el('strong',n==null?'—':(unit==='EA'?number:dimension).format(n));
  if(n!=null)value.append(el('small',' '+unit));
  cell.append(value,el('span',label+(n==null?' · Unmeasured':'')));return cell;
 }));
 $('fbSourcesCount').textContent=sheets.length+' measured sheet'+(sheets.length===1?'':'s');
 $('fbSourceRows').replaceChildren(...sheets.map(({s,subtotal,entries})=>{
  const d=sheetDescription(s),row=el('button',null,'fb-source'),name=el('span'),stats=el('span',null,'fb-rowstats');
  name.append(el('strong',d.title),el('small',d.streets||('Page '+s.page)));
  const values=[];if(subtotal.walkLF!=null)values.push(dimension.format(subtotal.walkLF)+' LF');
  if(subtotal.rampEA!=null)values.push(subtotal.rampEA+' ramp'+(subtotal.rampEA===1?'':'s'));
  if(!values.length&&subtotal.walkSF!=null)values.push(number.format(subtotal.walkSF)+' SF');
  if(!values.length&&subtotal.extraSF!=null)values.push(number.format(subtotal.extraSF)+' SF of ramp area');
  stats.textContent=values.join(' · ');row.append(el('b',d.code,'fb-code'),name,stats,el('span','›','fb-chevron'));
  row.onclick=()=>directory.openDrawing(s,entries);return row;
 }));
 directory?.sourceLabels(project,sheets.map(row=>row.s),scopeReport);
 atlas?.update(project,summary,{net,combined});
}
async function toggleMeasurementTools(open){
 document.body.dataset.measureTools=open?'open':'closed';
 $('fbTools').setAttribute('aria-expanded',String(open));$('fbTools').textContent=open?'Close measurement tools':'Measurement tools';
 $('fbLegacy').hidden=!open;if(open){
  $('studioMeasureTools').open=true;await switchTask('quantity');
  requestAnimationFrame(()=>{if(document.body.dataset.acornPage==='quantity'&&document.body.dataset.measureTools==='open'){
   if(shape)setZoom(zoom);$('planGrid').scrollIntoView({block:'start'});
  }});
 }
}
$('fbTools').onclick=()=>toggleMeasurementTools(document.body.dataset.measureTools!=='open');
$('fbUpload').onclick=()=>$('add').click();
$('fbRun').onclick=()=>run(async()=>{
 runningScope=true;const target=project;
 try{
  scopeReport();
  const scan=await scope.readSheets(target,sourceDoc,()=>pdfLib.OPS,(i,n)=>{$('fbRunStatus').textContent='Checking sheet '+i+' of '+n+'…';});
  if(target!==project)return;
  const {added,conflicts}=applyMeasuredSheets(project,scope,scan);
  if(added){layerControls();touch();paint();}
  const rows=scopeTotals(project,scope,atlas?.pages(project)).records.length;
  runMessage=added?'Takeoff updated from the matching layout drawings.':
   scan.matches.size?(rows?'Existing measurements retained. No new features added.':'No new measurements added.'):
   rows?'Your saved measurements are available. No additional verified layouts found.':
   'No matching measured layout found. Open Measurement tools to trace sidewalks or count ramps on this plan.';
  if(conflicts)runMessage+=' Review the saved scale or sidewalk traces before adding the remaining measurements.';
  if(scan.failed)runMessage+=' Could not check '+scan.failed+' sheet'+(scan.failed===1?'':'s')+'. Retry to check again.';
 }catch(e){runMessage='Takeoff could not finish. '+(e.message||'Please retry.');}
 finally{runningScope=false;}
});
function report(){
 const {totals,records}=summaries();$('records').replaceChildren();$('totals').replaceChildren();
 if(document.body.dataset.acornPage==='quantity')scopeReport();
 const chosen=Number($('item').value);$('itemTotal').textContent=totals.has(chosen)?project.items[chosen].name+' · '+formatted(totals.get(chosen)):'';
 if(!records.length)$('totals').textContent='No visible measurements yet.';
 project.items.forEach((item,i)=>{if(totals.has(i))line($('totals'),item.name,formatted(totals.get(i)));});
 for (const {s,m,j,q} of records){
  const row=line($('records'),[s.title,project.items[m.item].name,m.tag].filter(Boolean).join(' · '),formatted(q));
  const del=document.createElement('button');del.textContent='Delete';del.disabled=busy||!!draft;
  del.onclick=()=>{if(confirm('Delete this measured item?')){s.marks.splice(j,1);touch();paint();report();}};
  row.append(del);
 }
 $('csv').disabled=!records.length;
}
function begin(type){
 if(!shape||draft)return;
 const item=Number($('item').value),mode=$('method').value,width=Number($('width').value),depth=Number($('depth').value);
 if(type==='measure'){
  if(!sheet().scale&&mode!=='count'){say('Set this sheet’s scale first.');return;}
  if(!project.items[item].visible){say('Turn on this item in Visible layers before tracing it.');return;}
  if((mode==='strip'&&!positive(width))||(mode==='volume'&&!positive(depth))){say('Enter the plan '+(mode==='strip'?'width':'average depth')+' in feet first.');return;}
 }
 draft={type,item,mode:type==='scale'?'line':mode,width,depth,tag:$('tag').value,points:[]};controls();report();
 say(type==='scale'?'Tap the two ends of a known plan dimension.':mode==='count'?'Tap each location, then finish.':mode==='area'||mode==='volume'?'Tap around the boundary in order, then finish to close it.':'Tap along the centerline, including bends, then finish.');
}
function end(msg){draft=null;paint();controls();report();say(msg);}
svg.addEventListener('click',e=>{
 if(!draft||!shape||$('cal').open)return;
 const b=svg.getBoundingClientRect(),p=[(e.clientX-b.left)/b.width*shape.w,(e.clientY-b.top)/b.height*shape.h];
 if(draft.points.length && distance(draft.points.at(-1),p)<1e-6)return;
 draft.points.push(p);paint();controls();
 if(draft.type==='scale'&&draft.points.length===2){$('feet').value='';$('cal').returnValue='';$('cal').showModal();}
 else say(draft.points.length+' point'+(draft.points.length===1?'':'s')+' marked. '+(draft.type==='scale'?'Tap the other end.':'Continue or finish the measurement.'));
});
$('cal').onclose=()=>{
 if(!draft)return;
 if($('cal').returnValue!=='ok'){end('Calibration canceled.');return;}
 const scale=Number($('feet').value)/distance(...draft.points);
 if(!positive(scale)){end('Invalid scale. Choose two different points.');return;}
 sheet().scale=scale;lots.changeScale();touch();end(lots.active()?'Sheet calibrated for Lot fit.':'Sheet calibrated. Choose an item and start measuring.');
};
$('finish').onclick=()=>{
 if(!draft||draft.type!=='measure')return;
 const {type,...mark}=draft,needed={count:1,line:2,strip:2,area:3,volume:3}[mark.mode];
 if(mark.points.length<needed){say('Mark at least '+needed+' points first.');return;}
 if(['area','volume'].includes(mark.mode)&&!simplePolygon(mark.points)){say('Trace a boundary with no crossing edges. Use Undo last point to adjust.');return;}
 sheet().marks.push(mark);touch();end(project.items[mark.item].name+' added · '+formatted(quantities(mark,sheet().scale)));
};
$('undo').onclick=()=>{draft.points.pop();paint();controls();say(draft.points.length+' points marked.');};
$('cancel').onclick=()=>end('Trace canceled.');$('start').onclick=()=>begin('measure');$('scale').onclick=()=>begin('scale');
$('plus').onclick=()=>setZoom(zoom+0.5);$('minus').onclick=()=>setZoom(zoom-0.5);
$('name').oninput=()=>{project.name=$('name').value;touch();};
$('item').onchange=()=>{$('method').value=project.items[$('item').value].mode;modeControls();report();};
$('method').onchange=modeControls;
$('create').onclick=()=>{
 const name=$('custom').value.trim();if(!name)return;
 if(project.items.some(i=>i.name.toLowerCase()===name.toLowerCase())){say('That item already exists.');return;}
 project.items.push({name,mode:'line',visible:true});layerControls();$('item').value=project.items.length-1;$('item').onchange();$('custom').value='';touch();say('Custom item added. Choose its measurement method.');
};
for(const id of ['all','none'])$(id).onclick=()=>{project.items.forEach(x=>x.visible=id==='all');touch();layerControls();paint();report();};
$('sheet').onchange=()=>run(async()=>{current=Number($('sheet').value);taskViews[taskMode()]=sheet();await drawSheet();rememberLot(-1);});
// A change of plan is intentionally separate from the multi-file import flow.
// Stage and check the new PDF against its own sheets. Keep the old project in
// memory and use the current revision until the server confirms the new list.
let replacementKey=null,changingPlan=false;
function planBlock(){
 if(!store||!revision)return 'Open a saved community from your account first.';
 if(project.sources.length!==1)return 'This action is for a community with one plan file. Keep multiple-source work in its own project.';
 if(dirty||saving||pendingWrite||conflict)return 'Save or resolve the current changes first.';
 if(project.sheets.some(s=>s.lots?.length||s.marks?.length||s.communityNoSlab?.length||s.scale||s.pdfIntake?.reviewed)||project.customFits?.placements?.length)
  return 'This plan contains lots, measurements or calibration. Use New community to keep that work intact.';
 return '';
}
function chooseReplacement(){
 const block=planBlock();
 if(block){uploadPanel().finish('Plan protected',block,'Projects');return;}
 replacementKey={project,revision};
 $('pcReplacement').click();
}
function planDecision(p,next,result){
 const remove=!next.sources.length,dlg=document.createElement('dialog');
 dlg.id='pcConfirm';dlg.setAttribute('aria-labelledby','pcChoiceTitle');
 dlg.innerHTML='<h2 id="pcChoiceTitle"></h2><div id="pcOld" class="pcChoice"></div><div id="pcNew" class="pcChoice"></div><p id="pcVerdict"></p><p id="pcEffect"></p><footer><button type="button" id="pcCancel" autofocus>Cancel</button><button type="button" id="pcSwitch"></button></footer>';
 const q=id=>dlg.querySelector('#'+id);
 q('pcChoiceTitle').textContent=(remove?'Remove plan from ':'Replace plan in ')+p.name+'?';
 for(const [id,label,model] of [['pcOld','Current plan',p],['pcNew','New plan',next]]){
  if(!model.sources.length){q(id).hidden=true;continue;}
  const title=document.createElement('b');title.textContent=label+' · '+model.sheets.length+' sheets';
  q(id).append(title,document.createTextNode(model.sources[0].name));
 }
 q('pcVerdict').textContent=remove?'This removes all '+p.sheets.length+' sheets from this project. Keep your original PDF if you need to restore it.':result.title+'. '+result.detail;
 q('pcEffect').textContent=(remove?'The project stays in Projects with no community plan.':'The new file will be the only plan in this project. No lot outlines will be accepted automatically.')+' Your house library and other projects stay unchanged.';
 q('pcSwitch').textContent=remove?'Remove plan':'Replace plan';
 if(remove)dlg.classList.add('remove');
 return new Promise(resolve=>{
  dlg.onclose=()=>{dlg.remove();resolve(dlg.returnValue==='switch');};
  q('pcCancel').onclick=()=>dlg.close('cancel');q('pcSwitch').onclick=()=>dlg.close('switch');
  document.body.append(dlg);dlg.showModal();
 });
}
function removePlan(){return replacePlan(null,true);}
function replacePlan(file,remove=false){
 const selected=replacementKey;replacementKey=null;
 return run(async()=>{
  let ui=uploadPanel(),incoming,committed=false,attempted=false;
  const p=project,id=activeId,rev=revision;
  try{
   const block=planBlock();if(block)throw Error(block);
   if(!remove&&(selected?.project!==p||selected.revision!==rev))throw Error('Select the replacement from the current community again.');
   const next={...p,sources:[],sheets:[]};let result;
   if(!remove){
    ui.show('Checking replacement',file.name);
    if(await checkPlanFile(file)!=='pdf')throw Error('Choose a PDF plan set.');
    const blob=file.type==='application/pdf'?file:file.slice(0,file.size,'application/pdf');
    incoming={type:'pdf',name:file.name,data:await blobData(blob,pc=>ui.show('Reading replacement · '+pc+'%',file.name,pc))};
    if(incoming.data===p.sources[0].data)throw Error('This is already the active plan.');
    store.trackSource(incoming,blob);
    const doc=await sourceDoc(incoming);
    next.sources=[incoming];
    next.sheets=Array.from({length:doc.numPages},(_,n)=>({source:0,page:n+1,title:file.name+' · p. '+(n+1),scale:null,marks:[]}));
    await indexSheets(next.sources,next.sheets,ui.show);
    const target=preferredSheet(next.sheets,'lot');
    if(!target||!['overall','layout','plat'].includes(target.pdfIntake?.kind))throw Error('No lot layout identified. Choose a PDF with a numbered overall plan or plat.');
    const identities=sheets=>new Set(sheets.map(s=>s.pdfIntake?.key).filter(Boolean));
    const prior=identities(p.sheets),after=identities(next.sheets);
    if(prior.size&&after.size&&![...after].some(k=>prior.has(k)))throw Error('The project or section number differs. Use New community instead.');
    result=await intake.preflight(next,target,ui.show);
    const page=await doc.getPage(target.page);
    if(!target.pdfIntake?.secondary){
      const n=await intake.checkPrimary(target,page);
      result={matches:n,ready:n,title:n+' proposed outlines',detail:'Check the scale and lot lines in Lot fit.'};
    }
    if(!result?.ready)throw Error('No usable lot outlines were confirmed. Choose a clearer plan or check it in a separate project.');
    ui.show('Checking drawing preview',sheetLabel(target));
    const c=document.createElement('canvas'),v=page.getViewport({scale:1});
    try{
     const viewport=page.getViewport({scale:1100/Math.max(v.width,v.height)});
     c.width=Math.ceil(viewport.width);c.height=Math.ceil(viewport.height);
     await page.render({canvasContext:c.getContext('2d'),viewport}).promise;
    }finally{c.width=c.height=1;page.cleanup();}
   }
   if(!valid(next))throw Error('The selected plan could not be verified.');
   ui.close();if(!await planDecision(p,next,result))return;
   ui=uploadPanel();
   if(p!==project||id!==activeId||rev!==revision||planBlock())throw Error('The current project changed. Reopen it before continuing.');
   const {name,sources,foundationFiles,...data}=next,token=crypto.randomUUID();
   ui.saving=true;changingPlan=true;ui.show(remove?'Removing plan':'Saving replacement','Keep this tab open.');
   attempted=true;
   const row=await store.save({id,revision:rev,token,sources,foundationFiles:foundationFiles?.slice(),payload:{name,project_data:structuredClone(data),write_id:token}});
   if(row?.id!==id||!(row.revision>rev))throw Error('Reopen the community to verify the save.');
   committed=true;
   await activate(next,row);
   store.rememberView?.(id,current,-1,'lot');
   uploadPanel().finish(remove?'Plan removed':'Plan replaced',name+' · '+planCount(next)+' · Saved to your account');
  }catch(e){
   const title=committed?'Saved · Reopen this project':attempted?'Save unconfirmed':remove?'Plan kept':'Plan not replaced';
   const message=committed?'Refresh to open the saved community.':attempted?'The original remains on this screen. Reopen the project to verify the account copy.':e.message||'Choose a readable PDF.';
   uploadPanel().finish(title,message,'Projects');
  }finally{
   changingPlan=false;
   if(incoming&&!project.sources.includes(incoming)){docs.get(incoming)?.destroy?.()?.catch?.(()=>{});docs.delete(incoming);}
  }
 });
}
$('add').onclick=()=>$('files').click();$('files').onchange=()=>run(async()=>{
 const files=[...$('files').files];$('files').value='';if(!files.length||!lots.commitCatalog())return;
 const ui=uploadPanel(),before=project.sources.length;
 let result,issue='';
 try{
  result=await addSources(files,ui.show);
  // Wait for the preview before allocating an additional buffer for the
  // upload. Run the exact same save below and await confirmation.
  if(result.added&&store){clearTimeout(saveTimer);ui.saving=true;}
  sheetOptions();
  if(sheet()){
   if(!before&&result.added&&project.sources.length===1&&sheet().pdfIntake?.secondary){
    try{await intake.preflight(project,sheet(),ui.show);}
    catch{sheet().pdfIntake.planResult={title:'Lot check interrupted',detail:'Open Lot fit and tap Check plan to retry.',warn:true};}
   }
   ui.show('Preparing plan preview',sheetLabel(sheet()));
   await drawSheet();
  }
 }catch(error){
  if(project.sources.length===before&&!result){
   ui.finish('No files added',error.message,'Choose files');say(error.message);return;
  }
  sheetOptions();
  issue='The preview failed. Open another drawing from Plan sheets.';
 }
 if(document.body.dataset.acornPage==='sheets')directory?.openIndex(true);
 if(issue)say(issue);
 else if(!result.added)say('These plan sheets are already in this community. Opened '+sheetLabel(sheet())+'.');
 else if(result.routed)say('Opened '+sheetLabel(sheet())+' for '+(lots.active()?'Lot fit.':'Quantities.'));
 else if(project.sheets.length>1)say('Choose the layout from Plan sheet. The PDF did not identify a suitable sheet for this task.');
 const count=planCount(project);
 if(project.sources.length===before){
  ui.finish('Already in this project',issue||count,issue?'Projects':'');return;
 }
 if(!store){
  ui.finish('Plans opened on this device',count+'. '+(issue?issue+' ':'')+'Export a backup from Project tools before leaving.','Projects');return;
 }
 ui.saving=true;
 ui.show('Saving plans to your account',count+' · Keep this tab open.');
 try{
  await flush();
  const notice=intake.notice(sheet());
  ui.finish('Saved to your account',count+(issue?' · '+issue:notice?' · '+notice.title:''),issue?'Projects':notice?.warn?'Open Lot fit':'');
 }catch(error){
  ui.finish('Save unconfirmed',conflict?error.message:'Keep this tab open. Go to Projects and tap Retry, or export a backup from Project tools.','Projects');
 }
});
$('sample').onclick=()=>run(async()=>{
 if(!lots.commitCatalog())return;
 const r=await fetch('./takeoff-practice.pdf');if(!r.ok)throw Error('Practice plan unavailable.');
 await addSources([new File([await r.blob()],'Practice community.pdf',{type:'application/pdf'})]);await drawSheet();
});
function download(name,blob){
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
const filename=()=>(project.name.trim()||'Community').replace(/[^\w -]/g,'_').slice(0,100);
$('save').onclick=async()=>{
 if(!lots.commitCatalog())return;
 const p=project,button=$('save');
 try{
  button.disabled=true;
  for(const file of p.foundationFiles||[]){
   if(!file.data)await store.readFoundation(file);
   if(p!==project)return;
  }
  download(filename()+'-takeoff.json',new Blob([JSON.stringify(p)],{type:'application/json'}));
  say('Project backup prepared for download.');
 }catch(error){saveMessage('Backup incomplete. '+error.message,true);}
 finally{controls();}
};
function valid(p){
 if(!p||p.version!==1||typeof p.name!=='string'||!Array.isArray(p.sources)||!Array.isArray(p.sheets)||!Array.isArray(p.items)||!p.items.length)return false;
 if(Boolean(p.sources.length)!==Boolean(p.sheets.length))return false;
 if(p.housePlans!==undefined&&!validPlans(p.housePlans))return false;
 if(p.communityBoxes!==undefined&&!validPlans(p.communityBoxes))return false;
 if(p.communityOfferedPlans!==undefined){
  const ids=p.communityOfferedPlans;
  if(!Array.isArray(ids)||!ids.every(key=>typeof key==='string'&&/^(plan|type|box)\.[\s\S]+$/.test(key))||new Set(ids).size!==ids.length)return false;
 }
 if(p.communityBuilderMix!==undefined){
  const mix=p.communityBuilderMix;
  if(!mix||typeof mix!=='object'||Array.isArray(mix)||!Object.entries(mix).every(([k,v])=>/^(plan|type|box)\.[\s\S]+$/.test(k)&&Number.isFinite(v)&&v>=0&&v<=100))return false;
 }
 if(p.communityFoundations!==undefined&&(!p.communityFoundations||typeof p.communityFoundations!=='object'||Array.isArray(p.communityFoundations)||!Object.values(p.communityFoundations).every(t=>['Unspecified','Crawl','Slab','Basement'].includes(t))))return false;
 if(p.communitySlabLimit!==undefined&&!(Number.isFinite(p.communitySlabLimit)&&p.communitySlabLimit>0&&p.communitySlabLimit<=999))return false;
 for(const sheet of p.sheets)for(const key of ['communityChoices','lotRecommendations'])if(sheet?.[key]!==undefined){
  const picks=sheet[key];
  if(!picks||typeof picks!=='object'||Array.isArray(picks)||!Object.entries(picks).every(([k,c])=>
    k.startsWith('[')&&k.length<=150000&&typeof c?.name==='string'&&typeof c.key==='string'&&/^(plan|type|box)\.[\s\S]+$/.test(c.key)&&
    (key!=='lotRecommendations'||(typeof c.shape==='string'&&c.shape.length>0))&&
    typeof c.omit==='boolean'&&(c.turn===0||c.turn===1)))return false;
 }
 if(p.sheets.some(s=>s?.communityNoSlab!==undefined&&(!Array.isArray(s.communityNoSlab)||!s.communityNoSlab.every(k=>typeof k==='string'&&k.length<=150000))))return false;
 if(!p.items.every(x=>x&&typeof x.name==='string'&&typeof x.visible==='boolean'&&Object.hasOwn(methods,x.mode)))return false;
 if(!p.sources.every(s=>s&&typeof s.name==='string'&&typeof s.data==='string'&&
  (s.type==='pdf'?/^data:[^,]*;base64,[a-zA-Z0-9+/=]+$/.test(s.data):s.type==='image'&&/^data:image\/(jpeg|webp|png);base64,[a-zA-Z0-9+/=]+$/.test(s.data))))return false;
 return p.sheets.every(s=>s&&typeof s.title==='string'&&(s.pdfIntake===undefined||(s.pdfIntake&&typeof s.pdfIntake.code==='string'&&(s.pdfIntake.feetPerInch===null||positive(s.pdfIntake.feetPerInch))))&&Number.isInteger(s.source)&&p.sources[s.source]&&Number.isInteger(s.page)&&s.page>0&&(s.scale===null||positive(s.scale))&&(s.lots===undefined||(Array.isArray(s.lots)&&s.lots.every(l=>validLot(l)&&(l.customerLayouts===undefined||validDecision(l.customerLayouts)))&&(!s.lots.length||positive(s.scale))))&&Array.isArray(s.marks)&&s.marks.every(m=>m&&Number.isInteger(m.item)&&p.items[m.item]&&Object.hasOwn(methods,m.mode)&&typeof m.tag==='string'&&(m.mode==='count'||positive(s.scale))&&(m.mode!=='strip'||positive(m.width))&&(m.mode!=='volume'||positive(m.depth))&&Array.isArray(m.points)&&m.points.length>=({strip:2,line:2,area:3,volume:3,count:1}[m.mode])&&m.points.every(pt=>Array.isArray(pt)&&pt.length===2&&pt.every(Number.isFinite))));
}
function planCount(p) {
 return p.sources.length+' plan file'+(p.sources.length===1?'':'s')+' · '+p.sheets.length+' sheet'+(p.sheets.length===1?'':'s');
}
function saveMessage(message,warning=false) {
 if(ended)return;
 if(!warning&&initialOpen)recover.progress(message);
 if(planUpload?.saving&&!warning){
  const part=/^Saving (.+) · (\d+)%$/.exec(message);
  if(part)planUpload.show(part[2]==='100'?'Confirming save':'Saving plan · '+part[2]+'%',part[1],Number(part[2]));
 }
 $('saveStatus').parentElement.dataset.state=warning?'warning':'normal';
 $('saveStatus').textContent=message;home?.setStatus(message,warning);customDesk?.saveStatus(warning);
 $('fbSaveIssue').hidden=!(warning&&dirty);$('fbSaveIssue').textContent=warning&&dirty?message:'';
}
function projectList(){
 const sorted=[...communities.values()].sort((a,b)=>b.updated_at.localeCompare(a.updated_at)||a.id.localeCompare(b.id));
 const names=new Set(),duplicates=new Set();
 for(const row of sorted){if(names.has(row.name))duplicates.add(row.name);names.add(row.name);}
 options($('communityPicker'),[['','Choose a community'],...sorted.map(row=>{
  const name=row.name.trim()||'Untitled community';
  return [row.id,duplicates.has(row.name)?name+' · '+row.id.slice(0,6):name];
 })]);
 $('communityPicker').value=communities.has(activeId)?activeId:'';
}
function scheduleSave(){
 clearTimeout(saveTimer);
 if(!store){saveMessage('Open through the signed-in Engine Room to save to your account. Project tools includes Export backup.',true);return;}
 if(conflict)return;
 $('retrySave').hidden=true;
 saveMessage('Saving changes…');
 saveTimer=setTimeout(()=>{flush().catch(()=>{});},550);
}
async function flush(){
 clearTimeout(saveTimer);
 if(!dirty)return;
 if(!store)throw Error('Export a backup or reopen this tool from your signed-in Engine Room.');
 if(conflict)throw Error('Save your edits as a separate community first.');
 if(saving)return saving;
 saving=(async()=>{
  try{
   while(dirty){
    if(!pendingWrite){
     const {name,sources,foundationFiles,...data}=project;
     const token=crypto.randomUUID();
     const payload={name,project_data:structuredClone(data),write_id:token};
     if(!revision)payload.id=activeId;
     const sourceSnapshot = !revision || syncedSources !== sources.length ? sources.slice() : null;
     pendingWrite={id:activeId,revision,token,payload,foundationFiles:foundationFiles?.slice(),sources:sourceSnapshot,edit:edits,sourceCount:sources.length};
    }
    const row=await store.save(pendingWrite);
    revision=row.revision;if(sheet())lots.persistFits(sheet());syncedSources=pendingWrite.sourceCount;dirty=edits!==pendingWrite.edit;
    pendingWrite=null;communities.set(row.id,row);store.remember(row.id);projectList();controls();
    if(!dirty){
     savedSnapshot();
     $('retrySave').hidden=true;
     saveMessage('Saved to your account · '+planCount(project)+' · '+new Date(row.updated_at).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}));
    }
   }
  }catch(error){
   conflict=!!error.conflict;
   $('copyCommunity').hidden=!conflict;$('retrySave').hidden=conflict;
   saveMessage(conflict?error.message:'Changes haven’t been confirmed saved. '+error.message,true);
   throw error;
  }
 })();
 try{await saving;}finally{saving=null;}
}
async function beforeSwitch(){
 if(!lots.commitCatalog())return false;
 if(dirty){
  if(store)await flush();
  else if(!confirm('Leave this project? Export a backup first to keep these changes.'))return false;
 }
 return true;
}
async function activate(p,row=null){
 if(row)store.checkSession();
 if(!valid(p))throw Error('This file or saved record is not a valid takeoff project.');
 const staged=[];
 try{
  for(const src of p.sources)staged.push(await sourceDoc(src));
  if(p.sheets.some(s=>s.page>(staged[s.source].numPages||1)))throw Error('Invalid plan page.');
 }catch(error){for(const src of p.sources){docs.get(src)?.destroy?.();docs.delete(src);}throw error;}
 if(row)store.checkSession();
 const previous=project,previousPage=current,nextId=row?.id||crypto.randomUUID();
 projectIds.set(p,nextId);
 lots.leaveCatalog(true);modelsOf(p);project=p;
 const oldViews=taskViews;taskViews={};
 const view=row?store.view(row.id):null;
 const remembered=view&&Number.isInteger(view.sheet)?p.sheets[view.sheet]:null;
 try{
  await indexSheets(p.sources,p.sheets);
  if(row)store.checkSession();
  const selected=preferredSheet(p.sheets,'lot') || remembered;
  if(remembered&&view.task==='quantity')taskViews.quantity=remembered;
  current=selected?p.sheets.indexOf(selected):0;
  if(selected)taskViews.lot=selected;
  await drawSheet();
 }
 catch(error){project=previous;current=previousPage;taskViews=oldViews;for(const src of p.sources){docs.get(src)?.destroy?.();docs.delete(src);}await drawSheet();throw error;}
 offered.stop();
 for(const src of previous.sources){docs.get(src)?.destroy?.();docs.delete(src);}
 planUpload?.close();
 if(row)store.checkSession();
 activeId=nextId;revision=row?.revision||0;snapshot=null;
 syncedSources=row?p.sources.length:0;edits=0;dirty=false;pendingWrite=null;conflict=false;
 $('retrySave').hidden=true;$('copyCommunity').hidden=true;
 $('name').value=p.name;layerControls();sheetOptions();lots.openProject(p);
 if(row){communities.set(row.id,row);store.remember(row.id);saveMessage(p.sheets.length ? 'Opened from your account · '+planCount(p)+'.' : 'Community opened. No plan files have been saved yet.');}
 projectList();runMessage='';toggleMeasurementTools(false);home?.reset();
 if(row)await bookmark.restore();else bookmark.clear();
 say(sheet()?.lots?.length?'Tap a lot or select its number to test a home.':
  taskViews.lot?'Opened '+sheetLabel(sheet())+' for Lot fit.':
  sheet()?'Choose the layout from Plan sheet or trace a boundary.':'Upload a community plan PDF to begin.');
}
async function openCommunity(row){
 openingName=row.name||'Community';home?.schedule();
 if(initialOpen)recover.progress('Opening '+openingName+'…');
 try{const saved=await store.open(row.id);await activate(saved.project,saved.row);}
 finally{openingName='';home?.schedule();}
}
// A valid Engine Room can be visible before its account client is ready.
// Retry client acquisition only. Never renew an idle session or retry a write.
async function acquireAccount(){
 if(store){store.checkSession();return true;}
 for(const wait of [0,200,500,1100]){
  if(wait)await new Promise(resolve=>setTimeout(resolve,wait));
  if(ended||!launchStamp||windowStamp()!==launchStamp)return false;
  let next=null;
  try{next=communityStore(parent,saveMessage);}catch{}
  if(!next||!next.isCurrent())continue;
  store=next;watchAccount();return true;
 }
 return false;
}
async function loadSaved(){
 const rows=await store.list();
 store.checkSession();
 if(!Array.isArray(rows)||rows.some(r=>!r?.id||typeof r.name!=='string'||typeof r.updated_at!=='string'))throw Error('Check the saved project list.');
 communities=new Map(rows.map(row=>[row.id,row]));projectList();
 const previous=resumeId||store.last();
 if(previous&&!communities.has(previous)&&!revision&&!dirty){
  postSnapshot(null);
  saveMessage('Your last project is unavailable for this account. Check Saved communities.',true);
  recover.show('missing',{choose:true,...(!rows.length?{
   title:'No saved communities found',
   message:'This account returned an empty list. Check your sign-in before creating a new project.'
  }:{})});
  return false;
 }
 if(rows.length&&!dirty&&!revision){
  await openCommunity(communities.get(previous)||rows[0]);
 }else if(!revision&&!dirty)saveMessage('Create a community and upload its plan PDF. Changes save to your account.');
 return true;
}
async function loadListWithStatus(){
 if(!recover.embedded){
  recover.localNotice();
  saveMessage('Open through the signed-in Engine Room to use saved communities.',true);
  return;
 }
 initialOpen=!revision&&!dirty;
 if(initialOpen)recover.show('loading');
 try{
  if(!await acquireAccount()){
   if(!ended)recover.show('account');
   return;
  }
  recover.progress('Checking saved communities…');
  if(!await loadSaved())return;
  store.checkSession();
  if(ended)return;
  $('retrySave').hidden=true;
  recover.finish();
 }catch(error){
  if(ended)return;
  const account=[401,403].includes(error?.status)||/sign in|sign-in|signed-in/i.test(error?.message);
  const msg=account?'Sign in again through the Engine Room.':'Could not open saved communities. '+(error?.message||'Try again.');
  saveMessage(msg,true);$('retrySave').hidden=false;
  if(initialOpen){
   const opts=!account&&communities.size?{choose:true,title:'Your saved plan couldn’t open',message:'The project list loaded. Try again or open Projects to choose another community.'}:{};
   recover.show(account?'account':'service',opts);
  }
 }finally{initialOpen=false;home?.schedule();}
}
$('communityPicker').onchange=()=>run(async()=>{
 const id=$('communityPicker').value;projectList();
 if(!id||id===activeId||!await beforeSwitch())return;
 await openCommunity(communities.get(id));
});
$('newCommunity').onclick=()=>run(async()=>{
 const name=prompt('Name the new community.');if(!name?.trim()||!await beforeSwitch())return;
 const next=fresh();next.name=name.trim().slice(0,120);await activate(next);touch();if(store)await flush();
});
$('open').onclick=()=>$('restore').click();
$('restore').onchange=()=>run(async()=>{
 const f=$('restore').files[0];$('restore').value='';if(!f)return;
 const p=JSON.parse(await f.text());
 if(!valid(p))throw Error('Choose a Community takeoffs project backup.');
 if(p.foundationFiles!==undefined&&(!Array.isArray(p.foundationFiles)||!p.foundationFiles.every(f=>f?.type==='pdf'&&typeof f.name==='string'&&typeof f.data==='string'&&/^data:application\/pdf;base64,[a-zA-Z0-9+/=]+$/.test(f.data))))throw Error('Invalid custom foundation data in the backup.');
 if(!await beforeSwitch())return;
 await activate(p);$('projectTools').open=false;touch();if(store)await flush();
});
$('retrySave').onclick=()=>run(async()=>{if(dirty)await flush();else await loadListWithStatus();});
$('copyCommunity').onclick=()=>run(async()=>{
 if(!conflict||!lots.commitCatalog())return;
 activeId=crypto.randomUUID();projectIds.set(project,activeId);revision=0;syncedSources=0;pendingWrite=null;conflict=false;
 project.name=((project.name||'Community').slice(0,112)+' (copy)');$('name').value=project.name;$('copyCommunity').hidden=true;
 touch();await flush();
});
addEventListener('online',()=>{if(store&&dirty&&!conflict)flush().catch(()=>{});});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&store&&dirty&&!conflict)flush().catch(()=>{});});
addEventListener('beforeunload',e=>{if(changingPlan||dirty||draft||lots.locked()||lots.hasCatalogDraft()){e.preventDefault();e.returnValue='';}});
$('csv').onclick=()=>{
 const {totals,records}=summaries();
 exportQuantities(totals,records,'quantities');
};
$('fbCSV').onclick=()=>{
 const summary=scopeTotals(project,scope,atlas?.pages(project)),{records}=summary,totals=new Map();
 for(const {m,q} of records){const t=totals.get(m.item)||{};for(const [u,v] of Object.entries(q))t[u]=(t[u]??0)+v;totals.set(m.item,t);}
 exportQuantities(totals,records,scope.id,concreteBreakdown(summary));
};
function exportQuantities(totals,records,suffix,concrete=null){
 const rows=[['Community','Record','Plan sheet','Item','Label','Method','Width (ft)','Depth (ft)',...units]];
 for(const {s,m,q} of records)rows.push([project.name,'Measured',sheetDescription(s).code+' · '+sheetDescription(s).title,project.items[m.item].name,m.tag,methods[m.mode],m.mode==='strip'?m.width:'',m.mode==='volume'?m.depth:'',...units.map(k=>q[k]??'')]);
 for(const [i,q] of totals)rows.push([project.name,'Total','',project.items[i].name,'','','','',...units.map(k=>q[k]??'')]);
 if(concrete?.combined!=null)rows.push([project.name,'Scope summary','','Walk + ramp concrete','Includes sidewalk area and net ramp area','','','',...units.map(k=>k==='SF'?concrete.combined:'')]);
 const esc=v=>{let s=typeof v==='number'?String(Math.round(v*10000)/10000):String(v);if(typeof v==='string'&&/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
 download(filename()+'-'+suffix+'.csv',new Blob(['\uFEFF'+rows.map(r=>r.map(esc).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
};
async function leave(){
 if(!ended&&recover.embedded&&$('acRecovery')&&!$('acRecovery').hidden&&!revision&&!dirty){
  ended=true;parent.postMessage('close-community-takeoffs',location.origin);return;
 }
 if(customDesk&&!customDesk.canLeave())return;
 if(document.body.dataset.acornPage==='quantity'&&document.querySelector('#qaEstimate .ed-dashboard[data-draft]')?.guardDraft?.())return;
 if(busy)return;
 if((draft||lots.locked())&&!confirm(lots.editing()?'Leave and discard this placement edit?':'Leave with an unfinished trace? Its points will be discarded.'))return;
 if(!lots.commitCatalog())return;
 if(dirty&&store){try{await flush();}catch(error){say(error.message+' Export a backup or retry the save before leaving.');return;}}
 if(dirty&&!store&&!confirm('Leave this project? Export a backup first to keep your changes.'))return;
 if(parent!==window)parent.postMessage('close-community-takeoffs',location.origin);else location.href='./index.html';
}
$('back').onclick=leave;addEventListener('message',e=>{if(e.origin===location.origin&&e.source===parent&&e.data==='request-takeoff-close')leave();});
new ResizeObserver(()=>{if(shape&&!lots.resizeView())setZoom(zoom);}).observe($('view'));
import {offeredPlans} from './takeoff-offered-map.mjs?v=r80a';
const offered=offeredPlans({
 project:()=>project,version:()=>edits,loading:()=>busy,
 inputs:{sourceDoc,pdfLib:()=>pdfLib,screen:lots.screenRows},
 active:p=>p===project&&!ended,redraw:()=>home?.schedule()
});
let customDesk=null,customRun=0,mapRequest=null;
async function customPage(page){
 const ticket=++customRun,root=$('acCustom'),p=project,fromMap=mapRequest;
 mapRequest=null;
 if(!['home','lot','lotqty'].includes(page))offered.stop();
 customDesk?.destroy();customDesk=null;root.replaceChildren();
 if(!['custom','community','lotqty'].includes(page))return;
 root.textContent=page==='lotqty'?'Reading lot placements…':page==='community'?'Opening community fit…':'Opening custom lot fits…';
 try{
  // A separate entry point keeps PDF and solver code off the automatic path.
  const {customFits}=await import('./takeoff-custom-fits.mjs?v=r80a');
  if(ticket!==customRun||p!==project)return;
  customDesk=customFits(root,{
   sourceDoc,pdfLib:()=>pdfLib,
   community:page==='community',lotqty:page==='lotqty',loadPlacements:offered.load,
   approvalLot:fromMap?.lot,approvalIndex:fromMap?.option,
   entry:fromMap?.project===p?fromMap.entry:null,
   account:store?{
    current:()=>ticket===customRun&&p===project&&store.isCurrent(),
    read:async()=>{
     store.checkSession();
     const id=activeId;
     const list=await store.libraryPlans(id);
     if(ticket!==customRun||p!==project||id!==activeId)throw Error('Project changed.');
     return list;
    },
    builders:()=>store.builderAccounts(),create:name=>store.newBuilder(name),
    plans:id=>store.builderPlans(id),add:(id,plan)=>store.addBuilderPlan(id,plan)
   }:null,
   project:p,selected:currentParcel()?.original||(page==='lotqty'?bookmark?.current()?.original:null),sheet:sheet(),screen:lots.screenRows,download,
   selectParcel:row=>{
    if(ticket!==customRun||project!==p||!selectParcel(row))return false;
    if(page==='lotqty')void bookmark.remember(row.sheetIndex,row.lotIndex);
    return true;
   },
   navigate:route=>home.navigate(route),active:()=>ticket===customRun&&project===p,
   source:async src=>{
    if(!src.data)await store.readFoundation(src);
    if(!src.data?.startsWith('data:application/pdf;base64,'))throw Error('Invalid foundation file.');
    return (await fetch(src.data)).blob();
   },
   async attach(file,name){
    const pdf=file.slice(0,file.size,'application/pdf');
    const src={name,type:'pdf',data:await blobData(pdf)};
    store?.trackSource(src,pdf);return src;
   },
   modified(){if(ticket===customRun&&p===project)recordEdit();},
   writeState(){
    if(dirty)return !store||conflict||$('saveStatus').parentElement.dataset.state==='warning'?'warning':'saving';
    return $('saveStatus').textContent.startsWith('Saved to your account')?'saved':'';
   },
   saved:()=>store?$('saveStatus').textContent:'This session only · Export a backup from Projects to keep changes.',
   exportBackup:()=>$('save').click()
  });
 }catch(error){
  if(ticket===customRun)root.textContent=(page==='lotqty'?'Lot quantities':'Custom lot fits')+' could not open. Refresh AcornDoor and try again. '+error.message;
 }
}
home=projectHome({
 offeredOverview:offered.overview,
 openSales(entry){
  if(busy||draft||lots.locked())return;
  mapRequest={entry,project};
  home.navigate('lotqty');
 },
 reviewOffered(i,option){
  const s=sheet(),lot=s?.lots?.[i];
  if(!lot||busy||draft||lots.locked()||!selectParcel({sheetIndex:current,lotIndex:i,lot}))return;
  mapRequest={lot,option};
  home.navigate('lotqty');
 },
 planNotice:()=>intake.notice(preferredSheet(project.sheets,'lot')||sheet()),
 screen:lots.screenRows,download,
 canLeaveCustom:()=>!customDesk||customDesk.canLeave(),
 pageChanged(page){if(page==='home')bookmark?.refresh();customPage(page);if(page==='quantity')scopeReport();if(page==='sheets')directory?.openIndex();else directory?.hide();if(page!=='lot'){studio.show(null);refs.update(null);}},
 project:()=>project,sheet,shape:()=>shape?.sheet===sheet()?shape:null,canvas:ctx.canvas,overview:s=>lots.overviewSheet(s),
 loading:()=>busy&&!draft&&!lots.locked(),editable:()=>!busy&&!draft&&!lots.locked(),commitCatalog:()=>lots.leaveCatalog(),
 opening:()=>openingName||(initialOpen?'Opening project':''),
 recent:()=>currentParcel()||recentLots.get(project)||store?.lastReview(activeId)||store?.view(activeId),
 currentParcel,selectParcel,
 remember:index=>rememberLot(index),
 saveLayout(layout){project.homeLayout=layout;recordEdit();if(store)flush().catch(()=>{});},
 async overall(){
  const target=preferredSheet(project.sheets,'lot')||project.sheets[0];
  if(target&&target!==sheet())await run(async()=>{current=project.sheets.indexOf(target);sheetOptions();await drawSheet();});
 },
 async showSheet(i){
  if(!project.sheets[i])return;
  if(current!==i)await run(async()=>{current=i;sheetOptions();await drawSheet();});
  taskViews[taskMode()]=sheet();setZoom(1);
 },
 openTask(mode,follow){
  const parcel=follow&&mode==='lot'&&currentParcel();
  if(!parcel)return lots.openTask(mode==='lot');
  taskViews.lot=project.sheets[parcel.sheet];
  return goToLot(parcel.sheet,parcel.lot);
 },reflow:()=>setZoom(1),
 async openLot(i){await goToLot(current,i);},paint,back:leave
});
// A check is private to this sheet until Add to takeoff. An existing trace
// remains the same draft on either side of the full-screen view.
function canAddCheck(s,trace){
 return project.sheets.includes(s)&&!busy&&!runningScope&&!lots.locked()&&!conflict&&
  (!draft||draft===trace&&sheet()===s&&draft.type==='measure')&&
  !(document.body.dataset.acornPage==='quantity'&&document.querySelector('#qaEstimate .ed-dashboard[data-draft]'));
}
directory=drawings({
 sourceDoc,project:()=>project,canAdd:canAddCheck,
 chooseReplacement,replacePlan,removePlan,
 currentPaper:s=>s===shape?.sheet?ctx.canvas:null,
 previews:s=>home.lotPreviews(s),homeView:s=>home.homeView(s),
 reviewLot:(s,i)=>{if(s===sheet())home.inspect(i);},
 lotFor:s=>s===sheet()&&lots.active()?lots.selected():null,
 draftFor:s=>s===sheet()&&draft?.type==='measure'?draft:null,
 repaint(){controls();paint();},
 add(s,m,scale,trace){
  if(!canAddCheck(s,trace)||!project.items[m.item]?.visible)return false;
  if(trace){$('finish').click();return !draft;}
  if(m.mode!=='count'&&!s.scale){
   if(!positive(scale))return false;
   s.scale=scale;if(s===sheet())lots.changeScale();
  }
  s.marks.push(m);touch();paint();report();return true;
 }
});
for(const [id,target,label] of [['fpHome','#acPlan .ac-maphead','Full screen'],['fpManual','#planGrid .bar','Full screen'],['fpLot','#lotStudio .ls-maphead','Full plan']]){
 const node=document.querySelector(target);if(!node)continue;
 const b=document.createElement('button');b.id=id;b.type='button';b.setAttribute('aria-label',label);b.setAttribute('aria-haspopup','dialog');
 b.innerHTML='<svg class="fp-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M3 9V3h6 M15 3h6v6 M3 15v6h6 M15 21h6v-6"/></svg><span>'+label+'</span>';
 b.onclick=()=>{
  if(busy||lots.locked()||!sheet())return;
  const context=id==='fpHome'?'community':id==='fpLot'?'lot':lots.active()?'sheet':'measure';
  directory.openDrawing(sheet(),null,context);
 };
 node.append(b);
}
atlas=quantitiesAtlas({sourceDoc,project:()=>project,openDrawing:s=>directory.openDrawing(s),edit:recordEdit,refresh:scopeReport,download});
// Keep production quantities on the same house and geometry as Lot quantities.
// A scope button also respects the atlas guard for unsaved estimate forms.
const irrigationScope=document.createElement('button');
irrigationScope.type='button';irrigationScope.dataset.scope='irrigation';
irrigationScope.textContent='Irrigation';irrigationScope.setAttribute('aria-haspopup','dialog');
irrigationScope.onclick=()=>{
 if(busy||draft||lots.locked()||document.body.dataset.acornPage!=='quantity')return;
 mapRequest={entry:'irrigation',project};
 home.navigate('lotqty');
 if(mapRequest?.entry==='irrigation')mapRequest=null;
};
$('qaNav').append(irrigationScope);

options($('method'),Object.entries(methods));layerControls();controls();report();
lots.openProject(project);
// A shared device must not keep an old account's plans on screen.
function watchAccount(){
 function checkAccount(){
  if(ended)return;
  try{if(store.isCurrent())return;}catch{}
  ended=true;clearInterval(watch);clearTimeout(saveTimer);++customRun;bookmark?.clear();
  offered.stop();
  try{customDesk?.destroy();}catch{}
  document.body.replaceChildren('Account changed. Reopen AcornDoor from the Engine Room.');
  if(parent!==window)parent.postMessage('close-community-takeoffs',location.origin);
 }
 const watch=setInterval(checkAccount,750);
 for(const event of ['storage','pageshow','focus'])window.addEventListener(event,checkAccount);
 document.addEventListener('visibilitychange',checkAccount);
}
bookmark=lotBookmark({
 session:()=>!ended&&revision&&store?{store,id:activeId,project}:null,
 visit(row){
  if(!busy&&!draft&&!lots.locked()&&selectParcel(row))home.navigate('lotqty');
 }
});
async function openAccount(){
 if(ended||busy||dirty||revision)return;
 await run(loadListWithStatus);
 if(ended||!resumeId||!revision||activeId!==resumeId||!communities.has(activeId))return;
 const quantities=document.querySelector('#acRail [data-route="quantity"]');
 if(quantities)await quantities.onclick();
 if(document.body.dataset.acornPage==='quantity'&&activeId===resumeId)document.querySelector('#qaNav [data-scope="estimate"]')?.click();
}
$('acBack').onclick=leave;
$('acRetry').onclick=openAccount;
$('acPickAnother').onclick=()=>{
 if(ended||busy||dirty||revision||!store?.isCurrent())return;
 resumeId=null;recover.finish();home.navigate('projects');
};
openAccount();
