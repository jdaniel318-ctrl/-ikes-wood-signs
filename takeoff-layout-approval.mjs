// A clearance result is an input to the builder's review. Only a separate,
// explicit per-parcel decision makes an exact placement customer-facing.
// Keep the record on the original lot so equal lot numbers cannot collide.
const finite=Number.isFinite;
const empty=stale=>({indices:[],highlight:null,stale});
const sorted=o=>Object.keys(o||{}).sort().map(k=>[k,o[k]]);
const contract=(o,r)=>{
 const l=o.lot,y=r.lot,s=o.s;
 return JSON.stringify([o.sheetIndex,s.source,s.page,o.code,l.name,l.points,l.roles,sorted(l.rules),
  l.apex,l.through,l.needsPlanReview,s.scale,y.roles,sorted(y.rules),y.apex,y.through,r.noSlab]);
};
export function approvalStamp(o,r){
 return JSON.stringify([contract(o,r),o.lot.yardEdgesUncertain,r.lot.yardEdgesUncertain,
  !!o.s.communityNoSlab?.includes(JSON.stringify(o.lot.points)),o.s.pdfIntake?.code]);
}
export function approvalPlan(project,key){
 const model=project.customFits?.models?.find(m=>'plan.'+m.id===key)?.model;
 return JSON.stringify([model?.name,model?.parts,model?.doorWidth,model?.foundationType,project.communityFoundations?.[key]]);
}
export function currentPlacement(project,o,r){
 return !!(o&&r&&o.s&&project.sheets[o.sheetIndex]===o.s&&o.s.lots?.[o.lotIndex]===o.lot&&
  r.sheetIndex===o.sheetIndex&&r.lotIndex===o.lotIndex&&o.s.scale===r.scale&&
  o.lot.name===r.lot.name&&JSON.stringify(o.lot.points)===JSON.stringify(r.lot.points)&&
  (!r.approvalStamp||r.approvalStamp===approvalStamp(o,r)));
}
// The solver can vary in its last floating-point bits across browsers. Use
// sub-millimetre coordinate precision. Neither pricing nor a private pick
// is part of the geometry that the customer sees.
const rounded=(_,v)=>typeof v==='number'?+v.toFixed(6):v;
// Only a measured shortfall against the preferred buffer can qualify.
// Evaluate the actual distances, never the rounded measurements printed
// on a plan. Ignore floating point noise smaller than one billionth of a foot.
export function tightCandidate(a){
 const c=a?.candidate,t=c?.t,fit=t?.fit,access=t?.access,q=a?.q;
 return !!(c?.usable&&c.parcelLabel!=='mismatch'&&!c.lot?.yardEdgesUncertain&&
  t?.state==='tight'&&t.geometry?.state==='tight'&&c.reason===t.geometry.reason&&
  fit?.fits&&fit.inLot&&finite(fit.margin)&&fit.margin>=-1e-9&&fit.rows?.some(y=>y.role==='front')&&
  fit.rows.every(y=>[y.distance,y.setback,y.clearance].every(finite)&&y.setback>=0&&
    y.distance>=y.setback-1e-9&&y.clearance>=-1e-9)&&
  access?.status==='clear'&&access.drive?.length&&!access.blocked&&!access.uncertainFront&&
  !access.water?.length&&!access.hits?.length&&!access.near?.length&&
  ['review','fit'].includes(q?.status)&&q.siteIssues?.length===0&&Array.isArray(q.estimateNotes));
}
function layoutKey(project,a){
 if(!a||!project.communityOfferedPlans?.includes(a.key))return null;
 if(a.tightEligible){
  if(!tightCandidate(a))return null;
 }else if(a.status!=='fit'||a.q?.status!=='fit'||a.candidate?.t?.state==='tight')return null;
 const {q,candidate:c}=a,fit=c?.t?.fit,pose=c?.t?.pose;
 if(c?.approvalPlan&&c.approvalPlan!==approvalPlan(project,a.key))return null;
 if(!pose||!fit?.fits||!fit.inLot||c.parcelLabel==='mismatch'||!c.usable||
  !q.parts?.length||!q.drive?.length||![q.houseSF,q.driveSF,q.walkSF,q.sodSF,q.orderSF,q.crossSF,q.publicSF].every(finite))return null;
 const model=c.model;
 return JSON.stringify([a.key,a.plan,a.foundation,a.reverse,a.porch,a.garage,
  model.doorWidth,model.parts.map(p=>[p.kind,p.x,p.y,p.w,p.d]),pose.origin,pose.angle,
  fit.rows.map(x=>[x.role,x.distance,x.setback]),sorted(q.settings),
  q.drive,q.walks,q.houseSF,q.driveSF,q.walkSF,q.sodSF,q.orderSF,q.crossSF,q.publicSF,
  // An exception cannot be inherited from a clear approval. Preserve
  // exact R67–69 keys for clear layouts and bind any cautions to the waiver.
  ...(a.tightEligible?['tight-v1',q.estimateNotes]:[])],rounded);
}
export function validDecision(v){
 return !!(v&&v.version===1&&typeof v.lot==='string'&&v.lot.length>0&&v.lot.length<=300000&&
  Array.isArray(v.layouts)&&v.layouts.length>0&&v.layouts.length<=4096&&
  v.layouts.every(s=>typeof s==='string'&&s.length>0&&s.length<=300000)&&
  new Set(v.layouts).size===v.layouts.length&&
  (v.highlight===null||Number.isInteger(v.highlight)&&v.highlight>=0&&v.highlight<v.layouts.length));
}
export function approvalsFor(project,o,r,all){
 const v=o?.lot?.customerLayouts;
 if(!v)return empty(0);
 if(!validDecision(v))return empty(1);
 if(!currentPlacement(project,o,r)||r.parcelLabel==='mismatch'||contract(o,r)!==v.lot)return empty(v.layouts.length);
 const map=new Map();
 all.forEach((a,i)=>{
  const key=layoutKey(project,a);
  if(key)map.set(key,map.has(key)?null:i);
 });
 const indices=[],highlight=v.highlight===null?null:map.get(v.layouts[v.highlight])??null;
 for(const k of v.layouts){
  const i=map.get(k);
  if(Number.isInteger(i))indices.push(i);
 }
 return {indices,highlight,stale:v.layouts.length-indices.length};
}
// Build a decision without writing it. Individual and batch approvals use
// the same geometry keys, validation and rules for retaining tight fits.
function decisionFor(project,o,r,all,indices,highlight=null,confirmedTightIndices=[]){
 if(!currentPlacement(project,o,r)||!Array.isArray(indices)||new Set(indices).size!==indices.length||
  !indices.every(i=>Number.isInteger(i)&&i>=0&&i<all.length)||
  (highlight!==null&&!indices.includes(highlight)))return false;
 if(!Array.isArray(confirmedTightIndices)||new Set(confirmedTightIndices).size!==confirmedTightIndices.length||
  !confirmedTightIndices.every(i=>indices.includes(i)&&all[i]?.tightEligible))return false;
 if(!indices.length)return o.lot.customerLayouts?null:false;
 if(r.parcelLabel==='mismatch')return false;
 const keys=all.map(a=>layoutKey(project,a)),layouts=indices.map(i=>keys[i]);
 if(layouts.some(k=>!k||keys.indexOf(k)!==keys.lastIndexOf(k)))return false;
 // Rechecking a retained exception is automatic. A new or changed
 // exception needs a separate, explicit confirmation of that exact variant.
 const prior=approvalsFor(project,o,r,all).indices;
 if(indices.some(i=>all[i].tightEligible&&!prior.includes(i)&&!confirmedTightIndices.includes(i)))return false;
 const v={version:1,lot:contract(o,r),layouts,highlight:highlight===null?null:indices.indexOf(highlight)};
 return validDecision(v)?v:false;
}
// An empty list explicitly withdraws this lot.
export function approveFor(project,o,...args){
 const v=decisionFor(project,o,...args);
 if(v===false)return false;
 const lot=o.lot;
 if(v===null)delete lot.customerLayouts;
 else lot.customerLayouts=v;
 return true;
}

