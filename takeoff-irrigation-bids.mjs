// Project-local supplier quotes. No quantities, computed totals, or customer
// records are persisted here. Re-price the current takeoff on every call.
import {costOrder,defaultBook} from './takeoff-irrigation-prices.mjs?v=r84';

const LIB='library',LIB_NAME='Price library',limit=12;
const catalog=new Map(defaultBook().items.map(a=>[a.id,a]));
const blank=()=>({version:1,selected:LIB,freight:0,tax:0,quotes:[]});
const cents=n=>Math.round(n*100);
const money=(n,max=1e6)=>Number.isFinite(n)&&n>=0&&n<=max&&cents(n)/100===n;
const packSize=n=>Number.isInteger(n)&&n>0&&n<=1e6;
// As with Price library volume tiers, round to a cent per purchased pack.
const net=(price,discount)=>Math.round(cents(price)*(10000-cents(discount))/10000);
const termsOk=q=>money(q?.freight,1e7)&&money(q.tax,100);
const library=b=>({id:LIB,name:LIB_NAME,tax:b.tax,freight:b.freight});
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);

export function validateBids(raw){
 if(raw==null)return '';
 if(raw.version!==1||!termsOk(raw)||!Array.isArray(raw.quotes)||raw.quotes.length>limit)return 'Check the saved bids and library charges.';
 const names=new Set([LIB_NAME.toLowerCase()]),ids=new Set([LIB]);
 for(const q of raw.quotes){
  if(typeof q?.id!=='string'||!/^b[0-9]+$/.test(q.id)||ids.has(q.id))return 'Check the supplier bid IDs.';
  ids.add(q.id);
  if(typeof q.name!=='string'||!q.name.trim()||q.name.length>80||/[\x00-\x1f\x7f]/.test(q.name))return 'Enter a supplier or quote name.';
  const key=q.name.trim().toLowerCase();
  if(names.has(key))return 'Choose a distinct name for each bid.';
  names.add(key);
  if(!termsOk(q)||!money(q.discount,99.99))return 'Check freight, sales tax and discount.';
  if(typeof q.fill!=='boolean'||!q.prices||typeof q.prices!=='object'||Array.isArray(q.prices))return 'Check bid details.';
  for(const [id,r] of Object.entries(q.prices)){
   if(!catalog.has(id)||!packSize(r?.pack)||!money(r.price)||net(r.price,q.discount)<1)return 'Check the pack size and discounted price for '+(catalog.get(id)?.name||'this item')+'.';
  }
 }
 return ids.has(raw.selected)?'':'Check the selected bid.';
}

function quoteBook(book,q){
 if(q.id===LIB)return book;
 return {...book,items:book.items.map(item=>{
  if(!own(q.prices,item.id))return item;
  const {pack,price}=q.prices[item.id];
  const tiers=q.discount?[{min:1,discount:q.discount}]:[];
  return {...item,selected:0,offers:[{supplier:q.name.trim(),pack,price,tiers}]};
 })};
}

// A single order's freight and tax are apportioned by the lot's share of
// materials. Distribute pennies in lot order when remainders are tied.
function split(amount,lots,total){
 const result=lots.map(()=>0);
 if(!amount||!total)return result;
 const parts=[];
 let left=amount;
 lots.forEach((lot,i)=>{
  if(lot.error||!lot.total)return;
  const product=BigInt(cents(lot.total))*BigInt(amount);
  result[i]=Number(product/BigInt(total));left-=result[i];
  parts.push({i,rem:Number(product%BigInt(total))});
 });
 parts.sort((a,b)=>b.rem-a.rem||a.i-b.i);
 for(let i=0;i<left;i++)result[parts[i].i]++;
 return result;
}
const salesTax=(subtotal,rate)=>Number((BigInt(subtotal)*BigInt(cents(rate))+5000n)/10000n);

