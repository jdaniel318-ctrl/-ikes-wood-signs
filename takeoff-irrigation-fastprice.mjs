// Private search only. A candidate generally changes just a few takeoff
// quantities. Reuse the other pooled lines and recalculate every changed
// line across ALL lots, retaining the usual pack and penny allocations.
// The accepted order is always rebuilt by bidOrder before use.
import {quantities,netCents,shares,defaultBook} from './takeoff-irrigation-prices.mjs?v=r84';
import {bidOrder,coverage,delivered} from './takeoff-irrigation-bids.mjs?v=r84';
import {installed,ratesFor} from './takeoff-irrigation-install.mjs?v=r84';

const cents=v=>Math.round(v*100);
const maximum=Number.MAX_SAFE_INTEGER/2;
// Keep plans and terms immutable during one search. price(i,p) tries one
// substitution, commit(i,p) advances this local copy, price() reads it.
// The lightweight bill omits item detail. A null result means that the
// selected bid cannot cover the trial order, leaving the selection intact.
export function fastPricer({plans,book=defaultBook(),project}){
 const selected=plans.slice(),rates=ratesFor(project),bids=project.irrigationBids;
 const source=bids?.selected??'library',bill=bidOrder(selected,book,bids);
 if(bill.error||bill.bidWarning||bill.bidId!==source)
  throw Error(bill.error||'Check the selected supplier bid and missing items before comparing layouts.');
 const terms=source==='library'?{id:source,name:bill.bidName,tax:bill.taxRate,freight:bill.freight}:
  bids.quotes.find(q=>q.id===source);
 const catalog=bill.bidBook.items.map((item,j)=>{
  const base=book.items[j];
  return {id:item.id,offer:item.offers[item.selected],base:base.offers[base.selected]};
 });
 const vectors=new WeakMap();
 function vector(plan){
  if(plan.error)return null;
  if(!vectors.has(plan)){
   const {qty,error}=quantities(plan);
   if(error)throw Error(error);
   vectors.set(plan,qty);
  }
  return vectors.get(plan);
 }
 const data=selected.map(vector),n=data.length;
 function line({id,offer,base},index,replace){
  const members=[];
  let qty=0;
  for(let j=0;j<n;j++){
   const units=j===index?replace:data[j]?.[id];
   if(units){members.push({index:j,n:units});qty+=units;}
  }
  const parts=new Float64Array(n),packs=Math.ceil(qty/offer.pack);
  let min=0,discount=0;
  for(const t of offer.tiers)if(t.min<=packs&&t.min>min)({min,discount}=t);
  const charge=netCents(offer.price,discount)*packs,gross=cents(offer.price)*packs;
  const library=cents(base.price)*Math.ceil(qty/base.pack);
  // The original engine rejects oversized purchases before allocation.
  if(gross>maximum||library>maximum)return {id,qty,parts,charge,gross,library};
  const allocated=shares(charge,members,qty);
  for(let j=0;j<allocated.length;j++)parts[members[j].index]=allocated[j];
  return {id,qty,parts,charge,gross,library};
 }
 let current=installed(bill,selected,rates),columns=catalog.map(c=>line(c,-1,0));
 let amounts=new Float64Array(n);
 for(const col of columns)for(let j=0;j<n;j++)amounts[j]+=col.parts[j];
 // Trials for a single lot share all of the other quantities. Cache each
 // distinct purchase quantity once during that lot's turn.
 let turn=-1;
 const saved=catalog.map(()=>new Map());
 function replace(i,p,apply){
  if(i===undefined||p===selected[i])return current;
  if(!data[i]||!p||p.error)throw Error('Check that every included lot has a complete installed estimate.');
  if(i!==turn){turn=i;for(const entries of saved)entries.clear();}
  const qty=vector(p),next=columns.slice(),totals=amounts.slice();
  let subtotal=0,gross=0,library=0;
  for(let k=0;k<catalog.length;k++){
   const item=catalog[k],units=qty[item.id]||0;
   if(units!==(data[i][item.id]||0)){
    const cache=saved[k];
    if(!cache.has(units))cache.set(units,line(item,i,units));
    next[k]=cache.get(units);
    const before=columns[k].parts,after=next[k].parts;
    for(let j=0;j<n;j++)totals[j]+=after[j]-before[j];
   }
   subtotal+=next[k].charge;gross+=next[k].gross;library+=next[k].library;
  }
  if(library>maximum)throw Error('Order too large for exact currency calculations. Check the rates and quantities.');
  const scope=coverage({lines:next.filter(t=>t.qty)},terms);
  // An incomplete quote can silently fall back to library amounts if the
  // layout needs a new item. It cannot compete under the selected bid.
  if(!scope.complete||gross>maximum)return null;
  const lots=selected.map((v,j)=>v.error?{error:v.error}:{total:totals[j]/100});
  const layouts=selected.slice();layouts[i]=p;
  const test=installed(delivered({total:subtotal/100,lots},terms,bill.bidBook,scope.mixed),layouts,rates);
  if(apply){
   current=test;selected[i]=p;data[i]=qty;columns=next;amounts=totals;turn=-1;
  }
  return test;
 }
 return {price:(i,p)=>replace(i,p,false),commit:(i,p)=>replace(i,p,true)};
}
