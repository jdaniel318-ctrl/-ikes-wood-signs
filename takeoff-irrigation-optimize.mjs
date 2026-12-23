// Keep the private cost comparison outside the drawing model and installer files.
// Only the approved, reproducible per-lot routing decisions enter the plan inputs.
import {parcelID,layoutStamp,yardFor,withYard} from './takeoff-irrigation-policy.mjs?v=r82';
import {hybridOrder,checkBudget,studyStats,spare} from './takeoff-irrigation-hybrid.mjs?v=r82';
import {allowanceFor,allowanceError,reserveSteps,reserveFor,reserveError,reserveName,sameReserve,zoneLimit,flowText,noReserve} from './takeoff-irrigation-reserve.mjs?v=r82';
import {revision,compareAll,makeBaseline} from './takeoff-irrigation-bid-data.mjs?v=r82';
import {installerScope} from './takeoff-irrigation-installer.mjs?v=r82';
import {ratesFor,rateError,installed} from './takeoff-irrigation-install.mjs?v=r82';
import {validateBook} from './takeoff-irrigation-prices.mjs?v=r82';
import {bidOrder} from './takeoff-irrigation-bids.mjs?v=r82';
import {choosePlans} from './takeoff-irrigation-optprice.mjs?v=r82';

const cents=x=>Math.round(x*100);
export const reachFloor=project=>Math.max(95,yardFor(project).reachTarget);
export {flowLimit} from './takeoff-irrigation-reserve.mjs?v=r82';
// JSON object key order may change on a cloud round trip.
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?
 Object.keys(x).sort().filter(k=>x[k]!==undefined).map(k=>[k,canonical(x[k])]):x;