function delivered(order,q,book,mixed,warning=''){
 const subtotal=cents(order.total),freight=subtotal?cents(q.freight):0,tax=salesTax(subtotal,q.tax);
 const fees=split(freight,order.lots,subtotal),taxes=split(tax,order.lots,subtotal);
 const lots=order.lots.map((lot,i)=>lot.error?lot:{...lot,freight:fees[i]/100,tax:taxes[i]/100,delivered:(cents(lot.total)+fees[i]+taxes[i])/100});
 return {...order,lots,bidId:q.id,bidName:q.name.trim()+(mixed?' + library':''),bidBook:book,bidWarning:warning,
  taxRate:q.tax,tax:tax/100,freight:freight/100,delivered:(subtotal+freight+tax)/100};
}
function coverage(base,q){
 const count=base.lines.length;
 const quoted=q.id===LIB?count:base.lines.filter(line=>own(q.prices,line.id)).length;
 const mixed=!!(q.fill&&quoted&&quoted<count);
 return {count,quoted,mixed,complete:count>0&&(quoted===count||mixed)};
}
export function bidOrder(plans,book=defaultBook(),bids,baseOrder){
 const base=baseOrder||costOrder(plans,book);
 const bad=validateBids(bids);
 const cfg=!bids||bad?blank():bids;
 const fallback=warning=>delivered(base,library(cfg),book,false,warning);
 if(bad)return fallback(bad+' Using library prices.');
 if(cfg.selected===LIB||!base.lines.length)return fallback('');
 const q=cfg.quotes.find(r=>r.id===cfg.selected);
 const scope=coverage(base,q);
 if(!scope.complete)return fallback(q.name+' covers '+scope.quoted+' of '+scope.count+' current items. Using library prices until the bid is complete.');
 const applied=quoteBook(book,q),o=costOrder(plans,applied);
 if(o.error)return fallback(o.error+' Using library prices.');
 return delivered(o,q,applied,scope.mixed);
}

