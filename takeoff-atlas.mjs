import {gradeView} from './takeoff-grade.mjs?v=r38';
import {renderReconciliation,reconciliationCSV} from './takeoff-reconcile.mjs?v=r38';
import {planExplorer} from './takeoff-map.mjs?v=r38';
import {labels,units,utilityPages,pendingStreet,makeBooks} from './takeoff-ledger.mjs?v=r38';
import {el,sheetDescription} from './takeoff-drawings.mjs?v=fieldbook27';
import {atlasBasis,sheetImage} from './takeoff-atlas-source.mjs?v=r38';
import {scheduledFootprints} from './takeoff-atlas-math.mjs?v=r38';
import {renderEstimate,bindEstimate,estimateModel} from './takeoff-estimate.mjs?v=r38';

const $=id=>document.getElementById(id);
const fmt=n=>n==null?'Pending':n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const esc=s=>String(s??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const tabs={home:'Overview',walk:'Sidewalks & ramps',pave:'Asphalt',curb:'Curb & gutter',utility:'Utilities',grade:'Earthwork',estimate:'Estimate'};
const systems={water:'Water',sanitary:'Sanitary',storm:'Storm'};
const systemPages={water:6,sanitary:7,storm:8};
const courses=[['surface','SM-9.5A surface'],['base','BM-25.0 asphalt base'],['stone','21B aggregate base']];
const crops={3:[392,100,1928,1090],4:[805,570,678,425],6:[1240,592,660,420],7:[330,760,670,420],8:[1300,240,670,420],24:[1871,568,419,236]};
const icons={home:'▦',walk:'╱',pave:'▱',curb:'∥',utility:'⌘',street:'↗'};
const svgNS='http://www.w3.org/2000/svg';
function svgNode(tag,attrs){
 const n=document.createElementNS(svgNS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n;
}
function textRow(a,b){return '<div class="qa-kv"><span>'+esc(a)+'</span><strong>'+esc(b)+'</strong></div>';}
function panel(title,body){return '<section class="qa-card"><h3>'+esc(title)+'</h3>'+body+'</section>';}
function detail(title,body){return '<details class="qa-card"><summary>'+esc(title)+'</summary>'+body+'</details>';}
function table(head,rows){
 return '<div class="qa-table-scroll"><table><thead><tr>'+head.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+
 rows.map(row=>'<tr>'+row.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
const note=s=>'<p class="qa-note">'+esc(s)+'</p>';
function card(key,title,metric,caption,badge,clickable=true){
 const tag=clickable?'button':'section',attr=clickable?' type="button" data-scope="'+key+'"':'';
 return '<'+tag+attr+' class="qa-card qa-metric qa-'+key+'"><span class="qa-cardhead"><i aria-hidden="true">'+(icons[key]||icons.utility)+'</i><b>'+esc(title)+'</b>'+
 (clickable?'<span aria-hidden="true" class="qa-chevron">›</span>':'')+'</span><strong class="qa-number">'+esc(metric)+'</strong><span class="qa-foot"><span>'+esc(caption)+'</span><em>'+esc(badge)+'</em></span></'+tag+'>';
}
const unit=(v,u)=>v==null?'Pending':(u==='EA'?v:fmt(v))+' '+u;
const pointsAttr=points=>points.map(p=>p.join(',')).join(' ');
export function quantitiesAtlas(host){
 const root=$('qaAtlas'),rail=$('qaRail'),more=$('qaMore'),map=$('qaMap'),streets=$('qaStreets');
 const grade=$('qaGrade');
 const grades=gradeView(grade,host,(o,m)=>{
  if(!measuredInput()||project!==host.project()||tab!=='grade'||loading)return;
  navigate('estimate');
  estimate.querySelector('[data-ed-tool="site"]').click();
  const form=estimate.querySelector('[data-site-edits]');
  const values={cut:m.cut.toFixed(4),fill:m.fill.toFixed(4),method:'direct',usable:o.usable,yield:o.yield,
   looseIn:o.looseIn,looseOut:o.looseOut,loadIn:o.loadIn,loadOut:o.loadOut,
   source:'Berkley R38 · '+(o.subgrade?'Road + walk subgrade':'Finish grade')+' · '+(m.area/43560).toFixed(2)+' ac · '+o.strip+' in net strip · C-8–10, 13–14, 17, 21–23 · Planning only'};
  form.gradeComparison={plan:basis.gradeHash,cut:Number(values.cut),fill:Number(values.fill),strip:o.strip,subgrade:o.subgrade,dense:o.dense};
  for(const [k,v] of Object.entries(values))form.elements.namedItem(k).value=v;
  form.elements.namedItem('edits').dispatchEvent(new Event('input',{bubbles:true}));
  form.querySelector('[data-sw-status]').textContent='Comparison loaded for review. Save site quantities to replace the prior earthwork basis. Other site inputs are retained.';
  form.querySelector('.sw-head').scrollIntoView({block:'start'});
 });
 const estimate=$('qaEstimate'),scopeResults=$('qaScopeResults');
 // iPad Safari can leave focus on the document when a button is tapped.
 let editAnchor=null,refreshAfterEntry=false,displayedEstimate=null,estimateReturn=null;
 const hasDraft=()=>!!estimate.querySelector('.ed-dashboard[data-draft]');
 const guardDraft=()=>tab==='estimate'&&estimate.querySelector('.ed-dashboard')?.guardDraft?.();
 // A route change can arrive before an iPad keyboard dismisses the current input.
 document.addEventListener('click',e=>{
  if(document.body.dataset.acornPage!=='quantity')return;
  if(e.target.closest('#qaNav [data-scope],#acRail [data-route],#fbTools,#qaRetry')&&guardDraft()){
   e.preventDefault();e.stopImmediatePropagation();
  }
 },true);
 function rememberAnchor(event){
  editAnchor=event.target.closest('form[data-rate-key], [data-allowance-form], [data-allowance-toggle], [data-paving-method], [data-est-group], [data-est-section]');
 }
 for(const event of ['pointerdown','focusin','submit'])estimate.addEventListener(event,rememberAnchor,true);
 estimate.addEventListener('focusout',()=>requestAnimationFrame(()=>{
  if(refreshAfterEntry&&tab==='estimate'&&!hasDraft()&&!estimate.contains(document.activeElement))render(true);
 }));
 const backEstimate=el('button','← Back to estimate');
 backEstimate.type='button';backEstimate.id='qaBackEstimate';backEstimate.hidden=true;
 $('qaToolbar').append(backEstimate);
 const nav=$('qaNav');nav.replaceChildren(...Object.entries(tabs).map(([key,title])=>{
  const b=el('button',title);b.type='button';b.dataset.scope=key;return b;
 }));
 let project=null,summary=null,concrete=null,basis=null,tab='home',system='water',selected='',focusMark=null,loading=false,error='',ticket=0;
 let sourceSnapshot=[],sheetSnapshot=[],books=null,runId='',mapPage=null,localSheet=null,evidenceKey=0,activeSheet=null,mapToken=0;
 let renderedSheet=null,renderedCrop='',lastImage=null;
 const sheetFor=n=>basis?.sources.get(n);
 const viewer=planExplorer(map,{
  street(name){resetView();selected=name;render()},
  scope(k){navigate(utilityPages[k]?'utility':k,utilityPages[k]?k:null)},
  compare(k,id){
   if(!utilityPages[k])return;
   tab='utility';system=k;runEvidence(id,!!estimateReturn);
  },
  flags(k,name){
   resetView();tab=utilityPages[k]?'utility':k;if(utilityPages[k])system=k;
   selected=name||'';render();
   const c=more.querySelector('.qa-checks');
   if(c){c.open=true;c.scrollIntoView({block:'start'})}
  }
 });
 function measuredInput(){
  return project.sources.length===sourceSnapshot.length&&project.sources.every((s,i)=>sourceSnapshot[i][0]===s&&sourceSnapshot[i][1]===s.data)
   &&project.sheets.length===sheetSnapshot.length&&project.sheets.every((s,i)=>sheetSnapshot[i][0]===s&&sheetSnapshot[i][1]===s.page&&sheetSnapshot[i][2]===s.source);
 }
 function resolveSources(){
  const p=project,rev=++ticket;basis=null;books=null;error='';loading=true;renderedSheet=null;lastImage=null;
  sourceSnapshot=p.sources.map(s=>[s,s.data]);sheetSnapshot=p.sheets.map(s=>[s,s.page,s.source]);
  atlasBasis(p).then(result=>{
   if(rev!==ticket||p!==host.project())return;
   basis=result;loading=false;if(document.body.dataset.acornPage==='quantity')host.refresh();
  }).catch(()=>{if(rev===ticket){loading=false;error='Could not verify the plan sources.';if(document.body.dataset.acornPage==='quantity')render(true);}});
 }
 function update(p,report,checkedConcrete){
  const changed=p!==project;
  if(changed){viewer.reset();estimateReturn=null;displayedEstimate=null;project=p;tab='home';system='water';selected='';focusMark=null;streets.open=false;}
  books=null;if(changed){localSheet=null;resetView();}summary=report;concrete=checkedConcrete;
  if(changed||!measuredInput())resolveSources();
  // Sheet verification may finish while a rate or a source is being typed.
  if(!changed&&tab==='estimate'&&(hasDraft()||estimate.contains(document.activeElement)&&document.activeElement.closest('form'))){
   refreshAfterEntry=true;return;
  }
  render(!changed);
 }
 const active=()=>tab==='utility'?system:tab;
 const book=()=>books[active()];
 const measuredName=m=>String(m.street||m.tag||'').trim().toLowerCase();
 function manualFor(k){
  const group=books[k]?.manual;
  if(!group||!selected)return group;
  const features=group.features.filter(f=>selected===pendingStreet?!books[k].rows.has(f.m.tag):measuredName(f.m)===selected.toLowerCase());
  return features.length?{...group,features,value:features.reduce((v,f)=>v+f.value,0)}:null;
 }
 function rowValue(b,field='qty'){return selected?b.rows.get(selected)?.[field]:field==='qty'?b.total:field==='ea'?b.ramps:b.area;}
 function resetView(){focusMark=null;runId='';mapPage=null;localSheet=null;evidenceKey++;$('qaEvidence').hidden=true;streets.open=false;}
 function sourceButton(n,label){return sheetFor(n)?'<button type="button" class="qa-link" data-source="'+n+'">'+esc(label||'Open C-'+n)+'</button>':'';}
 const localFmt=(n,u)=>n==null?'Pending':unit(n,u);
 function estimateCard(k,title,clickable){
  const b=books[k];return card(k,title,localFmt(rowValue(b),b.unit),selected||'Whole job',b.basis,clickable);
 }
 function makeOverview(){
  const w=books.walk;
  let html=card('walk',tabs.walk,localFmt(rowValue(w),'LF'),rowValue(w,'ea')==null?'Sidewalk takeoff pending':rowValue(w,'ea')+' accessible ramps',w.basis);
  html+=estimateCard('pave','Asphalt',true)+estimateCard('curb','Curb & gutter',true);
  html+='<button type="button" class="qa-card qa-utility" data-scope="utility"><span class="qa-cardhead"><i>⌘</i><b>Utilities</b><span class="qa-chevron">›</span></span><span class="qa-systems">'+
   Object.entries(systems).map(([k,name])=>'<span>'+name+'<b>'+localFmt(rowValue(books[k]),'LF')+'</b></span>').join('')+'</span><span class="qa-foot">'+(selected?esc(selected):'Community pipe totals')+'</span></button>';
  return html;
 }
 function makeStreets(){
  const keys=tab==='home'?Object.keys(books):[active()];
  const names=[...new Set(keys.flatMap(k=>[...books[k].rows.keys()]))].sort((a,b)=>(a===pendingStreet)-(b===pendingStreet)||a.localeCompare(b));
  const box=$('qaStreetRows');
  $('qaStreetTitle').textContent=tab==='home'?'Job quantities by street':(labels[active()]+' by street');
  if(!names.length){box.replaceChildren(el('p','Street quantities will appear with the first measured or scheduled item.','qa-note'));$('qaStreetNote').textContent='';return;}
  const multi=tab==='home';
  if(multi){
   box.innerHTML='<div class="qa-table-scroll"><table class="qa-ledger"><thead><tr><th>Street</th>'+keys.map(k=>'<th>'+esc(k==='walk'?'Sidewalk':labels[k])+'<small>'+books[k].unit+'</small></th>').join('')+'<th>Ramps<small>EA</small></th></tr></thead><tbody>'+
    names.map(n=>'<tr><th><button type="button" class="qa-link" data-street="'+esc(n)+'">'+esc(n)+'</button></th>'+keys.map(k=>'<td>'+ (books[k].rows.has(n)?fmt(books[k].rows.get(n).qty):'—')+'</td>').join('')+'<td>'+(books.walk.ramps==null?'—':books.walk.rows.get(n)?.ea??'—')+'</td></tr>').join('')+
    '<tr class="qa-total"><th>Job total</th>'+keys.map(k=>'<td>'+fmt(books[k].total)+'</td>').join('')+'<td>'+(books.walk.ramps??'—')+'</td></tr></tbody></table></div>';
  }else{
   const b=book();
   box.replaceChildren(...[...b.rows.values()].map(r=>{
    const btn=el('button',null,'qa-streetrow');btn.type='button';btn.dataset.street=r.name;
    const terms=[unit(r.qty,b.unit)];
    if(active()==='walk'){if(b.area!=null)terms.push(unit(r.sf,'SF'));if(b.ramps!=null)terms.push(r.ea+' ramps');}
    if(b.pipes.length)terms.push(b.pipes.filter(p=>p.street===r.name).length+' runs');
    btn.append(el('strong',r.name),el('span',terms.join(' · ')),el('b','›'));return btn;
   }));
   const total=el('div',null,'qa-kv qa-total');total.append(el('strong','Job total'),el('b',localFmt(b.total,b.unit)+(active()==='walk'&&b.ramps!=null?' · '+b.ramps+' ramps':'')));box.append(total);
  }
  $('qaStreetNote').textContent=active()==='walk'?'Shared ramps count once under the first street in their saved intersection label.':multi?'Each column totals its own unit. A dash means no quantity is assigned.':'Street subtotals include any footage or area still awaiting a street assignment.';
 }
 function densityControls(){
  return detail('Compacted material densities',note('Use the supplier’s compacted density to estimate US short tons.')+'<form class="qa-density" data-mix-densities>'+courses.map(([k,name])=>'<label>'+name+'<input inputmode="decimal" type="number" min="0.01" step="any" name="'+k+'" value="'+(Number.isFinite(project.takeoffMixDensities?.[k])?project.takeoffMixDensities[k]:'')+'" placeholder="lb/ft³"></label>').join('')+'<button type="submit">Save densities</button></form>');
 }
 function roadCourses(all=false){
  const b=books.pave,sections=sheetFor(3)?basis.data.sections:[];
  if(!sections.length||!b.rows.size)return null;
  const totals=[0,0,0],rows=[];let pending=0,provisional=0;
  if(b.basis==='Saved measurements'){
   const covered=scheduledFootprints(all?b.manual:manualFor('pave'),sections);
   if(!covered.footprints.length)return null;
   for(const {m,value,section} of covered.footprints){
    rows.push([m.tag||'Saved footprint',value,section,section?'Assigned':'Section needed']);
   }
  }else for(const r of b.rows.values()){
   if(!all&&selected&&selected!==r.name)continue;
   const alias=r.name==='Hackberry Drive',name=alias?'Hackberry Court':r.name;
   const section=sections.find(v=>v.street===name);if(alias)provisional+=r.qty;
   rows.push([r.name,r.qty,section,alias?'Provisional':section?'Scheduled':'Section needed']);
  }
  let coveredArea=0;
  for(const [,v,s] of rows){if(!s){pending+=v;continue;}coveredArea+=v;s.depths.forEach((d,i)=>{totals[i]+=v*d/324;});}
  return {totals,rows,pending,provisional,coveredArea};
 }
 function roadDetails(){
  const b=book(),q=active()==='pave'?roadCourses():null;
  let html=panel('Measurement basis',note(b.coverage||'A calibrated layout or a saved measurement is needed.'));
  if(q){
   html=panel('Paving materials',table(['Course','Compacted volume','Estimated weight'],courses.map(([k,name],i)=>{
    const density=project.takeoffMixDensities?.[k],cy=q.coveredArea?q.totals[i]:null;
    return [name,localFmt(cy,'CY'),density&&cy!=null?unit(cy*27*density/2000,'US tons'):'Density needed'];
   }))+note('Thickness from C-3. Volumes are before waste.'+(q.pending?' Section needed for '+unit(q.pending,'SF')+'.':'')+(q.provisional?' Includes '+unit(q.provisional,'SF')+' under the provisional Hackberry section.':'')))+
    detail('Pavement sections by street',table(['Street','Area','Surface / base / stone','Basis'],q.rows.map(([street,v,s,state])=>[street,unit(v,'SF'),s?s.depths.join(' / ')+' in':'Pending',state]))+sourceButton(3))+
    densityControls()+html;
  }
  if(active()==='curb'&&sheetFor(24))html+=detail('Rollface detail · C-24',textRow('Section width','36 in')+textRow('#57 stone bedding','4 in minimum')+sourceButton(24)+note('Check openings, transitions and the temporary turnaround for bid deductions.'));
  if(!q&&active()==='pave'&&b.rows.size)html+=note('A matching pavement section is needed for course volumes.');
  return html;
 }
 function savedChecks(k){
  const group=manualFor(k);if(!group)return '';
  const btns=group.features.map(f=>{
   const i=books[k].manual.features.indexOf(f);return '<button type="button" class="qa-system" data-mark="'+i+'"><span>'+esc(f.m.tag||sheetDescription(f.s).code)+'</span><b>'+unit(f.value,group.unit)+'</b></button>';
  }).join('');
  let assignment='';
  if(k==='pave'&&sheetFor(3))assignment=detail('Assign saved pavement sections','<div class="qa-assign">'+scheduledFootprints(group,basis.data.sections).footprints.map(({m,s,value,section})=>{
   const i=books[k].manual.features.findIndex(f=>f.m===m);return '<label>'+esc(sheetDescription(s).code+' · '+(m.tag||'Footprint')+' · '+unit(value,'SF'))+'<select data-section-index="'+i+'"><option value="">Section to review</option>'+basis.data.sections.map(v=>'<option'+(v===section?' selected':'')+'>'+esc(v.street)+'</option>').join('')+'</select></label>';
  }).join('')+'</div>');
  return detail('Saved project measurements · '+unit(group.value,group.unit),btns+assignment);
 }
 const byStreet=a=>selected?a.filter(v=>v.street===selected):a;
 function checkSummary(b){
  const issues=selected?b.checks.filter(i=>!i.street||selected===i.street):b.checks;
  if(!issues.length)return '';
  return '<details class="qa-card qa-checks"><summary>Plan flags <b>'+issues.length+'</b></summary>'+
   issues.map(i=>'<div class="qa-issue"><strong>'+esc(i.title)+'</strong><p>'+esc(i.body)+'</p>'+
    (i.id?'<button type="button" class="qa-link" data-run="'+esc(i.id)+'">Compare drawings</button>':i.sheets.map(n=>sourceButton(n)).join(' '))+'</div>').join('')+'</details>';
 }
 function utilities(b){
  const records=byStreet(b.pipes),report=b.report;
  if(!report)return panel('Measurement basis',note(b.coverage||'A matching utility schedule or saved pipe trace is needed.'));
  let html=renderReconciliation(b,selected,sourceButton);
  if(b.pipes.length)html+=detail('Pipe schedule · '+records.length+' runs','<div class="qa-table-scroll"><table><thead><tr>'+['Run','Street','Size','Schedule material','Length','Profile check'].map(t=>'<th>'+t+'</th>').join('')+'</tr></thead><tbody>'+records.map(r=>
   '<tr><th><button type="button" class="qa-link" data-run="'+esc(r.id)+'">'+esc(r.id)+'</button></th><td>'+esc(r.street)+'<small>'+esc(r.streetBasis)+'</small></td><td>'+esc(r.size)+' in</td><td>'+esc(r.material)+'</td><td>'+unit(r.lf,'LF')+'</td><td>'+esc(r.status)+'</td></tr>').join('')+'</tbody></table></div>');
  if(!selected&&system==='water')html+=detail('Fittings, hydrants and services',table(['Item','Plan count'],report.extras.map(([a,n])=>[a,n+' EA'])));
  if(!selected&&system==='storm')html+=detail('Drainage structures · C-8',table(['Structure','Plan description'],basis.data.structures));
  return html;
 }
 function showScope(){
  if(tab==='home'){
   rail.innerHTML=makeOverview();more.innerHTML=Object.entries(books).filter(([,b])=>b.checks.length).map(([k,b])=>'<button type="button" class="qa-review-row" data-jump="'+k+'"><strong>'+labels[k]+'</strong><span>'+b.checks.length+' plan flags ›</span></button>').join('');return;
  }
  const k=active(),b=book(),r=b.rows.get(selected);
  if(tab==='utility')rail.innerHTML=panel('Utility systems',Object.entries(systems).map(([s,name])=>'<button type="button" class="qa-system" data-system="'+s+'" aria-pressed="'+(s===system)+'"><span>'+name+'</span><b>'+localFmt(books[s].total,'LF')+'</b></button>').join(''));
  else rail.innerHTML='';
  rail.innerHTML+=estimateCard(tab==='utility'?system:k,tab==='utility'?systems[system]+' pipe':k==='walk'?'Sidewalk length':k==='pave'?'Asphalt footprint':'Curb & gutter',false);
  if(selected)rail.innerHTML+=textRow('Job total',localFmt(b.total,b.unit));
  if(k==='walk')rail.innerHTML+=panel('Concrete quantities',textRow('Sidewalk area',localFmt(rowValue(b,'sf'),'SF'))+textRow('Accessible ramps',localFmt(rowValue(b,'ea'),'EA'))+textRow('Walk + net ramp concrete',localFmt(selected?(concrete.combined!=null&&r?r.sf+r.extra:null):concrete.combined,'SF')));
  if(b.coverage&&tab==='utility')rail.innerHTML+=panel('Schedule check',note(b.coverage));
  const flags=b.checks.filter(i=>!selected||!i.street||i.street===selected);
  if(flags.length)rail.innerHTML+='<button type="button" class="qa-review-row" data-show-checks><strong>Review '+flags.length+' plan '+(flags.length===1?'flag':'flags')+'</strong><span>View ›</span></button>';
  more.innerHTML=checkSummary(b)+(tab==='utility'?utilities(b):k==='walk'?'':roadDetails())+savedChecks(k);
 }
 const colors={walk:'#147969',ramp:'#c18228',pave:'#826699',curb:'#a36824',water:'#246aa4',sanitary:'#92583a',storm:'#237f80'};
 const mapLabels={walk:'Sidewalk',ramp:'Accessible ramp',pave:'Asphalt estimate',curb:'Curb trace',water:'Water main',sanitary:'Sanitary run',storm:'Storm run callout'};
 function projectPage(n){
  if(n===3)return [[1,0,0],[0,1,0]];
  if(n===4||n===5){const [x,y]=basis.data.origins[n-4];return [[.5,0,x],[0,.5,y]];}
  return basis?.data.transforms?.[n];
 }
 function mapPoints(f,s,n){
  if(!f.world&&f.s===s)return f.points;
  if(!basis||!n)return null;
  const dest=projectPage(n),src=f.world?null:projectPage(f.page);
  if(!dest||(!f.world&&!src))return null;
  if(n!==3&&f.pages?.length&&!f.pages.includes(n))return null;
  if(n!==3&&[4,5].includes(n)&&f.page&&f.page!==n)return null;
  if(n!==3&&f.scope==='water'&&f.page!==n)return null;
  return f.points.map(([u,v])=>{
   const x=(src?src[0][0]*u+src[0][1]*v+src[0][2]:u)-dest[0][2];
   const y=(src?src[1][0]*u+src[1][1]*v+src[1][2]:v)-dest[1][2];
   const det=dest[0][0]*dest[1][1]-dest[0][1]*dest[1][0];
   return [(dest[1][1]*x-dest[0][1]*y)/det,(dest[0][0]*y-dest[1][0]*x)/det];
  });
 }
 function fitBox(entries,clampPage){
  let x=Infinity,y=Infinity,X=-Infinity,Y=-Infinity;
  for(const f of entries)for(const [u,v] of f.points){
   if(clampPage&&(u<55||u>2340||v<60||v>1650))continue;
   x=Math.min(x,u);X=Math.max(X,u);y=Math.min(y,v);Y=Math.max(Y,v);
  }
  if(!Number.isFinite(x))return null;
  const pad=Math.max(32,.065*Math.max(X-x,Y-y));
  let w=Math.max(180,X-x+2*pad),h=Math.max(110,Y-y+2*pad);w=Math.max(w,h*1.35);h=Math.max(h,w/2.4);
  if(clampPage){w=Math.min(w,2280);h=Math.min(h,1580);}
  const left=(x+X-w)/2,top=(y+Y-h)/2;
  return [clampPage?Math.min(2340-w,Math.max(56,left)):left,clampPage?Math.min(1650-h,Math.max(58,top)):top,w,h].map(Math.round);
 }
 function renderMap(){
  const k=active(),all=tab==='home'?Object.values(books).flatMap(b=>b.features):book().features;
  const candidates=tab==='home'?[3,4,5]:k==='storm'?[3,8,9,10]:k==='water'||k==='sanitary'?[3,6,7]:[3,4,5];
  const pagesAvailable=candidates.filter(sheetFor);
  const show=all.filter(f=>(!selected||f.street===selected)&&(!runId||f.id===runId));
  const custom=focusMark&&book()?.manual?.features.find(f=>f.m===focusMark);
  const native=show.find(f=>f.s&&!basis?.pages.has(f.s));
  let n=mapPage??(runId?show[0]?.page:0);
  if(!n||!sheetFor(n))n=pagesAvailable[0];
  const local=localSheet!=null?project.sheets[localSheet]:null;
  let s=custom?.s||(local&&show.some(f=>f.s===local)?local:null)||((!mapPage&&native&&show.every(f=>!f.world&&!basis?.pages.has(f.s)))?native.s:sheetFor(n))||show.find(f=>f.s)?.s||null;
  if(!s&&tab==='home')s=project.sheets.find(sh=>sh.pdfIntake?.kind==='overall')||project.sheets[0];
  if(s)n=basis?.pages.get(s);
  const sourceBtn=$('qaSource');activeSheet=s;sourceBtn.hidden=!s;sourceBtn.textContent=s?'Open '+sheetDescription(s).code:'Open sheet';
  const entries=[];
  if(s)for(const f of custom?[{scope:k,kind:k==='pave'?'area':'line',s,points:custom.m.points,value:custom.value}]:show){
   const points=mapPoints(f,s,n);if(!points?.length)continue;
   const turnaround=f.turnaroundPoints?.length?mapPoints({...f,points:f.turnaroundPoints},s,n):null;
   const walkLF=f.category==='walk'&&['line','strip'].includes(f.mode)&&f.s?.scale>0?
    f.points.slice(1).reduce((t,[x,y],i)=>t+Math.hypot(x-f.points[i][0],y-f.points[i][1]),0)*f.s.scale:null;
   entries.push({...f,points,turnaround,walkLF});
  }
  const keys=new Set(entries.map(f=>f.category==='ramp'?'ramp':f.scope));
  $('qaMapTitle').textContent=custom?(custom.m.tag||'Saved measurement'):runId?'Run '+runId:selected||({home:'Community quantities',walk:'Sidewalks & ramps',pave:'Pavement footprint',curb:'Curb runs',utility:systems[system]+' layout'})[tab];
  // Use one frame per location on C-3 so changing trades leaves the
  // same plan coordinates in view, including a zoomed street.
  const shared=n===3&&!custom&&!runId&&entries.length?Object.values(books).flatMap(b=>b.features)
   .filter(f=>!selected||f.street===selected).map(f=>({points:mapPoints(f,s,n)})).filter(f=>f.points?.length):null;
  const region=(entries.length?fitBox(shared||entries,!!n):null)||(n===3?crops[3]:null);
  const map=$('qaMap'),svg=$('qaOverlay'),img=$('qaSheet'),msg=$('qaMapStatus'),seq=++mapToken;
  const opts=$('qaMapPages');opts.replaceChildren();
  for(const pg of pagesAvailable){const b=el('button',pg===3?'Community':'C-'+pg);b.type='button';b.dataset.mapPage=pg;b.setAttribute('aria-pressed',String(n===pg));opts.append(b);}
  const sources=[...new Set(show.filter(f=>f.s&&!basis?.pages.has(f.s)).map(f=>f.s))];
  for(const sh of sources){const b=el('button',sheetDescription(sh).code||'Sheet '+sh.page);b.type='button';b.dataset.localSheet=project.sheets.indexOf(sh);b.setAttribute('aria-pressed',String(s===sh));opts.append(b);}
  opts.hidden=opts.children.length<2;
  const key=$('qaKey');key.replaceChildren();
  const allBooks=tab==='home'?Object.values(books):[book()];
  const names=[...new Set(allBooks.flatMap(b=>[...b.rows.keys()]))].sort((a,b)=>a.localeCompare(b));
  const coursesNow=roadCourses(true);
  let costModel;
  viewer.begin({entries,books,colors,labels:mapLabels,selected,scope:k,streets:names,sections:coursesNow?.rows,
   scopes:{home:'Overview',...labels},session:JSON.stringify([project.sheets.indexOf(s),selected,runId,region]),
   sheet:s?sheetDescription(s).code:'',unitName:sh=>sheetDescription(sh).code,
   tile:s&&project.sources[s.source]?.type==='pdf'?crop=>sheetImage(project,s,host.sourceDoc,crop):null,
   pricing:()=>costModel??=estimateModel({books,project,basis,concrete,roadCourses:coursesNow})});
  if(!keys.size)key.textContent=s?'Source drawing · no located quantities in this selection':'No matching plan sheet';
  function paint(image){
   if(seq!==mapToken||s!==activeSheet)return;
   img.src=image.src;img.hidden=false;msg.hidden=true;svg.removeAttribute('hidden');
   map.style.aspectRatio=image.view[2]+' / '+image.view[3];svg.setAttribute('viewBox',image.view.join(' '));svg.replaceChildren();
   const span=Math.max(.3,image.view[2]/Math.max(map.clientWidth||700,1));
   for(const [i,f] of entries.entries()){
    const c=f.category==='ramp'?'ramp':f.scope,color=colors[c],point=f.kind==='point'||f.points.length===1;
    const node=point?svgNode('circle',{cx:f.points[0][0],cy:f.points[0][1],r:(c==='storm'?4:3)*span,fill:color,stroke:'white','stroke-width':1}):
     svgNode(f.kind==='area'?'polygon':'polyline',{points:pointsAttr(f.points),stroke:color,fill:f.kind==='area'?color:'none','fill-opacity':.32,'stroke-width':f.kind==='area'?1:2,'stroke-linejoin':'round','stroke-linecap':'round'});
    node.setAttribute('vector-effect','non-scaling-stroke');node.dataset.quantity=c;node.dataset.pick=i;svg.append(node);
    if(f.turnaround?.length){
     const bulb=svgNode('polygon',{points:pointsAttr(f.turnaround),stroke:'#a76104','stroke-dasharray':'5 3',fill:'#f2c561','fill-opacity':.52,'vector-effect':'non-scaling-stroke'});
     bulb.dataset.quantity=c;bulb.dataset.pick=i;svg.append(bulb);
    }
   }
   viewer.paint(image.view);
  }
  const requested=region;
  const cacheKey=(requested||[]).join(',');
  if(s&&s===renderedSheet&&cacheKey===renderedCrop&&lastImage){paint(lastImage);return;}
  img.hidden=true;svg.replaceChildren();svg.setAttribute('hidden','');msg.hidden=false;msg.textContent=s?'Opening drawing…':'No plan drawing available for this scope.';
  renderedSheet=s;renderedCrop=cacheKey;lastImage=null;if(!s)return;
  sheetImage(project,s,host.sourceDoc,requested).then(image=>{if(seq===mapToken){lastImage=image;paint(image);}}).catch(()=>{if(seq===mapToken)msg.textContent='Drawing unavailable. Open the sheet to retry.';});
 }
 function runEvidence(id,fromEstimate=false){
  const b=book(),r=b?.pipes.find(x=>String(x.id)===String(id));
  if(!r)return;
  const p=r.profile,pg=utilityPages[system],box=$('qaEvidence');
  const checks=b.checks.filter(check=>check.id===r.id&&check.title.includes('measured length differs'));
  resetView();runId=r.id;
  const epoch=evidenceKey;
  render();
  // Keep the evidence above the map. Loading a full plan can change its height.
  scopeResults.prepend(box);
  box.hidden=false;
  const issues=r.issues||[], rows=[];
  const missing='Unavailable';
  const field=(name,schedule,profile,reason)=>{
   const status=!p?'Schedule only':!schedule||!profile?'Confirm':reason;
   rows.push({name,schedule:schedule||missing,profile:profile||missing,status});
  };
  const percent=v=>v==null?'':v+'%';
  field('Length',r.lf==null?'':unit(r.lf,'LF'),p?.lf==null?'':unit(p.lf,'LF'),issues.includes('length')?'Differs':'Match');
  field('Slope',percent(r.slope),percent(p?.slope),issues.includes('slope')?'Differs':'Match');
  const pipeMismatch=issues.some(v=>['material','size','class'].includes(v));
  const confirmSize=issues.some(v=>!['length','slope','end elevations'].includes(v));
  field('Pipe',r.size+' in · '+r.material,p?.material,pipeMismatch?'Differs':confirmSize?'Confirm':'Match');
  const elevations=a=>a?.length===2?a.map(fmt).join(' → ')+' ft':'';
  if(r.inverts||p?.inverts)field('End elevations',elevations(r.inverts),elevations(p?.inverts),issues.includes('end elevations')?'Differs':'Match');
  const matched=rows.filter(v=>v.status==='Match').length;
  const review=!p||matched!==rows.length||checks.length>0;
  const issueText=issues.map(i=>({
   'profile size missing':'The profile omits the pipe size.',
   'elliptical section to confirm':'Confirm the elliptical section before ordering.',
   'schedule material class incomplete':'The schedule leaves the pipe class unconfirmed.',
   'size':'Pipe sizes differ.','material':'Pipe materials differ.','class':'Pipe classes differ.',
   'length':'Lengths differ.','slope':'Slopes differ.','end elevations':'End elevations differ.'
  })[i]||i);
  if(!p)issueText.unshift('No matching profile is available for this run.');
  if(p&&matched!==rows.length&&!issueText.length)issueText.push('Some values are missing from the drawings.');
  const heading=review?(p?'Needs review':'Schedule only'):matched+' fields match';
  const explanation=[...issueText,...checks.map(i=>i.body)].join(' ');
  const statusIcon=ok=>'<span aria-hidden="true">'+(ok?'✓':'!')+'</span>';
  box.innerHTML=`<div class="qa-ehead">
    <div><span class="qa-eyebrow">${esc(systems[system])} · ${esc(r.street)}</span>
      <h3 tabindex="-1">Run ${esc(id)} · ${p?'Drawing comparison':'Schedule review'}</h3></div>
    <button type="button" id="qaCloseEvidence">${fromEstimate?'← Back to estimate':'Close review'}</button>
   </div>
   <div class="qa-findings ${review?'qa-confirm':'qa-match'}">
     <strong>${statusIcon(!review)}${heading}</strong>
     <div>${explanation?'<p>'+esc(explanation)+'</p>':''}
      <p>The estimate uses <b>${unit(r.lf,'LF')}</b> from the C-${pg} schedule.</p>
     </div>
   </div>
   <div class="qa-pair">
    ${rows.map(row=>`<div class="qa-pair-row ${row.status==='Match'?'qa-match':'qa-confirm'}">
       <strong>${row.name}</strong>
       <div><small>C-${pg} schedule</small>${esc(row.schedule)}</div>
       ${p?`<div><small>C-${p.p} profile</small>${esc(row.profile)}</div>`:''}
       <b>${statusIcon(row.status==='Match')}${row.status}</b></div>`).join('')}
   </div>
   <div class="qa-excerpts"></div>`;
  box.classList.toggle('qa-single',!p);
  const clips=[[pg,[r.at[0]-16,r.at[1]-3,system==='storm'?413:426,16],'Schedule row']];
  if(p)clips.push([p.p,[p.at[0]-5,p.at[1]-5,r.id==='SAN_21_20'||r.id==='SAN_22_21'?180:103,40],'Profile callout']);
  for(const [page,clip,title] of clips){
   const item=el('div'),img=el('img'),loading=el('span','Loading excerpt…');
   img.alt=title+' for run '+id+' on C-'+page;
   item.innerHTML='<div class="qa-clip-title"><strong>'+title+'</strong>'+sourceButton(page)+'</div>';
   item.append(loading);
   box.querySelector('.qa-excerpts').append(item);
   sheetImage(project,sheetFor(page),host.sourceDoc,clip).then(image=>{
    if(epoch!==evidenceKey)return;
    img.src=image.src;loading.replaceWith(img);
   }).catch(()=>{if(epoch===evidenceKey)loading.textContent='Open the sheet to review this excerpt.';});
  }
  box.querySelector('h3').focus({preventScroll:true});
  box.scrollIntoView({block:'start'});
 }
 function render(background=false){
  if(!summary||project!==host.project())return;
  if(background&&tab==='estimate'&&hasDraft()){refreshAfterEntry=true;return;}
  refreshAfterEntry=false;
  if(!books)books=makeBooks(project,summary,basis,concrete);
  $('qaExport').disabled=loading||!Object.values(books).some(b=>b.total!=null||b.ramps!=null||b.area!=null);
  root.dataset.tab=tab;$('qaWalkTools').hidden=!['home','walk'].includes(tab);$('qaWalkHistory').hidden=tab!=='walk';
  for(const b of nav.children)b.setAttribute('aria-pressed',String(b.dataset.scope===tab));
  $('qaMessage').textContent=loading?'Checking plan sources…':error||(basis?.blocked.size?'Review competing sheet revisions for '+[...basis.blocked].map(n=>'C-'+n).join(', ')+'.':'');
  $('qaRetry').hidden=!error;
  const pricing=tab==='estimate';
  const grading=tab==='grade';
  grade.hidden=!grading;
  estimate.hidden=!pricing;scopeResults.hidden=pricing||grading;
  if(grading){
   $('qaFilter').hidden=true;
   grades.open(project,basis,loading,ticket);
   return;
  }
  grades.leave(project,ticket);
  backEstimate.hidden=pricing||!estimateReturn;
  if(!pricing&&!estimateReturn)displayedEstimate=null;
  if(pricing){
   $('qaFilter').hidden=true;
   const currentProject=project;
   const context={books,project,basis,concrete,roadCourses:roadCourses(true),download:host.download,
    checkingPlan:loading&&Boolean(project.sheets.length),
    isCurrent:()=>tab==='estimate'&&host.project()===currentProject&&document.body.dataset.acornPage==='quantity',
    onChange(settings){
    if(host.project()!==currentProject)return;
    const anchor=editAnchor&&estimate.contains(editAnchor)?editAnchor:null;
    const top=anchor?.getBoundingClientRect().top;
    const attr=anchor?.getAttributeNames().find(k=>k.startsWith('data-'));
    const selector=attr?'['+attr+'="'+CSS.escape(anchor.getAttribute(attr))+'"]':null;
    currentProject.estimatePricing=settings;
    host.edit();
    render();
    if(selector)requestAnimationFrame(()=>{
     if(tab!=='estimate'||project!==currentProject)return;
     const next=estimate.querySelector(selector);
     if(next?.getClientRects().length)window.scrollBy(0,next.getBoundingClientRect().top-top);
    });
   }};
   const model=estimateModel(context);
   try{if(!context.checkingPlan&&!error)window.acornSummaryUpdate?.(project,model);}catch{/* Engine summary is optional in standalone mode. */}
   const markup=renderEstimate(context,model);
   // A late sheet-label refresh must not close an open panel or reset a draft.
   const keep=background&&displayedEstimate?.project===currentProject;
   if(keep&&displayedEstimate.pricing===currentProject.estimatePricing&&
      displayedEstimate.ticket===ticket&&displayedEstimate.basis===basis&&
      displayedEstimate.loading===loading&&displayedEstimate.markup===markup)return;
   const previous=keep?estimate.querySelector('.ed-dashboard'):null;
   const filter=previous?.dataset.review;
   const panel=previous?.querySelector('.est-bid-tools > details[open]')?.dataset.estSection;
   const expanded=new Set([...previous?.querySelectorAll('details[open][data-est-group],details[open][data-est-item]')||[]]
      .map(d=>d.dataset.estGroup||d.dataset.estItem));
   displayedEstimate={project:currentProject,pricing:currentProject.estimatePricing,ticket,basis,loading,markup};
   estimate.innerHTML=markup;
   const dashboard=bindEstimate(estimate,context,model);
   if(previous){
    if(filter)dashboard.setFilter(filter);
    for(const el of estimate.querySelectorAll('details[data-est-group],details[data-est-item]')){
     if(expanded.has(el.dataset.estGroup||el.dataset.estItem))el.open=true;
    }
    if(panel)dashboard.openTool(panel);
   }
   // Use the active project's own drawing. Decoration never blocks the price editor.
   const art=estimate.querySelector('[data-ed-plan]');
   const plan=sheetFor(3)||sheetFor(4)||project.sheets.find(s=>s.pdfIntake?.kind==='overall');
   if(art&&plan){
    const crop=sheetFor(3)===plan?[510,558,1195,606]:sheetFor(4)===plan?[302,424,1328,698]:null;
    sheetImage(currentProject,plan,host.sourceDoc,crop).then(img=>{
     if(estimate.contains(art)&&project===currentProject){art.src=img.src;art.hidden=false;}
    }).catch(()=>{});
   }
   return;
  }
  const keys=tab==='home'?Object.keys(books):[active()];
  if(selected&&!keys.some(k=>books[k].rows.has(selected)))selected='';
  $('qaFilter').hidden=!selected;$('qaFilter').textContent=selected+'  ×';
  showScope();makeStreets();renderMap();
 }
 function exportSummary(){
  const rows=[['Scope','Item','Coverage','Basis','Quantity','Unit','Source or check']];
  const put=(...r)=>rows.push(r);
  for(const [k,b] of Object.entries(books)){
   if(b.total==null&&!b.rows.size)continue;
   const source=k==='walk'||k==='curb'||k==='pave'?'Layout drawings':'C-'+utilityPages[k];
   if(b.total!=null)put(labels[k],'Job total','Job',b.basis,b.total,b.unit,source);
   for(const r of b.rows.values()){
    put(labels[k],'Street subtotal',r.name,b.basis,r.qty,b.unit,source);
    if(k==='walk'){if(b.area!=null)put(labels[k],'Sidewalk area',r.name,b.basis,r.sf,'SF',source);if(b.ramps!=null)put(labels[k],'Accessible ramps',r.name,'Counted once',r.ea,'EA',source);}
   }
   if(k==='walk'){
    if(b.area!=null)put(labels[k],'Sidewalk area','Job',b.basis,Number(b.area.toFixed(2)),'SF',source);
    if(b.ramps!=null)put(labels[k],'Accessible ramps','Job','Counted once',b.ramps,'EA',source);
    if(concrete.combined!=null)put(labels[k],'Walk + net ramp concrete','Job',b.basis,Number(concrete.combined.toFixed(2)),'SF',source);
   }
   if(utilityPages[k])for(const row of reconciliationCSV(b))put(...row);
   for(const r of b.report?.rows||[])put(labels[k],r.label,'Job','Schedule',r.lf,'LF',source);
   for(const [a,n] of b.report?.extras||[])put(labels[k],a,'Job','Schedule',n,'EA',source);
   for(const r of b.pipes)put(labels[k],'Run '+r.id,r.street,r.streetBasis,r.lf,'LF',source+' · '+r.material+' · '+r.status+(r.profile?' · C-'+r.profile.p:''));
   for(const i of b.checks)put(labels[k],i.title,i.street||'Job',i.kind,'','',i.body);
   for(const f of b.manual?.features||[])put(labels[k],'Saved check',f.m.tag||pendingStreet,'Saved measurement',Number(f.value.toFixed(2)),b.unit,sheetDescription(f.s).code);
  }
  const q=roadCourses(true);
  if(q){
   if(q.coveredArea)courses.forEach(([key,label],i)=>{
    const cy=q.totals[i],d=project.takeoffMixDensities?.[key];put('Asphalt',label,'Job','Assigned sections',Number(cy.toFixed(4)),'CY','C-3 · includes provisional sections');
    if(d>0)put('Asphalt',label,'Job','Assigned sections',Number((cy*27*d/2000).toFixed(4)),'US tons','Density '+d+' lb/ft³');
   });
   for(const [street,v,s,state] of q.rows){if(s)courses.forEach(([key,label],i)=>{
    const cy=v*s.depths[i]/324,d=project.takeoffMixDensities?.[key];put('Asphalt',label,street,state,Number(cy.toFixed(4)),'CY','C-3 · '+s.depths[i]+' in');
    if(d>0)put('Asphalt',label,street,state,Number((cy*27*d/2000).toFixed(4)),'US tons','Density '+d+' lb/ft³');
   });}
  }
  const csv=rows.map(r=>r.map(v=>{const s=String(v??'');return '"'+(/^[=+@\t\r-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"';}).join(',')).join('\r\n');
  host.download((project.name||'Community').replace(/[^a-z0-9 -]/gi,'_')+'-quantities.csv',new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
 }
 function rememberEstimate(button){
  const editor=button.closest('.ed-editor');
  return {project,button,scroll:window.scrollY,width:window.innerWidth,
   run:button.dataset.estimateRun,scope:button.dataset.estimateScope,
   inspector:estimate.querySelector('.ed-inspector')?.scrollTop||0,
   reasons:editor?.querySelector('.ed-reasons')?.scrollTop||0};
 }
 function returnToEstimate(){
  const saved=estimateReturn;estimateReturn=null;
  if(!saved||saved.project!==project)return;
  resetView();selected='';tab='estimate';
  // Reuse the actual dashboard when its data is unchanged, including its
  // open filter, scope and item. A newer model is rebuilt by render(true).
  render(true);
  const restore=()=>{
   if(tab!=='estimate'||project!==saved.project)return;
   const target=estimate.contains(saved.button)?saved.button:[...estimate.querySelectorAll('[data-estimate-scope]')]
     .find(el=>el.dataset.estimateRun===saved.run&&el.dataset.estimateScope===saved.scope);
   const inspector=estimate.querySelector('.ed-inspector');
   if(inspector)inspector.scrollTop=saved.inspector;
   const reasons=target?.closest('.ed-reasons');
   if(reasons)reasons.scrollTop=saved.reasons;
   target?.focus({preventScroll:true});
   if(window.innerWidth===saved.width)window.scrollTo(0,saved.scroll);
   else target?.scrollIntoView({block:'nearest'});
  };
  restore();requestAnimationFrame(()=>requestAnimationFrame(restore));
 }
 function navigate(next,sub,origin=null){
  if(next==='estimate'&&estimateReturn)return returnToEstimate();
  estimateReturn=origin;
  const keep=tab!=='estimate'&&next!=='estimate'&&tab!=='grade'&&next!=='grade'&&!origin;
  const page=mapPage;
  resetView();localSheet=null;
  if(!keep)selected=origin?.button?.dataset.estimateStreet||'';
  tab=next;if(sub)system=sub;
  if(keep&&(page===3||(['home','pave','curb','walk'].includes(next)?[4,5]:system==='storm'?[8,9,10]:[6,7]).includes(page)))mapPage=page;
  render();
 }
 root.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.estimateRun){
   const key=b.dataset.estimateScope||'storm';if(!utilityPages[key])return;
   const run=b.dataset.estimateRun;
   if(!books)books=makeBooks(project,summary,basis,concrete);
   if(!books?.[key]?.pipes.some(r=>String(r.id)===run)){render(true);return;}
   estimateReturn=rememberEstimate(b);
   selected='';tab='utility';system=key;runEvidence(run,true);
  }
  else if(b.dataset.estimateScope){
   const key=b.dataset.estimateScope;if(!Object.hasOwn(labels,key))return;
   const prior=rememberEstimate(b);
   if(utilityPages[key])navigate('utility',key,prior);else navigate(key,null,prior);
   if(b.hasAttribute('data-estimate-checks')){
    const checks=more.querySelector('.qa-checks');
    if(checks)checks.open=true;
   }
   $('qaToolbar').scrollIntoView({block:'start'});
  }
  else if(b.hasAttribute('data-open-grade')){navigate('grade');$('qaToolbar').scrollIntoView({block:'start'});}
  else if(b.id==='qaBackEstimate')returnToEstimate();
  else if(b.dataset.scope&&Object.hasOwn(tabs,b.dataset.scope))navigate(b.dataset.scope);
  else if(b.dataset.system)navigate('utility',b.dataset.system);
  else if(b.dataset.jump){selected='';const k=b.dataset.jump;navigate(utilityPages[k]?'utility':k,utilityPages[k]?k:null);const check=more.querySelector('.qa-checks');if(check){check.open=true;check.scrollIntoView({block:'nearest'});}}
  else if(b.hasAttribute('data-show-checks')){const c=more.querySelector('.qa-checks');if(c){c.open=true;c.scrollIntoView({block:'nearest'});}}
  else if(b.dataset.run)runEvidence(b.dataset.run,!!estimateReturn);
  else if(b.id==='qaCloseEvidence'){if(estimateReturn)returnToEstimate();else{resetView();render();}}
  else if(b.hasAttribute('data-local-sheet')){localSheet=Number(b.dataset.localSheet);focusMark=null;mapPage=null;renderMap();}
  else if(b.dataset.mapPage){localSheet=null;mapPage=+b.dataset.mapPage;focusMark=null;renderMap();}
  else if(b.hasAttribute('data-mark')){resetView();localSheet=null;focusMark=book()?.manual.features[Number(b.dataset.mark)]?.m;render();$('qaMapTitle').scrollIntoView({block:'nearest'});}
  else if(b.hasAttribute('data-street')||b.id==='qaFilter'){resetView();localSheet=null;selected=b.dataset.street||'';render();$('qaToolbar').scrollIntoView({block:'nearest'});}
  else if(b.dataset.source){const s=sheetFor(+b.dataset.source);if(s)host.openDrawing(s);}
  else if(b.id==='qaSource'&&activeSheet){viewer.exit();host.openDrawing(activeSheet);}
  else if(b.id==='qaExport')exportSummary();
  else if(b.id==='qaRetry'){resolveSources();render();}
 });
 root.addEventListener('change',e=>{
  if(!e.target.matches('[data-section-index]')||!sheetFor(3))return;
  const f=books.pave.manual?.features[Number(e.target.dataset.sectionIndex)],value=e.target.value;
  if(!f||value&&!basis.data.sections.some(r=>r.street===value))return;
  f.m.takeoffSection=value;host.edit();render();
 });
 root.addEventListener('submit',e=>{
  if(!e.target.matches('form[data-mix-densities]'))return;e.preventDefault();
  const values={};for(const [key] of courses){
   const input=e.target.elements.namedItem(key);
   if(input.value){const v=input.valueAsNumber;if(!Number.isFinite(v)||v<=0){input.reportValidity();return;}values[key]=v;}
  }
  project.takeoffMixDensities=values;host.edit();render();
 });
 return {update,pages:p=>p===project?basis?.pages:null};
}
