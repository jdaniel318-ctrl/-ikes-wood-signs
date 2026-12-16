import {sheetInfo} from './takeoff-plan-reader.mjs';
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
 return {reset,update(current,active){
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
    if(!best||score>best.score)best={point:p,extent:extent*k,score};
   }
   if(best)centers.push(best);
  }
 }
 centers.sort((a,b)=>b.score-a.score);
 const first=centers[0];
 if(!first||centers.some(other=>first.score-other.score<.5&&span(first.point,other.point)>first.extent*.7))return null;
 return first;
}

export function planReferences(sourceDoc){
 const bar=el('planRefs'),panel=el('planReference'),caption=el('refCaption'),ink=el('refInk');
 const buttons=[...bar.querySelectorAll('[data-discipline]')],cache=new WeakMap();
 let current=null,lot=null,pages=[],version=0,request=0,task=null,selected=null,shown=null,doc=null;
 function close(){
  request++;task?.cancel();task=null;selected=null;shown=null;
  panel.hidden=true;ink.hidden=true;ink.width=ink.height=1;
  for(const b of buttons)b.setAttribute('aria-expanded','false');
 }
 function size(){return [ink.clientWidth,ink.clientHeight];}
 async function render(result,id){
  if(id!==request)return;
  task?.cancel();
  const {item,meta,match}=result;
  const page=await doc.getPage(item.page);
  if(id!==request||shown!==result)return;
  ink.hidden=false;
  const [width,height]=size();
  if(!width||!height)return;
  result.size=width+'/'+height;
  const ratio=Math.min(devicePixelRatio||1,2,Math.sqrt(2800000/(width*height)));
  const w=Math.max(1,Math.round(width*ratio)),h=Math.max(1,Math.round(height*ratio));
  const scale=match?Math.min(w/(match.extent*1.7),h/(match.extent*1.7)):Math.min(w/meta.width,h/meta.height);
  const viewport=page.getViewport({scale}),center=match?.point||[meta.width/2,meta.height/2];
  const crop=(length,view,at)=>length>view?Math.max(0,Math.min(length-view,at*scale-view/2)):(length-view)/2;
  const left=crop(viewport.width,w,center[0]),top=crop(viewport.height,h,center[1]);
  const buffer=document.createElement('canvas');buffer.width=w;buffer.height=h;
  const running=page.render({canvasContext:buffer.getContext('2d'),viewport,transform:[1,0,0,1,-left,-top]});task=running;
  try{
   await running.promise;
   if(id!==request||task!==running)return;
   ink.width=w;ink.height=h;ink.getContext('2d').drawImage(buffer,0,0);
   caption.textContent=item.code+' · '+(item.kind==='street'?'Site layout':'Drainage plan')+' · '+(match?lot.name:'Whole sheet');
   ink.setAttribute('aria-label',caption.textContent);
  }catch(e){if(e.name!=='RenderingCancelledException'&&id===request){ink.hidden=true;caption.textContent='This sheet could not be drawn. Close the reference and try again.';}}
  finally{if(task===running)task=null;buffer.width=buffer.height=1;}
 }
 function pageMeta(pdf,page){
  const bag=cache.get(pdf);
  if(!bag.info.has(page))bag.info.set(page,(async()=>{
   const p=await pdf.getPage(page),v=p.getViewport({scale:1});
   const {groups}=await sheetInfo(p).catch(()=>({groups:[]}));
   return {width:v.width,height:v.height,groups};
  })().catch(e=>{bag.info.delete(page);throw e;}));
  return bag.info.get(page);
 }
 async function open(kind){
  if(kind===selected){close();return;}
  close();selected=kind;const id=request,pdf=doc;
  panel.hidden=false;caption.textContent='Opening reference sheet…';
  buttons.find(b=>b.dataset.discipline===kind).setAttribute('aria-expanded','true');
  try{
   const base=anchors(current,(await pageMeta(pdf,current.page)).groups);
   if(id!==request)return;
   const options=[];
   for(const item of pages.filter(i=>i.kind===kind)){
    const meta=await pageMeta(pdf,item.page);
    if(id!==request)return;
    options.push({item,meta,match:locate(base,lot,meta)});
   }
   options.sort((a,b)=>(b.match?.score??-1)-(a.match?.score??-1));
   shown=options[0];await render(shown,id);
  }catch{if(id===request){ink.hidden=true;caption.textContent='This reference could not be opened. Close it and try again.';}}
 }
 for(const b of buttons)b.onclick=()=>open(b.dataset.discipline);
 el('closeRef').onclick=()=>{const b=buttons.find(b=>b.dataset.discipline===selected);close();b?.focus({preventScroll:true});};
 new ResizeObserver(()=>{
  if(shown&&!ink.hidden&&size().join('/')!==shown.size)render(shown,request).catch(()=>{});
 }).observe(ink);
 return {update(next,s,source,allSheets){
  if(next===lot&&s===current)return;
  close();bar.hidden=true;lot=next;current=s;doc=null;pages=[];
  const v=++version;
  if(!next||source?.type!=='pdf')return;
  (async()=>{
   const pdf=await sourceDoc(source);
   if(v!==version)return;
   if(!cache.has(pdf))cache.set(pdf,{info:new Map(),catalog:catalog(pdf,allSheets.filter(sh=>sh.source===s.source))});
   const found=await cache.get(pdf).catalog;
   if(v!==version)return;
   doc=pdf;pages=found.filter(p=>p.page!==s.page);
   for(const b of buttons)b.hidden=!pages.some(p=>p.kind===b.dataset.discipline);
   bar.hidden=buttons.every(b=>b.hidden);
  })().catch(()=>{});
 }};
}
