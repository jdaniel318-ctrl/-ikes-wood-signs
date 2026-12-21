import {contours} from './takeoff-setbacks.mjs?v=lotgauge13';
import {simplifyRing} from './takeoff-plan-reader.mjs?v=planview11';

// Keep every component in source-sheet coordinates. The estimate and the
// buyer's drawing use a street-facing frame which cannot be overlaid here.
const polygon=points=>points.map(([x,y])=>x.toFixed(4)+','+y.toFixed(4)).join(' ');
function foundation(c,id,label){
 const model=c?.model,fit=c?.t?.fit,rings=fit?.rings;
 if(!fit?.inLot||!fit.fits||!model?.parts?.length||model.parts.length!==rings?.length)return null;
 const dimension=(offset,length)=>+Math.max(...model.parts.map(p=>p[offset]+p[length])).toFixed(4);
 const parts=model.parts.map(({kind},i)=>({kind,points:polygon(rings[i])}));
 const body=rings[model.parts.findIndex(p=>p.kind==='body')];
 const center=body.reduce(([sx,sy],[x,y])=>[sx+x/body.length,sy+y/body.length],[0,0]);
 return {id,label,width:dimension('x','w'),depth:dimension('y','d'),parts,home:{center}};
}

// One preview per lot. Honor recorded and approved offers before drawing a
// private scenario. A preview never writes a placement or changes the estimate.
function planRow(data,winner,i,names,focus=null,outline=null,porch=false){
 const offers=data.offers(i),approval=data.approvals(i);
 const all=focus?offers.filter(a=>a.key===focus).sort((a,b)=>Number(b.porch===porch)-Number(a.porch===porch)):offers;
 const match=a=>a.key===winner.entryKey&&a.reverse===winner.reverse&&a.porch===winner.hasPorch;
 const approved=approval.indices.map(index=>offers[index]).filter(a=>a?.status==='fit'&&(!focus||a.key===focus));
 const pick=approved.find(a=>a.chosen)||approved.find(a=>a===offers[approval.highlight])||
  approved.find(a=>a.mine)||approved.find(match)||approved[0];
 let status,reason='',house=null,item=pick;
 const permitted=a=>a?.status==='fit'||a?.tightEligible;
 if(pick)status=pick.chosen?'chosen':'approved';
 else{
  const current=all.find(match);
  // Saved poses belong to the builder. Never ascribe an automatic
  // approval to a manually adjusted pose of the same model.
  if(winner.saved&&winner.usable&&winner.parcelLabel!=='mismatch'&&(!focus||focus===winner.entryKey)){
   house=foundation(winner,winner.entryKey,names.get(winner.entryKey));
   status=winner.state==='fits'?'estimate':'review';
   reason=winner.reason||'Review the saved placement in Custom lot fits.';
  }else{
   item=permitted(current)?current:all.find(a=>a.status==='fit')||all.find(a=>a.tightEligible)||
    (current?.candidate?.t?.fit?.fits&&current.status==='review'?current:null)||
    all.find(a=>a.status==='review'&&a.candidate?.t?.fit?.fits);
   if(item?.status==='fit')status=item.mine?'estimate':'preview';
   else if(item?.tightEligible){status='tight';reason=item.tightNote;}
   else{
    status='review';
    reason=item?.reason||winner.reason||'Check the placement in Community fit.';
   }
  }
 }
 if(item&&winner.parcelLabel!=='mismatch')house=foundation(item.candidate,item.key,names.get(item.key)||item.plan);
 if(!house){
  const hard=all.length&&all.every(a=>['no','blocked','excluded'].includes(a.candidate?.state));
  status=hard?'empty':'review';
  reason=(focus&&all.find(a=>a.reason)?.reason)||winner.reason||all.find(a=>a.reason)?.reason||'Check the lot and the offered plans.';
 }
 if(!focus&&!pick&&(approval.stale||data.held(i))){
  reason=(approval.stale?'Previous approval needs review.':'Customer choice needs review.')+(reason?' '+reason:'');
  status='review';
 }
 let rings=outline||[];
 if(!outline)try{rings=contours(winner.lot,winner.scale).map(p=>polygon(simplifyRing(p)));}catch{ /* Keep the parcel available for review. */ }
 return {house,status,rings,priority:['tight','review','empty'].includes(status)?[reason]:[],complete:true,
  preliminary:!!winner.lot.yardEdgesUncertain,option:item?offers.indexOf(item):focus&&all.length?offers.indexOf(all[0]):null};
}

