import {quoteMatch, validateQuoteSheet} from './takeoff-quote-library.mjs?v=r39';

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const scopes={walk:'Sidewalks & ramps',water:'Water',storm:'Storm',sanitary:'Sanitary',pave:'Asphalt',curb:'Curb & gutter',site:'Earthwork & site',other:'Other work',erosion:'Erosion control'};
const letters=['A','B'];
const count=(n,label)=>n+' '+label+(n===1?'':'s');
const usd=c=>'$'+(c/100n).toLocaleString('en-US')+'.'+String(c%100n).padStart(2,'0');
const diff=c=>c<0n?'−'+usd(-c):c>0n?'+'+usd(c):usd(0n);
const cents=n=>BigInt(Math.round((n+Number.EPSILON)*100));
const label=i=>esc(scopes[i.scope]||i.scope)+' · '+(Number.isFinite(i.quantity)?esc(i.quantity.toLocaleString('en-US',{maximumFractionDigits:2}))+' '+esc(i.unit):'Quantity pending');

// Compare both bids against the same measured quantity. Ignore old user-entered quote
// aliases. A possible match or a choice of different rates needs human review.
export function compareQuoteSheets(model,a,b){
  const sheets=[a,b].map(validateQuoteSheet);
  const coverage=[0,0],totals=[0n,0n],used=[new Set(),new Set()],matched=[],omitted=[];
  const buckets=sheets.map(sheet=>{
    const index=new Map();
    for(const row of sheet.rates){
      const id=row.scope+'/'+row.unit;
      if(!index.has(id))index.set(id,[]);
      index.get(id).push(row);
    }
    return index;
  });
  for(const item of model.items){
    let reason=item.included?'Included elsewhere':item.requireSpec||item.referenceMismatch?'Confirm specification':
      item.partial?'Partial quantity':!Number.isFinite(item.quantity)||item.quantity<=0||!Number.isSafeInteger(Math.round(item.quantity*100))?'No usable quantity':'';
    if(reason){omitted.push({item,reason});continue;}
    const target={...item,override:null};
    const offers=buckets.map(index=>(index.get(item.scope+'/'+item.unit)||[]).filter(row=>quoteMatch(row,target)==='same'));
    offers.forEach((rows,n)=>{if(rows.length===1)coverage[n]++;});
    reason=offers.map((rows,n)=>rows.length===1?'':letters[n]+(rows.length?' has multiple matches':' has no exact match')).filter(Boolean).join(' · ');
    if(reason){
      if(offers.every(rows=>!rows.length))reason='No exact match on either sheet';
      const available=offers.flatMap((rows,n)=>rows.length===1?[{side:letters[n],row:rows[0]}]:[]);
      omitted.push({item,reason,available});continue;
    }
    const rows=offers.map(arr=>arr[0]);
    // Round each extension to cents before summing, including genuine zero rates.
    const costs=rows.map((row,n)=>{
      used[n].add(row);
      const cost=(cents(item.quantity)*cents(row.rate)+50n)/100n;
      totals[n]+=cost;return cost;
    });
    const flagged=Boolean(item.parts?.some(p=>p.flag));
    matched.push({item,rows,costs,delta:costs[1]-costs[0],flagged});
  }
  const mag=x=>x.delta<0n?-x.delta:x.delta;
  matched.sort((x,y)=>mag(x)===mag(y)?0:mag(x)>mag(y)?-1:1);
  // Put one-sided pricing first so the estimator can identify holes quickly.
  omitted.sort((x,y)=>Number(Boolean(y.available?.length))-Number(Boolean(x.available?.length)));
  const unused=sheets.map((sheet,n)=>sheet.rates.filter(row=>!used[n].has(row)));
  return {matched,omitted,unused,coverage,totals,delta:totals[1]-totals[0]};
}

export function quotePanel(ctx,model){
  return '<details class="qa-card" data-est-section="compare"><summary>Compare quotes</summary>'+
    '<div class="qc-panel"><p>Choose two AcornDoor contractor rate sheets (.json). Compare installed prices without changing your estimate.</p>'+
    '<div class="qc-pair">'+letters.map((letter,n)=>
      '<div class="qc-card"><div class="qc-name"><span>'+letter+'</span><b data-qc-name>Quote '+letter+'</b></div>'+
      '<small data-qc-info>Up to 320 KB</small>'+
      '<label class="qc-picker"><input type="file" accept=".json,application/json" aria-label="Choose quote '+letter+'" data-qc-file="'+n+'"><span>Choose sheet</span></label>'+
      '<p role="alert" data-qc-error hidden></p></div>').join('')+'</div>'+
      '<div class="qc-status"><span role="status" data-qc-status>Files stay on this screen.</span><button type="button" hidden data-qc-reset>Clear both</button></div>'+
      '<div data-qc-output></div></div></details>';
}

const sheetOffer=(row,cost,n)=>'<div><small>'+letters[n]+' · '+esc(row.date)+'</small>'+
  '<b>'+usd(cost)+'</b><small>'+usd(cents(row.rate))+' / '+esc(row.unit)+'</small><small>'+esc(row.spec)+'</small></div>';
