// Contractors' rate sheets transfer installed unit prices without project geometry or item IDs.
import {rateBook} from './takeoff-rate-book.mjs?v=r42';
import {tradeOf,tradeLabels as tradeLabelsForBid} from './takeoff-vendor-scope.mjs?v=r42';

const format='AcornDoor contractor rates', version=1, maxRows=600, maxBytes=320*1024;
const scopes={site:'Earthwork & site',other:'Other work',walk:'Sidewalks & ramps',pave:'Asphalt',curb:'Curb & gutter',water:'Water',sanitary:'Sanitary',storm:'Storm',erosion:'Erosion control'};
const units=new Set(['EA','LF','SF','SY','CY','TON','AC','LS','HR','DAY']);
const escape=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const price=value=>Number(value).toLocaleString('en-US',{style:'currency',currency:'USD'});
const cleanText=(text,limit)=>typeof text==='string'&&text.trim().length>0&&text.length<=limit&&!/[\u0000-\u001f\u007f]/.test(text);
const cleanRate=n=>Number.isFinite(n)&&n>=0&&n<=1e8&&Math.abs(n-Math.round(n*100)/100)<1e-9;
const cleanDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const plain=x=>x&&typeof x==='object'&&!Array.isArray(x);

function words(s){
  return String(s||'').replace(/[″”]/g,'"').normalize('NFKC').toLowerCase().replace(/class\s+(iii|ii|iv|i)\b/g,(_,x)=>'class '+({i:1,ii:2,iii:3,iv:4}[x]))
    .replace(/[″"]/g,' inch ').replace(/(\d)\s*-?\s*(?:inches|inch|in)\b/g,'$1 inch')
    .replace(/&/g,' and ').replace(/hydrants\b/g,'hydrant').replace(/valves\b/g,'valve').replace(/[^a-z0-9.]+/g,' ').trim();
}
const signature=r=>[r.scope,r.unit,words(r.spec)].join('|');
export function validateQuoteSheet(candidate){
  const fail=message=>{throw new Error(message);};
  if(!plain(candidate)||candidate.format!==format||candidate.version!==version)fail('Choose an AcornDoor contractor rate sheet, version 1.');
  if(!cleanText(candidate.contractor,90))fail('The sheet needs a contractor or cost source of up to 90 characters.');
  if(!Array.isArray(candidate.rates)||candidate.rates.length===0||candidate.rates.length>maxRows)fail('A sheet must contain 1 to '+maxRows+' rates.');
  const seen=new Set();
  const rates=candidate.rates.map((r,i)=>{
    if(!plain(r)||!Object.hasOwn(scopes,r.scope)||!units.has(r.unit)||!cleanText(r.spec,160)||!words(r.spec)||!cleanRate(r.rate)||!cleanDate(r.date))
      fail('Check the scope, specification, unit, rate and dated source on row '+(i+1)+'.');
    if(/^(?:run|lot|sheet|parcel)\s*[-#]?\d+\b/i.test(r.spec.trim())) fail('Use a material or work specification in place of a local run or sheet number.');
    const clean={scope:r.scope,spec:r.spec.trim(),unit:r.unit,rate:r.rate,date:r.date};
    if(seen.has(signature(clean)))fail('Duplicate specification in '+scopes[r.scope]+'. Combine the rates or distinguish their specifications.');
    seen.add(signature(clean));
    return clean;
  });
  const sheet={format,version,contractor:candidate.contractor.trim(),rates};
  if(new TextEncoder().encode(JSON.stringify(sheet)).length>maxBytes) fail('Choose fewer rates to stay within the 320 KB limit.');
  return sheet;
}

function standardSpec(item){
  // Run numbers are local. Keep the scheduled pipe material and size as the transferable identity.
  if(item.key==='storm8')return item.label.replace(/^run\s+\d+\s*[·:-]\s*/i,'');
  if(item.manual && item.reference==='storm8')return rateBook[item.reference]?.label||'';
  if (item.manual && !item.reference) return ''; // User supplies a generic specification for free-text project rows.
  const ref=rateBook[item.manual?item.reference:item.key];
  return ref?.label||item.label||'';
}
const transferable=i=>i.override&&!i.included&&cleanRate(i.override.rate)&&units.has(i.unit)&&Object.hasOwn(scopes,i.scope);
const matchSpecs=i=>[standardSpec(i),i.label?.replace(/^run\s+\d+\s*[·:-]\s*/i,''),i.override?.quoteSpec].filter(Boolean).map(words);

function dimensionKey(value){
  const t=String(value||'').toLowerCase().replace(/[″”"]/g,' inch ').replace(/(\d)\s*-?\s*(?:inches|inch|in)\b/g,'$1 inch');
  const shape=t.match(/(\d+(?:\.\d+)?)\s*(?:inch)?\s*[×x]\s*(\d+(?:\.\d+)?)\s*(?:inch)?/);
  const dims=shape?[shape[1],shape[2]]:[...t.matchAll(/\b(\d+(?:\.\d+)?)\s*inch\b/g)].map(m=>m[1]);
  return dims.map(Number).sort((a,b)=>a-b).join('/');
}
function constraints(text){
  // Explicit known differences block a mapping; a differently worded match requires human confirmation.
  const t=words(text);
  return {
    material:t.match(/\b(pvc|hercp|rcp|hdpe|dip)\b|ductile iron|elliptical concrete/)?.[0]?.replace('ductile iron','dip').replace('elliptical concrete','hercp'),
    size:dimensionKey(text),
    inletLength:String(text).match(/\b(?:l\.?\s*=\s*)?(\d+(?:\.\d+)?)\s*(?:[′']|[- ]*(?:feet|foot|ft)\b)/i)?.[1],
    pipeRating:t.match(/\b(?:sdr|dr)\s*\d+(?:\.\d+)?\b/)?.[0]?.replace(/\s/g,''),
    type:t.match(/\bdi [1-9][a-z]\b|\bcg \d+[a-z]?\b/)?.[0],
    mix:t.match(/\b(sm|im|bm) \d+(?:\.\d+)?[a-z]?\b/)?.[0],
    pipeClass:t.match(/\bclass \d+\b/)?.[0],
    kind:t.includes('flushing hydrant')?'flushing hydrant':t.match(/\b(hydrant|valve|endwall|inlet|pipe|main|services?|meter|curb|ramp|sidewalk|fence|seed|excavation)\b/)?.[0]?.replace(/^(?:pipe|main)$/,'pipe').replace(/^services$/,'service')
  };
}
export function quoteMatch(row,item){
  if(!row||!item||item.requireSpec||row.scope!==item.scope||row.unit!==item.unit)return '';
  const specs=matchSpecs(item);
  if(!specs.length)return '';
  const original=words(row.spec);
  // Always check the primary plan specification before considering a previously mapped name.
  const a=constraints(row.spec),primary=standardSpec(item)||item.label,b=constraints(primary);
  for(const key of Object.keys(a))if(a[key]&&b[key]&&a[key]!==b[key])return '';
  return specs.includes(original)?'same':'review';
}


// A returned PDF carries an unpriced schedule from the original request.
// Require the same work, units and quantities before handing the response to
// the existing JSON comparator or rate editor. Never run PDF scripts.
export async function readContractorFile(file,model){
  const isPDF=/\.pdf$/i.test(file.name)||file.type==='application/pdf';
  if(!isPDF){
    if(file.size>maxBytes)throw Error('Use a JSON rate sheet of 320 KB or less.');
    return {sheet:validateQuoteSheet(JSON.parse(await file.text())),details:null};
  }
  const {readBid}=await import('./takeoff-vendor-pdf.mjs?v=r42');
  const {raw,lines,details}=await readBid(file);
  const sheet=validateQuoteSheet(raw);
  const candidates=model.items.map(item=>({...item,override:null}));
  const seen=new Set();
  for(const [i,row] of lines.entries()){
    const exact=candidates.filter(t=>quoteMatch(row,t)==='same');
    const target=exact[0];
    if(exact.length!==1||target.manual||target.included||target.partial||target.referenceMismatch||
      !Number.isFinite(target.quantity)||Math.round(target.quantity*100)!==Math.round(row.quantity*100)||
      tradeOf(target)!==row.trade||seen.has(target))
      throw Error('Line '+String(i+1).padStart(3,'0')+' differs from this estimate. Check the project, specification and quantity before requesting an updated bid.');
    seen.add(target);
  }
  return {sheet,details,requested:[...seen].map(item=>item.key)};
}
export function returnSummary(details){
  if(!details)return '';
  const {ref,contact,validity,terms,quoteDate,plan,conditions=[]}=details;
  const meta=[ref,quoteDate,validity&&'Valid for '+validity+' days',plan&&'Plans · '+plan].filter(Boolean).map(escape).join(' · ');
  const responses=conditions.map(({trade,start,duration,items})=>{
    const timing=[start&&'Start '+start,duration&&'Workdays · '+duration].filter(Boolean);
    const list=items.map(({label,choice,note})=>[label,choice||'Unanswered',note].filter(Boolean).join(' · '));
    const body=[timing.join(' / '),...list].filter(Boolean);
    if(!body.length)return '';
    return '<span class="qr-terms"><strong>'+escape(tradeLabelsForBid[trade])+'</strong>\n'+body.map(escape).join('\n')+'</span>';
  }).join('');
  return '<div class="qr-received"><b>'+meta+'</b>'+escape(contact)+responses+
    terms.map(t=>'<span class="qr-terms"><strong>'+escape(t.label)+' · Qualifications</strong>\n'+escape(t.answer)+'</span>').join('')+
    (terms.length||responses?'<span class="qr-terms">Only unit rates transfer. Review separate charges and exclusions.</span>':'')+
    '</div>';
}

export function renderQuoteLibrary(ctx,model){
  let saved=null;
  try {saved=validateQuoteSheet(ctx.project.estimatePricing?.savedRateSheet);}catch{}
  const rows=model.items.filter(transferable);
  const table=rows.map((item,i)=>{
    const date=cleanDate(item.override.date)?item.override.date:'';
    return '<div class="est-market-row" data-quote-export-row><label class="est-check"><input type="checkbox" data-quote-pick value="'+i+'"><span>'+escape(item.label)+'<small>'+escape(scopes[item.scope])+' · '+price(item.override.rate)+'/'+escape(item.unit)+'</small><small>'+escape(item.override.source||'Project rate')+(date?' · '+date:'')+'</small></span></label>'+
      '<label>Shareable specification<input maxlength="160" data-quote-spec value="'+escape(standardSpec(item))+'" placeholder="e.g. 8-inch PVC water main"></label></div>';
  }).join('');
  return '<details class="qa-card" data-quote-library data-est-section="quotes"><summary>Contractor rate sheets</summary>'+
    '<label>Import a completed bid PDF or rate sheet<input data-quote-file type="file" accept=".pdf,application/pdf,.json,application/json"></label>'+
    (saved?'<div class="est-actions"><button type="button" data-quote-reopen>Open '+escape(saved.contractor)+' rates</button><button type="button" data-quote-forget>Forget saved sheet</button></div>':'')+
    '<div data-quote-preview></div><p class="qa-note" data-quote-status role="status"></p>'+
    '<details><summary>Export project rates</summary>'+(rows.length?'<form data-quote-export-form class="est-editor"><label>Contractor or cost source<input name="contractor" required maxlength="90"></label>'+
    '<label>Date for undated quotes<input name="quoteDate" type="date"></label><p class="qa-note">Select rates from one contractor. The contractor name and the specifications below travel as entered. Remove project, street or address references before export.</p>'+
    table+'<button type="submit">Export selected rates</button></form>':
    '<p class="qa-note">Save a project unit rate in the estimate to export a contractor sheet.</p>')+'</details></details>';
}

function renderPreview(sheet,model,hasSaved){
  const rows=sheet.rates.map((r,index)=>{
    const choices=model.items.map((item,i)=>({item,i,fit:quoteMatch(r,item)})).filter(x=>x.fit);
    choices.sort((a,b)=>Number(b.fit==='same')-Number(a.fit==='same'));
    const duplicates=new Map();
    for(const {item} of choices) duplicates.set(item.label,1+(duplicates.get(item.label)||0));
    const options=choices.map(({item,i,fit})=>'<option value="'+escape(item.key)+'">'+escape(item.label)+' · '+escape(scopes[item.scope])+
      (duplicates.get(item.label)>1?' · row '+(i+1)+(item.parts?.[0]?.street?' · '+escape(item.parts[0].street):''):'')+
      (fit==='same'?' · matching description':' · check specification')+'</option>').join('');
    return '<div class="est-market-row" data-quote-row="'+index+'"><div><b>'+escape(r.spec)+'</b><small>'+escape(scopes[r.scope])+' · '+price(r.rate)+'/'+escape(r.unit)+' · '+r.date+'</small>'+
    '<div data-quote-mappings><div data-quote-mapping><label>Project item<select data-quote-target '+(choices.length?'':'disabled')+'><option value="">'+(choices.length?'Skip this rate':'No compatible project item')+'</option>'+options+'</select></label>'+
    '<label class="est-check" data-quote-check-spec hidden><input data-quote-confirm type="checkbox"> Specification and inclusions match</label>'+
    '<label class="est-check" data-quote-check-cost hidden><input data-quote-replace type="checkbox"> Replace this project rate</label><small data-quote-existing></small></div></div>'+
    (choices.length>1?'<button type="button" data-quote-another>Add another matching item</button>':'')+'</div></div>';
  }).join('');
  return '<h4>'+escape(sheet.contractor)+'</h4><p class="qa-note">Choose the project items that this contractor’s rates cover.</p>'+rows+
    '<div class="est-actions"><button type="button" data-quote-apply>Apply selected rates</button><button type="button" data-quote-remember>'+ (hasSaved?'Replace saved sheet':'Save sheet for this project')+'</button><button type="button" data-quote-close>Close preview</button></div>';
}

export function bindQuoteLibrary(root,ctx,model){
  const panel=root.querySelector('[data-quote-library]');
  if(!panel)return;
  const preview=panel.querySelector('[data-quote-preview]'),fileInput=panel.querySelector('[data-quote-file]');
  const status=panel.querySelector('[data-quote-status]'), project=ctx.project;
  const exportable=model.items.filter(transferable), targets=new Map(model.items.map(i=>[i.key,i]));
  let sequence=0;
  const live=()=>root.contains(panel)&&(!ctx.isCurrent||ctx.isCurrent());
  const close=()=>{sequence++;preview.replaceChildren();fileInput.value='';status.textContent='';};
  const settings=()=>project.estimatePricing||{};
  function save(newSettings,msg){
    if(!live())return;
    ctx.onChange(newSettings);
    const next=root.querySelector('[data-quote-library]');
    if(next){next.open=true;next.querySelector('[data-quote-status]').textContent=msg;}
  }
  function show(sheet,details=null){
    status.textContent='';preview.innerHTML=returnSummary(details)+renderPreview(sheet,model,Boolean(settings().savedRateSheet));
    const list=[...preview.querySelectorAll('[data-quote-row]')];
    for(const line of list){
      const source=sheet.rates[Number(line.dataset.quoteRow)];
      const mappings=line.querySelector('[data-quote-mappings]');
      const original=mappings.firstElementChild.cloneNode(true);
      const another=line.querySelector('[data-quote-another]');
      function bindMapping(node){
        const choice=node.querySelector('[data-quote-target]');
        choice.onchange=()=>{
          const item=targets.get(choice.value),overlap=item&&settings().rates?.[item.key];
          node.querySelector('[data-quote-check-spec]').hidden=!item||quoteMatch(source,item)!=='review';
          node.querySelector('[data-quote-check-cost]').hidden=!overlap;
          node.querySelector('[data-quote-confirm]').checked=false;
          node.querySelector('[data-quote-replace]').checked=false;
          node.querySelector('[data-quote-existing]').textContent=overlap?'Existing project rate · '+(overlap.included?'Included elsewhere':(cleanRate(overlap.rate)?price(overlap.rate)+'/'+(overlap.unit||item.unit):'Prior entry'))+' · '+(overlap.source||'Project rate'):'';
          if(another) another.disabled=[...mappings.querySelectorAll('select')].some(s=>!s.value)||mappings.children.length>=choice.options.length-1;
        };
        choice.onchange();
      }
      bindMapping(mappings.firstElementChild);
      if(another)another.onclick=()=>{
        const copy=original.cloneNode(true);mappings.append(copy);bindMapping(copy);
        copy.querySelector('select').focus();
      };
    }
    preview.querySelector('[data-quote-apply]').onclick=()=>{
      if(!live())return;
      if(ctx.checkingPlan){status.textContent='Wait for the project quantities to finish loading, then apply the rates.';return;}
      const rates={...settings().rates},used=new Set();
      for(const node of preview.querySelectorAll('[data-quote-mapping]')){
        const key=node.querySelector('[data-quote-target]').value;
        if(!key)continue;
        const item=targets.get(key),source=sheet.rates[Number(node.closest('[data-quote-row]').dataset.quoteRow)],fit=quoteMatch(source,item);
        if(!fit||used.has(key)){status.textContent='Choose a different compatible project item for each selected rate.';return;}
        if(fit==='review'&&!node.querySelector('[data-quote-confirm]').checked){status.textContent='Confirm the specification for '+source.spec+'.';return;}
        if(rates[key]&&!node.querySelector('[data-quote-replace]').checked){status.textContent='Confirm replacement of the existing price for '+item.label+'.';return;}
        used.add(key);
        rates[key]={unit:item.unit,rate:source.rate,source:sheet.contractor,date:source.date,quoteSpec:source.spec,origin:'contractor-sheet',...(item.specIdentity?{specIdentity:item.specIdentity}:{})};
      }
      if(!used.size){status.textContent='Select at least one matching project item.';return;}
      save({...settings(),rates},'Applied '+used.size+' contractor rate'+(used.size===1?'':'s')+' to this project.');
    };
    preview.querySelector('[data-quote-close]').onclick=close;
    preview.querySelector('[data-quote-remember]').onclick=()=>save({...settings(),savedRateSheet:sheet},'Saved '+sheet.contractor+' rates in this project for later use.');
  }
  fileInput.onchange=async()=>{
    const seq=++sequence,file=fileInput.files[0];preview.replaceChildren();status.textContent='';
    if(!file)return;
    try{
      status.textContent='Checking the contractor response…';
      const {sheet,details}=await readContractorFile(file,model);
      if(seq===sequence&&live())show(sheet,details);
    }catch(error){if(seq===sequence&&live()){fileInput.value='';status.textContent=error instanceof SyntaxError?'Choose an AcornDoor PDF or a valid JSON rate sheet.':error.message;}}
  };
  const reopened=panel.querySelector('[data-quote-reopen]');
  if(reopened)reopened.onclick=()=>{close();try{show(validateQuoteSheet(settings().savedRateSheet));}catch(e){status.textContent=e.message;}};
  const forget=panel.querySelector('[data-quote-forget]');
  if(forget)forget.onclick=()=>{
    close();const s={...settings()};delete s.savedRateSheet;save(s,'Forgot saved sheet. Applied project rates are retained.');
  };
  const form=panel.querySelector('[data-quote-export-form]');
  if(form)form.onsubmit=e=>{
    e.preventDefault();if(!form.reportValidity())return;
    try{
      const contractor=form.elements.namedItem('contractor').value.trim(),date=form.elements.namedItem('quoteDate').value;
      const rates=[...form.querySelectorAll('[data-quote-pick]:checked')].map(pick=>{
        const item=exportable[Number(pick.value)],spec=pick.closest('[data-quote-export-row]').querySelector('[data-quote-spec]').value.trim();
        return {scope:item.scope,spec,unit:item.unit,rate:item.override.rate,date:cleanDate(item.override.date)?item.override.date:date};
      });
      if(!rates.length)throw new Error('Choose at least one project rate to export.');
      if(rates.some(r=>!r.date))throw new Error('Provide a quote date for the selected undated rates.');
      const sheet=validateQuoteSheet({format,version,contractor,rates});
      const fileName='AcornDoor-rates-'+contractor.replace(/[^a-z0-9-]+/gi,'-').slice(0,50)+'.json';
      ctx.download(fileName,new Blob([JSON.stringify(sheet)],{type:'application/json'}));
      status.textContent='Exported '+rates.length+' contractor rate'+(rates.length===1?'':'s')+'.';
    }catch(error){status.textContent=error.message;}
  };
}
