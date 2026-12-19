// Foundation reference PDFs have their own viewer. They never enter the community sheet set.
// Source-specific title and review notes only. All coordinates, sections,
// dimensions, scale and evidence must still be read from the current PDF.
const HAZEL_SHA='97a126f7ee53b7f5b353b5a493bb1cbf98e64c8a52954dbe7cdea79a3e742873';
const HAZEL_CRAWL_SHA='d1087b167659a7a5de7c0b7b001ae1c20d85305b0f5333b030552989eefabf8e';
const PINE_SHA='501db406a1d24c174edc0e87110cd3514aa7160dc113af091df73c0aa0310611';
const limit=(n,lo,hi)=>Math.max(lo,Math.min(n,hi));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fixed=n=>String(+n.toFixed(6));
const at=node=>key=>node.querySelector('[data-fd="'+key+'"]');
async function fingerprint(bytes){
 if(!globalThis.crypto?.subtle)return '';
 const hash=await crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
}
// Accepted measures include decimal feet, feet with fractional inches, and inches alone.
function feet(value){
 const str=String(value).trim().replace(/[′’]/g,"'").replace(/[″“”]/g,'"')
  .replace(/−/g,'-').replace(/^(\d+),(\d+)$/,'$1.$2').replace(/ft\.?/gi,"'").replace(/in\.?/gi,'"')
  .replace(/[¼½¾⅛⅜⅝⅞]/g,c=>' '+({'¼':'1/4','½':'1/2','¾':'3/4','⅛':'1/8','⅜':'3/8','⅝':'5/8','⅞':'7/8'}[c]));
 const number=/^(?:\d+(?:\.\d*)?|\.\d+)$/;
 const sign=str.startsWith('-')?-1:1, raw=str.replace(/^[+-]/,'').trim();
 if(number.test(raw))return sign*Number(raw);
 const meet=raw.match(/^(?:(\d+(?:\.\d+)?)\s*'\s*-?\s*)?(.*?)\s*"?$/);
 if(!meet||(!raw.includes("'")&&!raw.endsWith('"')))return NaN;
 const whole=Number(meet[1]||0),part=meet[2]?.trim();
 if(!part)return meet[1]!==undefined?sign*whole:NaN;
 const fraction=part.match(/^(?:(\d+)[ -]+)?(\d+)\/(\d+)$/);
 const inches=number.test(part)?Number(part):fraction&&Number(fraction[3])>0?Number(fraction[1]||0)+Number(fraction[2])/Number(fraction[3]):NaN;
 return sign*(whole+inches/12);
}
function viewer(root,onTap,onMove,canChange){
 let rotation=0;
 const $=at(root), stage=$('stage'), paper=$('paper'), canvas=$('canvas'), message=$('notice'), picker=$('page');
 let closed=false,rev=0,loading,doc,page,job,frame,zoom=1,dx=0,dy=0,bw=1,bh=1,base=1,paintId=0;
 const pointers=new Map();
 const status=t=>{message.textContent=t;message.hidden=!t;};
 function transform(){
  const width=bw*base*zoom,height=bh*base*zoom;
  const x=Math.max(0,(width-stage.clientWidth)/2+16),y=Math.max(0,(height-stage.clientHeight)/2+16);
  dx=limit(dx,-x,x);dy=limit(dy,-y,y);
  paper.style.transform='translate('+(stage.clientWidth/2+dx-width/2)+'px,'+(stage.clientHeight/2+dy-height/2)+'px) scale('+(base*zoom)+')';
  $('minus').disabled=zoom<=1;$('plus').disabled=zoom>=12;
 }
 async function paint(){
  if(!page||closed||!stage.clientWidth)return;
  const my=++paintId,basePage=page;
  job?.cancel();
  const density=Math.min(4090/Math.max(bw,bh),Math.sqrt(6500000/(bw*bh)),Math.max(1.5,Math.min(2.5,window.devicePixelRatio||1))*base*zoom);
  const viewport=page.getViewport({scale:density,rotation:(page.rotate+rotation)%360});
  const fresh=document.createElement('canvas');fresh.width=Math.ceil(viewport.width);fresh.height=Math.ceil(viewport.height);
  try{
   const render=job=basePage.render({canvasContext:fresh.getContext('2d',{alpha:false}),viewport});
   await render.promise;
   if(closed||my!==paintId||basePage!==page)return;
   job=null;
   canvas.width=fresh.width;canvas.height=fresh.height;
   canvas.getContext('2d',{alpha:false}).drawImage(fresh,0,0);
   canvas.hidden=false;status('');
  }catch(e){if(my===paintId&&!closed&&e.name!=='RenderingCancelledException')status('Preview unavailable. Check the PDF in Files or enter dimensions manually.');}
  finally{fresh.width=fresh.height=1;}
 }
 function resize(){
  if(!page||!stage.clientWidth||!stage.clientHeight)return;
  const scale=Math.max(.001,Math.min((stage.clientWidth-22)/bw,(stage.clientHeight-22)/bh));
  dx*=scale/base;dy*=scale/base;base=scale;
  transform();clearTimeout(frame);frame=setTimeout(paint,95);
 }
 const observer=new ResizeObserver(resize);observer.observe(stage);
 function turn(amount,x=0,y=0,px=0,py=0){
  if(!page)return;
  const newZoom=limit(zoom*amount,1,12),change=newZoom/zoom;
  dx=dx*change+x*(1-change)+px;dy=dy*change+y*(1-change)+py;zoom=newZoom;transform();
  if(change!==1){clearTimeout(frame);frame=setTimeout(paint,180);}
 }
 function fit(){
  dx=dy=0;zoom=1;resize();
 }
 $('fit').onclick=fit;$('plus').onclick=()=>turn(1.55);$('minus').onclick=()=>turn(1/1.55);
 stage.onpointerdown=e=>{
  if(!page||e.button>0||pointers.size>=2)return;
  stage.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,sx:e.clientX,sy:e.clientY,tap:true});
  if(pointers.size>1)for(const p of pointers.values())p.tap=false;
 };
 stage.onpointermove=e=>{
  const p=pointers.get(e.pointerId);if(!p)return;
  const gapX=e.clientX-p.x,gapY=e.clientY-p.y,other=[...pointers.values()].find(v=>v!==p);
  if(Math.hypot(e.clientX-p.sx,e.clientY-p.sy)>6)p.tap=false;
  if(other){
   const b=stage.getBoundingClientRect();
   const cx=(p.x+other.x-b.width)/2-b.left,cy=(p.y+other.y-b.height)/2-b.top;
   const old=Math.hypot(p.x-other.x,p.y-other.y),next=Math.hypot(e.clientX-other.x,e.clientY-other.y);
   turn(old>10&&next>10?next/old:1,cx,cy,gapX/2,gapY/2);
  }else if(!p.tap)turn(1,0,0,gapX,gapY);
  p.x=e.clientX;p.y=e.clientY;
 };
 stage.onpointerup=e=>{
  const p=pointers.get(e.pointerId);pointers.delete(e.pointerId);
  if(!p?.tap||canvas.hidden||closed||Math.hypot(e.clientX-p.sx,e.clientY-p.sy)>6)return;
  const b=paper.getBoundingClientRect(),x=(e.clientX-b.left)*bw/b.width,y=(e.clientY-b.top)*bh/b.height;
  if(x>=0&&x<=bw&&y>=0&&y<=bh)onTap([x,y]);
 };
 stage.onpointercancel=stage.onlostpointercapture=e=>pointers.delete(e.pointerId);
 stage.addEventListener('wheel',e=>{
  if(!page)return;e.preventDefault();
  const b=stage.getBoundingClientRect();turn(Math.exp(-e.deltaY*.002),e.clientX-b.left-b.width/2,e.clientY-b.top-b.height/2);
 },{passive:false});
 function stop(){
  pointers.clear();
  clearTimeout(frame);paintId++;job?.cancel();job=null;
  if(loading)loading.destroy().catch(()=>{});
  loading=doc=page=null;canvas.width=canvas.height=1;canvas.hidden=true;
 }
 async function go(num,turn=0){
  const id=++rev;if(!doc)return;
  pointers.clear();
  picker.disabled=true;status('Opening page…');canvas.hidden=true;paintId++;job?.cancel();
  try{
   const next=await doc.getPage(num);
   if(id!==rev||closed)return;
   if(page!==next)page?.cleanup();page=next;
   rotation=turn;const v=page.getViewport({scale:1,rotation:(page.rotate+rotation)%360});bw=v.width;bh=v.height;
   paper.style.width=bw+'px';paper.style.height=bh+'px';$('overlay').setAttribute('viewBox','0 0 '+bw+' '+bh);
   picker.value=String(num);picker.disabled=false;onMove(num);fit();
  }catch(e){
   if(id===rev){picker.disabled=false;status('Page unavailable. Select another page.');onMove(0);}
  }
 }
 picker.onchange=()=>{
  if(!canChange()){picker.value=String(page?.pageNumber||1);return;}
  go(Number(picker.value));
 };
 function focus(b){
  if(!page||!b||!base||!stage.clientHeight)return;
  const [l,t,w,h]=b;
  zoom=limit(Math.min(stage.clientWidth/(w*base),stage.clientHeight/(h*base))*.91,1,12);
  dx=(bw/2-l-w/2)*base*zoom;dy=(bh/2-t-h/2)*base*zoom;
  transform();clearTimeout(frame);frame=setTimeout(paint,80);
 }
 return {
  get page(){return page;},get rotation(){return rotation;},focus,
  rotate(){if(page&&canChange())go(page.pageNumber,(rotation+90)%360);},
  async load(file,initial=1,startRotation=0){
   rev++;const id=rev;stop();picker.disabled=true;picker.replaceChildren();status('Opening foundation…');
   try{
    const [pdf,bytes]=await Promise.all([import('./takeoff-pdf.min.mjs'),file.arrayBuffer()]);
    if(id!==rev||closed)return;
    const sha=await fingerprint(bytes).catch(()=>'');
    if(id!==rev||closed)return;
    pdf.GlobalWorkerOptions.workerSrc=new URL('./takeoff-pdf.worker.min.mjs',import.meta.url).href;
    const task=loading=pdf.getDocument({data:new Uint8Array(bytes),isEvalSupported:false,standardFontDataUrl:new URL('./',import.meta.url).href,wasmUrl:new URL('./',import.meta.url).href});
    const loaded=await task.promise;
    if(id!==rev||closed)return;
    doc=loaded;
    const list=document.createDocumentFragment();
    for(let i=1;i<=doc.numPages;i++)list.append(new Option('Page '+i+' / '+doc.numPages,i));
    picker.append(list);await go(limit(initial,1,doc.numPages),startRotation);
    if(!closed&&loading===task)return {sha,pages:doc.numPages};
   }catch(e){
    if(id===rev&&!closed){stop();status('');throw new Error(e.name==='PasswordException'?'Choose a PDF without a password.':'Couldn’t open that file. Choose a readable PDF.');}
   }
  },
  fit,
  clear(){rev++;stop();status('');},
  close(){closed=true;rev++;observer.disconnect();stop();}
 };
}

// A-3, Elevation K, rear covered porch EPE. Nominal wall/slab outline.
export function pinecrest(){
 return {name:'Pinecrest',parts:[
  {kind:'body',x:0,y:4,w:40,d:56},
  {kind:'garage',x:19,y:0,w:21,d:22.0625},
  {kind:'porch',x:2.375,y:60,w:14.25,d:10.125}
 ],doorWidth:16};
}
const tone={body:'#aec4ed',garage:'#47639b',porch:'#087465',extra:'#8575b7'};
const title={body:'Main floor',garage:'Garage',porch:'Covered porch',extra:'Projection'};
const extent=(parts,key)=>Math.max(...parts.map(p=>key==='x'?p.x+p.w:p.y+p.d));
const size=(w,d)=>fixed(w)+' × '+fixed(d)+' ft';
// Mirror the feet-and-inches callouts on the plan. Rounding here is for
// display only. The decimal fields remain the source for placement.
function architectural(n){
 const u=Math.round(Math.abs(n)*192),f=Math.floor(u/192),i=Math.floor(u/16)%12;
 const rem=u%16,frac=['',' 1/16','⅛',' 3/16','¼',' 5/16','⅜',' 7/16','½',' 9/16','⅝',' 11/16','¾',' 13/16','⅞',' 15/16'][rem];
 const inches=i||rem?(i?i+frac:f?' 0'+frac:frac.trimStart())+'″':'';
 return (Math.abs(u/192-Math.abs(n))>.000001?'≈ ':'')+(n<0?'−':'')+(f||!inches?f+'′':'')+inches;
}
function callout(w,d){
 return [w,d].every(n=>Number.isFinite(n)&&n>0&&n<=1000)&&!(Number.isInteger(w)&&Number.isInteger(d))
   ?architectural(w)+' × '+architectural(d):'';
}
function draft(model){
 const body=model?.parts.find(p=>p.kind==='body');
 if(!body)return [{kind:'body',w:'',d:''}];
 return [body,...model.parts.filter(p=>p!==body)].map(p=>{
  const r={kind:p.kind,w:fixed(p.w),d:fixed(p.d)};
  if(p===body)return r;
  r.x=fixed(p.x-body.x);
  r.y=fixed(p.kind==='garage'?body.y-p.y:p.kind==='porch'?p.y-body.y-body.d:p.y-body.y);
  if(p.kind==='garage')r.door=model.doorWidth?fixed(model.doorWidth):'';
  return r;
 });
}
// A shared edge or a positive overlap connects a projection. Corner-only contact does not.
export function attached(parts){
 const seen=new Set([0]);
 for(const i of seen){
  const a=parts[i];
  parts.forEach((b,k)=>{
   const dx=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x);
   const dy=Math.min(a.y+a.d,b.y+b.d)-Math.max(a.y,b.y);
   if(Math.min(dx,dy)>=-1e-6&&Math.max(dx,dy)>1e-5)seen.add(k);
  });
 }
 return seen.size===parts.length;
}
function readModel(name,rows){
 const list=[];let doorWidth;
 for(const row of rows){
  const {kind}=row,w=feet(row.w),d=feet(row.d);
  if(!(w>=.01&&d>=.01&&w<=1000&&d<=1000))return {error:'Enter a width and depth from 0.01 to 1,000 ft for '+title[kind].toLowerCase()+'.'};
  let x=0,y=0;
  if(kind!=='body'){
   x=feet(row.x);y=feet(row.y);
   if(!(Math.abs(x)<=1000&&Math.abs(y)<=1000))return {error:'Check the position of the '+title[kind].toLowerCase()+'.'};
   if(kind==='garage'){
    y=-y;
    if(row.door.trim()){
     doorWidth=feet(row.door);
     if(!(doorWidth>0&&doorWidth<=w))return {error:'Door width must fit inside the garage. Leave it blank to omit the door.'};
    }
   }
   if(kind==='porch')y+=list[0].d;
  }
  list.push({kind,x,y,w,d});
 }
 const minX=Math.min(...list.map(p=>p.x)),minY=Math.min(...list.map(p=>p.y));
 const parts=list.map(p=>({...p,x:+(p.x-minX).toFixed(9),y:+(p.y-minY).toFixed(9)}));
 const model={name:name.trim(),parts};if(doorWidth)model.doorWidth=doorWidth;
 let error='';
 if(!attached(parts))error='Connect every section to the footprint. Check the offsets.';
 const garage=parts.find(p=>p.kind==='garage');
 if(garage&&doorWidth){
  const center=garage.x+garage.w/2;
  if(parts.some(p=>p!==garage&&p.y<garage.y-1e-6&&p.x<center+doorWidth/2-1e-6&&p.x+p.w>center-doorWidth/2+1e-6))error='The garage door faces another section. Check its position or leave the door width blank.';
 }
 if(!model.name&&!error)error='Enter a house name.';
 return {model,error};
}
function diagram(model,mini=false){
 if(!model)return '';
 const {parts}=model,w=extent(parts,'x'),d=extent(parts,'y');
 const k=Math.min(286/w,287/d),cx=174-w*k/2,cy=157+d*k/2;
 const dim=(x,y,msg,color,sz=12,extra='')=>'<text x="'+x+'" y="'+y+'" font-size="'+sz+'" font-weight="600" fill="'+color+'" text-anchor="middle" dominant-baseline="central" '+extra+'>'+esc(msg)+'</text>';
 const align=(p,kind)=>p.kind===kind;
 let svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 350 350" role="img" aria-label="Per plan footprint, front at bottom">';
 for(const kind of ['body','extra','garage','porch']){
  for(const p of parts.filter(q=>align(q,kind))){
   const x=cx+p.x*k,y=cy-(p.y+p.d)*k,pw=p.w*k,pd=p.d*k;
   svg+='<rect x="'+x+'" y="'+y+'" width="'+pw+'" height="'+pd+'" fill="'+tone[p.kind]+'" stroke="#27446d" stroke-width="1.4"/>';
   if(!mini&&kind!=='body'&&pw>27&&pd>15){
    const label=kind==='porch'?'Porch':kind==='garage'?'Garage':'Extra';
    svg+=dim(x+pw/2,y+pd/2,label,'white',Math.min(12,pw/(label.length*.72)));
   }
   if(kind==='garage'&&model.doorWidth){
    const half=model.doorWidth*k/2;
    svg+='<path d="M'+(x+pw/2-half)+' '+(y+pd)+'h'+(2*half)+'" stroke="white" stroke-width="3"/>';
   }
  }
 }
 svg+='<path d="M'+cx+' 311v10m0-5h'+(k*w)+'m0-5v10" stroke="#7587a4" fill="none"/>';
 svg+=dim(174,332,'FRONT   ·   '+fixed(w)+' ft','#304975',mini?19:12);
 return svg+'</svg>';
}

// Associate the printed label with both ticks of its own dimension line.
// A nearby string alone is never evidence for an opening or an offset.
function planEvidence(c,ppf){
 if(!c?.chains||!ppf||c.scan)return null;
 const {chains}=c;
 const [L,T,W,D]=c.body,R=L+W,B=T+D;
 const entries=[],notes=[],close=(a,b)=>Math.abs(a-b)<Math.max(1,W*.0015);
 const add=(name,kind,key,vertical,start,len,at,span=0)=>{
  if(!(len>0))return;
  const picks=chains.filter(v=>v.vertical===vertical&&close(v.a,start)&&close(v.b,start+len)&&
   Math.min(Math.abs(v.axis-at),Math.abs(v.axis-at-span))<Math.max(W,D)*.34);
  picks.sort((u,v)=>Math.abs(u.axis-at)-Math.abs(v.axis-at));
  if(picks.length){
   const p=picks[0];
   entries.push({...p,name,kind,key});
   return p;
  }
 };
 add('Main width','body','w',false,L,W,T,D);
 if(c.stepped&&c.garage&&c.extras.length===2){
  // The rectangular body is only the middle of a stepped plan. Tie the
  // second width and total wall depth to their own printed overall ticks.
  const [x,t,w,h]=c.extras[0],F=c.garage[1]+c.garage[3];
  if(!entries.some(q=>q.name==='Main width'))add('Main width','body','w',false,L,W,t,F-t);
  const wing=add('Rear wing width','extra','w',false,x,w,t);
  if(wing)entries.at(-1).partIndex=3;
  const step=add('Rear wing depth','extra','d',true,t,h,L,W);
  if(step)entries.at(-1).partIndex=3;
  add('Rear wall to garage front','garage','wallDepth',true,t,F-t,L,W);
  const [ax,ay,aw,ad]=c.extras[1];
  if(add('Entry width','extra','w',false,ax,aw,F))entries.at(-1).partIndex=4;
  if(add('Entry depth','extra','d',true,ay,ad,L))entries.at(-1).partIndex=4;
 }
 add('Main depth','body','d',true,T,D,L,W);
 if(c.garage){
  const [x,y,w,h]=c.garage,F=y+h,right=close(x+w,R);
  const garage=add('Garage width','garage','w',false,x,w,F);
  const bay=add('Garage depth','garage','d',true,y,h,right?R:L);
  if(c.door)add('Door opening','garage','door',false,x+(w-c.door)/2,c.door,F);
  if(F>B+.5)add('Garage projection','garage','y',true,B,F-B,right?R:L,right?-W:W);
  if(x>L+.5)add('Garage left offset','garage','x',false,L,x-L,F);
  const total=add('Depth to garage','garage','front',true,T,F-T,right?R:L,right?-W:W);
  // Only compare adjoining lengths when the end ticks align with the
  // outer length. Keep every printed number, even on an inconsistent sheet.
  if(bay&&total){
   const other=chains.find(v=>v.vertical&&close(v.axis,bay.axis)&&close(v.a,total.a)&&close(v.b,bay.a));
   if(other){
    const delta=other.ft+bay.ft-total.ft;
    if(Math.abs(delta)>1/384)notes.push({title:'Garage dimension chain',delta,items:[other,bay,total],
     text:architectural(other.ft)+' + '+architectural(bay.ft)+' = '+architectural(other.ft+bay.ft)+'. The overall depth reads '+architectural(total.ft)+'.'});
   }
  }
 }
 if(c.porch){
  const [x,y,w,h]=c.partial||c.porch;
  add('Porch width','porch','w',false,x,w,y);
  add('Porch depth','porch','d',true,y,h,x-(c.porch[0]-L),W);
  const gap=c.porch[0]-L;
  if(gap>.5)add('Porch left offset','porch','x',false,x-gap,gap,y);
 }
 if(c.extras.length===1){
  const [x,y,w,d]=c.extras[0];
  if(close(y,B)){
   add('Entry width','extra','w',false,x,w,y+d);
   add('Entry depth','extra','d',true,y,d,L,W);
   add('Entry left offset','extra','x',false,L,x-L,y+d);
   add('Depth to entry','extra','span',true,T,y+d-T,L,W);
  }
 }
 if(!entries.length)return null;
 return {entries,notes};
}
function dimensionState(proof,rows){
 if(!proof)return [];
 return proof.entries.map(entry=>{
  const r=entry.partIndex===undefined?rows.find(t=>t.kind===entry.kind):rows[entry.partIndex]?.kind===entry.kind?rows[entry.partIndex]:null;
  const v=r?(entry.key==='wallDepth'?feet(rows[3]?.y)+feet(rows[3]?.d)+feet(r.y):entry.key==='span'?feet(rows[0].d)-feet(r.y):entry.key==='front'?feet(rows[0].d)+Math.max(0,feet(r.y)):feet(r[entry.key])):NaN;
  return {...entry,v,different:!Number.isFinite(v)||Math.abs(v-entry.ft)>1/384};
 });
}

