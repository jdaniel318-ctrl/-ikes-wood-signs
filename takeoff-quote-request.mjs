import {drawingPreview} from './takeoff-drawing-preview.mjs?v=r71a';
// Only send public work descriptions. No estimates, saved rates, plan images, notes,
// street assignments, internal keys or arbitrary project data go into the files.
import { quoteMatch, validateQuoteSheet } from './takeoff-quote-library.mjs?v=r42';
import {tradeLabels,tradeNotes,tradeOf,lineUnit,siteUnits,splitTrades,plainText,validDate} from './takeoff-vendor-scope.mjs?v=r42';

const scopes = {walk:'Sidewalks & ramps',pave:'Asphalt',curb:'Curb & gutter',water:'Water',sanitary:'Sanitary',storm:'Storm',erosion:'Erosion control',site:'Earthwork & site',other:'Other work'};
const esc = s => String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const amount = n => n.toLocaleString('en-US',{maximumFractionDigits:2});
const unitHint = lineUnit;
const concreteTrades=['curb','walk'];
const badge = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM4 6l8 7 8-7"/></svg>';
const validate = rows => validateQuoteSheet({
  format:'AcornDoor contractor rates',version:1,contractor:'X'.repeat(90),
  rates:rows.map(({scope,spec,unit})=>({scope,spec,unit,rate:99999999.99,date:'2000-01-01'}))
});

// Intentional allowlist. Never forward estimator notes or plan flag text.
function publicNotes(item, flags) {
  const notes=[];
  const siteNotes={
    'site:cut':'Exclude off-site haul and fill placement.',
    'site:fill':'Place and compact on site. Exclude material purchase and delivery.',
    'site:importLoose':'Material and delivery only. Exclude placement and compaction.',
    'site:exportLoose':'Haul and disposal only. Exclude excavation.',
    'site:trench':'Excavation only. Confirm exclusions in installed utility rates.',
    'site:silt':'Confirm any fence carried over between phases.',
    'site:clear':'Verify clearing limits and exclude prior work.',
    'site:bed':'Confirm installed pipe quote excludes this work.'};
  if(Object.hasOwn(siteNotes,item.key))notes.push(siteNotes[item.key]);
  if((item.key==='site:importLoose'||item.key==='site:exportLoose')&&
    Number.isSafeInteger(item.haulLoads)&&item.haulLoads>0&&Number.isFinite(item.haulCapacity)&&item.haulCapacity>0){
    notes.push('Allow '+amount(item.haulLoads)+(item.haulLoads===1?' load':' loads')+' at up to '+item.haulCapacity+' LCY each. Verify truck size and conversion.');
  }
  if(item.key==='ramp') notes.push('Include extra forming and detectable warnings. Exclude concrete already counted in the sidewalk.');
  if(item.key==='sidewalk') notes.push('Price the sidewalk footprint once. State whether subgrade preparation and stone base are included.');
  if(item.key==='asphalt') notes.push('Complete installed section including stone. Confirm street sections and turnaround.');
  if(item.scope==='pave'&&item.unit==='TON') notes.push('US short tons before waste. Confirm section and compacted density.');
  if(item.scope==='curb') notes.push('Confirm section, bedding and openings.');
  if(tradeNotes[item.scope]) notes.push(tradeNotes[item.scope]);
  if(item.key==='storm8'&&flags.length) notes.push('Plan flag · confirm elliptical pipe size and class against the profile. Quote scheduled section provisionally.');
  else if(flags.length&&item.scope==='site')notes.push('Preliminary quantity. Verify before pricing.');
  else if(flags.length) {
    const f=flags.join(' ');
    if(/street|allocation/i.test(f)) notes.push('Plan flag · confirm street assignment.');
    if(/schedule only|profile/i.test(f)) notes.push('Plan flag · verify the schedule against the profile.');
    if(/provisional|section/i.test(f)) notes.push('Plan flag · confirm section before ordering.');
    if(!notes.some(s=>s.startsWith('Plan flag'))) notes.push('Plan flag · confirm takeoff and specification before pricing.');
  }
  return notes.join(' ');
}

