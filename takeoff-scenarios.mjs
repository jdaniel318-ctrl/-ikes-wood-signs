// What-if rates never enter the active rate sheet. Reprice a copy with the same
// engine so quantities, allowances, flagged shares and rounding stay consistent.
const slots = {working:'Working',contractor:'Contractor',conservative:'Conservative'};
const scopes = {site:'Earthwork & site',pave:'Asphalt',walk:'Sidewalks & ramps',curb:'Curb & gutter',storm:'Storm',water:'Water',sanitary:'Sanitary',other:'Other work',erosion:'Erosion control',allowance:'Job allowances'};
const esc = v=>String(v??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
const usd = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const cash = c=>c==null?'—':usd.format(c/100);
const signed = c=>c==null?'—':(c<0?'−':c>0?'+':'')+cash(Math.abs(c));
const perLot = (c,lots)=>lots&&c!=null?Math.sign(c)*Math.round(Math.abs(c)/lots):null;
const qty = n=>n==null?'Pending':n.toLocaleString('en-US',{maximumFractionDigits:2});
const valid = n=>Number.isSafeInteger(n)&&n>=0;
const validRate = v=>Number.isFinite(v)&&v>=0&&v<=1e8&&Math.abs(Math.round(v*100)/100-v)<1e-9;
const canTrial = i=>!i.included && !i.partial && i.quantity>0 && !i.referenceMismatch &&
  (!i.requireSpec || i.override?.quoteSpec?.trim().length>=3);
const eligible = m=>m.items.filter(canTrial);
const source = i=>i.override?.source|| (i.override?'Project rate':i.benchmark?'Public reference':'Unpriced');
const label = i=>(scopes[i.scope]||i.scope)+' · '+i.label;
const counts = m=>m.priced+' priced · '+m.unpriced+' unpriced'+(m.pending?' · '+m.pending+' incomplete':'');
const stamp = iso=>new Date(iso).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});

export function trialEstimate(ctx,base,changes,estimateModel){
  if(!changes.size)return base;
  const pricing=ctx.project.estimatePricing||{},rates={...pricing.rates};
  for(const [key,rate] of changes){
    const item=base.items.find(i=>i.key===key);
    if(!item||!canTrial(item)||!validRate(rate))throw Error('Check the trial rate and quantity.');
    rates[key]={rate,unit:item.unit,source:'Scenario rate',quoteSpec:item.override?.quoteSpec,specIdentity:item.specIdentity};
  }
  const trial=estimateModel({...ctx,project:{...ctx.project,estimatePricing:{...pricing,rates}}});
  if(!valid(trial.totalCents) || [...changes].some(([key,rate])=>trial.items.find(i=>i.key===key)?.rate!==rate)){
    throw Error('This trial needs a smaller rate or an updated specification.');
  }
  return trial;
}

