import {quoteMatch,validateQuoteSheet,readContractorFile,returnSummary} from './takeoff-quote-library.mjs?v=r42';
import {tradeOf,tradeLabels,itemUnit} from './takeoff-vendor-scope.mjs?v=r42';

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const letters=['A','B'];
const badge=i=>i<26?String.fromCharCode(65+i):String(i+1);
const count=(n,label)=>n+' '+label+(n===1?'':'s');
const usd=c=>'$'+(c/100n).toLocaleString('en-US')+'.'+String(c%100n).padStart(2,'0');
const diff=c=>c<0n?'−'+usd(-c):c>0n?'+'+usd(c):usd(0n);
const cents=n=>BigInt(Math.round((n+Number.EPSILON)*100));
const label=i=>esc(tradeLabels[tradeOf(i)]||i.scope)+' · '+(Number.isFinite(i.quantity)?esc(i.quantity.toLocaleString('en-US',{maximumFractionDigits:2}))+' '+esc(itemUnit(i)):'Quantity pending');

// Index exact project matches once for the two-up detail and grouped tables.
// Neither an ambiguous line nor the same returning rate can enter totals twice.
export function bidMatrix(model,responses){
  const sheets=responses.map(({sheet})=>validateQuoteSheet(sheet));
  const requests=responses.map(r=>r.requested?new Set(r.requested):null);
  const rows=model.items.map(item=>({
    item,trade:tradeOf(item),target:{...item,override:null},
    reason:item.included?'Included elsewhere':item.requireSpec||item.referenceMismatch?'Confirm specification':
      item.partial?'Partial quantity':!Number.isFinite(item.quantity)||item.quantity<=0||
      !Number.isSafeInteger(Math.round(item.quantity*100))?'No usable quantity':'',
    flagged:Boolean(item.parts?.some(p=>p.flag)),ambiguous:new Set(),offers:sheets.map(()=>null)
  }));
  const byUnit=new Map(),inScope=new Set(),included=new Set();
  for(const row of rows){
    const key=row.item.scope+'/'+row.item.unit;
    if(!byUnit.has(key))byUnit.set(key,[]);
    byUnit.get(key).push(row);
  }
  const unused=sheets.map(()=>[]);
  for(const [n,sheet] of sheets.entries()){
    const requested=requests[n];
    if(requested)for(const key of requested)included.add(key);
    for(const rate of sheet.rates){
      const candidates=byUnit.get(rate.scope+'/'+rate.unit)||[];
      const matches=candidates.filter(row=>quoteMatch(rate,row.target)==='same');
      if(!requested){
        if(matches.length)for(const row of matches)inScope.add(row.trade);
        else inScope.add(rate.scope);
      }
      if(matches.length!==1||matches[0].reason){
        if(matches.length>1)for(const row of matches)row.ambiguous.add(n);
        unused[n].push(rate);continue;
      }
      const row=matches[0];
      if(row.offers[n]||row.ambiguous.has(n)){
        if(row.offers[n])unused[n].push(row.offers[n].rate);
        row.offers[n]=null;row.ambiguous.add(n);unused[n].push(rate);continue;
      }
      row.offers[n]={rate,cost:(cents(row.item.quantity)*cents(rate.rate)+50n)/100n};
    }
  }
  const current=rows.filter(row=>included.has(row.item.key)||inScope.has(row.trade));
  const trades=Object.keys(tradeLabels).filter(t=>current.some(row=>row.trade===t));
  return {sheets,rows,current,trades,unused,requests};
}
function pairReport(matrix,rows){
  const {sheets}=matrix;
  const coverage=[0,0],totals=[0n,0n],used=[new Set(),new Set()],matched=[],omitted=[];
  for(const {item,reason,offers,ambiguous,flagged} of rows){
    if(reason){omitted.push({item,reason});continue;}
    offers.forEach((reply,i)=>{if(reply)coverage[i]++;});
    if(!offers.every(Boolean)){
      const why=offers.map((r,n)=>r?'':letters[n]+(ambiguous.has(n)?' has multiple matches':' has no exact match')).filter(Boolean).join(' · ');
      const available=offers.flatMap((r,n)=>r?[{side:letters[n],row:r.rate}]:[]);
      omitted.push({item,reason:!available.length&&!ambiguous.size?'No exact match on either sheet':why,available});continue;
    }
    const costs=offers.map(({cost,rate},n)=>{used[n].add(rate);totals[n]+=cost;return cost;});
    matched.push({item,rows:offers.map(r=>r.rate),costs,delta:costs[1]-costs[0],flagged});
  }
  const mag=x=>x.delta<0n?-x.delta:x.delta;
  matched.sort((x,y)=>mag(x)===mag(y)?0:mag(x)>mag(y)?-1:1);
  omitted.sort((x,y)=>Number(Boolean(y.available?.length))-Number(Boolean(x.available?.length)));
  const unused=sheets.map((sheet,n)=>sheet.rates.filter(row=>!used[n].has(row)));
  return {matched,omitted,unused,coverage,totals,delta:totals[1]-totals[0]};
}
export function compareQuoteSheets(model,a,b){
  const matrix=bidMatrix(model,[{sheet:a},{sheet:b}]);
  return pairReport(matrix,matrix.rows);
}

