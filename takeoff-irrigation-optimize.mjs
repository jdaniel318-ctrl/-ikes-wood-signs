// Keep the private cost comparison outside the drawing model and installer files.
// Only the approved, reproducible per-lot routing decisions enter the plan inputs.
import {parcelID,layoutStamp,yardFor,withYard} from './takeoff-irrigation-policy.mjs?v=r81';
import {reserveFor,reserveError,reserveName,sameReserve,zoneLimit,flowText,noReserve} from './takeoff-irrigation-reserve.mjs?v=r81';
import {revision,compareAll,makeBaseline} from './takeoff-irrigation-bid-data.mjs?v=r81';
import {installerScope} from './takeoff-irrigation-installer.mjs?v=r81';
import {ratesFor,rateError,installed} from './takeoff-irrigation-install.mjs?v=r81';
import {validateBook} from './takeoff-irrigation-prices.mjs?v=r81';
import {bidOrder} from './takeoff-irrigation-bids.mjs?v=r81';
import {choosePlans} from './takeoff-irrigation-optprice.mjs?v=r81';

const cents=x=>Math.round(x*100);
export const reachFloor=project=>Math.max(95,yardFor(project).reachTarget);
export {flowLimit} from './takeoff-irrigation-reserve.mjs?v=r81';
// JSON object key order may change on a cloud round trip.
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?
 Object.keys(x).sort().filter(k=>x[k]!==undefined).map(k=>[k,canonical(x[k])]):x;