// Keep editor feedback cheap on iPad. Never substitute zeroes for missing
// bid prices or rank a partial bid against a complete order.
function evaluate(base,q){
 const lib=q.id===LIB,scope=coverage(base,q);
 let subtotal=0,saved=0,valid=termsOk(q)&&(lib||money(q.discount,99.99));
 const rows=base.lines.map(r=>{
  if(!lib&&own(q.prices,r.id)){
   const a=q.prices[r.id],amount=net(a.price,q.discount);
   if(!packSize(a.pack)||!money(a.price)||!(amount>=1)){valid=false;return null;}
   const n=Math.ceil(r.qty/a.pack);
   subtotal+=amount*n;saved+=n*(cents(a.price)-amount);
   return {...r,supplier:q.name,pack:a.pack,packs:n,price:a.price,netPrice:amount/100,total:amount*n/100,discount:q.discount,fromLibrary:false};
  }
  if(!lib&&!scope.mixed)return null;
  subtotal+=cents(r.total);saved+=cents(r.savings);
  return {...r,fromLibrary:true};
 });
 const total=subtotal+saved;
 valid=valid&&Number.isSafeInteger(total)&&total<=Number.MAX_SAFE_INTEGER/2;
 const complete=valid&&scope.complete;
 const tax=complete?salesTax(subtotal,q.tax):null;
 const delivered=complete?(subtotal+cents(q.freight)+tax)/100:null;
 return {q,lib,...scope,valid,complete,rows,subtotal:valid?subtotal/100:null,
  tax:tax===null?null:tax/100,delivered,saved:valid?saved/100:null};
}
const fmt=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const usd=v=>Number.isFinite(v)?fmt.format(v):'—';
const qty=n=>n.toLocaleString('en-US');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const csvValue=x=>{
 let s=String(x??'').replace(/[\r\n\t]+/g,' ');
 if(typeof x==='string'&&/^\s*[=+@-]/.test(s))s="'"+s;
 return '"'+s.replace(/"/g,'""')+'"';
};
const csvFile=rows=>new Blob(['\uFEFF'+rows.map(row=>row.map(csvValue).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
const dollars=n=>Number.isFinite(n)?n.toFixed(2):'';
const coverageLabel=a=>a.lib?'Library mix':a.quoted+' of '+a.count+' quoted'+(a.mixed?' + library':a.complete?'':' · Partial');
const priced=base=>base.lots.filter(l=>!l.error).length;
const scopeName=base=>priced(base)+' of '+base.lots.length+' lots included';

function rfq(name,base,plans){
 // Price the same blended manifold and nozzle lines as the estimate, but
 // tell bidders which configurations those counts must cover.
 const details={manifold:new Map(),nozzle:new Map()};
 const add=(map,key,n)=>map.set(key,(map.get(key)||0)+n);
 plans.forEach((p,i)=>{
  if(base.lots[i].error)return;
  const zones=Array.isArray(p.zones)?p.zones.length:p.zones;
  if(zones)add(details.manifold,zones+' outlets',1);
  for(const item of p.materials)if(item.name.includes('° spray nozzle'))add(details.nozzle,item.name.replace(' spray nozzle ·',''),item.qty);
 });
 const spec=r=>{
  if(r.id==='manifold'||r.id==='nozzle'){
   const items=[...details[r.id]].sort(([a],[b])=>a.localeCompare(b,'en',{numeric:true})).map(([t,n])=>n+' × '+t);
   const detail=r.id==='nozzle'?'Short up to 10 ft, medium over 10 to 15 ft, long over 15 ft.':'Include header, unions and adapters.';
   return 'Quote a blended price. '+detail+' '+items.join(', ');
  }
  return catalog.get(r.id)?.note||'';
 };
 // Specifications come from the application catalog. Keep internal prices,
 // private supplier names, project notes and labor rates out of this file.
 return [
  [name,'Irrigation materials quote request',scopeName(base)],
  ['Enter net prices per pack in USD. Include all quantity discounts. Leave unavailable lines blank.'],
  ['Quote the required quantities in whole packs. List substitutions and freight terms separately. No purchase authorization.'],
  ['Supplier','Quote reference','Valid through','Freight including all charges (USD)','Material tax (%)','Contact'],
  ['','','','','',''],[],
  ['Item ID','Material','Required','Unit','Requested pack size','Requested packs','Quoted pack size','Quoted USD per pack','Part number / notes','Specification'],
  ...base.lines.map(r=>[r.id,r.name,r.qty,r.unit,r.pack,r.packs,r.pack,'','',spec(r)])
 ];
}
function comparison(name,base,offers,active,warning){
 const n=priced(base);
 return [
  [name,'Production · Irrigation bids in USD',scopeName(base)],
  ['Material tax applies after discounts. Freight is separate. Partial bids have no delivered total.'],
  ...(warning?[[warning]]:[]),
  ['Supplier / option','Basis','Applied','Discounts','Net materials or partial subtotal','Freight','Material tax (%)','Tax','Delivered','Per priced lot','Savings vs library'],
  ...offers.map(a=>[a.q.name,coverageLabel(a),a.q.id===active?'Yes':'',dollars(a.saved),dollars(a.subtotal),dollars(a.q.freight),a.q.tax,dollars(a.tax),dollars(a.delivered),a.complete?dollars(a.delivered/n):'',a.complete?dollars(offers[0].delivered-a.delivered):'']),
  [],['Supplier / option','Item ID','Material','Required','Unit','Source','Pack size','Packs','Price / pack','Discount (%)','Net / pack','Total'],
  ...offers.flatMap(a=>base.lines.map((r,i)=>{
   const x=a.rows[i];
   return [a.q.name,r.id,r.name,r.qty,r.unit,...(x?[x.supplier,x.pack,x.packs,dollars(x.price),x.discount,dollars(x.netPrice),dollars(x.total)]:['Unquoted','','','','','',''])];
  }))
 ];
}
const button=(act,label,cls='',disabled=false)=>'<button type="button" data-ib-act="'+act+'" class="'+cls+'"'+(disabled?' disabled':'')+'>'+label+'</button>';
const note=s=>'<small>'+esc(s)+'</small>';
const tag=(s,style='')=>'<span class="ib-tag '+style+'">'+esc(s)+'</span>';
function drawMatrix(offers,base,active){
 const n=priced(base),lib=offers[0];
 const best=Math.min(...offers.filter(a=>a.complete).map(a=>a.delivered));
 const row=(label,fn,cls='')=>'<tr class="'+cls+'"><th scope="row">'+label+'</th>'+offers.map(a=>'<td>'+fn(a)+'</td>').join('')+'</tr>';
 const keys=offers.map((a,j)=>{
  const low=a.complete&&a.delivered===best&&offers.some(b=>b!==a&&b.complete);
  return '<th scope="col" data-ib-col="'+j+'" class="'+(a.q.id===active?'ib-selected':'')+'"><div>'+
   (low?tag('Lowest','ib-green'):!a.complete?tag('Partial','ib-amber'):tag(a.mixed?'Mixed estimate':a.lib?'Estimate':'Full bid'))+
   '<b>'+esc(a.q.name)+'</b><strong>'+usd(a.delivered)+'</strong>'+note(a.complete?usd(a.delivered/n)+' per lot':coverageLabel(a))+'</div></th>';
 }).join('');
 const totals=[
  row('Pricing',a=>a.lib?'Selected suppliers':a.quoted+' / '+a.count+' quoted'+(a.mixed?note((a.count-a.quoted)+' from library'):'')),
  row('Materials',a=>usd(a.subtotal)+(!a.complete?note('Quoted lines only'):'')),
  row('Freight',a=>usd(a.q.freight)),
  row('Sales tax',a=>a.complete?usd(a.tax)+' <small class="ib-inline">('+a.q.tax+'%)</small>':'—'),
  row('Vs. library',a=>{
   if(a.lib||!a.complete)return '—';
   const delta=cents(a.delivered)-cents(lib.delivered);
   return delta===0?'Same cost':'<b class="'+(delta<0?'ib-less':'ib-more')+'">'+usd(Math.abs(delta)/100)+(delta<0?' less':' more')+'</b>';
  }),
  row('Estimate source',a=>'<div class="ib-choose">'+button('edit',a.lib?'Charges':'Edit')+button('apply',a.q.id===active?'✓ In use':a.lib?'Use library':'Use bid',a.q.id===active?'ib-inuse':'',a.q.id===active||!a.complete)+'</div>','ib-action-row')
 ].join('');
 const rows=base.lines.map((r,i)=>row(esc(r.name)+note(qty(r.qty)+' '+r.unit),a=>{
  const v=a.rows[i];
  return !v?'<span class="ib-unquoted">Unquoted</span>':'<b>'+usd(v.total)+'</b>'+note(qty(v.packs)+' × '+v.pack+' '+v.unit+' at '+usd(v.netPrice)+'/pack')+
   (a.lib?note(v.supplier):v.fromLibrary?note('Library · '+v.supplier):'');
 })).join('');
 return '<div class="ib-matrix" tabindex="0"><table><thead><tr><th scope="col">Delivered materials'+note('Order total · USD')+'</th>'+keys+'</tr></thead><tbody>'+
  totals+'<tr class="ib-band"><th scope="row">Materials</th>'+offers.map(a=>'<td>'+esc(a.q.name)+'</td>').join('')+'</tr>'+rows+'</tbody></table></div>';
}
function entry(name,label,val,int=false,max=1e6,required=true,placeholder=''){
 return '<input data-ib-value="'+name+'" aria-label="'+esc(label)+'" type="number" inputmode="'+(int?'numeric':'decimal')+'" min="'+(int?1:name==='price'?0.01:0)+'" max="'+max+
  '" step="'+(int?1:0.01)+'" value="'+(Number.isFinite(val)?(int?val:val.toFixed(2)):'')+'" placeholder="'+esc(placeholder)+'"'+(required?' required':'')+'>';
}
function charges(q,lib){
 const field=(name,label,max)=>'<label>'+label+entry(name,label,q[name],false,max)+'</label>';
 return '<div class="ib-charges">'+field('freight','Freight ($)',1e7)+field('tax','Sales tax (%)',100)+(!lib?field('discount','Discount (%)',99.99):'')+'</div>';
}

export function mountBids({el,project,plans,book,order,download,commit,setPriceDirty=()=>{},active=()=>true}){
 const base=order||costOrder(plans,book),name=project.name||'Community';
 const invalid=validateBids(project.irrigationBids);
 const clone=x=>JSON.parse(JSON.stringify(x));
 let cfg=project.irrigationBids&&!invalid?clone(project.irrigationBids):blank();
 let dirty=false,closed=false,offers=[],bound=()=>{};
 const by=k=>el.querySelector('[data-ib="'+k+'"]');
 const live=()=>!closed&&active();
 const setDirty=v=>{dirty=v;setPriceDirty(v);};
 const n=priced(base);
 const filename=String(name).replace(/[^a-z0-9_-]+/gi,'-').slice(0,75);
 const scope=scopeName(base)+' · '+base.lines.length+' materials';
 el.classList.add('ib-work');
 function wire(fn){
  bound();
  const listener=e=>{
   const b=e.target.closest('[data-ib-act]');
   if(b&&live()&&!b.disabled)fn(b.dataset.ibAct,b);
  };
  el.addEventListener('click',listener);
  bound=()=>el.removeEventListener('click',listener);
 }
 function announce(s,warn=false){
  const a=by('status');
  if(!a)return;
  a.textContent=s;a.classList.toggle('ib-warn',warn);
 }
 function save(next,msg,j=0){
  if(!live())return;
  const bad=validateBids(next);
  if(bad){announce(bad,true);return;}
  if(!commit(next)){announce('Could not save. Reopen the project and try again.',true);return;}
  cfg=clone(next);setDirty(false);show(msg,j);
 }
 function show(msg='',j=0){
  if(!live())return;
  setDirty(false);
  el.oninput=null;
  if(!n||base.error||!base.lines.length){
   el.innerHTML='<p class="ip-empty">No priced lots. Check the lot plans before comparing bids.</p>';
   return;
  }
  const lib=library(cfg);
  offers=[lib,...cfg.quotes].map(q=>evaluate(base,q));
  const current=offers.find(a=>a.q.id===cfg.selected);
  const selected=current?.complete?cfg.selected:LIB;
  const stale=selected!==cfg.selected;
  const first=offers.length===1;
  const fault=invalid||(!current?.valid?'Check the bids against the current quantities.':'');
  const warning=fault||(stale?'The selected bid no longer covers this order. Library rates apply. Update the bid or choose the library.':'');
  const blankPanel='<aside class="ib-tip"><h3>Compare your first quote</h3>'+
   '<p>Use Request CSV for a material quote. For a complete installation, open Installer bid to share quantities without your prices.</p>'+
   '<p>Enter pack prices for a full bid, or combine a partial quote with library prices for the remaining items.</p>'+
   '<p>Choose a bid to update the estimate for every included lot. You can return to the price library at any time.</p></aside>';
  el.innerHTML='<div class="ib-tools"><div><h2>Supplier bids</h2><p>'+esc(scope)+'</p></div><div>'+
   button('rfq','Request CSV')+(!first?button('csv','Compare CSV'):'')+button('add','+ New bid','lq-primary',!!invalid||cfg.quotes.length>=limit)+'</div></div>'+
   '<div class="ib-main'+(first?' ib-first':'')+'">'+drawMatrix(offers,base,selected)+(first?blankPanel:'')+'</div>'+
   '<div class="ip-note ib-note" role="status" data-ib="status"></div>';
  const panel=el.querySelector('.ib-matrix');
  const target=el.querySelector('[data-ib-col="'+j+'"]');
  if(target&&j)panel.scrollLeft=Math.max(0,target.getBoundingClientRect().right-panel.getBoundingClientRect().right+1);
  if(stale)el.querySelector('[data-ib-act="apply"]').outerHTML=button('apply','Use library');
  if(invalid)el.querySelectorAll('[data-ib-act="edit"],[data-ib-act="apply"]').forEach(b=>{b.disabled=true;});
  announce(warning||msg||'Tax applies to net materials. Enter all freight charges for each option. Choosing a bid updates estimates only.',!!warning);
  wire((act,b)=>{
   const k=b.closest('td')?.cellIndex-1,a=offers[k];
   if(act==='rfq')download(filename+'-Irrigation-Quote-Request.csv',csvFile(rfq(name,base,plans)));
   if(act==='csv')download(filename+'-Irrigation-Bids.csv',csvFile(comparison(name,base,offers,selected,warning)));
   if(invalid)return;
   if(act==='add'&&cfg.quotes.length<limit){
    let id=1;while(cfg.quotes.some(q=>q.id==='b'+id))id++;
    edit({id:'b'+id,name:'',prices:{},discount:0,freight:0,tax:0,fill:false},-1);
   }
   if(act==='edit'&&a)edit(clone(a.q),k);
   if(act==='apply'&&a?.complete)save({...cfg,selected:a.q.id},a.q.name+(a.mixed?' + library':'')+' is now used in production costs.',k);
  });
 }
 function edit(q,index){
  const lib=q.id===LIB,adding=index===-1;
  const summary=lib?'Library charges':adding?'New supplier bid':'Edit bid';
  const lines=base.lines;
  const fields=lines.map(r=>{
   const v=q.prices?.[r.id];
   return '<tr data-ib-item="'+esc(r.id)+'"><th scope="row">'+esc(r.name)+note(qty(r.qty)+' '+r.unit+' · Library '+usd(r.total))+'</th>'+
    '<td>'+entry('pack',r.name+' · '+r.unit+' per pack',v?.pack??r.pack,true)+'</td>'+
    '<td>'+entry('price',r.name+' · pack price',v?.price,false,1e6,false,'—')+'</td><td data-ib-net></td></tr>';
  });
  const body=lib?'<div class="ib-feehelp"><h3>Price library</h3><p>Enter combined freight for all selected suppliers. Tax applies to materials after volume discounts. Freight is a separate all-in charge.</p><p>Change pack prices and volume tiers in Price library.</p></div>':
   '<div class="ib-matrix ib-sheet" tabindex="0"><table><thead><tr><th scope="col">Material</th><th scope="col">Pack size</th><th scope="col">$/pack</th><th scope="col">Net total</th></tr></thead><tbody>'+fields.join('')+'</tbody></table></div>';
  const terms=lib?'':'<label class="ib-fill"><input type="checkbox" data-ib="fill" '+(q.fill?'checked':'')+'>Fill unquoted items from library</label>'+
   '<p>Prices include volume breaks. An extra discount applies to quoted packs only. Enter all freight for this option. Sales tax applies to net materials.</p>';
  el.innerHTML='<div class="ib-tools"><div><h2>'+summary+'</h2><p>'+esc(scope)+'</p></div>'+
   (!adding&&!lib?button('remove','Remove bid','ib-remove'):'')+'</div>'+
   '<div class="ib-editor"><div class="ib-form">'+(!lib?'<label>Supplier / quote name<input type="text" data-ib="name" maxlength="80" autocomplete="off" placeholder="Supplier name" value="'+esc(q.name)+'" required></label>':'')+
   charges(q,lib)+terms+'<div class="ib-break" data-ib="break"></div></div>'+body+'</div>'+
   '<div class="ip-save"><div><b data-ib="preview"></b><small role="status" data-ib="status"></small></div>'+
   button('back','Cancel')+button('save',lib?'Save charges':'Save bid','lq-primary',true)+'</div>';
  const itemFields=[...el.querySelectorAll('[data-ib-item]')].map(tr=>({
   pack:tr.querySelector('[data-ib-value=pack]'),price:tr.querySelector('[data-ib-value=price]'),net:tr.querySelector('[data-ib-net]'),id:tr.dataset.ibItem
  }));
  const inputs=[...el.querySelectorAll('input')];
  const fingerprint=()=>JSON.stringify(inputs.map(i=>[i.value,i.checked,i.validity.badInput]));
  const initial=fingerprint();
  const read=k=>el.querySelector('[data-ib-value="'+k+'"]').valueAsNumber;
  const submit=el.querySelector('[data-ib-act=save]');
  let next;
  function refresh(){
   if(!live())return;
   setDirty(initial!==fingerprint());
   q.freight=read('freight');q.tax=read('tax');next=clone(cfg);
   let issue='';
   if(lib){next.tax=q.tax;next.freight=q.freight;}
   else{
    q.name=by('name').value.trim();q.fill=by('fill').checked;q.discount=read('discount');
    itemFields.forEach(({id,pack,price})=>{
     if(price.value===''&&!price.validity.badInput)delete q.prices[id];
     else q.prices[id]={price:price.valueAsNumber,pack:pack.valueAsNumber};
    });
    if(adding)next.quotes.push(q);else next.quotes[index-1]=q;
   }
   const a=evaluate(base,q);
   issue=validateBids(next)||(!a.valid?'Check the quote amounts.':'')||(!lib&&!Object.keys(q.prices).length?'Enter at least one pack price.':'');
   if(!issue&&(inputs.some(i=>i.validity.badInput)||itemFields.some(r=>!packSize(r.pack.valueAsNumber))))issue='Use whole packs and amounts with up to two decimal places.';
   if(!issue&&cfg.selected===q.id&&!a.complete)issue='Choose the library or a complete bid before saving this partial bid.';
   itemFields.forEach(({net},i)=>{
    const r=a.rows[i];
    net.innerHTML=r?usd(r.total)+note(r.fromLibrary?'Library':qty(r.packs)+(r.packs===1?' pack':' packs')):'—';
   });
   const amount=(label,n)=>'<div><span>'+label+'</span><strong>'+usd(n)+'</strong></div>';
   by('break').innerHTML=amount(a.complete?'Net materials':'Quoted subtotal',a.subtotal)+
    (a.complete?amount('Freight',q.freight)+amount('Tax',a.tax)+amount('Delivered',a.delivered):'');
   by('preview').textContent=a.complete?usd(a.delivered)+' delivered · '+coverageLabel(a):coverageLabel(a);
   announce(issue||(a.mixed?'Uses library prices for '+(a.count-a.quoted)+' items.':a.complete?cfg.selected===q.id?'Changes apply to the production estimate.':'Save, then choose Use bid to update production costs.':'Save a partial bid to finish later.'),!!issue&&dirty);
   submit.disabled=!dirty||!!issue;
  }
  el.oninput=refresh;
  wire(act=>{
   if(act==='back'&&(!dirty||confirm('Discard unsaved bid edits?')))show('',index);
   if(act==='remove'&&index>0&&confirm('Remove '+cfg.quotes[index-1].name+' from this project?'+(q.id===cfg.selected?' Costs will return to library prices.':''))){
    const keep=cfg.quotes.filter(item=>item.id!==q.id);
    save({...cfg,selected:q.id===cfg.selected?LIB:cfg.selected,quotes:keep},'Bid removed.');
   }
   if(act==='save'){
    refresh();
    if(!submit.disabled)save(next,lib?'Library charges saved.':q.id===cfg.selected?'Bid and production costs updated.':'Bid saved. Choose a complete option to change production costs.',adding?next.quotes.length:index);
   }
  });
  refresh();
 }
 show();
 return {dirty:()=>dirty,destroy(){closed=true;bound();el.oninput=null;el.classList.remove('ib-work');}};
}

// Keep the optimizer's trial orders on the same bid, freight and tax rules.
export {coverage,delivered};
