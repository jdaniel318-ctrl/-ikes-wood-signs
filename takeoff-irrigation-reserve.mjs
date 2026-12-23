// A reserve is a community optimization preference. It never changes the
// usable flow recorded on a lot, nor the heads in the comparison baseline.
import {defaults} from './takeoff-irrigation-model.mjs?v=r83';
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

// Dollars are kept separate from the physical reserve and never sent to workers.
export const allowanceFor=p=>p.irrigationAllowance??0;
export const allowanceError=n=>Number.isFinite(n)&&n>=0&&Number.isSafeInteger(Math.round(n*100))&&
 Math.round(n*100)/100===n?'':'Enter a nonnegative amount in dollars with up to two decimal places.';
export function reserveSteps(min){
 const percent=min.unit==='percent',tick=percent?5:.5;
 const steps=[0,1,2,3,4].map(x=>x*tick);
 // Include the exact custom minimum and two progressively tighter choices,
 // including when the minimum already exceeds the standard presets.
 for(const n of [0,1,2])steps.push(Math.round((min.value+n*tick)*100)/100);
 return [...new Set(steps)].sort((a,b)=>a-b).map(value=>({unit:min.unit,value})).filter(r=>!reserveError(r));
}

// Private community preferences. A blank floor leaves the savings test off.
export const defaultValue=Object.freeze({target:4,rate:20,floor:null});
export const valueFor=p=>p.irrigationValue??defaultValue;
export const sameValue=(a,b)=>!!a&&!!b&&a.target===b.target&&a.rate===b.rate&&a.floor===b.floor;
export function valueError(v){
 if(!Number.isInteger(v?.target)||v.target<1||v.target>20)return 'Set a whole average zone goal from 1 to 20.';
 if(allowanceError(v.rate)||v.rate>1000000)return 'Enter a value from $0 to $1,000,000 per added GPM, with up to two decimals.';
 if(v.floor!==null&&allowanceError(v.floor))return 'Enter a nonnegative community savings amount with up to two decimals, or leave it blank.';
 return '';
}