// One live, in-memory solve per version of the open project. Both consumers
// use the same worker output. No stored approvals are inferred from the map.
export function offeredPlans(host){
 let job=null,serial=0;
 const active=j=>job===j&&!j.abort.signal.aborted&&host.active(j.p);
 function stop(){
  const old=job;job=null;old?.abort.abort();
 }
 function start(){
  const p=host.project(),version=host.version();
  if(job&&job.p===p&&job.version===version)return job;
  stop();
  const j=job={p,version,serial:++serial,abort:new AbortController(),maps:new Map(),listeners:new Set(),progress:'Checking offered plans…'};
  const progress=(done,total)=>{
   if(!active(j)||!total)return;
   j.last=[done,total];for(const fn of j.listeners)fn(done,total);
   if(done<total&&performance.now()-(j.stamp||0)<175)return;
   j.stamp=performance.now();j.progress=done===total?'Preparing placements…':done+' of '+total+' checked';
   host.redraw();
  };
  j.promise=import('./takeoff-custom-fits.mjs?v=r71a').then(({loadOfferedProject})=>{
   if(!active(j))throw new DOMException('Closed','AbortError');
   return loadOfferedProject({...host.inputs,project:p,active:()=>active(j)},{signal:j.abort.signal,progress});
  });
  j.promise.catch(()=>{j.failed=true;});
  return j;
 }
 async function load({signal,progress}){
  if(job?.failed)stop();
  const j=start();
  if(progress){
   j.listeners.add(progress);
   if(j.last)progress(...j.last);
  }
  try{
   const data=await j.promise;
   if(signal.aborted||!active(j))throw new DOMException('Closed','AbortError');
   return data;
  }finally{j.listeners.delete(progress);}
 }
 async function prepare(j,s,state){
  const data=await j.promise;
  const valid=()=>active(j)&&host.version()===j.version;
  if(!valid())return;
  const sheet=j.p.sheets.indexOf(s),prefs=j.p.lotQuantities;
  const strategy=prefs?.strategy||(data.hasMix?'mix':'clearance');
  const winners=data.picks({porch:prefs?.porch===true,strategy});
  const models=data.roster,names=new Map(models.map(({id,name})=>[id,name]));
  const rows=new Array(s.lots.length),positions=[];
  let last=performance.now();
  for(const [i,w] of winners.entries()){
   if(w.sheetIndex!==sheet)continue;
   rows[w.lotIndex]=planRow(data,w,i,names);positions.push([w,i]);
   if(performance.now()-last>18){
    await new Promise(r=>setTimeout(r,0));
    if(!valid())return;
    last=performance.now();
   }
  }
  if(!valid())return;
  // Selecting one offered home is a read-only filter. Use the same tested
  // poses and parcel outlines as the mix, never start a new worker run.
  const views=new Map();
  function focus(id){
   if(!views.has(id)){
    const selected=new Array(rows.length);
    for(const [w,i] of positions)selected[w.lotIndex]=planRow(data,w,i,names,id,rows[w.lotIndex].rings,prefs?.porch===true);
    views.set(id,selected);
   }
   return views.get(id);
  }
  Object.assign(state,{models,rows,focus,phase:'done'});
  host.redraw();
 }
 function overview(s){
  const p=host.project();
  if(!s?.scale||!s.lots?.length||!p.communityOfferedPlans?.length||!host.active(p))return null;
  if(host.loading())return {models:[],rows:[],phase:'checking',signature:'opening'};
  const j=start();
  if(!j.maps.has(s)){
   const state={models:[],rows:[],phase:'checking',signature:'offers-'+j.serial};
   j.maps.set(s,state);
   prepare(j,s,state).catch(e=>{
    if(!active(j))return;
    state.phase='error';host.redraw();
    if(e.name!=='AbortError')console.warn('Could not prepare offered homes.',e);
   });
  }
  return {...j.maps.get(s),progress:j.progress};
 }
 return {overview,load,stop};
}
