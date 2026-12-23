import {flagReport,valuePanel,valueSummary,valueCSV,priceLabel,kinds,goalMessage,lotChoices,reviewLabels,designNote,redesign,flowGap} from './takeoff-irrigation-value-ui.mjs?v=r84';
import {valuePrice,floorOK} from './takeoff-irrigation-value.mjs?v=r84';
import {valueFor,valueError,sameValue} from './takeoff-irrigation-reserve.mjs?v=r84';
// Private Production screen. Preview, compare and confirm are separate actions.
// A contractor request continues to consume only the approved physical takeoff.
import {optionsPanel,lotStudy,studySummary,studyCSV,planName,changeText,recommend} from './takeoff-irrigation-options.mjs?v=r84';
import {spare,extra,increment,premium} from './takeoff-irrigation-hybrid.mjs?v=r84';
import {reserveEditor} from './takeoff-irrigation-reserve-ui.mjs?v=r84';
import {allowanceFor,allowanceError,reserveFor,reserveName,zoneLimit,flowText,sameReserve,reserveError} from './takeoff-irrigation-reserve.mjs?v=r84';
import {reachFloor,flowLimit,sessionKey,compareReserves,savedComparison,verifyApproval} from './takeoff-irrigation-optimize.mjs?v=r84';
import {yardFor,yardName} from './takeoff-irrigation-policy.mjs?v=r84';
import {planRunner} from './takeoff-irrigation-scenarios.mjs?v=r84';
import {homeLabel,summarizePlan} from './takeoff-irrigation-install.mjs?v=r84';
import {planIrrigation} from './takeoff-irrigation-model.mjs?v=r84';
const number=n=>Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:3}):'—';
const feet=n=>number(Math.round(n))+' ft';
const pct=n=>Number.isFinite(n)?n.toFixed(1)+'%':'—';
const diff=(a,b)=>(Math.round(a*100)-Math.round(b*100))/100;
const delta=r=>r.after?diff(r.before.installed,r.after.installed):0;
const action=(k,label,cl='')=>'<button type="button" data-opt="'+k+'" class="'+cl+'">'+label+'</button>';
const cell=(s,sub='')=>'<td>'+s+(sub?'<small>'+sub+'</small>':'')+'</td>';
const metric=(name,value,note)=>'<div><small>'+name+'</small><strong>'+value+'</strong><span>'+note+'</span></div>';
const title=(t,subtitle)=>'<div><h2>'+t+'</h2><small>'+subtitle+'</small></div>';
const one=(n,s)=>n+' '+s+(n===1?'':'s');
const basis=(p,r)=>[r.bidName,p.irrigationPrices?'Project prices':'Starter prices',p.irrigationInstall?'Saved install rates':'Example install rates'].join(' · ');