const costStamp=project=>revision(canonical([project.irrigationPrices,project.irrigationBids,ratesFor(project)]));
export function sessionKey(project,results,load){
 return revision([project.name,costStamp(project),yardFor(project),reserveFor(project),project.irrigationContractors,
  results.map((q,i)=>{const v=load(i);return [layoutStamp(q,v),v.target,v.layoutTarget,v.recipe];})]);
}
function eligible(base,p,input,goal,reserve){
 return p?.recipe&&p.recipe.target===p.zones&&p.reachTarget===goal&&p.coverageExact>=goal&&
  p.overlapExact>=base.overlapExact&&p.peak>0&&p.peak<=zoneLimit(input,reserve)&&p.heads>0&&
  !p.omitted&&!p.wallRisk&&!p.pairRisk&&p.area===base.area&&p.scope===base.scope&&p.cutY===base.cutY;
}
function snapshot(p,lot){
 return {drawingID:p.drawingID,zones:p.zones,heads:p.heads,area:p.area,coverage:p.coverage,overlap:p.overlap,
  peak:p.peak,trench:p.trenchLength,pipe:p.lateralLength+p.mainLength,unreached:p.unreached,
  delivered:lot.delivered,labor:lot.labor,equipment:lot.equipment,installed:lot.installed};
}
function rollup(rows,field){
 const sum=k=>rows.reduce((n,r)=>n+r[field][k],0);
 const installed=rows.reduce((n,r)=>n+cents(r[field].installed),0)/100;
 return {installed,heads:sum('heads'),zones:sum('zones'),area:sum('area'),gaps:sum('unreached'),
  labor:sum('labor'),equipment:sum('equipment'),materials:sum('delivered')};
}
const policyOnly=policy=>{const {optimization,...base}=policy;return {...base,version:1};};
function report(rows,oldTotal,newTotal){
 const lots=rows.filter(r=>r.before);
 const before=rollup(lots,'before'),after=rollup(lots,'after');
 if(!lots.length||cents(before.installed)!==cents(oldTotal)||cents(after.installed)!==cents(newTotal))
  throw Error('The community total does not match the lot costs. Recheck the lot list.');
 const unresolved=lots.filter(r=>r.issue);
 return {rows,before,after,n:lots.length,unresolved,excluded:rows.filter(r=>!r.before),
  increases:lots.filter(r=>cents(r.after.installed)>cents(r.before.installed)).length,
  changed:lots.filter(r=>r.before.drawingID!==r.after.drawingID).length,
  count:lots.reduce((n,r)=>n+r.count,0),savings:(cents(oldTotal)-cents(newTotal))/100};
}
function issueFor(p,goal,input,reserve){
 const cap=zoneLimit(input,reserve);
 if(!cap)return 'The '+reserveName(reserve)+' reserve uses all available flow. Review the community reserve or verify this lot’s supply.';
 if(p.omitted)return 'Part of the selected sod is isolated. Review water supply and routing.';
 if(p.pairRisk||p.wallRisk)return 'Check head spacing near other heads or the house.';
 if(reserve.value)return 'No layout found with at least '+goal+'% reach, the previous overlap and a '+flowText(cap)+' GPM zone limit. Check the reserve and lot inputs.';
 return p.coverageExact<goal?'No layout reached '+goal+'% with the existing overlap and flow limit.':'No layout passed reach, overlap and flow together. Review the lot inputs.';
}
export function savedComparison({project,results,plans,order,inputs}){
 const saved=yardFor(project).optimization,reserve=reserveFor(project);
 if(reserveError(reserve)||!sameReserve(saved?.reserve??noReserve,reserve))return null;
 if(saved?.version!==1||saved.costKey!==costStamp(project)||saved.total!==plans.length||
    !saved.records||saved.included!==order.priced||order.bidWarning||order.error)return null;
 const rows=[];
 for(const [i,p] of plans.entries()){
  const r=saved.records[parcelID(results[i])];
  if(!r||r.stamp!==layoutStamp(results[i],inputs[i]))return null;
  if(p.error){if(!r.excluded)return null;rows.push({i,issue:p.error});continue;}
  if(!inputs[i].recipe||!r.before||!r.recipe||r.approvedID!==p.drawingID||r.released||
     !(p.coverageExact>=reachFloor(project)&&p.overlapExact>=r.previousOverlap&&p.peak>0&&p.peak<=zoneLimit(inputs[i],reserve)))return null;
  rows.push({i,before:r.before,after:snapshot(p,order.lots[i]),count:r.count,
   original:{...inputs[i],recipe:undefined,layoutTarget:undefined,...r.previous},next:inputs[i]});
 }
 return {...report(rows,saved.before,saved.after),approved:saved.at,stable:saved.stable,reserve,
  omittedQuotes:saved.omittedQuotes,goal:reachFloor(project),reviews:0};
}
export async function optimizeLots({project,book,results,plans,inputs,order,runner,active=()=>true,progress=()=>{}}){
 if(order.error||!order.priced)throw Error('No priced lots. Review lot placements and material prices first.');
 if(order.bidWarning)throw Error('Review the selected supplier bid before optimizing.');
 if(project.irrigationPrices&&validateBook(project.irrigationPrices))throw Error('Review the saved price library first.');
 if(project.irrigationInstall&&rateError(project.irrigationInstall))throw Error('Review the install rates first.');
 const check=()=>{if(!active())throw Error('Cancelled');};
 const goal=reachFloor(project),policy=yardFor(project);
 const reserve={...reserveFor(project)};
 if(reserveError(reserve))throw Error(reserveError(reserve));
 const options=plans.map(()=>[]),ids=new Set();
 for(const [i,q] of results.entries()){
  check();
  const key=parcelID(q);
  if(ids.has(key))throw Error('Duplicate lot and sheet. Check '+q.name+' before comparing.');
  ids.add(key);
  const p=plans[i];
  if(p.error){
   // A failed calculation or impossible supply must never silently
   // drop a buildable, irrigated lot out of community approval.
   if(q.status!=='hold'&&q.sodSF!==0&&q.settings?.coverage!==0)
    throw Error(q.name+' needs review. '+p.error);
   continue;
  }
  progress('Comparing layouts',i,plans.length,q.name);
  const cap=zoneLimit(inputs[i],reserve);
  if(!(cap>0))continue;
  const list=await runner.run(i,reserve.value?{...inputs[i],zoneCap:cap}:inputs[i]);
  check();
  if(!Array.isArray(list))throw Error('Could not compare '+q.name+'. Reopen Irrigation and try again.');
  options[i]=list.filter(a=>eligible(p,a,inputs[i],goal,reserve)).map(a=>({...a,basis:p.basis}));
 }
 check();
 const choice=await choosePlans({options,plans,order,book,project,active,
  progress:(i,n)=>progress('Pricing the community order',i,n,'Checking packs, discounts and installation')});
 check();
 const rows=[],records={};
 const proposed={...policyOnly(policy),reachTarget:goal,shifts:{},balance:false};
 for(const [i,p] of plans.entries()){
  const q=results[i],v=inputs[i],stamp=layoutStamp(q,v),id=parcelID(q);
  if(p.error){
   rows.push({i,issue:q.reason||p.error});records[id]={stamp,excluded:true};continue;
  }
  const target=choice.plans[i],count=options[i].length;
  const issue=count?'':issueFor(p,goal,v,reserve);
  if(!issue&&!eligible(p,target,v,goal,reserve))throw Error('The recommended layout changed for '+q.name+'. Run the check again.');
  const before=snapshot(p,order.lots[i]),after=snapshot(target,choice.order.lots[i]);
  const next=issue?v:{...v,recipe:target.recipe,target:target.zones,reachTarget:goal,layoutTarget:undefined};
  rows.push({i,before,after,original:v,next,count,issue});
  const previous={target:v.target,reachTarget:v.reachTarget,layoutTarget:v.layoutTarget,recipe:v.recipe};
  records[id]={stamp,recipe:target.recipe,approvedID:target.drawingID,previousOverlap:p.overlapExact,before,previous,count};
 }
 const aggregate=report(rows,order.installed,choice.order.installed);
 const scope=installerScope({community:project.name,results,plans:choice.plans});
 if(scope.lots.length!==aggregate.n)throw Error('Check the lot list before approving.');
 const quotes=project.irrigationContractors?.bids||[];
 let reviews=0;
 if(quotes.length){
  try{reviews=compareAll(makeBaseline(scope,choice.order),quotes).rows.filter(r=>r.changed).length;}
  catch{reviews=quotes.length;}
 }
 const meta={version:1,reserve:{...reserve},records,before:order.installed,after:choice.order.installed,
  total:plans.length,included:aggregate.n,base:policy.optimization?.base||policyOnly(policy),
  costKey:costStamp(project),stable:choice.stable,omittedQuotes:choice.omittedQuotes};
 if(!sameReserve(reserve,reserveFor(project)))throw Error('The flow reserve changed. Run the comparison again.');
 return {...aggregate,reserve,stable:choice.stable,omittedQuotes:choice.omittedQuotes,goal,reviews,
  policy:{...proposed,optimization:meta},plans:choice.plans};
}

