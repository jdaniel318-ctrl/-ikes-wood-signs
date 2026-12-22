// One policy per community. Saved site inputs and positions remain lot-specific.
import {revision} from './takeoff-irrigation-bid-data.mjs?v=r79';
import {defaults} from './takeoff-irrigation-model.mjs?v=r79';

export const yardDefaults=Object.freeze({scope:'full',rearFeet:30,target:5,reachTarget:95,balance:false});
export const yardNames={full:'Full yard',front:'Front only',sides:'Front + sides',rear:'Front + sides + rear depth'};
export const yardName=p=>p.scope==='rear'?'Front + sides + '+p.rearFeet+' ft rear':yardNames[p.scope]||'Full yard';
export const goal=p=>Number.isFinite(p?.reachTarget)?p.reachTarget:95;
export const below=p=>Number.isFinite(p?.coverage)&&p.coverage<goal(p);
export const yardError=v=>{
 if(!v||!Object.hasOwn(yardNames,v.scope))return 'Choose an irrigation area.';
 if(!Number.isInteger(v.target)||v.target<1||v.target>20)return 'Enter a whole zone target from 1 through 20.';
 if(!Number.isFinite(v.reachTarget)||v.reachTarget<80||v.reachTarget>100||Math.round(v.reachTarget*10)/10!==v.reachTarget)return 'Use a reach target from 80 to 100% with at most one decimal place.';
 if(!Number.isFinite(v.rearFeet)||v.rearFeet<0||v.rearFeet>1000)return 'Enter a rear depth between 0 and 1,000 feet.';
 return '';
};
export function yardFor(project){
 const v=project.irrigationYard;
 return v?.version===1&&!yardError(v)?v:yardDefaults;
}
// A balanced count is a routing choice for this exact house, footprint and
// supply. A change reverts to the general goal until the next preview.
export function routeKey(q,v){
 return revision([q.code,q.name,q.plan,q.foundation,q.garage,q.reverse,q.porch,q.parts?.map(a=>[a.kind,a.points]),
  q.drive,q.walks,q.sidewalks,q.boundary,v.scope,v.rearFeet,v.reachTarget,v.target,
  v.gpm??defaults.gpm,v.radius??defaults.radius,v.flow??defaults.flow,v.bed??defaults.bed,v.source,v.manifold,v.controller]);
}
export function withYard(q,values,policy,keep=true){
 const {scope,rearFeet,reachTarget,target}=policy;
 const pinned=keep&&Number.isInteger(values.customTarget)?values.customTarget:null;
 const v={...values,scope,rearFeet,reachTarget,target:pinned??target};
 delete v.layoutTarget;
 if(!pinned)delete v.customTarget;
 if(!pinned&&policy.balance&&policy.shifts){
  const n=policy.shifts[routeKey(q,v)];
  if(Number.isInteger(n)&&n>0&&n<target){v.layoutTarget=target;v.target=n;}
 }
 return v;
}
export function resetLotTargets(store){
 if(store?.version!==1||!Array.isArray(store.lots))return store;
 return {...store,lots:store.lots.map(row=>{
  if(!row?.values||!Object.hasOwn(row.values,'target'))return row;
  const values={...row.values};delete values.target;
  return {...row,values};
 })};
}
