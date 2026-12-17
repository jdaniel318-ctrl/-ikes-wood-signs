// importCY is the compacted shortfall. exportCY is excavation in bank yards.
// Only the corresponding loose volumes cross the gate. Neither factor changes
// usable cut or its in-place yield, which have already been accounted for.
export const haulDefaults=()=>({looseIn:1.25,looseOut:1.20,loadIn:16,loadOut:16});
export const haulKeys=Object.keys(haulDefaults());
export function haulVolumes(balance,settings){
 for(const [key,label,max] of [['looseIn','loose yards per compacted yard',10],['looseOut','loose yards per bank yard',10],['loadIn','inbound truck capacity',500],['loadOut','outbound truck capacity',500]]){
  const v=settings[key];
  if(!Number.isFinite(v)||v<.01||v>max)throw Error('Enter '+label+' between 0.01 and '+max+'.');
 }
 if(![balance.importCY,balance.exportCY].every(v=>Number.isFinite(v)&&v>=0))throw Error('Check the fill deficit and cut surplus.');
 const inLCY=balance.importCY*settings.looseIn,outLCY=balance.exportCY*settings.looseOut;
 // Remove floating point noise at exact truck capacities before rounding up.
 const loads=(v,cap)=>{const q=v/cap;return q===0?0:Math.max(1,Math.ceil(q-Number.EPSILON*16*Math.max(q,1)));};
 return {inLCY,outLCY,inLoads:loads(inLCY,settings.loadIn),outLoads:loads(outLCY,settings.loadOut)};
}
export const exampleHaul=o=>haulKeys.every(k=>o[k]===haulDefaults()[k]);
export function haulRows(o,m){
 const t=haulVolumes(m,o);
 return [
  ['Trucking',exampleHaul(o)?'Example factors and capacities':'Editable assumptions','Verify factors and effective payloads. Loads rounded up per direction.'],
  ['Direction','Loose CY','Loads','Loose CY per load','Loose CY per source CY','Source basis'],
  ['Bring in',t.inLCY.toFixed(3),t.inLoads,o.loadIn,o.looseIn,'Fill deficit after compaction'],
  ['Haul off',t.outLCY.toFixed(3),t.outLoads,o.loadOut,o.looseOut,'Bank volume leaving site']
 ];
}
