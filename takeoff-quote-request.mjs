// Only send public work descriptions. No estimates, saved rates, plan images, notes,
// street assignments, internal keys or arbitrary project data go into the files.
import { quoteMatch, validateQuoteSheet } from './takeoff-quote-library.mjs?v=r40';

const scopes = {walk:'Sidewalks & ramps',pave:'Asphalt',curb:'Curb & gutter',water:'Water',sanitary:'Sanitary',storm:'Storm',erosion:'Erosion control',site:'Earthwork & site',other:'Other work'};
const esc = s => String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const amount = n => n.toLocaleString('en-US',{maximumFractionDigits:2});
// The rate-sheet schema stores CY. Show the specific basis beside every
// quantity and price field and retain it in the returned specification.
const siteUnits={'site:cut':'bank CY','site:fill':'compacted CY','site:import':'compacted CY','site:export':'bank CY',
  'site:importLoose':'loose CY','site:exportLoose':'loose CY'};
const unitHint = row => row.basis||(row.unit==='TON'?'US ton':row.unit);
const badge = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM4 6l8 7 8-7"/></svg>';
const validate = rows => validateQuoteSheet({
  format:'AcornDoor contractor rates',version:1,contractor:'X'.repeat(90),
  rates:rows.map(({scope,spec,unit})=>({scope,spec,unit,rate:99999999.99,date:'2000-01-01'}))
});

// Intentional allowlist. Never forward estimator notes or plan flag text.
function publicNotes(item, flags) {
  const notes=[];
  const siteNotes={
    'site:cut':'Excavation per bank CY. Exclude off-site haul and placement.',
    'site:fill':'Place and compact reused soil and imported fill after delivery. Price per compacted CY. Exclude material purchase and delivery.',
    'site:import':'Legacy basis. Delivered material per compacted CY. Exclude placement.',
    'site:export':'Legacy basis. Haul and disposal per bank CY. Exclude excavation.',
    'site:importLoose':'Material and delivery per loose CY (LCY). Exclude placement and compaction.',
    'site:exportLoose':'Haul and disposal per loose CY (LCY). Exclude excavation.',
    'site:trench':'Excavation only. Confirm exclusions in installed utility rates.',
    'site:bed':'Confirm installed pipe quote excludes this work.'};
  if(Object.hasOwn(siteNotes,item.key))notes.push(siteNotes[item.key]);
  if((item.key==='site:importLoose'||item.key==='site:exportLoose')&&
    Number.isSafeInteger(item.haulLoads)&&item.haulLoads>0&&Number.isFinite(item.haulCapacity)&&item.haulCapacity>0){
    notes.push('Estimate assumes '+amount(item.haulLoads)+(item.haulLoads===1?' load':' loads')+' at up to '+item.haulCapacity+' LCY each. Confirm the conversion and truck capacity. Price by loose volume.');
  }
  if(item.key==='ramp') notes.push('Additional work beyond the sidewalk footprint, including forming and detectable warnings.');
  if(item.key==='sidewalk') notes.push('Sidewalk footprint only. State preparation and stone inclusions separately.');
  if(item.key==='asphalt') notes.push('Complete installed section including stone. Confirm street sections and turnaround.');
  if(item.scope==='pave'&&item.unit==='TON') notes.push('US short tons before waste. Confirm section and compacted density.');
  if(item.scope==='curb') notes.push('Confirm section, bedding and openings.');
  if(item.scope==='water') notes.push('Confirm fittings and connections covered to avoid overlap.');
  if(item.key==='storm8'&&flags.length) notes.push('Plan flag · confirm elliptical pipe size and class against the profile. Quote scheduled section provisionally.');
  else if(flags.length) {
    const f=flags.join(' ');
    if(/street|allocation/i.test(f)) notes.push('Plan flag · confirm street assignment.');
    if(/schedule only|profile/i.test(f)) notes.push('Plan flag · verify the schedule against the profile.');
    if(/provisional|section/i.test(f)) notes.push('Plan flag · confirm section before ordering.');
    if(!notes.some(s=>s.startsWith('Plan flag'))) notes.push('Plan flag · confirm takeoff and specification before pricing.');
  }
  return notes.join(' ');
}