export function mountOptimizer(ctx){
 const {el,project,book,results,plans,order,load,active,commit,state,esc,usd,download,fileBase,line,drawing,openLot,nav}=ctx;
 const get=k=>el.querySelector('[data-opt="'+k+'"]');
 const policy=yardFor(project),goal=reachFloor(project);
 const key=sessionKey(project,results,load),inputs=results.map((_,i)=>load(i));
 const name=esc(project.name||'Community'),scope=esc(yardName(policy));
 const shared={project,results,plans,order,book,inputs};
 const reserve=reserveFor(project),limit=i=>zoneLimit(inputs[i],reserve),supply=i=>flowLimit(inputs[i]);
 const budget=allowanceFor(project),prefs=valueFor(project);
 const mismatch='The saved limits changed. Review both settings before comparing.';
 const confirmed=()=>!state.requested||(sameReserve(state.requested.reserve,reserveFor(project))&&state.requested.budget===allowanceFor(project)&&sameValue(state.requested.prefs,valueFor(project)));
 function submit(next,allowance,settings=prefs){
  if(!alive()||sessionKey(project,results,load)!==key||reserveError(next)||allowanceError(allowance)||valueError(settings))return false;
  const requested={reserve:{...next},budget:allowance,prefs:{...settings}};
  if(!sameReserve(reserve,next)||allowance!==budget||!sameValue(settings,prefs)){
   if(!ctx.saveReserve({...next},allowance,settings))return false;
   if(!sameReserve(requested.reserve,reserveFor(project))||requested.budget!==allowanceFor(project)||!sameValue(settings,valueFor(project)))return false;
   state.previous=report&&!report.approved&&!report.unresolved.length?
    {key:sessionKey(project,results,load),reserve:{...reserve},total:report.after.installed,lots:report.rows.map(t=>t.after?.installed)}:null;
  }
  state.requested=requested;state.preview=null;
  nav('optimize','compare');return true;
 }
 let pair=state.preview?.key===key?state.preview.pair:null,panel='plans';
 const reserveButton=()=>action('reserve','Flow reserve · '+reserveName(reserve),'io-reserve-btn');
 const wasOver=t=>t.before&&t.before.peak>limit(t.i);
 const atLimit=t=>t.after&&!t.issue&&Math.abs(t.after.peak-limit(t.i))<=.000001;
 const aboveGoal=t=>t.after&&!t.issue&&t.after.zones>prefs.target;
 const fewerFound=t=>t.after&&!t.issue&&t.comparison?.fewest<t.after.zones;
 const previous=state.previous?.key===key?state.previous:null;
 function priorCost(total,i){
  if(!previous||report.approved||report.unresolved.length)return '';
  const amount=i==null?previous.total:previous.lots[i];
  if(!Number.isFinite(amount))return '';
  const change=diff(total,amount);
  return (change?usd(Math.abs(change))+(change>0?' more':' less'):'Same cost')+' vs. the '+reserveName(previous.reserve)+' reserve preview.';
 }
 let closed=false,task=null,report=null,history=null,filter='all',sort='plan',search='',scroll=0;
 const alive=()=>!closed&&active();
 const abort=()=>{const job=task;task=null;job?.runner.stop();};
 const detailLabel=q=>[homeLabel(q),q.irrigationOverride?'Irrigation override':'',q.status==='review'?'Review placement':''].filter(Boolean).join(' · ');
 const gain=v=>v<0?'+'+usd(-v):v>0?usd(v):'—';
 const signed=v=>'<b class="'+(v<0?'io-up':v>0?'io-down':'')+'">'+gain(v)+'</b>';
 function editReserve(initial,warning='',initialCap){
  if(!alive()||ctx.lotDirty)return;
  if(get('grid')&&!get('grid').hidden)scroll=get('grid').scrollTop;
  abort();
  reserveEditor({el,project,plans,inputs,goal,esc,usd,warning,initialCap,initial:initial?.unit?initial:undefined,
   back:()=>{
    if(!confirmed()||ctx.startMode==='reserve'||reserveError(reserve)||allowanceError(budget)||valueError(prefs))nav('yard');
    else if(report)show();
    else message('Comparison paused','Your current layouts are unchanged.');
   },
   save:submit
  });
 }
 function message(heading,body,retry=true){
  el.innerHTML='<div class="io-center">'+title(heading,body)+'<div class="io-buttons">'+
   (retry?reserveButton()+action('run','Compare layouts','lq-primary'):'')+action('back','Lot plan')+
   (policy.optimization&&!ctx.lotDirty?action('restore','Restore yard settings'):'')+'</div></div>';
  if(get('reserve'))get('reserve').onclick=editReserve;
  if(get('run'))get('run').onclick=()=>run(false);
  get('back').onclick=()=>nav('plan');
  if(get('restore'))get('restore').onclick=restore;
 }
 function restore(){
  if(!alive()||ctx.lotDirty||!policy.optimization?.base)return;
  if(confirm('Restore the yard settings from before optimization? This removes the optimized layouts and their savings comparison. Your current houses, lot inputs and pricing stay in place.')){
   if(!commit({policy:policy.optimization.base}))message('Could not save','Your approved layouts are unchanged. Please try again.');
  }
 }
 async function run(verify){
  if(!alive()||task)return;
  if(!confirmed())return editReserve(null,mismatch);
  if(sessionKey(project,results,load)!==key)return message('Inputs changed','Reopen Irrigation to use the latest lots and pricing.',false);
  const job={runner:planRunner(results,!verify)};task=job;
  const running=()=>task===job&&alive();
  el.innerHTML='<div class="io-center"><span class="io-label">'+name+' · '+scope+'</span><h2 data-opt="step">Checking layouts</h2>'+
   '<p data-opt="info" role="status"></p><progress data-opt="meter"></progress>'+
   '<small>'+goal+'% minimum sod reach on every included lot · Preserve spray overlap · '+reserveName(reserve)+' minimum · '+usd(budget)+' cap per lot</small>'+
   '<div class="io-buttons">'+(verify?'':reserveButton())+action('cancel',verify?'Cancel approval':'Cancel comparison')+'</div></div>';
  if(!verify)get('reserve').onclick=editReserve;
  get('cancel').onclick=()=>{abort();if(report)show();else message('Comparison cancelled','Your current layouts are unchanged.');};
  const progress=(label,i,n,info)=>{
   if(!running())return;
   const meter=get('meter');meter.max=n;meter.value=Math.min(i+1,n);
   get('step').textContent=label;
   get('info').textContent=info+(label.startsWith('Pricing')?'':' · '+(i+1)+' of '+n);
  };
  try{
   const args={...shared,report,runner:job.runner,active:running,progress};
   const output=verify?await verifyApproval(args):await compareReserves({...args,cache:(state.pool??={})});
   if(!running())return;
   if(sessionKey(project,results,load)!==key)throw Error('Inputs changed. Reopen Irrigation and compare the latest layouts.');
   if(verify){
    if(!commit(output))throw Error('Could not save. Your previous plan is unchanged. Reopen Irrigation to retry.');
   }else{
    if(!confirmed()||[output.minimum,output.hybrid].some(t=>t.study?.budget!==budget||!sameReserve(t.study.reserve,reserve)))
     throw Error(mismatch);
    pair=output;panel='plans';
    report=pair[pair.value.study.recommended];
    state.preview={key,report,pair};filter='all';sort='plan';search='';scroll=0;show();
   }
  }catch(e){
   if(running())message(verify?'Approval stopped':'Comparison stopped',esc(e.message||'Please review the project inputs.'));
  }finally{
   job.runner.stop();if(task===job)task=null;
  }
 }
 function rowsToShow(){
  const term=search.trim().toLowerCase();
  const rows=report.rows.filter(r=>{
   const q=results[r.i];
   if(term&&![q.name,q.code,q.plan,q.foundation].join(' ').toLowerCase().includes(term))return false;
   if(['priority','watch','clear'].includes(filter))return r.review.tier===filter;
   if(['refit','grouped','shifted'].includes(filter))return !!redesign(r)[filter];
   if(filter==='atlimit')return atLimit(r);
   if(filter==='tight')return atLimit(r)&&r.after.coverage===report.goal;
   if(filter==='abovegoal')return aboveGoal(r);
   if(filter==='fewer')return fewerFound(r);
   if(filter==='reduced')return r.after&&!r.issue&&r.after.peak>r.before.peak;
   if(filter==='excluded')return !r.after;
   if(filter==='review')return !!(r.after&&r.issue);
   if(filter==='extra')return r.after&&!r.issue&&extra(inputs[r.i],r.after,reserve)>0;
   if(filter==='builtin')return r.minimum&&!r.issue&&extra(inputs[r.i],r.minimum,reserve)>0;
   if(filter==='boosted')return increment(r)>0;
   if(filter==='free')return increment(r)>0&&premium(r)<=0;
   if(filter==='paid')return increment(r)>0&&premium(r)>0;
   if(filter==='increases')return delta(r)<0;
   if(filter==='savings')return delta(r)>0;
   if(filter==='over')return wasOver(r);
   if(filter==='overrides')return !!q.irrigationOverride;
   if(filter==='changed')return r.before&&r.before.drawingID!==r.after.drawingID;
   return true;
  });
  if(sort!=='plan')rows.sort((a,b)=>Number(!a.after)-Number(!b.after)||
   (sort==='priority'?b.review.rank-a.review.rank||a.after?.overlap-b.after?.overlap:
    sort==='value'?(valuePrice(a)??Infinity)-(valuePrice(b)??Infinity):sort==='boost'?increment(b)-increment(a)||premium(a)-premium(b):sort==='savings'?delta(b)-delta(a):sort==='reach'?(a.after?.coverage-b.after?.coverage):
   sort==='flow'?((limit(a.i)-a.after?.peak)-(limit(b.i)-b.after?.peak)):delta(a)-delta(b))||a.i-b.i);
  return rows;
 }
 function table(){
  const x=report,rows=rowsToShow();
  get('shown').textContent=rows.length+' of '+results.length;
  const h=['Lot / home','Zones','Reach','Overlap','Peak GPM',...(x.study?['Reserve GPM','vs. minimum']:[]),'Before',x.approved?'Approved':'Proposed','Savings',''];
  const change=(a,b)=>a===b?'<b>'+b+'</b>':a+' → <b>'+b+'</b>';
  get('grid').innerHTML=rows.length?'<table><thead><tr>'+h.map(t=>'<th scope="col">'+t+'</th>').join('')+'</tr></thead><tbody>'+
  rows.map(r=>{
   const q=results[r.i],a=r.before,b=r.after;
   const reason=r.review.reasons[0];
   const mark=r.review.rank?'<span class="iv-flag iv-'+r.review.tier+'">'+reviewLabels[r.review.tier]+' · '+esc(reason==='Review placement'?'Check house fit':reason)+'</span>':'';
   const lot=cell('<button type="button" data-opt-lot="'+r.i+'">'+esc(q.name)+'</button>',esc(detailLabel(q)||q.code)+mark);
   const end='<td aria-hidden="true">›</td></tr>';
   const row='<tr data-opt-row="'+r.i+'"'+(r.issue?' class="io-issue"':'')+'>'+lot;
   if(!b)return row+'<td colspan="'+(h.length-2)+'">Excluded · '+esc(r.issue||'Check house placement')+'</td>'+end;
   return row+cell(change(a.zones,b.zones),one(b.heads,'head'))+
    cell(pct(b.coverage),r.issue?'Review':'')+cell(pct(b.overlap))+
    cell(flowText(b.peak),'of '+flowText(limit(r.i)))+
    (x.study?(r.issue?cell('—')+cell('—'):cell('<b>'+flowText(spare(inputs[r.i],b))+'</b>',increment(r)>0?'+'+flowText(increment(r))+' vs. min':increment(r)<0?flowText(increment(r))+' vs. min':extra(inputs[r.i],b,reserve)>0?'Built in':'At minimum')+
      cell(changeText(premium(r),usd),priceLabel(r,usd))):'')+
    cell(usd(a.installed))+cell('<b>'+usd(b.installed)+'</b>',r.issue?'Held':'')+cell(signed(delta(r)),delta(r)<0?'Cost up':'')+end;
  }).join('')+'</tbody></table>':'<p class="ip-empty">No matching lots. Try a different filter.</p>';
  get('grid').scrollTop=scroll;
 }
 function show(){
  const r=report,a=r.before,b=r.after,approved=!!r.approved,held=r.unresolved.length;
  const overrides=results.filter(q=>q.irrigationOverride).length;
  const status=approved?'Approved '+new Date(r.approved).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}):
    (policy.optimization&&!history?'Updated inputs · New preview':'Preview only');
  const kpi=metric(r.savings<0?'Estimated increase':'Estimated savings',usd(Math.abs(r.savings)),usd(Math.abs(r.savings)/r.n)+' per included lot')+
   metric('Before',usd(a.installed),number(a.zones)+' zones · '+number(a.heads)+' heads')+
   metric(approved?'Approved installed':held?'Projected with holds':'Proposed installed',usd(b.installed),number(b.zones)+' zones · '+(b.zones/r.n).toFixed(2)+' avg')+
   metric('Reach, overlap &amp; flow',(r.n-held)+' / '+r.n,one(r.excluded.length,'lot')+' excluded');
  const st=r.study?.stats,modern=!!r.study?.prefs,flagged=flagReport(r,inputs,results);
  if(!modern&&panel!=='lots')panel='options';
  const blocked=!floorOK(r);
  const extraTabs=modern?action('plans','Plans')+action('caps','Spending caps'):'';
  const filterOption=(id,label,n)=>'<option value="'+id+'">'+label+(n==null?'':' ('+n+')')+'</option>';
  const flags=filterOption('priority','Priority review',flagged)+
   ['watch','clear'].map(k=>filterOption(k,reviewLabels[k],r.rows.filter(t=>t.review.tier===k).length)).join('')+
   [['refit','Revised head layout'],['grouped','Regrouped by flow'],['shifted','Shifted overlap']].map(([k,label])=>{
    const n=r.rows.filter(t=>redesign(t)[k]).length;
    return n?filterOption(k,label,n):'';
   }).join('')+
   filterOption('tight','At both displayed limits',r.rows.filter(t=>atLimit(t)&&t.after.coverage===r.goal).length)+
   filterOption('atlimit','At flow limit',r.rows.filter(atLimit).length)+
   (modern?filterOption('abovegoal','Over '+prefs.target+' zones',r.rows.filter(aboveGoal).length)+
    filterOption('fewer','Fewer zones found before pricing',r.rows.filter(fewerFound).length):'')+
   filterOption('reduced','Less than original reserve',r.rows.filter(t=>t.after&&!t.issue&&t.after.peak>t.before.peak).length);
  const boostFilters=st?filterOption('extra','Above minimum',st.above)+filterOption('boosted','Reserve gained',st.upgraded)+
    filterOption('free','Gained at no increase',st.free)+filterOption('paid','Gained at added cost',st.paid)+filterOption('builtin','Already above minimum',st.builtin):'';
  el.innerHTML='<div class="io-top">'+title('Optimize installed cost',name+' · '+scope+' · '+r.n+' of '+results.length+' lots · '+(st?planName(r)+' · ':'')+status)+
    '<div class="io-buttons">'+reserveButton()+(approved?action('run','Run again'):'')+action('export','Private CSV')+'</div></div>'+
    '<div class="ip-metrics">'+kpi+'</div>'+
    '<div class="io-rules">'+(st?'<div class="ip-segments" role="group" aria-label="Review by">'+extraTabs+action('options',modern?'Flow reserves':'Reserve options')+action('lots','By lot')+'</div>':'')+
    '<b>'+r.goal+'% reach · Preserve overlap</b><span>'+reserveName(reserve)+' minimum</span>'+
    action('summary','Review totals')+'</div>'+
    (modern?valuePanel(r,usd,flagged):'')+
    (st?optionsPanel({r,usd}):'')+
    '<div class="io-tools"><input type="search" data-opt="search" aria-label="Find a lot or house" placeholder="Lot, sheet or house">'+
    '<select data-opt="filter" aria-label="Filter lots">'+filterOption('all','All lots',results.length)+flags+boostFilters+filterOption('savings','Savings',r.rows.filter(z=>delta(z)>0).length)+
    filterOption('increases','Cost up',r.increases)+filterOption('changed','Layout changed',r.changed)+filterOption('review','On hold',held)+
    filterOption('over','Over limit before',r.rows.filter(wasOver).length)+filterOption('overrides','House override',overrides)+filterOption('excluded','Excluded',r.excluded.length)+'</select>'+
    '<select data-opt="sort" aria-label="Sort comparison"><option value="plan">Plan order</option>'+(st?'<option value="priority">Priority first</option><option value="value">Lowest $ per GPM</option><option value="boost">Most reserve gained</option>':'')+'<option value="savings">Most savings</option><option value="increase">Highest increase</option><option value="reach">Lowest reach</option><option value="flow">Closest to flow limit</option></select>'+
    '<small data-opt="shown"></small></div>'+
    '<div data-opt="grid" class="io-grid" tabindex="0"></div>'+
    '<div class="io-bottom"><div><b>'+ (held?one(held,'lot')+' on hold · Review before approval':blocked?'Below savings goal · '+usd(prefs.floor-r.savings)+' short':approved?'Approved irrigation plan · '+one(r.changed,'layout')+' changed':number(r.count)+' layouts · '+(modern?goalMessage(r):r.study?.kind==='hybrid'?'Hybrid within per-lot limit':r.stable?'Lowest installed costs found':'Best order found in trial passes'))+'</b>'+
    '<small>'+esc(basis(project,order))+' · Tap a lot for both plans.</small></div>'+
    (approved?action('restore','Restore yard settings')+action('costs','View costs','lq-primary'):
     (history?action('approved','View approved'):policy.optimization?action('restore','Restore yard settings'):'')+(held?action('held','Review holds','lq-primary'):blocked?action('adjust','Edit limits'):action('approve','Approve community','lq-primary')))+'</div>';
  get('search').value=search;get('filter').value=filter;get('sort').value=sort;table();el.closest('dialog').scrollTop=0;
  const listen=(k,fn)=>{if(get(k))get(k).onclick=fn;};
  const select=()=>{filter=get('filter').value;sort=get('sort').value;search=get('search').value;scroll=0;table();};
  get('search').oninput=select;get('filter').onchange=select;get('sort').onchange=select;
  function setPanel(id){
   panel=st?id:'lots';
   const matrix=get('matrix'),lots=panel==='lots';
   if(matrix){
    matrix.hidden=panel!=='options';
    for(const k of ['plans','caps'])if(get(k)){
     el.querySelector('.iv-'+(k==='plans'?'plans':'caps')).hidden=panel!==k;
     get(k).setAttribute('aria-pressed',String(panel===k));
    }
    get('options').setAttribute('aria-pressed',String(panel==='options'));
    get('lots').setAttribute('aria-pressed',String(lots));
   }
   el.querySelector('.io-tools').hidden=!lots;
   get('grid').hidden=!lots;
   if(lots)get('grid').scrollTop=scroll;
  }
  function list(f){
   get('filter').value=f;get('search').value='';get('sort').value=f==='extra'||f==='boosted'?'boost':f==='priority'||f==='watch'?'priority':'plan';
   select();setPanel('lots');
  }
  setPanel(panel);
  for(const k of ['plans','caps'])listen(k,()=>{scroll=get('grid').scrollTop;setPanel(k);});
  listen('priority',()=>list('priority'));listen('watch',()=>list('watch'));listen('iv-held',()=>list('review'));listen('iv-list',()=>list('all'));
  for(const k of ['iv-edit','iv-budget','adjust'])listen(k,()=>editReserve());
  for(const b of el.querySelectorAll('[data-cap]'))b.onclick=()=>editReserve(null,'',+b.dataset.cap);
  for(const b of el.querySelectorAll('[data-kind]'))b.onclick=()=>pick(b.dataset.kind);
  listen('options',()=>{scroll=get('grid').scrollTop;setPanel('options');});listen('lots',()=>setPanel('lots'));
  listen('gains',()=>list('boosted'));listen('extra',()=>list('extra'));listen('details',()=>list('all'));listen('problems',()=>list('review'));
  listen('settings',()=>editReserve());
  listen('ten',()=>{if(!submit(reserve,10))editReserve(null,'Could not save the $10 cap. Check both limits and retry.');});
  function pick(k){
   if(!pair||approved||!kinds.includes(k)||r.study.kind===k)return;
   report=pair[k];state.preview={key,report,pair};filter='all';search='';sort='plan';scroll=0;show();
  }
  for(const k of ['minimum','hybrid'])listen(k,()=>pick(k));
  for(const button of el.querySelectorAll('[data-step]'))button.onclick=()=>editReserve(r.study.scenarios[+button.dataset.step].reserve);
  get('grid').onclick=e=>{const target=e.target.closest('[data-opt-row]');if(target){panel='lots';scroll=get('grid').scrollTop;detail(+target.dataset.optRow);}};
  listen('summary',()=>{scroll=get('grid').scrollTop;summary(false);});
  listen('approve',()=>{scroll=get('grid').scrollTop;summary(true);});
  listen('held',()=>list('review'));
  listen('run',()=>run(false));listen('costs',()=>nav('costs'));listen('restore',restore);
  listen('approved',()=>{report=history;pair=null;panel='plans';filter='all';sort='plan';scroll=0;search='';state.preview=null;show();});
  listen('reserve',editReserve);listen('export',exportCSV);
 }
 const area=v=>number(Math.round(v))+' sf';
 const head=label=>'<table><thead><tr><th>'+label+'</th><th>Before</th><th>'+(report.approved?'Approved':'Proposed')+'</th></tr></thead><tbody>';
 const compare=(label,a,b,style='')=>'<tr class="'+style+'">'+cell(label)+cell(a)+cell(b)+'</tr>';
 const costs=(a,b)=>compare('Delivered materials',usd(a.delivered??a.materials),usd(b.delivered??b.materials))+
    compare('Labor',usd(a.labor),usd(b.labor))+compare('Equipment',usd(a.equipment),usd(b.equipment))+
    compare('Installed',usd(a.installed),usd(b.installed),'io-em');
 const savings=v=>v<0?'Cost up '+usd(-v):v===0?'No change in cost':'Savings '+usd(v);
 const back=()=>{get('list').onclick=show;el.scrollTop=0;el.closest('dialog').scrollTop=0;};
 const checks='Overlap is the share of sampled sod reached by two or more spray arcs. Confirm even watering, nozzle output and available flow at working pressure in the field.';
 function detail(i){
  const q=results[i],r=report.rows[i],a=r.before,b=r.after;
  const shown=rowsToShow(),idx=shown.findIndex(t=>t.i===i);
  const sub=[q.code,detailLabel(q),scope].filter(Boolean).join(' · ');
  const toolbar='<div class="io-top">'+title(esc(q.name)+' · '+(b?savings(delta(r)):'Excluded'),esc(sub))+
   '<div class="io-buttons">'+action('list','Back to lots')+(idx>0?action('prev','‹ Previous'):'')+
    (idx+1<shown.length?action('next','Next ›'):'')+'</div></div>';
  const tag=report.approved?'Approved':r.issue?'On hold':'Proposed';
  function plot(v,s,label,side){
   const p=planIrrigation(q,v);
   if(p.error||summarizePlan(p).drawingID!==s.drawingID)
    return '<figure><figcaption>'+label+'</figcaption><p>Layout changed. Reopen Irrigation to refresh this view.</p></figure>';
   const {view,artwork}=drawing(q,p,0,true);
   const margin=limit(i)-s.peak;
   const room=Math.abs(margin)<1e-8?'At limit':flowText(Math.abs(margin))+' GPM '+(margin>0?'below':'above')+' limit';
   return '<figure><figcaption>'+label+' · '+usd(s.installed)+'<small>'+one(s.zones,'zone')+' · '+one(s.heads,'head')+'</small></figcaption>'+
    '<svg role="img" aria-label="'+label+' spray layout" preserveAspectRatio="xMidYMid meet" viewBox="'+view.join(' ')+'">'+artwork.replaceAll('ir-lot-edge','io-clip-'+side)+'</svg>'+
    '<div class="io-flow"><b>Peak '+flowText(s.peak)+' GPM</b><span'+(margin<0?' class="io-up"':'')+'>'+room+'</span></div></figure>';
  }
  let body='';
  if(b){
   body='<div class="io-rules"><b>'+report.goal+'% minimum reach</b><span>'+pct(a.overlap)+' overlap to preserve</span><span>'+
     flowText(supply(i))+' GPM supply · '+reserveName(reserve)+' reserve · '+flowText(limit(i))+' GPM limit</span><span>'+one(r.count,'eligible layout')+'</span>'+action('enlarge','Enlarge plans')+'</div>'+
    '<div class="io-plans">'+plot(r.original,a,'Before','old')+plot(r.next,b,tag,'new')+'</div>'+
    (r.review.rank?'<p class="'+(r.review.tier==='watch'?'iv-design':'io-caution')+'"><b>'+reviewLabels[r.review.tier]+'</b> · '+esc(r.review.reasons.join(' · '))+'</p>':'')+
    designNote(r,inputs[i],reserve)+
    (r.minimum&&!r.issue?'<p><b>'+esc(priceLabel(r,usd)||'No reserve upgrade')+'</b> · '+flowText(spare(inputs[i],a))+' GPM originally · '+flowText(spare(inputs[i],r.minimum))+' GPM in minimum plan · '+flowText(spare(inputs[i],b))+' GPM selected.</p>':'')+
    lotChoices(r,report,inputs[i],usd)+lotStudy(r,inputs[i],report,usd)+head('Lot comparison')+costs(a,b)+
    compare('Zones',number(a.zones),number(b.zones))+compare('Heads',number(a.heads),number(b.heads))+
    compare('Sod reach',pct(a.coverage),pct(b.coverage))+compare('Spray overlap',pct(a.overlap),pct(b.overlap))+
    compare('Peak zone flow',flowText(a.peak)+' GPM',flowText(b.peak)+' GPM')+
    (Number.isFinite(b.totalFlow)?compare('Combined head demand',Number.isFinite(a.totalFlow)?flowText(a.totalFlow)+' GPM':'—',flowText(b.totalFlow)+' GPM'):'')+
    compare('Unused supply at peak',flowText(supply(i)-a.peak)+' GPM',flowText(supply(i)-b.peak)+' GPM')+
    compare('Pipe',feet(a.pipe),feet(b.pipe))+compare('Trench',feet(a.trench),feet(b.trench))+
    compare('Outside spray reach',area(a.unreached),area(b.unreached))+'</tbody></table>'+
    '<p>Red shows gaps in modeled spray reach. '+checks+'</p>';
  }
  el.innerHTML=toolbar+'<div class="io-scroll">'+(r.issue?'<p class="io-caution">'+esc(r.issue)+'</p>':'')+body+'</div>'+
   '<div class="io-bottom"><div><b>'+(r.issue?'Review required':a.drawingID===b.drawingID?'Same layout':'Layout changed')+'</b>'+
   '<small>'+((b&&priorCost(b.installed,i))||'Delivered material shares can change with the community order.')+'</small></div>'+
   (b?action('lot',report.approved?'Open approved lot':'Open current lot'):'')+'</div>';
  back();
  const enlarge=get('enlarge');
  if(enlarge){
   const pair=el.querySelector('.io-plans');
   enlarge.hidden=!pair.querySelector('svg');
   enlarge.onclick=()=>{
    const large=pair.classList.toggle('io-large');
    enlarge.textContent=large?'Standard size':'Enlarge plans';
   };
  }
  if(get('prev'))get('prev').onclick=()=>detail(shown[idx-1].i);
  if(get('next'))get('next').onclick=()=>detail(shown[idx+1].i);
  if(get('lot'))get('lot').onclick=()=>openLot(i);
 }
 function summary(confirmMode){
  const r=report,a=r.before,b=r.after;
  const canApprove=!r.approved&&!r.unresolved.length&&floorOK(r);
  const names=rows=>esc(rows.map(({i})=>results[i].name).join(', '));
  const increases=r.rows.filter(t=>delta(t)<0),overrides=r.rows.filter(t=>t.before&&results[t.i].irrigationOverride);
  const placements=r.rows.filter(t=>t.before&&results[t.i].status==='review');
  const pinned=r.rows.filter(t=>t.before&&Number.isInteger(t.original.customTarget)&&t.after.zones!==t.original.customTarget);
  const reach=t=>pct((1-t.gaps/t.area)*100);
  const unused=k=>flowText(Math.min(...r.rows.filter(t=>t[k]).map(t=>supply(t.i)-t[k].peak)))+' GPM';
  const mix=t=>{
   const counts={};
   for(const row of r.rows)if(row[t])counts[row[t].zones]=(counts[row[t].zones]||0)+1;
   return Object.entries(counts).map(([n,v])=>v+' × '+n).join(' · ');
  };
  const more=(s,flag=false)=>'<p'+(flag?' class="io-caution"':'')+'>'+s+'</p>';
  el.innerHTML='<div class="io-top">'+title(confirmMode?'Review community approval':'Community comparison',name+' · '+scope+' · '+one(r.n,'included lot')+(r.study?' · '+planName(r):''))+action('list',panel==='lots'?'Back to lots':'Back to comparison')+'</div>'+
   '<div class="io-scroll"><div class="io-recap"><div>'+head('Community')+costs(a,b)+
   compare('Average per lot',usd(a.installed/r.n),usd(b.installed/r.n))+
   compare('Zones',number(a.zones),number(b.zones))+compare('Zones per lot',(a.zones/r.n).toFixed(2),(b.zones/r.n).toFixed(2))+
   compare('Sprinkler heads',number(a.heads),number(b.heads))+compare('Selected sod',area(a.area),area(b.area))+
   compare('Lots above flow limit',r.rows.filter(wasOver).length,r.rows.filter(t=>t.after&&t.after.peak>limit(t.i)).length)+
   compare('Least unused supply at peak',unused('before'),unused('after'))+
   compare('Overall reach',reach(a),reach(b))+compare('Outside reach',area(a.gaps),area(b.gaps))+'</tbody></table>'+
   more('<b>Lots × zones</b><br>'+mix('after'))+'</div><div class="io-notes"><h3>'+savings(r.savings)+'</h3>'+
   valueSummary(r,usd)+(!floorOK(r)?more('Below the required savings. Edit limits or change plans.',true):'')+
   (r.study?studySummary(r,usd):'')+
   more('<b>Community flow reserve · '+reserveName(reserve)+'</b>'+(priorCost(b.installed)?'<br>'+priorCost(b.installed):''))+
   more(one(r.changed,'layout')+' changed across '+one(r.n,'lot')+'. '+number(r.count)+' feasible layouts compared. Each lot must reach at least '+r.goal+'% of the selected sod, preserve its prior overlap and meet its own flow limit.')+
   (r.unresolved.length?more('On hold · '+names(r.unresolved)+'. The preview keeps their current layouts. Resolve every hold before approval.',true):'')+
   (increases.length?more('<b>Cost up on '+one(increases.length,'lot')+'</b> · '+increases.map(t=>esc(results[t.i].name)+' +'+usd(-delta(t))).join(', '),true):more('No individual lot increases.'))+
   (r.excluded.length?more('<b>Excluded</b> · '+names(r.excluded)+'. These lots stay out of the total and approval.'):'')+
   (placements.length?more(one(placements.length,'house placement')+' still flagged in Lot quantities. Irrigation approval leaves those flags in place.'):'')+
   (overrides.length?more('Irrigation house overrides kept · '+names(overrides)):'')+
   (pinned.length?more('Optimized zones take precedence over saved zone targets on '+names(pinned)+'.',true):'')+
   (r.reviews?more('Recheck '+one(r.reviews,'contractor bid')+' against the revised quantities.',true):'')+
   (!r.stable?more('Shared order costs varied between passes. Showing the least expensive complete pass found.',true):'')+
   (r.omittedQuotes?more(one(r.omittedQuotes,'option')+' skipped because the selected supplier could not price the order.',true):'')+
   more('<b>'+esc(basis(project,order))+'</b><br>Prices include each lot’s share of the community order. Check tax, delivery, testing and permits before bidding.')+
   more(checks)+'</div></div></div>'+
   '<div class="io-bottom"><div><b>'+(confirmMode?'Save '+(r.study?planName(r)+' for ':'')+'all '+r.n+' included lots?':r.approved?'Approved · Private production estimate':'Private production estimate')+'</b>'+
   '<small>'+(confirmMode?'This replaces zone balancing with per-lot selections. Sales choices and contractor bids stay unchanged.':'Only share files from Installer bid.')+'</small></div>'+
   (canApprove?(confirmMode?action('confirm','Confirm approval','lq-primary'):action('approve','Approve community','lq-primary')):'')+'</div>';
  back();
  if(get('approve'))get('approve').onclick=()=>summary(true);
  if(get('confirm'))get('confirm').onclick=()=>run(true);
 }
 function exportCSV(){
  const x=report,tag=x.approved?'Approved':'Proposed';
  const rows=[line('PRIVATE · Internal irrigation comparison',project.name,yardName(policy),x.approved||'Preview'),
   line('Minimum reach (%)',x.goal,'Preserve previous multi-arc overlap','Community flow reserve',reserveName(reserve)),
   line('Included lots',x.n,'Excluded',x.excluded.length,'On hold',x.unresolved.length),
   line('Before installed',x.before.installed,tag+' installed',x.after.installed,'Savings',x.savings),
   line('Lot','Sheet','Home','Status','Feasible layouts','Before installed',tag+' installed','Savings','Before zones',tag+' zones','Before heads',tag+' heads',
    'Before reach (%)',tag+' reach (%)','Before overlap (%)',tag+' overlap (%)','Before peak GPM',tag+' peak GPM','Limit GPM',
    'Before delivered',tag+' delivered','Before labor',tag+' labor','Before equipment',tag+' equipment','Before pipe ft',tag+' pipe ft','Before trench ft',tag+' trench ft',
    'Supply GPM','Reserve requested','Unit','Before unused GPM',tag+' unused GPM',
    'Review level','Review reasons','Before total head GPM',tag+' total head GPM','Heads moved','Nozzles changed','Heads removed',
    'Regrouped by flow','Shifted overlap','Minimum GPM reduction for one fewer zone','Heads added')];
  for(const r of x.rows){
   const q=results[r.i],a=r.before,b=r.after;
   const {refit,grouped,shifted}=redesign(r);
   const label=[q.name,q.code,detailLabel(q)];
   rows.push(b?line(...label,r.issue?'On hold · '+r.issue:tag,r.count,a.installed,b.installed,delta(r),a.zones,b.zones,a.heads,b.heads,
    a.coverage,b.coverage,a.overlap,b.overlap,a.peak,b.peak,limit(r.i),a.delivered,b.delivered,a.labor,b.labor,a.equipment,b.equipment,a.pipe,b.pipe,a.trench,b.trench,
    supply(r.i),reserve.value,reserve.unit==='percent'?'%':'GPM',flowText(supply(r.i)-a.peak),flowText(supply(r.i)-b.peak),
    reviewLabels[r.review.tier],r.review.reasons.join(' · '),a.totalFlow??'',b.totalFlow??'',refit?.moved??'',refit?.nozzles??'',refit?.removed??'',
    grouped?'Yes':'',shifted?'Yes':'',flowGap(r,limit(r.i))??'',refit?.added??''):
    line(...label,'Excluded · '+r.issue));
  }
  for(const note of [...studyCSV(x,inputs,results,line),...valueCSV(x,results,inputs,line)])rows.push(note);
  download(fileBase(project.name)+'-Internal-Irrigation-Savings.csv',new Blob(['\uFEFF'+rows.join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'}));
 }
 if(ctx.lotDirty)message('Unsaved lot changes','Save or reset your lot inputs in Assumptions before comparing the community.',false);
 else{
  history=savedComparison(shared);
  report=state.preview?.key===key?state.preview.report:history;
  if(!confirmed()){state.preview=null;pair=null;report=null;editReserve(null,mismatch);}
  else if(ctx.startMode==='reserve'||reserveError(reserve)||allowanceError(budget)||valueError(prefs))editReserve();
  else if(ctx.startMode==='compare')run(false);
  else if(report)show();else run(false);
 }
 return {destroy(){closed=true;abort();}};
}