export function requestRows(items) {
  const candidates=items.map(i=>({...i,override:null}));
  const resultList=items.map((item,id)=>{
    const {scope,unit,quantity}=item;
    const spec=String(item.label??'').trim().replace(/^run\s+\d+\s*[·:-]\s*/i,'');
    const reason=item.included?'Included elsewhere':
      item.key==='site:import'||item.key==='site:export'?'Review and save loose CY for hauling in Earthwork & site':
      item.requireSpec||item.referenceMismatch?'Confirm the specification':
      item.manual||item.key?.startsWith('manual:')?'Custom item · price separately to keep project text private':
      item.partial?'Incomplete takeoff':
      !Number.isFinite(quantity)?'Quantity pending':
      quantity<=0||!Number.isSafeInteger(Math.round(quantity*100))||Math.abs(quantity-Math.round(quantity*100)/100)>1e-8?'Check quantity':
      /[$@<>]|\bhttps?:|[\u202a-\u202e\u2066-\u2069]/i.test(spec)?'Review description before sharing':'';
    const trade=tradeOf(item);
    const result={scope,trade,id,label:item.label,priced:item.rate!=null,reason};
    if(reason) return result;
    const flags=[...new Set((item.parts||[]).map(p=>p.flag).filter(Boolean))];
    const row={scope,trade,unit,spec,quantity,notes:publicNotes(item,flags),basis:Object.hasOwn(siteUnits,item.key)?siteUnits[item.key]:null};
    try { validate([row]); }
    catch { return {...result,reason:'Check description, unit and scope'}; }
    if(quoteMatch(row,candidates[id])!=='same') return {...result,reason:'Specification needs review'};
    if(candidates.some((target,n)=>n!==id&&quoteMatch(row,target)==='same'))
      return {...result,reason:'Duplicate specification · distinguish the items before requesting prices'};
    return {...result,row,flags};
  });
  const order=Object.keys(tradeLabels);
  return resultList.sort((a,b)=>order.indexOf(a.trade)-order.indexOf(b.trade)||a.id-b.id);
}

export function renderQuoteRequest(ctx,model){
  const trades=new Set(model.items.map(tradeOf));
  const concrete=concreteTrades.every(t=>trades.has(t))?'<option value="concrete">Concrete package</option>':'';
  const options=Object.entries(tradeLabels).filter(([trade])=>trades.has(trade))
    .map(([key,title])=>'<option value="'+key+'">'+esc(title)+'</option>').join('');
  return `<details class="qa-card" data-est-section="request"><summary>Bid sheets</summary>
  <div class="qr-panel">
    <div class="qr-intro">${badge}<div><strong>Request vendor pricing</strong>
      <p>Each scope starts on its own page. Your estimate, internal notes and saved rates stay private.</p></div></div>
    <div class="qr-fields qr-topline">
      <label>Scope<select data-qr-scope><option value="">All scopes</option>${concrete}${options}</select></label>
      <div class="qr-public">
        <label>Public bid reference<input data-qr-ref type="text" maxlength="60" placeholder="Name or bid number" autocomplete="off"></label>
        <button type="button" data-qr-project hidden>Use project name</button>
      </div>
    </div>
    <details class="qr-address"><summary><span>PDF details</span><small>Vendor, due date, return contact and plan revision</small></summary>
      <div class="qr-fields">
        <label>Vendor<input data-qr-vendor type="text" maxlength="90" placeholder="Leave blank to reuse" autocomplete="off"></label>
        <label>Due date<input data-qr-due type="date" max="9999-12-31"></label>
        <label class="qr-wide">Return bids to<input data-qr-return type="text" maxlength="96" placeholder="Name and email or phone" autocomplete="off"></label>
        <label class="qr-wide">Public plan reference or revision<input data-qr-plan type="text" maxlength="70" placeholder="Sheet numbers, revision or plan date" autocomplete="off"></label>
      </div>
      <p>These details are optional. Contractors will see them in the PDF.</p>
    </details>
    <label class="qr-check"><input type="checkbox" data-qr-priced checked> Include items that already have a price</label>
    <div class="qr-actions">
      <strong data-qr-count aria-live="polite"></strong>
      <button type="button" data-qr-pdf>Bid PDF</button>
      <button type="button" data-qr-zip hidden>PDFs by scope</button>
    </div>
    <div data-qr-status role="status"></div>
    <div data-qr-ready class="qr-ready" hidden>
      <button type="button" data-qr-open>Preview PDF</button>
      <button type="button" data-qr-retry>Save a copy</button>
      <button type="button" data-qr-share hidden>Share…</button>
    </div>
    <p class="qr-hint" data-qr-hint></p>
    <div class="qr-return">
      <button type="button" data-ed-tool="compare">Compare bids</button>
      <button type="button" data-ed-tool="quotes">Import rates</button>
    </div>
    <details class="qr-alternatives"><summary>Other formats</summary>
      <p>The offline HTML form calculates totals and returns rates as JSON. CSV is for manual entry. Both use the public reference and selected work.</p>
      <div class="qr-actions"><button type="button" data-qr-html>HTML quote form</button><button type="button" data-qr-csv>Blank CSV</button></div>
    </details>
    <div data-qr-preview></div>
  </div></details>`;
}

