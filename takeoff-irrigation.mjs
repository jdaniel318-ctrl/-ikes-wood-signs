import {sameValue,valueFor,defaultValue,allowanceFor,reserveFor,reserveName,reserveError,zoneLimit,flowText,sameReserve,noReserve} from './takeoff-irrigation-reserve.mjs?v=r83';
import {yardFor,below} from './takeoff-irrigation-policy.mjs?v=r83';
import {homeLabel,rateError} from './takeoff-irrigation-install.mjs?v=r83';
import {costOrder,normalizeBook,validateBook} from './takeoff-irrigation-prices.mjs?v=r83';
import {mountCosts} from './takeoff-irrigation-costs.mjs?v=r83';
// Production draft in the street-facing, foot-based frame used for lot quantities.
import {trackPlan,viewMatrix,sourcePoint,anchored,clamp} from './takeoff-turn.mjs?v=r42';
import {planIrrigation,defaults,bounds} from './takeoff-irrigation-model.mjs?v=r83';
const esc=v=>String(v??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(n,d=1)=>Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:d}):'—';
const zoneColor=i=>i===0?'#253b58':['#296fc1','#03817b','#8a4bc1','#c25923','#bf3774','#4c7621','#5756c1','#986113'][(i-1)%8];
const labels={bed:'Front planting strip (ft)',target:'Target zones',radius:'Max. throw (ft)',gpm:'Usable flow (GPM)',flow:'360° flow budget (GPM)',waste:'Pipe waste (%)'};
const keys=Object.keys(labels);
const caution='Early estimate only. Verify water supply, flow at operating pressure, pressure loss, pipe sizes, nozzle spacing and local backflow requirements before ordering.';
const sampling='Spray reach is sampled. Check gaps and even watering in the field.';
const watering='Head count and overlap alone cannot predict water applied. Check nozzle output, pressure and run time.';
const zoneName=z=>z?.name?' · '+z.name:'';
const swatches={sod:'#ddf0e5',bed:'#e8cb99',gap:'#f69082'};
const areaText=n=>n>0&&n<1?'<1':fmt(n,0);
const reach=p=>p.unreached>0&&p.coverage>=99.95?'>99.9%':fmt(p.coverage)+'%';
const strip=s=>s.bed?fmt(s.bed,2)+' ft front bed excluded':'No planting strip excluded';
const placement=q=>[homeLabel(q),q.reverse?'Reverse':'Per plan',q.garage&&'Garage '+q.garage.toLowerCase(),q.porch?'With porch':'No optional porch'].filter(Boolean).join(' · ');
const basis='Current production layout.';
const origin=q=>q.irrigationOverride?'Irrigation house override':q.irrigationNotice?'House changed · Lot quantities':'Lot quantities';
export const file=(project,q)=>[project.name,q.code,q.name,q.plan,q.garage,q.porch?'Porch':'','Irrigation'].filter(Boolean).map(x=>String(x).trim().replace(/[^a-zA-Z0-9_-]+/g,'-').slice(0,45)).join('-');
const pipeLength=p=>p.pipes.reduce((n,r)=>n+r.length,0);
function zoneChoices(p,target){
 if(!p.options?.length)return '';
 const options=p.options;
 if(!options.some(o=>o&&o.target===o.count))return '<p class="ir-zone-hint">These counts are unavailable with the selected layout and flow. Check Assumptions.</p>';
 const choices=options.map((o,i)=>{
  if(!o||o.count!==o.target)return '<div><b>'+o.target+' unavailable</b><small>'+(o?.count?'Would use '+o.count+' zones':'Check inputs')+'</small></div>';
  return '<button type="button" data-ir-target="'+o.target+'" aria-pressed="'+(target===o.target)+'"><b>'+o.target+' zones</b><small>Peak '+fmt(o.peak,2)+' GPM</small><small>'+fmt(o.pipe,0)+' ft pipe</small></button>';
 }).join('');
 return '<div class="ir-zone-choices" role="group" aria-label="Compare zone counts">'+choices+'</div><p class="ir-zone-hint">Counts compare the current heads. A new lot target recalculates the plan. Save in Assumptions.</p>';
}
function warnings(q,p){
 return [...new Set([q.reason,p.omitted>0&&fmt(p.omitted)+' sq ft of isolated sod omitted from this takeoff.',...p.warnings].filter(Boolean))];
}
function sector({x,y,radius:r,arc,angle,zone}){
 const color=zoneColor(zone);
 const attrs='fill="'+color+'" fill-opacity=".12" stroke="'+color+'" stroke-opacity=".42" stroke-width=".23"';
 if(arc>=360)return '<circle cx="'+x+'" cy="'+y+'" r="'+r+'" '+attrs+'/>';
 const pt=a=>[x+r*Math.cos(a*Math.PI/180),y+r*Math.sin(a*Math.PI/180)].join(' ');
 return '<path d="M'+x+' '+y+' L'+pt(angle)+' A'+r+' '+r+' 0 '+(arc>180?1:0)+' 1 '+pt(angle+arc)+' Z" '+attrs+'/>';
}
function drawing(q,p,zone,spray,numbers=false){
 const pts=[...q.boundary,...q.drive];
 const xs=pts.map(a=>a[0]),ys=pts.map(a=>a[1]);
 const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
 const u=Math.max(w,h)/145;
 const pad=Math.max(8*u,...p.heads.map(head=>head.radius*.32));
 const edge=pad+7*u;
 const view=[x-edge,y-pad,w+2*edge,h+2*pad+6*u];
 const polygon=(ps,fill,stroke,sw=.32)=>'<polygon points="'+ps.map(([a,b])=>[+a,+b]).join(' ')+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+sw*u+'"/>';
 const selected=a=>!zone||!a.zone||a.zone===zone;
 const heads=p.heads.filter(selected);
 const pipes=p.pipes.filter(selected);
 // Draw the excluded beds and sampled gaps below the actual footprint and paving.
 // Keep the spray sectors visible beyond the target so spill can still be reviewed.
 const beds=(p.beds||[]).map(ps=>polygon(ps,swatches.bed,'none')).join('');
 const gaps=spray&&!zone&&p.gaps?.length?'<path data-ir="gaps" fill="'+swatches.gap+'" d="'+
  p.gaps.map(([x,y,w,h])=>'M'+x+' '+y+'h'+w+'v'+h+'h'+(-w)+'Z').join('')+'"/>':'';
 const cut=p.cutY!=null&&p.cutY>y?Math.min(y+h,p.cutY):null;
 const mask=cut==null?'':'<g data-ir="outside"><rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+(cut-y)+'" fill="#f0f3f8"/>'+
  '<path d="M'+x+' '+cut+'h'+w+'" stroke="#57769b" stroke-width="'+(.58*u)+'" stroke-dasharray="'+(2*u)+' '+(1.7*u)+'"/></g>';
 const surface=beds||gaps||mask?'<defs><clipPath id="ir-lot-edge">'+polygon(q.boundary,'white','none')+'</clipPath></defs>'+
  '<g clip-path="url(#ir-lot-edge)">'+mask+gaps+'<g data-ir="beds">'+beds+'</g></g>':'';
 const road=polygon(q.drive,'#f2f1ec','#9dacae')+q.walks.map(s=>polygon(s,'#f2f1ec','#9dacae')).join('');
 const house=q.parts.map(a=>polygon(a.points,({garage:'#bfd2e8',body:'#526b85',porch:'#f4cf95'})[a.kind]||'#c4cddb','#314658')).join('');
 const end=y+h+pad;
 const line=(run,color,sw)=>'<polyline points="'+run.points.map(pt=>pt.join(',')).join(' ')+'" stroke="'+color+'" stroke-width="'+sw*u+'" fill="none" stroke-linejoin="round" stroke-linecap="round"/>';
 const tags=[];
 const marker=(pt,letter,color)=>{
  const pinX=letter==='C'?pt[0]:pt[0]<x+w/2?x-edge+4*u:x+w+edge-4*u;
  let py=pt[1];
  if(tags.some(a=>a[0]===pinX&&Math.abs(a[1]-py)<8*u))py+=8*u;
  tags.push([pinX,py]);
  const run={points:[pt,[pinX,py]]};
  return (letter==='C'?'':line(run,'white',.95)+line(run,color,.49)+
   '<circle cx="'+pt[0]+'" cy="'+pt[1]+'" r="'+1.45*u+'" fill="'+color+'" stroke="white" stroke-width="'+.45*u+'"/>')+
   '<g transform="translate('+pinX+' '+py+')"><circle r="'+3*u+'" fill="'+color+'" stroke="white" stroke-width="'+.5*u+'"/><text y="'+1.18*u+'" text-anchor="middle" font-family="sans-serif" font-size="'+3.55*u+'" font-weight="700" fill="white">'+letter+'</text></g>';
 };
 const wire=p.wire?.length?line({points:p.wire},'white',1.24)+line({points:p.wire},'#993c7c',.82).replace('<polyline','<polyline stroke-dasharray="'+1.6*u+' '+1.3*u+'"'):'';
 const artwork=polygon(q.boundary,swatches.sod,'#679683',.48)+surface+(q.sidewalks||[]).map(s=>polygon(s,'#e1e7e9','#bdc7ce')).join('')+road+house+
  (q.inlets||[]).filter(a=>a.poly?.length).map(a=>polygon(a.poly,'#8794a6','#526175')).join('')+
  polygon(q.boundary,'none','#557d6f',.36)+
  (spray?heads.map(sector).join(''):'')+
  pipes.map(a=>line(a,'#fff',1.28)).join('')+pipes.map(a=>line(a,zoneColor(a.zone),a.zone ? .68 : .94)).join('')+
  heads.map(a=>{
   const id=p.heads.indexOf(a)+1;
   const number=numbers?'<text x="'+a.x+'" y="'+(a.y+.64*u)+'" font-family="sans-serif" font-size="'+(id>=100?1.43:1.74)*u+'" font-weight="700" text-anchor="middle" fill="#fff">'+id+'</text>':'';
   return '<circle cx="'+a.x+'" cy="'+a.y+'" r="'+(numbers?2:1.4)*u+'" stroke="#fff" stroke-width="'+.46*u+'" fill="'+zoneColor(a.zone)+'"><title>Head '+id+' · Zone '+a.zone+' · '+a.arc+'° · '+fmt(a.radius)+' ft · '+fmt(a.flow,2)+' GPM</title></circle>'+number;
  }).join('')+
  wire+marker(p.manifold,'V','#68482e')+marker(p.source,'S','#183b61')+marker(p.controller,'C','#993c7c')+
  '<text x="'+(x+w/2)+'" y="'+(end+3.35*u)+'" fill="#566d7c" font-size="'+3.5*u+'" font-family="sans-serif" text-anchor="middle">Street</text>';
 return {view,artwork};
}
export function planFile(project,q,p,s){
 const {view,artwork}=drawing(q,p,0,true,true);
 const title=[project.name,q.code,q.name].filter(Boolean).join(' · ');
 const rows=Math.ceil(p.zones.length/3),height=1120+rows*28;
 const text=(x,y,message,size=16)=>'<text x="'+x+'" y="'+y+'" font-size="'+size+'">'+esc(message)+'</text>';
 const key=(x,color,name,amount)=>'<rect x="'+x+'" y="824" width="15" height="15" rx="3" stroke="#556877" stroke-width=".6" fill="'+color+'"/>'+text(x+22,837,name+' · '+areaText(amount)+' sq ft',15);
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="820" height="'+height+'" viewBox="0 0 820 '+height+'" font-family="sans-serif" fill="#22324a"><rect width="100%" height="100%" fill="#fff"/>'+
  text(34,40,'AcornDoor · Irrigation · Production draft',19)+text(34,77,title.slice(0,60),22)+text(34,106,placement(q).slice(0,80),17)+
  '<svg x="30" y="126" width="760" height="682" viewBox="'+view.join(' ')+'">'+artwork+'</svg>'+
  key(34,swatches.sod,'Sod target',p.area)+key(292,swatches.bed,'Beds excluded',p.bedSF)+key(580,swatches.gap,'Gaps',p.unreached)+
  text(34,867,p.scopeLabel+' · '+strip(s)+' · '+reach(p)+' reach · '+p.reachTarget+'% target',15)+
  text(34,897,p.heads.length+' heads · '+p.zones.length+' zones (target '+s.target+') · '+fmt(pipeLength(p))+' ft routed pipe · '+fmt(s.gpm,2)+' GPM limit · '+fmt(s.radius,2)+' ft max. throw',15)+
  text(34,927,'S = supply · V = valves · C = controller · Dashed line = cable · Head IDs match the lot CSV',15)+
  p.zones.map((z,i)=>'<g fill="'+zoneColor(z.id)+'">'+text(34+i%3*254,965+Math.floor(i/3)*28,'Zone '+z.id+zoneName(z)+' · '+fmt(z.flow,2)+' GPM',15)+'</g>').join('')+
  '<path d="M34 '+(height-155)+'h752" stroke="#ced8e1"/>'+
  text(34,height-126,origin(q)+' Review field checks and allowances in the lot CSV.',15)+text(34,height-97,p.scope==='full'?sampling:'Gray lawn is outside scope. Reach is sampled within selected sod only.',15)+
  text(34,height-68,watering,14)+text(34,height-39,'Confirm sod edges, supply, piping, nozzle placement and backflow requirements before ordering.',15)+'</svg>';
 return new Blob([svg],{type:'image/svg+xml;charset=utf-8'});
}
export function lotFile(project,q,p,s,ctx){
 const csv=(...cells)=>cells.map(v=>{
  let a=typeof v==='number'?String(+v.toFixed(3)):String(v??'').replace(/[\r\n\t]+/g,' ');
  if(typeof v==='string'&&/^\s*[=+@-]/.test(a))a="'"+a;
  return '"'+a.replace(/"/g,'""')+'"';
 }).join(',');
 const fields=[['Project',project.name],['Sheet',q.code],['Lot',q.name],['Placement',placement(q)],['Stage','Production draft'],['Basis',origin(q)],['Footprint (sq ft)',q.houseSF],['Trench (ft)',p.trenchLength],['Control route (ft)',p.wireLength],['Controller X (ft)',p.controller[0]],['Controller Y (ft)',p.controller[1]],['Valves',s.manifold?'Placed':'Assumed'],['Controller',s.controller?'Placed':'Assumed'],...keys.map(k=>[labels[k],s[k]]),
  ['Supply point',s.source?'User placement':'Assumed'],['Source X (ft)',p.source[0]],['Source Y (ft)',p.source[1]],['Valve manifold X (ft)',p.manifold[0]],['Valve manifold Y (ft)',p.manifold[1]],
  ['Irrigation area',p.scopeLabel],['Full yard sod (sq ft)',p.yardArea],['Sod target (sq ft)',p.area],['Target reach (%)',p.reachTarget],['Planting beds excluded (sq ft)',p.bedSF],['Unreached sod (sq ft)',p.unreached],['Sampled sod reach (%)',p.coverage],['Sod reached by two or more arcs (%)',p.overlap],
  ['Zone count',p.zones.length],...p.zones.map(z=>['Zone '+z.id+' area',z.name])];
 const rows=[csv('Irrigation takeoff','Quantity','Unit','Basis'),...p.materials.map(m=>csv(m.name,m.qty,m.unit,m.note)),'',
  csv('Zone','Heads','Flow (GPM)','Routed pipe (ft)'),...p.zones.map(z=>csv(z.id,z.heads,z.flow,z.length)),'',
  csv('Plan','Value'),...fields.map(a=>csv(...a)),'',csv('Field checks'),...[caution,sampling,watering,'Sod only. Verify the assumed planting strip against the landscape plan.',...warnings(q,p)].map(m=>csv(m)),'',
  csv('Head schedule · Production draft'),
  csv('Coordinates are local feet from the Lot quantities placement origin. X increases to the right and Y increases down the drawing toward the street.'),
  csv('Start angle is clockwise from positive X. Spray sweeps clockwise through the listed arc. The boundary vertices below are local references only.'),
  csv('Head','Zone','X (ft)','Y (ft)','Arc (deg)','Start angle (deg)','Radius (ft)','Flow (GPM)'),
  ...p.heads.map((h,i)=>csv(i+1,h.zone,h.x,h.y,h.arc,h.angle,h.radius,h.flow)),'',
  csv('Lot vertex','X (ft)','Y (ft)'),...q.boundary.map(([x,y],i)=>csv(i+1,x,y))];
 const {order,i}=ctx||{};
 const lot=order?.lots?.[i];
 if(lot&&!lot.error){
  const rates=order.rates;
  rows.unshift(csv('Irrigation · Production',project.name,q.name,placement(q)),csv('Community basis',order.bidName,order.bidWarning||''),
   csv('Install rates',rateError(project.irrigationInstall)?'Examples':'Saved'),
   csv('Materials USD','Freight USD','Tax USD','Delivered USD','Person hours','Labor USD','Machine hours','Equipment USD','Installed USD'),
   csv(...[lot.total,lot.freight,lot.tax,lot.delivered,lot.laborHours,lot.labor,lot.machineHours,lot.equipment,lot.installed].map(n=>n.toFixed(2))),
   csv('Labor per hr',rates.rate,'Trencher per hr',rates.machine,'Equipment setup per lot',rates.move),
   csv('Direct estimate only. Verify crew productivity and bids. Excludes permits and testing.'),'',
   csv('Material','Supplier','Needed','Unit','Lot share USD'),...lot.lines.map(r=>csv(r.name,r.supplier,r.qty,r.unit,r.total.toFixed(2))),'');
 }
 const pricing=costOrder([p],normalizeBook(project.irrigationPrices));
 const estimate=pricing.lots[0];
 rows.push('',csv('Production materials · USD','Library only · Order this lot separately'),
  csv('Rate basis',!project.irrigationPrices?'Starter estimates':validateBook(project.irrigationPrices)?'Starter estimates · Check saved rates':'Project price library'),
  csv('Excludes labor, freight, tax, permits and testing. Verify backflow and supply.'),
  csv('Item','Supplier','Needed','Unit','Units per pack','Packs','Pack USD','Discount %','Net pack USD','Extended USD'),
  ...pricing.lines.map(r=>csv(r.name,r.supplier,r.qty,r.unit,r.pack,r.packs,r.price,r.discount,r.netPrice,r.total)));
 if(estimate.error)rows.push(csv('Unpriced',estimate.error));
 else rows.push(csv('Before discounts',pricing.base),csv('Volume discounts',pricing.savings),csv('Lot materials USD',pricing.total));
 return new Blob(['\uFEFF'+rows.join('\r\n')],{type:'text/csv;charset=utf-8'});
}

export function openIrrigation({project,results,pos,showModal,valid,load,save,savePrices,saveCosts,houses,download,exportAll,setDirty=()=>{}}){
 if(!valid()||!results[pos])return;
 let ri=pos,q,zone=0,spray=true,placing=false,dirty=false,tab='materials',p,source,controller,manifold,s,baseline;
 let libraryDirty=false;
 const title=['Irrigation','Production',project.name].filter(Boolean).join(' · ');
 const d=showModal('ir-dialog',title,`
 <div class="ir-header">
  <select aria-label="Irrigation lot" data-ir="lot">${results.map((a,i)=>'<option value="'+i+'">'+esc([a.name,a.code].filter(Boolean).join(' · '))+'</option>').join('')}</select>
  <div class="ir-home"><h3 data-ir="name"></h3><small data-ir="description"></small><small data-ir="basis">${basis}</small></div>
  <button type="button" data-ir="house">Change house</button>
  <button type="button" data-ir="amount" class="ip-amount" aria-label="View lot material cost"></button>
 </div>
 <section class="ir-grid">
  <div class="ir-drawing">
   <div class="ir-tools">
    <select data-ir="zone" aria-label="Show irrigation zone"></select>
    <label><input type="checkbox" checked data-ir="spray">Spray</label>
    <select aria-label="Place irrigation equipment" data-ir="place"><option value="">Set location…</option><option value="source">Water supply</option><option value="manifold">Valves</option><option value="controller">Controller</option></select>
   </div>
   <div class="ir-board" data-ir="board"><div data-ir="canvas"></div><span data-ir="prompt" role="status" hidden></span>
    <div data-ir="zoom" class="ir-zoom"><button type="button" data-ir="plus" aria-label="Zoom in">+</button><button type="button" data-ir="minus" aria-label="Zoom out">−</button><button type="button" data-ir="fit" aria-label="Fit irrigation plan">Fit</button></div></div>
   <div class="ir-key" data-ir="key">
    <div class="ir-areas" data-ir="areas"></div>
    <span data-ir="head" role="status"><i></i>Tap a head</span><span class="ir-pipe"><i></i>Pipe</span><span data-ir="supply"></span><span data-ir="valve"></span><span class="ir-wire">C · Controller &amp; cable</span>
   </div>
  </div>
  <div class="ir-estimate">
   <div data-ir="summary" class="ir-stats"></div>
   <div data-ir="split" hidden></div>
   <div class="ir-tabs" role="group" aria-label="Irrigation details">
    <button type="button" data-ir-tab="materials">Materials</button><button type="button" data-ir-tab="zones">Zones</button><button type="button" data-ir-tab="nozzles">Nozzles</button><button type="button" data-ir-tab="settings">Assumptions</button>
   </div>
   <div class="ir-panel" data-ir="panel" tabindex="0">
    <div data-ir="materials"></div>
    <div data-ir="zones" hidden></div><div data-ir="nozzles" hidden></div>
    <form data-ir="settings" hidden>
     <h3>Inputs for this lot</h3>
     <p>Choose the community area, reach and zone goal under Yard settings. A different target here applies only to this lot. The planting strip applies to the front wall only.</p>
     <div class="ir-fields">${keys.map(k=>'<label>'+labels[k]+'<input name="'+k+'" type="number" step="'+(k==='target'?'1':'any')+'" required inputmode="'+(k==='target'?'numeric':'decimal')+'" min="'+bounds[k][0]+'" max="'+bounds[k][1]+'"></label>').join('')}</div>
     <p>Replace example values with usable flow at operating pressure and nozzle data. Flow is reserved by arc, even for shorter throws. Check actual nozzle rates before ordering.</p>
     <p data-ir="settingsHint"></p>
     <div class="ir-edit"><button type="button" data-ir="auto">Reset locations</button><button type="button" data-ir="reset">Use examples</button><button type="button" data-ir="follow">Community zones</button></div>
     <p data-ir="error" role="alert" hidden></p>
     <button type="submit" data-ir="save" class="lq-primary">Save assumptions</button>
    </form>
   </div>
   <details class="ir-checks" data-ir="checks"><summary data-ir="checkTitle"></summary><div data-ir="notes"></div></details>
  </div>
 </section>
 <footer class="ir-foot">
  <div><b role="status" data-ir="status"></b><small>Internal estimate · Share from Installer bid.</small></div>
  <button type="button" data-ir="pack">All plans ZIP</button><button type="button" data-ir="all">All lots CSV</button><button type="button" data-ir="plan">Save plan SVG</button><button type="button" data-ir="csv">Lot CSV</button><button type="button" data-ir="print" class="lq-primary">Lot PDF</button>
 </footer>`);
 const get=k=>d.querySelector('[data-ir="'+k+'"]');
 const form=get('settings'),field=k=>form.elements.namedItem(k);
 const tabs=[...d.querySelectorAll('[data-ir-tab]')];
 const active=()=>valid()&&d.open&&d.classList.contains('ir-dialog');
 function view(key){
  const renumber=(key==='nozzles')!==(tab==='nozzles');
  tab=key;
  if(renumber&&p&&!p.error)draw();
  for(const b of tabs){
   const show=b.dataset.irTab===key;
   b.setAttribute('aria-pressed',show);
   get(b.dataset.irTab).hidden=!show;
  }
  get('panel').scrollTop=0;
 }
 function setInputs(values){
  for(const k of keys)field(k).value=values[k]??defaults[k];
  source=values.source?.slice()||null;manifold=values.manifold?.slice()||null;controller=values.controller?.slice()||null;
 }
 function values(){
  const input=load(ri)||{},policy=yardFor(project);
  const current=Object.fromEntries(keys.map(k=>[k,field(k).valueAsNumber]));
  current.scope=policy.scope;current.rearFeet=policy.rearFeet;current.reachTarget=policy.reachTarget;
  if(input.layoutTarget&&input.target===current.target)current.layoutTarget=input.layoutTarget;
  if(source)current.source=source.slice();
  if(manifold)current.manifold=manifold.slice();
  if(controller)current.controller=controller.slice();
  if(input.recipe&&keys.every(k=>current[k]===(input[k]??defaults[k]))&&
     ['source','controller','manifold'].every(k=>JSON.stringify(input[k])===JSON.stringify(current[k])))current.recipe=input.recipe;
  return current;
 }
 function editState(){
  dirty=JSON.stringify(values())!==baseline;
  setDirty(dirty||libraryDirty);
  const invalid=keys.find(k=>!field(k).validity.valid);
  get('status').textContent=dirty?'Unsaved inputs · Save in Assumptions':(s?.recipe?(sameReserve(yardFor(project).optimization?.reserve??noReserve,reserveFor(project))&&(yardFor(project).optimization?.study?.budget??0)===allowanceFor(project)&&sameValue(yardFor(project).optimization?.study?.prefs??defaultValue,valueFor(project))?'Approved layout · ':'Previous approval · '):'')+(load(ri)?.gpm?'Lot inputs on file':'Using example inputs');
  get('all').disabled=get('pack').disabled=!!invalid;
  get('error').hidden=!invalid;
  if(invalid){
   const [min,max]=bounds[invalid];
   get('error').textContent=labels[invalid]+' must be '+(invalid==='target'?'a whole number ':'')+'between '+min+' and '+max+'.';
  }
  return !invalid;
 }
 function place(on,msg=''){
  placing=on;
  const selector=get('place');
  selector.value=on||'';
  selector.options[0].textContent=on?'Cancel placement':'Set location…';
  get('board').classList.toggle('ir-placing',!!on);
  get('prompt').textContent=msg||(on==='controller'?'Tap inside the garage.':on?'Tap the '+(on==='source'?'water supply':'valve manifold')+' location on the lawn or front bed.':'');
  get('prompt').hidden=!msg&&!on;
 }
 // Keep the original foot grid when zooming, so picking a supply after
 // panning stores the exact same coordinate as it would in the fitted view.
 const stage=get('canvas');
 let extents=null,zoom=1,cx,cy;
 function matrix(){
  if(!extents||!get('map'))return null;
  const w=stage.clientWidth,h=stage.clientHeight;
  if(!w||!h)return null;
  const scale=Math.min(w/extents[2],h/extents[3])*zoom;
  return {...viewMatrix(w,h,cx,cy,scale,0),zoom};
 }
 function transform(){
  if(!extents||!get('map'))return;
  const [x,y,w,h]=extents;
  const a=w/(2*zoom),b=h/(2*zoom);
  cx=clamp(cx,x+a,x+w-a);cy=clamp(cy,y+b,y+h-b);
  get('map').setAttribute('viewBox',[cx-a,cy-b,2*a,2*b].join(' '));
  get('plus').disabled=zoom>=10;
  get('minus').disabled=get('fit').disabled=zoom<=1;
 }
 function change(pt,x,y,next){
  const m=matrix();if(!m)return;
  zoom=clamp(next,1,10);
  [cx,cy]=anchored(m.width,m.height,pt,x,y,m.scale*zoom/m.zoom,0);
  transform();
 }
 const motion=trackPlan(stage,{current:matrix,change});
 const costs=mountCosts({dialog:d,project,results,load,active,download,savePrices,saveCosts,drawing,
  current:()=>({i:ri,plan:p,input:s,dirty}),reloadLot:()=>loadRow(ri),
  setPriceDirty:value=>{libraryDirty=value;setDirty(dirty||libraryDirty);},
  switchLot:i=>{
   if(i===ri)return true;
   if(dirty&&!confirm('Discard the unsaved irrigation inputs on '+q.name+'?'))return false;
   loadRow(i);return true;
  }});
 d.cleanup=()=>{costs.destroy();motion.destroy();};
 get('house').hidden=!houses;
 get('house').onclick=()=>{
  if(!active())return;
  if(dirty||libraryDirty){get('status').textContent='Save or reset your edits before switching.';view('settings');return;}
  houses?.edit(ri,()=>{costs.invalidate();loadRow(ri);},drawing,costs.preview);
 };
 get('plus').onclick=()=>{zoom=Math.min(10,zoom*1.65);transform();};
 get('minus').onclick=()=>{zoom=Math.max(1,zoom/1.65);transform();};
 get('fit').onclick=()=>{zoom=1;transform();};
 stage.addEventListener('wheel',e=>{
  const m=matrix();if(!m)return;
  e.preventDefault();
  const rect=stage.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;
  change(sourcePoint(m,x,y),x,y,zoom*Math.exp(clamp(-e.deltaY*.002,-.6,.6)));
 },{passive:false});
 function draw(){
  if(p.error)return;
  const {view,artwork}=drawing(q,p,zone,spray,tab==='nozzles');
  get('zone').value=String(zone);
  get('canvas').innerHTML='<svg data-ir="map" viewBox="'+view.join(' ')+'" role="img" aria-label="'+esc([q.name,q.plan,'Irrigation draft',zone?'Zone '+zone:'All zones'].join(' · '))+'">'+artwork+'</svg>';
  motion.reset();extents=view;
  if(zoom===1){cx=view[0]+view[2]/2;cy=view[1]+view[3]/2;}
  transform();
  const areas=[['sod','Sod',p.area],['bed','Beds excluded',p.bedSF],['gap','Gaps',p.unreached]];
  get('areas').innerHTML=(p.cutY!=null&&p.yardArea>p.area?'<span><i style="background:#f0f3f8"></i>Out of scope '+esc(areaText(p.yardArea-p.area))+' sf</span>':'')+areas.map(([key,name,n])=>'<span><i style="background:'+swatches[key]+'"'+(key==='gap'&&(!spray||zone)?' hidden':'')+'></i>'+name+' '+esc(areaText(n))+' sf</span>').join('');
  get('head').innerHTML='<i></i>Tap a head';
  get('supply').textContent='S · Supply';
  get('valve').textContent='V · Valves';
  for(const el of d.querySelectorAll('[data-ir-zone]'))el.setAttribute('aria-pressed',Number(el.dataset.irZone)===zone);
 }
 function render(){
  if(!active())return;
  s=values();
  const ok=editState();
  zone=0;place(false);
  if(!ok)p={error:'Check the highlighted inputs in Assumptions.'};
  else if(q.status==='hold')p={error:q.reason||'Confirm a house placement and driveway in Lot quantities.'};
  else p=planIrrigation(q,s,true);
  for(const key of ['plan','csv','zone','spray','place','save'])get(key).disabled=!!p.error;
  get('zoom').hidden=!!p.error;
  get('key').hidden=!!p.error;
  get('basis').textContent=p.error?origin(q):p.scopeLabel+' · '+s.reachTarget+'% target · '+strip(s)+(s.recipe?' · Optimized':s.layoutTarget?' · Balanced':'')+(q.irrigationOverride?' · House override':'');
  costs.updateLot();
  get('auto').disabled=!(source||manifold||controller);
  get('settingsHint').textContent=(load(ri)?.recipe?'Changing site inputs or the zone count will release this lot from its approved layout. ':'')+[source?'Supply placed':'Supply assumed',manifold?'Valves placed':'Valves opposite garage when possible',controller?'Controller placed':'Controller in garage'].join(' · ')+'. Use Set location to move each point.'+(p.error?'':' Cable route '+fmt(p.wireLength)+' ft · Mainline '+fmt(p.mainLength)+' ft · Shared trenches '+fmt(p.trenchLength)+' ft.');
  const notes=p.error?[p.error]:warnings(q,p);
  get('checkTitle').textContent='Field checks'+(notes.length?' · '+notes.length+' flagged':'');
  get('notes').innerHTML='<p>'+sampling+' '+watering+' '+caution+'</p>'+(notes.length?'<ul>'+notes.map(note=>'<li>'+esc(note)+'</li>').join('')+'</ul>':'');
  get('zone').innerHTML='<option value="0">All zones</option>';
  if(p.error){
   extents=null;
   get('canvas').innerHTML='<p role="alert">'+esc(p.error)+(source||controller||manifold?' Open Assumptions to reset equipment locations.':'')+'</p>';
   get('summary').hidden=true;
   get('supply').textContent=get('valve').textContent='';
   get('nozzles').innerHTML=get('zones').innerHTML=get('materials').innerHTML='<p>Select a lot with a usable placement and check the inputs before estimating.</p>';
   return;
  }
  get('summary').hidden=false;
  get('summary').classList.toggle('ir-below',below(p));
  get('nozzles').innerHTML='<p>Match the numbered heads on the plan. Start angles run clockwise from the right edge. Verify throw and nozzle selection at operating pressure.</p>'+
   '<table><thead><tr><th>Head</th><th>Zone</th><th>Arc</th><th>Start</th><th>Throw</th></tr></thead><tbody>'+
   p.heads.map((h,i)=>'<tr><td><b>'+(i+1)+'</b></td><td>'+h.zone+'</td><td>'+h.arc+'°</td><td>'+(h.arc===360?'—':fmt(((h.angle%360)+360)%360,1)+'°')+'</td><td>'+fmt(h.radius,2)+' ft</td></tr>').join('')+'</tbody></table>';
  get('summary').innerHTML=[[p.heads.length,'Heads'],[p.zones.length,'Zones · target '+s.target],[fmt(pipeLength(p),0)+' ft','Routed pipe'],[reach(p),below(p)?'Below '+p.reachTarget+'% · '+fmt(p.unreached,0)+' sf gap':'Sod reach']].map(([n,l])=>'<div><b>'+esc(n)+'</b><small>'+l+'</small></div>').join('');
  for(const z of p.zones)get('zone').add(new Option('Zone '+z.id+zoneName(z)+' · '+fmt(z.flow,2)+' GPM',String(z.id)));
  get('materials').innerHTML='<table><thead><tr><th>Material</th><th>Quantity</th></tr></thead><tbody>'+p.materials.map(m=>'<tr><td><b>'+esc(m.name)+'</b><small>'+esc(m.note)+'</small></td><td>'+fmt(m.qty,2)+' '+esc(m.unit)+'</td></tr>').join('')+'</tbody></table>';
  const reserve=reserveFor(project),cap=zoneLimit(s,reserve),peak=Math.max(...p.zones.map(z=>z.flow));
  const note=(reserve.value||s.recipe)&&!reserveError(reserve)?'<p><b>Optimize · '+reserveName(reserve)+' minimum · '+flowText(cap)+' GPM zone limit</b><br>Current peak '+flowText(peak)+' GPM · '+flowText(s.gpm-peak)+' GPM left'+(peak>cap?' · Above limit. Review in Optimize.':peak<cap?' · '+flowText(cap-peak)+' GPM above minimum.':' · At minimum.')+'</p>':'';
  get('zones').innerHTML=note+zoneChoices(p,s.target)+'<p>Tap a zone to see its heads and pipes. Multiple arcs reach '+fmt(p.overlap)+'% of sampled sod. '+watering+'</p>'+
   p.zones.map(z=>'<button type="button" data-ir-zone="'+z.id+'"><i style="background:'+zoneColor(z.id)+'"></i><strong>Zone '+z.id+esc(zoneName(z))+'</strong><span>'+z.heads+(z.heads===1?' head':' heads')+' · '+fmt(z.length)+' ft</span><b>'+fmt(z.flow,2)+' GPM</b></button>').join('');
  draw();
 }
 function loadRow(i){
  zoom=1;ri=i;q=results[ri];get('lot').value=String(ri);
  get('name').textContent=(homeLabel(q)||'No house selected')+(q.houseSF?' · '+fmt(q.houseSF,0)+' sf':'');
  get('description').textContent=q.plan?placement(q).slice(homeLabel(q).length+3):'Check the lot layout';
  get('checks').open=false;
  setInputs(load(ri)||{});baseline=JSON.stringify(values());render();view(tab);
 }
 get('lot').onchange=e=>{
  if(!active())return;
  if(dirty&&!confirm('Discard the unsaved irrigation inputs on '+q.name+'?')){get('lot').value=String(ri);return;}
  loadRow(+e.target.value);
 };
 for(const b of tabs)b.onclick=()=>view(b.dataset.irTab);
 get('zone').onchange=e=>{zone=+e.target.value;draw();};
 get('zones').onclick=e=>{
  const choice=e.target.closest('[data-ir-target]');
  if(choice&&active()){
   field('target').value=choice.dataset.irTarget;
   render();
   get('zones').querySelector('[data-ir-target][aria-pressed=true]')?.focus({preventScroll:true});
   return;
  }
  const el=e.target.closest('[data-ir-zone]');
  if(el){zone=zone===+el.dataset.irZone?0:+el.dataset.irZone;draw();}
 };
 get('spray').onchange=e=>{spray=e.target.checked;draw();};
 get('place').onchange=e=>place(e.target.value||false);
 get('canvas').onclick=e=>{
  if(!active()||p?.error)return;
  const svg=get('map'),matrix=svg?.getScreenCTM();
  if(!matrix)return;
  const pt=svg.createSVGPoint();pt.x=e.clientX;pt.y=e.clientY;
  const pos=pt.matrixTransform(matrix.inverse());
  const point=[pos.x,pos.y].map(v=>+v.toFixed(3));
  if(!placing){
   let nearest=null,dist=19;
   for(const h of p.heads){
    if(zone&&zone!==h.zone)continue;
    const d=Math.hypot(h.x-pos.x,h.y-pos.y)*Math.abs(matrix.a);
    if(d<dist){nearest=h;dist=d;}
   }
   const h=nearest;
   if(h)get('head').textContent='Head '+(1+p.heads.indexOf(h))+' · Zone '+h.zone+zoneName(p.zones.find(z=>z.id===h.zone))+' · '+h.arc+'° · '+fmt(h.radius)+' ft · '+fmt(h.flow,2)+' GPM';
   else get('head').innerHTML='<i></i>Tap a head';
   return;
  }
  const attempt=planIrrigation(q,{...s,recipe:undefined,[placing]:point});
  if(attempt.error)return place(placing,attempt.error);
  if(placing==='source')source=point;else if(placing==='manifold')manifold=point;else controller=point;
  render();view('settings');
 };
 get('auto').onclick=()=>{source=controller=manifold=null;render();};
 get('reset').onclick=()=>{setInputs({...defaults,target:yardFor(project).target});render();};
 get('follow').onclick=()=>{field('target').value=yardFor(project).target;render();};
 form.oninput=render;
 form.onsubmit=e=>{
  e.preventDefault();
  if(!active()||p.error||!form.reportValidity())return;
  if(save(ri,values())){
   setInputs(load(ri));baseline=JSON.stringify(values());render();
   get('status').textContent='Inputs applied to '+q.name;
  }else get('status').textContent='Unable to apply inputs. Reopen Lot quantities.';
 };
 get('plan').onclick=()=>{if(active()&&!p.error)download(file(project,q)+'.svg',planFile(project,q,p,s));};
 get('csv').onclick=()=>{if(active()&&!p.error)download(file(project,q)+'.csv',lotFile(project,q,p,s,costs.context()));};
 get('all').hidden=get('pack').hidden=!exportAll;
 get('pack').onclick=()=>{if(active()&&form.checkValidity())exportAll(get('pack'),ri,values(),true);};
 get('all').onclick=()=>{if(active()&&form.checkValidity())exportAll(get('all'),ri,values());};
 loadRow(ri);
}
