import {quantitiesAtlas} from './takeoff-atlas.mjs?v=r44';
import {lotStudio} from './takeoff-lot-studio.mjs?v=r55';
import {planWindow,planReferences} from './takeoff-plan-glass.mjs?v=r42';
import {projectHome} from './takeoff-home.mjs?v=r55';
import {drawings, sheetDescription, el} from './takeoff-drawings.mjs?v=r42';
import {scopes, scopeTotals, applyMeasuredSheets, concreteBreakdown, loadConcreteBasis} from './takeoff-scope.mjs?v=r42';
import {bookmarkSheets,preferredSheet,sheetLabel} from './takeoff-sheet-routing.mjs?v=sheetpilot7';
import {planIntake} from './takeoff-intake.mjs?v=planview11';
import {communityStore} from './takeoff-communities.mjs?v=r55';
import {lotWorkspace} from './takeoff-lots.mjs?v=r55';
import {modelsOf,validPlans} from './takeoff-fit-models.mjs?v=r42';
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
let store=null;
try{store=communityStore(window.parent, saveMessage);}catch{}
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
let home=null,openingName='',initialOpen=!!store;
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
function rememberLot(index){
 if(index>=0&&sheet()?.lots?.[index]){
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
 for(const id of ['communityPicker','newCommunity','retrySave','copyCommunity'])$(id).disabled=busy||!!draft||lots.locked();
 $('communityPicker').disabled||=!store||!communities.size;
 $('save').disabled=busy||!!draft||lots.locked()||!(project.name||sheet()||dirty||revision||project.housePlans);$('finish').disabled=!draft||draft.type==='scale';$('undo').disabled=!draft?.points.length;$('cancel').disabled=!draft;
}
function sheetOptions(){options($('sheet'),project.sheets.map((s,i)=>[i,sheetLabel(s)]));$('sheet').value=String(current);}
const blobData=b=>new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('File could not be read.'));r.readAsDataURL(b);});
let pdfLib;
async function sourceDoc(src){
 if(docs.has(src))return docs.get(src);
 let doc;
 if(src.type==='pdf'){
  pdfLib??=await import('./takeoff-pdf.min.mjs');
  pdfLib.GlobalWorkerOptions.workerSrc=new URL('./takeoff-pdf.worker.min.mjs',import.meta.url).href;
  const encoded=src.data.slice(src.data.indexOf(',')+1);
  let data;
  if(typeof Uint8Array.fromBase64==='function')data=Uint8Array.fromBase64(encoded);
  else{
   const bytes=atob(encoded);data=new Uint8Array(bytes.length);
   for(let i=0;i<bytes.length;i++)data[i]=bytes.charCodeAt(i);
  }
  doc=await pdfLib.getDocument({data,isEvalSupported:false,standardFontDataUrl:new URL('./',import.meta.url).href,wasmUrl:new URL('./',import.meta.url).href}).promise;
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
async function indexSheets(sources,sheets){
 for(const [index,src] of sources.entries()){
  const pending=sheets.filter(s=>s.source===index&&src.type==='pdf'&&!s.pdfIntake?.indexed);
  if(!pending.length)continue;
  const doc=await sourceDoc(src),hints=await bookmarkSheets(doc);
  for(const s of pending){
   const hint=hints.get(s.page),old=s.pdfIntake||{};
   s.pdfIntake={...old,code:old.code||hint?.code||'',feetPerInch:old.feetPerInch??null,kind:hint?.kind||''};
   if(hint?.kind){
    s.pdfIntake.indexed=true;
    continue;
   }
   say('Reading sheet '+s.page+' of '+doc.numPages+'…');
   try{const page=await doc.getPage(s.page);await intake.inspect(s,page);page.cleanup();}
   catch{ /* The sheet is still available for manual selection. */ }
  }
 }
}
async function selectImported(sheets){
 const mode=taskMode();
 let target=preferredSheet(sheets,mode);
 if(!target&&mode==='lot'){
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
  if(mode==='lot'&&project.sources[target.source].type==='pdf'&&!target.lots?.length&&!target.pdfIntake?.reviewed&&!intake.hasScan(target))
   await intake.scan(target);
 }
 return !!target;
}
async function addSources(files){
 let added=false;
 const imported=new Set();
 try{
  for(const f of files){
   const type=f.type==='application/pdf'||/\.pdf$/i.test(f.name)?'pdf':'image';
   const src={name:f.name,type,data:await blobData(type==='pdf' && f.type!=='application/pdf' ? f.slice(0,f.size,'application/pdf') : f)};
   store?.trackSource(src,f);
   if(type==='image'&&!/^data:image\/(png|jpeg|webp);base64,/.test(src.data))throw Error('Choose a PDF, PNG, JPEG or WebP plan.');
   const existing=project.sources.findIndex(other=>other.type===src.type&&other.data===src.data);
   if(existing>=0){project.sheets.filter(s=>s.source===existing).forEach(s=>imported.add(s));continue;}
   const doc=await sourceDoc(src),index=project.sources.length;
   const pages=[];
   for(let page=1;page<=(type==='pdf'?doc.numPages:1);page++){
    pages.push({source:index,page,title:f.name+(type==='pdf'?' · p. '+page:''),scale:null,marks:[]});
   }
   project.sources.push(src);project.sheets.push(...pages);pages.forEach(s=>imported.add(s));added=true;
   if(!project.name.trim()){project.name=f.name.replace(/\.[^.]*$/,'').slice(0,120);$('name').value=project.name;}
  }
  const sheets=[...imported];
  await indexSheets(project.sources,sheets);
  const routed=await selectImported(sheets);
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
 if(page)await page.render({canvasContext:ctx,viewport:page.getViewport({scale})}).promise;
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
$('sheet').onchange=()=>run(async()=>{current=Number($('sheet').value);taskViews[taskMode()]=sheet();await drawSheet();rememberLot(0);});
$('add').onclick=()=>$('files').click();$('files').onchange=()=>run(async()=>{
 const files=[...$('files').files];$('files').value='';if(!files.length||!lots.commitCatalog())return;
 let result;
 try{result=await addSources(files);}finally{sheetOptions();if(sheet())await drawSheet();}
 if(!result.added)say('These plan sheets are already in this community. Opened '+sheetLabel(sheet())+'.');
 else if(result.routed)say('Opened '+sheetLabel(sheet())+' for '+(lots.active()?'Lot fit.':'Quantities.'));
 else if(project.sheets.length>1)say('Choose the layout from Plan sheet. The PDF did not identify a suitable sheet for this task.');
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
 if(p.communityFoundations!==undefined&&(!p.communityFoundations||typeof p.communityFoundations!=='object'||Array.isArray(p.communityFoundations)||!Object.values(p.communityFoundations).every(t=>['Unspecified','Crawl','Slab','Basement'].includes(t))))return false;
 if(p.communitySlabLimit!==undefined&&!(Number.isFinite(p.communitySlabLimit)&&p.communitySlabLimit>0&&p.communitySlabLimit<=999))return false;
 if(p.sheets.some(s=>s?.communityNoSlab!==undefined&&(!Array.isArray(s.communityNoSlab)||!s.communityNoSlab.every(k=>typeof k==='string'&&k.length<=150000))))return false;
 if(!p.items.every(x=>x&&typeof x.name==='string'&&typeof x.visible==='boolean'&&Object.hasOwn(methods,x.mode)))return false;
 if(!p.sources.every(s=>s&&typeof s.name==='string'&&typeof s.data==='string'&&
  (s.type==='pdf'?/^data:[^,]*;base64,[a-zA-Z0-9+/=]+$/.test(s.data):s.type==='image'&&/^data:image\/(jpeg|webp|png);base64,[a-zA-Z0-9+/=]+$/.test(s.data))))return false;
 return p.sheets.every(s=>s&&typeof s.title==='string'&&(s.pdfIntake===undefined||(s.pdfIntake&&typeof s.pdfIntake.code==='string'&&(s.pdfIntake.feetPerInch===null||positive(s.pdfIntake.feetPerInch))))&&Number.isInteger(s.source)&&p.sources[s.source]&&Number.isInteger(s.page)&&s.page>0&&(s.scale===null||positive(s.scale))&&(s.lots===undefined||(Array.isArray(s.lots)&&s.lots.every(validLot)&&(!s.lots.length||positive(s.scale))))&&Array.isArray(s.marks)&&s.marks.every(m=>m&&Number.isInteger(m.item)&&p.items[m.item]&&Object.hasOwn(methods,m.mode)&&typeof m.tag==='string'&&(m.mode==='count'||positive(s.scale))&&(m.mode!=='strip'||positive(m.width))&&(m.mode!=='volume'||positive(m.depth))&&Array.isArray(m.points)&&m.points.length>=({strip:2,line:2,area:3,volume:3,count:1}[m.mode])&&m.points.every(pt=>Array.isArray(pt)&&pt.length===2&&pt.every(Number.isFinite))));
}
function planCount(p) {
 return p.sources.length+' plan file'+(p.sources.length===1?'':'s')+' · '+p.sheets.length+' sheet'+(p.sheets.length===1?'':'s');
}
function saveMessage(message,warning=false) {
 $('saveStatus').textContent=message;home?.setStatus(message,warning);customDesk?.saveStatus(warning);
 $('fbSaveIssue').hidden=!(warning&&dirty);$('fbSaveIssue').textContent=warning&&dirty?message:'';
 $('saveStatus').parentElement.dataset.state=warning?'warning':'normal';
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
 if(!valid(p))throw Error('This file or saved record is not a valid takeoff project.');
 const staged=[];
 try{
  for(const src of p.sources)staged.push(await sourceDoc(src));
  if(p.sheets.some(s=>s.page>(staged[s.source].numPages||1)))throw Error('Invalid plan page.');
 }catch(error){for(const src of p.sources){docs.get(src)?.destroy?.();docs.delete(src);}throw error;}
 const previous=project,previousPage=current,nextId=row?.id||crypto.randomUUID();
 projectIds.set(p,nextId);
 lots.leaveCatalog(true);modelsOf(p);project=p;
 const oldViews=taskViews;taskViews={};
 const view=row?store.view(row.id):null;
 const remembered=view&&Number.isInteger(view.sheet)?p.sheets[view.sheet]:null;
 try{
  await indexSheets(p.sources,p.sheets);
  const selected=preferredSheet(p.sheets,'lot') || remembered;
  if(remembered&&view.task==='quantity')taskViews.quantity=remembered;
  current=selected?p.sheets.indexOf(selected):0;
  if(selected)taskViews.lot=selected;
  await drawSheet();
 }
 catch(error){project=previous;current=previousPage;taskViews=oldViews;for(const src of p.sources){docs.get(src)?.destroy?.();docs.delete(src);}await drawSheet();throw error;}
 for(const src of previous.sources){docs.get(src)?.destroy?.();docs.delete(src);}
 activeId=nextId;revision=row?.revision||0;snapshot=null;
 syncedSources=row?p.sources.length:0;edits=0;dirty=false;pendingWrite=null;conflict=false;
 $('retrySave').hidden=true;$('copyCommunity').hidden=true;
 $('name').value=p.name;layerControls();sheetOptions();lots.openProject(p);
 if(row){communities.set(row.id,row);store.remember(row.id);saveMessage(p.sheets.length ? 'Opened from your account · '+planCount(p)+'.' : 'Community opened. No plan files have been saved yet.');}
 projectList();runMessage='';toggleMeasurementTools(false);home?.reset();
 say(sheet()?.lots?.length?'Tap a lot or select its number to test a home.':
  taskViews.lot?'Opened '+sheetLabel(sheet())+' for Lot fit.':
  sheet()?'Choose the layout from Plan sheet or trace a boundary.':'Upload a community plan PDF to begin.');
}
async function openCommunity(row){
 openingName=row.name||'Community';home?.schedule();
 try{const saved=await store.open(row.id);await activate(saved.project,saved.row);}
 finally{openingName='';home?.schedule();}
}
async function loadSaved(){
 if(!store){saveMessage('Open through the signed-in Engine Room to use saved communities.',true);return;}
 const rows=await store.list();
 communities=new Map(rows.map(row=>[row.id,row]));projectList();
 if(resumeId&&!communities.has(resumeId)){
  postSnapshot(null);resumeId=null;
  saveMessage('This project is no longer available. Choose another saved project.',true);
  $('retrySave').hidden=true;
  requestAnimationFrame(()=>{if(!revision&&!dirty)document.querySelector('[data-route="projects"]')?.click();});
  return;
 }
 if(rows.length&&!dirty&&!revision){
  const choice=communities.get(resumeId)||communities.get(store.last())||rows[0];
  await openCommunity(choice);
 }else if(!revision&&!dirty)saveMessage('Create a community and upload its plan PDF. Changes save to your account.');
 $('retrySave').hidden=true;
}
async function loadListWithStatus(){
 try{await loadSaved();}
 catch(error){saveMessage('Could not open saved communities. '+error.message,true);$('retrySave').hidden=false;}
 finally{initialOpen=false;home?.schedule();}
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
addEventListener('beforeunload',e=>{if(dirty||draft||lots.locked()||lots.hasCatalogDraft()){e.preventDefault();e.returnValue='';}});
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
let customDesk=null,customRun=0;
async function customPage(page){
 const ticket=++customRun,root=$('acCustom'),p=project;
 customDesk?.destroy();customDesk=null;root.replaceChildren();
 if(!['custom','community'].includes(page))return;
 root.textContent=page==='community'?'Opening community fit…':'Opening custom lot fits…';
 try{
  // A separate entry point keeps PDF and solver code off the automatic path.
  const {customFits}=await import('./takeoff-custom-fits.mjs?v=r55');
  if(ticket!==customRun||p!==project)return;
  customDesk=customFits(root,{
   sourceDoc,pdfLib:()=>pdfLib,
   community:page==='community',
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
   project:p,selected:lots.selected(),sheet:sheet(),screen:lots.screenRows,download,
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
   saved:()=>store?$('saveStatus').textContent:'This session only · Export a backup from Projects to keep changes.',
   exportBackup:()=>$('save').click()
  });
 }catch(error){
  if(ticket===customRun)root.textContent='Custom lot fits could not open. Refresh AcornDoor and try again. '+error.message;
 }
}
home=projectHome({
 screen:lots.screenRows,download,
 canLeaveCustom:()=>!customDesk||customDesk.canLeave(),
 pageChanged(page){customPage(page);if(page==='quantity')scopeReport();if(page==='sheets')directory?.openIndex();else directory?.hide();if(page!=='lot'){studio.show(null);refs.update(null);}},
 project:()=>project,sheet,shape:()=>shape?.sheet===sheet()?shape:null,canvas:ctx.canvas,overview:s=>lots.overviewSheet(s),
 loading:()=>busy&&!draft&&!lots.locked(),editable:()=>!busy&&!draft&&!lots.locked(),commitCatalog:()=>lots.leaveCatalog(),
 opening:()=>openingName||(initialOpen?'Opening project':''),
 recent:()=>recentLots.get(project)||store?.lastReview(activeId)||store?.view(activeId),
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
 openTask:mode=>lots.openTask(mode==='lot'),reflow:()=>setZoom(1),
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
 previews:s=>home.lotPreviews(s),homeView:s=>home.homeView(s),
 reviewLot:(s,i)=>{if(s===sheet())home.openLot(i);},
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
options($('method'),Object.entries(methods));layerControls();controls();report();
lots.openProject(project);
// A shared device must not keep an old account's plans on screen.
if(store){
 let ended=false;
 function checkAccount(){
  if(ended)return;
  try{if(store.isCurrent())return;}catch{}
  ended=true;clearInterval(watch);clearTimeout(saveTimer);++customRun;
  try{customDesk?.destroy();}catch{}
  document.body.replaceChildren('Account changed. Reopen AcornDoor from the Engine Room.');
  if(parent!==window)parent.postMessage('close-community-takeoffs',location.origin);
 }
 const watch=setInterval(checkAccount,750);
 for(const event of ['storage','pageshow','focus'])window.addEventListener(event,checkAccount);
 document.addEventListener('visibilitychange',checkAccount);
}
run(loadListWithStatus).then(async()=>{
 if(!resumeId||!revision||activeId!==resumeId||!communities.has(activeId))return;
 const quantities=document.querySelector('#acRail [data-route="quantity"]');
 if(quantities)await quantities.onclick();
 if(document.body.dataset.acornPage==='quantity'&&activeId===resumeId)document.querySelector('#qaNav [data-scope="estimate"]')?.click();
});