export function scenarioSnapshot(m,lots,changes=new Map()){
  const lines=m.items.map(i=>({
    key:i.key,label:label(i),unit:i.unit,quantity:i.quantity??null,spec:i.override?.quoteSpec||i.specIdentity||'',
    partial:!!i.partial,included:!!i.included,rate:i.rate,cents:i.cents,
    places:i.parts.map(p=>[p.street,p.run??null,p.quantity,p.flag||'']),
    source:i.included?'Included elsewhere':source(i),trial:changes.has(i.key)
  }));
  for(const a of m.allowances.rows)if(a.enabled)lines.push({
    key:'allowance:'+a.key,label:a.label,unit:a.unit,quantity:a.quantity,rate:a.rate,cents:a.cents,source:'Allowance'
  });
  lines.sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0);
  return {v:1,lots,lines,totalCents:m.priced?m.totalCents:null,provisionalCents:m.provisionalCents,priced:m.priced,unpriced:m.unpriced,pending:m.pending};
}
function basis(s){
  return JSON.stringify([s.lots,s.lines.map(x=>[x.key,x.label,x.unit,x.quantity,x.spec,x.partial,x.included,x.places])]);
}
export function compareScenario(saved,live){
  if(basis(saved)!==basis(live))return 'Takeoff changed';
  if(saved.lines.some((l,i)=>(l.cents==null)!==(live.lines[i].cents==null)))return 'Different items priced';
  return '';
}
function safeSnapshot(s){
  return s?.v===1&&typeof s.title==='string'&&Number.isFinite(Date.parse(s.savedAt))&&
    [s.lots,s.priced,s.unpriced,s.pending,s.provisionalCents].every(valid)&&
    (s.totalCents===null||valid(s.totalCents))&&Array.isArray(s.lines)&&
    s.lines.every(l=>l&&typeof l.key==='string'&&typeof l.label==='string'&&typeof l.unit==='string'&&
      (l.quantity==null||Number.isFinite(l.quantity))&&(l.rate==null||validRate(l.rate))&&(l.cents==null||valid(l.cents)))&&
    s.lines.reduce((sum,l)=>sum+(l.cents??0),0)===(s.totalCents??0);
}
function readSlots(ctx){
  const saved=ctx.project.estimatePricing?.scenarios;
  return Object.entries(slots).map(([key,title])=>({key,title,snap:safeSnapshot(saved?.[key])?saved[key]:null}));
}
function trialMarkup(m,trial,lots,changes){
  const a=m.priced?m.totalCents:null,b=trial.priced?trial.totalCents:null;
  const delta=a==null||b==null?null:b-a;
  const newPrices=trial.priced-m.priced;
  const metric=(title,cents,change)=>'<div><small>'+title+'</small><strong>'+cash(cents)+'</strong>'+
    (change!=null?'<span class="sc-delta" data-sign="'+Math.sign(change)+'">'+signed(change)+' vs live</span>':'')+'</div>';
  return '<div class="sc-figures">'+metric('Trial subtotal',b,delta)+
    (lots?metric('Per lot · '+lots+(lots===1?' lot':' lots'),perLot(b,lots),perLot(delta,lots)):'')+'</div>'+
    '<p class="sc-note">'+counts(trial)+(trial.priced?' · '+cash(trial.provisionalCents)+' flagged within subtotal':'')+'</p>'+
    (newPrices?'<p class="sc-alert">Includes '+newPrices+' newly priced '+(newPrices===1?'item':'items')+'. Compare coverage before judging the change.</p>':'')+
    (changes.size?'<div class="sc-changes">'+[...changes].map(([key,rate])=>{
      const i=m.items.find(v=>v.key===key);
      return '<button type="button" data-sc-remove="'+esc(key)+'" aria-label="Remove trial for '+esc(label(i))+'">'+
        '<span>'+esc(i.label)+'</span> '+usd.format(rate)+'/'+esc(i.unit)+' <b aria-hidden="true">×</b></button>';
    }).join('')+'</div>':'');
}
function card(slot,live){
  const s=slot.snap;
  const header='<small>'+slot.title+'</small>';
  if(!s)return '<div class="sc-card sc-empty">'+header+'<span>Open slot</span></div>';
  const warning=compareScenario(s,live);
  const diff=s.totalCents==null||live.totalCents==null?null:s.totalCents-live.totalCents;
  return '<div class="sc-card">'+header+'<strong>'+cash(s.totalCents)+'</strong>'+
    (s.lots?'<span>'+cash(perLot(s.totalCents,s.lots))+' / lot · '+s.lots+(s.lots===1?' lot':' lots')+'</span>':'')+
    '<span>'+counts(s)+'</span>'+
    (warning?'<span class="sc-alert">'+warning+'</span>':diff!=null?'<span class="sc-delta" data-sign="'+Math.sign(diff)+'">'+signed(diff)+' vs live</span>':'')+
    (s.title!==slot.title?'<b>'+esc(s.title)+'</b>':'')+'<span>'+stamp(s.savedAt)+'</span></div>';
}
function compareMarkup(list,live){
  const full=list.filter(x=>x.snap);
  if(!full.length)return '';
  const rowKeys=new Map(),index=full.map(({snap})=>{
    const columns=new Map();
    for(const line of snap.lines){
      const key=JSON.stringify([line.key,line.label,line.unit]);
      columns.set(key,line);rowKeys.set(key,line.label);
    }
    return columns;
  });
  const columns=full.map(slot=>'<th scope="col">'+slot.title+'</th>').join('');
  const lines=[...rowKeys].map(([id,name])=>'<tr><th scope="row">'+esc(name)+'</th>'+index.map(col=>{
    const i=col.get(id);
    return i?'<td><b>'+cash(i.cents)+'</b><small>'+esc(qty(i.quantity)+' '+i.unit)+
       (i.rate==null?'':' × '+usd.format(i.rate))+'</small><small>'+esc(i.source)+'</small></td>':'<td>—</td>';
  }).join('')+'</tr>').join('');
  return '<section class="sc-saved"><h4>Saved scenarios</h4><div class="sc-cards">'+list.map(slot=>card(slot,live)).join('')+'</div>'+
    '<details><summary>Compare saved rates and quantities</summary><div class="qa-table-scroll"><table><thead><tr><th>Bid item</th>'+columns+
    '</tr></thead><tbody>'+lines+'</tbody></table></div></details></section>';
}
function renderEditor(m,list){
  const items=eligible(m);
  if(!items.length)return '<p class="qa-note">Enter a complete quantity with a confirmed specification to try a rate.</p>';
  const start=items.find(i=>i.key==='asphalt')||items.find(i=>i.rate!=null)||items[0];
  const options=items.map(i=>'<option value="'+esc(i.key)+'"'+(i===start?' selected':'')+'>'+esc(label(i))+'</option>').join('');
  const initial=list.find(slot=>!slot.snap)||list[0];
  const destinations=list.map(slot=>'<option value="'+slot.key+'"'+(slot===initial?' selected':'')+'>'+slot.title+'</option>').join('');
  return `<form data-sc-form>
    <p class="sc-note">Try one or more rates. Saving a scenario leaves the live estimate unchanged.</p>
    <div class="sc-row"><label>Bid item<select name="item">${options}</select></label>
    <div class="sc-trial"><label for="acornTrialRate" data-sc-unit>Trial rate</label><span class="sc-input">
      <button type="button" data-sc-step="-1" aria-label="Lower trial rate">−</button>
      <input type="number" inputmode="decimal" min="0" max="100000000" step="0.01" name="rate" id="acornTrialRate" placeholder="Enter rate">
      <button type="button" data-sc-step="1" aria-label="Raise trial rate">+</button>
    </span></div></div>
    <p class="sc-note" data-sc-live></p>
    <div data-sc-preview aria-live="polite"></div>
    <div class="sc-save"><label>Save as<select name="slot">${destinations}</select></label>
      <label>Label (optional)<input name="title" type="text" maxlength="50" placeholder="Bid name or basis"></label>
      <button type="submit">Save scenario</button></div>
    <div data-sc-status role="status" class="sc-note"></div>
  </form>`;
}
export function renderScenarios(ctx,m,estimateLotCount){
  const list=readSlots(ctx);
  return '<details class="qa-card sc-panel" data-est-section="scenarios"><summary>Compare scenarios</summary>'+
    (ctx.checkingPlan?'<p class="qa-note">Checking plan sources…</p>':renderEditor(m,list)+compareMarkup(list,scenarioSnapshot(m,estimateLotCount(ctx.project))))+
    '</details>';
}
export function bindScenarios(root,ctx,m,estimateModel,estimateLotCount){
  const form=root.querySelector('[data-sc-form]');
  if(!form)return;
  const item=form.elements.namedItem('item'),rate=form.elements.namedItem('rate');
  const destination=form.elements.namedItem('slot'),title=form.elements.namedItem('title');
  const find=s=>form.querySelector(s);
  const preview=find('[data-sc-preview]'),status=find('[data-sc-status]'),submit=find('[type=submit]');
  const minus=find('[data-sc-step="-1"]'),plus=find('[data-sc-step="1"]');
  const changes=new Map(),lots=estimateLotCount(ctx.project),list=readSlots(ctx);
  const initial=JSON.stringify(scenarioSnapshot(m,lots)),settings=ctx.project.estimatePricing;
  let step,trial,confirmed=false;
  function select(){
    const current=m.items.find(i=>i.key===item.value);
    step=(current.unit==='SF'||current.rate!=null&&current.rate<10) ? 0.5 : current.rate>=1000 ? 50 : current.rate>=100 ? 5 : 1;
    const amount=changes.get(current.key)??current.rate;
    rate.value=amount==null?'':amount.toFixed(2);
    find('[data-sc-unit]').textContent='Trial rate ($/'+current.unit+')';
    find('[data-sc-live]').textContent=qty(current.quantity)+' '+current.unit+' · '+
      (current.rate==null?'Unpriced':usd.format(current.rate)+'/'+current.unit+' live · '+source(current))+
      (current.parts.some(p=>p.flag)?' · Plan flag':'');
    refresh();
  }
  function refresh(){
    trial=null;confirmed=false;status.textContent='';submit.textContent='Save scenario';
    const n=rate.valueAsNumber;
    minus.disabled=!rate.validity.valid||!Number.isFinite(n)||n<=0;
    plus.disabled=!rate.validity.valid||!Number.isFinite(n)||n>=1e8;
    submit.disabled=true;
    if(!rate.validity.valid || rate.value!==''&&!validRate(n)){
      changes.delete(item.value);
      preview.innerHTML='<p class="sc-alert">Enter a rate from $0 to $100,000,000 with up to two decimal places.</p>';
      return;
    }
    const current=m.items.find(i=>i.key===item.value);
    if(rate.value===''||n===current.rate)changes.delete(current.key);
    else changes.set(current.key,n);
    try{
      trial=trialEstimate(ctx,m,changes,estimateModel);
      preview.innerHTML=trialMarkup(m,trial,lots,changes);
      submit.disabled=!trial.priced;
      if(!trial.priced)status.textContent='Enter a trial rate to save your first priced scenario.';
    }catch(err){
      preview.textContent=err.message;
    }
  }
  item.onchange=select;rate.oninput=refresh;
  rate.onblur=()=>{if(!rate.value&&rate.validity.valid)select();};
  for(const btn of [minus,plus])btn.onclick=()=>{
    rate.value=Math.min(1e8,Math.max(0,rate.valueAsNumber+Number(btn.dataset.scStep)*step)).toFixed(2);refresh();
  };
  preview.onclick=e=>{
    const button=e.target.closest('[data-sc-remove]');
    if(!button)return;
    changes.delete(button.dataset.scRemove);select();
  };
  title.oninput=destination.onchange=refresh;
  form.onsubmit=e=>{
    e.preventDefault();
    if(!trial?.priced||!form.reportValidity()||ctx.checkingPlan||ctx.isCurrent?.()===false)return;
    if(ctx.project.estimatePricing!==settings||JSON.stringify(scenarioSnapshot(estimateModel(ctx),estimateLotCount(ctx.project)))!==initial){
      status.textContent='The estimate changed. Reopen Estimate to refresh before saving.';submit.disabled=true;return;
    }
    const slot=list.find(s=>s.key===destination.value);
    if(!slot)return;
    if(slot.snap&&!confirmed){
      status.textContent='Saving here will replace “'+slot.snap.title+'”. Choose another slot to keep it.';
      confirmed=true;submit.textContent='Replace scenario';return;
    }
    const snapshot={...scenarioSnapshot(trial,lots,changes),title:title.value.trim()||slot.title,savedAt:new Date().toISOString()};
    if(!safeSnapshot(snapshot)){status.textContent='Check the rate and quantity ranges before saving.';return;}
    ctx.onChange({...settings,scenarios:{...settings?.scenarios,[slot.key]:snapshot}});
    const notice=root.querySelector('[data-sc-status]');
    if(notice)notice.textContent='Saved “'+snapshot.title+'”. The trial now starts from live rates.';
  };
  select();
}
