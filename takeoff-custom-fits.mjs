// Custom fits own their models and placements. Lot geometry and yard assignments
// are read from the selected sheet, never written into the automatic workspace.
import {ready,contours,inside} from './takeoff-setbacks.mjs?v=lotgauge13';
import {simplePolygon} from './takeoff-model.mjs';
import {evaluateFit,searchFit} from './takeoff-custom-geometry.mjs?v=r47';
import {drawLot,makeLotPDF} from './takeoff-custom-sheet.mjs?v=r47';
import {openFoundation,pinecrest,attached} from './takeoff-custom-foundation.mjs?v=r47';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clean=v=>typeof v==='string'?v.trim().replace(/[\x00-\x1F]/g,' ').slice(0,96):'';
const safeName=v=>clean(v).replace(/[^a-z0-9_-]+/gi,'-').replace(/^-+|-+$/g,'').slice(0,55);
const clone=value=>structuredClone(value);
const decimal=n=>Number(n.toFixed(4)).toString();
const ft=n=>Math.abs(n)<1e-6?'0.00 ft':Math.abs(n)<.005?(n<0?'−':'')+'<0.01 ft':n.toFixed(2)+' ft';
const bounds=m=>[Math.max(...m.parts.map(p=>p.x+p.w)),Math.max(...m.parts.map(p=>p.y+p.d))];
const size=m=>bounds(m).map(decimal).join(' × ')+' ft';
const shapeKey=m=>JSON.stringify(m.parts.map(({kind,x,y,w,d})=>[kind,x,y,w,d]));
const liveModel=m=>m&&clean(m.name)&&Array.isArray(m.parts)&&m.parts.length<=12&&m.parts.filter(p=>p?.kind==='body').length===1&&
 ['garage','porch'].every(k=>m.parts.filter(p=>p?.kind===k).length<=1)&&
 (m.doorWidth==null||(Number.isFinite(m.doorWidth)&&m.doorWidth>0&&m.doorWidth<=m.parts.find(p=>p?.kind==='garage')?.w))&&
 m.parts.every(p=>p&&['body','garage','porch','extra'].includes(p.kind)&&[p.x,p.y,p.w,p.d].every(v=>Number.isFinite(v)&&v>=0&&v<=5000)&&p.w>0&&p.d>0);