export function bindQuoteRequest(root,ctx,model){
  const panel=root.querySelector('[data-est-section="request"]');
  if(!panel)return;
  const el=name=>panel.querySelector('[data-qr-'+name+']');
  const preview=el('preview'),status=el('status'),scope=el('scope'),priced=el('priced');
  const excluded=new Set(),openTrades=new Set();
  let records,active=[],busy=false;
  const selected=()=>active.filter(r=>!excluded.has(r.id)).map(r=>r.row);
  const live=()=>root.contains(panel)&&ctx.isCurrent?.()!==false;
  // Keep the last output in memory for a deliberate second tap in Safari.
  // Never let a changed selection or vendor reuse the previous document.
  let prepared=null;
  function resetDownload(){
    prepared=null;el('ready').hidden=true;
  }
  panel.addEventListener('input',resetDownload,true);
  panel.addEventListener('change',resetDownload,true);
  function offerFile(name,blob){
    let file=null;
    try{
      const candidate=new File([blob],name,{type:blob.type});
      if(navigator.share&&navigator.canShare?.({files:[candidate]}))file=candidate;
    }catch{}
    prepared={name,blob,file};
    el('open').hidden=blob.type!=='application/pdf';
    el('share').hidden=!file;
    el('ready').hidden=false;
  }
  el('retry').onclick=()=>{
    if(prepared&&live())ctx.download(prepared.name,prepared.blob);
  };
  el('open').onclick=()=>{
    if(!prepared||!live()||prepared.blob.type!=='application/pdf')return;
    const current=prepared;
    drawingPreview(current.blob,current.name,el('open'),()=>current===prepared&&live());
  };
  el('share').onclick=async()=>{
    const current=prepared;
    if(!current?.file||!live())return;
    try{await navigator.share({files:[current.file]});}
    catch(e){if(current===prepared&&e.name!=='AbortError')status.textContent='Use Save a copy to save this file first.';}
  };
  function summary(){
    const rows=selected(),n=rows.length,groups=splitTrades(rows),trades=groups.length;
    const count=n+' of '+active.length+' items';
    el('count').textContent=count+' · '+trades+' scope'+(trades===1?'':'s');
    for(const id of ['pdf','zip','html','csv'])el(id).disabled=!n||busy||!!ctx.checkingPlan;
    el('zip').hidden=trades<2;
    el('zip').textContent='Separate PDFs ('+trades+')';
    el('hint').textContent=scope.value==='concrete'&&trades===2?'Bid PDF combines curb & gutter with sidewalks & ramps. Each scope has its own subtotal.':
      scope.value==='concrete'&&trades===1?'Only '+groups[0].title+' is selected. Check the price filter and available items below.':
      trades>1?'Bid PDF combines the selected scopes. Choose Separate PDFs for a ZIP with one file per scope.':
      !n?'Choose the work to include on your bid sheet.':
      (el('vendor').value.trim()?'Clear the vendor name to reuse this sheet. ':'Send the same blank sheet to each vendor. ')+
      'Ask for a saved copy with the fields still editable.';
    if(!busy)status.textContent=ctx.checkingPlan?'Wait for plan quantities to finish loading.':'';
    const box=el('all');
    if(box){box.checked=n===active.length;box.indeterminate=n>0&&n<active.length;}
    for(const toggle of preview.querySelectorAll('[data-qr-trade]')){
      const trade=toggle.dataset.qrTrade;
      const total=active.filter(r=>r.row.trade===trade).length;
      const current=groups.find(g=>g.trade===trade)?.rows.length||0;
      toggle.checked=current===total;toggle.indeterminate=current>0&&current<total;
      toggle.closest('.qr-trade').querySelector('.qr-tally').textContent=current+' / '+total;
    }
  }
  function draw(){
    for(const d of preview.querySelectorAll('[data-qr-group]')){
      if(d.open)openTrades.add(d.dataset.qrGroup);else openTrades.delete(d.dataset.qrGroup);
    }
    records??=requestRows(model.items);
    const inScope=trade=>scope.value==='concrete'?concreteTrades.includes(trade):!scope.value||scope.value===trade;
    const visible=records.filter(r=>inScope(r.trade)&&(!r.priced||priced.checked));
    active=visible.filter(r=>!r.reason);
    const blocked=visible.filter(r=>r.reason);
    const trades=Object.keys(tradeLabels).filter(k=>active.some(r=>r.trade===k));
    const rowMarkup=({id,row,flags,priced})=>`<div class="qr-row">
      <label><input type="checkbox" data-qr-id="${id}" ${excluded.has(id)?'':'checked'}>
        <span><b>${esc(row.spec)}</b>${priced?'<small>Already priced</small>':''}</span>
        <strong>${amount(row.quantity)} ${esc(unitHint(row))}</strong></label>
      ${row.notes?'<p>'+esc(row.notes)+'</p>':''}
      ${flags.length?'<details><summary>Private plan flags ('+flags.length+')</summary><p>'+flags.map(esc).join('<br>')+'</p></details>':''}
    </div>`;
    preview.innerHTML=(active.length?`<label class="qr-check qr-heading"><input type="checkbox" data-qr-all>Select all in view</label>`:
      '<p class="qr-empty">No eligible '+(priced.checked?'':'unpriced ')+'items in this view.</p>')+
      trades.map(k=>`<div class="qr-trade">
        <label class="qr-trade-check"><input type="checkbox" data-qr-trade="${k}" aria-label="Include ${esc(tradeLabels[k])}"></label>
        <details data-qr-group="${k}" ${trades.length===1||openTrades.has(k)?'open':''}>
          <summary>${esc(tradeLabels[k])}<span class="qr-tally"></span></summary>
          ${active.filter(r=>r.trade===k).map(rowMarkup).join('')}
        </details></div>`).join('')+
      (blocked.length?`<details class="qr-blocked"><summary>Excluded from request · ${blocked.length}</summary>
        ${blocked.map(r=>'<p><b>'+esc(r.label)+'</b> · '+esc(r.reason)+'</p>').join('')}</details>`:'')+
      (model.allowances?.enabled?'<p>Job allowances stay in the estimate.</p>':'');
    summary();
  }
  panel.addEventListener('toggle',()=>{if(panel.open&&!records)draw();});
  if(panel.open)draw();
  scope.onchange=priced.onchange=draw;
  for(const id of ['ref','return','vendor','due','plan'])el(id).oninput=summary;
  // Project names can be private. Only copy one into the export on explicit request.
  el('project').hidden=!ctx.project?.name?.trim();
  el('project').onclick=()=>{
    if(busy||!live())return;
    const name=ctx.project?.name?.trim();
    if(!name||!plainText(name,60)){
      status.textContent='Enter a public bid reference of up to 60 characters for this project.';
      return;
    }
    el('ref').value=name;
    el('ref').dispatchEvent(new Event('input',{bubbles:true}));
  };
  preview.onchange=e=>{
    const box=e.target,all=box===el('all'),trade=box.hasAttribute('data-qr-trade');
    if(!all&&!trade&&!box.hasAttribute('data-qr-id'))return;
    const targets=trade?box.closest('.qr-trade'):all?preview:null;
    for(const input of targets?targets.querySelectorAll('[data-qr-id]'):[box]){
      input.checked=box.checked;
      const id=Number(input.dataset.qrId);
      if(input.checked)excluded.delete(id);else excluded.add(id);
    }
    summary();
  };
  const safe=v=>v.normalize('NFKD').replace(/[^a-z0-9]+/gi,'-').replace(/^-|-$/g,'');
  const lineTitle=group=>safe(group.title)||(group.trade||'items');
  function working(value){
    busy=value;panel.setAttribute('aria-busy',String(value));
    for(const node of panel.querySelectorAll('input,select,[data-qr-project]'))node.disabled=value;
    summary();
  }
  async function download(type){
    if(busy||!live()||root.querySelector('.ed-dashboard')?.guardDraft?.())return;
    resetDownload();
    const rows=selected(),ref=el('ref').value.trim();
    const vendor=el('vendor').value.trim(),due=el('due').value,reply=el('return').value.trim();
    const plan=el('plan').value.trim();
    let message='';
    try{
      if(ctx.checkingPlan)throw Error('Wait for the plan to finish loading.');
      if(!rows.length)throw Error('Choose at least one line.');
      if(!plainText(ref,60))throw Error('Use a short, plain-text reference.');
      validate(rows);
      const groups=splitTrades(rows),isPDF=type==='pdf'||type==='zip';
      if(isPDF&&(!el('due').validity.valid||due&&!validDate(due)))throw Error('Check the bid due date.');
      if(isPDF&&!plainText(plan,70))throw Error('Use a plain-text plan reference of up to 70 characters.');
      const shared=[safe(ref),isPDF?safe(vendor).slice(0,42):''].filter(Boolean);
      const filename=title=>['AcornDoor','Bid',title,...shared].join('-');
      const name=filename(groups.length===1?lineTitle(groups[0]):scope.value==='concrete'?'Concrete':'Scopes')+'.'+type;
      let blob;
      working(true);
      if(isPDF){
        status.textContent='Preparing your bid sheets…';
        const {bidPDF}=await import('./takeoff-vendor-pdf.mjs?v=r42');
        const options={ref,due,vendor,reply,plan};
        if(type==='zip'){
          const {pdfZip}=await import('./takeoff-pdf-zip.mjs?v=r73');
          const pack=pdfZip();
          for(const [i,group] of groups.entries()){
            if(!live())return;
            status.textContent='Preparing '+group.title+' · '+(i+1)+' of '+groups.length;
            pack.add(filename(lineTitle(group))+'.pdf',await bidPDF(group.rows,options));
          }
          blob=pack.finish();
        }else blob=new Blob([await bidPDF(rows,options)],{type:'application/pdf'});
      }else{
        const csv=type==='csv';
        blob=new Blob([csv?worksheet(rows,ref):quoteForm(rows,ref)],{type:'text/'+type+';charset=utf-8'});
      }
      if(!live())return;
      if(isPDF)offerFile(name,blob);
      ctx.download(name,blob);
      message='Prepared '+name+'. Nothing was sent.';
    }catch(e){message=e.message||'Unable to create the bid sheet. Please retry.';}
    finally{working(false);status.textContent=message;}
  }
  for(const type of ['pdf','zip','html','csv'])el(type).onclick=()=>download(type);
}

