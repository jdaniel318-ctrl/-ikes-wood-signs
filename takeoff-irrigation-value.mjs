// Production only. Each option has already passed the physical model.
// DP uses estimated lot shares. Only a fully repriced, cap-checked order
// can become a preview. Pooled packs and supplier tiers are not additive.
import {fastPricer} from './takeoff-irrigation-optprice.mjs?v=r84';
import {installed,ratesFor} from './takeoff-irrigation-install.mjs?v=r84';
import {bidOrder} from './takeoff-irrigation-bids.mjs?v=r84';
import {increment,premium,checkBudget} from './takeoff-irrigation-hybrid.mjs?v=r84';
import {zoneLimit} from './takeoff-irrigation-reserve.mjs?v=r84';
const cents=n=>Math.round(n*100);
const round=n=>Math.round(n*1e6)/1e6;
export const floorOK=(r)=>r.study?.prefs?.floor==null||cents(r.savings)>=cents(r.study.prefs.floor);
export const valuePrice=r=>increment(r)>0?Math.max(0,premium(r))/increment(r):null;
export function limitsOK(rows,s){
 if(s.kind==='hybrid'||s.kind==='minimum')return checkBudget(rows,s.budget,s.kind==='hybrid');
 if(!s.prefs||!['value','zones'].includes(s.kind))return false;
 let total=0,changes=0;
 for(const r of rows){
  if(!r.after)continue;
  if(!r.minimum||!Number.isFinite(r.minimum.peak)||!Number.isFinite(r.minimum.installed))return false;
  const delta=cents(premium(r)),g=increment(r),same=r.after.drawingID===r.minimum.drawingID;
  if(!Number.isFinite(g)||!Number.isSafeInteger(delta)||delta>cents(s.budget))return false;
  if(s.kind==='value'&&!same&&(g<=0||delta>cents(s.prefs.rate)*g+1e-6))return false;
  changes+=Number(!same);total+=delta;
 }
 return total<=changes*cents(s.budget);
}
export function priority(row,input,reserve,goal,q){
 if(!row.after)return {tier:'excluded',rank:0,reasons:[]};
 if(row.issue)return {tier:'priority',rank:2000,reasons:['On hold']};
 const {before:a,after:b}=row;
 const reach=b.coverage<=goal+.1,flow=zoneLimit(input,reserve)-b.peak<=.000001;
 const changed=b.drawingID!==a.drawingID,recipe=row.next?.recipe;
 const shifted=changed&&recipe?.shiftedOverlap,refit=changed&&recipe?.refit;
 const loss=round(b.peak-a.peak),up=cents(b.installed)>cents(a.installed);
 const reasons=[];
 let rank=0;
 // Hitting the chosen reserve is common. Give priority to combinations of
 // tight margins, changed spray patterns and actual cost/placement issues.
 if(reach&&flow){rank+=250;reasons.push('Near reach and flow limits');}
 else if(reach){rank+=70;reasons.push('Near reach target');}
 if(shifted){rank+=90;reasons.push('Check shifted spray overlap');}
 if(refit){rank+=65;reasons.push('Verify revised head layout');}
 if(up){rank+=40;reasons.push('Cost up');}
 if(q.status==='review'){rank+=30;reasons.push('Review placement');}
 if(loss>=1.5&&(flow||reach||shifted||refit)){rank+=40;reasons.push('Reserve down '+loss+' GPM vs. original');}
 if(rank&&flow&&!reach){rank+=20;reasons.push('At flow limit');}
 const urgent=(reach&&flow)||q.status==='review'||up||((shifted||refit)&&(reach||loss>=1.5));
 return {tier:urgent?'priority':rank?'watch':'clear',rank:rank+(urgent?500:0),reasons};
}
const sumZones=ps=>ps.reduce((n,p)=>n+(p.error?0:p.zones),0);
const best=(a,b)=>b.score-a.score||a.cost-b.cost||a.z-b.z;
const byGoal=goal=>(a,b)=>Math.max(0,a.z-goal)-Math.max(0,b.z-goal)||best(a,b);
const pause=()=>new Promise(resolve=>setTimeout(resolve,0));