// A match count alone says nothing about omitted dimensions. Require a
// single complete CAD outline and account for each projection and offset.
// Return the specific reason to pause, or an empty string for a direct test.
function outlineException(c,count,proof,rows,anchor,detail){
 const unresolved='I checked the scale, wall outline and projections against the drawing.';
 if(c?.stepped)return c.pairedPatio?'I checked the main plan and the separate rear porch option on the PDF.':'I checked the inset porch, entry, garage door and outer edges on the PDF.';
 if(c?.unmatchedPorch&&!rows.some(r=>r.kind==='porch'))return 'I checked the outline and want to test it without the unmatched porch.';
 if(proof?.notes.length)return 'I reviewed the garage depth difference for this preliminary fit.';
 if(!c||!anchor||!proof||c.scan||c.method!=='Dimension lines')return unresolved;
 const checks=dimensionState(proof,rows);
 const edited='I checked the changes to the footprint against the drawing.';
 if(checks.some(q=>q.different))return edited;
 if(count!==1||c.mainPanels!==1||c.incompletePage)return 'I checked the selected outline and elevation against the full sheet.';
 if(c.unmatchedPorch||c.ambiguousPorch)return 'I checked the rear wall and porch option against the drawing.';
 if(!(c.ppf>0&&c.matches>=2)||c.estimated||Math.abs(1/anchor.ratio-c.ppf)>1e-6)return unresolved;
 const [L,T,W,D]=c.body;
 const near=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<.000002;
 if(!near(L,anchor.left)||!near(T+D,anchor.bottom))return unresolved;
 if(!!detail!==!!c.partial||detail&&(!c.porch||!near(detail.dx,c.partial[0]-c.porch[0])||
   !near(detail.dy,c.partial[1]-c.porch[1])))return unresolved;
 // Compare every field, even those with no dedicated printed label. This
 // includes newly added sections and the position of a previously flush edge.
 const expected=projectedRows(c,c.ppf);
 if(expected.length!==rows.length||expected.some((q,i)=>q.kind!==rows[i].kind||
   Object.keys(q).some(k=>k!=='kind'&&q[k]!==rows[i][k]&&!near(feet(q[k]),feet(rows[i][k])))))return edited;
 const has=(kind,key)=>checks.some(q=>q.kind===kind&&q.key===key);
 const aligned=r=>near(feet(r.x),0)||near(feet(r.x)+feet(r.w),feet(rows[0].w));
 if(!has('body','w')||!has('body','d'))return unresolved;
 for(const q of checks){
  // A repeated label on the same pair of ticks must agree. Nearby interior
  // dimensions on a different pair of ticks describe a different span.
  if(!(q.ft>0&&Math.abs((q.b-q.a)/c.ppf-q.ft)<1/96))return unresolved;
  if(c.chains.some(v=>v.vertical===q.vertical&&Math.abs(v.a-q.a)<c.ppf/96&&Math.abs(v.b-q.b)<c.ppf/96&&
    Math.abs(v.axis-q.axis)<Math.max(W,D)*1.6&&Math.abs(v.ft-q.ft)>1/384))
    return 'I checked the conflicting labels for '+q.name.toLowerCase()+'.';
 }
 if(c.extras.length>1)return unresolved;
 for(const r of rows.slice(1)){
  const k=r.kind,hasKey=key=>has(k,key);
  const xKnown=aligned(r)||hasKey('x');
  if(k==='garage'&&!(hasKey('w')&&hasKey('d')&&xKnown&&hasKey('door')&&
     (near(feet(r.y),0)||hasKey('y')||hasKey('front'))))
    return 'I checked the garage dimensions and position on the plan.';
  if(k==='porch'&&!(hasKey('w')&&hasKey('d')&&xKnown&&near(feet(r.y),0)))
    return 'I checked the porch dimensions and position on the plan.';
  if(k==='extra'&&!(hasKey('w')&&xKnown&&(hasKey('d')||hasKey('span'))&&near(feet(r.y),-feet(r.d))))
    return 'I checked the dimensions and position of the projection.';
 }
 return '';
}
export function withoutPorch(source){
 const parts=source.parts.filter(p=>p.kind!=='porch');
 if(!attached(parts))return null;
 const x=Math.min(...parts.map(p=>p.x)),y=Math.min(...parts.map(p=>p.y));
 return {...source,parts:parts.map(p=>({...p,x:+(p.x-x).toFixed(9),y:+(p.y-y).toFixed(9)}))};
}
function briefDimension(v){
 return Number.isFinite(v)?architectural(v):'—';
}
function partCaption(row,rows,omit){
 const x=feet(row.x),y=feet(row.y),w=feet(row.w),a=feet(rows[0].w);
 if(row.kind==='garage'){
  const side=Number.isFinite(x+w+a)?(Math.abs(x+w/2-a/2)<.01?'Centered':x+w/2>a/2?'Right':'Left'):'';
  return [side,Number.isFinite(y)?(y>0?architectural(y)+' forward':y<0?architectural(-y)+' recessed':'Flush front'):'',feet(row.door)>0?architectural(feet(row.door))+' door':''].filter(Boolean).join(' · ');
 }
 if(row.kind==='porch')return [omit?'Excluded':'',Number.isFinite(x)?(x===0?'Left aligned':x<0?architectural(-x)+' past left':architectural(x)+' from left'):'',Number.isFinite(y)?(y===0?'Flush to rear':y<0?architectural(-y)+' inset':architectural(y)+' beyond rear'):''].filter(Boolean).join(' · ');
 return '';
}


// Reviewed dimensions stay in feet. All coordinates below are for display only.
function reviewDrawing(m,selected=-1,hazel=false){
 if(!m?.parts?.length)return '';
 const parts=m.parts,W=extent(parts,'x'),D=extent(parts,'y');
 if(!(W>0&&D>0&&Number.isFinite(W+D)))return '';
 const body=parts.find(p=>p.kind==='body'),porch=parts.find(p=>p.kind==='porch');
 const k=Math.min(466/W,361/D),left=317-W*k/2,right=317+W*k/2,top=200-D*k/2,bottom=200+D*k/2;
 const boxes=parts.map((p,i)=>({i,p,l:left+p.x*k,r:left+(p.x+p.w)*k,t:bottom-(p.y+p.d)*k,b:bottom-p.y*k}));
 const stack={body:0,extra:1,garage:2,porch:3};
 boxes.sort((u,v)=>stack[u.p.kind]-stack[v.p.kind]||v.p.w*v.p.d-u.p.w*u.p.d);
 const navy='#223e64',grey='#657b98',teal='#096b60';
 const fmt=n=>architectural(n).replace(/′(?=[¼½¾⅛⅜⅝⅞])/,'′0').replace(/′(?=\d)/,'′ ');
 const label=(x,y,s,sz,color,wt=620,align='middle',attr='')=>'<text x="'+x+'" y="'+y+'" fill="'+color+'" font-size="'+sz+'" font-weight="'+wt+'" text-anchor="'+align+'" dominant-baseline="central" '+attr+'>'+esc(s)+'</text>';
 const path=(d,color=grey,stroke=1.15)=>'<path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="'+stroke+'"/>';
 const mark=(x,y)=>path('M'+(x-4)+' '+(y+4)+'l8 -8',navy,1.8);
 const len=(s,size)=>[...s].reduce((a,c)=>a+size*(' ′il'.includes(c) ? .32:'1″tf'.includes(c) ? .50:'¼½¾⅛⅜⅝⅞≈×wmM'.includes(c) ? .94:.65),0);
 // Locate a label in a single unobstructed portion of the section, even for
 // overlapping garages, projections, and parts extending past either wall.
 function room(box,index){
  const cuts=boxes.slice(index+1).filter(z=>z.r>box.l&&z.l<box.r&&z.t<box.b&&z.b>box.t);
  const xs=[box.l,...cuts.flatMap(z=>[z.l,z.r]).filter(x=>x>box.l&&x<box.r),box.r].sort((a,b)=>a-b);
  cuts.sort((a,b)=>a.t-b.t);
  let best=0,area=null;
  for(let i=0;i<xs.length-1;i++)for(let j=i+1;j<xs.length;j++){
   const l=xs[i],r=xs[j],w=r-l;
   let t=box.t;
   function add(b){
    const h=b-t;
    if(h<=0)return;
    const score=Math.min(w,h*2.55)*Math.sqrt(w*h);
    if(score>best){best=score;area={x:(l+r)/2,y:(t+b)/2,w,h,t,b};}
   }
   for(const z of cuts)if(z.r>l&&z.l<r){add(z.t);t=Math.max(t,z.b);}
   add(box.b);
  }
  return area;
 }
 let svg='<svg xmlns="http://www.w3.org/2000/svg" class="acf-dimensioned" viewBox="0 0 634 480" role="group" aria-label="Foundation, front at bottom" style="font-variant-numeric:tabular-nums;user-select:none;-webkit-user-select:none">';
 // Keep the overall depth on the side opposite the covered-porch annotation.
 const direction=porch&&porch.x+porch.w/2>W/2?-1:1;
 const out=direction>0?left:right,inside=direction>0?right:left;
 const extreme=items=>direction>0?Math.max(...items.map(v=>v.r)):Math.min(...items.map(v=>v.l));
 const depthX=inside+direction*35,widthY=bottom+30;
 const rear=extreme(boxes.filter(v=>Math.abs(v.t-top)<.01));
 const front=extreme(boxes.filter(v=>Math.abs(v.b-bottom)<.01));
 const low=side=>Math.max(...boxes.filter(z=>Math.abs(z[side]-(side==='l'?left:right))<.01).map(z=>z.b));
 svg+=path('M'+left+' '+(low('l')+5)+'V'+(widthY+7)+'M'+right+' '+(low('r')+5)+'V'+(widthY+7)+
  'M'+(rear+direction*5)+' '+top+'H'+(depthX+direction*7)+'M'+(front+direction*5)+' '+bottom+'H'+(depthX+direction*7),'#8b9eb7');
 svg+=path('M'+left+' '+widthY+'H'+right+'M'+depthX+' '+top+'V'+bottom);
 svg+=mark(left,widthY)+mark(right,widthY)+mark(depthX,top)+mark(depthX,bottom);
 const tx=depthX+direction*17;
 svg+=label(tx,200,fmt(D),17,navy,690,'middle','transform="rotate(-90 '+tx+' 200)"');
 svg+=label(317,widthY+16,fmt(W),17,navy,690);
 svg+=label(317,widthY+42,'FRONT',13,'#45607f',700,'middle','letter-spacing="2"')+path('M312 '+(widthY+55)+'l5 4 5 -4','#45607f',2);
 const roomOut=direction>0?out:634-out,anchor=direction>0?'end':'start';
 let note=null;
 for(const [j,box] of boxes.entries()){
  const {p,i,l,t,r,b}=box,w=r-l,h=b-t,kind=p.kind,isMain=kind==='body';
  const a=room(box,j),dims=fmt(p.w)+' × '+fmt(p.d),name=kind==='extra'&&p.y>=body.y+body.d-1e-5?'Rear wing':kind==='extra'&&p.y<body.y&&!hazel?'Front entry':hazel&&kind==='extra'&&p.y<body.y&&parts.filter(t=>t.kind==='extra').length===1?'Front stoop':hazel&&isMain?'Foundation':title[kind],color=isMain?navy:'#fff';
  const door=kind==='garage'&&m.doorWidth>0&&m.doorWidth<=p.w?m.doorWidth:0;
  const desc=name+' '+dims+(door?', '+fmt(door)+' door':'');
  svg+='<g data-section="'+i+'" tabindex="0" role="button" aria-label="'+esc(desc)+'" style="cursor:pointer;touch-action:manipulation">';
  svg+='<rect x="'+l+'" y="'+t+'" width="'+w+'" height="'+h+'" fill="'+(isMain?'#c7d9f7':tone[kind])+'" stroke="'+(kind==='porch'?'#084f49':navy)+'" stroke-width="1.8"/>';
  if(w>14&&h>14)svg+='<rect x="'+(l+3.5)+'" y="'+(t+3.5)+'" width="'+(w-7)+'" height="'+(h-7)+'" fill="none" stroke="white" stroke-opacity="'+(isMain ? .62 : .28)+'" stroke-width="1"/>';
  if(i===selected&&Math.min(w,h)>7)svg+='<rect x="'+(l+2.5)+'" y="'+(t+2.5)+'" width="'+(w-5)+'" height="'+(h-5)+'" fill="none" stroke="'+(isMain?'#274a9d':'white')+'" stroke-width="3"/>';
  let annotated=false;
  if(kind==='porch'&&body&&a){
   const dx=p.x-body.x,offset=Math.abs(dx)<1e-6?'Left edges align':fmt(Math.abs(dx))+(dx>0?' from left':' past left');
   const size=15,y=Math.max(36,Math.min(a.y,bottom-26)),edge=direction>0?l:r,elbow=out-24*direction;
   const clear=!boxes.some(z=>z!==box&&a.y>z.t&&a.y<z.b&&(direction>0?z.l<edge:z.r>edge));
   if(clear&&Math.max(len(dims,size),len(name,size),len(offset,14))<roomOut-46){
    const x=elbow-direction*12;
    svg+=path('M'+elbow+' '+a.y+'H'+(edge+direction*4),teal,1.45);
    svg+='<circle cx="'+(edge+direction*4)+'" cy="'+a.y+'" r="3.6" fill="white" stroke="'+teal+'" stroke-width="1.5"/>';
    svg+=label(x,y-19,name,size,teal,670,anchor)+label(x,y+1,dims,size,navy,630,anchor)+label(x,y+21,offset,14,'#475e7e',530,anchor);
    note=[y-31,y+32];annotated=true;
   }
  }
  if(kind==='extra'&&body&&p.y<body.y&&a&&a.h<49&&roomOut>130){
   const edge=direction>0?l:r,elbow=out-16*direction,x=elbow-11*direction;
   const clear=!boxes.some(z=>z!==box&&a.y>z.t&&a.y<z.b&&(direction>0?z.l<edge:z.r>edge));
   if(clear&&len(dims,14)<roomOut-31){
    svg+=path('M'+elbow+' '+a.y+'H'+(edge+direction*5),'#675397',1.45);
    svg+='<circle cx="'+(edge+direction*5)+'" cy="'+a.y+'" r="3.4" fill="white" stroke="#675397"/>';
    svg+=label(x,a.y-9,name,14,'#564585',660,anchor)+label(x,a.y+9,dims,14,navy,620,anchor);
    note=[a.y-19,a.y+19];annotated=true;
   }
  }
  if(door){
   const start=(l+r-door*k)/2,end=start+door*k;
   svg+=path('M'+start+' '+b+'H'+end,'#f5f8fc',4.7)+path('M'+start+' '+(b-3)+'v6M'+end+' '+(b-3)+'v6',navy,1.7);
  }
  if(a&&!annotated){
   const showDoor=door&&a.h>=86&&Math.abs(a.b-b)<.1&&len(fmt(door)+' door',14)<a.w-13;
   const y=a.y-(showDoor?12:0),max=a.w-12;
   const ds=Math.min(isMain?17:15.5,max/len(dims,1));
   const heading=len(name,15)>max?(kind==='porch'?'Porch':name==='Rear wing'?'Wing':name):name;
   const hs=Math.min(isMain?19:16,max/len(heading,1));
   const two=ds>=12&&hs>=12&&a.h>=49;
   if(hs>=12&&a.h>=25)svg+=label(a.x,y-(two?11:0),heading,hs,color,680);
   if(two)svg+=label(a.x,y+11,dims,ds,color,isMain?560:530);
   if(showDoor)svg+=label(a.x,b-17,fmt(door)+' door',14,'#f4f8ff',580);
  }
  svg+='</g>';
 }
 const garage=boxes.find(z=>z.p.kind==='garage');
 if(garage&&body&&garage.p.y<body.y-.001){
  const x=out-23*direction,from=bottom-body.y*k,to=garage.b,y=(from+to)/2;
  const start=left+(body.x+(direction<0?body.w:0))*k,end=direction>0?garage.l:garage.r;
  const desc=fmt(body.y-garage.p.y)+' projection';
  const unobstructed=to-from>7&&direction*(end-start)>=-.01&&!boxes.some(z=>z!==garage&&z.b>from+.01&&z.t<to-.01&&(direction>0?z.l<end:z.r>end));
  if(unobstructed&&len(desc,14)<roomOut-42&&(!note||note[0]>to+13||note[1]<from-13)){
   svg+=path('M'+(start-direction*4)+' '+from+'H'+(x-direction*6)+'M'+(end-direction*4)+' '+to+'H'+(x-direction*6),'#8394b0');
   svg+=path('M'+x+' '+from+'V'+to)+mark(x,from)+mark(x,to);
   svg+=label(x-direction*11,y,desc,14,navy,630,anchor);
  }
 }
 return svg+'</svg>';
}


const uploadIcon='<svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 16V4M6.5 9.5 12 4l5.5 5.5M4 15v4h16v-4"/></svg>';
const btn=(id,text,cls='',attrs='')=>'<button type="button" data-fd="'+id+'" class="'+cls+'" '+attrs+'>'+text+'</button>';
function template(){
 return `<div class="acf-foundation">
  <div class="acf-head"><div><div class="acf-kicker">CUSTOM LOT FIT</div><h2>Foundation plan</h2></div>
   <div class="acf-actions">${btn('cancel','Cancel')}${btn('save','Test on lot','acf-action')}</div></div>
  <dialog class="acf-proofBox" data-fd="proofBox" aria-labelledby="acfProofTitle">
   <header><div><div class="acf-kicker">FOUNDATION PLAN</div><h3 id="acfProofTitle">Check dimensions</h3></div>
    <button type="button" data-fd="proofClose" class="acf-action">Done</button></header>
   <div class="acf-lens"><div><span data-fd="lensLabel"></span><b data-fd="lensValue"></b><small>Tap any value below to enlarge it.</small></div><canvas data-fd="proofLens" aria-label="Enlarged dimension on source plan" width="510" height="150"></canvas></div>
   <div data-fd="proofScroll">
    <div data-fd="proofNote" class="acf-chain" hidden></div>
    <div class="acf-rowCaps"><span>Dimension</span><span>PDF</span><span>Draft</span><span>Check</span></div>
    <div data-fd="proofRows"></div>
    <p class="acf-tip">Matches compare individual labels with the full foundation. Check the elevation, offsets and any missing projections on the original drawing.</p>
   </div>
  </dialog>
  <div class="acf-columns">
   <div class="acf-panel acf-plan">
    <div class="acf-plan-head"><div class="acf-file"><b data-fd="source">Per plan footprint</b><span data-fd="fileinfo">Front of the house faces down</span></div>
     ${btn('upload',uploadIcon+'<span data-fd="uploadLabel">Upload PDF</span>','acf-secondary')}
     <input type="file" data-fd="file" accept=".pdf,application/pdf" aria-label="Upload foundation PDF" hidden></div>
    <div data-fd="prompt" class="acf-prompt" role="status" hidden></div>
    <div data-fd="tools" class="acf-tools" hidden>
     <div class="acf-mode"><button data-fd="assembled">Footprint</button><button data-fd="drawing">On plan</button><button data-fd="bare">Original</button></div>
     <div class="acf-tools-right">
      <button type="button" data-fd="spin" title="Turn the page clockwise" aria-label="Rotate PDF clockwise">↻ 90°</button>
     </div>
    </div>
    <div data-fd="view" class="acf-view">
     <div data-fd="empty" class="acf-empty"><svg width="66" height="66" viewBox="0 0 60 60" fill="none" aria-hidden="true"><rect x="1" y="1" width="58" height="58" rx="15" fill="#e1e9f8" stroke="#c7d5ee"/><path d="M15 19H20V13H31V19H45V47H30V42H15ZM30 42V33H45M20 19H31" stroke="#425b9e" stroke-width="2" stroke-linejoin="round"/><path d="M20 13H31V19H20z" fill="#208376"/></svg>
      <b>Read a foundation plan</b><span>Choose a PDF to read the footprint and check the printed dimensions.</span>
      ${btn('choose','Choose foundation PDF','acf-action')}${btn('sample','Try the Pinecrest example','acf-link')}</div>
     <div data-fd="shape" class="acf-shape" hidden></div>
     <div data-fd="stage" class="acf-stage" hidden><div data-fd="paper" class="acf-paper">
      <canvas data-fd="canvas" hidden></canvas><svg data-fd="overlay" aria-hidden="true"></svg></div><div data-fd="notice" role="status" hidden></div></div>
    </div>
    <div data-fd="jumpBar" class="acf-jumps" hidden></div>
    <div data-fd="reader" class="acf-reader" hidden>
     <div class="acf-actions"><select aria-label="Foundation page" data-fd="page"></select>
      ${btn('minus','−','','aria-label="Zoom out"')}${btn('fit','Fit page') }${btn('focus','Fit outline')}${btn('plus','+','','aria-label="Zoom in"')}${btn('remove','Remove PDF','acf-link')}</div>
     <div data-fd="trace" class="acf-trace" hidden><div data-fd="guide"></div>${btn('stop','Stop tracing','acf-link')}</div>
    </div>
    <div data-fd="legend" class="acf-legend" hidden></div>
    <div data-fd="annotation" class="acf-annotation" hidden></div>
   </div>
   <div class="acf-panel acf-fields">
    <div class="acf-start" data-fd="startPanel">
      <span class="acf-kicker" data-fd="startKicker">PLAN READER</span>
      <h3 data-fd="startTitle">Review your foundation</h3>
      <p data-fd="startNote"></p>
      <div data-fd="startHelp"><span>01</span><div><b>Main foundation</b><small>Exterior walls, garage and front projections</small></div>
       <span>02</span><div><b>Available options</b><small>Switch the covered porch on or off</small></div>
       <span>03</span><div><b>Dimension check</b><small>Compare the footprint with the printed values</small></div>
      </div>
      <button type="button" data-fd="enterBox" class="acf-link">Enter dimensions manually</button>
    </div>
    <div data-fd="reviewHead" class="acf-review-head" hidden>
      <div><div class="acf-kicker" data-fd="reviewLabel">FOUNDATION</div><h3 data-fd="reviewName"></h3></div>
      <button type="button" data-fd="adjust" aria-expanded="false">Adjust dimensions</button>
    </div>
    <label class="acf-model-name">House name<input data-fd="name" maxlength="60" placeholder="Enter a house name" autocomplete="off" required></label>
    <div class="acf-tally"><div data-fd="thumbnail" class="acf-thumb" hidden></div>
     <div><span>Overall footprint</span><b data-fd="overall">Add dimensions</b><div data-fd="imperial" class="acf-imperial"></div><small data-fd="span">Per plan · front at bottom</small></div></div>
    <div data-fd="porchChoices" class="acf-choices" role="group" aria-label="Porch option for this test" hidden>
     <button data-fd="noPorch" type="button">Without porch<small></small></button>
     <button data-fd="withPorch" type="button">With porch<small></small></button>
    </div>
    <div class="acf-ruler" data-fd="ruler" hidden>
     <div class="acf-ruler-top"><strong data-fd="basis"></strong><button type="button" data-fd="setscale">Set scale</button></div>
     <div data-fd="calibration" hidden><label>Printed main floor width (ft)<span>
      <input type="text" data-fd="calibrate" maxlength="26" placeholder="Width on plan" autocomplete="off">
      <button type="button" data-fd="rescale" class="acf-secondary">Scale all</button></span></label>
      <small>Rescales all detected sections. Use the main rectangle only.</small></div>
    </div>
    <div class="acf-print" data-fd="checkPrint" hidden><div><b data-fd="printSummary"></b><span data-fd="flagPrint"></span></div>
     <button data-fd="comparePrint" type="button">Compare</button></div>
    <div data-fd="report" class="acf-report" role="status" hidden></div>
    <div class="acf-breakdown" data-fd="picked" hidden></div>
    <div class="acf-finePrint" data-fd="limits" hidden></div>
    <div class="acf-tip" data-fd="tip">Enter decimal feet or feet and inches, such as 14.25 or 14′3″.</div>
    <div class="acf-editTip" data-fd="editTip" hidden><b data-fd="fieldsName">Sections</b><span>Tap to adjust</span></div>
    <div data-fd="parts"></div>
    <div class="acf-more"><div data-fd="more" class="acf-actions"></div><button type="button" class="acf-link" data-fd="restoreRead" hidden>Reset dimensions</button></div>
    <label data-fd="verify" class="acf-verify" hidden><input type="checkbox" data-fd="verified"><span>I checked the scale, outline and all projections against the plan.</span></label>
    <div data-fd="check" class="acf-tip">Use the outside of the foundation walls for the fit.</div>
    <div class="acf-actions acf-bottom">${btn('done','Test on lot','acf-action')}</div>
   </div>
  </div></div>`;
}

