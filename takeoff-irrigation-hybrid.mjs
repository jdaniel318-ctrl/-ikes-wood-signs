// The private estimate compares full orders, including indivisible packs and
// allocated freight/tax. An improvement is measured against actual peak demand
// in the minimum-cost layout, not just against the requested reserve.
import {installed,ratesFor} from './takeoff-irrigation-install.mjs?v=r84';
import {bidOrder} from './takeoff-irrigation-bids.mjs?v=r84';
import {fastPricer} from './takeoff-irrigation-optprice.mjs?v=r84';
import {zoneLimit,flowLimit} from './takeoff-irrigation-reserve.mjs?v=r84';
const cents=n=>Math.round(n*100);
const f=n=>Math.round(n*1e6)/1e6;
export const spare=(input,plan)=>f(flowLimit(input)-plan.peak);
export const extra=(input,plan,min)=>f(zoneLimit(input,min)-plan.peak);
export const increment=row=>row.minimum&&row.after?f(row.minimum.peak-row.after.peak):0;
export const premium=row=>row.minimum&&row.after?(cents(row.after.installed)-cents(row.minimum.installed))/100:0;

export function checkBudget(rows,budget,hybrid){
 let total=0,upgraded=0;
 for(const r of rows){
  if(!r.after)continue;
  if(!r.minimum||!Number.isFinite(r.minimum.peak)||!Number.isFinite(r.minimum.installed))return false;
  const extraCost=cents(r.after.installed)-cents(r.minimum.installed);
  const gain=increment(r);
  if(gain<0||extraCost>cents(budget)||(!gain&&r.after.drawingID!==r.minimum.drawingID))return false;
  if(!hybrid&&(gain||extraCost))return false;
  if(gain>0)upgraded++;
  total+=extraCost;
 }
 return total<=upgraded*cents(budget);
}
export function studyStats(rows,inputs,min){
 const lots=rows.filter(r=>r.after&&!r.issue),count=fn=>lots.filter(fn).length;
 const gains=lots.filter(r=>increment(r)>0);
 return {included:lots.length,above:count(r=>extra(inputs[r.i],r.after,min)>0),
  builtin:count(r=>extra(inputs[r.i],r.minimum,min)>0),
  upgraded:gains.length,free:gains.filter(r=>premium(r)<=0).length,
  paid:gains.filter(r=>premium(r)>0).length,
  unmodifiedCost:lots.filter(r=>!increment(r)&&r.after.drawingID===r.minimum.drawingID).reduce((s,r)=>s+cents(premium(r)),0)/100};
}
// Enforce BOTH the individual cap (including every other lot's revised
// allocation) and an overall cap based only on the number actually improved.
export async function hybridOrder({choice,options,budget,book,project,active,progress,inputs}){
 const base=choice.order,plans=choice.plans.slice(),cap=cents(budget);
 const pricer=fastPricer({plans,order:base,book,project});
 const valid=base.lots.map(l=>l.error?null:cents(l.installed)+cap);
 const canUse=(trial,n)=>trial&&cents(trial.installed)<=cents(base.installed)+n*cap&&
  trial.lots.every((l,i)=>valid[i]===null?!!l.error:!l.error&&cents(l.installed)<=valid[i]);
 const ignored=new Set();
 let last=Date.now(),changed=0;
 const queue=options.map((list,i)=>({i,list:list.filter(p=>p.peak<plans[i].peak)
   .sort((a,b)=>a.peak-b.peak||b.coverageExact-a.coverageExact||b.overlapExact-a.overlapExact)}))
   .filter(o=>o.list.length);
 // Try the lots with the least unused supply first. Revisit once after any
 // pack changes. Each accepted move strictly reduces the lot's peak flow.
 queue.sort((a,b)=>spare(inputs[a.i],plans[a.i])-spare(inputs[b.i],plans[b.i])||a.i-b.i);
 for(let pass=0;pass<2;pass++){
  let moved=false;
  for(const [k,{i,list}] of queue.entries()){
   if(!active())throw Error('Cancelled');
   const start=plans[i],first=start===choice.plans[i];
   let best;
   for(const p of list){
    if(p.peak>=start.peak||best&&p.peak>best.p.peak)break;
    if(Date.now()-last>=30){
     progress('Checking extra reserve',pass*queue.length+k,2*queue.length,'Repricing shared materials and installation');
     await new Promise(resolve=>setTimeout(resolve,0));last=Date.now();
     if(!active())throw Error('Cancelled');
    }
    const trial=pricer.price(i,p);
    if(!trial){ignored.add(p);continue;}
    if(!canUse(trial,changed+Number(first)))continue;
    const cost=cents(trial.lots[i].installed),total=cents(trial.installed);
    if(!best||cost<best.cost||cost===best.cost&&total<best.total)best={p,cost,total};
   }
   if(!best)continue;
   plans[i]=best.p;pricer.commit(i,best.p);moved=true;
   if(first)changed++;
  }
  if(!moved)break;
 }
 if(!changed)return choice;
 const order=installed(bidOrder(plans,book,project.irrigationBids),plans,ratesFor(project));
 if(order.error||order.bidWarning||order.bidId!==base.bidId||order.priced!==base.priced||!canUse(order,changed))
  throw Error('The mixed order no longer meets the per-lot cost limit. Review the current prices.');
 return {...choice,plans,order,omittedQuotes:choice.omittedQuotes+ignored.size};
}
