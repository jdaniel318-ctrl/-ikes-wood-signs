// A reserve is a community optimization preference. It never changes the
// usable flow recorded on a lot, nor the heads in the comparison baseline.
import {defaults} from './takeoff-irrigation-model.mjs?v=r81';
export const noReserve=Object.freeze({unit:'gpm',value:0});
export const flowLimit=v=>v.gpm??defaults.gpm;
export const reserveFor=project=>project.irrigationReserve??noReserve;
export function reserveError(r){
 if(!r||!['gpm','percent'].includes(r.unit))return 'Choose GPM or percent.';
 const max=r.unit==='percent'?99.99:100;
 if(!Number.isFinite(r.value)||r.value<0||r.value>max||Math.round(r.value*100)/100!==r.value)
  return 'Enter 0 to '+max+(r.unit==='percent'?'%':' GPM')+' with up to two decimal places.';
 return '';
}
export const sameReserve=(a,b)=>a?.unit===b?.unit&&a?.value===b?.value;
export const reserveName=r=>reserveError(r)?'Check setting':r.value+(r.unit==='percent'?'%':' GPM');
export const flowText=n=>Number.isFinite(n)?String(+n.toFixed(6)):'—';
// The route solver totals flows to six decimals. Round the cap down at
// that precision, allowing only floating point noise at exact boundaries.
export function zoneLimit(v,r=noReserve){
 const available=flowLimit(v);
 if(!r.value)return available;
 const cap=r.unit==='percent'?available*(10000-Math.round(r.value*100))/10000:available-r.value;
 return Math.max(0,Math.floor(cap*1e6+1e-7)/1e6);
}