// Keep a frontier by total zones. For a binding savings floor retain lower
// cost paths too. Bound the frontier on a tablet while keeping both endpoints.
function prune(list,binding){
 list.sort(best);
 if(!binding)return [list[0]];
 const seq=[];
 let low=Infinity;
 for(const x of list)if(x.cost<low){seq.push(x);low=x.cost;}
 if(seq.length<=12)return seq;
 return Array.from({length:12},(_,i)=>seq[Math.round(i*(seq.length-1)/11)]);
}
async function combine(groups,kind,goal,room,tick){
 let states=[{z:0,cost:0,score:0}];
 const lower=groups.reduce((n,l)=>n+Math.min(...l.map(x=>x.p.zones)),0);
 const ceiling=Math.max(goal,lower);
 let remaining=lower;
 for(const [i,items] of groups.entries()){
  await tick(i,groups.length);
  const bucket=new Map();
  remaining-=Math.min(...items.map(x=>x.p.zones));
  for(const m of states)for(const entry of items){
   const z=m.z+entry.p.zones,cost=m.cost+entry.delta;
   const v={z,cost,score:m.score+entry.score,entry,prev:m};
   // Once a partial solution can fit under the target, keep the best
   // by exact count. Over-goal alternatives can still meet the price floor.
   const key=kind==='value'?0:z;
   if(!bucket.has(key))bucket.set(key,[]);
   bucket.get(key).push(v);
  }
  states=[];
  for(const [key,list] of bucket){
   if(kind==='zones'&&key+remaining>ceiling&&room===Infinity)continue;
   states.push(...prune(list,room!==Infinity));
  }
 }
 const order=kind==='zones'?byGoal(goal):best;
 const good=states.filter(x=>x.cost<=room).sort(order);
 return (good.length?good:states.sort((a,b)=>a.cost-b.cost||order(a,b))).slice(0,6);
}

