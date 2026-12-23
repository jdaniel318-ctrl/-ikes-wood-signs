// Private Production workspace. Installer exports never call this module.
import {installerScope} from './takeoff-irrigation-installer.mjs?v=r80a';
import {cents,makeBaseline,compareAll,readBidCSV,validMoney} from './takeoff-irrigation-bid-data.mjs?v=r80a';

const moneyInput=n=>n==null?'':(n/100).toFixed(2);
const button=(label,action,cls='')=>'<button type="button" data-ic="'+action+'" class="'+cls+'">'+label+'</button>';
const field=(label,key,placeholder='')=>'<label>'+label+'<input data-field="'+key+'" placeholder="'+placeholder+'"></label>';
const msg=(value,cls='')=>'<small class="'+cls+'">'+value+'</small>';
const join=parts=>parts.filter(Boolean).join(' · ');
const plain=v=>typeof v==='string';
function savedBids(data){
 if(data==null)return [];
 if(data.version!==1||!Array.isArray(data.bids)||new Set(data.bids.map(b=>b?.id)).size!==data.bids.length||
  !data.bids.every(b=>b&&plain(b.id)&&plain(b.name)&&plain(b.notes)&&
    (b.kind==='lots'?Array.isArray(b.rows)&&b.rows.every(x=>x&&plain(x.key)&&plain(x.version)&&validMoney(x.amount)):
     b.kind==='total'&&plain(b.version)&&validMoney(b.amount))))throw Error('Review saved contractor bid data before editing.');
 return data.bids;
}
export function mountContractors({el,project,results,plans,order,active,commit,setPriceDirty,download,usd,esc,line,fileBase,openLot,request,basis}){
 const scope=installerScope({community:project.name,results,plans});
 let base,bids,view='community',changed=false,session=0;
 try{base=makeBaseline(scope,order);bids=savedBids(project.irrigationContractors);compareAll(base,bids);}
 catch(err){el.innerHTML='<p class="ip-empty" role="alert">'+esc(err.message)+'</p>';return;}
 const n=base.lots.length,price=c=>c==null?'—':usd(c/100);
 const fmt=(d,b)=>{
  if(d==null)return '—';
  if(!d)return 'Even';
  return price(Math.abs(d))+(d>0?' over':' under')+(b?' · '+(Math.abs(d)*100/b).toFixed(1)+'%':'');
 };
 const diff=(d,b)=>msg(fmt(d,b),d>0?'ic-over':d<0?'ic-good':'');
 const dirty=flag=>{changed=flag;setPriceDirty(flag);};
 const count=r=>r.matched+' / '+n;
 const name=r=>esc(r.name)+' · '+esc(r.code);
 const scopeText=join([scope.scopeLabel,scope.reachTarget+'% reach target',n+' of '+scope.total+' lots included',scope.excluded.length?scope.excluded.length+' excluded':'',scope.review?scope.review+' layouts to review':'',scope.below?scope.below+' below target':'']);
 const excluded=scope.excluded.length?'<details class="ic-excluded"><summary>Excluded lots</summary>'+scope.excluded.map(name).join(', ')+'</details>':'';
 const status=r=>r.changed?'Review changes':r.complete?'Complete':'Partial';
 const find=q=>el.querySelector(q);
 const click=(k,fn)=>{const b=find('[data-ic="'+k+'"]');if(b)b.onclick=fn;};
 const controls='<span class="ic-private">Private · Production</span>';
 const note=join([basis,scope.examples?scope.examples+' lots use example inputs':'',order.bidWarning||'']);
 const header='<div class="ic-top"><div><h2>Contractor bids '+controls+'</h2><p>'+esc(scope.community)+' · '+scopeText+'</p></div>';
 function save(next){
  if(!active()||!commit({version:1,bids:next})){
   const err=find('[data-alert]');if(err)err.textContent='Unable to save the bid. Keep this window open and try again.';
   return;
  }
  bids=next;dirty(false);show();
 }
 function show(){
  session++;
  const {rows,lowest,byLot}=compareAll(base,bids);
  const best=rows.filter(r=>r.complete&&r.quote===lowest);
  el.innerHTML=header+'<div class="ic-actions">'+button('Installer files','request')+
   (n&&!scope.drafts?button('+ New bid','add','lq-primary'):'')+'</div></div>'+
   (scope.drafts?'<p class="ic-warn" role="alert">Draft estimate. Save or reset the open lot before recording bids.</p>':'')+
   '<div class="ic-totals"><div><span>Our installed estimate</span><b>'+price(base.total)+'</b>'+msg(n+' included lots')+'</div>'+
   '<div><span>Lowest complete bid</span><b>'+(best.length?price(lowest):'—')+'</b>'+msg(best.length?esc(best.map(r=>r.bid.name).join(' · ')):'All included lots required')+'</div>'+
   '<div><span>Difference from ours</span><b>'+(best.length?price(Math.abs(lowest-base.total)):'—')+'</b>'+
   msg(!best.length?'Complete bids only':lowest===base.total?'Even':(base.total?((Math.abs(lowest-base.total)*100/base.total).toFixed(1)+'% '):'')+(lowest<base.total?'under estimate':'over estimate'))+'</div></div>'+
   '<div class="ic-toolbar"><div class="ip-segments">'+button('Community','community')+button('By lot','lots')+'</div>'+
   (view==='lots'?'<input type="search" aria-label="Find a lot or home" placeholder="Lot or house"><select aria-label="Compare lots"><option value="all">All included</option><option value="over">Any over estimate</option><option value="under">Any under estimate</option><option value="missing">Missing bids</option><option value="change">Scope changed</option></select>':'')+
   (rows.length&&!scope.drafts?button('Private CSV','private'):'')+'</div>'+
   '<div class="ic-body" tabindex="0"></div><div class="ic-caption">'+excluded+
   '<p>Our estimate includes delivered materials, labor and equipment. '+esc(note)+'. Check tax, permits, testing and exclusions before choosing a contractor.</p></div>';
  find('[data-ic="'+view+'"]').setAttribute('aria-pressed','true');
  click('request',request);click('add',()=>edit());click('private',()=>internal(rows));
  for(const k of ['community','lots'])click(k,()=>{view=k;show();});
  const body=find('.ic-body');
  if(view==='community'){
   if(!rows.length){
    body.innerHTML='<div class="ic-intro"><h3>'+(n?'Compare a turnkey installation':'No layouts to bid')+'</h3><p>'+(n?
     'Send the quantities PDF and blank bid CSV from Installer bid. Add each contractor’s returned form here, enter their lot prices directly or record a community lump sum.':
     'Resolve the excluded layouts first.')+'</p><p>Only Installer bid files are for sharing. Estimates, returned bids and notes stay in Production.</p></div>';
    return;
   }
   body.innerHTML='<table><thead><tr><th>Contractor</th><th>Lots quoted</th><th>Our matched cost</th><th>Installed bid</th><th>Difference</th><th>Review</th></tr></thead><tbody>'+
    rows.map((r,j)=>'<tr><td><b>'+esc(r.bid.name)+'</b>'+msg(r.whole?'Community lump sum':'Itemized by lot')+
     (r.bid.notes?msg(esc(r.bid.notes),'ic-note'):'')+'</td><td>'+count(r)+msg(status(r)+(r.changed?' · '+r.changed:''),r.complete?'ic-good':'ic-over')+'</td>'+
     '<td>'+price(r.ours)+'</td><td><b>'+price(r.quote)+'</b>'+(best.includes(r)?msg('Lowest complete','ic-good'):'')+'</td>'+
     '<td>'+diff(r.delta,r.ours)+'</td><td>'+(scope.drafts?'—':button('Edit','edit'+j))+'</td></tr>').join('')+
    '</tbody></table><p class="ic-pad">Our matched cost uses the quoted lots’ shares of the community estimate. Blank or changed lots stay out of both subtotals. Only complete bids qualify for lowest total.</p>';
   rows.forEach((r,j)=>click('edit'+j,()=>edit(r)));
  }else{
   const search=find('input'),filter=find('select');
   const columns=rows.filter(r=>!r.whole);
   const matrix=()=>{
    const chosen=base.lots.filter(r=>{
     const values=columns.map(c=>c.lines.get(r.key));
     return [r.name,r.code,r.home].join(' ').toLowerCase().includes(search.value.trim().toLowerCase())&&
      (filter.value==='all'||values.some(x=>filter.value==='over'?x?.delta>0:filter.value==='under'?x?.delta<0:filter.value==='change'?x?.changed:!x||x.changed));
    });
    body.innerHTML='<table class="ic-matrix"><thead><tr><th>Lot / house</th><th>Our installed</th>'+
     columns.map(r=>'<th>'+esc(r.bid.name)+'</th>').join('')+'</tr></thead><tbody>'+
     chosen.map(r=>'<tr><td><button type="button" class="ic-link" data-open="'+r.i+'">'+name(r)+'</button>'+msg(esc(r.home)+' · '+r.zones+' zones'+(r.reach<r.reachTarget?' · Below '+r.reachTarget+'%':''))+'</td>'+
      '<td><b>'+price(r.base)+'</b></td>'+columns.map(c=>{
       const x=c.lines.get(r.key);
       if(!x||x.changed)return '<td>'+msg(x?'Reconfirm':'No bid',x?'ic-over':'')+'</td>';
       const low=byLot.get(r.key)===x.amount;
       return '<td'+(low?' class="ic-low"':'')+'><b>'+price(x.amount)+'</b>'+diff(x.delta,r.base)+'</td>';
      }).join('')+'</tr>').join('')+'</tbody></table>'+
     (!chosen.length?'<p class="ic-pad">No matching lots.</p>':'');
    body.scrollTop=0;
   };
   find('.ic-caption').insertAdjacentHTML('afterbegin','<p>Shading marks the lowest quoted amount per lot. Community lump sums appear only in Community. Tap a lot to open its plan.</p>');
   body.onclick=e=>{const b=e.target.closest('[data-open]');if(b)openLot(+b.dataset.open);};
   search.oninput=filter.onchange=matrix;matrix();
  }
 }
 function internal(rows){
  if(!active()||!confirm('Private file with your costs and every contractor bid. Keep this CSV internal. Download it?'))return;
  const out=[line('PRIVATE · Production only',scope.community,scopeText),line('Estimate basis',note),
   line('Our installed estimate',base.total/100),line('Excluded lots',scope.excluded.map(r=>r.name+' '+r.code).join(', ')),
   line('Contractor','Basis','Status','Matched lots','Included lots','Our matched USD','Matched bid USD','Bid minus ours USD','Private notes')];
  const cash=n=>n==null?'':n/100;
  for(const r of rows)out.push(line(r.bid.name,r.whole?'Lump sum':'Per lot',status(r),r.matched,n,cash(r.ours),cash(r.quote),cash(r.delta),r.bid.notes));
  out.push('',line('Sheet','Lot','House','Placement','Our installed USD','Contractor','Status','Installed bid USD','Bid minus ours USD'));
  for(const l of base.lots)for(const r of rows){
   const x=r.lines.get(l.key);
   out.push(line(l.code,l.name,l.home,l.placement,cash(l.base),r.bid.name,r.whole?'Community only':x?.changed?'Reconfirm':!x?'No bid':'Quoted',cash(x?.amount),cash(x?.delta)));
  }
  download(fileBase(scope.community)+'-PRIVATE-Installed-Bids.csv',new Blob(['\uFEFF',out.join('\r\n')],{type:'text/csv;charset=utf-8'}));
 }
 function edit(old){
  const bid=old?.bid,token=++session,prior=new Map((bid?.rows||[]).map(x=>[x.key,x]));
  const homes=[...new Set(base.lots.map(r=>r.home))];
  const zones=[...new Set(base.lots.map(r=>r.zones))].sort((a,b)=>a-b);
  const rowHTML=base.lots.map(r=>{
   const x=prior.get(r.key),stale=x&&x.version!==r.revision;
   return '<tr data-entry="'+r.i+'"><td><b>'+name(r)+'</b>'+msg(esc(r.home))+'</td><td>'+r.heads+' heads · '+r.zones+' zones'+msg(esc(r.placement))+'</td><td>'+price(r.base)+'</td><td>'+
    '<input aria-label="'+name(r)+' installed bid" inputmode="decimal" value="'+moneyInput(x?.amount)+'" placeholder="No bid">'+
    (stale?'<label class="ic-recheck"><input type="checkbox"> Confirm new layout</label>':'')+'</td><td data-diff></td></tr>';
  }).join('');
  const removed=old?.removed||[],totalChanged=old?.whole&&old.changed;
  el.innerHTML='<div class="ic-top"><h2>'+(bid?'Edit':'New')+' contractor bid '+controls+'</h2><div class="ic-actions">'+button('Cancel','cancel')+button('Save bid','save','lq-primary')+'</div></div>'+
   '<div class="ic-editbody"><div class="ic-form">'+field('Contractor','name','Company name')+
   '<label>Quote type<select data-field="kind"><option value="lots">By lot</option><option value="total">Community lump sum</option></select></label>'+
   field('Private notes','notes','Date, inclusions or exclusions')+'</div>'+
   '<div data-group="lots"><div class="ic-toolbar"><input type="search" placeholder="Find a lot" aria-label="Filter bid rows">'+
    '<select aria-label="House filter"><option value="">All houses</option>'+homes.map(h=>'<option>'+esc(h)+'</option>').join('')+'</select>'+
    '<select aria-label="Zone filter"><option value="">All zones</option>'+zones.map(z=>'<option value="'+z+'">'+z+' zones</option>').join('')+'</select>'+
    '<input inputmode="decimal" aria-label="Flat bid per lot" placeholder="USD / lot">'+button('Fill blanks','fill')+button('Import CSV','import')+
    '<input hidden type="file" accept=".csv,text/csv"></div>'+
    '<p data-count></p>'+
    (old?.changed&&!old.whole?'<p class="ic-warn">The layout changed. Reconfirm each affected bid or leave it blank. Old amounts stay out of the comparison.</p>':'')+
    (removed.length?'<label class="ic-recheck"><input type="checkbox" data-drop> Remove '+removed.length+' unavailable lot(s) from this bid — '+esc(removed.map(x=>{try{return JSON.parse(x.key).reverse().join(' · ');}catch{return 'Unknown lot';}}).join(', '))+'</label>':'')+
    '<table><thead><tr><th>Lot / house</th><th>Layout</th><th>Our installed</th><th>Installed bid USD</th><th>Difference</th></tr></thead><tbody>'+rowHTML+'</tbody></table></div>'+
   '<div data-group="total" class="ic-lump"><h3>'+esc(scope.community)+' · '+n+' included lots</h3>'+
   '<p>'+esc(scopeText)+'. Enter one total covering the same lots, including all materials, labor and equipment. This amount stays at community level.</p>'+excluded+
   '<label>Installed bid USD<input data-field="amount" inputmode="decimal" placeholder="Total amount"></label>'+
   (totalChanged?'<label class="ic-recheck"><input type="checkbox" data-confirm> Confirm the contractor covers the revised community scope</label>':'')+'</div></div>'+
   '<div class="ic-review"><div role="status" data-alert></div><div data-live></div>'+
   (bid?button('Delete bid','delete','ic-delete'):'')+'</div>';
  const get=k=>find('[data-field="'+k+'"]'),kind=get('kind'),alert=find('[data-alert]'),live=find('[data-live]');
  get('name').value=bid?.name||'';get('name').maxLength=100;
  get('notes').value=bid?.notes||'';get('notes').maxLength=400;
  kind.value=bid?.kind||'lots';get('amount').value=moneyInput(bid?.amount);
  const grid=find('[data-group=lots]'),lump=find('[data-group=total]'),search=grid.querySelector('input[type=search]');
  const [home,zone]=grid.querySelectorAll('select'),flat=grid.querySelector('input[inputmode]'),file=grid.querySelector('[type=file]');
  const lotRows=base.lots.map(r=>{
   const tr=grid.querySelector('[data-entry="'+r.i+'"]');
   return {r,tr,input:tr.querySelector('[inputmode]'),confirm:tr.querySelector('[type=checkbox]'),output:tr.querySelector('[data-diff]')};
  });
  function filter(){
   let visible=0;
   for(const {r,tr} of lotRows){
    tr.hidden=!!((home.value&&r.home!==home.value)||(zone.value&&r.zones!==+zone.value)||![r.name,r.code,r.home].join(' ').toLowerCase().includes(search.value.trim().toLowerCase()));
    if(!tr.hidden)visible++;
   }
   find('[data-count]').textContent=visible+' of '+n+' shown. Fill blanks applies to visible lots only. Include materials, labor and equipment. Enter 0 only if included at no charge.';
  }
  function refresh(){
   const whole=kind.value==='total';
   grid.hidden=whole;lump.hidden=!whole;
   const issues=[],rows=[];
   let ours=0,theirs=0,count=0;
   if(whole){
    try{
     const value=cents(get('amount').value);
     if(value!=null){
      if(find('[data-confirm]')&&!find('[data-confirm]').checked)issues.push('Confirm this bid covers the new scope.');
      else{count=n;ours=base.total;theirs=value;}
     }
    }catch(e){issues.push(e.message);}
   }else{
    for(const {r,input,confirm,output} of lotRows){
     let value;
     try{value=cents(input.value);}catch(e){output.innerHTML=msg('Invalid amount','ic-over');issues.push(r.name+' — '+e.message);continue;}
     if(value==null){output.textContent='—';continue;}
     if(confirm&&!confirm.checked){output.innerHTML=msg('Reconfirm','ic-over');issues.push(r.name+' — confirm its new layout or clear the amount.');continue;}
     output.innerHTML=diff(value-r.base,r.base);
     rows.push({key:r.key,version:r.revision,amount:value});count++;ours+=r.base;theirs+=value;
    }
    if(removed.length&&!find('[data-drop]').checked)issues.push('Review unavailable lots before saving.');
   }
   live.innerHTML='<b>'+count+' / '+n+' lots</b> · Ours '+(count?price(ours):'—')+' · Bid <b>'+(count?price(theirs):'—')+'</b>'+(count?diff(theirs-ours,ours):'');
   return {rows,amount:theirs,whole,count,issues};
  }
  function change(){dirty(true);alert.textContent='';refresh();}
  search.oninput=home.onchange=zone.onchange=filter;
  [get('name'),get('notes'),get('amount'),...lotRows.map(x=>x.input)].forEach(x=>x.oninput=change);
  kind.onchange=change;
  for(const check of el.querySelectorAll('input[type=checkbox]'))check.onchange=change;
  click('fill',()=>{
   try{
    const value=cents(flat.value);
    if(value==null)throw Error('Enter the installed amount per lot first.');
    const empty=lotRows.filter(x=>!x.tr.hidden&&!x.input.value.trim());
    for(const x of empty)x.input.value=moneyInput(value);
    if(empty.length)change();
    alert.textContent='Filled '+empty.length+' blank bids. Review before saving.';
   }catch(e){alert.textContent=e.message;}
  });
  click('import',()=>file.click());
  file.onchange=async()=>{
   const f=file.files?.[0];if(!f)return;
   file.value='';
   try{
    if(f.size>4000000)throw Error('Use the completed blank bid CSV, up to 4 MB.');
    const rows=readBidCSV(scope,await f.text());
    if(token!==session||!active()||kind.value!=='lots')return;
    const amounts=new Map(rows.map(r=>[r.key,r.amount]));
    const priorLines=lotRows.filter(x=>amounts.has(x.r.key)&&x.input.value.trim());
    const replace=priorLines.length,clear=priorLines.filter(x=>amounts.get(x.r.key)==null).length;
    if(replace&&!confirm('Replace '+replace+' entered amounts from this CSV? '+clear+' will be cleared because the returned cells are blank. Lots outside this file stay unchanged.'))return;
    for(const x of lotRows)if(amounts.has(x.r.key)){
     x.input.value=moneyInput(amounts.get(x.r.key));if(x.confirm)x.confirm.checked=amounts.get(x.r.key)!=null;
    }
    search.value=home.value=zone.value='';filter();change();
    alert.textContent=rows.filter(x=>x.amount!=null).length+' bids imported. '+clear+' cleared. Review and save.';
   }catch(e){if(token===session&&active())alert.textContent=e.message;}
  };
  click('cancel',()=>{if(!changed||confirm('Discard this bid draft?')){dirty(false);show();}});
  click('delete',()=>{if(confirm('Delete the saved bid from '+bid.name+'?'))save(bids.filter(b=>b!==bid));});
  click('save',()=>{
   const name=get('name').value.trim(),notes=get('notes').value.trim(),a=refresh();
   if(!name){alert.textContent='Enter a contractor name.';get('name').focus();return;}
   if(bids.some(x=>x!==bid&&x.name.toLowerCase()===name.toLowerCase())){alert.textContent='Use a unique contractor or quote name.';return;}
   if(a.issues.length){alert.textContent=a.issues[0];return;}
   if(!a.count){alert.textContent='Enter at least one installed bid.';return;}
   if(bid&&bid.kind!==kind.value&&!confirm('Replace the previous bid type and its saved amounts?'))return;
   if(a.whole&&!a.amount&&!confirm('Record a zero bid for the entire included scope?'))return;
   const next={id:bid?.id||globalThis.crypto?.randomUUID?.()||('quote-'+Date.now()),name,notes,kind:kind.value,
    ...(a.whole?{amount:a.amount,version:base.version}:{rows:a.rows})};
   save(bid?bids.map(x=>x===bid?next:x):[...bids,next]);
  });
  filter();refresh();
 }
 show();
 return {dirty:()=>changed,destroy(){session++;}};
}