function report({matched,omitted,unused,coverage,totals,delta},sameContractor){
  const caution=sameContractor?'<p class="qc-warning">Both sheets name the same contractor. Check the files and quote dates.</p>':'';
  const coverageInfo='<div class="qc-pair qc-coverage">'+coverage.map((n,i)=>'<small>'+letters[i]+' · '+count(n,'item')+' matched</small>').join('')+'</div>';
  const flagged=matched.filter(x=>x.flagged).length;
  const result=matched.length?
    '<div class="qc-result"><div class="qc-pair">'+totals.map((c,n)=>'<div><small>'+letters[n]+' · Matched subtotal</small><strong>'+usd(c)+'</strong></div>').join('')+'</div>'+
    '<div class="qc-change"><b>B minus A</b><strong>'+diff(delta)+'</strong></div></div>'+
    '<p>Only common items count. Excludes allowances and unmatched work.'+(flagged?' <b>'+count(flagged,'matched item')+' with plan flags.</b>':'')+'</p>':
    '<p class="qc-warning">No comparable items. Both sheets need the same project scope, unit and specification with a complete quantity.</p>';
  const items=matched.map(({item,rows,costs,delta,flagged})=>
    '<article class="qc-line"><div class="qc-change"><b>'+esc(item.label)+'</b><b>'+diff(delta)+'</b></div>'+
    '<small>'+label(item)+(flagged?' · <em>Plan flag</em>':'')+'</small><div class="qc-pair">'+rows.map((r,n)=>sheetOffer(r,costs[n],n)).join('')+'</div></article>').join('');
  const missing=omitted.length?'<details class="qc-gaps"'+(!matched.length?' open':'')+'><summary>Excluded project items · '+omitted.length+'</summary>'+
    omitted.map(({item,reason,available=[]})=>'<div class="qc-line"><b>'+esc(item.label)+'</b><small>'+label(item)+'</small>'+
      available.map(({row,side})=>'<small>'+side+' quoted '+usd(cents(row.rate))+' / '+esc(row.unit)+' · '+esc(row.date)+'</small>').join('')+
      '<em>'+esc(reason)+'</em></div>').join('')+'</details>':'';
  const extra=unused.map((rows,n)=>!rows.length?'':'<details class="qc-gaps"><summary>Unused rates in '+letters[n]+' · '+rows.length+'</summary>'+
    rows.map(r=>'<div class="qc-line"><b>'+esc(r.spec)+'</b><small>'+esc(scopes[r.scope])+' · '+usd(cents(r.rate))+' / '+esc(r.unit)+' · '+esc(r.date)+'</small></div>').join('')+'</details>').join('');
  return caution+coverageInfo+result+missing+extra+(items?'<h4>Matched items</h4><p>Largest differences first. Each line shows B minus A.</p>'+items:'');
}

export function bindQuotePanel(root,ctx,model){
  const host=root.querySelector('[data-est-section="compare"]');
  if(!host)return;
  const inputs=[...host.querySelectorAll('[data-qc-file]')],sheets=[null,null],versions=[0,0];
  const nodes=key=>[...host.querySelectorAll('[data-qc-'+key+']')];
  const names=nodes('name'),infos=nodes('info'),errors=nodes('error'),status=nodes('status')[0],reset=nodes('reset')[0],out=nodes('output')[0];
  const clear=n=>{
    versions[n]++;sheets[n]=null;inputs[n].value='';names[n].textContent='Quote '+letters[n];
    infos[n].textContent='Up to 320 KB';errors[n].textContent='';errors[n].hidden=true;
    inputs[n].nextElementSibling.textContent='Choose sheet';out.replaceChildren();
  };
  function update(){
    out.replaceChildren();
    if(!sheets.every(Boolean)){
      status.textContent=sheets.some(Boolean)?'Choose quote '+letters[sheets[0]?1:0]+' to compare.':'Files stay on this screen.';
      return;
    }
    if(ctx.checkingPlan){status.textContent='Wait for the plan quantities to finish loading.';return;}
    const data=compareQuoteSheets(model,...sheets);
    status.textContent=data.matched.length+' of '+model.items.length+' project items compared';
    out.innerHTML=report(data,sheets[0].contractor.toLowerCase()===sheets[1].contractor.toLowerCase());
  }
  reset.onclick=()=>{clear(0);clear(1);reset.hidden=true;update();inputs[0].focus();};
  inputs.forEach((input,n)=>{
    input.onchange=async()=>{
      const file=input.files?.[0];
      if(!file)return;
      clear(n);reset.hidden=false;
      const v=versions[n];infos[n].textContent='Reading sheet…';status.textContent='Checking quote '+letters[n]+'…';
      try{
        if(file.size>320*1024)throw new Error('Use a sheet of 320 KB or less.');
        const text=await file.text();
        if(v!==versions[n]||!root.contains(host))return;
        const sheet=validateQuoteSheet(JSON.parse(text));
        sheets[n]=sheet;names[n].textContent=sheet.contractor;
        infos[n].textContent=count(sheet.rates.length,'rate')+' · '+file.name;
        input.nextElementSibling.textContent='Change sheet';
      }catch(err){
        if(v!==versions[n]||!root.contains(host))return;
        clear(n);errors[n].textContent=err instanceof SyntaxError?'Choose valid rate sheet JSON.':err.message;errors[n].hidden=false;
      }
      update();
    };
  });
}