function requestRows(items) {
  const candidates=items.map(i=>({...i,override:null}));
  return items.map((item,id)=>{
    const {scope,unit,quantity}=item;
    const spec=String(item.label??'').trim().replace(/^run\s+\d+\s*[·:-]\s*/i,'');
    const reason=item.included?'Included elsewhere':
      item.requireSpec||item.referenceMismatch?'Confirm the specification':
      item.manual||item.key?.startsWith('manual:')?'Custom item · price separately to keep project text private':
      item.partial?'Incomplete takeoff':
      !Number.isFinite(quantity)?'Quantity pending':
      quantity<=0||!Number.isSafeInteger(Math.round(quantity*100))||Math.abs(quantity-Math.round(quantity*100)/100)>1e-8?'Check quantity':
      /[$@<>]|\bhttps?:|[\u202a-\u202e\u2066-\u2069]/i.test(spec)?'Review description before sharing':'';
    const result={scope,id,label:item.label,priced:item.rate!=null,reason};
    if(reason) return result;
    const flags=[...new Set((item.parts||[]).map(p=>p.flag).filter(Boolean))];
    const row={scope,unit,spec,quantity,notes:publicNotes(item,flags),basis:Object.hasOwn(siteUnits,item.key)?siteUnits[item.key]:null};
    try { validate([row]); }
    catch { return {...result,reason:'Check description, unit and scope'}; }
    if(quoteMatch(row,candidates[id])!=='same') return {...result,reason:'Specification needs review'};
    if(candidates.some((target,n)=>n!==id&&quoteMatch(row,target)==='same'))
      return {...result,reason:'Duplicate specification · distinguish the items before requesting prices'};
    return {...result,row,flags};
  });
}

export function renderQuoteRequest(ctx,model){
  const options=Object.entries(scopes).filter(([scope])=>model.items.some(i=>i.scope===scope))
    .map(([scope,title])=>'<option value="'+scope+'">'+esc(title)+'</option>').join('');
  return `<details class="qa-card" data-est-section="request"><summary>Request prices</summary>
  <div class="qr-panel">
    <div class="qr-intro">${badge}<div><strong>Contractor quote form</strong>
      <p>Choose the work to share. The offline form leaves out your prices, project name and private notes.</p></div></div>
    <div class="qr-fields"><label>Scope<select data-qr-scope><option value="">All scopes</option>${options}</select></label>
      <label>Shareable reference <small>Optional</small><input data-qr-ref type="text" maxlength="60" placeholder="e.g. Bid 04" autocomplete="off"></label>
    </div>
    <label class="qr-check"><input type="checkbox" data-qr-priced> Include priced items for a second quote</label>
    <div class="qr-actions">
      <strong data-qr-count aria-live="polite"></strong>
      <button type="button" data-qr-html>Download quote form</button>
      <button type="button" data-qr-csv>Blank CSV</button>
    </div>
    <div data-qr-status role="status"></div>
    <div class="qr-return"><p>Share the HTML form for a contractor to fill in and return as JSON. The CSV is for manual entry.</p>
      <button type="button" data-ed-tool="quotes">Import returned rates →</button></div>
    <div data-qr-preview></div>
  </div></details>`;
}

