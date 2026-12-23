import {sameReserve,sameValue} from './takeoff-irrigation-reserve.mjs?v=r84';
import {mountOptimizer} from './takeoff-irrigation-optview.mjs?v=r84';
import {mountCommunity} from './takeoff-irrigation-community.mjs?v=r84';
import {yardFor,below,resetLotTargets} from './takeoff-irrigation-policy.mjs?v=r84';
import {mountIndex} from './takeoff-irrigation-index.mjs?v=r84';
import {mountContractors} from './takeoff-irrigation-contractors.mjs?v=r84';
import {mountInstaller} from './takeoff-irrigation-installer.mjs?v=r84';
import {bidOrder,mountBids} from './takeoff-irrigation-bids.mjs?v=r84';
import {installed,ratesFor,editInstall,summarizePlan as compact,mix,nozzleMix,homeLabel,rateError} from './takeoff-irrigation-install.mjs?v=r84';
// The cost view uses the same one-placement-per-lot inputs as the production
// exports. Price changes never alter geometry, customer choices or approvals.
import {costOrder,normalizeBook,validateBook} from './takeoff-irrigation-prices.mjs?v=r84';
import {planIrrigation} from './takeoff-irrigation-model.mjs?v=r84';
import {costRows} from './takeoff-irrigation-cost-file.mjs?v=r84';
import {editLibrary} from './takeoff-irrigation-library.mjs?v=r84';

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
 optimize:'M3 5h18M3 5v15h18M6 10l4 4 4-3 6 6m-5 0h5v-5',
 yard:'M3 17V7m6 10V3m6 14v-7m6 7V5M1 20h22M1 10h4M7 6h4m2 7h4m2-4h4',
 index:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 contractors:'M5 4h14v17H5zM9 2h6v4H9zM8 16l3-4 3 2 3-5', 
 installer:'M8 5H5v16h14V5h-3M9 3h6v4H9zM8 12l2 2 5-5M8 17h8',
 bids:'M3 5h18v14H3zM9 6v12m6-12v12M3 10h18M5 14h2m4 0h2m4 0h2',
 install:'M3 7h18M3 17h18M7 4v6h3V4zM14 14v6h3v-6z',
 plan:'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16M15 5v16',
 costs:'M4 20V9h4v11zM10 20V4h4v16zM16 20v-8h4v8z',
 library:'M3 6a2 2 0 0 1 2-2h6l10 10-7 7L3 10zM8 8a.8.8 0 1 1-1.6 0 .8.8 0 0 1 1.6 0',
 down:'M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5',
 more:'M9 6l6 6-6 6'
};
const icon=k=>'<svg viewBox="0 0 24 24" class="lq-icon" aria-hidden="true"><path d="'+paths[k]+'"/></svg>';
const entries=[['plan','Lot plan'],['index','Lot index'],['yard','Yard settings'],['optimize','Optimize'],['costs','Costs'],['installer','Installer bid'],['contractors','Contractor bids'],['bids','Supplier bids'],['install','Install rates'],['library','Price library']];
const tabs=[['order','Total materials'],['lots','By lot'],['suppliers','By supplier']];
const table=(head,rows)=>'<table><thead><tr>'+head.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table>';
const partLink=r=>'<button type="button" class="ip-link" data-ip-rate="'+esc(r.id)+'">'+esc(r.name)+'</button>';
const details=msg=>'<small>'+esc(msg)+'</small>';
const marker=(text,warn=false)=>'<span class="ip-marker'+(warn?' ip-warn':'')+'">'+esc(text)+'</span>';
const tier=r=>r.discount?marker(r.discount+'% off'):'—';
const pack=(r)=>qty(r.packs)+(r.pack>1?' × '+qty(r.pack)+' '+esc(r.unit):' '+esc(r.unit));
export function mountCosts({dialog:d,project,results,load,active,download,savePrices,saveCosts,current,setPriceDirty,switchLot,drawing,reloadLot}){
 const planView=['.ir-header','.ir-grid','.ir-foot'].map(k=>d.querySelector(k));
 const amount=d.querySelector('[data-ir=amount]');
 const nav=document.createElement('div');
 nav.className='ip-nav';
 nav.innerHTML='<div class="ip-segments" role="group" aria-label="Production workspace">'+entries.map(([k,l])=>'<button type="button" data-ip-view="'+k+'" aria-pressed="'+(k==='plan')+'">'+icon(k)+l+'</button>').join('')+'</div><span data-ip="caption"></span>';
 planView[0].before(nav);
 d.insertAdjacentHTML('beforeend','<section class="io-work" data-ip="optimize" hidden></section><section class="iy-work" data-ip="yard" hidden></section><section class="ic-work" data-ip="contractors" hidden></section><section class="ic-work" data-ip="index" hidden></section><section class="ip-costs" data-ip="costs" hidden></section><section class="ip-library" data-ip="install" hidden></section><section class="iq-work" data-ip="installer" hidden></section><section data-ip="bids" hidden></section><section class="ip-library" data-ip="library" hidden></section>');
 const get=k=>d.querySelector('[data-ip="'+k+'"]');
 const board=get('costs'),editor=get('library');
 let book=normalizeBook(project.irrigationPrices),section='plan',pane='order',focus=0,search='',filter='all',sort='original';
 let plans,order,libraryOrder,solo,priced,combinedSavings,worker,clock,timeout,epoch=0,library=null;
 // Compact summaries only. Invalidate a changed house even when settings match.
 const cache=new Map(),indexState={},optState={};
 const openLot=i=>{if(switchLot(i))go('plan');};
 const badBook=()=>project.irrigationPrices!=null&&!!validateBook(project.irrigationPrices);
 const hasRates=()=>project.irrigationPrices&&!badBook();
 const panel=d.querySelector('[data-ir=split]'),print=d.querySelector('[data-ir=print]'),lotCSV=d.querySelector('[data-ir=csv]');
 const nr=v=>Number.isFinite(v)?qty(Math.round(v)):'—';
 const share=(name,v)=>'<div><small>'+name+'</small><b>'+usd(v)+'</b></div>';
 const invoice=lot=>share('Materials¹',lot.delivered)+share('Labor',lot.labor)+share('Equipment',lot.equipment);
 function caption(){
  get('caption').innerHTML=badBook()?marker('Invalid prices · Using starter rates',true):
    marker(hasRates()?'Project rates':'Starter prices')+'<span>'+(rateError(project.irrigationInstall)?'Example install rates':'Saved install rates')+'</span>';
 }
 caption();
 const basisLabel=(i,q=results[i])=>[below(plans?.[i])?'Below '+plans[i].reachTarget+'%':'',q.irrigationOverride?'House override':q.irrigationNotice?'House changed':'',q.status==='review'?'Review':'',i===current().i&&current().dirty?'Draft':load(i)?.gpm?'Saved':'Example'].filter(Boolean).join(' · ');
 function lotCard(){
  const i=current().i,l=order.lots[i];
  lotCSV.disabled=print.disabled=!!l.error;
  amount.innerHTML='<span>Lot installed<b>'+(l.error?'Check lot':usd(l.installed))+'</b></span>'+icon('more');
  amount.setAttribute('aria-label',l.error?'Review unpriced lot':'Installed cost '+usd(l.installed)+' · View costs');
  panel.hidden=!!l.error;
  if(l.error)return;
  panel.innerHTML='<div class="it-split">'+invoice(l)+'</div><small>'+esc('¹ Delivered share · '+(order.bidWarning||order.bidName))+'</small>';
  const target=d.querySelector('[data-ir=materials]');
  const notes=new Map(current().plan.materials.map(m=>[m.name,m.note]));
  const nozzle=current().plan.materials.filter(m=>m.name.includes('nozzle')).map(m=>m.qty+' × '+m.name+' · '+m.note.split(' Verify')[0]).join(' / ');
  const ids=new Map(book.items.map(m=>[m.id,m]));
  const rows=l.lines.map(r=>{
   const note=r.id==='nozzle'?nozzle:r.id==='manifold'?mix([plans[i]])+' · '+ids.get(r.id).note:notes.get(r.name)||ids.get(r.id)?.note;
   return '<tr><td><details><summary>'+esc(r.name)+'</summary><small>'+esc(r.supplier)+' · '+esc(note)+'</small></details></td><td>'+qty(r.qty)+' '+esc(r.unit)+'</td><td>'+usd(r.total)+'</td></tr>';
  }).join('');
  target.innerHTML=table(['Material','Needed','Share'],rows)+'<div class="it-sub">'+esc('Materials '+usd(l.total)+' · Freight '+usd(l.freight)+' · Tax '+usd(l.tax))+'<br>'+esc(nr(l.trench)+' ft trench · '+qty(l.laborHours)+' labor hr · '+qty(l.machineHours)+' machine hr')+'</div>';
 }
 function updateLot(){
  if(section!=='plan'||!active())return;
  cancel();
  const p=current().plan;
  order=null;print.disabled=lotCSV.disabled=true;
  amount.innerHTML='<span>Lot installed<b>'+(p.error?'Check lot':'Pricing…')+'</b></span>'+icon('more');
  amount.setAttribute('aria-label','View installed costs');
  panel.hidden=true;
  if(p.error)return;
  d.querySelector('[data-ir=materials]').innerHTML=table(['Material','Needed'],p.materials.map(r=>'<tr><td>'+esc(r.name)+'</td><td>'+qty(r.qty)+' '+esc(r.unit)+'</td></tr>').join(''));
  clock=setTimeout(compute,45);
 }
 function cancel(){
  epoch++;clearTimeout(clock);clearTimeout(timeout);worker?.terminate();worker=null;
 }
 function go(key,itemId){
  if(!active())return;
  if(library?.dirty?.()&&!confirm('Discard unsaved changes to this community?'))return;
  cancel();
  library?.destroy?.();library=null;setPriceDirty(false);
  for(const s of [editor,get('yard'),get('optimize'),get('index'),get('contractors'),get('bids'),get('installer'),get('install'),board]){s.replaceChildren();s.hidden=true;}
  section=key;
  d.dataset.ipSection=key;
  for(const el of planView)el.hidden=key!=='plan';
  for(const b of nav.querySelectorAll('[data-ip-view]'))b.setAttribute('aria-pressed',b.dataset.ipView===key);
  if(key!=='plan')get(key).hidden=false;
  d.scrollTop=0;
  if(key==='plan'){pane='order';updateLot();return;}
  compute(itemId);
 }
 function showLibrary(itemId){
  library=editLibrary({el:editor,book,itemId,project,active:()=>active()&&section==='library',
    current,results,plans,setPriceDirty,download,usd,qty,esc,icon,fileBase,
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
   if(i===ri){
    const fresh=compact(plan);
    if(!current().dirty)cache.set(i,{key:JSON.stringify(load(i)),plan:fresh});
    return {basis:current().dirty?basis:load(i)?.gpm?'Saved':'Example',plan:fresh};
   }
   const key=JSON.stringify(values);
   const stored=cache.get(i);
   return {basis,input:values,key,plan:stored?.key===key?stored.plan:null};
  });
 }
 function applyOrder(){
  libraryOrder=costOrder(plans,book);
  order=installed(bidOrder(plans,book,project.irrigationBids,libraryOrder),plans,ratesFor(project));
 }
 function keep(key,value){
  if(!active())return false;
  const previous=project[key];project[key]=value;
  try{
   applyOrder();
   if(!saveCosts?.())throw Error('Could not save.');
   caption();return true;
  }catch{project[key]=previous;applyOrder();return false;}
 }
 function compute(itemId){
  const ticket=epoch,alive=()=>ticket===epoch&&active();
  const display=section==='plan'?null:get(section);
  const work=snapshot(),pending=[];
  work.forEach((r,i)=>{if(!r.plan)pending.push(i);});
  const n=work.length;
  let at=0;
  function finish(){
   if(!alive())return;
   worker?.terminate();worker=null;
   plans=work.map(r=>({...r.plan,basis:r.basis}));
   try{
    // Build from takeoffs before any purchase, supplier or installation math.
    if(section==='installer'){
     library=mountInstaller({el:display,community:project.name,results,plans,fullPlan,index:current().i,
      download,active:()=>alive()&&section==='installer'});
     return;
    }
    if(section==='index'){
     library=mountIndex({el:display,community:project.name,results,plans,index:current().i,openLot,esc,state:indexState,preferred:yardFor(project).target});
     return;
    }
    applyOrder();
    if(section==='optimize'){
     library=mountOptimizer({el:display,project,book,results,plans,order,load,esc,usd,download,fileBase,line,drawing,
      state:optState,nav:go,openLot,startMode:itemId,
      saveReserve:(r,budget,prefs)=>{
       if(!alive()||section!=='optimize'||current().dirty)return false;
       const old=project.irrigationReserve,prev=project.irrigationAllowance,oldPrefs=project.irrigationValue;
       const match=()=>sameReserve(project.irrigationReserve,r)&&project.irrigationAllowance===budget&&sameValue(prefs,project.irrigationValue);
       try{
        project.irrigationValue={...prefs};project.irrigationAllowance=budget;
        project.irrigationReserve={unit:r.unit,value:r.value};
        if(!match()||!saveCosts?.()||!match())throw Error('Could not confirm both limits.');
       }catch{
        if(oldPrefs===undefined)delete project.irrigationValue;else project.irrigationValue=oldPrefs;
        if(prev===undefined)delete project.irrigationAllowance;else project.irrigationAllowance=prev;
        if(old===undefined)delete project.irrigationReserve;else project.irrigationReserve=old;
        return false;
       }
       reloadLot();return true;
      },lotDirty:current().dirty,active:()=>alive()&&section==='optimize',commit:change=>{
       if(!alive()||section!=='optimize'||current().dirty)return false;
       const old=project.irrigationYard;
       project.irrigationYard=change.policy;
       try{if(!saveCosts?.())throw Error('Save unavailable');}
       catch{project.irrigationYard=old;return false;}
       cache.clear();
       change.plans?.forEach((plan,i)=>cache.set(i,{key:JSON.stringify(load(i)),plan}));
       indexState.text='';indexState.filter='all';indexState.scroll=0;
       optState.preview=null;optState.previous=null;optState.pool=null;
       reloadLot();go(change.plans?'optimize':'plan');return true;
      }});
     return;
    }
    if(section==='yard'){
     library=mountCommunity({el:display,project,results,plans,order,book,load,esc,usd,nav:go,lotDirty:current().dirty,
      active:()=>alive()&&section==='yard',apply:b=>{
       if(!alive()||current().dirty||section!=='yard')return false;
       const old=project.irrigationYard,prior=project.lotIrrigation;
       try{
        if(!b.keep)project.lotIrrigation=resetLotTargets(prior);
        project.irrigationYard=b.policy;
        if(!saveCosts?.())throw Error('Save unavailable');
       }catch{
        project.irrigationYard=old;project.lotIrrigation=prior;return false;
       }
       cache.clear();
       b.plans.forEach((plan,i)=>cache.set(i,{key:JSON.stringify(load(i)),plan}));
       indexState.text='';indexState.scroll=0;indexState.filter='all';
       reloadLot();go('plan');return true;
      }});
     return;
    }
    if(section==='contractors'){
     const basis=[order.bidName,order.bidId==='library'||order.bidName?.endsWith(' + library')?(hasRates()?'Project prices':'Starter prices'):'',rateError(project.irrigationInstall)?'Example install rates':'Saved install rates'].filter(Boolean).join(' · ');
     library=mountContractors({el:display,project,results,plans,order,openLot,request:()=>go('installer'),basis,
      active:()=>alive()&&section==='contractors',commit:v=>keep('irrigationContractors',v),setPriceDirty,download,usd,esc,line,fileBase});
     return;
    }
    if(section==='plan'){
     lotCard();
     d.dispatchEvent(new Event('ir-prices-ready'));
     return;
    }
    if(section==='library')return showLibrary(itemId);
    if(section==='bids'){
     library=mountBids({el:display,project,plans,book,order:libraryOrder,download,commit:v=>keep('irrigationBids',v),setPriceDirty});
     return;
    }
    if(section==='install'){
     library=editInstall({el:display,project,plans,order,index:current().i,commit:v=>keep('irrigationInstall',v),setPriceDirty,usd,qty,esc,results});
     return;
    }
    solo=plans.map((p,i)=>order.lots[i].error?null:costOrder([p],order.bidBook||book));
    priced=order.priced;
    const separate=solo.reduce((a,r)=>a+(r?Math.round(r.total*100):0),0);
    combinedSavings=(separate-Math.round(order.total*100))/100;
    show();
   }catch(err){
    if(section==='installer'||section==='index'){
     console.error('Irrigation takeoff',err);
     display.innerHTML='<p class="ip-empty" role="alert">Unable to prepare quantities. Check the lot layouts before sharing.</p>';
     return;
    }
    console.error('Irrigation pricing',err);
    if(display)display.innerHTML='<p class="ip-empty" role="alert">Could not total this order. Check the price library and lot inputs.</p>';
    else amount.querySelector('b').textContent='Check rates';
   }
  }
  if(!pending.length)return finish();
  if(display)display.innerHTML='<div class="ip-wait"><div data-ip="progress" role="status"><h2>'+(section==='installer'||section==='index'?'Preparing quantities':'Pricing the community')+'</h2><p></p><progress max="'+n+'"></progress></div></div>';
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
   if(progress)progress.querySelector('p').textContent=(n-pending.length+at)+' of '+n+' lots checked · '+q.name;
   if(progress)progress.querySelector('progress').value=n-pending.length+at;
   else amount.querySelector('b').textContent=(n-pending.length+at)+' / '+n;
   if(worker){
    try{
     const data={};
     for(const k of ['name','code','houseSF','lotSF','plan','porch','reverse','reason','boundary','parts','garage','drive','walks','sidewalks','inlets','sodSF','status','settings','siteIssues'])data[k]=q[k];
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
   worker=new Worker(new URL('./takeoff-irrigation-worker.mjs?v=r84',import.meta.url),{type:'module'});
   worker.onmessage=e=>accept(e.data.i,e.data.plan);
   worker.onerror=e=>{e.preventDefault();fallback();};
  }catch{worker=null;}
  next();
 }

 function metrics(){
  const skipped=results.length-priced;
  const kpi=(label,value,sub,attr='')=>'<div><small>'+esc(label)+'</small><strong '+attr+'>'+esc(value)+'</strong><span>'+esc(sub)+'</span></div>';
  return '<div class="ip-metrics">'+
   kpi(skipped?'Installed · partial':'Installed cost',priced?usd(order.installed):'—',priced+' of '+results.length+' lots · '+(skipped?skipped+' excluded':'all included'),'data-ip="total"')+
   kpi('Delivered materials',priced?usd(order.delivered):'—',order.bidName)+
   kpi('Labor + equipment',priced?usd(order.labor+order.equipment):'—',usd(order.labor)+' + '+usd(order.equipment))+
   kpi('Installed per lot',priced?usd(order.installed/priced):'—','Average of priced lots')+'</div>';
 }
 function show(){
  const {dirty,i}=current();
  const info=['Internal exports include prices. Use Installer bid to share quantities.',order.bidWarning,dirty?'Unsaved inputs for '+results[i].name:'',plans.filter(p=>!p.error&&p.basis==='Example').length+' lots use example inputs','Direct cost estimate · Verify supply, rates and delivery. Permits and testing excluded.'].filter(Boolean).join(' · ');
  board.innerHTML=(pane==='lot'?'':metrics())+'<div class="ip-tools"><div class="ip-segments" role="group" aria-label="Community costs">'+tabs.map(([k,label])=>'<button type="button" data-ip-tab="'+k+'" aria-pressed="'+(pane===k||pane==='lot'&&k==='lots')+'">'+label+'</button>').join('')+
   '</div><div class="it-actions"><button type="button" data-ip="csv">'+icon('down')+'Cost CSV</button><button type="button" data-ip="pdf">'+icon('down')+(pane==='lot'?'Lot PDF':pane==='lots'?'Lots PDF':'List PDF')+'</button>'+(pane==='order'||pane==='lots'?'<button type="button" data-ip="packet" title="Shopping list, summary and all priced lot plans">'+icon('down')+'Full PDF</button>':'')+'</div></div>'+
   '<div class="ip-content" data-ip="content"></div><div class="ip-note">'+esc(info)+'</div>';
  get('csv').onclick=()=>{
   if(!active()||section!=='costs')return;
   const rows=costRows(project,results,plans,order.bidBook||book,order,line);
   download(fileBase(project.name)+'-Irrigation-Costs.csv',new Blob(['\uFEFF'+rows.join('\r\n')],{type:'text/csv;charset=utf-8'}));
  };
  const packet=get('packet');
  if(packet){packet.disabled=!priced;packet.onclick=()=>exportPDF(packet,'packet');}
  const button=get('pdf');
  button.disabled=pane==='lot'?!solo[focus]:!priced;
  button.onclick=()=>exportPDF(button,pane==='lot'?focus:pane==='lots'?'lots':'order');
  for(const b of board.querySelectorAll('[data-ip-tab]'))b.onclick=()=>{pane=b.dataset.ipTab;show();};
  const content=get('content');
  if(pane==='lot')detail(content);
  else if(pane==='lots')list(content);
  else if(pane==='order')purchase(content);
  else suppliers(content);
 }
 function list(el){
  el.innerHTML='<div class="ip-filter"><input type="search" placeholder="Find a lot or home" aria-label="Find a lot or home" data-ip="find">'+
   '<select aria-label="Show lots" data-ip="filter"><option value="all">All lots</option><option value="yes">Priced</option><option value="no">Excluded</option><option value="review">Review layout</option><option value="below">Below '+yardFor(project).reachTarget+'%</option></select>'+
   '<select aria-label="Sort lot costs" data-ip="sort"><option value="original">Plan order</option><option value="high">Highest cost</option><option value="low">Lowest cost</option></select>'+
   '<small data-ip="found"></small></div><div class="ip-scroll" data-ip="rows" tabindex="0"></div>'+
   '<p class="ip-help">Tap a lot for its installation plan and materials. Filters leave totals and exports unchanged.</p>';
  get('find').value=search;get('filter').value=filter;get('sort').value=sort;
  const refresh=()=>{
   const indices=results.map((_,i)=>i).filter(i=>{
    const q=results[i];
    return (filter==='all'||(filter==='below'?below(plans[i]):filter==='review'?q.status==='review':(filter==='yes')===!!solo[i]))&&[q.name,homeLabel(q),q.code].join(' ').toLowerCase().includes(search.toLowerCase().trim());
   });
   if(sort!=='original')indices.sort((a,b)=>!solo[a]||!solo[b]?Number(!solo[b])-Number(!solo[a]):(order.lots[a].installed-order.lots[b].installed)*(sort==='high'?-1:1));
   get('found').textContent=indices.length+' shown';
   get('rows').innerHTML=indices.length?table(['Lot','House & layout','Labor','Equipment','Delivered','Installed',''],indices.map(i=>{
    const q=results[i],a=order.lots[i],p=plans[i],err=a.error;
    return '<tr data-ip-lot="'+i+'"'+(i===current().i?' class="ip-current"':'')+'><td><button type="button" class="ip-link">'+esc(q.name)+'</button><small><span class="ip-narrow">'+esc(homeLabel(q)||'No placement')+' · </span>'+esc(q.code)+'</small></td>'+
     '<td><b>'+esc(homeLabel(q)||'No placement')+'</b>'+details(err?'Excluded':[q.garage?'Garage '+q.garage.toLowerCase():'',q.porch?'Porch':'No porch',p.heads+' heads',p.zones+' zones'].filter(Boolean).join(' · '))+details(basisLabel(i))+'</td>'+
     (err?'<td colspan="4" class="ip-reason">'+esc(q.reason||err)+'</td>':'<td>'+usd(a.labor)+'</td><td>'+usd(a.equipment)+'</td><td>'+usd(a.delivered)+'</td><td><strong>'+usd(a.installed)+'</strong></td>')+
     '<td>'+icon('more')+'</td></tr>';
   }).join('')):'<p class="ip-empty">No matching lots. Change the search or filter.</p>';
  };
  get('find').oninput=e=>{search=e.target.value;refresh();};
  get('filter').onchange=e=>{filter=e.target.value;refresh();};
  get('sort').onchange=e=>{sort=e.target.value;refresh();};
  refresh();
 }
 function fullPlan(i){return i===current().i?current().plan:planIrrigation(results[i],load(i));}
 function detail(el){
  const i=focus,q=results[i],one=solo[i],a=order.lots[i];
  const named=[q.name,homeLabel(q)].filter(Boolean).join(' · ');
  const summary='<div class="ip-filter"><button type="button" data-ip="back">‹ All lots</button><h3>'+esc(named)+'</h3><button type="button" data-ip="open">Lot plan '+icon('more')+'</button></div>';
  if(!one){el.innerHTML=summary+'<p class="ip-empty">Excluded from this order. '+esc(q.reason||a.error)+'</p>';return;}
  const p=fullPlan(i);
  if(p.error){el.innerHTML=summary+'<p class="ip-empty">'+esc(p.error)+'</p>';return;}
  const {artwork,view}=drawing(q,p,0,false,true);
  const sub=[q.reverse?'Reverse':'Per plan',q.garage?'Garage '+q.garage.toLowerCase():'',q.porch?'Covered porch':'No porch',nr(q.houseSF)+' sq ft footprint'].filter(Boolean).join(' · ');
  el.innerHTML=summary+'<div class="it-detail"><section><div class="it-house">'+esc(sub)+'</div>'+
   '<div class="it-install-map"><svg role="img" aria-label="House and irrigation plan" viewBox="'+view.join(' ')+'">'+artwork.replaceAll('ir-lot-edge','ir-install-edge')+'</svg></div>'+
   '<small>S · Supply &nbsp; V · Valves &nbsp; C · Controller</small><b>'+p.heads.length+' heads · '+p.zones.length+' zones · '+nr(a.trench)+' ft trench</b></section>'+
   '<div class="it-take"><div class="it-split">'+invoice(a)+share('Installed',a.installed)+'</div>'+
   '<small>'+esc(qty(a.laborHours)+' labor hr · '+qty(a.machineHours)+' equipment hr · '+basisLabel(i))+'</small>'+
   '<div class="ip-scroll" tabindex="0">'+table(['Material / supplier','Needed','Share'],
   a.lines.map(r=>'<tr><td>'+partLink(r)+details(r.supplier+(r.id==='manifold'?' · '+p.zones.length+' outlets':''))+specs(r,[p])+'</td><td>'+qty(r.qty)+' '+esc(r.unit)+'</td><td><strong>'+usd(r.total)+'</strong></td></tr>').join(''))+'</div>'+
   '<small>¹ '+esc(order.bidName)+' · '+usd(a.total)+' materials + '+usd(a.freight)+' freight + '+usd(a.tax)+' tax</small>'+
   '<small>Materials if ordered separately · '+usd(one.total)+' before freight and tax</small></div></div>';
 }
 function specs(r,scope){
  if(r.id==='nozzle')return '<details class="it-nozzles"><summary>Arc and throw mix</summary>'+details(nozzleMix(scope))+'</details>';
  return '';
 }
 function purchase(el){
  const scope=plans.filter((p,i)=>!order.lots[i].error);
  el.innerHTML='<div class="ip-scroll it-order" tabindex="0">'+table(['Material','Needed','Buy','Net / pack','Total'],
   order.lines.map(r=>'<tr><td>'+partLink(r)+details(r.supplier+(r.id==='manifold'?' · '+mix(scope):''))+specs(r,scope)+'</td><td>'+qty(r.qty)+' '+esc(r.unit)+'</td><td>'+pack(r)+'</td><td>'+usd(r.netPrice)+(r.discount?details(r.discount+'% off'):'')+'</td><td><strong>'+usd(r.total)+'</strong></td></tr>').join(''))+
    (!priced?'<p class="ip-empty">No lots priced. Review excluded lots under By lot.</p>':'')+'</div>'+
    '<div class="ip-total"><span>Materials <b>'+usd(order.total)+'</b></span><span>Freight <b>'+usd(order.freight)+'</b></span><span>Tax <b>'+usd(order.tax)+'</b></span><span>Delivered <b>'+usd(order.delivered)+'</b></span></div>'+
    (priced?'<p class="ip-help">'+usd(order.savings)+' discounts included · '+usd(combinedSavings)+' saved vs separate material orders. Full PDF includes all priced lot plans.</p>':'');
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
 async function exportPDF(button,selection){
  if(!order||!active()||button.disabled)return;
  const root=d.querySelector('.ip-nav'),labels=button.innerHTML,ticket=epoch,alive=()=>active()&&ticket===epoch&&button.isConnected;
  const frozen=[root,d.querySelector('.ir-header'),d.querySelector('.ir-grid'),d.querySelector('.ir-foot'),board];
  for(const node of frozen)node.inert=true;
  button.disabled=true;button.textContent='Preparing…';
  let fail=false;
  try{
   const {productionPDF}=await import('./takeoff-irrigation-sheet.mjs?v=r84');
   const blob=await productionPDF({results,plans,order,project,selection,fullPlan,drawing,alive,progress:msg=>button.textContent=msg});
   if(alive()){
    const name=typeof selection==='number'?results[selection].name+'-'+homeLabel(results[selection])+'-Install':selection==='packet'?'Irrigation-Production':selection==='lots'?'Irrigation-by-lot':'Irrigation-materials';
    download(fileBase(project.name)+'-Internal-'+fileBase(name)+'.pdf',blob);
   }
  }catch(e){fail=true;console.error('Production sheet',e);}
  finally{
   for(const node of frozen)node.inert=false;
   if(alive()){
    button.disabled=false;button.innerHTML=labels;
    if(fail)alert('Could not prepare the production sheet. Try a single lot or the CSV.');
   }
  }
 }
 print.onclick=()=>exportPDF(print,current().i);
 // Reprice the entire proposed order so a new pack, tier or required
 // controller size cannot be missed by comparing stand-alone prices.
 function preview(next){
  if(!order||!plans)return null;
  const i=current().i;
  const draft=plans.slice();
  draft[i]=compact(next);
  const alt=installed(bidOrder(draft,book,project.irrigationBids),draft,ratesFor(project));
  const a=order.lots[i],b=alt.lots[i];
  if(b.error)return {rows:[],message:b.error};
  const diff=Math.round((alt.installed-order.installed)*100)/100;
  return {rows:[['Lot installed',usd(a.installed),usd(b.installed)]],
   message:(alt.bidWarning||alt.bidId!==order.bidId?'Pricing changes to '+alt.bidName+'. ':'')+
   (diff?'Community '+(diff>0?'+':'−')+usd(Math.abs(diff))+' installed.':'Community total unchanged.')};
 }
 return {updateLot,preview,invalidate:()=>{cancel();cache.delete(current().i);order=null;},context:()=>({order,plans,i:current().i}),destroy:()=>{cancel();cache.clear();library?.destroy?.();library=null;}};
}
