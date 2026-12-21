import {detailsFor} from './takeoff-home-details.mjs?v=r71a';
import {lotThumbnail} from './takeoff-lot-plan.mjs?v=r71a';
import {propertyLines} from './takeoff-home-lines.mjs?v=r71a';

const esc=t=>String(t??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const compact=text=>String(text||'').replace(/\s+/g,' ').trim();
// Remove technical suffixes used in foundation names. Never pass the raw
// layout label, plan record, recommendation, or quantity sheet to PDF.
function homeName(a){
 let n=compact(a.plan).split(/\s*[·|]\s*/)[0];
 const extra=/(?:\s+|\s*[-–—,(]\s*)(?:crawl(?:\s*space)?|slab(?: on grade)?|basement|pier(?: and beam)?|garage (?:left|right)|reverse|per plan|(?:with |no |covered )?porch)(?: foundation)?\)?$/i;
 const size=/[\s(,–—-]*\d[\d,.]*\s*(?:sq(?:uare)?\.?\s*(?:ft|feet|foot)\.?|s\.?\s*f\.?\b|ft[²2]|['′]?\s*[x×]\s*\d[\d,.]*\s*(?:ft|['′])?).*/i;
 n=n.replace(size,'').trim();
 while(extra.test(n)&&n.replace(extra,'').trim())n=n.replace(extra,'').trim();
 return n||'Home';
}
function drawing(a,details){
 const {boundary,drive,walks,sidewalks,curbs}=a.q;
 return {porch:a.porch,outline:boundary,parts:details.shapes,
  drivePath:drive,walks,sidewalks,curbs,distances:propertyLines(a)};
}
const unique=(list,key)=>[...new Map(list.map(it=>[it[key],it])).values()];
const conflict='This placement needs a fresh approval check. Reopen Lot quantities before preparing a PDF.';
const feet=n=>n.toLocaleString('en-US',{maximumFractionDigits:2})+' ft';

export function salesDesk({data,results,project,showModal,valid,download,record}){
 const lots=results.map(r=>compact(r.name));
 const projectName=compact(project.name);
 const lotLabel=ri=>{
  const name=lots[ri];
  return lots.indexOf(name)===lots.lastIndexOf(name)?name:[name,results[ri].code].filter(Boolean).join(' · ');
 };
 function options(ri){
  if(!valid()||!results[ri])return [];
  const {indices,highlight}=data.approvals(ri);
  if(!indices.length)return [];
  const all=data.offers(ri);
  return indices.flatMap(i=>{
   const a=all[i];
   if(a?.status!=='fit'||a.q?.status!=='fit')return [];
   const name=homeName(a),details=detailsFor(project,a),has=k=>details.sections.some(s=>s.finish===k);
   const layout=[a.porch?'Covered porch':has('covered')?'Fixed covered porch':'No porch',has('patio')?'Open patio':'',a.garage,
    a.foundation&&a.foundation!=='Unspecified'?a.foundation:''].filter(Boolean).join(' · ');
   return [{ri,i,name,layout,lot:lotLabel(ri),highlight:i===highlight,chosen:a.chosen,key:a.key,ready:details.ready,art:drawing(a,details)}];
  });
 }
 function fresh(item){
  const next=options(item.ri).find(x=>x.i===item.i);
  return !!next&&next.ready===item.ready&&projectName===compact(project.name)&&next.key===item.key&&next.lot===item.lot&&
   next.name===item.name&&next.layout===item.layout&&JSON.stringify(next.art)===JSON.stringify(item.art);
 }
 function browse(ri,i,mode='lot',notice=''){
  if(!valid())return;
  const all=results.flatMap((_,r)=>options(r));
  const d=showModal('sq-dialog','Sales view'+(projectName?' · '+projectName:''),'<div class="sq-body"></div>');
  const body=d.querySelector('.sq-body');
  if(!all.length){
   body.innerHTML='<div class="sq-empty"><h2>No approved homes yet</h2><p>In Lot quantities, open Lot approvals on a lot and approve the layouts you want your sales team to offer.</p></div>';
   return;
  }
  let current=all.find(x=>x.ri===ri&&x.i===i)||all.find(x=>x.ri===ri&&x.chosen)||all.find(x=>x.ri===ri)||all[0];
  if(current.ri!==ri)notice='No approved homes on '+lots[ri]+'. Showing '+current.lot+'.';
  const get=k=>body.querySelector('[data-sales="'+k+'"]');
  function draw(focus){
   const {name,lot,art,ri,i,chosen,highlight}=current;
   const homes=unique(mode==='home'?all:all.filter(x=>x.ri===ri),'name');
   const parcels=unique(mode==='lot'?all:all.filter(x=>x.name===name),'ri');
   const layouts=all.filter(x=>x.ri===ri&&x.name===name);
   const field=(id,title,list,key,caption)=>`<label>${title}<select data-sales="${id}" ${list.length===1?'disabled':''}>${list.map(x=>
    `<option value="${esc(x[key])}" ${current[key]===x[key]?'selected':''}>${esc(caption(x))}</option>`).join('')}</select></label>`;
   const home=field('home','Home',homes,'name',x=>x.name);
   const parcel=field('lot','Lot',parcels,'ri',x=>x.lot);
   const variant=field('layout','Placement',layouts,'i',x=>x.layout+(layouts.filter(y=>y.layout===x.layout).length>1?' · Plan '+(x.i+1):''));
   body.innerHTML=`<section class="sq-stage">
    <div class="sq-caption"><h2>${esc(name)}</h2><span>${esc(lot)}</span></div>
    ${!current.ready?'<div class="sq-scene hd-pending"><strong>Check drawing</strong><p>Confirm the home details in Lot approvals before preparing a customer PDF.</p></div>':`<div class="sq-scene" role="img" aria-label="${esc(name+' on '+lot+(art.porch?' with covered porch':''))}">${lotThumbnail(art)}</div>`}
    ${art.distances.length?`<div class="sq-lines"><small>Home to property line</small><div>${art.distances.map(line=>`<span>${line.label}<b>${feet(line.feet)}</b></span>`).join('')}</div></div>`:''}
   </section>
   <section class="sq-panel">
    <div><h3>Approved homes & lots</h3><p>${mode==='lot'?'Pick a lot to see the homes you can offer.':'Pick a home to see the lots you can offer.'}</p></div>
    <div class="sq-mode" role="group" aria-label="Search by"><button data-sales="byLot" aria-pressed="${mode==='lot'}">By lot</button><button data-sales="byHome" aria-pressed="${mode==='home'}">By home</button></div>
    ${mode==='lot'?parcel+home:home+parcel}${variant}
    <div class="sq-meta"><span>${chosen?'Customer choice':'Approved'}${highlight?' · Worth a look':''}</span><small data-sales="note" role="status">${esc(notice)}</small></div>
    <div class="sq-actions"><button data-sales="pdf" class="lq-primary" ${current.ready?'':'disabled'}>Preview customer PDF</button>
    <button data-sales="keep" ${chosen?'disabled':''}>${chosen?'Choice recorded':data.held(ri)?'Replace customer choice':'Record customer choice'}</button></div>
   </section>`;
   function change(next,focus){
    if(!next)return;
    current=next;notice='';draw(focus);
   }
   get('byHome').onclick=()=>{mode='home';change(current,'byHome');};
   get('byLot').onclick=()=>{mode='lot';change(current,'byLot');};
   get('lot').onchange=e=>{
    const matches=all.filter(x=>x.ri===+e.target.value);
    change(matches.find(x=>x.name===name&&x.layout===current.layout)||matches.find(x=>x.name===name)||
     (mode==='lot'&&(matches.find(x=>x.chosen)||matches[0])),'lot');
   };
   get('home').onchange=e=>{
    const matches=all.filter(x=>x.name===e.target.value);
    change(matches.find(x=>x.ri===ri&&x.chosen)||matches.find(x=>x.ri===ri)||(mode==='home'&&matches[0]),'home');
   };
   get('layout').onchange=e=>change(layouts.find(x=>x.i===+e.target.value),'layout');
   get('pdf').onclick=()=>{
    if(!fresh(current)){get('note').textContent=conflict;return;}
    proof(ri,i,()=>browse(ri,i,mode));
   };
   get('keep').onclick=()=>{
    if(chosen)return;
    if(!fresh(current)){get('note').textContent=conflict;return;}
    const action=data.held(ri)?'Replace the saved customer choice':'Record the customer choice';
    if(!confirm(action+' for '+lot+'?\n'+name+' · '+current.layout+'\nThe estimate will follow this choice.'))return;
    if(!fresh(current)||!record(ri,i)){get('note').textContent=conflict;return;}
    browse(ri,i,mode,'Choice recorded. The estimate follows this placement.');
   };
   if(focus)get(focus)?.focus({preventScroll:true});
  }
  draw();
 }
 async function proof(ri,i,back){
  const item=options(ri).find(x=>x.i===i);
  if(!valid())return;
  const d=showModal('sq-proof','Customer PDF · Lot plan',`<div class="sq-proofpage"><canvas hidden aria-label="Customer PDF preview"></canvas>
    <span role="status">Preparing your PDF…</span></div>
    <div class="sq-toolbar"><button data-pdf="back">Back</button>
    <div><button data-pdf="share" hidden>Share PDF</button>
    <button data-pdf="save" class="lq-primary" disabled>Save PDF</button></div></div>`);
  const get=k=>d.querySelector('[data-pdf="'+k+'"]');
  get('back').onclick=back;
  const save=get('save'),share=get('share'),canvas=d.querySelector('canvas'),status=d.querySelector('[role=status]');
  const active=()=>valid()&&d.open&&save.isConnected;
  const error=message=>{canvas.hidden=true;save.disabled=share.disabled=true;status.hidden=false;status.textContent=message;};
  const check=()=>{
   if(!active())return false;
   if(item?.ready&&fresh(item))return true;
   error(conflict);return false;
  };
  if(!check())return;
  let job;
  try{
   const [{approvedPDF},reader]=await Promise.all([import('./takeoff-approved-pdf.mjs?v=r71a'),import('./takeoff-pdf.min.mjs')]);
   if(!check())return;
   const {name,lot,art}=item;
   const blob=await approvedPDF({project:projectName,lot,items:[{name,previews:[art]}]});
   if(!check())return;
   const title=[projectName,lot,name,art.porch||art.parts.some(p=>p.finish==='covered')?'Covered porch':'',art.parts.some(p=>p.finish==='patio')?'Open patio':''].filter(Boolean).join(' - ');
   const garageSide=item.art.parts.find(p=>p.kind==='garage');
   const axis=p=>p?.points.reduce((sum,pt)=>sum+pt[0],0)/p?.points.length;
   const side=axis(garageSide)-axis(item.art.parts.find(p=>p.kind==='body'));
   const suffix=Math.abs(side)>.01?(side>0?'-Right':'-Left'):'';
   const filename=title.replace(/[^\p{L}\p{N} -]+/gu,'').replace(/\s+/g,'-').replace(/-+/g,'-').slice(0,150)+suffix+'.pdf';
   // The screen, download and optional native share all use the very same PDF.
   reader.GlobalWorkerOptions.workerSrc=new URL('./takeoff-pdf.worker.min.mjs',import.meta.url).href;
   job=reader.getDocument({data:new Uint8Array(await blob.arrayBuffer()),isEvalSupported:false});
   const doc=await job.promise;
   if(!check())return;
   if(doc.numPages!==1)throw Error('Expected a single lot plan.');
   const page=await doc.getPage(1),viewport=page.getViewport({scale:2});
   if(!check())return;
   canvas.width=viewport.width;canvas.height=viewport.height;
   await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
   page.cleanup();
   if(!check())return;
   canvas.dataset.page='1';
   canvas.setAttribute('aria-label',title+' · Lot plan');
   canvas.hidden=false;status.hidden=true;save.disabled=false;
   save.onclick=()=>{if(check())download(filename,blob);};
   if(navigator.share&&navigator.canShare){
    const files=[new File([blob],filename,{type:'application/pdf'})];
    if(navigator.canShare({files})){
     share.hidden=false;
     share.onclick=async()=>{
      if(!check())return;
      try{await navigator.share({files});}
      catch(e){if(e.name!=='AbortError'&&active()){status.hidden=false;status.textContent='Sharing is unavailable here. Use Save PDF.';}}
     };
    }
   }
  }catch(e){
   if(active()&&save.disabled)error(e?.message?.startsWith('Check the community')?e.message:'The PDF preview could not be prepared. Check the placement and try again.');
  }finally{if(job)await job.destroy().catch(()=>{});}
 }
 return {browse,proof};
}
