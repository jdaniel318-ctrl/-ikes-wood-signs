// Manual quantities belong to one project. A Virginia rate is used only by explicit selection.
import {rateBook} from './takeoff-rate-book.mjs?v=rate30';

const scopes = {other:'Other work', walk:'Sidewalks & ramps', pave:'Asphalt', curb:'Curb & gutter',
  water:'Water', sanitary:'Sanitary', storm:'Storm', erosion:'Erosion control'};
const units = ['EA','LF','SF','SY','CY','TON','AC','LS','HR','DAY'];
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const clean = (value,limit) => typeof value==='string' ? value.trim().slice(0,limit) : '';
const records = project => Array.isArray(project.estimatePricing?.customItems) ? project.estimatePricing.customItems : [];
const dateOK = value => typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value;
function currentDate(){
  const now = new Date();
  return new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10);
}
const validID = id => typeof id==='string' && /^[a-z\d][a-z\d-]{1,79}$/i.test(id);
const labelFor = key => rateBook[key].label || rateBook[key].title;
const catalogScopes = {sidewalk:'walk',hydrant:'water',gate6:'water',gate8:'water',water6:'water',water8:'water',
  asphaltSurface:'pave',asphaltBase:'pave',stoneBase:'pave',storm8:'storm',siltFenceA:'erosion'};