// Only vendors with prices on this scope participate in the scope's
// intersection. A missing bid or an empty intersection never produces $0.
export function scopeComparison(matrix,trade){
  const rows=matrix.current.filter(row=>row.trade===trade);
  const coverage=matrix.sheets.map((_,i)=>rows.filter(row=>row.offers[i]).length);
  const participating=coverage.filter(Boolean).length;
  const common=rows.filter(row=>participating>=2&&row.offers.filter(Boolean).length===participating);
  const missing=rows.filter(r=>!common.includes(r));
  const totals=coverage.map((n,i)=>!n||!common.length?null:common.reduce((sum,row)=>sum+row.offers[i].cost,0n));
  return {rows,common,missing,totals,coverage};
}

export function quotePanel(ctx,model){
  return '<details class="qa-card" data-est-section="compare"><summary>Compare quotes</summary>'+
    '<div class="qc-panel"><p>Choose completed AcornDoor bid PDFs or JSON rate sheets. Compare prices on the same quantities without changing your estimate.</p>'+
    '<div class="qc-pair">'+letters.map((letter,n)=>
      '<div class="qc-card"><div class="qc-name"><span>'+letter+'</span><b data-qc-name>Quote '+letter+'</b></div>'+
      '<small data-qc-info>PDF up to 12 MB · JSON up to 320 KB</small>'+
      '<label class="qc-picker"><input type="file" accept=".pdf,application/pdf,.json,application/json" aria-label="Choose quote '+letter+'" data-qc-file="'+n+'"><span>Choose sheet</span></label>'+
      '<div data-qc-details></div><p role="alert" data-qc-error hidden></p></div>').join('')+'</div>'+
      '<div class="qc-multiple"><label class="qc-picker"><input type="file" data-qc-add multiple accept=".pdf,application/pdf,.json,application/json" aria-label="Add one or more vendor bids"><span>+ Add bids</span></label><small>Select several files together. Three or more bids open a comparison by scope.</small></div>'+
    '<p class="qc-warning" role="alert" data-qc-error-many hidden></p><div data-qc-other></div>'+
    '<label class="qc-filter" hidden>Scope<select data-qc-scope></select></label>'+
    '<div class="qc-status"><span role="status" data-qc-status>Files stay on this screen.</span><button type="button" hidden data-qc-reset>Clear all</button></div>'+
      '<div data-qc-output></div></div></details>';
}

const sheetOffer=(row,cost,n,item)=>'<div><small>'+letters[n]+' · '+esc(row.date)+'</small>'+
  '<b>'+usd(cost)+'</b><small>'+usd(cents(row.rate))+' / '+esc(itemUnit(item))+'</small><small>'+esc(row.spec)+'</small></div>';