export function bindQuoteRequest(root,ctx,model){
  const panel=root.querySelector('[data-est-section="request"]');
  if(!panel) return;
  const el=name=>panel.querySelector('[data-qr-'+name+']');
  const preview=el('preview'),status=el('status'),scope=el('scope'),priced=el('priced');
  const excluded=new Set();
  let records,active=[];
  const selected=()=>active.filter(r=>!excluded.has(r.id)).map(r=>r.row);
  function summary(){
    const n=selected().length;
    el('count').textContent=n+' of '+active.length+' selected';
    el('html').disabled=el('csv').disabled=!n||!!ctx.checkingPlan;
    status.textContent=ctx.checkingPlan?'Wait for plan quantities to finish loading.':'';
    const box=el('all');
    if(box){box.checked=n===active.length;box.indeterminate=n>0&&n<active.length;}
  }
  function draw(){
    records??=requestRows(model.items);
    const visible=records.filter(r=>(!scope.value||scope.value===r.scope)&&(!r.priced||priced.checked));
    active=visible.filter(r=>!r.reason);
    const blocked=visible.filter(r=>r.reason);
    preview.innerHTML=(active.length?`<label class="qr-check qr-heading"><input type="checkbox" data-qr-all>Select all in view</label>`:
      '<p class="qr-empty">No eligible '+(priced.checked?'':'unpriced ')+'items in this view.</p>')+
      active.map(({id,row,flags,priced})=>`<div class="qr-row">
        <label><input type="checkbox" data-qr-id="${id}" ${excluded.has(id)?'':'checked'}>
          <span><small>${esc(scopes[row.scope])}${priced?' · Requote':''}</small><b>${esc(row.spec)}</b></span>
          <strong>${amount(row.quantity)} ${esc(unitHint(row))}</strong></label>
        ${row.notes?'<p>'+esc(row.notes)+'</p>':''}
        ${flags.length?'<details><summary>Plan flags · private ('+flags.length+')</summary><p>'+flags.map(esc).join('<br>')+'</p></details>':''}
      </div>`).join('')+
      (blocked.length?`<details class="qr-blocked"><summary>Excluded from request · ${blocked.length}</summary>
        ${blocked.map(r=>'<p><b>'+esc(r.label)+'</b> · '+esc(r.reason)+'</p>').join('')}</details>`:'')+
      (model.allowances?.enabled?'<p>Job allowances stay in the estimate.</p>':'');
    summary();
  }
  panel.addEventListener('toggle',()=>{if(panel.open&&!records)draw();});
  if(panel.open)draw();
  scope.onchange=priced.onchange=draw;
  el('ref').oninput=summary;
  preview.onchange=e=>{
    const box=e.target;
    const all=box===el('all');
    if(!all&&!box.hasAttribute('data-qr-id'))return;
    for(const input of all?preview.querySelectorAll('[data-qr-id]'):[box]){
      input.checked=box.checked;
      const id=Number(input.dataset.qrId);
      if(input.checked)excluded.delete(id);else excluded.add(id);
    }
    summary();
  };
  function download(type){
    if(ctx.isCurrent?.()===false||root.querySelector('.ed-dashboard')?.guardDraft?.())return;
    const rows=selected(),ref=el('ref').value.trim();
    try{
      if(ctx.checkingPlan)throw Error('Wait for the plan to finish loading.');
      if(!rows.length)throw Error('Choose at least one line.');
      if(ref.length>60||/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(ref))throw Error('Use a short, plain-text reference.');
      validate(rows);
      const suffix=ref.replace(/[^a-z0-9]+/gi,'-').replace(/^-|-$/g,'');
      const filename='AcornDoor-request-'+(scope.value||'all')+(suffix?'-'+suffix:'')+'.'+type;
      const csv=type==='csv';
      ctx.download(filename,new Blob([csv?worksheet(rows,ref):quoteForm(rows,ref)],{type:'text/'+type+';charset=utf-8'}));
      status.textContent='Prepared '+filename+'. Nothing was sent.';
    }catch(e){status.textContent=e.message;}
  }
  el('html').onclick=()=>download('html');
  el('csv').onclick=()=>download('csv');
}

function worksheet(rows,ref){
  const field=v=>{
    let t=String(v);
    if(/^[\s\ufeff]*[=+\-@＝＋－＠]/.test(t))t="'"+t;
    return '"'+t.replaceAll('"','""')+'"';
  };
  const data=[['Reference','Scope','Specification','Quantity','Unit','Work notes',rows.some(r=>r.basis)?'Unit rate USD':'Installed unit rate USD','Contractor','Quote date YYYY-MM-DD'],
    ...rows.map(r=>[ref,scopes[r.scope],r.spec,r.quantity,unitHint(r),r.notes,'','',''])];
  return '\ufeff'+data.map(r=>r.map(field).join(',')).join('\r\n');
}

