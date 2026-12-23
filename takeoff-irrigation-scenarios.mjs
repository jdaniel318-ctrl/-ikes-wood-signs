// Run a second physical takeoff without touching saved lot inputs, prices or
// contractor quotes. Pass only geometry and flow settings to the worker.
import {withYard,routeKey,below,yardError} from './takeoff-irrigation-policy.mjs?v=r80a';
import {planIrrigation,defaults,candidatePlans} from './takeoff-irrigation-model.mjs?v=r80a';
import {summarizePlan,installed,ratesFor} from './takeoff-irrigation-install.mjs?v=r80a';
import {bidOrder} from './takeoff-irrigation-bids.mjs?v=r80a';
import {installerScope} from './takeoff-irrigation-installer.mjs?v=r80a';

export function planRunner(results,variants=false){
 let worker,timeout,pending,closed=false;
 function stop(){
  clearTimeout(timeout);worker?.terminate();worker=null;
 }
 function accept(i,p){
  if(closed||pending?.i!==i)return;
  clearTimeout(timeout);
  const {resolve}=pending;pending=null;
  resolve(p);
 }
 function local(){
  stop();if(!pending||closed)return;
  const {i,input}=pending;
  timeout=setTimeout(()=>{
   if(closed)return;
   try{accept(i,variants?candidatePlans(results[i],input).map(({plan,recipe})=>({...summarizePlan(plan),recipe})):summarizePlan(planIrrigation(results[i],input)));}
   catch{accept(i,{error:'Unable to calculate. Check lot geometry.'});}
  },5);
 }
 try{
  worker=new Worker(new URL('./takeoff-irrigation-worker.mjs?v=r80a',import.meta.url),{type:'module'});
  worker.onmessage=e=>accept(e.data.i,e.data.plan);
  worker.onerror=e=>{e.preventDefault();local();};
 }catch{worker=null;}
 return {
  run(i,input){
   return new Promise((resolve,reject)=>{
    if(closed||pending)return reject(Error('Calculation cancelled.'));
    pending={i,input,resolve,reject};
    if(!worker)return local();
    const q={};
    for(const k of ['name','code','houseSF','lotSF','plan','porch','reverse','reason','boundary','parts','garage','drive','walks','sidewalks','inlets','sodSF','status','settings','siteIssues'])q[k]=results[i][k];
    try{
     timeout=setTimeout(local,15000);
     worker.postMessage({i,q,input,variants});
    }catch{local();}
   });
  },
  stop(){closed=true;stop();pending?.reject(Error('Calculation cancelled.'));pending=null;}
 };
}
export function yardStats(plans,order,results,project,policy){
 const s=installerScope({community:project.name,results,plans}),n=s.lots.length;
 const total=key=>s.lots.reduce((acc,r)=>acc+plans[r.i][key],0);
 const area=total('area'),dry=total('unreached');
 const mix=new Map();
 for(const r of s.lots)mix.set(r.zones,1+(mix.get(r.zones)||0));
 const zones=s.zones;
 const low=s.lots.filter(r=>below(plans[r.i]));
 const over=s.lots.filter(r=>r.zones>policy.target);
 return {s,n,area,dry,zones,low,over,avg:n?zones/n:0,remaining:zones-n*policy.target,
  reach:area?Math.floor((area-dry)/area*1000)/10:0,
  mix:[...mix].sort((a,b)=>a[0]-b[0]).map(([k,v])=>v+' × '+k+' zones').join(' · '),
  valid:n>0&&order.priced===n&&!order.error,policy,order,plans};
}
export async function trial({current,settings,keep=true,inputs,results,book,project,runner,progress=()=>{}}){
 const policy={version:1,scope:settings.scope,reachTarget:settings.reachTarget,target:settings.target,
  rearFeet:settings.rearFeet,balance:!!settings.balance,shifts:{}};
 const problem=yardError(policy);if(problem)throw Error(problem);
 const plans=[],work=results.map((q,i)=>withYard(q,inputs[i],policy,keep));
 for(const [i,q] of results.entries()){
  progress('Calculating '+(q.name||'lot '+(i+1)),i,results.length);
  const v=work[i],old=current.plans[i];
  const unchanged=old&&!old.error&&old.scope===v.scope&&old.rearFeet===v.rearFeet&&
   old.target===v.target&&old.reachTarget===v.reachTarget&&!inputs[i].layoutTarget&&!inputs[i].recipe;
  const p=unchanged?old:q.status==='hold'?{error:'Check house placement.'}:await runner.run(i,v);
  plans.push({...p,basis:v.gpm?'Saved':'Example'});
 }
 // Try smaller lots first. Keep every head and the exact sampled reach.
 // Never add circuits simply to hit the average on compact/front-only jobs.
 let extra=plans.reduce((sum,p)=>sum+(p.error?0:p.zones-policy.target),0);
 const start=extra;
 if(policy.balance&&extra>0){
  const queue=plans.map((p,i)=>({i,p,flow:work[i].gpm??defaults.gpm})).filter(({i,p})=>
   !p.error&&!work[i].customTarget&&p.minZones>=1&&p.minZones<p.zones&&p.zones<=policy.target);
  queue.sort((a,b)=>a.p.peak/a.flow-b.p.peak/b.flow||a.p.heads-b.p.heads||a.i-b.i);
  for(const {i,p,flow} of queue){
   if(extra<=0)break;
   progress('Balancing '+results[i].name,start-extra,start);
   const target=Math.max(p.minZones,p.zones-extra);
   const candidate=await runner.run(i,{...work[i],layoutTarget:policy.target,target});
   if(!candidate.error&&candidate.zones===target&&candidate.peak<=flow+1e-6&&
      candidate.heads===p.heads&&candidate.unreached===p.unreached&&candidate.coverage===p.coverage){
    policy.shifts[routeKey(results[i],work[i])]=target;
    plans[i]={...candidate,basis:p.basis};extra-=p.zones-target;
   }
  }
 }
 const order=installed(bidOrder(plans,book,project.irrigationBids),plans,ratesFor(project));
 const out=yardStats(plans,order,results,project,policy);
 const before=new Map(current.s.lots.map(r=>[r.i,r.revision]));
 out.changed=out.s.lots.filter(r=>before.has(r.i)&&before.get(r.i)!==r.revision);
 out.lost=current.s.lots.filter(r=>!out.s.lots.some(x=>x.i===r.i));
 out.added=out.s.lots.filter(r=>!before.has(r.i));
 out.sameLots=!out.lost.length&&!out.added.length&&current.valid&&out.valid;
 out.delta=out.sameLots?(Math.round(out.order.installed*100)-Math.round(current.order.installed*100))/100:null;
 out.adjusted=Object.keys(policy.shifts).length;
 out.keep=keep;
 return out;
}