const canonical=s=>String(s||'').trim().replace(/\s+/g,' ').toLowerCase();
const catalogScope=key=>catalogScopes[key] || (key.startsWith('structure:')?'storm':'other');
function matchingReference(row){
  const key=row.reference;
  return typeof key==='string' && Object.hasOwn(rateBook,key) && catalogScope(key)===row.scope &&
    rateBook[key].unit===row.unit && canonical(row.label)===canonical(labelFor(key)) ? key : '';
}
// Quantities, dates and street allocation may change without changing the work itself.
function specIdentity(row){
  return JSON.stringify([row.scope,row.scope==='other'?canonical(row.customScope):'',
    canonical(row.label),row.unit,row.reference||'']);
}
export function hasPipeSpec(label){
  const size=/\d\s*[- ]?\s*(?:["″”]|in(?:ch(?:es)?)?\b|mm\b)/i;
  const material=/\b(?:pvc|cpvc|hdpe|cipp|hercp|rcp|cmp|concrete|steel|copper|ductile[ -]iron|di(?:p)?|d\.i\b|polyethylene)\b/i;
  return size.test(label)&&material.test(label);
}
function newId(){
  const unique = new Uint8Array(16);
  globalThis.crypto.getRandomValues(unique);
  return Array.from(unique,byte=>byte.toString(16).padStart(2,'0')).join('');
}

function recordIsValid(row){
  return row && validID(row.id) && Object.hasOwn(scopes,row.scope) && units.includes(row.unit) &&
    clean(row.label,120) && clean(row.basis,240) && Number.isFinite(row.quantity) && row.quantity>=0 &&
    row.quantity<=100000000 && (row.unit!=='EA'||Number.isInteger(row.quantity));
}

export function manualBidItems(project){
  const seen=new Set();
  const items=[];
  for(const row of records(project)){
    if(!recordIsValid(row)||seen.has(row.id))continue;
    seen.add(row.id);
    const reference=matchingReference(row);
    const label=clean(row.label,120);
    const customScope=row.scope==='other' ? clean(row.customScope,64) : '';
    const basis=clean(row.basis,240);
    const date=dateOK(row.date)?' · '+row.date:'';
    const street=clean(row.street,96)||'Job-wide';
    const pipe=['water','sanitary','storm'].includes(row.scope)&&row.unit==='LF';
    const requireSpec=pipe&&!hasPipeSpec(label);
    const mismatch=row.reference&&!reference;
    const flags=[row.provisional?'Provisional quantity · '+basis:'',
      mismatch?'Reference does not match this work. Check the scope, name and unit in Project quantities.':'',
      requireSpec?'Confirm pipe size and material before pricing.':''].filter(Boolean).join(' · ');
    items.push({key:'manual:'+row.id,scope:row.scope,label:customScope?customScope+' · '+label:label,unit:row.unit,
      quantity:row.quantity,reference,parts:[{street,quantity:row.quantity,flag:flags}],
      ...(mismatch?{referenceMismatch:true}:{}),...(requireSpec?{requireSpec:true}:{}),
      note:'Project-entered quantity · '+basis+date,manual:true});
    // Identity belongs in saved rates only. Keep it out of exported bid line items.
    Object.defineProperty(items[items.length-1],'specIdentity',{value:specIdentity(row)});
  }
  return items;
}

export function renderEstimateItems(project){
  const options=Object.entries(rateBook).filter(([,ref])=>units.includes(ref.unit)&&Number.isFinite(ref.rate))
    .map(([key])=>'<option value="'+esc(key)+'">'+esc(labelFor(key))+' · $'+esc(rateBook[key].rate.toFixed(2))+'/'+esc(rateBook[key].unit)+'</option>').join('');
  const existing=manualBidItems(project);
  const list=existing.map(row=>'<div class="est-market-row"><div><b>'+esc(row.label)+'</b><small>'+esc(row.quantity.toLocaleString('en-US',{maximumFractionDigits:2}))+' '+esc(row.unit)+' · '+esc(row.parts[0].street)+'</small></div><div class="est-actions">'+
    '<button type="button" data-est-manual-edit="'+esc(row.key)+'">Edit quantity</button><details><summary data-est-manual-remove="'+esc(row.key)+'">Remove</summary>'+
    '<button type="button" data-est-manual-confirm="'+esc(row.key)+'">Remove item and rate</button></details></div></div>').join('');
  return '<details class="qa-card est-manual" data-est-manual><summary>Add or edit project quantities'+(existing.length?' · '+existing.length:'')+'</summary>'+
    list+'<div class="est-editor"><form data-est-manual-form><label>Rate reference<select name="reference"><option value="">Own rate</option><optgroup label="Virginia public benchmarks">'+options+'</optgroup></select></label>'+
    '<p data-est-manual-evidence class="qa-note" hidden></p>'+
    '<label>Scope<select name="scope">'+Object.entries(scopes).map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join('')+'</select></label>'+
    '<label data-est-custom-scope>Scope name (optional)<input name="customScope" maxlength="64" placeholder="e.g. Landscaping"></label>'+
    '<label>Item name<input name="label" maxlength="120" required></label>'+
    '<p class="qa-note" data-spec-notice role="status" hidden></p>'+
    '<label>Quantity<input name="quantity" type="number" min="0" max="100000000" step="1" required inputmode="decimal"></label>'+
    '<label>Unit<select name="unit">'+units.map(unit=>'<option>'+unit+'</option>').join('')+'</select></label>'+
    '<label>Source sheet or quantity basis<input name="basis" maxlength="240" required placeholder="e.g. C-11 · phase I schedule"></label>'+
    '<label>Quantity date<input name="date" type="date" value="'+currentDate()+'" required></label>'+
    '<label>Street (optional)<input name="street" maxlength="96" placeholder="Job-wide"></label>'+
    '<label class="est-check"><input type="checkbox" name="provisional"> Flag quantity for review</label>'+
    '<div class="est-actions"><button type="submit" data-est-manual-submit>Add to estimate</button><button type="button" data-est-manual-cancel hidden>Cancel edit</button></div></form></div></details>';
}

export function bindEstimateItems(root,ctx){
  const form=root.querySelector('[data-est-manual-form]');
  if(!form)return;
  const get=name=>form.elements.namedItem(name);
  const evidence=form.querySelector('[data-est-manual-evidence]');
  const notice=form.querySelector('[data-spec-notice]');
  const showReview=()=>{
    const row=Object.fromEntries(['label','reference','unit','scope','customScope'].map(k=>[k,get(k).value]));
    const prior=form.dataset.editId&&records(ctx.project).find(r=>r?.id===form.dataset.editId);
    const mismatch=row.reference&&!matchingReference(row);
    const willReset=prior&&specIdentity(prior)!==specIdentity(row)&&ctx.project.estimatePricing?.rates?.['manual:'+prior.id];
    notice.textContent=mismatch?'This benchmark applies to '+labelFor(row.reference)+' only. Saving a different scope or item removes the reference and its rate.':
      willReset?'Changing the specification clears the previous rate. Confirm a new rate after saving.':'';
    notice.hidden=!notice.textContent;
  };
  const setStep=()=>{get('quantity').step=get('unit').value==='EA'?'1':'0.01';};
  const updateReference=(setDefaultLabel=false)=>{
    const key=get('reference').value;
    const ref=Object.hasOwn(rateBook,key)?rateBook[key]:null;
    get('unit').disabled=Boolean(ref);
    if(ref){
      get('unit').value=ref.unit;
      if(setDefaultLabel && (!get('label').value.trim()||get('label').value===form.dataset.suggestedLabel)) get('label').value=labelFor(key);
      if(setDefaultLabel && !form.dataset.chosenScope && !get('customScope').value.trim()){
        get('scope').value=catalogScopes[key] || (key.startsWith('structure:')?'storm':'other');
        scopeVisibility();
      }
      form.dataset.suggestedLabel=labelFor(key);
      evidence.textContent=[ref.title,ref.date,ref.note].filter(Boolean).join(' · ');
    }
    evidence.hidden=!ref;showReview();
    setStep();
  };
  const scopeVisibility=()=>{form.querySelector('[data-est-custom-scope]').hidden=get('scope').value!=='other';};
  const reset=()=>{
    form.reset();delete form.dataset.editId;delete form.dataset.suggestedLabel;delete form.dataset.chosenScope;
    form.querySelector('[data-est-manual-submit]').textContent='Add to estimate';
    form.querySelector('[data-est-manual-cancel]').hidden=true;
    scopeVisibility();updateReference();
  };
  form.addEventListener('input',showReview);
  form.addEventListener('change',showReview);
  get('reference').onchange=()=>updateReference(true);
  get('scope').onchange=()=>{form.dataset.chosenScope='true';scopeVisibility();};
  get('unit').onchange=setStep;
  form.querySelector('[data-est-manual-cancel]').onclick=reset;
  for(const button of root.querySelectorAll('[data-est-manual-edit]')){
    button.onclick=()=>{
      const row=records(ctx.project).find(row=>'manual:'+row?.id===button.dataset.estManualEdit);
      if(!row||!recordIsValid(row)) return;
      reset();form.dataset.editId=row.id;form.dataset.chosenScope='true';
      for(const key of ['reference','scope','customScope','label','quantity','unit','basis','street','date'])get(key).value=row[key]??'';
      if(row.reference&&!matchingReference(row))get('reference').value='';
      get('date').value=dateOK(row.date)?row.date:currentDate();
      get('provisional').checked=Boolean(row.provisional);
      updateReference();scopeVisibility();
      form.querySelector('[data-est-manual-submit]').textContent='Save quantity';
      form.querySelector('[data-est-manual-cancel]').hidden=false;
      get('quantity').focus();
    };
  }
  for(const button of root.querySelectorAll('[data-est-manual-confirm]')){
    button.onclick=()=>{
      const key=button.dataset.estManualConfirm;
      const settings=ctx.project.estimatePricing||{};
      const rates={...settings.rates};delete rates[key];
      ctx.onChange({...settings,rates,customItems:records(ctx.project).filter(row=>'manual:'+row?.id!==key)});
      const disclosure=root.querySelector('[data-est-manual]'); if(disclosure)disclosure.open=true;
    };
  }
  form.onsubmit=event=>{
    event.preventDefault();
    for(const name of ['label','basis'])get(name).value=get(name).value.trim();
    if(!form.reportValidity())return;
    const current=records(ctx.project), editId=form.dataset.editId;
    const prior=editId ? current.find(row=>row?.id===editId) : null;
    if(editId&&!prior)return;
    const id=prior?.id || newId();
    const row={id,reference:get('reference').value,scope:get('scope').value,customScope:clean(get('customScope').value,64),
      label:clean(get('label').value,120),quantity:get('quantity').valueAsNumber,unit:get('unit').value,
      basis:clean(get('basis').value,240),date:get('date').value,street:clean(get('street').value,96),
      provisional:get('provisional').checked};
    if(!dateOK(row.date)||!recordIsValid(row))return;
    const selectedReference=row.reference;
    row.reference=matchingReference(row);
    const settings=ctx.project.estimatePricing||{};
    const next={...settings,customItems:prior?current.map(value=>value?.id===id?row:value):[...current,row]};
    if(prior&&(selectedReference!==row.reference||specIdentity(prior)!==specIdentity(row))){
      next.rates={...settings.rates};delete next.rates['manual:'+id];
    }
    ctx.onChange(next);
    const group=root.querySelector('[data-est-group="'+row.scope+'"]');
    const item=root.querySelector('[data-est-item="manual:'+id+'"]');
    if(group&&item){group.open=true;item.open=true;item.querySelector('summary')?.focus();}
  };
}
