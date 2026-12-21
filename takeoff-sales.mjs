import {mountSalesMap} from './takeoff-sales-map.mjs?v=r72';
import {statusLabels,statusOptions} from './takeoff-availability.mjs?v=r72';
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
// The PDF uses a street-facing frame. On the community map retain the exact
// approved sheet rings, and transform only the approach back into that frame.
function placement(a,details,scale){
 const {fit,pose}=a.candidate.t;
 if(!details.ready||!(scale>0)||fit.rings?.length!==details.shapes.length)return [];
 const angle=pose.angle*Math.PI/180,c=Math.cos(angle)/scale,s=Math.sin(angle)/scale;
 const project=([x,y])=>[pose.origin[0]+x*c-y*s,pose.origin[1]+x*s+y*c];
 const parts=details.shapes.map((part,j)=>({kind:part.finish||part.kind,points:fit.rings[j]}));
 return [...[a.q.drive,...a.q.walks].map(poly=>({kind:'paving',points:poly.map(project)})),
  ...parts.filter(p=>p.kind==='body'),...parts.filter(p=>p.kind!=='body')];
}
const unique=(list,key)=>[...new Map(list.map(it=>[it[key],it])).values()];
const conflict='This placement needs a fresh approval check. Reopen Lot quantities before preparing a PDF.';
const feet=n=>n.toLocaleString('en-US',{maximumFractionDigits:2})+' ft';

