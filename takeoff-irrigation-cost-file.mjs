// Production only. Reuse the actual community order and its penny allocations.
// Each comparison order uses the same takeoff and supplier selections.
import {costOrder,validateBook} from './takeoff-irrigation-prices.mjs?v=r80a';

import {installFields,rateError,homeLabel,mix,nozzleMix} from './takeoff-irrigation-install.mjs?v=r80a';
const count=value=>Array.isArray(value)?value.length:value??'';
const usd=value=>Number.isFinite(value)?value.toFixed(2):'';
const cents=value=>Math.round(value*100);
const notes=(...parts)=>[...new Set(parts.filter(Boolean))].join(' ');

export function installationRows(results,plans,order,line){
 return [line('Lot','Sheet','House and foundation','Footprint (sq ft)','Orientation','Garage','Optional porch','Source','Status','Sod (sq ft)','Front beds (sq ft)','Sod reach (%)','Heads','Zones','Trench (ft)','Control route (ft)','Materials USD','Freight USD','Tax USD','Delivered USD','Person hr','Labor USD','Machine hr','Equipment USD','Installed USD','Order basis','Review','Irrigation scope','Target reach (%)','Full yard sod (sq ft)','Zone target'),
 ...results.map((q,i)=>{
  const p=plans[i],l=order.lots[i],valid=l&&!l.error&&!p.error,has=!!q.plan;
  return line(q.name,q.code,homeLabel(q),q.houseSF,has?(q.reverse?'Reverse':'Per plan'):'',q.garage,has?(q.porch?'Yes':'No'):'',
   q.irrigationOverride?'Irrigation override':'Lot quantities',valid?q.status==='review'?'Review':'Included':p.error?'Skipped':'Unpriced',
   p.area,p.bedSF,p.coverage,count(p.heads),count(p.zones),p.trenchLength,p.wireLength,
   ...['total','freight','tax','delivered','laborHours','labor','machineHours','equipment','installed'].map(k=>valid?usd(l[k]):''),
   order.bidName,notes(q.reason,p.error,l?.error,...(p.warnings||[])),p.scopeLabel,p.reachTarget,p.yardArea,p.target);
 })];
}
export function shoppingRows(order,plans,line){
 const scope=plans.filter((p,i)=>!order.lots[i].error);
 return [line('Material','Needed','Unit','Packs to buy','Units per pack','Purchased','Supplier','Net per pack USD','Total USD','Details'),
 ...order.lines.map(m=>line(m.name,m.qty,m.unit,m.packs,m.pack,m.packs*m.pack,m.supplier,usd(m.netPrice),usd(m.total),m.id==='manifold'?mix(scope):m.id==='nozzle'?nozzleMix(scope):''))];
}
export function costRows(project,results,plans,book,order,line){
 const items=new Map(book.items.map(item=>[item.id,item]));
 const materials=new Map(order.lines.map(m=>[m.id,m]));
 const lots=[],allocations=[],suppliers=new Map();
 let separate=0,included=0,skipped=0;
 for(let i=0;i<results.length;i++){
  const q=results[i],p=plans[i],lot=order.lots[i];
  const id=[q.name,q.code,homeLabel(q),q.plan?(q.reverse?'Reverse':'Per plan'):'',q.garage,q.plan?(q.porch?'Yes':'No'):''];
  const info=[p.basis,count(p.heads),count(p.zones)];
  if(p.error||lot?.error||!Number.isFinite(lot?.total)){
   if(p.error)skipped++;
   lots.push(line(...id,p.error?'Skipped':'Unpriced',...info,'','','',
    notes(q.reason,p.error,lot?.error)||'Check the price library.'));
   continue;
  }
  // The engine rounds by order, so re-price this lot as its own purchase.
  const single=costOrder([p],book);
  const byItem=new Map(single.lines.map(m=>[m.id,m]));
  separate+=cents(single.total);
  included++;
  lots.push(line(...id,q.status==='review'?'Priced · review':'Priced',...info,
   usd(single.total),usd(lot.total),usd((cents(single.total)-cents(lot.total))/100),q.reason));
  for(const a of lot.lines){
   const part=materials.get(a.id),solo=byItem.get(a.id);
   allocations.push(line(q.name,q.code,homeLabel(q),part.name,part.supplier,a.qty,part.unit,solo.packs,
    usd(solo.total),usd(a.total)));
  }
 }
 const summary=[
  line('AcornDoor · Irrigation installed costs',project.name),
  line('Irrigation area',plans.find(p=>!p.error)?.scopeLabel,'Reach target (%)',plans.find(p=>!p.error)?.reachTarget),
  line('Order basis',order.bidName,order.bidWarning||''),
  line('Install rates',rateError(project.irrigationInstall)?'Examples':'Saved project rates'),
  ...installFields.map(([key,label])=>line(label,order.rates[key])),
  line('Rate basis',!project.irrigationPrices?'Starter estimates':
   validateBook(project.irrigationPrices)?'Starter estimates · Check saved rates':'Project price library'),
  line('Production estimate in USD. Includes entered freight and material tax. Excludes permits and testing. Confirm rates, supply and backflow requirements before ordering.'),
  line('Lots priced',included,'Skipped',skipped,'Unpriced takeoffs',results.length-included-skipped,'Total lots',results.length)
 ];
 if(included){
  summary.push(
   line(included===results.length?'Community installed (USD)':'Partial community installed (USD)',usd(order.installed)),
   line('Average installed per priced lot (USD)',usd(order.installed/included)),
   line('Delivered materials USD','Freight USD','Tax USD','Tax %','Labor USD','Equipment USD','Person hours','Machine hours','Trench ft'),
   line(usd(order.delivered),usd(order.freight),usd(order.tax),order.taxRate,usd(order.labor),usd(order.equipment),order.laborHours,order.machineHours,order.trench),
   line('Freight and tax are included in delivered materials.'),
   line(included===results.length?'Material order (USD)':'Partial material order (USD)',usd(order.total)),
   line('Average materials per priced lot (USD)',usd(order.total/included)),
   line('Separate lot orders (USD)',usd(separate/100)),
   line('Savings from buying together (USD)',usd((separate-cents(order.total))/100)),
   line('Community order before volume discounts (USD)',usd(order.base)),
   line('Volume discounts already included (USD)',usd(order.savings)),
   line('The combined order rounds each material up to whole packs and applies the qualifying volume tier.'),
   line('Each lot shares the cost of each material in proportion to its takeoff. Shared amounts add up to the community order.'),
   line('Savings compare separate orders with one combined order. Volume discounts are already reflected in both prices.')
  );
 }else summary.push(line('No lots priced. Check the individual lots below.'));
 summary.push('',
  ...installationRows(results,plans,order,line),'',
  ...shoppingRows(order,plans,line),'',
  line('Materials only · Separate order comparison before freight and tax'),
  line('Lot','Sheet','House','Orientation','Garage','Optional porch','Pricing status','Inputs','Heads','Zones',
   'Separate order (USD)','Community share (USD)','Savings (USD)','Review notes'),
  ...lots);
 if(!included)return summary;
 const orderLines=order.lines.map(m=>{
  const item=items.get(m.id),offer=item.offers[item.selected];
  const vendor=m.vendor||m.supplier;
  suppliers.set(vendor,(suppliers.get(vendor)||0)+cents(m.total));
  const tiers=offer.tiers.map(t=>t.min+'+ packs at '+t.discount+'% off').join(' / ');
  return line(m.name,m.supplier,m.qty,m.unit,m.pack,m.packs,m.pack*m.packs,usd(m.price),m.discount,
   usd(m.netPrice),usd(m.base),usd((cents(m.base)-cents(m.total))/100),usd(m.total),tiers,item.note);
 });
 return [...summary,'',
  line('Supplier','Community order (USD)'),
  ...[...suppliers].map(([name,total])=>line(name,usd(total/100))),'',
  line('Material','Supplier','Needed','Unit','Units per pack','Packs to buy','Units purchased',
   'List per pack (USD)','Discount (%)','Net per pack (USD)','Before discount (USD)','Discount (USD)','Order total (USD)',
   'Volume tiers','Material notes'),...orderLines,'',
  line('Lot','Sheet','House','Material','Supplier','Needed','Unit','Separate packs','Separate order (USD)','Community share (USD)'),
  ...allocations];
}
