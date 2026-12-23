import {approvalsFor,approveFor,tightCandidate,approvalStamp,approvalPlan,currentPlacement,batchDecision,variantKey,formatClearance,tightLines} from './takeoff-layout-approval.mjs?v=r73';
import {lotStatus,setLotStatus as writeLotStatus} from './takeoff-availability.mjs?v=r72';
import {sourceInfo,matchLabel} from './takeoff-mylot-source.mjs?v=r65';
import {estimate as surfaceEstimate,clean as cleanAllowances} from './takeoff-mylot-math.mjs?v=r70';
import {openLotQuantities} from './takeoff-mylot.mjs?v=r80a';
import {sheetText as __acf63_8} from "./takeoff-plan-reader.mjs?v=planview11";
import {sheetText as __acf63_10} from "./takeoff-plan-reader.mjs?v=planview11";
// Navigation intent is transient, specific to this project and the exact selected parcel.
const compareRequests=new WeakMap(),approvalRequests=new WeakMap();
// takeoff-feasibility.mjs
const __acf63_2 = (() => {

// Feasibility is a read-only comparison of all offered plans. Sales choices,
// garage preferences and percentage targets never remove a buyer's alternatives.
const pass=t=>t?.state==='fits'||t?.state==='tight';
const overSix=t=>pass(t)&&t.fit.margin>.500001;
const modes={all:'Within setbacks',six:'Over 6 in extra',target:'Target buffers'};
const states={fits:'Fits',tight:'Fits tight',review:'Review',blocked:'Inlet conflict',no:'Setback conflict',excluded:'No slab',waiting:'Unchecked'};
const keyFor=t=>t?.state==='fits'?3:overSix(t)?2:pass(t)?1:!t||t.state==='review'?0:-1;
const eligible=(t,level)=>keyFor(t)>=(level==='target'?3:level==='six'?2:1);
const dim=m=>[Math.max(...m.parts.map(p=>p.x+p.w)),Math.max(...m.parts.map(p=>p.y+p.d))];
const fmt=n=>Number.isFinite(n)?String(+n.toFixed(3)):'—';
const esc=v=>String(v??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const plural=(n,noun)=>n+' '+noun+(n===1?'':'s');
const names=list=>list.map(o=>o.e.model.name).join(' / ');
function option(e,ri,porch){
 const v=e.variants.find(v=>v.omit!==porch)||e.variants[0],g=v.results[ri];
 let hand=g?.pick?.index||0;
 for(const [i,t] of (g?.items||[]).entries())if(keyFor(t)>keyFor(g.items[hand]))hand=i;
 const t=g?.items?.[hand]||{state:g?.state||'review',reason:g?.issue};
 return {e,v,t,hand};
}
// Only use measurable, opposing side lines. No width extrapolation from a
// cul-de-sac, a corner or an unresolved yard. Distances are in sheet units.
function sideWidth(row){
 const l=row.lot,p=l.points;
 if(l.yardEdgesUncertain||!p||p.length!==4||!l.roles||!(row.scale>0))return null;
 const a=l.roles.indexOf('a'),b=l.roles.indexOf('b');
 if(a<0||b<0||Math.abs(b-a)!==2||!l.roles.includes('front')||!l.roles.includes('rear'))return null;
 const [x,y]=p[a],dx=p[(a+1)%4][0]-x,dy=p[(a+1)%4][1]-y;
 const dist=i=>Math.abs((p[i][0]-x)*dy-(p[i][1]-y)*dx)*row.scale/Math.hypot(dx,dy);
 const left=dist(b),right=dist((b+1)%4);
 if(!Number.isFinite(left+right)||Math.abs(left-right)>.02)return null;
 const width=Math.min(left,right),inside=width-l.rules.a-l.rules.b;
 if(!(inside>2))return null;
 return {width,inside,goal:Math.floor((inside-2+1e-6)*100)/100};
}
function groupOf(list,n){
 if(n)return n===1?'one':n===list.length?'every':'several';
 if(list.some(o=>pass(o.t)))return 'below';
 return list.some(o=>o.t.state==='review'||o.t.state==='waiting')?'review':'conflict';
}
function analyzeLots(rows,offers,porch,level,candidate=null){
 // An offered house can be evaluated against the remaining plans as well.
 const before=offers.filter(e=>e!==candidate);
 return rows.map((row,i)=>{
  const opts=offers.map(e=>option(e,i,porch)),good=opts.filter(o=>eligible(o.t,level));
  const plain=offers.map(e=>option(e,i,false)).filter(o=>eligible(o.t,level));
  const withPorch=offers.map(e=>option(e,i,true)).filter(o=>eligible(o.t,level));
  const gains=plain.filter(o=>!withPorch.some(a=>a.e===o.e));
  const base=good.filter(o=>o.e!==candidate);
  const test=candidate?option(candidate,i,porch):null;
  const extra=test&&eligible(test.t,level);
  const result=!test?'':extra?base.length===0?'first':base.length===1?'second':'more':
    pass(test.t)?'below':test.t.state==='review'?'review':'conflict';
  const changed=test?.t.state==='fits'&&!opts.some(o=>o.e!==candidate&&o.t.state==='fits');
  return {row,i,opts,good,base,test,result,changed,gains,baseSize:before.length,
   kind:groupOf(opts,good.length),width:sideWidth(row),onsite:opts.some(o=>pass(o.t))};
 });
}
function trialModel(w,d,type){
 if(!Number.isFinite(w)||!Number.isFinite(d)||w<20||w>200||d<20||d>300||!['Slab','Crawl','Basement'].includes(type))throw Error('Enter 20–200 ft in width and 20–300 ft in depth.');
 const model={name:fmt(w)+' × '+fmt(d)+' ft trial',doorWidth:16,foundationType:type,parts:[
  {kind:'body',x:0,y:0,w,d},{kind:'garage',x:w-20,y:0,w:20,d:20}]};
 return {model,trial:true,foundation:type,key:'trial',variants:[{model,name:'Fixed rectangle',omit:false,results:[]}]};
}
const palette={every:'mint',several:'cyan',one:'blue',below:'violet',review:'gold',conflict:'red',first:'mint',second:'blue',more:'cyan',known:'mint',unknown:'neutral'};
const choiceLabels={every:'All plans',several:'2 or more',one:'One plan',below:'Below target',review:'Review',conflict:'Conflict'};
const impactLabels={first:'First choice',second:'Second choice',more:'More choices',below:'Below target',review:'Review',conflict:'Conflict'};
const lineFor={all:'Fits and Fits tight count. A margin of 6 in or less needs a check.',six:'More than 6 in beyond every setback. Some fits still miss the 1 ft side target.',target:'Over 6 in and up to 1 ft extra in front, at least 1 ft extra on every other edge.'};
function centroid(pts){
 let s=0,x=0,y=0;
 for(let k=0;k<pts.length;k++){
  const a=pts[k],b=pts[(k+1)%pts.length],q=a[0]*b[1]-b[0]*a[1];
  s+=q;x+=(a[0]+b[0])*q;y+=(a[1]+b[1])*q;
 }
 return s?[x/(3*s),y/(3*s)]:pts[0];
}
function draw(rows,current,kind,filter,active,zoom,labels){
 let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity;
 const visible=rows.filter(a=>a.row.sheetIndex===current&&a.row.lot.points?.length);
 for(const a of visible)for(const p of a.row.lot.points){
  x=Math.min(x,p[0]);r=Math.max(r,p[0]);y=Math.min(y,p[1]);b=Math.max(b,p[1]);
 }
 if(!visible.length||!(r>x&&b>y))return '';
 const unit=Math.max((r-x)/800,(b-y)/560),pad=12*unit;
 const curbs=(visible[0].row.civil?.curbs||[]).map(p=>Array.isArray(p)?'<polyline points="'+esc(p.join(' '))+'"/>':'').join('');
 const polys=visible.map(a=>{
  const lot=a.row.lot,pts=lot.points,[cx,cy]=centroid(pts),key=kind(a);
  const d=Math.min(...pts.map((p,i)=>{
   const q=pts[(i+1)%pts.length],dx=q[0]-p[0],dy=q[1]-p[1];
   const f=Math.min(1,Math.max(0,((cx-p[0])*dx+(cy-p[1])*dy)/(dx*dx+dy*dy||1)));
   return Math.hypot(p[0]+f*dx-cx,p[1]+f*dy-cy);
  }));
  const num=String(lot.number??lot.name.replace(/^Lot\s*/i,'')),fs=Math.min(unit*16,d*2.6/Math.max(1.8,num.length));
  const name=lot.name+' · '+labels[key]+' · '+plural(a.good.length,'option');
  return `<g data-cf-lot="${a.i}" data-tone="${palette[key]}" data-kind="${key}" role="button" tabindex="0" aria-label="${esc(name)}" aria-pressed="${active===a.i}" opacity="${!filter||filter===key||active===a.i?1:.19}"><polygon points="${esc(pts.join(' '))}"/><text x="${cx}" y="${cy+.34*fs}" font-size="${fs}">${esc(num)}</text></g>`;
 });
 return `<svg width="${100*zoom}%" height="${100*zoom}%" viewBox="${x-pad} ${y-pad} ${r-x+2*pad} ${b-y+2*pad}" aria-label="Lot choices" style="position:static!important;inset:auto!important;pointer-events:auto!important;display:block!important;max-width:none!important;max-height:none!important;touch-action:auto!important;width:${100*zoom}%!important;height:${100*zoom}%!important"><g class="cf-roads">${curbs}</g>${polys.join('')}</svg>`;
}
function openFeasibility(api){
 const {ui,project,rows,offered,entries,thumb,hand,typeOf,heldAt}=api;
 const offers=offered.map(i=>entries[i]);
 const sheets=[...new Map(rows.map(r=>[r.sheetIndex,r.code])).entries()];
 const d=document.createElement('dialog');
 d.className='cf63';d.setAttribute('aria-label','Community feasibility');
 let level='all',porch=api.include,view='choices',sheet=sheets[0][0],active=null,filter='',zoom=1;
 let candidate=null,trial=null,run=null,records=[],list=false,source='trial',width=29,depth=60,type='Slab',problem='';
 const $=k=>d.querySelector('[data-cf="'+k+'"]');
 const opt=(value,label,on)=>'<option value="'+value+'" '+(on?'selected':'')+'>'+esc(label)+'</option>';
 const button=(attr,label,on)=>'<button type="button" '+attr+' aria-pressed="'+on+'">'+esc(label)+'</button>';
 const seg=(k,labels,current)=>'<div class="cf-seg">'+Object.entries(labels).map(([v,l])=>button('data-'+k+'="'+v+'"',l,current===v)).join('')+'</div>';
 const title=()=>view==='impact'&&candidate?'Plan impact':view==='size'?'Width guide':'Buyer choices';
 const labels=()=>view==='impact'&&candidate?impactLabels:view==='size'?{known:'Width measured',unknown:'Check shape'}:choiceLabels;
 const group=a=>view==='impact'&&candidate?a.result:view==='size'?a.width?'known':'unknown':a.kind;
 const count=f=>records.filter(f).length;
 const nameOf=a=>a.row.lot.name+(sheets.length>1?' · '+a.row.code:'');
 const idToLot=(i)=>records[i]?nameOf(records[i]):'';
 function reset(){active=null;filter='';zoom=1;list=false;}
 function header(){
  return `<header><div><small>${esc(project.name)} · ${plural(offers.length,'offered plan')} · ${rows.length} lots</small><h2>Community feasibility</h2></div>
    <button data-cf="csv">Export CSV</button><button data-cf="close" class="cf-primary">Done</button></header>
   <nav>${seg('view',{choices:'Buyer choices',impact:'Plan impact',size:'Width guide'},view)}
    ${view==='size'?'':seg('threshold',modes,level)}
    ${view==='size'?'':seg('porch',{off:'Without porch',on:'With porch'},porch?'on':'off')}</nav>`;
 }
 function summary(){
  if(view==='size'){
   return '<div class="cf-note">Width guide uses straight, opposing side lines and the entered setbacks. Allow 1 ft extra on each side. Check irregular lots individually.</div>';
  }
  const keys=view==='impact'&&candidate?['first','second','more']:offers.length>2?['every','several','one']:offers.length===2?['every','one']:['one'];
  if(level!=='all')keys.push('below');
  keys.push('review','conflict');
  const cards=keys.map(k=>{
   let label=labels()[k];
   if(k==='first'&&level!=='all')label=level==='six'?'First over 6 in':'First on target';
   if(k==='every')label='All '+offers.length+' plans';
   if(k==='several')label=offers.length===3?'Two plans':'2–'+(offers.length-1)+' plans';
   if(k==='below')label=level==='six'?'6 in or less':'Below target';
   return `<button data-tone="${palette[k]}" data-stat="${k}" aria-pressed="${filter===k}"><strong>${count(a=>group(a)===k)}</strong><span>${label}</span></button>`;
  });
  return '<div class="cf-stats">'+cards.join('')+'</div>';
 }
 function overview(){
  const n=count(a=>a.good.length);
  const meter=offers.map(e=>{
   const n=count(a=>a.good.some(o=>o.e===e)),solo=count(a=>a.good.length===1&&a.good[0].e===e);
   return `<div class="cf-meter">${thumb(e.model)}<div><div><b>${esc(e.model.name)}</b><strong>${n}</strong></div><div class="cf-track"><i style="width:${100*n/rows.length}%"></i></div></div><em>${solo}</em></div>`;
  }).join('');
  const alt=count(a=>a.gains.length);
  const yards=count(a=>a.kind==='review'&&a.row.lot.yardEdgesUncertain);
  return `<h3>${n} of ${rows.length} lots</h3><p>At least one choice · ${esc(modes[level].toLowerCase())}</p>
   <div class="cf63-key"><span>Plan</span><span>Lots</span><span>Only option</span></div>${meter}
   <p class="cf-tip">${lineFor[level]}</p>
   ${alt?`<button class="cf-link" data-cf="gains">${plural(alt,'lot')} gain${alt===1?'s':''} a plan without a porch ›</button>`:''}
   ${yards?`<p>Check yard assignments on ${yards} of the ${count(a=>a.kind==='review')} review lots.</p>`:''}
   <p>Both garage sides count as one plan. Sales choices and mix targets stay unchanged.</p>`;
 }
 function details(a){
  const info=o=>{
   const {e,t,v}=o,good=eligible(t,level);
   const reason=pass(t)?hand({v,i:o.hand,t})+' · '+fmt(t.fit.margin*12)+' in min extra':t.reason||states[t.state];
   return `<div class="cf-opt" data-ok="${good}"><b>${esc(e.model.name)}</b><strong>${good?states[t.state]:pass(t)?'Below target':states[t.state]||'Review'}</strong><small>${esc(reason)}</small></div>`;
  };
  const hold=heldAt(a.i);
  const saved=hold&&entries.find(e=>e.key===hold.key);
  return `<button data-cf="overview" class="cf-back">‹ ${title()}</button>
   <h3>${esc(nameOf(a))} · ${plural(a.good.length,'choice')}</h3>
   <p>${esc(modes[level])} · ${porch?'With porch':'Without porch'}</p>
   ${hold?'<p class="cf-tip">Saved choice · '+esc(saved?.model.name||'Check saved plan')+'</p>':''}
   ${a.test?'<h4>Plan impact · '+impactLabels[a.result]+'</h4>'+info(a.test)+'<h4>Offered plans</h4>':''}
   ${a.opts.map(info).join('')}
   ${a.width?'<p>'+fmt(a.width.width)+' ft across · '+fmt(a.width.goal)+' ft wide with side buffers</p>':''}
   ${a.gains.length?'<p class="cf-tip">Without porch adds '+esc(names(a.gains))+'.</p>':''}
   <button data-cf="compare" class="cf-primary">Compare offered plans</button>`;
 }

 function widths(){
  const bands=new Map();
  for(const a of records)if(a.width){
   const limit=Math.floor(a.width.goal*4)/4;
   bands.set(limit,(bands.get(limit)||0)+1);
  }
  const top=[...bands.entries()].sort((a,b)=>b[1]-a[1]||b[0]-a[0]);
  const ok=count(a=>a.width);
  return `<h3>${ok} straight lots</h3><p>${rows.length-ok} need individual checks. Widths below leave 1 ft extra on each side and round down to the nearest ¼ ft.</p>
   ${top.length?`<div class="cf-spot"><strong>${fmt(top[0][0])} ft</strong><b>Most common width limit</b><span>${plural(top[0][1],'lot')} in this group</span></div>`:''}
   ${top.slice(0,5).map(([w,n])=>`<button data-width-band="${w}" class="cf-link">Test ${fmt(w)} ft <span>${plural(n,'lot')} ›</span></button>`).join('')}
   <p>Width alone cannot confirm a fit. Test the full depth, garage side and driveway with Plan impact.</p>`;
 }
 function impact(){
  const extra=entries.map((e,i)=>({e,i})).filter(o=>!offers.includes(o.e)&&!o.e.sample);
  const select=ls=>ls.map(({e,i})=>opt(i,e.model.name+' · '+dim(e.model).map(fmt).join(' × ')+' ft',source===String(i))).join('');
  const test=source==='trial';
  const base=count(a=>a.base.length>0),added=count(a=>a.result==='first'),better=count(a=>a.changed),total=count(a=>['first','second','more'].includes(a.result));
  return `<h3>Test a plan</h3><p>Preview only. Your offered lineup stays the same.</p>
   <select aria-label="Plan to test" data-cf="candidate">${opt('trial','Try a new footprint',test)}
    ${extra.length?'<optgroup label="Add a project plan">'+select(extra)+'</optgroup>':''}
    <optgroup label="Compare with and without an offered plan">${select(offered.map(i=>({i,e:entries[i]})))}</optgroup></select>
   ${test?`<form data-cf="form"><div class="cf-fields">
    <label>Width (ft)<input type="number" inputmode="decimal" step="any" min="20" max="200" required value="${width}" data-cf="width"></label>
    <label>Depth (ft)<input type="number" inputmode="decimal" step="any" min="20" max="300" required value="${depth}" data-cf="depth"></label>
    <label>Foundation<select data-cf="type">${['Slab','Crawl','Basement'].map(k=>opt(k,k,k===type)).join('')}</select></label></div>
    <p>Fixed rectangle including a front 20 × 20 ft garage and 16 ft door. Both sides tested. No porch on the trial.</p>
    <button data-cf="test" type="submit" class="cf-primary">${run?'Cancel test':candidate?'Run again':'Test every lot'}</button></form>`:''}
    <p role="status" data-cf="status">${esc(problem)}</p>
    ${candidate?`<div data-cf="result"><div class="cf-spot"><strong>${base} → ${base+added} lots</strong>
      <b>${plural(total,'additional choice')} · ${better} new target fits</b></div>
      <p>${esc(candidate.model.name)} · ${esc(candidate.trial?candidate.foundation:typeOf(candidate))} · ${esc((candidate.variants.find(v=>v.omit!==porch)||candidate.variants[0]).name)}. ${offers.includes(candidate)?'Compares your other offers with this plan added back.':'Compares your offered plans with this addition.'} Each lot counts once. Target gains include first fits.</p>
      <p>${lineFor[level]} Review and conflict refer to the test plan.</p></div>`:'<p class="cf-tip">Map shows current choices until a test is complete. Add foundation PDFs under Community fit to test a specific design.</p>'}`;
 }
 function pickList(){
  const res=records.filter(a=>a.row.sheetIndex===sheet&&(!filter||filter===group(a)));
  return '<div class="cf-list">'+(res.map(a=>`<button data-index="${a.i}" data-tone="${palette[group(a)]}" aria-pressed="${active===a.i}"><b>${esc(a.row.lot.name)}</b><span>${esc(view==='size'?a.width?fmt(a.width.goal)+' ft wide':'Check shape':view==='impact'&&candidate?impactLabels[a.result]:names(a.good)||choiceLabels[a.kind])}</span></button>`).join('')||'<p>No matching lots on this sheet.</p>')+'</div>';
 }
 function paint(keepForm=false){
  if(!d.isConnected)return;
  const test=view==='impact'?candidate:null;
  records=analyzeLots(rows,offers,porch,level,test);
  const here=records.filter(a=>a.row.sheetIndex===sheet);
  const matched=here.filter(a=>!filter||group(a)===filter);
  const x=$('surface'),sx=x?.scrollLeft||0,sy=x?.scrollTop||0;
  const f=d.contains(document.activeElement)?document.activeElement:null;
  const focus=f?.getAttribute('data-cf');
  const content=header()+summary()+`<div class="cf-content">
   <div class="cf-map">
   <div class="cf-bar">${seg('display',{map:'Map',list:'Lots'},list?'list':'map')}
   ${sheets.length>1?'<select data-cf="sheet" aria-label="Map sheet">'+sheets.map(([i,code])=>opt(i,code,i===sheet)).join('')+'</select>':''}
   <select data-cf="lot" aria-label="Select lot">${opt('','Find lot',active==null)+api.order().map(i=>opt(i,idToLot(i),active===i)).join('')}</select>
   ${filter?'<button data-cf="clear">Clear filter ×</button>':''}</div>
   <div data-cf="surface">${list?pickList():draw(records,sheet,group,filter,active,zoom,labels())}</div>
   <div class="cf-bar cf-bottom"><small>${matched.length} of ${here.length} lots · ${esc(sheets.find(s=>s[0]===sheet)?.[1])} · ${filter?labels()[filter]:'Tap a lot to inspect'}</small>
   ${list?'':`<div class="cf-zoom"><button data-zoom="out" aria-label="Zoom out">−</button><button data-zoom="fit">Fit</button><button data-zoom="in" aria-label="Zoom in">+</button></div>`}</div></div>
   <div class="cf63-side">${active!=null?details(records[active]):view==='impact'?impact():view==='size'?widths():overview()}</div></div>
   <footer>Preliminary · Verify scale, yard lines and setbacks before use. ${sheets.length>1?'Counts cover all sheets. ':''}${view==='impact'?'Trial results do not change saved fits.':'Plans without a porch option keep their fixed layout.'}</footer>`;
  if(keepForm&&$('form')){
   const html=document.createElement('template');html.innerHTML=content;
   d.querySelector('.cf-stats').replaceWith(html.content.querySelector('.cf-stats'));
   d.querySelector('.cf-map').replaceWith(html.content.querySelector('.cf-map'));
   const pane=d.querySelector('.cf63-side'),fresh=html.content.querySelector('.cf63-side');
   $('status').textContent=problem;
   $('test').textContent='Test every lot';
   while($('status').nextSibling)$('status').nextSibling.remove();
   pane.append(fresh.querySelector('.cf-tip'));
   return;
  }
  d.innerHTML=content;
  if(focus)$(focus)?.focus({preventScroll:true});
  if(zoom>1||list){$('surface').scrollLeft=sx;$('surface').scrollTop=sy;}
  const form=$('form');
  if(form)form.onsubmit=e=>{e.preventDefault();tryPlan();};
 }
 function exportReport(){
  const data=[['Project','Sheet','Lot','Threshold','Offered porch mode','Choices','Plans','Class','Additional plans without porch','Width at target ft','Saved customer choice','Comparison plan','Comparison foundation','Test option','Test outcome','New target fit','Baseline count','After count','Plan details','Use']];
  for(const i of api.order()){
   const a=records[i],t=a.test,saved=heldAt(i);
   const explain=o=>o.e.model.name+' / '+o.v.name+' / '+hand({v:o.v,i:o.hand,t:o.t})+' / '+(states[o.t.state]||'Review')+' / '+(pass(o.t)?fmt(o.t.fit.margin*12)+' in min extra':(o.t.reason||''));
   data.push([project.name,a.row.code,a.row.lot.name,modes[level],porch?'With porch':'Without porch',a.good.length,names(a.good),choiceLabels[a.kind],names(a.gains),a.width?.goal??'',saved?entries.find(e=>e.key===saved.key)?.model.name||'Check saved choice':'',
    t?t.e.model.name:'',t?t.e.trial?t.e.foundation:typeOf(t.e):'',t?t.v.name:'',impactLabels[a.result]||'',t?a.changed?'Yes':'No':'',a.base.length,a.base.length+Number(!!t&&eligible(t.t,level)),[...a.opts,...(t&&!offers.includes(t.e)?[t]:[])].map(explain).join(' | '),'Preliminary. Verify scale and setbacks.']);
  }
  api.exportCSV(data);
 }
 function cancel(){run?.abort();run=null;}
 async function tryPlan(){
  if(run){cancel();paint();return;}
  const ctrl=run=new AbortController();
  const signal=ctrl.signal;
  candidate=trial=null;problem='';reset();
  try{
   width=+$('width').value;depth=+$('depth').value;type=$('type').value;
   const e=trialModel(width,depth,type);
   paint();
   $('status').textContent='Checking every lot…';
   await api.evaluateTrial(e,signal,n=>{if(!signal.aborted&&$('status'))$('status').textContent='Checked '+n+' of '+rows.length+' lots…';});
   if(signal.aborted||!d.open)return;
   if(rows.some((_,i)=>!e.variants[0].results[i]))throw Error('Try the test again.');
   trial=candidate=e;
  }catch(error){if(!signal.aborted)problem=error.message||'Unable to check this footprint.';}
  finally{if(run===ctrl){run=null;paint();}}
 }
 function chooseLot(i){
  if(!records[i])return;
  active=i;api.selectParcel?.(i);
  if(sheet!==records[i].row.sheetIndex){sheet=records[i].row.sheetIndex;zoom=1;}
  if(filter&&group(records[i])!==filter)filter='';
  paint();
  d.querySelector('.cf63-side').scrollTop=0;
  if(matchMedia('(max-width: 900px), (max-height: 620px)').matches)d.querySelector('.cf63-side').scrollIntoView({block:'start'});
 }
 d.addEventListener('click',event=>{
  const b=event.target.closest('button,[data-cf-lot]');
  if(!b||!d.contains(b))return;
  const k=b.dataset,id=k.cf;
  if(id==='close'){cancel();d.close();return;}
  if(id==='csv'){exportReport();return;}
  if(id==='test'){if(run){event.preventDefault();cancel();paint();}return;}
  if(id==='compare'){cancel();d.close();api.compare(active);return;}
  cancel();
  if(k.cfLot!=null||k.index!=null){chooseLot(+(k.cfLot??k.index));return;}
  if(k.view||k.widthBand!=null){
   view=k.view||'impact';reset();
   if(k.widthBand!=null){width=+k.widthBand;source='trial';candidate=trial=null;problem='';}
  }else if(k.threshold||k.porch){
   if(k.threshold)level=k.threshold;else porch=k.porch==='on';
   filter='';active=null;
  }else if(k.stat||id==='clear'){
   active=null;filter=filter===k.stat?'':k.stat||'';
   if(filter&&!records.some(a=>a.row.sheetIndex===sheet&&group(a)===filter)){
    const any=records.find(a=>group(a)===filter);
    if(any){sheet=any.row.sheetIndex;zoom=1;}
   }
  }else if(k.display){list=k.display==='list';zoom=1;}
  else if(id==='overview')active=null;
  else if(id==='gains'){
   const gs=records.filter(a=>a.gains.length);
   b.outerHTML='<div class="cf-gains">'+gs.map(a=>'<button data-index="'+a.i+'">'+esc(nameOf(a))+'</button>').join('')+'</div>';return;
  }else if(k.zoom){
   const el=$('surface'),x=(el.scrollLeft+el.clientWidth/2)/zoom,y=(el.scrollTop+el.clientHeight/2)/zoom;
   zoom=k.zoom==='fit'?1:Math.max(1,Math.min(6,zoom*(k.zoom==='in'?1.45:1/1.45)));paint();
   const next=$('surface');next.scrollLeft=x*zoom-next.clientWidth/2;next.scrollTop=y*zoom-next.clientHeight/2;return;
  }else return;
  paint();
 });
 d.onkeydown=ev=>{if(ev.target.hasAttribute('data-cf-lot')&&['Enter',' '].includes(ev.key)){ev.preventDefault();cancel();chooseLot(+ev.target.dataset.cfLot);}};
 d.onchange=event=>{
  const t=event.target,k=t.dataset.cf;
  if(k==='width'||k==='depth'||k==='type')return;
  cancel();
  if(k==='sheet'){sheet=+t.value;active=null;zoom=1;}
  if(k==='lot'){if(t.value!==''){chooseLot(+t.value);return;}active=null;}
  if(k==='candidate'){source=t.value;candidate=source==='trial'?trial:entries[+source];problem='';reset();}
  paint();
 };
 d.oninput=ev=>{
  if(!['width','depth','type'].includes(ev.target.dataset.cf))return;
  width=+$('width').value;depth=+$('depth').value;type=$('type').value;
  if(candidate||run){
   cancel();candidate=trial=null;problem='';
   filter='';paint(true);
  }
 };
 // Scale just the lot sheet around the pinch center. Keep native single finger panning.
 let pinch;
 const touch=t=>{
  const a=t[0],b=t[1],box=$('surface').getBoundingClientRect();
  return [(a.clientX+b.clientX)/2-box.left,(a.clientY+b.clientY)/2-box.top,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)];
 };
 d.addEventListener('touchstart',e=>{
  const el=$('surface');
  if(!list&&e.touches.length===2&&el.contains(e.target)){
   const [x,y,gap]=touch(e.touches);
   pinch={x:(x+el.scrollLeft)/zoom,y:(y+el.scrollTop)/zoom,gap:Math.max(1,gap),start:zoom};
   e.preventDefault();
  }
 },{passive:false});
 d.addEventListener('touchmove',e=>{
  if(!pinch||e.touches.length!==2)return;
  const el=$('surface'),svg=el.querySelector('svg');
  if(!svg)return;
  e.preventDefault();
  const [x,y,gap]=touch(e.touches);
  zoom=Math.max(1,Math.min(6,pinch.start*gap/pinch.gap));
  for(const prop of ['width','height'])svg.style.setProperty(prop,100*zoom+'%','important');
  el.scrollLeft=pinch.x*zoom-x;el.scrollTop=pinch.y*zoom-y;
 },{passive:false});
 d.ontouchend=d.ontouchcancel=()=>{pinch=null;};
 d.onclose=()=>{cancel();d.remove();};
 ui.appendChild(d);paint();d.showModal();
}


return {sideWidth: sideWidth, analyzeLots: analyzeLots, trialModel: trialModel, openFeasibility: openFeasibility};
})();

// takeoff-street-variety.mjs
const __acf63_3 = (() => {

// A neighbor is across a shared interior side boundary, never inferred from
// consecutive lot numbers. Work in feet after checking sheet registration.
function sides({lot,scale}){
 const ps=lot?.points,roles=lot?.roles;
 if(!Number.isFinite(scale)||scale<=0||lot?.yardEdgesUncertain||!Array.isArray(ps)||
    !Array.isArray(roles)||roles.length!==ps.length||!roles.includes('front')||
    !ps.every(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])))return null;
 const lines=[];
 let winding=0,fx=0,fy=0;
 for(let i=0;i<ps.length;i++){
  const [x,y]=ps[i],[a,b]=ps[(i+1)%ps.length];
  winding+=x*b-y*a;
  if(roles[i]==='front'){fx+=a-x;fy+=b-y;}
  if(roles[i]!=='a'&&roles[i]!=='b')continue;
  const len=Math.hypot(a-x,b-y);
  if(!len)continue;
  lines.push({x:x*scale,y:y*scale,u:(a-x)/len,v:(b-y)/len,length:len*scale});
 }
 const magnitude=Math.hypot(fx,fy),sign=Math.sign(winding);
 if(!sign||!magnitude||!lines.length)return null;
 return {lines,sign,fx:fx*sign/magnitude,fy:fy*sign/magnitude};
}

function adjacent(a,b){
 // Fronts facing opposite streets are unrelated, even on staggered blocks.
 if(a.fx*b.fx+a.fy*b.fy<=0)return false;
 let length=0;
 for(const p of a.lines)for(const q of b.lines){
  // Nearly parallel sides with parcel interiors on opposite sides.
  const dot=p.u*q.u+p.v*q.v;
  if(dot*a.sign*b.sign>-.9999)continue;
  const x=q.x-p.x,y=q.y-p.y;
  const start=x*p.u+y*p.v,end=start+dot*q.length;
  const lo=Math.max(0,Math.min(start,end)),hi=Math.min(p.length,Math.max(start,end));
  if(hi<=lo)continue;
  const offset=y*p.u-x*p.v,slope=(q.v*p.u-q.u*p.v)/dot;
  // Allow up to 0.1 ft of drawing roundoff at both ends of each overlap.
  if(Math.max(Math.abs(offset+(lo-start)*slope),Math.abs(offset+(hi-start)*slope))>.1)continue;
  length+=hi-lo;
  if(length>=10-1e-6)return true;
 }
 return false;
}

function streetNeighbors(rows){
 const edges=rows.map(sides),result=rows.map(()=>[]);
 for(let i=0;i<rows.length;i++){
  if(!edges[i])continue;
  for(let j=0;j<i;j++){
   if(rows[i].sheetIndex!==rows[j].sheetIndex||rows[i].scale!==rows[j].scale||
      !edges[j]||!adjacent(edges[i],edges[j]))continue;
   result[i].push(j);result[j].push(i);
  }
 }
 return result;
}

// Keep the optimized counts and all locks. A swap has to eliminate more
// repeated edges than it creates, and cannot raise combined preference rank.
function spreadMix(neighbors,candidates,picks){
 const out=picks.slice();
 const movable=candidates.map((a,i)=>a.length>1&&out[i]>=0&&a.includes(out[i]));
 function change(i,other){
  let delta=0;
  for(const j of neighbors[i]){
   if(j===other)continue;
   if(out[j]===out[i])delta--;
   if(out[j]===out[other])delta++;
  }
  return delta;
 }
 for(;;){
  let changed=false;
  for(let i=0;i<out.length;i++){
   if(!movable[i]||!neighbors[i].some(j=>out[j]===out[i]))continue;
   const row=candidates[i],rank=row.indexOf(out[i]);
   let best=-1,lowest=0,rankChange=0;
   for(let j=0;j<out.length;j++){
    if(!movable[j]||out[i]===out[j])continue;
    const from=row.indexOf(out[j]),to=candidates[j].indexOf(out[i]);
    if(from<0||to<0)continue;
    const cost=from+to-rank-candidates[j].indexOf(out[j]);
    if(cost>0)continue;
    const delta=change(i,j)+change(j,i);
    if(delta<0&&(delta<lowest||delta===lowest&&cost<rankChange)){
     best=j;lowest=delta;rankChange=cost;
    }
   }
   if(best>=0){
    [out[i],out[best]]=[out[best],out[i]];
    changed=true;
   }
  }
  if(!changed)return out;
 }
}

return {streetNeighbors: streetNeighbors, spreadMix: spreadMix};
})();

// takeoff-builder-mix.mjs
const __acf63_5 = (() => {

// Allocate only to plan/lot pairs the fit checks have accepted. Every row
// holds eligible plan indexes in preferred order, best clearance first.
function allocateMix(rows,weights,kept=[]){
 const m=weights.length;
 const counts=weights.map(()=>0),picks=rows.map(()=>-1);
 const active=weights.map(w=>Number.isFinite(w)&&w>0?w:0);
 const total=active.reduce((sum,w)=>sum+w,0);
 // An explicit buyer choice can consume a lot even at a 0% planning target.
 const options=rows.map((row,i)=>row.includes(kept[i])&&kept[i]>=0&&kept[i]<m?[kept[i]]:
  [...new Set(row.filter(j=>Number.isInteger(j)&&active[j]>0))]);
 const n=options.reduce((sum,a)=>sum+(a.length>0),0);
 if(!n)return {picks,counts,targets:counts.slice()};

 // Largest remainder, with equal fractions resolved in roster order.
 const exact=active.map(w=>n*w/total),targets=exact.map(Math.floor);
 const extras=n-targets.reduce((sum,q)=>sum+q,0);
 const fraction=exact.map((x,j)=>Math.round(1e10*(x-targets[j])));
 const order=active.map((_,j)=>j).filter(j=>active[j]>0).sort((a,b)=>fraction[b]-fraction[a]||a-b);
 for(let k=0;k<extras;k++)targets[order[k]]++;

 // Successive shortest augmenting paths. A path can move earlier picks to
 // another eligible plan, so a lot with only one option isn't crowded out.
 // Each step adds one home to the ending plan. Its increase in squared error
 // is 2*(count-target)+1. Minimize this first, then total preference rank.
 const distance=new Float64Array(m),via=new Int32Array(m);
 const rank=new Int32Array(rows.length);
 const groups=new Map();
 for(let i=0;i<options.length;i++){
  const choices=options[i];
  if(!choices.length)continue;
  const key=choices.join(',');
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(i);
  distance.fill(Infinity);via.fill(-1);
  for(let k=0;k<choices.length;k++)distance[choices[k]]=k;

  // Moving a previous pick from a lower to a higher preference can cost
  // negative rank, so use Bellman-Ford on the small set of plan vertices.
  for(let turn=1;turn<m;turn++){
   let changed=false;
   for(let r=0;r<i;r++){
    const from=picks[r];
    if(from===-1||distance[from]===Infinity)continue;
    const base=distance[from]-rank[r],alternates=options[r];
    for(let k=0;k<alternates.length;k++){
     const to=alternates[k];
     if(base+k<distance[to]){
      distance[to]=base+k;via[to]=r;changed=true;
     }
    }
   }
   if(!changed)break;
  }
  let end=-1,lowest=Infinity;
  for(let j=0;j<m;j++){
   if(distance[j]===Infinity)continue;
   const gap=counts[j]-targets[j];
   if(gap<lowest||gap===lowest&&distance[j]<distance[end]){
    end=j;lowest=gap;
   }
  }
  counts[end]++;
  while(end!==-1){
   const r=via[end]===-1?i:via[end],prior=picks[r];
   picks[r]=end;rank[r]=options[r].indexOf(end);
   end=prior;
  }
 }

 // Spread tied assignments over lots with identical preferences, preserving
 // both the optimized plan counts and the total rank across those lots.
 for(const ids of groups.values()){
  const choices=options[ids[0]];
  if(ids.length<2||choices.length<2)continue;
  const size=new Int32Array(m),balance=new Float64Array(m);
  for(const r of ids)size[picks[r]]++;
  for(const r of ids){
   let best=choices[0];
   for(const j of choices){
    balance[j]+=size[j];
    if(balance[j]>balance[best])best=j;
   }
   picks[r]=best;balance[best]-=ids.length;
  }
 }
 return {picks,targets,counts};
}

return {allocateMix: allocateMix};
})();

// A saved, manually placed house is never an automatic customer option.
const savedPlacement=Symbol('manual fit');
function buyerShape(v){
 return JSON.stringify([v.model.doorWidth,v.model.parts.map(p=>[p.kind,p.x,p.y,p.w,p.d])]);
}
const buyerRecord=(e,v,i)=>({key:e.key,omit:v.omit,turn:i,name:e.model.name,shape:buyerShape(v)});
// takeoff-best-plan.mjs
const __acf63_4 = (() => {
const spreadMix = __acf63_3.spreadMix;
const allocateMix = __acf63_5.allocateMix;


// Community Fit policy. Keep the setbacks, restrictions and access evidence
// separate so a new offer or foundation choice can reuse the same placements.
const fitBucket=state=>['blocked','no','excluded'].includes(state)?'conflict':state;
const acceptable=state=>state==='fits'||state==='tight';
const priority={fits:6,tight:5,review:4,blocked:3,no:2,excluded:1,waiting:0};

function classifyGeometry(fit){
 if(!fit.fits)return {state:'no',reason:!fit.inLot?'Crosses the property line':'Setback conflict'};
 const front=fit.rows.find(y=>y.role==='front');
 if(!front||!fit.rows.every(y=>Number.isFinite(y.clearance)))return {state:'review',reason:'Check lot measurements'};
 if(front.clearance<=.500001)return {state:'tight',reason:'Front clearance at or below 6 in'};
 if(front.clearance>1.000001)return {state:'tight',reason:'More than 1 ft behind front setback'};
 const tight=fit.rows.find(y=>y.role!=='front'&&y.clearance<.999999);
 if(tight)return {state:'tight',reason:tight.label+' buffer under 1 ft'};
 return {state:'fits',reason:''};
}

function placementPolicy(t,row,rule,slab,accessNote,inletNote){
 if(row.parcelLabel==='mismatch')return {state:'review',reason:'The printed lot number differs. Verify the parcel in Lot fit.'};
 if(slab)return {state:'excluded',reason:rule};
 if(t.access?.blocked||t.access?.status==='blocked')return {state:'blocked',reason:inletNote(t.access)};
 if(!t.fit.fits)return t.geometry;
 const checks=[];
 if(rule)checks.push(rule);
 if(!t.access)checks.push('No garage to check driveway access');
 else if(t.access.status!=='clear')checks.push(accessNote(t.access)||'Check driveway access');
 if(row.lot.yardEdgesUncertain)checks.push('Confirm yard edges');
 if(checks.length)return {state:'review',reason:[...checks,t.geometry.reason].filter(Boolean).join(' · ')};
 return t.geometry;
}

// Compare the union of the actual foundation rectangles. Do not count a
// garage twice when it intersects the body, or use the bounding box as area.
const areas=new WeakMap();
function footprintArea(model){
 if(areas.has(model))return areas.get(model);
 const rects=model.parts, xs=[...new Set(rects.flatMap(p=>[p.x,p.x+p.w]))].sort((a,b)=>a-b);
 let area=0;
 for(let i=1;i<xs.length;i++){
  const spans=rects.filter(p=>p.x<xs[i]&&p.x+p.w>xs[i-1]).sort((a,b)=>a.y-b.y);
  let end=-Infinity;
  for(const p of spans){
   const high=p.y+p.d;
   area+=(xs[i]-xs[i-1])*Math.max(0,high-Math.max(end,p.y));
   end=Math.max(end,high);
  }
 }
 areas.set(model,area);
 return area;
}
function score(t){
 const margin=t.fit?.margin;
 return [priority[t.state]??0,+(t.access?.status==='clear'),+(t.access!=null),
  +(t.geometry?.state==='fits'),margin>.500001?2:margin>=.499999?1:0];
}
function delta(a,b){
 for(let i=0;i<a.length;i++)if(a[i]!==b[i])return a[i]-b[i];
 return 0;
}
function chooseHand(items,pick){
 if(items.length<2)return pick;
 const current=items[pick.index],alt=items[1-pick.index];
 if(delta(score(alt),score(current))<=0)return pick;
 const reason=alt.access?.status==='clear'&&current.access?.status!=='clear'?'Clearer driveway access':'Better setback clearance';
 return {index:1-pick.index,reason};
}

// The displayed hand is already the preferred hand in each plan. The stable
// plan key is used only as a last tie break, independent of worker timing.
function ranked(entries,offered,ri,include,strategy,shares){
 const choices=[];
 for(let slot=0;slot<offered.length;slot++){
  const index=offered[slot],e=entries[index];
  if(!e||e.sample||strategy==='mix'&&!(shares?.[slot]>0))continue;
  const variant=e.variants.find(v=>v.omit!==include)||e.variants[0],g=variant?.results[ri];
  if(!g)return [];
  const i=g.pick?.index??0,t=g.items[i],state=t?.state||g.state;
  const usable=!!(t?.fit.fits&&!g.rule&&(acceptable(state)||state==='review'));
  const area=usable?footprintArea(variant.model):0;
  const primary=t?score(t):[priority[state]??0,0,0,0,0];
  // Only eligible placements compete on area. Reviews and conflicts keep
  // the clearance policy's order and cannot displace a qualifying plan.
  const rank=[strategy==='largest'&&usable&&acceptable(state)?area:0,
   primary[0],+usable,...primary.slice(1),Math.round(area*100),
   Math.round((t?.fit.margin??-1)*10000),Math.round((t?.fit.rows.find(y=>y.role==='rear')?.clearance??-1)*1000)];
  choices.push({state,index,e,v:variant,j:e.variants.indexOf(variant),g,t,i,area,usable,slot,rank});
 }
 return choices.sort((a,b)=>delta(b.rank,a.rank)||(a.e.key<b.e.key?-1:a.e.key>b.e.key?1:0));
}
function bestForLot(entries,offered,ri,include){
 return ranked(entries,offered,ri,include,'clearance')[0]||{state:'waiting'};
}

// Allocate once over the entire project. Map filters and searches only
// change which winners are visible. Incomplete runs have no mix yet.
// A kept customer choice stays on its exact hand and porch even when the
// overall scenario changes. Re-check restrictions before every allocation.
function customerPick(entries,offered,ri,c){
 const slot=offered.findIndex(index=>entries[index]?.key===c.key&&!entries[index].sample);
 const index=offered[slot],e=entries[index],j=e?.variants.findIndex(v=>v.omit===c.omit);
 const v=e?.variants[j],i=c.turn;
 const stale={state:'review',stale:true,usable:false};
 if(!v||(i!==0&&i!==1))return [stale];
 const g=v.results[ri];
 if(!g)return [];
 const manual=c[savedPlacement],t=manual||g.items[i];
 const ok=manual?t.fit?.fits&&t.fit.inLot&&!t.access?.blocked&&!g.rule&&['fits','tight','review'].includes(t.state):
  (!c.shape||c.shape===buyerShape(v))&&g.validate?.(i)?.status==='fit';
 if(!ok)return [{...stale,index,slot,e,v,j,i,g,t}];
 return [{index,slot,e,v,j,i,g,t,state:t.state,kept:true,area:footprintArea(v.model),usable:true}];
}

// Keep the strongest available fit class. Fill constrained lots first,
// then favor a new model on adjacent lots and break ties on clearance.
function streetPicks(candidates,neighbors){
 const options=candidates.map(a=>a.filter(x=>x.usable&&acceptable(x.state)&&x.state===a[0].state));
 const edges=neighbors.map((a,i)=>options[i].length?a.filter(j=>options[j]?.length):[]);
 const out=candidates.map((a,i)=>options[i].length>1?null:a[0]);

 // Along a chain only the last two choices can affect the next lot.
 // Five options suffice: at most four neighbors are within two doors,
 // so a lower-ranked choice can always be replaced without extra repeats.
 function chain(ids){
  let frontier=[{cost:[0,0,0]}];
  for(const i of ids){
   const next=new Map(),choices=options[i].slice(0,5);
   for(const prev of frontier)for(const [rank,x] of choices.entries()){
    const last=prev.x?.slot,key=last+'/'+x.slot;
    const cost=[prev.cost[0]+(last===x.slot),prev.cost[1]+(prev.prev?.x?.slot===x.slot),prev.cost[2]+rank];
    if(!next.has(key)||delta(cost,next.get(key).cost)<0)next.set(key,{cost,x,prev});
   }
   frontier=Array.from(next.values());
  }
  let best=frontier.reduce((a,b)=>delta(b.cost,a.cost)<0?b:a);
  for(let k=ids.length-1;k>=0;k--){out[ids[k]]=best.x;best=best.prev;}
 }

 const seen=new Set();
 for(let start=0;start<edges.length;start++){
  if(seen.has(start)||edges[start].length!==1)continue;
  const ids=[];
  let i=start;
  while(i!=null&&!seen.has(i)&&edges[i].length<=2){
   ids.push(i);seen.add(i);
   i=edges[i].find(j=>!seen.has(j));
  }
  if(i==null)chain(ids);
 }
 // Remaining branches and loops use a bounded local search. Count only
 // assigned homes, never placeholders from review or conflict lots.
 const open=options.map((_,i)=>i).filter(i=>!out[i]).sort((i,j)=>options[i].length-options[j].length||
  edges[j].length-edges[i].length||i-j);
 const cost=(row,x)=>{
  let close=0,near=0;
  for(const n of edges[row]){
   if(out[n]?.slot===x.slot)close++;
   for(const k of edges[n])if(k!==row&&out[k]?.slot===x.slot)near++;
  }
  return [close,near];
 };
 const choose=ri=>options[ri].reduce((a,b)=>delta(cost(ri,b),cost(ri,a))<0?b:a);
 for(const ri of open)out[ri]=choose(ri);
 for(const ri of open)out[ri]=choose(ri);
 return out;
}

function planScenario(entries,offered,nRows,include,strategy,shares,neighbors,kept=[]){
 const candidates=Array.from({length:nRows},(_,ri)=>kept[ri]?customerPick(entries,offered,ri,kept[ri]):
  ranked(entries,offered,ri,include,strategy,shares));
 const pending={state:'waiting'};
 if(strategy!=='mix'&&strategy!=='street')return {winners:candidates.map(row=>row[0]||pending),allocation:null};
 if(candidates.some(row=>!row.length))return {winners:Array(nRows).fill(pending),allocation:null};
 if(strategy==='street')return {winners:streetPicks(candidates,neighbors||candidates.map(()=>[])),allocation:null};
 const eligible=candidates.map(row=>row.filter(x=>x.usable&&acceptable(x.state)).map(x=>x.slot));
 const allocation=allocateMix(eligible,shares,candidates.map(row=>row[0].kept?row[0].slot:-1));
 if(neighbors)allocation.picks=spreadMix(neighbors,eligible,allocation.picks);
 const winners=candidates.map((row,ri)=>{
  const slot=allocation.picks[ri];
  return slot<0?row[0]:row.find(x=>x.slot===slot);
 });
 return {winners,allocation};
}

function porchImproves(before,after){
 return !!before&&before!=='waiting'&&acceptable(after)&&priority[after]>priority[before];
}

// Compare the best attainable class with and without an optional porch.
// A different mix assignment or a larger model alone is not an improvement.
function porchGains(entries,offered,nRows,strategy,shares){
 const ids=offered.filter((_,i)=>strategy!=='mix'||shares?.[i]>0);
 return Array.from({length:nRows},(_,ri)=>{
  const before=ranked(entries,ids,ri,true,'clearance')[0];
  if(!before||before.state==='fits')return null;
  const plain=ranked(entries,ids,ri,false,strategy==='largest'?'largest':'clearance');
  const after=plain.find(x=>x.usable&&x.v.omit&&porchImproves(before.state,x.state));
  return after?{before,after}:null;
 });
}

return {fitBucket: fitBucket, acceptable: acceptable, classifyGeometry: classifyGeometry, placementPolicy: placementPolicy, footprintArea: footprintArea, chooseHand: chooseHand, bestForLot: bestForLot, planScenario: planScenario, porchImproves: porchImproves, porchGains: porchGains};
})();

// takeoff-road-register.mjs
const __acf63_7 = (() => {
const sheetText = __acf63_8;


// All points here are in the displayed PDF.js viewport at scale 1. The
// drawing titles select a discipline. Only matching parcel positions can
// establish the transform, including the scale of each detail viewport.
const catalogs=new WeakMap();
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function lotNumber(text){
 const m=/^(?:lot\s*[#.-]?\s*)?0*([1-9]\d{0,4})$/i.exec(String(text||'').trim());
 return m?+m[1]:null;
}
function within([x,y],ring){
 let inside=false;
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const [a,b]=ring[i],[c,d]=ring[j];
  if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside;
 }
 return inside;
}
function discipline(text){
 if(!text||text.length>110||/\b(?:details?|calculations?|erosion|pre[- ]?development|post[- ]?development|compliance|index|existing|typical|notes?|pollution|area map|schedules?)\b/i.test(text))return '';
 if(/\b(?:road(?:way)?|street|paving|pavement|curb(?: and gutter)?|geometric|roadway construction)\s+(?:layout|plans?|improvements?)\b/i.test(text))return 'road';
 if(/\b(?:drainage|storm(?:water)?(?: sewer| drain)?)(?: and grading)?\s+(?:layout|plans?|improvements?)\b/i.test(text))return 'drainage';
 return '';
}
async function readPage(doc,n){
 const page=await doc.getPage(n),view=page.getViewport({scale:1});
 const [a,b,c,d,e,f]=view.transform,margin=[],groups=new Map();
 for(const item of await sheetText(page)){
  const s=item.str.trim().replace(/\s+/g,' '),[u,v,g,h,x,y]=item.transform;
  const px=a*x+c*y+e,py=b*x+d*y+f,size=Math.hypot(g,h)*(view.userUnit||1);
  if(px>view.width*.88||py>view.height*.90)margin.push({s,size});
  const number=lotNumber(s),width=Math.hypot(u,v);
  if(!number||!width||!size)continue;
  // Match label centers, not the text origins of differently sized glyphs.
  const dx=(item.width||0)*u/(2*width)+.35*g,dy=(item.width||0)*v/(2*width)+.35*h;
  const p=[px+a*dx+c*dy,py+b*dx+d*dy];
  if(!p.every(Number.isFinite)||p[0]<0||p[1]<0||p[0]>view.width||p[1]>view.height)continue;
  const key=item.fontName+'@'+Math.round(size*2);
  if(!groups.has(key))groups.set(key,new Map());
  const labels=groups.get(key);
  // Independently drawn insets and schedules may repeat the same labels.
  // Neither position of an ambiguous number may control a transformation.
  if(!labels.has(number))labels.set(number,p);
  else if(labels.get(number)&&dist(labels.get(number),p)>.1)labels.set(number,null);
 }
 margin.sort((x,y)=>y.size-x.size);
 const code=margin.find(t=>/^(?:[A-Z]{1,3}[-.]?\d{1,3}(?:\.\d+)?|\d{1,2}\.\d{1,2})[A-Z]?$/i.test(t.s))?.s;
 const kind=margin.map(t=>discipline(t.s)).find(Boolean);
 return {code,kind,groups:[...groups.values()].filter(g=>g.size>=6)
   .map(g=>new Map([...g].filter(([,p])=>p))).filter(g=>g.size>=6)};
}
function catalog(doc,n){
 let cache=catalogs.get(doc);
 if(!cache){cache=new Map();catalogs.set(doc,cache);}
 if(!cache.has(n))cache.set(n,readPage(doc,n).catch(e=>{cache.delete(n);throw e;}));
 return cache.get(n);
}
function referenceGroups(sheet,groups){
 // Where numbered lots have been traced, require the actual labels inside
 // those parcels. Also works for a full-page check before tracing lots.
 const lots=new Map();
 for(const l of sheet.lots||[]){
  const n=lotNumber(l.name??l.number);
  if(n&&l.points?.length>=3)lots.set(n,lots.has(n)?null:l.points);
 }
 if(!lots.size)return groups;
 const valid=groups.map(g=>new Map([...g].filter(([n,p])=>lots.get(n)&&within(p,lots.get(n)))));
 if(lots.size>=6)return valid.filter(g=>g.size>=6);
 return groups.filter((g,i)=>valid[i].size);
}
// Least squares rotation, uniform scale and translation. A reflection or
// shear cannot fit widely spaced non-collinear controls with this model.
function fit(pairs){
 let x=0,y=0,u=0,v=0;
 for(const {p,q} of pairs){x+=p[0];y+=p[1];u+=q[0];v+=q[1];}
 const n=pairs.length;
 x/=n;y/=n;u/=n;v/=n;
 let dot=0,cross=0,norm=0;
 for(const {p,q} of pairs){
  const i=p[0]-x,j=p[1]-y,k=q[0]-u,l=q[1]-v;
  dot+=i*k+j*l;cross+=i*l-j*k;norm+=i*i+j*j;
 }
 const a=dot/norm,b=cross/norm,ratio=Math.hypot(a,b);
 if(!(ratio>=.1&&ratio<=10))return null;
 const tx=u-a*x+b*y,ty=v-b*x-a*y;
 const toLot=([i,j])=>[a*i-b*j+tx,b*i+a*j+ty];
 return {matrix:[a,b,-b,a,tx,ty],ratio,toLot};
}
function registerGroup(base,labels,scale){
 const pairs=[];
 for(const [n,p] of labels)if(base.has(n))pairs.push({n,p,q:base.get(n)});
 if(pairs.length<6)return null;
 const tolerance=Math.min(.45,.28/scale),minimum=Math.max(6,Math.ceil(.80*pairs.length));
 const controls=m=>m?pairs.filter(t=>dist(m.toLot(t.p),t.q)<=tolerance):[];
 let keep=controls(fit(pairs));
 // Prevent a misplaced label from moving the whole drawing. Deterministic
 // sampling bounds work for very large plats and avoids order-dependent RNG.
 if(keep.length!==pairs.length){
  const stride=Math.max(1,Math.ceil(pairs.length/24));
  for(let i=0;i<pairs.length;i+=stride)for(let j=i+stride;j<pairs.length;j+=stride){
   const good=controls(fit([pairs[i],pairs[j]]));
   if(good.length>keep.length)keep=good;
  }
 }
 if(keep.length<minimum)return null;
 keep=controls(fit(keep));
 if(keep.length<minimum)return null;
 const m=fit(keep);
 if(!m)return null;
 const origin=keep[0].q,far=keep.reduce((p,t)=>dist(origin,t.q)>dist(origin,p)?t.q:p,origin);
 const dx=far[0]-origin[0],dy=far[1]-origin[1],span=Math.hypot(dx,dy);
 let width=0,maxError=0;
 for(const {q,p} of keep){
  width=Math.max(width,Math.abs(dx*(q[1]-origin[1])-dy*(q[0]-origin[0]))/span);
  maxError=Math.max(maxError,dist(m.toLot(p),q));
 }
 if(!(span*scale>=60&&width*scale>=12&&maxError<=tolerance))return null;
 return {...m,ids:new Set(keep.map(t=>t.n)),count:keep.length,maxError,errorFt:maxError*scale,
  scale:scale*m.ratio,confident:true};
}
function align(base,other,scale){
 const found=[];
 for(const reference of base)for(const labels of other){
  const match=registerGroup(reference,labels,scale);
  if(match)found.push(match);
 }
 found.sort((a,b)=>b.count-a.count||a.maxError-b.maxError);
 const best=found[0];
 if(!best)return null;
 // Two equally convincing maps on a sheet cannot share one registration.
 for(const rival of found.slice(1))if(rival.count>=.8*best.count&&
   other.some(g=>[...g.values()].some(p=>dist(rival.toLot(p),best.toLot(p))*scale>.5)))return null;
 return best;
}

// Optional project sheet index avoids rescanning unrelated pages. No PDF
// references or transforms are shared across source documents.
async function registerCivil(doc,sheet,sheets=[]){
 if(!doc||!Number.isInteger(sheet?.page)||!Number.isFinite(sheet.scale)||sheet.scale<=0||
    sheet.page<1||sheet.page>doc.numPages)return [];
 const base=referenceGroups(sheet,(await catalog(doc,sheet.page)).groups);
 if(!base.length)return [];
 const local=new Map(sheets.filter(s=>s.source===sheet.source).map(s=>[s.page,s]));
 const results=[];
 for(let page=1;page<=doc.numPages;page++){
  if(page===sheet.page)continue;
  const row=local.get(page),info=row?.pdfIntake;
  if(info?.key&&sheet.pdfIntake?.key&&info.key!==sheet.pdfIntake.key)continue;
  const hint=['road','drainage'].includes(info?.kind)?info.kind:discipline(info?.drawing)||discipline(row?.title);
  if(!hint&&info?.indexed&&(info.labelCount<6||['cover','grading','utility','lighting','landscape','erosion','flood','overall','plat'].includes(info.kind)))continue;
  try{
   const meta=await catalog(doc,page),kind=meta.kind||hint;
   if(!kind)continue;
   const result=align(base,meta.groups,sheet.scale);
   if(result)results.push({...result,page,kind,code:info?.code||meta.code||'Page '+page});
  }catch{/* One unreadable reference must not prevent checking the rest. */}
 }
 return results.sort((a,b)=>Number(b.kind==='road')-Number(a.kind==='road')||b.count-a.count||a.maxError-b.maxError);
}

return {registerCivil: registerCivil};
})();

// takeoff-civil-paths.mjs
const __acf63_9 = (() => {
const sheetText = __acf63_10;

const multiply=(a,b)=>[
 a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],
 a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]
];
const point=(m,x,y)=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];
const midpoint=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
function curve(a,b,c,d,add,depth=0){
 if(depth>=10||Math.max(lineDistance(b,a,d),lineDistance(c,a,d))<=.035){add(a,d);return;}
 const ab=midpoint(a,b),bc=midpoint(b,c),cd=midpoint(c,d),abc=midpoint(ab,bc),bcd=midpoint(bc,cd),m=midpoint(abc,bcd);
 curve(a,ab,abc,m,add,depth+1);curve(m,bcd,cd,d,add,depth+1);
}

// DrawOPS in the bundled PDF.js 5.6 vector stream are move, line, cubic, quadratic and close.
function pathSegments(data,matrix,add){
 let a,start;
 for(let i=0;i<data.length;){
  const kind=data[i++];if(kind===4){if(a&&start)add(a,start);a=start;continue;}
  if(kind<0||kind>3)return;
  const p=point(matrix,data[i++],data[i++]);
  if(kind===0){if(a)add(null,null);start=p;a=p;continue;}
  if(!a)return;
  if(kind===1){add(a,p);a=p;continue;}
  const q=point(matrix,data[i++],data[i++]);
  if(kind===2){const r=point(matrix,data[i++],data[i++]);curve(a,p,q,r,add);a=r;}
  else{curve(a,[(a[0]+2*p[0])/3,(a[1]+2*p[1])/3],[(q[0]+2*p[0])/3,(q[1]+2*p[1])/3],q,add);a=q;}
 }
}
function lineDistance(p,a,b){
 const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.min(1,Math.max(0,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));
 return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy);
}
async function civilPaths(page,lib,scale){
 const view=page.getViewport({scale:1}),op=lib.OPS,paths=[],words=[],stack=[];
 const text=await sheetText(page);
 for(const word of text)if(word.str?.trim()){
   const t=multiply(view.transform,word.transform); words.push({text:word.str.trim(),x:t[4],y:t[5]});
 }
 const list=await page.getOperatorList({annotationMode:lib.AnnotationMode.DISABLE});
 let state={matrix:view.transform,width:1,color:'#000000',bg:'#000000',dashed:false,alpha:1};
 for(let i=0;i<list.fnArray.length;i++){
  if(i&&i%30000===0)await new Promise(r=>setTimeout(r,0));
  if(paths.length>250000)throw Error('Civil sheet too complex');
  const f=list.fnArray[i],a=list.argsArray[i];
  switch(f){
   case op.save:stack.push({...state});break;
   case op.restore:case op.paintFormXObjectEnd:state=stack.pop()||state;break;
   case op.paintFormXObjectBegin:stack.push({...state});if(a[0])state.matrix=multiply(state.matrix,a[0]);break;
   case op.transform:state.matrix=multiply(state.matrix,a);break;
   case op.setLineWidth:state.width=a[0];break;
   case op.setStrokeRGBColor:state.color=a[0];break;
   case op.setFillRGBColor:state.bg=a[0];break;
   case op.setDash:state.dashed=!!a[0].length;break;
   case op.setGState:for(const [key,val] of a[0]){
    if(key==='LW')state.width=val;
    if(key==='D')state.dashed=!!val[0].length;
    if(key==='CA')state.alpha=val;
   }break;
   case op.constructPath:{
    const kind=a[0],fill=[op.fill,op.eoFill,op.fillStroke,op.eoFillStroke,op.closeFillStroke,op.closeEOFillStroke].includes(kind);
    const stroke=[op.stroke,op.closeStroke,op.fillStroke,op.eoFillStroke,op.closeFillStroke,op.closeEOFillStroke].includes(kind);
    if(!stroke&&!fill||!fill&&state.alpha<.5)break;
    const m=state.matrix,width=state.width*Math.sqrt(Math.abs(m[0]*m[3]-m[1]*m[2]));
    const color=stroke?state.color:state.bg;
    let pts=[];
    const flush=()=>{if(pts.length>1)paths.push({pts,width,color,fill,stroke,dashed:state.dashed,group:i});pts=[];};
    const data=a[1]?.[0];if(!data?.length)break;
    pathSegments(data,m,(u,v)=>{if(!u){flush();return;}if(!pts.length)pts.push(u);if(u[0]!==v[0]||u[1]!==v[1])pts.push(v)});
    flush();break;
   }
  }
 }
 return {paths,words,width:view.width,height:view.height,scale};
}

return {civilPaths: civilPaths};
})();

// takeoff-civil-curbs.mjs
const __acf63_11 = (() => {

// Geometry in viewport points, calibration in feet per point. Detect both
// sides of an actual gutter band and require a second band across the road.
const dist=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
function trace(pts,style){
 let length=0;
 for(let i=1;i<pts.length;i++)length+=dist(pts[i-1],pts[i]);
 const a=pts[0],b=pts.at(-1),chord=dist(a,b)||1;
 return {a,b,pts,length,style,dx:(b[0]-a[0])/chord,dy:(b[1]-a[1])/chord};
}
function normal(r,p){return (p[1]-r.a[1])*r.dx-(p[0]-r.a[0])*r.dy}
function along(r,p){return (p[0]-r.a[0])*r.dx+(p[1]-r.a[1])*r.dy}
function closest(r,p){
 let best=Infinity,offset=0;
 for(let i=1;i<r.pts.length;i++){
  const a=r.pts[i-1],b=r.pts[i],x=b[0]-a[0],y=b[1]-a[1],l=Math.hypot(x,y);
  if(!l)continue;
  const dx=p[0]-a[0],dy=p[1]-a[1],t=Math.min(l,Math.max(0,(dx*x+dy*y)/l)),d=Math.hypot(dx-t*x/l,dy-t*y/l);
  if(d<best){best=d;offset=(dy*x-dx*y)/l}
 }
 return {best,offset};
}
function samples(r){
 const out=[];let s=0;
 for(let i=1;i<r.pts.length;i++){
  const a=r.pts[i-1],b=r.pts[i],l=dist(a,b);
  if(!l)continue;
  while(out.length<9){
   const t=((out.length+.5)*r.length/9-s)/l;
   if(t>1)break;
   out.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);
  }
  s+=l;
 }
 return out;
}
// Reassemble a dashed stroke only when at least three collinear dashes
// establish a repeated pitch. Never span a wider break at an intersection.
function runs(paths,scale){
 const out=[],lines=[];
 for(const p of paths){
  if(!p.stroke||p.fill||p.pts.length<2||p.pts.length>2048)continue;
  const pts=p.pts;
  if(dist(pts[0],pts.at(-1))*scale<14)continue;
  const r=trace(pts,p.color+'/'+Math.round(p.width*100));
  if(pts.length>2&&pts.every(q=>Math.abs(normal(r,q))*scale<.06))r.pts=[r.a,r.b];
  if(r.pts.length===2){
   if(r.length*scale>=31)out.push(r);
   if(r.length*scale<=50)lines.push(r);
  }else{
   if(r.length*scale>=18)out.push(r);
   // Plotters can join the last dash to a circular return.
   for(const i of [1,pts.length-1]){
    const s=trace([pts[i-1],pts[i]],r.style);
    if(s.length*scale>=14&&s.length*scale<=48)lines.push(s);
   }
  }
 }
 const byStyle=new Map();
 for(const r of lines){
   if(!byStyle.has(r.style))byStyle.set(r.style,[]);
   byStyle.get(r.style).push(r);
 }
 for(const group of byStyle.values()){
  if(group.length>5000)continue;
  for(const a of group){
   if(a.used)continue;
   const dashes=[];
   for(const b of group){
    if(b.used||Math.abs(normal(a,b.a))*scale>.14||Math.abs(normal(a,b.b))*scale>.14)continue;
    const x=along(a,b.a),y=along(a,b.b);
    dashes.push({b,lo:Math.min(x,y),hi:Math.max(x,y),start:x<y?b.a:b.b,end:x<y?b.b:b.a});
   }
   if(dashes.length<3)continue;
   dashes.sort((p,q)=>p.lo-q.lo);
   let i=dashes.findIndex(d=>d.b===a),j=i;
   const gap=k=>(dashes[k].lo-dashes[k-1].hi)*scale;
   while(i>0&&gap(i)>=-.1&&gap(i)<=15)i--;
   while(j+1<dashes.length&&gap(j+1)>=-.1&&gap(j+1)<=15)j++;
   if(j-i<2)continue;
   const gaps=dashes.slice(i+1,j+1).map((_,k)=>gap(i+k+1)).sort((x,y)=>x-y),pitch=gaps[Math.floor(gaps.length/2)];
   if(gaps.some(g=>Math.abs(g-pitch)>.6&&g>.2))continue;
   for(let k=i;k<=j;k++)dashes[k].b.used=true;
   out.push({...trace([dashes[i].start,dashes[j].end],a.style),pitch});
  }
 }
 return out;
}
function bands(runs,scale){
 const bands=[];
 for(const a of runs){
  const test=samples(a),middle=[],outer=[];
  if(test.length<9)continue;
  for(const b of runs){
   if(a===b||Math.abs(a.dx*b.dy-a.dy*b.dx)>.08)continue;
   if(Math.abs(b.length-a.length)*scale>Math.max(12,.18*a.length*scale))continue;
   const m=closest(a,b.sample||(b.sample=samples(b)[4]));
   if(m.best*scale>3.8||m.best*scale<.7)continue;
   const sign=a.dx*b.dx+a.dy*b.dy<0?-1:1;
   const ds=test.map(p=>closest(b,p).offset*scale*sign);
   const d=ds[4];
   if(ds.some(t=>Math.abs(t-d)>.23)||dist(a.a,b.a)*scale>14&&dist(a.a,b.b)*scale>14)continue;
   if(Math.abs(d)>=.8&&Math.abs(d)<2.1)middle.push(d);
   if(Math.abs(d)>=2.2&&Math.abs(d)<=3.6)outer.push({b,d});
  }
  for(const {b,d} of outer){
   if(!middle.some(m=>m/d>.31&&m/d<.69))continue;
   const toward=Math.sign(closest(a,samples(b)[4]).offset);
   bands.push({a,b,toward,test});
  }
 }
 return bands;
}
function across(m,n,scale){
 if(m.a===n.a||Math.min(m.a.length,n.a.length)*scale<31)return false;
 const widths=[];
 for(const p of m.test){
  const q=closest(n.a,p),r=closest(n.b,p);
  if(q.offset*n.toward<0||q.best*scale<20||q.best*scale>56||(q.best-Math.abs(q.offset))*scale>.25||(q.best-r.best)*scale<1.8)continue;
  widths.push(q.best*scale);
 }
 return widths.length>=(m.a.length>1.75*n.a.length?3:6)&&Math.max(...widths)-Math.min(...widths)<.6;
}
// Match crossed hatch strokes inside a rectangular driveway symbol whose
// long edge coincides with the back of the curb.
function hatches(paths,matched,scale){
 if(!matched.length)return [];
 const result=[],short=[];
 for(const p of paths){
  if(!p.stroke||p.fill||p.pts.length>10)continue;
  const add=(a,b)=>{
   const d=dist(a,b)*scale;
   if(d>1&&d<22)short.push({pts:[a,b],d});
  };
  for(let i=1;i<p.pts.length;i++)add(p.pts[i-1],p.pts[i]);
  if(p.pts.length>2&&dist(p.pts[0],p.pts.at(-1))*scale>9){
   const r=trace(p.pts);
   if(p.pts.every(q=>Math.abs(normal(r,q))*scale<.25))add(r.a,r.b);
  }
 }
 for(const {pts,d} of short){
  if(d<9)continue;
  const [a,b]=pts;
  const m=matched.find(({a:r})=>closest(r,a).best*scale<.22&&closest(r,b).best*scale<.22)||matched.find(({a:r})=>closest(r,a).best*scale<.22);
  if(!m)continue;
  // A symbol can straddle the join between two curb segments.
  if(closest(m.a,b).best*scale>=.22&&!matched.some(({a:r})=>
    (dist(r.a,m.a.a)<1e-5||dist(r.a,m.a.b)<1e-5||dist(r.b,m.a.a)<1e-5||dist(r.b,m.a.b)<1e-5)&&closest(r,b).best*scale<.22))continue;
  const line=trace(pts);
  const sign=(line.dx*m.a.dx+line.dy*m.a.dy>0?-1:1)*m.toward;
  const depth=p=>normal(line,p)*sign*scale;
  const side=short.find(s=>s.d>=4&&s.d<=12&&s.pts.every(p=>Math.abs(along(line,p))*scale<.52)&&s.pts.some(p=>dist(a,p)*scale<.2)&&s.pts.some(p=>depth(p)>3.9));
  if(!side)continue;
  const h=side.d;
  let back=false;
  const directions=[];
  for(const s of short){
   const [p,q]=s.pts,x=along(line,p)*scale,y=along(line,q)*scale;
   if(Math.min(x,y)<-.55||Math.max(x,y)>d+.55)continue;
   const u=depth(p),v=depth(q);
   if(Math.min(u,v)<-.3||Math.max(u,v)>h+.3)continue;
   if(Math.abs(x-y)>d-.6&&Math.min(u,v)>h-.35)back=true;
   // The hatch can stay aligned to the paper as the street bends.
   // Count two nearly perpendicular families in the symbol interior.
   const midX=(x+y)/2,midY=(u+v)/2;
   if(midX<.25||midX>d-.25||midY<.25||midY>h-.25||s.d<1.6)continue;
   const dx=(x-y)/s.d,dy=(u-v)/s.d;
   const family=directions.find(f=>Math.abs(f.dx*dx+f.dy*dy)>.993);
   if(family)family.count++;
   else directions.push({dx,dy,count:1});
  }
  if(back&&directions.some(f=>f.count>=2&&directions.some(g=>g.count>=2&&Math.abs(g.dx*f.dx+g.dy*f.dy)<.25))){
   const shift=p=>[p[0]-line.dy*sign*h/scale,p[1]+line.dx*sign*h/scale];
   result.push([a,b,shift(b),shift(a)]);
  }
 }
 return result;
}
// Enclosed intersection details can repeat at a different origin or scale.
// Exclude bands wholly inside a small drafting frame.
function insets(paths,width,height){
 const frames=[];
 if(!(width>0&&height>0))return frames;
 for(const p of paths){
  const q=p.pts;
  if(!p.stroke||p.fill||q.length!==5||dist(q[0],q[4])>.1)continue;
  if(!q.slice(1).every(([x,y],i)=>Math.abs(x-q[i][0])<.1||Math.abs(y-q[i][1])<.1))continue;
  const l=Math.min(q[0][0],q[2][0]),t=Math.min(q[0][1],q[2][1]);
  const r=Math.max(q[0][0],q[2][0]),b=Math.max(q[0][1],q[2][1]);
  if((r-l)*(b-t)<width*height*.09&&r-l>width*.05&&b-t>height*.05)
   frames.push(([x,y])=>x>=l-.2&&x<=r+.2&&y>=t-.2&&y<=b+.2);
 }
 return frames;
}
function readCurbs({paths,scale,width,height}={}){
 if(!Array.isArray(paths)||!(scale>0)||!Number.isFinite(scale))return {curbs:[],streetEdges:[],driveways:[]};
 const frames=insets(paths,width,height);
 const all=bands(runs(paths,scale),scale).filter(m=>!frames.some(f=>m.a.pts.every(f)&&m.b.pts.every(f)));
 const verified=all.filter(m=>all.some(n=>across(m,n,scale)&&across(n,m,scale)));
 // Continue only through paired gutter lines. Either the two lines
 // meet at a joint, or both gaps must equal a measured dash spacing.
 const extend=(old,next)=>{
  for(const prev of [old.pts,[...old.pts].reverse()]){
   const end=prev.at(-1),p=prev.at(-2),len=dist(p,end);
   if(!len)continue;
   for(const pts of [next.pts,[...next.pts].reverse()]){
    // A final dash may be part of both a straight stroke and a curve.
    const k=pts.findIndex(q=>dist(q,end)*scale<.18);
    if(k===pts.length-1)continue;
    const i=Math.max(0,k),q=pts[i],r=pts[i+1],l=dist(q,r);
    if(!l||((end[0]-p[0])*(r[0]-q[0])+(end[1]-p[1])*(r[1]-q[1]))/(len*l)<.97)continue;
    const gap=dist(end,q);
    if(k<0){
     if(!old.pitch||Math.abs(gap*scale-old.pitch)>.25||next.style!==old.style)continue;
     if(((end[0]-p[0])*(q[0]-end[0])+(end[1]-p[1])*(q[1]-end[1]))/(len*gap)<.995)continue;
    }
    return {...trace([end,...pts.slice(k+1)],next.style),gap:k<0,pitch:k>=0?next.pitch||old.pitch:0};
   }
  }
 };
 const seen=new Set(verified);
 for(const old of verified){
  for(const m of all){
   if(seen.has(m)||m.a.pts.length===2&&!m.a.pitch)continue;
   const a=extend(old.a,m.a);
   if(!a)continue;
   const b=extend(old.b,m.b);
   if(!b||a.gap!==b.gap||dist(a.a,b.a)*scale>3.8)continue;
   seen.add(m);
   verified.push({...m,a,b,toward:Math.sign(closest(a,samples(b)[4]).offset)});
  }
 }
 const welded=key=>{
  const nodes=[];
  function weld(p){
   const q=nodes.find(q=>dist(q,p)*scale<.18);
   if(q)return q;
   nodes.push(p);
   return p;
  }
  return verified.map(m=>m[key].pts.map((p,i,pts)=>i===0||i===pts.length-1?weld(p):p));
 };
 return {curbs:welded('a'),streetEdges:welded('b'),driveways:hatches(paths,verified,scale)};
}

return {readCurbs: readCurbs};
})();

// takeoff-civil-inlets.mjs
const __acf63_12 = (() => {

// Read only observable CAD symbols. A number belongs to the symbol touched
// by its leader, never to a nearby lot, pipe number or schedule row.
const gap = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
const mid = (a,b) => [(a[0]+b[0])/2,(a[1]+b[1])/2];
const near = (a,b,d) => Math.abs(a-b)<=d;
const ink = p => p?.stroke && !p.dashed && p.color==='#000000';

function edgeDistance(p,a,b){
 const x=b[0]-a[0], y=b[1]-a[1];
 const u=Math.max(0,Math.min(1,((p[0]-a[0])*x+(p[1]-a[1])*y)/(x*x+y*y||1)));
 return Math.hypot(p[0]-a[0]-x*u,p[1]-a[1]-y*u);
}

// Common single-stroke engineering numerals. Require stroke topology,
// position, direction and extent. Leave other fonts unread.
function numeral(pts,top,h){
 const y=i=>(pts[i][1]-top)/h, n=pts.length;
 if(!near(Math.min(...pts.map(p=>p[1])),top,.04*h) ||
    !near(Math.max(...pts.map(p=>p[1])),top+h,.04*h))return '';
 if(n===4 && y(2)<.05 && y(3)>.95)return '1';
 if(n===4 && y(0)>.95 && y(1)<.05 && near(y(3),.67,.04))return '4';
 if(n===3 && y(0)>.95 && y(1)<.05 && y(2)<.05)return '7';
 if(n===3 && y(0)<.05 && y(1)>.95 && y(2)>.95)return 'L';
 if(n===14 && near(y(0),.24,.05) && y(12)>.95 && y(13)>.95)return '2';
 if(n===15 && y(0)<.05 && y(1)<.05 && near(y(2),.38,.04))return '3';
 if(n===17 && gap(pts[0],pts[16])<.04*h && y(0)<.05)return '0';
 if(n===17 && y(0)<.05 && y(1)<.05 && near(y(2),.43,.04))return '5';
 if(n===23 && near(y(0),.14,.045))return '6';
 if(n===23 && near(y(0),.33,.05))return '9';
 if(n===29 && y(0)<.05 && gap(pts[0],pts[28])<.04*h)return '8';
 if(n===19 && near(y(0),.48,.045) && near(y(18),.48,.045))return 'B';
 return '';
}

function readTag(paths,i,x,y,h){
 const strokes=[];
 for(let j=i-1;j>=0 && i-j<=9;j--){
  const p=paths[j];
  if(!ink(p)||p.width!==paths[i].width || p.pts.length>30 ||
     p.pts.some(q=>Math.abs(q[0]-x)>h*.68 || Math.abs(q[1]-y)>h*.22))break;
  strokes.unshift(p.pts);
 }
 const unit=h/3, top=y-unit/2;
 let id='',suffix='';
 if(strokes[0]?.length===3 && strokes[1]?.length===2 && strokes[2]?.length===2 &&
    near(strokes[0][0][1],top+unit,.04*unit) &&
    near(strokes[1][0][1],top+.48*unit,.04*unit) &&
    near(strokes[2][0][1],top+unit,.04*unit)){
  id='E';strokes.splice(0,3);
 }
 const apex=strokes[strokes.length-2],bar=strokes[strokes.length-1];
 if(apex?.length===3 && bar?.length===2 &&
    near(apex[0][1],top+unit,.04*unit) && near(apex[1][1],top,.04*unit) &&
    near(apex[2][1],top+unit,.04*unit) && bar.every(p=>near(p[1],top+unit*2/3,.04*unit))){
  suffix='A';strokes.splice(-2);
 }
 for(const p of strokes){
  const c=numeral(p,top,unit);
  if(!c)return '';
  id+=c;
 }
 id+=suffix;
 return /^[EBL]?\d{1,4}[AB]?$/.test(id)?id:'';
}

function stormLeader(paths,i){
 const p=paths[i], [a,b,c,d]=p.pts, h=a[1]-b[1];
 if(h<8||h>45||gap(a,d)>.025*h||!near(c[1],a[1],h*.02) ||
    !near(a[0]-c[0],1.265*h,.04*h)||!near((a[0]+c[0])/2,b[0],.02*h))return null;
 const x=(a[0]+c[0])/2,y=b[1]+h*2/3;
 const line=paths[i+1]?.fill?paths[i+2]:paths[i+1];
 if(!ink(line)||line.width!==p.width||line.pts.length>5)return null;
 const tail=line.pts[line.pts.length-1];
 if(Math.abs(tail[0]-x)>.65*h || Math.abs(tail[1]-y)>.51*h)return null;
 let tip=line.pts[0],arrow=false;
 if(paths[i+1].fill){
  const head=paths[i+1], [u,v,w]=head.pts;
  if(head.color!=='#000000'||head.pts.length!==4 ||
    gap(mid(u,w),tip)>.025*h||!near(gap(v,tip),h/3,.035*h) ||
    !near(gap(u,w),h/9,.02*h))return null;
  tip=v;arrow=true;
 }
 return {id:readTag(paths,i,x,y,h),tip,labelPoint:[x,y],arrow,confidence:'review'};
}

// Recover split CAD blocks whose four or eight straight sides are painted
// in arbitrary order. Stop at a branch instead of following a utility line.
function splitBlock(paths,i,scale){
 const sides=[];
 for(let k=i;k<i+8;k++){
  const p=paths[k];
  if(!ink(p)||p.pts.length!==2||p.width!==paths[i].width)break;
  const len=gap(...p.pts)*scale;
  if(len<.75||len>21)break;
  sides.push(p.pts);
  if(sides.length!==4 && sides.length!==8)continue;
  const pts=[...sides[0]],remaining=sides.slice(1);
  while(remaining.length){
   const q=pts[pts.length-1];
   const idx=remaining.findIndex(([a,b])=>Math.min(gap(a,q),gap(b,q))<.02);
   if(idx<0)break;
   const [a,b]=remaining.splice(idx,1)[0];
   pts.push(gap(a,q)<.02?b:a);
  }
  if(!remaining.length && gap(pts[0],pts[pts.length-1])<.02)return pts;
 }
 return null;
}

function footprint(points,scale){
 const n=points.length-1;
 if(gap(points[0],points[n])>.02)return null;
 const lengths=[];
 for(let j=0;j<n;j++){
  const a=points[j],b=points[j+1],c=points[(j+2)%n];
  const l=gap(a,b),r=gap(b,c);
  if(l*scale<.7 || Math.abs((b[0]-a[0])*(c[0]-b[0])+(b[1]-a[1])*(c[1]-b[1]))>.12*l*r)return null;
  lengths.push(l*scale);
 }
 const span=Math.max(...lengths);
 if(n===4){
  if(span<3.55||span>5.95||Math.min(...lengths)<span*.89)return null;
  return {kind:'square',points,center:mid(points[0],points[2])};
 }
 if(span<6.8||span>21)return null;
 // Orient the longest edge along the curb. Check the projecting box and
 // the shallower wing(s) independently, in feet, in either handedness.
 const i=lengths.indexOf(span),pt=k=>points[(i+k)%n];
 const a=pt(0),b=pt(1),dx=b[0]-a[0],dy=b[1]-a[1];
 const side=q=>Math.abs((q[0]-a[0])*dy-(q[1]-a[1])*dx)*scale/gap(a,b);
 const depths=[side(pt(2)),side(pt(n-1))].sort((a,b)=>a-b);
 const length=k=>lengths[(i+k)%n];
 if(!near(depths[0],3,.2))return null;
 let center;
 if(n===6){
  if(!near(depths[1],4,.2)||!near(length(3),1,.17))return null;
  const right=side(pt(2))>side(pt(5));
  if(!near(length(right?2:4),3.83,.21))return null;
  center=mid(right?b:a,right?pt(3):pt(4));
 }else{
  if(!near(depths[1],3,.2)||!near(length(3),length(5),.18) ||
     !near(length(2),length(6),.20)||
     !(near(length(3),1,.18)&&near(length(4),3.83,.22) ||
       near(length(3),2.83,.2)&&near(length(4),5.33,.23)))return null;
  center=mid(mid(a,b),mid(pt(4),pt(5)));
 }
 return {kind:'curb',points,center};
}

// A pipe callout points between a matched pair of parallel strokes. Require
// both ends to join different known storm structures and the tip to fall on
// the open run, away from either box. Partial runs stay in review.
function markPipeLeaders(paths,inlets,unassigned,scale){
 const targets=unassigned.filter(t=>!t.kind && t.arrow && t.id);
 const nodes=inlets.concat(unassigned.filter(t=>t.kind==='round'));
 if(nodes.length<2 || !targets.length)return;
 for(let i=1;i<paths.length;i++){
  const p=paths[i-1],q=paths[i];
  if(p.pts.length!==2||q.pts.length!==2||!ink(p)||!ink(q)||p.width!==q.width||p.width<.15)continue;
  const [a,b]=p.pts,[c,d]=q.pts;
  if(Math.abs(a[0]-c[0])*scale>5 || Math.abs(a[1]-c[1])*scale>5 ||
     gap(a,b)*scale<7.8)continue;
  const width=gap(a,c)*scale;
  if(width<.9||width>5||Math.abs(width-gap(b,d)*scale)>.18)continue;
  const start=mid(a,c),end=mid(b,d),len=gap(start,end);
  if(len*scale<8 || Math.abs(gap(a,b)-gap(c,d))*scale>.18)continue;
  const ux=(end[0]-start[0])/len,uy=(end[1]-start[1])/len;
  const along=v=>((v[0]-start[0])*ux+(v[1]-start[1])*uy)*scale;
  const offset=v=>Math.abs((v[0]-start[0])*uy-(v[1]-start[1])*ux)*scale;
  if(Math.abs(along(a))>.11||Math.abs(along(b)-len*scale)>.11)continue;
  const first=nodes.find(s=>gap(start,s.center)*scale<3.2 && along(s.center)<0 && offset(s.center)<.35);
  if(!first)continue;
  const last=nodes.find(s=>gap(end,s.center)*scale<3.2 && along(s.center)>len*scale && offset(s.center)<.35);
  if(!first||!last||first===last)continue;
  for(const t of targets){
   const at=along(t.tip);
   if(at<4 || at>len*scale-4 || offset(t.tip)>.12)continue;
   if(nodes.some(s=>gap(t.tip,s.center)*scale<4))continue;
   t.kind='pipe';
   t.points=[start,end];
  }
 }
}

function readInlets({paths=[],scale}={}){
 const symbols=[],leaders=[],inlets=[],rings=[];
 if(!(scale>0&&Number.isFinite(scale)))return {inlets,labelled:0,unlabelled:0,unassigned:[]};
 for(let i=0;i<paths.length;i++){
  const p=paths[i];
  if(!ink(p))continue;
  if(p.pts.length===4){
   const tag=stormLeader(paths,i);
   if(tag)leaders.push(tag);
   continue;
  }
  if(p.width<.4||p.width>1.5)continue;
  let pts=p.pts;
  // Two semicircles can mark an inlet or a manhole. Preserve their
  // geometry for checking a leader without inferring a structure type.
  if(pts.length>=9 && pts.length<=33){
   const next=paths[i+1],a=pts[0],b=pts[pts.length-1],center=mid(a,b),r=gap(a,b)/2;
   if(near(r*scale,2.5,.3) && ink(next) && next.pts.length===pts.length &&
      gap(b,next.pts[0])<.02 && gap(a,next.pts[pts.length-1])<.02 &&
      pts.every(q=>near(gap(q,center),r,.04*r)) &&
      next.pts.every(q=>near(gap(q,center),r,.04*r))){
    rings.push({points:pts.concat(next.pts.slice(1)),center});
   }
   if(pts.length>9)continue;
  }
  if(pts.length===2)pts=splitBlock(paths,i,scale);
  if(!pts||![5,7,9].includes(pts.length))continue;
  const symbol=footprint(pts,scale);
  if(!symbol)continue;
  const inside=paths[i+1];
  if(symbol.kind==='square' && ink(inside)&&inside.pts.length===5 &&
      gap(mid(inside.pts[0],inside.pts[2]),symbol.center)*scale<.18 &&
      gap(inside.pts[0],inside.pts[1])<.8*gap(pts[0],pts[1]))symbol.kind='area';
  if(!symbols.some(s=>gap(s.center,symbol.center)*scale<.4))symbols.push(symbol);
 }
 const used=new Set(),ambiguous=new Set(),matched=new Map();
 for(const s of symbols){
  const matches=leaders.filter(t=>gap(t.tip,s.center)*scale<6 &&
    s.points.some((a,i)=>i>0 && edgeDistance(t.tip,a,s.points[i-1])*scale<.93));
  // A generic square alone could be a different utility.
  if(s.kind!=='curb'&&!matches.length)continue;
  const label=matches.length===1?matches[0]:null;
  if(label){
   if(used.has(label))ambiguous.add(label);
   used.add(label);
  }
  matched.set(s,label);
 }
 for(const [s,match] of matched){
  const label=ambiguous.has(match)?null:match;
  const id=label?.id||'';
  const confidence=id && label.arrow && s.kind!=='square'?'high':'review';
  inlets.push({...s,id,confidence,labelPoint:label?.labelPoint||null,tip:label?.tip||null});
 }
 const labelled=inlets.filter(s=>s.id).length;
 const unassigned=leaders.filter(t=>!used.has(t)||ambiguous.has(t));
 for(const t of unassigned){
  const ring=rings.find(r=>near(gap(t.tip,r.center)*scale,2.5,.65));
  if(ring)Object.assign(t,ring,{kind:'round'});
 }
 markPipeLeaders(paths,inlets,unassigned,scale);
 return {inlets,labelled,unlabelled:inlets.length-labelled,unassigned};
}

return {readInlets: readInlets};
})();

// takeoff-inlet-map.mjs
const __acf63_6 = (() => {
const registerCivil = __acf63_7.registerCivil;
const civilPaths = __acf63_9.civilPaths;
const readCurbs = __acf63_11.readCurbs;
const readInlets = __acf63_12.readInlets;
// Read each of the user's road drawings locally. Only a matched lot label,
// the adjacent curb and recognizable inlet symbology qualify a road sheet.





const gap=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const valid=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
const label=lot=>Number(String(lot.name||'').trim().match(/^(?:lot\s*#?\s*)?(\d+)$/i)?.[1]);
function segmentGap(p,a,b){
 const dx=b[0]-a[0],dy=b[1]-a[1];
 const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));
 return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy);
}
function along(p,paths,tolerance){
 return paths.some(path=>path.some((b,i)=>i&&segmentGap(p,path[i-1],b)<=tolerance));
}
function append(target,ref,data,scale){
 const map=ref.toLot,roads=readCurbs(data),features=readInlets(data);
 const move=poly=>poly.map(map);
 const curbs=roads.curbs.map(move),streetEdges=roads.streetEdges.map(move);
 const driveways=roads.driveways.map(move);
 const review=[];
 let markers=0;
 for(const f of features.inlets){
  if(!valid(f.center)||!(f.points?.length>=3&&f.points.every(valid)))continue;
  const point=map(f.center),poly=move(f.points);
  const onRoad=along(point,curbs,5/scale);
  // Area drains in back yards do not represent curb openings. An
  // unidentified feature near the curb prevents an automatic all-clear.
  if(f.kind!=='curb'&&!onRoad)continue;
  const uncertain=f.kind!=='curb'&&(!f.id||f.confidence!=='high');
  if(uncertain||!f.id||f.confidence!=='high')review.push(point);
  else if(onRoad)markers++;
  const same=target.inlets.find(i=>gap(point,i.point)*scale<1.25);
  if(same){
   if(same.id!==f.id&&f.id){same.uncertain=true;review.push(point);}
   continue;
  }
  const id=f.id||'?'+(target.inlets.length+1);
  if(target.inlets.some(i=>i.id===id)){review.push(point);continue;}
  target.inlets.push({point,poly,id,sheet:ref.code,uncertain,kind:f.kind});
 }
 for(const f of features.unassigned||[]){
  if(f.kind==='pipe'||!valid(f.tip))continue;
  const p=map(f.tip);
  if(along(p,curbs,3.5/scale))review.push(p);
 }
 target.incomplete.push(...review);
 target.curbs.push(...curbs);
 target.streetEdges.push(...streetEdges);
 // A proximity chain must come from the same registered road view as the
 // lot. A duplicate plan label or an unmatched inset is insufficient.
 if(markers&&curbs.length&&streetEdges.length&&ref.errorFt<=.25){
  target.views.push({sheet:ref.code,ids:ref.ids,curbs,streetEdges,driveways});
 }
}
async function readRoadMap(project,sheet,sourceDoc,pdfLib){
 if(!(sheet?.scale>0)||!sheet.lots?.length||!project.sources?.[sheet.source])return null;
 const doc=await sourceDoc(project.sources[sheet.source]);
 const refs=(await registerCivil(doc,sheet,project.sheets)).filter(r=>r.kind==='road'&&r.confident);
 if(!refs.length||refs.length>16)return null;
 const result={curbs:[],streetEdges:[],pavement:[],inlets:[],streets:[],water:[],views:[],incomplete:[],automatic:true};
 for(const ref of refs){
  const page=await doc.getPage(ref.page);
  try{
   const data=await civilPaths(page,pdfLib(),ref.scale);
   append(result,ref,data,sheet.scale);
  }finally{page.cleanup?.();}
  await new Promise(r=>setTimeout(r,0));
 }
 return result.inlets.length?result:null;
}
function roadEvidence(civil,lot,scale,curb,street,drive){
 if(!civil?.automatic||!curb?.length||!street?.length)return null;
 const n=label(lot);
 const view=civil.views.find(v=>v.ids.has(n)&&curb.every(p=>along(p,v.curbs,.2/scale))&&street.every(p=>along(p,v.streetEdges,.2/scale)));
 if(!view)return null;
 // A leader by this driveway with no reliable matching symbol merits a
 // local warning. Never convert missing coverage into an empty frontage.
 if(civil.incomplete.some(p=>along(p,[curb,street,drive],5/scale)))return null;
 const evidence=lineEvidence(lot,view,scale);
 const full=lot.roles.every((role,i)=>role!=='front'||(evidence[i]?.road&&
  !civil.incomplete.some(p=>segmentGap(p,lot.points[i],lot.points[(i+1)%lot.points.length])*scale<=24)));
 return {sheet:view.sheet,full};
}

// Snap no geometry and make no changes to the saved plat. For simple
// preliminary lots, require both the actual driveway hatch and a continuous
// parallel curb before preferring a line over a guessed opposite rear.
function frontageEdges(lot,view,scale){
 const ps=lot.points,n=ps.length;
 const sign=Math.sign(ps.reduce((v,a,i)=>{const b=ps[(i+1)%n];return v+a[0]*b[1]-a[1]*b[0];},0));
 return ps.map((a,i)=>{
  const b=ps[(i+1)%n],length=gap(a,b);
  if(!length||!sign)return {road:false,hatch:false};
  const dx=(b[0]-a[0])/length,dy=(b[1]-a[1])/length;
  const along=p=>((p[0]-a[0])*dx+(p[1]-a[1])*dy)*scale;
  const depth=p=>((p[0]-a[0])*dy-(p[1]-a[1])*dx)*scale*sign;
  const span=length*scale;
  const road=view.curbs.some(path=>{
   const intervals=[];
   for(let k=1;k<path.length;k++){
    const u=path[k-1],v=path[k],x=along(u),y=along(v);
    if(Math.abs(y-x)<1e-5)continue;
    const m=(depth(v)-depth(u))/(y-x);
    if(Math.abs(m)>.3)continue;
    const l=Math.max(0,Math.min(x,y)),r=Math.min(span,Math.max(x,y));
    if(l>=r)continue;
    const d=depth(u)+(l-x)*m,e=d+(r-l)*m;
    if(Math.min(d,e)>=.5&&Math.max(d,e)<=24)intervals.push([l,r]);
   }
   let end=0;
   for(const [l,r] of intervals.sort((x,y)=>x[0]-y[0])){
    if(l>end+.2)break;
    end=Math.max(end,r);
   }
   return end>0&&end>=span-.2;
  });
  const hatch=road&&view.driveways.some(poly=>poly.every(p=>along(p)>=-.25&&along(p)<=span+.25&&depth(p)>0&&depth(p)<24));
  return {road,hatch};
 });
}
const frontageCache=new WeakMap();
function lineEvidence(lot,view,scale){
 let entry=frontageCache.get(lot);
 if(entry?.view!==view||entry.scale!==scale||entry.ps!==lot.points){
  entry={view,scale,ps:lot.points,edges:frontageEdges(lot,view,scale)};
  frontageCache.set(lot,entry);
 }
 return entry.edges;
}
function resolveRoadFront(lot,original,civil,scale){
 if(!civil?.automatic||!original?.needsPlanReview||!original.roles?.every(r=>r==='unset')||
   lot.through||lot.apex!=null||lot.points.length!==4||!['a','b','front','rear'].every(r=>lot.roles.includes(r)))return lot;
 const v=civil.views.find(v=>v.ids.has(label(lot)));
 if(!v)return lot;
 const evidence=lineEvidence(lot,v,scale);
 if(evidence.filter(e=>e.road).length!==1)return lot;
 const i=evidence.findIndex(e=>e.hatch);
 if(i<0||!['front','rear'].includes(lot.roles[i]))return lot;
 if(lot.roles[i]==='rear'&&lot.roles[(i+2)%4]!=='front')return lot;
 const swap={front:'rear',rear:'front',a:'b',b:'a'};
 const roles=lot.roles[i]==='front'?lot.roles:lot.roles.map(r=>swap[r]);
 return {...lot,roles,screeningNote:'',yardEdgesUncertain:false,frontSource:v.sheet};
}

return {readRoadMap: readRoadMap, roadEvidence: roadEvidence, resolveRoadFront: resolveRoadFront};
})();

const openFeasibility = __acf63_2.openFeasibility;
const streetNeighbors = __acf63_3.streetNeighbors;
const fitBucket = __acf63_4.fitBucket;
const acceptable = __acf63_4.acceptable;
const classifyGeometry = __acf63_4.classifyGeometry;
const placementPolicy = __acf63_4.placementPolicy;
const chooseHand = __acf63_4.chooseHand;
const planScenario = __acf63_4.planScenario;
const porchGains = __acf63_4.porchGains;
const porchImproves = __acf63_4.porchImproves;
const readRoadMap = __acf63_6.readRoadMap;
const roadEvidence = __acf63_6.roadEvidence;
const resolveRoadFront = __acf63_6.resolveRoadFront;




import {frontageInlets} from './takeoff-custom-sheet.mjs?v=r65';
import {frontDirection as __acf56_3, inside as __acf56_4} from "./takeoff-setbacks.mjs?v=lotgauge13";
import {scenario as __acf56_5, makeFrame as __acf56_6, exclude as __acf56_7, dist as __acf56_8, chordBearing as __acf56_9, evaluateFit as __acf56_10} from "./takeoff-custom-geometry.mjs?v=r65";
import {frontDirection as __acf56_13, inside as __acf56_14} from "./takeoff-setbacks.mjs?v=lotgauge13";
import {inside as __acf56_20} from "./takeoff-setbacks.mjs?v=lotgauge13";
import {streetBearing as __acf56_22} from "./takeoff-custom-geometry.mjs?v=r65";
import {contours as __acf56_23} from "./takeoff-setbacks.mjs?v=lotgauge13";
import {scenario as __acf56_25, makeFrame as __acf56_26, exclude as __acf56_27, dist as __acf56_28, chordBearing as __acf56_29, streetBearing as __acf56_30, evaluateFit as __acf56_31} from "./takeoff-custom-geometry.mjs?v=r65";
import {inside as __acf56_32} from "./takeoff-setbacks.mjs?v=lotgauge13";
import {evaluateFit as __acf56_33, streetBearing as __acf56_34, scenario as __acf56_35} from "./takeoff-custom-geometry.mjs?v=r65";
import {ready as __acf56_39} from "./takeoff-setbacks.mjs?v=lotgauge13";
import {simplePolygon as __acf56_40} from "./takeoff-model.mjs";
import {searchFit as __acf56_41} from "./takeoff-custom-geometry.mjs?v=r65";
import {attached as __acf56_42, withoutPorch as __acf56_43} from "./takeoff-custom-foundation.mjs?v=r65";
import {evaluateFit as __acf56_46, streetBearing as __acf56_47} from "./takeoff-custom-geometry.mjs?v=r65";
import {drawLot as __acf56_48} from "./takeoff-custom-sheet.mjs?v=r65";
import {pinecrest as __acf56_49, withoutPorch as __acf56_50} from "./takeoff-custom-foundation.mjs?v=r65";
import {contours as __acf56_51} from "./takeoff-setbacks.mjs?v=lotgauge13";
// takeoff-community-access.mjs
const __acf56_12 = (() => {
const frontDirection = __acf56_13;
const inside = __acf56_14;
// Straight, centered, door-width approaches. All output vertices are in the
// registered lot sheet. Computations along the door and out to the road use ft.


const eps=1e-7;
const valid=p=>Array.isArray(p)&&p.length===2&&Number.isFinite(p[0])&&Number.isFinite(p[1]);
const cross=(a,b,p)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
const apart=(a,b,x,y)=>Math.max(a,b)+eps<Math.min(x,y)||Math.max(x,y)+eps<Math.min(a,b);
function touches(a,b,c,d){
 if(apart(a[0],b[0],c[0],d[0])||apart(a[1],b[1],c[1],d[1]))return false;
 const same=(u,v)=>u>eps&&v>eps||u< -eps&&v< -eps;
 return !same(cross(a,b,c),cross(a,b,d))&&!same(cross(c,d,a),cross(c,d,b));
}
function overlaps(drive,feature){
 if(!feature?.length)return false;
 // Include tangencies, collinear contact and complete containment. Some
 // structures span a lot division or turn a corner, so test the full symbol.
 for(let i=0;i<feature.length;i++){
   const a=feature[i],b=feature[(i+1)%feature.length];
   for(let j=0;j<drive.length;j++)if(touches(a,b,drive[j],drive[(j+1)%drive.length]))return true;
 }
 return inside(feature[0],drive)||(feature.length>2&&inside(drive[0],feature));
}
// Only for disjoint shapes. In 2D the closest pair includes a vertex of at
// least one shape. Return the true gap for the review note, in sheet units.
function vertexGap(points,edges){
 let best=Infinity;
 for(const p of points){
   for(let j=0;j<edges.length;j++){
     const a=edges[j],b=edges[(j+1)%edges.length];
     const dx=b[0]-a[0],dy=b[1]-a[1],x=p[0]-a[0],y=p[1]-a[1];
     const t=Math.max(0,Math.min(1,(x*dx+y*dy)/(dx*dx+dy*dy||1)));
     best=Math.min(best,(x-dx*t)**2+(y-dy*t)**2);
   }
 }
 return Math.sqrt(best);
}

// Registered lines are read-only for the life of a sheet. Index their
// segments once so a search can ignore distant streets in the same plan.
// CAD arcs and adjoining tangents can end at slightly different values.
// Weld only actual endpoints within one inch. Leave larger gaps unknown.
const indexes=new WeakMap();
function nearby(lines,scale,closed,world,previous,r,maxDepth){
 if(!Array.isArray(lines)||!lines.length)return [];
 let cache=indexes.get(lines);
 if(!cache||cache.scale!==scale||cache.closed!==closed||cache.n!==lines.length){
   const segments=[],ends=[];
   const add=(a,b)=>{
     if(valid(a)&&valid(b))segments.push({lo:Math.min(a[0],b[0]),hi:Math.max(a[0],b[0]),top:Math.min(a[1],b[1]),bottom:Math.max(a[1],b[1]),edge:[a,b]});
   };
   const weld=p=>{
     if(closed||!valid(p))return p;
     for(const q of ends){
       const dx=p[0]-q[0],dy=p[1]-q[1];
       if((dx*dx+dy*dy)*scale*scale<=1/144)return q;
     }
     ends.push(p);return p;
   };
   for(const line of lines){
     if(!Array.isArray(line)||line.length<2)continue;
     const start=weld(line[0]),end=weld(line.at(-1));
     for(let i=1;i<line.length;i++)add(i===1?start:line[i-1],i===line.length-1?end:line[i]);
     if(closed)add(end,start);
   }
   cache={scale,closed,n:lines.length,segments};indexes.set(lines,cache);
 }
 const depths=previous.map(p=>p[1]),lo=Math.min(...depths),hi=Math.max(...depths)+maxDepth;
 const points=[world([-r,lo]),world([r,lo]),world([r,hi]),world([-r,hi])];
 const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
 const l=Math.min(...xs)-eps,h=Math.max(...xs)+eps,t=Math.min(...ys)-eps,b=Math.max(...ys)+eps;
 const out=[];
 for(const s of cache.segments)if(s.hi>=l&&s.lo<=h&&s.bottom>=t&&s.top<=b)out.push(s.edge);
 return out;
}
function along(line,x){
 for(let i=1;i<line.length;i++){
   const [a,b]=line[i-1],[c,d]=line[i];
   if(x<=c+eps)return b+(x-a)*(d-b)/(c-a);
 }
 return Infinity;
}
// First intercept across the ENTIRE door. Each segment is affine between
// its endpoints. Splitting there checks even a narrow side-line incursion
// between rays. Reject disconnected runs or a turn onto a different curb.
function intercept(lines,local,r,closed,front,previous,maxDepth){
 const parts=[],cuts=[-r,r];
 const limit=previous?Math.max(...previous.map(p=>p[1]))+maxDepth:Infinity;
 for(const line of lines){
   if(!line?.length)continue;
   let last=local(line[0]);
   for(let i=1;i<line.length+(closed?1:0);i++){
     const end=local(line[i%line.length]);
     let [x,y]=last,[u,v]=end;
     last=end;
     if(x>u){[x,u]=[u,x];[y,v]=[v,y];}
     if(x>=r-eps||u<=-r+eps||u-x<=eps||Math.max(v,y)<0||Math.min(v,y)>limit)continue;
     const left=Math.max(-r,x),right=Math.min(r,u);
     parts.push({x,y,s:(v-y)/(u-x),left,right,edge:i-1});
     cuts.push(left,right);
   }
 }
 if(!parts.length)return null;
 cuts.sort((a,b)=>a-b);
 const path=[];
 for(let j=1;j<cuts.length;j++){
   const a=cuts[j-1],b=cuts[j];
   if(b-a<=eps)continue;
   const m=(a+b)/2;
   let pick=null,depth=Infinity;
   for(const s of parts){
     if(m<s.left||m>s.right)continue;
     const d=s.y+(m-s.x)*s.s;
     if(d>=0&&d<depth){pick=s;depth=d;}
   }
   if(!pick||(front&&(!front.has(pick.edge)||depth<=5)))return null;
   const y=pick.y+(a-pick.x)*pick.s,v=pick.y+(b-pick.x)*pick.s;
   if(!path.length)path.push([a,y]);
   else if(Math.abs(path.at(-1)[1]-y)>(front?eps:1/12))return null;
   path.push([b,v]);
 }
 if(path.length<2)return null;
 if(previous){
   // The curb search band is the same 24 ft used by the lot curb reader.
   // Never continue all the way to the far side of a street in a coverage gap.
   for(const [x,y] of previous.concat(path)){
     const d=along(path,x)-along(previous,x);
     if(d< -eps||d>maxDepth+eps)return null;
   }
 }
 return path;
}

function drivewayAccess(civil,lot,scale,model,fit,pose,preview=false){
 const out={drive:null,curb:null,width:null,endGap:null,hits:[],near:[],water:[],blocked:false,status:'none',reason:''};
 const j=model?.parts?.findIndex(p=>p.kind==='garage')??-1;
 if((!fit?.fits&&!(preview&&fit?.inLot))||j<0)return out;
 const unknown=reason=>Object.assign(out,{status:'unknown',reason});
 const width=model.doorWidth;
 if(!Number.isFinite(width)||width<=0||width>model.parts[j].w+eps)return unknown('Check the garage door width.');
 out.width=width;
 const [a,b]=fit.rings?.[j]||[];
 if(!valid(a)||!valid(b)||!Number.isFinite(scale)||scale<=0||!Number.isFinite(pose?.angle)||
    !lot?.points?.length||lot.roles?.length!==lot.points.length)return unknown('Check garage and lot geometry.');
 const angle=pose.angle*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
 const mx=(a[0]+b[0])/2,my=(a[1]+b[1])/2,r=width/2;
 const local=p=>[(c*(p[0]-mx)+s*(p[1]-my))*scale,(c*(p[1]-my)-s*(p[0]-mx))*scale];
 const world=([x,y])=>[mx+(x*c-y*s)/scale,my+(x*s+y*c)/scale];
 const primary=frontDirection(lot).indices;
 const front=intercept([lot.points],local,r,true,new Set(primary));
 if(!front)return unknown('The full drive does not reach the primary frontage. Check access.');
 const ends=[lot.points[primary[0]],lot.points[(primary.at(-1)+1)%lot.points.length]];
 const exit=[world(front[0]),world(front.at(-1))];
 out.endGap=Math.min(...exit.flatMap(p=>ends.map(q=>Math.hypot(q[0]-p[0],q[1]-p[1]))))*scale;
 const curb=intercept(nearby(civil?.curbs,scale,false,world,front,r,24),local,r,false,null,front,24);
 if(curb)out.curb=curb.map(world);
 // Include the actual curb apron when the pavement boundary is registered.
 // If the boundary is unavailable, use only the known back of curb.
 const street=curb&&intercept(nearby(civil?.streetEdges||civil?.pavement,scale,!civil?.streetEdges,world,curb,r,10),local,r,false,null,curb,10);
 out.drive=[world([-r,0]),...(street||curb||front).map(world),world([r,0])];
 out.water=(civil?.water||[]).filter(e=>e.poly?.length>2&&e.poly.every(valid)&&overlaps(out.drive,e.poly));
 const ids=new Set();
 // A close pass merits review because sheet registration can shift an edge.
 // This is a warning band only. An actual touch always blocks the drive.
 const review=.5,band=(review+eps)/scale;
 const xs=out.drive.map(p=>p[0]),ys=out.drive.map(p=>p[1]);
 const left=Math.min(...xs)-band,right=Math.max(...xs)+band,top=Math.min(...ys)-band,bottom=Math.max(...ys)+band;
 let missing=!Array.isArray(civil?.inlets)||!civil.inlets.length;
 for(const inlet of civil?.inlets||[]){
   const feature=inlet.poly?.length>2&&inlet.poly.every(valid)?inlet.poly:
     valid(inlet.a)&&valid(inlet.b)?[inlet.a,inlet.b]:null;
   if(!feature){missing=true;continue;}
   if(feature.every(p=>p[0]<left)||feature.every(p=>p[0]>right)||feature.every(p=>p[1]<top)||feature.every(p=>p[1]>bottom))continue;
   const id=String(inlet.id??'unlabeled');
   if(overlaps(out.drive,feature)){
     if(inlet.uncertain){out.near.push({id,distance:0,unconfirmed:true});missing=true;}
     else ids.add(id);
   }
   else{
     const distance=scale*Math.min(vertexGap(out.drive,feature),vertexGap(feature,out.drive));
     if(distance<=review+eps)out.near.push({id,distance});
   }
 }
 out.hits=[...ids];
 out.near.sort((a,b)=>a.distance-b.distance);
 if(civil?.automatic){
   const coverage=roadEvidence(civil,lot,scale,out.curb,street?.map(world),out.drive);
   out.roadSheet=coverage?.sheet;
   out.fullFrontage=coverage?.full;
   if(!out.roadSheet)missing=true;
 }
 if(out.hits.length){
   out.status='blocked';out.blocked=true;
   out.reason='Driveway hits inlet'+(out.hits.length>1?'s ':' ')+out.hits.join(', ')+'.';
 }else if(out.near.length){
   const {id,distance,unconfirmed}=out.near[0];
   if(unconfirmed)return unknown('The driveway overlaps a possible inlet. Check structure '+id+' on the road plan.');
   return unknown('Check inlet '+id+'. Driveway passes '+(distance<.01?'under 0.01':distance.toFixed(2))+' ft away.');
  }else if(!curb||(civil?.streetEdges?.length||civil?.pavement?.length)&&!street)return unknown('Driveway path to the curb is unverified.');
 else if(missing)return unknown('Verify the driveway at the curb. Inlet check incomplete.');
 else out.status='clear';
 return out;
}

return {drivewayAccess: drivewayAccess};
})();

// takeoff-siting.mjs
const __acf56_11 = (() => {
const drivewayAccess = __acf56_12.drivewayAccess;
// Lot-level restrictions live on the project sheet, outside the automatic
// solver's input. Keep the same key through renaming, sorting and yard edits.

const parcelKey=lot=>JSON.stringify(lot.points);
function slabLot(sheet,lot){
 return !!sheet?.communityNoSlab?.includes(parcelKey(lot));
}
function setSlabLot(sheet,lot,on){
 const key=parcelKey(lot),keys=new Set(sheet.communityNoSlab||[]);
 if(on)keys.add(key);else keys.delete(key);
 if(keys.size)sheet.communityNoSlab=[...keys];else delete sheet.communityNoSlab;
}
function foundationFor(project,key,model,foundation){
 const type=project.communityFoundations?.[key]||model?.foundationType||foundation;
 if(['Slab','Basement','Crawl','Unspecified'].includes(type))return type;
 const garage=model?.parts.find(t=>t.kind==='garage');
 // Older plans carry a registered drawing position, without a type.
 if(model?.sourceOutline&&Math.abs(model.sourceOutline.left-1285.59)<.02&&Math.abs(garage?.d-19-2/3)<.00001)return 'Basement';
 if(model?.reviewedOutline&&Math.abs(model.reviewedOutline.left-275.73)<.02&&garage?.d===22.0625)return 'Slab';
 return 'Unspecified';
}
function accessFor(civil,lot,scale,model,fit,pose,preview=false){
 if((!fit?.fits&&!(preview&&fit?.inLot))||!model.parts.some(p=>p.kind==='garage'))return null;
 try{
   const access=drivewayAccess(civil,lot,scale,model,fit,pose,preview);
   access.frontage=frontageInlets(civil,lot,scale);
   if(civil?.automatic)access.uncertainFront=civil.inlets.some(f=>f.uncertain&&access.frontage.includes(f.id));
   return access;
 }
 catch{return {status:'unknown',hits:[],water:[],drive:null,blocked:false,reason:'Check the driveway and inlet locations on the plan.'};}
}
function waterNote(access){
 if(!access?.water?.length)return '';
 return 'Driveway crosses '+access.water.map(w=>(w.id||'waterline easement')+(w.sheet?' ('+w.sheet+')':'')).join(' and ')+'.';
}
function inletNote(access){
 if(!access?.blocked)return '';
 return 'Driveway hits inlet'+(access.hits.length===1?' ':'s ')+access.hits.map(n=>'#'+n).join(', ')+'.';
}
function accessNote(access){
 if(!access)return '';
 const ids=access.frontage||[];
 const source=access.roadSheet?' · Sheet '+access.roadSheet:'';
 if(access.blocked)return inletNote(access);
 if(access.status==='clear'){
  if(access.uncertainFront)return 'Driveway clears the mapped location. Confirm the inlet symbol on the plan'+source;
  if(ids.length)return 'Driveway clears '+(ids.length>1?'inlets ':'inlet ')+ids.map(id=>'#'+id).join(', ')+source;
  return (access.fullFrontage?'No inlet shown in front of this lot':access.roadSheet?'No inlet shown at this driveway':'Projected drive clears mapped inlets')+source;
 }
 const listed=ids.length&&!access.near?.length?'Inlet'+(ids.length>1?'s ':' ')+ids.map(id=>'#'+id).join(', ')+' along the lot. ':'';
 return listed+(access.reason||'Check driveway access at the curb.');
}
function ruleStatus(noSlab,type){
 return !noSlab?'':type==='Slab'?'No slab on this lot':type==='Unspecified'?'No slab · Set the foundation type in Community fit':'';
}
// Never use water crossings in this comparison. Among setback-compatible
// placements, favor a checked entrance and reject an inlet obstruction.
function preferAccess(pick,checks){
 if(checks.length<2)return pick;
 const score=c=>c?.blocked?0:c?.status==='unknown'?1:2;
 const a=checks[pick.index],b=checks[1-pick.index];
 if(!a||!b)return pick;
 if(b.blocked&&a.status==='clear')return {index:pick.index,reason:'Avoids inlet '+b.hits.map(x=>'#'+x).join(', '),detail:pick.detail};
 if(score(a)>=score(b))return pick;
 return {index:1-pick.index,reason:a.blocked?'Avoids inlet '+a.hits.map(x=>'#'+x).join(', '):'Driveway reaches the curb',detail:accessNote(b)};
}

return {slabLot: slabLot, setSlabLot: setSlabLot, foundationFor: foundationFor, accessFor: accessFor, waterNote: waterNote, inletNote: inletNote, accessNote: accessNote, ruleStatus: ruleStatus, preferAccess: preferAccess};
})();

// takeoff-community-terrain.mjs
const __acf56_15 = (() => {

// Relief over the actual placed components, including any selected porch.
// C-9 values are estimates at 5 ft grid centers, not measured pad elevations.
function clip(poly,axis,line,side){
 const out=[];
 let a=poly[poly.length-1];
 for(const b of poly){
  const from=side*(a[axis]-line),to=side*(b[axis]-line);
  if((from<0)!==(to<0)){
   const t=from/(from-to);
   out.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]);
  }
  if(to>=0)out.push(b);
  a=b;
 }
 return out;
}
function area(poly){
 let z=0;
 const o=poly[0];
 for(let i=2;i<poly.length;i++){
  const a=poly[i-1],b=poly[i];
  z+=(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
 }
 return Math.abs(z)/2;
}
// A bilinear patch has no strict interior extremum. Along a clipped edge
// its value is quadratic, so evaluate the vertices and any turning point.
function extend(range,values,w,x,y,poly){
 const i=y*w+x,z=values[i],b=values[i+1]-z,c=values[i+w]-z,d=values[i+w+1]-z-b-c;
 if(!Number.isFinite(d))return false;
 let [u,v]=poly[poly.length-1];
 for(const [p,q] of poly){
  const s=u-x,t=v-y,du=p-u,dv=q-v;
  const start=z+b*s+c*t+d*s*t;
  if(start<range.min){range.min=start;range.lo=[u,v];}
  if(start>range.max){range.max=start;range.hi=[u,v];}
  const quadratic=d*du*dv;
  if(quadratic){
   const linear=du*(b+d*t)+dv*(c+d*s);
   const at=-linear/(2*quadratic);
   if(at>0&&at<1){
    const peak=start+at*linear/2;
    if(peak<range.min){range.min=peak;range.lo=[u+du*at,v+dv*at];}
    if(peak>range.max){range.max=peak;range.hi=[u+du*at,v+dv*at];}
   }
  }
  u=p;v=q;
 }
 return true;
}
function relief(fit,scale,sample){
 const grid=sample?.grid;
 if(!fit?.fits||!Array.isArray(fit.rings)||!fit.rings.length||!Number.isFinite(scale)||scale<=0||
    !grid?.existing||!grid.proposed||typeof grid.point!=='function'||typeof grid.contains!=='function'||
    (grid.scale!=null&&Math.abs(grid.scale-scale)>.00001))return null;
 const {w,h,point,contains}=grid;
 const eg={min:Infinity,max:-Infinity},fg={min:Infinity,max:-Infinity};
 for(const ring of fit.rings){
  if(!Array.isArray(ring)||ring.length!==4||
     !ring.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)))return null;
  const corners=ring.map(point);
  const xs=corners.map(p=>p[0]),ys=corners.map(p=>p[1]);
  const left=Math.floor(Math.min(...xs)),right=Math.ceil(Math.max(...xs));
  const top=Math.floor(Math.min(...ys)),bottom=Math.ceil(Math.max(...ys));
  const full=area(corners);
  if(!(full>0)||left<0||top<0||right>=w||bottom>=h)return null;
  let covered=0;
  for(let y=top;y<bottom;y++){
   const strip=clip(clip(corners,1,y,1),1,y+1,-1);
   for(let x=left;x<right;x++){
    const poly=clip(clip(strip,0,x,1),0,x+1,-1);
    const overlap=area(poly);
    if(!overlap)continue;
    // Reject partial coverage and interpolation across the registered lot.
    if(!contains(x,y)||!contains(x+1,y)||!contains(x,y+1)||!contains(x+1,y+1)||
       !extend(eg,grid.existing,w,x,y,poly)||!extend(fg,grid.proposed,w,x,y,poly))return null;
    covered+=overlap;
   }
  }
  if(Math.abs(covered-full)>1e-7*full)return null;
 }
 const existing=eg.max-eg.min,proposed=fg.max-fg.min;
 if(!Number.isFinite(existing)||!Number.isFinite(proposed))return null;
 const result={existing,proposed};
 if(typeof grid.sheet==='function'){
  result.low={z:fg.min,point:grid.sheet(...fg.lo)};
  result.high={z:fg.max,point:grid.sheet(...fg.hi)};
 }
 return result;
}

return {relief: relief};
})();

// takeoff-culdesac.mjs
const __acf56_2 = (() => {
const frontDirection = __acf56_3;
const inside = __acf56_4;
const scenario = __acf56_5;
const makeFrame = __acf56_6;
const exclude = __acf56_7;
const dist = __acf56_8;
const chordBearing = __acf56_9;
const evaluateFit = __acf56_10;
const accessFor = __acf56_11.accessFor;
const relief = __acf56_15.relief;
// A bulb bows into a lot. A corner return bows away. Test the primary
// frontage only, in feet, independently of sheet rotation and vertex order.




const rad=Math.PI/180;
const finite=Number.isFinite;
const wrap=a=>a-360*Math.floor((a+180)/360);
function bulbBearing(lot,scale){
 const f=frontDirection(lot),ids=f.indices;
 if(ids.length<3)return null;
 const angle=chordBearing(lot,f),c=Math.cos(angle*rad),s=Math.sin(angle*rad);
 const face=ids.concat((ids.at(-1)+1)%lot.points.length).map(i=>{
   const x=(lot.points[i][0]-f.origin[0])*scale,y=(lot.points[i][1]-f.origin[1])*scale;
   return [x*c+y*s,x*s-y*c];
 });
 if(face[0][0]>0)face.reverse();
 const width=face.at(-1)[0]-face[0][0];
 if(!(width>0))return null;
 // Require a sustained, compact arc with a rise well beyond tracing noise.
 // Reject doglegs, reverse bends and shallow sweeps on ordinary streets.
 let height=0,prior=null,total=0,sharpest=0;
 for(let i=1;i<face.length;i++){
   const [x,y]=face[i],dx=x-face[i-1][0],dy=y-face[i-1][1];
   if(y<-.5||dx<-.5)return null;
   height=Math.max(height,y);
   if(Math.hypot(dx,dy)<.05)continue;
   const direction=Math.atan2(dy,dx)/rad;
   if(prior!==null){
     const delta=prior-direction;
     if(delta< -12)return null;
     total+=delta;sharpest=Math.max(sharpest,delta);
   }
   prior=direction;
 }
 if(height<Math.max(2,width*.065)||total<24||sharpest>total*.75)return null;
 const radius=width*width/(8*height)+height/2;
 return radius<=120?angle:null;
}

// Find the first property boundary anywhere across the whole strip, including
// a short segment or an inward notch between the two outer rays.
function strip(frame,l,r,base){
 if(!inside([l,base],frame.p)||!inside([r,base],frame.p))return 0;
 let depth=Infinity;
 for(const e of frame.edges){
   const lo=Math.max(l,e.ax),hi=Math.min(r,e.bx);
   if(lo>hi)continue;
   const a=e.dx?e.ay+(lo-e.ax)*e.slope:e.ay;
   const b=e.dx?e.ay+(hi-e.ax)*e.slope:e.by;
   if(Math.max(a,b)<base)continue;
   depth=Math.min(depth,Math.min(a,b)-base);
 }
 return finite(depth)?Math.max(0,depth):0;
}
function layout(ctx,model){
 const porch=ctx.boxes.find(b=>b.kind==='porch'),body=ctx.boxes.find(b=>b.kind==='body');
 const garage=ctx.boxes.find(b=>b.kind==='garage');
 const back=porch&&porch.y2>=body.y2-.01?porch:body;
 const span=back===porch?porch.w:Math.min(body.w,Math.max(14,body.w/2));
 return {body,back,span,garage,door:model.doorWidth};
}
// Estimate the relative amount and skew of paving up to the property line.
// Access is verified again over the complete driveway and apron before use.
function approach(frame,x,y,layout){
 const {garage,door}=layout;
 if(!garage)return {length:0,skew:0};
 if(!(door>0&&door<=garage.w+.00001))return null;
 let sum=0,min=Infinity,max=0;
 for(const off of [-door/2,0,door/2]){
   let distance=Infinity,front=false;
   const u=x+garage.cx+off;
   for(const e of frame.edges){
     if(u<e.ax||u>e.bx||e.dx<1e-9)continue;
     const d=y+garage.y-e.ay-(u-e.ax)*e.slope;
     if(d>=0&&d<distance){distance=d;front=e.role==='front';}
   }
   if(!front||distance<=0)return null;
   min=Math.min(min,distance);max=Math.max(max,distance);sum+=distance;
 }
 return {length:sum/3,skew:(max-min)/door};
}
function measure(frame,layout,x,y){
 const {body,back,span}=layout;
 const cx=x+back.cx,edge=y+back.y2;
 const deep=strip(frame,cx-span/2,cx+span/2,edge);
 const wide=strip(frame,x+body.x,x+body.x2,edge);
 return {deep,wide,cx,edge};
}
function yardValue({deep,wide}){
 // Give a broad outdoor space credit as well as the view off the porch.
 // Diminishing returns prevent long wedges from dominating the driveway.
 return .64*Math.min(deep,55)+.36*Math.min(wide,35);
}
function driveCost({length,skew}){
 return .54*length+4*skew+12*Math.max(0,skew-.85);
}
function gradeCost(frame,yard,sample){
 if(!sample)return 0;
 const {deep,cx,edge}=yard;
 // Compare the first 25 feet behind the porch at a consistent interval.
 // Only give credit for a gentle yard when the full run is measured.
 // A gap receives no bonus. Never extrapolate grades outside the grid.
 const cap=4;
 if(deep<25)return cap;
 let last=sample(frame.pose(cx,edge).origin),fall=0;
 for(let i=5;i<=25;i+=5){
   const z=sample(frame.pose(cx,edge+i).origin);
   if(!finite(last)||!finite(z))return cap;
   fall+=Math.abs(z-last);last=z;
 }
 return Math.min(cap,fall*1.6);
}
function local(frame,origin,ctx,scale){
 const c=Math.cos(frame.angle*rad),s=Math.sin(frame.angle*rad);
 const x=(origin[0]-ctx.f.origin[0])*scale,y=(origin[1]-ctx.f.origin[1])*scale;
 return [c*x+s*y,s*x-c*y];
}

function improve(lot,scale,model,reverse,bearing,initial,civil,sample){
 const ctx=scenario(lot,scale,model,reverse),{boxes}=ctx;
 const plan=layout(ctx,model),{garage,door}=plan;
 if(garage&&!(door>0&&door<=garage.w+.00001))return initial;
 if(garage&&civil&&(!civil.curbs?.length||!civil.inlets?.length))return initial;
 const initialFrame=makeFrame(lot,scale,ctx,initial.angle);
 // Preserve a full foot of buffer on an already workable fit. Keep the
 // shallower band available to solve tight lots and driveway conflicts.
 const start=evaluateFit(lot,scale,model,reverse,initial);
 const full=start.fits&&start.margin>=.999999&&
   (!garage||accessFor(civil,lot,scale,model,start,initial)?.status==='clear');
 const candidates=[];
 function trial(frame,x,y,original=false){
   const drive=approach(frame,x,y,plan);
   if(!drive)return;
   let front=Infinity,sideA=Infinity,sideB=Infinity,other=Infinity;
   for(const e of frame.edges){
     const room=dist(x,y,boxes,e)-e.d;
     if(e.role==='front')front=Math.min(front,room);
     else{
       if(room<.999999)return;
       other=Math.min(other,room);
       if(e.role==='a')sideA=Math.min(sideA,room);
       if(e.role==='b')sideB=Math.min(sideB,room);
     }
   }
   if(front<=.500001||front>1.000001||(full&&front<.999999))return;
   const yard=measure(frame,plan,x,y);
   const imbalance=finite(sideA)&&finite(sideB)?Math.abs(sideA-sideB):0;
   const merit=yardValue(yard)-driveCost(drive)-.77*imbalance-3*Math.max(0,2-other)
     -5*(1-front)-.045*Math.abs(wrap(frame.angle-bearing));
   candidates.push({frame,x,y,yard,merit,original});
 }
 trial(initialFrame,...local(initialFrame,initial.origin,ctx,scale),true);
 // The R63 pose stays in the pool. Each alternate must pass the regular
 // front and side buffers and every exact component and driveway check.
 const turns=new Set([wrap(initial.angle-bearing)]);
 for(let t=-50;t<=50;t+=2.5)turns.add(t);
 for(const t of turns){
   const frame=makeFrame(lot,scale,ctx,bearing+t);
   let {l,h}=frame;
   if(garage){
     const face=frame.edges.filter(e=>e.role==='front');
     l=Math.max(l,Math.min(...face.map(e=>e.ax))-garage.cx+door/2);
     h=Math.min(h,Math.max(...face.map(e=>e.bx))-garage.cx-door/2);
   }
   if(h<l)continue;
   const n=Math.max(1,Math.min(95,Math.ceil((h-l)/.8)));
   for(let j=0;j<=n;j++){
     const x=l+(h-l)*j/n;
     let {u,v,apex}=frame;
     if(apex){
       const gap=1-apex.base-x*apex.nx;
       if(apex.ny< -1e-10)v=Math.min(v,gap/apex.ny);
       else if(apex.ny>1e-10)u=Math.max(u,gap/apex.ny);
       else if(gap>1e-8)continue;
     }
     if(u>v)continue;
     const open=[u,v];
     for(const e of frame.edges){
       if(!open.length)break;
       for(const box of boxes)exclude(open,x,box,e,e.d+(e.role==='front' ? .501 : 1));
     }
     for(let k=0;k<open.length;k+=2){
       const lo=open[k],hi=open[k+1];
       if(!boxes.every(b=>inside([x+b.cx,lo+b.cy],frame.p)))continue;
       const inner=[lo,hi];
       for(const e of frame.edges)if(e.role==='front')for(const box of boxes)exclude(inner,x,box,e,e.d+1);
       // Keep the nominal foot where available. Sample the rest of the
       // allowed band to catch a shallow placement on a tight radial lot.
       if(inner.length)trial(frame,x,inner[0]);
       if(!full&&(!inner.length||inner[0]-lo>.01)){
         trial(frame,x,Math.min((inner.length?inner[0]:hi),lo+.249));
         trial(frame,x,lo);
       }
     }
   }
 }
 candidates.sort((a,b)=>b.merit-a.merit);
 // Limit exact tests on a fully obstructed curb. Once the strongest
 // candidates have been tried, keep testing a spread of other angles.
 const additional=new Map();
 let best=null,tried=0;
 for(const pick of candidates){
   if(best&&pick.merit<=best.value+1e-7)break;
   const {frame,x,y,yard}=pick;
   if(++tried>96&&!pick.original){
     const n=additional.get(frame.angle)||0;
     if(n>=3)continue;
     additional.set(frame.angle,n+1);
   }
   const pose=pick.original?initial:frame.pose(x,y);
   const fit=evaluateFit(lot,scale,model,reverse,pose);
   if(!fit.fits||fit.rows.some(r=>r.role==='front'?r.clearance<=.500001||r.clearance>1.000001:r.clearance<.999999))continue;
   const access=accessFor(civil,lot,scale,model,fit,pose);
   if(garage&&(!access?.drive||access.blocked||civil&&access.status!=='clear'))continue;
   const gap=access?.endGap??Infinity;
   let value=pick.merit-gradeCost(frame,yard,sample)-3*Math.max(0,3-gap);
   if(best&&value<=best.value+1e-7)continue;
   // In a close comparison favor a footprint with verified grade coverage.
   // Use the same whole-footprint check as Grades, including every projection.
   if(sample?.grid){
     let covered=false;
     try{covered=!!relief(fit,scale,sample);}catch{ /* Missing coverage stays unknown. */ }
     if(!covered)value-=3;
   }
   if(!best||value>best.value+1e-7)best={pose,value};
 }
 return best?.pose||initial;
}

// Runs after the ordinary solver on both worker and main-thread paths. The
// complete plan, registered inlets and optional grade sampler live here.
function bulbPlacements(lot,scale,model,poses,civil,sample){
 const bearing=bulbBearing(lot,scale);
 if(bearing===null||lot.points.length*model.parts.length>800)return poses;
 return poses.map((seed,i)=>improve(lot,scale,model,!!i,bearing,seed,civil,sample));
}

// Compare the two actual poses, including a user's saved adjustments. The
// caller still applies driveway restrictions, lot rules and manual choices.
function yardPreference(lot,scale,model,poses,sample){
 if(bulbBearing(lot,scale)===null)return null;
 const options=poses.map((pose,i)=>{
   const ctx=scenario(lot,scale,model,!!i),plan=layout(ctx,model);
   const frame=makeFrame(lot,scale,ctx,pose.angle);
   const [x,y]=local(frame,pose.origin,ctx,scale);
   const drive=approach(frame,x,y,plan);
   if(!drive)return null;
   const yard=measure(frame,plan,x,y);
   return {yard,value:yardValue(yard)-driveCost(drive)-gradeCost(frame,yard,sample)};
 });
 if(!options[0]||!options[1])return null;
 const d=options[1].value-options[0].value,index=+(d>0);
 const a=options[index].yard,b=options[1-index].yard;
 if(Math.abs(d)<2||a.deep<b.deep+3&&a.wide<b.wide+3)return null;
 const porch=model.parts.some(p=>p.kind==='porch');
 return {index,reason:'More backyard space',detail:porch?
   'Compares depth behind the covered porch and room across the back of the house on the curved lot.':
   'Compares depth and width behind the house on the curved lot.'};
}

return {bulbBearing: bulbBearing, bulbPlacements: bulbPlacements, yardPreference: yardPreference};
})();

// takeoff-builder-plans.mjs
const __acf56_17 = (() => {

// Isolated manager view. No managed library is merged into the project catalog.
function builderPanel({d,account,plans,validSession,esc,size,preview}){
 const panels=Array.from(d.children).filter(x=>!x.matches('header'));
 const heading=d.querySelector('h2'),label=d.querySelector('header small'),entry=d.querySelector('[data-builders]');
 const body=document.createElement('section');
 body.className='ap-builders';body.hidden=true;d.append(body);
 const close=d.querySelector('[data-cancel]');
 const crumb='<button data-builder-back>‹ Back</button>';
 let builder=null,items=[],revision=0,writing=false;
 function current(id=revision){return id===revision&&validSession()&&!body.hidden;}
 function lock(on){
  writing=on;close.disabled=on;
  for(const b of body.querySelectorAll('button,input'))b.disabled=on||b.hasAttribute('data-already');
 }
 d.addEventListener('cancel',e=>{if(writing)e.preventDefault();});
 function paint(title,html,back){
  ++revision;
  heading.textContent=title;label.textContent=builder?builder.name:'Admiral · Private libraries';
  d.setAttribute('aria-label',title);
  body.innerHTML='<div class="ap-band">'+crumb+'<span role="status"></span></div>'+html;
  body.scrollTop=0;
  body.querySelector('[data-builder-back]').onclick=back;
  body.querySelector('[data-builder-back]').focus({preventScroll:true});
  return revision;
 }
 function note(s,bad=false){
  const el=body.querySelector('[role=status]');el.textContent=s;el.classList.toggle('ap-bad',bad);
 }
 function home(){
  revision++;builder=null;items=[];body.replaceChildren();body.hidden=true;
  for(const node of panels)node.hidden=node.dataset.wasHidden==='yes';
  entry.hidden=false;heading.textContent='My plan library';label.textContent='Signed-in account';
  d.setAttribute('aria-label',heading.textContent);entry.focus();
 }
 function fail(err){
  const msg=err.status===409?'This name is already in use. Choose a different name.':
   [401,403].includes(err.status)?'This account cannot manage that library.':
   'Could not verify this request. Reopen the library to check before trying again.';
  note(msg,true);
 }
 async function accountList(){
  builder=null;items=[];
  const id=paint('Builder libraries','<p>Open one private library at a time. Creating a library leaves sign-in access unchanged.</p><div data-build-list></div>',home);
  note('Loading libraries…');
  try{
   const accounts=await account.builders();
   if(!current(id))return;
   note(accounts.length===1?'1 library':accounts.length+' libraries');
   const results=body.querySelector('[data-build-list]');
   results.innerHTML='<div class="ap-bar"><button data-new-builder class="ap-primary">+ New builder library</button></div>'+
    accounts.map(a=>'<article><div><b>'+esc(a.name)+'</b><small>'+(a.linked?'Linked account':'No sign-in linked')+'</small></div><button data-builder-id="'+esc(a.id)+'">Open</button></article>').join('');
   results.querySelector('[data-new-builder]').onclick=create;
   for(const b of results.querySelectorAll('[data-builder-id]'))b.onclick=()=>{
    builder=accounts.find(a=>a.id===b.dataset.builderId);if(builder)detail();
   };
  }catch(err){if(current(id))fail(err);}
 }
 function create(){
  const id=paint('New builder library','<form><label>Builder name<input data-builder-name required autocomplete="off" maxlength="70" placeholder="Builder or test account"></label><p>Only you can manage this new library. This does not create a login or send an invitation.</p><button class="ap-primary" data-create-builder>Create library</button></form>',accountList);
  const input=body.querySelector('input');input.focus();
  body.querySelector('form').onsubmit=async e=>{
   e.preventDefault();
   if(!current(id)||writing)return;
   const name=input.value.trim();
   if(!name){note('Enter a builder name.',true);input.focus();return;}
   lock(true);note('Creating library…');
   try{
    const result=await account.create(name);
    if(current(id)){builder=result;lock(false);detail('Library created');}
   }catch(err){if(current(id)){lock(false);fail(err);}}
  };
 }
 function info(m,box){
  const description=[m.foundationType,box?'House box':'Foundation',size(m),m.parts.some(p=>p.kind==='porch')?'Optional porch':''].join(' · ').replace(/ · $/,'');
  return '<div><b>'+esc(m.name)+'</b><small>'+esc(description)+'</small></div>';
 }
 async function detail(message=''){
  const selected=builder;
  items=[];
  const id=paint('Plans for '+selected.name,'<div data-builder-list></div>',accountList);
  label.textContent='Builder library · '+(selected.linked?'Linked account':'No sign-in linked');
  note('Loading plans…');
  try{
   const data=await account.plans(selected.id);
   if(!current(id)||selected!==builder)return;
   items=data;
   note(message||(items.length===1?'1 plan':items.length+' plans'));
   const list=body.querySelector('[data-builder-list]');
   list.innerHTML='<div class="ap-bar"><button data-add-choice class="ap-primary" '+(plans.length?'':'disabled')+'>+ Add plan</button></div>'+
    (!plans.length?'<p>First save a house box or foundation in one of your projects.</p>':'')+
    (items.map((p,i)=>'<article>'+info({...p,foundationType:p.foundation},p.box_only)+(preview?'<button data-test-builder="'+i+'">Test on lot</button>':'')+'</article>').join('')||'<p>This library has no plans yet.</p>');
   list.querySelector('[data-add-choice]').onclick=choose;
   for(const button of list.querySelectorAll('[data-test-builder]'))button.onclick=async()=>{
    if(!current(id)||writing||selected!==builder)return;
    const key=items[+button.dataset.testBuilder].id;
    lock(true);note('Checking library…');
    try{
     const fresh=await account.plans(selected.id);
     if(!current(id)||selected!==builder)return;
     lock(false);
     if(!fresh.some(p=>p.id===key)){detail('Plan no longer available');return;}
     preview(selected.name,fresh,key);
    }catch(err){if(current(id)){lock(false);fail(err);}}
   };
  }catch(err){if(current(id))fail(err);}
 }
 function choose(){
  const exists=m=>items.some(p=>p.name.toLowerCase()===m.name.toLowerCase());
  const html=plans.map(({model,box,from},i)=>'<article><div>'+info(model,box)+'<small>'+esc(from)+'</small></div><button data-choose-plan="'+i+'">'+(exists(model)?'Rename copy':'Select')+'</button></article>').join('');
  paint('Choose from my plans','<p>Only the plan you select will be copied to <b>'+esc(builder.name)+'</b>.</p>'+html,()=>detail());
  for(const b of body.querySelectorAll('[data-choose-plan]'))b.onclick=()=>confirmPlan(plans[+b.dataset.choosePlan]);
 }
 function confirmPlan({model,box}){
  const selected=builder;
  const id=paint('Add to builder','<div class="ap-review"><small>Destination library</small><strong>'+esc(selected.name)+'</strong><article>'+info(model,box)+'</article></div>'+
   '<form><label>Plan name in this library<input data-copy-name required maxlength="96" value="'+esc(model.name)+'"></label>'+
   '<p>This adds an independent copy of the footprint and foundation options. The PDF, project name, lot information and offered list stay private.</p><button class="ap-primary" data-add-confirm>Add plan to '+esc(selected.name)+'</button></form>',choose);
  const name=body.querySelector('input');
  if(items.some(it=>it.name.toLowerCase()===name.value.trim().toLowerCase()))note('Choose a new name. Existing plans are kept.',true);
  body.querySelector('form').onsubmit=async e=>{
   e.preventDefault();
   if(!current(id)||writing||selected!==builder)return;
   const n=name.value.trim();
   if(!n||items.some(it=>it.name.toLowerCase()===n.toLowerCase())){note('Enter a unique plan name.',true);name.focus();return;}
   const copy={name:n,foundation:model.foundationType,parts:model.parts,door_width:model.doorWidth??null,box_only:!!box};
   lock(true);note('Saving plan…');
   try{
    await account.add(selected.id,copy);
    if(current(id)){lock(false);detail(n+' added');}
   }catch(err){if(current(id)){lock(false);fail(err);}}
  };
 }
 entry.onclick=()=>{
  if(!validSession())return;
  for(const node of panels){node.dataset.wasHidden=node.hidden?'yes':'no';node.hidden=true;}
  entry.hidden=true;body.hidden=false;accountList();
 };
 entry.hidden=false;
}


return {builderPanel: builderPanel};
})();

// takeoff-account-plans.mjs
const __acf56_16 = (() => {
const builderPanel = __acf56_17.builderPanel;
const foundationFor = __acf56_11.foundationFor;



// Build a private, read-through index of plans saved in this account.
// Copy only the selected dimensions. Source links, placements and selections
// belong to their original project, even when the two homes have one name.
function accountPicker({target,account,project,models,active,valid,esc,clean,size,shape,onUse,custom,onPreview}){
 const d=document.createElement('dialog');
 d.setAttribute('data-account-plans','');
 d.setAttribute('aria-label','My plan library');
 d.innerHTML=`<header><div><small>Signed-in account</small><h2>My plan library</h2></div><button data-builders hidden>Builder libraries</button><button data-cancel autofocus>Done</button></header>
 <p>${custom?'Choose a footprint to test on this lot.':'Add a footprint to this community, then choose whether to offer it.'} Copies include the foundation type and options. PDFs and saved placements stay in their original project.</p>
 <input type="search" placeholder="Find a plan or project" aria-label="Find a plan or project" hidden>
 <section aria-live="polite">Loading saved plans…</section>`;
 const list=d.querySelector('section'),search=d.querySelector('input'),plans=[],byShape=new Map();
 function validSession(){return active()&&d.open&&d.isConnected&&account.current();}
 function collect(p,here){
  function add(key,model,box){
   if(!valid(model))return;
   const name=clean(model.name),type=foundationFor(p,key,model,box?.foundation);
   const copy={name,foundationType:type,parts:model.parts.map(({kind,x,y,w,d})=>({kind,x,y,w,d}))};
   if(model.doorWidth!=null)copy.doorWidth=model.doorWidth;
   const signature=JSON.stringify([name.toLowerCase(),type,shape(copy),copy.doorWidth]);
   const saved=byShape.get(signature);
   if(saved){
    if(here&&key.startsWith('plan.'))saved.local=key;
    return;
   }
   const item={model:copy,local:here?key:'',from:clean(p.name)||'Untitled project',box:!!box||!!model.boxOnly};
   byShape.set(signature,item);plans.push(item);
  }
  for(const m of p.models||[])if(m?.model)add('plan.'+m.id,m.model);
  for(const [prefix,items] of [['box.',p.communityBoxes],['type.',p.housePlans]]){
   for(const box of items||[]){
    if(!box||typeof box.id!=='string'||(prefix==='type.'&&/^test-(harbor|ridge|cove)$/.test(box.id)&&/· test$/i.test(box.name)))continue;
    add(prefix+box.id,{name:box.name,parts:[{kind:'body',x:0,y:0,w:box.width,d:box.depth}]},box);
   }
  }
 }
 function render(){
  if(!validSession()){dispose();return;}
  const query=search.value.trim().toLowerCase();
  list.innerHTML=plans.map((item,i)=>{
   const {model,from,local,box}=item;
   if(![model.name,from,model.foundationType].join(' ').toLowerCase().includes(query))return '';
   const description=[model.foundationType,box?'House box':'Foundation',size(model),model.parts.some(p=>p.kind==='porch')?'Porch':''].filter(Boolean).join(' · ');
   const use=custom?'Test on lot':local?'In project':'Add to project';
   return `<article><div><b>${esc(model.name)}</b><small>${esc(description)}</small><small>${local?'This project':esc(from)}</small></div>
    <button data-use-plan="${i}" ${local&&!custom?'disabled':''}>${use}</button></article>`;
  }).join('')||'<p>'+(plans.length?'No matching plans.':'Plans saved in your communities will appear here. Add a foundation or house box to get started.')+'</p>';
 }
 function dispose(){
  if(d.open)d.close();
  d.remove();plans.length=0;byShape.clear();
 }
 d.onclose=dispose;
 d.querySelector('[data-cancel]').onclick=dispose;
 search.oninput=render;
 list.onclick=e=>{
  const button=e.target.closest('[data-use-plan]');
  if(!button||button.disabled)return;
  if(!validSession()){dispose();return;}
  const item=plans[+button.dataset.usePlan];
  if(!item)return;
  dispose();onUse(item);
 };
 target.append(d);d.showModal();
 account.read().then(others=>{
  if(!validSession()){dispose();return;}
  collect({name:project.name,models,communityBoxes:project.communityBoxes,housePlans:project.housePlans,communityFoundations:project.communityFoundations},true);
  for(const other of others)collect(other,false);
  plans.sort((a,b)=>Number(!!a.local)-Number(!!b.local)||a.model.name.localeCompare(b.model.name,undefined,{numeric:true}));
  search.hidden=plans.length<5;render();
  const preview=custom&&onPreview?(name,records,key)=>{
   if(!validSession())return;
   const trial=records.map(p=>({id:'preview.'+p.id,model:{name:p.name,foundationType:p.foundation,parts:p.parts,doorWidth:p.door_width,boxOnly:p.box_only}})).filter(m=>valid(m.model));
   const index=trial.findIndex(m=>m.id==='preview.'+key);
   if(index<0)throw Error('Invalid plan');
   dispose();onPreview(name,trial,index);
  }:null;
  if(account.builders)builderPanel({d,account,plans,validSession,esc,size,preview});
 }).catch(()=>{
  if(!validSession()){dispose();return;}
  list.textContent='Could not load your account plans. Close this window and try again.';
 });
}


return {accountPicker: accountPicker};
})();

// takeoff-community-civil.mjs
const __acf56_18 = (() => {

// Registered civil vectors in C-3 sheet points at 100 ft/in. Do not apply to revisions.
// C-4/C-5 paving and curb polylines are shared with the quantities atlas.
// Streets are label anchors between opposing pavement edges on straight runs.
// Inlets are closed DI structure outlines from the registered C-8/9/10 drawings,
// matched to the structure schedule. Keep the whole polygon as well as the face.
// Waterline polygons trace the dashed 16 ft easement boundaries on C-4.
async function civilFor(project,sheet,sourceDoc,pdfLib){
 const original=await atlasCivil(project,sheet);
 if(original)return original;
 return readRoadMap(project,sheet,sourceDoc,pdfLib);
}
async function atlasCivil(project,sheet){
 if(!sheet||sheet.page!==3||!Number.isFinite(sheet.scale)||Math.abs(sheet.scale-100/72)>1e-5)return null;
 try{
  const {atlasBasis}=await import('./takeoff-atlas-source.mjs?v=r70');
  const {sources,data,templates,gradeHash}=await atlasBasis(project);
  if(sources.get(3)!==sheet||gradeHash!=='79e7c4c6a3be020392b53315f69afba1c068beffaccfc9760ab4b92dc363bfa9'||
     ![4,5,8,9,10].every(n=>sources.get(n)?.source===sheet.source))return null;
  const paths=scope=>data.roadFeatures.filter(f=>f.scope===scope).map(f=>f.points);
  const curbs=paths('curb'),pavement=paths('pave');
  if(!curbs.length||!pavement.length)return null;
  const streets=[
  {"name":"Hackberry Drive","points":[[632.0,730.228],[764.52,728.451]]},
  {"name":"Hackberry Drive","points":[[1117.038,632.632],[1286.357,564.861]]},
  {"name":"Hackberry Drive","points":[[1877.722,594.403],[1986.87,553.603]]},
  {"name":"Catalpa Terrace","points":[[974.929,684.984],[1008.238,826.042]]},
  {"name":"Cypress Court","points":[[1038.349,996.888],[1141.638,891.454]]},
  {"name":"Zelkova Drive","points":[[1422.978,577.705],[1452.423,783.262]]},
  {"name":"Roberson Street","points":[[1802.987,542.214],[1843.652,429.384]]}
 ];
  const inlets=[
  {"id":"1","description":"DI-3B, L=10'","point":[822.8161,697.9625],"a":[826.8199,697.7966],"b":[819.579,701.5231],"poly":[[818.5888,699.6181],[823.363,697.1247],[823.0426,696.4875],[825.5031,695.2251],[826.8199,697.7966],[819.579,701.5231]],"sheet":"C-9"},
  {"id":"3","description":"DI-3B, L=10'","point":[836.5832,724.613],"a":[839.0546,721.4411],"b":[831.7907,725.2032],"poly":[[832.7809,727.1083],[837.5907,724.6379],[837.911,725.275],[840.3714,724.0126],[839.0546,721.4411],[831.7907,725.2032]],"sheet":"C-9"},
  {"id":"5","description":"DI-3B, L=6'","point":[928.4124,677.1669],"a":[925.3289,676.8548],"b":[930.0276,674.4388],"poly":[[928.884,678.2727],[928.5637,677.6356],[926.3255,678.7892],[925.3289,676.8548],[930.0276,674.4388],[931.3445,677.0103]],"sheet":"C-9"},
  {"id":"7","description":"DI-3B, L=6'","point":[960.9731,692.1393],"a":[963.2002,694.281],"b":[962.0081,689.1365],"poly":[[959.8108,692.4901],[960.5149,692.3396],[961.1005,694.7913],[963.2002,694.281],[962.0081,689.1365],[959.2043,689.7974]],"sheet":"C-9"},
  {"id":"9","description":"DI-4B, L=6'","point":[990.6797,685.4905],"a":[989.1322,688.153],"b":[987.9107,683.0148],"poly":[[991.2382,687.672],[989.1322,688.153],[987.9107,683.0148],[991.9991,682.0485],[992.8901,685.7848],[990.9077,686.2701]],"sheet":"C-9"},
  {"id":"11","description":"DI-4B, L=6'","point":[1099.433,654.8061],"a":[1096.8226,653.1912],"b":[1101.9628,652.1228],"poly":[[1097.2449,655.3098],[1096.8226,653.1912],[1101.9628,652.1228],[1102.8348,656.2006],[1099.0797,657.0036],[1098.6531,655.0087]],"sheet":"C-9"},
  {"id":"13","description":"DI-4C, L=8'","point":[1302.1855,576.6897],"a":[1298.335,575.6839],"b":[1304.7391,573.6395],"poly":[[1304.645,578.0773],[1300.9946,579.2261],[1300.3689,577.3044],[1298.9921,577.7522],[1298.335,575.6839],[1304.7391,573.6395],[1305.3961,575.7078],[1304.0131,576.1263]],"sheet":"C-10"},
  {"id":"15","description":"DI-4B, L=8'","point":[1381.091,564.0453],"a":[1383.9587,561.4839],"b":[1377.2932,562.4492],"poly":[[1384.2637,563.6276],[1383.9587,561.4839],[1377.2932,562.4492],[1377.9075,566.6128],[1381.7128,566.0445],[1381.4098,564.0538]],"sheet":"C-10"},
  {"id":"17","description":"DI-4B, L=8'","point":[1438.7558,580.0398],"a":[1437.1071,583.496],"b":[1436.1482,576.8598],"poly":[[1439.2508,583.191],[1437.1071,583.496],[1436.1482,576.8598],[1440.318,576.2749],[1440.8508,580.0571],[1438.8601,580.3601]],"sheet":"C-10"},
  {"id":"19","description":"DI-4A","point":[1536.199,554.8808],"a":[1534.5531,552.5638],"b":[1538.3663,553.0368],"poly":[[1538.3663,553.0368],[1537.845,557.1978],[1534.0317,556.7248],[1534.5531,552.5638]],"sheet":"C-10"},
  {"id":"21","description":"DI-4C, L=10'","point":[1777.6833,616.7984],"a":[1774.0824,613.9292],"b":[1782.0879,615.4998],"poly":[[1779.1655,619.1926],[1775.4194,618.4598],[1775.7869,616.4485],[1773.675,616.0411],[1774.0824,613.9292],[1782.0879,615.4998],[1781.6805,617.6117],[1779.5686,617.2043]],"sheet":"C-10"},
  {"id":"23","description":"DI-4B, L=6'","point":[1859.2136,615.8844],"a":[1860.9639,613.3576],"b":[1855.7944,614.4324],"poly":[[1861.4156,615.4698],[1860.9639,613.3576],[1855.7944,614.4324],[1856.6727,618.5395],[1860.4278,617.7365],[1860.0074,615.7709]],"sheet":"C-10"},
  {"id":"25","description":"DI-4C, L=8'","point":[2001.2506,564.4322],"a":[1997.3376,563.7619],"b":[2003.5345,561.1789],"poly":[[2003.805,565.6],[2000.2885,567.0883],[1999.4868,565.2043],[1998.1644,565.7632],[1997.3376,563.7619],[2003.5345,561.1789],[2004.355,563.1509],[2003.0327,563.7098]],"sheet":"C-10"},
  {"id":"27","description":"DI-4B, L=6'","point":[2044.6004,538.479],"a":[2045.0277,535.4323],"b":[2040.9112,538.7056],"poly":[[2046.368,537.1091],[2045.0277,535.4323],[2040.9112,538.7056],[2043.5143,541.9837],[2046.5367,539.6193],[2045.2446,538.0243]],"sheet":"C-10"},
  {"id":"29","description":"DI-4B, L=6'","point":[2074.7888,508.7639],"a":[2074.5292,505.6851],"b":[2071.242,509.824],"poly":[[2076.2006,507.0456],[2074.5292,505.6851],[2071.242,509.824],[2074.5306,512.434],[2076.9267,509.4367],[2075.3034,508.1579]],"sheet":"C-10"},
  {"id":"31","description":"DI-3B, L=8'","point":[1021.9986,820.0466],"a":[1021.1651,823.896],"b":[1019.6426,817.3497],"poly":[[1023.0822,819.3752],[1022.3844,819.5551],[1023.2711,823.415],[1021.1651,823.896],[1019.6426,817.3497],[1022.4464,816.6888]],"sheet":"C-9"},
  {"id":"33","description":"DI-3B, L=8'","point":[1075.883,903.4635],"a":[1077.2559,907.1581],"b":[1072.445,902.45],"poly":[[1076.4387,902.3323],[1075.9336,902.8391],[1078.7652,905.6082],[1077.2559,907.1581],[1072.445,902.45],[1074.4595,900.3933]],"sheet":"C-9"},
  {"id":"35","description":"DI-3C, L=10'","point":[1114.5245,941.6361],"a":[1116.098,937.4457],"b":[1110.3858,943.2995],"poly":[[1114.3291,943.3767],[1116.2682,941.3975],[1115.732,940.8985],[1117.6248,938.9905],[1116.098,937.4457],[1110.3858,943.2995],[1111.9357,944.8088],[1113.8223,942.8715]],"sheet":"C-9"},
  {"id":"37","description":"DI-3B, L=10'","point":[1024.6016,1028.6752],"a":[1026.6726,1025.2566],"b":[1019.9133,1029.8005],"poly":[[1021.1257,1031.5967],[1025.6046,1028.5835],[1026.0067,1029.1724],[1028.287,1027.6417],[1026.6726,1025.2566],[1019.9133,1029.8005]],"sheet":"C-9"},
  {"id":"39","description":"DI-3B, L=10'","point":[1004.995,1005.6817],"a":[1008.9592,1005.1152],"b":[1002.1162,1009.5543],"poly":[[1000.9331,1007.7518],[1005.4833,1004.7848],[1005.0812,1004.1958],[1007.3972,1002.6882],[1008.9592,1005.1152],[1002.1162,1009.5543]],"sheet":"C-9"},
  {"id":"41","description":"DI-3B, L=8'","point":[1054.8984,924.8852],"a":[1058.6205,926.1754],"b":[1053.8096,921.4672],"poly":[[1053.7744,925.463],[1054.2796,924.9561],[1057.1112,927.7252],[1058.6205,926.1754],[1053.8096,921.4672],[1051.7952,923.524]],"sheet":"C-9"},
  {"id":"43","description":"DI-3B, L=8'","point":[992.8053,826.9436],"a":[995.2625,830.0178],"b":[993.7106,823.4777],"poly":[[991.5426,826.825],[992.2467,826.6745],[993.1628,830.5281],[995.2625,830.0178],[993.7106,823.4777],[990.9068,824.1386]],"sheet":"C-9"},
  {"id":"45","description":"DI-3B, L=8'","point":[925.4272,644.9386],"a":[923.0407,648.077],"b":[929.0074,644.9911],"poly":[[925.2301,643.682],[925.5504,644.3191],[922.0442,646.1426],[923.0407,648.077],[929.0074,644.9911],[927.6905,642.4196]],"sheet":"C-9"},
  {"id":"47","description":"DI-3A, L=2.5'","point":[929.5252,595.8718],"a":[930.3557,594.0529],"b":[931.3666,596.6284],"poly":[[931.3666,596.6284],[928.7093,597.6875],[927.6691,595.1182],[930.3557,594.0529]],"sheet":"C-9"},
  {"id":"49","description":"DI-3A, L=2.5'","point":[956.9359,584.8948],"a":[958.7758,585.6441],"b":[956.1185,586.7032],"poly":[[955.0845,584.1633],[957.7649,583.0686],[958.7758,585.6441],[956.1185,586.7032]],"sheet":"C-9"},
  {"id":"51","description":"DI-3B, L=8'","point":[1092.1502,625.2198],"a":[1088.9805,627.5644],"b":[1095.5707,626.2473],"poly":[[1092.3219,623.9662],[1092.4431,624.6765],[1088.5581,625.4459],[1088.9805,627.5644],[1095.5707,626.2473],[1095.0272,623.4184]],"sheet":"C-9"},
  {"id":"53","description":"DI-3C, L=10'","point":[1290.8654,548.1791],"a":[1287.5356,551.1499],"b":[1295.3101,548.6283],"poly":[[1291.8369,546.7327],[1289.2238,547.5676],[1289.433,548.2591],[1286.8848,549.1109],[1287.5356,551.1499],[1295.3101,548.6283],[1294.6237,546.5662],[1292.0755,547.4179]],"sheet":"C-10"},
  {"id":"55","description":"DI-3B, L=8'","point":[1815.0274,554.4413],"a":[1814.4283,550.5403],"b":[1812.5252,556.9909],"poly":[[1816.0607,555.1611],[1815.3757,554.9701],[1816.4961,551.1718],[1814.4283,550.5403],[1812.5252,556.9909],[1815.2781,557.8134]],"sheet":"C-10"},
  {"id":"57","description":"DI-3B, L=8'","point":[1782.7857,557.8901],"a":[1785.3606,554.9158],"b":[1783.5518,561.3769],"poly":[[1781.5292,557.944],[1782.2143,558.135],[1783.2761,554.3492],[1785.3606,554.9158],[1783.5518,561.3769],[1780.7822,560.6194]],"sheet":"C-10"},
  {"id":"59","description":"DI-3C, L=8'","point":[1990.4727,535.7673],"a":[1988.091,538.7424],"b":[1994.2753,536.1007],"poly":[[1991.3259,534.2158],[1988.7692,535.3147],[1989.0664,535.9875],[1987.2411,536.7766],[1988.091,538.7424],[1994.2753,536.1007],[1993.4191,534.1056],[1991.5938,534.8948]],"sheet":"C-10"},
  {"id":"61","description":"DI-3B","point":[1466.5549,777.1446],"a":[1465.3957,780.9052],"b":[1464.4367,774.269],"poly":[[1467.6918,776.5793],[1466.9752,776.6712],[1467.5393,780.6001],[1465.3957,780.9052],[1464.4367,774.269],[1467.2907,773.8427]],"sheet":"C-10"},
  {"id":"63","description":"DI-3B","point":[1436.8482,781.4011],"a":[1439.0207,784.6741],"b":[1438.0617,778.038],"poly":[[1435.6026,781.1715],[1436.3192,781.0796],[1436.8834,785.0085],[1439.0207,784.6741],[1438.0617,778.038],[1435.2015,778.4349]],"sheet":"C-10"},
  {"id":"73","description":"DI-3B, L=10'","point":[2303.0207,260.2296],"a":[2306.5997,262.0464],"b":[2301.5192,255.6473],"poly":[[2299.8424,256.9876],[2303.1994,261.2089],[2302.623,261.6697],[2304.3403,263.818],[2306.5997,262.0464],[2301.5192,255.6473]],"sheet":"C-10"},
  {"id":"75","description":"DI-3A, L=2.5'","point":[1448.9956,656.338],"a":[1450.5597,657.5911],"b":[1447.8105,657.9336],"poly":[[1447.8105,657.9336],[1447.4492,655.0964],[1450.1628,654.7309],[1450.5597,657.5911]],"sheet":"C-10"}
 ];
  const water=[
  {"id":"16 ft waterline easement","sheet":"C-4","poly":[[1173.82541,788.41887],[1175.5054,782.44893],[1186.60531,785.5089],[1184.14535,794.35885],[1182.1337,792.75812],[1180.07135,791.46687],[1176.4146,789.45821]]},
  {"id":"16 ft waterline easement","sheet":"C-4","poly":[[768.94836,918.25799],[765.82837,913.00799],[775.7583,907.12798],[780.49826,915.16796],[779.63428,915.24596],[776.27209,915.80499],[770.45435,917.64594]]},
  {"id":"16 ft waterline easement","sheet":"C-4","poly":[[982.54678,1012.72722],[979.42678,1005.46734],[989.98672,1000.90734],[993.01669,1007.89727],[987.47276,1010.58526]]}
 ];
  // Only on this authenticated set, convert the C-4 and C-5 walk centerlines
  // to the same C-3 coordinate system as driveways. Widths stay in feet.
  const walks=[];
  for(const [i,key] of data.walkKeys.entries()){
   const source=sources.get(i+4),template=templates?.[key],origin=data.origins[i];
   if(!template||!origin||(source.scale!=null&&Math.abs(source.scale-template.scale)>1e-5))continue;
   const user=source.marks.filter(m=>project.items?.[m.item]?.name?.trim().toLowerCase()==='concrete sidewalks');
   const edited=user.length||source.takeoffSources?.['sidewalks-ramps']?.walk===key;
   const marks=edited?user:template.marks.filter(m=>m.category==='walk');
   for(const m of marks){
    if(m.mode!=='strip'||!Number.isFinite(m.width)||m.width<=0||!Array.isArray(m.points)||m.points.length<2)continue;
    const points=m.points.map(([x,y])=>[origin[0]+.5*x,origin[1]+.5*y]);
    if(points.every(p=>p.every(Number.isFinite)))walks.push({points,width:m.width});
   }
  }
  return {curbs,pavement,streets,inlets,water,walks};
 }catch{return null;}
}

return {civilFor: civilFor};
})();

// takeoff-grade-drawing.mjs
const __acf56_21 = (() => {
const relief = __acf56_15.relief;
const streetBearing = __acf56_22;
const contours = __acf56_23;
// Proposed surface, elevations and lot geometry share the same registered sheet coordinates.




const rad=Math.PI/180,finite=Number.isFinite;
const gap=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
const range=list=>[Math.min(...list),Math.max(...list)];
const extent=pts=>[range(pts.map(p=>p[0])),range(pts.map(p=>p[1]))];
const boundsCache=new WeakMap();

// Walk the outside of the union. Interior garage returns, overlapping rectangles
// and collinear split points are not foundation corners.
function outline(parts,reverse,pose,scale){
 const width=Math.max(...parts.map(p=>p.x+p.w));
 const boxes=parts.map(p=>{
   const x=reverse?width-p.x-p.w:p.x;
   return [x,p.y,x+p.w,p.y+p.d];
 });
 const axis=i=>[...new Set(boxes.flatMap(p=>[p[i],p[i+2]]).map(n=>+n.toFixed(7)))].sort((a,b)=>a-b);
 const xs=axis(0),ys=axis(1),edges=new Map();
 const on=(i,j)=>{
   const x=(xs[i]+xs[i+1])/2,y=(ys[j]+ys[j+1])/2;
   return boxes.some(([l,b,r,t])=>l<x&&x<r&&b<y&&y<t);
 };
 const add=(i,j,k,l)=>{
   const key=i+','+j;
   if(!edges.has(key))edges.set(key,[]);
   edges.get(key).push([k,l]);
 };
 for(let j=ys.length-2;j>=0;j--)for(let i=0;i<xs.length-1;i++)if(on(i,j)){
   if(!on(i,j+1))add(i,j+1,i+1,j+1);
   if(!on(i+1,j))add(i+1,j+1,i+1,j);
   if(!on(i,j-1))add(i+1,j,i,j);
   if(!on(i-1,j))add(i,j,i,j+1);
 }
 const a=pose.angle*rad,c=Math.cos(a)/scale,s=Math.sin(a)/scale,points=[];
 while(edges.size){
   let key=edges.keys().next().value;
   const ring=[];
   while(edges.has(key)){
     const next=edges.get(key),[i,j]=next.pop();
     if(!next.length)edges.delete(key);
     key=i+','+j;
     ring.push([xs[i],ys[j]]);
   }
   if(ring.reduce((z,[x,y],i)=>z+x*ring[(i+1)%ring.length][1]-y*ring[(i+1)%ring.length][0],0)>=0)continue;
   const turns=ring.filter(([x,y],i)=>{
     const p=ring[(i+ring.length-1)%ring.length],q=ring[(i+1)%ring.length];
     return p[0]!==q[0]&&p[1]!==q[1];
   });
   let start=0;
   for(let i=1;i<turns.length;i++)if(turns[i][1]>turns[start][1]||
      (turns[i][1]===turns[start][1]&&turns[i][0]<turns[start][0]))start=i;
   for(const [x,y] of turns.slice(start).concat(turns.slice(0,start)))
     points.push([pose.origin[0]+x*c+y*s,pose.origin[1]+x*s-y*c]);
 }
 return points;
}

// The same four-node coverage rule as relief(). A point exactly on a grid
// edge may be read from either adjacent valid patch. Never bridge a hole.
function surface(g,lot,scale){
 if(!g?.proposed||!g.existing||typeof g.point!=='function'||typeof g.contains!=='function'||
    (g.scale!=null&&Math.abs(g.scale-scale)>.00001))return null;
 const {w,h,proposed,existing,contains,point}=g;
 const [x0,y0]=point([0,0]),[xa,ya]=point([1,0]),[xb,yb]=point([0,1]);
 const a=xa-x0,b=xb-x0,c=ya-y0,d=yb-y0,det=a*d-b*c;
 if(!finite(det)||!det)return null;
 const sheet=g.sheet||((u,v)=>[((u-x0)*d-(v-y0)*b)/det,((v-y0)*a-(u-x0)*c)/det]);
 const [[l,r],[t,bottom]]=extent(lot.points.map(point)),patches=new Map(),nodes=new Map();
 function valid(x,y){
   const i=y*w+x;
   if(!nodes.has(i))nodes.set(i,finite(proposed[i])&&finite(existing[i])&&contains(x,y));
   return nodes.get(i);
 }
 for(let y=Math.max(0,Math.floor(t));y<Math.min(h-1,Math.ceil(bottom));y++)
  for(let x=Math.max(0,Math.floor(l));x<Math.min(w-1,Math.ceil(r));x++){
   if(!valid(x,y)||!valid(x+1,y)||!valid(x,y+1)||!valid(x+1,y+1))continue;
   const i=y*w+x,z=proposed[i],u=proposed[i+1]-z,v=proposed[i+w]-z,m=proposed[i+w+1]-z-u-v;
   patches.set(i,{x,y,value:(dx,dy)=>z+dx*u+dy*v+dx*dy*m});
  }
 function height(p){
   const [u,v]=point(p);
   for(const x of [Math.floor(u),Math.round(u)-1,Math.round(u)])for(const y of [Math.floor(v),Math.round(v)-1,Math.round(v)]){
     if(x<0||x>=w-1||y<0||y>=h-1||u<x-1e-9||u>x+1+1e-9||v<y-1e-9||v>y+1+1e-9)continue;
     const cell=patches.get(y*w+x);
     if(cell)return cell.value(clamp(u-x,0,1),clamp(v-y,0,1));
   }
   return null;
 }
 return {sheet,height,patches};
}

// Trace contours on subcells of each bilinear patch. At a saddle pair the
// crossings according to the sign of the asymptotic decider.
function contoursAt({patches,sheet},screen,interval){
 const levels=new Map(),covered=new Path2D(),n=4;
 for(const {x,y,value} of patches.values()){
   const start=screen(sheet(x,y)),right=screen(sheet(x+1,y)),down=screen(sheet(x,y+1));
   const at=(u,v)=>[start[0]+(right[0]-start[0])*u+(down[0]-start[0])*v,
                    start[1]+(right[1]-start[1])*u+(down[1]-start[1])*v];
   covered.moveTo(...start);covered.lineTo(...right);covered.lineTo(...at(1,1));covered.lineTo(...down);covered.closePath();
   const lo=value(0,0),hi=value(1,1),left=value(0,1),top=value(1,0);
   if(Math.floor(Math.min(lo,hi,left,top)/interval)===Math.floor(Math.max(lo,hi,left,top)/interval))continue;
   for(let i=0;i<n;i++)for(let j=0;j<n;j++){
     const uv=[[i,j],[i+1,j],[i+1,j+1],[i,j+1]];
     const z=uv.map(([u,v])=>value(u/n,v/n)),[min,max]=range(z);
     for(let h=(Math.floor(min/interval)+1)*interval;h<=max;h+=interval){
       const hits=[];
       for(let k=0;k<4;k++){
         const l=(k+1)%4;
         if((z[k]<h)===(z[l]<h))continue;
         const t=(h-z[k])/(z[l]-z[k]);
         hits.push(at((uv[k][0]+(uv[l][0]-uv[k][0])*t)/n,(uv[k][1]+(uv[l][1]-uv[k][1])*t)/n));
       }
       if(hits.length===4&&(z[0]-h)*(z[2]-h)<(z[1]-h)*(z[3]-h))hits.push(hits.shift());
       for(let k=1;k<hits.length;k+=2){
         const p=hits[k-1],q=hits[k];
         if(gap(p,q)<.0001)continue;
         if(!levels.has(h))levels.set(h,{path:new Path2D(),spots:[]});
         const {path,spots}=levels.get(h);
         path.moveTo(...p);path.lineTo(...q);spots.push(p);
       }
     }
   }
 }
 return {levels,covered};
}

// A tag must clear the actual rotated components, including the porch and
// garage. The axis-aligned enclosing box alone wastes room on skewed lots.
function tagOverlap(rings){
 const planes=rings.map(ring=>{
   const axes=[[1,0],[0,1]];
   for(const end of [ring[1],ring.at(-1)]){
     const span=gap(end,ring[0]);
     if(span<.00001)continue;
     axes.push([(end[0]-ring[0][0])/span,(end[1]-ring[0][1])/span]);
   }
   return axes.map(([u,v])=>[u,v,...range(ring.map(([x,y])=>u*x+v*y))]);
 });
 return rect=>planes.some(axes=>axes.every(([u,v,min,max])=>{
   const mid=rect.p[0]*u+rect.p[1]*v;
   const r=(rect.width*Math.abs(u)+rect.height*Math.abs(v))/2+1;
   return mid+r>min&&mid-r<max;
 }));
}
function crosses(a,b,rect){
 let lo=0,hi=1;
 for(let i=0;i<2;i++){
   const from=rect.p[i]-a[i],delta=b[i]-a[i],r=(i?rect.height:rect.width)/2;
   if(Math.abs(delta)<1e-9){if(Math.abs(from)>r)return false;continue;}
   lo=Math.max(lo,from/delta-r/Math.abs(delta));
   hi=Math.min(hi,from/delta+r/Math.abs(delta));
 }
 return hi>=lo;
}

function drawGrades(canvas,{lot,scale,model,pose,fit,reverse,sample,focus,labels,context=false,drive=null,easement=null,civil=null,hits=[],near=[]}){
 const ctx=canvas.getContext('2d'),unit=Math.min(canvas.width/560,canvas.height/510);
 const w=canvas.width/unit,h=canvas.height/unit;
 const {low=null,high=null,proposed=0}=relief(fit,scale,sample)||{};
 const interval=proposed>=5?1:.5;
 const terrain=surface(sample?.grid,lot,scale);
 const corners=outline(model.parts,reverse,pose,scale).map(point=>({point,z:terrain?.height(point)??null}));
 const bearing=streetBearing(lot,scale)*rad,c=Math.cos(bearing),s=Math.sin(bearing);
 const view=([x,y])=>[x*c+y*s,y*c-x*s];
 // Reserve the frontage apron in fixed lot coordinates. A moving house cannot
 // change the camera or the inverse transform used by touch gestures.
 const [[left,right],[t,bottom]]=extent((context?lot.points:fit.rings.flat()).map(view));
 const apron=context&&civil?1/scale:0;
 const l=left-7*apron,r=right+7*apron,b=bottom+23*apron;
 const zoom=context?Math.min((w-90)/(r-l),(h-95)/(b-t)):Math.min((w-204)/(r-l),(h-164)/(b-t));
 const screen=p=>{
   const [x,y]=view(p);
   return [w/2+(x-(l+r)/2)*zoom,h/2+(y-(t+b)/2)*zoom];
 };
 const plan=fit.rings.map(ring=>ring.map(screen)),boundary=lot.points.map(screen),overlaps=tagOverlap(plan);
 const pal={ink:'#233c5b',low:'#116f77',high:'#aa4c21',accent:'#3f55a7'};
 const drawLine=(pts,color,size,dashes=[],closed=false,fill=null)=>{
   ctx.beginPath();
   pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
   if(closed)ctx.closePath();
   if(fill){ctx.fillStyle=fill;ctx.fill();}
   if(color){ctx.strokeStyle=color;ctx.lineWidth=size;ctx.setLineDash(dashes);ctx.stroke();ctx.setLineDash([]);}
 };
 const dot=(p,size,color)=>{
   ctx.beginPath();ctx.arc(...p,size,0,2*Math.PI);ctx.fillStyle=color;ctx.fill();
 };
 const textStyle=(size,weight=650)=>{ctx.font=weight+' '+size+'px -apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif';};
 const box=(p,width,height)=>({p,x:p[0]-width/2,y:p[1]-height/2,width,height});
 const clash=(a,b,m=0)=>a.x<b.x+b.width+m&&b.x<a.x+a.width+m&&a.y<b.y+b.height+m&&b.y<a.y+a.height+m;
 const inside=a=>a.x>7&&a.x+a.width<w-7&&a.y>7&&a.y+a.height<h-7;
 const badge=(rect,text,bg,fg,border)=>{
   const {x,y,width,height,p}=rect,r=Math.min(6,height/2);
   ctx.beginPath();ctx.moveTo(x+r,y);
   ctx.arcTo(x+width,y,x+width,y+height,r);ctx.arcTo(x+width,y+height,x,y+height,r);
   ctx.arcTo(x,y+height,x,y,r);ctx.arcTo(x,y,x+width,y,r);
   ctx.fillStyle=bg;ctx.fill();
   if(border){ctx.lineWidth=1;ctx.strokeStyle=border;ctx.stroke();}
   ctx.fillStyle=fg;ctx.fillText(text,p[0],p[1]+.6);
 };
 ctx.save();ctx.setTransform(unit,0,0,unit,0,0);
 ctx.lineCap='round';ctx.lineJoin='round';ctx.textAlign='center';ctx.textBaseline='middle';
 ctx.fillStyle='#e8efef';ctx.fillRect(0,0,w,h);
 const visible=pts=>{
   const [[x1,x2],[y1,y2]]=extent(pts);
   return x2>=0&&y2>=0&&x1<=w&&y1<=h;
 };
 const nearby=paths=>(paths||[]).filter(a=>a?.length>=2).map(a=>a.map(screen)).filter(visible);
 if(context&&civil){
   for(const path of nearby(civil.pavement))drawLine(path,null,0,[],true,'#d2dee7');
   for(const path of nearby(civil.curbs))drawLine(path,'#899fae',1.8);
 }
 drawLine(boundary,null,0,[],true,'#fff');
 ctx.save();ctx.clip();
 const {levels,covered}=terrain?contoursAt(terrain,screen,interval):{levels:new Map()};
 if(covered){ctx.fillStyle='#f0f6ed';ctx.fill(covered);}
 let limits=boundsCache.get(lot);
 const key=JSON.stringify([lot.points,lot.rules,lot.roles,lot.apex,scale]);
 if(limits?.key!==key){limits={key,rings:contours(lot,scale)};boundsCache.set(lot,limits);}
 ctx.restore();
 const driveway=context&&drive?.length>=3?drive.map(screen):null;
 const waters=context?nearby(civil?.water?.length?civil.water.map(e=>e.poly):[easement]):[];
 const overDrive=driveway?tagOverlap([driveway]):()=>false;
 if(driveway)drawLine(driveway,hits.length?'#a62837':'#72849d',1.7,[],true,hits.length?'#f8d1d3':'#c3cfdf');
 for(const water of waters){
   ctx.save();drawLine(water,'#4879a6',1.4,[5,3],true,'rgba(174,218,254,.32)');ctx.clip();
   for(let x=-h;x<w;x+=8)drawLine([[x,0],[x+h,h]],'rgba(46,104,162,.5)',1);
   ctx.restore();
 }
 ctx.save();drawLine(boundary,null,0,[],true);ctx.clip();
 for(const ring of limits.rings)drawLine(ring.map(screen),'#268573',1.45,[4,3],true);
 ctx.restore();
 drawLine(boundary,'#586a75',1.5,[],true);

 const fills={body:'#c8dcf7',garage:'#94b6e4',porch:'#82d7c5',extra:'#c5b9e1'};
 const order=plan.map((_,i)=>i).sort((i,j)=>Number(model.parts[i].kind!=='body')-Number(model.parts[j].kind!=='body'));
 for(const i of order)drawLine(plan[i],null,0,[],true,fills[model.parts[i].kind]||fills.body);
 ctx.save();drawLine(boundary,null,0,[],true);ctx.clip();
 for(const [z,{path}] of levels){
   ctx.strokeStyle=Number.isInteger(z)?'#84663b':'#997d50';ctx.lineWidth=Number.isInteger(z)?1.45:1.05;
   ctx.stroke(path);
 }
 ctx.restore();
 for(const i of order){
   const k=model.parts[i].kind,ring=plan[i];
   drawLine(ring,!fit.fits?'#a32e29':k==='porch'?'#076b60':pal.ink,2,[],true);
   if(k==='garage'&&model.doorWidth){
     const width=model.doorWidth/model.parts[i].w;
     const edge=t=>ring[0].map((v,j)=>v+t*(ring[1][j]-v));
     drawLine([edge(.5-width/2),edge(.5+width/2)],'#fff',3.2);
     drawLine([edge(.5-width/2),edge(.5+width/2)],pal.ink,1.1);
   }
 }
 const busy=[],front=String(labels?.front||'Front').trim().toUpperCase();
 textStyle(10.8,700);
 const title=front.length>25?'FRONT':front;
 const foot=box([w/2,h-18],ctx.measureText(title).width+30,22);
 badge(foot,title+'  ↓','#fff',pal.ink,'#cad6d7');busy.push(foot);
 const feet=[20,10,5,2,1].find(v=>v*zoom/scale<95)||1;
 const span=feet*zoom/scale,rule=box([w-20-span/2,22],span+24,28);
 badge(rule,'','rgba(255,255,255,.88)',pal.ink);
 ctx.fillStyle=pal.ink;ctx.fillText(feet+' ft',rule.p[0],18);
 drawLine([[w-20-span,26],[w-20,26]],pal.ink,2.6);
 drawLine([[w-20-span/2,26],[w-20,26]],'#8a9daa',2.6);busy.push(rule);

 const inlets=[];
 for(const inlet of context&&civil?.inlets||[]){
   const points=inlet.poly?.length>=3?inlet.poly:[inlet.a,inlet.b];
   if(!points.every(p=>p?.every(finite)))continue;
   const path=points.map(screen);
   if(!visible(path))continue;
   const id=String(inlet.id??'unlabeled'),hit=hits.includes(id),close=near.some(n=>n.id===id);
   const ink=hit?'#b01c31':close?'#945014':'#1b5775';
   const [[x1,x2],[y1,y2]]=extent(path);
   const at=[(x1+x2)/2,(y1+y2)/2];
   const closed=path.length>2;
   drawLine(path,'#fff',closed?4.5:7,[],closed);
   drawLine(path,ink,closed?2:4,[],closed,closed?ink:null);
   if(inlet.a&&inlet.b)drawLine([screen(inlet.a),screen(inlet.b)],hit?'#fc8d86':close?'#fac56c':'#69d2ee',1.7);
   busy.push(box(at,x2-x1+6,y2-y1+6));
   inlets.push({id,at,ink,hit,close});
 }
 // Reserve inlet labels before the contour and elevation labels. A conflict
 // gets first pick so the reason shown beside the plan stays easy to locate.
 textStyle(11,700);
 for(const {id,at,ink,hit,close} of inlets.sort((a,b)=>Number(b.hit)-Number(a.hit)||Number(b.close)-Number(a.close))){
   const label='Inlet '+id,width=ctx.measureText(label).width+12;
   for(const [dx,dy] of [[0,26],[0,-26],[width/2+19,0],[-width/2-19,0],[0,43],[0,-43]]){
     const rect=box([at[0]+dx,at[1]+dy],width,19);
     if(!inside(rect)||overlaps(rect)||busy.some(a=>clash(a,rect,2))||!hit&&overDrive(rect))continue;
     drawLine([at,rect.p],ink,1);
     badge(rect,label,hit||close?ink:'#fff',hit||close?'#fff':ink,hit||close?'#fff':ink);
     busy.push(rect);break;
   }
 }

 const marks=corners.map(({point,z},index)=>({at:screen(point),z,index})).filter(m=>!context||m.index===focus);
 if(low&&high&&high.z-low.z>.004){
   for(const [kind,item] of [['low',low],['high',high]]){
     const at=screen(item.point);
     const same=marks.find(m=>finite(m.z)&&Math.abs(m.z-item.z)<.000001&&gap(m.at,at)<.01);
     if(same)same.kind=kind;else marks.push({at,z:item.z,kind,index:-1});
   }
 }
 // Elevation tags prefer an unobstructed position just outside the footprint.
 // Reserve space for all markers before placing any text.
 const occupied=marks.map(m=>box(m.at,12,12)),placed=[];
 textStyle(13.2,700);
 for(const mark of marks.slice().sort((a,b)=>Number(!!b.kind)-Number(!!a.kind))){
   const {at,z,kind}=mark,[x,y]=at;
   const text=(kind?kind.toUpperCase()+'  ':'')+(finite(z)?z.toFixed(2)+'′':'—');
   const width=ctx.measureText(text).width+14,height=25;
   let best=null,cost=Infinity;
   for(const offset of [13,23,36,53,74,100,132,172])for(let k=0;k<16;k++){
     const dx=Math.cos(k*Math.PI/8),dy=Math.sin(k*Math.PI/8);
     const reach=Math.min(width/2/Math.abs(dx),height/2/Math.abs(dy))+offset;
     const rect=box([x+dx*reach,y+dy*reach],width,height);
     if(!inside(rect)||busy.some(a=>clash(rect,a,4))||occupied.some(a=>clash(rect,a,1)))continue;
     const obstruction=placed.some(m=>crosses(m.at,m.rect.p,rect)||crosses(at,rect.p,m.rect))||
        occupied.some(o=>o.p!==at&&crosses(at,rect.p,o));
     const score=offset+(k%4?6:0)+(overlaps(rect)?81:overDrive(rect)?69:0)+(obstruction?160:0)-gap(rect.p,[w/2,h/2])*.035;
     if(score<cost){cost=score;best=rect;}
   }
   if(!best)continue;
   busy.push(best);placed.push({...mark,rect:best,text});
 }
 for(const {at,rect,kind} of placed){
   drawLine([at,rect.p],'#fff',3);
   drawLine([at,rect.p],pal[kind]||pal.ink,1.2);
 }
 for(const {rect,kind,text,index,z} of placed){
   const active=index>=0&&index===focus;
   badge(rect,text,pal[kind]||(active?pal.accent:'#fff'),kind||active?'#fff':finite(z)?pal.ink:'#677686',kind||active?'#fff':'#afbfca');
 }
 for(const {at,kind,index} of marks){
   if(index>=0&&index===focus){dot(at,10,'#fff');dot(at,8.5,pal.accent);}
   dot(at,kind?6:4.5,'#fff');dot(at,kind?4.6:3.1,pal[kind]||pal.ink);
 }
 busy.push(...occupied);
 for(const i of order.slice().reverse()){
   const k=model.parts[i].kind,p=plan[i],name={body:'Foundation',garage:'Garage',porch:'Porch'}[k];
   if(!name)continue;
   textStyle(k==='body'?14:12,700);
   const width=ctx.measureText(name).width+12;
   if(width>gap(p[0],p[1])||gap(p[0],p[3])<24)continue;
   const center=p[0].map((v,j)=>v+(p[1][j]-v)*.5+(p[3][j]-v)*(k==='body' ? .62:.5));
   const rect=box(center,width,21);
   if(busy.some(a=>clash(a,rect,2)))continue;
   badge(rect,name,'rgba(255,255,255,.82)',k==='porch'?'#08574f':pal.ink);busy.push(rect);
 }
 textStyle(11,650);
 for(const [z,{spots}] of [...levels].sort(([a],[b])=>Number(Number.isInteger(b))-Number(Number.isInteger(a)))){
   const text=String(z),width=ctx.measureText(text).width+9;
   let best=null,cost=Infinity;
   for(const p of spots){
     const rect=box(p,width,16);
     if(!inside(rect)||busy.some(a=>clash(a,rect,6)))continue;
     if(placed.some(m=>crosses(m.at,m.rect.p,rect)))continue;
     const score=(overlaps(rect)?100:overDrive(rect)?87:0)+Math.abs(gap(p,[w/2,h/2])-w*(context ? .27:.33));
     if(score<cost){cost=score;best=rect;}
   }
   if(best){badge(best,text,'#fff9e9','#745525');busy.push(best);}
 }
 ctx.restore();
 const sheet=([x,y])=>{
   const u=(x/unit-w/2)/zoom+(l+r)/2,v=(y/unit-h/2)/zoom+(t+b)/2;
   return [u*c-v*s,u*s+v*c];
 };
 return {corners,low,high,interval,sheet,hasInlets:inlets.length>0,hasWater:waters.length>0};
}

return {drawGrades: drawGrades};
})();

// takeoff-grade-search.mjs
const __acf56_24 = (() => {
const scenario = __acf56_25;
const makeFrame = __acf56_26;
const exclude = __acf56_27;
const dist = __acf56_28;
const chordBearing = __acf56_29;
const streetBearing = __acf56_30;
const evaluateFit = __acf56_31;
const relief = __acf56_15.relief;
const drivewayAccess = __acf56_12.drivewayAccess;
const ruleStatus = __acf56_11.ruleStatus;
const inside = __acf56_32;
// Explore both garage hands independently. Placement is local to this preview.
// Depth means distance into the parcel along a rotated model axis, in feet.






const rad=Math.PI/180;
const wrap=a=>a-360*Math.floor((a+180)/360);
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));

// Corners can bound the range from below, never certify a placement. A winner
// always gets the complete R63 cell clipping and setback evaluation.
function bounds(grid){
 const {w,h,proposed,point}=grid;
 return function competitive(rings,limit){
   let low=Infinity,high=-Infinity;
   for(const ring of rings)for(const corner of ring){
     const [u,v]=point(corner),x=Math.floor(u),y=Math.floor(v);
     if(x<0||x+1>=w||y<0||y+1>=h)continue;
     const i=y*w+x,a=u-x,b=v-y;
     const z=(proposed[i]*(1-a)+proposed[i+1]*a)*(1-b)+(proposed[i+w]*(1-a)+proposed[i+w+1]*a)*b;
     if(!Number.isFinite(z))continue;
     low=Math.min(low,z);high=Math.max(high,z);
     if(high-low>limit+1e-8)return false;
   }
   return true;
 };
}

// Three R63 straight approach rays, plus each door jamb when width is known.
// The local front points in -Y, so the first edge must be primary frontage.
function reachesFront(frame,x,y,garage,rays){
 if(!garage)return true;
 for(const off of rays){
   const u=x+garage.cx+off,v=y+garage.y;
   let nearest=Infinity,front=false;
   for(const e of frame.edges){
     if(u<e.ax||u>e.bx||e.dx<1e-10)continue;
     const d=v-e.ay-(u-e.ax)*e.slope;
     if(d>=0&&d<nearest){nearest=d;front=e.role==='front';}
   }
   if(!front||nearest<=5)return false;
 }
 return true;
}

// Test the straight door-width projection against an in-parcel easement.
// Transform the polygon to house axes and clip each edge to the approach
// strip. Touching counts as overlap. A curved route needs separate review.
function avoidsDrive(polygon,pose,garage,door,scale){
 const a=pose.angle*rad,c=Math.cos(a)*scale,s=Math.sin(a)*scale;
 let x,y;
 for(let i=polygon.length-1;i>=-1;i--){
   const p=polygon[i<0?polygon.length-1:i],dx=p[0]-pose.origin[0],dy=p[1]-pose.origin[1];
   const u=c*dx+s*dy-garage.cx,v=s*dx-c*dy-garage.y;
   const r=door/2+1e-7;
   if(Math.abs(u)<=r&&v<=1e-7)return false;
   if(i<polygon.length-1&&x!==u){
     for(const side of [-r,r]){
       const t=(side-u)/(x-u);
       if(t>=0&&t<=1&&v+t*(y-v)<=1e-7)return false;
     }
   }
   x=u;y=v;
 }
 return true;
}

async function searchGrades({lot,scale,model,sample,poses=[],limit=3,civil,noSlab=false,type,approachWidth=model.doorWidth,signal,onProgress}){
 const hands=model.parts.length===1?[false]:[false,true];
 const check=()=>{if(signal?.aborted)throw new DOMException('Search cancelled','AbortError');};
 check();
 if(ruleStatus(noSlab,type||'Unspecified')||!sample?.grid?.proposed||!sample.grid.existing||typeof sample.grid.point!=='function'||typeof sample.grid.contains!=='function'||
    (sample.grid.scale!=null&&Math.abs(sample.grid.scale-scale)>1e-5))
   return hands.map(()=>({pose:null,checked:0}));
 const bearing=streetBearing(lot,scale),grid=sample.grid;
 const memo=new Map(),surface={grid:{...grid,contains(x,y){
   const key=y*grid.w+x;
   if(!memo.has(key))memo.set(key,grid.contains(x,y));
   return memo.get(key);
 }}};
 const competitive=bounds(grid),out=[];
 let last=performance.now();
 async function pause(fraction){
   check();onProgress?.(fraction);
   await new Promise(r=>setTimeout(r,0));
   check();last=performance.now();
 }
 for(const reverse of hands){
   const ctx=scenario(lot,scale,model,reverse),{boxes,width,depth,f}=ctx;
   const chord=chordBearing(lot,f),target=wrap(bearing-chord),prior=poses[+reverse];
   let checked=0;
   const garage=boxes.find(b=>b.kind==='garage');
   const offset=garage?Math.min(5,(model.doorWidth||garage.w)*.32):0;
   const rays=[-offset,0,offset];
   if(garage&&Number.isFinite(model.doorWidth)&&model.doorWidth>0)rays.push(-model.doorWidth/2,model.doorWidth/2);
   if(approachWidth>model.doorWidth)rays.push(-approachWidth/2,approachWidth/2);
   const driveModel=approachWidth>model.doorWidth?{...model,doorWidth:approachWidth}:model;
   // The inlet check uses the entire approach. Waterline crossings are annotations
   // and never influence the candidate set or its ranking.
   const checkInlets=!!(garage&&civil&&model.doorWidth>0);
   const best=[null,null,null]; // preferred, deeper, 1 ft front
   let aligned=null;
   const bins=best.map(()=>new Map());
   // Within a thousandth of a foot, favour street alignment and less motion.
   const cost=c=>Math.round(c.range*1000);
   const better=(c,a)=>!a||c.unverified<a.unverified||c.unverified===a.unverified&&
     (cost(c)<cost(a)||cost(c)===cost(a)&&c.tie<a.tie);
   function closer(c,a){
     return c.range<limit&&Number(c.range.toFixed(2))<limit&&(!a||c.unverified<a.unverified||c.unverified===a.unverified&&
       (Math.abs(c.turn-target)<Math.abs(a.turn-target)-1e-8||
       Math.abs(c.turn-target)<=Math.abs(a.turn-target)+1e-8&&better(c,a)));
   }
   function consider(frame,x,y,knownPose){
     if(!reachesFront(frame,x,y,garage,rays))return;
     const turn=frame.angle-chord;
     let front=Infinity;
     for(const e of frame.edges)if(e.role==='front')front=Math.min(front,dist(x,y,boxes,e)-e.d);
     const band=+(front>1.000001),bucket=Math.round(turn/7);
     const full=!band&&front>=.999999;
     const pose=knownPose||frame.pose(x,y);
     const groups=full?[0,2]:[band];
     const aim=!band&&(!aligned||aligned.unverified||Math.abs(turn-target)<=Math.abs(aligned.turn-target)+1e-8);
     let ceiling=aim?limit:0;
     for(const b of groups){
       const prev=bins[b].get(bucket);
       ceiling=Math.max(ceiling,prev&&!prev.unverified?prev.range:Infinity);
     }
     checked++;
     const rings=boxes.map(b=>[frame.pose(x+b.x,y+b.y).origin,frame.pose(x+b.x2,y+b.y).origin,
         frame.pose(x+b.x2,y+b.y2).origin,frame.pose(x+b.x,y+b.y2).origin]);
     if(Number.isFinite(ceiling)&&!competitive(rings,ceiling+.001))return;
     const range=relief({fits:true,rings},scale,surface)?.proposed;
     if(!Number.isFinite(range))return;
     const tie=Math.abs(turn-target)*1000+Math.abs(front-1)+(prior?Math.hypot(pose.origin[0]-prior.origin[0],pose.origin[1]-prior.origin[1])*scale*.001:0);
     const c={pose,x,y,turn,range,tie,unverified:0};
     if(!(aim&&closer(c,aligned))&&!groups.some(b=>better(c,bins[b].get(bucket))))return;
     const fit=evaluateFit(lot,scale,model,reverse,pose);
     if(!fit.fits||fit.rows.some(r=>r.clearance<(r.role==='front'? .500001 : .999999)))return;
     if(checkInlets){
       const access=drivewayAccess(civil,lot,scale,driveModel,fit,pose);
       if(access.blocked||!access.drive)return;
       // A wider drive is a separate sensitivity study. Only report this
       // extra space if the entire widened apron reaches a checked curb.
       if(approachWidth>model.doorWidth&&access.status!=='clear')return;
       c.unverified=+(access.status!=='clear');
       if(!(aim&&closer(c,aligned))&&!groups.some(b=>better(c,bins[b].get(bucket))))return;
     }
     const exact=relief(fit,scale,surface);
     if(!exact)return;
     c.range=exact.proposed;
     for(const b of groups){
       if(better(c,bins[b].get(bucket)))bins[b].set(bucket,c);
       if(better(c,best[b]))best[b]=c;
     }
     if(aim&&closer(c,aligned))aligned=c;
   }
   function sweep(frame,x,focus,step){
     let {u,v,apex}=frame;
     if(apex){
       const t=1-apex.nx*x-apex.base;
       if(apex.ny< -1e-10)v=Math.min(v,t/apex.ny);
       else if(apex.ny>1e-10)u=Math.max(u,t/apex.ny);
       else if(t>1e-8)return;
     }
     if(u>v+1e-8)return;
     const open=[u,v];
     for(const e of frame.edges)for(const b of boxes){
       exclude(open,x,b,e,e.d+(e.role==='front'? .501:1));
       if(!open.length)return;
     }
     for(let i=0;i<open.length;i+=2){
       const lo=open[i],hi=open[i+1],mid=(lo+hi)/2;
       if(!boxes.every(b=>inside([x+b.cx,mid+b.cy],frame.p)))continue;
       const inner=[lo,hi];
       for(const e of frame.edges)if(e.role==='front')for(const b of boxes)exclude(inner,x,b,e,e.d+1);
       const ys=new Set([lo,hi,...inner]);
       if(focus!=null){
         for(const dy of [-step,0,step])ys.add(clamp(focus+dy,lo,hi));
       }else{
         const n=Math.min(20,Math.ceil((hi-lo)/3));
         for(let k=1;k<n;k++)ys.add(lo+(hi-lo)*k/n);
       }
       for(const y of ys)consider(frame,x,y);
     }
   }
   const turns=new Set([clamp(target,-55,55),0]);
   if(prior?.origin&&Number.isFinite(prior.angle)){
     const turn=wrap(prior.angle-chord);
     if(Math.abs(turn)<=55.000001){
       const a=prior.angle*rad,c=Math.cos(a),s=Math.sin(a);
       const u=(prior.origin[0]-f.origin[0])*scale,v=(prior.origin[1]-f.origin[1])*scale;
       consider(makeFrame(lot,scale,ctx,chord+turn),u*c+v*s,u*s-v*c,prior);
       turns.add(turn);
     }
   }
   for(let i=1;i<=55;i++)for(const sign of [-1,1])turns.add(i*sign);
   let pass=0;
   for(const turn of turns){
     const frame=makeFrame(lot,scale,ctx,chord+turn);
     if(frame.h>=frame.l&&frame.v>=frame.u){
       const n=Math.max(1,Math.min(180,Math.ceil((frame.h-frame.l)/.8)));
       for(let j=0;j<=n;j++){
         sweep(frame,frame.l+(frame.h-frame.l)*j/n);
         if(performance.now()-last>14)await pause((+reverse+.7*(pass+j/n)/turns.size)/hands.length);
       }
     }
     pass++;
   }
   // Revisit distinct angle bands. Reproject each trial's center so rotation
   // doesn't implicitly slide it around the frontage origin.
   const seeds=bins.flatMap(m=>[...m.values()].sort((a,b)=>a.unverified-b.unverified||a.range-b.range).slice(0,4).map(start=>({m,start})));
   if(aligned)seeds.push({start:aligned});
   for(let k=0;k<seeds.length;k++){
     const {m,start}=seeds[k];
     let base=start;
     for(let i=0;i<12;i++){
       const step=2**(-Math.floor(i/2));
       const {x,y,turn}=base;
       for(const off of [-step,0,step]){
         if(Math.abs(turn+off)>55.000001)continue;
         const a=off*rad,c=Math.cos(a),s=Math.sin(a);
         const nx=(x+width/2)*c-(y+depth/2)*s-width/2,ny=(x+width/2)*s+(y+depth/2)*c-depth/2;
         const frame=makeFrame(lot,scale,ctx,chord+turn+off);
         for(const dx of [-step,0,step])sweep(frame,nx+dx,ny,step*2);
         if(m){
           const trial=m.get(Math.round((turn+off)/7));
           if(trial&&better(trial,base))base=trial;
         }else base=aligned;
         if(performance.now()-last>14)await pause((+reverse+.7+.3*(k+i/12)/seeds.length)/hands.length);
       }
     }
   }
   const [front,deeper,one]=best;
   const row=front?{pose:front.pose,range:front.range,checked}:{pose:null,checked};
   if(deeper&&(!front||deeper.unverified<front.unverified||deeper.range<front.range-.001))row.other={pose:deeper.pose,range:deeper.range};
   if(one)row.comfortable={pose:one.pose,range:one.range};
   if(aligned)row.aligned={pose:aligned.pose,range:aligned.range};

   out.push(row);
 }
 check();onProgress?.(1);
 return out;
}

return {avoidsDrive: avoidsDrive, searchGrades: searchGrades};
})();

// takeoff-grade-view.mjs
const __acf56_19 = (() => {
const drivewayAccess = __acf56_12.drivewayAccess;
const ruleStatus = __acf56_11.ruleStatus;
const waterNote = __acf56_11.waterNote;
const inside = __acf56_20;
const drawGrades = __acf56_21.drawGrades;
const searchGrades = __acf56_24.searchGrades;
const avoidsDrive = __acf56_24.avoidsDrive;
const relief = __acf56_15.relief;
const evaluateFit = __acf56_33;
const streetBearing = __acf56_34;
const scenario = __acf56_35;
// All adjustments live here until the user previews one in Custom lot fits.








const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const arc=a=>a-360*Math.floor((a+180)/360);
const feet=n=>Number.isFinite(n)?n.toFixed(2)+' ft':'—';
const angle=n=>Math.abs(n)<.05?'0°':(n<0?'−':'+')+Math.abs(n).toFixed(1)+'°';
const width=m=>Math.max(...m.parts.map(p=>p.x+p.w));
const depth=m=>Math.max(...m.parts.map(p=>p.y+p.d));
const center=(m,p,s)=>{
 const a=p.angle*Math.PI/180,c=Math.cos(a)/(2*s),t=Math.sin(a)/(2*s);
 return [p.origin[0]+width(m)*c+depth(m)*t,p.origin[1]+width(m)*t-depth(m)*c];
};
// Approximate 16 ft waterline strip traced on C-4 and registered to C-3.
// Require the verified plan and the original Lot 59 frontage geometry.
function water(sample,lot){
 const p=lot.points;
 if(!sample?.grid?.berkley59||p.length!==14)return null;
 const refs=[[0,1187.0313,796.9868],[3,1176.4146,789.4582],[9,1146.9516,788.7069],[11,1254.0508,698.6475]];
 if(!refs.every(([i,x,y])=>Math.hypot(p[i][0]-x,p[i][1]-y)<.02))return null;
 return [[1173.82541,788.41888],[1175.5054,782.44894],[1186.60532,785.50891],[1184.14536,794.35885],p[1],p[2],p[3]];
}
function gradeAccess(sample,lot,scale,model,k,fit,pose,driveway,civil=null){
 const access=drivewayAccess(civil,lot,scale,model,fit,pose);
 const projection=!civil&&driveway?.(lot,scale,model,fit,pose,null,true);
 const drive=access.drive||projection?.drive,endGap=access.endGap??projection?.endGap;
 const easement=!civil?.water?.length&&water(sample,lot);
 const garage=easement&&drive&&scenario(lot,scale,model,!!k).boxes.find(b=>b.kind==='garage');
 const crosses=!!(access.water?.length||garage&&model.doorWidth&&!avoidsDrive(easement,pose,garage,model.doorWidth,scale));
 return {...access,crosses,drive,endGap};
}
function markup(){
 return `<div class="gf-layout">
  <div class="gf-head"><div><small data-g="project"></small><h2 id="gf-title"></h2></div>
   <button data-g="done" autofocus>Done</button></div>
  <div class="gf-grid">
   <div class="gf-plan">
    <div class="gf-mode"><b data-g="caption"></b><div><button data-g="detail">Footprint</button><button data-g="context">Full lot</button></div></div>
    <div class="gf-stage"><canvas aria-label="Proposed contours, high and low points and exterior corner elevations" role="img"></canvas></div>
    <div class="gf-move" data-g="move" hidden><span>Drag the house or twist with two fingers</span><button data-g="undo" disabled>Undo</button></div>
    <div class="gf-key" data-g="key"></div>
    <div class="gf-strip"><div>Low<b data-g="low"></b></div><div>Proposed range<b data-g="range"></b></div><div>High<b data-g="high"></b></div></div>
   </div>
   <div class="gf-side">
    <div class="gf-scroll">
     <div class="gf-intro"><h3>Compare placements</h3><p data-g="dim"></p></div>
     <div class="gf-matrix" data-g="matrix"></div>
     <button class="gf-primary" data-g="find">Find lower range</button>
     <div class="gf-progress" data-g="progress" hidden><progress max="1" value="0"></progress><button data-g="cancel">Stop</button></div>
     <p role="status" data-g="status"></p>
     <div data-g="report"></div>
     <details class="gf-corners"><summary data-g="count">Corner elevations</summary>
      <p>Clockwise from the back left of the rearmost section. Tap a corner to locate it.</p><div data-g="corners"></div></details>
     <details><summary>How this is measured</summary>
      <p>Estimated elevations in feet from the proposed surface registered to C-9. The lines interpolate the 5 ft grid. White areas lack complete coverage.</p>
      <p>The range spans the entire selected footprint, including any high or low between corners. Separate section ranges share the same placement. Values round independently. Slab thickness and fill quantities require a separate assessment.</p>
      <p>The search samples shifts and turns up to 55° either way from the frontage chord. It checks the full outline and at least 1 ft beyond side and rear setbacks. Standard placements keep over 6 in and up to 1 ft beyond the front setback. Deeper options need review.</p>
      <p>Garage projections use the door width. A driveway touching a mapped inlet blocks that placement. A waterline crossing adds a note only. The end gap is measured at the property line to the nearest end of the assigned frontage. Check the plat, easements, access and final grading before siting. Results are preliminary and a search may miss a better location.</p>
     </details>
    </div>
    <div class="gf-foot"><button class="gf-primary" data-g="apply"></button><small data-g="hint"></small></div>
   </div>
  </div>
 </div>`;
}
function openGradeView({project,lot,model,sample,scale,turn,poses,type,labels,civil=null,noSlab=false,omitPorch,driveway,apply,fromCommunity=false}){
 const d=document.createElement('dialog');
 d.className='gf-view';d.setAttribute('aria-labelledby','gf-title');d.innerHTML=markup();
 document.body.appendChild(d);
 const $=key=>d.querySelector('[data-g="'+key+'"]');
 const canvas=d.querySelector('canvas'),stage=d.querySelector('.gf-stage');
 const hasPorch=model.parts.some(p=>p.kind==='porch'),hasGarage=model.parts.some(p=>p.kind==='garage');
 const restriction=ruleStatus(noSlab,type||'Unspecified'),restricted=!!restriction;
 const easement=!civil?.water?.length&&water(sample,lot),bearing=streetBearing(lot,scale);
 const limit=type==='Slab'&&Number.isFinite(project.communitySlabLimit)&&project.communitySlabLimit>0?project.communitySlabLimit:0;
 const names=poses.length>1?['Per plan','Reverse']:['Box'];
 const groups={manual:'Adjusted',start:'Current',comfortable:'1 ft front',best:'6–12 in front',aligned:'Smaller angle',other:'Deeper',room:'Drive space'};
 let context=false,focus=-1,chosen='start',hand=turn,current,controller=null,done=false;
 const obs=new ResizeObserver(paint);
 let screenPoint=null,action=null,raf=0;
 const fingers=new Map(),undo=[];
 const halt=()=>{cancelAnimationFrame(raf);raf=0;action=null;fingers.clear();};
 function close(){
  if(done)return;
  done=true;halt();controller?.abort();obs.disconnect();if(d.open)d.close();
  canvas.width=canvas.height=1;d.remove();document.body.classList.remove('gf-lock');
 }
 function measure(pose,k){
  const fit=evaluateFit(lot,scale,model,!!k,pose),terrain=relief(fit,scale,sample);
  const front=fit.rows.find(y=>y.role==='front')?.clearance;
  const access=gradeAccess(sample,lot,scale,model,k,fit,pose,driveway,civil);
  const review=hasGarage&&fit.fits&&access.status!=='clear'&&!access.blocked;
  const other=fit.rows.filter(y=>y.role!=='front').map(y=>y.clearance);
  const standard=fit.fits&&front>.500001&&front<=1.000001&&other.every(n=>n>=.999999);
  return {fit,pose,k,terrain,range:terrain?.proposed,front,standard,...access,review,offset:arc(pose.angle-bearing)};
 }
 const data={start:poses.map(measure)};
 const position=e=>{
  const r=canvas.getBoundingClientRect();
  return screenPoint([(e.clientX-r.left)*canvas.width/r.width,(e.clientY-r.top)*canvas.height/r.height]);
 };
 function pair(){
  const [a,b]=fingers.values();
  return {center:[(a[0]+b[0])/2,(a[1]+b[1])/2],angle:Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI};
 }
 function setManual(v){
  data.manual??=poses.map(()=>null);
  data.manual[hand]=v;select('manual',hand);
 }
 function adjust(){
  raf=0;
  if(!action||!context||done)return;
  const {start,base}=action;
  let pose=base.pose;
  if(fingers.size===1){
   const pt=fingers.values().next().value;
   if(!action.changed&&Math.hypot(pt[0]-start[0],pt[1]-start[1])*scale<.15)return;
   pose={angle:pose.angle,origin:pose.origin.map((v,i)=>v+pt[i]-start[i])};
  }else if(fingers.size===2){
   const change=arc(pair().angle-start.angle);
   if(!action.changed&&Math.abs(change)<1.8)return;
   const a=center(model,pose,scale),b=center(model,{...pose,angle:pose.angle+change},scale);
   pose={angle:pose.angle+change,origin:pose.origin.map((v,i)=>v+a[i]-b[i])};
  }else return;
  action.changed=true;setManual(measure(pose,hand));
 }
 canvas.onpointerdown=e=>{
  if(!context||!screenPoint||controller||e.button!==0||fingers.size>=2)return;
  const p=position(e);
  try{canvas.setPointerCapture(e.pointerId);}catch{}
  fingers.set(e.pointerId,p);
  const initial=action?.base||current,group=action?.group||chosen;
  const start=fingers.size===1?p:pair();
  if(fingers.size===2&&action?.changed)selectPrior(action);
  action=initial.fit.rings.some(r=>inside(start.center||start,r))?{start,base:initial,group}:null;
 };
 function selectPrior({group,base}){
  if(group==='manual')setManual(base);
  else{if(data.manual)data.manual[hand]=null;if(!data.manual?.some(Boolean))delete data.manual;select(group,base.k);}
 }
 canvas.onpointermove=e=>{
  if(!action||!fingers.has(e.pointerId))return;
  fingers.set(e.pointerId,position(e));if(!raf)raf=requestAnimationFrame(adjust);
 };
 canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>{
  if(!fingers.has(e.pointerId))return;
  cancelAnimationFrame(raf);raf=0;
  if(action&&e.type==='pointerup'){
   fingers.set(e.pointerId,position(e));adjust();
   if(action.changed){if(undo.length>=30)undo.shift();undo.push(action);$('undo').disabled=false;}
  }else if(action?.changed)selectPrior(action);
  halt();
 };
 $('undo').onclick=()=>{if(undo.length)selectPrior(undo.pop());};

 const big=n=>limit&&+n.toFixed(2)>=limit;
 const value=v=>v?.range!=null?feet(v.range):v?.fit.fits?'No data':v?'Conflict':'—';
 const usable=v=>!!(apply&&v.fit.fits&&!restricted&&!v.blocked);
 const rank=v=>(v.review?2:0)+(v.standard?0:1);
 const inletNames=v=>(v.hits.length>1?'Inlets ':'Inlet ')+v.hits.join(', ');
 const fmtClear=n=>Math.abs(n-.5)<.005&&Math.abs(n-.5)>1e-6?n.toFixed(3)+' ft':feet(n);
 function matrix(){
  const table=$('matrix');
  table.style.setProperty('--gf-count',names.length);
  table.innerHTML='<span>Range</span>'+names.map(n=>'<b>'+n+'</b>').join('')+
   Object.entries(data).map(([name,items])=>'<span>'+groups[name]+'</span>'+names.map((n,i)=>{
    const v=items[i],current=chosen===name&&hand===i;
    if(!v)return '<b>—</b>';
    const status=restricted?'No slab':v.blocked?'Inlet conflict':v.review?'Check drive':'';
    const tone=restricted||v.blocked||!v.fit.fits?'gf-blocked-choice':v.review||v.range==null||big(v.range)?'gf-over':'';
    return '<button data-choice="'+name+'" data-hand="'+i+'" aria-label="'+groups[name]+', '+n+', '+value(v)+(status?', '+status:'')+'" aria-pressed="'+current+'" class="'+tone+'">'+value(v)+(status?'<small>'+status+'</small>':'')+'</button>';
   }).join('')).join('');
 }
 function paint(){
  if(done||!current||!d.open)return;
  const w=stage.clientWidth,h=stage.clientHeight;
  if(!w||!h)return;
  const density=Math.min(2.5,Math.max(1.5,window.devicePixelRatio||1),3900/Math.max(w,h));
  const W=Math.round(w*density),H=Math.round(h*density);
  if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H;}
  const {pose,fit,drive}=current;
  const drawn=drawGrades(canvas,{lot,scale,model,pose,fit,reverse:!!hand,sample,focus,labels,context,drive:model.doorWidth?drive:null,easement,civil,hits:current.hits,near:current.near});
  screenPoint=drawn.sheet;
  const link=$('report').querySelector('[data-access]');if(link)link.textContent=context?'See footprint':'See full lot';
  $('move').hidden=!context;
  canvas.classList.toggle('gf-live',context);
  $('detail').setAttribute('aria-pressed',String(!context));$('context').setAttribute('aria-pressed',String(context));
  $('key').innerHTML='<span>'+drawn.interval+' ft contours</span><span>Buildable limit</span>'+
   (context&&drive&&model.doorWidth?'<span class="gf-drive'+(current.blocked?' gf-hit':'')+'">'+esc(model.doorWidth)+' ft drive study</span>':'')+
   (context&&drawn.hasInlets?'<span class="gf-inlet'+(current.blocked?' gf-hit':current.near?.length?' gf-near':'')+'">'+(current.blocked?'Inlet conflict':current.near?.length?'Check inlet':'Inlet')+'</span>':'')+
   (context&&drawn.hasWater?'<span class="gf-water">Waterline easement</span>':'')+
   (!context?'<span class="gf-node">Corners · ft</span>':'');
  $('count').textContent='Corner elevations ('+drawn.corners.length+')';
  const html=drawn.corners.map(({z},i)=>'<button data-corner="'+i+'" aria-pressed="'+(i===focus)+'"><small>'+(i+1)+'</small>'+feet(z)+'</button>').join('');
  if($('corners').innerHTML!==html)$('corners').innerHTML=html;
 }
 function select(group,k){
  chosen=group;hand=k;focus=-1;current=data[group][k];
  const {fit,pose,terrain,range,front,standard,offset,drive,crosses,endGap}=current;
  $('undo').disabled=group!=='manual'||!undo.length;
  d.classList.toggle('gf-invalid',!fit.fits||restricted||current.blocked);
  const start=data.start[k],diff=start.range-range;
  $('caption').textContent=names[k]+' · '+angle(offset)+' from street';
  $('low').textContent=feet(terrain?.low?.z);$('high').textContent=feet(terrain?.high?.z);$('range').textContent=feet(range);
  const section=porch=>relief({...fit,rings:fit.rings.filter((_,i)=>(model.parts[i].kind==='porch')===porch)},scale,sample)?.proposed;
  const issues=[];
  if(!fit.fits)issues.push('The footprint crosses a lot line or setback.');
  else if(!terrain)issues.push('Incomplete coverage. The full range is unknown.');
  if(fit.fits&&!standard)issues.push(front>1.000001?feet(front)+' past the front setback. Review the deeper placement.':'Check the clearance buffers.');
  if(front>.500001&&front<.6)issues.push('Front buffer is close to 6 in.');
  const warning=restricted?restriction:current.blocked?inletNames(current)+' · Driveway blocked. Move the house or try the other orientation.':'';
  const waterText=waterNote(current)||'Driveway crosses the 16 ft waterline easement (C-4).';
  const showAccess='<button data-access>'+(context?'See footprint':'See full lot')+'</button>';
  if(lot.yardEdgesUncertain)issues.push('Confirm inferred yards on the plat.');
  if(lot.roles.includes('street'))issues.push('Check the corner sight easement.');
  if(drive&&model.doorWidth&&Number.isFinite(endGap)&&endGap<2)issues.push('Drive edge at the property line is '+feet(endGap)+' from the nearest frontage end.');
  const [a,b]=center(model,start.pose,scale),[x,y]=center(model,pose,scale);
  const delta=arc(pose.angle-start.pose.angle);
  const comparison=Number.isFinite(diff)&&group!=='start'?Math.abs(diff)<.005?'Same range':feet(Math.abs(diff))+(diff>0?' less':' more')+' than starting '+names[k].toLowerCase():'';
  const near=limit&&terrain&&!big(range)&&limit-range<.1;
  const flag=terrain&&limit?(big(range)?'Slab cost review · '+limit+' ft trigger':near?'Only '+feet(limit-range)+' below '+limit+' ft · Check grades':'Below '+limit+' ft · '+feet(limit-range)+' margin'):'';
  const callout=flag||comparison;
  const blocked=restricted||current.blocked||!fit.fits,check=current.review&&!restricted;
  const accessLink=!!(drive&&model.doorWidth);
  $('report').innerHTML=(restricted?'<div class="gf-note gf-blocked" data-reason="noslab">'+esc(restriction)+'</div>':'')+
   (current.blocked?'<div class="gf-note gf-blocked" data-reason="inlet"><strong>'+esc(inletNames(current))+' · Driveway blocked</strong><br>Move the house or try the other orientation.'+showAccess+'</div>':'')+
   (check?'<div class="gf-note gf-check"><strong>Review driveway access</strong><br>'+esc(current.reason||'The inlet check is incomplete.')+(crosses?'':showAccess)+'</div>':'')+
   (callout?'<div class="gf-result'+(blocked||check?' gf-neutral':terrain&&(big(range)||near)?' gf-warn':'')+'"><strong>'+callout+'</strong>'+(flag&&comparison?'<p>'+comparison+'</p>':'')+'</div>':'')+
   (crosses?'<div class="gf-note gf-water-note">'+esc(waterText)+(current.blocked?'':showAccess)+'</div>':'')+
   (issues.length?'<div class="gf-note">'+issues.join(' ')+'</div>':'')+
   (group==='room'?'<p class="gf-shift">Also checked 2 ft of extra room on each side of the drive.</p>':'')+
   (accessLink&&Number.isFinite(endGap)&&endGap>=2?'<p class="gf-shift">Drive edge · '+feet(endGap)+' from the nearest frontage end.</p>':'')+
   (group!=='start'?'<p class="gf-shift">Center shifted '+feet(Math.hypot(x-a,y-b)*scale)+' · '+angle(delta)+' turn from '+names[k].toLowerCase()+'</p>':'')+
   (hasPorch&&terrain?'<div class="gf-break"><span>'+(hasGarage?'House + garage':'Without porch')+'<b>'+feet(section(false))+'</b></span><span>Porch alone<b>'+feet(section(true))+'</b></span></div>':'')+
   '<h4>Clearance beyond setbacks</h4><div class="gf-gaps">'+fit.rows.map(r=>'<span>'+esc(r.label)+'<b>'+(fit.inLot?fmtClear(r.clearance):'—')+'</b></span>').join('')+'</div>';
  $('apply').disabled=!usable(current)||!!controller;
  $('hint').textContent=warning||(check?'Review driveway access before saving.':apply?'Preview only until you save the fit.':'Save a foundation in Custom lot fits to adjust it.');
  $('apply').hidden=!apply;
  matrix();paint();
 }
 function useResults(rows){
  for(const key of ['comfortable','best','aligned','other','room']){
   if(key==='aligned'&&!limit)continue;
   const line=rows.map((row,k)=>{
    const item=key==='best'?row:row[key];
    if(!item?.pose)return null;
    const v=measure(item.pose,k);
    if(v.range==null||v.blocked||!v.fit.fits||Math.abs(item.range-v.range)>1e-5||hasGarage&&!v.drive)return null;
    if(!['other','room'].includes(key)&&!v.standard)return null;
    return v;
   });
   if(line.some(Boolean)&&!Object.values(data).some(prev=>line.every((t,i)=>!t||prev[i]&&!prev[i].blocked&&prev[i].review===t.review&&Math.abs(t.range-prev[i].range)<.0001&&Math.abs(t.offset-prev[i].offset)<.001&&Math.abs(t.front-prev[i].front)<.001)))data[key]=line;
  }
  let pick=null;
  for(const key of ['comfortable','best','aligned','other','room']){
   for(const v of data[key]||[]){
    if(!v)continue;
    const score=rank(v);
    if(!pick||score<pick.score||score===pick.score&&v.range<pick.v.range-.005)pick={key,v,score};
   }
  }
  const prior=data.start.filter(t=>t.range!=null&&t.standard&&!t.blocked&&(!hasGarage||t.drive)).sort((a,b)=>rank(a)-rank(b)||a.range-b.range)[0];
  if(pick){
   const {key,v}=pick;
   const keep=prior&&(rank(prior)<rank(v)||rank(prior)===rank(v)&&prior.range<v.range-.00001);
   const shown=keep?prior:v;
   $('status').textContent=(keep?'Kept the current position. ':'')+(shown.review?'Review driveway access. ':'')+(shown.standard?'Front buffer over 6 in to 1 ft':'Deeper placement')+' · Other buffers ≥ 1 ft.';
   select(keep?'start':key,keep?prior.k:v.k);
  }else if(prior&&!prior.review&&(current.blocked||current.review)){
   $('status').textContent='The other orientation clears the mapped inlets.';
   select('start',prior.k);
  }else $('status').textContent='No alternative found with verified grades, clearance and frontage. Try another lot or footprint.';
  d.querySelector('.gf-scroll').scrollTop=0;
 }
 async function find(){
  if(controller||done||restricted)return;
  halt();controller=new AbortController();
  const signal=controller.signal;
  $('find').hidden=true;$('progress').hidden=false;$('apply').disabled=true;
  $('status').textContent='Testing shifts and rotations…';
  const bar=d.querySelector('progress');bar.value=0;
  try{
   const space=!!(civil&&model.doorWidth>0&&model.parts.some(p=>p.kind==='garage'&&p.w>=model.doorWidth+4));
   const rows=await searchGrades({lot,scale,model,sample,poses,civil,noSlab,type,limit,signal,onProgress:v=>bar.value=space?v*.5:v});
   if(space&&!signal.aborted){
    // Extra access sensitivity only. The garage, door and search clearances stay unchanged.
    const wider=await searchGrades({lot,scale,model,sample,poses,civil,noSlab,type,limit,signal,
     approachWidth:model.doorWidth+4,onProgress:v=>bar.value=.5+v*.5});
    wider.forEach((row,i)=>{
     const options=[row,row.other].filter(t=>t?.pose).map(t=>measure(t.pose,i)).filter(t=>!t.blocked);
     options.sort((a,b)=>Number(a.review)-Number(b.review)||a.range-b.range);
     if(options.length)rows[i].room=options[0];
    });
   }
   if(done||signal.aborted)return;
   useResults(rows);
  }catch(e){
   if(!done){$('find').hidden=false;$('status').textContent=signal.aborted?'Search stopped.':'Unable to finish. Verify the lot and grade coverage.';}
  }finally{
   controller=null;
   if(!done){$('progress').hidden=true;$('apply').disabled=!usable(current);}
  }
 }
 d.querySelector('#gf-title').textContent=lot.name+' · '+model.name;
 $('project').textContent=project.name+'  /  Proposed grades';
 $('dim').textContent=[type==='Unspecified'?'':type,hasPorch?'With covered porch':omitPorch?'Without porch':'',+width(model).toFixed(4)+' × '+(+depth(model).toFixed(4))+' ft'].filter(Boolean).join(' · ');
 $('status').textContent='C-9 · Estimated from the 5 ft grid. Search keeps this footprint.';
 $('find').disabled=restricted;
 $('apply').textContent=fromCommunity?'Preview in custom fits':'Use this placement';
 $('matrix').onclick=e=>{
  const b=e.target.closest('[data-choice]');if(!b)return;
  halt();undo.length=0;select(b.dataset.choice,+b.dataset.hand);
 };
 $('corners').onclick=e=>{
  const b=e.target.closest('[data-corner]');if(!b)return;
  focus=+b.dataset.corner;halt();context=false;paint();
 };
 $('detail').onclick=()=>{halt();context=false;paint();};
 $('context').onclick=()=>{context=true;paint();};
 $('report').onclick=e=>{if(e.target.closest('[data-access]'))$(context?'detail':'context').click();};
 $('cancel').onclick=()=>controller?.abort();$('find').onclick=find;
 $('apply').onclick=()=>{if(!controller&&usable(current)){close();apply(hand,structuredClone(current.pose));}};
 $('done').onclick=close;d.onclose=close;
 document.body.classList.add('gf-lock');
 d.showModal();obs.observe(stage);select('start',turn);
 return close;
}

return {gradeAccess: gradeAccess, openGradeView: openGradeView};
})();

// takeoff-community-plans.mjs
const __acf56_37 = (() => {

// Offered plans are a project choice. The library and placement cache keep
// their own stable keys. Filtered indices must never be used as plan IDs.
function offeredIndices(entries,keys){
 const offered=new Set(keys||[]);
 return entries.flatMap((e,i)=>!e.sample&&offered.has(e.key)?[i]:[]);
}

function lotNumber(value){
 const raw=String(value||'').trim().toLowerCase().replace(/^lot\s*#?\s*|^#\s*/,'');
 return /^\d+$/.test(raw)?raw.replace(/^0+(?=\d)/,''):raw;
}

function offerEditor(d,{project,entries,esc,icon,thumb,typeOf,size,onSave,suggested}){
 const selected=new Set(suggested||project.communityOfferedPlans||[]);
 const plans=entries.flatMap((entry,i)=>entry.sample?[]:[i]);
 const options=plans.map(i=>{
  const e=entries[i],base=e.variants[0];
  const meta=[typeOf(e),e.source,size(base.model)].join(' · ');
  return '<label class="cm-choice"><input type="checkbox" data-offer="'+i+'" '+(selected.has(e.key)?'checked':'')+'>'+thumb(e.model)+
   '<span><b>'+esc(e.model.name)+'</b><small>'+esc(meta)+'</small></span>'+
   (e.variants.length>1?'<span class="cm-optional">Optional porch</span>':'')+'</label>';
 }).join('');
 d.innerHTML='<div class="cm-dhead"><div><small>'+esc(project.name)+'</small><h2>Offered plans</h2></div><button data-close aria-label="Cancel plan selection">'+icon('close')+'</button></div>'+
  (suggested?'<p class="cm-help">The reviewed PDFs are checked. Tap Save plans to replace the offered list for this project. Other plans stay available.</p>':'<p class="cm-help">Choose the plans to compare and export for this community. Each plan includes all its porch options. Unchecked plans stay in the library.</p>')+
  '<div class="cm-select-tools"><strong role="status" data-count></strong><button class="cm-link" data-set="all">Select all</button><button class="cm-link" data-set="none">Clear</button></div>'+
  '<div class="cm-choices">'+(options||'<p>Add a house box or save a foundation to your library first.</p>')+'</div>'+
  (entries.some(e=>e.sample)?'<p class="cm-help">Copy example plans to the library before offering them.</p>':'')+
  '<div class="cm-actions cm-savebar"><button data-close>Cancel</button><button class="cm-primary" data-save-offers>Save plans</button></div>';
 const checks=Array.from(d.querySelectorAll('[data-offer]'));
 const read=()=>checks.filter(c=>c.checked).map(c=>entries[+c.dataset.offer].key);
 const count=()=>{
  const n=read().length;
  d.querySelector('[data-count]').textContent=n+' of '+checks.length+' selected';
  d.querySelector('[data-save-offers]').disabled=!checks.length;
 };
 d.onchange=count;
 d.onclick=ev=>{
  const b=ev.target.closest('button');
  if(!b)return;
  if(b.hasAttribute('data-close'))d.close();
  else if(b.dataset.set){
   for(const c of checks)c.checked=b.dataset.set==='all';
   count();
  }else if(b.hasAttribute('data-save-offers')){
   const keys=read();
   d.close();
   onSave(keys);
  }
 };
 count();
 d.showModal();
}

// One source of truth for every result, including current project rules,
// rather than computing another fit for the comparison.
function comparisonRows({indices,entries,ri,rows,typeOf,match,flag,fmt,size,thumb,esc,point,title}){
 const lot=rows[ri].lot.name;
 let count=0;
 const cards=indices.map(i=>{
  const e=entries[i],type=typeOf(e);
  if(e.variants.some(v=>acceptable(v.results[ri]?.state)))count++;
  const options=e.variants.map((v,j)=>{
   const both=v.model.parts.length>1,group=v.results[ri];
   const poses=(both?[0,1]:[0]).map(k=>{
    const {state,t}=match(v,ri,k);
    const hand=both?(k?'Reverse':'Per plan'):'Rectangle';
    const preferred=both&&acceptable(state)&&group?.pick?.index===k;
    const sides=t?.fit?.rows?.filter(y=>['a','b'].includes(y.role))||[];
    const tight=state==='tight'&&!group?.rule&&t?.access?.status!=='unknown'&&
     /^Side [AB] buffer/.test(t?.geometry?.reason)&&sides.length===2;
    const balanced=tight&&Math.abs(sides[0].clearance-sides[1].clearance)<.0001;
    const name=title[state];
    const info=state==='excluded'?'Slab excluded':state==='blocked'?'Inlet #'+(t?.access?.hits||[]).join(', #'):
     group?.rule?'Set foundation':group?.issue?'Check setup':t?.access?.status==='unknown'?'Check access':
     tight?'+'+fmt(12*Math.min(...sides.map(y=>y.clearance)))+(balanced?' in each side':' in at side'):
     state==='review'&&!t?.access?'Check garage':state==='review'&&rows[ri].lot.yardEdgesUncertain?'Check yards':
     state==='no'?'Outside setbacks':state==='tight'&&t?.geometry?.reason?t.geometry.reason:
     t?.fit?.fits&&flag(e,t)?'Slab cost review':t?.fit?.fits&&t?.access?.water?.length?'Waterline note':
     t?.fit?.inLot?'Min '+fmt(t.fit.margin)+' ft':t?'Off lot':'';
    const label=[lot,e.model.name,v.name,hand,name,preferred?'Preferred':'',info].filter(Boolean).join(' · ');
    return '<button data-pose="'+[i,j,k].join(',')+'" class="cm-outcome" aria-label="'+esc(label)+'" data-state="'+state+'" '+(!group?'disabled':'')+'>'+
     '<span class="cm-hand">'+(preferred?'★ ':'')+hand+'</span>'+point(state,name)+
     (info?'<small>'+esc(info)+'</small>':'')+'</button>';
   }).join('');
   return '<div class="cm-version"><div><b>'+esc(v.name)+'</b><span>'+size(v.model)+'</span></div><div class="cm-poses">'+poses+'</div></div>';
  }).join('');
  return '<article data-compare-plan="'+i+'"><div class="cm-product">'+thumb(e.model)+'<div><h3>'+esc(e.model.name)+'</h3><small>'+esc(type)+' · '+esc(e.source)+'</small></div></div>'+
   '<div class="cm-versions">'+options+'</div></article>';
 }).join('');
 return {count,cards};
}

return {offeredIndices: offeredIndices, lotNumber: lotNumber, offerEditor: offerEditor, comparisonRows: comparisonRows};
})();

// takeoff-community-engine.mjs
const __acf56_38 = (() => {
const ready = __acf56_39;
const simplePolygon = __acf56_40;
const searchFit = __acf56_41;
const attached = __acf56_42;
const basePlan = __acf56_43;
// Stream one lot and option at a time. Only the checked geometry goes to the
// workers. A proposal may be a near miss; the caller must evaluate every pose.





function communityRow(row){
 const {lot:l,scale}=row||{};
 const issue='Review the lot outline and yards in Lot fit.';
 if(!Number.isFinite(scale)||scale<=0)return {issue:'Set a scale for this lot first.'};
 try{
  if(!l||!Array.isArray(l.points)||l.points.length<3||l.points.length>2000||
     !l.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite))||
     !Array.isArray(l.roles)||l.roles.length!==l.points.length||!l.rules||!simplePolygon(l.points))return {issue};
  const warning=ready(l);
  if(warning)return {issue:warning};
  const {front,a,b,rear,street}=l.rules;
  return {lot:{points:l.points,roles:l.roles,apex:l.apex,rules:{front,a,b,rear,street}},scale};
 }catch{return {issue};}
}

function communityOptions(model,modelIndex){
 const bad=[{modelIndex,omitPorch:false,issue:'Review the foundation dimensions and connections.'}];
 if(!Array.isArray(model?.parts)||!model.parts.length||model.parts.length>12)return bad;
 const parts=model.parts.map(p=>p&&({kind:p.kind,x:p.x,y:p.y,w:p.w,d:p.d}));
 if(parts.some(p=>!p||!['body','garage','porch','extra'].includes(p.kind)||
    ![p.x,p.y,p.w,p.d].every(Number.isFinite)||p.w<=0||p.d<=0||p.x<0||p.y<0)||
    parts.filter(p=>p.kind==='body').length!==1||parts.filter(p=>p.kind==='porch').length>1||
    parts.filter(p=>p.kind==='garage').length>1||!attached(parts))return bad;
 const plain=parts.some(p=>p.kind==='porch')&&basePlan({parts});
 const variants=[{modelIndex,omitPorch:false,model:{parts}}];
 if(plain)variants.push({modelIndex,omitPorch:true,model:plain});
 return variants;
}

// A worker owns at most one outstanding request. On a browser module error
// retire only that worker and retry its pending case on the main thread.
function communityWorker(){
 let worker,pending,timer;
 function close(){
  worker?.terminate();worker=null;
  clearTimeout(timer);pending?.(null);pending=null;
 }
 try{
  worker=new Worker(new URL('./takeoff-custom-worker.mjs?v=r65',import.meta.url),{type:'module'});
  worker.onerror=e=>{e.preventDefault();close();};
  worker.onmessageerror=close;
  worker.onmessage=({data})=>{
   if(!data?.community){close();return;}
   clearTimeout(timer);pending?.(data);pending=null;
  };
 }catch{close();return null;}
 return {close,request(job){
  if(!worker)return null;
  return new Promise(resolve=>{
   pending=resolve;
   timer=setTimeout(close,45000);
   try{worker.postMessage(job);}catch{close();}
  });
 }};
}

// Cache only the raw search result, scoped to the open project. A parcel,
 // scale, yard or model change creates a different job. Grade, civil, inlet,
 // restrictions, quantities and customer checks always run on current data.
const searches=new WeakMap();
async function runFits({rows,models,onResult,signal,project}){
 const memo=project?(searches.get(project)||new Map()):null;
 if(memo)searches.set(project,memo);
 if(!rows.length||!models.length||signal?.aborted)return;
 const variants=models.map(communityOptions),work=variants.flat();
 const total=rows.length*work.length,checked=[],lanes=[];
 let index=0,stopped=false;
 const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
 const stop=()=>{stopped=true;for(const lane of lanes)lane?.close();};
 async function run(lane){
  while(index<total&&!stopped){
   const task=index++,option=work[Math.floor(task/rows.length)],rowIndex=task%rows.length;
   const {modelIndex,omitPorch,model}=option;
   const row=checked[rowIndex]??=communityRow(rows[rowIndex]);
   let issue=row.issue||option.issue||'',poses=[];
   if(!issue){
    const job={community:true,lot:row.lot,scale:row.scale,model};
    const key=memo?JSON.stringify(job):null;
    const hit=memo?.get(key);
    const reply=hit?{poses:hit.map(x=>({...x,origin:x.origin.slice()}))}:await lane?.request(job);
    if(stopped)return;
    if(reply){
     issue=reply.error||'';
     poses=reply.poses||[];
    }else{
     // Safari can disable module workers. Yield between orientations too.
     try{
      for(const reverse of model.parts.length===1?[false]:[false,true]){
       await pause();if(stopped)return;
       poses.push(searchFit(row.lot,row.scale,model,reverse));
      }
     }catch(e){issue=e.message||'Check the lot and house dimensions.';}
    }
    if(!issue&&(poses.length!==(model.parts.length===1?1:2)||
       poses.some(p=>!Number.isFinite(p?.angle)||!Array.isArray(p?.origin)||p.origin.length!==2||!p.origin.every(Number.isFinite))))
     issue='Check the lot and house dimensions.';
    if(memo&&!issue&&!hit){
     if(memo.size>=2048)memo.delete(memo.keys().next().value);
     memo.set(key,poses.map(x=>({...x,origin:x.origin.slice()})));
    }
    if(hit&&task%24===0)await pause();
   }else if(task%16===0)await pause();
   if(!stopped)await onResult({rowIndex,modelIndex,omitPorch,poses:issue?[]:poses,issue});
  }
 }
 signal?.addEventListener('abort',stop,{once:true});
 try{
  lanes.push(communityWorker());
  if(lanes[0]&&total>1&&(globalThis.navigator?.hardwareConcurrency??4)>=4){
   const second=communityWorker();
   if(second)lanes.push(second);
  }
  await Promise.all(lanes.map(run));
 }finally{
  signal?.removeEventListener('abort',stop);
  stop();
 }
}

return {runFits: runFits};
})();

// takeoff-community-map.mjs
const __acf56_44 = (() => {

// All polygons and building outlines use the source sheet's own coordinates.
// Updating results never moves the sheet under the user's fingers.
function communityMap(root,onPick){
 const palette={
  fits:['#cdebe2','#207967','Fits'],
  tight:['#ffedb8','#936705','Fits tight'],
  review:['#ffd5ad','#bf511c','Review'],
  no:['#f8c9ca','#ac3949','Conflict'],
  conflict:['#f8c9ca','#ac3949','Conflict'],
  blocked:['#ffc4c2','#ab2e37','Inlet conflict'],
  excluded:['#dedcf0','#66588e','No slab'],
  waiting:['#e6ebf3','#8795a9','Checking']
 };
 const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
 const ring=p=>Array.isArray(p)&&p.length>=3&&p.every(q=>Array.isArray(q)&&q.length===2&&q.every(Number.isFinite));
 const path=p=>'M'+p.map(q=>q.join(',')).join('L')+'Z';
 const make=(tag,attrs,parent)=>{
  const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);
  parent.append(n);return n;
 };
 const pane=document.createElement('div');pane.className='cm-map-pane';
 pane.innerHTML='<svg role="group" aria-label="Community lot map" class="cm-map-sheet"></svg>'+
  '<span class="cm-map-empty" hidden>No lot outlines on this sheet</span>'+
  '<div class="cm-map-controls"><button type="button" data-layers aria-expanded="false"><svg class="cm-i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2 8l10 5 10-5z M2 12l10 5 10-5M2 16l10 5 10-5"/></svg>Layers</button>'+
  '<button type="button" data-next-hit hidden></button></div>'+
  '<div class="cm-map-menu" role="group" aria-label="Map layers" hidden></div>'+
  '<div class="cm-map-tools" role="group" aria-label="Map zoom"><button type="button" aria-label="Zoom out">−</button><button type="button" aria-label="Fit community to map">Fit map</button><button type="button" aria-label="Zoom in">+</button></div>';
 root.replaceChildren(pane);
 const svg=pane.firstElementChild,empty=svg.nextElementSibling,tools=pane.lastElementChild,[minus,fit,plus]=tools.children;
 const menu=pane.querySelector('.cm-map-menu'),toggle=pane.querySelector('[data-layers]'),nextHit=pane.querySelector('[data-next-hit]');
 const layers={},switches={};
 const highlightGroup=()=>make('g',{'aria-hidden':true,'pointer-events':'none'},svg);
 const roads=highlightGroup(),streetNames=highlightGroup(),water=highlightGroup(),grates=highlightGroup();
 const focusLine=make('path',{class:'cm-map-pick','aria-hidden':true},svg);
 const highlight=make('path',{class:'cm-map-pick cm-map-ink','aria-hidden':true},svg);
 const pointers=new Map();
 let width=0,height=0,left,top,right,bottom,unit=1,zoom=1,cx=0,cy=0,gesture=null,queued=0;
 let parcels=new Map(),key='',chosen=null,rover=null,spotlight=null,dead=false,offset=0;
 let civil=null,markers=[],streetText=[],conflicts=[],jumped=-1;
 const point=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
 const line=p=>Array.isArray(p)&&p.length>=2&&p.every(point);
 const polyline=p=>'M'+p.map(q=>q.join(',')).join('L');
 const visible=(node,show)=>{
  if(show){if(node.hasAttribute('display'))node.removeAttribute('display');}
  else if(!node.hasAttribute('display'))node.setAttribute('display','none');
 };
 const fitLegend=[
  ['streets','Streets'],['inlets','Inlets'],['drives','Driveways'],['water','Waterline easements'],['plans','Plan labels']
 ];
 function setLayer(id,show){
  layers[id]=show;
  switches[id].setAttribute('aria-pressed',String(show));
  pane.classList.toggle('cm-map-hide-'+id,!show);
 }
 for(const [id,title] of fitLegend){
  const b=document.createElement('button');
  b.type='button';b.dataset.layer=id;
  b.innerHTML='<i aria-hidden="true"></i><span>'+title+'</span><small></small><b aria-hidden="true">✓</b>';
  b.onclick=()=>{setLayer(id,!layers[id]);renderLabels();};
  switches[id]=b;menu.append(b);setLayer(id,true);
 }
 switches.plans.hidden=true;
 switches.plans.querySelector('i').style.cssText='background:#263b55;border:0;border-radius:3px';
 const note=document.createElement('p');menu.append(note);
 const showMenu=open=>{
  toggle.setAttribute('aria-expanded',String(open));menu.hidden=!open;
 };
 toggle.onclick=()=>showMenu(menu.hidden);
 pane.onkeydown=e=>{
  if(e.key==='Escape'&&!menu.hidden){e.preventDefault();e.stopPropagation();showMenu(false);toggle.focus({preventScroll:true});}
 };
 pane.addEventListener('focusout',e=>{if(e.relatedTarget&&!pane.contains(e.relatedTarget))showMenu(false);});
 function layerNote(id,n,off='Unavailable'){
  const b=switches[id],node=b.querySelector('small');
  b.disabled=!n;
  const text=n?(typeof n==='number'?String(n):''):off;
  if(node.textContent!==text)node.textContent=text;
 }
 function updateCivil(data){
  if(data===civil)return;
  civil=data;markers=[];streetText=[];
  for(const el of [roads,streetNames,grates,water])el.replaceChildren();
  roads.setAttribute('class','cm-map-roads');
  streetNames.setAttribute('class','cm-map-streets');
  grates.setAttribute('class','cm-map-grates');
  water.setAttribute('class','cm-map-water');
  for(const shape of civil?.pavement||[])if(ring(shape))make('path',{d:path(shape),class:'cm-map-pavement'},roads);
  const curbs=(civil?.curbs||[]).filter(line).map(polyline).join('');
  if(curbs)make('path',{d:curbs,class:'cm-map-curb'},roads);
  for(const {name,points} of civil?.streets||[]){
   if(!name||!line(points))continue;
   const first=points[0],last=points.at(-1);
   const dx=last[0]-first[0],dy=last[1]-first[1];
   const len=Math.hypot(dx,dy);if(!len)continue;
   const angle=(Math.atan2(dy,dx)*180/Math.PI+270)%180-90;
   const x=(first[0]+last[0])/2,y=(first[1]+last[1])/2;
   const label=make('text',{'data-street':name,transform:'translate('+x+' '+y+') rotate('+angle+')',
    'text-anchor':'middle',dy:'.35em','paint-order':'stroke fill'},streetNames);
   label.textContent=name;
   const short=name.replace(/ Drive$/i,' Dr').replace(/ Court$/i,' Ct').replace(/ Terrace$/i,' Ter').replace(/ Street$/i,' St');
   streetText.push({label,x,y,len,angle,name,short});
  }
  for(const opening of civil?.inlets||[]){
   if(!point(opening.point))continue;
   const id=String(opening.id),[x,y]=opening.point;
   const g=make('g',{'data-inlet':id},grates);
   make('title',{},g).textContent='Inlet '+id;
   if(ring(opening.poly))make('path',{d:path(opening.poly),class:'cm-map-mouth'},g);
   else if(line([opening.a,opening.b]))make('path',{d:polyline([opening.a,opening.b]),class:'cm-map-lip'},g);
   const flag=make('g',{},g);
   const leader=make('path',{class:'cm-map-stem'},flag);
   // From the registered inlet center out toward the street face.
   const direction=line([opening.a,opening.b])?
    [(opening.a[0]+opening.b[0])/2-x,(opening.a[1]+opening.b[1])/2-y]:[0,0];
   const block=make('rect',{class:'cm-map-pin',rx:2},flag);
   const text=make('text',{dy:'.35em','text-anchor':'middle'},flag);
   text.textContent=id;
   markers.push({g,id,x,y,flag,block,text,leader,direction});
  }
  for(const e of civil?.water||[]){
   if(!ring(e.poly))continue;
   const shape=make('path',{d:path(e.poly)},water);
   make('title',{},shape).textContent='Waterline easement'+(e.sheet?' · '+e.sheet:'');
  }
 }
 function updateLayers(rows){
  const hits=new Set(),blocked=[];
  let drives=0,unchecked=0,plans=0;
  for(const row of rows){
   if(row.muted)continue;
   if(row.best&&row.planName)plans++;
   const a=row.access;
   if(ring(a?.drive))drives++;
   if(a?.status==='unknown')unchecked++;
   if(a?.blocked){
    for(const id of a.hits||[])hits.add(String(id));
    blocked.push(row.rowIndex);
   }
  }
  for(const marker of markers){
   marker.hit=hits.has(marker.id);marker.g.setAttribute('data-conflict',String(marker.hit));
  }
  if(blocked.join(',')!==conflicts.join(','))jumped=-1;
  conflicts=blocked;nextHit.hidden=!blocked.length;
  if(blocked.length){
   nextHit.textContent=blocked.length+' inlet conflict'+(blocked.length===1?'':'s')+' ›';
   nextHit.title='Zoom to next driveway with an inlet conflict';
  }
  layerNote('streets',!!roads.childElementCount||!!streetText.length);
  layerNote('inlets',markers.length);
  layerNote('drives',drives,'None shown');
  layerNote('water',water.childElementCount);
  switches.plans.hidden=!rows.some(r=>r.best);
  layerNote('plans',plans,'No picks');
  const info=[markers.length?'Zoom for inlet numbers.':'No registered inlets on this sheet.',
   plans?'Zoom for plan names and garage sides.':'',drives?'Driveways are projections.':'',unchecked?'Dashed drives need review.':'',
   water.childElementCount?'Waterline crossings are notes only.':'',
   'Hiding layers keeps checks active.'].filter(Boolean).join(' ');
  if(note.textContent!==info)note.textContent=info;
 }
 nextHit.onclick=()=>{
  if(!conflicts.length)return;
  spotlight=null;reset();showMenu(false);setLayer('drives',true);setLayer('inlets',true);
  jumped=(jumped+1)%conflicts.length;
  const p=parcels.get(conflicts[jumped]);if(!p)return;
  const {x,y,x0,y0,x1,y1}=p.loc;
  zoom=clamp(.63*Math.min(width/(x1-x0),height/(y1-y0))/unit,1,14);
  cx=x;cy=y;draw();
  setRover(conflicts[jumped]).focus({preventScroll:true});
 };
 // Interior label anchors, also for triangular and concave parcels. Prefer
 // the center of the front yard once zoomed in enough to show the footprint.
 function anchor(ps,roles){
  let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
  for(const [x,y] of ps){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);}
  if(!(x0<x1&&y0<y1))return null;
  const midX=(x0+x1)/2,midY=(y0+y1)/2;
  let x=midX,y=midY,best=-Infinity,room=0;
  function clearance(u,v){
   let inside=false,d=Infinity;
   for(let i=0,j=ps.length-1;i<ps.length;j=i++){
    const [a,b]=ps[j],[c,e]=ps[i],dx=c-a,dy=e-b;
    if((b>v)!==(e>v)&&u<a+(v-b)*dx/dy)inside=!inside;
    const f=clamp(((u-a)*dx+(v-b)*dy)/(dx*dx+dy*dy||1),0,1);
    d=Math.min(d,(u-a-dx*f)**2+(v-b-dy*f)**2);
   }
   return inside?Math.sqrt(d):0;
  }
  for(let j=1;j<10;j++)for(let i=1;i<10;i++){
   const u=x0+(x1-x0)*i/10,v=y0+(y1-y0)*j/10;
   const d=clearance(u,v),score=d-.26*Math.hypot(u-midX,v-midY);
   if(d>0&&score>best){x=u;y=v;room=d;best=score;}
  }
  if(!room){
   // A thin diagonal boundary may pass between all grid samples. Intersect
   // a horizontal line through the parcel to find a real interior interval.
   const cross=[];
   for(let i=0;i<ps.length;i++){
    const [u,v]=ps[i],[a,b]=ps[(i+1)%ps.length];
    if((v>midY)!==(b>midY))cross.push(u+(a-u)*(midY-v)/(b-v));
   }
   cross.sort((a,b)=>a-b);
   for(let i=1;i<cross.length;i+=2){
    const u=.5*(cross[i-1]+cross[i]),d=clearance(u,midY);
    if(d>room){x=u;y=midY;room=d;}
   }
   if(!room)return null;
  }
  let fx=0,fy=0,length=0;
  for(let i=0;i<ps.length;i++)if(roles?.[i]==='front'){
   const [a,b]=ps[i],[c,d]=ps[(i+1)%ps.length],l=Math.hypot(c-a,d-b);
   fx+=(a+c)*.5*l;fy+=(b+d)*.5*l;length+=l;
  }
  const front=length?[x*.34+fx*.66/length,y*.34+fy*.66/length]:[x,y];
  return {x0,y0,x1,y1,x,y,room,front,near:clearance(...front)};
 }
 function annotate(scale){
  // Keep labels legible in pixels while pavement, inlet extents and drive
  // widths remain in sheet units all the way through a pinch gesture.
  const occupied=[],ids=scale>.89;
  if(layers.inlets)for(const m of markers){
   const show=ids||m.hit&&scale>.65;
   const w=show?Math.max(14,7*m.id.length+6):m.hit?10:clamp(4+scale*5,5,8);
   const h=show?16:w;
   // At close zoom put the number beside the actual inlet shape, so the
   // intersection between the projected driveway and grate stays visible.
   const [dx,dy]=m.direction,len=Math.hypot(dx,dy);
   const lead=scale>=2&&len>.1?scale+16/len:0;
   const x=dx*lead,y=dy*lead,key=[w,h,scale].join('/');
   if(key!==m.key){
    m.flag.setAttribute('transform','translate('+m.x+' '+m.y+') scale('+(1/scale)+')');
    if(lead)m.leader.setAttribute('d','M0 0L'+x+','+y);else m.leader.removeAttribute('d');
    for(const [k,v] of Object.entries({x:x-w/2,y:y-h/2,width:w,height:h,rx:show?4:1.8}))m.block.setAttribute(k,v);
    m.text.setAttribute('x',x);m.text.setAttribute('y',y);
    visible(m.text,show);m.key=key;
   }
   occupied.push([m.x*scale+x,m.y*scale+y,w/2+1,h/2+1]);
  }
  if(!layers.streets)return occupied;
  for(const m of streetText){
   const {label,x,y,len,angle,name,short}=m;
   const content=len*scale>=name.length*6?name:short,chars=content.length;
   const size=Math.min(14,Math.max(9,scale*11),len*scale/(chars*.6));
   const width=chars*size*.289,h=size*.55;
   const cos=Math.cos(angle*Math.PI/180),sin=Math.sin(angle*Math.PI/180);
   const canRead=size>=8.25&&!occupied.some(([u,v,b,c])=>{
    const dx=u-x*scale,dy=v-y*scale;
    return Math.abs(dx*cos+dy*sin)<width+b&&Math.abs(-dx*sin+dy*cos)<h+c;
   });
   visible(label,canRead);
   if(canRead){
    if(label.textContent!==content)label.textContent=content;
    label.setAttribute('font-size',size/scale);
   }
  }
  return occupied;
 }
 function slabBadge(p,scale){
  if(!p.noSlab)return;
  const {x,y,room}=p.loc,px=room*scale;
  const large=px>=33;
  const size=large?1:clamp(px/14,.45,.86);
  const anchor=large?[x,y-14/scale]:[x+room*.58,y-room*.68];
  p.badge.setAttribute('transform','translate('+anchor.join(' ')+') scale('+(size/scale)+')');
  visible(p.tag,large);visible(p.symbol,!large);
 }
 function addBadge(p){
  p.badge=make('g',{class:'cm-map-slab','aria-hidden':true,'pointer-events':'none'},p.g);
  p.symbol=make('path',{d:'M0 -6A6 6 0 1 0 0 6A6 6 0 1 0 0 -6M-4 4L4 -4'},p.badge);
  p.tag=make('g',{},p.badge);
  make('rect',{x:-29,y:-8,rx:4,width:58,height:16},p.tag);
  make('text',{'text-anchor':'middle',dy:'.35em'},p.tag).textContent='No slab';
 }
 // Plan labels stay inside the largest known clear circle at each lot
 // anchor. Measure once per plan and use screen pixels for pinch zoom.
 let measure;
 const nameWidths=new Map();
 function planWidth(text,px){
  if(!text)return 0;
  const key=px+'/'+text;
  if(!nameWidths.has(key)){
   measure??=document.createElement('canvas').getContext('2d');
   if(!measure)return text.length*px;
   measure.font='bold '+px+'px system-ui, sans-serif';
   nameWidths.set(key,Math.ceil(measure.measureText(text).width)+2);
  }
  return nameWidths.get(key);
 }
 function planLabel(p,scale,sz,fx,occupied){
  const {x,y,room,front}=p.loc;
  const radius=room*scale;
  if(!p.planName||!layers.plans||!fx||p.muted||radius<19){
   if(p.tagPlan)visible(p.tagPlan,false);
   return;
  }
  const side=p.handName.replace(/^Garage (left|right)$/i,(_,s)=>s[0].toUpperCase()+s.slice(1));
  const dy=p.noSlab?15:0,u=x*scale,v=y*scale+dy;
  const choices=[[p.planName,p.handName,13,11]];
  if(p.planCode)choices.push([p.planCode,side,12,10]);
  for(const [name,hand,font,small] of choices){
   const w=Math.max(planWidth(name,font),planWidth(hand,small))+12;
   const h=hand?font+small+10:font+8;
   if(Math.hypot(w/2,h/2+dy)+2>radius)continue;
   // Do not displace lot numbers, the no-slab tag or inlet markers.
   if(Math.abs(front[0]*scale-u)<w/2+sz*scale*p.short.length*.47+3&&
      Math.abs(front[1]*scale-v)<h/2+sz*scale*.75+3)continue;
   if(occupied.some(([a,b,c,d])=>Math.abs(a-u)<c+w/2+2&&Math.abs(b-v)<d+h/2+2))continue;
   if(!p.tagPlan){
    p.tagPlan=make('g',{class:'cm-map-plan','aria-hidden':true,'pointer-events':'none'},p.g);
    p.tagBox=make('rect',{rx:5,fill:'#203651','fill-opacity':.96,stroke:'#ffffff','stroke-width':1},p.tagPlan);
    const line=fill=>make('text',{dy:'.34em','text-anchor':'middle',fill,stroke:'none',style:'font-family:system-ui,sans-serif;font-weight:700'},p.tagPlan);
    p.tagName=line('#fff');p.tagHand=line('#d7ebff');
   }
   visible(p.tagPlan,true);
   if(p.tagName.textContent!==name||p.tagHand.textContent!==hand||p.tagFont!==font){
    p.tagFont=font;
    for(const [key,val] of Object.entries({x:-w/2,y:-h/2,width:w,height:h}))p.tagBox.setAttribute(key,val);
    p.tagName.textContent=name;p.tagName.setAttribute('font-size',font);
    p.tagName.setAttribute('y',hand?-(small+2)/2:0);
    p.tagHand.textContent=hand;p.tagHand.setAttribute('font-size',small);
    p.tagHand.setAttribute('y',(font+2)/2);
   }
   if(p.tagScale!==scale||p.tagDy!==dy){
    p.tagPlan.setAttribute('transform','translate('+x+' '+(y+dy/scale)+') scale('+(1/scale)+')');
    p.tagScale=scale;p.tagDy=dy;
   }
   return;
  }
  if(p.tagPlan)visible(p.tagPlan,false);
 }
 function renderLabels(){
  const scale=unit*zoom,occupied=annotate(scale);
  for(const p of parcels.values()){
   slabBadge(p,scale);
   const {x,y,room,front,near}=p.loc;
   const chars=Math.max(1,Array.from(p.short).length)*.66;
   const fx=near*scale>Math.max(10,10*chars)&&p.house;
   const sz=Math.min((p.selected?21:17)/scale,(fx?near:room)*1.76/Math.max(1.65,chars));
   const label=p.label;
   if(p.front!==fx){
    label.setAttribute('x',fx?front[0]:x);
    label.setAttribute('y',fx?front[1]:y);
    label.setAttribute('fill',p.house&&!fx?'white':'#192d43');
    label.setAttribute('stroke',p.house&&!fx?p.color:'#ffffff');
    p.front=fx;
   }
   if(p.size!==sz){p.size=sz;label.setAttribute('font-size',sz);}
   if(p.planName||p.tagPlan)planLabel(p,scale,sz,fx,occupied);
  }
 }
 function pickLine(){
  const current=parcels.get(rover);
  const p=current?.g===document.activeElement?current:parcels.get(chosen);
  const d=p&&!p.muted?p.d:'';
  highlight.setAttribute('d',d);focusLine.setAttribute('d',d);
 }
 // WebKit can give the first SVG group with tabindex="-1" focus when a
 // modal opens. Make only the current keyboard target focusable.
 function setRover(id){
  if(id!==rover)parcels.get(rover)?.g.removeAttribute('tabindex');
  rover=id;
  const g=parcels.get(id)?.g;
  g?.setAttribute('tabindex','0');
  return g;
 }
 function draw(){
  queued=0;
  if(!width||!height||!parcels.size||dead)return;
  const w=width/(unit*zoom),h=height/(unit*zoom);
  const margin=offset/(unit*zoom);
  // Allow end lots to be centered, including on the first drag after a jump.
  const pad=.35*clamp(2-zoom,0,1);
  if(spotlight===null){
   cx=clamp(cx,Math.min((left+right)/2,left+pad*w),Math.max((left+right)/2,right-pad*w));
   cy=clamp(cy,Math.min((top+bottom)/2,top+pad*(h-margin)),Math.max((top+bottom)/2,bottom-pad*(h-margin)));
  }
  svg.setAttribute('viewBox',[cx-w/2,cy-(h-margin)/2,w,h].join(' '));
  minus.disabled=zoom<=1;plus.disabled=zoom>=14;
  svg.classList.toggle('cm-map-zoomed',zoom>1);
  renderLabels();
 }
 function layout(reset){
  width=pane.clientWidth;height=pane.clientHeight;
  if(!parcels.size)return;
  if(reset){cx=(left+right)/2;cy=(top+bottom)/2;zoom=1;}
  if(!width||!height)return;
  const dx=right-left,dy=bottom-top;
  const fitScale=h=>Math.min(Math.max(1,width-32)/dx,Math.max(1,h-32)/dy);
  offset=0;unit=fitScale(height);
  // Reserve space only when the zoom controls would cover the fitted sheet.
  for(const p of parcels.values())if(
   (p.loc.x1-(left+right)/2)*unit>width/2-tools.offsetWidth-15&&
   (p.loc.y1-(top+bottom)/2)*unit>height/2-tools.offsetHeight-15){
    offset=tools.offsetHeight+10;unit=fitScale(height-offset);break;
   }
  // Recompute the search framing on rotation or a full-screen transition.
  // Include the curb opening, adjacent lots and room for the map controls.
  const target=parcels.get(spotlight);
  if(target){
   let {x0,x1,y0,y1}=target.loc;
   for(const [x,y] of target.apron||[]){
    x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
   }
   const available=Math.min(height*.59,Math.max(height*.4,height-132));
   zoom=clamp(Math.min(width*.58/(x1-x0),available/(y1-y0))/unit,1,14);
   cx=(x0+x1)/2;cy=(y0+y1)/2-offset/(2*unit*zoom);
  }
  draw();
 }
 function reset(){
  if(queued)cancelAnimationFrame(queued);
  queued=0;gesture=null;pointers.clear();svg.classList.remove('cm-map-dragging');
 }
 function update(rows,selectedIndex){
  if(dead)return;
  const valid=rows.filter(r=>Number.isInteger(r.rowIndex)&&ring(r.lot?.points));
  updateCivil(valid[0]?.civil||null);
  updateLayers(valid);
  // Road screening may resolve the front after the first draw, without moving any vertices.
  const next=valid.map(r=>r.rowIndex+'/'+path(r.lot.points)+'/'+(r.lot.roles||[]).join(',')).join('|');
  const changed=next!==key;
  if(changed){
   spotlight=null;reset();key=next;
   for(const p of parcels.values())p.g.remove();
   parcels.clear();left=top=Infinity;right=bottom=-Infinity;
   for(const {rowIndex:id,lot} of valid){
    const loc=anchor(lot.points,lot.roles);
    if(!loc)continue;
    left=Math.min(left,loc.x0);right=Math.max(right,loc.x1);top=Math.min(top,loc.y0);bottom=Math.max(bottom,loc.y1);
    const d=path(lot.points);
    const g=make('g',{'data-lot-index':id,role:'button'},svg);
    const title=make('title',{},g);
    const parcel=make('path',{d,class:'cm-map-area'},g);
    const drive=make('path',{class:'cm-map-drive'},g);
    const building=make('path',{class:'cm-map-house'},g);
    const label=make('text',{'text-anchor':'middle',dy:'.35em','paint-order':'stroke fill','stroke-width':'.21em'},g);
    parcels.set(id,{g,title,d,parcel,drive,building,label,loc});
   }
   svg.append(water,streetNames,focusLine,highlight,grates);
  }
  chosen=selectedIndex;
  if(spotlight!==chosen)spotlight=null;
  for(const row of valid){
   const p=parcels.get(row.rowIndex);if(!p)continue;
   const [tone,color,state]=Object.hasOwn(palette,row.state)?palette[row.state]:palette.waiting;
   const name=String(row.lot.name||'Lot '+(row.rowIndex+1));
   const shape=Array.isArray(row.footprint)?row.footprint.filter(ring).map(path).join(''):'';
   const muted=!!row.muted,selected=chosen===row.rowIndex&&!muted;
   const drive=ring(row.access?.drive)?path(row.access.drive):'';
   const status=row.access?.status||'none',noSlab=!!row.noSlab,kept=!!row.kept;
   const inletIds=(row.access?.hits||[]).join(', '),crossing=!!row.access?.water?.length;
   const planName=row.best&&row.planName?String(row.planName):'';
   const handName=planName?String(row.handName||''):'',planCode=planName?String(row.planCode||''):'';
   if(p.kept===kept&&p.planName===planName&&p.handName===handName&&p.planCode===planCode&&p.state===row.state&&
      p.status===status&&p.drivePath===drive&&p.noSlab===noSlab&&p.inletIds===inletIds&&p.crossing===crossing&&p.color===color&&p.muted===muted&&p.shape===shape&&p.name===name&&p.selected===selected)continue;
   p.kept=kept;p.g.setAttribute('data-kept',String(kept));
   p.short=name.replace(/^\s*lot\s*#?\s*/i,'').trim()||name;
   Object.assign(p,{name,muted,selected,shape,color,house:!!shape,front:null,planName,handName,planCode,state:row.state});
   Object.assign(p,{status,noSlab,inletIds,crossing,drivePath:drive,apron:drive?row.access.drive:null});
   p.g.setAttribute('data-state',row.state);p.g.setAttribute('data-no-slab',String(noSlab));
   if(noSlab&&!p.badge)addBadge(p);
   if(p.badge)visible(p.badge,noSlab);
   if(drive)p.drive.setAttribute('d',drive);else p.drive.removeAttribute('d');
   p.drive.setAttribute('data-access',status);
   const caption=name+' · '+state+(kept?' · Customer choice':'')+(planName?' · '+planName+(handName?' · '+handName:''):'')+(inletIds?' · Inlet '+inletIds:'')+
    (noSlab&&row.state!=='excluded'?' · No slab':'')+
    (status==='unknown'?' · Check driveway access':'')+
    (crossing?' · Driveway crosses a waterline easement':'');
   p.g.setAttribute('aria-label',caption);p.title.textContent=caption;
   p.g.setAttribute('aria-pressed',String(selected));p.g.setAttribute('aria-disabled',String(muted));
   p.parcel.setAttribute('stroke-dasharray',row.state==='review'?'3 2':'none');
   p.parcel.setAttribute('fill',tone);p.parcel.setAttribute('stroke',color);
   p.building.setAttribute('d',shape);p.building.setAttribute('fill',color);
   p.label.textContent=p.short;
  }
  toggle.parentElement.hidden=!parcels.size;if(!parcels.size)showMenu(false);
  empty.hidden=!!parcels.size;tools.hidden=!parcels.size;
  const active=[...parcels.keys()].filter(id=>!parcels.get(id).muted);
  if(!active.includes(rover)||!svg.contains(document.activeElement))setRover(active.includes(chosen)?chosen:active[0]);
  if(parcels.get(spotlight)?.muted)spotlight=null;
  pickLine();
  if(parcels.size&&(!width||changed))layout(true);else renderLabels();
 }

 function focusLot(rowIndex){
  const p=parcels.get(rowIndex);
  if(dead||!p||p.muted)return false;
  showMenu(false);reset();
  const old=parcels.get(chosen);
  if(old&&old!==p){old.selected=false;old.g.setAttribute('aria-pressed','false');}
  spotlight=chosen=rowIndex;
  p.selected=true;p.g.setAttribute('aria-pressed','true');setRover(rowIndex);
  if(svg.contains(document.activeElement))p.g.focus({preventScroll:true});
  pickLine();layout(false);return true;
 }

 function local(e){
  const box=svg.getBoundingClientRect();
  return [e.clientX-box.left-width/2,e.clientY-box.top-(height-offset)/2];
 }
 function metric(){
  const [a,b=a]=pointers.values();
  return [(a[0]+b[0])/2,(a[1]+b[1])/2,Math.hypot(a[0]-b[0],a[1]-b[1])];
 }
 function move(x,y,z,u,v){
  spotlight=null;
  zoom=clamp(z,1,14);cx=u-x/(unit*zoom);cy=v-y/(unit*zoom);
  if(zoom===1){cx=(left+right)/2;cy=(top+bottom)/2;}
  if(!queued)queued=requestAnimationFrame(draw);
 }
 function begin(id){
  const [x,y,d]=metric();gesture={id,x,y,d,zoom,u:cx+x/(unit*zoom),v:cy+y/(unit*zoom)};
 }
 function pick(id){
  if(parcels.has(id)&&!parcels.get(id).muted)onPick(id);
 }
 function from(e){const l=e.target.closest('[data-lot-index]');return l?Number(l.dataset.lotIndex):null;}
 svg.onpointerdown=e=>{
  if(e.button!==0||pointers.size===2||!parcels.size)return;
  if(!menu.hidden){showMenu(false);return;}
  pointers.set(e.pointerId,local(e));begin(pointers.size===1?from(e):null);
  try{svg.setPointerCapture(e.pointerId);}catch{}
 };
 svg.onpointermove=e=>{
  if(!gesture||!pointers.has(e.pointerId))return;
  pointers.set(e.pointerId,local(e));
  const [x,y,d]=metric(),g=gesture;
  if(pointers.size===1&&Math.hypot(x-g.x,y-g.y)<5&&g.id!==null)return;
  g.id=null;
  if(pointers.size===2&&g.d<8){if(d>=8)begin(null);return;}
  svg.classList.add('cm-map-dragging');
  move(x,y,g.zoom*(pointers.size===2?d/g.d:1),g.u,g.v);
 };
 svg.onpointerup=e=>{
  if(!gesture||!pointers.delete(e.pointerId))return;
  if(pointers.size){begin(null);return;}
  const [x,y]=local(e),g=gesture;
  gesture=null;svg.classList.remove('cm-map-dragging');
  if(g.id!==null&&Math.hypot(g.x-x,g.y-y)<6)pick(g.id);
 };
 svg.onpointercancel=e=>{if(pointers.has(e.pointerId))reset();};
 svg.onlostpointercapture=e=>{
  if(pointers.has(e.pointerId)&&!svg.hasPointerCapture(e.pointerId))reset();
 };
 for(const event of ['gesturestart','gesturechange','gestureend'])svg.addEventListener(event,e=>e.preventDefault(),{passive:false});
 svg.onclick=e=>{if(e.detail===0)pick(from(e));};
 svg.addEventListener('wheel',e=>{
  if(!parcels.size)return;
  if(!e.ctrlKey&&!e.metaKey)return;
  e.preventDefault();const [x,y]=local(e);
  move(x,y,zoom*Math.exp(-e.deltaY*.008),cx+x/(unit*zoom),cy+y/(unit*zoom));
 },{passive:false});
 svg.onfocusin=e=>{
  const id=from(e),p=parcels.get(id);if(!p||p.muted)return;
  setRover(id);
  pickLine();
 };
 svg.onfocusout=()=>queueMicrotask(()=>{if(!dead)pickLine();});
 svg.onkeydown=e=>{
  const id=from(e);if(id==null)return;
  if(e.key==='Enter'||e.key===' '){e.preventDefault();pick(id);return;}
  const delta=({ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1})[e.key];
  if(!delta)return;
  e.preventDefault();
  const active=[...parcels.keys()].filter(k=>!parcels.get(k).muted);
  if(!active.length)return;
  const next=active[(active.indexOf(id)+delta+active.length)%active.length],p=parcels.get(next);
  if(zoom>1)move(0,0,zoom,p.loc.x,p.loc.y);
  setRover(next).focus({preventScroll:true});
 };
 function fitMap(){spotlight=null;showMenu(false);reset();layout(true);}
 fit.onclick=fitMap;
 function step(factor){showMenu(false);reset();move(0,0,zoom*factor,cx,cy);}
 minus.onclick=()=>step(1/1.6);plus.onclick=()=>step(1.6);
 const observer=new ResizeObserver(()=>{reset();layout(false);});observer.observe(pane);
 window.addEventListener('blur',reset);
 return {update,focusLot,fit:fitMap,destroy(){
  dead=true;observer.disconnect();window.removeEventListener('blur',reset);
  reset();parcels.clear();pane.remove();
 }};
}

return {communityMap: communityMap};
})();


// takeoff-house-import.mjs
const __acf56_45 = (() => {

// Parse house lists locally. No rows are committed until the caller reviews the full result.
function boxTemplate(){
 return '\uFEFFName,Width (ft),Depth (ft),Foundation type\r\nExample 1,40,46,Crawl\r\nExample 2,36,52.5,Slab\r\n';
}
const boxLimit=250, mib=1024*1024;
const tooLarge='Use a smaller sheet with up to 250 houses and 64 columns.';
const badWorkbook='Couldn’t read the workbook. Save the house list as a new XLSX or CSV file.';
const invalidCell=Symbol('nonliteral');
function checkList(ok,message=badWorkbook){if(!ok)throw Error(message);}
function boxDimension(input){
 const raw=String(input).trim().toLowerCase().replace(/[′‘’]/g,"'").replace(/[″“”]/g,'"')
   .replace(/(?:ft|feet|foot)\.?/g,"'").replace(/(?:inches|inch|in)\.?/g,'"')
   .replace(/[−–]/g,'-').replace(/[¼½¾⅛⅜⅝⅞]/g,c=>' '+({'¼':'1/4','½':'1/2','¾':'3/4','⅛':'1/8','⅜':'3/8','⅝':'5/8','⅞':'7/8'}[c]));
 function amount(s){
  if(/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(s))return +s;
  const m=/^(?:(\d+)(?:\s+|-))?(\d+)\s*\/\s*(\d+)$/.exec(s);
  return m&&+m[3]>0?+(m[1]||0)+(+m[2]/+m[3]):NaN;
 }
 if(!raw.includes("'"))return raw.endsWith('"')?amount(raw.slice(0,-1).trim())/12:amount(raw);
 const [ft,inch,extra]=raw.split("'");
 if(extra!==undefined)return NaN;
 const whole=amount(ft.trim());
 if(!inch.trim())return whole;
 const part=amount(inch.trim().replace(/^-/,'').replace(/"$/,'').trim());
 return Number.isInteger(whole)&&part<12?whole+part/12:NaN;
}
function houseHeader(value){
 if(typeof value!=='string')return '';
 const title=value.toLowerCase().replace(/[^a-z0-9]/g,'');
 if(/^foundation(?:type)?(?:optional)?$/.test(title))return 'foundation';
 if(/^(?:(?:house|home|model|product|plan|box|housetype|floorplan|houseplan|housebox)(?:name|type|model)?|name|homemodelname|housemodelname)$/.test(title))return 'name';
 const size=title.replace(/^(?:housebox|house|home|box|overall|model|plan|building|footprint)/,'').replace(/(?:in)?(?:ft|feet)$/,'');
 if(['width','frontwidth','widthfront','w','wide','front'].includes(size))return 'width';
 return ['depth','d','length','deep'].includes(size)?'depth':'';
}
function boxFoundation(value,row){
 const type=value.toLowerCase().replace(/[\s._–-]+/g,'').replace(/foundation$/,'');
 if(['crawl','crawlspace','ventedcrawl','ventedcrawlspace','sealedcrawl','sealedcrawlspace'].includes(type))return 'Crawl';
 if(['slab','slabongrade','concreteslab','concreteslabongrade','sog','monolithicslab'].includes(type))return 'Slab';
 if(['basement','fullbasement','walkoutbasement','partialbasement','bsmt'].includes(type))return 'Basement';
 if(['unspecified','notspecified','tbd','unknown'].includes(type))return 'Unspecified';
 throw Error(row+'Choose Crawl, Slab, Basement or Unspecified for the foundation type, or leave it blank.');
}
function boxesFromRows(rows){
 const fields=['name','width','depth'],seen=new Map(),boxes=[];
 let cols;
 for(const {line,cells} of rows){
  if(!cols){
   const labels=cells.map(houseHeader);
   if(!fields.every(k=>labels.includes(k)))continue;
   checkList(fields.every(k=>labels.indexOf(k)===labels.lastIndexOf(k)),'Use just one Name, Width and Depth column.');
   checkList(labels.indexOf('foundation')===labels.lastIndexOf('foundation'),'Use just one Foundation type column.');
   cols=[...fields,'foundation'].map(k=>labels.indexOf(k));
   continue;
  }
  const values=cols.map(i=>cells[i]??'');
  const row='Row '+line+' · ';
  checkList(!values.includes(invalidCell),row+'Paste formulas as values in the house name, width, depth and foundation type columns.');
  const [name,w,d,type]=values.map(v=>v.trim().normalize('NFC'));
  if(!name&&!w&&!d&&!type)continue;
  checkList(name&&name.length<=80&&!/^[=+@-]|[<>\x00-\x1f\x7f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/.test(name),row+'Enter a house name up to 80 characters without angle brackets or formula prefixes.');
  const key=name.toLowerCase().replace(/\s+/g,' ');
  checkList(!seen.has(key),row+'This house name repeats row '+seen.get(key)+'. Use distinct names.');
  seen.set(key,line);
  const width=boxDimension(w),depth=boxDimension(d);
  for(const [label,n] of [['width',width],['depth',depth]]){
   checkList(n>=.000001&&n<=5000,row+'Check the '+label+'. Use positive feet up to 5,000, such as 40.5 or 40′ 6″.');
  }
  checkList(boxes.length<boxLimit,tooLarge);
  const box={name,width,depth};
  if(type)box.foundation=boxFoundation(type,row);
  boxes.push(box);
 }
 checkList(cols,'Include columns named Name, Width (ft) and Depth (ft) on the first nonempty sheet.');
 checkList(boxes.length,'Add at least one house under the column headings.');
 return boxes;
}
function delimitedBoxes(bytes,tab){
 const utf16=bytes[0]===255&&bytes[1]===254?'utf-16le':bytes[0]===254&&bytes[1]===255?'utf-16be':null;
 let text;
 try{text=new TextDecoder(utf16||'utf-8',{fatal:true}).decode(bytes);}
 catch{text=new TextDecoder('windows-1252').decode(bytes);}
 checkList(!text.includes('\0'),'Choose a plain CSV, TSV or XLSX file.');
 const first=/^sep=([;,\t])(?:\r\n?|\n)/i.exec(text);
 if(first)text=text.slice(first[0].length);
 text=text.replace(/\r\n?/g,'\n');
 const head=text.split('\n',12).find(line=>/[;,\t]/.test(line))||'';
 const sep=first?.[1]||(tab||head.includes('\t')?'\t':head.includes(';')?';':',');
 const rows=[];
 let line=1,start=1,value='',cells=[],quoted=false,closed=false;
 for(let i=0;i<=text.length;i++){
  const c=i===text.length?'\n':text[i];
  if(quoted){
   if(c==='"'){
    if(text[i+1]==='"'){value+='"';i++;}
    else {quoted=false;closed=true;}
   }else{if(c==='\n')line++;value+=c;}
  }else if(c===sep||c==='\n'){
   cells.push(value);value='';closed=false;
   checkList(cells.length<=64,tooLarge);
   if(c==='\n'){
    if(cells.some(v=>v.trim()))rows.push({line:start,cells});
    start=++line;cells=[];
    checkList(rows.length<=boxLimit+25,tooLarge);
   }
  }else if(c==='"'&&!value&&!closed)quoted=true;
  else if(closed)checkList(/\s/.test(c),'Row '+start+' · Check the quotation marks.');
  else value+=c;
  checkList(value.length<=4096,'Row '+start+' · Shorten the cell text or check the quotation marks.');
 }
 checkList(!quoted,'Row '+start+' · Close the quoted field.');
 const headers=rows.find(row=>['name','width','depth'].every(k=>row.cells.map(houseHeader).includes(k)));
 if(headers)for(const row of rows)if(row.line>headers.line)checkList(!row.cells.slice(headers.cells.length).some(v=>v.trim()),'Row '+row.line+' · Extra columns found. Check commas and use decimal points.');
 return rows;
}

// Read just the OOXML parts needed for the first visible sheet with data.
// Cap declared and actual output sizes before creating an XML document.
function workbookFiles(bytes){
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),files=new Map();
 const u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true);
 const decode=a=>new TextDecoder('utf-8',{fatal:true}).decode(a);
 let end=bytes.length-22;
 while(end>=0&&end>=bytes.length-65557&&u32(end)!==0x06054b50)end--;
 checkList(end>=0&&u32(end)===0x06054b50&&end+22+u16(end+20)===bytes.length);
 let offset=u32(end+16);
 const count=u16(end+10);
 checkList(!u16(end+4)&&!u16(end+6)&&u16(end+8)===count&&offset+u32(end+12)===end);
 checkList(count<=512,tooLarge);
 for(let i=0;i<count;i++){
  checkList(offset+46<=end&&u32(offset)===0x02014b50);
  const flags=u16(offset+8),method=u16(offset+10),crc=u32(offset+16);
  const size=u32(offset+20),raw=u32(offset+24),length=u16(offset+28),local=u32(offset+42);
  const name=decode(bytes.subarray(offset+46,offset+46+length));
  checkList(!(flags&1),'Choose a workbook without a password.');
  checkList(!files.has(name)&&local+30<end&&u32(local)===0x04034b50);
  const start=local+30+u16(local+26)+u16(local+28);
  checkList(start+size<=u32(end+16)&&u16(local+8)===method&&!(u16(local+6)&1));
  files.set(name,{method,crc,raw,payload:bytes.subarray(start,start+size)});
  offset+=46+length+u16(offset+30)+u16(offset+32);
 }
 checkList(offset===end);
 let budget=8*mib;
 return async function part(name,type){
  const entry=files.get(name);
  checkList(entry&&(entry.method===8||entry.method===0));
  const {method,raw,crc,payload}=entry;
  budget-=raw;
  checkList(raw<=3*mib&&budget>=0,tooLarge);
  let data=payload;
  if(method===8){
   let inflater;
   try{inflater=new DecompressionStream('deflate-raw');}
   catch{throw Error('This browser can’t unpack XLSX files. Save the sheet as CSV and upload again.');}
   const reader=new Blob([payload]).stream().pipeThrough(inflater).getReader();
   data=new Uint8Array(raw);
   let n=0;
   try{
    while(true){
     const {value,done}=await reader.read();if(done)break;
     checkList(n+value.length<=raw);data.set(value,n);n+=value.length;
    }
    checkList(n===raw);
   }finally{await reader.cancel().catch(()=>{});}
  }
  checkList(data.length===raw);
  let check=-1;
  for(const byte of data){
   check^=byte;
   for(let bit=0;bit<8;bit++)check=check&1?0xedb88320^(check>>>1):check>>>1;
  }
  checkList(((check^-1)>>>0)===crc);
  const xml=decode(data);
  checkList(!/<!DOCTYPE|<!ENTITY/i.test(xml));
  checkList((xml.match(/</g)||[]).length<100000,tooLarge);
  const root=new DOMParser().parseFromString(xml,'application/xml').documentElement;
  checkList(root?.localName===type&&!root.getElementsByTagNameNS('*','parsererror').length);
  return root;
 };
}
async function excelBoxes(bytes){
 const part=workbookFiles(bytes),book=await part('xl/workbook.xml','workbook');
 const rels=await part('xl/_rels/workbook.xml.rels','Relationships');
 const all=(el,tag)=>Array.from(el.getElementsByTagNameNS('*',tag));
 const direct=(el,tag)=>Array.from(el.children).filter(child=>child.localName===tag);
 const sheets=new Map();
 let sharedPath,strings;
 for(const rel of all(rels,'Relationship')){
  if(rel.getAttribute('TargetMode')==='External')continue;
  const target=rel.getAttribute('Target')||'',type=rel.getAttribute('Type')||'';
  const path=target.startsWith('/')?target.slice(1):'xl/'+target.replace(/^\.\//,'');
  if(type.endsWith('/sharedStrings'))sharedPath=path;
  if(type.endsWith('/worksheet'))sheets.set(rel.getAttribute('Id'),path);
 }
 const richText=cell=>all(cell,'t').filter(t=>t.parentNode.localName!=='rPh').map(t=>t.textContent).join('');
 const group=direct(book,'sheets')[0];checkList(group);
 for(const sheet of direct(group,'sheet')){
  if(sheet.hasAttribute('state')&&sheet.getAttribute('state')!=='visible')continue;
  const rid=Array.from(sheet.attributes).find(a=>a.localName==='id')?.value;
  if(!sheets.has(rid))continue;
  const ws=await part(sheets.get(rid),'worksheet');
  const rows=[],sheetData=direct(ws,'sheetData')[0];
  if(!sheetData)continue;
  for(const row of direct(sheetData,'row')){
   const line=Number(row.getAttribute('r'))||rows.length+1,cells=[];
   let col=0;
   for(const cell of direct(row,'c')){
    const ref=cell.getAttribute('r');
    if(ref){
     const letters=/^([A-Z]{1,3})\d+$/.exec(ref)?.[1];
     checkList(letters);
     col=Array.from(letters).reduce((n,s)=>n*26+s.charCodeAt(0)-64,0)-1;
    }
    const type=cell.getAttribute('t')||'n';
    const v=all(cell,'v')[0]?.textContent??'';
    let value;
    if(all(cell,'f').length)value=invalidCell;
    else if(type==='s'){
     if(!strings)strings=direct(await part(sharedPath,'sst'),'si').map(richText);
     checkList(/^\d+$/.test(v)&&+v<strings.length);value=strings[+v];
    }else if(type==='inlineStr')value=richText(cell);
    else value=['str','n'].includes(type)?v:invalidCell;
    if(value===invalidCell||value.trim()){
     checkList(col<64,tooLarge);checkList(cells[col]===undefined);cells[col]=value;
    }
    col++;
   }
   if(cells.length)rows.push({line,cells});
   checkList(rows.length<=boxLimit+25,tooLarge);
  }
  if(rows.length)return rows;
 }
 throw Error('Choose a workbook with a visible sheet containing house sizes.');
}
async function readBoxes(file){
 checkList(file?.size>0,'Choose a house list with at least one house.');
 checkList(file.size<=5*mib,'Choose a house list under 5 MB.');
 const ext=String(file.name).split('.').pop().toLowerCase();
 checkList(['xlsx','csv','tsv'].includes(ext),'Choose an XLSX, CSV or TSV file.');
 let bytes;
 try{bytes=new Uint8Array(await file.arrayBuffer());}
 catch{throw Error('Couldn’t open this file. Check that it is available on this device.');}
 try{return boxesFromRows(ext==='xlsx'?await excelBoxes(bytes):delimitedBoxes(bytes,ext==='tsv'));}
 catch(e){
  if(e?.constructor===Error)throw e;
  throw Error(ext==='xlsx'?badWorkbook:'Couldn’t read the house list. Check your CSV or TSV.');
 }
}

return {boxTemplate: boxTemplate, readBoxes: readBoxes};
})();

// takeoff-community-fit.mjs
const __acf56_36 = (() => {
const bulbPlacements = __acf56_2.bulbPlacements;
const offeredIndices = __acf56_37.offeredIndices;
const offerEditor = __acf56_37.offerEditor;
const lotNumber = __acf56_37.lotNumber;
const comparisonRows = __acf56_37.comparisonRows;
const foundationFor = __acf56_11.foundationFor;
const accessFor = __acf56_11.accessFor;
const accessNote = __acf56_11.accessNote;
const inletNote = __acf56_11.inletNote;
const waterNote = __acf56_11.waterNote;
const ruleStatus = __acf56_11.ruleStatus;
const slabLot = __acf56_11.slabLot;
const setSlabLot = __acf56_11.setSlabLot;
const preferAccess = __acf56_11.preferAccess;
const openGradeView = __acf56_19.openGradeView;
const relief = __acf56_15.relief;
const runFits = __acf56_38.runFits;
const communityMap = __acf56_44.communityMap;
const readBoxes = __acf56_45.readBoxes;
const boxTemplate = __acf56_45.boxTemplate;
const evaluateFit = __acf56_46;
const streetBearing = __acf56_47;
const drawLot = __acf56_48;
const pinecrest = __acf56_49;
const withoutPorch = __acf56_50;
const contours = __acf56_51;




// Community screening owns no automatic placement, approval or saved pose.
// Build the comparison again from live geometry whenever the workspace opens.









const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=n=>String(+n.toFixed(5));
const dim=m=>[Math.max(...m.parts.map(t=>t.x+t.w)),Math.max(...m.parts.map(t=>t.y+t.d))];
const size=m=>dim(m).map(num).join(' × ')+' ft';
const orientation=i=>['Per plan','Reverse'][i];
const title={fits:'Fits',tight:'Fits tight',review:'Review',conflict:'Conflict',no:'Conflict',blocked:'Inlet conflict',excluded:'No slab',waiting:'Checking'};
const boxModel=b=>({name:b.name,parts:[{kind:'body',x:0,y:0,w:b.width,d:b.depth}]});
const fmt=formatClearance;
const q=v=>'"'+(typeof v==='string'&&/^[\s\u0000-\u001f]*[=+@-]/.test(v)?"'":'')+String(v??'').replaceAll('"','""')+'"';
const csv=rows=>'\uFEFF'+rows.map(r=>r.map(q).join(',')).join('\r\n')+'\r\n';
const sameName=s=>s.trim().toLowerCase().replace(/\s+/g,' ');
const samplePlans=()=>[{name:'Hazel · Crawl',foundationType:'Crawl',doorWidth:16,parts:[
 {kind:'body',x:0,y:4,w:40,d:37},{kind:'garage',x:19.708333,y:2,w:20.291667,d:20},
 {kind:'porch',x:2.25,y:41,w:14,d:10},{kind:'extra',x:10.875,y:0,w:8.833333,d:4}
 ]},{...pinecrest(),foundationType:'Slab'}];
const foundationTypes=['Unspecified','Crawl','Slab','Basement'];
const optionTypes=foundationTypes.map(t=>'<option>'+t+'</option>').join('');
const typeFor=(project,e)=>foundationFor(project,e.key,e.model,e.foundation);
const rangeFt=n=>n==null?'—':n.toFixed(2)+' ft';
const flagSlab=(p,e,t)=>!!(typeFor(p,e)==='Slab'&&p.communitySlabLimit&&t?.terrain&&+t.terrain.proposed.toFixed(2)>=p.communitySlabLimit);
const gradeText=(p,e,t)=>{
 if(!t?.fit.fits)return '';
 if(!t.terrain)return 'Check grades';
 return flagSlab(p,e,t)?'Slab cost review':'';
};
const glyphs={best:'M12 2.5l2.88 5.88 6.49.95-4.68 4.57 1.1 6.45L12 17.3l-5.79 3.05 1.1-6.45-4.68-4.57 6.49-.95z',search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-1 5 6 6',next:'m9 5 7 7-7 7',expand:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',collapse:'M9 3v6H3m18 0h-6V3m0 18v-6h6M3 15h6v6',offers:'m3 6 2 2 4-5m-6 11 2 2 4-5M12 6h9m-9 8h9M3 21h18',grade:'M2 19h20M3 15l5-7 4 5 4-8 5 10M3 4h5',box:'M3 3h18v18H3z M8 3v4 M13 3v3 M18 3v4 M3 9h4 M3 14h3 M3 19h4',upload:'M12 16V3m-5 5 5-5 5 5M4 14v6h16v-6',export:'M12 3v13l-5-5m5 5 5-5M4 15v6h16v-6',map:'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15',
 list:'M3 5h18v14H3zM3 10h18M3 14.5h18M10 5v14',mix:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 edit:'M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4',close:'m6 6 12 12M6 18 18 6',back:'M15 5l-7 7 7 7',check:'m4 12 5 5 11-11',plus:'M5 12h14M12 5v14',flag:'M5 21V4c4-4 9 4 15 0v10c-6 4-11-4-15 0'};
const icon=k=>'<svg aria-hidden="true" class="cm-i" viewBox="0 0 24 24"><path d="'+glyphs[k]+'"/></svg>';
const point=(s,label=title[s])=>'<span class="cm-tag" data-state="'+s+'"><i></i>'+esc(label)+'</span>';
function thumb(m){
 const [w,d]=dim(m),space=Math.max(w,d)*.023;
 return '<svg class="cm-plan" viewBox="'+[-space,-space,w+space*2,d+space*2].join(' ')+'" aria-hidden="true">'+m.parts.map(t=>'<rect x="'+t.x+'" y="'+(d-t.y-t.d)+'" width="'+t.w+'" height="'+t.d+'" fill="'+({body:'#aec7ed',garage:'#4a6499',porch:'#148575',extra:'#8780b7'}[t.kind])+'" stroke="#354e79" stroke-width="'+space+'"/>').join('')+'</svg>';
}
function catalog(host,examples){
 const all=[];
 function entry(key,model,source,opts={}){
  const hasPorch=model.parts.some(p=>p.kind==='porch'),plain=hasPorch&&withoutPorch(model);
  const variants=[];
  if(plain)variants.push({model:plain,omit:true,name:'Without porch'});
  variants.push({model,omit:false,name:hasPorch?'With porch':opts.box?'Box only':'Base plan'});
  const foundation=foundationFor({},key,model,opts.foundation);
  all.push({key,model,source,variants,...opts,foundation:foundationTypes.includes(foundation)?foundation:'Unspecified'});
 }
 for(const m of host.models)entry('plan.'+m.id,m.model,m.model.boxOnly?'House box':Number.isInteger(m.file)?'Foundation PDF':'Custom plan',{planId:m.id,box:!!m.model.boxOnly});
 if(examples)for(const m of samplePlans())if(!all.some(e=>sameName(e.model.name)===sameName(m.name)))entry('ref.'+m.name,m,'Example plan',{sample:true});
 for(const b of host.project.communityBoxes||[])entry('box.'+b.id,boxModel(b),'House box',{box:true,boxId:b.id,foundation:b.foundation});
 for(const b of host.project.housePlans||[])entry('type.'+b.id,boxModel(b),'House type',{box:true});
 return all;
}
const classify=classifyGeometry;
function measurePose(row,model,pose,i){
 const {lot,scale}=row;
 const fit=evaluateFit(lot,scale,model,!!i,pose);
 const offset=(pose.angle-streetBearing(lot,scale)+540)%360-180;
 let terrain=null;
 try{terrain=relief(fit,scale,row.sample);}catch{ /* Keep fit results independent of grading coverage. */ }
 const access=accessFor(row.civil,lot,scale,model,fit,pose);
 const geometry=classify(fit);
 return {...geometry,geometry,pose,fit,offset,terrain,access};
}
function evaluate(host,row,variant,poses,issue){
 if(issue||!poses.length)return {state:'review',issue:issue||'Check plan setup',items:[]};
 try{
  const {lot,scale}=row,model=variant.model;
  poses=bulbPlacements(lot,scale,model,poses,row.civil,row.sample);
  const items=poses.map((pose,i)=>measurePose(row,model,pose,i));
  const initial=items.length===1?{index:0,reason:''}:host.chooseOrientation(lot,scale,model,items.map(t=>t.fit),poses,row.sample);
  return {items,initial};
 }catch{return {state:'review',issue:'Check lot boundary and dimensions.',items:[]};}
}
// Apply policy only to the fresh display results. Never write a pass or
// failure into the raw setback result or reuse an old restriction after edits.
function classifyGroup(group,row,type){
 if(!group)return;
 const rule=ruleStatus(row.noSlab,type);
 group.rule=rule;
 if(!group.items.length){
  group.state=rule&&type==='Slab'?'excluded':'review';
  return;
 }
 for(const t of group.items)Object.assign(t,placementPolicy(t,row,rule,rule&&type==='Slab',accessNote,inletNote));
 const pick=chooseHand(group.items,preferAccess(group.initial,group.items.map(t=>t.access)));
 group.state=group.items[pick.index].state;
 group.pick=acceptable(group.state)?pick:{index:pick.index,reason:'',detail:''};
}
// One gate for Community fit and Lot quantities. Recheck this exact variant,
// never the preferred orientation or another house. A provisional quantity
// can be useful for budgeting without qualifying as a customer choice.
function buyerCheck(project,row,e,v,ri,allowances,source){
 const g=v.results[ri];
 if(!g)return;
 // Cache measurements only. Withdrawal and reapproval take effect immediately
 // in the same workspace, without restarting the solver or changing geometry.
 function offered(a){
  if(!a.tightEligible||!source?.lot?.customerLayouts||
    !approvalsFor(project,source,row,[a]).indices.length)return a;
  return {...a,tightApproved:true,status:'fit',reason:'',q:{...a.q,status:'fit'}};
 }
 const cache=new Map();
 g.validate=i=>{
  if(cache.has(i))return offered(cache.get(i));
  const model=v.model,t=g.items[i],garage=model.parts.find(p=>p.kind==='garage');
  const candidate={...row,model,t,approvalPlan:e.approvalPlan,reverse:!!i,state:t?.state||g.state,originLabel:'Customer option',
   usable:!!(t?.fit?.fits&&t.fit.inLot&&garage&&!g.rule&&!g.issue&&!t.access?.blocked),
   reason:g.rule||g.issue||t?.reason||(!garage?'Add a garage and a door width.':''),
   resizeDrive:width=>garage&&t&&accessFor(row.civil,row.lot,row.scale,{...model,doorWidth:width},t.fit,t.pose)};
  const q=surfaceEstimate(candidate,allowances);
  const fail=['blocked','no','excluded'].includes(t?.state||g.state)||t?.access?.blocked||t?.access?.hits?.length;
  const unknown=!t||g.issue||!garage||!model.doorWidth||g.rule&&t.state!=='excluded';
  const current=!!(!e.sample&&project.communityOfferedPlans?.includes(e.key));
  const access=t?.access;
  const ok=!!(row.parcelLabel!=='mismatch'&&current&&t?.state==='fits'&&candidate.usable&&access?.status==='clear'&&access.drive?.length&&
    !access.uncertainFront&&!access.water?.length&&!fail&&q.status==='fit');
  const status=ok?'fit':fail?'hold':unknown?'review':q.status==='hold'?'hold':'review';
  const reason=ok?'':q.reason||(!current?'Set offered plans in Community fit.':
   access?.uncertainFront?'Confirm the inlet location.':access?.water?.length?'Check waterline easement.':'Verify the house and driveway.');
  const result={status,reason,plan:model.name,foundation:typeFor(project,e),key:e.key,porch:model.parts.some(p=>p.kind==='porch'),
   reverse:!!i,garage:bearing(model,!!i),q,candidate};
  if(current&&!unknown&&!fail&&tightCandidate(result)){
   result.tightEligible=true;
   result.tightEstimateNotes=q.estimateNotes;
   result.tightNote=[...tightLines(t.fit),...q.estimateNotes].join('\n');
   result.reason=result.tightNote;
  }
  cache.set(i,result);return offered(result);
 };
}
function lotAllowances(project,row){
 const store=project.lotQuantities;
 if(store?.version!==1)return {};
 const key=JSON.stringify([row.sheetIndex,project.sheets[row.sheetIndex]?.lots?.[row.lotIndex]?.points]);
 const single=Array.isArray(store.lots)?store.lots.find(x=>x?.key===key)?.values:null;
 return cleanAllowances({...store.base,exclude:0,entryOffset:0,...single});
}
function yardNote(lot){
 return lot.yardEdgesUncertain?(lot.screeningNote||'Verify yard edges against the plat.'):'';
}
function advice(lot){
 return [yardNote(lot),lot.roles?.includes('street')?'Check the corner setbacks and sight easement.':''].filter(Boolean).join(' ');
}
function frame(name){
 return `<div class="cm-desk">
 <div class="cm-heading"><div><button class="cm-link" data-cm="back">${icon('back')}${esc(name||'Project home')}</button><h1>Community fit</h1></div>
 <div data-search-home><form class="cm-search" data-cm="search" role="search" autocomplete="off">
 <label>${icon('search')}Find lot<input type="search" inputmode="numeric" enterkeyhint="go" data-cm="lot" aria-label="Find a lot" placeholder="Lot #" maxlength="80"></label>
 <button type="submit" data-cm="go" class="cm-primary" aria-label="Go to lot">Go ${icon('next')}</button>
 <section data-cm="matches" role="status" hidden></section></form></div>
 <div class="cm-actions"><button data-cm="export" disabled>${icon('export')}Export CSV</button><button data-cm="boxes">${icon('box')}Add boxes</button><button data-cm="pdf" class="cm-primary">${icon('upload')}Foundation PDFs</button></div></div>
 <div data-cm="error" role="alert" class="cm-caution" hidden></div>
 <div class="cm-layout">
 <aside class="cm-library ac-surface">
 <div class="cm-lhead"><h2>Project plans</h2><span data-cm="n"></span></div>
 <div class="cm-roster-bar"><button data-cm="offers" aria-haspopup="dialog">${icon('offers')}Offered plans <b data-cm="offercount"></b>${icon('next')}</button></div>
 <button type="button" data-cm="feasibility" aria-haspopup="dialog" disabled>${icon('map')}Community feasibility</button>
 <button type="button" data-cm="best" aria-pressed="false">${icon('best')}Best plan per lot</button>
 <div data-cm="scope" class="cm-tabs" role="group" aria-label="Plans to compare and export" hidden><button data-scope="offered">Offered</button><button data-scope="all">All plans</button></div>
 <input type="search" data-cm="find" aria-label="Find a house" placeholder="Find a house" hidden>
 <small class="cm-count-note" data-cm="countNote" hidden>Counts include Fits and Fits tight</small>
 <div data-cm="list"></div>
 <div class="cm-account" hidden><button data-cm="account" class="cm-link" aria-haspopup="dialog">${icon('offers')}My plan library</button><small data-cm="added" role="status"></small></div>
 <div data-cm="examples" hidden><button class="cm-link" data-cm="load"></button></div>
 <div class="cm-progress"><div><span data-cm="progress" role="status"></span><button class="cm-link" data-cm="stop">Pause</button></div><progress data-cm="bar" max="1" value="0"></progress></div>
 </aside>
 <section class="cm-right"><div class="cm-top ac-surface">
 <div class="cm-meta"><div data-cm="identity"></div><div class="cm-actions">
 <label class="cm-type">Foundation<select data-cm="type" aria-label="Foundation type">${optionTypes}</select></label><button class="cm-link" data-cm="edit"></button><button class="cm-link" data-cm="remove" hidden>Remove box</button></div>
 <div data-cm="planner" hidden><label>Strategy <select data-cm="strategy" aria-label="Plan strategy"><option value="clearance">Best clearance</option><option value="largest">Largest house</option><option value="street">Street variety</option><option value="mix">Builder mix</option></select></label><button type="button" data-cm="editMix" hidden>Edit mix</button></div></div>
 <div class="cm-select"><div data-cm="porch" class="cm-tabs" aria-label="Covered porch" role="group"></div><button type="button" data-cm="better" aria-pressed="false" hidden></button><select data-cm="orientation" aria-label="Orientation"><option value="best">Either orientation</option><option value="0">Per plan</option><option value="1">Reverse</option></select></div>
 <div data-cm="gains" hidden></div>
 <div data-cm="stats" aria-label="Filter lots by fit"></div>
 <div data-cm="civilNotice" role="note" hidden style="font-size:13px;line-height:1.4;border-left:3px solid #b38034;background:#fff6e4;color:#75511f;border-radius:5px;padding:8px 12px;margin-top:10px"><strong>Driveway access needs review.</strong> Some lots lack verified curb and inlet locations. Check the civil drawings before relying on a fit.</div>
 </div>
 <div class="cm-board ac-surface">
 <div class="cm-tools"><div class="cm-tabs" role="group" aria-label="View">
 <button data-mode="map">${icon('map')}Map</button><button data-mode="lots">${icon('list')}Lots</button><button data-mode="grade">${icon('grade')}Grades</button><button data-mode="all">${icon('mix')}Compare</button></div>
 <div class="cm-actions" data-map-home><select data-cm="sheet" aria-label="Map sheet" hidden></select><select data-cm="filter" aria-label="Filter lots"><option value="">All lots</option><option value="fits">Fits</option><option value="tight">Fits tight</option><option value="review">Review</option><option value="conflict">Conflict</option><option value="no">Setback conflict</option><option value="blocked">Inlet conflict</option><option value="inlet">Driveway hits inlet</option><option value="noslab">No slab lots</option><option value="excluded">Slab excluded</option><option value="water">Waterline notes</option><option value="yards">Check yards</option><option value="per">Per plan only</option><option value="rev">Reverse only</option><option value="improve">Porch gains</option><option value="held">Customer choices</option><option value="repeat">Same next door</option><option value="base">Needs porch off</option><option value="missing">Check grades</option><option value="slab">Slab cost review</option></select><button data-cm="full" aria-haspopup="dialog" aria-label="Full screen map">${icon('expand')}<span>Full screen</span></button></div></div>
 <section data-cm="gradebar" hidden>
 <div class="cm-line"><h3 data-cm="gradeTitle"></h3><select data-cm="sort" aria-label="Order by grade range"><option value="proposed">Proposed · high first</option><option value="proposed-up">Proposed · low first</option><option value="existing">Existing · high first</option><option value="existing-up">Existing · low first</option><option value="lot">Lot number</option></select></div>
 <p>Estimated high to low across the selected footprint on the 5 ft grid. Gaps need a grade check.</p>
 <div class="cm-line" data-cm="slabline"><label>Flag slab costs at <input type="number" data-cm="limit" min="0.01" max="999" step="0.01" inputmode="decimal" placeholder="Set ft" aria-label="Slab review threshold in feet"> ft or more of proposed change</label><button data-cm="apply">Apply</button><button data-cm="cancelLimit" class="cm-link">Clear</button></div>
 <p data-cm="limitError" role="alert" class="cm-bad" hidden>Enter feet to two decimal places, from 0.01 to 999.</p>
 <div data-cm="gradeCount"></div>
 </section>
 <div data-cm="map"></div><div data-cm="comparebar" class="cm-matrix-title" hidden></div><div data-cm="table" hidden></div><div data-cm="empty" hidden></div>
 <div class="cm-foot"><span data-cm="caption"></span><button class="cm-link" data-cm="show">View lot list</button></div>
 </div>
 <details class="cm-basis"><summary data-cm="basis">Fit criteria</summary>
 <p><b>Fits</b> clears the setbacks by more than 6 inches and up to 1 ft in front, with at least 1 ft extra on the other edges. <b>Fits tight</b> is within setbacks but has a smaller buffer or a deeper front placement. Check any margin of 6 inches or less before proceeding.</p>
 <p><b>Review</b> means the driveway, lot edges or plan details still need checking. <b>Conflict</b> means the search found a setback conflict, an inlet overlap or a foundation restriction. Use the lot filter to see each cause.</p>
 <p><b>Best plan per lot</b> tests only your offered plans for the selected porch option. Fixed plans keep their only layout. <b>Best clearance</b> keeps the original order. It favors Fits, then Fits tight, then margins over 6 inches before comparing footprint size. <b>Largest house</b> favors the largest eligible footprint, including garage and selected porch, even when tight. It counts overlapping sections once. <b>Builder mix</b> gets as close as possible to the percentage targets across qualifying lots, then favors clearance. Set a plan to 0% to exclude it from automatic picks. Filters do not change the allocation.</p>
 <p><b>Street variety</b> looks for different models next door within the best available fit class. It uses shared side lot lines on the same sheet. Builder mix also spreads models when target counts and placement priorities allow. Use the Same next door filter to see repeats. These are model suggestions only. Elevations, colors and completed homes are outside this check.</p>
 <p>Approve the exact house, porch and garage side under <b>Lot quantities → Lot approvals</b> first. To record a buyer’s decision, open that layout here and tap <b>Keep customer choice</b>. The choice stays on that lot across strategies and counts toward your mix, even with a 0% target. A blue outline marks it. Check any choice that stops qualifying. Use <b>Return lot to automatic picks</b> to release it.</p>
 <p><b>Better without porch</b> shows lots where removing the porch improves the best available fit class to Fits or Fits tight. The proposed alternative can change the house or garage side. It leaves the active allocation unchanged. Review candidates are preliminary. Conflicts have no recommended plan. Saved custom fits stay separate.</p>
 <p>Projected drives extend from garage doors to the mapped curb. Any contact with an inlet blocks that placement. A gap of 6 inches or less needs review. Switch orientations or adjust the house to clear it. Check access when a door, frontage or curb cannot be verified. A waterline crossing is a note only.</p>
 <p>No slab applies to all slab plans and both porch options on that lot. Other foundation types stay eligible. Set an unspecified type to check eligibility. Use the lot toggle again to remove the restriction. Box checks omit the driveway when there is no garage.</p>
 <p>Check yards marks uncertain frontage or side assignments. Confirm plat restrictions, easements and driveway access separately. Orientation preferences use comparable proposed grades when available, corner distance, street alignment and clearance.</p>
 <p>Grades compares the highest and lowest modeled elevations under the placed sections, including the chosen porch. The 5 ft grid is available for the registered Berkley plan. A slab flag uses your project’s proposed grade range limit, rounded to hundredths. It calls for a pricing check and leaves fit unchanged. No price or finished floor is assumed.</p>
 <p>Boxes use the full rectangle. A stepped foundation can fit even if its box fails. Each foundation uses the selected wall outline and projections. A porch that connects other sections stays in place.</p>
 </details></section></div><div class="cm-save" data-cm="store"></div>
 <dialog data-cm="import" class="cm-dialog" aria-label="Add house boxes"></dialog>
 <dialog data-cm="roster" class="cm-dialog cm-roster" aria-label="Offered plans"></dialog>
 <dialog data-cm="mix" class="cm-dialog cm-mix" aria-label="Builder mix"></dialog>
 <dialog data-cm="stage" class="cm-stage" aria-label="Full screen community map">
 <div class="cm-stage-head"><div class="cm-stitle"><small>${esc(name)}</small><h2>Community fit</h2></div><div data-search-away></div>
 <button data-cm="exit" autofocus>${icon('collapse')}Done</button></div>
 <div class="cm-stage-controls"><select data-cm="switch" aria-label="Map plan"></select><div data-stage-plan></div><div data-stage-options></div><div data-stage-filters></div></div>
 <div data-stage-gains></div><div class="cm-stage-map"></div><div class="cm-stage-foot"></div>
 </dialog>
 <dialog data-cm="preview" class="cm-dialog cm-preview" aria-label="Placement preview"></dialog>
 </div>`;
}
function exportData(host,entries,rows){
 const fields=['Community','Sheet','Lot','House','Source','Option','Width ft','Depth ft','Orientation','Garage','Result','Reason','Preferred','Preference','Front clear ft','Rear clear ft','Side A clear ft','Side B clear ft','Street side clear ft','Other frontage clear ft','Rear tip clear ft','Street offset deg','Check yards','Plan note','Driveway comparison','Foundation type','Existing relief ft','Proposed relief ft','Grade check','Slab review threshold ft','No slab','Driveway status','Inlet conflicts','Waterline note','Geometric result','Driveway width ft','Access detail'];
 const data=[fields];
 for(const entry of entries)for(const [ri,{lot,code}] of rows.entries())for(const v of entry.variants){
  const group=v.results[ri],{items,pick,issue}=group;
  const n=v.model.parts.length===1?1:2;
  for(let i=0;i<n;i++){
   const t=items[i],best=acceptable(group.state)&&pick?.index===i&&n===2;
   const clear=key=>{
    const line=t?.fit.inLot&&t.fit.rows.find(y=>y.role===key);
    return line?+line.clearance.toFixed(5):'';
   };
   data.push([host.project.name,code,lot.name,entry.model.name,entry.source,v.name,...dim(v.model),n===1?'Rectangle':orientation(i),v.model.parts.some(b=>b.kind==='garage')?host.bearing(v.model,!!i):'',title[t?.state||group.state],group.rule||issue||t?.reason||'',n===1?'':best?'Yes':'No',best?pick.reason:'',
   ...['front','rear','a','b','street','other','apex'].map(clear),t?+t.offset.toFixed(3):'',yardNote(lot)?'Yes':'No',advice(lot),n===2?pick?.detail||'':'',
    typeFor(host.project,entry),t?.terrain?+t.terrain.existing.toFixed(2):'',t?.terrain?+t.terrain.proposed.toFixed(2):'',gradeText(host.project,entry,t),
    typeFor(host.project,entry)==='Slab'?host.project.communitySlabLimit||'':'',
    rows[ri].noSlab?'Yes':'No',t?.access?.status||'Not tested',t?.access?.hits?.join(' / ')||'',waterNote(t?.access),
    title[t?.geometry?.state||'review'],t?.access?.width||'',accessNote(t?.access)]);
  }
 }
 const file=(host.project.name||'Project').replace(/[^\w -]/g,'_').slice(0,70)+'-Community-fit.csv';
 host.download(file,new Blob([csv(data)],{type:'text/csv;charset=utf-8'}));
}

function communityFit(root,host){
 const project=host.project;
 root.innerHTML=frame(project.name);
 const ui=root.firstElementChild,$=key=>ui.querySelector('[data-cm="'+key+'"]');
 const live=()=>!dead&&host.active();
 let closeGrades=null,dead=false,suspended=false,paused=false,ready=false,failed=false,examples=false;
 let rows=host.options.map(({sheetIndex,lotIndex,lot,code,s})=>({sheetIndex,lotIndex,lot,code,scale:s.scale,noSlab:slabLot(s,lot),civil:null}));
 const sheets=Array.from(new Map(rows.map(r=>[r.sheetIndex,r.code])));
 const cache=new Map();
 let offered=[],onlyOffered=Array.isArray(project.communityOfferedPlans);
 const typeOf=e=>typeFor(project,e);
 function revalidate(g,ri,e,v){
  if(!g)return;
  classifyGroup(g,rows[ri],typeOf(e));
  buyerCheck(project,rows[ri],e,v,ri,lotAllowances(project,rows[ri]),host.options[ri]);
 }
 const indices=()=>onlyOffered?offered:entries.map((_,i)=>i);
 const order=()=>rows.map((_,i)=>i).sort((a,b)=>rows[a].sheetIndex-rows[b].sheetIndex||
   rows[a].lot.name.localeCompare(rows[b].lot.name,undefined,{numeric:true,sensitivity:'base'}));
 let entries=[],selected=0,include=true,mode='map',selection=null,controller=null,timer,scroll=0;
 let fileTicket=0,editorChanges=false,previewTicket=0,observer=null,windowStart=0;
 let lastGrid='',lastStat='',lastList='',previewContext=null,initializing=false;
 // Best plan is a view of the current project only. No saved placement changes.
 let bestMode=false,requestBest=false;
 let strategy='clearance',snapshot=null,neighbors=null;
 const nextDoor=()=>neighbors??=streetNeighbors(rows);
 const choiceKeys=host.options.map(o=>JSON.stringify(o.lot.points));
 const heldAt=ri=>host.options[ri]?.s.communityChoices?.[choiceKeys[ri]];
 const savedChoices=()=>rows.map((_,ri)=>heldAt(ri));
 const strategies={clearance:'Best clearance',largest:'Largest house',street:'Street variety',mix:'Builder mix'};
 const mixKeys=()=>offered.map(i=>entries[i].key);
 function savedMix(){
  const model=project.communityBuilderMix;
  if(!model||typeof model!=='object'||Array.isArray(model)||Object.keys(model).length!==offered.length)return null;
  const a=mixKeys().map(k=>model[k]);
  return a.every(n=>Number.isFinite(n)&&n>=0&&n<=100)&&Math.abs(a.reduce((t,w)=>t+w,0)-100)<1e-7?a:null;
 }
 // A selection or search must not re-balance the whole community.
 function scenario(){
  if(!snapshot){
   const shares=savedMix();
   if(strategy==='mix'&&!shares)strategy='clearance';
   const plan=on=>planScenario(entries,offered,rows.length,on,strategy,shares,nextDoor(),savedChoices());
   const gains=porchGains(entries,offered,rows.length,strategy,shares);
   snapshot={shares,gains,withPorch:plan(true),plain:plan(false)};
  }
  return snapshot;
 }
 const activePlan=()=>include?scenario().withPorch:scenario().plain;
 const winner=ri=>activePlan().winners[ri];
 const slotsForMix=()=>offered.filter((_,i)=>strategy!=='mix'||scenario().shares?.[i]>0).length;
 const actualPct=(n,total)=>total?+(100*n/total).toFixed(1)+'%':'—';
 function mixStatus(a){
  if(!a)return 'Checking lots…';
  const total=a.counts.reduce((s,n)=>s+n,0);
  if(!total)return 'No qualifying lots for these percentages';
  const shifted=a.counts.reduce((s,n,i)=>s+Math.max(0,n-a.targets[i]),0);
  return shifted?'Closest mix · '+shifted+(shifted===1?' home reassigned':' homes reassigned'):'Whole-lot targets met';
 }
 function setStrategy(next){
  strategy=next;snapshot=null;
  if($('filter').value==='improve')$('filter').value='';
  renderTitle();refresh();
 }
 function editMix(){
  const d=$('mix'),keys=mixKeys();
  if(!bestMode||d.open||!keys.length)return;
  // Use hundredths to let three or six models share an exact 100%.
  const equal=()=>keys.map((_,k)=>(Math.floor(10000/keys.length)+(k<10000%keys.length?1:0))/100);
  const saved=savedMix(),values=saved||equal();
  d.innerHTML='<div class="cm-dhead"><div><h2>Builder mix</h2><small>'+esc(project.name)+' · '+(include?'With porch':'Without porch')+'</small></div><button type="button" data-equal>Split evenly</button></div>'+
   '<div class="cm-mix-body"><p>Set targets for this project. Only Fits and Fits tight count. Customer choices come first, even at 0%.</p>'+
   '<div class="cm-mix-row cm-mix-head"><span>Offered plan</span><span>Target %</span><span>Goal</span><span>Picked</span></div>'+
   offered.map((i,k)=>'<div class="cm-mix-row"><label for="cm-share-'+k+'">'+thumb(entries[i].model)+'<span>'+esc(entries[i].model.name)+'<small>'+esc(typeOf(entries[i]))+'</small></span></label>'+
   '<input id="cm-share-'+k+'" type="number" min="0" max="100" step="0.01" inputmode="decimal" required data-share="'+k+'" value="'+values[k]+'" aria-label="'+esc(entries[i].model.name)+' target percentage">'+
   '<span data-goal>—</span><strong data-pick>—</strong></div>').join('')+
   '<p>Targets round to whole lots and guide automatic picks. A 0% plan gets no automatic picks. Counts can change to respect customer choices and lot restrictions.</p></div>'+
   '<div class="cm-mix-foot"><div class="cm-mix-summary" role="status"><b data-total></b><span data-feedback></span></div>'+
   '<div class="cm-actions"><button type="button" data-cancel-mix>Cancel</button><button data-apply-mix class="cm-primary" type="button">Apply mix</button></div></div>';
  const get=s=>d.querySelector(s),all=s=>Array.from(d.querySelectorAll(s));
  const inputs=all('[data-share]'),goals=all('[data-goal]'),picked=all('[data-pick]');
  let pending=null;
  function recalc(){
   const values=inputs.map(el=>el.valueAsNumber);
   let cents=0,valid=true;
   inputs.forEach((el,k)=>{
    const ok=el.validity.valid&&Number.isFinite(values[k])&&Math.abs(values[k]*100-Math.round(values[k]*100))<1e-7;
    el.setAttribute('aria-invalid',String(!ok));
    if(ok)cents+=Math.round(values[k]*100);else valid=false;
   });
   pending=valid&&cents===10000?values:null;
   const a=pending?planScenario(entries,offered,rows.length,include,'mix',values,nextDoor(),savedChoices()).allocation:null;
   const total=a?.counts.reduce((s,n)=>s+n,0)||0;
   goals.forEach((el,k)=>{
    el.textContent=a?a.targets[k]:'—';
    picked[k].innerHTML=a?a.counts[k]+'<small>'+actualPct(a.counts[k],total)+'</small>':'—';
    picked[k].classList.toggle('cm-short',!!a&&a.targets[k]!==a.counts[k]);
   });
   get('[data-total]').textContent=valid?'Total '+cents/100+'%':'Check percentages';
   get('[data-feedback]').textContent=!valid?'Enter 0 to 100 with up to two decimal places.':!pending?
    (cents<10000?'Add ':'Remove ')+Math.abs(10000-cents)/100+'% to reach 100%.':(total?total+(total===1?' pick · ':' picks · '):'')+mixStatus(a);
   get('[data-apply-mix]').disabled=!pending;
   d.dataset.valid=String(!!pending);
  }
  d.oninput=recalc;
  get('[data-equal]').onclick=()=>{equal().forEach((v,i)=>inputs[i].value=v);recalc();};
  get('[data-cancel-mix]').onclick=()=>d.close();
  get('[data-apply-mix]').onclick=()=>{
   recalc();
   if(!pending||!live()||!d.open||keys.some((key,i)=>key!==entries[offered[i]]?.key)||offered.length!==keys.length)return;
   const changed=!saved||saved.some((n,i)=>n!==pending[i]);
   if(changed){
    project.communityBuilderMix=Object.fromEntries(keys.map((key,i)=>[key,pending[i]]));
    host.modified();saveStatus();
   }
   d.close();setStrategy('mix');
  };
  d.onclose=()=>{d.oninput=null;d.replaceChildren();$('strategy').value=strategy;};
  recalc();d.showModal();
 }
 $('strategy').onchange=()=>{
  const s=$('strategy').value;
  if(!bestMode||!Object.hasOwn(strategies,s))return;
  if(s==='mix'&&!savedMix()){$('strategy').value=strategy;editMix();}else setStrategy(s);
 };
 $('editMix').onclick=editMix;
 function porchGain(ri){
  if(bestMode)return scenario().gains[ri];
  const e=current();
  if(e?.variants.length!==2)return null;
  const rot=$('orientation').value;
  const pair=e.variants.map((v,j)=>({...match(v,ri,rot),j,v,e,index:selected}));
  const after=pair.find(w=>w.v.omit),before=pair.find(w=>!w.v.omit);
  return after&&before&&porchImproves(before.state,after.state)?{before,after}:null;
 }
 const porchChange=({before,after})=>title[fitBucket(before.state)]+' → '+title[after.state];
 function porchLink(ri,index,j,turn){
  const gain=porchGain(ri);
  if(!gain)return '';
  const {after:a}=gain;
  const here=index===a.index&&j===a.j&&turn===a.i;
  const from=gain.before;
  const switched=from.usable&&from.index!==a.index;
  const note=esc((switched?from.e.model.name+' → ':'')+a.e.model.name+' · '+hand(a)+' · '+porchChange(gain));
  return here?'<div class="cm-porch-note"><b>Better without porch</b><small>'+note+'</small></div>':
   '<button type="button" class="cm-porch-note" data-porch-link><span><b>View without porch</b><small>'+note+'</small></span>'+icon('next')+'</button>';
 }
 function openPlain(ri){
  const a=porchGain(ri)?.after;
  if(a)show(ri,a.index,a.j,a.i);
 }
 function filterPorch(){
  const f=$('filter');
  if(f.value==='improve')f.value='';
  else{f.value='improve';field.value='';selection=null;hideChoices();}
  refresh();
 }
 $('better').onclick=filterPorch;
 $('gains').onclick=event=>{
  const b=event.target.closest('button');
  if(b?.hasAttribute('data-porch-lot')){
   const ri=Number(b.dataset.porchLot);
   field.value='';selection=ri;$('sheet').value=String(rows[ri].sheetIndex);refresh();openPlain(ri);
  }
 };
 function refreshPorch(){
  const canShow=bestMode?offered.some(i=>entries[i]?.variants.length>1):current()?.variants.length===2;
  const b=$('better'),strip=$('gains'),f=$('filter');
  const active=f.value==='improve',visible=canShow&&(bestMode||mode==='map'||mode==='lots');
  b.hidden=!visible;
  if(!visible){strip.hidden=true;return;}
  const ids=rows.flatMap((_,ri)=>porchGain(ri)?[ri]:[]);
  b.disabled=!ids.length&&!active;
  b.setAttribute('aria-pressed',String(active));
  b.textContent=ids.length+' better without porch'+(active?'  ×':'');
  strip.hidden=!active;
  if(!active)return;
  const html='<span>'+(!ids.length?'No better fits without a porch':'View without porch')+'</span>'+ids.map(ri=>{
   const g=porchGain(ri);
   return '<button type="button" data-porch-lot="'+ri+'" title="'+esc(g.after.e.model.name+' · '+porchChange(g))+'">'+esc(rows[ri].lot.name)+(sheets.length>1?' · '+esc(rows[ri].code):'')+'</button>';
  }).join('');
  if(strip.innerHTML!==html)strip.innerHTML=html;
 }
 const hand=w=>w?.t&&w.v.model.parts.some(p=>p.kind==='garage')?host.bearing(w.v.model,!!w.i):'No garage';
 const orderLabel=w=>w.v.model.parts.length===1?'Box':orientation(w.i);
 const chip=w=>w.state==='review'?'Review candidate':'Best plan';
 const codeFor=i=>{
  const base=k=>entries[k].model.name.trim().slice(0,3).toUpperCase();
  const name=base(i);
  return offered.some(k=>k!==i&&base(k)===name)?'P'+(offered.indexOf(i)+1):name;
 };
 function optionsForLot(ri){
  return offered.filter(i=>{
   const g=preferred(entries[i]).results[ri];
   return g?.items.some((_,k)=>g.validate?.(k).status==='fit');
  });
 }
 function neighborsOf(ri){
  return nextDoor()[ri].filter(k=>acceptable(winner(k).state));
 }
 function repeats(ri){
  const w=winner(ri);
  return acceptable(w.state)&&neighborsOf(ri).some(k=>w.index===winner(k).index);
 }
 function neighborhood(ri){
  const list=neighborsOf(ri);
  return list.map(k=>rows[k].lot.name+' · '+winner(k).e.model.name).join('  /  ');
 }
 function approvedChoice(ri,v,i){
  const a=v.results[ri]?.validate?.(i);
  return !!(a&&approvalsFor(project,host.options[ri],rows[ri],[a]).indices.length);
 }
 function keepControl(ri,e,v,turn,state){
  if(!bestMode)return '';
  const saved=heldAt(ri);
  const exact=saved&&saved.key===e.key&&saved.turn===turn&&saved.omit===v.omit;
  if(!exact&&lotStatus(host.options[ri])!=='available')return '';
  const placement=v.results[ri]?.validate?.(turn);
  const ok=offered.includes(entries.indexOf(e))&&(placement?.status==='fit'||placement?.tightEligible);
  if(!ok&&!exact)return '';
  if(ok&&!exact&&!approvedChoice(ri,v,turn))return '<button type="button" class="cm-keep" data-customer-approval>Review for sales</button>';
  return '<button type="button" class="cm-keep" '+(exact?'data-release>Return lot to automatic picks':('data-keep>'+icon('best')+(saved?'Change customer choice':'Keep customer choice')))+'</button>';
 }
 function choiceContext(ri){
  if(!bestMode)return '';
  const ids=optionsForLot(ri),near=neighborhood(ri),w=winner(ri);
  const pending=offered.some(i=>!preferred(entries[i]).results[ri]);
  const label=ids.length+' of '+offered.length+' offered '+(offered.length===1?'plan':'plans')+' qualify';
  const description=(pending?'Checking offers…':label+' · '+(include?'With porch':'Without porch'));
  return '<div class="cm-choice-context"><div><b>'+description+'</b>'+
   (ids.length?'<small>'+esc(ids.map(i=>entries[i].model.name).join(' · '))+'</small>':'')+'</div>'+
   (near?'<div><b>'+(repeats(ri)?'Same model next door':'Next door')+'</b><small>'+esc(near)+'</small></div>':'')+'</div>';
 }
 function choiceAction(b,ri){
  const clear=b.hasAttribute('data-release');
  if(!clear&&!b.hasAttribute('data-keep'))return false;
  const row=host.options[ri],key=choiceKeys[ri],saved=heldAt(ri);
  if(!live()||!bestMode||!row)return true;
  if(!clear&&lotStatus(row)!=='available')return true;
  const s=row.s;
  if(clear){
   if(!saved)return true;
   delete s.communityChoices[key];
   if(!Object.keys(s.communityChoices).length)delete s.communityChoices;
  }else{
   const {i,j,rot}=previewContext,e=entries[i];
   if(!e||!offered.includes(i))return true;
   const v=j==null?preferred(e):e.variants[j];
   if(!v)return true;
   const r=match(v,ri,rot);
   if(r.g?.validate?.(r.i)?.status!=='fit'||!approvedChoice(ri,v,r.i))return true;
   if(saved&&!confirm('Replace the customer choice for '+row.lot.name+'?'))return true;
   (s.communityChoices??={})[key]=buyerRecord(e,v,r.i);
  }
  snapshot=null;host.modified();saveStatus();
  previewContext=null;refresh();openBest(ri);
  return true;
 }
 function bestReason(w){
  if(w?.stale)return 'Customer choice needs a new check';
  if(!w?.g)return 'Checking offered plans…';
  const {g,t,state}=w;
  if(state==='excluded')return 'No eligible foundation · No slab';
  if(g.issue)return g.issue;
  if(g.rule)return g.rule;
  if(state==='blocked')return inletNote(t.access);
  if(state==='no')return 'No tested placement cleared the setbacks';
  if(!t)return 'Check the lot setup';
  if(state==='review')return t.reason||'Confirm the placement';
  const lines=t.fit.rows,weak=lines.reduce((a,b)=>b.clearance<a.clearance?b:a);
  const sides=lines.filter(l=>['a','b'].includes(l.role));
  const even=sides.length===2&&sides.includes(weak)&&Math.abs(sides[0].clearance-sides[1].clearance)<.0001;
  const buffer=fmt(12*weak.clearance)+' in extra '+(even?'on each side':'at '+weak.label.toLowerCase());
  if(state==='tight')return t.geometry.reason.startsWith('More than')?'Deeper front placement · '+buffer:buffer;
  return 'Meets preferred buffers';
 }
 function openBest(ri){
  const w=winner(ri);
  if(w.usable)show(ri,w.index,w.j,w.i);
  else compare(ri);
 }
 function bestNotice(ri,index,j,k){
  if(!bestMode)return '';
  const w=winner(ri);
  if(w.stale)return '<div class="cm-pick-note cm-hold"><b>Check customer choice · '+esc(heldAt(ri)?.name||'')+'</b><small>Check the offered plan, porch, foundation and lot restrictions.</small><button class="cm-link" data-release>Return lot to automatic picks</button></div>';
  if(!w.usable)return index==null?'<div class="cm-pick-note cm-hold">'+esc(bestReason(w))+'</div>':'';
  const here=index===w.index&&j===w.j&&k===w.i;
  const label=w.kept?'Customer choice':w.state==='review'?chip(w):strategies[strategy];
  const description=w.e.model.name+' · '+w.v.name+' · '+hand(w);
  if(!here)return '<button type="button" class="cm-pick-note cm-pick-link" data-best-link><span><b>'+label+'</b> · '+esc(description)+'</span>'+icon('next')+'</button>';
  const note=acceptable(w.state)?Math.round(w.area).toLocaleString('en-US')+' sq ft footprint · '+bestReason(w):'Confirm before using this placement';
  const near=neighborhood(ri);
  const context=near?'<small>'+(repeats(ri)?'Same model next door':'Next door')+' · '+esc(near)+'</small>':'';
  const summary=w.kept?w.v.name:slotsForMix()+' considered';
  return '<div class="cm-pick-note'+(w.state==='review'?' cm-hold':'')+'"><b>'+label+' · '+summary+'</b><small>'+esc(note)+'</small>'+context+'</div>';
 }
 function bestGrid(filtered){
  const body=filtered.map(ri=>{
   const w=winner(ri),r=rows[ri],ready=w.usable;
   const label=ready?w.e.model.name:w.state==='waiting'?'Checking…':'Compare options';
   const info=ready?'<small>'+esc(w.v.name)+' · '+esc(typeOf(w.e))+'</small>':'';
   const placement=ready?esc(hand(w))+'<small>'+orderLabel(w)+'</small>':'—';
   return '<tr><th scope="row"><button data-compare-lot="'+ri+'" class="cm-link cm-row-lot">'+esc(r.lot.name)+icon('next')+'</button>'+(sheets.length>1?'<small>'+esc(r.code)+'</small>':'')+flags(ri)+'</th>'+
    '<td>'+(w.kept?'<small class="cm-kept">Customer choice</small>':'')+'<button class="cm-link" data-best-row="'+ri+'">'+esc(label)+icon('next')+'</button>'+info+'</td><td>'+placement+'</td>'+
    '<td>'+point(w.state, title[fitBucket(w.state)])+'<small>'+esc(bestReason(w))+'</small>'+(repeats(ri)?'<small>Same model next door</small>':'')+(porchGain(ri)?'<button class="cm-link cm-gain-row" data-plain-row="'+ri+'">Without porch · '+esc(porchGain(ri).after.e.model.name)+' · '+title[porchGain(ri).after.state]+icon('next')+'</button>':'')+'</td></tr>';
  }).join('');
  const html='<div class="cm-scroll cm-picks"><table><thead><tr><th>Lot</th><th>Offered plan</th><th>Orientation</th><th>Lot check</th></tr></thead><tbody>'+body+'</tbody></table></div>';
  if(lastGrid===html)return;
  const old=$('table').firstElementChild,top=old?.scrollTop||0,left=old?.scrollLeft||0;
  $('table').innerHTML=lastGrid=html;
  const sc=$('table').firstElementChild;sc.scrollTop=top;sc.scrollLeft=left;
 }
 function exportBest(){
  const data=[['Community','Sheet','Lot','Result','Use','House','Foundation','Option','Orientation','Garage','Reason','Footprint sq ft','Minimum extra ft','Front extra ft','Rear extra ft','Side A extra ft','Side B extra ft','Driveway','Inlets on frontage','Access detail','Grade check','Lot note','No slab','Strategy','Target %','Target lots','Selected lots','Better without porch','Best class with porch','No porch result','No porch house','No porch garage','No porch reason','Customer choice','Qualifying offers for selected option','Next door','Same model next door']];
  for(const ri of order()){
   const w=winner(ri),r=rows[ri],ok=w.usable,t=ok?w.t:null;
   const gain=porchGain(ri),a=activePlan().allocation,mixed=a&&ok&&acceptable(w.state);
   const margin=key=>{
    const c=t?.fit.rows.find(y=>y.role===key)?.clearance;
    return Number.isFinite(c)?+c.toFixed(5):'';
   };
   data.push([project.name,r.code,r.lot.name,title[fitBucket(w.state)],ok?(w.kept?'Customer choice':chip(w)):'No pick',ok?w.e.model.name:'',ok?typeOf(w.e):'',ok?w.v.name:'',ok?orderLabel(w):'',ok?hand(w):'',bestReason(w),ok?+w.area.toFixed(2):'',t?+t.fit.margin.toFixed(5):'',
    ...['front','rear','a','b'].map(margin),t?.access?.status||'',frontageInlets(r.civil,r.lot,r.scale).join(' / '),accessNote(t?.access),ok?gradeText(project,w.e,t):'',advice(r.lot),r.noSlab?'Yes':'No',strategies[strategy],
    mixed?scenario().shares[w.slot]:'',mixed?a.targets[w.slot]:'',mixed?a.counts[w.slot]:'',
    gain?'Yes':'No',gain?title[fitBucket(gain.before.state)]:'',gain?title[gain.after.state]:'',
    gain?gain.after.e.model.name:'',gain?hand(gain.after):'',gain?bestReason(gain.after):'',w.kept?'Kept':w.stale?'Check choice':'',
    optionsForLot(ri).map(i=>entries[i].model.name).join(' / '),neighborhood(ri),repeats(ri)?'Yes':'No']);
  }
  host.download((project.name||'Project').replace(/[^\w -]/g,'_').slice(0,70)+'-Best-plan-per-lot.csv',new Blob([csv(data)],{type:'text/csv;charset=utf-8'}));
 }
 function switchBest(on){
  if(on&&!offered.length){requestBest=true;editRoster();return;}
  bestMode=!!on;mode='map';$('orientation').value='best';$('filter').value='';
  field.value='';selection=null;
  if(bestMode)changeScope(true);
  else choose(selected,false);
 }
 $('best').onclick=()=>switchBest(!bestMode);
 $('feasibility').onclick=()=>{
  if(!offered.length){editRoster();return;}
  if(!live()||!ready||ui.dataset.status!=='done')return;
  openFeasibility({ui,project,rows,entries,offered,include,thumb,hand,typeOf,heldAt,order,
   selectParcel:ri=>{selection=ri;host.selectParcel?.(host.options[ri]);$('sheet').value=String(rows[ri].sheetIndex);refresh();},
   compare(ri){
    if(!onlyOffered)changeScope(true);
    compare(ri);
   },
   exportCSV(data){
    const name=(project.name||'Project').replace(/[^a-zA-Z0-9_ -]/g,'_').slice(0,70);
    host.download(name+'-Feasibility.csv',new Blob([csv(data)],{type:'text/csv;charset=utf-8'}));
   },
   async evaluateTrial(e,signal,report){
    const v=e.variants[0];let n=0;
    await runFits({project,rows,models:[e.model],signal,onResult:({rowIndex:i,poses,issue})=>{
     if(signal.aborted||!live())return;
     const g=v.results[i]=evaluate(host,rows[i],v,poses,issue);
     classifyGroup(g,rows[i],e.foundation);
     report(++n);
    }});
   }
  });
 };
 // Inlet filter shows the problem hand when either hand is selected. The
 // preferred option and export always reflect the full comparison.
 function displayHand(v,ri,rot){
  if(rot!=='best'||$('filter').value!=='inlet')return rot;
  const n=v?.results[ri]?.items.findIndex(t=>t.access?.blocked);
  return n>=0?String(n):rot;
 }
 const map=communityMap($('map'),ri=>bestMode?openBest(ri):show(ri,selected,undefined,displayHand(preferred(current()),ri,$('orientation').value)));
 const variants=()=>entries.flatMap(e=>e.variants);
 const current=()=>entries[selected];
 const preferred=e=>e.variants.find(t=>t.omit!==include)||e.variants[0];
 const result=(v,ri)=>v.results[ri];
 const match=(v,ri,rot='best')=>{
  const g=result(v,ri);
  if(!g)return {state:'waiting'};
  const i=rot==='best'||g.items.length<2?g.pick?.index||0:Number(rot);
  const t=g.items[i];return {state:t?.state||g.state,t,i,g};
 };
 const showError=msg=>{$('error').hidden=!msg;$('error').textContent=msg||'';};
 function saveStatus(warn=false){
  const el=$('store');if(!el)return;
  el.textContent=host.saved();el.classList.toggle('cm-caution',warn);
  if(el.textContent.startsWith('This session')){
   const b=document.createElement('button');b.textContent='Export backup';b.className='cm-link';b.onclick=host.exportBackup;el.append(b);
  }
 }
 function recheck(only){
  snapshot=null;
  for(const e of entries)for(const v of e.variants){
   if(only!==undefined)revalidate(v.results[only],only,e,v);
   else v.results.forEach((g,ri)=>revalidate(g,ri,e,v));
  }
 }
 function toggleLot(ri){
  const row=rows[ri],source=host.options[ri];
  if(!live()||!source||!row)return;
  setSlabLot(source.s,source.lot,!row.noSlab);
  row.noSlab=slabLot(source.s,source.lot);
  recheck(ri);
  host.modified();saveStatus();refresh();
 }
 function updateInventory(key,omit){
  bestMode=false;entries=catalog(host,examples);
  offered=offeredIndices(entries,project.communityOfferedPlans);
  selected=entries.findIndex(e=>e.key===key);
  if(selected<0||onlyOffered&&!offered.includes(selected)&&!ready)selected=indices()[0]??-1;
  if(ready&&onlyOffered&&!offered.includes(selected)&&key)onlyOffered=false;
  renderScope();
  if(omit!=null)include=!omit;
  for(const entry of entries)for(const v of entry.variants){
   const hash=JSON.stringify([entry.key,v.omit,v.model.parts,v.model.doorWidth]);
   if(!cache.has(hash))cache.set(hash,new Array(rows.length));
   v.results=cache.get(hash);
  }
  recheck();
  const missing=samplePlans().filter(m=>!host.models.some(e=>sameName(e.model.name)===sameName(m.name)));
  $('examples').hidden=!!host.account||!missing.length||examples;
  $('load').textContent='Try '+missing.map(m=>m.name).join(' & ');
  $('find').value='';windowStart=0;
  $('orientation').value='best';$('filter').value='';$('lot').value='';selection=null;
  choose(selected,false);saveStatus();
  if(ready)start();
 }
 function count(v){
  let n=0,done=0;
  for(const group of v.results)if(group){done++;if(acceptable(group.state))n++;}
  return !done?'—':(done===rows.length?'':'… ')+n;
 }
 function list(){
  const needle=$('find').value.trim().toLowerCase();
  const mix=new Map();
  if(bestMode)for(let ri=0;ri<rows.length;ri++){
   const w=winner(ri);
   if(acceptable(w.state))mix.set(w.index,(mix.get(w.index)||0)+1);
  }
  const html=indices().map(i=>{
   const e=entries[i];
   if(!e.model.name.toLowerCase().includes(needle))return '';
   const a=bestMode&&strategy==='mix'?activePlan().allocation:null,slot=offered.indexOf(i);
   const values=bestMode&&strategy==='mix'?'<span>Target '+scenario().shares[slot]+'%<strong>'+(a?a.targets[slot]:'…')+'</strong></span><span>Picked '+(a?actualPct(a.counts[slot],a.counts.reduce((s,n)=>s+n,0)):'')+'<strong>'+(a?a.counts[slot]:'…')+'</strong></span>':bestMode?'<span>Picked on <strong>'+(mix.get(i)||0)+(mix.get(i)===1?' lot':' lots')+'</strong></span>':e.variants.map(v=>'<span>'+esc(v.name)+' <strong>'+count(v)+'</strong></span>').join('');
   return '<button data-house="'+i+'" aria-pressed="'+(!bestMode&&selected===i)+'">'+thumb(e.model)+'<span><b>'+(bestMode?'<i class="cm-plan-code">'+esc(codeFor(i))+'</i>':'')+esc(e.model.name)+'</b>'+(!onlyOffered&&offered.includes(i)?'<i class="cm-offered-tick" aria-label="Offered" title="Offered">✓</i>':'')+'<small>'+e.source+(typeFor(project,e)==='Unspecified'||e.model.name.endsWith(' · '+typeFor(project,e))?'':' · '+typeFor(project,e))+'</small><span class="cm-values">'+values+'</span></span></button>';
  }).join('')||'<p>'+(onlyOffered&&!offered.length?'Choose the plans you offer.':entries.length?'No matching houses.':'Add a box list or choose a foundation PDF.')+'</p>';
  if(lastList!==html){
   const focus=$('list').contains(document.activeElement)?document.activeElement.dataset.house:null;
   $('list').innerHTML=lastList=html;
   if(focus!=null)$('list').querySelector('[data-house="'+focus+'"]')?.focus({preventScroll:true});
  }
 }
 function choose(i,user=true){
  if(user)bestMode=false;
  selected=i;const e=current();
  if(user){
   $('orientation').value='best';$('filter').value='';
   if(mode==='all')mode='map';
   if(ready&&!paused&&e?.variants.some(v=>v.results.includes(undefined)))start();
  }
  $('remove').hidden=!e?.boxId;
  $('edit').hidden=!e;
  $('edit').innerHTML=icon('edit')+(e?.box?'Add details':e?.sample?'Copy to library':'View or edit');
  renderTitle();refresh();
 }
 function renderTitle(){
  const e=current(),v=e&&preferred(e);
  const type=e&&typeFor(project,e);
  $('type').parentElement.hidden=!e;
  $('type').value=type||'Unspecified';
  $('limit').value=project.communitySlabLimit||'';
  $('limitError').hidden=true;
  $('slabline').hidden=type!=='Slab';
  if(strategy==='mix'&&!savedMix()){strategy='clearance';snapshot=null;}
  ui.dataset.best=String(bestMode);
  $('planner').hidden=!bestMode;
  $('strategy').value=strategy;
  $('editMix').hidden=strategy!=='mix';
  $('best').setAttribute('aria-pressed',String(bestMode));
  $('best').title=bestMode?'Return to one plan':'Compare offered plans on every lot';
  $('export').title=bestMode?'Export best plan per lot':onlyOffered?'Export offered plans for all lots':'Export all library plans for all lots';
  $('export').setAttribute('aria-label',$('export').title);
  $('identity').nextElementSibling.hidden=bestMode;
  $('countNote').hidden=bestMode||!e;
  for(const opt of $('filter').options){
   opt.disabled=['held','repeat'].includes(opt.value)?!bestMode:opt.value==='improve'?!(bestMode?offered.some(i=>entries[i].variants.length>1):e?.variants.length===2):bestMode?['per','rev','base','inlet'].includes(opt.value)||opt.value==='slab'&&!project.communitySlabLimit:
    opt.value==='slab'?(type!=='Slab'||!project.communitySlabLimit):opt.value==='base'?e?.variants.length!==2:
    ['per','rev'].includes(opt.value)?!(v?.model.parts.length>1):false;
   opt.hidden=opt.disabled;
  }
  if($('filter').selectedOptions[0]?.disabled)$('filter').value='';
  if(bestMode){
   $('identity').innerHTML='<div class="cm-best-mark">'+icon('best')+'</div><div><h2>Best plan per lot</h2><span>'+offered.length+' offered '+(offered.length===1?'plan':'plans')+' · Both orientations</span></div>';
   $('porch').innerHTML=['Without porch','With porch'].map((name,k)=>'<button data-option="'+(1-k)+'" aria-pressed="'+(include===!!k)+'">'+name+'</button>').join('');
   $('porch').hidden=!offered.some(i=>entries[i].variants.length>1);
   $('orientation').hidden=true;$('orientation').value='best';
   ui.querySelector('.cm-select').hidden=$('porch').hidden;
   return;
  }
  $('identity').innerHTML=e?thumb(v.model)+'<div><h2>'+esc(e.model.name)+'</h2><span>'+e.source+' · '+size(v.model)+'</span></div>':'<h2>Choose a house</h2>';
  $('porch').innerHTML=e?.variants.length>1?e.variants.map(t=>'<button data-option="'+(+t.omit)+'" aria-pressed="'+(t===v)+'">'+t.name+'</button>').join(''):'';
  $('porch').hidden=!e||e.variants.length<2;
  $('orientation').hidden=!e||v.model.parts.length===1;
  if($('orientation').hidden)$('orientation').value='best';
  if(e&&e.variants.length===1){
   const small=$('identity').querySelector('span');
   if(e.box)small.textContent+=' · Preliminary';
   else if(v.name==='With porch')small.textContent+=' · Fixed porch';
  }
  ui.querySelector('.cm-select').hidden=$('orientation').hidden&&$('porch').hidden;
 }
 function progress(){
  const all=variants(),total=all.length*rows.length;
  const done=all.reduce((sum,v)=>sum+v.results.filter(Boolean).length,0);
  const over=done===total;
  $('bar').max=total||1;$('bar').value=done;$('bar').hidden=over;
  $('stop').hidden=over;$('stop').textContent=failed?'Retry':paused?'Resume':'Pause';
  $('progress').textContent=!total?'':over?rows.length+(rows.length===1?' lot checked · ':' lots checked · ')+(onlyOffered?offered.length+' offered':entries.length+(entries.length===1?' house':' houses')):!ready?'Reading lots, curbs and inlets…':(paused?'Paused · ':'Checking ')+done+' of '+total;
  $('export').disabled=!total||!over||!ready||!indices().length;
  $('feasibility').disabled=!rows.length||!!(offered.length&&(!over||!ready));
  $('feasibility').title=!offered.length?'Choose offered plans':!over||!ready?'Waiting for all checks to finish':'See choices and test another plan';
  ui.dataset.status=over&&ready?'done':paused?'paused':'working';
 }
 function stop(){
  controller?.abort();controller=null;clearTimeout(timer);timer=null;
 }
 function queue(){
  if(!timer)timer=setTimeout(()=>{timer=null;if(live()&&!suspended)refresh();},250);
 }
 async function start(){
  stop();failed=false;showError('');
  if(paused||!ready||!live()||!rows.length)return;
  const c=controller=new AbortController();
  const todo=entries.filter(e=>e.variants.some(v=>v.results.includes(undefined)));
  const activeSet=new Set(offered.map(i=>entries[i]));
  todo.sort((a,b)=>Number(activeSet.has(b))-Number(activeSet.has(a))||Number(b===current())-Number(a===current()));
  progress();
  try{
   await runFits({project,rows,models:todo.map(e=>e.model),signal:c.signal,onResult:({rowIndex,modelIndex,omitPorch,poses,issue})=>{
    if(c.signal.aborted||!live())return;
    const e=todo[modelIndex],v=e.variants.find(t=>t.omit===omitPorch);
    if(!v)return;
    snapshot=null;
    v.results[rowIndex]=evaluate(host,rows[rowIndex],v,poses,issue);
    revalidate(v.results[rowIndex],rowIndex,e,v);
    if(issue&&e.variants.length===2&&/foundation dimensions/.test(issue))for(const x of e.variants)x.results[rowIndex]=v.results[rowIndex];
    queue();
   }});
   if(!c.signal.aborted&&live()){
    if(variants().some(v=>v.results.includes(undefined)))throw Error('Incomplete');
    refresh();
   }
  }catch{
   if(c.signal.aborted||!live())return;
   failed=paused=true;showError('The search was interrupted. Tap Retry to finish checking lots.');progress();
  }
 }
 function flags(ri){
  const l=rows[ri].lot;
  return (yardNote(l)?'<small class="cm-flag">'+icon('flag')+' Check yards</small>':'')+
   '<button type="button" data-rule="'+ri+'" aria-label="No slab on '+esc(l.name)+'" aria-pressed="'+rows[ri].noSlab+'">'+(rows[ri].noSlab?'✓ ':'')+'No slab</button>';
 }
 function tile(ri,i,vindex,rot,all=false){
  const v=entries[i].variants[vindex],{state,g,i:turn,t}=match(v,ri,rot);
  const star=acceptable(g?.state)&&g.items.length===2&&g.pick.index===turn;
  const label=title[state];
  const info=state==='excluded'?'Slab excluded':state==='blocked'?'Inlet '+esc(t.access.hits.join(', ')):g?.rule?'Set foundation':t?.access?.status==='unknown'?'Check access':g?.issue?'Lot setup':state==='review'&&!t?.access?'Check garage':state==='review'&&rows[ri].lot.yardEdgesUncertain?'Check yards':state==='no'?'Outside setbacks':state==='tight'?(t?.geometry?.reason?.replace('More than 1 ft behind front setback','Deeper placement')||'Check buffer'):all&&t&&g.items.length>1&&state!=='no'?orientation(turn):star?'Preferred':t?.fit.inLot?'Min '+esc(fmt(t.fit.margin))+' ft':t?'Off lot':'';
  const desc=[rows[ri].lot.name,entries[i].model.name,v.name,rot==='best'?'':orientation(rot),title[state],info].join(' ');
  return '<button class="cm-cell" aria-label="'+esc(desc)+'" data-result="'+[ri,i,vindex,rot].join(',')+'" data-state="'+state+'" '+(!g?'disabled':'')+'><b>'+(star?'<span aria-hidden="true">★ </span>':'')+label+'</b><small>'+info+'</small></button>';
 }
 function grid(filtered){
  const everything=mode==='all',active=indices(),subset=everything?active.slice(windowStart,windowStart+6):[selected];
  const cols=subset.flatMap(i=>entries[i].variants.flatMap((v,j)=>{
   const e=entries[i];
   const per=everything||v.model.parts.length===1?['best']:[0,1];
   return per.map(rot=>({j,rot,i,title:everything?e.model.name:rot==='best'?'Rectangle':orientation(rot),subtitle:everything?e.source+' · '+v.name:v.name}));
  }));
  const page=everything&&active.length>6?'<div class="cm-pages"><button data-page="-6" '+(!windowStart?'disabled':'')+'>Previous</button><span>Houses '+(1+windowStart)+'–'+(windowStart+subset.length)+' of '+active.length+'</span><button data-page="6" '+(windowStart+6>=active.length?'disabled':'')+'>Next</button></div>':'';
  const html=page+'<div class="cm-scroll"><table><thead><tr><th scope="col">Lot</th>'+cols.map(c=>'<th scope="col">'+esc(c.title)+'<small>'+esc(c.subtitle)+'</small></th>').join('')+'</tr></thead><tbody>'+
   filtered.map(ri=>'<tr><th scope="row">'+'<button class="cm-link cm-row-lot" data-compare-lot="'+ri+'" aria-label="Compare plans on '+esc(rows[ri].lot.name)+'">'+esc(rows[ri].lot.name)+icon('next')+'</button>'+(sheets.length>1?'<small>'+esc(rows[ri].code)+'</small>':'')+flags(ri)+'</th>'+cols.map(c=>'<td>'+tile(ri,c.i,c.j,c.rot,everything)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  if(lastGrid!==html){
   const sc=$('table').querySelector('.cm-scroll'),left=sc?.scrollLeft||0,top=sc?.scrollTop||0;
   const active=document.activeElement.dataset?.result;
   $('table').innerHTML=lastGrid=html;
   const next=$('table').querySelector('.cm-scroll');
   next.scrollLeft=left;next.scrollTop=top;
   if(active&&/^[\d,]+(best)?$/.test(active))next.querySelector('[data-result="'+active+'"]')?.focus({preventScroll:true});
  }
 }
 function gradeView(ri,i,j,k){
  const row=rows[ri],entry=entries[i],v=entry?.variants[j],g=v&&result(v,ri);
  if(!row?.sample?.grid||!g?.items[k])return;
  closeGrades?.();
  closeGrades=openGradeView({...row,model:v.model,project,type:typeFor(project,entry),turn:k,
   poses:g.items.map(t=>t.pose),driveway:host.driveway,omitPorch:v.omit,fromCommunity:true,
   apply:entry.planId?(index,pose)=>{
    if(!live())return;
    if($('preview').open)$('preview').close();
    host.adjust(entry.planId,ri,v.omit,index,pose);
   }:null
  });
 }
 function grades(filtered,v,rot){
  const e=current(),type=typeFor(project,e),key=$('sort').value.split('-')[0],order=$('sort').value.endsWith('-up')?1:-1;
  const data=filtered.map(ri=>({ri,...match(v,ri,displayHand(v,ri,rot))}));
  // Only rank placements inside the setbacks, never invent a zero for missing coverage.
  const ranked=data.filter(r=>r.t?.fit.fits);
  if(key!=='lot')ranked.sort((a,b)=>{
   const av=a.t.terrain?.[key],bv=b.t.terrain?.[key];
   return (av==null)-(bv==null)||order*(av-bv)||a.ri-b.ri;
  });
  const measured=ranked.filter(r=>r.t.terrain).length,flagsCount=ranked.filter(r=>flagSlab(project,e,r.t)).length;
  $('gradeTitle').textContent=(type==='Unspecified'?'Footprint':type)+' · elevation range';
  $('gradeCount').textContent=measured+' of '+ranked.length+' placements measured'+(ranked.length>measured?' · '+(ranked.length-measured)+' need grades':'')+
    (type==='Slab'&&project.communitySlabLimit?' · '+flagsCount+' flagged for cost review':'')+(data.length>ranked.length?' · '+(data.length-ranked.length)+' without a placement inside setbacks':'');
  const id=e.variants.indexOf(v);
  const body=ranked.map(({ri,t,state,i,g})=>{
   const label=gradeText(project,e,t),r=rows[ri];
   const alt=g.items[1-i];
   const other=acceptable(alt?.state)&&alt.terrain?'<button class="cm-link cm-alt" data-result="'+[ri,selected,id,1-i].join(',')+'">'+orientation(1-i)+' · '+rangeFt(alt.terrain.proposed)+' ›</button>':'';
   return '<tr><th scope="row">'+esc(r.lot.name)+(sheets.length>1?'<small>'+esc(r.code)+'</small>':'')+flags(ri)+'</th><td><button class="cm-link" data-result="'+[ri,selected,id,i].join(',')+'">'+(v.model.parts.length===1?'Rectangle':orientation(i))+' ›</button>'+point(state)+'</td>'+
    '<td>'+rangeFt(t.terrain?.existing)+'</td><td>'+rangeFt(t.terrain?.proposed)+other+'</td>'+
    '<td>'+(t.access?.blocked?'<b class="cm-bad">'+esc(inletNote(t.access))+'</b>':t.access?.status==='unknown'?'<b class="cm-flag">Check access</b>':'')+
    (waterNote(t.access)?'<small class="cm-water">Waterline crossing</small>':'')+(label?'<b class="cm-flag">'+esc(label)+'</b>':'')+
    (r.sample?.grid?'<button class="cm-link cm-contours" data-grade="'+[ri,selected,id,i].join(',')+'" aria-label="Proposed contours for '+esc(r.lot.name)+'">'+icon('grade')+' Contours</button>':label?'':'—')+'</td></tr>';
  }).join('');
  const html=body?'<div class="cm-scroll cm-grade"><table><thead><tr><th>Lot</th><th>Placement</th><th>Existing</th><th>Proposed</th><th>Review</th></tr></thead><tbody>'+body+'</tbody></table></div>':'<p class="cm-none">No placements within the setbacks for this selection.</p>';
  if(lastGrid!==html){
   const top=$('table').querySelector('.cm-grade')?.scrollTop||0;
   $('table').innerHTML=lastGrid=html;
   const sc=$('table').querySelector('.cm-grade');if(sc)sc.scrollTop=top;
  }
 }
 function refresh(){
  if(!live()||suspended)return;
  list();progress();refreshPorch();
  if(previewContext?.compare&&$('preview').open)compare(previewContext.ri,true);
  else if(previewContext&&$('preview').open){
   const {ri,i,j,rot,num}=previewContext;
   if(entries[i].variants.filter(o=>result(o,ri)).length!==num)show(ri,i,j,rot);
  }
  const e=current(),v=e&&preferred(e),rot=$('orientation').value,filter=$('filter').value;
  const isMap=mode==='map',sheet=Number($('sheet').value);
  const count={fits:0,tight:0,review:0,conflict:0,waiting:0},filtered=[],parcels=[];
  const needle=lotNumber($('lot').value);
  let yards=0;
  if(v)for(const [ri,r] of rows.entries()){
   const pick=bestMode?winner(ri):match(v,ri,rot);
   const {state,t}=pick;
   count[fitBucket(state)]++;
   const flag=!!yardNote(r.lot);if(flag)yards++;
   const name=lotNumber(r.lot.name);
   const pair=pick.g?.items;
   const special=filter==='per'||filter==='rev'?pair?.length===2&&acceptable(pair[+(filter==='rev')].state)&&!acceptable(pair[+(filter==='per')].state):
    filter==='held'?!!heldAt(ri):filter==='repeat'?bestMode&&repeats(ri):
    filter==='improve'?!!porchGain(ri):
    filter==='base'?acceptable(result(e.variants[0],ri)?.state)&&!!result(e.variants[1],ri)&&!acceptable(result(e.variants[1],ri).state):
    filter==='noslab'?r.noSlab:filter==='inlet'?(rot==='best'?pair?.some(t=>t.access?.blocked):t?.access?.blocked):filter==='water'?!!t?.access?.water?.length:
    filter==='missing'?t?.fit.fits&&!t.terrain:filter==='slab'?flagSlab(project,pick.e||e,t):false;
   const hit=(!filter||filter===fitBucket(state)||filter===state||filter==='yards'&&flag||special)&&(!needle||(/^\d+$/.test(needle)?name===needle:name.includes(needle)));
   if(isMap&&sheet!==r.sheetIndex)continue;
   if(hit)filtered.push(ri);
   if(isMap){
    const item=bestMode?pick:match(v,ri,displayHand(v,ri,rot));
    const depict=!bestMode||pick.usable||state==='blocked';
    parcels.push({rowIndex:ri,lot:r.lot,state:item.state,muted:!hit,civil:r.civil,scale:r.scale,access:depict?item.t?.access:null,noSlab:r.noSlab,footprint:depict&&item.t?.fit.fits?item.t.fit.rings:null,
     kept:bestMode&&!!pick.kept,best:bestMode,...(bestMode&&pick.usable?{planName:pick.e.model.name,handName:hand(pick),planCode:codeFor(pick.index)}:{})});
   }
  }
  const types=['fits','tight','review','conflict'];
  if(bestMode){
   const n=count.fits+count.tight;
   const tag=$('identity').querySelector('span');
   const pairs=nextDoor().reduce((sum,near,ri)=>sum+(repeats(ri)?near.filter(k=>k>ri&&acceptable(winner(k).state)&&winner(k).index===winner(ri).index).length:0),0);
   const meta=strategy==='mix'?mixStatus(activePlan().allocation):strategy==='street'?pairs+(pairs===1?' repeat next door':' repeats next door'):strategy==='largest'?'Largest eligible footprint':'Both orientations';
   if(tag)tag.textContent=slotsForMix()+' '+(strategy==='mix'?'in mix':'offered')+' · '+n+(n===1?' pick':' picks')+(count.waiting?' so far':'')+' · '+meta;
  }
  const hints={fits:'Target buffers',tight:'Within setbacks',review:'Check lot or drive',conflict:'No eligible fit'};
  const includesDrive=(mode==='all'||bestMode)?indices().some(i=>entries[i]?.model?.doorWidth>0):e?.model?.doorWidth>0;
  $('civilNotice').hidden=!ready||!includesDrive||!rows.some(r=>!r.civil&&(!isMap||sheets.length<2||r.sheetIndex===sheet));
  $('stats').dataset.n=types.length;
  const stat=types.map(s=>'<button data-stat="'+s+'" aria-pressed="'+(filter===s)+'"><strong>'+(count.waiting===rows.length?'–':count[s])+'</strong><span class="cm-stat-name">'+point(s)+'<small>'+hints[s]+'</small></span></button>').join('');
  if(stat!==lastStat)$('stats').innerHTML=lastStat=stat;
  $('basis').textContent='Fit criteria · '+yards+' lots with yard assignments to check';
  $('sheet').hidden=!isMap||sheets.length<=1;
  for(const b of ui.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(b.dataset.mode===mode));
  $('map').hidden=!isMap||!rows.length||!e;
  $('full').hidden=$('map').hidden;
  $('switch').value=bestMode?'best':String(selected);
  $('comparebar').hidden=mode!=='all';
  if(mode==='all')$('comparebar').innerHTML='<span>'+(onlyOffered?'Offered plans':'All library plans')+' · '+indices().length+'<small>Tap a lot number to compare every option.</small></span><button data-manage>Choose plans</button>';
  $('go').disabled=!rows.length||!e;
  $('table').hidden=isMap||!filtered.length;
  $('gradebar').hidden=mode!=='grade'||!e;
  if(mode==='grade'&&e)grades(filtered,v,rot);
  $('empty').hidden=!!(e&&rows.length&&(filtered.length||isMap));
  $('empty').textContent=!rows.length?'Add a scaled plan with lots in Lot fit to begin.':!e?onlyOffered?'No offered plans. Choose plans or switch to All plans.':'Choose a foundation or add house boxes.':'No lots match these filters.';
  $('show').hidden=!rows.length||!e;
  const summary=filtered.length+' of '+rows.length+(rows.length===1?' lot':' lots');
  $('caption').textContent=!rows.length||!e?'':summary+(mode==='map'?(count.waiting?' · '+count.waiting+' pending':bestMode?' · Zoom for plan labels or tap a lot':filter==='inlet'&&rot==='best'?' · Showing the affected orientation':' · Tap a lot to see clearances')+(sheets.length===1?' · '+sheets[0][1]:''):bestMode?' · Best plan per lot':mode==='grade'?' · '+v.name+' · '+$('orientation').selectedOptions[0].textContent:mode==='lots'?' · All options · ★ Preferred':' · Best orientation for each option')+(!isMap&&!bestMode&&mode!=='grade'&&filter?' · Filtered by '+e.model.name+' / '+v.name+' / '+$('orientation').selectedOptions[0].textContent:'');
  $('show').textContent=!filtered.length?'Clear filters':isMap?'View lot list':'View map';
  if(!$('map').hidden)map.update(parcels,selection);
  if(!$('table').hidden&&mode!=='grade'){if(bestMode)bestGrid(filtered);else grid(filtered);}
 }

 function lotHeading(ri,entry){
  const row=rows[ri],l=row.lot,nav=order(),pos=nav.indexOf(ri);
  const label=entry?entry.source:onlyOffered?'Offered plans':'All library plans';
  return `<div class="cm-dhead cm-lothead">
   <div class="cm-lot-arrows"><button aria-label="Previous lot" data-prev-lot ${pos<=0?'disabled':''}>${icon('back')}</button><button aria-label="Next lot" data-next-lot ${pos>=nav.length-1?'disabled':''}>${icon('next')}</button></div>
   <div class="cm-lotname"><small>${esc(project.name)} · ${esc(row.code)} · ${esc(label)}</small><h2>${esc(l.name)} · ${entry?esc(entry.model.name):'Compare plans'}</h2></div>
   ${entry?'<button data-compare>'+icon('mix')+'Compare plans'+(bestMode?' · '+optionsForLot(ri).length+' fit':'')+'</button>':'<button data-manage>'+icon('offers')+'Offered plans</button>'}
   <button type="button" data-noslab aria-pressed="${row.noSlab}" aria-label="No slab on ${esc(l.name)}"><span aria-hidden="true">${row.noSlab?'✓':''}</span>No slab</button>
   <button aria-label="Close preview" autofocus data-close>${icon('close')}</button></div>`;
 }
 function navigatePreview(b,ri,comparing){
  if(b.hasAttribute('data-site-compare')||b.hasAttribute('data-customer-approval')){
   const item=host.options[ri];
   if(!item||!live()||host.selectParcel?.(item)===false)return true;
   (b.hasAttribute('data-customer-approval')?approvalRequests:compareRequests).set(host.project,item.lot);
   $('preview').close();host.navigate('lotqty');return true;
  }
  if(choiceAction(b,ri))return true;
  if(b.hasAttribute('data-close')){$('preview').close();return true;}
  if(b.hasAttribute('data-manage')){editRoster();return true;}
  if(b.hasAttribute('data-porch-link')){openPlain(ri);return true;}
  if(b.hasAttribute('data-best-link')){openBest(ri);return true;}
  if(b.hasAttribute('data-compare')){compare(ri);return true;}
  const prev=b.hasAttribute('data-prev-lot');
  if(!prev&&!b.hasAttribute('data-next-lot'))return false;
  const nav=order(),next=nav[nav.indexOf(ri)+(prev?-1:1)];
  if(next!=null){
   const {i,j,rot}=previewContext;
   // Follow the chosen hand and option through neighboring lots. The
   // overview controls are independent of an individual drill-down.
   previewContext=null;
   locate(next);
   if(comparing)compare(next);else if(bestMode)openBest(next);else show(next,i,j,rot);
   $('preview').querySelector(prev?'[data-prev-lot]':'[data-next-lot]')?.focus({preventScroll:true});
  }
  return true;
 }
 function compare(ri,updating=false){
  const row=rows[ri],d=$('preview');
  if(!row)return;
  const ids=indices();
  const {count,cards}=comparisonRows({indices:ids,entries,ri,rows,typeOf,match,flag:(e,t)=>flagSlab(project,e,t),fmt,size,thumb,esc,point,title});
  const pending=ids.some(i=>entries[i].variants.some(v=>!v.results[ri]));
  const setbackCount=ids.filter(i=>entries[i].variants.some(v=>v.results[ri]?.items?.some(t=>t.fit?.fits))).length;
  const frontage=frontageInlets(row.civil,row.lot,row.scale);
  const total=ids.length;
  const fitLabel=setbackCount+' of '+total+(total===1?' plan':' plans')+' within setbacks';
  const tests=ids.flatMap(i=>entries[i].variants.flatMap(v=>v.results[ri]?.items||[]));
  const known=tests.find(t=>t.access?.fullFrontage&&t.access?.status==='clear')?.access;
  const overview=tests.some(t=>t.state==='review'&&t.access?.status==='unknown')?'Check driveway access':
   tests.some(t=>t.state==='tight'&&/^Side [AB] buffer/.test(t.geometry?.reason))?'Target · 12 in extra on each side':'';
  const inletLabel=frontage.length?'Inlet'+(frontage.length>1?'s ':' ')+frontage.map(v=>'#'+v).join(', ')+' along lot':
    known&&tests.every(t=>!t.access||t.access.status==='clear')?'No inlet shown · Sheet '+known.roadSheet:'';
  const main=cards||'<p class="cm-none">Choose offered plans to compare them on this lot.</p>';
  const html=lotHeading(ri)+`<div class="cm-comparison">
   <div class="cm-compare-summary"><b>${pending?'Checking plans…':fitLabel}</b>${inletLabel?'<span class="cm-frontage">'+esc(inletLabel)+'</span>':''}<span>${pending?'':count?'★ Preferred orientation':overview}</span></div>
   ${row.noSlab?'<p class="cm-noslab-note">No slab on this lot. Crawl and basement plans are checked separately.</p>':''}
   ${choiceContext(ri)}
   ${bestNotice(ri)}
   ${porchLink(ri)}
   ${main}
   ${advice(row.lot)?'<p class="cm-caution">'+esc(advice(row.lot))+'</p>':''}
   </div><div class="cm-savebar cm-actions"><span>Tap a result for clearances.</span><button type="button" data-site-compare>Compare yards &amp; costs</button><button data-close class="cm-primary">Done</button></div>`;
  if(updating&&previewContext?.html===html)return;
  selection=ri;host.selectParcel?.(host.options[ri]);observer?.disconnect();previewTicket++;
  previewContext={ri,compare:true,html};
  const scrollTop=updating?d.scrollTop:0;
  d.classList.add('cm-comparing');
  d.innerHTML=html;
  if(!d.open)d.showModal();
  d.scrollTop=scrollTop;
  d.onclick=event=>{
   const b=event.target.closest('button');
   if(!b||navigatePreview(b,ri,true))return;
   if(b.hasAttribute('data-noslab')){
    toggleLot(ri);
    d.querySelector('[data-noslab]')?.focus({preventScroll:true});return;
   }
   if(b.dataset.pose){
    const [i,j,k]=b.dataset.pose.split(',').map(Number);
    show(ri,i,j,k);
   }
  };
 }


 function show(ri,i=selected,j,rot=$('orientation').value){
  const entry=entries[i],row=rows[ri],v=entry&&(j==null?preferred(entry):entry.variants[j]);
  if(!v||!row)return;
  const {state,g,t,i:turn}=match(v,ri,rot);
  const d=$('preview'),ticket=++previewTicket;
  previewContext={ri,i,j,rot,num:entry.variants.filter(o=>result(o,ri)).length};
  selection=ri;host.selectParcel?.(host.options[ri]);observer?.disconnect();
  const {lot,scale}=row;
  const buttons=entry.variants.map((option,index)=>{
   const r=result(option,ri);
   const two=option.model.parts.length>1;
   return '<div class="cm-combo"><span>'+esc(option.name)+'</span>'+Array.from({length:two?2:1},(_,k)=>{
    const pressed=v===option&&turn===k,preferred=acceptable(r?.state)&&r.pick.index===k&&two;
    return '<button data-pose="'+index+','+k+'" aria-pressed="'+pressed+'" '+(!r?'disabled':'')+'><b>'+(preferred?'★ ':'')+(two?orientation(k):'Rectangle')+'</b>'+point(r?.items[k]?.state||r?.state||'waiting')+'</button>';
   }).join('')+'</div>';
  }).join('');
  const name=entry.model.name,type=typeFor(project,entry);
  const terrainNote=!t?.fit.fits?'':!t.terrain?'<p class="cm-caution">Check grades · No complete surface under this placement.</p>':
    '<div class="cm-terrain"><strong>'+(type==='Unspecified'?'Footprint':type)+' · estimated elevation range</strong><span>Existing <b>'+rangeFt(t.terrain.existing)+'</b> &nbsp; Proposed <b>'+rangeFt(t.terrain.proposed)+'</b></span>'+
    (flagSlab(project,entry,t)?'<p class="cm-caution">Review slab cost · Meets your '+project.communitySlabLimit+' ft threshold.</p>':'')+'</div>';
  const rule=ruleStatus(row.noSlab,type),access=t?.access,water=waterNote(access);
  let msg=g?.issue||(!access&&t?.fit.fits?'No garage to check driveway access. ':'')+(t?.geometry.reason||'');
  if(access&&t?.fit.fits&&t.geometry.state==='tight'){
   const tight=t.fit.rows.filter(y=>y.role!=='front'&&y.clearance<.999999);
   if(tight.length&&/buffer under/.test(t.geometry.reason))msg='Within setbacks · '+(tight.length===2&&tight.every(y=>['a','b'].includes(y.role))?'Both sides have':tight.map(y=>y.label).join(' and ')+(tight.length>1?' have':' has'))+' less than 1 ft extra';
  }
  if(acceptable(g?.state)&&g.items.length===2)msg+=[msg?' · ':'',orientation(g.pick.index)+' preferred',g.pick.reason?' · '+g.pick.reason:''].join('');
  const clear=t?.fit.rows.map(y=>'<tr><th>'+esc(y.label)+(y.kind==='porch'?' · porch':'')+'</th><td>'+fmt(y.distance)+'</td><td>'+fmt(y.setback)+'</td><td class="'+(y.clearance< -1e-6?'cm-bad':'')+'">'+(t.fit.inLot?fmt(y.clearance):'—')+'</td></tr>').join('');
  d.classList.remove('cm-comparing');
  d.innerHTML=`${lotHeading(ri,entry)}
  <div class="cm-dbody"><div class="cm-drawing"><canvas role="img" aria-label="Lot and house with measured clearances" ${!t?'hidden':''}></canvas>${!t?'<p>'+esc(g?.issue||'Checking lot…')+'</p>':''}</div>
   <div class="cm-side"><div class="cm-line">${point(state)}<b>${size(v.model)}</b></div>
   ${bestNotice(ri,i,entry.variants.indexOf(v),turn)}
   ${porchLink(ri,i,entry.variants.indexOf(v),turn)}
   ${buttons}
   ${keepControl(ri,entry,v,turn,state)}
   ${row.noSlab?'<p class="cm-limit">'+esc(rule||'No slab on this lot · '+type+' allowed')+'</p>':''}
   ${access?'<p class="cm-drive" data-state="'+(access.blocked?'blocked':access.status==='clear'?'fits':'review')+'">'+esc(accessNote(access))+'</p>':''}
   ${water?'<p class="cm-water">'+esc(water)+'</p>':''}
   ${t?'<p><b>'+esc(t.fit&&v.model.parts.length>1?orientation(turn):'Box')+'</b>'+(v.model.parts.some(a=>a.kind==='garage')?' · '+esc(host.bearing(v.model,!!turn)):'')+' · '+(Math.abs(t.offset)<.05?'Street aligned':t.offset.toFixed(1)+'° from street')+'</p>':''}
   ${msg?'<p>'+esc(msg)+'</p>':''}
   ${clear?'<table><thead><tr><th>Lot line</th><th>Dist. (ft)</th><th>Setback</th><th>Clear</th></tr></thead><tbody>'+clear+'</tbody></table>':''}
   ${terrainNote}
   ${t&&row.sample?.grid?'<button data-cm-grade>'+icon('grade')+' Contours &amp; corners</button>':''}
   ${entry.model.reviewedOutline&&entry.model.parts.some(t=>t.kind==='garage'&&t.d===22.0625)||entry.sample&&entry.model.name==='Pinecrest'?'<p class="cm-caution">Pinecrest uses 60 ft before the porch. Check the ⅛″ difference in the garage dimension chain.</p>':''}
   ${g?.pick?.detail?'<details><summary>Driveway details</summary><p>'+esc(g.pick.detail)+'</p></details>':''}
   ${advice(lot)?'<p class="cm-caution">'+esc(advice(lot))+'</p>':''}
   ${entry.box?'<p>Preliminary box. Add the foundation outline to compare orientations and porch options.</p>':''}
   <div class="cm-actions"><button data-close>Done</button>${t&&!rule?'<button data-adjust class="cm-primary">'+(entry.planId?(access?.blocked?'Move to clear inlet':'Open in custom fits'):entry.box?'Add details':'Copy to library')+'</button>':''}</div></div>
  </div>`;
  if(!d.open)d.showModal();
  d.scrollTop=0;
  d.onclick=e=>{
   const b=e.target.closest('button');if(!b)return;
   if(navigatePreview(b,ri,false))return;
   if(b.hasAttribute('data-noslab')){
    toggleLot(ri);if(bestMode)openBest(ri);else show(ri,i,j,rot);
    d.querySelector('[data-noslab]')?.focus({preventScroll:true});
    return;
   }
   if(b.dataset.pose){
    const [option,k]=b.dataset.pose.split(',').map(Number);show(ri,i,option,k);
   }
   if(b.hasAttribute('data-cm-grade'))gradeView(ri,i,entry.variants.indexOf(v),turn);
   if(b.hasAttribute('data-adjust')){
    d.close();
    if(entry.planId)host.adjust(entry.planId,ri,v.omit,turn,t.pose);else host.addPlan(null,entry.model);
   }
  };
  if(!t)return;
  const canvas=d.querySelector('canvas');
  let ref,lines=[];
  function paint(){
   if(ticket!==previewTicket||!d.open||!live()||!canvas.clientWidth||!canvas.clientHeight)return;
   const ratio=Math.min(2,devicePixelRatio||1);
   canvas.width=canvas.clientWidth*ratio;canvas.height=canvas.clientHeight*ratio;
   drawLot(canvas,{lot,scale,civil:row.civil,access:t.access,model:v.model,pose:t.pose,result:t.fit,reverse:!!turn,labels:ref?.labels,sight:ref?.sight,contours:lines});
  }
  try{lines=contours(lot,scale);}catch{}
  observer=new ResizeObserver(paint);observer.observe(canvas);paint();
  host.reference(lot,scale).then(r=>{ref=r;paint();}).catch(()=>{});
 }
 $('preview').onclose=()=>{previewContext=null;observer?.disconnect();previewTicket++;refresh();};
 function importer(){
  const d=$('import');let pending=[];
  editorChanges=false;
  d.innerHTML=`<div class="cm-dhead"><h2>Add house boxes</h2><button data-close aria-label="Close">${icon('close')}</button></div>
   <div class="cm-inner">
   <p>Use the outside width and full depth in feet. Include any garage or projection that belongs in the box.</p>
   <div class="cm-file"><b>Import a list</b><p>Excel, CSV or TSV · Name, Width (ft), Depth (ft). Optional column for Foundation type.</p>
   <input hidden type="file" accept=".xlsx,.csv,.tsv" data-file>
   <div class="cm-actions"><button data-upload class="cm-primary">${icon('upload')}Choose file</button><button data-template>CSV template</button></div></div>
   <form><h3>Or enter one box</h3><div><label>House name<input required name="house" maxlength="80" autocomplete="off"></label><label>Width (ft)<input name="width" required inputmode="decimal" placeholder="40"></label><label>Depth (ft)<input name="depth" required inputmode="decimal" placeholder="60"></label><label>Foundation<select name="foundation">${optionTypes}</select></label></div><button type="submit">Preview box</button></form>
   <div role="status" data-info></div><div data-preview></div>
   <p class="cm-muted">Comparison boxes save with this project. Automatic house types and lot placements stay unchanged.</p>
   <div class="cm-actions"><button data-close>Cancel</button><button class="cm-primary" data-add disabled>Add to library</button></div></div>`;
  const get=s=>d.querySelector(s),file=get('[data-file]'),info=get('[data-info]'),review=get('[data-preview]'),add=get('[data-add]'),form=get('form');
  function reset(){
   fileTicket++;add.disabled=true;pending=[];editorChanges=true;info.textContent='';review.replaceChildren();
  }
  async function preview(file){
   reset();const ticket=fileTicket;info.textContent='Reading '+file.name+'…';
   try{
    const fresh=await readBoxes(file);
    if(ticket!==fileTicket||!d.open||!live())return;
    const existing=project.communityBoxes||[];
    const names=new Set(existing.map(b=>sameName(b.name)));
    const prepared=fresh.map(b=>{
     if(existing.some(a=>sameName(a.name)===sameName(b.name)&&a.width===b.width&&a.depth===b.depth&&(!b.foundation||(project.communityFoundations?.['box.'+a.id]||a.foundation||'Unspecified')===b.foundation)))return {...b,skip:true};
     let name=b.name;
     for(let i=2;names.has(sameName(name));i++)name=b.name.slice(0,70)+' ('+i+')';
     names.add(sameName(name));return {...b,name,id:crypto.randomUUID()};
    });
    pending=prepared.filter(b=>!b.skip);
    const skipped=prepared.length-pending.length;
    info.className='';info.textContent=pending.length+' new '+(pending.length===1?'box':'boxes')+(skipped?' · '+skipped+' already saved':'')+' · '+file.name;
    review.innerHTML='<table><thead><tr><th>House</th><th>Width (ft)</th><th>Depth (ft)</th><th>Foundation</th></tr></thead><tbody>'+prepared.map(b=>'<tr><th>'+esc(b.name)+(b.skip?' · Skip':'')+'</th><td>'+num(b.width)+'</td><td>'+num(b.depth)+'</td><td>'+esc(b.foundation||'—')+'</td></tr>').join('')+'</tbody></table>';
    add.disabled=!pending.length;
   }catch(e){if(ticket===fileTicket&&d.open){info.className='cm-caution';info.textContent=e.message||'Choose another file.';}}
  }
  form.oninput=reset;
  form.onsubmit=event=>{
   event.preventDefault();
   const values=new FormData(form);
   preview(new File([csv([['Name','Width (ft)','Depth (ft)','Foundation type'],['house','width','depth','foundation'].map(k=>values.get(k))])],'Single box.csv'));
  };
  file.onchange=()=>{const f=file.files[0];file.value='';if(f){form.reset();preview(f);}};
  get('[data-upload]').onclick=()=>file.click();
  get('[data-template]').onclick=()=>host.download('AcornDoor-House-Boxes.csv',new Blob([boxTemplate()],{type:'text/csv;charset=utf-8'}));
  for(const b of d.querySelectorAll('[data-close]'))b.onclick=()=>d.close();
  add.onclick=()=>{
   if(!pending.length||!live()||!d.open)return;
   project.communityBoxes=[...pending,...(project.communityBoxes||[])];
   host.modified();editorChanges=false;d.close();paused=false;mode='map';updateInventory('box.'+pending[0].id);
  };
  d.onclose=()=>{fileTicket++;editorChanges=false;d.replaceChildren();};
  d.showModal();
 }
 $('find').oninput=list;
 $('type').onchange=()=>{
  const e=current();if(!e)return;
  const t=$('type').value;
  if(!foundationTypes.includes(t))return;
  (project.communityFoundations??={})[e.key]=t;recheck();
  host.modified();saveStatus();renderTitle();refresh();
 };
 $('sort').onchange=()=>{lastGrid='';$('table').replaceChildren();refresh();};
 $('apply').onclick=()=>{
  const input=$('limit'),limit=input.valueAsNumber;
  if(!(limit>0&&limit<=999&&input.validity.valid)){ $('limitError').hidden=false;return; }
  project.communitySlabLimit=limit;host.modified();saveStatus();renderTitle();refresh();
 };
 $('cancelLimit').onclick=()=>{
  delete project.communitySlabLimit;host.modified();saveStatus();renderTitle();refresh();
 };
 $('limit').onkeydown=ev=>{if(ev.key==='Enter')$('apply').click();};
 $('list').onclick=event=>{
  const b=event.target.closest('[data-house]');if(b)choose(+b.dataset.house);
 };
 $('account').parentElement.hidden=!host.account;
 $('account').onclick=()=>host.openAccount((key,name)=>{
  if(!live())return;
  updateInventory(onlyOffered?current()?.key:key);
  $('added').textContent=name+' added to this project. Use Offered plans to include it.';
 });
 $('load').onclick=()=>{
  const key=samplePlans().find(m=>!host.models.some(e=>sameName(e.model.name)===sameName(m.name)))?.name;
  examples=true;mode='map';updateInventory('ref.'+key,false);
 };
 $('table').onclick=event=>{
  const b=event.target.closest('button');if(!b)return;
  if(b.hasAttribute('data-plain-row')){openPlain(+b.dataset.plainRow);return;}
  if(b.hasAttribute('data-best-row')){openBest(+b.dataset.bestRow);return;}
  if(b.hasAttribute('data-compare-lot')){compare(+b.dataset.compareLot);return;}
  if(b.hasAttribute("data-rule")){const ri=+b.dataset.rule;toggleLot(ri);$('table').querySelector('[data-rule="'+ri+'"]')?.focus({preventScroll:true});return;}
  if(b.dataset.page){windowStart+=Number(b.dataset.page);lastGrid='';$('table').replaceChildren();refresh();return;}
  if(b.dataset.grade){gradeView(...b.dataset.grade.split(',').map(Number));return;}
  if(b.dataset.result){
   const [ri,i,j,k]=b.dataset.result.split(',');show(+ri,+i,+j,k);
  }
 };
 for(const b of ui.querySelectorAll('[data-mode]'))b.onclick=()=>{
  mode=b.dataset.mode;
  if((mode==='all'||mode==='grade')&&$('filter').value==='improve')$('filter').value='';
  if(bestMode&&(mode==='all'||mode==='grade')){bestMode=false;$('filter').value='';renderTitle();}
  refresh();
 };
 $('stop').onclick=()=>{
  paused=!paused;
  if(paused){stop();refresh();}else if(ready)start();else initialize();
 };
 $('back').onclick=()=>host.navigate('home');
 $('boxes').onclick=importer;
 $('pdf').onclick=()=>host.addPlan();
 $('edit').onclick=()=>{const e=current();if(e)host.addPlan(e.planId,e.planId?null:e.model);};
 $('remove').onclick=()=>{
  const e=current();
  if(!e?.boxId||!confirm('Remove the comparison box “'+e.model.name+'” from this project?'))return;
  project.communityBoxes=project.communityBoxes.filter(b=>b.id!==e.boxId);
  if(project.communityFoundations)delete project.communityFoundations[e.key];
  if(project.communityBuilderMix)delete project.communityBuilderMix[e.key];
  if(project.communityOfferedPlans)project.communityOfferedPlans=project.communityOfferedPlans.filter(k=>k!==e.key);
  host.modified();updateInventory();
 };
 $('export').onclick=()=>{if(!$('export').disabled)bestMode?exportBest():exportData(host,indices().map(i=>entries[i]),rows);};
 $('porch').onclick=event=>{
  const b=event.target.closest('[data-option]');if(!b)return;
  include=b.dataset.option==='0';if($('filter').value==='base')$('filter').value='';renderTitle();refresh();
 };
 $('stats').onclick=event=>{
  const b=event.target.closest('[data-stat]');if(!b)return;
  const f=$('filter');f.value=f.value===b.dataset.stat?'':b.dataset.stat;refresh();
 };
 $('show').onclick=()=>{
  if($('show').textContent==='Clear filters'){$('lot').value='';$('filter').value='';if(mode==='map')mode='lots';}
  else mode=mode==='map'?'lots':'map';
  refresh();
 };
 for(const [i,code] of sheets)$('sheet').add(new Option(code,String(i)));
 $('filter').onchange=()=>{
  const f=$('filter').value;
  if(['per','rev','base'].includes(f)){
   $('orientation').value='best';
   if(f==='base'){include=false;renderTitle();}
  }
  refresh();
 };
 $('orientation').onchange=()=>{if(['per','rev','base'].includes($('filter').value))$('filter').value='';refresh();};
 $('sheet').onchange=refresh;
 function renderScope(){
  const active=indices();
  $('scope').hidden=!Array.isArray(project.communityOfferedPlans);
  $('offercount').textContent=offered.length||'Choose';
  $('n').textContent=entries.length;
  $('find').hidden=active.length<7;
  for(const b of $('scope').children)b.setAttribute('aria-pressed',String((b.dataset.scope==='offered')===onlyOffered));
  $('switch').replaceChildren(...(offered.length?[new Option('Best plan per lot','best')]:[]),...active.map(i=>new Option(entries[i].model.name,String(i))));
  $('export').title=onlyOffered?'Export offered plans for all lots':'Export all library plans for all lots';
  $('export').setAttribute('aria-label',$('export').title);
 }
 function changeScope(value){
  if(!value||!offered.length)bestMode=false;
  onlyOffered=value;
  windowStart=0;
  $('find').value='';
  const ids=indices();
  renderScope();
  const wasSelected=ids.includes(selected);
  if(!wasSelected){
   $('orientation').value='best';$('filter').value='';
  }
  choose(wasSelected?selected:ids[0]??-1,false);
  $('list').scrollTop=0;$('list').scrollLeft=0;
  if(!wasSelected&&current()&&ready&&!paused&&current().variants.some(v=>v.results.includes(undefined)))start();
 }
 function editRoster(suggested){
  const activate=requestBest;requestBest=false;
  if(!Array.isArray(suggested))suggested=null;
  offerEditor($('roster'),{project,entries,esc,icon,thumb,typeOf,size,suggested,onSave(keys){
   if(!live())return;
   $('added').textContent='';
   const previous=project.communityOfferedPlans;
   if(JSON.stringify(previous)!==JSON.stringify(keys)){
    project.communityOfferedPlans=keys;
    host.modified();saveStatus();
   }
   snapshot=null;offered=offeredIndices(entries,keys);
   if(activate&&offered.length){bestMode=true;mode='map';$('filter').value='';}
   changeScope(true);
   if(!keys.length&&$('stage').open)exitMap();
  }});
 }
 $('offers').onclick=editRoster;
 $('comparebar').onclick=e=>{if(e.target.closest('[data-manage]'))editRoster();};
 $('scope').onclick=e=>{
  const b=e.target.closest('[data-scope]');
  if(b)changeScope(b.dataset.scope==='offered');
 };

 // Search by exact lot ID on submit. An active status filter or another
 // sheet should never hide a requested lot. Ask which sheet on duplicates.
 const field=$('lot'),matches=$('matches');
 if(rows.some(r=>!/^\d+$/.test(lotNumber(r.lot.name))))field.inputMode='text';
 const hideChoices=()=>{matches.hidden=true;matches.replaceChildren();field.removeAttribute('aria-invalid');};
 function locate(ri){
  const row=rows[ri];if(!row)return;
  hideChoices();field.value='';selection=ri;
  $('sheet').value=String(row.sheetIndex);
  $('filter').value='';
  refresh();
  if(mode==='map')map.focusLot(ri);
 }
 function jump(ri){
  field.blur();locate(ri);if(bestMode)openBest(ri);else compare(ri);
 }
 function findLot(ev){
  ev.preventDefault();
  if(!current()||!rows.length)return;
  const q=lotNumber(field.value);
  const found=rows.flatMap((r,ri)=>q&&lotNumber(r.lot.name)===q?[ri]:[]);
  hideChoices();
  if(found.length===1)return jump(found[0]);
  matches.hidden=false;
  if(!found.length){
   matches.textContent=q?'No matching lot in this community.':'Enter a lot number.';
   field.setAttribute('aria-invalid','true');field.focus();field.select();
  }else{
   matches.innerHTML='<strong>Choose a sheet</strong>'+found.map(ri=>'<button type="button" data-jump="'+ri+'">'+esc(rows[ri].lot.name)+' · '+esc(rows[ri].code)+' · Sheet '+(rows[ri].sheetIndex+1)+'</button>').join('');
  }
 }
 $('search').onsubmit=findLot;
 matches.onclick=e=>{const b=e.target.closest('[data-jump]');if(b)jump(+b.dataset.jump);};
 field.oninput=()=>{hideChoices();refresh();};
 $('search').onkeydown=e=>{if(e.key==='Escape'&&!matches.hidden){e.preventDefault();e.stopPropagation();hideChoices();}};
 $('search').onfocusout=ev=>{
  if(ev.relatedTarget&&!$('search').contains(ev.relatedTarget))hideChoices();
 };
 ui.addEventListener('pointerdown',e=>{if(!matches.hidden&&!$('search').contains(e.target))hideChoices();});

 // Use the same interactive map in a native, viewport-sized modal. Safari
 // keeps layer settings, gesture state and search, even without Fullscreen API.
 const stage=$('stage'),slots=[];
 function place(el,target){
  const slot=document.createComment('community map control');
  el.before(slot);slots.push([el,slot]);stage.querySelector(target).append(el);
 }
 function releaseStage(){
  for(const [el,slot] of slots.splice(0))slot.replaceWith(el);
 }
 function exitMap(){
  if(stage.open)stage.close();
  releaseStage();hideChoices();
 }
 $('full').onclick=()=>{
  if(stage.open||!current()||mode!=='map')return;
  hideChoices();
  place($('search'),'[data-search-away]');
  place($('planner'),'[data-stage-plan]');place($('gains'),'[data-stage-gains]');
  place(ui.querySelector('.cm-select'),'[data-stage-options]');
  place($('sheet'),'[data-stage-filters]');place($('filter'),'[data-stage-filters]');
  place($('map'),'.cm-stage-map');
  place($('stats'),'.cm-stage-foot');
  stage.showModal();
 };
 $('exit').onclick=exitMap;
 stage.onclose=()=>{if(!stage.open)releaseStage();};
 $('switch').onchange=()=>{if($('switch').value==='best')switchBest(true);else if(entries[+$('switch').value])choose(+$('switch').value);};


 async function initialize(){
  if(initializing){progress();return;}
  initializing=true;
  failed=false;showError('');
  try{
   const [screened,surfaces,printed,registered]=await Promise.all([host.screen(rows),
    Promise.all(sheets.map(async([i])=>[i,await host.gradeForProject(project,project.sheets[i])])),
    Promise.all(sheets.map(async([i])=>[i,await sourceInfo(host,{sheetIndex:i})])),
    Promise.all(sheets.map(async([i])=>[i,await host.civilFor(project.sheets[i])]))]);
   const grades=new Map(surfaces),civil=new Map(registered),labels=new Map(printed);
   if(!live())return;
   rows=screened.map((r,i)=>{
    let sample=null;
    const layer=civil.get(r.sheetIndex),seed=rows[i];
    const lot=resolveRoadFront(r.lot,project.sheets[r.sheetIndex].lots[seed.lotIndex],layer,seed.scale);
    try{sample=host.lotSampler(grades.get(r.sheetIndex),lot);}catch{}
    return {...seed,lot,sample,civil:layer,parcelLabel:matchLabel(labels.get(r.sheetIndex),seed)};
   });
   snapshot=null;neighbors=null;initializing=false;ready=true;refresh();start();
  }catch{
   if(live()){
    initializing=false;paused=failed=true;showError('Couldn’t read all the lot lines. Check the plans, then tap Retry.');progress();
   }
  }
 }
 updateInventory('plan.'+project.customFits?.recentModel,false);
 const fromParcel=host.options.findIndex(q=>q.lot===host.selected);
 if(fromParcel>=0){selection=fromParcel;$('sheet').value=String(rows[fromParcel].sheetIndex);}
 initialize();
 return {saveStatus,editRoster,canLeave:()=>!editorChanges||confirm('Leave without adding these boxes?'),
  suspend(){if($('stage').open)exitMap();scroll=window.scrollY;suspended=true;},
  resume(id,omit){suspended=false;
   if(id||host.models.length!==entries.filter(e=>e.planId).length){mode='map';paused=false;updateInventory('plan.'+id,omit);}
   else refresh();
   requestAnimationFrame(()=>{if(live())window.scrollTo(0,id?0:scroll);});
  },
  destroy(){dead=true;releaseStage();closeGrades?.();fileTicket++;stop();observer?.disconnect();map.destroy();
   for(const d of ui.querySelectorAll('dialog[open]'))d.close();
   ui.remove();
  }};
}

// Lot quantities reuse the Community fit solver. Only an explicit selection
// or release changes the customer choice, using the same key as Community fit.
async function quantityFits({host,options,models,placed,civilSheet},{signal,progress=()=>{}}={}){
 const project=host.project;
 const check=()=>{
  if(signal?.aborted||host.active?.()===false)throw new DOMException('Cancelled','AbortError');
 };
 check();
 const explicit=Array.isArray(project.communityOfferedPlans);
 const roster=catalog({project,models},false);
 const entries=explicit?offeredIndices(roster,project.communityOfferedPlans).map(i=>roster[i]):
  roster.filter(e=>e.planId&&!e.box);
 const offered=entries.map((_,i)=>i),count=entries.length;
 const source=count+' '+(explicit?'offered':'foundation')+' plan'+(count===1?'':'s');
 const hasPorch=entries.some(e=>e.variants.length>1);
 const mix=project.communityBuilderMix,shares=entries.map(e=>mix?.[e.key]);
 const hasMix=!!(explicit&&count&&mix&&typeof mix==='object'&&!Array.isArray(mix)&&
  Object.keys(mix).length===count&&shares.every(n=>Number.isFinite(n)&&n>=0&&n<=100)&&
  Math.abs(shares.reduce((s,n)=>s+n,0)-100)<1e-7);
 for(const entry of entries)for(const variant of entry.variants)variant.results=new Array(options.length);
 const total=options.length*entries.reduce((n,e)=>n+e.variants.length,0);
 let completed=0;
 progress(0,total);
 let rows=options.map(({lot,s,sheetIndex,lotIndex,code})=>({lot,code,sheetIndex,lotIndex,scale:s.scale,
  noSlab:slabLot(s,lot),key:JSON.stringify([sheetIndex,lot.points]),civil:null}));
 const locks=options.map(({s,lot})=>s.communityChoices?.[JSON.stringify(lot.points)]||null);
 const custom=new Map();
 if(total){
  const unique=[...new Set(rows.map(r=>r.sheetIndex))];
  const [screened,layers]=await Promise.all([host.screen(rows),Promise.all(unique.map(async i=>{
   const sheet=project.sheets[i];
   const [grade,civil,info]=await Promise.all([gradeForProject(project,sheet),civilSheet(sheet),sourceInfo(host,{sheetIndex:i})]);
   return [i,{grade,civil,info}];
  }))]);
  check();
  const sheets=new Map(layers);
  rows=rows.map((r,i)=>{
   const {grade,civil,info}=sheets.get(r.sheetIndex);
   const lot=resolveRoadFront(screened[i].lot,r.lot,civil,r.scale);
   let sample=null;
   try{sample=lotSampler(grade,lot);}catch{ /* Unregistered grades cannot select a side. */ }
   return {...r,lot,sample,civil,parcelLabel:matchLabel(info,r)};
  });
  // Refuse to save an approval against stale, in-place edits while the
  // quantities workspace is open. Prices and customer selections can vary.
  rows.forEach((row,ri)=>{row.approvalStamp=approvalStamp(options[ri],row);});
  for(const e of entries)e.approvalPlan=approvalPlan(project,e.key);
  await runFits({project,rows,models:entries.map(e=>e.model),signal,onResult({rowIndex,modelIndex,omitPorch,poses,issue}){
   check();
   const row=rows[rowIndex],e=entries[modelIndex],v=e.variants.find(v=>v.omit===omitPorch);
   if(!v)throw Error('Check the porch options in Community fit.');
   const g=evaluate({chooseOrientation},row,v,poses,issue);
   classifyGroup(g,row,typeFor(project,e));
   v.results[rowIndex]=g;
   if(issue&&e.variants.length===2&&/foundation dimensions/.test(issue)){
    for(const variant of e.variants)variant.results[rowIndex]=g;
    completed++;
   }
   progress(++completed,total);
  }});
  check();
  // Saved fits are newest first. Re-evaluate the exact pose, without the
  // automatic cul-de-sac adjustment. A chosen customer option takes precedence.
  const byRow=new Map(rows.map((r,i)=>[r.sheetIndex+'/'+r.lotIndex,i]));
  for(const saved of placed){
   let ri=byRow.get(saved.sheet+'/'+saved.index);
   if(rows[ri]?.lot.name!==saved.lot)ri=rows.findIndex(r=>r.sheetIndex===saved.sheet&&r.lot.name===saved.lot);
   if(ri==null||ri<0||custom.has(ri))continue;
   const row=rows[ri],e=entries.find(e=>e.planId===saved.model);
   if(!e||e.box||row.lot.name!==saved.lot)continue;
   const v=e.variants.find(v=>v.omit===!!saved.omitPorch),g=v?.results[ri],i=+saved.reverse;
   if(!g?.items[i]||g.rule)continue;
   const signature=await fitKey(options[ri],row.lot,e.planId,v.model);
   check();
   if(signature!==saved.key)continue;
   const item=measurePose(row,v.model,saved.pose,i);
   Object.assign(item,placementPolicy(item,row,'',false,accessNote,inletNote));
   if(!acceptable(item.state)&&item.state!=='review')continue;
   custom.set(ri,{key:e.key,omit:v.omit,turn:i,[savedPlacement]:item});
  }
 }
 function recheckOptions(ri){
  const allowances=lotAllowances(project,rows[ri]);
  for(const e of entries)for(const v of e.variants)buyerCheck(project,rows[ri],e,v,ri,allowances,options[ri]);
 }
 function offers(ri){
  const out=[];
  for(const e of entries)for(const v of e.variants){
   const g=v.results[ri],n=v.model.parts.length>1?2:1;
   if(!g?.validate)continue;
   for(let i=0;i<n;i++){
    const a=g.validate(i),lock=locks[ri];
    const suggestion=proposed[ri];
    const mine=!!(suggestion&&suggestion.key===e.key&&suggestion.turn===i&&suggestion.omit===v.omit&&suggestion.shape===buyerShape(v));
    out.push({...a,mine,record:buyerRecord(e,v,i),chosen:!!(lock&&lock.key===e.key&&lock.turn===i&&lock.omit===v.omit&&(!lock.shape||lock.shape===buyerShape(v)))});
   }
  }
  return out;
 }
 // Rebuild private production candidates from this parcel's solved variants.
 // No customer decision, public approval or builder recommendation is written.
 function irrigationOptions(ri){
  check();
  if(!lotSource(ri))return [];
  recheckOptions(ri);
  return offers(ri).filter(a=>{
   if(explicit&&!project.communityOfferedPlans?.includes(a.key))return false;
   return a.candidate.approvalPlan===approvalPlan(project,a.key);
  });
 }
 const proposed=options.map(({s,lot})=>s.lotRecommendations?.[JSON.stringify(lot.points)]||null);
 function setRecommendation(ri,index){
  check();
  const original=options[ri],sheet=original?.s;
  if(!sheet||project.sheets[original.sheetIndex]!==sheet||sheet.lots[original.lotIndex]!==original.lot)return false;
  const key=JSON.stringify(original.lot.points);
  if(index===null){
   if(!proposed[ri])return false;
   delete sheet.lotRecommendations[key];
   if(!Object.keys(sheet.lotRecommendations).length)delete sheet.lotRecommendations;
   proposed[ri]=null;
  }else{
   recheckOptions(ri);
   const a=offers(ri)[index];
   if(!a||a.status!=='fit'||!project.communityOfferedPlans?.includes(a.key)||rows[ri].parcelLabel==='mismatch')return false;
   proposed[ri]=a.record;
   (sheet.lotRecommendations??={})[key]=a.record;
  }
  return true;
 }
 function approvals(ri){
  const o=options[ri];
  if(!o?.lot?.customerLayouts)return {indices:[],highlight:null,stale:0};
  return approvalsFor(project,o,rows[ri],offers(ri));
 }
 function setApproval(ri,indices,highlight=null,confirmedTightIndices=[]){
  check();
  if(!rows[ri]||!options[ri])return false;
  recheckOptions(ri);
  return approveFor(project,options[ri],rows[ri],offers(ri),indices,highlight,confirmedTightIndices);
 }
 function lotSource(ri){
  if(!Number.isInteger(ri)||ri<0||ri>=rows.length||signal?.aborted||host.active?.()===false)return null;
  return currentPlacement(project,options[ri],rows[ri])?options[ri]:null;
 }
 function statusFor(ri){
  return lotStatus(lotSource(ri));
 }
 function setLotStatus(ri,status){
  const o=lotSource(ri);
  return !!o&&writeLotStatus(o,status);
 }
 function batchEligibility(ri,index){
  const o=lotSource(ri);
  if(!o)return {eligible:false,approved:false,reason:'Unconfirmed lot'};
  const all=offers(ri);
  const {eligible,approved,reason,tight}=batchDecision(project,o,rows[ri],all,index,lotStatus(o),locks[ri],all[index]);
  return {eligible,approved,reason,tight};
 }
 // Re-measure the exact pose being offered, including all foundation parts.
 // The cached solver result cannot authorize a changed setback or driveway.
 function stillMeasured(row,offer){
  try{
   const {model,t}=offer.candidate;
   const fit=evaluateFit(row.lot,row.scale,model,offer.reverse,t.pose);
   if(!fit.fits||!fit.inLot||fit.margin<0||JSON.stringify(fit)!==JSON.stringify(t.fit))return false;
   const access=accessFor(row.civil,row.lot,row.scale,model,fit,t.pose);
   return access?.status==='clear'&&JSON.stringify(access)===JSON.stringify(t.access);
  }catch{return false;}
 }
 // Stage every addition against fresh quantities. Never substitute another
 // placement, replace a previous decision, or apply just part of a batch.
 function approveMany(selections){
  if(!Array.isArray(selections)||!selections.length||selections.length>rows.length)return false;
  const pending=new Map();
  let variant,group;
  for(const selection of selections){
   const {ri,index,tightToken}=selection||{},o=lotSource(ri);
   if(!o||pending.has(o.lot)||!Number.isInteger(index)||index<0)return false;
   const previous=offers(ri)[index];
   if(!previous||!stillMeasured(rows[ri],previous))return false;
   recheckOptions(ri);
   const next=batchDecision(project,o,rows[ri],offers(ri),index,lotStatus(o),locks[ri],previous,tightToken);
   if(!next.eligible||!next.decision||variant&&next.variant!==variant)return false;
   if(next.tight){
    if(next.tight.token!==tightToken||group&&next.tight.group!==group)return false;
    group=next.tight.group;
   }
   const field=Object.getOwnPropertyDescriptor(o.lot,'customerLayouts');
   if(field?!field.writable:!Object.isExtensible(o.lot))return false;
   variant=next.variant;
   pending.set(o.lot,next.decision);
  }
  for(const [lot,decision] of pending)lot.customerLayouts=decision;
  return true;
 }
 function setOffer(ri,index){
  check();
  const original=lotSource(ri);
  if(!original||index!=null&&lotStatus(original)!=='available')return false;
  const sheet=original.s,key=JSON.stringify(original.lot.points);
  if(index==null){
   if(!locks[ri])return false;
   delete sheet.communityChoices[key];
   if(!Object.keys(sheet.communityChoices).length)delete sheet.communityChoices;
   locks[ri]=null;
  }else{
   recheckOptions(ri);
   const a=offers(ri)[index];
   if(!a||a.status!=='fit'||!project.communityOfferedPlans?.includes(a.key))return false;
   if(!approvals(ri).indices.includes(index))return false;
   locks[ri]=a.record;
   (sheet.communityChoices??={})[key]=a.record;
  }
  return true;
 }
 const labels={clearance:'Best clearance',largest:'Largest house',street:'Street variety',mix:'Builder mix'};
 let neighbors;
 function picks({porch=false,strategy='clearance'}={}){
  check();
  if(!Object.hasOwn(labels,strategy)||strategy==='mix'&&!hasMix)strategy='clearance';
  if(strategy==='mix'||strategy==='street')neighbors??=streetNeighbors(rows);
  rows.forEach((_,ri)=>recheckOptions(ri));
  // A recommendation is a planning default. It cannot replace a buyer's
  // selection or write a new custom pose. Validate it again on every refresh.
  const preferred=proposed.map((rec,i)=>rec&&offers(i).find(a=>a.mine&&a.status==='fit')?.record);
  const active=locks.map((c,i)=>c||preferred[i]||custom.get(i));
  const winners=count?planScenario(entries,offered,rows.length,!!porch,strategy,shares,neighbors,active).winners:[];
  return rows.map((row,ri)=>{
   const w=winners[ri]||{},saved=!locks[ri]&&!preferred[ri]&&custom.has(ri),model=w.v?.model||null,t=w.t||null;
   const garage=model?.parts.find(p=>p.kind==='garage');
   const originLabel=saved?'Saved fit':locks[ri]?'Customer choice':preferred[ri]?'My estimate':labels[strategy];
   const usable=!!(w.usable&&garage&&!w.stale&&t?.fit?.fits&&!t.access?.blocked);
   const reason=!count?(explicit?'Choose offered plans in Community fit.':'Add a foundation in Custom lot fits.'):
    w.stale?'This customer choice no longer clears the checks. Review the available options.':w.g?.rule||w.g?.issue||
    (model&&!garage?'Use a foundation with a garage.':t?.reason||(!usable?'Check this lot in Community fit.':''));
   function resizeDrive(width){
    if(!usable||!Number.isFinite(width)||width<=0)return null;
    return accessFor(row.civil,row.lot,row.scale,{...model,doorWidth:Math.min(width,garage.w)},t.fit,t.pose);
   }
   return {...row,model,t,reverse:!!w.i,kept:!!locks[ri]&&!!w.kept,saved,originLabel,entryKey:w.e?.key||'',
    foundation:w.e?typeFor(project,w.e):'',
    state:w.state||'review',reason,usable,resizeDrive,omitPorch:w.v?.omit,hasPorch:!!model?.parts.some(p=>p.kind==='porch')};
  });
 }
 const rosterNames=entries.map(e=>({id:e.key,name:e.model.name}));
 return {roster:rosterNames,rows,picks,count,source,hasMix,hasPorch,offers,approvals,setApproval,setOffer,setRecommendation,proposed:ri=>proposed[ri],held:ri=>locks[ri],explicit,
  lotSource,statusFor,setLotStatus,batchEligibility,variantKey,approveMany,irrigationOptions};
}

return {communityFit,quantityFits};
})();

// takeoff-custom-fits.mjs
const bulbPlacements = __acf56_2.bulbPlacements;
const yardPreference = __acf56_2.yardPreference;
const accountPicker = __acf56_16.accountPicker;
const civilFor = __acf56_18.civilFor;
const slabLot = __acf56_11.slabLot;
const foundationFor = __acf56_11.foundationFor;
const accessFor = __acf56_11.accessFor;
const accessNote = __acf56_11.accessNote;
const inletNote = __acf56_11.inletNote;
const waterNote = __acf56_11.waterNote;
const ruleStatus = __acf56_11.ruleStatus;
const preferAccess = __acf56_11.preferAccess;
const openGradeView = __acf56_19.openGradeView;
const relief = __acf56_15.relief;
const communityFit = __acf56_36.communityFit;







// Custom fits own their models and placements. Lot geometry and yard assignments
// are read from the selected sheet, never written into the automatic workspace.
import {ready,contours,inside,frontDirection} from './takeoff-setbacks.mjs?v=lotgauge13';
import {simplePolygon} from './takeoff-model.mjs';
import {evaluateFit,searchFit,streetBearing} from './takeoff-custom-geometry.mjs?v=r65';
import {drawLot,makeLotPDF} from './takeoff-custom-sheet.mjs?v=r65';
import {openFoundation,withoutPorch as basePlan} from './takeoff-custom-foundation.mjs?v=r65';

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
// Preserve the registered labels and corner easement. Only saved user fits
// override the live search, including for previously reviewed models.
async function reference(lot,scale){
 if(lot.points.length!==14||Math.abs(scale-100/72)>1e-6||lot.roles.join(',')!=='front,front,a,rear,street,street,street,street,street,street,front,front,front,front')return null;
 const digits=lot.points.map(p=>p.map(q=>Math.round(q*100)).join(',')).join(';');
 if(await fingerprint(digits)!=='f9c5993797dcf01f4f38154a1e2994f660325a22cdbcf598edf20820526e06b7')return null;
 return {labels:{front:'Hackberry Drive',street:'Normandy Drive',a:'Lot 2'},
  sight:[[2219.383,164.3215],...lot.points.slice(5,11),[2253.943,222.581]]};
}
// The earthwork grid uses C-9 sheet points. Never attach grades by project
// name or lot number alone. Both the source PDF and parcel must line up.
let gradeSurface;
async function gradeForProject(project,sheet){
 if(Math.abs(sheet.scale-100/72)>.00001||sheet.page!==3)return null;
 try{
   const [{atlasBasis},{gradeMatch,verifyGrid},{checkLand}]=await Promise.all([
     import('./takeoff-atlas-source.mjs?v=r70'),import('./takeoff-grade-model.mjs?v=r42'),
     import('./takeoff-lot-balance.mjs?v=r42')]);
   const basis=await atlasBasis(project);
   if(!gradeMatch(basis)||basis.sources.get(3)!==sheet)return null;
   gradeSurface??=fetch(new URL('./takeoff-berkley-grades.json?v=r42',import.meta.url))
     .then(response=>{if(!response.ok)throw Error('Grades unavailable');return response.json();})
     .then(verifyGrid).then(checkLand).then(g=>{
       const cells=new Float64Array(g.w*g.h).fill(NaN);
       const existing=new Float64Array(g.w*g.h).fill(NaN);
       for(const [x,y,start,finish,area,,,quality] of g.cells){
         if(quality===0&&area===2500){
           existing[y*g.w+x]=start/100;
           cells[y*g.w+x]=finish/100;
         }
       }
       return {g,cells,existing};
     }).catch(e=>{gradeSurface=null;throw e;});
   const {g,cells,existing}=await gradeSurface;
   if(g.plan!==basis.gradeHash)return null;
   return {g,cells,existing,matrix:basis.data.transforms[9]};
 }catch{return null;}
}
function lotSampler(source,lot){
 const id=/^(?:lot\s*#?\s*)?(\d+)$/i.exec(lot.name.trim())?.[1];
 if(!source||!id)return null;
 const {g,cells,matrix}=source,shape=g.lotShapes[+id];
 if(!shape||!matrix)return null;
 const [[a,b,c],[d,e,f]]=matrix,det=a*e-b*d;
 const gridPoint=([u,v])=>[
  ((e*(u-c)-b*(v-f))/det-g.origin[0])/(g.step*72/50),
  ((a*(v-f)-d*(u-c))/det-g.origin[1])/(g.step*72/50)];
 const polygon=lot.points.map(gridPoint);
 const area=Math.abs(polygon.reduce((sum,[x,y],i)=>{
   const [u,v]=polygon[(i+1)%polygon.length];
   return sum+x*v-y*u;
 },0))*.5*g.step**2;
 if(!(Math.abs(area/shape.a-1)<.035&&inside(shape.center,polygon)))return null;
 if(polygon.some(p=>edgeGap(p,shape.p)>2/g.step))return null;
 function sample(point){
   const at=gridPoint(point);
   if(!inside(at,shape.p))return NaN;
   // Bilinear interpolation of finish grades at cell centers. Reject any
   // edge, sparse or missing cell rather than inferring a high side.
   const u=at[0]-.5,v=at[1]-.5,x=Math.floor(u),y=Math.floor(v);
   if(x<0||x+1>=g.w||y<0||y+1>=g.h)return NaN;
   const i=y*g.w+x,tx=u-x,ty=v-y;
   return (cells[i]*(1-tx)+cells[i+1]*tx)*(1-ty)+(cells[i+g.w]*(1-tx)+cells[i+g.w+1]*tx)*ty;
 }
 // Interpolation nodes are at cell centers, half a cell from the C-9
 // grid origin. Share the registered surfaces across all lots and options.
 if(source.existing)sample.grid={
   w:g.w,h:g.h,scale:100/72,berkley59:+id===59,existing:source.existing,proposed:cells,
   point(p){const [x,y]=gridPoint(p);return [x-.5,y-.5];},
   sheet(x,y){
     const u=g.origin[0]+(x+.5)*g.step*72/50,v=g.origin[1]+(y+.5)*g.step*72/50;
     return [a*u+b*v+c,d*u+e*v+f];
   },
   contains(x,y){return inside([x+.5,y+.5],shape.p);}
 };
 return sample;
}
function edgeGap(p,points,roles){
 let best=Infinity;
 for(let i=0;i<points.length;i++){
   if(roles&&roles[i]!=='street')continue;
   const a=points[i],b=points[(i+1)%points.length],u=b[0]-a[0],v=b[1]-a[1];
   const x=p[0]-a[0],y=p[1]-a[1],t=Math.min(1,Math.max(0,(x*u+y*v)/(u*u+v*v||1)));
   best=Math.min(best,Math.hypot(x-t*u,y-t*v));
 }
 return best;
}
// Project a front-facing garage opening to the first property edge it meets.
// If a drive would exit through a side or another frontage, do not assign it
// a street grade. This is a siting preference, not a driveway design.
function driveway(lot,scale,model,result,pose,sample,showWidth=false){
 const j=model.parts.findIndex(p=>p.kind==='garage');
 if(j<0||!result.fits)return null;
 const [a,b]=result.rings[j],rad=pose.angle*Math.PI/180;
 const tx=Math.cos(rad),ty=Math.sin(rad),dx=-ty,dy=tx;
 const front=new Set(frontDirection(lot).indices),points=lot.points;
 const trace=[],offset=showWidth&&model.doorWidth?model.doorWidth/2:Math.min(5,(model.doorWidth||model.parts[j].w)*.32);
 let gap=Infinity,sum=0;
 for(const off of [-offset,0,offset]){
   const x=(a[0]+b[0])/2+off*tx/scale,y=(a[1]+b[1])/2+off*ty/scale;
   let distance=Infinity,edge=-1;
   for(let i=0;i<points.length;i++){
     const [l,t]=points[i],[r,z]=points[(i+1)%points.length],u=r-l,v=z-t;
     const k=dx*v-dy*u;
     if(Math.abs(k)<1e-10)continue;
     const s=((l-x)*v-(t-y)*u)/k,w=((l-x)*dy-(t-y)*dx)/k;
     if(w<0||w>1||s<0||s>=distance)continue;
     distance=s;edge=i;
   }
   if(!front.has(edge)||distance*scale<=5)return null;
   const p=[x+distance*dx,y+distance*dy];
   if(showWidth&&off)trace.push({start:[x,y],end:p,edge});
   gap=Math.min(gap,edgeGap(p,points,lot.roles)*scale);
   if(sample)for(const depth of [2,5])sum+=sample([p[0]-dx*depth/scale,p[1]-dy*depth/scale]);
 }
 const resultInfo={gap,grade:sample?sum/6:NaN};
 if(showWidth&&trace.length===2){
   // Follow the actual segmented frontage between both door projections.
   const [left,right]=trace,ordered=Array.from(front);
   const i=ordered.indexOf(left.edge),j=ordered.indexOf(right.edge),n=points.length;
   const between=ordered.slice(Math.min(i,j)+1,Math.max(i,j)+1).map(k=>points[k]);
   if(i>j)between.reverse();
   const ends=[points[ordered[0]],points[(ordered.at(-1)+1)%n]];
   resultInfo.endGap=scale*Math.min(...trace.flatMap(t=>ends.map(p=>Math.hypot(p[0]-t.end[0],p[1]-t.end[1]))));
   resultInfo.drive=[left.start,left.end,...between,right.end,right.start];
 }
 return resultInfo;
}
function chooseOrientation(lot,scale,model,results,poses,sample){
 const option=(index,reason,detail='')=>({index,reason,detail});
 const rank=results.map(r=>!r.fits?0:warnings(r)==='tight'?1:2);
 if(rank[0]!==rank[1])return option(+(rank[1]>rank[0]),!Math.min(...rank)?'Only orientation that fits':'More setback clearance');
 if(!rank[0])return option(+(results[1].margin>results[0].margin),'');
 const hasGarage=model.parts.some(p=>p.kind==='garage');
 const drives=results.map((r,i)=>driveway(lot,scale,model,r,poses[i],sample));
 if(hasGarage&&!!drives[0]!==!!drives[1])return option(+!!drives[1],'Garage faces the frontage');
 const grades=drives.map(d=>d?.grade),both=grades.every(Number.isFinite);
 const delta=grades[1]-grades[0];
 const gradeThreshold=.10;
 const readable=both?'Proposed grades near the front lot line · Per plan '+ft(grades[0])+' · Reverse '+ft(grades[1])+'. Estimated from the 5 ft grid.'+
   (Math.abs(delta)<gradeThreshold?' Differences under '+ft(gradeThreshold)+' count as a tie.':''):'No comparable driveway grades for these positions.';
 // Avoid picking a side from tiny differences in an interpolated surface.
 const yard=yardPreference(lot,scale,model,poses,sample);
 if(yard)return yard;
 if(both&&Math.abs(delta)>=gradeThreshold)return option(+(delta>0),'Higher driveway side',readable);
 const corner=drives[1]?.gap-drives[0]?.gap;
 if(Number.isFinite(corner)&&Math.abs(corner)>1)return option(+(corner>0),'Driveway farther from the corner',readable);
 const target=streetBearing(lot,scale);
 const deviations=poses.map(p=>Math.abs((p.angle-target+540)%360-180));
 if(Math.abs(deviations[0]-deviations[1])>.5)return option(+(deviations[1]<deviations[0]),'Closer street alignment',hasGarage?readable:'');
 const rear=results.map(r=>r.rows.find(t=>t.role==='rear')?.clearance);
 if(Math.abs(rear[0]-rear[1])>.1)return option(+(rear[1]>rear[0]),'More rear clearance',hasGarage?readable:'');
 return option(0,'');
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
// Signed shortest clockwise turn, even after passing the angle wrap.
const arc=degrees=>degrees-360*Math.floor((degrees+180)/360);
function pivot(p,m,deg,scale){
 const [w,d]=bounds(m);
 const center=a=>[(w*Math.cos(a)+d*Math.sin(a))/(2*scale),(w*Math.sin(a)-d*Math.cos(a))/(2*scale)];
 const v=center(p.angle*Math.PI/180),u=center((p.angle+deg)*Math.PI/180);
 return {angle:p.angle+deg,origin:p.origin.map((x,i)=>x+v[i]-u[i])};
}
function fitKey(q,lot,id,model){
 return fingerprint(JSON.stringify([q.sheetIndex,q.s.source,q.s.page,lot.name,lot.points,lot.roles,lot.rules,
  lot.apex,lot.through,q.s.scale,id,shapeKey(model)]));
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
 <div class="cf-commands"><button data-cf="account" aria-haspopup="dialog" hidden>My plan library</button><button data-cf="add">${icon('add')}New foundation</button><button data-cf="book">${icon('save')}Saved fits<span data-cf="count"></span></button>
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
   <button data-cf="grades" hidden>Contours</button>
   <button data-cf="wide">${icon('expand')}<span>Expand</span></button></div>
   <div class="cf-stage"><canvas data-cf="map" aria-label="Custom lot plan. Drag the house to move it, twist two fingers on the house to rotate it, or pinch to zoom."></canvas>
    <button data-cf="refit" hidden>Fit lot</button></div>
   <div class="cf-key"><span>Property line</span><span>Buildable limit</span><span data-cf="sight">Sight easement</span><span data-cf="measure"></span></div>
   <div data-cf="motion">
    <label>Move by<select data-cf="step"><option value="0.0833333333333">1 in</option><option value="0.25" selected>¼ ft</option><option value="0.5">½ ft</option><option value="1">1 ft</option></select></label>
    <div class="cf-pad">${['←','↑','↓','→'].map((l,i)=>'<button aria-label="Nudge '+['left','up','down','right'][i]+'" data-cf="move'+i+'">'+l+'</button>').join('')}</div>
    <div class="cf-spin"><button data-cf="ccw" aria-label="Rotate left one degree">−1°</button>
     <button data-cf="align" title="Turn the house parallel to the street, keeping its center in place"><b data-cf="angle"></b><small>Align</small></button>
     <button data-cf="cw" aria-label="Rotate right one degree">+1°</button></div>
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
    <details class="cf-recommend" data-cf="advice" hidden><summary></summary><p></p></details>
    <table><thead><tr><th>Lot line</th><th>Distance</th><th>Setback</th><th>Clearance</th></tr></thead><tbody data-cf="rows"></tbody></table>
    <p data-cf="access" hidden></p>
    <p data-cf="water" hidden></p>
    <p data-cf="warning"></p>
    <div class="cf-actions"><button data-cf="reset">Reset</button><button class="cf-primary" data-cf="keep">${icon('save')}Save fit</button></div>
    <p data-cf="note" role="status"></p>
   </div>
   <details class="cf-options ac-surface"><summary>PDF details</summary><div data-cf="details"></div>
    <p class="cf-fine">Labels apply to both orientations of this house on this lot.</p></details>
   <div class="cf-fine">Drag the house to move it. Twist two fingers on it to rotate. Pinch to zoom or slide two fingers to pan. Align turns the house parallel to the street.</div>
  </div>
 </div>
 <div data-cf="store"></div></div>`;
}

function placementInputs(host){
 const p=host.project,options=choices(p);
 const civilCache=new WeakMap();
 function civilSheet(sheet){
  const source=p.sources[sheet.source],page=sheet.page,scale=sheet.scale;
  const prior=civilCache.get(sheet);
  if(prior&&prior.source===source&&prior.page===page&&prior.scale===scale)return prior.promise;
  const promise=Promise.resolve().then(()=>civilFor(p,sheet,host.sourceDoc,host.pdfLib)).catch(()=>null);
  civilCache.set(sheet,{source,page,scale,promise});
  return promise;
 }

 const saved=p.customFits;
 let trial=null,models=Array.isArray(saved?.models)?saved.models.filter(m=>typeof m?.id==='string'&&liveModel(m.model)):[];
 let placed=Array.isArray(saved?.placements)?saved.placements.filter(v=>v&&poseOk(v.pose)&&typeof v.key==='string'&&typeof v.reverse==='boolean'):[];
 const load=optionsForRun=>__acf56_36.quantityFits({host,options,models,placed,civilSheet},optionsForRun);
 return {p,options,civilSheet,saved,models,placed,load};
}
export function loadOfferedProject(host,request){
 return placementInputs(host).load(request);
}
export function customFits(root,host){
 let {p,options,civilSheet,saved,models,placed,load}=placementInputs(host);
 let comparison=null,library,fromLibrary=false,gradeSeed=null,closeGrades=null,queue=null;
 const compareLot=compareRequests.get(p),approvalLot=approvalRequests.get(p);
 compareRequests.delete(p);approvalRequests.delete(p);
 if(host.lotqty)return openLotQuantities(root,compareLot||approvalLot?{...host,compareLot,approvalLot}:host,
  host.loadPlacements&&p.communityOfferedPlans?.length?host.loadPlacements:load);
 const initial=placed[0];
 let pos=options.findIndex(q=>q.lot===host.selected);
 if(pos<0&&initial)pos=options.findIndex(q=>q.sheetIndex===initial.sheet&&q.lot.name===initial.lot);
 if(pos<0)pos=0;
 let mi=Math.max(0,models.findIndex(m=>m.id===saved?.recentModel)),turn=0,closed=false,serial=0;
 let worker,editor,observer,canvas,tx,view,printing=false,pending=false,editorDirty=false,frame=0,drag=null;
 let camera=null,pinch=null,sampleAtFront=null;
 const fingers=new Map();
 let auto=[],base=[],poses=[],results=[],undo=[],key='',draftLabel=false;
 const $=id=>root.querySelector('[data-cf="'+id+'"]');
 const active=(ticket=serial)=>!closed&&ticket===serial&&host.active();
 function settle(){
  closeGrades?.();closeGrades=null;
  serial++;worker?.terminate();worker=null;
  if(frame)cancelAnimationFrame(frame);frame=0;drag=null;printing=false;
  camera=pinch=null;fingers.clear();canvas?.classList.remove('cf-grabbing');
  view=tx=sampleAtFront=null;
 }
 function clear(){
  document.body.classList.remove('cf-lock');settle();editor?.();editor=null;editorDirty=false;observer?.disconnect();observer=null;
  root.querySelector('dialog')?.close();root.replaceChildren();
 }
 function changed(){
  return !!view&&(draftLabel||!same(poses,base));
 }
 function discard(){
  if(comparison&&!library.hidden&&!comparison.canLeave())return false;
  if(queue&&queue.rows.some(r=>r.file))return !pending&&confirm('Leave PDF review? Added plans stay in this project. Select unfinished PDFs again to review them later.');
  return !pending&&(trial!==null||!(changed()||editorDirty)||confirm('Leave without saving your custom changes?'));
 }
 function saveStatus(warn=false){
  comparison?.saveStatus(warn);
  const sync=root.querySelector('[data-fq=sync]');
  if(sync){
   sync.textContent=host.saved();
   sync.style.color=warn?'#944520':'var(--fd-muted)';
  }
  const out=$('store');if(!out)return;
  if(trial){out.textContent='Preview only · Changes are temporary';return;}
  const message=host.saved();out.textContent=message;
  out.classList.toggle('cf-attention',warn&&!message.startsWith('This session'));
  if(message.startsWith('This session')){
   const b=document.createElement('button');b.textContent='Export backup';b.onclick=host.exportBackup;out.append(b);
  }
 }
 function persist(){
  if(trial)return;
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
 function openAccount(isCustom,onAdded){
  if(trial||!host.account?.current()||isCustom&&!discard())return;
  const ticket=serial;
  accountPicker({target:isCustom?root:library,account:host.account,project:p,models,active:()=>active(ticket),
   valid:liveModel,esc,clean,size,shape:shapeKey,custom:isCustom,
   onPreview(name,items,index){
    if(!active(ticket)||!host.account.current()||!isCustom||trial)return;
    trial={name,models,placed,mi,pos};models=items;placed=[];mi=index;
    desk();
   },
   onUse:({model,local,box})=>{
    if(!active(ticket)||!host.account.current())return;
    if(local.startsWith('plan.')){
     const index=models.findIndex(m=>'plan.'+m.id===local);
     if(index>=0){mi=index;desk();}
     return;
    }
    const id=crypto.randomUUID();
    if(box&&!isCustom){
     const {w:width,d:depth}=model.parts[0];
     (p.communityBoxes??=[]).push({id,name:model.name,width,depth,foundation:model.foundationType});
     host.modified();onAdded('box.'+id,model.name);return;
    }
    if(box)model.boxOnly=true;
    const original=model.name;
    for(let n=2;models.some(m=>m.model.name.toLowerCase()===model.name.toLowerCase());n++){
     const suffix=' ('+n+')';model.name=original.slice(0,96-suffix.length)+suffix;
    }
    models.unshift({id,model,file:null,page:1});mi=0;persist();
    if(isCustom)desk();else onAdded('plan.'+id,model.name);
   }
  });
 }
 function modelFromSelection(i){
  const prev=pos;pos=i;
  if(!discard()){pos=prev;$('lot').value=String(prev);return;}
  test();
 }
 // Each PDF goes through a fresh editor. Only approved plans and attachments
 // enter this project. Files awaiting review are held in this view alone.
 function batchStart(files){
  const rows=files.map(file=>({file,name:file.name||'Foundation.pdf'}));
  const batch={rows,todo:rows.slice(),last:null};
  queue=batch;
  batchNext(batch);
 }
 function batchNext(batch){
  if(!active()||pending||queue!==batch)return;
  if(!batch.todo.length)return batchSummary(batch);
  const next=batch.todo.shift();
  const opening=foundation(false,null,false,{batch,item:next});
  const ticket=serial;
  opening.catch(()=>{
   if(!active(ticket)||queue!==batch)return;
   next.issue='Could not open this PDF';
   batchNext(batch);
  });
 }
 function batchSummary(batch){
  clear();const ticket=serial;
  const {rows,last}=batch,skipped=rows.filter(r=>r.file);
  const count=rows.filter(r=>r.added).length;
  const reviewed=[...new Set(rows.filter(r=>r.planId&&!r.file).map(r=>'plan.'+r.planId))];
  const list=rows.map(r=>'<div style="border-top:1px solid var(--fd-line);padding:14px 18px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">'+
    '<div style="overflow-wrap:anywhere"><b>'+esc(r.modelName||r.name)+'</b>'+
    (r.modelName?'<div style="color:var(--fd-muted);font-size:13px">'+esc(r.name)+'</div>':'')+'</div>'+
    '<b style="font-size:14px;color:'+(r.file?'#8d5218':'#146858')+'">'+esc(r.file?r.issue||'Skipped':r.added?'Added':'Already in project')+'</b></div>').join('');
  root.innerHTML='<section class="acf-foundation" data-fq="summary" style="max-width:890px;margin:18px auto">'+
    '<div class="acf-head"><div><div class="acf-kicker">Community fit · '+esc(p.name)+'</div><h2 tabindex="-1" style="outline:none">'+count+' '+(count===1?'plan':'plans')+' added</h2></div></div>'+
    '<div class="acf-panel"><div style="padding:14px 18px;background:#eff4fa;color:var(--fd-ink)">'+rows.length+' PDFs selected'+
    (skipped.length?' · '+skipped.length+' skipped':'')+'</div>'+list+'</div>'+
    '<p>Offered plans are unchanged. '+(reviewed.length?'Review the selection before you save the list for '+esc(p.name)+'.':'')+'</p>'+
    (skipped.length?'<p>Skipped files are available to retry until you leave this review.</p>':'')+
    '<div class="acf-actions">'+(skipped.length?'<button type="button" data-fq="retry">Review skipped</button>':'')+
    '<button type="button" data-fq="return">Back to Community fit</button>'+
    (reviewed.length?'<button type="button" class="acf-action" data-fq="offers">Review offered plans ('+reviewed.length+')</button>':'')+'</div>'+
    '<p data-fq="sync" role="status"></p></section>';
  if(skipped.length)root.querySelector('[data-fq=retry]').onclick=()=>{
   if(!active(ticket)||pending)return;
   batch.todo=skipped;
   batchNext(batch);
  };
  if(reviewed.length)root.querySelector('[data-fq=offers]').onclick=()=>{
   if(!active(ticket)||pending)return;
   queue=null;back(last?.id,last?.omit);
   comparison.editRoster(reviewed);
  };
  root.querySelector('[data-fq=return]').onclick=()=>{
   if(!active(ticket)||pending)return;
   queue=null;back(last?.id,last?.omit);
  };
  saveStatus();window.scrollTo(0,0);root.querySelector('h2').focus({preventScroll:true});
 }
 function batchHeader({batch,item},ticket){
  const fd=k=>root.querySelector('[data-fd="'+k+'"]');
  const head=root.querySelector('.acf-head'),lead=head.firstElementChild;
  const progress=lead.querySelector('.acf-kicker'),title=lead.querySelector('h2');
  const {rows,todo}=batch;
  const n=rows.indexOf(item)+1;
  progress.dataset.fq='progress';progress.setAttribute('role','status');
  progress.textContent='PDF '+n+' of '+rows.length+' · '+rows.filter(r=>r.added).length+' added'+(item.issue?' · Retry':'');
  lead.style.cssText='flex:1 1 230px;overflow:hidden';
  title.tabIndex=-1;
  title.style.cssText='outline:none;font-size:clamp(19px,2.1vw,27px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
  // A sheet can yield a name even when its outline needs manual review.
  const heading=()=>{
   if(!active(ticket))return;
   const text='Review '+(clean(fd('name').value)||'foundation');
   if(title.textContent!==text)title.textContent=text;
  };
  observer=new MutationObserver(heading);
  observer.observe(fd('reviewName'),{childList:true});
  heading();
  const sync=document.createElement('small');sync.dataset.fq='sync';sync.setAttribute('role','status');lead.append(sync);
  // Keep the chosen PDF paired with its row, including in an error state.
  for(const key of ['upload','remove','sample','choose'])fd(key).style.display='none';
  const stop=fd('cancel');stop.textContent='Stop review';
  const skip=document.createElement('button');skip.type='button';skip.dataset.fq='skip';skip.textContent='Skip PDF';
  skip.onclick=()=>{
   if(!active(ticket)||pending||editorDirty&&!confirm('Skip this PDF and discard its unsaved changes? You can review it again at the end.'))return;
   item.issue='Skipped';batchNext(batch);
  };
  stop.after(skip);
  for(const key of ['save','done'])fd(key).textContent=todo.length?'Save & next':'Save & finish';
  saveStatus();title.focus({preventScroll:true});
 }
 async function foundation(edit=false,seed=null,upload=false,step=null){
  if(trial)return;
  if(!step&&!discard())return;
  const original=seed?{model:seed}:edit?models[mi]:null;
  const priorOption=edit&&!!view?.omitPorch,priorTurn=edit&&view?turn:undefined;
  clear();const ticket=serial;root.textContent='Opening foundation…';window.scrollTo(0,0);
  let source=null,src=null;
  if(original&&Number.isInteger(original.file)){
   try{
    src=p.foundationFiles[original.file];
    source={file:await host.source(src),name:src.name,page:original.page||1};
   }catch{
    if(!active(ticket))return;
    if(!confirm('The saved foundation PDF is unavailable. Open a copy of the dimensions without it?')){if(comparison)return back();desk();return;}
    src=null;
   }
  }
  if(!active(ticket))return;
  root.replaceChildren();
  const onChange=event=>{if(!upload||event?.target?.type!=='file')editorDirty=true;};
  const onSave=async(model,file,choice)=>{
   if(!active(ticket)||pending)return;
   pending=true;
   try{
    if(!liveModel(model))throw Error('Check the foundation dimensions and name.');
    if(step&&file?.file!==step.item.file)throw Error('This PDF could not be attached. Skip it to continue reviewing the other files.');
    const session=()=>{if(step&&host.account&&!host.account.current())throw Error('Reopen the signed-in project before adding this plan.');};
    session();
    const files=[...(p.foundationFiles||[])];
    let index=null;
    if(file?.file){
     if(src&&source?.file===file.file)index=original.file;
     else{
      const next=await host.attach(file.file,file.name||'Foundation.pdf');
      if(!active(ticket))return;
      session();
      index=files.findIndex(f=>f.data===next.data);
      if(index===-1)index=files.push(next)-1;
     }
    }
    const matchName=(a,b)=>step?clean(a).toLowerCase()===clean(b).toLowerCase():a===b;
    // A previous correction may already have been saved with a numbered suffix.
    const knownName=name=>{
     if(matchName(name,model.name))return true;
     const suffix=step&&name.match(/ \((\d+)\)$/);
     return suffix&&Number(suffix[1])>=2&&matchName(name.slice(0,suffix.index),model.name.slice(0,54));
    };
    const duplicate=models.findIndex(m=>knownName(m.model.name)&&shapeKey(m.model)===shapeKey(model)&&m.model.doorWidth===model.doorWidth&&m.file===index&&m.page===(file?.page||1)&&
      (!step||foundationFor(p,'plan.'+m.id,m.model)===foundationFor({},'',model)));
    if(duplicate>=0)mi=duplicate;
    else{
     const copy=clone(model);
     for(let n=2;models.some(m=>matchName(m.model.name,copy.name));n++)copy.name=model.name.slice(0,54)+' ('+n+')';
     models.unshift({id:crypto.randomUUID(),model:copy,file:index,page:file?.page||1});mi=0;
     if(files.length)p.foundationFiles=files;
     persist();
    }
    pending=false;
    if(step){
     step.item.file=null;step.item.planId=models[mi].id;step.item.modelName=models[mi].model.name;step.item.added=duplicate<0;
     step.batch.last={id:models[mi].id,omit:choice?.omitPorch};
     return batchNext(step.batch);
    }
    if(comparison)back(models[mi].id,choice?.omitPorch);else desk(null,choice?.omitPorch,priorTurn);
   }finally{pending=false;}
  };
  const onCancel=()=>{
   if(!active(ticket)||pending)return;
   if(step){
    if(editorDirty&&!confirm('Stop reviewing and discard the current edits? Added plans stay in this project.'))return;
    for(const row of [step.item,...step.batch.todo])row.issue='Set aside';
    step.batch.todo=[];return batchSummary(step.batch);
   }
   if(comparison)return back();if(models.length)desk();else{editorDirty=false;host.navigate('home');}
  };
  const onBatch=comparison&&upload?files=>{
   if(!active(ticket)||pending||!files?.length)return;
   if(editorDirty&&!confirm('Start a PDF review and discard the current unsaved edits?'))return;
   batchStart(Array.from(files));
  }:undefined;
  const newSource=step?{file:step.item.file,name:step.item.name,page:1}:null;
  const destroy=openFoundation(root,{model:original?clone(original.model):null,source,onSave,omitPorch:priorOption,onCancel,newSource,onBatch});
  root.addEventListener('input',onChange);
  root.addEventListener('click',trackEdit);
  function trackEdit(e){if(e.target.closest('button[data-fd^="sample"],button[data-fd="apply"]'))onChange();}
  editor=()=>{root.removeEventListener('input',onChange);root.removeEventListener('click',trackEdit);destroy?.();};
  if(step)batchHeader(step,ticket);
  else if(comparison){
   for(const k of ['save','done'])root.querySelector('[data-fd="'+k+'"]').textContent='Check all lots';
   if(upload)root.querySelector('input[data-fd=file]')?.click();
  }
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
 function desk(preferred=null,omitOverride,retainTurn){
  clear();root.innerHTML=markup(p);
  $('home').onclick=()=>host.navigate('home');
  $('account').hidden=!!trial||!host.account||!!comparison;
  $('account').onclick=()=>openAccount(true);
  if(comparison){
   $('home').textContent='‹  Community fit';
   $('home').onclick=()=>{if(discard())back();};
  }
  $('add').onclick=()=>foundation();$('edit').onclick=()=>foundation(true);$('pdf').onclick=pdf;$('keep').onclick=keep;
  $('book').onclick=openBook;$('book').disabled=!placed.length;$('count').textContent=placed.length||'';
  if(trial){
   const heading=root.querySelector('.cf-heading');
   const tools=root.querySelector('.cf-commands');
   tools.hidden=true;$('edit').hidden=true;$('keep').hidden=true;root.querySelector('.cf-options').hidden=true;
   const banner=document.createElement('div');
   banner.setAttribute('data-builder-preview','');
   banner.innerHTML='<div><b>'+esc(trial.name)+'</b><small>Private preview · No changes saved to this project</small></div><button data-exit-preview>End preview</button>';
   heading.append(banner);
   banner.querySelector('button').onclick=()=>{
    ({models,placed,mi,pos}=trial);trial=null;desk();
   };
  }
  $('model').replaceChildren(...models.map((m,i)=>new Option(m.model.name+' · '+size(m.model),String(i))));
  $('model').value=String(mi);$('model').onchange=e=>{if(!discard()){e.target.value=String(mi);return;}mi=Number(e.target.value);test();};
  $('lot').replaceChildren(...options.map((q,i)=>new Option(q.lot.name+' · '+q.code,String(i))));
  $('lot').onchange=e=>modelFromSelection(Number(e.target.value));
  $('prev').onclick=()=>modelFromSelection(pos-1);$('next').onclick=()=>modelFromSelection(pos+1);
  $('grades').onclick=()=>{
   if(!view||!sampleAtFront?.grid||pinch||drag)return;
   const entry=models[mi],ticket=serial;
   closeGrades=openGradeView({...view,project:p,poses:clone(poses),turn,sample:sampleAtFront,driveway,
    type:view.type,
    apply:(k,placement)=>{
     if(!active(ticket)||!view)return;
     turn=k;
     if(!same(poses[k],placement)){history();poses[k]=clone(placement);}
     camera=null;recalc();
    }
   });
  };
  $('wide').onclick=()=>{
   const wide=$('fit').classList.toggle('cf-wide');
   $('wide').querySelector('span').textContent=wide?'Done':'Expand';
   document.body.classList.toggle('cf-lock',wide);
   requestAnimationFrame(draw);
  };
  $('undo').onclick=()=>{const last=undo[turn]?.pop();if(last){poses[turn]=last;recalc();}};
  $('reset').onclick=()=>{history();poses[turn]=clone(auto[turn]);recalc();};
  $('ccw').onclick=()=>rotate(-1);$('cw').onclick=()=>rotate(1);
  $('align').onclick=()=>{if(view)rotate(arc(streetBearing(view.lot,view.scale)-poses[turn].angle));};
  [[-1,0],[0,-1],[0,1],[1,0]].forEach(([x,y],i)=>$('move'+i).onclick=()=>move(x,y));
  for(const i of [0,1])$('option'+i).onclick=()=>{turn=i;message('');recalc();};
  $('porch').onchange=e=>{
   const included=e.target.checked;
   if(!view||!discard()){e.target.checked=!included;return;}
   test(null,!included,turn);
  };
  canvas=$('map');attachGestures();
  observer=new ResizeObserver(()=>{if(view)draw();});observer.observe(canvas);
  saveStatus();test(preferred,omitOverride,retainTurn,fromLibrary);fromLibrary=false;window.scrollTo(0,0);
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
   worker=new Worker(new URL('./takeoff-custom-worker.mjs?v=r65',import.meta.url),{type:'module'});
   worker.onmessage=e=>{if(!active(ticket))return;worker?.terminate();worker=null;
    if(e.data.error)fail(Error(e.data.error));else done(e.data);
   };
   worker.onerror=e=>{e.preventDefault();if(active(ticket))local();};
   worker.postMessage({lot,scale,model});
  }catch{local();}
 }
 async function test(preferred,omitOverride,retainTurn,screenOnly=false){
  settle();const ticket=serial,q=options[pos],entry=models[mi],suggested=gradeSeed;gradeSeed=null;
  $('fit').hidden=true;$('pdf').disabled=true;$('lot').disabled=!q;
  $('lot').value=String(pos);$('prev').disabled=pos<=0;$('next').disabled=pos>=options.length-1;
  $('model').value=String(mi);$('edit').disabled=!entry;$('model').disabled=!entry;
  if(!q)return empty('Add or trace lots on a scaled plan to start testing.','Open Lot fit',()=>host.navigate('lot'));
  if(!trial)host.selectParcel?.(q);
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
   const layer=await civilSheet(q.s);
   if(!active(ticket))return;
   const raw=resolveRoadFront(row.lot,q.lot,layer,scale);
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
   const [sig,ref,grade,civil]=await Promise.all([fitKey(q,lot,entry.id,model),reference(lot,scale),gradeForProject(p,q.s),civilSheet(q.s)]);
   if(!active(ticket))return;
   const finish=({poses:found,lines})=>{
    if(!active(ticket))return;
    try{
     try{sampleAtFront=lotSampler(grade,lot);}catch{ /* Unknown registration leaves the geometric comparison available. */ }
     key=sig;auto=bulbPlacements(lot,scale,model,found,civil,sampleAtFront);
     const records=placed.filter(r=>r.key===key&&r.model===entry.id);
     const savedFit=preferred&&records.includes(preferred)?preferred:records[0];
     poses=auto.map((a,i)=>clone(screenOnly?a:records.find(v=>v.reverse===!!i)?.pose||a));
     base=clone(poses);undo=[[],[]];draftLabel=false;
     const defaults=ref&&/^berke?ley( estates)?$/i.test(p.name.trim())?'Berkeley Estates · Section Three':p.name||'Community';
     const defaultLabels={...ref?.labels};
     for(const r of ['front','rear','a','b','street','other','apex']){
      if(typeof savedFit?.labels?.[r]==='string')defaultLabels[r]=clean(savedFit.labels[r]);
     }
     view={lot,scale,model,civil,noSlab:slabLot(q.s,q.lot),type:foundationFor(p,'plan.'+entry.id,entry.model),
      omitPorch,projectName:clean(savedFit?.projectName)||defaults,labels:defaultLabels,sight:ref?.sight,contours:lines};
     results=poses.map((a,i)=>evaluateFit(lot,scale,model,!!i,a));
     const pick=recommend(results,poses);
     view.suggestion=pick;
     $('advice').open=false;
     turn=retainTurn!==undefined?retainTurn:savedFit?+savedFit.reverse:pick.index;
     $('loading').hidden=true;$('fit').hidden=false;$('sheet').textContent=q.code+' · '+model.name+(porch?(omitPorch?' · No covered porch':' · With covered porch'):'');
     $('measure').textContent=size(model);$('sight').hidden=!ref?.sight;
     for(const i of [0,1]){
      const btn=$('option'+i);btn.firstElementChild.innerHTML=outline(model,!!i);
      btn.querySelector('b + span').textContent=bearing(model,!!i);
     }
     if(suggested&&poseOk(suggested)&&!same(poses[turn],suggested)){
      history();poses[turn]=clone(suggested);
     }
     details();recalc();
     if(screenOnly&&!suggested&&records.length)message('Showing the community search. Your saved placements are available in Saved fits.');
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
 function approach(i,checked=results,positions=poses){
  return accessFor(view.civil,view.lot,view.scale,view.model,checked[i],positions[i],true);
 }
 function recommend(checked,positions){
  const basePick=chooseOrientation(view.lot,view.scale,view.model,checked,positions,sampleAtFront);
  // A driveway can be previewed during a setback violation. That preview
  // must never turn the invalid placement into a recommendation.
  return preferAccess(basePick,checked.map((r,i)=>r.fits?approach(i,checked,positions):null));
 }
 const denied=()=>!!ruleStatus(view.noSlab,view.type)||!!approach(turn)?.blocked;
 const data=()=>({...view,access:approach(turn),result:results[turn],pose:poses[turn],reverse:!!turn});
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
  const grades=$('grades');
  grades.hidden=!sampleAtFront?.grid;
  if(!grades.hidden){
   const z=relief(r,scale,sampleAtFront);
   grades.textContent='Contours'+(z?' · '+ft(z.proposed):'');
   grades.title='Proposed range and corner elevations';
  }
  const offset=arc(poses[turn].angle-streetBearing(lot,scale)),aligned=Math.abs(offset)<.00001;
  const angle=aligned?'0°':(offset<0?'−':'+')+Math.abs(offset).toFixed(1)+'°';
  $('angle').textContent=angle;
  const align=$('align');
  align.disabled=aligned;
  align.querySelector('small').textContent=aligned?'Aligned':'Align';
  align.setAttribute('aria-label',aligned?'House aligned with street':'Align house with street. Current angle '+angle);
  const checks=results.map((_,i)=>approach(i)),activeDrive=checks[turn],rule=ruleStatus(view.noSlab,view.type);
  const limited=!!rule||!!activeDrive?.blocked,uncertain=r.fits&&activeDrive?.status==='unknown';
  for(const i of [0,1]){
   const card=$('option'+i);card.setAttribute('aria-pressed',String(i===turn));
   const a=checks[i];
   card.querySelector('small').textContent=rule?(view.type==='Slab'?'No slab':'Set type'):a?.blocked?'Inlet #'+a.hits.join(', #'):a?.status==='unknown'&&results[i].fits?'Check access':results[i].fits?(warnings(results[i])==='tight'?'Tight fit':'Fits'):'Conflict';
   card.dataset.state=rule||a?.blocked?'conflict':a?.status==='unknown'&&results[i].fits?'tight':warnings(results[i]);
  }
  const advice=$('advice'),pick=view.suggestion;
  advice.hidden=!!rule||!pick?.reason||checks[pick.index]?.blocked||checks[pick.index]?.status==='unknown'||!same(poses,base);
  if(!advice.hidden){
    const summary=advice.querySelector('summary');
    const label=(pick.index===turn?'':'Suggested ')+(pick.index?'Reverse':'Per plan')+' · '+pick.reason;
    if(summary.textContent!==label)summary.textContent=label;
    const note=advice.querySelector('p');
    const alignment=Math.abs(arc(poses[pick.index].angle-streetBearing(lot,scale)))<.1;
    const why=alignment?'Aligned with '+(view.labels.front||'the front lot line')+'. ':'';
    const detail=(why+pick.detail).trim()||'Suggested starting position based on the two placements shown.';
    if(note.textContent!==detail)note.textContent=detail;
  }
  $('title').textContent=lot.name+' · '+(turn?'Reverse':'Per plan');
  const v=$('verdict');v.dataset.state=warnings(r);v.firstElementChild.textContent=status(r);
  const worst=r.rows.reduce((a,b)=>a.clearance<b.clearance?a:b);
  v.lastElementChild.textContent=r.inLot?worst.label+' · '+ft(Math.abs(worst.clearance))+(r.fits?' clear':' over the line'):'Move the entire footprint inside the lot.';
  if(limited||uncertain){
   v.dataset.state=limited?'conflict':'tight';
   v.firstElementChild.textContent=rule||inletNote(activeDrive)||'Check driveway';
   v.lastElementChild.textContent=rule?'Compare a crawl or basement foundation.':activeDrive.blocked?'Driveway access is blocked.':accessNote(activeDrive);
  }
  $('rows').innerHTML=r.rows.map(y=>'<tr class="'+(y.clearance< -1e-6?'cf-red':'')+'"><th scope="row">'+esc(y.label)+(y.kind==='porch'?' · porch':'')+'</th><td>'+ft(y.distance)+'</td><td>'+ft(y.setback)+'</td><td>'+(r.inLot?ft(y.clearance):'—')+'</td></tr>').join('');
  const warning=$('warning'),notes=[];
  if(lot.yardEdgesUncertain||lot.roles.includes('street'))notes.push(lot.roles.includes('street')?'Confirm the corner setbacks and sight easement on the plat.':'Check the inferred yard edges against the plat.');
  const marker=$('access');
  marker.hidden=activeDrive?.status!=='clear';
  marker.textContent=marker.hidden?'':accessNote(activeDrive);
  const water=$('water'),info=waterNote(activeDrive);
  water.hidden=!info;water.textContent=info;
  if(rule&&activeDrive?.blocked)notes.push(inletNote(activeDrive));
  if(activeDrive?.status==='clear'&&Number.isFinite(activeDrive.endGap)&&activeDrive.endGap<2)notes.push('Drive edge is '+ft(activeDrive.endGap)+' from the nearest frontage end.');
  if(warnings(r)==='tight')notes.push('Review the tight clearance before sharing.');
  warning.hidden=!notes.length;warning.textContent=notes.join(' ');
  $('undo').disabled=!undo[turn].length;
  $('reset').disabled=same(poses[turn],auto[turn]);
  $('keep').disabled=!r.fits||limited;$('pdf').disabled=!r.fits||limited||printing;
  const saved=placed.find(f=>f.key===key&&f.reverse===!!turn);
  const unchanged=saved&&same(saved.pose,poses[turn])&&!draftLabel;
  $('keep').innerHTML=unchanged?icon('check')+'Saved':icon('save')+(saved?'Update fit':'Save fit');
  $('keep').disabled||=!!unchanged;
  if(trial)message('Adjustments reset when you change plans or lots.');
  else if(!printing)message(!r.fits?'Adjust the placement to save a fit or create a PDF.':!same(poses[turn],base[turn])?'Unsaved adjustment':draftLabel?'Save the fit to keep these labels.':'');
  draw();
 }
 function history(before=poses[turn]){
  const stack=undo[turn];if(stack.length>=40)stack.shift();stack.push(clone(before));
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
  $('refit').onclick=()=>{if(drag||pinch)return;camera=null;fingers.clear();draw();};
  const locate=e=>{
   const b=canvas.getBoundingClientRect();
   return [e.clientX-b.left-b.width/2,e.clientY-b.top-b.height/2];
  };
  function pair(){
   const [[x,y],[u,v]]=fingers.values();
   return {x:(x+u)/2,y:(y+v)/2,angle:Math.atan2(v-y,u-x),len:Math.max(7,Math.hypot(u-x,v-y))};
  }
  // Read the two pointer positions together. A moving iPad finger reports
  // before its partner, which can make a pan briefly look like a twist.
  function updatePair(){
   if(!pinch||!view||pinch.turn!==turn||fingers.size!==2)return;
   const start=pinch.initial,base=pinch.camera,end=pair();
   const radians=end.angle-start.angle;
   const delta=arc(radians*180/Math.PI);
   const twist=Math.abs(delta)*Math.PI/180*start.len;
   const spread=Math.abs(end.len-start.len),travel=Math.hypot(end.x-start.x,end.y-start.y);
   // Lock the intent once. Zooming a plan must never change its saved geometry.
   if(!pinch.mode){
    if(pinch.onHouse&&Math.abs(delta)>=1.8&&twist>=2.5&&twist>spread&&twist>travel*1.25){
     pinch.mode='house';
    }else if(spread>=4||travel>=5)pinch.mode='view';
    else return;
   }
   if(pinch.mode==='house'){
    const original=pinch.pose;
    const toStreet=arc(pinch.street-original.angle-delta);
    const degrees=arc(delta+(Math.abs(toStreet)<.65?toStreet:0));
    poses[turn]=Math.abs(degrees)<.00001?clone(original):pivot(original,view.model,degrees,view.scale);
    recalc();
    return;
   }
   const zoom=Math.max(.72,Math.min(6,base.zoom*end.len/start.len));
   const c=zoom/base.zoom;
   const x=start.x-base.dx,y=start.y-base.dy;
   const limit=(v,span)=>Math.max(-span*zoom/2,Math.min(span*zoom/2,v));
   camera={turn:0,zoom,dx:limit(end.x-c*x,canvas.clientWidth),dy:limit(end.y-c*y,canvas.clientHeight)};
   draw();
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
    if(frame)cancelAnimationFrame(frame);frame=0;
    if(drag?.moved)poses[drag.turn]=undo[drag.turn].pop();
    drag=null;canvas.classList.remove('cf-grabbing');recalc();
    const initial=pair(),rect=canvas.getBoundingClientRect();
    const touches=([x,y])=>{
     const pt=tx.toSheet((x/rect.width+.5)*canvas.width,(y/rect.height+.5)*canvas.height);
     return results[turn].rings.some(r=>inside(pt,r));
    };
    const onHouse=touches([initial.x,initial.y])||Array.from(fingers.values()).every(touches);
    pinch={initial,turn,pose:clone(poses[turn]),street:streetBearing(view.lot,view.scale),
      onHouse,camera:camera||{zoom:1,turn:0,dx:0,dy:0},previous:camera};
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
   if(pinch&&fingers.size===2){
    if(!frame)frame=requestAnimationFrame(()=>{frame=0;updatePair();});
    return;
   }
   if(!drag||drag.id!==e.pointerId||turn!==drag.turn||!view||!tx)return;
   if(!drag.moved){
    if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<3)return;
    history();drag.moved=true;
   }
   const dest=point(e);
   poses[turn].origin=drag.origin.map((q,i)=>q+dest[i]-drag.start[i]);redrawSoon();
  };
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>{
   if(!fingers.has(e.pointerId))return;
   if(pinch){
    if(frame)cancelAnimationFrame(frame);frame=0;
    const cancel=e.type!=='pointerup'||turn!==pinch.turn;
    if(!cancel)updatePair();
    if(pinch.mode==='house'){
     if(cancel)poses[pinch.turn]=pinch.pose;
     else if(!same(poses[turn],pinch.pose))history(pinch.pose);
    }else if(cancel)camera=pinch.previous;
    // Never turn the last finger of a twist into a new one-finger drag.
    pinch=null;fingers.clear();recalc();return;
   }
   fingers.delete(e.pointerId);
   if(!drag||drag.id!==e.pointerId)return;
   if(e.type==='pointercancel'&&drag.moved)poses[drag.turn]=undo[drag.turn].pop();
   drag=null;canvas.classList.remove('cf-grabbing');recalc();
  };
 }
 function review(){
  if(!view||drag||pinch)return false;
  results[turn]=evaluateFit(view.lot,view.scale,view.model,!!turn,poses[turn]);
  if(!results[turn].fits||denied()){recalc();return false;}
  const r=results[turn];
  if(r.margin<.5-1e-6)return confirm('Less than 6 inches remain beyond a setback. Approve this preliminary custom fit?');
  return true;
 }
 function keep(){
  if(trial||!review())return;
  const match=placed.findIndex(f=>f.key===key&&f.reverse===!!turn);
  if(match>=0)placed.splice(match,1);
  // Share address labels for this house and parcel, preserving the other pose.
  for(const [i,v] of placed.entries())if(v.key===key)placed[i]={...v,projectName:view.projectName,labels:{...view.labels}};
  const q=options[pos];
  placed.unshift({key,omitPorch:view.omitPorch,reverse:!!turn,pose:clone(poses[turn]),model:models[mi].id,sheet:q.sheetIndex,index:q.lotIndex,
   lot:q.lot.name,projectName:view.projectName,labels:{...view.labels}});
  base[turn]=clone(poses[turn]);draftLabel=false;
  // A moved garage may read a different part of the grade grid. Don't
  // bring back the old driveway comparison after saving the new pose.
  const checked=base.map((pose,i)=>evaluateFit(view.lot,view.scale,view.model,!!i,pose));
  view.suggestion=recommend(checked,base);
  $('book').disabled=false;$('count').textContent=placed.length;persist();recalc();
  message(changed()?'Saved this option. The other orientation still has unsaved changes.':'Saved to custom fits.');
 }
 async function pdf(){
  if(trial||printing||!review())return;
  const ticket=serial,snapshot=clone(data());
  printing=true;$('pdf').disabled=true;message('Preparing one-page lot plan…');
  try{
   const bytes=await makeLotPDF(snapshot);
   if(!active(ticket))return;
   const name=[snapshot.projectName,snapshot.lot.name,snapshot.model.name,snapshot.omitPorch?'No-porch':snapshot.model.parts.some(p=>p.kind==='porch')?'With-porch':'',snapshot.reverse?'Option-B':'Option-A'].map(safeName).filter(Boolean).join('-');
   host.download(name+'.pdf',new Blob([bytes],{type:'application/pdf'}));message('One-page PDF ready. Check Downloads.');
  }catch(e){if(active(ticket))message(e.message||'Unable to create this PDF.',true);}
  finally{if(active(ticket)){printing=false;$('pdf').disabled=!results[turn].fits||denied();}}
 }
 function escape(e){
  if(e.key==='Escape'&&!document.querySelector('.gf-view[open]')&&$('fit')?.classList.contains('cf-wide'))$('wide').click();
 }
 document.addEventListener('keydown',escape);
 function back(id,omit){
  clear();root.hidden=true;library.hidden=false;comparison.resume(id,omit);
 }
 if(host.community){
  const container=root;
  library=document.createElement('div');root=document.createElement('div');root.hidden=true;
  container.replaceChildren(library,root);
  function enter(){comparison.suspend();library.hidden=true;root.hidden=false;}
  comparison=communityFit(library,{...host,civilFor:civilSheet,options,models,reference,gradeForProject,lotSampler,chooseOrientation,bearing,driveway,
   openAccount:done=>openAccount(false,done),
   addPlan(id,seed){
    if(id!=null)mi=models.findIndex(m=>m.id===id);
    enter();foundation(id!=null,seed,id==null&&!seed);
   },
   adjust(id,rowIndex,omit,reverse,placement=null){
    mi=models.findIndex(m=>m.id===id);pos=rowIndex;
    if(mi<0||!options[pos])return;
    gradeSeed=placement;enter();fromLibrary=true;desk(null,omit,+reverse);
   }});
 }else if(!models.length&&options.length&&!host.account)foundation();else desk();
 return {canLeave:discard,saveStatus,destroy(){closed=true;queue=null;comparison?.destroy();clear();document.body.classList.remove('cf-lock');document.removeEventListener('keydown',escape);}};
}
