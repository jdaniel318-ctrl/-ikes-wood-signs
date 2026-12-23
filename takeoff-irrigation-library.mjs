// Editing takes place in a draft. Apply a whole validated book to this project
// in one write. Moving prices to another project requires an explicit import.
import {costOrder,defaultBook,validateBook,normalizeBook} from './takeoff-irrigation-prices.mjs?v=r80a';

export function editLibrary({el,book,itemId,project,active,current,results,plans,setPriceDirty,download,usd,qty,esc,icon,fileBase,commit}){
 const defaults=defaultBook();
 let draft=normalizeBook(book),baseline=JSON.stringify(draft);
 let which=Math.max(0,draft.items.findIndex(a=>a.id===itemId)),dirty=false;
 const lot=current(),lotName=results[lot.i].name;
 const get=k=>el.querySelector('[data-ip="'+k+'"]');
 const options=draft.items.map((a,i)=>'<option value="'+i+'">'+esc(a.name)+'</option>').join('');
 el.innerHTML=`
 <div class="ip-library-head">
  <div><h2>Commercial price library</h2><p>Choose one quote per material for this community. Starter prices are estimates in USD.</p></div>
  <div><button type="button" data-ip="load">Import prices</button>
  <input type="file" hidden accept=".json,application/json" aria-label="Price file" data-ip="file">
  <button type="button" data-ip="export">${icon('down')}Export prices</button></div>
 </div>
 <div class="ip-library-body">
  <div class="ip-catalog">
   <input type="search" placeholder="Find a material or supplier" aria-label="Find a material or supplier" data-ip="query">
   <div data-ip="catalog"></div>
   <select data-ip="pick" aria-label="Material">${options}</select>
  </div>
  <div class="ip-offers" data-ip="offers" tabindex="0"></div>
 </div>
 <div class="ip-save">
  <div><b data-ip="projected"></b><small data-ip="notice" aria-live="polite"></small></div>
  <button type="button" data-ip="discard">Discard</button>
  <button type="button" class="lq-primary" data-ip="apply">Save prices</button>
 </div>`;
 const selected=()=>draft.items[which];
 const amount=(price,pack,unit)=>usd(price)+' / '+(pack===1?'':qty(pack)+' ')+unit;
 function catalog(reveal=false){
  const query=get('query').value.trim().toLowerCase();
  let group='';
  get('catalog').innerHTML=draft.items.map((a,i)=>{
   if(query&&![a.name,a.group,a.note,...a.offers.map(o=>o.supplier)].join(' ').toLowerCase().includes(query))return '';
   const o=a.offers[a.selected];
   const label=group!==a.group?'<h3>'+esc(a.group)+'</h3>':'';
   group=a.group;
   return label+'<button type="button" data-ip-item="'+i+'" data-ip-id="'+esc(a.id)+'" aria-pressed="'+(i===which)+'">'+
    '<span>'+esc(a.name)+'<small>'+esc(o.supplier||'Enter supplier')+'</small></span>'+
    '<span>'+esc(amount(o.price,o.pack,a.unit))+'<small>'+(o.tiers.length?o.tiers.length+(o.tiers.length===1?' tier':' tiers'):'Flat rate')+'</small></span></button>';
  }).join('')||'<p class="ip-empty">No matches</p>';
  get('pick').value=String(which);
  if(reveal)get('catalog').querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
 }
 function field(k,label,v,int=false){
  const max=k==='discount'?99.99:1000000;
  const attrs=k==='supplier'?'type="text" maxlength="80" autocomplete="off" placeholder="Supplier name"':
   'type="number" inputmode="'+(int?'numeric':'decimal')+'" min="'+(int?1:0.01)+'" step="'+(int?1:0.01)+'" max="'+max+'"';
  return '<label>'+esc(label)+'<input required data-ip-field="'+k+'" '+attrs+' value="'+esc(k==='price'&&Number.isFinite(v)?v.toFixed(2):v)+'"></label>';
 }
 function offers(reveal=-1){
  const a=selected(),pane=get('offers'),before=pane.scrollTop;
  pane.innerHTML='<div class="ip-article"><div><h2>'+esc(a.name)+'</h2><p>'+esc(a.note)+'</p></div>'+
   '<button type="button" data-act="add" '+(a.offers.length>=12?'disabled':'')+'>+ Supplier</button></div>'+
   a.offers.map((o,i)=>{
    const primary=i===a.selected,link=defaults.items[which].offers.find(src=>src.supplier===o.supplier)?.url;
    return `<section data-ip-quote="${i}" class="ip-quote${primary?' ip-selected':''}">
    <div class="ip-choice">
     <button type="button" data-act="select" aria-pressed="${primary}">${primary?'✓ Selected':'Use this quote'}</button>
     <strong data-ip-unit></strong>
     ${link?'<a target="_blank" rel="noopener noreferrer" href="'+esc(link)+'">Reference ↗</a>':''}
     ${a.offers.length>1?'<button type="button" class="ip-link ip-delete" data-act="remove">Remove</button>':''}
    </div>
    <div class="ip-quote-fields">${field('supplier','Supplier / option',o.supplier)}${field('pack','Pack size ('+a.unit+')',o.pack,true)}${field('price','Price / pack ($)',o.price)}</div>
    ${o.tiers.map((t,j)=>`<div class="ip-tier" data-ip-tier="${j}">
      ${field('min','Min. packs',t.min,true)}${field('discount','Discount (%)',t.discount)}
      <span data-ip-net></span>
      <button type="button" data-act="drop" aria-label="Remove tier ${j+1}">×</button></div>`).join('')}
     <div class="ip-add-tier"><button type="button" class="ip-link" data-act="tier" ${o.tiers.length>=12?'disabled':''}>+ Volume tier</button>
     <span data-ip-preview></span></div>
    </section>`;
   }).join('')+
   '<p class="ip-help">Use the price before discounts. The highest qualifying pack minimum sets the discount for the entire line. Tiers never stack. Partial packs round up.</p>'+
   '<button type="button" data-act="reset">Restore starter quotes for this item</button>';
  pane.scrollTop=reveal<0?0:before;
  if(reveal>=0)pane.querySelector('[data-ip-quote="'+reveal+'"]')?.scrollIntoView({block:'nearest'});
 }
 function notice(text,warn=false){
  get('notice').textContent=text;get('notice').classList.toggle('ip-danger',warn);
 }
 function sync(message){
  const a=selected();
  const error=validateBook(draft);
  dirty=baseline!==JSON.stringify(draft);
  setPriceDirty(dirty);
  get('apply').disabled=!!error||!dirty;
  get('discard').disabled=!dirty;
  get('export').disabled=dirty;
  notice(error||message||(dirty?'Unsaved prices · Applies to every lot in '+project.name:'Export to reuse these prices in another community.'),!!error);
  const indicators=[];
  if(!error){
   const r=costOrder([lot.plan],draft);
   if(!r.lots[0].error)indicators.push(lotName+' alone · '+usd(r.total));
   if(plans){
    const o=costOrder(plans,draft),n=o.lots.filter(v=>!v.error).length;
    if(n)indicators.push(n+(n===1?' lot':' lots')+' · '+usd(o.total));
   }
  }
  get('projected').textContent=error?'Check the supplier inputs':indicators.join('   /   ')||'Project prices';
  const compare=plans||[lot.plan];
  for(const card of el.querySelectorAll('[data-ip-quote]')){
   const index=+card.dataset.ipQuote,o=a.offers[index];
   const link=card.querySelector('a');
   if(link)link.hidden=!defaults.items[which].offers.some(src=>src.url===link.href&&src.supplier===o.supplier);
   const price=o.price;
   card.querySelector('[data-ip-unit]').textContent=o.pack&&price?(price/o.pack).toLocaleString('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:4})+' / '+a.unit:'';
   for(const row of card.querySelectorAll('[data-ip-tier]')){
    const t=o.tiers[+row.dataset.ipTier];
    row.querySelector('[data-ip-net]').textContent=t.min&&price&&t.discount?
     qty(t.min*o.pack)+' '+a.unit+'+ · '+usd(Math.round(Math.round(price*100)*(10000-Math.round(t.discount*100))/10000)/100)+'/pack':'';
   }
   const preview=card.querySelector('[data-ip-preview]');
   preview.textContent='';
   if(!error){
    // Compare offers at the actual order size. Never switch suppliers silently.
    const other={...draft,items:draft.items.map(b=>b===a?{...a,selected:index}:b)};
    const part=costOrder(compare,other).lines.find(r=>r.id===a.id);
    if(part)preview.textContent=(plans?'Community':lotName)+' · '+qty(part.packs)+(part.packs===1?' pack':' packs')+' · '+usd(part.total);
   }
  }
 }
 function show(reveal=-1,message=''){
  catalog(true);offers(reveal);sync(message);
 }
 function choose(i){
  if(i===which)return;
  const issue=validateBook(draft);
  if(issue){notice(issue,true);get('pick').value=which;get('offers').querySelector(':invalid')?.focus();return;}
  which=i;show();
 }
 get('query').oninput=()=>catalog();
 get('catalog').onclick=e=>{const b=e.target.closest('[data-ip-item]');if(b)choose(+b.dataset.ipItem);};
 get('pick').onchange=e=>choose(+e.target.value);
 get('offers').oninput=e=>{
  const k=e.target.dataset.ipField;if(!k)return;
  const o=selected().offers[+e.target.closest('[data-ip-quote]').dataset.ipQuote];
  const row=e.target.closest('[data-ip-tier]');
  (row?o.tiers[+row.dataset.ipTier]:o)[k]=k==='supplier'?e.target.value:e.target.valueAsNumber;
  sync();catalog();
 };
 get('offers').onclick=e=>{
  const b=e.target.closest('[data-act]');if(!b||!active())return;
  const a=selected(),i=Number(b.closest('[data-ip-quote]')?.dataset.ipQuote);
  let target=i;
  switch(b.dataset.act){
   case 'select':a.selected=i;break;
   case 'remove':
    if(a.offers.length===1||!confirm('Remove this supplier quote from your draft?'))return;
    a.offers.splice(i,1);
    if(a.selected>i)a.selected--;else if(a.selected===i)a.selected=0;
    target=a.selected;break;
   case 'add':
    if(a.offers.length>=12)return;
    if(validateBook(draft)){notice(validateBook(draft),true);return;}
    a.offers.push({supplier:'',pack:a.offers[a.selected].pack,price:a.offers[a.selected].price,tiers:[]});
    target=a.offers.length-1;break;
   case 'tier':{
    const steps=a.offers[i].tiers;
    if(steps.length>=12)return;
    if(validateBook(draft)){notice(validateBook(draft),true);return;}
    const last=Math.max(0,...steps.map(t=>t.min));
    steps.push({min:last?Math.min(1000000,last*2):10,discount:''});break;
   }
   case 'drop':a.offers[i].tiers.splice(+b.closest('[data-ip-tier]').dataset.ipTier,1);break;
   case 'reset':
    if(!confirm('Replace all draft quotes for '+a.name+' with starter prices?'))return;
    draft.items[which]=defaultBook().items[which];target=-1;break;
  }
  show(target);
  if(b.dataset.act==='add')get('offers').querySelector('[data-ip-quote="'+target+'"] input')?.focus();
  if(b.dataset.act==='tier'){
   const inputs=get('offers').querySelectorAll('[data-ip-quote="'+target+'"] [data-ip-field=discount]');
   inputs[inputs.length-1]?.focus();
  }
 };
 get('apply').onclick=()=>{
  if(!active()||!dirty||validateBook(draft))return;
  const clean=normalizeBook(draft);
  if(!commit(clean)){notice('Could not apply prices. Reopen the project and try again.',true);return;}
  baseline=JSON.stringify(clean);draft=normalizeBook(clean);
  show(-1,'Prices applied to '+project.name+' · Open Costs to review the order.');
 };
 get('discard').onclick=()=>{
  if(!active()||!confirm('Discard all unsaved supplier and price edits?'))return;
  draft=JSON.parse(baseline);show();
 };
 get('export').onclick=()=>{
  if(!active()||dirty)return;
  download(fileBase(project.name)+'-Irrigation-Prices.json',new Blob([baseline],{type:'application/json'}));
 };
 get('load').onclick=()=>get('file').click();
 get('file').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';
  if(!file)return;
  const source=get('file');
  try{
   if(file.size>1024*1024)throw Error();
   const data=JSON.parse(await file.text());
   if(!active()||get('file')!==source)return;
   const err=validateBook(data);
   if(err){notice(err,true);return;}
   if(!confirm('Load prices from '+file.name+' as a new draft? This replaces any unsaved edits. Review the backflow choice before saving.'))return;
   draft=normalizeBook(data);get('query').value='';which=draft.items.findIndex(a=>a.id==='backflow');
   show(-1,baseline===JSON.stringify(draft)?'These prices already match your library.':'Imported draft · Check the selected assembly before saving prices.');
  }catch{if(active()&&get('file')===source)notice('Choose an AcornDoor irrigation price file under 1 MB.',true);}
 };
 show();
 return {dirty:()=>dirty};
}
