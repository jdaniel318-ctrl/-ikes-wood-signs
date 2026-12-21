// The cost view uses the same one-placement-per-lot inputs as the production
// exports. Price changes never alter geometry, customer choices or approvals.
import {costOrder,normalizeBook,validateBook} from './takeoff-irrigation-prices.mjs?v=r75';
import {planIrrigation} from './takeoff-irrigation-model.mjs?v=r75';
import {costRows} from './takeoff-irrigation-cost-file.mjs?v=r75';
import {editLibrary} from './takeoff-irrigation-library.mjs?v=r75';

const fmt=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const usd=v=>Number.isFinite(v)?fmt.format(v):'—';
const qty=v=>Number.isFinite(v)?v.toLocaleString('en-US'):'—';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fileBase=name=>String(name||'AcornDoor').replace(/[^a-z0-9_-]+/gi,'-').slice(0,75);
const line=(...cells)=>cells.map(v=>{
 let s=String(v??'').replace(/[\r\n\t]+/g,' ');
 if(typeof v==='string'&&/^\s*[=+@-]/.test(s))s="'"+s;
 return '"'+s.replace(/"/g,'""')+'"';
}).join(',');
const paths={
 plan:'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16M15 5v16',
 costs:'M4 20V9h4v11zM10 20V4h4v16zM16 20v-8h4v8z',
 library:'M3 6a2 2 0 0 1 2-2h6l10 10-7 7L3 10zM8 8a.8.8 0 1 1-1.6 0 .8.8 0 0 1 1.6 0',
 down:'M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5',
 more:'M9 6l6 6-6 6'
};
const icon=k=>'<svg viewBox="0 0 24 24" class="lq-icon" aria-hidden="true"><path d="'+paths[k]+'"/></svg>';
const compact=p=>p.error?{error:p.error}:{materials:p.materials,heads:p.heads.length,zones:p.zones.length};
const entries=[['plan','Lot plan'],['costs','Costs'],['library','Price library']];
const tabs=[['lots','By lot'],['order','Order list'],['suppliers','By supplier']];
const table=(head,rows)=>'<table><thead><tr>'+head.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table>';
const partLink=r=>'<button type="button" class="ip-link" data-ip-rate="'+esc(r.id)+'">'+esc(r.name)+'</button>';
const details=msg=>'<small>'+esc(msg)+'</small>';
const marker=(text,warn=false)=>'<span class="ip-marker'+(warn?' ip-warn':'')+'">'+esc(text)+'</span>';
const tier=r=>r.discount?marker(r.discount+'% off'):'—';
const pack=(r)=>qty(r.packs)+(r.pack>1?' × '+qty(r.pack)+' '+esc(r.unit):' '+esc(r.unit));
export function mountCosts({dialog:d,project,results,load,active,download,savePrices,current,setPriceDirty,switchLot}){
 const planView=['.ir-header','.ir-grid','.ir-foot'].map(k=>d.querySelector(k));
 const amount=d.querySelector('[data-ir=amount]');
 const nav=document.createElement('div');
 nav.className='ip-nav';
 nav.innerHTML='<div class="ip-segments" role="group" aria-label="Production workspace">'+entries.map(([k,l])=>'<button type="button" data-ip-view="'+k+'" aria-pressed="'+(k==='plan')+'">'+icon(k)+l+'</button>').join('')+'</div><span data-ip="caption"></span>';
 planView[0].before(nav);
 d.insertAdjacentHTML('beforeend','<section class="ip-costs" data-ip="costs" hidden></section><section class="ip-library" data-ip="library" hidden></section>');
 const get=k=>d.querySelector('[data-ip="'+k+'"]');
 const board=get('costs'),editor=get('library');
 let book=normalizeBook(project.irrigationPrices),section='plan',pane='lots',focus=0,search='',filter='all',sort='original';
 let plans,order,solo,priced,combinedSavings,worker,clock,timeout,epoch=0,library=null;
 // This dialog has a fixed input geometry. Cache compact takeoffs by position
 // and settings only until the dialog is closed. No prices enter the worker.
 const cache=new Map();
 const badBook=()=>project.irrigationPrices!=null&&!!validateBook(project.irrigationPrices);
 const hasRates=()=>project.irrigationPrices&&!badBook();
 function caption(){
  get('caption').innerHTML=badBook()?marker('Invalid prices · Using starter rates',true):
    marker(hasRates()?'Project rates':'Starter rates')+'<span>Materials only · USD</span>';
 }
 caption();
 function updateLot(){
  const {plan}=current();
  const a=plan.error?plan:costOrder([plan],book).lots[0];
  amount.innerHTML='<span>Lot materials<b>'+ (a.error?'Check lot':usd(a.total))+'</b></span>'+icon('more');
  amount.setAttribute('aria-label',a.error?'Review unpriced lot':'Lot materials '+usd(a.total)+' · View costs');
 }
 function cancel(){
  epoch++;clearTimeout(clock);clearTimeout(timeout);worker?.terminate();worker=null;
 }
 function go(key,itemId){
  if(!active())return;
  if(section==='library'&&key!=='library'&&library?.dirty()&&!confirm('Discard unsaved prices for this community?'))return;
  cancel();
  if(section==='library'){library=null;setPriceDirty(false);editor.replaceChildren();}
  section=key;
  d.dataset.ipSection=key;
  for(const el of planView)el.hidden=key!=='plan';
  for(const b of nav.querySelectorAll('[data-ip-view]'))b.setAttribute('aria-pressed',b.dataset.ipView===key);
  board.hidden=key!=='costs';editor.hidden=key!=='library';
  d.scrollTop=0;
  if(key==='plan'){pane='lots';updateLot();return;}
  if(key==='costs'){compute();return;}
  library=editLibrary({el:editor,book,itemId,project,active:()=>active()&&section==='library',
    current,results,plans:cacheComplete(),setPriceDirty,download,usd,qty,esc,icon,fileBase,
    commit:updated=>{
     if(!active()||section!=='library'||!savePrices?.(updated))return false;
     book=updated;caption();updateLot();return true;
    }});
 }
 for(const b of nav.querySelectorAll('[data-ip-view]'))b.onclick=()=>{
  if(section!==b.dataset.ipView)go(b.dataset.ipView);
 };
 amount.onclick=()=>{pane='lot';focus=current().i;go('costs');};

 function snapshot(){
  const {i:ri,plan,input}=current();
  return results.map((q,i)=>{
   const values=i===ri?input:load(i);
   const basis=i===ri?'Current draft':values?.gpm?'Saved':'Example';
   // The selected plan may include transient inputs. Do not store it as the
   // cached saved estimate for this lot, even when switching via the list.
   if(i===ri)return {basis,plan:compact(plan)};
   const key=JSON.stringify(values);
   const stored=cache.get(i);
   return {basis,input:values,key,plan:stored?.key===key?stored.plan:null};
  });
 }
 function cacheComplete(){
  const work=snapshot();
  return work.every(v=>v.plan)?work.map(r=>({...r.plan,basis:r.basis})):null;
 }
 function compute(){
  const ticket=epoch,alive=()=>ticket===epoch&&active()&&section==='costs';
  const work=snapshot(),pending=[];
  work.forEach((r,i)=>{if(!r.plan)pending.push(i);});
  const n=work.length;
  let at=0;
  function finish(){
   if(!alive())return;
   worker?.terminate();worker=null;
   plans=work.map(r=>({...r.plan,basis:r.basis}));
   try{
    order=costOrder(plans,book);
    solo=plans.map((p,i)=>order.lots[i].error?null:costOrder([p],book));
    priced=solo.filter(Boolean).length;
    const separate=solo.reduce((a,r)=>a+(r?Math.round(r.total*100):0),0);
    combinedSavings=(separate-Math.round(order.total*100))/100;
    show();
   }catch{
    board.innerHTML='<p class="ip-empty" role="alert">Could not total this order. Check the price library and lot inputs.</p>';
   }
  }
  if(!pending.length)return finish();
  board.innerHTML='<div class="ip-wait"><div data-ip="progress" role="status"><h2>Pricing the community</h2><p></p><progress max="'+n+'"></progress></div></div>';
  function accept(i,plan){
   if(!alive()||i!==pending[at])return;
   clearTimeout(timeout);
   const r=work[i];r.plan=plan;
   cache.set(i,{key:r.key,plan});
   at++;next();
  }
  function fallback(){
   if(!alive())return;
   clearTimeout(timeout);worker?.terminate();worker=null;
   next();
  }
  function next(){
   if(!alive())return;
   if(at===pending.length)return finish();
   const i=pending[at],q=results[i],input=work[i].input;
   const progress=get('progress');
   progress.querySelector('p').textContent=(n-pending.length+at)+' of '+n+' lots checked · '+q.name;
   progress.querySelector('progress').value=n-pending.length+at;
   if(worker){
    try{
     const data={};
     for(const k of ['boundary','parts','garage','drive','walks','sidewalks','inlets','sodSF','status','settings','siteIssues'])data[k]=q[k];
     worker.postMessage({i,q:data,input});
     timeout=setTimeout(fallback,15000);
     return;
    }catch{worker.terminate();worker=null;}
   }
   // Module workers may be disabled on a managed iPad. Yield between lots
   // in that case, and stop immediately when the dialog closes.
   clock=setTimeout(()=>{
    if(!alive())return;
    let plan;
    try{plan=compact(planIrrigation(q,input));}
    catch{plan={error:'Unable to calculate. Check lot geometry.'};}
    accept(i,plan);
   },8);
  }
  try{
   worker=new Worker(new URL('./takeoff-irrigation-worker.mjs?v=r75',import.meta.url),{type:'module'});
   worker.onmessage=e=>accept(e.data.i,e.data.plan);
   worker.onerror=e=>{e.preventDefault();fallback();};
  }catch{worker=null;}
  next();
 }

 function metrics(){
  const skipped=results.length-priced;
  const kpi=(label,value,sub,attr='')=>'<div><small>'+esc(label)+'</small><strong '+attr+'>'+esc(value)+'</strong><span>'+esc(sub)+'</span></div>';
  return '<div class="ip-metrics">'+
   kpi(skipped?'Partial community order':'Community order',priced?usd(order.total):'—',priced?usd(order.savings)+' in volume discounts':'No priced lots','data-ip="total"')+
   kpi('Lots priced',priced+' of '+results.length,skipped?skipped+' excluded · Check layouts':'All estimates included')+
   kpi('Average per lot',priced?usd(order.total/priced):'—','Priced lots only')+
   kpi('Savings together',priced?usd(combinedSavings):'—','Compared with separate orders')+'</div>';
 }
 function show(){
  const {dirty,i}=current();
  const note='Material estimate only. Excludes tax, freight, labor, permits and testing. Confirm supplier rates, supply and backflow.';
  const info=dirty?'Unsaved lot inputs · '+results[i].name+(solo[i]?' included as drafted. ':' excluded until corrected. '):'';
  board.innerHTML=metrics()+'<div class="ip-tools"><div class="ip-segments" role="group" aria-label="Community costs">'+tabs.map(([k,label])=>'<button type="button" data-ip-tab="'+k+'" aria-pressed="'+(pane===k||pane==='lot'&&k==='lots')+'">'+label+'</button>').join('')+
   '</div><button type="button" data-ip="csv">'+icon('down')+'Cost CSV</button></div>'+
   '<div class="ip-content" data-ip="content"></div><div class="ip-note">'+(info?'<b>'+esc(info)+'</b>':'')+note+'</div>';
  get('csv').onclick=()=>{
   if(!active()||section!=='costs')return;
   const rows=costRows(project,results,plans,book,order,line);
   download(fileBase(project.name)+'-Irrigation-Costs.csv',new Blob(['\uFEFF'+rows.join('\r\n')],{type:'text/csv;charset=utf-8'}));
  };
  for(const b of board.querySelectorAll('[data-ip-tab]'))b.onclick=()=>{pane=b.dataset.ipTab;show();};
  const content=get('content');
  if(pane==='lot')detail(content);
  else if(pane==='lots')list(content);
  else if(pane==='order')purchase(content);
  else suppliers(content);
 }
 function list(el){
  el.innerHTML='<div class="ip-filter"><input type="search" placeholder="Find a lot or home" aria-label="Find a lot or home" data-ip="find">'+
   '<select aria-label="Show lots" data-ip="filter"><option value="all">All lots</option><option value="yes">Priced</option><option value="no">Excluded</option></select>'+
   '<select aria-label="Sort lot costs" data-ip="sort"><option value="original">Plan order</option><option value="high">Highest share</option><option value="low">Lowest share</option></select>'+
   '<small data-ip="found"></small></div><div class="ip-scroll" data-ip="rows" tabindex="0"></div>'+
   '<p class="ip-help">Tap a lot for its materials. Community shares reflect how much of each item a lot needs. Filters leave the order total unchanged.</p>';
  get('find').value=search;get('filter').value=filter;get('sort').value=sort;
  const refresh=()=>{
   const indices=results.map((_,i)=>i).filter(i=>{
    const q=results[i];
    return (filter==='all'||(filter==='yes')===!!solo[i])&&[q.name,q.plan,q.code].join(' ').toLowerCase().includes(search.toLowerCase().trim());
   });
   if(sort!=='original')indices.sort((a,b)=>!solo[a]||!solo[b]?Number(!solo[a])-Number(!solo[b]):(order.lots[a].total-order.lots[b].total)*(sort==='high'?-1:1));
   get('found').textContent=indices.length+' shown';
   get('rows').innerHTML=indices.length?table(['Lot / sheet','Home','Heads','Zones','Separate order','Community share',''],indices.map(i=>{
    const q=results[i],a=order.lots[i],p=plans[i],err=a.error;
    return '<tr data-ip-lot="'+i+'"'+(i===current().i?' class="ip-current"':'')+'><td><button type="button" class="ip-link">'+esc(q.name)+'</button>'+'<small><span class="ip-narrow">'+esc(q.plan||'No placement')+' · </span>'+esc(q.code)+'</small></td>'+
     '<td>'+esc(q.plan||'No placement')+details(err?'Excluded':(q.status==='review'?'Review · ':'')+(i===current().i?(current().dirty?'Draft':load(i)?.gpm?'Saved':'Example'):p.basis))+'</td>'+
     (err?'<td colspan="4" class="ip-reason">'+esc(q.reason||err)+'</td>':'<td>'+qty(p.heads)+'</td><td>'+qty(p.zones)+'</td><td>'+usd(solo[i].total)+'</td><td><strong>'+usd(a.total)+'</strong></td>')+
     '<td>'+icon('more')+'</td></tr>';
   }).join('')):'<p class="ip-empty">No matching lots. Change the search or filter.</p>';
  };
  get('find').oninput=e=>{search=e.target.value;refresh();};
  get('filter').onchange=e=>{filter=e.target.value;refresh();};
  get('sort').onchange=e=>{sort=e.target.value;refresh();};
  refresh();
 }
 function detail(el){
  const i=focus,q=results[i],one=solo[i],a=order.lots[i];
  const named=[q.name,q.code,q.plan].filter(Boolean).join(' · ');
  const summary='<div class="ip-filter"><button type="button" data-ip="back">‹ All lots</button><h3>'+esc(named)+'</h3><button type="button" data-ip="open">View lot plan '+icon('more')+'</button></div>';
  if(!one){el.innerHTML=summary+'<p class="ip-empty">Excluded from this order. '+esc(q.reason||a.error)+'</p>';return;}
  const costs=new Map(a.lines.map(r=>[r.id,r.total]));
  el.innerHTML=summary+'<div class="ip-scroll" tabindex="0">'+table(['Material / supplier','Needed','Buy separately','Net / pack','Separate order','Community share'],
   one.lines.map(r=>'<tr><td>'+partLink(r)+details(r.supplier)+'</td><td>'+qty(r.qty)+' '+esc(r.unit)+'</td><td>'+pack(r)+'</td><td>'+usd(r.netPrice)+(r.discount?details(r.discount+'% off'):'')+'</td><td>'+usd(r.total)+'</td><td><strong>'+usd(costs.get(r.id))+'</strong></td></tr>').join(''))+'</div>'+
   '<div class="ip-total"><b>'+esc(q.name)+'</b><span>Separate order <b>'+usd(one.total)+'</b></span><span>Community share <b>'+usd(a.total)+'</b></span></div>';
 }
 function purchase(el){
  el.innerHTML='<div class="ip-scroll" tabindex="0">'+table(['Material / supplier','Needed','Packs × size','List / pack','Volume','Net / pack','Total'],
   order.lines.map(r=>'<tr><td>'+partLink(r)+details(r.supplier)+'</td><td>'+qty(r.qty)+' '+esc(r.unit)+'</td><td>'+pack(r)+'</td><td>'+usd(r.price)+'</td><td>'+tier(r)+'</td><td>'+usd(r.netPrice)+'</td><td><strong>'+usd(r.total)+'</strong></td></tr>').join(''))+
    (!priced?'<p class="ip-empty">No lots priced. Review excluded lots under By lot.</p>':'')+'</div>'+
    '<div class="ip-total"><span>Before discounts <b>'+usd(priced?order.base:null)+'</b></span><span>Volume discounts <b>'+usd(priced?order.savings:null)+'</b></span><span>Order <b>'+usd(priced?order.total:null)+'</b></span></div>';
 }
 function suppliers(el){
  const buckets=new Map();
  for(const r of order.lines){
   if(!buckets.has(r.vendor))buckets.set(r.vendor,[]);
   buckets.get(r.vendor).push(r);
  }
  const money=arr=>arr.reduce((sum,r)=>sum+Math.round(r.total*100),0)/100;
  el.innerHTML='<div class="ip-scroll ip-suppliers" tabindex="0">'+([...buckets].sort((a,b)=>money(b[1])-money(a[1])).map(([name,parts])=>
   '<details><summary><b>'+esc(name)+'</b><span>'+parts.length+(parts.length===1?' item':' items')+'</span><strong>'+usd(money(parts))+'</strong></summary>'+
   table(['Material','Packs × size','Discount','Net / pack','Total'],parts.map(r=>'<tr><td>'+partLink(r)+'</td><td>'+pack(r)+'</td><td>'+tier(r)+'</td><td>'+usd(r.netPrice)+'</td><td>'+usd(r.total)+'</td></tr>').join(''))+'</details>').join('')||'<p class="ip-empty">No orders to group. Review excluded lots under By lot.</p>')+'</div>'+
   '<p class="ip-help">Expand a supplier for purchasing quantities. Tap a material to compare quotes or edit its rate.</p>';
 }
 board.onclick=e=>{
  if(!active()||section!=='costs')return;
  const lot=e.target.closest('[data-ip-lot]'),rate=e.target.closest('[data-ip-rate]');
  if(lot){focus=+lot.dataset.ipLot;pane='lot';show();}
  else if(rate)go('library',rate.dataset.ipRate);
  else if(e.target.closest('[data-ip=back]')){pane='lots';show();}
  else if(e.target.closest('[data-ip=open]')&&switchLot(focus)){pane='lots';go('plan');}
 };
 return {updateLot,destroy:()=>{cancel();cache.clear();library=null;}};
}
