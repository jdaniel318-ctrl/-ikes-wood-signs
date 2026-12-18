import {associateCurbs} from './takeoff-curb-frontages.mjs?v=curbrelief23';
import {mapWindow,placeLabel} from './takeoff-map-labels.mjs?v=curbrelief23';
import {civilGeometry,registerLot,identifyInlets,structureSchedule,textPositions,inverse} from './takeoff-civil-register.mjs?v=curbtrace21';
import {sheetInfo,sheetText} from './takeoff-plan-reader.mjs';
const el=id=>document.getElementById(id);
const span=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

// Keep the magnified sheet in sheet coordinates, but composite only the visible pixels.
export function planWindow(source){
 const stage=el('planStage'),port=el('view'),ink=el('lotBackdrop');
 const ctx=ink.getContext('2d');
 let sheet=null,key='',frame=0,timer=0,renderTask=null;
 function cancelDetail(){
  clearTimeout(timer);renderTask?.cancel();renderTask=null;
 }
 // Once movement settles, render original PDF vectors at the zoomed display resolution.
 async function sharpen(page,state,left,top,paperWidth,paperHeight,x,y,dx,dy){
  if(key!==state||port.parentElement!==stage||!stage.offsetWidth)return;
  const image=document.createElement('canvas');image.width=ink.width;image.height=ink.height;
  const bounds=ink.getBoundingClientRect(),rx=image.width/bounds.width,ry=image.height/bounds.height;
  const viewport=page.getViewport({scale:1});
  const task=page.render({canvasContext:image.getContext('2d'),viewport,
   transform:[rx*paperWidth/viewport.width,0,0,ry*paperHeight/viewport.height,rx*left,ry*top]});
  renderTask=task;
  try{
   await task.promise;
   if(key!==state||task!==renderTask||port.parentElement!==stage)return;
   ctx.save();ctx.beginPath();ctx.rect(x,y,dx,dy);ctx.clip();
   ctx.drawImage(image,0,0,bounds.width,bounds.height);ctx.restore();
  }catch{/* The quick plan copy is already visible. */}
  finally{if(renderTask===task)renderTask=null;image.width=image.height=1;}
 }
 function reset(){
  cancelDetail();sheet=null;key='';
  stage.classList.remove('has-plan');
  ink.width=ink.height=1;
 }
 function draw(){
  frame=0;
  if(!sheet||port.parentElement!==stage||source.width<=1)return;
  const portBounds=ink.getBoundingClientRect(),paper=source.getBoundingClientRect();
  if(!portBounds.width||!portBounds.height||!paper.width||!paper.height)return;
  const ratio=Math.min(devicePixelRatio||1,2,Math.sqrt(3600000/(portBounds.width*portBounds.height)));
  const w=Math.max(1,Math.round(portBounds.width*ratio)),h=Math.max(1,Math.round(portBounds.height*ratio));
  const left=paper.left-portBounds.left,top=paper.top-portBounds.top;
  const state=[w,h,left,top,paper.width,paper.height,port.clientWidth,port.clientHeight].join('/');
  if(state===key)return;
  cancelDetail();
  if(ink.width!==w||ink.height!==h){ink.width=w;ink.height=h;}
  ctx.setTransform(w/portBounds.width,0,0,h/portBounds.height,0,0);
  ctx.clearRect(0,0,portBounds.width,portBounds.height);
  const x=Math.max(port.clientLeft,left),y=Math.max(port.clientTop,top);
  const dx=Math.min(port.clientLeft+port.clientWidth,left+paper.width)-x;
  const dy=Math.min(port.clientTop+port.clientHeight,top+paper.height)-y;
  if(dx<=0||dy<=0){key='';stage.classList.remove('has-plan');return;}
  const sx=source.width/paper.width,sy=source.height/paper.height;
  try{
   ctx.drawImage(source,(x-left)*sx,(y-top)*sy,dx*sx,dy*sy,x,y,dx,dy);
   key=state;stage.classList.add('has-plan');
   if(sheet.pdfPage&&paper.width*w/portBounds.width>source.width*1.1){
    const page=sheet.pdfPage;
    timer=setTimeout(()=>sharpen(page,state,left,top,paper.width,paper.height,x,y,dx,dy).catch(()=>{}),180);
   }
  }catch{key='';stage.classList.remove('has-plan');}
 }
 function schedule(){if(!frame)frame=requestAnimationFrame(draw);}
 port.addEventListener('scroll',schedule,{passive:true});
 const resize=new ResizeObserver(schedule);resize.observe(port);resize.observe(source);
 return {reset,flush(){
  if(frame)cancelAnimationFrame(frame);
  draw();
 },update(current,active){
  if(!active){if(sheet)reset();return;}
  if(sheet!==current){sheet=current;key='';}
  schedule();
 }};
}