const pathLabels=(()=>{
// Small dictionary for horizontal and quarter-turned CAD labels flattened to
// one filled contour path per glyph. No font files, browser canvas or OCR API.
// The features are normalized 12×12 ink masks, separately weighted by aspect.
// Return only whole words and fully punctuated feet/inch expressions.
function pathLabels(ops,viewport){
const alphabet=[["F",56,"ffffff00f00f00f7ff7ff00f00f00f00f00f"],["O",77,"1f83fc70ee07e07e07e07e07e0770e3fc1f8"],["U",64,"e07e07e07e07e07e07e07e07e07f0f7fe1f8"],["N",65,"e07e0fe1fe3fe3fe77ee7fe7fc7f87f07e07"],["D",69,"1ff3ff707e07e07e07e07e07e077073ff1ff"],["A",82,"0700f00f01f819819839c3fc7fe706606e07"],["T",65,"ffffff0f00f00f00f00f00f00f00f00f00f0"],["I",16,"ffffffffffffffffffffffffffffffffffff"],["S",64,"1f87fe70ee0e03e3fc7f0f00e07f0f7fe3f8"],["L",58,"007007007007007007007007007007ffffff"],["B",69,"3ff7ff7076077073ff7ffe07e07e077ff3ff"],["G",74,"1f87fcf0e607007007fc7fc7e07e0effc3f0"],["R",74,"1ff3ff7077077073ff0ff1e73c7387707f07"],["E",62,"ffffff0070070077ff7ff007007007ffffff"],["P",63,"3ff7fff07e07e077ff7ff007007007007007"],["C",69,"1f07fcf0ee07007007007007e0770e7fc1f8"],["V",76,"e0760670e70e30c39c3981b81f80f00f00f0"],["C",69,"1f07fcf0ee07007007007007e0770e7fc1f0"],["H",66,"e07e07e07e07e07ffffffe07e07e07e07e07"],["W",107,"c63c63cf34f26f66b669679e39c39c30c30c"],["0",52,"1f830c606e07c03c03c03c03e0760630c1f8"],["1",30,"e00fc0ff8f1ff00f00f00f00f00f00f00f00"],["2",54,"3f870ee06c06e007003800e003800c006fff"],["3",53,"1f830e6076003001e0700e00c00e0770e1f8"],["4",57,"3803c036033031830c306303fff300300300"],["5",54,"7fc00c00e0063fe70ee00c00c0060770e1f8"],["6",53,"1f071ce060071f379fe07c07c07e0671c1f8"],["7",54,"fffe003001800c00e0070030038038018018"],["8",53,"1f870e60660670e1f870ee07c03e0770e1f8"],["9",53,"1f830e607e03e03e07f9ecf8e0060738e0f8"],["/",31,"e007003801c01c00e007003803801c00e007"],["'",32,"fffffffffffffffffffff7fe7fe3fc3fc1fc"],["\"",85,"f9ff9ff9ff9ff9ff9ff0ff0f70e70e70e70e"],["-",251,"ffffffffffffffffffffffffffffffffffff"],["E",61,"fff0030030030037ff7ff003003003003fff"],["O",76,"1f839c606c03c03c03c03c03c0360639c1f8"],["T",65,"fff060060060060060060060060060060060"],["A",77,"0600700d009819818830c3fc206606602c03"],["N",65,"c07c07c0fc1bc33c73ce3cc3d83f03e03c03"],["R",72,"1ff3036036036033ff07f1c3183303603e03"],["S",63,"1f878e60640600e1fc7c0e00c03c0771e1f8"],["L",51,"007007007007007007007007007007007fff"],["F",55,"fff0030030030037ff7ff003003003003003"],["P",63,"3ff703c03c03c037033ff003003003003003"],["D",68,"1ff383603c03c03c03c03c03c036033831ff"],["C",70,"1f071c606403003003003003c0360671c1f8"],["G",73,"1f071c406c03003003f83c03c03c06f1c3f0"],["B",62,"1ff7836036036031ff783c03c03c037033ff"],["U",63,"1f878e60640600e1fc7c0e00c03c0771e1f8"],["W",106,"861c634624e249249249229438c30c30c30c"],["H",64,"c03c03c03c03c03fffc03c03c03c03c03c03"],["M",78,"c07e07e07f0fd0bd0bd9bc93c93cf3c63c63"],["V",75,"c0340260660630c30c1081980900f00f0060"]].map(([letter,aspect,hex])=>[letter,aspect/100,hex.match(/.../g).map(x=>parseInt(x,16))]);
// Extra bold title glyphs are separate from dimension recognition.
const titleAlphabet=alphabet.concat([
 ['M',79,'f0ff0ff0fd9bd9bd9bdfbcf3cf3cf3cf3c63'],
 ['Z',67,'ffeffe7803c01e00f007803c01e00fffffff'],
 ['0',52,'1f87fe70ef0ff0ff0ff0ff0ff0f70e7fe1f8']
].map(([letter,aspect,hex])=>[letter,aspect/100,hex.match(/.../g).map(x=>parseInt(x,16))]));
const titleRuns=[];
const population=new Uint8Array(4096);
for(let i=1;i<population.length;i++)population[i]=population[i>>1]+(i&1);
const mul=(a,b)=>[a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];
const glyphs=[],stack=[],labels=[];
let m=viewport.transform,fill='',total=0;
for(let k=0;k<ops.fnArray.length;k++){
 const op=ops.fnArray[k],a=ops.argsArray[k];
 if(op===10||op===74){stack.push([m,fill]);if(op===74&&a[0])m=mul(m,a[0]);}
 else if(op===11||op===75){if(stack.length)[m,fill]=stack.pop();}
 else if(op===12)m=mul(m,a);
 else if(op===59)fill=a[0];
 else if(op===91&&fill!=='#ffffff'&&[22,23,24,25].includes(a[0])){
   const path=a[1]?.[0];
   if(!path||path.length<10||path.length>3800)continue;
   if((total+=path.length)>6500000||glyphs.length>12500)return [];
   const g=mask(path,m); if(g)glyphs.push(g);
 }
}
if(glyphs.length<4)return [];
function identify(g,orientation,title=false){
 const mask=code(g,(4-orientation)%4),ratio=g.w/g.h;
 let first=100,second=100,c='?';
 for(const [letter,r,bits] of title?titleAlphabet:alphabet){
  const diff=Math.abs(ratio-r)/r;
  if(diff>.35)continue;
  let v=diff*34;
  for(let i=0;i<12;i++)v+=population[mask[i]^bits[i]];
  if(v<first){if(c!==letter)second=first;c=letter;first=v}
  else if(c!==letter&&v<second)second=v;
 }
 if(first>(title?5:14)||second-first<2.5)return '?';
 return c;
}
function read(line,vertical,sign,orientation,part=false){
 const first=line[0],end=line.at(-1);
 const x1=first.x-first.w/2,x2=end.x+end.w/2;
 const top=Math.min(...line.map(g=>g.y-g.h/2)),bot=Math.max(...line.map(g=>g.y+g.h/2));
 const text=line.map(g=>g.char).join('');
 const label={text,x:sign*(vertical?-(top+bot):(x1+x2))/2,y:sign*(vertical?(x1+x2):(top+bot))/2,w:x2-x1,h:bot-top,vertical};
 // Title blocks run along a sheet edge. Work in reading coordinates so the
 // same checks apply to upright and quarter-turned pages. Require the name,
 // drawing title and printed set number together before emitting a suggestion.
 const across=vertical?viewport.width:viewport.height,center=vertical?label.x:label.y;
 if(!part&&Math.min(center,across-center)<across*.18&&/^[A-Z0-9?]+$/.test(text)&&
    line.every(g=>g.h>=.85*label.h)){
  const word=line.map(g=>identify(g,orientation,true)).join('');
  if(/^(?:[A-Z]{4,20}|[A-Z]{3}\d{2})$/.test(word))
   titleRuns.push({word,orientation,x:x1,y:(top+bot)/2,h:label.h,label});
 }
 // CAD labels often draw several words as one run. Accept only known
 // phrases with actual inter-word gaps. Give each word its own bounds so
 // the room and porch tests can locate it in the correct drawing.
 if(!part&&/^(SLABFOUNDATION|COVEREDPORCH|TWOCARGARAGE)$/.test(text)){
  const words=[];let start=0;
  for(let i=1;i<line.length;i++){
   const a=line[i-1],b=line[i];
   if(b.x-a.x-(a.w+b.w)/2>.25*label.h){words.push(line.slice(start,i));start=i;}
  }
  words.push(line.slice(start));
  const phrase=words.map(run=>run.map(g=>g.char).join('')).join(' ');
  if(/^(SLAB FOUNDATION|COVERED PORCH|TWO CAR GARAGE)$/.test(phrase))
   for(const word of words)if(word.length>=4)read(word,vertical,sign,orientation,true);
  return;
 }
 if(/^(GARAGE|PORCH|PATIO|COVERED|FOUNDATION|SLAB|PARTIAL|CARPORT|DECK|ENTRY|VERANDA|STOOP)$/.test(text)){
  labels.push(label);return;
 }
 const m=text.match(/^([1-9]\d{0,2})'-(\d{1,4})(?:\/(2|4|8|16|32))?"$/);
 if(!m)return;
 let [,feet,inch,den]=m;
 const tick=feet.length;
 if(line[tick].h>first.h*.53||line[tick+1].h>first.h*.3||end.h>first.h*.55)return;
 if(den){
  const slash=text.indexOf('/'),j=tick+2;
  let split=j;
  for(let i=j+1;i<slash;i++){
   const a=line[i-1],b=line[i];
   if(b.x-a.x-(b.w+a.w)/2>first.h*.27 && b.x-a.x>first.h*.78){
    if(split!==j)return;
    split=i;
   }
  }
  inch=text.slice(j,split)||'0';
  const num=text.slice(split,slash);
  if(+inch>=12||+num<1||+num>=+den)return;
  label.text=feet+"'-"+(inch==='0'?'':inch+' ')+num+'/'+den+'"';
 }else if(+inch>=12)return;
 labels.push(label);
}
for(let orientation=0;orientation<4;orientation++){
 const vertical=(orientation&1)!==0,sign=orientation>=2?-1:1;
 let run=[];
 const flush=()=>{
  if(run.length>=4&&run.length<=20){
   for(const g of run)g.char=identify(g,orientation);
   read(run,vertical,sign,orientation);
  }
  run=[];
 };
 for(const g of glyphs){
  const item={x:(vertical?g.y:g.x)*sign,y:(vertical?-g.x:g.y)*sign,
   w:vertical?g.h:g.w,h:vertical?g.w:g.h,bits:g.bits};
  const prev=run.at(-1),size=run[0]?.h;
  if(prev){
   const gap=item.x-prev.x-(prev.w+item.w)/2;
   if(gap>size*.74||gap< -size*.145||Math.abs(item.y-run[0].y)>size*.45||item.h>size*1.20||run.length>45)flush();
  }
  if(!run.length&&(item.h<2||item.w>item.h*1.3))continue;
  run.push(item);
 }
 flush();
}
const modelMatches=new Map();
for(const drawing of titleRuns.filter(r=>/^FOUNDATION(?:PLAN)?$/.test(r.word))){
 const nearby=titleRuns.filter(r=>r.orientation===drawing.orientation);
 for(const name of nearby){
  if(!/^[A-Z]{4,20}$/.test(name.word)||name.h<1.7*drawing.h||name.h>2.3*drawing.h||
     Math.abs(name.x-drawing.x)>.5*name.h||drawing.y-name.y<2*name.h||
     drawing.y-name.y>3*name.h)continue;
  const codes=nearby.filter(r=>/^[A-Z]{3}\d{2}$/.test(r.word)&&r.word[0]===name.word[0]&&
      Math.abs(r.h-drawing.h)<.17*drawing.h&&r.x-name.x>23*name.h&&r.x-name.x<32*name.h&&
      name.y-r.y>.4*name.h&&name.y-r.y<1.1*name.h);
  for(const code of codes){
   const text=name.word[0]+name.word.slice(1).toLowerCase();
   modelMatches.set(text+':'+code.word,{...name.label,text,houseCandidate:true,houseCode:code.word});
  }
 }
}
if(modelMatches.size===1)labels.push(...modelMatches.values());
return labels;
function mask(path,m){
 // Orthogonal scanline intersections produce a normalized 12 x 12 silhouette.
 const px=[],py=[];
 let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity,first=-1;
 const put=(x,y)=>{x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);px.push(x);py.push(y)};
 const close=()=>{if(first>=0)put(px[first],py[first]);first=-1};
 for(let j=0;j<path.length;){
  const op=path[j++];
  if(op===4){close();continue;}
  if(op!==0&&op!==1)return;
  if(op===0){close();px.push(NaN);py.push(NaN);first=px.length}
  const x=path[j++],y=path[j++];put(m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]);
 }
 close();
 const w=x1-x0,h=y1-y0;
 if(!(w>.12&&h>.12&&Math.max(w,h)<140&&Math.min(w,h)>.05*Math.max(w,h)))return;
 const rows=Array.from({length:12},()=>[]);
 for(let j=1;j<px.length;j++){
  const t=(py[j-1]-y0)*12/h,b=(py[j]-y0)*12/h;
  for(let v=Math.ceil(Math.min(t,b)-.5);v<Math.max(t,b)-.5;v++){
   const x=px[j-1]+(px[j]-px[j-1])*(v+.5-t)/(b-t);
   rows[v].push((x-x0)*12/w);
  }
 }
 const bits=rows.map(line=>{
  line.sort((a,b)=>a-b);let s=0;
  for(let j=0;j<line.length-1;j+=2)
    for(let u=Math.ceil(line[j]-.5);u<line[j+1]-.5;u++)s|=1<<u;
  return s;
 });
 return {x:(x0+x1)/2,y:(y0+y1)/2,w,h,bits};
}
function code(C,angle){
 if(!angle)return C.bits;
 const out=Array(12).fill(0);
 for(let y=0;y<12;y++)for(let x=0;x<12;x++)if(C.bits[y]&(1<<x)){
  if(angle===1)out[x]|=1<<(11-y);
  if(angle===2)out[11-y]|=1<<(11-x);
  if(angle===3)out[11-x]|=1<<y;
 }
 return out;
}
}

return pathLabels;
})();

const extractPlan=(()=>{
// Read the operator list independently from the screen rendering. PDF.js can
// replace path data with Path2D while it paints a canvas.
async function extractPlan(page,rotation=page.rotate){
 const viewport=page.getViewport({scale:1,rotation}),{width,height}=viewport;
 const mul=(a,b)=>[a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];
 const pt=(m,x,y)=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];
 const lines=[],texts=[],stack=[];
 let matrix=viewport.transform,pen=1,stroke='',fill='',trunc=false;
 const [ops,content]=await Promise.all([page.getOperatorList({intent:'print'}),page.getTextContent().catch(()=>({items:[]}))]);
 for(const t of content.items){
  if(!t.str?.trim()||!t.transform)continue;
  const m=mul(viewport.transform,t.transform),h=Math.hypot(m[2],m[3]),u=Math.max(.01,Math.hypot(m[0],m[1])),w=t.width*(viewport.userUnit||1);
  texts.push({x:m[4]+m[0]/u*w/2+.36*m[2],y:m[5]+m[1]/u*w/2+.36*m[3],w,h,text:t.str.trim().slice(0,250),vertical:Math.abs(m[0])<Math.abs(m[1])});
  if(texts.length>12000)break;
 }
 for(let k=0;k<ops.fnArray.length;k++){
  const op=ops.fnArray[k],a=ops.argsArray[k];
  if(op===10||op===74){stack.push([matrix,pen,stroke,fill]);if(op===74&&a[0])matrix=mul(matrix,a[0]);}
  else if(op===11||op===75){if(stack.length)[matrix,pen,stroke,fill]=stack.pop();}
  else if(op===12)matrix=mul(matrix,a);
  else if(op===2)pen=a[0];
  else if(op===58)stroke=a[0];
  else if(op===59)fill=a[0];
  else if(op===91&&a[0]!==28){
   const path=a[1]?.[0];if(!path?.length)continue;
   const onlyFill=a[0]===22||a[0]===23;
   if(onlyFill&&path.length>22)continue;
   if((onlyFill?fill:stroke)==='#ffffff')continue;
   let first=null,last=null,thick=onlyFill?0:pen*Math.hypot(matrix[0],matrix[1]);
   const link=q=>{
    if(last&&q&&Math.abs(q[0]-last[0])+Math.abs(q[1]-last[1])>.08&&
       Math.min(last[0],q[0])<width+1&&Math.max(last[0],q[0])>=-1&&Math.min(last[1],q[1])<height+1&&Math.max(last[1],q[1])>=-1)
      lines.push([last[0],last[1],q[0],q[1],thick]);
    last=q;
   };
   for(let i=0;i<path.length;){
    const code=path[i++];
    if(code===0)last=first=pt(matrix,path[i++],path[i++]);
    else if(code===1)link(pt(matrix,path[i++],path[i++]));
    else if(code===4)link(first);
    else if(code===2||code===3){i+=code===2?4:2;last=pt(matrix,path[i++],path[i++]);}
    else break;
    if(lines.length>=165000){trunc=true;break;}
   }
   if(trunc)break;
  }
 }
 if(!trunc&&texts.length<60){try{texts.push(...pathLabels(ops,viewport));}catch{/* Retain readable spans. */}}
 return {width,height,lines,texts,trunc};
}

return extractPlan;
})();