export async function valueOrders(ctx,base,prefs,budget,samples=[]){
 const {options,book,project,progress,check}=ctx;
 const plans=base.plans,ref=base.order,rate=cents(prefs.rate),cap=cents(budget);
 const goal=ref.priced*prefs.target;
 const max=prefs.floor==null?Infinity:cents(ctx.order.installed)-cents(prefs.floor);
 const room=max-cents(ref.installed);
 const pricing=fastPricer({plans,book,project});
 const indices=plans.flatMap((p,i)=>p.error?[]:[i]);
 const physical=indices.reduce((s,i)=>s+Math.min(...options[i].map(p=>p.zones)),0);
 let last=Date.now(),stage='Pricing each lot';
 const tick=async(i,n)=>{
  check();
  if(Date.now()-last>28||i===0){
   progress(stage,i,n,'Checking '+prefs.target+' zones per lot and the savings target');
   await pause();last=Date.now();check();
  }
 };
 const grouped={value:[],zones:[]},zoneCosts=[];
 for(const i of indices){
  await tick(i,plans.length);
  const orig=plans[i],entries=[],byCount=new Map();
  byCount.set(orig.zones,{i,p:orig,score:0,delta:0});
  for(const p of options[i]){
   const o=p===orig?ref:pricing.price(i,p);
   if(!o)continue;
   const change=cents(o.lots[i].installed)-cents(ref.lots[i].installed);
   const gain=round(orig.peak-p.peak);
   if(p.zones<orig.zones&&(!byCount.has(p.zones)||change<byCount.get(p.zones).delta))
    byCount.set(p.zones,{i,p,score:-change,delta:change});
   if(p!==orig&&!gain&&p.zones>=orig.zones&&change>=0)continue;
   if(change>cap)continue;
   const score=round(gain*rate-change);
   entries.push({i,p,gain,delta:change,score});
  }
  zoneCosts.push([...byCount.values()]);
  // Preserve the cheapest route for every distinct peak and count.
  if(!entries.some(t=>t.p===orig))entries.push({i,p:orig,gain:0,delta:0,score:0});
  for(const kind of ['value','zones']){
   const list=entries.filter(t=>t.p===orig||(kind==='zones'?
    t.p.zones<orig.zones||t.score>=0:t.gain>0&&t.score>=0));
   list.sort((a,b)=>b.score-a.score||a.delta-b.delta||a.p.zones-b.p.zones||b.gain-a.gain);
   const used=new Set();
   grouped[kind].push(list.filter(t=>{
    const key=t.gain+'/'+t.p.zones;
    if(used.has(key))return false;
    used.add(key);return true;
   }));
  }
 }
 const rank=(ps,order)=>{
  const cost=cents(order.installed)-cents(ref.installed);
  const g=indices.reduce((n,i)=>n+plans[i].peak-ps[i].peak,0);
  return {z:sumZones(ps),cost,score:round(g*rate-cost)};
 };
 function allowed(ps,order,kind){
  if(!order||order.error||order.bidWarning||order.priced!==ref.priced||order.bidId!==ref.bidId||cents(order.installed)>max)return false;
  const rows=indices.map(i=>({minimum:{...ref.lots[i],peak:plans[i].peak,drawingID:plans[i].drawingID},
    after:{...order.lots[i],peak:ps[i].peak,drawingID:ps[i].drawingID}}));
  return limitsOK(rows,{kind,budget,prefs});
 }
 const exact=ps=>installed(bidOrder(ps,book,project.irrigationBids),ps,ratesFor(project));
 const output={physical};
 for(const kind of ['value','zones']){
  stage=kind==='value'?'Comparing value per GPM':'Balancing community zones';
  const compare=kind==='value'?best:byGoal(goal);
  let winner=null;
  const consider=(ps,order)=>{
   if(!allowed(ps,order,kind))return;
   const score=rank(ps,order);
   if(!winner||compare(score,winner.score)<0)winner={plans:ps,order,score};
  };
  consider(plans,ref);
  // A pack boundary can make a complete cap trial better than the sum
  // of independent lot prices. Keep those trials in contention too.
  for(const t of samples)consider(t.plans,t.order);
  if(kind==='zones')consider(output.value.plans,output.value.order);
  const groups=grouped[kind];
  const frontier=await combine(groups,kind,goal,room,tick);
  // A second pass looks for a cheaper way to close any remaining gap.
  // Keep an over-budget illustration separate from every selectable plan.
  if(kind==='zones'&&physical<sumZones(plans)&&sumZones(plans)>goal)
   frontier.push(...await combine(zoneCosts,kind,goal,Infinity,tick));
  for(const item of frontier){
   const ps=plans.slice();
   for(let m=item;m.entry;m=m.prev)ps[m.entry.i]=m.entry.p;
   const bill=exact(ps);
   consider(ps,bill);
   if(kind!=='zones'||bill.error||bill.bidWarning||bill.bidId!==ref.bidId||bill.priced!==ref.priced)continue;
   const changes=indices.filter(i=>plans[i].drawingID!==ps[i].drawingID).length;
   const needed=Math.max(0,Math.ceil((cents(bill.installed)-cents(ref.installed))/Math.max(1,changes)),
    ...indices.map(i=>cents(bill.lots[i].installed)-cents(ref.lots[i].installed)));
   const refPlan={zones:sumZones(ps),cap:needed/100,savings:(cents(ctx.order.installed)-cents(bill.installed))/100};
   if(!output.trial||refPlan.zones<output.trial.zones||refPlan.zones===output.trial.zones&&refPlan.cap<output.trial.cap)
    output.trial=refPlan;
  }
  // Recheck marginal moves against actual shared prices. This also repairs
  // near misses at a pack boundary when the independent DP prices drift.
  const sorted=groups.slice().sort((a,b)=>{
   const benefit=items=>Math.max(...items.map(t=>t.score/Math.max(1,t.delta)));
   return benefit(b)-benefit(a)||a[0].i-b[0].i;
  });
  const ps=(winner?.plans||plans).slice();
  const pricer=fastPricer({plans:ps,book,project});
  for(let pass=0;pass<2;pass++){
   let moved=false;
   for(const [k,group] of sorted.entries()){
    await tick(k,sorted.length);
    const i=group[0].i;
    let choice=null,top=winner?.score;
    for(const t of group){
     if(t.p===ps[i])continue;
     const test=pricer.price(i,t.p);
     if(!test)continue;
     const trial=ps.slice();trial[i]=t.p;
     const score=rank(trial,test);
     if(top&&compare(score,top)>=0||!allowed(trial,test,kind))continue;
     choice=t.p;top=score;
    }
    if(choice){
     ps[i]=choice;
     const order=pricer.commit(i,choice);
     winner={plans:ps.slice(),order,score:top};moved=true;
    }
   }
   if(!moved)break;
  }
  const selection=winner?.plans||plans,bill=exact(selection);
  if(winner&&!allowed(selection,bill,kind))throw Error('Final order exceeds the limits. Check supplier prices and compare again.');
  output[kind]={...base,plans:selection,order:bill};
 }
 if(!output.trial||output.trial.zones>=sumZones(output.zones.plans)||sumZones(output.zones.plans)<=goal)delete output.trial;
 return output;
}