// This function is embedded verbatim in the downloaded document. All contractor
// input remains local. Only explicitly supplied rates enter the v1 JSON.
function contractorForm(){
  const form=document.querySelector('form'),name=form.elements.namedItem('contractor');
  const date=form.elements.namedItem('quoteDate'),status=document.getElementById('status');
  const lines=[...document.querySelectorAll('article')];
  const money=cents=>'$'+(cents/100n).toLocaleString('en-US')+'.'+String(cents%100n).padStart(2,'0');
  function check(){
    let total=0n;
    const rates=[];
    name.setCustomValidity(name.value.trim()&&!/[\x00-\x1f\x7f]/.test(name.value)?'':'Enter your company or name.');
    const day=date.value;
    const realDay=/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day))&&new Date(day).toISOString().slice(0,10)===day;
    date.setCustomValidity(realDay?'':'Enter a valid quote date.');
    for(const row of lines){
      const entry=row.querySelector('input'),text=entry.value.trim();
      const output=row.querySelector('output');
      entry.setCustomValidity('');
      if(!text){output.textContent='No bid';continue;}
      if(!/^(?:\d{1,9}(?:\.\d{1,2})?|\.\d{1,2})$/.test(text)||Number(text)>1e8){
        entry.setCustomValidity('Use 0 to 100000000 with up to two decimal places. Leave blank for no bid.');
        output.textContent='Check rate';
        continue;
      }
      const rate=Number(text);
      const {scope,unit,qty}=row.dataset;
      const cents=(BigInt(qty)*BigInt(Math.round(rate*100))+50n)/100n;
      total+=cents;
      output.textContent=money(cents);
      rates.push({scope,spec:row.querySelector('h2').textContent,unit,rate,date:day});
    }
    document.getElementById('coverage').textContent=rates.length+' of '+lines.length+' quoted';
    document.getElementById('subtotal').textContent=rates.length?money(total):'—';
    return rates;
  }
  form.oninput=()=>{status.textContent='';check();};
  form.onsubmit=e=>{
    e.preventDefault();
    const rates=check();
    if(!form.reportValidity())return;
    if(!rates.length){status.textContent='Enter at least one rate. Leave other items blank for no bid.';lines[0].querySelector('input').focus();return;}
    const contractor=name.value.trim();
    const sheet={format:'AcornDoor contractor rates',version:1,contractor,rates};
    const file=new Blob([JSON.stringify(sheet)],{type:'application/json'});
    if(file.size>320*1024){status.textContent='Please split this quote into smaller groups of rates.';return;}
    const link=document.createElement('a');
    const safe=contractor.replace(/[^a-z0-9]+/gi,'-').slice(0,48);
    link.download='AcornDoor-rates-'+safe+'-'+date.value+'.json';
    link.href=URL.createObjectURL(file);
    document.body.append(link);
    link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
    status.textContent='Return '+link.download+' to the estimator. The file includes '+rates.length+' quoted '+(rates.length===1?'rate.':'rates.')+' Nothing was sent automatically.';
  };
  document.getElementById('print').onclick=()=>window.print();
  document.getElementById('save').disabled=false;
  check();
}