function report({matched,omitted,unused,coverage,totals,delta},sameContractor,checks){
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
    '<small>'+label(item)+(flagged?' · <em>Plan flag</em>':'')+'</small><div class="qc-pair">'+rows.map((r,n)=>sheetOffer(r,costs[n],n,item)).join('')+'</div></article>').join('');
  const missing=omitted.length?'<details class="qc-gaps"'+(!matched.length?' open':'')+'><summary>Excluded project items · '+omitted.length+'</summary>'+
    omitted.map(({item,reason,available=[]})=>'<div class="qc-line"><b>'+esc(item.label)+'</b><small>'+label(item)+'</small>'+
      available.map(({row,side})=>'<small>'+side+' quoted '+usd(cents(row.rate))+' / '+esc(itemUnit(item))+' · '+esc(row.date)+'</small>').join('')+
      '<em>'+esc(reason)+'</em></div>').join('')+'</details>':'';
  const extra=unused.map((rows,n)=>!rows.length?'':'<details class="qc-gaps"><summary>Unused rates in '+letters[n]+' · '+rows.length+'</summary>'+
    rows.map(r=>'<div class="qc-line"><b>'+esc(r.spec)+'</b><small>'+esc(tradeLabels[r.scope])+' · '+usd(cents(r.rate))+' / '+esc(r.unit)+' · '+esc(r.date)+'</small></div>').join('')+'</details>').join('');
  return caution+coverageInfo+result+checks+missing+extra+(items?'<h4>Matched items</h4><p>Largest differences first. Each line shows B minus A.</p>'+items:'');
}

// Compare only vendors with a matched price on this trade. Scope answers and
// separate charges are disclosures, never new rates or subtotal adjustments.
function scopeChecks(replies,trade,coverage){
  const bids=replies.flatMap(({details},i)=>{
    if(!coverage[i])return [];
    const items=details?.conditions?.find(c=>c.trade===trade)?.items||[];
    return [{id:badge(i),plan:details?.plan?.trim()||'',items:new Map(items.map(item=>[item.label,item]))}];
  });
  if(bids.length<2)return '';
  const rows=[],notes=[];
  // Group equal answers so a fourth or fifth vendor never widens the panel.
  function row(label,values){
    const grouped=new Map();
    values.forEach((value,i)=>{
      if(!grouped.has(value))grouped.set(value,[]);
      grouped.get(value).push(bids[i].id);
    });
    rows.push('<div class="qc-check-row"><b>'+esc(label)+'</b><div>'+
      [...grouped].map(([value,ids])=>'<span><strong>'+ids.join(', ')+'</strong> '+esc(value)+'</span>').join('')+
      '</div></div>');
  }
  const plans=bids.map(b=>b.plan);
  if(new Set(plans).size>1)row('Plan reference',plans.map(p=>p||'Unconfirmed'));
  const labels=new Set(bids.flatMap(b=>[...b.items.keys()]));
  if(!labels.size&&(trade==='walk'||trade==='curb'))row('Inclusions',bids.map(()=>'Unconfirmed'));
  for(const label of labels){
    const answers=bids.map(b=>b.items.get(label));
    const choices=answers.map(item=>item?item.choice||'Unanswered':'Unconfirmed');
    const remarks=answers.map(item=>item?.note?.trim()||'');
    const included=choices.every(v=>v==='Included');
    if(included&&new Set(remarks).size===1)continue;
    row(included?label+' · Notes differ':label,choices);
    remarks.forEach((s,i)=>{
      if(s)notes.push('<div><b>'+bids[i].id+' · '+esc(label)+'</b> '+esc(s)+'</div>');
    });
  }
  if(!rows.length)return '';
  return '<section class="qc-checks"><strong>'+esc(tradeLabels[trade])+' · Verify before choosing</strong>'+
    rows.join('')+(notes.length?'<details><summary>Vendor notes ('+notes.length+')</summary>'+notes.join('')+'</details>':'')+
    '<small>Confirm the same work and plan version with each vendor. Subtotals exclude separate charges.</small></section>';
}