const costStamp=project=>revision(canonical([project.irrigationPrices,project.irrigationBids,ratesFor(project)]));
export function sessionKey(project,results,load){
 return revision([physicalKey(project,results,load),reserveFor(project),allowanceFor(project)]);
}
function physicalKey(project,results,load){
 return revision([project.name,costStamp(project),yardFor(project),project.irrigationContractors,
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
  rows.push({i,before:r.before,after:snapshot(p,order.lots[i]),count:r.count,minimum:r.minimum,
   original:{...inputs[i],recipe:undefined,layoutTarget:undefined,...r.previous},next:inputs[i]});
 }
 const study=saved.study;
 if(!study&&allowanceFor(project)!==0)return null;
 if(study&&(!studyValid(study,reserve,project)||!checkBudget(rows,study.budget,study.kind==='hybrid')||
    !validTotal(rows,study)))return null;
 return {...report(rows,saved.before,saved.after),approved:saved.at,stable:saved.stable,reserve,study,
  omittedQuotes:saved.omittedQuotes,goal:reachFloor(project),reviews:0};
}
function studyValid(study,reserve,project){
 const stats=s=>s&&['above','included','builtin','upgraded','free','paid'].every(k=>Number.isInteger(s[k])&&s[k]>=0)&&
  s.paid+s.free===s.upgraded&&s.above<=s.included&&Number.isFinite(s.unmodifiedCost);
 const priced=t=>t&&['installed','materials','labor','equipment','zones','average'].every(k=>Number.isFinite(t[k]))&&
  cents(t.installed)===cents(t.materials)+cents(t.labor)+cents(t.equipment);
 return stats(study.stats)&&stats(study.benefit)&&priced(study.hybrid)&&study.version===1&&['minimum','hybrid'].includes(study.kind)&&study.budget===allowanceFor(project)&&
  !allowanceError(study.budget)&&sameReserve(study.reserve,reserve)&&Array.isArray(study.scenarios)&&
  study.scenarios.every(t=>t&&!reserveError(t.reserve)&&t.reserve.unit===reserve.unit&&(t.held||t.unpriced||priced(t)));
}
function validTotal(rows,study){
 const base=study.scenarios.find(t=>sameReserve(t.reserve,study.reserve));
 const included=rows.filter(r=>r.after);
 const matches=(field,t)=>{
  const sums=rollup(included,field);
  return t&&!t.held&&['installed','materials','labor','equipment','zones'].every(k=>cents(sums[k])===cents(t[k]));
 };
 return study.stats.included===included.length&&matches('minimum',base)&&matches('after',study.kind==='hybrid'?study.hybrid:base);
}
async function prepare({project,book,results,plans,inputs,order,runner,active=()=>true,progress=()=>{},cache},multi){
 if(order.error||!order.priced)throw Error('No priced lots. Review lot placements and material prices first.');
 if(order.bidWarning)throw Error('Review the selected supplier bid before optimizing.');
 if(project.irrigationPrices&&validateBook(project.irrigationPrices))throw Error('Review the saved price library first.');
 if(project.irrigationInstall&&rateError(project.irrigationInstall))throw Error('Review the install rates first.');
 const check=()=>{if(!active())throw Error('Cancelled');};
 const goal=reachFloor(project),policy=yardFor(project);
 const reserve={...reserveFor(project)};
 if(reserveError(reserve))throw Error(reserveError(reserve));
 const steps=multi?reserveSteps(reserve):[reserve];
 const key=multi&&cache?revision([physicalKey(project,results,i=>inputs[i]),steps]):null;
 const reuse=key&&key===cache.key;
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
  const caps=[...new Set(steps.map(t=>zoneLimit(inputs[i],t)).filter(v=>v>0))];
  if(!caps.length)continue;
  const list=reuse?cache.options[i]:await runner.run(i,multi?{...inputs[i],zoneCaps:caps}:
   reserve.value?{...inputs[i],zoneCap:caps[0]}:inputs[i]);
  check();
  if(!Array.isArray(list))throw Error('Could not compare '+q.name+'. Reopen Irrigation and try again.');
  options[i]=list.filter(a=>eligible(p,a,inputs[i],goal,steps[0])).map(a=>({...a,basis:p.basis}));
 }
 check();
 if(key&&!reuse){cache.key=key;cache.options=options;}
 return {project,book,results,plans,inputs,order,goal,policy,reserve,steps,active,check,progress,options};
}
function makeReport({project,plans,results,order,inputs,options,goal,policy,reserve},choice){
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

export async function optimizeLots(args){
 const ctx=await prepare(args,false);
 const choice=await choosePlans({...ctx,progress:(i,n)=>ctx.progress('Pricing the community order',i,n,'Checking packs, discounts and installation')});
 ctx.check();
 return makeReport(ctx,choice);
}

function scenario(ctx,reserve,choice,held){
 const {plans,order}=choice,flows=[];
 plans.forEach((p,i)=>{if(!p.error)flows.push(spare(ctx.inputs[i],p));});
 return {reserve,held,installed:order.installed,materials:order.delivered,labor:order.labor,equipment:order.equipment,
  zones:plans.reduce((n,p)=>n+(p.zones||0),0),minFlow:Math.min(...flows),average:flows.reduce((a,b)=>a+b,0)/flows.length};
}
// One common pool for all policies. A layout found with a tighter circuit
// split is also eligible at a lower reserve when its actual peak qualifies.
export async function compareReserves(args){
 const budget=allowanceFor(args.project);
 if(allowanceError(budget))throw Error(allowanceError(budget));
 const ctx=await prepare(args,true);
 const {project,steps,plans,inputs,reserve,active,progress,check}=ctx;
 const scenarios=[];
 let minimumOptions,minimumChoice;
 for(const [i,step] of steps.entries()){
  check();
  const options=ctx.options.map((list,j)=>list.filter(p=>p.peak<=zoneLimit(inputs[j],step)));
  const held=plans.filter((p,j)=>!p.error&&!options[j].length).length;
  const floor=sameReserve(step,reserve);
  if(held&&!floor){scenarios.push({reserve:step,held});continue;}
  const update=()=>progress('Pricing reserve options',i,steps.length,reserveName(step)+' · Materials, labor and equipment');
  update();
  let choice;
  try{choice=await choosePlans({...ctx,options,progress:update});}
  catch(e){
   check();
   if(floor||!e.message?.includes('selected supplier bid cannot price'))throw e;
   scenarios.push({reserve:step,unpriced:true});continue;
  }
  if(floor){minimumOptions=options;minimumChoice=choice;}
  scenarios.push(scenario(ctx,step,choice,held));
 }
 check();
 const narrowed={...ctx,options:minimumOptions};
 const minimum=makeReport(narrowed,minimumChoice);
 const picked=minimum.unresolved.length?minimumChoice:await hybridOrder({...narrowed,choice:minimumChoice,budget});
 check();
 if(budget!==allowanceFor(project))throw Error('The extra cost limit changed. Run the comparison again.');
 const hybrid=makeReport(narrowed,picked);
 for(const r of [minimum,hybrid]){
  const kind=r===minimum?'minimum':'hybrid';
  for(const row of r.rows)if(row.after){
   const i=row.i;
   row.minimum=minimum.rows[i].after;
   const rec=r.policy.optimization.records[parcelID(ctx.results[i])];
   rec.minimum=row.minimum;
   if(row.after.drawingID!==row.minimum.drawingID)rec.minimumRecipe=minimumChoice.plans[i].recipe;
  }
  if(!checkBudget(r.rows,budget,kind==='hybrid'))throw Error('The final order exceeds the allowance. Review the shared material prices.');
  r.study={version:1,kind,budget,reserve,scenarios,stats:studyStats(r.rows,inputs,reserve),
   hybrid:scenario(ctx,reserve,picked,hybrid.unresolved.length)};
  r.policy.optimization.study=r.study;
 }
 minimum.study.benefit=hybrid.study.benefit=hybrid.study.stats;
 return {minimum,hybrid};
}

// Replay from precisely the compact record that will be saved. A changed drawing,
// a different set of lots or a single unreconciled cent prevents a commit.
export async function verifyApproval({report:r,results,inputs,plans,project,order,book,runner,active=()=>true,progress=()=>{}}){
 if(!r?.n||r.approved||r.unresolved.length||!r.policy?.optimization)throw Error('Review all included lots before approval.');
 const policy=JSON.parse(JSON.stringify(r.policy)),verified=plans.slice(),baseline=plans.slice();
 const study=policy.optimization.study;
 if(!!study!==!!r.study||study&&(!studyValid(study,r.reserve,project)||r.study.kind!==study.kind||
    !checkBudget(r.rows,study.budget,study.kind==='hybrid')||!validTotal(r.rows,study)))
  throw Error('The reserve comparison changed. Preview the choices again.');
 const check=()=>{
  if(!active())throw Error('Cancelled');
  if(study&&study.budget!==allowanceFor(project)||reserveError(r.reserve)||!sameReserve(policy.optimization.reserve,r.reserve)||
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
  if(study){
   const rec=policy.optimization.records[parcelID(q)];
   const base=rec.minimum;
   if(!base||base.drawingID!==row.minimum.drawingID||base.peak!==row.minimum.peak||base.installed!==row.minimum.installed)
    throw Error('Minimum layout changed for '+q.name+'.');
   const recipe=rec.minimumRecipe??v.recipe;
   const original=rec.minimumRecipe?await runner.run(i,{...v,target:recipe.target,recipe}):p;
   check();
   if(original.error||original.drawingID!==base.drawingID||original.peak!==base.peak||p.peak>original.peak||
      !eligible(plans[i],{...original,recipe},inputs[i],r.goal,r.reserve))
    throw Error('Check the minimum layout for '+q.name+'. Run the comparison again.');
   baseline[i]=original;
  }
 }
 const exact=installed(bidOrder(verified,book,project.irrigationBids),verified,ratesFor(project));
 if(exact.error||exact.bidWarning||exact.bidId!==order.bidId||exact.priced!==order.priced||
    cents(exact.installed)!==cents(r.after.installed)||r.rows.some(({i,after})=>after&&cents(exact.lots[i].installed)!==cents(after.installed)))
  throw Error('The installed costs changed during verification. Run the comparison again.');
 if(study){
  const base=installed(bidOrder(baseline,book,project.irrigationBids),baseline,ratesFor(project));
  const mismatch=(p,l)=>['installed','delivered','labor','equipment'].some(k=>cents(p[k])!==cents(l[k]));
  if(base.error||base.bidWarning||base.bidId!==order.bidId||base.priced!==r.n||
     r.rows.some(t=>t.after&&(mismatch(t.minimum,base.lots[t.i])||mismatch(t.after,exact.lots[t.i]))))
   throw Error('The installed cost comparison changed. Check the current prices.');
 }
 policy.optimization.at=new Date().toISOString();
 return {policy,plans:verified};
}