function worksheet(rows,ref){
  const field=v=>{
    let t=String(v);
    if(/^[\s\ufeff]*[=+\-@＝＋－＠]/.test(t))t="'"+t;
    return '"'+t.replaceAll('"','""')+'"';
  };
  const data=[['Reference','Scope','Specification','Quantity','Unit','Work notes',rows.some(r=>r.basis)?'Unit rate USD':'Installed unit rate USD','Contractor','Quote date YYYY-MM-DD'],
    ...rows.map(r=>[ref,tradeLabels[r.trade]||scopes[r.scope],r.spec,r.quantity,unitHint(r),r.notes,'','',''])];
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
<div><small>${esc(tradeLabels[r.trade]||scopes[r.scope])} · ${amount(r.quantity)} ${esc(unitHint(r))}</small>
<h2 id="item${n}">${esc(r.spec)}</h2>${r.notes?'<p>'+esc(r.notes)+'</p>':''}</div>
<label><span id="label${n}">USD / ${esc(unitHint(r))}</span><input type="text" inputmode="decimal" aria-labelledby="item${n} label${n}" maxlength="20"></label>
<output aria-label="Line amount">No bid</output></article>`).join('')}</section>
<footer><div class="bar"><div><b>Quoted subtotal</b><br><small id="coverage"></small></div><strong id="subtotal">—</strong></div>
<div class="actions"><button type="submit" id="save" disabled>Download rates (.json)</button><button type="button" id="print">Print copy</button></div>
<p id="status" role="status"></p>
<p class="return">Return the JSON file to the estimator. It contains your name, date, specifications, scopes, units and rates. The estimator applies these rates to current quantities.</p></footer>
</form></main><script>(${contractorForm.toString()})();</script></body></html>`;
}