function quoteForm(rows,ref){
  const count=rows.length+' item'+(rows.length===1?'':'s');
  const earthwork=rows.some(r=>r.basis);
  const title=earthwork?'Unit rates':'Installed unit rates';
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>AcornDoor · ${title}${ref?' · '+esc(ref):''}</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#f2f5fa;color:#222d43;font:16px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;font-variant-numeric:tabular-nums}
main{width:min(900px,100%);margin:auto;padding:3vw 16px 32px;overflow-wrap:anywhere}
header,section,footer{border-radius:20px;background:white;box-shadow:0 2px 10px #1527440c;border:1px solid #d6dfed;padding:22px;margin-bottom:16px}
header{background:linear-gradient(115deg,#32437f,#526fba);color:white;border:0}
header span{font-weight:650;letter-spacing:.02em}header b{font-weight:500;color:#e7edff;float:right}
h1{margin:12px 0 0;font-size:clamp(27px,5vw,38px);letter-spacing:-.04em}
h2{margin:2px 0;font-size:17px;letter-spacing:-.015em}
p{margin:6px 0 0;color:#53627b;font-size:14px}
header p{color:#eff2ff;font-size:16px}
.fields,article,.bar,.actions{display:grid;align-items:center;gap:16px}
.fields{grid-template-columns:1.5fr 1fr;align-items:end}
article{grid-template-columns:minmax(0,1fr) 160px 156px;padding:18px 0;border-bottom:1px solid #dae1ee;break-inside:avoid}
article:last-child{border-bottom:0;padding-bottom:0}
article:first-child{padding-top:0}
label{display:grid;grid-template-columns:minmax(0,1fr);gap:5px;min-width:0;color:#45536b;font-size:14px;font-weight:600}
small{color:#405da2;font-weight:650;font-size:14px}
button,input{font:inherit;font-size:16px;min-width:0;max-width:100%;padding:10px 12px;min-height:46px;border-radius:10px;border:1px solid #b3c1d9;background:white;color:#273754}
button{cursor:pointer;font-weight:600}
button[type=submit]{background:#405aa5;color:white;border-color:#354e91}
:focus-visible{outline:3px solid #628fde;outline-offset:2px}
input:user-invalid{border-color:#b35123}
article input,output{text-align:right}
output{font-weight:650;display:block}
output span{color:#53627b;font-size:13px}
.bar,.actions{grid-template-columns:1fr auto}
.bar{margin-bottom:14px}
#subtotal{font-size:24px;letter-spacing:-.02em}
#status,noscript{color:#764111;font-weight:600}
@media(max-width:680px){
main{padding:12px}header,section,footer{padding:16px}
.fields,.actions{grid-template-columns:1fr}
article{grid-template-columns:1fr 1fr;gap:10px}article>div:first-child{grid-column:1/-1}
.bar{gap:8px;grid-template-columns:1fr;text-align:left}
}
@media print{
main{width:100%;padding:0}body,header,section,footer{background:white;color:black;box-shadow:none}
header p{color:black}
header,section,footer{margin:0;padding:10px;border:0}
article{padding:12px 0}.actions,#status,.return{display:none}footer{break-inside:avoid}
}
</style></head><body><main>
<header><b>${count}</b><span>AcornDoor</span><h1>${title}</h1>
${ref?'<p>'+esc(ref)+'</p>':''}</header>
<noscript>Open this file in a browser with JavaScript enabled to calculate and download rates.</noscript>
<form novalidate autocomplete="off">
<section><div class="fields"><label>Contractor<input name="contractor" maxlength="90" required placeholder="Company or name"></label>
<label>Quote date<input name="quoteDate" type="date" required></label></div>
<p>${earthwork?'Quote each line in US dollars per unit shown. Follow the earthwork exclusions and use installed prices for other work.':'Enter installed prices in US dollars per unit, including labor, materials and equipment.'} Leave a line blank for no bid. Enter 0 only for free work. Send exclusions and clarifications separately.</p>
<p class="return">This file works offline. Download the rates before closing. Entries are temporary.</p></section>
<section>${rows.map((r,n)=>`<article data-scope="${r.scope}" data-unit="${r.unit}" data-qty="${Math.round((r.quantity+Number.EPSILON)*100)}">
<div><small>${esc(scopes[r.scope])} · ${amount(r.quantity)} ${esc(unitHint(r))}</small>
<h2 id="item${n}">${esc(r.spec)}</h2>${r.notes?'<p>'+esc(r.notes)+'</p>':''}</div>
<label><span id="label${n}">USD / ${esc(unitHint(r))}</span><input type="text" inputmode="decimal" aria-labelledby="item${n} label${n}" maxlength="20"></label>
<output aria-label="Line amount">No bid</output></article>`).join('')}</section>
<footer><div class="bar"><div><b>Quoted subtotal</b><br><small id="coverage"></small></div><strong id="subtotal">—</strong></div>
<div class="actions"><button type="submit" id="save" disabled>Download rates (.json)</button><button type="button" id="print">Print copy</button></div>
<p id="status" role="status"></p>
<p class="return">Return the JSON file to the estimator. It contains your name, date, specifications, scopes, units and rates. The estimator applies these rates to current quantities.</p></footer>
</form></main><script>(${contractorForm.toString()})();</script></body></html>`;
}
