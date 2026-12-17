import {pavingSplit} from './takeoff-boundaries.mjs?v=r40';
import {renderSite,bindSite,siteBidItems} from './takeoff-site.mjs?v=r40';
import {renderScenarios,bindScenarios} from './takeoff-scenarios.mjs?v=r40';
import {renderQuoteRequest,bindQuoteRequest} from './takeoff-quote-request.mjs?v=r40';
import {renderBidReview,bindBidReview} from './takeoff-bid-review.mjs?v=r40';
import {renderEstimateExtras, bindEstimateExtras} from './takeoff-estimate-extras.mjs?v=r40';
import {hasPipeSpec, manualBidItems, renderEstimateItems, bindEstimateItems} from './takeoff-estimate-items.mjs?v=r40';
import {bidAllowances, allowancesMarkup, bindAllowances} from './takeoff-bid-allowances.mjs?v=r40';
import {rateBook, marketSignals} from './takeoff-rate-book.mjs?v=r40';
import {renderQuoteLibrary, bindQuoteLibrary} from './takeoff-quote-library.mjs?v=r40';
import {renderRevisions, bindRevisions} from './takeoff-bid-revisions.mjs?v=r40';

const job = 'Job-wide';
const pendingStreet = 'Street to verify';
const groups = {walk:'Sidewalks & ramps', pave:'Asphalt', curb:'Curb & gutter', water:'Water', sanitary:'Sanitary', storm:'Storm', erosion:'Erosion & sediment control', site:'Earthwork & site',other:'Other work'};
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
      for(const piece of pavingSplit(ctx.books.pave,streetName,area,flag)){
        const value=piece.quantity*section.depths[i]/12*density/2000;
        const id=JSON.stringify([streetName,piece.flag,piece.segment]);
        const p=areas.get(id)||{...piece,quantity:0};
        p.quantity+=value;areas.set(id,p);
      }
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
    const review=b.checks?.find(x=>x.title.startsWith(size+' in ')&&x.kind==='review');
    const flag=review?review.title+' · '+review.body:'Street allocation estimated from the plan trace';
    const parts=[...byStreet].map(([street,allocated])=>part(street,allocated,flag));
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
// Legacy scope-wide utility prices cannot be attributed to individual materials.
// Use the complete label so class, rating and installation qualifiers remain distinct.
function traceToken(s){
  let a=2166136261,b=5381;
  for(let i=0;i<s.length;i++){const n=s.charCodeAt(i);a=Math.imul(a^n,16777619);b=Math.imul(b,33)^n;}
  return (a>>>0).toString(36)+'-'+(b>>>0).toString(36);
}
function savedPipeItems(scope,book,project){
  const items=new Map(),byStreet=new Map(),copies=new Map();
  const prior=project.estimatePricing?.rates?.[scope+'-manual'];
  const legacy=prior?' The earlier combined price is on hold. Review the rate for each pipe.':'';
  let i=0;
  for(const f of book.features){
    if(!f.m||!valid(f.value))continue;
    i++;
    const label=String(f.m.tag||'').trim().replace(/\s+/g,' ');
    const requireSpec=!hasPipeSpec(label);
    let identity=label.toLowerCase();
    if(requireSpec){
      // Untagged lines on the same street may be different pipes. Keep each separate.
      const token=traceToken(JSON.stringify([f.s?.source,f.s?.page,identity,f.street,f.m.points]));
      const copy=copies.get(token)||0;copies.set(token,copy+1);
      identity=token+'-'+copy;
    }
    const key=scope+(requireSpec?'-check:':'-trace:')+encodeURIComponent(JSON.stringify(identity));
    if(!items.has(key)){
      const title=requireSpec?('Trace '+i+' · '+(label||f.street||groups[scope])):label;
      const row=bidItem(scope,key,title,'LF',0,[],'Saved pipe trace.'+legacy);
      // Free-text tags may contain addresses. Require a separate export description.
      row.manual=true;row.requireSpec=requireSpec;
      items.set(key,row);
    }
    const row=items.get(key),street=f.street||pendingStreet;
    if(!byStreet.has(street))byStreet.set(street,new Map());
    const entries=byStreet.get(street);
    entries.set(row,(entries.get(row)||0)+f.value);
  }
  // Split each reconciled street total before extending prices so pennies of LF
  // from separate raw measurements cannot drift away from the job total.
  for(const [street,entries] of byStreet){
    const target=book.rows.get(street).qty;
    const shares=distribute([...entries.values()],c(target));
    let i=0;
    for(const row of entries.keys()){
      const amount=shares[i++]/100;
      row.quantity+=amount;
      const flag=[flagsFor(book,street),row.requireSpec?'Confirm pipe size and material before pricing.':''].filter(Boolean).join(' · ');
      row.parts.push(part(street,amount,flag));
    }
  }
  return [...items.values()];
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
    else result.push(bidItem('pave','asphalt','Complete pavement section','SF',p.total,streetParts(p,'qty').flatMap(a=>pavingSplit(p,a.street,a.quantity,a.flag)),'Installed quote for all courses including stone. Review street sections and the temporary turnaround.'));
  }
  if(valid(g.total)) result.push(bidItem('curb','curb','Curb & gutter','LF',g.total,streetParts(g,'qty'),'Confirm curb section, bedding and openings in the installed quote.'));
  if(b.water.report) result.push(...waterItems(b.water));
  for(const scope of ['sanitary','storm'])if(b[scope].pipes.length) result.push(...pipeItems(b[scope],scope));
  for(const scope of ['water','sanitary','storm'])if(valid(b[scope].total)&&!b[scope].report) result.push(...savedPipeItems(scope,b[scope],project));
  if(b.storm.report&&ctx.basis?.sources?.has(8)){
    const types=new Map();
    for(const [id,label] of ctx.basis.data?.structures||[]) {
      const row=types.get(label)||{count:0,ids:[]};row.count++;row.ids.push(id);types.set(label,row);
    }
    for(const [label,row] of types)result.push(bidItem('storm','structure:'+label,label,'EA',row.count,[part(job,row.count)],
      'C-8 structure '+row.ids.join(', ')+'.'));
  }
  return result.concat(manualBidItems(project),siteBidItems(project));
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
    const matches=saved?.specIdentity?saved.specIdentity===item.specIdentity:!item.referenceMismatch;
    const confirmed=!item.requireSpec||(typeof saved?.quoteSpec==='string'&&saved.quoteSpec.trim().length>=3);
    item.override=matches&&confirmed&&saved?.unit===item.unit&&((saved.included && saved.source) || usdRate(saved.rate))?saved:null;
    if(saved&&!matches){
      item.benchmark=null;
      for(const p of item.parts)p.flag=[p.flag,'Specification changed. Reconfirm this rate.'].filter(Boolean).join(' · ');
    }
    if(item.requireSpec&&item.override){
      item.note+=' Priced as '+saved.quoteSpec.trim()+'. Verify this specification against the plan.';
      for(const p of item.parts)p.flag=p.flag.replace('Confirm pipe size and material before pricing.','Pipe specification supplied by estimator.');
    }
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
  return {lots:estimateLotCount(project),allowances,items,totalCents,provisionalCents,unpriced,priced,pending,included,streets:[...streets.values()].sort((a,b)=>a.name.localeCompare(b.name))};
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
// The same numbered lot can be present on both a layout sheet and the overall plan.
export function estimateLotCount(project){
  const names=new Set();
  for(const sheet of project?.sheets||[])for(const lot of sheet?.lots||[]){
    const raw=String(lot?.name??'').trim().replace(/\s+/g,' ').toLowerCase();
    const number=/^(?:lot\s*)?[#-]?\s*0*([1-9]\d*)$/.exec(raw);
    if(raw)names.add(number?.[1]||raw);
  }
  return names.size;
}
function reviewHTML(item,ctx){
  const flags=new Map();
  for(const p of item.parts){
    if(!p.flag)continue;
    const pipe=p.run!=null&&ctx.books[item.scope]?.pipes?.find(r=>String(r.id)===String(p.run));
    if(!pipe){
      const sheets=ctx.books[item.scope]?.checks?.filter(c=>p.flag.includes(c.title)).flatMap(c=>c.sheets||[])||[];
      const target=ctx.books[item.scope]?.rows?.has(p.street)&&item.scope!=='water'?p.street:'';
      flags.set(p.flag,sheets.length?'<button type="button" data-estimate-scope="'+esc(item.scope)+'" data-estimate-street="'+esc(target)+'" data-estimate-checks>'+glyph('layers')+' Review '+[...new Set(sheets)].map(n=>'C-'+esc(n)).join(' · ')+chevron+'</button>':'');
      continue;
    }
    const label=pipe.profile||item.key==='storm8'?'Compare Run '+p.run+' drawings':'Review Run '+p.run+' schedule';
    flags.set(p.flag,`<button type="button" data-estimate-scope="${esc(item.scope)}" data-estimate-run="${esc(p.run)}">${glyph('layers')}${esc(label)}${chevron}</button>`);
  }
  if(!flags.size)return '';
  return `<section class="ed-reasons"><strong>${glyph('flag')} Plan review${flags.size>1?' · '+flags.size:''}</strong>
     ${[...flags].map(([flag,button])=>'<p>'+esc(flag)+'</p>'+button).join('')}</section>`;
}
function itemHTML(item,ctx){
  const override=item.override, included=item.included, source=override?.source || '', date=override?.date||'';
  const rate=item.rate==null?'':String(item.rate);
  const status=included?'Included elsewhere':override?(isQuote(item)?'Contractor quote':'Project rate'):item.benchmark?'Public reference':'Awaiting rate';
  const flags=[...new Set(item.parts.filter(p=>p.flag).map(p=>p.flag))];
  const runs=item.parts.filter(p=>p.flag&&p.run!=null);
  const haulIn=item.key==='site:importLoose',haulOut=item.key==='site:exportLoose';
  const itemUnit=haulIn||haulOut?'loose CY':item.key==='site:fill'?'compacted CY':item.key==='site:cut'?'bank CY':item.unit;
  const rateTitle=haulIn?'Delivered rate':haulOut?'Haul &amp; disposal':item.key==='site:fill'?'Placement rate':item.key==='site:cut'?'Excavation rate':'Installed rate';
  const reviewHint=runs.length?'<small class="ed-review-hint">'+glyph('layers')+(runs.length===1?'Review plan drawings':'Review '+runs.length+' runs')+'</small>':'';
  const right=included?'Included':item.quantity==null?'Quantity pending':item.cents==null?'Unpriced':money(item.cents);
  return '<details class="est-item" data-missing="'+needsPrice(item)+'" data-flags="'+hasFlag(item)+'" data-est-item="'+esc(item.key)+'"><summary>'+
    '<span><b>'+esc(item.label)+'</b><small>'+esc(qty(item.quantity))+(item.quantity==null?'':' '+esc(itemUnit))+' · '+status+'</small>'+reviewHint+'</span>'+
    '<span class="est-amount"><span class="ed-item-total">'+right+'</span><span class="ed-flagged">'+(item.cents==null?right:money(item.provisionalCents))+'</span><small>'+(item.rate==null?'':money(c(item.rate))+' / '+esc(itemUnit))+'</small></span></summary>'+
    `<div class="est-editor ed-editor" data-edit-key="${esc(item.key)}">
      <div class="ed-editor-title"><span>${esc(groups[item.scope])} · ${esc(qty(item.quantity))}${item.quantity==null?'':' '+esc(itemUnit)}</span>
      <h4>${esc(item.label)}</h4><button type="button" data-close-editor aria-label="Close rate editor">${glyph('close')}</button></div>
      ${reviewHTML(item,ctx)}`+(flags.length&&item.cents!=null&&item.cents!==item.provisionalCents?'<p class="ed-portion">'+money(item.provisionalCents)+' of '+money(item.cents)+' flagged. The rate applies to the full quantity.</p>':'')+'<p>'+esc(item.note)+'</p>'+rateSource(item)+
    '<form data-rate-key="'+esc(item.key)+'"><label>' + rateTitle + ' ($/'+esc(itemUnit)+')<input name="rate" type="number" inputmode="decimal" min="0" max="100000000" step=".01" value="'+esc(rate)+'" placeholder="Enter rate" '+(included?'disabled':'required')+'></label>'+
    '<label>Quote or cost source<input name="source" type="text" maxlength="180" value="'+esc(source)+'" placeholder="Vendor or estimate basis" '+(included?'required':'')+'></label>'+
    '<label>Quote date (optional)<input name="date" type="date" value="'+esc(date)+'"></label>'+
    '<label class="ed-rate-kind">Rate type<select name="origin"><option value="manual">Manual estimate</option><option value="contractor" '+(isQuote(item)?'selected':'')+'>Contractor quote</option></select></label>'+
    (item.requireSpec||override?.quoteSpec?`<label class="ed-spec">Quoted specification<input name="quoteSpec" type="text" maxlength="160" minlength="3" placeholder="e.g. 6-inch PVC" value="${esc(override?.quoteSpec)}" ${item.requireSpec?'required':''}></label>`:'')+
    '<label class="est-check"><input name="included" type="checkbox" '+(included?'checked':'')+'> Included in another item</label>'+
    '<div class="est-actions"><button type="submit">Save rate</button><button type="submit" data-next-price>Save &amp; next unpriced</button>'+

    (override?'<button type="button" data-reset-rate>'+ (item.benchmark?'Restore reference rate':'Clear project rate')+'</button>':'')+'</div></form></div></details>';
}
// The estimate view uses the same model as revisions, the CSV and the rate editor.
const drawings={
  review:'M5 21V4M5 5c5-5 10 3 15-1v10c-5 4-10-4-15 1',
  request:'M2 5h20v14H2zM3 6l9 7 9-7',
  compare:'M3 3h7v18H3zM14 3h7v18h-7zM5 7h3M5 11h3M16 7h3M16 11h3M16 15h3',
  print:'M6 9V3h12v6M6 17H2V9h20v8h-4M6 14h12v7H6zM18 11h1',
  chevron:'M9 5l7 7-7 7',close:'M6 6l12 12M6 18L18 6',down:'M5 9l7 7 7-7',
  download:'M12 3v12m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
  layers:'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  walk:'M3 16h18v4H3zM4 16l4-12h8l4 12M7 8h10M5.5 12h13M12 4v12',
  pave:'M3 20 8 4M21 20 16 4M12 4v3m0 4v2m0 4v3',
  curb:'M2 16l10-6 10 6-10 6zM2 16v-5l10-6v5M2 11l4 2 10-6-4-2m4 2v5M6 13v5',
  water:'M12 2c-2 4-7 8-7 12a7 7 0 0 0 14 0c0-4-5-8-7-12ZM8.5 14.5a3.5 3.5 0 0 0 3 3',
  sanitary:'M2 6h7a9 9 0 0 1 9 9v5h-7v-5a2 2 0 0 0-2-2H2zM4.5 4v11M9 18h11M10 6l-1 7M11 15l7-1',
  storm:'M6 15a4 4 0 0 1-.5-8 6 6 0 0 1 11.6 1A3.5 3.5 0 1 1 18 15M9.5 14l-1 3m5-3-2 6m5-3-1 3M6 19l-.5 1.5',
  site:'M2 17l7-10 4 6 3-5 6 9H2zM2 21h20M18 2v4m-2-2h4',
  scenarios:'M3 20V9h4v11H3zM10 20V4h4v16h-4zM17 20V12h4v8h-4z',
  erosion:'M2 17l6-10 5 6 3-4 6 8M2 20h20',
  other:'M3 5h18v14H3zM7 10h10M7 14h5',
  missing:'M3 5a2 2 0 0 1 2-2h7l10 10-9 9L3 12zM7.5 8a.6.6 0 1 0-.1 0Z',
  flag:'M5 21V4M5 5c5-5 10 3 15-1v10c-5 4-10-4-15 1',
  quotes:'M5 3h10l4 4v14H5zM14 3v5h5M8 12h8M8 16h6',
  revisions:'M3 10a9 9 0 1 1 1.5 7M3 4v6h6m3-3v5l3 2',
  streets:'M2 5l7-2 6 2 7-2v16l-7 2-6-2-7 2zM9 3v16m6-14v16',
  manual:'M4 4h6v6H4zM4 14h6v6H4zM14 4h6v6h-6zM14 17h7m-3.5-3.5v7',
  allowances:'M3 6h18v14H3zM8 6V3h8v3M3 11c4 2 14 2 18 0M12 11v4',
  sources:'M3 7h5m4 0h9M3 17h9m4 0h5M8 4h4v6H8zM12 14h4v6h-4z',
  benchmarks:'M3 3v17h18M6 14l5-5 4 3 6-7m-5 0h5v5',
  tools:'M8 4h12v17H4V4h4M8 3h8v4H8zM8 11h8m-8 4h6',
  grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'
};
const glyph=key=>'<svg class="ed-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="'+drawings[key]+'"/></svg>';
const tile=key=>'<span class="ed-tile ed-'+key+'">'+glyph(key)+'</span>';
const chevron='<span class="ed-next">'+glyph('chevron')+'</span>';
const hasFlag=i=>i.parts.some(p=>p.flag);
const needsPrice=i=>!i.included&&i.rate==null;
const currency=n=>n==null?'—':money(n);
const plural=(n,word)=>n+' '+word+(n===1?'':'s');
function takeoffCaption(scope,items,ctx){
  const b=ctx.books[scope];
  if(!b||items.every(i=>i.key.startsWith('manual:')))return plural(items.length,'item');
  const hint=[];
  if(valid(b.total))hint.push(qty(b.total)+(scope==='pave'?' SF':' LF'));
  if(scope==='walk'&&valid(b.ramps))hint.push(plural(b.ramps,'ramp'));
  if(items.some(i=>i.key.startsWith('manual:')))hint.push('Extra items');
  return hint.join(' · ')||plural(items.length,'item');
}
function groupHTML(scope,model,settings,ctx){
  const items=model.items.filter(i=>i.scope===scope);if(!items.length)return '';
  const priced=items.filter(i=>i.cents!=null);
  const subtotal=priced.reduce((v,i)=>v+i.cents,0);
  const share=model.totalCents>0?100*subtotal/model.totalCents:0;
  const missed=items.filter(needsPrice).length;
  const flagged=items.filter(hasFlag), flags=flagged.length;
  const flaggedPaid=flagged.filter(i=>i.cents!=null);
  const flagCost=flaggedPaid.reduce((n,i)=>n+i.provisionalCents,0);
  const flagMissing=flagged.filter(needsPrice).length;
  const flagStatus=flaggedPaid.length?money(flagCost):flagMissing?'Needs pricing':flagged.every(i=>i.included)?'Included':'Qty pending';
  const included=items.filter(i=>i.included).length;
  const openQty=items.filter(i=>i.quantity==null||i.partial).length;
  const note=missed?missed+' unpriced':openQty?'Check quantity':included===items.length?'Included elsewhere':'';
  const status=priced.length?money(subtotal):missed?'Needs pricing':included===items.length?'Included':'Qty pending';
  const review=flags?'<span class="ed-normal ed-scope-flag" title="'+flags+' flagged items">'+glyph('flag')+(flaggedPaid.length?money(flagCost):plural(flags,'flag'))+'</span>':'';
  const hasPlanItems=items.some(i=>!i.key.startsWith('manual:'))&&ctx.books[scope];
  return `<details class="est-group ed-${scope}" data-est-group="${scope}" data-missing="${missed}" data-flags="${flags}">
    <summary>${tile(scope)}<span class="ed-scope-name"><b>${esc(groups[scope])}</b><small class="ed-normal">${esc(takeoffCaption(scope,items,ctx))}</small><small class="ed-pending">${plural(items.length,'item')} in scope</small><small class="ed-flagged">${plural(flags,'flagged item')}</small></span>
    <span class="ed-share">${review}<span class="ed-share-row">${priced.length&&model.totalCents>0?`<span class="ed-track"><i style="width:${share.toFixed(4)}%"></i></span><span title="Share of priced subtotal">${share.toFixed(2)}%</span>`:''}</span></span>
    <span class="ed-sum ed-normal">${priced.length?`<b>${status}</b>`:`<span class="ed-empty-price">${status}</span>`}${note&&priced.length?`<small>${note}</small>`:''}</span>
    <span class="ed-sum ed-pending"><span class="ed-empty-price">${missed} unpriced</span></span>
    <span class="ed-sum ed-flagged">${flaggedPaid.length?`<b>${flagStatus}</b>`:`<span class="ed-empty-price">${flagStatus}</span>`}${flaggedPaid.length&&flagMissing?`<small>${flagMissing} unpriced</small>`:''}</span>${chevron}
    </summary><div class="est-group-body">
    ${hasPlanItems?'<button type="button" class="qa-link" data-estimate-scope="'+scope+'">View '+esc(groups[scope].toLowerCase())+' takeoff '+glyph('chevron')+'</button>':''}
    ${scope==='pave'&&hasPlanItems?'<label class="est-method">Pavement pricing<select data-paving-method><option value="section">Complete section · $/SF</option><option value="courses" '+(settings.pavingMethod==='courses'?'selected':'')+'>Individual courses · $/US ton</option></select></label>':''}
    ${items.map(i=>itemHTML(i,ctx)).join('')}</div></details>`;
}
function marketHTML(){
  return '<details class="qa-card est-market"><summary>Commodity benchmarks</summary>'+
    '<p class="qa-note">Use these indicators to check a supplier quote. Installed bids already include materials, labor and equipment.</p>'+
    marketSignals.map(s=>'<div class="est-market-row"><span><b>'+esc(s.label)+'</b><small>'+sourceLink(s.url,s.source)+' · '+esc(s.date)+'</small></span><strong>'+esc(s.value)+' <small>'+esc(s.unit)+'</small></strong></div>'+(s.note?'<p class="qa-note">'+esc(s.note)+'</p>':'')).join('')+'</details>';
}
const isQuote=i=>['contractor-sheet','contractor-quote'].includes(i.override?.origin);
export function sourceMix(model){
  const result=[
    {key:'quote',name:'Contractor quotes',color:'#26836f'},
    {key:'public',name:'Public benchmarks',color:'#5772bd'},
    {key:'manual',name:'Manual estimates',color:'#8867a9'},
    {key:'allowance',name:'Job allowances',color:'#b27a31'}
  ];
  for(const group of result){group.cents=0;group.items=[];}
  for(const i of model.items){
    if(i.cents==null)continue;
    const g=result[!i.override?1:isQuote(i)?0:2];
    g.cents+=i.cents;g.items.push(i);
  }
  const a=result[3];a.cents=model.allowances.cents;
  a.items=model.allowances.rows.filter(i=>i.enabled&&i.cents!=null);
  return result;
}
function priceSources(m){
  const mix=sourceMix(m);
  const pct=n=>m.totalCents?100*n/m.totalCents:0;
  const body=mix.filter(g=>g.items.length).map(g=>
   '<details class="ed-mix-row"><summary><i style="background:'+g.color+'"></i><span>'+g.name+'<small>'+plural(g.items.length,'item')+(m.totalCents?' · '+pct(g.cents).toFixed(1)+'%':'')+'</small></span><b>'+money(g.cents)+'</b></summary>'+
   g.items.map(i=>'<div><span>'+esc(i.label)+'<small>'+esc(i.override?.source||i.benchmark?.title||g.name)+'</small></span><b>'+money(i.cents)+'</b></div>').join('')+'</details>').join('');
  return '<section class="ed-coverage"><h4>Where the prices come from</h4><p>'+m.priced+' priced · '+m.unpriced+' unpriced · '+m.included+' covered elsewhere</p>'+
    (m.totalCents?'<div class="ed-colorbar">'+mix.map(g=>'<i style="background:'+g.color+';width:'+pct(g.cents)+'%"></i>').join('')+'</div>':'')+body+
    '<p>Shares cover the priced subtotal only. Item counts do not measure budget completion. Previously typed rates appear as manual estimates unless marked as quotes.</p></section>';
}
const toolsList=[
  ['Quantities & review',[['review','Plan flags'],['site','Earthwork & site'],['manual','Project quantities'],['streets','Cost by street']]],
  ['Pricing',[['request','Request prices'],['quotes','Rate sheets'],['compare','Compare quotes'],['allowances','Job allowances'],['sources','Price sources'],['benchmarks','Commodities']]],
  ['Decisions & reports',[['scenarios','Compare scenarios'],['revisions','Revisions'],['print','Print estimate'],['download','Export CSV']]]
];
function adjustmentSources(settings,model,defaults){
  return `<details class="qa-card" data-est-section="sources"><summary>Price sources</summary>
    ${priceSources(model)}
    <label class="est-region">Default rates for measured takeoff<select data-est-market><option value="project">Project quotes only</option><option value="virginia" ${defaults?'selected':''}>Virginia public benchmarks</option></select><small>Added items can use their own reference.</small></label>
    </details>`;
}
function streetPanel(m){
  return '<details class="qa-card est-streets" data-est-section="streets"><summary>Cost by street</summary>'+
    (m.streets.length?m.streets.map(s=>'<div class="est-market-row"><span>'+esc(s.name)+'<small>'+plural(s.unpriced.size,'unpriced item')+'</small></span><b>'+currency(s.priced?s.cents:null)+'</b></div>').join('')+
     '<div class="est-market-row"><b>Job subtotal</b><b>'+currency(m.priced?m.totalCents:null)+'</b></div>':'<p class="qa-note">Assign items to streets to see subtotals here.</p>')+'</details>';
}
export function renderEstimate(ctx,m=estimateModel(ctx)){
  const settings=ctx.project.estimatePricing||{};
  const total=m.items.length+m.allowances.enabled;
  const partial=m.unpriced||m.pending;
  const lots=estimateLotCount(ctx.project);
  const lotCost=m.priced&&lots?`<div class="ed-lot" data-lot-count="${lots}"><b>${money(Math.round(m.totalCents/lots))}</b> per lot · ${plural(lots,'lot')}${partial?' · priced items only':''}</div>`:'';
  const defaults=settings.market==='virginia'||(settings.market!=='project'&&ctx.basis?.sources?.size);
  const counts=m.priced+' of '+total+' items priced'+(m.included?' · '+m.included+' included elsewhere':'');
  const flagged=m.items.filter(hasFlag).length;
  const allowances=m.allowances;
  const extra=allowances.enabled?`<button type="button" data-ed-tool="allowances" data-missing="${allowances.pending}" data-flags="0" class="ed-extras">Job allowances <b class="ed-normal">${allowances.priced?money(allowances.cents):'Needs pricing'}</b><b class="ed-pending">${allowances.pending} unpriced</b>${chevron}</button>`:'';
  const tools=toolsList.map(([heading,actions])=>'<section class="ed-toolset"><h4>'+heading+'</h4><div>'+actions.map(([key,name])=>{
    const attr=key==='print'?'data-est-print':key==='download'?'data-export-copy '+(total?'':'disabled'):'data-ed-tool="'+key+'" aria-pressed="false"';
    return '<button type="button" '+attr+'>'+glyph(key)+'<span>'+name+(key==='review'&&flagged?'<b class="br-count">'+flagged+'</b>':'')+'</span></button>';
  }).join('')+'</div></section>').join('');
  const mix=sourceMix(m).filter(g=>g.items.length);
  const mixTitle=mix.length===1?mix[0].name:mix.length?'Price sources · '+mix.length:'Price sources';
  const filter=[['all','All'],['missing','Unpriced'],['flags','Flagged']].map(([id,title])=>`<button type="button" data-ed-filter="${id}" aria-pressed="${id==='all'}">${title}</button>`).join('');
  return `<div class="ed-dashboard">
    <section class="ed-total" aria-label="Project estimate">
      <div class="ed-blueprint" aria-hidden="true"><img alt="" data-ed-plan hidden></div>
      <div class="ed-caption">Priced subtotal ${partial?'<span class="ed-stage">Partial estimate</span>':''}</div>
      <strong data-est-total>${m.priced?money(m.totalCents):'—'}</strong>
      ${lotCost}
      <div class="ed-basis"><span>${total?counts:'Add a quantity to start'}</span>
        <button data-ed-tool="sources" type="button">${mixTitle}${glyph('chevron')}</button>
      </div>
    </section>
    <section class="ed-review ed-paper" aria-label="Review pricing">
      <button type="button" data-ed-filter="missing" aria-pressed="false" ${!m.unpriced?'disabled':''}>${tile('missing')}<span><b data-est-unpriced>${m.unpriced}</b><small>${m.unpriced===1?'Item awaiting a price':'Items awaiting prices'}</small></span>${m.unpriced?chevron:''}</button>
      <button type="button" data-ed-filter="flags" aria-pressed="false" ${!flagged?'disabled':''}>${tile('flag')}<span><b data-est-provisional>${m.priced?money(m.provisionalCents):'—'}</b><small>Flagged cost in subtotal${m.totalCents&&m.provisionalCents?" · "+(100*m.provisionalCents/m.totalCents).toFixed(1)+"%":""}</small></span>${flagged?chevron:''}</button>
    </section>
    <div class="ed-primary">
    <section class="ed-scopes ed-paper">
      <div class="ed-rowhead"><h3>Cost by scope<small class="ed-live-total">${m.priced?money(m.totalCents):'—'} · ${partial?'Partial subtotal':'Priced subtotal'}</small></h3><div class="ed-tabs" role="group" aria-label="Filter bid items">${filter}</div></div>
      ${m.pending?'<p class="ed-notice">'+plural(m.pending,'item')+' with incomplete quantity coverage.</p>':''}
      <div class="ed-hint" role="status" hidden></div>
      <div class="br-prompts">${flagged?'<button type="button" class="br-shortcut" data-ed-tool="review">Review plan flags →</button>':''}${m.unpriced?'<button type="button" class="br-shortcut" data-ed-tool="request">Request prices →</button>':''}</div>
      ${Object.keys(groups).map(k=>groupHTML(k,m,settings,ctx)).join('')}${extra}
      ${!total?'<div class="ed-blank"><p>Add a project quantity or open a measured scope to start your estimate.</p><button type="button" data-ed-tool="manual">Add a quantity</button></div>':''}
    </section>
    <div class="est-bid-tools">
      ${renderSite(ctx,m)}${renderScenarios(ctx,m,estimateLotCount)}${renderBidReview(ctx,m)}${renderQuoteRequest(ctx,m)}${renderEstimateExtras(ctx,m)}${renderQuoteLibrary(ctx,m)}${renderRevisions(ctx,m)}${streetPanel(m)}
      ${renderEstimateItems(ctx.project).replace('data-est-manual>','data-est-manual data-est-section="manual">')}
      ${allowancesMarkup(settings).replace(/data-bid-allowances( open)?>/,'data-bid-allowances data-est-section="allowances">')}
      ${adjustmentSources(settings,m,defaults)}${marketHTML().replace('est-market">','est-market" data-est-section="benchmarks">')}
    </div></div>
    <section class="ed-paper ed-tools"><div class="ed-rowhead"><h3>Estimate tools</h3></div>${tools}
      </section>
    <aside class="ed-paper ed-inspector" aria-label="Rate editor" hidden></aside>
    ${total?'<button class="ed-download" type="button" data-est-export>'+glyph('download')+'Export CSV</button>':''}
  </div>`;
}
function csvValue(value){
  let t=String(value??'');if(/^[\s]*[=+\-@\t\r]/.test(t))t="'"+t;
  return '"'+t.replaceAll('"','""')+'"';
}
export function estimateCSV(ctx){
  const m=estimateModel(ctx);
  const rows=[['Record','Scope','Bid item','Street','Quantity','Unit','Rate USD','Cost USD','Cost basis','Reference or quote','Date','Flags and inclusions','Source URL']];
  for(const item of m.items){
    const status=item.included?'Included elsewhere':item.override?(isQuote(item)?'Contractor quote':'Project rate'):item.benchmark?'Virginia public reference':'Unpriced';
    const src=item.override?.source??item.benchmark?.title, date=item.override?.date??item.benchmark?.date;
    const url=item.override?'':item.benchmark?.url || '';
    const line=(record,street,q,cents,note)=>rows.push([record,groups[item.scope],item.label,street,q,item.unit,item.rate,cents==null?'':(cents/100).toFixed(2),status,src,date,note,url]);
    const unique=[...new Set(item.parts.map(p=>p.flag).filter(Boolean))];
    line('Bid item','',item.quantity,item.cents,[item.note,...(item.override?.quoteSpec&&!item.requireSpec?['Quoted specification · '+item.override.quoteSpec]:[]),...unique].join(' · '));
    for(const p of item.parts)line('Allocation',p.street,p.quantity,p.cents,[p.run?'Run '+p.run:'',p.segment,p.flag].filter(Boolean).join(' · '));
  }
  for(const a of m.allowances.rows)if(a.enabled)rows.push(['Allowance','Job allowances',a.label,job,a.quantity,a.unit,a.rate,a.cents==null?'':(a.cents/100).toFixed(2),'Job allowance','','','Additional to quoted work','']);
  rows.push(['Priced subtotal','','','','','','',m.priced?(m.totalCents/100).toFixed(2):'','','','','','']);
  return rows.map(r=>r.map(csvValue).join(',')).join('\r\n');
}
// Navigation stays local to this render. Only explicit edits change the project.
function bindDashboard(root,m){
  const host=root.querySelector('.ed-dashboard'), panels=[...host.querySelectorAll('.est-bid-tools > details')];
  const list=host.querySelector('.ed-scopes'),hint=host.querySelector('.ed-hint');
  const primary=host.querySelector('.ed-primary');
  const filters=host.querySelectorAll('[data-ed-filter]'),buttons=host.querySelectorAll('[data-ed-tool]');
  const jump=target=>{
    const top=target.getBoundingClientRect().top;
    if(top<0||top>innerHeight*.54)target.scrollIntoView({block:'start'});
  };
  function sync(){
    const panel=panels.find(p=>p.open);
    list.hidden=!!panel;
    for(const button of buttons)button.setAttribute('aria-pressed',String(button.dataset.edTool===panel?.dataset.estSection));
  }
  function openTool(id,focus=false){
    for(const panel of panels)panel.open=panel.dataset.estSection===id;
    sync();
    if(focus){
      const panel=panels.find(p=>p.open);
      const target=panel?.querySelector('summary')||list.querySelector('[data-ed-filter][aria-pressed=true]');
      target?.focus({preventScroll:true});jump(primary);
    }
  }
  for(const panel of panels){
    const heading=panel.querySelector('summary');
    heading.insertAdjacentHTML('beforeend','<span class="ed-x" aria-label="Close">'+glyph('close')+'</span>');
    heading.onclick=e=>{e.preventDefault();openTool('',true)};
    panel.addEventListener('toggle',sync);
  }
  for(const button of buttons)button.onclick=()=>openTool(button.getAttribute('aria-pressed')==='true'?'':button.dataset.edTool,true);
  function setFilter(key,focus=false){
    const flags=key==='flags',miss=key==='missing';
    host.dataset.review=key;
    for(const b of filters)b.setAttribute('aria-pressed',String(b.dataset.edFilter===key));
    if(focus)openTool('');
    const count=flags?m.items.filter(hasFlag).length:m.unpriced;
    for(const node of list.querySelectorAll('[data-est-group],.ed-extras'))node.hidden=key!=='all'&&Number(node.dataset[key])===0;
    for(const node of list.querySelectorAll('[data-est-item]'))node.hidden=key!=='all'&&node.dataset[key]!=='true';
    hint.hidden=key==='all';
    hint.textContent=key==='all'?'':!count?(miss?'No prices outstanding.':'No flagged items.'):
      (flags?plural(count,'item')+' with plan flags. Amounts show only the flagged share of each cost.':plural(count,'item')+' awaiting prices. Open a scope to add a rate.');
    if(focus)jump(primary);
  }
  for(const b of filters)b.onclick=()=>setFilter(b.dataset.edFilter,true);
  sync();setFilter('all');
  return {setFilter,openTool,sync};
}

export function bindEstimate(root,ctx,model=estimateModel(ctx)){
  const {project,onChange}=ctx;
  const settings=project.estimatePricing||{};
  const dashboard=bindDashboard(root,model);
  const update=(changes)=>{
    const review=root.querySelector('.ed-dashboard').dataset.review;
    // A save redraws this pane. Keep the user's chosen section in place.
    const openDetails=[...root.querySelectorAll('details[open]')];
    const open=openDetails.flatMap(el=>{
      const attr=['data-est-item','data-est-group','data-est-section'].find(name=>el.hasAttribute(name));
      return attr?[[attr,el.getAttribute(attr)]]:[];
    });
    onChange(changes);
    if (review!=='all' && changes.customItems===settings.customItems)root.querySelector('.ed-tabs [data-ed-filter="'+review+'"]')?.click();
    for(const el of root.querySelectorAll('details'))if(!el.hidden&&open.some(([key,val])=>el.getAttribute(key)===val))el.open=true;
  };
  bindAllowances(root,settings,update);
  const panelContext={...ctx,onChange:update};
  bindEstimateItems(root,{...panelContext,onChange(changes){
    update(changes);
    if(changes.customItems?.length>=(settings.customItems?.length||0)){
      root.querySelector('.ed-tabs [data-ed-filter="all"]')?.click();
    }
  }});
  bindRevisions(root,panelContext,model);
  bindSite(root,panelContext,model);
  bindScenarios(root,panelContext,model,estimateModel,estimateLotCount);
  bindQuoteLibrary(root,panelContext,model);
  bindEstimateExtras(root,panelContext,model);
  bindQuoteRequest(root,panelContext,model);
  bindBidReview(root,panelContext,model,groups,dashboard);
  bindPricingWork(root,model);
  const market=root.querySelector('[data-est-market]');
  if(market)market.onchange=()=>update({...settings,market:market.value==='virginia'?'virginia':'project'});
  const byKey=new Map(model.items.map(item=>[item.key,item]));
  for(const form of root.querySelectorAll('form[data-rate-key]')){
    const key=form.dataset.rateKey,item=byKey.get(key);
    const rate=form.elements.namedItem('rate'), source=form.elements.namedItem('source'), date=form.elements.namedItem('date'), included=form.elements.namedItem('included');
    const origin=form.elements.namedItem('origin');
    origin.onchange=()=>{
      source.required=included.checked||origin.value==='contractor';
      source.setCustomValidity('');
    };
    source.addEventListener('input',()=>source.setCustomValidity(''));
    included.onchange=()=>{
      origin.disabled=included.checked;origin.onchange();
      rate.disabled=included.checked; rate.required=!included.checked;
      source.placeholder=included.checked?'Which item covers this work?':'Vendor or estimate basis';
    };
    origin.disabled=included.checked;origin.onchange();
    form.onsubmit=e=>{
      e.preventDefault(); if(!form.reportValidity())return;
      if(source.required&&!source.value.trim()){source.setCustomValidity('Enter the source for this rate.');source.reportValidity();return;}
      const quote={unit:item.unit,source:source.value.trim(),date:date.value};
      if(item.specIdentity)quote.specIdentity=item.specIdentity;
      const spec=form.elements.namedItem('quoteSpec');
      if(spec){
        const value=spec.value.trim();
        if((item.requireSpec||value)&&value.length<3){
          spec.setCustomValidity('Enter the quoted specification, at least three characters.');
          spec.reportValidity();spec.setCustomValidity('');return;
        }
        if(value)quote.quoteSpec=value;
      }
      if(included.checked)quote.included=true;
      else {
        if(!rate.value.trim()||!usdRate(rate.valueAsNumber))return;
        quote.rate=c(rate.valueAsNumber)/100;
        quote.origin=origin.value==='contractor'?'contractor-quote':'manual';
        if(item.override?.origin==='contractor-sheet'&&quote.origin==='contractor-quote'&&quote.source===item.override.source&&quote.rate===item.override.rate&&quote.date===item.override.date&&quote.quoteSpec===item.override.quoteSpec)quote.origin='contractor-sheet';
      }
      const next=e.submitter?.hasAttribute('data-next-price');
      update({...settings,rates:{...settings.rates,[key]:quote}});
      if(next)nextPrice(root,key);
    };
    const reset=form.querySelector('[data-reset-rate]');
    if(reset)reset.onclick=()=>{const rates={...settings.rates};delete rates[key];update({...settings,rates});};
  }
  const method=root.querySelector('[data-paving-method]');
  if(method)method.onchange=()=>update({...settings,pavingMethod:method.value==='courses'?'courses':'section'});
  const exportButton=root.querySelector('[data-est-export]');
  const copy=root.querySelector('[data-export-copy]');if(copy)copy.onclick=()=>exportButton?.click();
  if(exportButton&&ctx.download) exportButton.onclick=()=>ctx.download((project.name||'Community').replace(/[^a-z\d -]/gi,'_')+'-estimate.csv',new Blob(['\uFEFF',estimateCSV(ctx)],{type:'text/csv;charset=utf-8'}));
  return dashboard;
}

// Advance in the same order as the visible scopes. Wrap to catch skipped rates.
function nextPrice(root,key){
  const host=root.querySelector('.ed-dashboard');
  const rows=[...host.querySelectorAll('details[data-est-item]')];
  const after=rows.findIndex(r=>r.dataset.estItem===key)+1;
  const next=rows.slice(after).concat(rows.slice(0,after)).find(r=>r.dataset.missing==='true'&&r.dataset.estItem!==key);
  for(const row of rows)row.open=false;
  host.querySelector('.ed-tabs [data-ed-filter=missing]').click();
  if(!next){
    host.querySelector('.ed-extras:not([hidden])')?.click();
    return;
  }
  next.closest('[data-est-group]').open=true;
  next.open=true;
  requestAnimationFrame(()=>{
    if(!next.isConnected)return;
    next.querySelector('summary').focus({preventScroll:true});
    next.scrollIntoView({block:'center'});
  });
}

// Keep a single live form for each item. Dock it next to the list on a tablet,
// or keep it below its own row on a narrow screen without replacing the inputs.
function bindPricingWork(root,model){
  const host=root.querySelector('.ed-dashboard');
  const aside=host.querySelector('.ed-inspector'), tools=host.querySelector('.ed-tools');
  const rows=[...host.querySelectorAll('details[data-est-item]')];
  let active=null,dirty=null;
  function dock(){
    const wide=matchMedia('(min-width:981px)').matches;
    const docked=aside.querySelector('.ed-editor');
    if(docked&&(!wide||!active||active.dataset.estItem!==docked.dataset.editKey)){
      rows.find(r=>r.dataset.estItem===docked.dataset.editKey)?.append(docked);
    }
    if(active&&wide){
      const editor=active.querySelector('.ed-editor');
      if(editor){aside.append(editor);aside.scrollTop=0;}
    }
    aside.hidden=!wide||!active;
    tools.hidden=!aside.hidden;
    host.classList.toggle('ed-pricing',!!active);
  }
  function show(row){
    if(active&&active!==row)active.open=false;
    active=row;
    dock();
    if(row)requestAnimationFrame(()=>{
      if(!row.isConnected||row!==active)return;
      const target=aside.hidden?row:aside;
      const bounds=target.getBoundingClientRect();
      if(bounds.top<0||bounds.top>innerHeight*.42)target.scrollIntoView({block:'start'});
      const selected=row.querySelector('summary').getBoundingClientRect();
      if(!aside.hidden&&(selected.top<70||selected.bottom>innerHeight))row.scrollIntoView({block:'center'});
    });
  }
  for(const row of rows){
    row.addEventListener('toggle',()=>{
      if(row.open&&!row.hidden&&row.closest('[data-est-group]').open)show(row);
      else if(active===row)show(null);
    });
    row.querySelector('summary').addEventListener('keydown',event=>{
      if(event.key==='Tab'&&!event.shiftKey&&active===row&&!aside.hidden){
        event.preventDefault();aside.querySelector('button')?.focus();
      }
    });
    row.querySelector('[data-close-editor]').onclick=()=>{
      row.open=false;row.querySelector('summary').focus({preventScroll:true});
    };
    const lastPrice=row.dataset.missing==='true'&&model.unpriced===1;
    row.querySelector('[data-next-price]').hidden=!model.unpriced||lastPrice;
  }
  host.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&active&&e.target.closest('.ed-editor')){
      e.preventDefault();e.target.closest('.ed-editor').querySelector('[data-close-editor]').click();
    }
  });
  for(const group of host.querySelectorAll('[data-est-group]')){
    group.addEventListener('toggle',()=>{
      if(!group.open&&active&&group.contains(active))show(null);
    });
  }
  const observer=new ResizeObserver(()=>{
    if(!host.isConnected){observer.disconnect();return;}
    if(active)requestAnimationFrame(dock);
  });
  observer.observe(host);
  // Capture draft changes before filters, revisions, exports or a redraw can lose them.
  function mark(form){
    if(dirty&&dirty!==form)dirty.querySelector('.ed-draft').hidden=true;
    dirty=form;
    host.toggleAttribute('data-draft',!!form);
    if(form)form.querySelector('.ed-draft').hidden=false;
  }
  host.guardDraft=()=>{
    if(!dirty)return false;
    const warning=dirty.querySelector('.ed-draft');
    warning.querySelector('span').textContent='Save or discard your changes first.';
    warning.scrollIntoView({block:'nearest'});
    warning.focus({preventScroll:true});
    return true;
  };
  for(const form of host.querySelectorAll('[data-rate-key],[data-allowance-form],[data-est-manual-form],[data-site-edits]')){
    form.insertAdjacentHTML('beforeend','<div class="ed-draft" tabindex="-1" role="status" hidden><span>Unsaved changes</span><button type="button">Discard edits</button></div>');
    const reset=form.querySelector('.ed-draft button');
    reset.onclick=()=>{
      if(form.hasAttribute('data-est-manual-form'))form.querySelector('[data-est-manual-cancel]').click();
      else {form.reset();form.elements.namedItem('included')?.onchange?.();}
      mark(null);
    };
    const item=model.items.find(i=>i.key===form.dataset.rateKey);
    const changed=()=>{
      const edits=form.hasAttribute('data-est-manual-form')||Array.from(form.querySelectorAll('select')).some(sel=>sel.selectedIndex!==Math.max(0,[...sel.options].findIndex(o=>o.defaultSelected)))||Array.from(form.querySelectorAll('input')).some(el=>
        el.type==='checkbox'?el.checked!==el.defaultChecked:el.value!==el.defaultValue||el.validity.badInput);
      mark(edits?form:null);
      if(!edits)return;
      let preview='Unsaved changes';
      if(item){
        const rate=form.elements.namedItem('rate'),included=form.elements.namedItem('included').checked;
        const quantity=valid(item.quantity)&&c(item.quantity);
        if(included||quantity!==false&&rate.validity.valid&&usdRate(rate.valueAsNumber)){
          const cost=included?0:Math.round(quantity*c(rate.valueAsNumber)/100);
          const delta=cost-(item.cents||0);
          preview=(included?'Included elsewhere':money(cost)+' line total')+
            (delta?' · '+(delta<0?'−':'+')+money(Math.abs(delta))+' to subtotal':'')+
            (delta&&model.lots?' · '+(delta<0?'−':'+')+money(Math.round(Math.abs(delta)/model.lots))+' per lot':'')+' · unsaved';
        }
      }
      form.querySelector('.ed-draft span').textContent=preview;
    };
    form.addEventListener('input',changed);
    form.addEventListener('change',changed);
    form.addEventListener('reset',()=>mark(null));
  }
  function block(e){
    e.preventDefault();e.stopImmediatePropagation();host.guardDraft();
  }
  host.addEventListener('click',e=>{
    if(dirty&&!dirty.contains(e.target)&&e.target.closest('button,summary,[data-allowance-toggle]'))return block(e);
    if(dirty&&e.target.closest('[data-reset-rate]'))return block(e);
    if(active&&e.target.closest('[data-ed-filter],[data-ed-tool]'))show(null);
  },true);
  host.addEventListener('submit',e=>{if(dirty&&dirty!==e.target)block(e);},true);
  host.addEventListener('change',e=>{
    if(dirty&&!dirty.contains(e.target)&&e.target.matches('select')){
      const initial=Array.from(e.target.options).findIndex(opt=>opt.defaultSelected);
      e.target.selectedIndex=Math.max(initial,0);block(e);
    }
  },true);
  host.addEventListener('focusin',e=>{
    if(dirty&&!dirty.contains(e.target)&&e.target.closest('[data-allowance-form]'))host.guardDraft();
  },true);
}