// Match placements across parcels by plan identity and exact options. Pose
// and quantities remain specific to each lot's persisted approval.
export function variantKey(a){
 return a?.key?JSON.stringify([a.key,a.plan,a.foundation,a.reverse,a.porch,a.garage]):'';
}
// Keep the same precision on a single-lot review and a shared review.
// Only limiting yards are grouped. A longer backyard with the same rear
// requirement does not change a side clearance review.
export const formatClearance=n=>!finite(n)?'—':Math.abs(n)<1e-6?'0.00':Math.abs(n)<.005?(n<0?'−':'')+'<0.01':n.toFixed(Math.abs(Math.abs(n)-.5)<.005&&Math.abs(Math.abs(n)-.5)>1e-6?3:2);
export function tightLines(fit){
 const groups=new Map();
 for(const y of fit.rows){
  const front=y.role==='front';
  if(front?y.clearance>.500001&&y.clearance<=1.000001:y.clearance>=.999999)continue;
  const text=formatClearance(y.distance)+' ft from the line, '+Number(y.setback.toFixed(5))+' ft setback, '+
   formatClearance(Math.max(0,y.clearance))+' ft extra ('+(front?'0.5–1':'1')+' ft target).';
  if(groups.get(text)==='Side A'&&y.role==='b')groups.set(text,'Both sides');
  else groups.set(text,[groups.get(text),y.label].filter(Boolean).join(' and '));
 }
 return Array.from(groups,([text,label])=>label+' · '+text);
}

