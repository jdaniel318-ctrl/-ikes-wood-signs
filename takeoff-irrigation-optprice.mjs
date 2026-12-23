// Private Production comparison. Rank a lot by its installed share of the
// entire proposed purchase. A single-lot order would lose pooled discounts,
// change pack rounding and charge the whole delivery to that one lot.
import {quantities} from './takeoff-irrigation-prices.mjs?v=r80a';
import {bidOrder} from './takeoff-irrigation-bids.mjs?v=r80a';
import {installed,ratesFor,workCost} from './takeoff-irrigation-install.mjs?v=r80a';

const cents=n=>Math.round(n*100);
const reach=p=>p.coverageExact??p.coverage??0;
const overlap=p=>p.overlapExact??p.overlap??0;
const same=(p,base)=>p===base||!!(p.drawingID&&p.drawingID===base.drawingID);
// Compare whole cents first. Prefer better reach and overlap on a tie,
// then a lower community bill, then the existing drawing.
function better(a,b,base){
 if(!b)return true;
 return (a.cost-b.cost||reach(b.p)-reach(a.p)||overlap(b.p)-overlap(a.p)||
  a.total-b.total||Number(same(b.p,base))-Number(same(a.p,base)))<0;
}

// Equal material vectors always receive the same delivered share in a
// given order. Keep the best labor + equipment option in each group.
function choices(list,base,rates){
 const unique=new Map();
 for(const p of list){
  const {qty,error}=quantities(p);
  if(error)throw Error(error);
  const key=JSON.stringify(Object.keys(qty).sort().map(id=>[id,qty[id]]));
  const v=workCost(p,rates),cost=cents(v.labor)+cents(v.equipment);
  if(!Number.isSafeInteger(cost))throw Error('Check labor and equipment costs.');
  const candidate={p,cost,total:cost};
  if(better(candidate,unique.get(key),base))unique.set(key,candidate);
 }
 return [...unique.values()].map(({p})=>p);
}

export async function choosePlans({options,plans,order,book,project,progress=()=>{},active=()=>true}){
 const check=()=>{if(!active())throw Error('Pricing cancelled.');};
 check();
 const bids=project.irrigationBids,source=bids?.selected??'library',rates=ratesFor(project);
 if(order.error||order.bidWarning||order.bidId!==source)
  throw Error(order.error||'Check the selected supplier bid and missing items before comparing layouts.');
 if(options.length!==plans.length||order.lots.length!==plans.length||
    plans.some((p,i)=>!p.error&&order.lots[i].error))
  throw Error('Check that every included lot has a complete installed estimate.');
 const variants=options.map((list,i)=>choices(list,plans[i],rates));
 const chosen=plans.slice(),omitted=new Set(),seen=new Set();
 let priced=order,cheapest,changedAt=-1,lastYield=Date.now();
 const passes=5,total=passes*variants.length;
 progress(0,total);
 function finish(result,stable){
  check();
  const updated=installed(bidOrder(result,book,bids),result,rates);
  if(updated.error||updated.bidId!==source||updated.bidWarning||updated.priced!==order.priced)
   throw Error('Could not price the same lots with the selected supplier. Check bid coverage.');
  progress(total,total);
  return {plans:result,order:updated,stable,omittedQuotes:omitted.size};
 }
 // Revisit earlier choices after any change to the order. Shared pack and
 // tax remainders can produce cycles. Bound work on a tablet and retain the
 // least expensive complete pass if no fixed point emerges.
 for(let pass=0;pass<passes;pass++){
  const start=changedAt;
  for(let i=0;i<chosen.length;i++){
   const list=variants[i];
   if(!list.length)continue; // Keep exclusions and unresolved lots in place.
   check();
   const previous=chosen[i];
   let best;
   for(const p of list){
    if(Date.now()-lastYield>=32){
     progress(pass*chosen.length+i,total);
     await new Promise(resolve=>setTimeout(resolve,0));
     check();lastYield=Date.now();
    }
    let next=priced;
    if(p!==previous){
     chosen[i]=p;
     const bill=bidOrder(chosen,book,bids);
     if(bill.error)throw Error(bill.error);
     // An incomplete quote may fall back to the library. Never compare
     // that substitution as if it came from the selected supplier.
     if(bill.bidId!==source||bill.bidWarning){omitted.add(p);continue;}
     next=installed(bill,chosen,rates);
    }
    const lot=next.lots[i];
    if(lot.error||next.priced!==order.priced||!Number.isFinite(lot.installed))
     throw Error('Unable to price a layout for the same included lots.');
    const score={p,cost:cents(lot.installed),total:cents(next.installed),order:next};
    if(better(score,best,plans[i]))best=score;
   }
   if(!best)throw Error('The selected supplier bid cannot price every required lot. Check missing materials in Supplier bids.');
   chosen[i]=best.p;priced=best.order;
   if(best.p!==previous)changedAt=pass*chosen.length+i;
  }
  if(changedAt===start)return finish(chosen,true);
  if(!cheapest||priced.installed<cheapest.total)cheapest={plans:chosen.slice(),total:priced.installed};
  const key=chosen.map((p,i)=>variants[i].indexOf(p)).join(',');
  if(seen.has(key))break;
  seen.add(key);
 }
 return finish(cheapest.plans,false);
}