const poseOk=p=>p&&Number.isFinite(p.angle)&&Array.isArray(p.origin)&&p.origin.length===2&&p.origin.every(Number.isFinite);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const forward='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>';
const paths={add:'M12 4v16 M4 12h16',pdf:'M6 2h8l5 5v15H5V2h1 M14 2v6h5 M8 12h8 M8 16h5',save:'M5 3h14v18l-7-5-7 5z',edit:'M5 7h8m4 0h2M5 17h2m4 0h8M13 4h4v6h-4zM7 14h4v6H7z',check:'M4 12l5 5L20 6',undo:'M9 5l-5 5 5 5 M4 10h10a6 6 0 0 1 0 12',expand:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',pin:'M12 22S4 13 4 9a8 8 0 1 1 16 0c0 4-8 13-8 13z M12 6a3 3 0 1 0 .01 6A3 3 0 0 0 12 6'};
const icon=k=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[k]+'"/></svg>';
async function fingerprint(value){
 if(!crypto.subtle)return value;
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
}
// Reopen the two previously reviewed Pinecrest layouts, only on a matching
// C-3 boundary, scale and yard split. Recompute every distance on live geometry.
async function reference(lot,scale,model){
 if(lot.points.length!==14||Math.abs(scale-100/72)>1e-6||lot.roles.join(',')!=='front,front,a,rear,street,street,street,street,street,street,front,front,front,front')return null;
 const digits=lot.points.map(p=>p.map(q=>Math.round(q*100)).join(',')).join(';');
 if(await fingerprint(digits)!=='f9c5993797dcf01f4f38154a1e2994f660325a22cdbcf598edf20820526e06b7')return null;
 const p=lot.points,o=p[2],a=Math.atan2(p[3][0]-o[0],o[1]-p[3][1]),c=Math.cos(a)/scale,s=Math.sin(a)/scale;
 const anchor=(x,y,tilt)=>({origin:[o[0]+x*c+y*s,o[1]+x*s-y*c],angle:a*180/Math.PI+tilt});
 const standard=Object.entries({front:35,a:7.5,rear:30,street:15}).every(([k,v])=>lot.rules[k]===v)&&!lot.through&&lot.apex==null;
 return {labels:{front:'Hackberry Drive',street:'Normandy Drive',a:'Lot 2'},
  sight:[[2219.383,164.3215],...p.slice(5,11),[2253.943,222.581]],
  poses:standard&&shapeKey(model)===shapeKey(pinecrest())?[anchor(21.10365183,32.23311966,-9),anchor(14,36.845873406,4)]:null};
}
function basePlan(source){
 const parts=source.parts.filter(p=>p.kind!=='porch');
 if(!attached(parts))return null;
 // The porch can project past the left wall or the front. Rebase the whole
 // remaining group before mirroring so an omitted porch adds no empty offset.
 const x=Math.min(...parts.map(p=>p.x)),y=Math.min(...parts.map(p=>p.y));
 return {...source,parts:parts.map(p=>({...p,x:+(p.x-x).toFixed(9),y:+(p.y-y).toFixed(9)}))};
}
function bearing(model,rev){
 const g=model.parts.find(p=>p.kind==='garage');
 if(!g)return 'No garage';
 const d=g.x+g.w/2-bounds(model)[0]/2;
 return Math.abs(d)<.001?'Garage centered':'Garage '+((d>0)!==rev?'right':'left');
}
function outline(m,rev){
 const [w,d]=bounds(m);
 return '<svg class="cf-thumb" aria-hidden="true" viewBox="-1 -1 '+(w+2)+' '+(d+2)+'">'+m.parts.map(p=>'<rect x="'+(rev?w-p.x-p.w:p.x)+'" y="'+(d-p.y-p.d)+'" width="'+p.w+'" height="'+p.d+'" class="part-'+p.kind+'"/>').join('')+'</svg>';
}
function warnings(r){
 if(!r.fits)return 'conflict';
 if(r.rows.some(y=>y.clearance<(y.role==='front' ? .500001 : .999999)))return 'tight';
 return 'fits';
}
function status(r){
 if(!r.inLot)return 'Outside property';
 if(!r.fits)return 'Setback conflict';
 return warnings(r)==='tight'?'Check clearance':'Inside buildable';
}
function pivot(p,m,deg,scale){
 const [w,d]=bounds(m);
 const center=a=>[(w*Math.cos(a)+d*Math.sin(a))/(2*scale),(w*Math.sin(a)-d*Math.cos(a))/(2*scale)];
 const v=center(p.angle*Math.PI/180),u=center((p.angle+deg)*Math.PI/180);
 return {angle:p.angle+deg,origin:p.origin.map((x,i)=>x+v[i]-u[i])};
}
function choices(p){
 const entries=[];
 p.sheets.forEach((s,sheetIndex)=>s.lots?.forEach((lot,lotIndex)=>entries.push({
  sheetIndex,lotIndex,s,lot,code:s.pdfIntake?.code||'Sheet '+s.page
 })));
 return entries.sort((a,b)=>a.lot.name.localeCompare(b.lot.name,'en',{numeric:true})||a.sheetIndex-b.sheetIndex);
}
function markup(project){
 return `<div class="cf-desk">
 <div class="cf-heading"><div><button class="cf-crumb" data-cf="home">‹ &nbsp; ${esc(project.name||'Project home')}</button>
 <h1>Custom lot fits</h1></div>
 <div class="cf-commands"><button data-cf="add">${icon('add')}New foundation</button><button data-cf="book">${icon('save')}Saved fits<span data-cf="count"></span></button>
 <button class="cf-primary" data-cf="pdf" disabled>${icon('pdf')}Lot PDF</button></div></div>
 <div class="cf-pickers">
 <div class="cf-selectlot"><button aria-label="Previous lot" data-cf="prev">${forward}</button><label>Lot<select data-cf="lot"></select></label><button aria-label="Next lot" data-cf="next">${forward}</button></div>
 <div class="cf-model"><label>Foundation<select data-cf="model"></select></label>
 <button data-cf="edit" title="View the PDF or edit a copy">${icon('edit')}<span>View or edit</span></button></div>
 </div>
 <div data-cf="loading" role="status"></div>
 <div data-cf="fit" hidden class="cf-grid">
  <div class="cf-drawing ac-surface">
   <div class="cf-map-title"><div><span data-cf="sheet"></span><h2 data-cf="title"></h2></div>
   <button data-cf="wide">${icon('expand')}<span>Expand</span></button></div>
   <div class="cf-stage"><canvas data-cf="map" aria-label="Custom lot plan with dimensions"></canvas>
    <button data-cf="refit" hidden>Fit lot</button></div>
   <div class="cf-key"><span>Property line</span><span>Buildable limit</span><span data-cf="sight">Sight easement</span><span data-cf="measure"></span></div>
   <div data-cf="motion">
    <label>Move by<select data-cf="step"><option value="0.0833333333333">1 in</option><option value="0.25" selected>¼ ft</option><option value="0.5">½ ft</option><option value="1">1 ft</option></select></label>
    <div class="cf-pad">${['←','↑','↓','→'].map((l,i)=>'<button aria-label="Nudge '+['left','up','down','right'][i]+'" data-cf="move'+i+'">'+l+'</button>').join('')}</div>
    <div class="cf-spin"><button data-cf="ccw" aria-label="Rotate left one degree">−1°</button><button data-cf="cw" aria-label="Rotate right one degree">+1°</button></div>
    <button data-cf="undo" aria-label="Undo adjustment">${icon('undo')}</button>
   </div>
  </div>
  <div class="cf-side">
   <div class="cf-switch" role="group" aria-label="House orientation">
   ${['Per plan','Reverse'].map((t,i)=>`<button data-cf="option${i}"><span class="cf-modelIcon"></span><span><b>${t}</b><span></span><small></small></span></button>`).join('')}
   </div>
   <label class="cf-porch ac-surface" data-cf="porchRow" hidden>
    <input type="checkbox" data-cf="porch"><span>Include covered porch</span><small data-cf="porchSize"></small>
   </label>
   <div class="cf-check ac-surface">
    <div data-cf="verdict" role="status"><b></b><span></span></div>
    <table><thead><tr><th>Lot line</th><th>Distance</th><th>Setback</th><th>Clearance</th></tr></thead><tbody data-cf="rows"></tbody></table>
    <p data-cf="warning"></p>
    <div class="cf-actions"><button data-cf="reset">Reset</button><button class="cf-primary" data-cf="keep">${icon('save')}Save fit</button></div>
    <p data-cf="note" role="status"></p>
   </div>
   <details class="cf-options ac-surface"><summary>PDF details</summary><div data-cf="details"></div>
    <p class="cf-fine">Labels apply to both orientations of this house on this lot.</p></details>
   <div class="cf-fine">Drag the house to move it. Use two fingers to zoom, pan or turn the view. Automatic placements stay unchanged.</div>
  </div>
 </div>
 <div data-cf="store"></div></div>`;
}

export function customFits(root,host){
 const p=host.project,options=choices(p);
 const saved=p.customFits, models=Array.isArray(saved?.models)?saved.models.filter(m=>typeof m?.id==='string'&&liveModel(m.model)):[];
 const placed=Array.isArray(saved?.placements)?saved.placements.filter(v=>v&&poseOk(v.pose)&&typeof v.key==='string'&&typeof v.reverse==='boolean'):[];
 const initial=placed[0];
 let pos=options.findIndex(q=>q.lot===host.selected);
 if(pos<0&&initial)pos=options.findIndex(q=>q.sheetIndex===initial.sheet&&q.lot.name===initial.lot);
 if(pos<0)pos=0;
 let mi=Math.max(0,models.findIndex(m=>m.id===saved?.recentModel)),turn=0,closed=false,serial=0;
 let worker,editor,observer,canvas,tx,view,printing=false,pending=false,editorDirty=false,frame=0,drag=null;
 let camera=null,pinch=null;
 const fingers=new Map();
 let auto=[],base=[],poses=[],results=[],undo=[],key='',draftLabel=false;
 const $=id=>root.querySelector('[data-cf="'+id+'"]');
 const active=(ticket=serial)=>!closed&&ticket===serial&&host.active();
 function settle(){
  serial++;worker?.terminate();worker=null;
  if(frame)cancelAnimationFrame(frame);frame=0;drag=null;printing=false;
  camera=pinch=null;fingers.clear();canvas?.classList.remove('cf-grabbing');
  view=tx=null;
 }
 function clear(){
  document.body.classList.remove('cf-lock');settle();editor?.();editor=null;editorDirty=false;observer?.disconnect();observer=null;
  root.querySelector('dialog')?.close();root.replaceChildren();
 }
 function changed(){
  return !!view&&(draftLabel||!same(poses,base));
 }
 function discard(){
  return !pending&&(!(changed()||editorDirty)||confirm('Leave without saving your custom changes?'));
 }
 function saveStatus(warn=false){
  const out=$('store');if(!out)return;
  const message=host.saved();out.textContent=message;
  out.classList.toggle('cf-attention',warn&&!message.startsWith('This session'));
  if(message.startsWith('This session')){
   const b=document.createElement('button');b.textContent='Export backup';b.onclick=host.exportBackup;out.append(b);
  }
 }
 function persist(){
  p.customFits={version:1,models:models.slice(),placements:placed.slice(),recentModel:models[mi]?.id};
  host.modified();saveStatus();
 }
 function message(text,warning=false){
  const el=$('note');if(!el)return;el.textContent=text;el.classList.toggle('cf-attention',warning);el.hidden=!text;
 }
 function empty(reason,button='',action=null){
  const el=$('loading');el.hidden=false;el.textContent=reason;
  if(button){
   const b=document.createElement('button');b.textContent=button;b.onclick=action;el.append(b);
  }
 }
 function modelFromSelection(i){
  const prev=pos;pos=i;
  if(!discard()){pos=prev;$('lot').value=String(prev);return;}
  test();
 }
 async function foundation(edit=false){
  if(!discard())return;
  const original=edit?models[mi]:null;
  clear();const ticket=serial;root.textContent='Opening foundation…';window.scrollTo(0,0);
  let source=null,src=null;
  if(original&&Number.isInteger(original.file)){
   try{
    src=p.foundationFiles[original.file];
    source={file:await host.source(src),name:src.name,page:original.page||1};
   }catch{
    if(!active(ticket))return;
    if(!confirm('The saved foundation PDF is unavailable. Open a copy of the dimensions without it?')){desk();return;}
    src=null;
   }
  }
  if(!active(ticket))return;
  root.replaceChildren();
  const onChange=()=>{editorDirty=true;};
  const onSave=async(model,file)=>{
   if(!active(ticket)||pending)return;
   pending=true;
   try{
    if(!liveModel(model))throw Error('Check the foundation dimensions and name.');
    const files=[...(p.foundationFiles||[])];
    let index=null;
    if(file?.file){
     if(src&&source?.file===file.file)index=original.file;
     else{
      const next=await host.attach(file.file,file.name||'Foundation.pdf');
      if(!active(ticket))return;
      index=files.findIndex(f=>f.data===next.data);
      if(index===-1)index=files.push(next)-1;
     }
    }
    const duplicate=models.findIndex(m=>m.model.name===model.name&&shapeKey(m.model)===shapeKey(model)&&m.model.doorWidth===model.doorWidth&&m.file===index&&m.page===(file?.page||1));
    if(duplicate>=0)mi=duplicate;
    else{
     const copy=clone(model);
     for(let n=2;models.some(m=>m.model.name===copy.name);n++)copy.name=model.name.slice(0,54)+' ('+n+')';
     models.unshift({id:crypto.randomUUID(),model:copy,file:index,page:file?.page||1});mi=0;
     if(files.length)p.foundationFiles=files;
     persist();
    }
    pending=false;desk();
   }finally{pending=false;}
  };
  const destroy=openFoundation(root,{model:original?clone(original.model):null,source,onSave,onCancel:()=>{if(!pending){if(models.length)desk();else{editorDirty=false;host.navigate('home');}}}});
  root.addEventListener('input',onChange);
  root.addEventListener('click',trackEdit);
  function trackEdit(e){if(e.target.closest('button[data-fd^="sample"],button[data-fd="apply"]'))onChange();}
  editor=()=>{root.removeEventListener('input',onChange);root.removeEventListener('click',trackEdit);destroy?.();};
 }
 function openBook(){
  const dialog=document.createElement('dialog');dialog.className='cf-book';
  dialog.innerHTML='<div><h2>Saved custom fits</h2><button>Close</button></div>';
  dialog.querySelector('button').onclick=()=>dialog.close();
  for(const v of placed){
   const modelIndex=models.findIndex(m=>m.id===v.model);
   const n=options.findIndex(q=>q.sheetIndex===v.sheet&&q.lot.name===v.lot&&q.lotIndex===v.index);
   const b=document.createElement('button');b.disabled=n<0||modelIndex<0;
   const porchLabel=models[modelIndex]?.model.parts.some(p=>p.kind==='porch')?(v.omitPorch===true?' · No porch':' · With porch'):'';
   b.innerHTML='<span><b>'+esc(v.lot)+' · '+esc(models[modelIndex]?.model.name||'Foundation')+'</b><small>'+esc(options[n]?.code||'Lot unavailable')+' · '+(v.reverse?'Reverse':'Per plan')+porchLabel+'</small></span>'+forward;
   b.onclick=()=>{if(!discard())return;dialog.close();pos=n;mi=modelIndex;desk(v);};
   dialog.append(b);
  }
  dialog.onclose=()=>dialog.remove();root.append(dialog);dialog.showModal();
 }
 function desk(preferred=null){
  clear();root.innerHTML=markup(p);
  $('home').onclick=()=>host.navigate('home');
  $('add').onclick=()=>foundation();$('edit').onclick=()=>foundation(true);$('pdf').onclick=pdf;$('keep').onclick=keep;
  $('book').onclick=openBook;$('book').disabled=!placed.length;$('count').textContent=placed.length||'';
  $('model').replaceChildren(...models.map((m,i)=>new Option(m.model.name+' · '+size(m.model),String(i))));
  $('model').value=String(mi);$('model').onchange=e=>{if(!discard()){e.target.value=String(mi);return;}mi=Number(e.target.value);test();};
  $('lot').replaceChildren(...options.map((q,i)=>new Option(q.lot.name+' · '+q.code,String(i))));
  $('lot').onchange=e=>modelFromSelection(Number(e.target.value));
  $('prev').onclick=()=>modelFromSelection(pos-1);$('next').onclick=()=>modelFromSelection(pos+1);
  $('wide').onclick=()=>{
   const wide=$('fit').classList.toggle('cf-wide');
   $('wide').querySelector('span').textContent=wide?'Done':'Expand';
   document.body.classList.toggle('cf-lock',wide);
   requestAnimationFrame(draw);
  };
  $('undo').onclick=()=>{const last=undo[turn]?.pop();if(last){poses[turn]=last;recalc();}};
  $('reset').onclick=()=>{history();poses[turn]=clone(auto[turn]);recalc();};
  $('ccw').onclick=()=>rotate(-1);$('cw').onclick=()=>rotate(1);
  [[-1,0],[0,-1],[0,1],[1,0]].forEach(([x,y],i)=>$('move'+i).onclick=()=>move(x,y));
  for(const i of [0,1])$('option'+i).onclick=()=>{turn=i;message('');recalc();};
  $('porch').onchange=e=>{
   const included=e.target.checked;
   if(!view||!discard()){e.target.checked=!included;return;}
   test(null,!included,turn);
  };
  canvas=$('map');attachGestures();
  observer=new ResizeObserver(()=>{if(view)draw();});observer.observe(canvas);
  saveStatus();test(preferred);window.scrollTo(0,0);
 }
 function solve(lot,scale,model,ticket,done,fail){
  const local=()=>{
   worker?.terminate();worker=null;
   setTimeout(()=>{
    if(!active(ticket))return;
    try{done({poses:[false,true].map(rev=>searchFit(lot,scale,model,rev)),lines:contours(lot,scale)});}
    catch(e){fail(e);}
   },0);
  };
  try{
   worker=new Worker(new URL('./takeoff-custom-worker.mjs?v=r47',import.meta.url),{type:'module'});
   worker.onmessage=e=>{if(!active(ticket))return;worker?.terminate();worker=null;
    if(e.data.error)fail(Error(e.data.error));else done(e.data);
   };
   worker.onerror=e=>{e.preventDefault();if(active(ticket))local();};
   worker.postMessage({lot,scale,model});
  }catch{local();}
 }
 async function test(preferred,omitOverride,retainTurn){
  settle();const ticket=serial,q=options[pos],entry=models[mi];
  $('fit').hidden=true;$('pdf').disabled=true;$('lot').disabled=!q;
  $('lot').value=String(pos);$('prev').disabled=pos<=0;$('next').disabled=pos>=options.length-1;
  $('model').value=String(mi);$('edit').disabled=!entry;$('model').disabled=!entry;
  if(!q)return empty('Add or trace lots on a scaled plan to start testing.','Open Lot fit',()=>host.navigate('lot'));
  if(!entry)return empty('Add a foundation plan to compare both orientations.','New foundation',()=>foundation());
  empty('Checking both orientations…');
  const fail=e=>{
   if(!active(ticket))return;view=null;$('fit').hidden=true;
   if($('fit').classList.contains('cf-wide'))$('wide').click();$('pdf').disabled=true;
   empty(e.message||'Check the lot and its yard edges.','Open Lot fit',()=>host.navigate('lot'));
  };
  try{
   const {scale}=q.s;
   if(!Number.isFinite(scale)||scale<=0||!simplePolygon(q.lot.points))throw Error('Review the lot outline and scale in Lot fit.');
   const [row]=await host.screen([{sheetIndex:q.sheetIndex,lotIndex:q.lotIndex,lot:q.lot}]);
   if(!active(ticket))return;
   const raw=row.lot;
   const lot=clone({name:raw.name,points:raw.points,roles:raw.roles,rules:raw.rules,apex:raw.apex,through:raw.through,preset:raw.preset,needsPlanReview:raw.needsPlanReview,yardEdgesUncertain:raw.yardEdgesUncertain});
   const issue=ready(lot);if(issue)throw Error(issue);
   const porch=entry.model.parts.find(p=>p.kind==='porch');
   const prior=preferred||placed.find(f=>f.model===entry.id&&f.sheet===q.sheetIndex&&f.index===q.lotIndex&&f.lot===q.lot.name);
   const plain=porch?basePlan(entry.model):null;
   const omitPorch=!!(porch&&plain&&(omitOverride??(prior?.omitPorch===true)));
   const model=omitPorch?plain:entry.model;
   $('porchRow').hidden=!porch;
   $('porch').checked=!omitPorch;
   $('porch').disabled=!plain;
   $('porchSize').textContent=porch?(plain?decimal(porch.w)+' × '+decimal(porch.d)+' ft':'Connects sections'):'';
   for(const [i,opt] of Array.from($('model').options).entries()){
    const source=models[i].model;
    opt.textContent=source.name+' · '+size(i===mi?model:source)+(i===mi&&omitPorch?' · No porch':'');
   }
   const [sig,ref]=await Promise.all([fingerprint(JSON.stringify([q.sheetIndex,q.s.source,q.s.page,lot.name,lot.points,lot.roles,lot.rules,lot.apex,lot.through,scale,entry.id,shapeKey(model)])),reference(lot,scale,model)]);
   if(!active(ticket))return;
   const finish=({poses:found,lines})=>{
    if(!active(ticket))return;
    try{
     key=sig;auto=found.map((a,i)=>{const preset=ref?.poses?.[i];return preset&&evaluateFit(lot,scale,model,!!i,preset).fits?preset:a;});
     const records=placed.filter(r=>r.key===key&&r.model===entry.id);
     const savedFit=preferred&&records.includes(preferred)?preferred:records[0];
     poses=auto.map((a,i)=>clone(records.find(v=>v.reverse===!!i)?.pose||a));
     base=clone(poses);undo=[[],[]];draftLabel=false;
     const defaults=ref&&/^berke?ley( estates)?$/i.test(p.name.trim())?'Berkeley Estates · Section Three':p.name||'Community';
     const defaultLabels={...ref?.labels};
     for(const r of ['front','rear','a','b','street','other','apex']){
      if(typeof savedFit?.labels?.[r]==='string')defaultLabels[r]=clean(savedFit.labels[r]);
     }
     view={lot,scale,model,omitPorch,projectName:clean(savedFit?.projectName)||defaults,labels:defaultLabels,sight:ref?.sight,contours:lines};
     results=poses.map((a,i)=>evaluateFit(lot,scale,model,!!i,a));
     turn=retainTurn!==undefined?retainTurn:savedFit?+savedFit.reverse:ref?.poses?1:results[0].fits?0:results[1].fits?1:0;
     $('loading').hidden=true;$('fit').hidden=false;$('sheet').textContent=q.code+' · '+model.name+(porch?(omitPorch?' · No covered porch':' · With covered porch'):'');
     $('measure').textContent=size(model);$('sight').hidden=!ref?.sight;
     for(const i of [0,1]){
      const btn=$('option'+i);btn.firstElementChild.innerHTML=outline(model,!!i);
      btn.querySelector('b + span').textContent=bearing(model,!!i);
     }
     details();recalc();
     if(preferred&&preferred.key!==key)message('The lot or setbacks changed. Both options have been checked again.',true);
    }catch(e){fail(e);}
   };
   solve(lot,scale,model,ticket,finish,fail);
  }catch(e){fail(e);}
 }
 function details(){
  const target=$('details');target.replaceChildren();
  const field=(caption,value,placeholder,update)=>{
   const label=document.createElement('label'),input=document.createElement('input');
   label.textContent=caption;input.value=value||'';input.placeholder=placeholder;input.maxLength=64;
   input.oninput=()=>{draftLabel=true;update(clean(input.value));recalc();};
   label.append(input);target.append(label);
  };
  field('Community name',view.projectName,p.name,v=>view.projectName=v||p.name||'Community');
  for(const row of results[0].rows)field(row.label,view.labels[row.role],row.label,v=>{view.labels[row.role]=v;});
 }
 const data=()=>({...view,result:results[turn],pose:poses[turn],reverse:!!turn});
 function draw(){
  if(!view||!canvas?.clientWidth||!canvas.clientHeight)return;
  const density=Math.min(devicePixelRatio||1,2,3950/Math.max(canvas.clientWidth,canvas.clientHeight));
  const w=Math.round(canvas.clientWidth*density),h=Math.round(canvas.clientHeight*density);
  if(canvas.width!==w)canvas.width=w;if(canvas.height!==h)canvas.height=h;
  $('refit').hidden=!camera;
  tx=drawLot(canvas,data(),camera);
 }
 function redrawSoon(){
  if(!frame)frame=requestAnimationFrame(()=>{frame=0;recalc();});
 }
 function recalc(){
  if(!view)return;
  const {lot,model,scale}=view;
  results[turn]=evaluateFit(lot,scale,model,!!turn,poses[turn]);
  const r=results[turn];
  for(const i of [0,1]){
   const card=$('option'+i);card.setAttribute('aria-pressed',String(i===turn));
   card.querySelector('small').textContent=results[i].fits?(warnings(results[i])==='tight'?'Tight fit':'Fits'):'Conflict';
   card.dataset.state=warnings(results[i]);
  }
  $('title').textContent=lot.name+' · '+(turn?'Reverse':'Per plan');
  const v=$('verdict');v.dataset.state=warnings(r);v.firstElementChild.textContent=status(r);
  const worst=r.rows.reduce((a,b)=>a.clearance<b.clearance?a:b);
  v.lastElementChild.textContent=r.inLot?worst.label+' · '+ft(Math.abs(worst.clearance))+(r.fits?' clear':' over the line'):'Move the entire footprint inside the lot.';
  $('rows').innerHTML=r.rows.map(y=>'<tr class="'+(y.clearance< -1e-6?'cf-red':'')+'"><th scope="row">'+esc(y.label)+(y.kind==='porch'?' · porch':'')+'</th><td>'+ft(y.distance)+'</td><td>'+ft(y.setback)+'</td><td>'+(r.inLot?ft(y.clearance):'—')+'</td></tr>').join('');
  const warning=$('warning'),notes=[];
  if(lot.yardEdgesUncertain||lot.roles.includes('street'))notes.push(lot.roles.includes('street')?'Confirm the corner setbacks and sight easement on the plat.':'Check the inferred yard edges against the plat.');
  if(warnings(r)==='tight')notes.push('Review the tight clearance before sharing.');
  warning.hidden=!notes.length;warning.textContent=notes.join(' ');
  $('undo').disabled=!undo[turn].length;
  $('reset').disabled=same(poses[turn],auto[turn]);
  $('keep').disabled=!r.fits;$('pdf').disabled=!r.fits||printing;
  const saved=placed.find(f=>f.key===key&&f.reverse===!!turn);
  const unchanged=saved&&same(saved.pose,poses[turn])&&!draftLabel;
  $('keep').innerHTML=unchanged?icon('check')+'Saved':icon('save')+(saved?'Update fit':'Save fit');
  $('keep').disabled||=!!unchanged;
  if(!printing)message(!r.fits?'Adjust the placement to save a fit or create a PDF.':!same(poses[turn],base[turn])?'Unsaved adjustment':draftLabel?'Save the fit to keep these labels.':'');
  draw();
 }
 function history(){
  const stack=undo[turn];if(stack.length>=40)stack.shift();stack.push(clone(poses[turn]));
 }
 function move(x,y){
  if(!tx)return;
  const a=tx.toSheet(0,0),b=tx.toSheet(x,y),k=Number($('step').value)/(Math.hypot(b[0]-a[0],b[1]-a[1])*view.scale);
  history();poses[turn].origin=poses[turn].origin.map((v,i)=>v+(b[i]-a[i])*k);recalc();
 }
 function rotate(deg){
  history();poses[turn]=pivot(poses[turn],view.model,deg,view.scale);recalc();
 }
 function attachGestures(){
  $('refit').onclick=()=>{camera=pinch=null;fingers.clear();draw();};
  const locate=e=>{
   const b=canvas.getBoundingClientRect();
   return [e.clientX-b.left-b.width/2,e.clientY-b.top-b.height/2];
  };
  function pair(){
   const [[x,y],[u,v]]=fingers.values();
   return {x:(x+u)/2,y:(y+v)/2,angle:Math.atan2(v-y,u-x),len:Math.max(7,Math.hypot(u-x,v-y))};
  }
  function shiftView(){
   const start=pinch.initial,base=pinch.camera,end=pair();
   const zoom=Math.max(.72,Math.min(6,base.zoom*end.len/start.len));
   const delta=end.angle-start.angle,c=Math.cos(delta)*zoom/base.zoom,s=Math.sin(delta)*zoom/base.zoom;
   const x=start.x-base.dx,y=start.y-base.dy;
   const limit=(v,span)=>Math.max(-span*zoom/2,Math.min(span*zoom/2,v));
   camera={turn:base.turn+delta,zoom,dx:limit(end.x-c*x+s*y,canvas.clientWidth),dy:limit(end.y-s*x-c*y,canvas.clientHeight)};
   if(!frame)frame=requestAnimationFrame(()=>{frame=0;draw();});
  }
  const point=e=>{
   const bounds=canvas.getBoundingClientRect();
   return tx.toSheet((e.clientX-bounds.left)*canvas.width/bounds.width,(e.clientY-bounds.top)*canvas.height/bounds.height);
  };
  canvas.onpointerdown=e=>{
   if(!view||!tx||e.button!==0||fingers.size>=2)return;
   canvas.setPointerCapture(e.pointerId);
   fingers.set(e.pointerId,locate(e));
   if(fingers.size===2){
    // A first finger landing on the house must not accidentally shift its fit.
    if(drag?.moved)poses[drag.turn]=undo[drag.turn].pop();
    drag=null;canvas.classList.remove('cf-grabbing');recalc();
    pinch={initial:pair(),camera:camera||{zoom:1,turn:0,dx:0,dy:0}};
    return;
   }
   if(!e.isPrimary)return;
   const start=point(e);
   if(!results[turn].rings.some(ring=>inside(start,ring)))return;
   drag={start,id:e.pointerId,turn,origin:poses[turn].origin.slice(),x:e.clientX,y:e.clientY};
   canvas.classList.add('cf-grabbing');
  };
  canvas.onpointermove=e=>{
   if(!fingers.has(e.pointerId))return;
   fingers.set(e.pointerId,locate(e));
   if(pinch&&fingers.size===2){shiftView();return;}
   if(!drag||drag.id!==e.pointerId||turn!==drag.turn||!view||!tx)return;
   if(!drag.moved){
    if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<3)return;
    history();drag.moved=true;
   }
   const dest=point(e);
   poses[turn].origin=drag.origin.map((q,i)=>q+dest[i]-drag.start[i]);redrawSoon();
  };
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>{
   if(!fingers.delete(e.pointerId))return;
   pinch=null;
   if(!drag||drag.id!==e.pointerId)return;
   if(e.type==='pointercancel'&&drag.moved)poses[drag.turn]=undo[drag.turn].pop();
   drag=null;canvas.classList.remove('cf-grabbing');recalc();
  };
 }
 function review(){
  if(!view||drag)return false;
  results[turn]=evaluateFit(view.lot,view.scale,view.model,!!turn,poses[turn]);
  if(!results[turn].fits){recalc();return false;}
  const r=results[turn];
  if(r.margin<.5-1e-6)return confirm('Less than 6 inches remain beyond a setback. Approve this preliminary custom fit?');
  return true;
 }
 function keep(){
  if(!review())return;
  const match=placed.findIndex(f=>f.key===key&&f.reverse===!!turn);
  if(match>=0)placed.splice(match,1);
  // Share address labels for this house and parcel, preserving the other pose.
  for(const [i,v] of placed.entries())if(v.key===key)placed[i]={...v,projectName:view.projectName,labels:{...view.labels}};
  const q=options[pos];
  placed.unshift({key,omitPorch:view.omitPorch,reverse:!!turn,pose:clone(poses[turn]),model:models[mi].id,sheet:q.sheetIndex,index:q.lotIndex,
   lot:q.lot.name,projectName:view.projectName,labels:{...view.labels}});
  base[turn]=clone(poses[turn]);draftLabel=false;
  $('book').disabled=false;$('count').textContent=placed.length;persist();recalc();
  message(changed()?'Saved this option. The other orientation still has unsaved changes.':'Saved to custom fits.');
 }
 async function pdf(){
  if(printing||!review())return;
  const ticket=serial,snapshot=clone(data());
  printing=true;$('pdf').disabled=true;message('Preparing one-page lot plan…');
  try{
   const bytes=await makeLotPDF(snapshot);
   if(!active(ticket))return;
   const name=[snapshot.projectName,snapshot.lot.name,snapshot.model.name,snapshot.omitPorch?'No-porch':snapshot.model.parts.some(p=>p.kind==='porch')?'With-porch':'',snapshot.reverse?'Option-B':'Option-A'].map(safeName).filter(Boolean).join('-');
   host.download(name+'.pdf',new Blob([bytes],{type:'application/pdf'}));message('One-page PDF ready. Check Downloads.');
  }catch(e){if(active(ticket))message(e.message||'Unable to create this PDF.',true);}
  finally{if(active(ticket)){printing=false;$('pdf').disabled=!results[turn].fits;}}
 }
 function escape(e){
  if(e.key==='Escape'&&$('fit')?.classList.contains('cf-wide'))$('wide').click();
 }
 document.addEventListener('keydown',escape);
 if(!models.length&&options.length)foundation();else desk();
 return {canLeave:discard,saveStatus,destroy(){closed=true;clear();document.body.classList.remove('cf-lock');document.removeEventListener('keydown',escape);}};
}
