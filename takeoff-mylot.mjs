import {costOrder,normalizeBook} from './takeoff-irrigation-prices.mjs?v=r80a';
import {planIrrigation} from './takeoff-irrigation-model.mjs?v=r80a';
import {openIrrigation} from './takeoff-irrigation.mjs?v=r80a';
import {lotInputs,communityFile} from './takeoff-irrigation-export.mjs?v=r80a';
import {irrigationHouses} from './takeoff-irrigation-houses.mjs?v=r80a';
import {openBatch} from './takeoff-batch.mjs?v=r73';
import {statusLabels,statusOptions} from './takeoff-availability.mjs?v=r72';
import {homeArt} from './takeoff-home-art.mjs?v=r71a';
import {detailsFor,editDrawing} from './takeoff-home-details.mjs?v=r71a';
import {salesDesk} from './takeoff-sales.mjs?v=r72';
import {compareSet,why,trade,identity,isExample,label as planLabel,preferences,mountComparison,fitSummary,sizeTag} from './takeoff-lot-compare.mjs?v=r71a';
import {drawSource} from './takeoff-mylot-source.mjs?v=r65';
import {lotMap} from './takeoff-mylot-map.mjs?v=r65';
import {defaults,bounds,clean,estimate,withNeighbors} from './takeoff-mylot-math.mjs?v=r70';