// Replay from precisely the compact record that will be saved. A changed drawing,
// a different set of lots or a single unreconciled cent prevents a commit.
export async function verifyApproval({report:r,results,inputs,plans,project,order,book,runner,active=()=>true,progress=()=>{}}){
 if(!r?.n||r.approved||r.unresolved.length||!r.policy?.optimization)throw Error('Review all included lots before approval.');
 const policy=JSON.parse(JSON.stringify(r.policy)),verified=plans.slice();
 const check=()=>{
  if(!active())throw Error('Cancelled');
  if(reserveError(r.reserve)||!sameReserve(policy.optimization.reserve,r.reserve)||
     !sameReserve(reserveFor(project),r.reserve)||r.goal!==reachFloor(project))
   throw Error('The reserve or reach target changed. Run the comparison again.');
 };
 check();
 for(const row of r.rows){
  check();if(!row.before)continue;
  const {i}=row,q=results[i],v=withYard(q,inputs[i],policy);
  progress('Verifying selected layouts',i,plans.length,q.name);
  const p=await runner.run(i,v);
  check();
  if(row.issue||!v.recipe||p.error||p.drawingID!==row.after.drawingID||p.peak!==row.after.peak||!eligible(plans[i],{...p,recipe:v.recipe},inputs[i],r.goal,r.reserve))
   throw Error('Check '+q.name+'. The saved route did not reproduce the preview.');
  verified[i]={...p,basis:plans[i].basis};
 }
 const exact=installed(bidOrder(verified,book,project.irrigationBids),verified,ratesFor(project));
 if(exact.error||exact.bidWarning||exact.bidId!==order.bidId||exact.priced!==order.priced||
    cents(exact.installed)!==cents(r.after.installed)||r.rows.some(({i,after})=>after&&cents(exact.lots[i].installed)!==cents(after.installed)))
  throw Error('The installed costs changed during verification. Run the comparison again.');
 policy.optimization.at=new Date().toISOString();
 return {policy,plans:verified};
}