// Separate orthogonal drawing groups before evaluating walls. Work in sheet
// points throughout, so every candidate still refers to its original print.
function foundationPanels(info){
 const {width:W,height:H,lines=[],texts=[]}=info;
 const side=Math.min(W,H),gap=side*.013,eps=side*.00028;
 if(!(side>0)||info.trunc||lines.length>165000)return [];
 if(texts.some(t=>/^(?:bid sheet|invoice|preliminary budget|price schedule|schedule of values|estimate|lot plan|setback clearances|preliminary lot plan|price quote)$/i.test(t.text.trim())))return [];
 const runs=[];
 let ticks=0;
 for(const [x,y,a,b] of lines){
  const dx=Math.abs(a-x),dy=Math.abs(b-y);
  if(dx>side*.0006&&dx<side*.012&&Math.abs(dx-dy)<dx*.045)ticks++;
  // Exclude hatching, lettering strokes and sheet borders.
  if(Math.min(dx,dy)>eps||Math.max(dx,dy)<side*.015||dx>W*.85||dy>H*.85)continue;
  runs.push({l:Math.min(x,a),t:Math.min(y,b),r:Math.max(x,a),b:Math.max(y,b),h:dx>dy});
  if(runs.length>10000)return [];
 }
 runs.sort((a,b)=>a.l-b.l);
 const ids=runs.map((_,i)=>i);
 function root(i){
  while(ids[i]!==i){ids[i]=ids[ids[i]];i=ids[i];}
  return i;
 }
 // Connect dimension rails, return lines and walls across small ink gaps.
 let budget=3000000;
 for(let i=0;i<runs.length;i++){
  const s=runs[i];
  for(let j=i+1;j<runs.length&&runs[j].l<=s.r+gap;j++){
   if(--budget<0)return [];
   const a=runs[j];
   if(a.t<=s.b+gap&&s.t<=a.b+gap)ids[root(j)]=root(i);
  }
 }
 const groups=new Map();
 runs.forEach((s,i)=>{
  const id=root(i);
  if(!groups.has(id))groups.set(id,{l:W,t:H,r:0,b:0,runs:[]});
  const g=groups.get(id);
  g.l=Math.min(s.l,g.l);g.t=Math.min(s.t,g.t);
  g.r=Math.max(s.r,g.r);g.b=Math.max(s.b,g.b);g.runs.push(s);
 });
 const words=texts.filter(t=>!t.vertical&&/\b(?:foundation|partial|covered|porch|garage|basement|living|main floor|dwelling|alternate|option|plan|layout|slab|crawlspace)\b/i.test(t.text));
 const dims=texts.filter(t=>/\d\s*['′’]/.test(t.text));
 if(!words.length&&!dims.length&&ticks<4)return [];
 const pool=[];
 for(const g of groups.values()){
  const {l,t,r,b,runs:segs}=g,w=r-l,h=b-t,area=w*h;
  if(w<.13*side||h<.055*side||area<.012*W*H||w>W*.90||h>H*.91||
    segs.length<5||h>w*3.7||w>h*9)continue;
  const spanX=segs.filter(s=>s.h&&s.r-s.l>w*.48);
  const spanY=segs.filter(s=>!s.h&&s.b-s.t>h*.44);
  if(!spanX.length||!spanY.length)continue;
  // Ruled schedules have many full-width, full-height strokes and almost no short returns.
  if(spanX.length>5&&spanY.length>3&&segs.every(s=>s.h?s.r-s.l>.9*w:s.b-s.t>.9*h))continue;
  const interior=u=>u.x>=l-gap&&u.x<=r+gap&&u.y>=t-gap&&u.y<=b+gap;
  const notes=words.filter(interior).map(u=>u.text).join(' ');
  // Match each caption only beneath its own drawing. Some PDFs split the
  // words into separate objects on the same baseline.
  const caption=words.filter(u=>u.y>b-gap&&u.y<b+side*.11&&u.x>=l-gap&&u.x<=r+gap)
   .sort((a,b)=>a.y-b.y||a.x-b.x).map(u=>u.text).join(' ');
  const partial=/\b(?:partial|alternate|option|detail|typical|section)\b/i.test(caption);
  const full=!partial&&/\bfoundation\s+(?:plan|layout)\b/i.test(caption);
  const porch=/\b(?:porch|covered patio|veranda)\b/i.test(notes);
  const living=/\b(?:basement|living|main floor|dwelling|crawlspace|foundation)\b/i.test(notes);
  const garage=/\bgarage\b/i.test(notes);
  const marks=dims.filter(interior);
  if(!full&&!partial&&!living&&!garage&&!porch&&marks.length<2&&segs.length<10)continue;
  const enclosed=spanX.some(s=>s.t<t+h*.32)&&spanX.some(s=>s.t>b-h*.32)&&
    spanY.some(s=>s.l<l+w*.32)&&spanY.some(s=>s.l>r-w*.32);
  const opposed=marks.some(m=>!m.vertical&&m.y<t+h*.28)&&
    marks.some(m=>!m.vertical&&m.y>b-h*.28)&&marks.some(m=>m.vertical);
  pool.push({l,t,r,b,w,h,area,full,partial,porch,garage,living,marks,enclosed,opposed});
 }
 // Interior rooms and callouts are part of a drawing, never competing plans.
 const panels=pool.filter(a=>!pool.some(b=>b.area>a.area&&a.l>=b.l-gap&&a.r<=b.r+gap&&a.t>=b.t-gap&&a.b<=b.b+gap));
 if(!panels.length||panels.length>16)return [];
 const hasTitle=panels.some(a=>a.full);
 const max=Math.max(...panels.map(a=>a.area));
 for(const p of panels){
  const complete=p.enclosed&&(p.opposed||p.living||!dims.length&&ticks>=4);
  p.main=!p.partial&&p.area>W*H*.045&&p.w/p.h<2.7&&p.h/p.w<3.5&&
   (p.full||!hasTitle&&complete&&p.area>=max*.72&&(p.living||!p.porch));
 }
 const mains=panels.filter(a=>a.main);
 // Never promote an unlabeled group out of a near tie based on size alone.
 if(!hasTitle&&mains.length>1&&mains.some(a=>!a.living))return [];
 if(!mains.length&&!panels.some(a=>a.partial))return [];
 function isBay(p){
  // Garage alternate views often repeat a short stack of centered
  // horizontal dimensions found at the front of the main plan.
  if(!mains.length||p.w>=Math.max(...mains.map(m=>m.w))*.77||p.marks.length>80)return false;
  const front=p.marks.filter(m=>!m.vertical&&m.y>p.b-.4*p.h);
  return mains.some(q=>q.marks.length<=180&&front.some(u=>{
   const stack=front.filter(v=>Math.abs(v.x-u.x)<gap*.65&&v.y!==u.y&&v.text!==u.text);
   return stack.length>=2&&stack.length<=7&&q.marks.some(z=>!z.vertical&&z.text===u.text&&
    z.y>q.b-.42*q.h&&stack.filter(v=>q.marks.some(m=>!m.vertical&&m.text===v.text&&Math.abs(m.x-z.x)<gap*.65)).length>=2);
  }));
 }
 const list=panels.sort((a,b)=>+b.main-+a.main||a.l-b.l||a.t-b.t);
 return list.map(p=>{
  const kind=p.main?'main':p.porch?'porch':p.garage||isBay(p)?'garage':'partial';
  const label={main:'Foundation plan',porch:'Covered porch detail',garage:'Garage detail',partial:'Partial foundation plan'}[kind];
  // Keep tick labels with their rails, without bringing in adjacent walls.
  const pad=gap*.86,L=Math.max(0,p.l-pad),T=Math.max(0,p.t-pad);
  return {kind,label,box:[L,T,Math.min(W,p.r+pad)-L,Math.min(H,p.b+pad)-T]};
 });
}

const cadFoundations=(()=>{
// Architectural CAD finder for plans that preserve dimension rules and slash ticks.
// Dimensions can survive without a text layer. A slash pair must align with a
// measured line and independent wall geometry. Do not treat a hatch as a ruler.
function cadFoundations({width,height,lines,texts=[]},panels=[]){
 const side=Math.min(width,height), eps=side*.00012;
 if(!(side>0)||!lines?.length)return [];
 const abs=Math.abs, near=(a,b,t)=>abs(a-b)<t, by=(a,b)=>a-b;
 const horiz=[],vert=[],hticks=[],vticks=[];
 for(const [x,y,a,b] of lines){
   const dx=abs(a-x),dy=abs(b-y);
   if(dx>=side*.013&&dy<eps) horiz.push({p:(y+b)/2,l:Math.min(x,a),r:Math.max(x,a)});
   else if(dy>=side*.013&&dx<eps) vert.push({p:(x+a)/2,l:Math.min(y,b),r:Math.max(y,b)});
   else if(dx>side*.00062&&dx<side*.012&&abs(dx-dy)<dx*.045){
     const u=(x+a)/2,v=(y+b)/2;
     hticks.push({p:v,q:u,len:dx,sign:(a-x)*(b-y)>0});
     vticks.push({p:u,q:v,len:dx,sign:(a-x)*(b-y)>0});
   }
 }
 if(hticks.length<8||hticks.length>40000||horiz.length+vert.length>26000)return [];
 const order=(a,b)=>a.p-b.p;
 function chain(rules,ticks){
   const segments=[];
   rules.sort(order);ticks.sort(order);
   let k=0;
   for(const line of rules){
     const {p,l,r}=line;
     while(k<ticks.length&&ticks[k].p<p-eps)k++;
     let x,y;
     for(let j=k;j<ticks.length&&j<k+200&&ticks[j].p<p+eps;j++){
       const t=ticks[j];
       if(t.q>=l-eps&&t.q<=l+t.len*1.5&&(!x||t.q<x.q))x=t;
       if(t.q<=r+eps&&t.q>=r-t.len*1.5&&(!y||t.q>y.q))y=t;
     }
     if(!x||!y||x.sign!==y.sign||abs(x.len-y.len)>eps||abs(x.q-l-(r-y.q))>eps*2||y.q-x.q<x.len*2)continue;
     line.dim=true;
     segments.push({p,a:x.q,b:y.q});
   }
   // Join chained dimensions that share a tick, retaining intermediate stops.
   segments.sort((a,b)=>abs(a.p-b.p)<eps?a.a-b.a:a.p-b.p);
   const chains=[];
   for(const {p,a,b} of segments){
     const prev=chains.at(-1);
     if(prev&&near(prev.p,p,eps)&&a<prev.b+eps){
       prev.b=Math.max(prev.b,b);
       prev.stops.push(a,b);
     }else chains.push({p,a,b,stops:[a,b]});
   }
   for(const c of chains){
     c.stops=c.stops.sort(by).filter((v,i,list)=>!i||v>list[i-1]+eps);
     c.span=c.b-c.a;
   }
   return chains;
 }
 const X=chain(horiz,hticks),Y=chain(vert,vticks);
 if(!X.length||!Y.length||X.length>500||Y.length>500)return [];

 // Dimension labels are bounded by matching tick pairs. Match short words
 // against real chain midpoints, on the same axis, before converting units.
 const chains=[];
 const readLabels=(axis,vertical)=>{
  const indexed=texts.filter(tx=>!!tx.vertical===vertical).slice(0,5000)
   .map(tx=>({tx,ft:archMeasure(tx.text)})).filter(o=>o.ft>0);
  const along=tx=>vertical?tx.y:tx.x;
  const across=tx=>vertical?tx.x:tx.y;
  indexed.sort((a,b)=>across(a.tx)-across(b.tx));
  const seen=new Set();
  for(const row of axis){
   for(let i=1;i<row.stops.length&&chains.length<900;i++){
    const a=row.stops[i-1],b=row.stops[i],mid=(a+b)/2;
    let best=null,score=Infinity;
    for(const opt of indexed){
     const {tx}=opt;
     const gap=across(tx)-row.p,h=tx.h||side*.004;
     if(gap>side*.018)break;
     if(Math.abs(gap)>Math.min(side*.018,h*1.7)||seen.has(tx))continue;
     const off=Math.abs(along(tx)-mid);
     if(off>Math.max(h*.68,(b-a)*.032))continue;
     const value=Math.abs(gap)+off;
     if(value<score){best=opt;score=value;}
    }
    if(best){
     const {ft,tx}=best;
     seen.add(tx);chains.push({vertical,axis:row.p,a,b,ft,x:tx.x,y:tx.y,w:tx.w,h:tx.h});
    }
   }
  }
 };
 readLabels(X,false);readLabels(Y,true);

 // Raw line support for a proposed edge, ignoring dimension strings.
 function cover(rows,p,a,b,buffer){
   const spans=[];
   for(const s of rows)if(!s.dim&&near(s.p,p,buffer)&&s.l<b&&s.r>a)spans.push([Math.max(a,s.l),Math.min(b,s.r)]);
   spans.sort((a,b)=>a[0]-b[0]);
   let covered=0,last=a;
   for(const [l,r] of spans)if(r>last){covered+=r-Math.max(last,l);last=r;}
   return covered/(b-a);
 }
 function candidateScale(body,garage,door,porch){
   // Without legible units there is no unique physical scale. Favor common
   // architectural scales only when the dimensions give a consistent pattern.
   const [L,T,W,D]=body, [gx,gy,gw,gd]=garage;
   const values=[W,D,gw,D+T-gy-gd,gx-L,door,gd].filter(n=>abs(n)>eps);
   if(porch)values.push(porch[2],porch[3],porch[0]-L);
   const metric=n=>Math.abs(n-Math.round(n));
   const options=[4.5,6,9,13.5,18,27,36,54,72];
   for(let n=7;n<=20;n++)if(!options.some(p=>near(door/p,n,.02)))options.push(door/n);
   const scores=[];
   for(const s of options){
     const opening=door/s,bay=gw/s,depth=gd/s;
     if(W/s<14||W/s>175||D/s<15||D/s>165||opening<6.5||opening>22||bay<8||bay>40||depth<14||depth>42)continue;
     let score=0;
     for(const v of values){
       const n=v/s;
       score+=metric(n)<.012 ? 3 : metric(n*2)<.025 ? 2 : metric(n*12)<.08 ? 1 : 0;
     }
     score+=metric(opening)<.02?3:-1;
     if(options.indexOf(s)<9)score+=2;
     // Most plans of a single front-facing bay have a consistent range
     // of wall depths. Penalize implausibly deep tandem-scale matches.
     score+=Math.max(-7,4-Math.max(0,18-depth,depth-28));
     scores.push({s,score});
   }
   scores.sort((a,b)=>b.score-a.score);
   return scores.length&&scores[0].score>=values.length+3&&(!scores[1]||scores[0].score-scores[1].score>=2)?scores[0].s:null;
 }
 function garageOpenings(){
   const options=[];
   for(const row of X){
     const s=row.stops;
     // A pair of piers flanking a large opening on a garage dimension row.
     for(let i=0;i<s.length-3;i++){
       const [a,l,r,b]=s.slice(i,i+4), w=b-a, opening=r-l;
       if(w<side*.05||opening<.45*w||opening>.94*w||abs((l-a)-(b-r))>.068*w)continue;
       if(!X.some(t=>t.p>row.p&&t.p-row.p<w*.33&&t.stops.some((x,j)=>near(x,a,eps)&&near(t.stops[j+1],b,eps))))continue;
       options.push({x:a,right:b,w,p:row.p,door:opening});
     }
   }
   return options;
 }
 // Recognize a separately dimensioned, rectangular rear add-on. If detached,
 // register its offset to its own reference line, then translate to the body.
 function projection(L,T,W){
   const edge=.002*W;
   for(const row of X.filter(s=>s.p<T&&T-s.p<.86*W&&near(s.a,L,.03*W)&&near(s.b,L+W,.03*W)&&near(s.span,W,.004*W))){
     if(row.stops.length<4)continue;
     for(let i=1;i<row.stops.length-2;i++){
       const x=row.stops[i],r=row.stops[i+1],w=r-x;
       if(w<W*.12||w>W*.83)continue;
       for(const line of Y){
         if(line.p<L-.32*W||line.p>L+1.32*W||line.p>L&&line.p<L+W)continue;
         const top=line.a,bt=line.stops[1],d=bt-top;
         if(top<row.p||top-row.p>W*.22||bt>T+edge||d<W*.055||d>W*.65)continue;
         if(cover(horiz,top,x,r,edge)<.85||cover(vert,x,top,bt,edge)<.85||cover(vert,r,top,bt,edge)<.85)continue;
         if(bt<T-edge&&cover(horiz,bt,L,L+W,edge)<.55)continue;
         const inside=texts.filter(s=>s.x>x&&s.x<r&&s.y>top&&s.y<bt).map(s=>s.text).join(' ');
         if(/\bpatio\b/i.test(inside)&&!/(porch|covered)/i.test(inside))continue;
         return {porch:[L+x-row.a,T-d,w,d],partial:bt<T-edge?[x,top,w,d]:null};
       }
     }
   }
   return {porch:null,partial:null};
 }
 // Find smaller entry foundations on the same dimension strings as
 // the garage. Require an exterior edge, both returns, and dimension
 // stops at the wall and the edge. Reject an unexplained overall depth.
 function frontReturns(L,R,T,B,F,lo,hi,p,nearby){
   const W=R-L,tol=W*.002,extras=[];
   const sideLines=nearby.filter(s=>s.p<=L+tol||s.p>=R-tol);
   const ends=sideLines.flatMap(s=>s.stops).filter(y=>y>B+tol&&y<B+.42*W&&y<p+tol).sort((a,b)=>b-a);
   const depths=ends.filter((v,i)=>!i||ends[i-1]-v>tol);
   const spans=X.filter(s=>s.p>B&&s.p<=p+W*.11&&s.a>=L-tol&&s.b<=R+tol);
   for(const y of depths.slice(0,10)){
    for(const row of spans)for(let i=1;i<row.stops.length;i++){
     const a=row.stops[i-1],b=row.stops[i],w=b-a;
     if(a<lo-tol||b>hi+tol||w<.064*W||w>.94*W||y>row.p+tol)continue;
     if(extras.some(([x,,q])=>x+q>a+tol&&b>x+tol))continue;
     if(!horiz.some(s=>!s.dim&&near(s.p,y,tol)&&near(s.l,a,tol)&&s.r>a+tol)||!horiz.some(s=>!s.dim&&near(s.p,y,tol)&&near(s.r,b,tol)&&s.l<b-tol)||cover(horiz,y,a,b,tol)<.8||cover(vert,a,B,y,tol)<.70||cover(vert,b,B,y,tol)<.7)continue;
     if(!sideLines.some(l=>near(l.b,y,tol)&&l.stops.some(s=>near(s,B,tol)||near(s,T,tol))))continue;
     extras.push([a,B,w,y-B]);
    }
   }
   const far=sideLines.filter(s=>near(s.a,T,tol)).reduce((n,s)=>Math.max(n,s.b),F);
   return extras.length>5||far>Math.max(F,...extras.map(b=>b[1]+b[3]))+tol?null:extras;
 }
 // Separate rear options may be drawn to a different origin. Register to
 // the backing wall of the same overall width, never to the sheet margin.
 function remotePorch(L,T,W){
   const options=[],tol=W*.002;
   const inPanel=([x,y,w,h],u,v)=>u>=x&&u<=x+w&&v>=y&&v<=y+h;
   const main=panels.filter(q=>q.kind==='main');
   const inside=(a,b,x)=>x>a&&x<b;
   const ruled=(v,a,b,p)=>chains.find(c=>c.vertical===v&&near(c.a,a,tol)&&near(c.b,b,tol)&&near(c.axis,p,tol));
   for(const {kind,box} of panels){
    if(kind!=='porch')continue;
    const marks=texts.filter(v=>inPanel(box,v.x,v.y)&&/\b(porch|veranda|lanai)\b/i.test(v.text));
    if(!marks.length)continue;
    const widths=X.filter(q=>inPanel(box,q.a,q.p)&&inPanel(box,q.b,q.p)&&near(q.span,W,tol));
    if(main.length>1&&!widths.some(q=>near(q.a,L,tol)))continue;
    for(const row of widths){
     const ref=widths.map(q=>ruled(false,q.a,q.b,q.p)).find(Boolean);
     if(!ref)continue;
     for(let i=1;i<row.stops.length;i++){
      const a=row.stops[i-1],b=row.stops[i],w=b-a;
      if(w<W*.12||w>W*.94)continue;
      const label=ruled(false,a,b,row.p);
      if(!label||abs(label.ft*W/ref.ft-w)>tol)continue;
      for(const ys of Y){
       if(!inPanel(box,ys.p,ys.a)||ys.p>row.a+tol&&ys.p<row.b-tol)continue;
       const t=ys.a,bt=ys.stops[1],d=bt-t;
       if(t<row.p-tol||t>row.p+W*.25||d<.05*W||d>.72*W||!inPanel(box,ys.p,bt))continue;
       const depth=ruled(true,t,bt,ys.p);
       if(!depth||abs(depth.ft*W/ref.ft-d)>tol)continue;
       if(!marks.some(s=>inside(a,b,s.x)&&inside(t,bt,s.y))||cover(horiz,bt,row.a,row.b,tol)<.53)continue;
       if(options.some(u=>near(u.partial[0],a,tol)&&near(u.partial[1],t,tol)&&near(u.partial[2],w,tol)&&near(u.partial[3],d,tol)))continue;
       options.push({porch:[L+a-row.a,T-d,w,d],partial:[a,t,w,d]});
      }
     }
    }
   }
   return options.length===1?options[0]:{porch:null,partial:null};
 }

 const results=[];
 // A full foundation may have a rear return beside an inset covered porch.
 // Do not bridge the recess with a single full-depth box. Match independent
 // outside dimension strings first, then require continuous wall sections.
 function steppedPlans(bays){
  const found=[],patioOptions=[];
  let patioDrawing=false;
  const core=c=>JSON.stringify(projectedRows(c,c.ppf).filter(p=>p.kind!=='porch'));
  let recognized=false;
  for(const bay of bays.slice(0,32)){
   const {x,right:R,w,p,door}=bay;
   const bases=X.filter(c=>c.p>p&&c.p-p<w*.45&&near(c.b,R,eps)&&c.a<x-w*.08&&c.stops.length===2);
   for(const base of bases.slice(0,4)){
    const L=base.a,W=R-L,tol=Math.max(eps,W*.0005);
    const eq=(a,b)=>near(a,b,tol);
    const rail=(v,a,b,pos)=>chains.filter(q=>q.vertical===v&&eq(q.a,a)&&eq(q.b,b)&&pos(q.axis));
    const topRows=X.filter(a=>a.p<p-W*.6&&eq(a.a,L)&&eq(a.b,R)&&a.stops.length===3);
    const sideAt=q=>q>R&&q<R+W*.35,entryAt=q=>q<L&&q>L-W*.35;
    const deep=Y.filter(q=>sideAt(q.p)&&q.stops.length===2&&p>q.b&&p-q.b<W*.35&&q.span>W*.8&&q.span<W*4);
    const frontAt=q=>q>=p-tol&&q<=base.p+tol;
    for(const full of deep.slice(0,4)){
     const [top,F]=full.stops;
     const dims=rail(false,L,R,frontAt);
     const scale=[4.5,6,9,13.5,18,27,36,54,72].find(k=>dims.some(q=>abs(q.ft*k-W)<tol));
     if(!scale)continue;
     const measured=(v,a,b,pos)=>{const labels=rail(v,a,b,pos);return labels.length&&labels.every(q=>abs(q.ft*scale-(b-a))<tol);};
     if(!measured(true,top,F,entryAt)||!measured(true,top,F,sideAt)||!measured(false,x,R,frontAt)||
        !measured(false,L,x,frontAt)||!measured(false,x+(w-door)/2,R-(w-door)/2,frontAt))continue;
     if(door/scale<6||door/scale>24||w/scale>42||W/scale<14||W/scale>160)continue;
     const over=q=>q<top&&q>top-W*.4;
     const under=q=>q<=top+W*.4&&q>top-W*.4;
     const h=(y,a,b)=>cover(horiz,y,a,b,tol),v=(x,a,b)=>cover(vert,x,a,b,tol);
     for(const row of topRows.filter(q=>over(q.p)).slice(0,3)){
      const M=row.stops[1];
      if(!measured(false,L,M,over)||!measured(false,M,R,over)||!measured(false,L,R,over)||h(top,M,R)<.92)continue;
      const notch=chains.find(q=>q.vertical&&entryAt(q.axis)&&eq(q.a,top)&&q.ft>=2&&q.ft<=22&&
        abs(q.ft*scale-(q.b-top))<tol&&v(M,top,q.b)>.86&&h(q.b,L,M)>.86);
      if(!notch)continue;
      recognized=true;
      const T=notch.b;
      // Look for actual slab edges extending beyond the dimensioned walls.
      // Both the face AND its return must be drawn, with matching offsets.
      const rim=(edge,a,b,sign,limit)=>{
       const options=horiz.filter(q=>!q.dim&&sign*(q.p-edge)>tol&&sign*(q.p-edge)<scale*.34&&
         eq(q.r,b)&&q.l<a-tol&&eq(a-q.l,sign*(q.p-edge))&&
         v(q.l,Math.min(q.p,limit),Math.max(q.p,limit))>.86);
       const spans=options.map(q=>Math.round((a-q.l)/scale*96)/96*scale);
       return spans.length?spans.every(s=>eq(s,spans[0]))?spans[0]:NaN:0;
      };
      const lip=rim(top,L,M,-1,T);
      const marks=texts.filter(t=>t.x>L&&t.x<M&&t.y>top&&t.y<T).map(t=>t.text).join(' ');
      const patio=/\bPATIO\b/i.test(marks);
      if(patio)patioDrawing=true;
      if(!Number.isFinite(lip))continue;
      const named=/\bPORCH\b/i.test(marks)&&/\bCOVERED\b/i.test(marks);
      const dimensioned=lip>0&&(measured(false,L-lip,M,under)||measured(true,top-lip,T,q=>entryAt(q)||q>=L&&q<=M)||
        X.some(q=>under(q.p)&&eq(q.a,L-lip)&&eq(q.b,M)&&q.stops.length===3&&q.stops[1]-q.a<scale*2&&
          measured(false,q.stops[1],M,y=>eq(y,q.p))));
      if(!patio&&(!named||lip&&!dimensioned))continue;
      if(!patio&&!lip&&(h(top,L,M)<.85||v(L,top,T)<.85))continue;
      const garage=chains.filter(q=>q.vertical&&sideAt(q.axis)&&eq(q.b,F)&&q.ft>=13&&q.ft<=45&&
       abs(q.ft*scale-(F-q.a))<tol&&h(q.a,x,R)>.65);
      if(!garage.length||garage.some(q=>!eq(q.a,garage[0].a)))continue;
      const G=garage[0].a;
      if(v(R,top,F)<.84||h(F,x,x+(w-door)/2)<.8||h(F,R-(w-door)/2,R)<.8)continue;
      const segments=chains.filter(q=>q.vertical&&entryAt(q.axis)&&eq(q.a,T)&&q.b>G&&q.b<F&&
        abs(q.ft*scale-(q.b-T))<tol&&v(L,T,q.b)>.88&&h(q.b,L,x)>.82);
      for(const seg of segments.slice(0,3)){
       const B=seg.b;
       const step=chains.filter(q=>q.vertical&&entryAt(q.axis)&&eq(q.a,B)&&q.ft>1&&q.ft<18&&q.b<=F+tol&&
        abs(q.ft*scale-(q.b-B))<tol&&h(q.b,L,x)>.9&&v(L,B,q.b)>.8).sort((u,v)=>u.b-v.b)[0];
       if(!step||v(x,B,F)<.78)continue;
       const E=step.b,frontLip=rim(E,L,x,1,B);
       if(!Number.isFinite(frontLip))continue;
       if(E<F-tol&&!measured(true,E,F,entryAt))continue;
       const candidate={body:[L,T,W,B-T],garage:[x,G,w,F-G],door,
         porch:[L-lip,top-lip,M-L+lip,T-top+lip],partial:null,
         extras:[[M,top,R-M,T-top],[L-frontLip,B,x-L+frontLip,E-B+frontLip]],
         stepped:true,garageDepth:garage[0].ft,nominal:[W,F-top].map(n=>Math.round(n/scale*48)/48),chains,ppf:scale,score:100,
         note:'Check the rear recess, porch, front entry and garage door against the drawing.'};
       if(patio){patioOptions.push(candidate);continue;}
       // Equivalent elevations on one sheet are one choice. Retain truly
       // different plans, and never assemble parts across these drawings.
       if(!found.some(a=>JSON.stringify(projectedRows(a,a.ppf))===JSON.stringify(projectedRows(candidate,scale))))found.push(candidate);
      }
     }
    }
   }
  }
  // A covered option can be presented as a partial view next to a patio
  // plan. Both must independently resolve to identical non-porch sections.
  // Keep the overlay over the actual covered drawing, never over the patio.
  if(patioDrawing)for(let i=found.length-1;i>=0;i--){
   if(!patioOptions.some(c=>core(c)===core(found[i])))found.splice(i,1);
   else found[i].pairedPatio=true;
  }
  return {recognized,found};
 }

 const bays=garageOpenings();
 const stepped=steppedPlans(bays);
 if(stepped.recognized){
  if(!stepped.found.length)stepped.found.incompleteReturn=true;
  return stepped.found;
 }
 for(const bay of bays.slice(0,32)){
   const {x,right,w,p,door}=bay;
   const widths=X.filter(s=>s.a<=x+eps&&s.b>=right-eps&&s.span>1.12*w&&s.span<7*w);
   const bottom=widths.filter(s=>s.p>p&&s.p-p<w*.5).sort((a,b)=>b.span-a.span||b.p-a.p);
   for(const base of bottom.slice(0,5)){
     const L=base.a,R=base.b,W=R-L,tol=.002*W;
     const atRight=near(right,R,tol),atLeft=near(x,L,tol);
     if(atLeft===atRight)continue;
     const rear=widths.filter(s=>s.p<p-.4*W&&near(s.a,L,.02*W)&&near(s.b,R,.02*W)).sort((a,b)=>b.p-a.p);
     if(!rear.length)continue;
     const nearby=Y.filter(s=>s.p>L-.4*W&&s.p<R+.4*W&&s.a>=rear.at(-1).p-tol&&s.b<=p&&p-s.b<.42*W);
     const street=nearby.filter(s=>atRight?s.p>=R:s.p<=L);
     const house=nearby.filter(s=>atRight?s.p<=L:s.p>=R);
     if(!street.length||!house.length)continue;
     // The front of the garage is not necessarily the frontmost point.
     // Look only at the garage side, and require a wall across the rear
     // of the bay. The other chain may continue to a stoop or a porch.
     const backs=street.flatMap(s=>s.stops.slice(1).map((b,i)=>[s.stops[i],b])).filter(([a,b])=>b-a>w*.48&&b-a<w*3.4&&p-b<w*.54);
     const back=backs.sort((a,b)=>b[1]-a[1]||b[0]-a[0]).find(([a,b])=>cover(horiz,a,x,right,tol)>.78&&cover(vert,x,a,b,tol)>.73&&cover(vert,right,a,b,tol)>.73);
     if(!back)continue;
     const front=back[1],gd=back[1]-back[0],gy=back[0];
     if(cover(vert,x,gy,front,tol)<.73||cover(vert,right,gy,front,tol)<.73)continue;
     const boundaries=house.flatMap(s=>s.stops);
     const tops=boundaries.filter(t=>t<gy&&front-t>.4*W&&front-t<4*W&&cover(horiz,t,L,R,tol)>.8);
     if(!tops.length)continue;
     const T=Math.min(...tops);
     const face=boundaries.filter(y=>y>gy&&y<=front+tol&&cover(horiz,y,atRight?L:right,atRight?x:R,tol)>.6);
     if(!face.length)continue;
     const B=Math.min(front,Math.max(...face));
     if(cover(vert,L,T,B,tol)<.8||cover(vert,R,T,B,tol)<.8)continue;
     const body=[L,T,W,B-T],garage=[x,gy,w,gd];
     const additions=frontReturns(L,R,T,B,front,atRight?L:right,atRight?x:R,p,nearby);
     if(!additions)continue;
     const attachedPorch=projection(L,T,W);
     const {porch,partial}=attachedPorch.porch?attachedPorch:remotePorch(L,T,W);
     const extras=additions;
     const ppf=candidateScale(body,garage,door,porch);
     if(results.some(a=>near(a.body[0],L,tol)&&near(a.body[1],T,tol)))continue;
     const note=partial?'Rear projection aligned from a separate detail. Verify the porch option and the garage.':porch?'Check that the rear projection is a covered porch.':'Check the garage and add any missing projections.';
     results.push({body,garage,door,porch,partial,chains,extras,ppf,score:ppf?(porch?97:92):78,note});
   }
 }
 return results.sort((a,b)=>b.score-a.score||a.body[0]-b.body[0]);
}

return cadFoundations;
})();

const wallFoundations=(()=>{
// Rectilinear vector walls. Keep the PDF coordinates on both axes throughout
// so a label or a user's correction can be checked against the original page.
function wallFoundations({width,height,lines,texts=[]}){
 const side=Math.min(width,height),tol=side*.0005,cut=side*.0075;
 if(!(side>0)||!lines?.length||lines.length>90000||texts.length>5000)return [];
 const abs=Math.abs, near=(a,b,e=tol)=>abs(a-b)<=e, area=b=>b[2]*b[3], by=(a,b)=>a-b;
 const right=b=>b[0]+b[2],bottom=b=>b[1]+b[3];
 const inside=(b,t)=>b&&t&&t.x>b[0]&&t.x<right(b)&&t.y>b[1]&&t.y<bottom(b);
 const gab=/\b(?:garage|gar\.?|carport|car bay)\b/i,por=/\b(?:porch|veranda[h]?|lanai|covered patio)\b/i;
 const main=/\b(?:main|house|slab|heated|residence|living|dwelling|conditioned|foundation)\b/i;
 const words=texts.map(s=>s.text).join(' ');
 if(/\b(?:bid form|estimat[e]|invoice|preliminary budget|unit cost|subtotal|purchase order)\b/i.test(words)&&!/(foundation plan|floor plan)/i.test(words))return [];
 const axes=[],slash=[];
 for(const [x,y,u,v,sw] of lines){
   const dx=abs(u-x),dy=abs(v-y);
   if(dx<tol&&dy>=cut||dy<tol&&dx>=cut){
     const h=dx>dy;
     axes.push({h,w:sw||0,a:Math.min(x,u),b:Math.min(y,v),r:Math.max(x,u),d:Math.max(y,v),len:Math.max(dx,dy)});
   }else if(dx>tol&&dx<side*.025&&abs(dx-dy)<.06*dx)slash.push({x:(x+u)/2,y:(y+v)/2,len:dx});
 }
 // Reject complex multi-view CAD sheets without labels. The dimension-chain
 // finder can handle those without interpreting title blocks as foundations.
 if(axes.length<4||axes.length>2300||!texts.length&&lines.length>5500)return [];
 if(slash.length<900)for(const s of axes){
   const endpoint=(p,t)=>near(s.h?t.y:t.x,s.h?s.b:s.a)&&near(s.h?t.x:t.y,p,t.len*1.4+tol);
   s.dim=slash.some(t=>endpoint(s.h?s.a:s.b,t))&&slash.some(t=>endpoint(s.h?s.r:s.d,t));
 }
 const widths=[...new Set(axes.filter(s=>!s.dim&&s.len>side*.08).map(s=>s.w))].sort(by);
 // Try all wall weights, then exclude light extension lines. Filled outlines
 // are not assigned a synthetic pen weight.
 const pens=[0,...widths.filter(w=>w>widths[0]+.025).slice(0,3)];
 const candidates=[];
 let budget=5000000;
 function go(rows){
   const link=rows.map((_,i)=>i);
   function find(i){while(link[i]!==i){link[i]=link[link[i]];i=link[i];}return i;}
   rows.sort((a,b)=>a.a-b.a);
   for(let i=0;i<rows.length;i++){
     const s=rows[i];
     for(let j=i+1;j<rows.length;j++){
       const t=rows[j];
       if(t.a>s.r+tol)break;
       if(t.b<=s.d+tol&&s.b<=t.d+tol)link[find(j)]=find(i);
       if(--budget<=0)return;
     }
   }
   const groups=new Map();
   rows.forEach((s,i)=>{const n=find(i);if(!groups.has(n))groups.set(n,[]);groups.get(n).push(s);});
   for(const a of groups.values())if(a.length>=4&&a.length<=820&&budget>0)regions(a);
 }
 function regions(group){
   const H=group.filter(s=>s.h),V=group.filter(s=>!s.h);
   const unique=ns=>ns.sort(by).filter((v,i,list)=>i===0||v>list[i-1]+tol);
   const X=unique(V.map(s=>s.a)), Y=unique(H.map(s=>s.b));
   const m=X.length-1,n=Y.length-1;
   if(m<1||n<1||m*n>9500||m>160||n>160)return;
   const W=X[m]-X[0],D=Y[n]-Y[0];
   if(Math.min(W,D)<.095*side||W*D<.018*width*height||W/D>4||D/W>4)return;
   if(W>.88*width&&D>.88*height)return;
   if(!V.some(s=>s.len>side*.085)||!H.some(s=>s.len>side*.085))return;
   // Flood the exterior on a variable-width grid formed by wall centerlines.
   // Interior walls separate rooms but should never subtract their floor area.
   const hv=new Uint8Array(m*(n+1)),vv=new Uint8Array((m+1)*n);
   for(const s of H){
     const j=Y.findIndex(y=>near(s.b,y));if(j<0)continue;
     for(let i=0;i<m;i++)if(X[i]>=s.a-tol&&X[i+1]<=s.r+tol)hv[j*m+i]=1;
   }
   for(const s of V){
     const i=X.findIndex(x=>near(s.a,x));if(i<0)continue;
     for(let j=0;j<n;j++)if(Y[j]>=s.b-tol&&Y[j+1]<=s.d+tol)vv[j*(m+1)+i]=1;
   }
   const will=new Uint8Array(m*n).fill(1),q=[];
   const out=(i,j)=>{const z=j*m+i;if(i>=0&&j>=0&&i<m&&j<n&&will[z]){will[z]=0;q.push(z);}};
   for(let i=0;i<m;i++){if(!hv[i])out(i,0);if(!hv[n*m+i])out(i,n-1);}
   for(let j=0;j<n;j++){if(!vv[j*(m+1)])out(0,j);if(!vv[j*(m+1)+m])out(m-1,j);}
   for(let k=0;k<q.length;k++){
     const z=q[k],i=z%m,j=(z/m)|0;
     if(!hv[z])out(i,j-1);
     if(!hv[z+m])out(i,j+1);
     if(!vv[z+j])out(i-1,j);
     if(!vv[z+j+1])out(i+1,j);
   }
   if(q.length===m*n)return;
   // Largest contiguous rectangle in actual PDF units, then partition any
   // remaining front, side and rear returns. Never bridge an exterior notch.
   const pieces=[];
   while(will.some(Boolean)){
     if(pieces.length>=12)return;
     let best=null,big=0;
     for(let y=0;y<n;y++){
       const open=new Uint8Array(m).fill(1);
       for(let j=y;j<n;j++){
         let start=-1,ok=false;
         budget-=m;if(budget<0)return;
         for(let i=0;i<=m;i++){
           if(i<m&&open[i]&&will[j*m+i]){
             ok=true;if(start<0)start=i;
           }else{
             if(i<m)open[i]=0;
             if(start>=0){
               const a=(X[i]-X[start])*(Y[j+1]-Y[y]);
               if(a>big){best=[start,y,i,j+1];big=a;}
               start=-1;
             }
           }
         }
         if(!ok)break;
       }
     }
     if(!best)return;
     const [l,t,r,b]=best;
     pieces.push([X[l],Y[t],X[r]-X[l],Y[b]-Y[t]]);
     for(let j=t;j<b;j++)will.fill(0,j*m+l,j*m+r);
   }
   const body=pieces[0],extras=pieces.slice(1),A=area(body);
   const sum=pieces.reduce((a,b)=>a+area(b),0);
   if(sum<.018*width*height||sum<.4*W*D||A<.38*sum||body[2]/body[3]>4||body[3]/body[2]>4)return;
   if(extras.some(b=>Math.min(b[2],b[3])<tol*2))return;
   if(pieces.some((a,i)=>i>0&&!pieces.some(b=>b!==a&&Math.min(right(a),right(b))>=Math.max(a[0],b[0])-tol&&Math.min(bottom(a),bottom(b))>=Math.max(a[1],b[1])-tol)))return;
   const notes=texts.filter(t=>pieces.some(b=>inside(b,t)));
   const room=pat=>notes.find(t=>t.text.length<=45&&pat.test(t.text));
   const car=room(gab),deck=room(por),slab=room(main);
   const planName=/(foundation|slab|floor)\s*(plan|layout)|footprint/i.test(words);
   const dimensioned=texts.some(t=>/\d\s*['′]/.test(t.text))||axes.some(s=>s.dim);
   if(!slab&&!car&&!deck&&!planName){
     if(!dimensioned)return;
     // An unlabeled simple box needs independent rulers on both axes.
     if(!extras.length&&!(
       axes.some(s=>s.dim&&s.h&&near(s.a,body[0])&&near(s.r,right(body)))&&
       axes.some(s=>s.dim&&!s.h&&near(s.b,body[1])&&near(s.d,bottom(body)))
     ))return;
   }
   if(!slab&&!car&&!deck&&notes.length>10)return;
   if(!car&&!slab&&!deck&&m>=4&&n>=4&&!extras.length)return;
   if(car&&!slab&&!deck&&pieces.length===1&&notes.length<3)return;
   if(deck&&!car&&!slab&&pieces.length===1)return;
   // A door may be shown as a thick short line inside the garage front.
   function opening(b){
     const w=b[2],cx=b[0]+w/2;
     const lines=H.filter(s=>near(s.b,bottom(b))&&s.len>=.43*w&&s.len<=.95*w&&near((s.a+s.r)/2,cx,w*.075)&&s.a>b[0]&&s.r<right(b));
     if(lines.length)return lines.sort((a,b)=>b.w-a.w)[0].len;
     return 0;
   }
   const footer=b=>near(b[1],bottom(body))&&b[2]>body[2]*.15;
   const upper=b=>near(bottom(b),body[1])&&b[2]>body[2]*.12;
   function support(rows,h,pos,l,r){
     const pieces=rows.filter(s=>near(h?s.b:s.a,pos)&& (h?s.a:s.b)<r&&(h?s.r:s.d)>l).sort((a,b)=>h?a.a-b.a:a.b-b.b);
     let at=l;
     for(const s of pieces){if((h?s.a:s.b)>at+tol)return false;at=Math.max(at,h?s.r:s.d);}
     return at>=r-tol;
   }
   function enclosed(l,t,r,b){
     return support(H,true,t,l,r)&&support(H,true,b,l,r)&&support(V,false,l,t,b)&&support(V,false,r,t,b);
   }
   // Recover full garage depth, even when its walls extend over the main slab.
   function roomBox(label,projection,rear){
     if(!label||m>45||n>45)return null;
     const spans=[];
     for(const l of X)for(const r of X){
       if(l>=label.x||r<=label.x||r-l<W*.12||r-l>W*.94)continue;
       if(projection&&(!near(l,projection[0])||!near(r,right(projection))))continue;
       spans.push([l,r]);
     }
     spans.sort(([a,b],[c,d])=>b-a-(d-c));
     const low=Y.filter(y=>y<label.y).sort((a,b)=>b-a), high=Y.filter(y=>y>label.y).sort(by);
     for(const [l,r] of spans){
       for(const t of low)for(const b of high){
         if((budget-=group.length)<0)return null;
         if(b-t<D*.07||b-t>D*.85)continue;
         if(projection&&!(rear?near(t,projection[1]):near(b,bottom(projection))))continue;
         if(!projection&&!(rear?near(body[1],t):near(bottom(body),b)))continue;
         if(!enclosed(l,t,r,b))continue;
         return [l,t,r-l,b-t];
       }
     }
     return null;
   }
   const carPart=extras.find(b=>footer(b)&&car&&car.x>b[0]&&car.x<right(b))||extras.find(b=>footer(b)&&opening(b));
   const deckPart=extras.find(b=>inside(b,deck))||extras.find(b=>upper(b)&&deck&&deck.x>b[0]&&deck.x<right(b));
   const maybeGarage=extras.filter(b=>footer(b)&&b[2]>.25*W&&b[2]<.83*W&&b[3]>.035*D&&b[3]<.64*D);
   const maybePorch=extras.filter(b=>upper(b)&&b[2]>.16*W&&b[3]<.42*D);
   const bay=carPart||(!car&&maybeGarage.length===1&&maybeGarage[0]);
   const terrace=deckPart||(!deck&&maybePorch.length===1&&maybePorch[0]);
   let garage=roomBox(car,bay,false),porch=roomBox(deck,terrace,true);
   if(!garage&&bay){
     const a=bay[0],r=right(bay),d=bottom(bay);
     const y=Y.filter(y=>y<bottom(body)-tol&&d-y>=bay[2]*.5&&d-y<=bay[2]*2.65&&enclosed(a,y,r,d)).sort((t,b)=>b-t)[0];
     if(y!==undefined)garage=[a,y,bay[2],d-y];
     else if(carPart||bay[3]>.55*bay[2])garage=bay;
   }
   if(!porch&&terrace&&!notes.some(t=>inside(terrace,t)&&/\b(patio|deck|stoop|garage)\b/i.test(t.text)&&!por.test(t.text)))porch=terrace;
   if(car&&!garage)garage=extras.find(b=>inside(b,car))||null;
   if(deck&&!porch)porch=extras.find(b=>b!==garage&&inside(b,deck))||null;
   if(garage&&porch&&(garage===porch||inside(garage,deck)))porch=null;
   const rest=extras.filter(b=>![garage,porch].some(r=>r&&b[0]>=r[0]-tol&&right(b)<=right(r)+tol&&b[1]>=r[1]-tol&&bottom(b)<=bottom(r)+tol));
   const door=garage?opening(garage):0;
   const note=[];
   if(garage&&!car)note.push('Check the possible garage.');
   if(porch&&!deck)note.push('Check whether the rear projection is covered.');
   if(car&&!garage||deck&&!porch)note.push('Verify any sections that lack a complete wall outline.');
   if(rest.length)note.push('Check the additional projections.');
   const score=Math.min(96,45+(planName?8:0)+(slab?8:0)+(garage?car?13:4:0)+(porch?deck?12:3:0)+(door?3:0)+(dimensioned?7:0));
   candidates.push({body,garage,porch,extras:rest,ppf:null,door:door||null,note:note.join(' ')||'Verify wall dimensions and any missing sections.',score});
 }
 for(const threshold of pens){
   if(budget<=0)break;
   go(axes.filter(s=>!s.dim&&s.w>=threshold));
 }
 const unique=[];
 for(const a of candidates.sort((a,b)=>b.score-a.score||area(b.body)-area(a.body))){
   const center={x:a.body[0]+a.body[2]/2,y:a.body[1]+a.body[3]/2};
   if(unique.some(b=>inside(b.body,center)))continue;
   unique.push(a);
   if(unique.length>=6)break;
 }
 return unique.sort((a,b)=>b.score-a.score||a.body[0]-b.body[0]);
}

return wallFoundations;
})();

const scanFoundations=(()=>{
// Recover closed, orthogonal wall contours from scans. Coordinates always refer
// to the displayed PDF page. Scale is untrusted. Section labels are suggestions for review.
function scanFoundations({width,height,image}){
 const W=image?.width,H=image?.height,N=W*H,src=image?.data;
 if(!(Number.isFinite(width)&&Number.isFinite(height)&&width>0&&height>0&&Number.isInteger(W)&&Number.isInteger(H)&&W>=120&&H>=120&&N<=5400000&&src?.length>=4*N))return [];
 const short=Math.min(W,H),gap=Math.max(1,Math.round(short*.002)),run=Math.max(14,Math.round(short*.022)),tol=Math.max(3,Math.round(short*.0045));
 const ink=new Uint8Array(N),mask=new Int32Array(N),queue=new Int32Array(N);
 let n=0;
 for(let i=0;i<N;i++){
  const j=4*i;
  if(src[j+3]>=144&&src[j]+2*src[j+1]+src[j+2]<500){ink[i]=1;n++;}
 }
 if(n<short||n>N*.31)return [];
 // Keep extended straight runs, dropping most lettering and stipple. Bridge
 // small breaks in the scan, avoiding lines spanning the full paper frame.
 function lines(span,across,step,off,bit){
  for(let i=0;i<across;i++){
   const b=i*off;
   let a=-1,z=-1,hits=0;
   for(let u=0;u<=span;u++){
    if(u<span&&ink[b+u*step]){if(a<0)a=u;z=u;hits++;continue;}
    if(a<0||(u<span&&u-z<=gap))continue;
    if(z-a>=run&&hits>.83*(z-a)&&!(z-a>.91*span&&(i<across*.11||i>across*.89))){
     const end=Math.min(span-1,z+gap);
     for(let v=Math.max(0,a-gap);v<=end;v++)mask[b+v*step]|=bit;
    }
    a=-1;hits=0;
   }
  }
 }
 lines(W,H,1,W,1);lines(H,W,W,1,2);
 // Flood enclosed spaces between wall bands. Merge neighboring chambers
 // through narrow walls, never through the open space around the drawing.
 const cells=[null];
 for(let i=0;i<N;i++){
  if(mask[i])continue;
  const id=cells.length;
  let a=W,b=H,r=0,d=0,head=0,k=1;
  queue[0]=i;mask[i]=-id;
  while(head<k){
   const j=queue[head++],x=j%W,y=(j/W)|0;
   if(x<a)a=x;if(x>r)r=x;if(y<b)b=y;if(y>d)d=y;
   if(x&&!mask[j-1]){mask[j-1]=-id;queue[k++]=j-1;}
   if(x<W-1&&!mask[j+1]){mask[j+1]=-id;queue[k++]=j+1;}
   if(y&&!mask[j-W]){mask[j-W]=-id;queue[k++]=j-W;}
   if(y<H-1&&!mask[j+W]){mask[j+W]=-id;queue[k++]=j+W;}
  }
  const valid=a>0&&b>0&&r<W-1&&d<H-1&&k>N*.0011&&Math.min(r-a,d-b)>run*.88&&k>.22*(r-a)*(d-b)&&k<.77*N&&(r-a)*(d-b)<.74*N&&d-b<.94*H&&r-a<.94*W;
  cells.push(valid?{parent:id,a,b,r,d,k}:null);
  if(id>14000)return [];
 }
 const valid=cells.map((c,i)=>c?i:0).filter(i=>i);
 if(!valid.length||valid.length>132)return [];
 const root=i=>{while(cells[i].parent!==i)i=cells[i].parent;return i;};
 const joinGap=Math.max(8,short*.021);
 const contacts=new Map();
 function connect(span,across,step,off){
  for(let r=0;r<across;r+=3){
   let prev=0,last=-1;
   for(let j=r*off,v=0;v<span;v++,j+=step){
    const id=-mask[j];
    if(id<=0||!cells[id])continue;
    if(prev&&id!==prev&&v-last<=joinGap&&root(prev)!==root(id)){
     const key=prev*cells.length+id,count=(contacts.get(key)||0)+3;
     if(count>run*.7)cells[root(id)].parent=root(prev);
     else contacts.set(key,count);
    }
    prev=id;last=v;
   }
  }
 }
 connect(W,H,1,W);connect(H,W,W,1);
 const groups=new Map();
 for(const i of valid){
  const key=root(i);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(i);
 }
 const output=[];
 for(const group of groups.values()){
  const ids=group.map(i=>cells[i]),area=ids.reduce((s,j)=>s+j.k,0);
  if(area<N*.038||group.length>45)continue;
  const x0=Math.min(...ids.map(j=>j.a)),x1=Math.max(...ids.map(j=>j.r));
  const y0=Math.min(...ids.map(j=>j.b)),y1=Math.max(...ids.map(j=>j.d));
  const w=x1-x0,h=y1-y0;
  if(w<.15*W||h<.17*H||w/h<.30||w/h>2.7||area<.54*w*h||w*h>.795*N)continue;
  if(x0<.03*W&&x1>.97*W||y0<.03*H&&y1>.97*H)continue;
  const keep=new Uint8Array(cells.length);
  for(const i of group)keep[i]=1;
  const L=new Int32Array(H).fill(W),R=new Int32Array(H).fill(-1),T=new Int32Array(W).fill(H),B=new Int32Array(W).fill(-1);
  for(let y=y0;y<=y1;y++)for(let x=x0,m=W*y+x;x<=x1;x++,m++){
   if(!keep[-mask[m]])continue;
   if(x<L[y])L[y]=x;R[y]=x;
   if(y<T[x])T[x]=y;B[x]=y;
  }
  // Move from interior pixels to measured centers of the exterior strokes.
  function centerline(p,step){
   const bit=Math.abs(step)===1?2:1,stroke=q=>mask[p+step*q]>0&&(mask[p+step*q]&bit);
   let q=0;
   while(q<tol*2&&stroke(q+1))q++;
   const first=(q+1)*.5;
   if(!q||q>=tol*2)return first;
   // A parallel line close to the chamber can mark the outside of a
   // double wall. Ignore short specks and perpendicular dimension leaders.
   let next=q+1;
   while(next<=tol*2.5&&!stroke(next))next++;
   if(next>tol*2.5)return first;
   let z=next;
   while(z-next<tol*2&&stroke(z+1))z++;
   if(z-next>=tol*2||z-next+1<q)return first;
   return next-q<=3?(z+1)*.5:(next+z)*.5;
  }
  function profile(col,a,b,step,near){
   const byY=Math.abs(step)===1,values=[];
   for(let i=a;i<=b;i++){
    const pos=col[i];
    if(pos<0||pos>=(byY?W:H))continue;
    const p=byY?i*W+pos:pos*W+i;
    values.push([i,pos+Math.sign(step)*centerline(p,step)]);
   }
   const sorted=values.slice().sort((u,v)=>u[1]-v[1]);
   const modes=[];
   for(const pair of sorted){
    let band=modes.at(-1);
    if(!band||pair[1]-band.v>tol){band={v:pair[1],points:[]};modes.push(band);}
    band.points.push(pair);
   }
   for(const band of modes){
    band.v=band.points[band.points.length>>1][1];
    band.points.sort((u,v)=>u[0]-v[0]);
    band.len=band.points.length;
   }
   modes.sort((u,v)=>v.len-u.len);
   if(!modes.length)return {};
   let core=modes[0];
   if(!byY)for(const band of modes){
    if(band.len<(b-a)*.16||band.len<core.len*.18)continue;
    if((near?1:-1)*(band.v-core.v)>0&&Math.abs(band.v-core.v)<h*.40)core=band;
   }
   return {core,modes};
  }
  const left=profile(L,y0,y1,-1,true),right=profile(R,y0,y1,1,false);
  const top=profile(T,x0,x1,-W,true),bottom=profile(B,x0,x1,W,false);
  if([left,right,top,bottom].some(p=>!p.core||p.modes[0].len<(p===left||p===right?h:w)*.26))continue;
  const l=left.core.v,r=right.core.v,b=bottom.core.v;
  let t=top.core.v;
  // A closed shallow band spanning the very back can be a full-width
  // projection. Keep it independently editable rather than losing it.
  const full=ids.find(c=>Math.abs(c.a-l)<=3*tol&&Math.abs(c.r-r)<=3*tol&&
   Math.abs(c.b-t)<=3*tol&&c.d-t>=.09*h&&c.d-t<=.23*h&&c.k>.91*(c.r-c.a)*(c.d-c.b));
  if(full&&ids.length<=6)t=full.d+centerline(full.d*W+Math.round((full.a+full.r)/2),W);
  const body=[l,t,r-l,b-t];
  if(r-l<w*.54||b-t<h*.54)continue;
  const bumps=[];
  if(t>top.core.v)bumps.push({side:'top',box:[l,top.core.v,r-l,t-top.core.v]});
  function bumpsAt(p,v0,v1,side,dir){
   for(const band of p.modes){
    const depth=(band.v-p.core.v)*dir;
    if(band===p.core||band.len<.058*(v1-v0)||Math.abs(depth)<tol*1.8)continue;
    if(depth<0)continue;
    const points=band.points;
    for(let i=0;i<points.length;){
     const first=points[i][0];
     let last=first;
     while(++i<points.length&&points[i][0]-last<=joinGap)last=points[i][0];
     if(last-first<.055*(v1-v0))continue;
     // Snap to the exterior feature edge, or its measured adjacent stroke.
     const q=side==='top'||side==='bottom',s=Math.round(band.v+(-dir)*Math.min(depth*.5,run));
     function edge(pos,sign){
      return pos+sign*centerline(q?s*W+pos:pos*W+s,q?sign:sign*W);
     }
     const a=Math.abs(first-v0)<2*tol?v0:edge(first,-1);
     const z=Math.abs(last-v1)<2*tol?v1:edge(last,1);
     if(z<=v0||a>=v1)continue;
     const u=Math.min(p.core.v,band.v);
     const box=q?[a,u,z-a,depth]:[u,a,depth,z-a];
     bumps.push({side,box});
    }
   }
  }
  bumpsAt(top,l,r,'top',-1);bumpsAt(bottom,l,r,'bottom',1);
  bumpsAt(left,t,b,'left',-1);bumpsAt(right,t,b,'right',1);
  if(bumps.length>6)continue;
  // Check the proposed blocks against the enclosed region, so tables,
  // courtyards and complicated outlines are not filled in as a plain slab.
  const rects=[body,...bumps.map(bump=>bump.box)];
  if(rects.some(([x,y,u,v])=>x<-.5||y<-.5||u<=0||v<=0||x+u>W||y+v>H))continue;
  const stride=Math.max(1,Math.ceil(Math.min(w,h)/125));
  let over=0,miss=0,num=0;
  for(let y=y0;y<=y1;y+=stride)for(let x=x0;x<=x1;x+=stride){
   const val=mask[y*W+x];
   if(val>0)continue;
   const inside=rects.some(([a,b,u,v])=>x>=a&&x<=a+u&&y>=b&&y<=b+v);
   if(inside&&!keep[-val])over++;
   if(!inside&&keep[-val])miss++;
   num++;
  }
  if(!num||over+miss>num*.042)continue;
  const front=bumps.filter(v=>v.side==='bottom').sort((a,b)=>b.box[2]-a.box[2]);
  const rear=bumps.filter(v=>v.side==='top').sort((a,b)=>b.box[2]-a.box[2]);
  const garage=front.find(v=>v.box[2]>=.23*(r-l))?.box||null,porch=rear[0]?.box||null;
  let interior=false;
  if(garage){
   const [a,_,u,dep]=garage,end=b+dep;
   let best=null;
   for(const c of ids){
    if(Math.abs(c.a-a)>3*tol||Math.abs(c.r-(a+u))>3*tol||Math.min(Math.abs(c.d-end),Math.abs(c.d-b))>3*tol||
       end-c.b<.56*u||end-c.b>1.8*u||c.b>b-tol||c.k<.80*(c.r-c.a)*(c.d-c.b))continue;
    const v=c.b-centerline(c.b*W+Math.round((c.a+c.r)/2),-W);
    if(v>t&&(!best||c.k>best.k))best={v,k:c.k};
   }
   if(best){garage[1]=best.v;garage[3]=end-best.v;interior=true;}
  }
  if(!bumps.length&&group.length>7)continue;
  // Plain rectangles are inherently ambiguous on a scan. Retain only large,
  // isolated ones, with a low score prompting manual verification.
  if(!bumps.length&&(area<.095*N||x0<.05*W||x1>.95*W||y0<.05*H||y1>.95*H))continue;
  const convert=box=>box&&box.map((z,i)=>(z+(i<2 ? .5 : 0))*(i%2?height/H:width/W));
  const score=Math.min(80,Math.round(32+Math.min(16,area/N*54)+(porch?10:0)+(garage?10:0)+(interior?9:0)+(bumps.length?5:0)));
  const note=garage&&!interior?'The garage shows only its projection. Check the full garage depth and all section labels.':
   bumps.length?'Confirm the main width, section labels and every projection against the scan.':'Check this rectangle against the scan and add any missing sections.';
  output.push({body:convert(body),garage:convert(garage),porch:convert(porch),extras:bumps.map(q=>q.box).filter(b=>b!==garage&&b!==porch).map(convert),door:null,ppf:null,note,score});
 }
 return output.sort((u,v)=>v.score-u.score).slice(0,4);
}

return scanFoundations;
})();

// Fit printed dimension strings to nearby parallel spans. Reports the evidence
// separately from the scale so an inferred scale is always identified as such.
function archMeasure(s){
 const v=s.trim().replace(/[′’]/g,"'").replace(/[“”″]/g,'"').replace(/[–—]/g,'-').replace(/\bft\.?/ig,"'").replace(/\bin\.?/ig,'"');
 if(!/^\d{1,3}(?:\.\d+)?\s*'(?:\s*-?\s*[\d./ ¼½¾⅛⅜⅝⅞-]*"?)?$/.test(v))return null;
 const n=feet(v);return Number.isFinite(n)&&n>=1&&n<=400?n:null;
}
function printedScale(s){
 const t=s.replace(/[″”“]/g,'"').replace(/[′’]/g,"'").replace(/[–—]/g,'-');
 const m=t.match(/(?:^|\s)(\d+(?:\.\d+)?(?:\s*\/\s*\d+)?|[¼½⅛⅜¾])\s*"\s*=\s*1\s*'(?:\s*-?\s*0\s*")?/);
 if(m){const n=feet(m[1].replace(/\s+/g,'')+'"')*12*72;return n>=1.5&&n<=160?n:null;}
 const ratio=t.match(/(?:\bscale\s*[:=]?\s*|^)1\s*:\s*(\d+(?:\.\d+)?)\b/i);
 if(ratio&&+ratio[1]>=6&&+ratio[1]<=500)return 864/(+ratio[1]);
 return null;
}
function autoScale(c,texts){
 const [l,t,w,h]=c.body,pts=[c.body,c.garage,c.porch,...c.extras].filter(Boolean);
 const min=(i)=>Math.min(...pts.map(a=>a[i])),max=(i)=>Math.max(...pts.map(a=>a[i]+a[i+2]));
 const spans=[...pts,[min(0),min(1),max(0)-min(0),max(1)-min(1)]];
 if(c.partial)spans.push(c.partial);
 const hints=[],scales=[];
 const delta=Math.max(w,h)*.28;
 for(const tx of texts){
  const p=printedScale(tx.text);if(p&&!scales.some(x=>Math.abs(x-p)<.0001))scales.push(p);
  const ft=archMeasure(tx.text);if(!ft)continue;
  const j=tx.vertical?1:0,q=j?tx.y:tx.x,b=j?tx.x:tx.y;
  for(let k=0;k<spans.length;k++){
   const row=spans[k],d=row[j+2],a=row[j],mid=Math.abs(q-(a+d/2));
   if(mid>Math.max(3,d*.09))continue;
   const end=Math.min(Math.abs(b-row[1-j]),Math.abs(b-row[1-j]-row[3-j]));
   const n=d/ft;
   if(n<1.5||n>160||end>delta*1.35||w/n>250||h/n>300||w/n<6)continue;
   hints.push({n,ft,a,d,j,mid,end,main:k===0||k===pts.length,tx});
  }
 }
 const all=[...scales,c.ppf,...hints.map(u=>u.n)].filter(Boolean);
 const options=[];
 for(const n of all.slice(0,90)){
  if(options.some(o=>Math.abs(o.n-n)<.0001))continue;
  const known=new Set(),pairs=new Set(),proof=[];
  for(const e of hints){
   if(Math.abs(e.d-e.ft*n)>Math.max(1.05,e.d*.0035))continue;
   const key=e.j+' '+Math.round(e.d)+' '+Math.round(e.a);
   if(known.has(e.tx)||pairs.has(key))continue;
   known.add(e.tx);pairs.add(key);proof.push(e);
  }
  const declared=scales.some(p=>Math.abs(p/n-1)<.002);
  const ruled=c.ppf&&Math.abs(c.ppf/n-1)<.002;
  const weight=proof.reduce((sum,v)=>sum+1+(v.main ? .48 : 0),0)+(declared?1.6:0)+(ruled?1.2:0);
  options.push({n,proof,weight,declared,ruled});
 }
 options.sort((a,b)=>b.weight-a.weight||+b.declared-+a.declared||(+!!b.ruled)-(+!!a.ruled));
 const best=options[0];
 c.evidence='Enter the printed main width to set the scale.';
 if(!best||c.scan){c.ppf=null;return;}
 const matches=best.proof.length;
 const mismatch=options.some(o=>o!==best&&Math.abs(o.n/best.n-1)>.02&&o.weight>best.weight-.46);
 const conflict=scales.length===1&&matches>1&&!best.declared;
 if(mismatch||conflict||(!matches&&scales.length>1)||(!best.declared&&!best.ruled&&matches<2&&!best.proof[0]?.main)){
  c.ppf=null;c.evidence='Scale uncertain. Set it with the printed main width.';return;
 }
 // Avoid introducing tiny rounding errors when the CAD file has
 // quantized tick positions. Only snap a supported set of independent spans.
 const standard=[4.5,6,9,13.5,18,27,36,54,72].find(s=>Math.abs(s/best.n-1)<.00024);
 c.ppf=standard&&!best.declared&&matches>=2&&best.proof.every(e=>Math.abs(e.ft*standard-e.d)<.24)?standard:best.n;
 c.evidence=(best.declared?'Drawing scale':matches>=2?'Matched '+matches+' printed spans':matches?'One printed span':'Estimated scale')+
   (matches&&best.declared?' · '+matches+' matched span'+(matches>1?'s':''):'');
 c.estimated=!best.declared&&matches<2;
 c.matches=matches;
}
function projectedRows(c,ppf){
 const [L,T,W,D]=c.body;
 // Quarter-inch resolution for vector centerlines. A scanned wall is less precise.
 const round=n=>Math.round(n*(c.scan?12:48))/(c.scan?12:48);
 const snap=p=>round(p/ppf);
 const out=[{kind:'body',w:fixed(c.knownWidth??snap(W)),d:fixed(snap(D))}];
 function add(b,kind){
  if(!b)return;
  const [x,y,w,h]=b,delta=T+D-y-h;
  const row={kind,w:fixed(snap(w)),d:fixed(kind==='garage'&&c.stepped&&ppf===c.ppf?c.garageDepth:snap(h)),x:fixed(snap(x-L)),
   y:fixed(snap(kind==='garage'?-delta:kind==='porch'?T-y-h:delta))};
  // Avoid artificial gaps between edges that were shared on the drawing.
  const tol=c.scan?Math.min(W,D)*.006:.5;
  if(Math.abs(x-L)<tol)row.x='0';
  if(Math.abs(x+w-L-W)<tol)row.x=fixed(+out[0].w-Number(row.w));
  if(kind==='porch'&&Math.abs(y+h-T)<tol)row.y='0';
  if(kind==='garage')row.door=c.door&&c.door>0&&c.door<=w?fixed(snap(c.door)):'';
  if(kind==='extra'){
   if(Math.abs(y+h-T)<tol)row.y=out[0].d;
   if(Math.abs(y-(T+D))<tol)row.y=fixed(-Number(row.d));
   if(Math.abs(x-(L+W))<tol)row.x=out[0].w;
   if(Math.abs(x+w-L)<tol)row.x=fixed(-Number(row.w));
  }
  out.push(row);
 }
 add(c.garage,'garage');add(c.porch,'porch');
 for(const b of c.extras)add(b,'extra');
 return out;
}
function validRead(c){
 const boxes=[c?.body,c?.garage,c?.porch,...(c?.extras||[])].filter(Boolean);
 return !!c?.body&&boxes.length<=12&&boxes.every(b=>Array.isArray(b)&&b.length===4&&b.every(Number.isFinite)&&b[2]>0&&b[3]>0);
}
function nameOnPlan(data){
 const words=data.texts;
 const printed=[...new Set(words.filter(t=>t.houseCandidate).map(t=>t.text))];
 if(printed.length)return printed.length===1?printed[0]:'';
 const spelled=words.map(t=>t.text.trim().match(/^(?:house|model)(?: name)?\s*[:#–-]\s*([a-z][a-z0-9 .'-]{2,44})$/i)?.[1]).filter(Boolean);
 if(spelled.length)return new Set(spelled).size===1?spelled[0]:'';
 const title=words.find(t=>/^(?:model\s*[:\-]?\s*)?[a-z][a-z0-9 ]{1,36}\s*[/|–-]\s*foundation plan/i.test(t.text));
 if(title)return title.text.split(/[/|–-]/)[0].replace(/^model\s*[:\-]?\s*/i,'').trim();
 const i=words.findIndex(t=>/^foundation plan$/i.test(t.text));
 const prev=i>0&&/^[/|–-]$/.test(words[i-1].text)?words[i-2]:null;
 if(prev&&Math.abs(prev.y-words[i].y)<words[i].h&&/^[a-z][a-z0-9 ]{1,30}$/i.test(prev.text))return prev.text;
 return '';
}
async function findFootprints(page,rotation,box,live){
 const info=await extractPlan(page,rotation);
 if(!live())return;
 return findInView(page,rotation,box,live,info);
}
async function findInView(page,rotation,box,live,info){
 const title=nameOnPlan(info);
 const view=box||[0,0,info.width,info.height], [L,T,W,H]=view;
 const inBox=(x,y)=>x>=L&&y>=T&&x<=L+W&&y<=T+H;
 const sub=box?{...info,width:W,height:H,lines:info.lines.filter(l=>inBox(l[0],l[1])&&inBox(l[2],l[3])).map(([x,y,a,b,h])=>[x-L,y-T,a-L,b-T,h]),
  texts:info.texts.filter(t=>inBox(t.x,t.y)).map(t=>({...t,x:t.x-L,y:t.y-T}))}:info;
 const results=[];
 const nonplan=sub.texts.some(t=>/^(?:preliminary budget|bid sheet|invoice|estimate|lot plan|price schedule|schedule of values|setback clearances|preliminary lot plan|price quote)$/i.test(t.text.trim()));
 if(nonplan&&!box)return {results:[],title,nonplan:true};
 const panels=box?[]:foundationPanels(sub),mains=panels.filter(q=>q.kind==='main');
 if(panels.length&&!mains.length&&panels.some(q=>q.kind==='partial'))return {results:[],title,partialsOnly:true};
 const mainOnly=c=>{
   if(!validRead(c))return false;
   if(c.stepped||!mains.length||panels.length===1)return true;
   const [x,y,w,h]=c.body;
   return mains.some(({box:[l,t,w0,h0]})=>x>=l&&y>=t&&x+w<=l+w0&&y+h<=t+h0&&w*h>.12*w0*h0);
 };
 if(!info.trunc){
  // Read the whole page first, keeping dimension strings in their native
  // coordinates. This also lets a remote porch match its backing wall.
  const measuredPlans=cadFoundations(sub,panels);
  if(measuredPlans.incompleteReturn)return {title,results:[],recess:true};
  const fromRules=measuredPlans.filter(mainOnly);
  results.push(...fromRules.map(c=>({...c,method:'Dimension lines'})));
  if(!results.length)results.push(...wallFoundations(sub).filter(mainOnly).map(c=>({...c,method:'Wall outlines'})));
 }
 if(!box&&!results.length&&mains.length&&panels.length>1){
  // Dense sheets can exceed the vector reader budget. Isolate only the
  // likely full drawings and retry without any user cropping or tapping.
  for(const area of mains.slice(0,3)){
   if(!live())return;
   const pass=await findInView(page,rotation,area.box,live,info);
   if(!live()||!pass)return;
   results.push(...pass.results.filter(mainOnly));
   if(results.length>=4)break;
  }
  return {results:results.map(c=>stamp(c)),title};
 }
 function stamp(c){
  c.mainPanels=mains.length;c.panelCount=panels.length;
  c.incompletePage=!!(box||info.trunc||c.incompletePage);
  const options=panels.filter(p=>p.kind==='porch').length;
  c.ambiguousPorch=options>1||!!(options&&c.porch&&!c.partial);
  if(panels.some(p=>p.kind==='porch')&&!c.porch){
    c.note='A separate porch detail could not be matched. This footprint excludes it.';
    c.unmatchedPorch=true;
  }
  return c;
 }
 if(!results.length&&live()){
  // Single bounded render, released immediately. Scans require manual scale.
  const k=Math.min(2100/Math.max(W,H),Math.sqrt(3100000/(W*H)),5);
  const vp=page.getViewport({scale:k,rotation}),cv=document.createElement('canvas');
  try{
   cv.width=Math.floor(W*k);cv.height=Math.floor(H*k);
   const ctx=cv.getContext('2d',{alpha:false,willReadFrequently:true});
   await page.render({canvasContext:ctx,viewport:vp,transform:[1,0,0,1,-L*k,-T*k]}).promise;
   if(!live())return;
   const image=ctx.getImageData(0,0,cv.width,cv.height);
   results.push(...scanFoundations({width:W,height:H,image}).map(c=>({...c,method:'Image outline',scan:true})));
  }finally{cv.width=cv.height=1;}
 }
 const candidates=[];
 for(const c of results.filter(mainOnly).slice(0,6)){
  const offset=([x,y,w,h])=>[L+x,T+y,w,h];
  for(const k of ['body','porch','partial','garage'])if(c[k])c[k]=offset(c[k]);
  c.extras=(c.extras||[]).map(offset);
  if(c.chains&&box)c.chains=c.chains.map(p=>{
   const offset=p.vertical?T:L;
   return {...p,a:p.a+offset,b:p.b+offset,axis:p.axis+(p.vertical?L:T),x:p.x+L,y:p.y+T};
  });
  const ruledScale=c.ppf;
  autoScale(c,info.texts);
  if(c.stepped){
    // Nearby overall labels can straddle a 1½-inch slab lip. A full
    // paired width and depth on matching ticks outrank a center estimate.
    if(!c.ppf||Math.abs(c.ppf/ruledScale-1)>.004||c.matches<3)continue;
    if(info.texts.some(t=>{const k=printedScale(t.text);return k&&Math.abs(k/ruledScale-1)>.004;}))continue;
    c.ppf=ruledScale;
    const [x,y,w,d]=c.body;
    const words=info.texts.filter(t=>t.x>x&&t.x<x+w&&t.y>y&&t.y<y+d);
    if(!words.some(t=>/\b(?:crawl|basement)\b/i.test(t.text))&&words.some(t=>/\bSLAB FOUNDATION\b/i.test(t.text)||(/^SLAB$/i.test(t.text)&&words.some(q=>/^FOUNDATION$/i.test(q.text)&&!!t.vertical===!!q.vertical&&Math.abs(t.h-q.h)<.2*t.h&&(
        (Math.abs(t.x-q.x)<2*t.h&&Math.abs(t.y-q.y)<2.5*t.h)||
        (Math.abs(t.y-q.y)<.3*t.h&&Math.abs(Math.abs(t.x-q.x)-(t.w+q.w)*.5)<t.h))))))c.foundationType='Slab';
  }
  candidates.push(stamp(c));
 }
 return {results:candidates,title};
}

// The selected area is only a search window. Its dimensions must never become
// wall dimensions. Keep all proof labels, scale hints and walls inside it.
async function readSelectedPlan(page,rotation,box,live){
 const info=await extractPlan(page,rotation);
 if(!live())return;
 const [L,T,W,H]=box;
 const inside=(x,y)=>x>=L&&x<=L+W&&y>=T&&y<=T+H;
 if(!box.every(Number.isFinite)||W<25||H<25||L<0||T<0||L+W>info.width+.01||T+H>info.height+.01)return {results:[]};
 const texts=info.texts.filter(t=>{
  const x=(t.vertical?t.h:t.w)/2,y=(t.vertical?t.w:t.h)/2;
  return inside(t.x-x,t.y-y)&&inside(t.x+x,t.y+y);
 });
 // An explicitly partial diagram is never a complete foundation.
 if(texts.some(t=>!t.vertical&&/\bpartial\b/i.test(t.text))&&
    !texts.some(t=>!t.vertical&&/\bfoundation (?:plan|layout)\b/i.test(t.text)&&!/\b(?:partial|option|alternate|detail)\b/i.test(t.text)))return {results:[],partialsOnly:true};
 const lines=info.lines.filter(([x,y,a,b])=>inside(x,y)&&inside(a,b));
 const pass=await findInView(page,rotation,box,live,{...info,lines,texts});
 if(!live()||!pass)return;
 const contained=([x,y,w,h])=>inside(x,y)&&inside(x+w,y+h);
 // A crop may make an open partial look like a closed plan in pixels.
 // Never propose that guess without a scale backed by printed dimensions.
 pass.results=pass.results.filter(c=>(!c.scan||(c.ppf>0&&c.matches>=2&&!c.estimated))&&
  [c.body,c.garage,c.porch,c.partial,...(c.extras||[])].filter(Boolean).every(contained));
 for(const c of pass.results){
  c.incompletePage=true;
  c.userSelected=true;
 }
 return pass;
}

export function openFoundation(root,{model=null,source=null,onSave,onCancel,omitPorch=false,newSource=null,onBatch=null}){
 root.innerHTML=template();
 const ui=root.firstElementChild,$=at(ui);
 let rows=draft(model),current=null,pageNumber=0,trace=null,anchor=null,busy=false,saving=false,closed=false,version=0,acknowledge=false;
 let reading=false,readID=0,mode='drawing',detected=[],selectedRead=null,modified=false,review=false,evidence='',detail=null,sourceName='';
 let area=null;
 const valid=()=>!closed&&root.contains(ui);
 const hasDimensions=()=>!!(rows?.[0]?.w||rows?.[0]?.d||rows.length>1);
 const canChange=()=>!area&&!checkingSource&&!saving&&!busy&&(!hasDimensions()||(!modified&&!$('verified').checked&&!model)||confirm('Read a new outline? This replaces the current measurements in the editor. Previously saved fits will stay unchanged.'));
 const reference=viewer(ui,point,number=>{
  pageNumber=number;
  if(busy)return;
  readID++;reading=false;
  if(!current)return;
  if(number){
   current.page=number;readPage();
  }else{
   review=true;invalidate();resetRead();prompt('Page unavailable','Pick another sheet or remove the PDF.');refresh();
  }
 },canChange);

 // Keep the complete reviewed model even when the first test excludes the porch.
 let omit=!!omitPorch,focusPart=-1,restore=null,proof=null,visibleIndices=[],knownPage=false,checkingSource=false;
 let lensJob=null,isHazelFile=false,isCrawlFile=false,editing=false,manualEntry=false,askName=false;
 function isHazel(){return isHazelFile&&pageNumber===1&&reference.rotation===0&&!!anchor;}
 function partName(r,i){
   if(r.kind==='extra'&&(selectedRead||restore?.savedCandidate)?.stepped)return feet(r.y)<0?'Front entry':'Rear wing';
   if(r.kind!=='extra')return r.kind==='body'&&isHazel()?'Main foundation':title[r.kind];
   if(isHazel()&&rows.filter(q=>q.kind==='extra').length===1&&feet(r.y)<0)return 'Front stoop';
   return 'Projection '+rows.slice(0,i+1).filter(p=>p.kind==='extra').length;
 }
 function isK(){
   return knownPage&&pageNumber===1&&reference.rotation===0&&anchor&&
     Math.abs(anchor.left-275.73)<2&&Math.abs(anchor.bottom-1420.17)<2;
 }
 function resetInspection(){
  restore=proof=null;focusPart=-1;checkingSource=false;omit=false;
 }
 function remember(){
  restore={rows:structuredClone(rows),anchor:anchor&&{...anchor},detail:detail&&{...detail},evidence,selectedRead};
 }
 function different(){
  return restore&&(JSON.stringify(restore.rows)!==JSON.stringify(rows)||JSON.stringify(restore.anchor)!==JSON.stringify(anchor)||JSON.stringify(restore.detail)!==JSON.stringify(detail));
 }
 function reinstate(){
  if(!restore||busy||saving||reading||checkingSource)return;
  const keepName=$('name').value;
  rows=structuredClone(restore.rows);anchor=restore.anchor;detail=restore.detail;
  selectedRead=restore.selectedRead;evidence=restore.evidence;
  proof=selectedRead&&anchor?planEvidence(selectedRead,1/anchor.ratio):restore.proof||null;
  trace=null;focusPart=-1;mode='assembled';modified=false;
  $('calibration').hidden=true;$('calibrate').value=rows[0].w;
  if(selectedRead)displayRead();else prompt('Saved foundation','Check your saved dimensions against the drawing.');
  $('name').value=keepName;report();invalidate();parts(-1);refresh();changed();
 }
 function pickPorch(value){
  if(omit===value||busy||reading||saving||trace)return;
  const m=readModel($('name').value,rows).model;
  if(!m||!m.parts.some(p=>p.kind==='porch')||(value&&!withoutPorch(m)))return;
  omit=value;focusPart=-1;mode='assembled';invalidate();refresh();
 }
 function jump(i,edit=false){
  if(reading||saving||busy||trace||!rows[i])return;
  focusPart=i;
  if(!anchor||!current){editing=true;refresh();}
  if(edit||!anchor||!current){
    for(let j=0;j<rows.length;j++)$('part'+j).open=i===j;
  }
  if(anchor&&current&&pageNumber){
    mode='drawing';refresh();focusSection(i);
    if(ui.clientWidth<800)$('view').scrollIntoView({block:'center'});
  }else $('part'+i).scrollIntoView({block:'nearest'});
 }
 function syncInspection(m,preview,wait,none,exception){
  const drawing=!!current&&!!anchor&&!!pageNumber;
  const sourceVisible=drawing&&m&&!trace&&!wait;
  const porch=m?.parts.find(p=>p.kind==='porch');
  $('porchChoices').hidden=!porch||wait;
  if(porch){
    const plain=withoutPorch(m);
    for(const [key,value,model] of [['withPorch',false,m],['noPorch',true,plain]]){
     const button=$(key);button.disabled=!model||!!trace||wait||scaling();
     button.setAttribute('aria-pressed',String(value===!!(omit&&plain)));
     button.querySelector('small').textContent=model?architectural(extent(model.parts,'x'))+' × '+architectural(extent(model.parts,'y')):'Connects sections';
    }
  }
  $('restoreRead').hidden=!different()||wait||!!trace||checkingSource;
  $('jumpBar').hidden=!sourceVisible||mode==='assembled';
  if(sourceVisible){
    const key=JSON.stringify(rows.map(partName));
    if($('jumpBar').dataset.parts!==key){
     $('jumpBar').dataset.parts=key;
     const items=rows.map(({kind},i)=>btn('jump'+i,'<i style="background:'+tone[kind]+'"></i>'+partName(rows[i],i),'','aria-label="Show '+partName(rows[i],i).toLowerCase()+' on drawing"')).join('');
     $('jumpBar').innerHTML='<strong>Find on PDF</strong>'+items;
     rows.forEach((r,i)=>$('jump'+i).onclick=()=>jump(i));
    }
    rows.forEach((r,i)=>$('jump'+i).setAttribute('aria-pressed',String(focusPart===i&&mode==='drawing')));
  }
  const checks=dimensionState(proof,rows),diff=checks.filter(p=>p.different);
  const note=proof?.notes[0];
  $('checkPrint').hidden=!checks.length||wait||scaling()||!!trace;
  $('printSummary').textContent=checks.length?(diff.length?diff.length+' value'+(diff.length===1?' differs':'s differ')+' from the PDF':checks.length+(checks.length===1?' dimension matches':' dimensions match')+' the PDF'):'';
  $('flagPrint').textContent=note?'Garage side totals '+architectural(Math.abs(note.delta))+(note.delta<0?' less':' more')+' than the overall depth.':diff.length?'Compare edited values with the drawing.':'Tap a measurement to see its location.';
  const conflict=exception?.match(/conflicting labels for (.+)\.$/);
  if(conflict){
    $('printSummary').textContent='Conflicting dimensions';
    $('flagPrint').textContent='Check the '+conflict[1]+' labels on the drawing.';
  }
  $('checkPrint').classList.toggle('acf-issue',!!exception&&!checkingSource);
  $('ruler').classList.toggle('acf-has-checks',!!checks.length);
  $('editTip').hidden=!anchor||wait||!proof;
  $('tip').hidden=!!checks.length&&!!anchor;
  $('fieldsName').textContent=checks.length?'Sections':'';
  $('legend').hidden=!m||mode==='bare'||!!sourceVisible;
  $('annotation').hidden=!sourceVisible||mode==='bare';
  $('annotation').textContent=mode==='assembled'?'Tap a section to see it on the PDF.':focusPart<0?'Tap a colored section to inspect it.':
      partName(rows[focusPart],focusPart)+' · '+briefDimension(feet(rows[focusPart]?.w))+' × '+briefDimension(feet(rows[focusPart]?.d))+(rows[focusPart]?.kind==='porch'&&omit?' · Excluded from this fit':'');
  ui.classList.toggle('acf-previewing',mode==='assembled'&&!!preview&&!!current);
  const ready=!!preview&&(none||mode==='assembled');
  if(ready){
    visibleIndices=m.parts.map((p,i)=>preview===m||p.kind!=='porch'?i:-1).filter(n=>n>=0);
    $('shape').innerHTML=reviewDrawing(preview,visibleIndices.indexOf(focusPart),isHazel());
  }
  $('span').textContent=preview?preview.parts.length+' section'+(preview.parts.length===1?'':'s')+(preview!==m?' · No porch':' · Per plan'):'Per plan · Front at bottom';
  $('verify').classList.toggle('acf-has-issue',!!exception);
  $('verify').querySelector('span').textContent=exception;
  if(current&&!busy)$('fileinfo').textContent=isHazel()?(isCrawlFile?'Hazel · Crawl · A-3 · Detail 1':'Hazel · A-3 · Detail 1'):isK()?'A-3 · Elevation K · Left foundation':mode==='assembled'?'Per plan · Front at bottom':'Pinch to zoom · Drag to move';
 }
 function stopLens(){
  lensJob?.cancel();lensJob=null;
 }
 async function enlarge(t,label,button){
  // A small independent render keeps the original dimension legible on an
  // iPad even for a 36-inch drawing. Rotate vertical lettering for reading.
  const page=reference.page;
  if(!page||!valid()||!$('proofBox').open)return;
  stopLens();
  const cv=$('proofLens'),ctx=cv.getContext('2d',{alpha:false});
  $('lensLabel').textContent=label;
  $('lensValue').textContent=architectural(t.ft);
  for(const b of $('proofBox').querySelectorAll('[data-span]'))b.setAttribute('aria-pressed',String(b===button));
  ctx.fillStyle='white';ctx.fillRect(0,0,cv.width,cv.height);
  const tile=document.createElement('canvas');tile.width=cv.width;tile.height=cv.height;
  const k=Math.min(14,cv.height/(Math.max(2,t.h)*2.9),cv.width/(Math.max(2,t.w)*1.6));
  const v=page.getViewport({scale:k,rotation:(page.rotate+reference.rotation)%360});
  const x=t.x*k,y=t.y*k,cx=tile.width/2,cy=tile.height/2;
  const matrix=t.vertical?[0,1,-1,0,cx+y,cy-x]:[1,0,0,1,cx-x,cy-y];
  let task;
  try{
   task=lensJob=page.render({canvasContext:tile.getContext('2d',{alpha:false}),viewport:v,transform:matrix});
   await task.promise;
   if(task===lensJob&&valid()&&$('proofBox').open)ctx.drawImage(tile,0,0);
  }catch(e){if(valid()&&task===lensJob)$('lensLabel').textContent='Check the original PDF';}
  finally{if(lensJob===task)lensJob=null;tile.width=tile.height=1;}
 }
 function comparePrinted(){
  if(!proof||!valid())return;
  const dlg=$('proofBox'),note=proof.notes[0],checks=dimensionState(proof,rows);
  const list=[];
  $('proofNote').hidden=!note;
  if(note){
   $('proofNote').innerHTML='<b>Garage side · '+esc(architectural(Math.abs(note.delta)))+' difference</b><p>'+esc(note.text)+' Verify before layout.</p>'+
    note.items.map((t,i)=>{list.push([t,['Rear wall to garage','Garage depth','Overall depth'][i]]);return '<button type="button" data-span="'+i+'">'+esc(architectural(t.ft))+'</button>';}).join('');
  }
  $('proofRows').innerHTML=checks.map(t=>{
   const index=list.push([t,t.name])-1;
   return '<button type="button" data-span="'+index+'" class="'+(t.different?'acf-diff':'')+'"><span>'+esc(t.name)+'</span><b>'+esc(architectural(t.ft))+'</b><span>'+esc(briefDimension(t.v))+'</span><strong>'+(t.different?'Check':'Match')+'</strong></button>';
  }).join('');
  for(const b of dlg.querySelectorAll('[data-span]'))b.onclick=()=>enlarge(...list[+b.dataset.span],b);
  dlg.showModal();$('proofScroll').scrollTop=0;
  const index=checks.findIndex(t=>t.different);
  (index>=0?$('proofRows').children[index]:dlg.querySelector('[data-span]'))?.click();
 }
 $('comparePrint').onclick=comparePrinted;$('proofClose').onclick=()=>$('proofBox').close();
 $('proofBox').onclose=stopLens;
 $('restoreRead').onclick=reinstate;
 $('noPorch').onclick=()=>pickPorch(true);
 $('withPorch').onclick=()=>pickPorch(false);
 function pickFromDrawing(e){
  const el=e.target.closest('[data-section]');if(!el)return;
  e.preventDefault();jump(visibleIndices[+el.dataset.section]);
 }
 $('shape').onclick=pickFromDrawing;
 $('shape').onkeydown=e=>{if(e.key==='Enter'||e.key===' ')pickFromDrawing(e);};


 $('name').value=model?.name||'';
 function report(text='',warn=true){
  $('report').hidden=!text;$('report').textContent=text;$('report').classList.toggle('acf-note',!warn);
 }
 function sourceLabel(){
  const attached=!!current;
  $('reader').hidden=$('stage').hidden=!attached&&!busy;
  $('source').textContent=current?.name||(busy?'Opening PDF…':'Per plan footprint');
  $('fileinfo').textContent=attached?'Pinch to zoom · Drag to move':busy?'Reading the drawing':'Front of the house faces down';
  $('uploadLabel').textContent=attached?'Replace PDF':onBatch?'Choose PDFs':'Upload PDF';
 }
 function prompt(head='',note='',actions=[]){
  const n=$('prompt');n.hidden=!head;n.replaceChildren();if(!head)return;
  const d=document.createElement('div'),b=document.createElement('b'),s=document.createElement('span');
  b.textContent=head;s.textContent=note;d.append(b,s);n.append(d);
  for(const a of actions)n.append(a);
 }
 function action(text,run){
  const b=document.createElement('button');b.type='button';b.textContent=text;b.className='acf-secondary';b.onclick=run;return b;
 }
 function invalidate(){ $('verified').checked=false;acknowledge=false; }
 function changed(){ui.dispatchEvent(new Event('input',{bubbles:true}));}
 function dirty(){
  modified=true;invalidate();report();refresh();
 }
 function resetRead(){
  area=null;
  editing=manualEntry=false;resetInspection();
  invalidate();mode='drawing';modified=false;trace=anchor=selectedRead=detail=null;detected=[];
  $('calibration').hidden=true;$('calibrate').value='';evidence='';report();prompt();
  rows=draft(null);parts(0);
 }
 function showSample(){
  if(busy||reading||saving||!valid())return;
  if((hasDimensions()||$('name').value.trim())&&!confirm('Replace these dimensions with Pinecrest and the full covered porch?'))return;
  resetRead();askName=false;review=false;
  rows=draft(pinecrest());$('name').value='Pinecrest';
  parts();sourceLabel();refresh();changed();
  report('Pinecrest example · Elevation K with rear porch. Upload the original PDF to read its outline.',false);
 }
 function detach(){
  if(busy||saving)return;
  resetInspection();knownPage=isHazelFile=isCrawlFile=false;editing=manualEntry=hasDimensions();version++;readID++;reading=false;current=null;pageNumber=0;trace=anchor=selectedRead=detail=null;detected=[];
  mode='drawing';prompt();reference.clear();sourceLabel();parts();changed();dirty();
  if(review&&hasDimensions())report('PDF removed. Check the measurements before testing.',false);
  else review=false;
  refresh();
 }
 function selectMode(next){
  if(next==='assembled'&&trace)return;
  const prior=mode;mode=next;
  if(next==='assembled')focusPart=-1;
  refresh();
  if(next==='bare')reference.fit();else if(next==='drawing'&&prior!=='drawing')focusAll();
 }
 function modelBox(m,i,sourceDetail=true){
  if(!m||!anchor||!m.parts[i])return;
  const b=m.parts[0],p=m.parts[i],s=1/anchor.ratio;
  let x=anchor.left+(p.x-b.x)*s,y=anchor.bottom-(p.y-b.y+p.d)*s;
  if(p.kind==='porch'&&detail&&sourceDetail){x+=detail.dx;y+=detail.dy;}
  return [x,y,p.w*s,p.d*s];
 }
 function focusSection(i){
  const m=readModel($('name').value,rows).model;
  const q=modelBox(m,i);if(!q||mode==='assembled')return;
  const [x,y,w,h]=q,pad=Math.max(.23*Math.max(w,h),Math.min(.26*m.parts[0].w/anchor.ratio,.48*Math.max(w,h)));
  reference.focus([x-pad,y-pad,w+2*pad,h+2*pad]);
 }
 function focusAll(){
  const m=readModel($('name').value,rows).model;
  const boxes=m&&anchor?m.parts.map((_,i)=>modelBox(m,i)):selectedRead?[selectedRead.body,selectedRead.garage,selectedRead.partial||selectedRead.porch,...selectedRead.extras].filter(Boolean):[];
  if(!boxes.length)return reference.fit();
  // On plan centers the primary drawing. The porch button locates
  // a separate detail, while Original shows the whole sheet.
  if(detail&&m&&anchor&&boxes.length>1){
    const porch=m.parts.findIndex(p=>p.kind==='porch');if(porch>=0)boxes.splice(porch,1);
  }
  const x=Math.min(...boxes.map(b=>b[0])),y=Math.min(...boxes.map(b=>b[1]));
  const w=Math.max(...boxes.map(b=>b[0]+b[2]))-x,h=Math.max(...boxes.map(b=>b[1]+b[3]))-y;
  reference.focus([x-w*.085,y-h*.038,w*1.17,h*1.076]);
 }
 function displayRead(){
  if(!selectedRead)return;
  const c=selectedRead;
  const controls=[];
  if(detected.length>1){
   const sel=document.createElement('select');sel.setAttribute('aria-label','Detected foundation');sel.dataset.fd='choice';
   for(const [i,r] of detected.entries())sel.add(new Option('Outline '+(i+1)+' of '+detected.length,String(i),false,r===c));
   sel.onchange=()=>{
    if((modified||$('verified').checked)&&!confirm('Replace these dimensions with the selected outline?')){sel.value=String(detected.indexOf(c));return;}
    use(detected[Number(sel.value)]);changed();
   };controls.push(sel);
  }

  const msg=c.partial?'The covered porch is a separate option. Choose whether to include it in this fit.':c.note||'Verify each section before testing.';
  if(c.userSelected){
    prompt('Selected drawing · Check footprint','Check the main walls, garage and projections. Details outside the selection are excluded.',controls);
  }else if(c.stepped){
    const size=c.nominal.map(n=>architectural(n)).join(' × ');
    prompt('Nominal '+size+' · Inset covered porch',c.pairedPatio?'The covered and patio views match at the main walls and garage. Check the rear porch.':'Compare the walls with the PDF. The fit includes projecting slab edges.',controls);
  }else if(c.unmatchedPorch){
    prompt('Porch not included',c.note,controls);
  }else if(isHazel()){
    prompt(isCrawlFile?'A-3 · Crawl space foundation':'A-3 · Full basement foundation',
      'Detail 1 includes the garage and front stoop. Detail '+(isCrawlFile?'4':'5')+' shows the optional rear porch.',controls);
  }else if(isK()){
    prompt('Elevation K · Detail 1',c.partial?'Detail 3 adds the covered porch. The patio on the right belongs to Elevation L.':'Review the left drawing and check the separate rear porch detail.',controls);
  }else if(!reviewReason()){
    prompt('Foundation plan',c.partial?'The covered porch is a separate option.':'Tap a section to see it on the drawing.',controls);
  }else prompt(c.method+(c.mainPanels===1&&c.panelCount>1?' · Main plan identified':' · Check footprint'),msg,controls);
 }
 function applyScale(ppf,proofLabel,width){
  const c=selectedRead;if(!c)return;
  const [L,T,W,D]=c.body;
  rows=projectedRows(width?{...c,knownWidth:width}:c,ppf);
  anchor={left:L,bottom:T+D,ratio:1/ppf};evidence=proofLabel;
  detail=c.partial&&c.porch?{dx:c.partial[0]-c.porch[0],dy:c.partial[1]-c.porch[1]}:null;
  $('calibration').hidden=true;$('calibrate').value=rows[0].w;
  proof=planEvidence(c,ppf);
  if(!restore||restore.selectedRead!==c)remember();
  focusPart=-1;
  mode=readModel($('name').value,rows).model?'assembled':'drawing';
  invalidate();parts(-1);displayRead();refresh();
 }
 function use(c){
  resetInspection();editing=manualEntry=false;askName=!$('name').value.trim();omit=!!c.partial;selectedRead=c;mode='drawing';trace=anchor=detail=null;review=true;modified=false;invalidate();report();
  if(c.ppf)applyScale(c.ppf,c.evidence);
  else{
   rows=draft(null);parts(-1);evidence=c.evidence;
   $('calibration').hidden=false;$('calibrate').value='';displayRead();refresh();
  }
  focusAll();
 }
 function scaleAll(){
  if(!selectedRead||busy||saving||reading)return;
  const w=feet($('calibrate').value);
  if(!(w>=.5&&w<=1000)){report('Enter the known main width in feet or feet and inches.');return;}
  if(modified&&!confirm('Rescale from the detected outline? This will replace your edits to individual sections.'))return;
  trace=null;modified=false;report();applyScale(selectedRead.body[2]/w,'Scale set from main width',w);changed();
 }
 function offerManual(heading,note,allowSelection=false){
  const actions=[action('Read again',()=>{if(canChange())readPage();})];
  if(allowSelection){
   const ticket=readID,page=reference.page;
   const button=action('Read main drawing',()=>{
    if(!valid()||!ui.contains(button)||!current||!page||page!==reference.page||ticket!==readID||reading||!canChange())return;
    area={heading,note,ticket,page};
    mode='drawing';refreshArea();
   });
   button.dataset.fd='readMain';button.className='acf-action';
   actions.unshift(button);
  }
  prompt(heading,note||'Use the foundation sheet from the plan set.',actions);
  refresh();
 }
 function selecting(a){
  return !!a&&area===a&&valid()&&current&&pageNumber&&a.page===reference.page&&a.ticket===readID&&
   !busy&&!reading&&!saving&&!checkingSource;
 }
 function cancelArea(){
  if(!selecting(area))return;
  const {heading,note}=area;
  area=null;offerManual(heading,note,true);
 }
 function refreshArea(error=''){
  const a=area;if(!selecting(a))return;
  const options=[];
  function control(id,label,run,primary=false){
   const b=action(label,()=>{if(selecting(a)&&ui.contains(b))run();});
   b.dataset.fd=id;if(primary)b.className='acf-action';options.push(b);
  }
  if(a.box)control('readSelection','Read selection',()=>{const box=a.box;area=null;readPage(box);},true);
  if(a.start)control('resetArea','Reset',()=>{a.start=a.box=null;refreshArea();});
  control('cancelArea','Cancel selection',cancelArea);
  prompt(a.box?'Check the selected drawing':a.start?'Tap the opposite corner':'Tap the first corner',
   error||(a.box?'Include every exterior wall and dimension string.':'Keep all exterior walls and dimensions inside. Leave alternate views outside.'),options);
  refresh();
 }
 function selectPoint(x,y){
  const a=area;if(!selecting(a)||a.box)return;
  if(!a.start){a.start=[x,y];refreshArea();return;}
  const [u,v]=a.start,w=Math.abs(x-u),h=Math.abs(y-v);
  if(Math.min(w,h)<25){refreshArea('Selection too small. Tap farther from the first corner.');return;}
  a.box=[Math.min(x,u),Math.min(y,v),w,h];refreshArea();
 }
 function markArea(el){
  if(!area?.start)return;
  const {width,height}=$('overlay').viewBox.baseVal;
  const [x,y]=area.start,rad=.011*Math.min(width,height);
  let svg='';
  if(area.box){
   const [l,t,w,h]=area.box;
   svg='<path fill="#122348" opacity=".38" fill-rule="evenodd" d="M0 0H'+width+'V'+height+'H0Z M'+l+' '+t+'h'+w+'v'+h+'h-'+w+'Z"/>'+
    '<rect x="'+l+'" y="'+t+'" width="'+w+'" height="'+h+'" fill="#214baf" fill-opacity=".045" stroke="#244bb3" stroke-width="2.5" vector-effect="non-scaling-stroke"/>';
  }else svg='<circle cx="'+x+'" cy="'+y+'" r="'+rad+'" fill="#214baf" stroke="white" stroke-width="2" vector-effect="non-scaling-stroke"/>';
  el.innerHTML=svg;
 }
 async function readPage(box=null){
  const ticket=++readID,active=()=>ticket===readID&&valid();
  if(!current||!pageNumber||!reference.page)return;
  resetRead();reading=true;review=true;
  prompt(box?'Reading selected drawing…':'Reading foundation…','Looking for walls, dimensions and projections.',[action('Stop',()=>{if(!active())return;readID++;reading=false;resetRead();review=true;offerManual('Reading stopped','Your PDF is still available.',!!box);})]);refresh();
  await new Promise(resolve=>setTimeout(resolve,28));
  if(!active())return;
  try{
   const page=reference.page;
   const scan=await (box?readSelectedPlan:findFootprints)(page,(page.rotate+reference.rotation)%360,box,active);
   if(!active()||!scan)return;
   reading=false;detected=scan.results;
   if(scan.title&&!((isHazelFile||knownPage)&&pageNumber===1)&&(!$('name').value||$('name').value===sourceName))$('name').value=sourceName=scan.title.slice(0,60);
   if(detected.length){use(detected[0]);if(!newSource||box)changed();}
   else{
    offerManual(scan.nonplan?'Choose a foundation sheet':'No clear outline found',
      scan.recess?'Found a rear recess. Check the complete foundation drawing, including its outside dimensions.':scan.nonplan?'This page appears to be a report.':scan.partialsOnly?'Only partial views were detected. Select the full drawing if it is on this page.':box?'Try another area with all the walls and dimension lines.':'I couldn’t connect the exterior walls to a reliable footprint.',!scan.nonplan);
   }
  }catch(e){
   if(!active())return;
   reading=false;offerManual('Couldn’t read this page','Try the foundation sheet or a clearer export.',!!box);
  }
 }
 async function upload(item,initial=false){
  if(!valid()||busy||saving||checkingSource||area||!item?.file)return;
  if(!initial&&hasDimensions()&&!canChange())return;
  const id=++version,prior=current,oldRotation=reference.rotation;
  readID++;reading=false;
  current=null;busy=true;pageNumber=0;trace=null;mode='drawing';prompt();sourceLabel();report();refresh();
  const stamp=initial&&(model?.sourceOutline||model?.reviewedOutline);
  try{
   const result=await reference.load(item.file,item.page||1,[0,90,180,270].includes(stamp?.rotation)?stamp.rotation:0);
   if(id!==version||!valid()||!result)return;
   current={file:item.file,name:item.name||item.file.name||'Foundation.pdf',page:pageNumber||1};
   knownPage=result.sha===PINE_SHA;isCrawlFile=result.sha===HAZEL_CRAWL_SHA;
   isHazelFile=isCrawlFile||result.sha===HAZEL_SHA;askName=editing=manualEntry=false;
   busy=false;sourceLabel();review=true;invalidate();
   if(!pageNumber){resetRead();prompt('Page unavailable','Select another page.');refresh();return;}
   if(initial){
    if(stamp&&Number.isFinite(stamp.left)&&Number.isFinite(stamp.bottom)&&Number.isFinite(stamp.ratio)&&stamp.ratio>0){
     anchor={left:stamp.left,bottom:stamp.bottom,ratio:stamp.ratio};
     if(Number.isFinite(stamp.dx)&&Number.isFinite(stamp.dy))detail={dx:stamp.dx,dy:stamp.dy};
    }
    prompt('Saved foundation','Your saved dimensions are shown below.',[action('Read page',()=>{if(canChange())readPage();})]);
    mode='assembled';checkingSource=!!anchor;remember();parts(-1);refresh();
    // Recover the source callouts without replacing any saved user values.
    if(anchor){
     const ticket=++readID,live=()=>ticket===readID&&version===id&&valid();
     const page=reference.page,stampAnchor=anchor;
     findFootprints(page,(page.rotate+reference.rotation)%360,null,live).then(found=>{
      if(!live()||!found||!stampAnchor||stampAnchor!==anchor||saving)return;
      const c=found.results.find(q=>Math.abs(q.body[0]-stampAnchor.left)<1&&Math.abs(q.body[1]+q.body[3]-stampAnchor.bottom)<1);
      if(!c)return;
      const info=planEvidence(c,1/stampAnchor.ratio);
      if(info&&restore){
       proof=info;restore.proof=info;
       restore.savedCandidate=c;detected=found.results;
      }
     }).catch(()=>{}).finally(()=>{
       if(live()){checkingSource=false;invalidate();refresh();}
     });
    }
    return;
   }
   // File identity supplies an editable title and sheet-specific notes.
   // Every shape is obtained independently from the rendered file.
   if(!$('name').value||$('name').value===sourceName||prior||model||newSource){
    $('name').value=sourceName=knownPage?'Pinecrest':isCrawlFile?'Hazel · Crawl':isHazelFile?'Hazel':'';
   }
   if(!newSource)changed();
   await readPage();
  }catch(e){
   if(id!==version||!valid())return;
   if(prior){
    try{await reference.load(prior.file,prior.page,oldRotation);if(!valid()||id!==version)return;current=prior;}
    catch{if(!valid()||id!==version)return;current=prior;pageNumber=0;}
   }else if(initial)current=item;
   if(current)review=true;
   busy=false;sourceLabel();parts();refresh();if(selectedRead)displayRead();
   if(newSource&&!current){
    $('source').textContent=item.name||item.file.name||'Foundation PDF';
    $('fileinfo').textContent='Skipped files can be reviewed at the end.';
    $('empty').querySelector('b').textContent='This PDF could not open';
    $('empty').querySelector('span').textContent='Tap Skip PDF to continue. You can retry this file at the end.';
    $('enterBox').hidden=true;$('startHelp').hidden=true;
    $('startTitle').textContent='Check this file';
    $('startNote').textContent='Keep the plans you already added. You can select a new copy of this PDF separately.';
   }
   report((e.message||'Unable to open that PDF.')+(prior?' Previous dimensions retained.':''));
  }
 }
 function startTrace(i){
  if(!pageNumber||busy||reading||saving)return;
  if(!i&&!(feet(rows[0].w)>=.01&&feet(rows[0].w)<=1000)){
   report('Enter the printed main floor width first.');$('parts').querySelector('input').focus();return;
  }
  if(i&&!anchor){report('Trace the main floor first to set the scale.');return;}
  if(i&&detail&&rows[i].kind==='porch'&&!confirm('Trace a porch attached to the main drawing? For the separate porch detail, edit its dimensions and offset instead.'))return;
  trace={i};mode='drawing';invalidate();report();refresh();
  $('view').scrollIntoView({block:'nearest'});
 }
 function point([x,y]){
  if(busy||reading||saving)return;
  if(area){selectPoint(x,y);return;}
  if(!trace){
   if(!anchor||mode!=='drawing')return;
   const m=readModel($('name').value,rows).model;
   if(!m)return;
   for(let i=rows.length-1;i>=0;i--){
    const [l,t,w,h]=modelBox(m,i);
    if(x<l||x>l+w||y<t||y>t+h)continue;
    focusPart=i;for(let j=0;j<rows.length;j++)$('part'+j).open=editing&&j===i;
    refresh();
    if(innerWidth<990)$('part'+i).scrollIntoView({block:'nearest'});
    return;
   }
   return;
  }
  if(!trace.start){trace.start=[x,y];refresh();return;}
  const [a,b]=trace.start;
  const left=Math.min(x,a),bottom=Math.max(y,b),width=Math.abs(x-a),height=Math.abs(y-b),i=trace.i;
  if(Math.min(width,height)<1){trace.start=null;refresh();report('Tap two opposite corners farther apart.');return;}
  const bodyWidth=feet(rows[0].w);
  if(i===0){
   if(!(bodyWidth>0)){report('Enter the main floor width.');return;}
   anchor={left,bottom,ratio:bodyWidth/width};detail=selectedRead=proof=null;
   offerManual('Manually traced main floor','Confirm every section and offset before testing.');
  }
  const ft=n=>Math.round(n*anchor.ratio*96)/96;
  const r=rows[i];
  if(i===0)r.d=fixed(ft(height));
  else{
   const near=ft(anchor.bottom-bottom),offset=ft(left-anchor.left);
   r.w=fixed(ft(width));r.d=fixed(ft(height));r.x=fixed(offset);
   if(r.kind==='porch')detail=null;
   r.y=fixed(r.kind==='garage'?-near:r.kind==='porch'?near-feet(rows[0].d):near);
  }
  trace=null;parts(i);changed();dirty();
  report('Trace estimate. Check dimensions and offsets against the plan.',false);
 }
 function overlay(m){
  const el=$('overlay');el.replaceChildren();
  if(!current||mode==='assembled')return;
  if(area){markArea(el);return;}
  let svg='';
  function rect(kind,b){
   if(!b||!b.every(Number.isFinite))return;
   const [x,y,w,h]=b;
   const color=kind==='body'?'#385599':tone[kind];
   const off=kind==='porch'&&omit&&m&&!!withoutPorch(m);
   svg+='<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+tone[kind]+'" fill-opacity="'+(off?.04:.23)+'" vector-effect="non-scaling-stroke" stroke="'+color+'" stroke-width="2.1" '+(off?'stroke-dasharray="6 4"':'')+'/>';
  }
  if(mode==='drawing'){
   if(anchor&&m)m.parts.forEach((p,i)=>rect(p.kind,modelBox(m,i)));
   else if(selectedRead&&!anchor){
    const c=selectedRead;
    rect('body',c.body);rect('garage',c.garage);rect('porch',c.partial||c.porch);
    for(const b of c.extras)rect('extra',b);
   }
  }
  if(trace?.start){
   const [x,y]=trace.start;
   svg+='<circle cx="'+x+'" cy="'+y+'" r="0.1" fill="#087465" stroke="#087465" stroke-width="10" vector-effect="non-scaling-stroke"/>';
  }
  el.innerHTML=svg;
 }
 function scaling(){return !!selectedRead&&!$('calibration').hidden;}
 // Re-evaluate for both buttons and for submission. A saved source anchor
 // only locates the original sheet. It never grants automatic acceptance.
 function reviewReason(){
   if(!review)return '';
   if(!current||!pageNumber)return 'I checked the foundation dimensions and offsets.';
   return outlineException(selectedRead||restore?.savedCandidate,detected.length,proof,rows,anchor,detail);
 }
 function canTest(m,error,exception){
   return !!m&&!error&&!checkingSource&&!busy&&!reading&&!saving&&!trace&&!scaling()&&
    (!exception||$('verified').checked);
 }
 function refresh(){
  if(!valid())return;
  const {model:m,error}=readModel($('name').value,rows);
  const none=!busy&&!current,wait=busy||reading||saving,exception=reviewReason();
  if(!m&&mode==='assembled')mode='drawing';
  if(focusPart>=rows.length)focusPart=-1;
  $('empty').hidden=!none||!!m;
  $('sample').hidden=!!(model||rows.length>1||rows[0].w||rows[0].d);
  $('shape').hidden=!m||!none&&mode!=='assembled';
  $('stage').hidden=mode==='assembled'||none;
  $('tools').hidden=!current||!pageNumber||busy;
  $('reader').hidden=!current||busy;
  $('legend').hidden=!m||mode==='bare';
  $('thumbnail').hidden=none||!m;
  const preview=(omit&&m&&m.parts.some(p=>p.kind==='porch')?withoutPorch(m):null)||m;
  $('shape').innerHTML='';
  $('thumbnail').innerHTML=none?'':diagram(preview,true);
  $('overall').textContent=preview?size(extent(preview.parts,'x'),extent(preview.parts,'y')):selectedRead?'Set main width':'Add dimensions';
  $('imperial').textContent=preview?callout(extent(preview.parts,'x'),extent(preview.parts,'y')):'';
  $('span').textContent=m?m.parts.length+' section'+(m.parts.length===1?'':'s')+' · Front at bottom':'Per plan · Front at bottom';
  $('legend').innerHTML=[...new Set(rows.map(r=>r.kind))].map(k=>'<span><i style="background:'+tone[k]+'"></i>'+title[k]+'</span>').join('');
  $('trace').hidden=!trace;
  $('guide').textContent=trace?'Tap '+(trace.start?'the opposite corner':'one corner')+' of '+('the '+title[rows[trace.i].kind].toLowerCase()+'. Front must face down.'):'';
  $('stage').classList.toggle('acf-tracing',!!trace||!!area);overlay(m);
  $('ruler').hidden=!selectedRead||wait;
  $('basis').textContent=evidence;
  $('setscale').hidden=!anchor;
  $('setscale').textContent=$('calibration').hidden?'Set scale':'Close';
  $('tip').textContent=selectedRead?(anchor?'Tap a section to adjust its dimensions or position.':'Use the printed width to measure every highlighted section.'):'Enter decimal feet or feet and inches, such as 14.25 or 14′3″.';
  const needWidth=selectedRead&&!anchor;
  $('parts').hidden=$('more').hidden=!!needWidth||reading;
  $('focus').hidden=!anchor&&!selectedRead;
  $('verify').hidden=!exception||wait||checkingSource||!m||!!trace||scaling();
  $('verified').disabled=$('verify').hidden||!!error;
  $('verify').classList.toggle('acf-confirmed',$('verified').checked);
  $('check').hidden=review;
  $('annotation').hidden=!current||!m||!anchor||mode!=='drawing'||!!trace;
  $('annotation').textContent=detail?'Tap a colored area to edit it. Footprint shows the porch attached.':'Tap a colored area or its section name to edit.';
  for(const q of ['drawing','bare','assembled']){
   $(q).setAttribute('aria-pressed',String(mode===q));$(q).disabled=!!trace||wait||q==='assembled'&&!m;
  }
  for(const q of ['focus','fit','plus','minus'])$(q).hidden=mode==='assembled'||q==='focus'&&!anchor&&!selectedRead;
  for(const [i,r] of rows.entries()){
   const elem=$('sum'+i);
   if(elem)elem.textContent=feet(r.w)>0&&feet(r.d)>0?size(feet(r.w),feet(r.d)):'Set dimensions';
   const sub=$('units'+i);
   if(sub)sub.textContent=(feet(r.w)>0&&feet(r.d)>0)?architectural(feet(r.w))+' × '+architectural(feet(r.d)):'';
   const hint=$('hint'+i);if(hint)hint.textContent=partCaption(r,rows,preview!==m);
  }
  if(acknowledge||error&&m&&(m.name||review)&&error!=='Enter a house name.')report(error);
  if(review&&!m&&!wait&&anchor&&error&&!trace)report(error);
  for(const key of ['upload','remove','save','done','choose','sample','spin'])$(key).disabled=wait;
  $('page').disabled=wait||checkingSource;
  if(checkingSource)$('upload').disabled=true;
  $('save').disabled=$('done').disabled=!canTest(m,error,exception);
  $('cancel').disabled=saving;
  syncInspection(m,preview,wait,none,exception);
  reviewPanel(m,preview,wait,none,error,exception);
  if(area){
   for(const key of ['upload','remove','spin','page','drawing','bare','assembled'])$(key).disabled=true;
   $('enterBox').hidden=true;
   $('startTitle').textContent='Select one complete drawing';
   $('startNote').textContent='Tap two opposite corners around the main foundation, including its dimensions. Pinch to zoom or drag to move the page.';
  }
  if(proof&&anchor&&evidence.startsWith('Matched'))$('basis').textContent=Math.abs(1/anchor.ratio-18)<.001?'Drawing scale · ¼″ = 1′':'Scale from printed dimensions';
 }


 // The right rail presents source results. The editor is opt-in and
 // reuses the same draft, so changing mode never reparses a user's edit.
 function reviewPanel(m,preview,wait,none,error,exception){
   const scaleNeeded=!!selectedRead&&!anchor&&scaling();
   const ready=!!m&&!manualEntry;
   const blank=!m&&!manualEntry&&!editing&&!scaleNeeded;
   const pending=busy||reading;
   const fields=ui.querySelector('.acf-fields');
   const edit=(editing||manualEntry)&&!pending;
   fields.classList.toggle('acf-readonly',!edit);
   $('startPanel').hidden=!blank&&!pending;
   $('startHelp').hidden=!!current||pending;
   fields.dataset.stage=blank||pending?'start':edit?'edit':'read';
   $('startKicker').textContent=pending?'READING PDF':current?'SHEET REVIEW':'PLAN READER';
   $('startTitle').textContent=pending?'Reading the foundation…':current?'Footprint needs review':'Review your foundation';
   $('startNote').textContent=pending?'Checking dimensions and matching the drawing details.':current?
      'Choose the complete drawing with its outside dimensions. Keep partial details out of the selection.':
      'Start with your PDF. You can check each measurement before you test the fit.';
   $('enterBox').hidden=pending||saving;
   $('enterBox').textContent=current?'Use manual entry':'Enter dimensions manually';
   $('reviewHead').hidden=pending||manualEntry||(!ready&&!edit);
   $('reviewName').textContent=m?.name||$('name').value.trim()||'Foundation';
   const direct=!!(current&&ready&&!exception&&!$('save').disabled);
   $('reviewLabel').textContent=editing?'EDIT FOUNDATION':checkingSource?'CHECKING SOURCE':direct?'READY TO TEST':current?'PLAN REVIEW':'FOOTPRINT';
   const drawnType=selectedRead?.foundationType||restore?.savedCandidate?.foundationType;
   if(drawnType&&!editing)$('reviewLabel').textContent+=' · '+drawnType.toUpperCase();
   $('reviewLabel').classList.toggle('acf-ready',direct&&!editing);
   $('adjust').textContent=editing?'Done':'Adjust dimensions';
   $('adjust').setAttribute('aria-expanded',String(editing));
   $('adjust').disabled=wait||!!trace||checkingSource||!!(editing&&(!m||error||scaling()));
   $('name').closest('label').hidden=pending||(!edit&&(!m?!current:!askName&&!!m.name));
   $('overall').closest('.acf-tally').hidden=pending||(!m&&!scaleNeeded);
   $('parts').hidden=!edit||scaleNeeded;
   $('more').closest('.acf-more').hidden=!edit||scaleNeeded;
   $('tip').hidden=!edit||wait||scaleNeeded;
   $('editTip').hidden=!edit||!m||wait;
   $('check').hidden=review||!edit;
   $('done').closest('.acf-bottom').hidden=pending||blank||scaleNeeded;
   $('setscale').hidden=!anchor||!edit;
   $('ruler').hidden=pending||!selectedRead||(!scaleNeeded&&!edit&&!!proof);
   $('picked').hidden=!m||edit||pending;
   $('limits').hidden=!m||!current||pending;
   if(!$('limits').hidden){
    const pickedPlan=selectedRead||restore?.savedCandidate;
    $('limits').textContent=pickedPlan?.stepped?
      'Both options keep the rear wing and front entry. “Without porch” removes only the rear porch.':
      'Fit uses the foundation walls'+(preview?.parts.some(p=>p.kind==='porch')?' and porch outline.':'.')+
      (isHazel()?' The stoop slab extends 1½″ farther forward.'+
       (preview?.parts.some(p=>p.kind==='porch')?' Rear pier overhangs are excluded.':''):'');
   }
   if(!$('picked').hidden){
    const canInspect=!!(anchor&&current&&pageNumber);
    const html=rows.map((r,i)=>{
     const dim=briefDimension(feet(r.w))+' × '+briefDimension(feet(r.d));
     const off=r.kind==='porch'&&preview!==m;
     let sub=partCaption(r,rows,off);
     if(r.kind==='extra'&&feet(r.y)<0)sub=architectural(-feet(r.y))+' forward';
     if(off)sub='Optional · Off';
     const name=partName(r,i);
     return '<button type="button" data-row="'+i+'" aria-label="'+(canInspect?'Show ':'Edit ')+esc(name)+'" class="'+(off?'acf-off':'')+'"><i style="background:'+tone[r.kind]+'"></i><span><b>'+esc(name)+'</b>'+(sub?'<small>'+esc(sub)+'</small>':'')+'</span><strong>'+esc(dim)+'</strong></button>';
    }).join('');
    if($('picked').dataset.source!==html){
     $('picked').dataset.source=html;
     $('picked').innerHTML=html;
     for(const button of $('picked').querySelectorAll('button'))button.onclick=()=>{
       const i=Number(button.dataset.row);
       if(!canInspect){editing=true;refresh();}
       jump(i,!canInspect);
     };
    }
   }
 }
 $('adjust').onclick=()=>{
   if(saving||busy||reading||checkingSource||trace)return;
   editing=!editing;
   if(editing){
     if(focusPart>=0)for(const [i,d] of Array.from($('parts').querySelectorAll('details')).entries())d.open=i===focusPart;
     refresh();
   }
   else{for(const d of $('parts').querySelectorAll('details'))d.open=false;mode='assembled';focusPart=-1;refresh();}
 };
 $('enterBox').onclick=()=>{
   if(busy||reading||saving)return;
   manualEntry=editing=true;report();parts(0);
   if(current)prompt('Manual entry','Enter the dimensions you want to test.',[action('Read again',()=>{if(canChange())readPage();})]);
   refresh();$('name').focus();
 };

 function add(kind){
  if(rows.length>=12)return;
  trace=null;
  const r={kind,w:'',d:'',x:'0',y:'0'};
  if(kind==='garage')r.door='';
  if(kind==='extra'&&feet(rows[0].d)>0)r.y=rows[0].d;
  rows.push(r);
  const i=rows.length-1;parts(i);changed();dirty();
  $('part'+i).scrollIntoView({block:'nearest'});
 }
 function parts(open){
  const selected=Array.from($('parts').querySelectorAll('details')).findIndex(n=>n.open);
  $('parts').replaceChildren();
  const id=open??(selected<0?(selectedRead?-1:0):Math.min(rows.length-1,selected));
  for(const [i,row] of rows.entries()){
   const kind=row.kind,label=partName(row,i);
   const details=document.createElement('details');
   details.dataset.fd='part'+i;details.open=i===id;
   const field=(key,text,other='')=>'<label>'+text+'<input type="text" inputmode="text" data-num="'+key+'" aria-label="'+label+' '+text+'" value="'+esc(row[key])+'" maxlength="26" autocomplete="off" placeholder="'+other+'"></label>';
   const loc=kind==='garage'?'Front projection':kind==='porch'?'Offset from rear':'Set back from front';
   const note={body:'Measure the main rectangle. Add projecting sections below.',garage:'Measure the full garage. Front projection is how far it extends toward the street.',porch:'Zero rear offset places the porch against the rear wall.',extra:'Positive setback moves toward the rear. Use a minus sign for a front projection.'}[kind];
   const offset=kind==='body'?'':' Set the left edge relative to the main floor’s left wall.';
   details.innerHTML='<summary><i style="background:'+tone[kind]+'"></i><strong>'+label+'<small data-fd="hint'+i+'"></small></strong><span><span data-fd="sum'+i+'"></span><small class="acf-imperial" data-fd="units'+i+'"></small></span></summary><div class="acf-group">'+
    field('w','Width (ft)')+field('d','Depth (ft)')+(i?field('x','Left offset (ft)')+field('y',loc+' (ft)'):'')+
    (kind==='garage'?field('door','Door width (ft)','Optional'):'')+'</div><div class="acf-tip">'+note+offset+'</div><div class="acf-actions">'+
    (current&&pageNumber&&(!i||anchor)?btn('trace'+i,'Trace '+label.toLowerCase(),'acf-secondary'):'')+
    (i?btn('drop'+i,'Remove','acf-link','aria-label="Remove '+label+'"'):'')+'</div>';
   $('parts').append(details);
   for(const input of details.querySelectorAll('input')){
    const key=input.dataset.num;
    input.oninput=()=>{
     row[key]=input.value;trace=null;
     dirty();
    };
   }
   if($('drop'+i))$('drop'+i).onclick=()=>{trace=null;if(kind==='porch')detail=null;rows.splice(i,1);parts(0);changed();dirty();};
   if(i&&row.kind!=='body'){
    const available=['garage','porch','extra'].filter(k=>k==='extra'||k===kind||!rows.some(q=>q.kind===k));
    if(available.length>1){
     const lab=document.createElement('label');lab.className='acf-category';lab.textContent='Section type';
     const choices=document.createElement('select');choices.setAttribute('aria-label',label+' type');
     for(const k of available)choices.add(new Option(title[k],k,false,k===kind));
     choices.onchange=()=>{
      const depth=feet(rows[0].d),offset=feet(row.y);
      if(!Number.isFinite(depth)||!Number.isFinite(offset)){report('Enter the main depth and section offset first.');choices.value=kind;return;}
      const near=kind==='garage'?-offset:kind==='porch'?depth+offset:offset;
      if(kind==='porch')detail=null;
      row.kind=choices.value;row.y=fixed(row.kind==='garage'?-near:row.kind==='porch'?near-depth:near);
      if(row.kind==='garage')row.door??='';
      trace=null;parts(i);changed();dirty();
     };
     lab.append(choices);details.insertBefore(lab,details.querySelector('.acf-group'));
    }
   }
   if($('trace'+i))$('trace'+i).onclick=()=>startTrace(i);
   details.querySelector('summary').onclick=()=>{
    if(!details.open&&anchor&&!trace){
     mode='drawing';focusPart=i;refresh();focusSection(i);
    }
    for(const d of $('parts').querySelectorAll('details'))if(d!==details)d.open=false;
   };
  }
  $('more').replaceChildren();
  for(const k of ['garage','porch','extra']){
   if(rows.length>=12||k!=='extra'&&rows.some(r=>r.kind===k))continue;
   const b=document.createElement('button');
   b.type='button';b.textContent='+ '+title[k];b.onclick=()=>add(k);
   $('more').append(b);
  }
 }

 async function save(){
  if(checkingSource||saving||busy||reading||!valid())return;
  const {model:result,error}=readModel($('name').value,rows);
  const exception=reviewReason();
  if(!canTest(result,error,exception)){
   acknowledge=true;report(error||'Finish and confirm the outline before testing.');
   $('report').scrollIntoView({block:'nearest'});return;
  }
  if(current&&pageNumber===1){
   if(isHazelFile)result.foundationType=isCrawlFile?'Crawl':'Basement';
   else if(knownPage)result.foundationType='Slab';
  }
  if(current&&review){
   if(selectedRead?.foundationType)result.foundationType=selectedRead.foundationType;
   const registration={rotation:reference.rotation,version:1};
   if(anchor)Object.assign(registration,anchor);
   if(detail&&result.parts.some(r=>r.kind==='porch'))Object.assign(registration,detail);
   // Keep machine matches separate from actual human review.
   if(exception)result.reviewedOutline=registration;
   else result.sourceOutline=registration;
  }
  saving=true;refresh();report('Saving foundation…',false);
  ui.inert=true;
  try{
   const usePlain=!!(omit&&result.parts.some(p=>p.kind==='porch')&&withoutPorch(result));
   await onSave(result,current?{file:current.file,name:current.name,page:current.page}:null,{omitPorch:usePlain});
  }catch(e){
   if(valid()){saving=false;ui.inert=false;refresh();report(e?.message||'Unable to save the foundation.');$('report').scrollIntoView({block:'nearest'});}
  }
 }
 $('choose').onclick=$('upload').onclick=()=>$('file').click();
 $('file').multiple=!!onBatch;
 if(onBatch){
  $('file').setAttribute('aria-label','Choose one or more foundation PDFs');
  $('choose').textContent='Choose foundation PDFs';
  $('empty').querySelector('b').textContent='Add foundation plans';
  $('empty').querySelector('span').textContent='Select one or more PDFs. Review each house name and outline before saving it to this project.';
 }
 $('file').onchange=()=>{
  const files=Array.from($('file').files||[]);$('file').value='';
  if(onBatch&&files.length>1)return onBatch(files);
  const file=files[0];if(file)upload({file,name:file.name,page:1});
 };
 $('remove').onclick=detach;
 $('stop').onclick=()=>{trace=null;mode='drawing';refresh();};
 $('sample').onclick=showSample;
 $('name').oninput=dirty;$('save').onclick=$('done').onclick=save;
 $('cancel').onclick=()=>{if(area)cancelArea();else if(!saving)onCancel();};
 ui.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&area){e.preventDefault();e.stopPropagation();cancelArea();}
 });
 $('setscale').onclick=()=>{
  const opening=$('calibration').hidden;
  $('calibration').hidden=!opening;
  $('calibrate').value=rows[0].w;
  invalidate();report();refresh();
  if(opening){$('calibrate').focus();$('calibrate').select();}
 };
 $('rescale').onclick=scaleAll;
 $('calibrate').oninput=()=>{invalidate();refresh();};
 $('calibrate').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();scaleAll();}};
 $('verified').onchange=refresh;
 $('focus').onclick=()=>{focusPart=-1;refresh();focusAll();};$('spin').onclick=()=>reference.rotate();
 for(const k of ['drawing','bare','assembled'])$(k).onclick=()=>selectMode(k);
 parts(0);sourceLabel();refresh();
 if(source?.file)upload(source,true);else if(newSource?.file)upload(newSource);
 return ()=>{stopLens();closed=true;version++;readID++;reference.close();current=source=selectedRead=null;detected=[];ui.remove();};
}
