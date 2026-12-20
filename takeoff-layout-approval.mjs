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
function current(project,o,r){
 return !!(o&&r&&o.s&&project.sheets[o.sheetIndex]===o.s&&o.s.lots?.[o.lotIndex]===o.lot&&
  r.sheetIndex===o.sheetIndex&&r.lotIndex===o.lotIndex&&o.s.scale===r.scale&&
  o.lot.name===r.lot.name&&JSON.stringify(o.lot.points)===JSON.stringify(r.lot.points));
}
// The solver can vary in its last floating-point bits across browsers. Use
// sub-millimetre coordinate precision. Neither pricing nor a private pick
// is part of the geometry that the customer sees.
const rounded=(_,v)=>typeof v==='number'?+v.toFixed(6):v;
function layoutKey(project,a){
 if(!a||a.status!=='fit'||a.q?.status!=='fit'||!project.communityOfferedPlans?.includes(a.key))return null;
 const {q,candidate:c}=a,fit=c?.t?.fit,pose=c?.t?.pose;
 if(!pose||!fit?.fits||!fit.inLot||c.parcelLabel==='mismatch'||!c.usable||
  !q.parts?.length||!q.drive?.length||![q.houseSF,q.driveSF,q.walkSF,q.sodSF,q.orderSF,q.crossSF,q.publicSF].every(finite))return null;
 const model=c.model;
 return JSON.stringify([a.key,a.plan,a.foundation,a.reverse,a.porch,a.garage,
  model.doorWidth,model.parts.map(p=>[p.kind,p.x,p.y,p.w,p.d]),pose.origin,pose.angle,
  fit.rows.map(x=>[x.role,x.distance,x.setback]),sorted(q.settings),
  q.drive,q.walks,q.houseSF,q.driveSF,q.walkSF,q.sodSF,q.orderSF,q.crossSF,q.publicSF],rounded);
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
 if(!current(project,o,r)||r.parcelLabel==='mismatch'||contract(o,r)!==v.lot)return empty(v.layouts.length);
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
// Call only with revalidated options. Commit as one change or leave every
// previous approval intact. An empty list explicitly withdraws this lot.
export function approveFor(project,o,r,all,indices,highlight=null){
 if(!current(project,o,r)||!Array.isArray(indices)||new Set(indices).size!==indices.length||
  !indices.every(i=>Number.isInteger(i)&&i>=0&&i<all.length)||
  (highlight!==null&&!indices.includes(highlight)))return false;
 if(!indices.length){
  if(!o.lot.customerLayouts)return false;
  delete o.lot.customerLayouts;return true;
 }
 if(r.parcelLabel==='mismatch')return false;
 const keys=all.map(a=>layoutKey(project,a)),layouts=indices.map(i=>keys[i]);
 if(layouts.some(k=>!k||keys.indexOf(k)!==keys.lastIndexOf(k)))return false;
 const v={version:1,lot:contract(o,r),layouts,highlight:highlight===null?null:indices.indexOf(highlight)};
 if(!validDecision(v))return false;
 o.lot.customerLayouts=v;return true;
}