export function salesDesk({data,results,project,showModal,valid,download,record,changeStatus,batch}){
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
   return [{ri,i,name,layout,state:data.statusFor(ri),footprint:placement(a,details,data.rows[ri].scale),lot:lotLabel(ri),highlight:i===highlight,chosen:a.chosen,key:a.key,ready:details.ready,art:drawing(a,details)}];
  });
 }
 function fresh(item){
  const next=options(item.ri).find(x=>x.i===item.i);
  return !!next&&next.state===item.state&&next.ready===item.ready&&projectName===compact(project.name)&&next.key===item.key&&next.lot===item.lot&&
   next.name===item.name&&next.layout===item.layout&&JSON.stringify(next.art)===JSON.stringify(item.art);
 }
 function browse(ri,i,mode='lot',notice='',tab='map'){
  if(!valid())return;
  const all=results.flatMap((_,r)=>options(r));
  const d=showModal('sq-dialog sq-community','Sales view'+(projectName?' · '+projectName:''),'<div class="sq-body"></div>');
  const body=d.querySelector('.sq-body');
  if(!all.length){
   body.innerHTML='<div class="sq-empty"><h2>No approved homes yet</h2><p>Approve placements for this community to show them on the sales map.</p><button class="lq-primary" data-sales="batch">Approve lots</button></div>';
   body.querySelector('button').onclick=batch;
   return;
  }
  let current=all.find(x=>x.ri===ri&&x.i===i)||all.find(x=>x.ri===ri&&x.chosen)||all.find(x=>x.ri===ri)||
   all.find(x=>x.state==='available')||all[0];
  if(Number.isInteger(ri)&&current.ri!==ri)notice='No approved homes on '+lots[ri]+'. Showing '+current.lot+'.';
  const get=k=>body.querySelector('[data-sales="'+k+'"]');
  const approved=new Set(all.map(x=>x.ri));
  body.innerHTML=`<section class="sq-left">
   <div class="sq-mode sq-tabs" role="group" aria-label="View"><button data-sales="map">Community map</button><button data-sales="plan">Lot plan</button></div>
   <section class="sq-overview"><div class="sq-map"></div><div class="sq-key" aria-live="polite"></div></section>
   <section class="sq-stage" hidden></section>
  </section><section class="sq-panel"></section>`;
  const overview=body.querySelector('.sq-overview'),key=body.querySelector('.sq-key');
  const stage=body.querySelector('.sq-stage'),panel=body.querySelector('.sq-panel');
  let map;
  d.cleanup=()=>{map?.destroy();map=null;};
  const selectLot=(target,focus)=>{
   const matches=all.filter(x=>x.ri===target&&(mode==='lot'||x.name===current.name));
   change(matches.find(x=>x.name===current.name&&x.layout===current.layout)||matches.find(x=>x.chosen)||
    matches.find(x=>x.name===current.name)||matches[0],focus);
  };
  function change(next,focus){
   if(!next||!valid()||!body.isConnected)return;
   current=next;notice='';draw(focus);
  }
  function visual(){
   const {name,lot,art,ri}=current;
   const plan=tab==='plan';
   get('map').setAttribute('aria-pressed',String(!plan));
   get('plan').setAttribute('aria-pressed',String(plan));
   overview.hidden=plan;stage.hidden=!plan;
   if(plan){
    stage.innerHTML=`<div class="sq-caption"><h2>${esc(name)}</h2><span>${esc(lot)}</span></div>
     ${!current.ready?'<div class="sq-scene hd-pending"><strong>Check drawing</strong><p>Confirm the home details in Lot approvals before preparing a customer PDF.</p></div>':`<div class="sq-scene" role="img" aria-label="${esc(name+' on '+lot+(art.porch?' with covered porch':''))}">${lotThumbnail(art)}</div>`}
     ${art.distances.length?`<div class="sq-lines"><small>Home to property line</small><div>${art.distances.map(line=>`<span>${line.label}<b>${feet(line.feet)}</b></span>`).join('')}</div></div>`:''}`;
    return;
   }
   stage.replaceChildren();
   const matched=mode==='lot'?approved:new Set(all.filter(x=>x.name===name).map(x=>x.ri));
   const parcels=data.rows.map((r,j)=>({ri:j,name:r.lot.name,code:r.code,sheetIndex:r.sheetIndex,points:r.lot.points,
    status:data.statusFor(j),match:matched.has(j),footprint:j===ri?current.footprint:null,approved:approved.has(j),curbs:r.civil?.curbs}));
   key.innerHTML=`<strong>${mode==='home'?esc(name)+' · ':''}${matched.size} approved lot${matched.size===1?'':'s'}</strong><div>${
    Object.entries(statusLabels).map(([s,title])=>`<span data-state="${s}">${parcels.filter(x=>x.match&&x.status===s).length} ${title}</span>`).join('')}</div>`;
   if(!map)map=mountSalesMap(body.querySelector('.sq-map'),{lots:parcels,selected:ri,onSelect:target=>selectLot(target)});
   else map.update({lots:parcels,selected:ri});
  }
  for(const value of ['map','plan'])get(value).onclick=()=>{tab=value;visual();};
  function draw(focus){
   const {name,lot,ri,i,chosen,highlight,state,ready}=current;
   const homes=unique(mode==='home'?all:all.filter(x=>x.ri===ri),'name');
   const parcels=unique(mode==='lot'?all:all.filter(x=>x.name===name),'ri');
   const layouts=all.filter(x=>x.ri===ri&&x.name===name);
   const available=state==='available';
   const field=(id,title,list,key,caption)=>`<label>${title}<select data-sales="${id}" ${list.length===1?'disabled':''}>${list.map(x=>
    `<option value="${esc(x[key])}" ${current[key]===x[key]?'selected':''}>${esc(caption(x))}</option>`).join('')}</select></label>`;
   const home=field('home','Home',homes,'name',x=>x.name);
   const parcel=field('lot','Lot',parcels,'ri',x=>x.lot+(x.state!=='available'?' · '+statusLabels[x.state]:''));
   const variant=field('layout','Placement',layouts,'i',x=>x.layout+(layouts.filter(y=>y.layout===x.layout).length>1?' · Plan '+(x.i+1):''));
   const chips=mode==='lot'&&homes.length>1?`<div class="sq-homes" aria-label="Approved homes on ${esc(lot)}">${homes.map((x,j)=>`<button data-home="${j}" aria-pressed="${x.name===name}">${esc(x.name)}</button>`).join('')}</div>`:'';
   panel.innerHTML=`<div><h3>Approved homes & lots</h3><p>${mode==='lot'?'Choose a lot to see its approved homes.':'Choose a home to find its approved lots.'}</p></div>
    <div class="sq-mode" role="group" aria-label="Search by"><button data-sales="byLot" aria-pressed="${mode==='lot'}">By lot</button><button data-sales="byHome" aria-pressed="${mode==='home'}">By home</button></div>
    <div class="sq-pair">${mode==='lot'?parcel+home:home+parcel}</div>${chips}${variant}
    <div class="sq-stock"><label>Lot status<select data-sales="status" data-state="${state}">${statusOptions(state)}</select></label>
    <div class="sq-meta"><span>${chosen?'Customer choice':'Approved'}${highlight?' · Worth a look':''}</span></div></div>
    <small data-sales="note" role="status">${esc(notice||(!available?'This lot is '+state+'. New choices and sales PDFs are paused.':!ready?'Check drawing in Lot approvals to enable the customer PDF.':''))}</small>
    <div class="sq-actions"><button data-sales="pdf" class="lq-primary" ${ready&&available?'':'disabled'}>Preview customer PDF</button>
    <button data-sales="keep" ${chosen||!available?'disabled':''}>${chosen?'Choice recorded':data.held(ri)?'Replace customer choice':'Record customer choice'}</button></div>`;
   visual();
   get('byHome').onclick=()=>{mode='home';change(current,'byHome');};
   get('byLot').onclick=()=>{mode='lot';change(current,'byLot');};
   get('lot').onchange=e=>selectLot(+e.target.value,'lot');
   function pickHome(value){
    const matches=all.filter(x=>x.name===value);
    change(matches.find(x=>x.ri===ri&&x.chosen)||matches.find(x=>x.ri===ri)||
     (mode==='home'&&(matches.find(x=>x.state==='available')||matches[0])),'home');
   }
   get('home').onchange=e=>pickHome(e.target.value);
   for(const b of panel.querySelectorAll('[data-home]'))b.onclick=()=>pickHome(homes[+b.dataset.home].name);
   get('layout').onchange=e=>change(layouts.find(x=>x.i===+e.target.value),'layout');
   get('status').onchange=e=>{
    const next=e.target.value;
    e.target.value=state;
    if(!fresh(current)){get('note').textContent=conflict;return;}
    if(changeStatus(ri,next,state)){
     for(const x of all)if(x.ri===ri)x.state=next;
     notice=lot+' marked '+statusLabels[next]+'.'+(next==='available'?'':' New choices and sales PDFs are paused.');
     draw('status');
    }
   };
   get('pdf').onclick=()=>{
    if(!available||!ready||!fresh(current)){get('note').textContent=conflict;return;}
    proof(ri,i,()=>browse(ri,i,mode,'',tab));
   };
   get('keep').onclick=()=>{
    if(chosen||!available)return;
    if(!fresh(current)){get('note').textContent=conflict;return;}
    const action=data.held(ri)?'Replace the saved customer choice':'Record the customer choice';
    if(!confirm(action+' for '+lot+'?\n'+name+' · '+current.layout+'\nThe estimate will follow this choice.'))return;
    if(!fresh(current)||!record(ri,i)){get('note').textContent=conflict;return;}
    browse(ri,i,mode,'Choice recorded. The estimate follows this placement.',tab);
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
