import {drawingPreview} from './takeoff-drawing-preview.mjs?v=r71a';
import {pdfZip} from './takeoff-pdf-zip.mjs?v=r73';

const el=id=>document.getElementById(id);
const safe=s=>String(s||'').replace(/[^\p{L}\p{N} ._-]/gu,'-').replace(/\s+/g,' ').trim().slice(0,96)||'Community';
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
export function lotDocuments({host,printRows,commit,count,working}){
 const dlg=document.createElement('dialog');
 dlg.id='lotDocuments';dlg.setAttribute('aria-labelledby','lotDocsTitle');
 dlg.innerHTML=`<div class="ld-head"><div><small id="lotDocsProject"></small><h2 id="lotDocsTitle">Lot drawings</h2></div>
  <button id="lotDocsClose" type="button" aria-label="Close lot drawings">×</button></div>
  <div class="ld-body">
   <div id="lotDocOptions">
    <button data-lot-export="one"><span class="ld-type">PDF</span><span><b id="lotDocName"></b><small>One page with the current footprint and clearances</small></span><i>›</i></button>
    <button data-lot-export="split"><span class="ld-type">ZIP</span><span><b>Separate PDFs</b><small id="lotDocZipText"></small></span><i>›</i></button>
    <button data-lot-export="set"><span class="ld-type">PDF</span><span><b>Combined set</b><small id="lotDocSetText"></small></span><i>›</i></button>
   </div>
   <p id="lotDocNote">Saved placements take priority in the full set. Each sheet identifies preliminary yards and any fit issues.</p>
   <div id="lotDocRun" hidden><progress id="lotDocProgress" max="100"></progress><button id="lotDocCancel">Cancel</button></div>
   <div id="lotDocReady" hidden><strong id="lotDocFile"></strong><div>
    <a id="lotDocSave" download>Download</a><a id="lotDocOpen" target="_blank" rel="noopener">Preview</a><button id="lotDocShare" hidden>Share…</button></div>
    <button id="lotDocMore" type="button">Create another drawing</button></div>
   <p id="lotDocStatus" role="status"></p>
  </div>`;
 document.body.append(dlg);
 const options=el('lotDocOptions'),one=options.querySelector('[data-lot-export="one"]');
 const status=el('lotDocStatus'),ready=el('lotDocReady'),run=el('lotDocRun'),progress=el('lotDocProgress');
 const save=el('lotDocSave'),preview=el('lotDocOpen'),share=el('lotDocShare');
 let task=null,source=null,url='',file=null,fromLot=false,lastFocus=null;
 function release(){
  if(url)URL.revokeObjectURL(url);
  url='';file=null;preview.onclick=null;save.removeAttribute('href');preview.removeAttribute('href');
  ready.hidden=true;
 }
 function stop(){
  if(!task)return;
  task.abort();task=null;working(false);
 }
 function forget(){
  stop();release();
  if(dlg.open)dlg.close();
  source=null;
 }
 function choices(){
  stop();release();options.hidden=false;el('lotDocNote').hidden=false;run.hidden=true;status.textContent='';
  if(dlg.open)(fromLot?one:options.children[1]).focus({preventScroll:true});
 }
 function show(selected){
  if(dlg.open||task||host.busy()||host.locked())return;
  if(!selected&&!commit())return;
  const n=count(),lot=host.lot();if(!n||selected&&!lot)return;
  source=host.project();fromLot=selected;lastFocus=document.activeElement;
  el('lotDocsProject').textContent=(source.name||'Community')+'  /  '+n+(n===1?' lot':' lots');
  one.hidden=!selected;el('lotDocName').textContent=selected?lot.name:'';
  el('lotDocZipText').textContent='One named file for each lot in a single ZIP';
  el('lotDocSetText').textContent=n+(n===1?' page':' pages')+' in one print-ready PDF';
  choices();dlg.showModal();
  (selected?one:options.children[1]).focus({preventScroll:true});
 }
 function done(blob,name){
  url=URL.createObjectURL(blob);
  el('lotDocFile').textContent=name;
  save.href=url;save.download=name;
  preview.hidden=blob.type!=='application/pdf';preview.href=url;
  preview.onclick=e=>{
   e.preventDefault();drawingPreview(blob,name,preview,()=>dlg.open&&!ready.hidden&&source===host.project());
  };
  share.hidden=true;
  if(navigator.canShare&&typeof File==='function'){
   try{file=new File([blob],name,{type:blob.type});share.hidden=!navigator.canShare({files:[file]});}catch{}
  }
  run.hidden=true;ready.hidden=false;status.textContent='';
  save.focus({preventScroll:true});
 }
 async function generate(mode){
  if(task||!source||source!==host.project())return;
  const p=source,controller=new AbortController(),signal=controller.signal;
  task=controller;working(true);
  options.hidden=true;el('lotDocNote').hidden=true;run.hidden=false;
  progress.removeAttribute('value');status.textContent='Checking lot placements…';el('lotDocCancel').focus();
  function check(){if(signal.aborted||host.project()!==p||!dlg.open)throw new DOMException('Canceled','AbortError');}
  try{
   await tick();
   const [{lotPrint},rows]=await Promise.all([import('./takeoff-lot-print.mjs?v=r65'),printRows(mode==='one',signal)]);
   check();if(!rows.length)throw Error('Select an available lot and try again.');
   const pack=mode==='split'?pdfZip():null;
   const stem=safe(p.name);
   const filename=row=>stem+' - '+safe(row.sheet.lots[row.index].name)+'.pdf';
   for(const [i,row] of rows.entries()){
    check();const {sheet,index,yards}=row,lot=sheet.lots[index];
    status.textContent='Checking curbs · '+(i+1)+' of '+rows.length;
    progress.value=25*i/rows.length;
    let inlets=host.studio.inlets(lot);
    if(!inlets.length){
     try{inlets=await host.printInlets(lot,sheet,p.sources[sheet.source],p.sheets,yards,signal);}catch{check();inlets=[];}
    }
    row.inlets=inlets;
    if(i%3===0)await tick();
   }
   check();
   status.textContent='Drawing '+rows[0].sheet.lots[rows[0].index].name+'…';progress.value=25;
   const bytes=await lotPrint({project:p,sourceDoc:host.sourceDoc,rows,signal,
    onFile:pack?(data,row)=>{check();pack.add(filename(row),data);}:null,
    progress:(n,total)=>{
     check();progress.value=25+75*n/total;
     status.textContent=n===total?'Finishing file…':'Drawing lot sheets · '+n+' of '+total;
    }});
   check();
   const name=pack?stem+' - Individual lots.zip':mode==='one'?filename(rows[0]):stem+' - Lot drawings.pdf';
   done(pack?pack.finish():new Blob([bytes],{type:'application/pdf'}),name);
  }catch(error){
   if(task!==controller||signal.aborted)return;
   run.hidden=true;options.hidden=false;el('lotDocNote').hidden=false;
   status.textContent='Could not create the drawings. '+(error.message||'Try again.');
  }finally{
   if(task===controller){task=null;working(false);}
  }
 }
 options.onclick=e=>{const b=e.target.closest('button[data-lot-export]');if(b&&!b.hidden)generate(b.dataset.lotExport);};
 share.onclick=async()=>{
  if(!file)return;
  try{await navigator.share({files:[file]});}catch(e){if(e.name!=='AbortError')status.textContent='Use Download to save the file first.';}
 };
 el('lotDocCancel').onclick=choices;el('lotDocMore').onclick=choices;
 el('lotDocsClose').onclick=forget;
 dlg.oncancel=e=>{e.preventDefault();task?choices():forget();};
 dlg.onclose=()=>{if(!dlg.open){stop();release();source=null;if(lastFocus?.isConnected)lastFocus.focus({preventScroll:true});}};
 return {show,forget};
}
