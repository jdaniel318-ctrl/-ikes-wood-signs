// Production-only, reversible what-if estimates. No write until Apply.
import {reserveFor,reserveName,reserveError,zoneLimit} from './takeoff-irrigation-reserve.mjs?v=r82';
import {yardFor,yardName,yardNames,yardDefaults,yardError} from './takeoff-irrigation-policy.mjs?v=r82';
import {planRunner,yardStats,trial} from './takeoff-irrigation-scenarios.mjs?v=r82';
import {compareAll,makeBaseline} from './takeoff-irrigation-bid-data.mjs?v=r82';

const button=(id,text,cls='')=>'<button type="button" data-y="'+id+'" class="'+cls+'">'+text+'</button>';
const whole=n=>Math.round(n).toLocaleString('en-US');
const comparison=(policy,keep)=>JSON.stringify([policy.scope,policy.rearFeet,policy.target,policy.reachTarget,policy.balance,keep]);
const hints={
 full:'All mapped sod around each house.',
 front:'From the street to the front wall of the main house.',
 sides:'Front plus both sides, ending at the rear wall.',
 rear:'Front and sides plus a measured strip behind the rear wall.'
};
export function mountCommunity({el,project,results,plans,order,book,load,active,apply,esc,usd,nav,lotDirty}){
 if(lotDirty){
  el.innerHTML='<div class="iy-lock"><h2>Unsaved lot assumptions</h2><p>Save or reset the open lot in Assumptions before comparing community settings.</p>'+button('plan','Return to lot')+'</div>';
  el.querySelector('button').onclick=()=>nav('plan');return;
 }
 const inputs=results.map((q,i)=>load(i)||{}),custom=inputs.filter(v=>v.customTarget).length;
 const reserve=reserveFor(project);
 const protects=reserve.value>0&&!reserveError(reserve);
 const above=(p,i)=>protects&&!p.error&&p.peak>zoneLimit(inputs[i],reserve);
 const over=t=>t.s.lots.filter(({i})=>above(t.plans[i],i));
 const current=yardStats(plans,order,results,project,yardFor(project));
 const trials=new Map(),get=k=>el.querySelector('[data-y="'+k+'"]');
 let selection=null,busy=null,tab='overview',closed=false;
 const fine=()=>!closed&&active();
 const opening=current.policy;
 const title=esc(project.name||'Community');
 el.innerHTML='<div class="iy-heading"><div><h2>Community irrigation</h2><p>'+title+' · '+current.n+' of '+results.length+' lots included · '+esc(yardName(opening))+' · '+opening.reachTarget+'% target</p></div>'+
  '<div class="iy-shortcuts">'+button('reserve','Min. reserve · '+reserveName(reserveFor(project)))+'<span>Try full yard</span>'+button('four95','4 zones · 95%')+button('four945','4 zones · 94.5%')+'</div></div>'+
  '<div class="iy-grid"><div class="iy-settings">'+
  '<h3>Yard area</h3><div class="iy-modes" role="group" aria-label="Irrigated area">'+Object.entries(yardNames).map(([k,label])=>'<button type="button" data-area="'+k+'">'+label+'</button>').join('')+'</div>'+
  '<label data-y="depth" hidden>Feet behind the rear wall<input type="number" min="0" max="1000" step="any" inputmode="decimal" data-y="rear"></label>'+
  '<p data-y="hint"></p><div class="iy-values"><label>Zone target<input data-y="zones" type="number" min="1" max="20" inputmode="numeric" step="1"></label>'+
  '<label>Sod reach (%)<input data-y="reach" type="number" min="80" max="100" step="0.1" inputmode="decimal"></label></div>'+
  '<label class="iy-option"><input type="checkbox" data-y="balance">Balance the community average</label>'+
  '<p>Use fewer zones on suitable lots to offset larger ones. Optimize applies the flow minimum and checks for extra reserve.</p>'+
  '<label class="iy-option"'+(custom?'':' hidden')+'><input type="checkbox" data-y="keep" checked>Keep '+custom+' saved lot zone target'+(custom===1?'':'s')+'</label>'+
  '<div class="iy-actions">'+button('defaults','Defaults')+button('preview','Preview changes','lq-primary')+'</div>'+
  '<p data-y="alert" role="status"></p></div>'+
  '<div class="iy-results"><div data-y="hero"></div>'+
  '<div class="iy-bar"><div class="ip-segments">'+button('overview','Community')+button('detail','By lot')+'</div>'+
  '<span data-y="mode"></span><input type="search" data-y="search" placeholder="Lot or home" aria-label="Search preview lots" hidden></div>'+
  '<div data-y="scroll" tabindex="0"></div><div data-y="notice"></div></div></div>'+
  '<div class="iy-bottom"><div><b data-y="action"></b><p data-y="note"></p></div>'+button('reset','Reset')+button('apply','Apply to community','lq-primary')+'</div>';
 const modes=[...el.querySelectorAll('[data-area]')];
 let area;
 function select(k){
  area=k;
  for(const b of modes)b.setAttribute('aria-pressed',String(b.dataset.area===k));
  get('depth').hidden=k!=='rear';
  get('hint').textContent=hints[k]+' The front planting bed remains excluded at the lot’s selected width.';
 }
 function loadForm(v,keep=true){
  select(v.scope);get('rear').value=v.rearFeet;get('zones').value=v.target;get('reach').value=v.reachTarget;
  get('balance').checked=!!v.balance;get('keep').checked=keep;
 }
 function read(){
  const feet=get('rear').valueAsNumber;
  return {scope:area,rearFeet:area==='rear'||(feet>=0&&feet<=1000)?feet:opening.rearFeet,
   target:get('zones').valueAsNumber,reachTarget:get('reach').valueAsNumber,balance:get('balance').checked};
 }
 function abort(){busy?.stop();busy=null;}
 const delta=n=>n==null?'—':(n<0?'−':n>0?'+':'')+usd(Math.abs(n));
 const number=n=>Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:1}):'—';
 const money=a=>a.valid?usd(a.order.installed):'—';
 const metric=(tag,v,d)=>'<div><span>'+tag+'</span><strong>'+v+'</strong><small>'+d+'</small></div>';
 const nameList=items=>esc(items.slice(0,6).map(r=>r.name).join(', '))+(items.length>6?' +'+(items.length-6):'');
 function showTable(){
  const a=current,b=selection,x=b||a;
  get('mode').textContent=b?'Current vs preview':'Current settings';
  get('mode').hidden=tab==='detail';get('search').hidden=tab!=='detail';
  for(const k of ['overview','detail'])get(k).setAttribute('aria-pressed',String(tab===k));
  const scroll=get('scroll');
  const row=(label,value,cls='')=>'<tr class="'+cls+'"><td>'+label+'</td><td>'+value(a)+'</td>'+(b?'<td>'+value(b)+'</td>':'')+'</tr>';
  if(tab==='overview'){
   scroll.innerHTML='<table><thead><tr><th>Included scope</th><th>Current</th>'+(b?'<th>Preview</th>':'')+'</tr></thead><tbody>'+
    row('Yard area',t=>esc(yardName(t.policy)))+
    row('Included lots',t=>t.n+' of '+results.length)+
    row('Zones per lot',t=>t.n?t.avg.toFixed(2)+' avg · '+t.policy.target+' target':'—','iy-em')+
    row('Total zones',t=>whole(t.zones)+' / '+whole(t.n*t.policy.target)+' goal')+
    row('Lots over zone target',t=>t.over.length)+
    (protects?row('Lots above optimizer flow limit',t=>over(t).length):'')+
    row('Reach on selected sod',t=>t.n?number(t.reach)+'% · '+t.policy.reachTarget+'% target':'—')+
    row('Below reach target',t=>t.low.length?' <span class="iy-orange">'+t.low.length+(t.low.length===1?' lot':' lots')+'</span>':'0')+
    row('Sod in scope',t=>whole(t.area)+' sf')+
    row('Outside spray reach',t=>whole(t.dry)+' sf')+
    row('Sprinkler heads',t=>whole(t.s.heads))+
    row('Trenching',t=>whole(t.s.trench)+' ft')+
    row('Delivered materials',t=>t.valid?usd(t.order.delivered):'—')+
    row('Labor',t=>t.valid?usd(t.order.labor):'—')+row('Equipment',t=>t.valid?usd(t.order.equipment):'—')+
    row('Installed per lot',t=>t.valid?usd(t.order.installed/t.n):'—')+row('Installed total',money,'iy-em')+
    '</tbody></table>';
  }else{
   const filter=get('search').value.toLowerCase().trim();
   const cells=(t,i)=>{
    const p=t.plans[i],l=t.order.lots[i];
    return p.error||l.error?'<td><small>Excluded</small></td>':'<td>'+p.zones+' zones · '+p.heads+' heads<small'+(p.coverage<t.policy.reachTarget?' class="iy-orange"':'')+'>'+p.coverage+'% · '+whole(p.area)+' sf</small>'+(above(p,i)?'<small class="iy-orange">Above flow limit</small>':'')+'<b>'+usd(l.installed)+'</b></td>';
   };
   scroll.innerHTML='<table><thead><tr><th>Lot / home</th><th>Current</th>'+(b?'<th>Preview</th><th>Change</th>':'')+'</tr></thead><tbody>'+
   results.map((q,i)=>{
    if(![q.name,q.code,q.plan].join(' ').toLowerCase().includes(filter))return '';
    const v=b?.order.lots[i]?.installed,u=a.order.lots[i]?.installed;
    return '<tr><td><b>'+esc(q.name)+'</b><small>'+esc(q.plan||q.code)+'</small></td>'+cells(a,i)+(b?cells(b,i)+'<td>'+(Number.isFinite(v)&&Number.isFinite(u)?delta((Math.round(v*100)-Math.round(u*100))/100):'—')+'</td>':'')+'</tr>';
   }).join('')+'</tbody></table>';
  }
  scroll.scrollTop=0;
  const high=over(x);
  get('notice').innerHTML='<b>'+esc(x.mix||'No included lots')+'</b>'+
   (high.length?'<p class="iy-orange">Above the optimizer flow limit · '+nameList(high)+'. Use Optimize to allow for the reserve.</p>':'')+
   (x.low.length?'<p class="iy-orange">Below '+x.policy.reachTarget+'% · '+nameList(x.low)+'</p>':'')+
   (x.remaining>0?'<p>'+x.remaining+' zones above the community goal. Review flow limits and saved lot targets.</p>':'')+
   (b?.lost.length?'<p class="iy-orange">New exclusions · '+nameList(b.lost)+'</p>':'')+
   (b?.added.length?'<p>New inclusions · '+nameList(b.added)+'</p>':'')+
   (x.policy.reachTarget<95?'<p class="iy-orange">Below 95%, the planner may remove heads. Check spray overlap and even watering.</p>':'')+
   (b&&!b.sameLots?'<p class="iy-orange">No savings comparison. Check included lots and pricing.</p>':'')+
   (x.order.bidWarning?'<p class="iy-orange">'+esc(x.order.bidWarning)+'</p>':'')+
   (b&&current.order.bidName!==x.order.bidName?'<p class="iy-orange">Pricing source changed to '+esc(x.order.bidName)+'.</p>':'');
 }
 function render(){
  const b=selection,x=b||current;
  get('hero').innerHTML=metric(b?'Preview installed':'Current installed',money(x),x.n+' lots · '+(x.valid?usd(x.order.installed/x.n)+' avg':'Check inputs'))+
   metric('Zones per lot',x.n?x.avg.toFixed(2):'—',x.zones+' zones · '+x.s.heads.toLocaleString('en-US')+' heads')+
   (b?metric('Installed change',delta(b.delta),b.delta==null?'Different scope':b.delta===0?'No cost change':number(Math.abs(b.delta)*100/Math.max(0.01,current.order.installed))+'% '+(b.delta<0?'less':'more')):
    metric('Meeting reach target',(x.n-x.low.length)+' / '+x.n,x.policy.reachTarget+'% of selected sod'));
  showTable();
  const status=b?esc(yardName(b.policy))+' · '+b.policy.target+' zones · '+b.policy.reachTarget+'% reach'+(b.adjusted?' · '+b.adjusted+' balanced lots':''):opening.optimization?'Optimized layouts on file · See Optimize for status':'Preview before applying changes';
  get('action').innerHTML=status;
  get('note').textContent=b&&b.reviews?b.reviews+' saved bid(s) will need review. Original bids stay on file.':
   (project.irrigationPrices?'Project pricing':'Starter prices')+' · '+(project.irrigationInstall?'Project install rates':'Example install rates')+' · Verify flow, pressure and nozzle performance.';
  get('apply').disabled=!b||!b.valid||!!busy;
 }
 function changed(){
  abort();get('alert').textContent='';
  selection=trials.get(comparison(read(),get('keep').checked))||null;
  get('preview').textContent='Preview changes';
  render();
 }
 async function preview(){
  if(busy){changed();return;}
  const settings=read(),keep=get('keep').checked,key=comparison(settings,keep);
  const issue=yardError(settings);
  if(issue){get('alert').textContent=issue;return;}
  if(trials.has(key)){selection=trials.get(key);render();return;}
  const runner=planRunner(results);busy=runner;
  get('apply').disabled=true;get('preview').textContent='Cancel preview';
  get('alert').textContent='';
  get('scroll').innerHTML='<div class="iy-progress"><b>Checking each lot</b><progress></progress><p role="status"></p></div>';
  const meter=get('scroll').querySelector('progress'),label=get('scroll').querySelector('p');
  const progress=(text,i,n)=>{meter.max=n;meter.value=i;label.textContent=text+' · '+(i+1)+' of '+n;};
  try{
   const b=await trial({current,settings,inputs,keep,results,book,project,runner,progress});
   if(!fine()||busy!==runner)return;
   if(project.irrigationContractors?.bids?.length&&b.valid){
    try{
     const compared=compareAll(makeBaseline(b.s,b.order),project.irrigationContractors.bids);
     b.reviews=compared.rows.filter(r=>r.changed).length;
    }catch{b.reviews=project.irrigationContractors.bids.length;}
   }
   trials.set(key,b);if(trials.size>5)trials.delete(trials.keys().next().value);
   selection=b;
   if(!b.valid)get('alert').textContent='No complete estimate for this selection. Check layouts and pricing.';
  }catch(err){
   if(fine()&&busy===runner)get('alert').textContent='Unable to preview. Check the lot inputs and pricing.';
  }finally{
   runner.stop();
   if(fine()&&busy===runner){busy=null;get('preview').textContent='Preview changes';render();}
  }
 }
 for(const b of modes)b.onclick=()=>{select(b.dataset.area);changed();};
 for(const k of ['rear','reach','zones'])get(k).oninput=changed;
 for(const k of ['keep','balance'])get(k).onchange=changed;
 for(const k of ['overview','detail'])get(k).onclick=()=>{if(!busy){tab=k;showTable();}};
 get('search').oninput=()=>{if(!busy)showTable();};
 get('reset').onclick=()=>{loadForm(opening);changed();};
 get('defaults').onclick=()=>{loadForm(yardDefaults);changed();};
 for(const n of [94.5,95])get('four'+String(n).replace('.','')).onclick=()=>{
  loadForm({...yardDefaults,target:4,reachTarget:n,balance:true},get('keep').checked);changed();preview();
 };
 get('reserve').onclick=()=>{
  if(!fine())return;
  if(comparison(read(),get('keep').checked)!==comparison(opening,true)&&
    !confirm('Leave this yard preview? Optimize uses the saved yard settings.'))return;
  nav('optimize','reserve');
 };
 get('preview').onclick=preview;
 get('apply').onclick=()=>{
  const b=selection;
  if(busy||!fine()||!b?.valid||comparison(read(),get('keep').checked)!==comparison(b.policy,b.keep))return;
  const excess=over(b).length;
  const warning=[excess?excess+(excess===1?' lot exceeds':' lots exceed')+' the flow limit with the '+reserveName(reserve)+' reserve. Run Optimize after applying these yard settings.':'',opening.optimization?'This replaces the approved irrigation layouts with the yard preview.':'',b.lost.length?b.lost.length+' previously included lots will be excluded.':'',b.low.length?b.low.length+' lots fall below the reach target.':'',b.reviews?b.reviews+' contractor bids will need review.':'',!b.keep&&custom?'Clear '+custom+' saved lot zone targets?':''].filter(Boolean).join('\n');
  if(!confirm('Apply '+yardName(b.policy)+' to '+(project.name||'this community')+'?\n'+b.policy.target+' zones · '+b.policy.reachTarget+'% reach target · '+b.n+' included lots\n'+warning))return;
  if(!apply(b))get('alert').textContent='Could not save settings. Try again.';
 };
 loadForm(opening);render();
 return {destroy(){closed=true;abort();trials.clear();}};
}
