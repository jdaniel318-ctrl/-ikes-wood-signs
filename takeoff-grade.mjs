import {haulDefaults,haulKeys,haulVolumes,exampleHaul} from './takeoff-haul.mjs?v=r41';
import {checkLand} from './takeoff-lot-balance.mjs?v=r41';
import {bindLots} from './takeoff-lot-view.mjs?v=r41';
import {planId,verifyGrid,gradeMatch,defaults,compare,gradeCSV} from './takeoff-grade-model.mjs?v=r41';
import {gradeMap} from './takeoff-grade-map.mjs?v=r41';
const n=(x,d=0)=>x.toLocaleString('en-US',{maximumFractionDigits:d,minimumFractionDigits:d});
const cy=x=>n(x)+' CY';
const acres=x=>n(x/43560,2)+' ac';
const btn=(attr,text)=>'<button type="button" '+attr+'>'+text+'</button>';
const sourceGroup=ids=>ids.map(k=>btn('data-source="'+k+'"','C-'+k)).join('');
const field=(name,label,min,max)=>'<label>'+label+'<input type="number" inputmode="decimal" name="'+name+'" min="'+min+'" max="'+max+'" step="any" required></label>';
function template(){
return `
 <div class="gb-topline"><h2>Earthwork</h2><span class="gb-tag">Planning estimate</span><span class="gb-area" data-g-area></span>
 <button type="button" data-g-export>Export grid CSV</button></div>
 <div class="gb-kpis" data-g-totals aria-live="polite"></div>
 <section class="qa-card gh-gate">
  <div class="gb-head"><h3>Loose dirt by truck</h3><span class="gb-tag" data-gh-status>Example factors</span></div>
  <div class="gh-lines">
    <div class="gh-one">
     <div class="gb-fields">${field('looseIn','Loose CY per compacted CY',.01,10)}${field('loadIn','Loose CY per load in',.01,500)}</div>
     <p data-gh-in></p>
    </div>
    <div class="gh-one">
     <div class="gb-fields">${field('looseOut','Loose CY per bank CY',.01,10)}${field('loadOut','Loose CY per load out',.01,500)}</div>
     <p data-gh-out></p>
    </div>
  </div>
  <p class="gh-alert" role="alert"></p>
  <details><summary>What the trucks carry</summary>
   <p>Incoming trucks deliver loose dirt. The crew places and compacts it on site. The default example turns 1.25 loose yards into 1 compacted yard. Each bank yard leaving the cut expands to 1.20 loose yards in the outbound example.</p>
   <p>Confirm both factors and the actual loose payload in each direction with your dirt contractor. Use effective payload for this material and moisture. Each partial load counts once. No backhaul credit is assumed.</p>
   <p>C-1 notes 16 and 18 call for approval of embankment reuse and borrow pits, and address replacement of wet plastic soils. Specified density percentages do not determine truck yield.</p>
   <div class="gb-links">${sourceGroup([1])}</div>
  </details>
 </section>
 <div class="gb-layout">
  <section class="qa-card gb-plan">
   <div class="gb-head"><h3>Grade comparison</h3>
    <select data-g-street aria-label="Zoom to street area" hidden></select>
    <div class="gb-switch" role="group" aria-label="Map layer">
     <button type="button" data-g-layer="diff" aria-pressed="true">Cut &amp; fill</button>
     <button type="button" data-g-layer="existing" aria-pressed="false">Existing</button>
     <button type="button" data-g-layer="proposed" aria-pressed="false">Proposed</button>
    </div>
    <button type="button" data-g-full aria-haspopup="dialog">Full screen</button>
   </div>
   <div class="gb-frame">
    <canvas aria-label="Berkley grade map. Tap to inspect grades. In full screen, use two fingers to zoom or turn the plan."></canvas>
    <button type="button" data-g-angle hidden aria-label="Reset rotation" title="Reset rotation"></button>
    <div class="gb-zoom"><button type="button" aria-label="Zoom in" data-g-scale="+">+</button><button type="button" aria-label="Zoom out" data-g-scale="-">−</button><button type="button" data-g-scale="all">Fit</button></div>
   </div>
   <div class="gb-key"></div><div class="gb-read" aria-live="polite"></div>
  </section>
  <section class="qa-card gb-adjust">
   <div class="gb-head"><h3>On-site reuse</h3><button type="button" data-g-reset>Reset</button></div>
   <label class="gb-choice">Compare existing ground to
    <select name="surface"><option value="sub">Road &amp; sidewalk subgrade</option><option value="finish">Proposed finish grade</option></select>
   </label>
   <div class="gb-fields">${field('usable','Usable cut · %',0,100)}${field('yield','Bank to fill · %',.01,200)}</div>
   <p>At 90% yield, 100 usable bank CY make 90 compacted CY of fill.</p>
   <div class="gb-result" data-g-reuse></div>
   <details class="gb-options">
    <summary>Stripping &amp; coverage</summary>
    ${field('strip','Net strip not replaced · in',0,36)}
    <p>Applies uniformly across included cells. Stripped soil is held on site and excluded from reusable cut and haul.</p>
    <label class="gb-check"><input type="checkbox" name="dense"> Exclude sparse and perimeter cells</label>
   </details>
   <div class="gb-error" role="alert"></div>
   <button type="button" data-g-apply>Review in estimate →</button>
   <small>Only saved quantities affect pricing.</small>
  </section>
 </div>
 <dialog class="gb-wide" aria-label="Berkley grade comparison"></dialog>
 <section class="qa-card lb-panel"></section>
 <section class="qa-card gb-profile"></section>
 <section class="qa-card gb-breakdown"><div class="gb-head"><h3>Earthwork by nearest street</h3><button type="button" data-g-scale="all">Show all</button></div>
  <p>Tap a row to see its map, lots and profile. Each cell belongs to one street area. Surplus can move between areas before off-site haul.</p>
  <div class="gb-scroll"><table><thead><tr><th>Street area</th><th>Compared</th><th>Cut · CY</th><th>Fill · CY</th><th>Balance · CY</th></tr></thead><tbody></tbody><tfoot></tfoot></table></div>
 </section>
 <section class="qa-card gb-basis">
  <h3>From finish grade to dirt</h3><div class="gb-math"></div>
  <p>Full reuse at 100% yield assumes one bank yard makes one compacted yard. Soil tests and field conditions determine actual reuse. The remaining compacted shortfall sets the amount of loose dirt to deliver. All surplus and unusable bank cut is assumed to leave in loose loads.</p>
  <p class="gb-flag"><b>Check before bidding</b> · At the Zelkova turnaround, C-9 and C-22 differ by up to about 1.3 ft near station 16+10. The model uses the profile at the centerline. Confirm surfacing and the Hackberry Court / Drive section. Verify wet or unsuitable soils, stripping and previous work.</p>
  <details><summary>Coverage, method &amp; plan sheets</summary><div data-g-details></div>
  <b>Existing contours &amp; profiles</b><div class="gb-links">${sourceGroup([17,21,22,23])}</div>
  <b>Proposed grading &amp; disturbance</b><div class="gb-links">${sourceGroup([8,9,10,13,14])}</div>
  <b>Section depths &amp; footprints</b><div class="gb-links">${sourceGroup([3,4,5,24])}</div>
  </details>
 </section>`;
}
const stat=(title,count,unit,cls='',type='CY')=>'<div class="gb-stat '+cls+'"><span>'+title+'</span><strong>'+n(count)+' <small>'+type+'</small></strong><span>'+unit+'</span></div>';
function show(root,g,state,apply,download){
 root.innerHTML=template();
 const $=s=>root.querySelector(s),all=s=>root.querySelectorAll(s);
 const map=gradeMap(root,g);
 const lots=bindLots($('.lb-panel'),$('.gb-profile'),g,download);
 let last=null;
 const pane=$('.gb-plan'),screen=$('.gb-wide'),toggle=$('[data-g-full]'),street=$('[data-g-street]');
 const anchor=document.createElement('div');
 anchor.setAttribute('aria-hidden','true');
 street.replaceChildren(new Option('All streets','-1'),...g.labels.map((label,i)=>new Option(label,i)));
 street.oninput=e=>e.stopPropagation();
 street.onchange=e=>{
  e.stopPropagation();
  if(!last)return;
  const zone=Number(street.value);
  if(zone<0)map.scale('all');else map.zone(zone);
  lots.zone(zone);
 };
 // Keep the live canvas, probe and layer. The spacer holds the user's scroll
 // position while the system dialog puts the plan above the navigation rail.
 function endScreen(restore=true){
  if(pane.parentElement!==screen)return;
  window.removeEventListener('message',onBack,true);
  window.removeEventListener('keydown',onEscape,true);
  if(screen.open)screen.close();
  anchor.replaceWith(pane);street.hidden=true;
  toggle.textContent='Full screen';toggle.setAttribute('aria-haspopup','dialog');
  if(restore){
   map.screen(false);
   toggle.focus({preventScroll:true});
  }
 }
 function onBack(e){
  if(e.origin!==location.origin||e.source!==window.parent||e.data!=='request-takeoff-close')return;
  e.stopImmediatePropagation();endScreen();
 }
 function onEscape(e){
  if(e.key!=='Escape'||e.defaultPrevented)return;
  e.preventDefault();e.stopImmediatePropagation();endScreen();
 }
 screen.oncancel=e=>{e.preventDefault();endScreen();};
 screen.onclose=()=>{if(!screen.open)endScreen();};
 toggle.onclick=()=>{
  if(screen.open){endScreen();return;}
  if(!last||root.hidden||!pane.isConnected)return;
  anchor.style.height=pane.getBoundingClientRect().height+'px';
  pane.before(anchor);
  screen.append(pane);street.hidden=false;
  toggle.textContent='Done';toggle.removeAttribute('aria-haspopup');
  screen.showModal();
  map.screen(true);toggle.focus({preventScroll:true});
  window.addEventListener('keydown',onEscape,true);
  window.addEventListener('message',onBack,true);
 };
 const ctrl=k=>$('[name="'+k+'"]');
 const read=()=>({...Object.fromEntries(haulKeys.map(k=>[k,ctrl(k).valueAsNumber])),subgrade:ctrl('surface').value==='sub',strip:ctrl('strip').valueAsNumber,
    dense:ctrl('dense').checked,usable:ctrl('usable').valueAsNumber,yield:ctrl('yield').valueAsNumber});
 function populate(){
  for(const k of ['strip','usable','yield',...haulKeys])ctrl(k).value=state[k];
  ctrl('surface').value=state.subgrade?'sub':'finish';
  ctrl('dense').checked=state.dense;
 }
 function paint(){
  const options=read();
  try{
   const m=compare(g,options);
   Object.assign(state,options);
   last=m;
   $('.gb-error').textContent='';$('.gh-alert').textContent='';
  }catch(err){
   last=null;$('.gb-error').textContent=err.message;$('.gh-alert').textContent=err.message;
  }
  for(const b of all('[data-g-apply],[data-g-export]'))b.disabled=!last;
  root.classList.toggle('gb-invalid',!last);
  if(!last){$('[data-gh-in]').textContent='';$('[data-gh-out]').textContent='';$('[data-gh-status]').textContent='Check inputs';$('[data-g-area]').textContent='';$('[data-g-totals]').textContent='Comparison paused. Check the highlighted assumptions.';return;}
  const m=last;
  $('[data-g-area]').textContent='Berkley · '+acres(m.area)+' compared';
  const qty=x=>x.toLocaleString('en-US',{maximumFractionDigits:4});
  const cap=(count,size)=>n(count)+' load'+(count===1?'':'s')+' at '+qty(size)+' CY capacity';
  $('[data-g-totals]').innerHTML=stat('Bring in',m.inLCY,cap(m.inLoads,options.loadIn),'gb-import','loose CY')+
   stat('Haul off',m.outLCY,cap(m.outLoads,options.loadOut),'gb-export','loose CY')+
   stat('Cut',m.cut,'Before excavation','gb-cut','bank CY')+
   stat('Fill',m.fill,'Compacted on site','gb-fill');
  $('[data-gh-status]').textContent=exampleHaul(options)?'Example factors & loads':'Editable assumptions';
  $('[data-gh-in]').innerHTML='<b>In</b> · '+n(m.importCY)+' CY needed after compaction × '+qty(options.looseIn)+' = <b>'+n(m.inLCY)+' loose CY</b>';
  $('[data-gh-out]').innerHTML='<b>Out</b> · '+n(m.exportCY)+' bank CY leaving × '+qty(options.looseOut)+' = <b>'+n(m.outLCY)+' loose CY</b>';
  $('[data-g-reuse]').innerHTML='<b>'+cy(m.reused)+'</b> of fill supplied on site'+
    '<div><i style="width:'+Math.min(100,m.fill?100*m.reused/m.fill:0)+'%"></i></div>'+
    n(m.fill?100*m.reused/m.fill:0,1)+'% of fill from excavated soil';
  const row=(title,z)=>'<tr>'+title+'<td>'+acres(z.area)+'</td><td>'+n(z.cut)+'</td><td>'+n(z.fill)+'</td><td class="'+(z.fill>=z.cut?'gb-plus':'gb-minus')+'">'+n(Math.abs(z.fill-z.cut))+(z.fill>=z.cut?' fill':' cut')+'</td></tr>';
  $('.gb-breakdown tbody').innerHTML=m.zones.map((z,i)=>row('<th>'+btn('data-g-zone="'+i+'"',g.labels[i]+' ›')+'</th>',z)).join('');
  $('.gb-breakdown tfoot').innerHTML=row('<th>Compared area</th>',m);
  $('.gb-math').innerHTML=[['Finish grade deficit',m.finishNet],['Pavement & stone',-m.road],['Walks & stone',-m.walk],['Subgrade deficit',m.netSub]].map(([s,x])=>'<div>'+s+'<b>'+cy(x)+'</b></div>').join('')+
    '<p>Before soil losses and stripping. '+(m.strip?'Current net stripping adds '+cy(m.strip)+'. ':'')+'One inch across the compared area changes the balance by about '+cy(m.area/324)+'.</p>';
  $('[data-g-details]').innerHTML='<p>Berkeley Estates, Section Three · March 24, 2022 revision. C-13/14 disturbance outline measures 23.78 ac against approximately 24 ac noted. Excluded the 0.70 ac temporary stockpile and '+acres(m.gap)+' beyond 125 ft of grade data. '+acres(m.sparse)+' of edge or sparse ground '+(state.dense?'excluded.':'included.')+' Sparse means outside the contour and profile footprint or more than 75 ft from a surface sample.</p>'+
    '<p>Two triangulated surfaces use existing contours from C-17 with C-23 frontage grades, proposed contours from C-8–10, and C-21/22 profiles. Contour fragments use matching ends and adjacent elevations. Assumed tie to existing at the work limit where design points are over 12 ft away. C-21/22 center and side profiles checked the existing surface at '+n(g.profiles[0])+' points before inclusion. Mean absolute difference was about 0.03 ft. These are plan checks, not field measurements.</p>'+
    '<p>'+n(m.count)+' cells on a 5 ft grid, clipped once at the boundary. Proposed minus existing in feet × area in SF ÷ 27 yields CY. Positive cells need fill. Negative cells create cut. Section allowances use C-4/5 pavement and walks. C-3 pavement depths are 10½ in for Cypress and 11 in elsewhere. C-24 walks include 4 in of concrete and 4 in of stone. Partial cells use the actual fraction covered.</p>'+
    '<p>Excludes building pads, foundation excavation, driveways, additional curb and ramp excavation, trenches, rock, undercut, temporary erosion work, swell and prior grading. The plan comparison applies only to this matched drawing set. Confirm against current survey, grading surfaces and geotechnical recommendations before ordering fill.</p>';
  map.refresh(options);lots.refresh(options,m);
 }
 populate();paint();
 root.oninput=e=>{if(e.target.matches('input,select'))paint();};
 root.onchange=e=>{if(e.target.matches('input,select'))paint();};
 root.onclick=e=>{
  const b=e.target.closest('button');if(!b||root.hidden)return;
  if(b.hasAttribute('data-g-reset')){Object.assign(state,defaults());populate();paint();}
  if(b.hasAttribute('data-g-apply')&&last)apply({...state},last);
  if(b.hasAttribute('data-g-export')&&last)download('Berkley-LooseHaul-R41.csv',new Blob([gradeCSV(g,state,last)],{type:'text/csv;charset=utf-8'}));
  if(!last)return;
  if(b.dataset.gLayer)map.layer(b.dataset.gLayer);
  if(b.dataset.gScale){map.scale(b.dataset.gScale);if(b.closest('.gb-breakdown'))lots.zone(-1);}
  if(b.dataset.gZone!=null){lots.zone(+b.dataset.gZone);map.zone(+b.dataset.gZone);$('.gb-plan').scrollIntoView({block:'nearest'});}
 };
 return {close(){endScreen(false);map.close();lots.close();}};
}
let grid;
async function load(){
 return grid??=fetch(new URL('./takeoff-berkley-grades.json?v=r41',import.meta.url)).then(r=>{
  if(!r.ok)throw Error('Grid unavailable');return r.json();
 }).then(verifyGrid).then(checkLand).catch(e=>{grid=null;throw e;});
}
export function gradeView(root,host,apply){
 let lastProject,rev,previousWork,token=0,map,state=defaults();
 function restore(p){
  const d=p?.estimatePricing?.siteWork;
  const config=d?.gradeComparison;
  if(!d)return defaults();
  let factors=Object.fromEntries(haulKeys.map(k=>[k,d[k]]));
  try{haulVolumes({importCY:0,exportCY:0},factors);}
  catch{factors=haulDefaults();}
  const setup={...defaults(),...factors};
  if(d.method!=='direct'||config?.plan!==planId||config.cut!==d.cut||config.fill!==d.fill)return setup;
  const {strip,dense,subgrade}=config;
  const usable=d.usable,yieldFactor=d.yield;
  if(typeof dense!=='boolean'||typeof subgrade!=='boolean'||![strip,usable,yieldFactor].every(Number.isFinite)||strip<0||strip>36||usable<0||usable>100||yieldFactor<.01||yieldFactor>200)return setup;
  return {...factors,subgrade,dense,strip,usable,yield:yieldFactor};
 }
 function leave(project,ticket){
  const saved=project?.estimatePricing?.siteWork;
  if(lastProject!==project||rev!==ticket||previousWork!==saved){lastProject=project;rev=ticket;previousWork=saved;state=restore(project);}
  token++;map?.close();map=null;root.oninput=root.onchange=root.onclick=null;root.replaceChildren();
 }
 async function open(project,basis,loading,ticket){
  leave(project,ticket);
  if(loading){root.textContent='Matching grading sheets…';return;}
  if(!gradeMatch(basis)){
   root.innerHTML='<section class="qa-card gb-basis"><h3>Grade comparison unavailable</h3><p>This comparison needs the matching Berkley 26-sheet plan set with grading, profile and disturbance sheets intact. Other projects can still use grading areas or known volumes in Estimate → Earthwork &amp; site.</p>'+btn('data-scope="estimate"','Open estimate')+'</section>';return;
  }
  const id=token;
  root.textContent='Comparing existing and proposed grades…';
  try{
   const g=await load();
   if(id!==token||host.project()!==project||root.hidden)return;
   map=show(root,g,state,apply,host.download);
  }catch(e){
   if(id===token)root.innerHTML='<section class="qa-card gb-basis"><h3>Grade comparison could not load</h3><p>Check that the complete R41 update is available.</p>'+btn('id="gbRetry"','Retry')+'</section>';
   root.querySelector('#gbRetry')?.addEventListener('click',()=>open(project,basis,false,ticket));
  }
 }
 return {open,leave};
}
