import {manualBidItems, renderEstimateItems, bindEstimateItems} from './takeoff-estimate-items.mjs?v=estimate30';
import {bidAllowances, allowancesMarkup, bindAllowances} from './takeoff-bid-allowances.mjs?v=estimate30';
import {rateBook, marketSignals} from './takeoff-rate-book.mjs?v=rate30';
import {renderQuoteLibrary, bindQuoteLibrary} from './takeoff-quote-library.mjs?v=bid31';
import {renderRevisions, bindRevisions} from './takeoff-bid-revisions.mjs?v=bid31';

const job = 'Job-wide';
const pendingStreet = 'Street to verify';
const groups = {walk:'Sidewalks & ramps', pave:'Asphalt', curb:'Curb & gutter', water:'Water', sanitary:'Sanitary', storm:'Storm', erosion:'Erosion & sediment control', other:'Other work'};
const courses = [
  ['asphaltSurface','surface','SM-9.5A surface'],
  ['asphaltBase','base','BM-25.0 asphalt base'],
  ['stoneBase','stone','21B aggregate base'],
];
const c = (amount) => Math.round((amount + Number.EPSILON) * 100);
const money = (cents) => (cents / 100).toLocaleString('en-US',{style:'currency',currency:'USD'});
const qty = n => n == null ? 'Quantity pending' : n.toLocaleString('en-US',{maximumFractionDigits:2});
const part = (street, amount, flag='') => ({street:street || pendingStreet, quantity:amount, flag});
const esc = value => String(value ?? '').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const safeURL = text => {try{const u=new URL(text);return u.protocol==='https:' ? u.href : '';}catch{return '';}};
const usdRate = value => typeof value==='number' && Number.isFinite(value) && value>=0 && value<=100000000;
const valid = value => typeof value==='number' && Number.isFinite(value) && value>=0;
const flagsFor = (book,name) => [...new Set((book?.checks || []).filter(f=>!f.street || f.street===name).map(f=>f.title))].join(' · ');
const streetParts = (book,field) => [...(book?.rows.values() || [])].map(r=>part(r.name,r[field],flagsFor(book,r.name))).filter(r=>r.quantity>0);
function bidItem(scope,key,label,unit,quantity,parts,note=''){
  return {scope,key,label,unit,quantity,parts,note};
}
// Allocate a rounded whole to its street segments. Stable residual cents keep both views equal.
function distribute(weights,total){
  const sum = weights.reduce((n,value)=>n+value,0);
  if (!sum) return weights.map(()=>0);
  const shares = weights.map((w,i)=>{const raw = total*w/sum; return {i,n:Math.floor(raw),f:raw-Math.floor(raw)};});
  const spare = total-shares.reduce((n,v)=>n+v.n,0);
  const order = [...shares].sort((a,b)=>b.f-a.f||a.i-b.i);
  for (let i=0;i<spare;i++) order[i].n++;
  return shares.map(v=>v.n);
}
function materialsByCourse(ctx){
  const rows=ctx.roadCourses?.rows || [], items=[];
  for (const [i,[key,densityKey,label]] of courses.entries()){
    const density=ctx.project.takeoffMixDensities?.[densityKey];
    const parts=[], areas=new Map();
    let missingSection=false;
    for (const [street,area,section,state] of rows){
      if(!section || !valid(section.depths?.[i])) {missingSection=true;continue;}
      if(!valid(density)||density===0) continue;
      const streetName=ctx.books.pave.basis==='Saved measurements'?pendingStreet:street;
      const flag=[state==='Provisional'?'Pavement section provisional':'',flagsFor(ctx.books.pave,streetName)].filter(Boolean).join(' · ');
      const value=area*section.depths[i]/12*density/2000;
      const p=areas.get(streetName)||part(streetName,0,flag);p.quantity+=value;areas.set(streetName,p);
    }
    parts.push(...areas.values());
    const quantity=parts.length?parts.reduce((t,p)=>t+p.quantity,0):null;
    const detail=!valid(density)||density===0?'Enter supplier compacted density in Asphalt.':qty(density)+' lb/ft³ compacted density.';
    const item=bidItem('pave',key,label,'TON',quantity,parts,detail+' Before waste.');
    item.partial=missingSection||!rows.length;
    if(item.partial)item.note+=' Pavement lacking a section is outside this quantity.';
    items.push(item);
  }
  return items;
}
const waterKeys={
  'FIRE HYDRANTS':'hydrant','2" FLUSHING HYDRANT':'flushHydrant','SERVICES':'waterService',
  '6" G.V. & BOX':'gate6','8" G.V. & BOX':'gate8',
};
function waterItems(b){
  const items=[];
  for (const {label,lf} of b.report.rows){
    const size=parseInt(label,10),byStreet=new Map();
    for(const f of b.features||[])if(f.size===size&&f.allocated>0)byStreet.set(f.street,(byStreet.get(f.street)||0)+f.allocated);
    const parts=[...byStreet].map(([street,allocated])=>part(street,allocated,'Street allocation estimated from the plan trace'));
    if(!parts.length)parts.push(part(pendingStreet,lf,'Street allocation pending'));
    items.push(bidItem('water','water'+size,label,'LF',lf,parts,'C-6 main schedule.'));
  }
  for (const [label,n] of b.report.extras) {
    items.push(bidItem('water',waterKeys[label]||'water-fitting:'+label,label,'EA',n,[part(job,n)],'C-6 schedule. Confirm which fittings and connections the main quote covers.'));
  }
  return items;
}
function pipeItems(b,scope){
  const result=new Map();
  for(const r of b.pipes){
    const label=r.material.includes('HERCP')?r.material:r.size+'″ '+r.material;
    const isRun8=scope==='storm' && String(r.id)==='8';
    const key=isRun8?'storm8':scope+'-pipe:'+label;
    const item=result.get(key)||bidItem(scope,key,isRun8?'Run 8 · '+label:label,'LF',0,[],scope==='storm'?'C-8 pipe schedule.':'C-7 pipe schedule.');
    const checks=(b.checks||[]).filter(f=>String(f.id)===String(r.id)).map(f=>f.title);
    if(!checks.length&&r.status==='Schedule only')checks.push('Run '+r.id+' · schedule only');
    if (r.street===pendingStreet) checks.push('Street assignment pending');
    item.quantity+=r.lf; item.parts.push({...part(r.street,r.lf,checks.join(' · ')),run:r.id});
    result.set(key,item);
  }
  return [...result.values()];
}
function lineItems(ctx){
  const {books:b,project}=ctx;
  const result=[], w=b.walk, p=b.pave, g=b.curb;
  if(valid(w.area)) result.push(bidItem('walk','sidewalk','Sidewalk concrete','SF',w.area,streetParts(w,'sf'),'Saved sidewalk footprint. Price the ramp work beyond this footprint on the ramp line.'+(ctx.basis?.sources?.has(24)?' C-24 specifies 4 in of Class A3 concrete over 4 in of #57 stone. Confirm stone and preparation in the quote.':'')));
  if(valid(w.ramps)) result.push(bidItem('walk','ramp','Accessible ramp · additional work','EA',w.ramps,streetParts(w,'ea'),
    'Quote additional ramp concrete, forming and detectable warnings after accounting for the sidewalk footprint.'+
    (valid(ctx.concrete?.net)?' Additional concrete footprint '+qty(ctx.concrete.net)+' SF.':'')));
  if(valid(p.total)) {
    if(project.estimatePricing?.pavingMethod==='courses') result.push(...materialsByCourse(ctx));
    else result.push(bidItem('pave','asphalt','Complete pavement section','SF',p.total,streetParts(p,'qty'),'Installed quote for all courses including stone. Review street sections and the temporary turnaround.'));
  }
  if(valid(g.total)) result.push(bidItem('curb','curb','Curb & gutter','LF',g.total,streetParts(g,'qty'),'Confirm curb section, bedding and openings in the installed quote.'));
  if(b.water.report) result.push(...waterItems(b.water));
  for(const scope of ['sanitary','storm'])if(b[scope].pipes.length) result.push(...pipeItems(b[scope],scope));
  for(const scope of ['water','sanitary','storm'])if(valid(b[scope].total)&&!b[scope].report) result.push(bidItem(scope,scope+'-manual',groups[scope]+' · saved pipe trace','LF',b[scope].total,streetParts(b[scope],'qty'),'Confirm size and material before entering an installed rate.'));
  if(b.storm.report&&ctx.basis?.sources?.has(8)){
    const types=new Map();
    for(const [id,label] of ctx.basis.data?.structures||[]) {
      const row=types.get(label)||{count:0,ids:[]};row.count++;row.ids.push(id);types.set(label,row);
    }
    for(const [label,row] of types)result.push(bidItem('storm','structure:'+label,label,'EA',row.count,[part(job,row.count)],
      'C-8 structure '+row.ids.join(', ')+'.'));
  }
  return result.concat(manualBidItems(project));
}
export function estimateModel(ctx){
  const {project,basis}=ctx, settings=project.estimatePricing||{};
  const firstPartyPlan=Boolean(basis?.sources?.size);
  const items=lineItems(ctx);
  const streets=new Map();
  let totalCents=0, provisionalCents=0, unpriced=0, priced=0, pending=0, included=0;
  for(const item of items){
    const isManual=item.key.startsWith('manual:');
    const districtOn=settings.market==='virginia' || (settings.market!=='project' && firstPartyPlan);
    const candidate=rateBook[isManual?item.reference:item.key];
    const useReference=isManual?Boolean(item.reference):districtOn;
    item.benchmark=useReference&&candidate?.unit===item.unit&&usdRate(candidate.rate)?candidate:null;
    const saved=settings.rates?.[item.key];
    item.override=saved?.unit===item.unit&&((saved.included && saved.source) || usdRate(saved.rate))?saved:null;
    item.included=Boolean(item.override?.included);
    item.rate=item.included?null:item.override?.rate??item.benchmark?.rate??null;
    const hasQty=valid(item.quantity);
    if(hasQty)item.quantity=c(item.quantity)/100;
    const parts=item.parts.filter(p=>valid(p.quantity)&&p.quantity>0);
    if(!parts.length && hasQty && item.quantity>0)parts.push(part(job,item.quantity));
    item.parts=parts;
    if(item.partial || !hasQty)pending++;
    if(item.included)included++;
    else if(item.rate==null)unpriced++;
    item.cents=!item.included&&hasQty&&item.rate!=null?Math.round(c(item.quantity)*c(item.rate)/100):null;
    if(item.cents!=null){priced++;totalCents+=item.cents;}
    item.provisionalCents=0;
    if(!hasQty)continue;
    const weights=parts.map(x=>x.quantity),quantities=distribute(weights,c(item.quantity)),costs=distribute(quantities,item.cents??0);
    for(const [i,p] of parts.entries()){
      p.quantity=quantities[i]/100;p.cents=item.cents==null?null:costs[i];
      if(p.flag)item.provisionalCents+=costs[i];
      const s=streets.get(p.street)||{name:p.street,cents:0,provisionalCents:0,unpriced:new Set(),priced:false};
      s.cents+=costs[i];
      if(p.flag)s.provisionalCents+=costs[i];
      if(item.cents!=null)s.priced=true;
      if(item.rate==null&&!item.included)s.unpriced.add(item.key);
      streets.set(p.street,s);
    }
    provisionalCents+=item.provisionalCents;
  }
  const allowances=bidAllowances(settings);
  if(allowances.enabled){
    const s=streets.get(job)||{name:job,cents:0,provisionalCents:0,unpriced:new Set(),priced:false};
    s.cents+=allowances.cents; s.priced ||= allowances.priced>0;
    for(const row of allowances.rows)if(row.enabled&&row.cents==null)s.unpriced.add(row.key);
    streets.set(job,s);
    totalCents+=allowances.cents; priced+=allowances.priced; unpriced+=allowances.pending;
  }
  return {allowances,items,totalCents,provisionalCents,unpriced,priced,pending,included,streets:[...streets.values()].sort((a,b)=>a.name.localeCompare(b.name))};
}
function sourceLink(url,text){
  const href=safeURL(url);
  return href?'<a href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">'+esc(text)+'</a>':esc(text);
}
function rateSource(item){
  const b=item.benchmark;
  if(!b)return '';
  return '<p class="est-reference">Virginia reference · '+money(c(b.rate))+'/'+esc(item.unit)+' · '+sourceLink(b.url,b.title)+' · '+esc(b.date)+(b.note?' <span>'+esc(b.note)+'</span>':'')+'</p>';
}
function itemHTML(item){
  const override=item.override, included=item.included, source=override?.source || '', date=override?.date||'';
  const rate=item.rate==null?'':String(item.rate);
  const status=included?'Included elsewhere':override?'Project rate':item.benchmark?'Public reference':'Awaiting rate';
  const flags=[...new Set(item.parts.filter(p=>p.flag).map(p=>p.flag))];
  const right=included?'Included':item.quantity==null?'Quantity pending':item.cents==null?'Unpriced':money(item.cents);
  return '<details class="est-item" data-est-item="'+esc(item.key)+'"><summary>'+
    '<span><b>'+esc(item.label)+'</b><small>'+esc(qty(item.quantity))+(item.quantity==null?'':' '+esc(item.unit))+' · '+status+'</small></span>'+
    '<span class="est-amount">'+right+'<small>'+(item.rate==null?'':money(c(item.rate))+' / '+esc(item.unit))+'</small></span></summary>'+
    '<div class="est-editor"><p>'+esc(item.note)+'</p>'+rateSource(item)+
    (flags.length?'<details class="est-flags"><summary>Plan flags · '+flags.length+'</summary>'+flags.map(t=>'<p>'+esc(t)+'</p>').join('')+'</details>':'')+
    (item.key==='storm8'?'<button type="button" data-estimate-scope="storm" data-estimate-run="8" class="qa-link">Compare Run 8 drawings</button>':'')+
    '<form data-rate-key="'+esc(item.key)+'"><label>Installed rate ($/'+esc(item.unit)+')<input name="rate" type="number" inputmode="decimal" min="0" max="100000000" step=".01" value="'+esc(rate)+'" placeholder="Enter rate" '+(included?'disabled':'required')+'></label>'+
    '<label>Quote or cost source<input name="source" type="text" maxlength="180" value="'+esc(source)+'" placeholder="Vendor or estimate basis" '+(included?'required':'')+'></label>'+
    '<label>Quote date<input name="date" type="date" value="'+esc(date)+'"></label>'+
    '<label class="est-check"><input name="included" type="checkbox" '+(included?'checked':'')+'> Included in another item</label>'+
    '<div class="est-actions"><button type="submit">Save rate</button>'+
    (override?'<button type="button" data-reset-rate>'+ (item.benchmark?'Restore reference rate':'Clear project rate')+'</button>':'')+'</div></form></div></details>';
}
function groupHTML(scope,model,settings){
  const items=model.items.filter(item=>item.scope===scope);if(!items.length)return '';
  const priced=items.filter(i=>i.cents!=null);
  const subtotal=priced.reduce((v,i)=>v+i.cents,0);
  return '<details class="qa-card est-group" data-est-group="'+scope+'"><summary><span>'+groups[scope]+'</span><span>'+
    (priced.length?money(subtotal):'—')+'</span></summary><div class="est-group-body">'+
    (['walk','curb','pave','water','sanitary','storm'].includes(scope)&&items.some(i=>!i.key.startsWith('manual:'))?'<button type="button" class="qa-link" data-estimate-scope="'+scope+'">View '+groups[scope].toLowerCase()+' takeoff</button>':'')+
    (scope==='pave'&&items.some(i=>!i.key.startsWith('manual:'))?'<label class="est-method">Pavement pricing<select data-paving-method><option value="section">Complete section · $/SF</option><option value="courses" '+(settings.pavingMethod==='courses'?'selected':'')+'>Individual courses · $/US ton</option></select></label>':'')+
    items.map(itemHTML).join('')+'</div></details>';
}
function marketHTML(){
  return '<details class="qa-card est-market"><summary>Commodity benchmarks</summary>'+
    '<p class="qa-note">Use these indicators to check a supplier quote. Installed bids already include materials, labor and equipment.</p>'+
    marketSignals.map(s=>'<div class="est-market-row"><span><b>'+esc(s.label)+'</b><small>'+sourceLink(s.url,s.source)+' · '+esc(s.date)+'</small></span><strong>'+esc(s.value)+' <small>'+esc(s.unit)+'</small></strong></div>'+(s.note?'<p class="qa-note">'+esc(s.note)+'</p>':'')).join('')+'</details>';
}
function priceSources(model){
  if(!model.priced)return '';
  let projectCents=0,marketCents=0;
  for(const item of model.items){
    if(item.cents==null)continue;
    if(item.override)projectCents+=item.cents;
    else marketCents+=item.cents;
  }
  const rows=[['Project rates and contractor quotes',projectCents],['Public benchmarks',marketCents],['Job allowances',model.allowances.cents]];
  return '<details class="est-sources" data-est-section="sources"><summary>Price sources</summary><dl>'+
    rows.map(([label,cents])=>'<div><dt>'+label+'</dt><dd>'+money(cents)+'</dd></div>').join('')+'</dl></details>';
}
export function renderEstimate(ctx,m=estimateModel(ctx)){
  const settings=ctx.project.estimatePricing||{};
  return '<section class="qa-card est-summary"><h3>Project estimate</h3><div class="est-kpis">'+
    '<div><small>Priced subtotal</small><strong data-est-total>'+(m.priced?money(m.totalCents):'—')+'</strong></div>'+
    '<div><small>Items awaiting prices</small><strong data-est-unpriced>'+m.unpriced+'</strong></div>'+
    '<div><small>Flagged cost included</small><strong data-est-provisional>'+(m.priced?money(m.provisionalCents):'—')+'</strong></div></div>'+
    (m.pending?'<p class="qa-note">'+m.pending+' item'+(m.pending===1?' has':'s have')+' incomplete quantity coverage.</p>':'')+
    priceSources(m)+(m.items.length?'':'<p class="qa-note">Add a quantity from your plan to start pricing.</p>')+'</section>'+
    '<div class="est-bid-tools">'+renderQuoteLibrary(ctx,m)+renderRevisions(ctx,m)+'</div>'+
    '<label class="est-region">Default rates for measured takeoff<select data-est-market><option value="project">Project quotes only</option><option value="virginia" '+(settings.market==='virginia'||(settings.market!=='project'&&ctx.basis?.sources?.size)?'selected':'')+'>Virginia public benchmarks</option></select><small>Added items can use their own reference.</small></label>'+
    Object.keys(groups).map(k=>groupHTML(k,m,settings)).join('')+renderEstimateItems(ctx.project)+allowancesMarkup(settings)+
    (m.streets.length?'<details class="qa-card est-streets"><summary>Cost by street</summary>'+m.streets.map(s=>'<div class="est-market-row"><span>'+esc(s.name)+'<small>'+s.unpriced.size+' unpriced items</small></span><b>'+(s.priced?money(s.cents):'—')+'</b></div>').join('')+'<div class="est-market-row"><b>Job subtotal</b><b>'+(m.priced?money(m.totalCents):'—')+'</b></div></details>':'')+
    marketHTML()+((m.items.length || m.allowances.enabled)?'<div class="est-download"><button type="button" data-est-export>Export estimate CSV</button></div>':'');
}
function csvValue(value){
  let t=String(value??'');if(/^[\s]*[=+\-@\t\r]/.test(t))t="'"+t;
  return '"'+t.replaceAll('"','""')+'"';
}
export function estimateCSV(ctx){
  const m=estimateModel(ctx);
  const rows=[['Record','Scope','Bid item','Street','Quantity','Unit','Rate USD','Cost USD','Cost basis','Reference or quote','Date','Flags and inclusions','Source URL']];
  for(const item of m.items){
    const status=item.included?'Included elsewhere':item.override?'Project rate':item.benchmark?'Virginia public reference':'Unpriced';
    const src=item.override?.source??item.benchmark?.title, date=item.override?.date??item.benchmark?.date;
    const url=item.override?'':item.benchmark?.url || '';
    const line=(record,street,q,cents,note)=>rows.push([record,groups[item.scope],item.label,street,q,item.unit,item.rate,cents==null?'':(cents/100).toFixed(2),status,src,date,note,url]);
    const unique=[...new Set(item.parts.map(p=>p.flag).filter(Boolean))];
    line('Bid item','',item.quantity,item.cents,[item.note,...unique].join(' · '));
    for(const p of item.parts)line('Allocation',p.street,p.quantity,p.cents,(p.run?'Run '+p.run+' · ':'')+p.flag);
  }
  for(const a of m.allowances.rows)if(a.enabled)rows.push(['Allowance','Job allowances',a.label,job,a.quantity,a.unit,a.rate,a.cents==null?'':(a.cents/100).toFixed(2),'Job allowance','','','Additional to quoted work','']);
  rows.push(['Priced subtotal','','','','','','',m.priced?(m.totalCents/100).toFixed(2):'','','','','','']);
  return rows.map(r=>r.map(csvValue).join(',')).join('\r\n');
}
export function bindEstimate(root,ctx,model=estimateModel(ctx)){
  const {project,onChange}=ctx;
  const settings=project.estimatePricing||{};
  const update=(changes)=>{
    // A save redraws this pane. Keep the user's chosen section in place.
    const openDetails=[...root.querySelectorAll('details[open]')];
    const open=openDetails.flatMap(el=>{
      const attr=['data-est-item','data-est-group','data-est-section'].find(name=>el.hasAttribute(name));
      return attr?[[attr,el.getAttribute(attr)]]:[];
    });
    onChange(changes);
    for(const el of root.querySelectorAll('details'))if(open.some(([key,val])=>el.getAttribute(key)===val))el.open=true;
  };
  bindAllowances(root,settings,update);
  const panelContext={...ctx,onChange:update};
  bindEstimateItems(root,panelContext);
  bindRevisions(root,panelContext,model);
  bindQuoteLibrary(root,panelContext,model);
  const market=root.querySelector('[data-est-market]');
  if(market)market.onchange=()=>update({...settings,market:market.value==='virginia'?'virginia':'project'});
  const byKey=new Map(model.items.map(item=>[item.key,item]));
  for(const form of root.querySelectorAll('form[data-rate-key]')){
    const key=form.dataset.rateKey,item=byKey.get(key);
    const rate=form.elements.namedItem('rate'), source=form.elements.namedItem('source'), date=form.elements.namedItem('date'), included=form.elements.namedItem('included');
    included.onchange=()=>{
      rate.disabled=included.checked; rate.required=!included.checked;
      source.required=included.checked; source.placeholder=included.checked?'Which item covers this work?':'Vendor or estimate basis';
    };
    form.onsubmit=e=>{
      e.preventDefault(); if(!form.reportValidity())return;
      if(included.checked&&!source.value.trim()){source.value='';source.reportValidity();return;}
      const quote={unit:item.unit,source:source.value.trim(),date:date.value};
      if(included.checked)quote.included=true;
      else {
        if(!rate.value.trim()||!usdRate(rate.valueAsNumber))return;
        quote.rate=c(rate.valueAsNumber)/100;
      }
      update({...settings,rates:{...settings.rates,[key]:quote}});
    };
    const reset=form.querySelector('[data-reset-rate]');
    if(reset)reset.onclick=()=>{const rates={...settings.rates};delete rates[key];update({...settings,rates});};
  }
  const method=root.querySelector('[data-paving-method]');
  if(method)method.onchange=()=>update({...settings,pavingMethod:method.value==='courses'?'courses':'section'});
  const exportButton=root.querySelector('[data-est-export]');
  if(exportButton&&ctx.download) exportButton.onclick=()=>ctx.download((project.name||'Community').replace(/[^a-z\d -]/gi,'_')+'-estimate.csv',new Blob(['\uFEFF',estimateCSV(ctx)],{type:'text/csv;charset=utf-8'}));
}