// The confidence check applies to the screened parcel. The raw plan may
// have preliminary edges which the road and lot layers resolved together.
function measuredSetbacks(r,fit){
 const lot=r.lot,roles=lot.roles;
 if(lot.needsPlanReview||!Array.isArray(roles)||roles.length!==lot.points.length||
   !roles.includes('front')||(!roles.includes('rear')&&lot.apex==null&&!lot.through)||
   !fit?.inLot||!fit.fits||!finite(fit.margin)||fit.margin<0||!Array.isArray(fit.rows))return false;
 const seen=new Set();
 for(const y of fit.rows){
  const role=y.role==='other'?'front':y.role==='apex'?'rear':y.role;
  if(!['front','rear','street','a','b'].includes(role)||seen.has(y.role)||
    ![y.setback,y.distance,y.clearance].every(finite)||y.setback<0||y.setback!==lot.rules?.[role]||
    y.distance<y.setback||y.clearance<0||Math.abs(y.distance-y.setback-y.clearance)>1e-9)return false;
  seen.add(y.role);
 }
 return roles.every(role=>seen.has(role))&&(lot.apex==null||seen.has('apex'))&&(!lot.through||seen.has('other'));
}

function reviewFor(o,r,a,key,variant,index){
 const {model,t}=a.candidate,{fit}=t;
 const lines=tightLines(fit),notes=[...new Set(a.q.estimateNotes)].sort();
 if(!lines.length)return null;
 if(o.lot.needsPlanReview)notes.unshift('Preliminary lot lines. Check against the plat.');
 const requirements=fit.rows.map(y=>[y.role,y.setback]);
 const group=JSON.stringify([variant,model.doorWidth,model.parts.map(p=>[p.kind,p.x,p.y,p.w,p.d]),
   requirements,lines,notes]);
 // The receipt is private to the open review. Include unrounded measurements
 // and the original parcel, so two lots in a group cannot exchange receipts.
 const token=JSON.stringify([group,o.sheetIndex,o.lotIndex,index,approvalStamp(o,r),
  key,t.pose.origin,t.pose.angle,fit.rows.map(y=>[y.role,y.distance,y.setback]),o.lot.customerLayouts]);
 return {group,token,minimum:Math.min(...fit.rows.map(y=>y.clearance)),lines,notes};
}

export function batchDecision(project,o,r,all,index,status,locked,previous,tightToken){
 const skip=reason=>({eligible:false,approved:false,reason});
 if(status!=='available')return skip(status==='reserved'?'Reserved':'Sold');
 if(locked||o.s.communityChoices?.[JSON.stringify(o.lot.points)])return skip('Customer choice recorded');
 const prior=approvalsFor(project,o,r,all);
 if(prior.stale)return skip('Review stale approvals');
 if(prior.indices.includes(index))return {eligible:false,approved:true,reason:'Already approved'};
 if(!currentPlacement(project,o,r)||r.parcelLabel==='mismatch'||r.lot.yardEdgesUncertain)return skip('Unconfirmed lot');
 const a=Number.isInteger(index)&&index>=0&&all[index],variant=variantKey(a);
 if(!variant||!project.communityOfferedPlans?.includes(a.key))return skip('Placement unavailable');
 if(all.filter(b=>variantKey(b)===variant).length!==1)return skip('Check duplicate placements');
 if(!a.tightEligible&&(a.candidate?.t?.state!=='fits'||a.status!=='fit'||a.q?.status!=='fit'))return skip(a.reason||'Check placement');
 if(!measuredSetbacks(r,a.candidate?.t?.fit))return skip('Check setback measurements');
 const key=layoutKey(project,a);
 if(!key||(a!==previous&&key!==layoutKey(project,previous)))return skip('Placement changed');
 const tight=a.tightEligible?reviewFor(o,r,a,key,variant,index):null;
 if(a.tightEligible&&!tight)return skip('Review tight fit');
 if(tightToken!==undefined&&tightToken!==tight?.token)return skip('Placement changed');
 const decision=decisionFor(project,o,r,all,[...prior.indices,index],prior.highlight,tight?[index]:[]);
 if(!decision)return skip('Check placement');
 // Listing eligible lots must never grant an approval without confirmation.
 return {eligible:true,approved:false,reason:'',decision:tight&&!tightToken?null:decision,variant,tight};
}

