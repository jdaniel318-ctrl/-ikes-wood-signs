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
    '<div class="qc-panel"><p data-qc-intro>Choose completed AcornDoor bid PDFs or JSON rate sheets. Changes stay in this comparison and clear on reload.</p>'+
    '<div class="qc-pair">'+letters.map((letter,n)=>
      '<div class="qc-card"><div class="qc-name"><span>'+letter+'</span><b data-qc-name>Quote '+letter+'</b></div>'+
      '<small data-qc-info>PDF up to 12 MB · JSON up to 320 KB</small>'+
      '<label class="qc-picker"><input type="file" accept=".pdf,application/pdf,.json,application/json" aria-label="Choose quote '+letter+'" data-qc-file="'+n+'"><span>Choose sheet</span></label>'+
      '<p role="alert" data-qc-error hidden></p></div>').join('')+'</div>'+
      '<div class="qc-tools"><div class="qc-multiple"><label class="qc-picker"><input type="file" data-qc-add multiple accept=".pdf,application/pdf,.json,application/json" aria-label="Add one or more vendor bids"><span>+ Add bids</span></label></div>'+
    '<label class="qc-filter" hidden>Scope<select data-qc-scope></select></label>'+
    '<button type="button" hidden data-qc-reset>Clear all</button></div><p class="qc-warning" role="alert" data-qc-error-many hidden></p><div data-qc-other></div><div class="qc-status"><span role="status" data-qc-status>Choose one or more bids. Three or more are compared by scope.</span></div>'+
      '<div data-qc-output></div><div data-qc-terms></div></div></details>';
}

// A returned bid owns its adjustments for the lifetime of the comparison.
// There is no path from these amounts to the price book or project record.
export function adjustmentCents(text){
  const raw=String(text??'').trim().replace(/^\$\s*/,'');
  if(!/^(?:(?:\d{1,12}|\d{1,3}(?:,\d{3}){1,3})(?:\.\d{1,2})?|\.\d{1,2})$/.test(raw))return null;
  const [whole,fraction='']=raw.replaceAll(',','').split('.');
  return BigInt(whole||'0')*100n+BigInt(fraction.padEnd(2,'0'));
}

