// Foundation reference PDFs have their own viewer. They never enter the community sheet set.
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
function viewer(root,onTap,onMove){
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
  const viewport=page.getViewport({scale:density});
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
  if(!p?.tap||canvas.hidden)return;
  const b=paper.getBoundingClientRect(),x=(e.clientX-b.left)*bw/b.width,y=(e.clientY-b.top)*bh/b.height;
  if(x>=0&&x<=bw&&y>=0&&y<=bh)onTap([x,y]);
 };
 stage.onpointercancel=stage.onlostpointercapture=e=>pointers.delete(e.pointerId);
 stage.addEventListener('wheel',e=>{
  if(!page)return;e.preventDefault();
  const b=stage.getBoundingClientRect();turn(Math.exp(-e.deltaY*.002),e.clientX-b.left-b.width/2,e.clientY-b.top-b.height/2);
 },{passive:false});
 function stop(){
  clearTimeout(frame);paintId++;job?.cancel();job=null;
  if(loading)loading.destroy().catch(()=>{});
  loading=doc=page=null;canvas.width=canvas.height=1;canvas.hidden=true;
 }
 async function go(num){
  const id=++rev;if(!doc)return;
  picker.disabled=true;status('Opening page…');canvas.hidden=true;paintId++;job?.cancel();
  try{
   const next=await doc.getPage(num);
   if(id!==rev||closed)return;
   if(page!==next)page?.cleanup();page=next;
   const v=page.getViewport({scale:1});bw=v.width;bh=v.height;
   paper.style.width=bw+'px';paper.style.height=bh+'px';$('overlay').setAttribute('viewBox','0 0 '+bw+' '+bh);
   picker.value=String(num);onMove(num);fit();picker.disabled=false;
  }catch(e){
   if(id===rev){picker.disabled=false;status('Page unavailable. Select another page.');onMove(0);}
  }
 }
 picker.onchange=()=>go(Number(picker.value));
 return {
  async load(file,initial=1){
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
    picker.append(list);await go(limit(initial,1,doc.numPages));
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
function attached(parts){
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
const uploadIcon='<svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 16V4M6.5 9.5 12 4l5.5 5.5M4 15v4h16v-4"/></svg>';
const btn=(id,text,cls='',attrs='')=>'<button type="button" data-fd="'+id+'" class="'+cls+'" '+attrs+'>'+text+'</button>';
function template(){
 return `<div class="acf-foundation">
  <div class="acf-head"><div><div class="acf-kicker">CUSTOM LOT FIT</div><h2>Foundation plan</h2></div>
   <div class="acf-actions">${btn('cancel','Cancel')}${btn('save','Test on lot','acf-action')}</div></div>
  <div class="acf-columns">
   <div class="acf-panel acf-plan">
    <div class="acf-plan-head"><div class="acf-file"><b data-fd="source">Per plan footprint</b><span data-fd="fileinfo">Front of the house faces down</span></div>
     ${btn('upload',uploadIcon+'<span data-fd="uploadLabel">Upload PDF</span>','acf-secondary')}
     <input type="file" data-fd="file" accept=".pdf,application/pdf" aria-label="Upload foundation PDF" hidden></div>
    <div data-fd="prompt" class="acf-prompt" hidden></div>
    <div data-fd="view" class="acf-view">
     <div data-fd="empty" class="acf-empty"><svg width="66" height="66" viewBox="0 0 60 60" fill="none" aria-hidden="true"><rect x="1" y="1" width="58" height="58" rx="15" fill="#e1e9f8" stroke="#c7d5ee"/><path d="M15 19H20V13H31V19H45V47H30V42H15ZM30 42V33H45M20 19H31" stroke="#425b9e" stroke-width="2" stroke-linejoin="round"/><path d="M20 13H31V19H20z" fill="#208376"/></svg>
      <b>Start with a foundation</b><span>Upload a PDF to trace the plan, or enter the dimensions shown on your drawing.</span>
      ${btn('choose','Choose foundation PDF','acf-action')}${btn('sample','Use Pinecrest · A-3','acf-link')}</div>
     <div data-fd="shape" class="acf-shape" hidden></div>
     <div data-fd="stage" class="acf-stage" hidden><div data-fd="paper" class="acf-paper">
      <canvas data-fd="canvas" hidden></canvas><svg data-fd="overlay" aria-hidden="true"></svg></div><div data-fd="notice" role="status" hidden></div></div>
    </div>
    <div data-fd="reader" class="acf-reader" hidden>
     <div class="acf-actions"><select aria-label="Foundation page" data-fd="page"></select>
      ${btn('minus','−','','aria-label="Zoom out"')}${btn('fit','Fit page')}${btn('plus','+','','aria-label="Zoom in"')}${btn('remove','Remove PDF','acf-link')}</div>
     <div data-fd="trace" class="acf-trace" hidden><div data-fd="guide"></div>${btn('stop','Stop tracing','acf-link')}</div>
    </div>
    <div data-fd="legend" class="acf-legend" hidden></div>
   </div>
   <div class="acf-panel acf-fields">
    <label class="acf-model-name">House name<input data-fd="name" maxlength="60" placeholder="House name" autocomplete="off"></label>
    <div class="acf-tally"><div data-fd="thumbnail" class="acf-thumb" hidden></div>
     <div><span>Overall footprint</span><b data-fd="overall">Add dimensions</b><small data-fd="span">Per plan · front at bottom</small></div></div>
    <div data-fd="report" class="acf-report" role="status" hidden></div>
    <div class="acf-tip">Use decimal feet or feet and inches, such as 14.25 or 14′3″. Enter the plan as drawn.</div>
    <div data-fd="parts"></div>
    <div data-fd="more" class="acf-actions"></div>
    <div data-fd="check" class="acf-tip">Confirm wall and slab dimensions against the drawing before testing.</div>
    <div class="acf-actions acf-bottom">${btn('done','Test on lot','acf-action')}</div>
   </div>
  </div></div>`;
}
export function openFoundation(root,{model=null,source=null,onSave,onCancel}){
 root.innerHTML=template();
 const ui=root.firstElementChild,$=at(ui);
 let rows=draft(model),current=null,pageNumber=0,trace=null,anchor=null,busy=false,saving=false,closed=false,version=0,acknowledge=false;
 const valid=()=>!closed&&root.contains(ui);
 const reference=viewer(ui,point,number=>{
  pageNumber=number;anchor=trace=null;
  if(current&&number)current.page=number;
  if(!busy)parts();
  refresh();
 });
 $('name').value=model?.name||'';
 function report(text='',warn=true){
  $('report').hidden=!text;$('report').textContent=text;$('report').classList.toggle('acf-note',!warn);
 }
 function sourceLabel(){
  const attached=!!current;
  $('stage').hidden=$('reader').hidden=!attached&&!busy;
  $('source').textContent=current?.name||(busy?'Opening PDF…':'Per plan footprint');
  $('fileinfo').textContent=attached?'Pinch to zoom · Drag to move':busy?'Reading the drawing':'Front of the house faces down';
  $('uploadLabel').textContent=attached?'Replace PDF':'Upload PDF';
 }
 function showSample(){
  if(busy||saving||!valid())return;
  if((rows.some(r=>r.w||r.d)||$('name').value.trim())&&!confirm('Replace these dimensions with Pinecrest, Elevation K and the full covered porch?'))return;
  const plan=pinecrest();rows=draft(plan);
  $('name').value=plan.name;
  trace=anchor=null;
  $('prompt').hidden=true;$('prompt').replaceChildren();
  acknowledge=false;parts();sourceLabel();refresh();
  report('Pinecrest · A-3, Elevation K. Garage right with the full covered porch. Review dimensions before testing.',false);
 }
 function changed(){ui.dispatchEvent(new Event('input',{bubbles:true}));}
 function dirty(){
  acknowledge=false;report();refresh();
 }
 function detach(){
  if(busy||saving)return;
  version++;current=null;pageNumber=0;anchor=trace=null;
  $('prompt').hidden=true;$('prompt').replaceChildren();
  reference.clear();sourceLabel();parts();changed();dirty();
 }
 async function upload(item,initial=false){
  if(!valid()||busy||saving||!item?.file)return;
  const id=++version,prior=current;
  current=null;busy=true;pageNumber=0;anchor=trace=null;
  $('prompt').hidden=true;$('prompt').replaceChildren();
  sourceLabel();report();refresh();
  let failure='';
  try{
   const result=await reference.load(item.file,item.page||1);
   if(id!==version||!valid()||!result)return;
   current={file:item.file,name:item.name||item.file.name||'Foundation.pdf',page:pageNumber||1};
   if(!initial){
    if(result.sha===PINE_SHA){
     $('prompt').innerHTML='<div><b>Pinecrest A-3 recognized</b><span>Elevation K · Garage right · Covered porch</span></div>'+btn('apply','Use Pinecrest','acf-secondary');
     $('prompt').hidden=false;$('apply').onclick=showSample;
    }else{
     $('prompt').textContent='Enter the printed dimensions, or start with the main floor width and trace two corners. Confirm all measurements.';
     $('prompt').hidden=false;
    }
   }
  }catch(e){
   if(id!==version||!valid())return;
   failure=e.message||'Could not open this PDF.';
   if(prior){
    busy=false;await upload(prior,true);
    if(valid())report(failure+' Previous drawing restored.');
    return;
   }
   if(initial){current=item;failure='Source preview unavailable. Keep these dimensions, replace or remove the PDF.';}
  }finally{
   if(id===version&&valid()){
    busy=false;sourceLabel();parts();refresh();
    if(failure)report(failure);
   }
  }
 }
 function startTrace(i){
  if(!pageNumber||busy||saving)return;
  if(!i&&!(feet(rows[0].w)>=.01&&feet(rows[0].w)<=1000)){
   report('Enter the printed main floor width to set the scale.');$('parts').querySelector('input').focus();return;
  }
  if(i&&!anchor){report('Trace the main floor first to set the scale.');return;}
  trace={i};report();refresh();
  $('view').scrollIntoView({block:'nearest'});
 }
 function point([x,y]){
  if(!trace||busy||saving)return;
  if(!trace.start){trace.start=[x,y];refresh();return;}
  const [a,b]=trace.start;
  const left=Math.min(x,a),bottom=Math.max(y,b),width=Math.abs(x-a),height=Math.abs(y-b),i=trace.i;
  if(Math.min(width,height)<1){trace.start=null;refresh();report('Tap two opposite corners of a rectangle.');return;}
  const bodyWidth=feet(rows[0].w);
  if(i===0){
   if(!(bodyWidth>0)){report('Enter the main floor width.');return;}
   anchor={left,bottom,ratio:bodyWidth/width};
  }
  const ft=n=>Math.round(n*anchor.ratio*96)/96;
  const r=rows[i];
  if(i===0)r.d=fixed(ft(height));
  else{
   const near=ft(anchor.bottom-bottom),offset=ft(left-anchor.left);
   r.w=fixed(ft(width));r.d=fixed(ft(height));
   r.x=fixed(offset);
   r.y=fixed(r.kind==='garage'?-near:r.kind==='porch'?near-feet(rows[0].d):near);
  }
  trace=null;acknowledge=false;parts(i);changed();refresh();
  if(!$('report').textContent||$('report').classList.contains('acf-note'))report('Trace estimate. Check the printed dimensions and correct any offsets before testing.',false);
 }
 function overlay(m){
  const el=$('overlay');el.replaceChildren();
  if(!current)return;
  let svg='';
  if(anchor&&m){
   const b=m.parts[0],ratio=anchor.ratio;
   for(const p of m.parts){
    svg+='<rect x="'+(anchor.left+(p.x-b.x)/ratio)+'" y="'+(anchor.bottom-(p.y-b.y+p.d)/ratio)+'" width="'+(p.w/ratio)+'" height="'+(p.d/ratio)+'" fill="'+tone[p.kind]+'" fill-opacity=".25" vector-effect="non-scaling-stroke" stroke="'+(p.kind==='body'?'#385599':tone[p.kind])+'" stroke-width="1.5"/>';
   }
  }
  if(trace?.start){
   const [x,y]=trace.start;
   svg+='<circle cx="'+x+'" cy="'+y+'" r="0.1" fill="#087465" stroke="#087465" stroke-width="9" vector-effect="non-scaling-stroke"/>';
  }
  el.innerHTML=svg;
 }
 function refresh(){
  if(!valid())return;
  const {model:m,error}=readModel($('name').value,rows);
  const noDrawing=!busy&&!current;
  $('empty').hidden=!noDrawing||!!m;
  $('sample').hidden=!!(model||rows.length>1||rows[0].w||rows[0].d);
  $('shape').hidden=!noDrawing||!m;$('legend').hidden=!noDrawing||!m;
  $('thumbnail').hidden=noDrawing||!m;
  $('shape').innerHTML=noDrawing?diagram(m):'';$('thumbnail').innerHTML=noDrawing?'':diagram(m,true);
  $('overall').textContent=m?size(extent(m.parts,'x'),extent(m.parts,'y')):'Add dimensions';
  $('span').textContent=m?m.parts.length+' section'+(m.parts.length===1?'':'s')+' · Front at bottom':'Per plan · Front at bottom';
  $('legend').innerHTML=[...new Set(rows.map(r=>r.kind))].map(k=>'<span><i style="background:'+tone[k]+'"></i>'+title[k]+'</span>').join('');
  $('trace').hidden=!trace;
  $('guide').textContent=trace?'Tap '+(trace.start?'the opposite corner':'one corner')+' of the '+title[rows[trace.i].kind].toLowerCase()+'. Front must face down.':'';
  $('stage').classList.toggle('acf-tracing',!!trace);overlay(m);
  for(const [i,r] of rows.entries()){
   const elem=$('sum'+i);
   if(elem)elem.textContent=feet(r.w)>0&&feet(r.d)>0?size(feet(r.w),feet(r.d)):'Set dimensions';
  }
  if(acknowledge||error&&m&&m.name)report(error);
  for(const key of ['upload','remove','save','done','choose','sample'])$(key).disabled=busy||saving;
  $('cancel').disabled=saving;
 }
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
  const id=open??(selected<0?0:Math.min(rows.length-1,selected));
  for(const [i,row] of rows.entries()){
   const kind=row.kind,label=title[kind]+(kind==='extra'?' '+rows.slice(0,i+1).filter(r=>r.kind==='extra').length:'');
   const details=document.createElement('details');
   details.dataset.fd='part'+i;details.open=i===id;
   const field=(key,text,other='')=>'<label>'+text+'<input type="text" inputmode="'+(key==='x'||key==='y'?'text':'decimal')+'" data-num="'+key+'" aria-label="'+label+' '+text+'" value="'+esc(row[key])+'" maxlength="26" autocomplete="off" placeholder="'+other+'"></label>';
   const loc=kind==='garage'?'Front projection':kind==='porch'?'Offset from rear':'Set back from front';
   const note={body:'Measure the main rectangle. Add projecting sections below.',garage:'Measure the full garage. Front projection is how far it extends toward the street.',porch:'Zero rear offset places the porch against the rear wall.',extra:'Positive setback moves toward the rear. Use a minus sign for a front projection.'}[kind];
   const offset=kind==='body'?'':' Set the left edge relative to the main floor’s left wall.';
   details.innerHTML='<summary><i style="background:'+tone[kind]+'"></i><strong>'+label+'</strong><span data-fd="sum'+i+'"></span></summary><div class="acf-group">'+
    field('w','Width (ft)')+field('d','Depth (ft)')+(i?field('x','Left offset (ft)')+field('y',loc+' (ft)'):'')+
    (kind==='garage'?field('door','Door width (ft)','Optional'):'')+'</div><div class="acf-tip">'+note+offset+'</div><div class="acf-actions">'+
    (current&&pageNumber&&(!i||anchor)?btn('trace'+i,'Trace '+label.toLowerCase(),'acf-secondary'):'')+
    (i?btn('drop'+i,'Remove','acf-link','aria-label="Remove '+label+'"'):'')+'</div>';
   $('parts').append(details);
   for(const input of details.querySelectorAll('input')){
    const key=input.dataset.num;
    input.oninput=()=>{
     row[key]=input.value;trace=null;
     if(i===0&&key==='w'&&anchor){
      anchor=null;for(const b of $('parts').querySelectorAll('button[data-fd^="trace"]:not([data-fd="trace0"])'))b.hidden=true;
     }
     dirty();
    };
   }
   if($('drop'+i))$('drop'+i).onclick=()=>{trace=null;rows.splice(i,1);parts(0);changed();dirty();};
   if($('trace'+i))$('trace'+i).onclick=()=>startTrace(i);
   details.querySelector('summary').onclick=()=>{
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
  if(saving||busy||!valid())return;
  const {model:result,error}=readModel($('name').value,rows);
  if(error||trace){
   acknowledge=true;report(trace?'Finish or stop tracing before testing.':error);
   $('report').scrollIntoView({block:'nearest'});return;
  }
  saving=true;refresh();report('Saving foundation…',false);
  ui.inert=true;
  try{
   await onSave(result,current?{file:current.file,name:current.name,page:current.page}:null);
  }catch(e){
   if(valid()){saving=false;ui.inert=false;refresh();report(e?.message||'Unable to save the foundation.');$('report').scrollIntoView({block:'nearest'});}
  }
 }
 $('choose').onclick=$('upload').onclick=()=>$('file').click();
 $('file').onchange=()=>{const file=$('file').files[0];$('file').value='';if(file)upload({file,name:file.name,page:1});};
 $('remove').onclick=detach;
 $('stop').onclick=()=>{trace=null;refresh();};
 $('sample').onclick=showSample;
 $('name').oninput=dirty;$('save').onclick=$('done').onclick=save;
 $('cancel').onclick=()=>{if(!saving)onCancel();};
 parts(0);sourceLabel();refresh();
 if(source?.file)upload(source,true);
 return ()=>{closed=true;version++;reference.close();current=source=null;ui.remove();};
}