function discipline(title){
 const s=title.replace(/_/g,' ');
 if(/\b(profiles?|calculations?|details?|cover|index)\b/i.test(s))return '';
 if(/\b(?:drainage|storm sewer|storm drain)\b/i.test(s))return 'drainage';
 if(/\b(?:site|roadway|street|paving|sidewalk|geometric)\s+(?:layout|plans?)\b/i.test(s))return 'street';
 return '';
}
async function catalog(pdf,sheets){
 const pages=new Map();
 function add(page,title,code){
  const kind=discipline(title);
  if(kind)pages.set(page,{page,kind,code:code||'Page '+page});
 }
 for(const s of sheets){
  const short=s.pdfIntake?.code;
  add(s.page,s.pdfIntake?.kind==='layout'?'Site layout':s.title||'',short);
 }
 const entries=[];
 function collect(items){for(const i of items||[]){
  if(i.items?.length)collect(i.items);
  else if(i.dest&&discipline(i.title))entries.push(i);
 }}
 try{collect(await pdf.getOutline());}catch{/* Named project sheets can still be used. */}
 for(const e of entries){try{
  const dest=typeof e.dest==='string'?await pdf.getDestination(e.dest):e.dest;
  const index=Number.isInteger(dest[0])?dest[0]:await pdf.getPageIndex(dest[0]);
  const codes=e.title.match(/[A-Z]{1,3}[-.]\d+(?:\.\d+)?/gi);
  add(index+1,e.title,codes?.at(-1));
 }catch{/* Skip malformed destinations. */}}
 return [...pages.values()].sort((a,b)=>a.page-b.page);
}
function bounds(points){
 return points.reduce(([x,y,r,b],[px,py])=>[Math.min(x,px),Math.min(y,py),Math.max(r,px),Math.max(b,py)],[Infinity,Infinity,-Infinity,-Infinity]);
}
function inPolygon([x,y],points){
 let inside=false;
 for(let i=0,j=points.length-1;i<points.length;j=i++){
  const [ax,ay]=points[i],[bx,by]=points[j];
  if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax)inside=!inside;
 }return inside;
}
const lotNumber=l=>Number(/^\s*(?:lot\s*[#-]?\s*)?(\d+)\s*$/i.exec(l.name)?.[1]);
function anchors(sheet,groups){
 const labels=groups.flat();
 return sheet.lots.flatMap(l=>{
  const n=lotNumber(l),matches=labels.filter(a=>a.n===n&&inPolygon(a.p,l.points));
  return matches.length===1?[{n,p:matches[0].p,lot:l}]:[];
 });
}
// A repeated lot number can occur on an adjacent phase or in a schedule.
// Match the arrangement of independently numbered nearby parcels on the two sheets.
function locate(base,lot,meta){
 const a=base.find(v=>v.lot===lot);
 if(!a)return null;
 const near=base.filter(v=>v.n!==a.n).sort((b,c)=>span(a.p,b.p)-span(a.p,c.p)).slice(0,10);
 if(near.length<3)return null;
 const box=bounds(lot.points),extent=Math.max(box[2]-box[0],box[3]-box[1]);
 const centers=[];
 for(const group of meta.groups){
  const byNumber=new Map();
  for(const entry of group){
   if(!byNumber.has(entry.n))byNumber.set(entry.n,[]);
   byNumber.get(entry.n).push(entry.p);
  }
  for(const p of byNumber.get(a.n)||[]){
   let best=null;
   for(const b of near)for(const q of byNumber.get(b.n)||[]){
    const x=b.p[0]-a.p[0],y=b.p[1]-a.p[1],u=q[0]-p[0],v=q[1]-p[1],len=x*x+y*y;
    if(len<1)continue;
    const cos=(x*u+y*v)/len,sin=(x*v-y*u)/len,k=Math.hypot(cos,sin);
    if(k<.08||k>20)continue;
    const tolerance=Math.max(4,Math.min(span(near[0].p,a.p)*.48,extent*.18)*k);
    let count=0,error=0;
    for(const t of near){
     const dx=t.p[0]-a.p[0],dy=t.p[1]-a.p[1];
     const predicted=[p[0]+dx*cos-dy*sin,p[1]+dx*sin+dy*cos];
     const residual=Math.min(...(byNumber.get(t.n)||[]).map(pt=>span(pt,predicted)));
     if(residual<tolerance){count++;error+=residual/tolerance;}
    }
    if(count<3)continue;
    const pad=Math.min(p[0],meta.width-p[0],p[1],meta.height-p[1])/(extent*k);
    const score=count-error/(count+1)+Math.min(.25,Math.max(0,pad)*.1);
    if(!best||score>best.score)best={point:p,extent:extent*k,score,cos,sin,from:a.p};
   }
   if(best)centers.push(best);
  }
 }
 centers.sort((a,b)=>b.score-a.score);
 const first=centers[0];
 if(!first||centers.some(other=>first.score-other.score<.5&&span(first.point,other.point)>first.extent*.7))return null;
 return first;
}

const svgNS='http://www.w3.org/2000/svg';
function svgElement(tag,attrs,parent){
 const child=document.createElementNS(svgNS,tag);
 for(const [name,value] of Object.entries(attrs))child.setAttribute(name,value);
 parent.append(child);return child;
}
const mapPoint=(m,[x,y])=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];
function nearLot(sheet,lot,poly){
 const center=poly.reduce((a,q)=>[a[0]+q[0]/poly.length,a[1]+q[1]/poly.length],[0,0]);
 let dist=Infinity;
 for(const [i,p] of lot.points.entries()){
  const q=lot.points[(i+1)%lot.points.length],dx=q[0]-p[0],dy=q[1]-p[1];
  const t=Math.max(0,Math.min(1,((center[0]-p[0])*dx+(center[1]-p[1])*dy)/(dx*dx+dy*dy||1)));
  dist=Math.min(dist,span(center,[p[0]+t*dx,p[1]+t*dy]));
 }
 return {center,dist:inPolygon(center,lot.points)?0:dist};
}

export function planReferences(sourceDoc,pdfLib,reportDrainage){
 const bar=el('planRefs'),status=el('civilStatus'),layer=el('civilMarks');
 const buttons=[...bar.querySelectorAll('[data-discipline]')],documents=new WeakMap();
 const raster=svgElement('g',{'aria-hidden':'true'},layer),features=svgElement('g',{},layer);
 let current=null,serial=0,renderTask=null,imageUrl='';
 function dropImage(){
  serial++;renderTask?.cancel();renderTask=null;raster.replaceChildren();
  if(imageUrl){URL.revokeObjectURL(imageUrl);imageUrl='';}
 }
 function cached(map,key,fn){
  if(!map.has(key))map.set(key,Promise.resolve().then(fn).catch(e=>{map.delete(key);throw e;}));
  return map.get(key);
 }
 function metadata(ctx,n){
  return cached(ctx.cache.metadata,n,async()=>{
   const page=await ctx.pdf.getPage(n),view=page.getViewport({scale:1});
   const info=await sheetInfo(page);
   return {width:view.width,height:view.height,groups:info.groups};
  });
 }
 function pageText(ctx,n){
  return cached(ctx.cache.text,n,async()=>{
   const page=await ctx.pdf.getPage(n);
   return textPositions(await sheetText(page),page.getViewport({scale:1}));
  });
 }
 function schedule(ctx,items){
  return cached(ctx.cache.schedules,'drainage',async()=>{
   const result=new Map();
   for(const item of items.filter(s=>s.kind==='drainage')){
    for(const [id,name] of structureSchedule(await pageText(ctx,item.page))){
     if(result.has(id)&&result.get(id)!==name)result.set(id,null);
     else if(!result.has(id))result.set(id,name);
    }
   }
   for(const [id,value] of result)if(!value)result.delete(id);
   return result;
  });
 }
 async function resolve(ctx,kind){
  return cached(ctx.layers,kind,async()=>{
   const options=[],base=anchors(ctx.sheet,(await metadata(ctx,ctx.sheet.page)).groups);
   for(const item of ctx.pages.filter(s=>s.kind===kind)){
    if(ctx.printing?ctx.signal?.aborted:current!==ctx)return null;
    const meta=await metadata(ctx,item.page),coarse=locate(base,ctx.lot,meta);
    if(coarse)options.push({item,meta,coarse});
   }
   options.sort((a,b)=>b.coarse.score-a.coarse.score);
   let best=null;
   const found=[];
   for(const opt of options){
    if(ctx.printing?ctx.signal?.aborted:current!==ctx)return null;
    const n=opt.item.page,page=await ctx.pdf.getPage(n);
    const geometry=await cached(ctx.cache.geometry,n,()=>civilGeometry(page,pdfLib()));
    const alignment=registerLot(ctx.lot,ctx.sheet,opt.coarse,geometry);
    if(!alignment)continue;
    const back=inverse(alignment.matrix),result={...opt,page,alignment,back};
    if(kind!=='drainage')return result;
    const symbols=await cached(ctx.cache.symbols,n,async()=>identifyInlets(geometry,await pageText(ctx,n),await schedule(ctx,ctx.pages)));
    if(!best)best=result;
    for(const sym of symbols){
     const poly=sym.ring.poly.map(p=>mapPoint(back,p));
     const geometry=nearLot(ctx.sheet,ctx.lot,poly);
     // The viewport context may include several neighboring lots. Do not use
     // the old preview count limit when collecting an actual frontage.
     if(geometry.dist>Math.max(ctx.extent*.8,60/(ctx.sheet.scale||1)))continue;
     if(found.some(f=>f.id===sym.id&&span(f.center,geometry.center)<Math.max(2/(ctx.sheet.scale||1),ctx.extent*.025)))continue;
     found.push({...geometry,poly,id:sym.id,description:sym.description,sheet:opt.item.code});
    }
   }
   if(best)best.inlets=found.sort((a,b)=>a.dist-b.dist);
   return best;
  });
 }
 function highlight(ctx){
  features.replaceChildren();
  if(!ctx.drain)return;
  const world=layer.viewBox.baseVal.width/(layer.getBoundingClientRect().width||1);
  const u=Math.min(ctx.extent/22,Math.max(ctx.extent/850,world)), view=mapWindow(layer);
  const occupied=Array.from(el('marks').querySelectorAll('[data-label-bounds]'),n=>n.dataset.labelBounds.split(' ').map(Number));
  const sorted=[...ctx.drain.inlets].sort((a,b)=>Number(!!b.curb)-Number(!!a.curb)||a.dist-b.dist);
  let contextLabels=0;
  for(const f of sorted){
   const direct=!!f.curb, label='Inlet '+f.id, color=direct?'#12675d':'#5b817a';
   const spec=f.description.match(/,\s*L\s*=\s*([\d.]+)'/i);
   const detail=f.curb+(spec?' · '+spec[1]+' ft long':'');
   const g=svgElement('g',{'data-inlet':f.id,'data-curb':f.curb,'aria-label':[label,f.curb,f.description,f.sheet].filter(Boolean).join(' · ')},features);
   g.classList.toggle('ls-located',direct&&layer.dataset.locatedId===f.id);
   svgElement('title',{},g).textContent=g.getAttribute('aria-label');
   const pts=f.poly.map(p=>p.join(',')).join(' ');
   svgElement('polygon',{points:pts,fill:'none',stroke:'white','stroke-width':3.8*u,'stroke-linejoin':'round'},g);
   svgElement('polygon',{points:pts,fill:direct?'#64beaf':'#bdd9d2',stroke:color,'stroke-width':(direct?1.65:1.05)*u,'stroke-linejoin':'round'},g);
   if(!direct && contextLabels++>=3)continue;
   const [x,y]=f.center, side=x>=ctx.center[0]?1:-1;
   const width=(direct?Math.max(label.length*8.1,detail.length*6.1):label.length*6.8)*u;
   const height=(direct?31:17)*u;
   const candidates=[];
   const firstY=y>=ctx.center[1]?1:-1;
   for(const step of [0,1,2,3]){
    for(const sign of [side,-side]){
     for(const v of [firstY,-firstY])candidates.push([x+sign*(width/2+(19+step*7)*u),y+v*(14+step*18)*u]);
    }
   }
   const [l,t,r,b]=placeLabel(f.center,candidates,width,height,occupied,view,u);
   const ex=Math.max(l,Math.min(x,r)),ey=Math.max(t,Math.min(y,b));
   svgElement('path',{d:'M'+x+' '+y+'L'+ex+' '+ey,fill:'none',stroke:color,'stroke-width':(direct?1.35:1)*u},g);
   function caption(value,baseline,size,weight){
    svgElement('text',{x:(l+r)/2,y:baseline,'text-anchor':'middle',fill:color,stroke:'white','stroke-width':3.2*u,
     'paint-order':'stroke','stroke-linejoin':'round','font-family':'system-ui,sans-serif','font-size':size*u,'font-weight':weight},g).textContent=value;
   }
   caption(label,t+(direct?13:12)*u,direct?14:11,direct?730:570);
   if(direct)caption(detail,t+27*u,10.7,620);
  }
 }
 let highlightFrame=0;
 function refreshLabels(){
  if(!current?.drain||highlightFrame)return;
  highlightFrame=requestAnimationFrame(()=>{highlightFrame=0;if(current?.drain)highlight(current);});
 }
 const resize=new ResizeObserver(refreshLabels);resize.observe(layer);
 function classify(ctx){
  associateCurbs(ctx.sheet,ctx.lot,ctx.yards,ctx.drain.inlets);
  const hasFrontage=ctx.yards?.roles?.some(role=>role==='front'||role==='street');
  const message=!ctx.sheet.scale?'Set the sheet scale to match inlets to this lot.':
    !hasFrontage?'Assign the street frontage to match nearby inlets.':'No identified inlet along the assigned curbs.';
  reportDrainage(ctx.lot,ctx.drain,message);
  highlight(ctx);
  if(!ctx.mode)status.textContent=baseStatus(ctx);
 }
 async function drawSheet(ctx,result,id){
  const m=result.alignment.matrix,poly=ctx.lot.points.map(p=>mapPoint(m,p));
  const [l,t,r,b]=bounds(poly),pad=Math.max(r-l,b-t)*.70;
  const x=Math.max(0,l-pad),y=Math.max(0,t-pad),w=Math.min(result.meta.width,r+pad)-x,h=Math.min(result.meta.height,b+pad)-y;
  if(w<=0||h<=0)throw Error('No coverage');
  const k=Math.min(2048/Math.max(w,h),Math.sqrt(2800000/(w*h)));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.ceil(w*k));canvas.height=Math.max(1,Math.ceil(h*k));
  const task=result.page.render({canvasContext:canvas.getContext('2d'),viewport:result.page.getViewport({scale:k}),transform:[1,0,0,1,-x*k,-y*k]});
  renderTask=task;
  try{
   await task.promise;
   if(current!==ctx||id!==serial)return;
   const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));
   if(current!==ctx||id!==serial)return;
   if(!blob)throw Error('No plan image');
   imageUrl=URL.createObjectURL(blob);
   svgElement('image',{x,y,width:canvas.width/k,height:canvas.height/k,transform:'matrix('+result.back.join(' ')+')',href:imageUrl,
    'data-source':result.item.code,preserveAspectRatio:'none'},raster);
  }finally{if(renderTask===task)renderTask=null;canvas.width=canvas.height=1;}
 }
 function baseStatus(ctx){
  const matched=ctx.drain?.inlets.filter(f=>f.curb)||[];
  if(matched.length)return [...new Set(matched.map(f=>f.sheet))].join(', ')+' · '+matched.map(f=>'Inlet '+f.id).join(' · ');
  return ctx.drain?'Drainage plan available':ctx.pages.some(p=>p.kind==='drainage')?'Drainage alignment unavailable for this lot':'';
 }
 async function choose(ctx,kind){
  dropImage();const id=serial;ctx.mode=kind;
  for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.discipline===kind));
  if(!kind){status.textContent=baseStatus(ctx);return;}
  status.textContent='Aligning '+(kind==='street'?'street':'drainage')+' plan…';
  try{
   const result=await resolve(ctx,kind);
   if(current!==ctx||id!==serial)return;
   if(!result){status.textContent='Sheet alignment unavailable for this lot.';return;}
   await drawSheet(ctx,result,id);
   if(current!==ctx||id!==serial)return;
   status.textContent=result.item.code+' · '+(kind==='street'?'Street layout':'Drainage plan');
  }catch{if(current===ctx&&id===serial)status.textContent='Could not draw this layer. Tap again to retry.';}
 }
 for(const b of buttons)b.onclick=()=>{
  if(!current)return;
  current.touched=true;choose(current,current.mode===b.dataset.discipline?'':b.dataset.discipline);
 };
 // Reuse the same drainage registration as the interactive lot view.
 // No selection or plan layer changes when assembling a packet.
 async function printInlets(lot,sheet,source,allSheets,yards,signal){
  if(!lot||source?.type!=='pdf'||!sheet.scale)return [];
  const pdf=await sourceDoc(source);
  if(!documents.has(pdf))documents.set(pdf,{metadata:new Map(),geometry:new Map(),text:new Map(),symbols:new Map(),schedules:new Map(),
   catalog:catalog(pdf,allSheets.filter(sh=>sh.source===sheet.source))});
  const cache=documents.get(pdf);
  const pages=(await cache.catalog).filter(p=>p.page!==sheet.page);
  if(signal?.aborted||!pages.some(p=>p.kind==='drainage'))return [];
  const [l,t,r,b]=bounds(lot.points);
  const ctx={lot,sheet,source,pdf,cache,yards,center:[(l+r)/2,(t+b)/2],extent:Math.max(r-l,b-t),layers:new Map(),mode:'',pages,printing:true,signal};
  const drain=await resolve(ctx,'drainage');
  if(!drain||signal?.aborted)return [];
  associateCurbs(sheet,lot,yards,drain.inlets);
  return drain.inlets.filter(f=>f.curb);
 }
 return {refreshLabels,printInlets,update(lot,sheet,source,allSheets,yards){
  if(!lot&&!current)return;
  const geometryKey=lot?JSON.stringify([lot.points,sheet?.scale]):'';
  const rolesKey=lot?JSON.stringify(yards?.roles||[]):'';
  if(current && current.lot===lot && current.sheet===sheet && current.geometryKey===geometryKey){
   if(current.rolesKey!==rolesKey){
    current.yards=yards;current.rolesKey=rolesKey;
    if(current.drain)classify(current);
   }
   return;
  }
  dropImage();features.replaceChildren();bar.hidden=true;current=null;status.textContent='';
  for(const button of buttons){button.hidden=true;button.setAttribute('aria-pressed','false');}
  reportDrainage(lot,null,lot&&source?.type==='pdf'?'Checking the drainage sheets…':'No drainage sheet linked.');
  if(!lot||source?.type!=='pdf'||!lot.points?.length)return;
  const [l,t,r,b]=bounds(lot.points);
  const ctx={lot,sheet,geometryKey,rolesKey,yards,center:[(l+r)/2,(t+b)/2],extent:Math.max(r-l,b-t),layers:new Map(),mode:'',pages:[]};current=ctx;
  (async()=>{
   const pdf=await sourceDoc(source);
   if(current!==ctx)return;
   if(!documents.has(pdf))documents.set(pdf,{metadata:new Map(),geometry:new Map(),text:new Map(),symbols:new Map(),schedules:new Map(),
    catalog:catalog(pdf,allSheets.filter(sh=>sh.source===sheet.source))});
   ctx.pdf=pdf;ctx.cache=documents.get(pdf);ctx.pages=(await ctx.cache.catalog).filter(p=>p.page!==sheet.page);
   if(current!==ctx)return;
   for(const b of buttons){b.hidden=!ctx.pages.some(p=>p.kind===b.dataset.discipline);b.setAttribute('aria-pressed','false');}
   bar.hidden=buttons.every(b=>b.hidden);
   if(!ctx.pages.some(p=>p.kind==='drainage')){reportDrainage(lot,null,'No drainage sheet linked.');return;}
   status.textContent='Locating drainage structures…';
   ctx.drain=await resolve(ctx,'drainage');
   if(current!==ctx)return;
   if(ctx.drain)classify(ctx);
   else reportDrainage(lot,null,'Drainage alignment unavailable for this lot.');
   if(!ctx.touched&&ctx.drain&&!ctx.drain.inlets.length)await choose(ctx,'drainage');
   else if(!ctx.mode)status.textContent=baseStatus(ctx);
  })().catch(()=>{if(current===ctx){reportDrainage(lot,null,'Drainage layer unavailable for this lot.');if(!ctx.mode)status.textContent='Drainage layer unavailable for this lot.';}});
 }};
}