// Only propose an explicit single dollar amount on a separate-cost row.
// Never scan qualifications, append a rate, or infer a price from an exclusion.
export function suggestedAddition(item){
  if(item?.choice!=='Separate')return null;
  const note=(item.note||'').trim();
  const match=/^(?:add\s+)?(\$\s*[\d,.]+)(?:\s+(?:once|lump sum|total)(?:\s+for\s+[a-z &'-]+)?)?$/i.exec(note);
  if(!match||/\b(?:each|per|plus|excluding|except|unit|daily|weekly|monthly|or|if)\b/i.test(note))return null;
  const value=adjustmentCents(match[1]);
  return value&&value>0n?value:null;
}

export function reviewScope(replies,trade,stats,book){
  const {coverage,totals,missing}=stats;
  const bids=replies.flatMap((reply,i)=>{
    if(!coverage[i])return [];
    const details=reply.details;
    const items=details?.conditions?.find(c=>c.trade===trade)?.items||[];
    return [{reply,i,plan:details?.plan?.trim()||'',items:new Map(items.map(item=>[item.label,item]))}];
  });
  const rows=[],actions=[],warnings=[];
  const unknown=new Set();
  const review={trade,rows,actions,warnings,unknown};
  if(bids.length<2)return review;
  const complete=!missing.length&&bids.every(b=>totals[b.i]!==null);
  const plans=bids.map(b=>b.plan);
  if(new Set(plans).size>1)warnings.push('Check plan references. '+bids.map(b=>badge(b.i)+' · '+(b.plan||'Unconfirmed')).join(' / '));
  const labels=new Set(bids.flatMap(b=>[...b.items.keys()]));
  if(!labels.size&&(trade==='walk'||trade==='curb')){
    warnings.push('Check inclusions with the bidders. Scope answers are unavailable.');
    bids.forEach(b=>unknown.add(b.i));
  }
  for(const label of labels){
    const answers=bids.map(({i,items,reply})=>{
      const item=items.get(label);
      const choice=item?item.choice||'Unanswered':'Unconfirmed';
      if(choice!=='Included'&&(!complete||!['Separate','Excluded'].includes(choice)))unknown.add(i);
      const answer={i,choice,note:item?.note?.trim()||''};
      if(complete&&(choice==='Separate'||choice==='Excluded')){
        if(!book.has(reply))book.set(reply,new Map());
        const ledger=book.get(reply),key=trade+'/'+label;
        if(!ledger.has(key)){
          const suggestion=suggestedAddition(item);
          ledger.set(key,{value:null,draft:suggestion===null?'':usd(suggestion).slice(1),suggestion});
        }
        const state=ledger.get(key);
        answer.action={i,label,trade,state};
        actions.push(answer.action);
      }
      return answer;
    });
    if(answers.every(a=>a.choice==='Included'&&a.note===answers[0].note))continue;
    rows.push({label,answers});
  }
  if(rows.length&&!complete)warnings.push('Some lines are missing. Compare a complete scope before adding costs.');
  return review;
}

function adjustments(totals,reviews){
  const adds=totals.map(()=>0n),pending=totals.map(()=>0);
  for(const {actions} of reviews)for(const {i,state} of actions){
    if(state.value===null)pending[i]++;
    else adds[i]+=state.value;
  }
  const unknown=totals.map((_,i)=>reviews.some(r=>r.unknown.has(i)));
  const adjusted=totals.map((n,i)=>n===null||pending[i]||unknown[i]?null:n+adds[i]);
  return {adds,adjusted,pending,unknown,left:pending.reduce((n,k)=>n+k,0)};
}
const lower=(delta,preview=false)=>{
  const who=delta>0n?'A':'B';
  return delta===0n?(preview?'The bids would tie':'The bids are tied'):
    who+(preview?' would be ':' is ')+usd(delta<0n?-delta:delta)+' lower';
};
const bidChip=i=>'<span class="qc-badge" data-party="'+i+'">'+badge(i)+'</span>';
function reviewMarkup(review,actions){
  const {trade,rows,warnings}=review;
  if(!rows.length&&!warnings.length)return '';
  const resolved=!warnings.length&&rows.length&&rows.every(row=>row.answers.every(a=>
    a.choice==='Included'||a.action?.state.value!=null)&&row.answers.some(a=>a.action));
  const body=rows.map(({label,answers})=>'<div class="qc-issue"><b>'+esc(label)+'</b>'+
    answers.map(({i,choice,note,action})=>{
      let control='';
      if(action){
        const {value,draft,suggestion}=action.state;
        const index=actions.push(action)-1,ref=esc('Bid '+badge(i)+' '+tradeLabels[trade]+' '+label);
        control=value===null?
          '<div class="qc-edit"><span class="qc-dollars"><span aria-hidden="true">$</span><input type="text" autocomplete="off" inputmode="decimal" placeholder="Amount" data-qc-amount="'+index+'" aria-label="'+ref+' one-time addition in dollars" value="'+esc(draft)+'"></span>'+
          '<button type="button" data-qc-confirm="'+index+'" aria-label="Confirm '+ref+' amount">Confirm</button></div>'+
          '<small class="qc-feedback" role="alert" hidden></small>':
          '<div class="qc-edit"><strong>'+(value?'+'+usd(value):'No extra cost')+'</strong><button type="button" data-qc-undo="'+index+'" aria-label="Undo '+ref+' amount">Undo</button></div>';
        if(suggestion!==null&&value===null)control='<small class="qc-suggest"'+(adjustmentCents(draft)===suggestion?'':' hidden')+'>Suggested from '+badge(i)+'’s note</small>'+control;
      }
      return '<div class="qc-answer">'+bidChip(i)+'<div class="qc-fact"><b>'+esc(choice)+'</b>'+
        (note?'<span>'+esc(note)+'</span>':'')+'</div>'+(control?'<div class="qc-control">'+control+'</div>':'')+'</div>';
    }).join('')+'</div>').join('');
  const help=review.actions.some(a=>a.state.value===null)?
    '<small class="qc-guidance">Confirm a one-time cost for the matched work. Enter $0 if already covered. Count shared costs once.</small>':'';
  return '<section class="qc-checks'+(resolved?' qc-reviewed':'')+'"><div class="qc-check-title"><strong>'+esc(tradeLabels[trade])+'</strong>'+
    '<span>'+(resolved?'Costs reviewed':'Verify before choosing')+'</span></div>'+
    warnings.map(w=>'<p>'+esc(w)+'</p>').join('')+body+help+'</section>';
}

function pairOverview({totals,matched,omitted,unused},reviews,sameContractor){
  const {adds,pending,adjusted,left,unknown}=adjustments(totals,reviews);
  const changed=reviews.some(r=>r.actions.some(a=>a.state.value!==null));
  const delta=totals[1]-totals[0];
  const incomplete=omitted.length||unused.some(list=>list.length)||sameContractor||unknown.some(Boolean)||reviews.some(r=>r.warnings.length);
  const difference=adjusted.includes(null)?null:adjusted[1]-adjusted[0];
  const flagCount=matched.filter(row=>row.flagged).length;
  const title=left?'Review '+count(left,'extra cost'):incomplete?'Check scope coverage':lower(difference);
  const original=delta===0n?'Bids tied':(delta>0n?'A':'B')+' by '+usd(delta<0n?-delta:delta);
  const sub=!incomplete&&(left||changed)?'Before extras · '+original:'Matched work only';
  const line=(name,values,cls='')=>'<div class="qc-ledger-row '+cls+'"><span>'+name+'</span>'+values.map(v=>'<b>'+v+'</b>').join('')+'</div>';
  const parts=reviews.flatMap(r=>r.actions);
  const draft=left===1&&!incomplete?parts.find(a=>a.state.value===null):null;
  let projected='';
  if(draft){
    const idx=parts.indexOf(draft),base=delta+adds[1]-adds[0];
    projected='<div class="qc-preview" data-qc-preview="'+idx+'" data-base="'+base+'" data-sign="'+(draft.i?1:-1)+'" hidden></div>';
  }
  return '<section class="qc-result" aria-label="Comparison of matched bids" aria-live="polite">'+
    '<div class="qc-heading"><strong>'+title+'</strong><span>'+sub+'</span></div>'+
    line('Matched subtotal',letters.map((l,i)=>'Bid '+l+' · '+usd(totals[i])),'qc-base')+
    (left||changed?line('Extras',adds.map((n,i)=>unknown[i]?(n?diff(n)+' + unknown':'Unconfirmed'):pending[i]?(n?diff(n)+' + pending':'Pending'):diff(n))):'')+
    (changed||left?line('Adjusted total',adjusted.map(n=>n===null?'—':usd(n)),'qc-adjusted'):'')+
    (incomplete&&difference!==null?'<small>Difference on matched work only · B minus A '+diff(difference)+'</small>':'')+
    projected+'</section>'+
    '<div class="qc-caption"><small>Comparison only · Your estimate stays unchanged.</small>'+
    (flagCount?'<span>'+count(flagCount,'flagged item')+'</span>':'')+'</div>';
}

function planFlag(item,books){
  const notes=new Set();
  for(const {flag,street} of item.parts||[]){
    if(!flag)continue;
    const check=books?.[item.scope]?.checks?.find(c=>c.title===flag&&(!c.street||c.street===street));
    const pages=check?.sheets?.map(p=>'C-'+p).join(', ');
    const heading=[pages,street,flag].filter(Boolean).join(' · ');
    notes.add('<small><b>'+esc(heading)+'</b>'+(check?.body?'<br>'+esc(check.body):'')+'</small>');
  }
  return notes.size?'<details class="qc-plan"><summary>Plan flag</summary>'+[...notes].join('')+'</details>':'';
}
function pairedLines(matched,books){
  if(!matched.length)return '';
  const header='<div class="qc-table-head" role="row">'+['Matched work','Bid A','Bid B','B minus A'].map(t=>'<b role="columnheader">'+t+'</b>').join('')+'</div>';
  const body=matched.map(({item,rows,costs,delta,flagged})=>{
    const flag=flagged?planFlag(item,books):'';
    return '<div class="qc-table-line" role="row"><div role="cell"><b>'+esc(item.label)+'</b><small>'+label(item)+'</small>'+flag+'</div>'+
      rows.map((r,n)=>'<div role="cell"><span class="qc-mobile">'+letters[n]+' · </span><b>'+usd(costs[n])+'</b><small>'+usd(cents(r.rate))+' / '+esc(itemUnit(item))+'</small><small>'+esc(r.date)+'</small>'+
      (r.spec!==item.label?'<small>'+esc(r.spec)+'</small>':'')+'</div>').join('')+
      '<div role="cell"><span class="qc-mobile">B − A </span><b>'+diff(delta)+'</b></div></div>';
  }).join('');
  return '<div class="qc-table" role="table" aria-label="Matched line prices">'+header+body+'</div>';
}

function report(result,sameContractor,reviews,actions,terms,books){
  const {matched,omitted,unused}=result;
  const caution=sameContractor?'<p class="qc-warning">Both sheets name the same contractor. Check the files and quote dates.</p>':'';
  const totals=matched.length?pairOverview(result,reviews,sameContractor):
    '<p class="qc-warning">No comparable items. Check the scope, unit, specification and quantities.</p>';
  const checks=reviews.map(r=>reviewMarkup(r,actions)).join('');
  const missing=omitted.length?'<details class="qc-gaps"'+(!matched.length?' open':'')+'><summary>Excluded project items · '+omitted.length+'</summary>'+
    omitted.map(({item,reason,available=[]})=>'<div class="qc-line"><b>'+esc(item.label)+'</b><small>'+label(item)+'</small>'+
      available.map(({row,side})=>'<small>'+side+' quoted '+usd(cents(row.rate))+' / '+esc(itemUnit(item))+' · '+esc(row.date)+'</small>').join('')+
      '<em>'+esc(reason)+'</em></div>').join('')+'</details>':'';
  const extra=unused.map((rows,n)=>!rows.length?'':'<details class="qc-gaps"><summary>Unused rates in '+letters[n]+' · '+rows.length+'</summary>'+
    rows.map(r=>'<div class="qc-line"><b>'+esc(r.spec)+'</b><small>'+esc(tradeLabels[r.scope])+' · '+usd(cents(r.rate))+' / '+esc(r.unit)+' · '+esc(r.date)+'</small></div>').join('')+'</details>').join('');
  return caution+totals+checks+missing+extra+terms+pairedLines(matched,books)+
    (matched.length?'<small class="qc-foot">Uses shared quantities only. Check exclusions, plans and timing before awarding work. Allowances and unmatched lines are excluded.</small>':'');
}

// Each trade uses its own set of common items when comparing three or more bids.
function groupedReport(matrix,scope,replies,book,actions,books){
  const {sheets,trades}=matrix;
  const entry=(i)=>badge(i)+' · '+esc(sheets[i].contractor);
  const groups=(scope?[scope]:trades).map(trade=>{
    const {rows,common,missing,totals,coverage}=scopeComparison(matrix,trade);
    function explain(lines){
      return lines.map(({item,offers,flagged,reason,ambiguous})=>
        '<article class="qc-line"><b>'+esc(item.label)+'</b><small>'+label(item)+'</small>'+(flagged?planFlag(item,books):'')+
        (reason?'<em>'+esc(reason)+'</em>':offers.map((offer,i)=>
          '<div class="qc-amount"><span>'+entry(i)+'</span>'+(offer?
            '<b>'+usd(cents(offer.rate.rate))+' / '+esc(itemUnit(item))+' · '+usd(offer.cost)+'</b><small>'+esc(offer.rate.date)+'</small>':
            '<em>'+(ambiguous.has(i)?'Multiple matches':matrix.requests[i]&&!matrix.requests[i].has(item.key)?
              'Outside this bid sheet':'No matching price')+'</em>')+'</div>').join(''))+'</article>'
      ).join('');
    }
    const review=reviewScope(replies,trade,{coverage,totals,missing},book);
    const {adds,adjusted,pending,unknown}=adjustments(totals,[review]);
    const level=review.actions.length>0;
    const table=sheets.map((_,i)=>'<div class="qc-matrix-row" role="row"><b role="cell">'+entry(i)+'</b>'+
      '<span role="cell">'+coverage[i]+' / '+rows.length+'</span><strong role="cell">'+
      (totals[i]===null?'—':level?
        '<small>'+usd(totals[i])+(adds[i]?' '+diff(adds[i]):'')+'</small>'+(unknown[i]?'Unconfirmed':pending[i]?'Pending':usd(adjusted[i])):usd(totals[i]))+
      '</strong></div>').join('');
    return '<section class="qc-scope-card" data-qc-trade="'+trade+'"><h4>'+esc(tradeLabels[trade])+'</h4>'+
      '<p>'+(common.length?common.length+' of '+rows.length+' lines in each subtotal.':'No shared pricing across two or more vendors.')+'</p>'+
      '<div class="qc-matrix" role="table" aria-label="'+esc(tradeLabels[trade])+' bid comparison">'+
      '<div class="qc-matrix-row" role="row"><span role="columnheader">Vendor</span><span role="columnheader">Priced</span><span role="columnheader">'+(level?'Adjusted total':'Shared subtotal')+'</span></div>'+table+'</div>'+
      reviewMarkup(review,actions)+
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
  const names=nodes('name'),infos=nodes('info'),errors=nodes('error');
  const status=node('status'),reset=node('reset'),out=node('output'),scope=node('scope'),add=node('add');
  const other=node('other'),error=node('error-many');
  const live=()=>root.contains(host)&&ctx.isCurrent?.()!==false;
  let matrix=null,batch=0,actions=[];
  const book=new WeakMap();
  function setCard(n,reply){
    if(cards[n])book.delete(cards[n]);
    cards[n]=reply;
    inputs[n].value='';errors[n].hidden=true;errors[n].textContent='';
    names[n].textContent=reply?reply.sheet.contractor:'Quote '+letters[n];
    infos[n].textContent=reply?count(reply.sheet.rates.length,'rate')+' · '+reply.filename:'PDF up to 12 MB · JSON up to 320 KB';
    inputs[n].nextElementSibling.textContent=reply?'Change sheet':'Choose sheet';
  }
  function termsOf(replies){
    const details=replies.map(({details,sheet},i)=>details?
      '<div><b>'+badge(i)+' · '+esc(sheet.contractor)+'</b>'+returnSummary(details)+'</div>':'').join('');
    return details?'<details class="qc-terms"><summary>Schedules, exclusions &amp; vendor notes</summary><div class="qc-pair">'+details+'</div></details>':'';
  }
  function preview(){
    const panel=node('preview');
    if(!panel)return;
    const action=actions[Number(panel.dataset.qcPreview)];
    const amount=adjustmentCents(action.state.draft);
    panel.hidden=amount===null;
    panel.textContent=amount===null?'':'If you confirm '+usd(amount)+' for '+badge(action.i)+', '+lower(BigInt(panel.dataset.base)+BigInt(panel.dataset.sign)*amount,true).replace(/^The /,'the ')+'.';
  }
  function reportSelection(){
    actions=[];out.replaceChildren();
    if(!matrix)return;
    const replies=[...cards,...extras],terms=termsOf(replies);
    if(matrix.sheets.length>2){
      status.textContent=count(matrix.sheets.length,'bid')+' loaded · Costs stay in this comparison';
      out.innerHTML=groupedReport(matrix,scope.value,replies,book,actions,ctx.books)+terms;
      return;
    }
    const rows=scope.value?matrix.current.filter(row=>row.trade===scope.value):matrix.current;
    const result=pairReport(matrix,rows);
    if(scope.value){
      result.unused=matrix.unused.map(list=>list.filter(r=>r.scope===scope.value||rows.some(x=>x.item.scope===r.scope)));
    }
    status.textContent=result.matched.length+' of '+rows.length+' items compared';
    const reviews=(scope.value?[scope.value]:matrix.trades).map(trade=>
      reviewScope(cards,trade,scopeComparison(matrix,trade),book));
    out.innerHTML=report(result,cards[0].sheet.contractor.toLowerCase()===cards[1].sheet.contractor.toLowerCase(),reviews,actions,terms,ctx.books);
    preview();
  }
  function setDraft(input){
    const action=actions[Number(input.dataset.qcAmount)];
    if(!action)return;
    action.state.draft=input.value;
    input.removeAttribute('aria-invalid');
    const control=input.closest('.qc-control');
    const suggestion=control.querySelector('.qc-suggest');
    if(suggestion)suggestion.hidden=action.state.suggestion!==adjustmentCents(input.value);
    control.querySelector('.qc-feedback').hidden=true;
    preview();
  }
  out.oninput=e=>{if(e.target.matches('[data-qc-amount]'))setDraft(e.target);};
  out.onkeydown=e=>{
    if(e.key==='Enter'&&e.target.matches('[data-qc-amount]')){
      e.preventDefault();e.target.closest('.qc-edit').querySelector('button').click();
    }
  };
  out.onclick=e=>{
    const button=e.target.closest('[data-qc-confirm],[data-qc-undo]');
    if(!button||!live()||!matrix||!out.contains(button))return;
    const undo=button.hasAttribute('data-qc-undo');
    const id=Number(undo?button.dataset.qcUndo:button.dataset.qcConfirm);
    const action=actions[id];
    if(!action)return;
    if(undo)action.state.value=null;
    else{
      const control=button.closest('.qc-control'),input=control.querySelector('input');
      setDraft(input);
      const amount=adjustmentCents(input.value);
      if(amount===null){
        const alert=control.querySelector('.qc-feedback');
        alert.textContent='Enter a cost of $0 or more with up to two decimal places.';
        alert.hidden=false;input.setAttribute('aria-invalid','true');input.focus();return;
      }
      action.state.value=amount;
    }
    const expanded=[...out.querySelectorAll('details')].map(d=>d.open);
    reportSelection();
    out.querySelectorAll('details').forEach((d,n)=>{d.open=Boolean(expanded[n]);});
    const next=out.querySelector('[data-qc-'+(undo?'amount':'undo')+'="'+id+'"]');
    next?.focus({preventScroll:true});
    if(undo)next?.select();
    else{
      const target=next?.closest('.qc-scope-card')||out.querySelector('.qc-result');
      if(target&&target.getBoundingClientRect().top<0)target.scrollIntoView({block:'start'});
    }
  };
  function update(){
    matrix=null;actions=[];out.replaceChildren();
    node('intro').hidden=cards.every(Boolean);
    node('terms').innerHTML=cards.every(Boolean)?'':termsOf([...cards,...extras].map(r=>r||{}));
    reset.hidden=!cards.some(Boolean)&&!extras.length;
    scope.parentElement.hidden=true;
    other.innerHTML=extras.map((reply,i)=>
      '<div class="qc-extra"><div><b>'+badge(i+2)+' · '+esc(reply.sheet.contractor)+'</b><small>'+
      count(reply.sheet.rates.length,'rate')+' · '+esc(reply.filename)+'</small></div>'+
      '<button type="button" data-qc-remove="'+i+'" aria-label="Remove '+esc(reply.sheet.contractor)+'">Remove</button>'+
      '</div>').join('');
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
