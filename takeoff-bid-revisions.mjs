// Project-owned, immutable estimate comparisons. Only pricing evidence is retained.
const esc = value => String(value ?? '').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const string = value => value == null ? '' : String(value);
const number = value => typeof value==='number' && Number.isFinite(value) ? value : null;
const currency = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const units = new Intl.NumberFormat('en-US',{maximumFractionDigits:2});
const money = cents => cents == null ? '—' : currency.format(cents/100);
const signed = cents => cents == null ? '—' : cents<0 ? '−'+money(-cents) : cents>0 ? '+'+money(cents) : money(0);
const costValue = (value,unit) => value==null?'Pending':units.format(value)+(unit?' '+unit:'');
const chosen = new WeakMap();
const codepointSort = (a,b) => a<b?-1:a>b?1:0;
function stateOf(line){
  if(line.included)return 'Included elsewhere';
  if(line.quantity==null)return 'Quantity pending';
  if(line.rate==null)return 'Unpriced';
  return line.partial?'Partial quantity':'Priced';
}
function sourceField(override,reference,field,alternative) {
  if(override)return string(override[field]);
  return string(reference?.[alternative||field]);
}
function projectLine(item){
  const o=item.override, ref=item.benchmark;
  const places=new Map(), flags=new Set();
  for(const p of item.parts||[]){
    const location=string(p.street)||'Job-wide';
    const at=places.get(location)||{street:location,hundredths:0,cents:null};
    at.hundredths+=Math.round((number(p.quantity)??0)*100);
    if(number(p.cents)!=null)at.cents=(at.cents??0)+p.cents;
    places.set(location,at);
    if(p.flag)flags.add(string(p.flag));
  }
  return {key:string(item.key),label:string(item.label),scope:string(item.scope),unit:string(item.unit),
    quantity:number(item.quantity),rate:number(item.rate),cents:number(item.cents),
    included:Boolean(item.included),partial:Boolean(item.partial),provisionalCents:number(item.provisionalCents)??0,
    note:string(item.note),basis:item.included?'Included elsewhere':o?(['contractor-quote','contractor-sheet'].includes(o.origin)?'Contractor quote':'Project rate'):ref?'Public reference':'',
    source:sourceField(o,ref,'source','title'),date:sourceField(o,ref,'date'),
    spec:string(o?.quoteSpec),rateNote:o?'':string(ref?.note),url:sourceField(o,ref,'url'),flags:[...flags].sort(codepointSort),
    allocations:[...places.values()].sort((a,b)=>codepointSort(a.street,b.street))};
}
function allowanceLine(a){
  return {key:'allowance:'+a.key,label:string(a.label),scope:'allowance',unit:string(a.unit),
    quantity:number(a.quantity),rate:number(a.rate),cents:number(a.cents),included:false,partial:false,
    provisionalCents:0,note:'Job-wide',basis:'Job allowance',source:'',date:'',spec:'',rateNote:'',url:'',flags:[],allocations:[]};
}
export function estimateSnapshot(model){
  const lines=(model.items||[]).map(projectLine);
  for(const a of model.allowances?.rows||[])if(a.enabled)lines.push(allowanceLine(a));
  return {version:1,totalCents:model.priced?number(model.totalCents):null,unpriced:model.unpriced||0,
    pending:model.pending||0,provisionalCents:number(model.provisionalCents)??0,items:lines};
}
function equalField(a,b,key){
  if(key==='allocations'){
    // A new unit price changes each street's dollars even when its measured share is identical.
    const shares=x=>x.allocations.map(p=>[p.street,p.hundredths]);
    return JSON.stringify(shares(a))===JSON.stringify(shares(b));
  }
  return JSON.stringify(a[key])===JSON.stringify(b[key]);
}
export function compareEstimateSnapshots(frozen,now){
  const old=new Map(frozen.items.map(l=>[l.key,l]));
  const latest=new Map(now.items.map(l=>[l.key,l]));
  const definitions=[
    ['Description',['label','scope']],['Quantity',['quantity','unit']],
    ['Unit price',['rate']],['Extension',['cents']],['Coverage',['included','partial']],
    ['Rate source',['basis','source','date','url','spec','rateNote']],['Quantity basis',['note']],
    ['Plan flags',['flags']],['Street allocation',['allocations']]
  ];
  const changes=[];
  for(const key of new Set([...latest.keys(),...old.keys()])){
    const before=old.get(key)||null, after=latest.get(key)||null;
    const fields=before&&after?definitions.filter(([,keys])=>keys.some(k=>!equalField(before,after,k))).map(([name])=>name):[];
    if(before&&after&&!fields.length)continue;
    const kind=before?after?'Changed':'Removed':'Added';
    // A blank extension contributes nothing to the priced subtotal. Preserve its blank state in both columns.
    const delta=before?.cents==null&&after?.cents==null?null:(after?.cents??0)-(before?.cents??0);
    changes.push({key,label:(after||before).label,kind,fields,before,after,delta});
  }
  return {changes,delta:frozen.totalCents==null&&now.totalCents==null?null:(now.totalCents??0)-(frozen.totalCents??0)};
}
function validRevisions(settings){
  if(!Array.isArray(settings?.revisions))return [];
  return settings.revisions.filter(r=>r?.version===1 && typeof r.id==='string' && typeof r.name==='string' &&
    Array.isArray(r.items) && r.items.every(x=>x&&typeof x.key==='string'&&typeof x.label==='string'&&
      Array.isArray(x.flags)&&x.flags.every(flag=>typeof flag==='string')&&Array.isArray(x.allocations)&&
      x.allocations.every(p=>p&&typeof p.street==='string'&&Number.isSafeInteger(p.hundredths))));
}
function timeLabel(iso){
  const time=new Date(iso);
  return Number.isFinite(time.getTime())?new Intl.DateTimeFormat(undefined,{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit',timeZoneName:'short'}).format(time):'Time unavailable';
}
function source(line){
  const text=[line.basis,line.source,line.spec,line.date].filter(Boolean).join(' · ');
  let url;
  try{url=new URL(line.url);}catch{}
  const label=url?.protocol==='https:'?'<a href="'+esc(url.href)+'" rel="noopener noreferrer" target="_blank">'+esc(text||'Source')+'</a>':esc(text||'—');
  return label+(line.rateNote?'<small>'+esc(line.rateNote)+'</small>':'');
}
function row(label,old,current){
  return '<tr><th scope="row">'+esc(label)+'</th><td>'+old+'</td><td>'+current+'</td></tr>';
}
function cells(line,fn){return line?fn(line):'—';}
function allocation(line){
  return (line.allocations||[]).map(p=>esc(p.street)+' · '+esc(costValue(p.hundredths/100,line.unit))).join('<br>')||'Job-wide';
}
function detail(change){
  const {before,after,fields}=change;
  const pair=(label,fn)=>row(label,cells(before,fn),cells(after,fn));
  let html=pair('Item',l=>esc(l.label))+(fields.includes('Description')?pair('Scope',l=>esc(l.scope)):'')+pair('Pricing status',l=>esc(stateOf(l)))+
    pair('Quantity',l=>esc(costValue(l.quantity,l.unit)))+
    pair('Unit rate',l=>esc(l.rate==null?'—':currency.format(l.rate)+' / '+l.unit))+
    pair('Extended cost',l=>money(l.cents))+pair('Price basis',source);
  if(fields.includes('Quantity basis')||change.kind!=='Changed')html+=pair('Quantity basis',l=>esc(l.note||'—'));
  if(before?.flags.length||after?.flags.length)html+=pair('Plan flags',l=>esc(l.flags.join(' · ')||'None'))+pair('Flagged cost included',l=>money(l.provisionalCents));
  if(fields.includes('Street allocation')||(!before||!after))html+=pair('Street allocation',allocation);
  return '<details class="est-rev-change" data-est-revision-change="'+esc(change.key)+'"><summary><span><b>'+esc(change.label)+'</b><small>'+
    esc([change.kind,...fields].join(' · '))+'</small></span><strong>'+signed(change.delta)+'</strong></summary>'+
    '<div class="qa-table-scroll"><table><thead><tr><th>Line details</th><th>Frozen</th><th>Current</th></tr></thead><tbody>'+html+'</tbody></table></div></details>';
}
function frozenItems(r){
  const rows=r.items.map(l=>'<tr><th scope="row">'+esc(l.label)+'<small>'+esc(stateOf(l))+'</small></th><td>'+esc(costValue(l.quantity,l.unit))+'</td>'+
    '<td>'+esc(l.rate==null?'—':currency.format(l.rate)+' / '+l.unit)+'</td><td>'+money(l.cents)+'</td>'+
    '<td>'+source(l)+(l.flags.length?'<small>'+esc(l.flags.join(' · '))+'</small>':'')+'</td></tr>');
  return '<details class="est-rev-frozen"><summary>Frozen bid items · '+r.items.length+'</summary><div class="qa-table-scroll"><table><thead><tr><th>Item</th><th>Quantity</th><th>Rate</th><th>Extension</th><th>Basis</th></tr></thead><tbody>'+rows.join('')+'</tbody></table></div></details>';
}
function comparison(frozen,live){
  if(!frozen)return '';
  const {changes,delta}=compareEstimateSnapshots(frozen,live);
  const coverage=(r)=> r.unpriced+' awaiting price · '+r.pending+' with incomplete quantity';
  return '<h4>'+esc(frozen.name)+' <small>'+esc(timeLabel(frozen.savedAt))+'</small></h4>'+
    '<div class="est-kpis"><div><small>Frozen priced subtotal</small><strong>'+money(frozen.totalCents)+'</strong></div>'+
    '<div><small>Current priced subtotal</small><strong>'+money(live.totalCents)+'</strong></div>'+
    '<div><small>Change in priced subtotal</small><strong data-est-revision-delta>'+signed(delta)+'</strong></div></div>'+
    '<p class="qa-note">Frozen · '+esc(coverage(frozen))+' · '+money(frozen.provisionalCents)+' flagged. Current · '+
    esc(coverage(live))+' · '+money(live.provisionalCents)+' flagged.</p>'+
    ((frozen.totalCents==null)!==(live.totalCents==null)?'<p class="qa-note">'+(frozen.totalCents==null?'The frozen revision had no priced items.':'The current estimate has no priced items.')+'</p>':'')+
    '<p class="qa-note">'+(changes.length?changes.length+' changed bid '+(changes.length===1?'item':'items'):'Current bid items match this revision.')+'</p>'+
    changes.map(detail).join('')+frozenItems(frozen);
}
function activeFor(project,revisions){
  return revisions.find(r=>r.id===chosen.get(project)) || revisions.at(-1);
}
export function renderRevisions(ctx,model){
  const settings=ctx.project.estimatePricing||{};
  const revisions=validRevisions(settings), selected=activeFor(ctx.project,revisions),live=estimateSnapshot(model);
  const choices=revisions.map((r,index)=>'<option value="'+esc(r.id)+'"'+(r===selected?' selected':'')+'>#'+(index+1)+' · '+esc(r.name)+'</option>').reverse();
  return '<details class="qa-card est-revisions" data-est-section="revisions" data-est-revisions><summary>Estimate revisions'+(revisions.length?' · '+revisions.length:'')+'</summary>'+
    '<div class="est-editor"><form data-est-freeze><label>Revision name<input type="text" maxlength="90" required name="revisionName" placeholder="e.g. Initial site budget"></label>'+
    '<div class="est-actions"><button type="submit"'+(!live.items.length||ctx.checkingPlan?' disabled':'')+'>'+ (ctx.checkingPlan?'Checking plan…':'Freeze current estimate')+'</button></div></form></div>'+
    '<p class="qa-note">Save the quantities, rates, inclusions and plan flags behind today’s subtotal.</p>'+
    (choices.length?'<label class="est-method">Compare current estimate with<select data-est-revision-select>'+choices.join('')+'</select></label>':'')+
    '<div class="est-rev-comparison" data-est-revision-comparison>'+comparison(selected,live)+'</div></details>';
}
export function bindRevisions(root,ctx,model){
  const section=root.querySelector('[data-est-revisions]');if(!section)return;
  const select=section.querySelector('[data-est-revision-select]'), form=section.querySelector('[data-est-freeze]');
  if(select)select.onchange=()=>{
    const revisions=validRevisions(ctx.project.estimatePricing);
    chosen.set(ctx.project,select.value);
    section.querySelector('[data-est-revision-comparison]').innerHTML=comparison(activeFor(ctx.project,revisions),estimateSnapshot(model));
  };
  if(!form)return;
  form.onsubmit=e=>{
    e.preventDefault();
    if(ctx.checkingPlan || ctx.isCurrent?.()===false || !form.reportValidity())return;
    const name=form.elements.namedItem('revisionName');
    const trimmed=name.value.trim().slice(0,90);
    if(!trimmed){name.value='';name.reportValidity();return;}
    const snapshot=estimateSnapshot(model);
    if(!snapshot.items.length)return;
    const savedAt=new Date().toISOString();
    const id=globalThis.crypto?.randomUUID?.() || savedAt+'-'+Math.random().toString(36).slice(2);
    const revision={...snapshot,id,name:trimmed,savedAt};
    const settings=ctx.project.estimatePricing||{};
    const previous=Array.isArray(settings.revisions)?settings.revisions:[];
    chosen.set(ctx.project,id);
    ctx.onChange({...settings,revisions:[...previous,revision]});
    const active=root.querySelector('[data-est-revisions]');if(active)active.open=true;
  };
}