function groupedReport(matrix,scope,replies){
  const {sheets,trades}=matrix;
  const entry=(i)=>badge(i)+' · '+esc(sheets[i].contractor);
  const groups=(scope?[scope]:trades).map(trade=>{
    const {rows,common,missing,totals,coverage}=scopeComparison(matrix,trade);
    function explain(lines){
      return lines.map(({item,offers,flagged,reason,ambiguous})=>
        '<article class="qc-line"><b>'+esc(item.label)+'</b><small>'+label(item)+(flagged?' · <em>Plan flag</em>':'')+'</small>'+
        (reason?'<em>'+esc(reason)+'</em>':offers.map((offer,i)=>
          '<div class="qc-amount"><span>'+entry(i)+'</span>'+(offer?
            '<b>'+usd(cents(offer.rate.rate))+' / '+esc(itemUnit(item))+' · '+usd(offer.cost)+'</b>':
            '<em>'+(ambiguous.has(i)?'Multiple matches':matrix.requests[i]&&!matrix.requests[i].has(item.key)?
              'Outside this bid sheet':'No matching price')+'</em>')+'</div>').join(''))+'</article>'
      ).join('');
    }
    const table=sheets.map((_,i)=>'<div class="qc-matrix-row" role="row"><b role="cell">'+entry(i)+'</b>'+
      '<span role="cell">'+coverage[i]+' / '+rows.length+'</span><strong role="cell">'+(totals[i]===null?'—':usd(totals[i]))+'</strong></div>').join('');
    return '<section class="qc-scope-card" data-qc-trade="'+trade+'"><h4>'+esc(tradeLabels[trade])+'</h4>'+
      '<p>'+(common.length?common.length+' of '+rows.length+' lines in each subtotal.':'No shared pricing across two or more vendors.')+'</p>'+
      '<div class="qc-matrix" role="table" aria-label="'+esc(tradeLabels[trade])+' bid comparison">'+
      '<div class="qc-matrix-row" role="row"><span role="columnheader">Vendor</span><span role="columnheader">Priced</span><span role="columnheader">Shared subtotal</span></div>'+table+'</div>'+
      scopeChecks(replies,trade,coverage)+
      (missing.length?'<details class="qc-gaps"><summary>Outside subtotals · '+missing.length+'</summary>'+explain(missing)+'</details>':'')+
      (common.length?'<details class="qc-gaps"><summary>Shared lines · '+common.length+'</summary>'+explain(common)+'</details>':'')+'</section>';
  }).join('');
  const repeats=new Set(sheets.map(s=>s.contractor.toLowerCase())).size<sheets.length;
  const leftovers=matrix.unused.map((list,i)=>list.length?'<details class="qc-gaps"><summary>'+entry(i)+' · '+list.length+' unused rates</summary>'+
    list.map(r=>'<div class="qc-line">'+esc(r.spec)+' · '+usd(cents(r.rate))+' / '+esc(r.unit)+'</div>').join('')+'</details>':'').join('');
  return (repeats?'<p class="qc-warning">More than one bid names the same contractor. Check dates and revisions.</p>':'')+
    '<p>Each subtotal covers only the lines priced by every vendor bidding that scope. A dash means no comparison. Check exclusions and gaps before choosing a vendor.</p>'+
    (groups||'<p class="qc-warning">No matching project scopes.</p>')+leftovers;
}