const esc=t=>String(t??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(n,d=0)=>Number.isFinite(n)?(+n.toFixed(4)).toLocaleString('en-US',{maximumFractionDigits:d}):'—';
const sf=(n,d=1)=>fmt(n,d)+' sq ft';
const ft=n=>fmt(n,2)+' ft';
const icon=k=>'<svg class="lq-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="'+({
 prev:'M15 5l-7 7 7 7',next:'M9 5l7 7-7 7',down:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',close:'M5 5l14 14M19 5L5 19',list:'M3 4h18v16H3zM3 9h18M8 9v11M3 14h18',
 settings:'M3 7h5m5 0h8M3 17h10m5 0h3M8 4h5v6H8zM13 14h5v6h-5z',
 drive:'M3 21l4-18h10l4 18zM12 7v3m0 4v3',walk:'M3 20V5h6v9h12v6zM3 10h6m6 4v6',
 sod:'M5 18c-4-7 2-13 15-15 1 13-4 19-13 16M3 22l12-12',reset:'M3 8h6M3 2v6a9 9 0 1 1-1 8',zoom:'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
 water:'M12 2C9 7 5 10 5 14a7 7 0 0 0 14 0c0-4-4-7-7-12zM8.5 14a3.5 3.5 0 0 0 3.5 3.5',check:'M5 12l5 5L20 6',house:'M3 11l9-8 9 8M5 10v10h14V10M9 20v-7h6v7'
})[k]+'"/></svg>';
const title={fit:'Fits',review:'Review',hold:'On hold'};
const badge=(q,review='Review')=>'<span class="lq-flag lq-'+q.status+'">'+(q.status==='review'?review:title[q.status])+'</span>';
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
 <div class="lq-tools"><button data-lq="sales">${icon('house')}Sales view</button><button data-lq="batch">${icon('check')}Approve lots</button><button data-lq="all">${icon('list')}All lots</button><button data-lq="csv">${icon('down')}Export CSV</button><button class="lq-primary" data-lq="settings">${icon('settings')}Assumptions</button></div></div>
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
 function modalStatus(){
  const el=$('sync');
  if(!el)return;
  const status=host.writeState?.();
  el.hidden=!status;
  el.classList.toggle('lq-unsaved',status==='warning');
  el.textContent=status==='warning'?'Save unconfirmed · Check Projects':status==='saving'?'Saving changes…':status==='saved'?'Saved to your account':'';
 }
 function saveStatus(warn=false){
  modalStatus();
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
  return {all,clear,tight:all.filter(a=>a.tightEligible&&a.status==='review').length,n:clear.length,checks:all.filter(a=>a.status==='review').length};
 }
 function fitCount({n,checks,tight,stale}){
  if(stale)return stale+(stale===1?' needs':' need')+' review';
  if(tight)return tight+' tight fit'+(tight===1?'':'s')+' to review';
  if(n)return n+' within setbacks';
  return checks?checks+' to review':'No layouts available';
 }
 function pickLabel(ri){
  const summary={...pickSummary(ri),...data.approvals(ri)},n=summary.indices.length,state=data.statusFor(ri);
  return '<button data-lq="choices" class="lq-choices">'+icon('house')+'<span><b>Lot approvals</b><small>'+
   (state==='available'?'':statusLabels[state]+' · ')+(n?n+' approved':'Private')+' · '+fitCount(summary)+
   '</small></span>'+icon('next')+'</button>';
 }
 // These are offers grouped by the exact foundation, porch and hand.
 // Only the existing fit gate may put an option in the suggestion list.
 function noOptions(i){
  const r=rows[i],{all,clear,checks,tight}=pickSummary(i);
  const stale=data.proposed(i);
  const warn=(data.held(i)?'Customer choice on hold. ':'')+(stale?'Your estimate pick needs a new check. ':'');
  if(tight)return {title:tight===1?'Tight fit available for review':tight+' tight fits available for review',
    note:warn+'These placements meet the setbacks. Check the remaining clearance in Lot approvals before offering a home.'};
  const msg=r.parcelLabel==='mismatch'?'Verify this outline on the source sheet.':!data.explicit?'Choose offered plans in Community fit.':
    checks?(clear.length===0&&all.filter(a=>a.status==='review').every(a=>/yard edges/i.test(a.reason))?'Confirm yard edges in Lot fit, then recheck these layouts.':'Review the flagged layouts before offering one.'):
    all.length&&all.every(a=>/setback/i.test(a.reason))?'No tested layout meets the setbacks. Try another foundation.':'See the conflict for each layout under Lot approvals.';
  return {title:'No clear layout yet',note:warn+msg};
 }
 function comparisonForLot(){
  const set=compareSet(data.offers(pos),porch,comparison,data.approvals(pos));
  for(const x of set.items){
   if(!x.q.parts.some(p=>p.kind==='extra'))continue;
   const labels=detailsFor(project,x.a).sections.map(s=>s.finish);
   if(labels.includes('covered')||labels.includes('patio')){
    x.feature=[x.a.porch?'With optional porch':labels.includes('covered')?'Fixed covered porch':'No porch',
     labels.includes('patio')?'Open patio':''].filter(Boolean).join(' · ');
   }
  }
  return set;
 }
 function guideCard(){
  const set=comparisonForLot(),{best,largest,next,mine,chosen}=set;
  const warning=[data.held(pos)&&!chosen?'Customer choice on hold.':'',data.proposed(pos)&&!mine?'Estimate pick needs review.':''].filter(Boolean).join(' ');
  const info=best?null:noOptions(pos);
  const tag=best?(best===largest?'Builder review · Suggested & largest · ':'Builder review · Suggested · ')+identity(best):info.title;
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
    host.modified();saveStatus();focus='all';refresh();
    if(resumeBatch)choose(i,'Estimate pick saved privately.');else d.close();
    return true;
   },
   sales:i=>sales().browse(pos,i),
   offers(indices){choose(indices.find(Number.isInteger),'',indices);}
  });
 }
 let resumeBatch=null;
 function changeStatus(ri,status,expected){
  if(!live()||dirty||data.statusFor(ri)!==expected||!Object.hasOwn(statusLabels,status))return false;
  const name=results[ri].name+(multi?' · '+results[ri].code:'');
  const note=status==='available'?'Sales can offer approved placements again.':'Sales can still see the lot, but cannot record a new choice or prepare a customer PDF.';
  if(!confirm('Mark '+name+' as '+statusLabels[status]+'?\n'+note+' Existing approvals and choices will stay in place.'))return false;
  if(!live()||dirty||data.statusFor(ri)!==expected||!data.setLotStatus(ri,status))return false;
  host.modified();saveStatus();refresh();return true;
 }
 function batch(){
  if(!live()||dirty)return;
  openBatch({data,results,project,showModal,valid:()=>live()&&!dirty,statusFor:ri=>data.statusFor(ri),
   review(ri,index,resume){
    if(!live()||dirty||!rows[ri])return;
    resumeBatch=resume;go(ri);choose(index);
   },
   committed(){host.modified();saveStatus();refresh();},
   back(){if(live())$('modal').close();}
  });
 }
 function sales(){
  return salesDesk({
   data,results,project,showModal,valid:()=>live()&&!dirty,changeStatus,batch,
   download:(name,blob)=>host.download(name,blob),
   record(ri,i){
    if(dirty||!live()||!data.setOffer(ri,i))return false;
    host.modified();saveStatus();refresh();return true;
   }
  });
 }
 function choose(startIndex,notice='',compared=[]){
  const set=comparisonForLot(),{all,approval}=set,held=data.held(pos),personal=data.proposed(pos);
  const lot=results[pos].name,available=new Map(set.eligible.map(r=>[r.index,r]));
  const picks=new Set(approval.indices);
  const n=picks.size,stale=approval.stale;
  const priority=a=>available.has(a)?(compared.includes(a)?compared.indexOf(a):all[a].status==='fit'?2:3):all[a].status==='hold'?5:4;
  const pairShown=compared.some(i=>available.has(i));
  const sorted=all.map((x,i)=>i).sort((a,b)=>priority(a)-priority(b));
  const eligible=sorted.filter(i=>available.has(i));
  const optionTitle=i=>{
   const a=all[i],v=available.get(i);
   return [v?planLabel(v,set):a.plan,a.foundation&&a.foundation!=='Unspecified'&&!a.plan.includes(a.foundation)&&(!v||planLabel(v,set)===a.plan)?a.foundation:''].filter(Boolean).join(' · ');
  };
  const variant=i=>[all[i].reverse?'Reverse':'Per plan',all[i].garage,available.get(i)?.feature||(all[i].porch?'With porch':'No porch')].filter(Boolean).join(' · ');
  const fullName=i=>optionTitle(i)+' · '+variant(i);
  const clearRow=i=>{
   const a=all[i],v=available.get(i);
   const notes=[sizeTag(v,set),a.chosen?'Customer choice':'',a.mine?'My estimate':''].filter(Boolean);
   return `<div class="ap-row${a.tightEligible?' ap-tight':''}" data-row="${i}">
    <label class="ap-checkbox"><input type="checkbox" data-allow="${i}" aria-label="Include ${esc(fullName(i))}" ${picks.has(i)?'checked':''}></label>
    <button type="button" data-option="${i}" data-result="${a.tightEligible?'tight':'fit'}" class="ap-preview">
     <span><b>${compared.includes(i)?(compared[0]===i?'A · ':'B · '):''}${esc(optionTitle(i))}</b><small>${esc(variant(i))}</small><small>${sf(v.area,0)} footprint · ${sf(v.yard.area,0)} backyard</small>
     ${a.tightEligible?'<small class="ap-tight-tag">'+(approval.indices.includes(i)?'Tight fit · Approved':'Tight fit · Check clearance')+'</small>':''}
     ${notes.length?'<small class="ap-label">'+esc(notes.join(' · '))+'</small>':''}</span>${icon('next')}</button></div>`;
  };
  const blocked=sorted.filter(i=>!available.has(i));
  const unavailable=blocked.length?`<details class="ap-conflicts" ${eligible.length?'':'open'}><summary>${blocked.length} unavailable for approval</summary>${blocked.map(i=>{
   const a=all[i];
   return `<div><b>${esc(optionTitle(i))}</b> · ${a.status==='hold'?'Blocked':'Review'}<small>${esc(variant(i))}</small><small>${esc(a.reason||'Recheck this layout in Community fit.')}</small></div>`;
  }).join('')}</details>`:'';
  const status=n?n+' approved':'Private';
  const summary=fitSummary(eligible.length,eligible.length-set.cleared.length);
  if(!notice&&Number.isInteger(startIndex)&&all[startIndex]&&!available.has(startIndex)){
   const blocked=all[startIndex];
   notice=fullName(startIndex)+' needs review. '+(blocked.reason||'Check the lot in Community fit.');
  }
  const any=!!eligible.length,availability=data.statusFor(pos);
  const d=showModal('ap-dialog',[lot,multi?results[pos].code:'','Lot approvals'].filter(Boolean).join(' · '),`
   <div class="ap-summary">
    <div><b class="ap-state ${n?'ap-live':''}">${status}</b><span>${summary}</span></div>
    <div>${resumeBatch?'<button data-lq="resumeBatch">'+icon('prev')+'Back to batch</button>':''}${set.items.length?'<button data-lq="sideBySide">Compare houses</button>':''}
    ${n?'<button data-lq="pdf">'+icon('down')+'Preview PDF</button><button class="lq-primary" data-lq="salesPick">Sales view '+icon('next')+'</button>':''}</div>
   </div>
   <div data-lq="approvalStatus" class="ap-notice ${stale&&!notice||Number.isInteger(startIndex)&&!available.has(startIndex)?'ap-error':''}" role="status" ${notice||stale?'':'hidden'}>${esc(notice||(stale?stale+' previous approval'+(stale===1?' needs':'s need')+' review. Affected layouts are hidden.':''))}</div>
   <div class="ap-body ${any?'':'ap-empty'}">
    <section class="ap-panel">
     <h3>${any?'Approve homes for sales':'No layouts ready for approval'}</h3>
     <p>${any?(pairShown?'Compared layouts appear first. Check the ones you want to offer.':'Check the layouts to offer. Select an approved layout to enable Preview PDF.'):esc(noOptions(pos).note)}</p>
     <div class="ap-list">${eligible.map(clearRow).join('')}${unavailable}</div>
    </section>
    ${any?`<section class="ap-panel ap-inspect">
     <div data-lq="optionview"></div>
     <div class="ap-choice"><button data-lq="recommend">Use for estimate</button><button data-lq="keep">Record customer choice</button></div>
    </section>`:''}
   </div>
   <div class="ap-manage">
    <label class="ap-availability">Lot status <select data-lq="availability">${statusOptions(availability)}</select></label>
    ${n?'<button data-lq="draftIllustration" hidden>Draft illustration</button>':''}
    ${held?'<button data-lq="release">Release customer choice</button>':''}
    ${personal?'<button data-lq="forget">Clear estimate pick</button>':''}
    ${n||stale?'<button data-lq="withdraw">Withdraw all approvals</button>':''}</div>
   <div class="ap-foot">${any?`
    <label>“Worth a look” <span>· Optional sales note</span><select data-lq="highlight"></select></label>
    <div><small data-lq="draft" role="status"></small><button data-lq="resetApproval" hidden>Reset</button>
    <button data-lq="approve" class="lq-primary">Approve for sales</button></div>`:
    '<p>Review the placement before approval.</p><button data-lq="review">'+(rows[pos].lot.yardEdgesUncertain||rows[pos].parcelLabel==='mismatch'?'Open Lot fit':'Open Community fit')+icon('next')+'</button>'}</div>`);
  const $d=k=>d.querySelector('[data-lq="'+k+'"]');
  const statusMessage=(text,error=false)=>{
   const el=$d('approvalStatus');
   el.textContent=text;el.hidden=!text;el.classList.toggle('ap-error',error);
  };
  let selected=-1,highlight=approval.highlight;
  if($d('resumeBatch'))$d('resumeBatch').onclick=()=>$('close').click();
  $d('availability').onchange=e=>{
   const next=e.target.value;
   e.target.value=availability;
   if(changeStatus(pos,next,availability))choose(selected>=0?selected:undefined,'Lot marked '+statusLabels[next]+'.',compared);
  };
  const selectedIndices=()=>eligible.filter(i=>picks.has(i)).sort((a,b)=>a-b);
  const sync=()=>{
   const ids=selectedIndices();
   if(!picks.has(highlight))highlight=null;
   dirty=ids.length!==n||ids.some(i=>!approval.indices.includes(i))||highlight!==approval.highlight;
   for(const k of ['salesPick','sideBySide','forget','release','availability'])if($d(k))$d(k).disabled=dirty;
   if($d('pdf'))$d('pdf').disabled=dirty||!approval.indices.includes(selected);
   if(!any)return;
   $d('highlight').innerHTML=option('','No label',highlight===null?'':highlight)+ids.map(i=>option(i,fullName(i),highlight)).join('');
   $d('highlight').disabled=!ids.length;
   $d('resetApproval').hidden=!dirty;
   $d('approve').disabled=!ids.length||(!dirty&&!stale);
   $d('approve').textContent=(!dirty&&n&&!stale)?'Approved · '+n:'Approve for sales'+(ids.length?' · '+ids.length:'');
   $d('draft').textContent=dirty?(ids.length?'Unapproved changes':'Use Withdraw all approvals to hide every option.'):(n?'Showing '+n+' approved':'Private until approved');
   d.querySelectorAll('[data-row]').forEach(el=>{
    const i=Number(el.dataset.row);
    el.classList.toggle('ap-checked',picks.has(i));
    el.querySelector('input').checked=picks.has(i);
   });
   if($d('drawingDetails'))$d('drawingDetails').disabled=dirty;
   if($d('draftIllustration'))$d('draftIllustration').disabled=dirty;
   const item=all[selected];
   if(!item)return;
   $d('keep').disabled=dirty||availability!=='available'||!approval.indices.includes(selected)||item.chosen;
   $d('keep').textContent=item.chosen?'Customer choice':availability!=='available'?'Lot '+availability:!approval.indices.includes(selected)?'Approve before choosing':held?'Replace customer choice':'Record customer choice';
   $d('recommend').disabled=dirty||item.mine||item.status!=='fit';
   $d('recommend').textContent=item.mine?'My estimate':'Use for estimate';
  };
  function inspect(i){
   const item=available.get(i);
   if(!item)return;
   selected=i;const a=all[i],drawing=detailsFor(project,a);
   d.querySelectorAll('[data-option]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.option===i)));
   $d('optionview').innerHTML=`<div class="lq-map">${lotMap(withNeighbors(a.q,a.candidate,rows))}</div>
    <div class="ap-description">${drawing.sections.length?'<button data-lq="drawingDetails" class="hd-edit'+(drawing.ready?'':' hd-needed')+'">'+(drawing.ready?'Drawing details':'Check drawing')+'</button>':''}<b>${esc(fullName(i))}</b>
    ${a.tightEligible?'<div class="ap-buffer"><strong>Tight fit · '+(approval.indices.includes(i)?'Approved':'Within setbacks')+'</strong><span>'+esc(a.tightNote)+'</span></div>':''}
    <small>${item.rear!=null?ft(item.rear)+' to rear line · ':''}${sf(item.q.driveSF,0)} drive · ${sf(item.q.walkSF,0)} walk</small></div>`;
   if($d('drawingDetails'))$d('drawingDetails').onclick=()=>reviewParts(false);
   const draft=$d('draftIllustration');
   if(draft){
    draft.hidden=!drawing.ready||!approval.indices.includes(i);
    draft.onclick=()=>{
     if(dirty||!live()||!data.approvals(pos).indices.includes(i)||selected!==i)return;
     const detail=detailsFor(project,a);
     if(!detail.ready)return;
     const {boundary,drive,walks,sidewalks,curbs}=a.q;
     const art=homeArt({outline:boundary,drivePath:drive,parts:detail.shapes,walks,sidewalks,curbs,porch:a.porch});
     const panel=showModal('sq-dialog draft-home','Draft illustration · Builder review',`
      <section class="draft-sheet">
       <div class="sq-caption"><h2>${esc(a.plan)}</h2><span>${esc(lot)}</span></div>
       <div class="sq-scene" role="img" aria-label="Draft home illustration">${art}</div>
       <p>The exterior and landscaping are illustrative. Customers receive only the overhead lot plan.</p>
      </section>
      <div class="hd-footer"><button data-lq="returnToApproval">Back to lot approvals</button></div>`);
     panel.querySelector('[data-lq="returnToApproval"]').onclick=()=>{if(live())choose(i,'',compared);};
    };
   }
   $d('optionview').scrollTop=0;
   sync();
  }
  function redraw(i,message,recalc=false){
   dirty=false;host.modified();saveStatus();
   if(recalc){focus='all';refresh();}else render();
   choose(i,message,recalc?[]:compared);
  }
  const conflict=()=>statusMessage('The lot or layout has changed. Reopen Lot quantities to check it again.',true);
  function commit(i){
   if(dirty||i!==null&&(!approval.indices.includes(i)||!available.has(i)||all[i].chosen))return;
   if(held&&!confirm((i===null?'Release':'Replace')+' the customer choice for '+lot+'?'))return;
   if(!data.setOffer(pos,i))return conflict();
   redraw(selected,i===null?'Customer choice released.':'Customer choice saved. Your approved list is unchanged.',true);
  }
  function recommend(i){
   if(dirty||i!==null&&(!available.has(i)||all[i].mine))return;
   if(!data.setRecommendation(pos,i))return conflict();
   redraw(selected,i===null?'Private estimate pick cleared.':'Estimate pick saved privately. Customer choices still take priority.',true);
  }
  if($d('forget'))$d('forget').onclick=()=>recommend(null);
  if($d('release'))$d('release').onclick=()=>commit(null);
  if($d('sideBySide'))$d('sideBySide').onclick=()=>{if(!dirty)compareHouses(selected<0?undefined:selected);};
  if($d('salesPick'))$d('salesPick').onclick=()=>{
   if(!dirty)sales().browse(pos,selected);
  };
  function reviewParts(preview){
   const i=selected,a=all[i],ri=pos;
   if(dirty||!live()||!available.has(i)||preview&&!approval.indices.includes(i))return;
   const back=()=>choose(i,'',compared);
   const open=()=>sales().proof(ri,i,back);
   if(preview&&detailsFor(project,a).ready)return open();
   editDrawing({project,a,host,showModal,back,preview,valid:()=>live()&&!dirty&&pos===ri,
    done(){
     saveStatus();
     if($('guide')){$('guide').outerHTML=guideCard();$('guide').onclick=()=>compareHouses();}
     if(preview)open();
     else choose(i,'Drawing details saved for this plan. Your approvals are unchanged.',compared);
    }});
  }
  if($d('pdf'))$d('pdf').onclick=()=>reviewParts(true);
  if($d('withdraw'))$d('withdraw').onclick=()=>{
   if(!confirm('Hide all layouts for '+lot+' and discard draft changes? Existing customer choices and estimate picks will be kept.'))return;
   if(!data.setApproval(pos,[],null))return conflict();
   redraw(selected,'All layouts are private. Saved choices are unchanged.',true);
  };
  if(!any){
   $d('review').onclick=()=>{d.close();host.navigate(rows[pos].lot.yardEdgesUncertain||rows[pos].parcelLabel==='mismatch'?'lot':'community');};
   return;
  }
  $d('recommend').onclick=()=>recommend(selected);
  $d('keep').onclick=()=>commit(selected);
  $d('resetApproval').onclick=()=>{dirty=false;choose(selected,'',compared);};
  $d('highlight').onchange=e=>{highlight=e.target.value===''?null:+e.target.value;sync();};
  $d('approve').onclick=()=>{
   const ids=selectedIndices();
   if(!ids.length||!live())return;
   const tight=ids.filter(i=>all[i].tightEligible&&!approval.indices.includes(i));
   const commitList=()=>{
    if(!live()||!d.open||!data.setApproval(pos,ids,highlight,tight))return conflict();
    const pending=ids.some(i=>!detailsFor(project,all[i]).ready);
    redraw(selected,ids.length+' layout'+(ids.length===1?'':'s')+' approved for '+lot+'. '+(availability!=='available'?'This lot is '+availability+'. Sales PDFs are paused.':pending?'Check the highlighted drawing details before preparing a customer PDF.':'Sales can prepare one PDF per approved layout.'),true);
   };
   if(!tight.length)return commitList();
   // The checkboxes are only a draft. Confirm the precise placements and
   // their measured buffers in a second, accessible, dismissible step.
   const prompt=document.createElement('dialog');
   prompt.className='ap-confirm';prompt.setAttribute('aria-labelledby','apTightTitle');
   prompt.innerHTML=`<header><small>${esc(lot)} · Builder approval</small><h2 id="apTightTitle">Review ${tight.length===1?'tight fit':tight.length+' tight fits'}</h2></header>
    <div class="ap-confirm-list">
    <p>${tight.length===1?'This layout meets':'These layouts meet'} the setbacks entered for this lot. Review the extra clearance before approving.</p>
    ${tight.map(i=>`<section><h3>${esc(optionTitle(i))}</h3><small>${esc(variant(i))}</small>
      <p>${esc(all[i].tightNote)}</p></section>`).join('')}
    <p>Sales will see ${ids.length===1?'this layout':'all '+ids.length+' checked layouts'} on ${esc(lot)}. The lot’s setback rules stay unchanged.</p></div>
    <footer><button type="button" data-lq="cancelTight" autofocus>Go back</button>
    <button type="button" data-lq="confirmTight" class="lq-primary">Approve for sales · ${ids.length}</button></footer>`;
   root.querySelector('.lq-desk').append(prompt);
   prompt.onclose=()=>prompt.remove();
   prompt.querySelector('[data-lq=cancelTight]').onclick=()=>prompt.close();
   prompt.querySelector('[data-lq=confirmTight]').onclick=()=>{
    if(!prompt.open)return;
    prompt.close();commitList();
   };
   prompt.showModal();
  };
  d.querySelectorAll('[data-option]').forEach(b=>b.onclick=()=>inspect(+b.dataset.option));
  d.querySelectorAll('[data-allow]').forEach(b=>b.onchange=()=>{
   const i=+b.dataset.allow;
   if(!available.has(i))return;
   if(b.checked)picks.add(i);else picks.delete(i);
   statusMessage('');inspect(i);
  });
  const first=available.has(startIndex)?startIndex:approval.indices[0]??set.chosen?.index??set.mine?.index??eligible[0];
  inspect(first);
  const active=d.querySelector('[data-row="'+first+'"]'),list=d.querySelector('.ap-list');
  if(active&&list)list.scrollTop=Math.max(0,active.offsetTop+active.offsetHeight>list.clientHeight?active.offsetTop-4:0);
 }

 // Only the active production lot needs a draft. Defer calculation until after
 // navigation so a quick series of taps does not run the solver for every lot.
 let irrigationTimer;
 function productionHouses(){
  return irrigationHouses({project,rows,data,base:results,dialog:$('modal'),active:live,
   inputs:(i,q)=>lotInputs(project,[rows[i]],[q]).load(0),
   changed:()=>{host.modified();saveStatus();}});
 }
 function irrigationMetric(){
  clearTimeout(irrigationTimer);
  const b=$('irrigation'),i=pos;
  if(!b||!live())return;
  const hint=b.querySelector('small'),count=b.querySelector('.lq-num');
  const check=()=>{hint.textContent='Production · Check layout';count.innerHTML=icon('next');};
  irrigationTimer=setTimeout(()=>{
   if(!live()||!b.isConnected||i!==pos||$('modal')?.open)return;
   try{
    const q=productionHouses().resolve(i);
    if(q.status==='hold')return check();
    const values=lotInputs(project,[rows[i]],[q]).load(0);
    const p=planIrrigation(q,values);
    if(p.error)return check();
    const length=p.pipes.reduce((n,r)=>n+r.length,0);
    const price=costOrder([p],normalizeBook(project.irrigationPrices)).lots[0];
    hint.textContent=(p.scope!=='full'?p.scopeLabel+' · ':'')+(p.coverage<p.reachTarget?'Below '+p.reachTarget+'% reach · ':'')+(q.irrigationOverride?q.plan+' · ':'')+p.zones.length+(p.zones.length===1?' zone':' zones')+' · '+fmt(length)+' ft pipe'+(price.error?' · Check rates':' · '+price.total.toLocaleString('en-US',{style:'currency',currency:'USD'})+' materials alone · Library');
    count.innerHTML=p.heads.length+'<small>heads</small>';
   }catch{check();}
  },100);
 }
 function irrigation(){
  if(!live()||dirty)return;
  const houses=productionHouses(),production=houses.results;
  const {load,save}=lotInputs(project,rows,production,()=>{host.modified();saveStatus();});
  const download=(name,blob)=>host.download(name,blob);
  openIrrigation({project,results:production,houses,pos,showModal,valid:live,load,download,
   saveCosts:()=>{if(!live())return false;host.modified();saveStatus();return true;},
   save:(i,s)=>live()&&save(i,s),setDirty:v=>{dirty=!!v;},
   savePrices:book=>{
    if(!live())return false;
    project.irrigationPrices=book;
    host.modified();saveStatus();return true;
   },
   exportAll:(button,current,values,pack)=>communityFile({button,project,results:production,current,values,pack,load,valid:live,line,download})});
 }
 function detail(){
  const q=results[pos],ok=q.status!=='hold',row=rows[pos];
  const corner=row.lot.roles?.includes('street');
  if(!host.entry||resumeBatch)host.selectParcel?.(row);
  const select=rows.map((r,i)=>option(i,r.lot.name+(multi?' · '+r.code:''),pos)).join('');
  $('main').innerHTML=`<div class="lq-strap ac-surface">
   <div class="lq-picker"><button data-lq="prev" aria-label="Previous lot" ${pos===0?'disabled':''}>${icon('prev')}</button>
   <select aria-label="Select lot" data-lq="select">${select}</select><button data-lq="next" aria-label="Next lot" ${pos===rows.length-1?'disabled':''}>${icon('next')}</button></div>
   <div class="lq-ident"><div><h2>${chosen(q)}</h2>${badge(q,'Check estimate')}</div><p>${esc([hand(q),q.garage?'Garage '+q.garage.toLowerCase():'',q.porch?'Covered porch':'',q.source].filter(Boolean).join(' · '))}</p></div>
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
    ${ok?'<div data-lq="metrics"></div>':''}
    ${host.entry||host.approvalLot?'':`<button type="button" data-lq="irrigation" class="lq-metric lq-irrigation" aria-haspopup="dialog" style="--wash:#e2f4fa;--stroke:#177588"><i>${icon('water')}</i><span><b>Irrigation</b><small>Production · Plan &amp; materials</small></span><span class="lq-num">${icon('next')}</span></button>`}
    ${ok?`
    <div class="lq-combined"><b>Drive + lead walk</b><strong>${sf(q.flatSF,0)}</strong></div>
    <div data-lq="basis" class="lq-basis"></div>`:`<div class="lq-stop"><h3>${esc(q.reason)}</h3><p>This lot is excluded from the totals. ${row.parcelLabel==='mismatch'?'Compare the printed number with the selected outline.':'Review the placement or adjust the lot assumptions to calculate quantities.'}</p>${record('Property area',sf(q.lotSF))}<button data-lq="review">${row.parcelLabel==='mismatch'?'Open Lot fit':'Open Community fit'} ${icon('next')}</button></div>`}
    </section>
   </div>
   ${ok&&q.reason?'<div class="lq-note"><b>Review</b> '+esc(q.reason)+'</div>':''}
   <div class="lq-context"><b>${pos+1} of ${rows.length} lots</b> · ${esc(data.source)} · ${esc(q.source)}${data.hasPorch&&q.plan?(q.porch?' · With optional porch':' · Without optional porch'):''}${edits.has(row.key)?' · Lot adjustments':''}</div>
   ${ok?'<p class="lq-small">'+esc(q.driveEnd==='Back of curb'?'Drive to back of curb, less mapped public sidewalk.':'Drive to property line only. Confirm curb and public walk.')+' Lead walk and sod are estimates. Tap a quantity for details. '+(corner?'Check sight and drainage easements on the civil plans.':'Confirm easements and field conditions before construction.')+'</p>':''}`;
  if($('irrigation')){$('irrigation').onclick=irrigation;irrigationMetric();}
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
  const summaries=results.map((_,i)=>({...pickSummary(i),...data.approvals(i)}));
  const n=results.filter(q=>q.status!=='hold').length,nr=results.filter(q=>q.status==='review').length;
  $('main').innerHTML=`<div class="lq-list ac-surface"><div class="lq-lhead"><h2>All lots</h2><span>${n} estimated · ${nr} to review · ${results.length-n} on hold</span></div>
   <p>${esc(data.source)} · ${esc(stratNames[strategy])} · Review lots are included. On-hold lots are excluded. Sales view includes only approved layouts.</p>
   <div class="lq-filter"><input type="search" data-lq="find" placeholder="Lot or house" aria-label="Find a lot or house" value="${esc(search)}"><select data-lq="filter" aria-label="Quantity status">${Object.entries({all:'All statuses',fit:'Fits',review:'Review',hold:'On hold',approved:'Approved for sales',private:'Private',stale:'Approvals to review',clear:'Has a cleared layout',tight:'Tight fits to review',unready:'No layout cleared yet'}).map(([k,v])=>option(k,v,filter)).join('')}</select><span data-lq="count"></span></div>
   <div data-lq="summary"></div><div class="lq-scroll"><table><thead><tr><th>Lot</th><th>Proposed house</th><th>Estimate</th><th>Approvals</th><th>Drive SF</th><th>Walk SF</th><th>Sod SF</th></tr></thead><tbody data-lq="body"></tbody></table></div></div>`;
  function table(){
   const query=search.trim().toLowerCase(),shown=results.flatMap((q,i)=>(filter==='all'||q.status===filter||filter==='approved'&&summaries[i].indices.length||filter==='private'&&!summaries[i].indices.length||filter==='stale'&&summaries[i].stale||filter==='tight'&&summaries[i].tight>0||filter==='clear'&&summaries[i].n>0||filter==='unready'&&summaries[i].n===0)&&(!query||(/^\d+$/.test(query)?q.name.replace(/^lot\s*#?\s*/i,'')===query:[q.name,q.code,q.plan].join(' ').toLowerCase().includes(query)))?[i]:[]);
   const picked=shown.map(i=>results[i]),eligible=picked.filter(q=>q.status!=='hold').length;
   $('count').textContent=shown.length+' shown · '+eligible+' measured';
   $('summary').innerHTML=order.map(k=>'<div class="lq-'+k+'"><span>'+labels[k]+'</span><b>'+(eligible?sf(totals(picked,k+'SF'),0):'—')+'</b></div>').join('');
   $('body').innerHTML=shown.map(i=>{
    const q=results[i];
    return `<tr data-pos="${i}"${i===pos?' class="lq-current"':''}><td><button data-go="${i}">${esc(q.name)}${icon('next')}</button>${multi?'<small>'+esc(q.code)+'</small>':''}</td><td><strong>${chosen(q)}</strong><small>${esc([hand(q),q.porch?'Porch':'',q.source].filter(Boolean).join(' · '))}</small></td><td>${badge(q)}</td><td><button class="lq-count" data-pick="${i}" aria-label="Lot approvals for ${esc(q.name)}">${summaries[i].indices.length?summaries[i].indices.length+' approved':'Private'}</button><small>${fitCount(summaries[i])}</small></td>${order.map(k=>'<td>'+fmt(q[k+'SF'])+'</td>').join('')}</tr>`;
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
  const d=$('modal');d.cleanup?.();d.cleanup=null;d.className=kind;
  d.innerHTML='<div class="lq-modalhead"><h2 id="lqDialogTitle">'+esc(title)+'</h2><button data-lq="close" aria-label="Close">'+icon('close')+'</button></div>'+content;
  if(d.matches('.ba-dialog,.sq-community,.ap-dialog,.ir-dialog')){
   const sync=document.createElement('small');
   sync.dataset.lq='sync';sync.setAttribute('role','status');
   $('close').before(sync);modalStatus();
  }
  function close(){
   if(dirty&&!confirm(d.classList.contains('ap-dialog')?'Discard unapproved changes? Your saved list will stay the same.':'Discard these unsaved settings?'))return;
   dirty=false;
   if(resumeBatch&&live()){
    const resume=resumeBatch;resumeBatch=null;resume();return;
   }
   d.close();
  }
  $('close').onclick=close;d.oncancel=e=>{e.preventDefault();close();};d.onclose=()=>{if(!d.open){
   d.cleanup?.();d.cleanup=null;cleanLarge?.();cleanLarge=null;dirty=false;resumeBatch=null;d.replaceChildren();
   if(host.entry&&live())host.navigate(host.entry==='irrigation'?'quantity':'home');
   else if(live())irrigationMetric();
  }};
  if(!d.open)d.showModal();else{d.scrollTop=0;$('close').focus({preventScroll:true});}return d;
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
   <p>${single?'Changes here apply only to '+esc(q.name)+'.':'Apply these defaults across all lots. Customer choices come first, followed by your estimate picks and saved placements.'}</p>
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
   $('sales').onclick=()=>sales().browse(pos);$('batch').onclick=batch;
   $('settings').onclick=()=>edit(false);$('csv').onclick=()=>download(host,results);
   $('all').onclick=()=>{listing=!listing;render();};
   saveStatus();refresh();root.firstElementChild.classList.add('lq-ready');
   const selectedLot=project.sheets[rows[pos].sheetIndex]?.lots?.[rows[pos].lotIndex];
   if(host.entry==='irrigation')irrigation();
   else if(host.entry==='sales')sales().browse();
   else if(host.entry==='batch')batch();
   else if(host.approvalLot&&host.approvalLot===selectedLot)choose(host.approvalIndex,host.approvalIndex===null&&rows[pos].saved?'The map shows a saved custom fit. Check these automatic placements separately before approving.':'');
   else if(host.compareLot&&host.compareLot===selectedLot)compareHouses();
  }catch(e){
   if(live()&&e.name!=='AbortError')showEmpty('Could not prepare lot quantities. '+(e.message||'Try again.'),'retry','Retry');
  }
 }
 start();
 return {saveStatus,canLeave:()=>!dirty||confirm('Discard unsaved lot settings?'),destroy(){clearTimeout(irrigationTimer);clearPaper();cleanLarge?.();controller.abort();const dialog=$('modal');if(dialog){dialog.cleanup?.();dialog.cleanup=null;dialog.close();}root.replaceChildren();}};
}
