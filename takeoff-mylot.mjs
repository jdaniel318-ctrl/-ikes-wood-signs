import {compareSet,why,trade,identity,isExample,label as planLabel,preferences,mountComparison} from './takeoff-lot-compare.mjs?v=r66';
import {drawSource} from './takeoff-mylot-source.mjs?v=r65';
import {lotMap} from './takeoff-mylot-map.mjs?v=r65';
import {defaults,bounds,clean,estimate,withNeighbors} from './takeoff-mylot-math.mjs?v=r65';


const esc=t=>String(t??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(n,d=0)=>Number.isFinite(n)?(+n.toFixed(4)).toLocaleString('en-US',{maximumFractionDigits:d}):'—';
const sf=(n,d=1)=>fmt(n,d)+' sq ft';
const ft=n=>fmt(n,2)+' ft';
const icon=k=>'<svg class="lq-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="'+({
 prev:'M15 5l-7 7 7 7',next:'M9 5l7 7-7 7',down:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',close:'M5 5l14 14M19 5L5 19',list:'M3 4h18v16H3zM3 9h18M8 9v11M3 14h18',
 settings:'M3 7h5m5 0h8M3 17h10m5 0h3M8 4h5v6H8zM13 14h5v6h-5z',
 drive:'M3 21l4-18h10l4 18zM12 7v3m0 4v3',walk:'M3 20V5h6v9h12v6zM3 10h6m6 4v6',
 sod:'M5 18c-4-7 2-13 15-15 1 13-4 19-13 16M3 22l12-12',reset:'M3 8h6M3 2v6a9 9 0 1 1-1 8',zoom:'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
 check:'M5 12l5 5L20 6',house:'M3 11l9-8 9 8M5 10v10h14V10M9 20v-7h6v7'
})[k]+'"/></svg>';
const title={fit:'Fits',review:'Review',hold:'On hold'};
const badge=q=>'<span class="lq-flag lq-'+q.status+'">'+title[q.status]+'</span>';
const order=['drive','walk','sod'],labels={drive:'Driveway',walk:'Lead walk',sod:'Sod'};
const record=(name,value)=>'<div><span>'+esc(name)+'</span><b>'+esc(value)+'</b></div>';
const chosen=q=>q.plan?esc(q.plan):'No placement';
const hand=q=>q.plan?(q.reverse?'Reverse':'Per plan'):'';
const stratNames={clearance:'Best clearance',largest:'Largest house',mix:'Builder mix',street:'Street variety'};
const line=(...cells)=>cells.map(v=>{
 let s=typeof v==='number'?String(+v.toFixed(4)):String(v??'');
 if(typeof v==='string'&&/^\s*[=+@-]/.test(s))s="'"+s;
 return '"'+s.replace(/"/g,'""')+'"';
}).join(',');
const totals=(list,key)=>list.reduce((sum,r)=>sum+(r.status!=='hold'&&Number.isFinite(r[key])?r[key]:0),0);
function download(host,items){
 const head=['Project','Sheet','Lot','Status','Note','Method','House','Orientation','Garage','Covered porch','Lot SF','House union SF','Drive to','Drive width ft','Drive center LF','Drive gross SF','Public crossing SF','Drive in lot net SF','Drive off lot net SF','Drive net SF','Entry basis','Walk width ft','Walk run to turn ft','Lead walk LF','Lead walk SF','Drive + walk SF','Public walk inside lot SF','Other exclusions SF','Sod coverage %','Net sod SF','Waste %','Order sod SF','Order sod SY'];
 const lines=[line(...head)];
 for(const q of items){
  const a=q.settings,ok=q.status!=='hold';
  const base=[host.project.name,q.code,q.name,title[q.status],q.reason,q.source,q.plan,hand(q),q.garage,q.plan?(q.porch?'Yes':'No'):'',q.lotSF];
  lines.push(line(...base,...(ok?[q.houseSF,q.driveEnd,q.driveWidth,q.driveLF,q.grossSF,q.crossSF,q.insideSF,q.outsideSF,q.driveSF,q.entrySource,q.walkWidth,q.run,q.walkLF,q.walkSF,q.flatSF,q.publicSF,a.exclude,a.coverage,q.sodSF,a.waste,q.orderSF,q.orderSF/9]:Array(head.length-base.length).fill(''))));
 }
 const file=(host.project.name||'AcornDoor').replace(/[^a-zA-Z0-9 -]/g,'_').slice(0,80)+'-Lot-quantities.csv';
 host.download(file,new Blob(['\uFEFF'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'}));
}
const fieldLabels={driveWidth:'Drive width (ft)',walkWidth:'Lead walk width (ft)',walkRun:'Run to turn (ft)',entryOffset:'Shift entry (ft)',exclude:'Beds / other (sq ft)',coverage:'Yard to sod (%)',waste:'Sod waste (%)'};
const keys=['driveWidth','walkWidth','walkRun','entryOffset','exclude','coverage','waste'];
const projectKeys=keys.filter(k=>k!=='entryOffset'&&k!=='exclude');
const params=keys=>keys.map(k=>{
 const [min,max]=bounds[k];
 return '<label>'+fieldLabels[k]+'<input required step="any" inputmode="'+(min<0?'text':'decimal')+'" type="number" min="'+min+'" max="'+max+'" name="'+k+'"></label>';
}).join('');
const lead=(p)=>'<button type="button" data-lq="home" class="lq-crumb">'+icon('prev')+esc(p.name||'Project home')+'</button>';
function option(k,label,selected){return '<option value="'+esc(k)+'"'+(k===selected?' selected':'')+'>'+esc(label)+'</option>';}
const layout=(p)=>`<div class="lq-desk">
 <div class="lq-head"><div>${lead(p)}<h1>Lot quantities</h1></div>
 <div class="lq-tools"><button data-lq="all">${icon('list')}All lots</button><button data-lq="csv">${icon('down')}Export CSV</button><button class="lq-primary" data-lq="settings">${icon('settings')}Assumptions</button></div></div>
 <div data-lq="main"></div>
 <div data-lq="store" class="lq-store"></div><dialog data-lq="modal" aria-labelledby="lqDialogTitle"></dialog>
 </div>`;
function loading(p,description){
 return '<div class="lq-desk">'+lead(p)+'<h1>Lot quantities</h1><section class="lq-wait ac-surface"><h2>'+esc(description)+'</h2><p aria-live="polite">Reading lot lines, foundations and street features…</p><progress></progress></section></div>';
}
function measure(q,f){
 const texts={drive:[ft(q.driveLF)+' × '+ft(q.driveWidth),q.driveEnd==='Back of curb'?'Garage to curb':'Garage to lot line'],walk:[ft(q.walkLF)+' × '+ft(q.walkWidth),'Entry to driveway'],sod:[fmt(q.sodSF/9,1)+' sq yd',q.settings.coverage===100?'Remaining yard':fmt(q.settings.coverage,1)+'% of yard']};
 return order.map(k=>`<button data-area="${k}" class="lq-metric lq-${k}" aria-pressed="${k===f}"><i>${icon(k)}</i><span><b>${labels[k]}</b><small>${texts[k][0]}</small></span><span class="lq-num">${fmt(q[k+'SF'])}<small>sq ft</small></span></button>`).join('');
}
function basis(q,f){
 if(f==='drive')return '<h3>Driveway area</h3>'+
 record('Gross to '+(q.driveEnd==='Back of curb'?'curb':'lot line'),sf(q.grossSF))+record('Less public sidewalk',sf(q.crossSF))+record('Net inside lot',sf(q.insideSF))+record('Net outside lot',sf(q.outsideSF))+'<p>Length follows the centerline. Area follows the actual frontage. Only the net drive inside the lot comes out of the yard.</p>';
 if(f==='walk')return '<h3>Proposed lead walk</h3>'+record('Entry',q.entrySource)+record('Run to turn',ft(q.run))+record('Length to drive edge',ft(q.walkLF))+record('Lead walk',sf(q.walkSF))+'<p>Assumes a square turn from the entry to the near edge of the drive. The corner is counted once.</p>';
 if(f==='sod')return '<h3>Sod allowance</h3>'+record('Clear yard',sf(q.rawSF))+record('Beds and other exclusions',sf(q.settings.exclude))+record('Coverage',fmt(q.settings.coverage,1)+'%')+record('Net sod',sf(q.sodSF))+record('With '+fmt(q.settings.waste,1)+'% waste',sf(q.orderSF))+'<p>Order allowance is '+fmt(q.orderSF/9,1)+' sq yd. The green area shows the available yard before extra deductions.</p>';
 return '<h3>Lot balance</h3>'+record('Property',sf(q.lotSF))+record('House and garage'+(q.porch?' + porch':''),'− '+sf(q.houseSF))+record('Drive inside lot','− '+sf(q.insideSF))+record('Lead walk','− '+sf(q.walkSF))+(q.publicSF>.005?record('Public walk in lot','− '+sf(q.publicSF)):'')+record('Clear yard',sf(q.rawSF));
}
export function openLotQuantities(root,host,load){
 const project=host.project;
 const state=project.lotQuantities?.version===1?project.lotQuantities:{};
 const controller=new AbortController(),live=()=>!controller.signal.aborted&&host.active();
 let cleanMap=null,cleanLarge=null,view='layout';
 let data,rows=[],results=[],pos=0,focus='all',listing=false,filter='all',search='',dirty=false;
 let strategy=Object.hasOwn(stratNames,state.strategy)?state.strategy:null,porch=state.porch===true;
 let base=clean(state.base),edits=new Map(),comparison=preferences(project.lotComparison);
 base.entryOffset=0;base.exclude=0;
 const $=k=>root.querySelector('[data-lq="'+k+'"]');
 function saveStatus(warn=false){
  const el=$('store');if(!el)return;
  el.classList.toggle('lq-alert',warn);
  el.textContent=host.saved?.()||'';
  if(el.textContent.startsWith('This session')){
   const b=document.createElement('button');b.type='button';b.textContent='Export backup';b.onclick=host.exportBackup;el.append(b);
  }
 }
 function showEmpty(msg,link='community',label='Community fit'){
  root.innerHTML='<div class="lq-desk">'+lead(project)+'<h1>Lot quantities</h1><section class="lq-wait ac-surface"><h2>'+esc(msg)+'</h2><p>Use a scaled lot plan and a foundation with a garage to estimate these surfaces.</p><button class="lq-primary" data-lq="action">'+esc(label)+icon('next')+'</button></section></div>';
  $('home').onclick=()=>host.navigate('home');
  $('action').onclick=()=>link==='retry'?start():host.navigate(link);
 }
 function persist(){
  project.lotQuantities={version:1,base,strategy,porch,lots:[...edits].map(([key,values])=>({key,values}))};
  host.modified();saveStatus();
 }
 function settings(row){return clean({...base,...(edits.get(row.key)||{})});}
 function refresh(){
  rows=data.picks({porch,strategy});
  results=rows.map(r=>estimate(r,settings(r)));
  render();
 }
 function clearPaper(){cleanMap?.();cleanMap=null;}
 function switchView(v){view=v;focus='all';draw();}
 function draw(){
  const q=results[pos];
  clearPaper();
  if(rows[pos].parcelLabel==='mismatch')view='sheet';
  const paper=view!=='layout';
  $('views').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===view)));
  $('legend').hidden=paper;$('paperlegend').hidden=!paper;
  if(paper){
   $('paperlegend').textContent=view==='overlay'?'Proposed layout over the original sheet · Blue outline marks the lot':'The outline follows the sheet. Layout turns the house upright.';
   if(rows[pos].parcelLabel==='mismatch')$('paperlegend').textContent='Check the printed lot number before using this outline.';
   cleanMap=drawSource($('map'),host,rows[pos],rows,q,{overlay:view==='overlay'});
  }else $('map').innerHTML=lotMap(withNeighbors(q,rows[pos],rows),focus);
  if($('metrics')){
   $('metrics').innerHTML=measure(q,focus);
   $('basis').innerHTML=basis(q,focus);
   $('metrics').querySelectorAll('button').forEach(b=>b.onclick=()=>{view='layout';focus=b.dataset.area===focus?'all':b.dataset.area;draw();});
  }
  $('whole').hidden=focus==='all';
 }
 function go(i){
  if(!Number.isInteger(i)||!rows[i])return;
  pos=i;focus='all';listing=false;render();
  if(root.getBoundingClientRect().top< -45)window.scrollTo(0,0);
 }
 function pickSummary(ri){
  const all=data.offers(ri),clear=all.filter(a=>a.status==='fit');
  return {all,clear,n:clear.length,models:[...new Set(clear.map(a=>a.plan))],checks:all.filter(a=>a.status==='review').length};
 }
 function pickLabel(ri){
  const {n,all,models,checks}=pickSummary(ri);
  return '<button data-lq="choices" class="lq-choices">'+icon('house')+'<span><b>Customer choices</b><small>'+
   (n?n+' of '+all.length+' layouts clear · '+esc(models.join(' / ')):checks?'None cleared · '+checks+' to review':'No qualifying layout')+
   '</small></span>'+icon('next')+'</button>';
 }
 // These are offers grouped by the exact foundation, porch and hand.
 // Only the existing fit gate may put an option in the suggestion list.
 function noOptions(i){
  const r=rows[i],{all,clear,checks}=pickSummary(i);
  const stale=data.proposed(i);
  const warn=(data.held(i)?'Customer choice on hold. ':'')+(stale?'Your recommendation needs a new check. ':'');
  const msg=r.parcelLabel==='mismatch'?'Verify this outline on the source sheet.':!data.explicit?'Choose offered plans in Community fit.':
    checks?(clear.length===0&&all.filter(a=>a.status==='review').every(a=>/yard edges/i.test(a.reason))?'Confirm yard edges in Lot fit, then recheck these layouts.':'Review the flagged layouts before offering one.'):
    all.length&&all.every(a=>/setback/i.test(a.reason))?'No tested layout meets the setbacks. Try another foundation.':'See the conflict for each layout under Customer choices.';
  return {title:'No clear layout yet',note:warn+msg};
 }
 function comparisonForLot(){
  return compareSet(data.offers(pos),porch,comparison);
 }
 function guideCard(){
  const set=comparisonForLot(),{best,largest,next,mine,chosen}=set;
  const warning=[data.held(pos)&&!chosen?'Customer choice on hold.':'',data.proposed(pos)&&!mine?'Recommendation needs review.':''].filter(Boolean).join(' ');
  const info=best?null:noOptions(pos);
  const tag=best?(best===largest?'Suggested & largest · ':'Suggested · ')+identity(best):info.title;
  const delta=best&&next?.clear&&best.a.key!==next.a.key?
   trade(best,next,planLabel(best,set),planLabel(next,set)+(next===largest?' (largest)':'')):'';
  const short=best?(warning?warning+' ':'')+(delta||why(set))+(delta.includes('$')&&isExample(comparison)?' Uses example rates.':''):info.note;
  return '<button type="button" data-lq="guide" class="lq-guide'+(!best||warning?' lq-check-guide':'')+'"><span>'+icon(best?'house':'list')+'</span><span><b>'+esc(tag)+'</b><small>'+esc(short)+'</small></span><span>'+(set.items.length?'Compare houses':'Review layouts')+icon('next')+'</span></button>';
 }
 function compareHouses(startIndex){
  const set=comparisonForLot();
  if(!set.items.length){choose();return;}
  const d=showModal('lc-dialog',results[pos].name+(multi?' · '+results[pos].code:'')+' · Compare houses','<div class="lc-frame"></div>');
  mountComparison(d,set,{
   startIndex,chosenOnHold:!!data.held(pos),mineOnHold:!!data.proposed(pos),
   save(values){
    comparison=values;project.lotComparison=values;host.modified();saveStatus();
    // Only the comparison changed. Preserve the current lot, map and estimate.
    $('guide').outerHTML=guideCard();$('guide').onclick=()=>compareHouses();
    return comparisonForLot();
   },
   dirty:value=>{dirty=value;},
   recommend(i){
    if(!data.setRecommendation(pos,i))return false;
    d.close();host.modified();saveStatus();focus='all';refresh();
    return true;
   },
   offers(i){d.close();choose(i);}
  });
 }
 function choose(startIndex){
  const {all,n,checks}=pickSummary(pos),held=data.held(pos),lot=results[pos].name;
  const set=comparisonForLot(),suggestion=set.mine?.a||set.best?.a,personal=data.proposed(pos);
  const suggested=a=>!!suggestion&&a.key===suggestion.key&&a.porch===suggestion.porch&&a.reverse===suggestion.reverse;
  const name=a=>[a.plan,a.foundation&&a.foundation!=='Unspecified'?a.foundation:'',a.reverse?'Reverse':'Per plan',a.garage,a.porch?'With porch':'Without porch'].filter(Boolean).join(' · ');
  const order={fit:0,review:1,hold:2},sorted=all.map((a,i)=>i).sort((a,b)=>order[all[a].status]-order[all[b].status]);
  const buttons=sorted.map(i=>{
   const a=all[i],ok=a.status==='fit',state=ok?a.chosen?'Selected':'Clear':a.status==='hold'?'Blocked':'Review';
   return '<button type="button" class="lq-option" data-option="'+i+'" data-result="'+a.status+'" '+(ok?'':'disabled')+'><span><b>'+esc(a.plan)+(a.foundation&&a.foundation!=='Unspecified'?' · '+esc(a.foundation):'')+'</b>'+
    '<small>'+esc([a.reverse?'Reverse':'Per plan',a.garage,a.porch?'With porch':'Without porch'].join(' · '))+(ok&&suggested(a)&&!a.chosen?' · Worth a look':'')+'</small>'+
    (!ok?'<small class="lq-reason">'+esc(a.reason)+'</small>':'')+'</span><span class="lq-flag lq-'+a.status+'">'+state+'</span></button>';
  }).join('');
  const d=showModal('lq-offers',lot+' · Customer choices',
    '<div class="lq-ocount">'+(set.items.length?'<button type="button" data-lq="sideBySide">Compare houses</button>':'')+'<b>'+n+' clear</b> · '+checks+' to review · '+(all.length-n-checks)+' blocked'+
    '<p>'+(!data.explicit?'Select offered plans in Community fit before recording a choice.':n?'Preview any clear layout. A saved customer choice takes priority.':'No layout can be selected on this lot yet. Check the reasons below.')+'</p></div>'+
    '<div class="lq-ogroup'+(n?'':' lq-no-clear')+'"><div class="lq-options">'+buttons+'</div>'+
    (n?'<div data-lq="optionview"></div>':'')+'</div>'+
    '<div class="lq-bottom lq-actions"><div>'+(held?'<button data-lq="release">Release choice</button>':'')+
    (personal?'<button data-lq="forget">Clear recommendation</button>':'')+'</div>'+
    (n?'<div><button data-lq="recommend">Recommend</button><button data-lq="keep" class="lq-primary">Set customer choice</button></div>':'<button data-lq="review">Community fit '+icon('next')+'</button>')+'</div>');
  let selected=-1;
  const show=i=>{
   const a=all[i];
   if(!a||a.status!=='fit')return;
   selected=i;
   d.querySelectorAll('[data-option]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.option===i)));
   $('optionview').innerHTML='<div class="lq-map">'+lotMap(withNeighbors(a.q,a.candidate,rows))+'</div>'+
     '<div class="lq-odesc"><b>'+esc(name(a))+'</b>'+['drive','walk','sod'].map(k=>record(labels[k],sf(a.q[k+'SF'],0))).join('')+'</div>';
   const active=d.querySelector('[data-option][aria-pressed=true]');
   if(active){const list=active.parentNode,top=active.getBoundingClientRect().top-list.getBoundingClientRect().top;
    if(top<0||top+active.offsetHeight>list.clientHeight)list.scrollTop+=top-5;}
   $('keep').disabled=a.chosen;
   $('keep').textContent=a.chosen?'Customer choice':held?'Replace customer choice':'Set customer choice';
   $('recommend').disabled=a.mine;
   $('recommend').textContent=a.mine?'Recommended':'Recommend';
  };
  function commit(i){
   if(i!==null&&(!all[i]||all[i].status!=='fit'||all[i].chosen))return;
   if(held&&!confirm((i===null?'Release':'Replace')+' the customer choice for '+lot+'?'))return;
   if(!data.setOffer(pos,i)){$('modal').querySelector('.lq-ocount').textContent='This layout no longer clears the checks. Reopen Lot quantities to refresh.';return;}
   d.close();host.modified();saveStatus();focus='all';refresh();
  }
  function recommend(i){
   if(i!==null&&(!all[i]||all[i].status!=='fit'||all[i].mine))return;
   if(!data.setRecommendation(pos,i)){d.querySelector('.lq-ocount').textContent='This plan needs another check. Reopen Lot quantities.';return;}
   d.close();host.modified();saveStatus();focus='all';refresh();
  }
  if($('sideBySide'))$('sideBySide').onclick=()=>{d.close();compareHouses(selected<0?undefined:selected);};
  if($('forget'))$('forget').onclick=()=>recommend(null);
  if($('recommend'))$('recommend').onclick=()=>recommend(selected);
  if($('release'))$('release').onclick=()=>commit(null);
  if(!n){d.querySelector('[data-lq=review]').onclick=()=>{d.close();host.navigate('community');};return;}
  d.querySelectorAll('[data-option]:enabled').forEach(b=>b.onclick=()=>show(+b.dataset.option));
  $('keep').onclick=()=>commit(selected);
  const r=rows[pos],initial=sorted.find(i=>all[i].status==='fit'&&(held?all[i].chosen:(r.entryKey===all[i].key&&r.reverse===all[i].reverse&&!!r.hasPorch===all[i].porch)));
  show(all[startIndex]?.status==='fit'?startIndex:initial??sorted[0]);
 }
 function detail(){
  const q=results[pos],ok=q.status!=='hold',row=rows[pos];
  const corner=row.lot.roles?.includes('street');
  host.selectParcel?.(row);
  const select=rows.map((r,i)=>option(i,r.lot.name+(multi?' · '+r.code:''),pos)).join('');
  $('main').innerHTML=`<div class="lq-strap ac-surface">
   <div class="lq-picker"><button data-lq="prev" aria-label="Previous lot" ${pos===0?'disabled':''}>${icon('prev')}</button>
   <select aria-label="Select lot" data-lq="select">${select}</select><button data-lq="next" aria-label="Next lot" ${pos===rows.length-1?'disabled':''}>${icon('next')}</button></div>
   <div class="lq-ident"><div><h2>${chosen(q)}</h2>${badge(q)}</div><p>${esc([hand(q),q.garage?'Garage '+q.garage.toLowerCase():'',q.porch?'Covered porch':'',q.source].filter(Boolean).join(' · '))}</p></div>
   ${pickLabel(pos)}<button data-lq="edit">${icon('settings')}Adjust lot</button></div>
   ${guideCard()}
   <div class="lq-grid">
    <section class="lq-figure ac-surface">
     <div class="lq-fhead"><b>${esc(q.code)} · ${esc(q.name)}${corner?'<small class="lq-corner">Corner lot</small>':''}</b>
      <div data-lq="views" class="lq-views"><button data-view="layout" ${row.parcelLabel==='mismatch'?'disabled':''}>Layout</button><button data-view="sheet">Plan sheet</button><button data-view="overlay" ${ok?'':'disabled'}>Overlay</button></div>
      <div><button data-lq="whole">Full lot</button><button data-lq="expand" aria-label="Expand drawing">${icon('zoom')}</button></div></div>
     <div data-lq="map" class="lq-map"></div>
     <div data-lq="paperlegend" class="lq-paperlegend" hidden></div>
     <div data-lq="legend" class="lq-legend">${ok?'<span class="lq-sod">Sod</span><span class="lq-drive">Driveway</span><span class="lq-walk">Lead walk</span>':''}${q.sidewalks.length?'<span>Public walk</span>':''}</div>
    </section>
    <section class="lq-read ac-surface">
    <div class="lq-rhead"><h2>${ok?'Early estimate':'Quantity hold'}</h2><span>${esc(q.name)}</span></div>
    ${ok?`<div data-lq="metrics"></div>
    <div class="lq-combined"><b>Drive + lead walk</b><strong>${sf(q.flatSF,0)}</strong></div>
    <div data-lq="basis" class="lq-basis"></div>`:`<div class="lq-stop"><h3>${esc(q.reason)}</h3><p>This lot is excluded from the totals. ${row.parcelLabel==='mismatch'?'Compare the printed number with the selected outline.':'Review the placement or adjust the lot assumptions to calculate quantities.'}</p>${record('Property area',sf(q.lotSF))}<button data-lq="review">${row.parcelLabel==='mismatch'?'Open Lot fit':'Open Community fit'} ${icon('next')}</button></div>`}
    </section>
   </div>
   ${ok&&q.reason?'<div class="lq-note"><b>Review</b> '+esc(q.reason)+'</div>':''}
   <div class="lq-context"><b>${pos+1} of ${rows.length} lots</b> · ${esc(data.source)} · ${esc(q.source)}${data.hasPorch&&q.plan?(q.porch?' · With optional porch':' · Without optional porch'):''}${edits.has(row.key)?' · Lot adjustments':''}</div>
   ${ok?'<p class="lq-small">'+esc(q.driveEnd==='Back of curb'?'Drive to back of curb, less mapped public sidewalk.':'Drive to property line only. Confirm curb and public walk.')+' Lead walk and sod are estimates. Tap a quantity for details. '+(corner?'Check sight and drainage easements on the civil plans.':'Confirm easements and field conditions before construction.')+'</p>':''}`;
  $('select').onchange=e=>go(+e.target.value);
  $('prev').onclick=()=>go(pos-1);$('next').onclick=()=>go(pos+1);
  if(view==='overlay'&&!ok)view='sheet';
  $('views').onclick=e=>{const btn=e.target.closest('[data-view]');if(btn&&!btn.disabled)switchView(btn.dataset.view);};
  $('guide').onclick=()=>compareHouses();
  $('choices').onclick=()=>choose();$('edit').onclick=()=>edit(true);$('whole').onclick=()=>{focus='all';draw();};
  $('expand').onclick=()=>expand();
  if($('review'))$('review').onclick=()=>host.navigate(row.parcelLabel==='mismatch'?'lot':'community');
  draw();
 }
 let multi=false;
 function list(){
  const summaries=results.map((_,i)=>pickSummary(i));
  const n=results.filter(q=>q.status!=='hold').length,nr=results.filter(q=>q.status==='review').length;
  $('main').innerHTML=`<div class="lq-list ac-surface"><div class="lq-lhead"><h2>All lots</h2><span>${n} estimated · ${nr} to review · ${results.length-n} on hold</span></div>
   <p>${esc(data.source)} · ${esc(stratNames[strategy])} · Review lots are included. On-hold lots are excluded. Choices count only layouts that clear all checks.</p>
   <div class="lq-filter"><input type="search" data-lq="find" placeholder="Lot or house" aria-label="Find a lot or house" value="${esc(search)}"><select data-lq="filter" aria-label="Quantity status">${Object.entries({all:'All statuses',fit:'Fits',review:'Review',hold:'On hold',clear:'Has clear choices',unready:'No clear choices'}).map(([k,v])=>option(k,v,filter)).join('')}</select><span data-lq="count"></span></div>
   <div data-lq="summary"></div><div class="lq-scroll"><table><thead><tr><th>Lot</th><th>Proposed house</th><th>Estimate</th><th>Choices</th><th>Drive SF</th><th>Walk SF</th><th>Sod SF</th></tr></thead><tbody data-lq="body"></tbody></table></div></div>`;
  function table(){
   const query=search.trim().toLowerCase(),shown=results.flatMap((q,i)=>(filter==='all'||q.status===filter||filter==='clear'&&summaries[i].n>0||filter==='unready'&&summaries[i].n===0)&&(!query||(/^\d+$/.test(query)?q.name.replace(/^lot\s*#?\s*/i,'')===query:[q.name,q.code,q.plan].join(' ').toLowerCase().includes(query)))?[i]:[]);
   const picked=shown.map(i=>results[i]),eligible=picked.filter(q=>q.status!=='hold').length;
   $('count').textContent=shown.length+' shown · '+eligible+' measured';
   $('summary').innerHTML=order.map(k=>'<div class="lq-'+k+'"><span>'+labels[k]+'</span><b>'+(eligible?sf(totals(picked,k+'SF'),0):'—')+'</b></div>').join('');
   $('body').innerHTML=shown.map(i=>{
    const q=results[i];
    return `<tr data-pos="${i}"${i===pos?' class="lq-current"':''}><td><button data-go="${i}">${esc(q.name)}${icon('next')}</button>${multi?'<small>'+esc(q.code)+'</small>':''}</td><td><strong>${chosen(q)}</strong><small>${esc([hand(q),q.porch?'Porch':'',q.source].filter(Boolean).join(' · '))}</small></td><td>${badge(q)}</td><td><button class="lq-count" data-pick="${i}" aria-label="Customer choices for ${esc(q.name)}">${summaries[i].n} clear</button></td>${order.map(k=>'<td>'+fmt(q[k+'SF'])+'</td>').join('')}</tr>`;
   }).join('')||'<tr><td colspan="7">No lots match these filters.</td></tr>';
  }
  $('find').oninput=e=>{search=e.target.value;table();};$('filter').onchange=e=>{filter=e.target.value;table();};
  $('body').onclick=e=>{const row=e.target.closest('tr[data-pos]');if(row){go(+row.dataset.pos);if(e.target.closest('[data-pick]'))choose();}};table();
  const tr=$('body').querySelector('.lq-current');if(tr)tr.closest('.lq-scroll').scrollTop=Math.max(0,tr.offsetTop-110);
 }
 function render(){
  if(!live())return;
  clearPaper();
  $('all').innerHTML=listing?icon('prev')+esc(results[pos].name):icon('list')+'All lots';
  if(listing)list();else detail();
 }
 function showModal(kind,title,content){
  const d=$('modal');d.className=kind;
  d.innerHTML='<div class="lq-modalhead"><h2 id="lqDialogTitle">'+esc(title)+'</h2><button data-lq="close" aria-label="Close">'+icon('close')+'</button></div>'+content;
  function close(){
   if(dirty&&!confirm('Discard these unsaved settings?'))return;
   dirty=false;d.close();
  }
  $('close').onclick=close;d.oncancel=e=>{e.preventDefault();close();};d.onclose=()=>{if(!d.open){cleanLarge?.();cleanLarge=null;dirty=false;d.replaceChildren();}};
  d.showModal();return d;
 }
 function expand(){
  const q=results[pos];
  const controls={...(rows[pos].parcelLabel!=='mismatch'?{all:'Layout'}:{}),sheet:'Plan sheet',...(q.status!=='hold'?{overlay:'Overlay',...labels}:{})};
  const d=showModal('lq-expanded',[q.code,q.name,q.plan,hand(q)].filter(Boolean).join(' · '),'<div data-lq="large" class="lq-map"></div><div class="lq-toggle">'+Object.entries(controls).map(([k,v])=>'<button data-focus="'+k+'">'+v+'</button>').join('')+'</div>');
  let local=view==='layout'?focus:view;
  function show(){
   cleanLarge?.();cleanLarge=null;
   if(local==='sheet'||local==='overlay')cleanLarge=drawSource($('large'),host,rows[pos],rows,q,{overlay:local==='overlay'});
   else $('large').innerHTML=lotMap(withNeighbors(q,rows[pos],rows),local);
   d.querySelectorAll('[data-focus]').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.focus===local));b.onclick=()=>{local=b.dataset.focus;show();};});
  }
  show();
 }
 function edit(single){
  const row=rows[pos],q=results[pos],vals=single?settings(row):base,fields=single?keys:projectKeys;
  const options=Object.keys(stratNames).filter(k=>k!=='mix'||data.hasMix).map(k=>option(k,stratNames[k],strategy)).join('');
  const d=showModal('lq-params',single?'Adjust '+q.name:'Project assumptions',`
   <form data-lq="form">
   <p>${single?'Changes here apply only to '+esc(q.name)+'.':'Apply these defaults across all lots. Customer choices come first, followed by your recommendations and saved placements.'}</p>
   <div class="lq-fields">${single?'':'<label>House selection<select name="strategy">'+options+'</select></label>'+(data.hasPorch?'<label>Optional porch<select name="porch">'+option(0,'Without porch',+porch)+option(1,'With porch',+porch)+'</select></label>':'')}${params(fields)}</div>
   <p>Use 0 for the plan’s garage opening. The lead walk turns toward the drive after the specified run, extended if needed to clear the garage. ${single?'A positive entry shift moves right as viewed from the street. Exclude areas outside the measured paving and house.':'Deduct beds and other non-grass areas under Adjust lot.'}</p>
   <div class="lq-preview" data-lq="preview" aria-live="polite"></div>
   <div class="lq-bottom"><button type="button" data-lq="reset">${icon('reset')}${single?'Use defaults':'Reset values'}</button><button class="lq-primary" type="submit">${icon('check')}${single?'Apply to lot':'Apply to all'}</button></div>
   </form>`);
  const form=$('form'),inputs=form.elements;
  const fill=obj=>fields.forEach(k=>inputs.namedItem(k).value=obj[k]);
  fill(vals);
  const get=()=>Object.fromEntries(fields.map(k=>[k,inputs.namedItem(k).valueAsNumber]));
  function preview(){
   if(!form.checkValidity()){$('preview').textContent='Check the highlighted values before applying.';return;}
   if(!single){$('preview').textContent=data.source+' · '+edits.size+' lots with individual adjustments. Changing a house selection here only affects estimates.';return;}
   const next=estimate(row,get());
   $('preview').textContent=next.status==='hold'?'On hold · '+next.reason:order.map(k=>labels[k]+' '+sf(next[k+'SF'],0)).join('   /   ');
  }
  $('reset').onclick=()=>{
   fill(single?base:defaults);
   if(!single){inputs.namedItem('strategy').value='clearance';if(data.hasPorch)inputs.namedItem('porch').value='0';}
   dirty=true;preview();
  };
  form.oninput=()=>{dirty=true;preview();};
  form.onsubmit=e=>{
   e.preventDefault();if(!form.reportValidity())return;
   const values=get();
   if(single){
    const custom=Object.fromEntries(keys.filter(k=>values[k]!==base[k]).map(k=>[k,values[k]]));
    if(Object.keys(custom).length)edits.set(row.key,custom);else edits.delete(row.key);
   }else{
    base=clean(values);strategy=inputs.namedItem('strategy').value;
    porch=data.hasPorch&&inputs.namedItem('porch').value==='1';
   }
   dirty=false;d.close();focus='all';persist();
   refresh();
  };
  preview();
 }
 async function start(){
  root.innerHTML=loading(project,'Checking house placements');
  $('home').onclick=()=>host.navigate('home');
  const bar=root.querySelector('progress'),msg=root.querySelector('p');
  try{
   data=await load({signal:controller.signal,progress:(done,total)=>{
    if(!live()||!total)return;
    bar.max=total;bar.value=done;
    if(done>0)msg.textContent=done+' of '+total+' combinations checked';
   }});
   if(!live())return;
   if(!data.rows.length)return showEmpty('Add scaled lots to this project.','lot','Open Lot fit');
   if(!data.count)return Array.isArray(project.communityOfferedPlans)?showEmpty('Choose the plans to offer.'):showEmpty('Choose a foundation with a garage.','custom','Open Custom lot fits');
   const valid=new Set(data.rows.map(r=>r.key));
   for(const item of Array.isArray(state.lots)?state.lots:[]){
    if(!valid.has(item?.key)||!item.values)continue;
    const obj=clean(item.values);
    const own=keys.filter(k=>Object.hasOwn(item.values,k)&&obj[k]===item.values[k]);
    if(own.length)edits.set(item.key,Object.fromEntries(own.map(k=>[k,obj[k]])));
   }
   if(strategy===null||strategy==='mix'&&!data.hasMix)strategy=data.hasMix?'mix':'clearance';
   if(!data.hasPorch)porch=false;
   pos=Math.max(0,data.rows.findIndex(r=>project.sheets[r.sheetIndex]?.lots?.[r.lotIndex]===host.selected));
   multi=new Set(data.rows.map(r=>r.sheetIndex)).size>1;
   root.innerHTML=layout(project);
   $('home').onclick=()=>host.navigate('home');
   $('settings').onclick=()=>edit(false);$('csv').onclick=()=>download(host,results);
   $('all').onclick=()=>{listing=!listing;render();};
   saveStatus();refresh();root.firstElementChild.classList.add('lq-ready');
   if(host.compareLot&&host.compareLot===project.sheets[rows[pos].sheetIndex]?.lots?.[rows[pos].lotIndex])compareHouses();
  }catch(e){
   if(live()&&e.name!=='AbortError')showEmpty('Could not prepare lot quantities. '+(e.message||'Try again.'),'retry','Retry');
  }
 }
 start();
 return {saveStatus,canLeave:()=>!dirty||confirm('Discard unsaved lot settings?'),destroy(){clearPaper();cleanLarge?.();controller.abort();$('modal')?.close();root.replaceChildren();}};
}