export function bindQuotePanel(root,ctx,model){
  const host=root.querySelector('[data-est-section="compare"]');
  if(!host)return;
  const nodes=key=>[...host.querySelectorAll('[data-qc-'+key+']')],node=key=>nodes(key)[0];
  const inputs=nodes('file'),cards=[null,null],versions=[0,0],extras=[];
  const received=nodes('details'),names=nodes('name'),infos=nodes('info'),errors=nodes('error');
  const status=node('status'),reset=node('reset'),out=node('output'),scope=node('scope'),add=node('add');
  const other=node('other'),error=node('error-many');
  const live=()=>root.contains(host)&&ctx.isCurrent?.()!==false;
  let matrix=null,batch=0;
  function setCard(n,reply){
    cards[n]=reply;
    inputs[n].value='';errors[n].hidden=true;errors[n].textContent='';
    names[n].textContent=reply?reply.sheet.contractor:'Quote '+letters[n];
    infos[n].textContent=reply?count(reply.sheet.rates.length,'rate')+' · '+reply.filename:'PDF up to 12 MB · JSON up to 320 KB';
    received[n].innerHTML=returnSummary(reply?.details);
    inputs[n].nextElementSibling.textContent=reply?'Change sheet':'Choose sheet';
  }
  function reportSelection(){
    out.replaceChildren();
    if(!matrix)return;
    if(matrix.sheets.length>2){
      status.textContent=count(matrix.sheets.length,'bid')+' loaded';
      out.innerHTML=groupedReport(matrix,scope.value,[...cards,...extras]);
      return;
    }
    const rows=scope.value?matrix.current.filter(row=>row.trade===scope.value):matrix.current;
    const result=pairReport(matrix,rows);
    if(scope.value){
      result.unused=matrix.unused;
      // Show all unmatched prices separately from those outside this scope.
      result.unused=result.unused.map(list=>list.filter(r=>r.scope===scope.value));
    }
    status.textContent=result.matched.length+' of '+rows.length+' items compared';
    const checks=(scope.value?[scope.value]:matrix.trades).map(trade=>
      scopeChecks(cards,trade,scopeComparison(matrix,trade).coverage)).join('');
    out.innerHTML=report(result,cards[0].sheet.contractor.toLowerCase()===cards[1].sheet.contractor.toLowerCase(),checks);
  }
  function update(){
    matrix=null;out.replaceChildren();
    reset.hidden=!cards.some(Boolean)&&!extras.length;
    scope.parentElement.hidden=true;
    other.innerHTML=extras.map((reply,i)=>
      '<div class="qc-extra"><div><b>'+badge(i+2)+' · '+esc(reply.sheet.contractor)+'</b><small>'+
      count(reply.sheet.rates.length,'rate')+' · '+esc(reply.filename)+'</small></div>'+
      '<button type="button" data-qc-remove="'+i+'" aria-label="Remove '+esc(reply.sheet.contractor)+'">Remove</button>'+
      returnSummary(reply.details)+'</div>').join('');
    if(!cards.every(Boolean)){
      status.textContent=cards.some(Boolean)||extras.length?'Choose quote '+letters[cards[0]?1:0]+' to compare.':'Bids stay on this screen.';
      return;
    }
    if(ctx.checkingPlan){status.textContent='Wait for the plan quantities to finish loading.';return;}
    matrix=bidMatrix(model,[...cards,...extras]);
    const old=scope.value;
    scope.replaceChildren(new Option('All returned scopes',''),...matrix.trades.map(t=>new Option(tradeLabels[t],t)));
    if(matrix.trades.includes(old)&&matrix.trades.length>1)scope.value=old;
    scope.parentElement.hidden=matrix.trades.length<2;
    reportSelection();
  }
  scope.onchange=reportSelection;
  other.onclick=e=>{
    const b=e.target.closest('[data-qc-remove]');if(!b)return;
    extras.splice(Number(b.dataset.qcRemove),1);update();
  };
  function lock(busy){
    add.disabled=busy;
    for(const input of inputs)input.disabled=busy;
  }
  reset.onclick=()=>{
    batch++;lock(false);
    for(const i of [0,1]){versions[i]++;setCard(i,null);}
    extras.length=0;error.textContent='';error.hidden=true;scope.value='';
    update();inputs[0].focus();
  };
  const problem=e=>e instanceof SyntaxError?'Choose an AcornDoor PDF or valid rate sheet JSON.':e.message;
  inputs.forEach((input,n)=>{
    input.onchange=async()=>{
      const file=input.files?.[0];
      if(!file)return;
      const v=++versions[n];
      setCard(n,null);update();reset.hidden=false;
      infos[n].textContent='Reading sheet…';status.textContent='Checking quote '+letters[n]+'…';
      try{
        const reply=await readContractorFile(file,model);
        if(v!==versions[n]||!live())return;
        setCard(n,{...reply,filename:file.name});
      }catch(err){
        if(v!==versions[n]||!live())return;
        setCard(n,null);errors[n].textContent=problem(err);errors[n].hidden=false;
      }
      update();
    };
  });
  add.onchange=async()=>{
    const files=[...add.files];add.value='';
    if(!files.length)return;
    const id=++batch,failures=[];
    lock(true);error.textContent='';error.hidden=true;reset.hidden=false;
    for(const [i,file] of files.entries()){
      status.textContent='Checking file '+(i+1)+' of '+files.length+'…';
      try{
        const parsed=await readContractorFile(file,model);
        if(id!==batch||!live())return;
        const reply={...parsed,filename:file.name};
        const duplicate=[...cards,...extras].some(old=>old&&JSON.stringify(old.sheet)===JSON.stringify(reply.sheet)&&
          JSON.stringify(old.details)===JSON.stringify(reply.details));
        if(duplicate){failures.push(file.name+' · Already loaded');continue;}
        const n=cards.indexOf(null);
        if(n<0)extras.push(reply);
        else {versions[n]++;setCard(n,reply);}
      }catch(e){
        if(id!==batch||!live())return;
        failures.push(file.name+' · '+problem(e));
      }
    }
    lock(false);error.textContent=failures.join('\n');error.hidden=!failures.length;update();
  };
}
