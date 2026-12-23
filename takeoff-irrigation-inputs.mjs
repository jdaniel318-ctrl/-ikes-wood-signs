import {bounds} from './takeoff-irrigation-model.mjs?v=r80a';
import {withYard,yardFor,parcelID} from './takeoff-irrigation-policy.mjs?v=r80a';

// A picked supply is expressed in the lot estimate's local drawing frame.
// Invalidate it if the orientation or mapped surfaces change.
function legacyFrame(q){
 return JSON.stringify([q.boundary,q.parts?.map(p=>p.points),q.drive,q.walks,q.sidewalks],
   (_,v)=>typeof v==='number'?+v.toFixed(4):v);
}
function frame(q){
 return JSON.stringify([legacyFrame(q),q.plan,q.foundation,q.garage,q.reverse,q.porch,q.parts?.map(p=>p.kind)]);
}
const locations=['source','manifold','controller'];
export function lotInputs(project,rows,results,changed){
 let store,saved;
 function sync(){
  if(saved&&store===project.lotIrrigation)return;
  store=project.lotIrrigation;
  saved=new Map(store?.version===1&&Array.isArray(store.lots)?store.lots.filter(r=>typeof r?.key==='string').map(r=>[r.key,r]):[]);
 }
 function load(i){
  sync();
  const record=saved.get(rows[i]?.key);
  if(!record)return withYard(results[i],{},yardFor(project));
  const input={};
  for(const [k,[min,max]] of Object.entries(bounds)){
   const v=record.values?.[k];
   if(Number.isFinite(v)&&v>=min&&v<=max)input[k]=v;
  }
  const q=results[i];
  const match=record.frame===frame(q);
  const legacy=!match&&!q.irrigationOverride&&!q.irrigationNotice&&record.frame===legacyFrame(q);
  for(const k of locations){
   const point=record.values?.[k];
   if((match||legacy&&k==='source')&&Array.isArray(point)&&point.length===2&&point.every(Number.isFinite))input[k]=point.slice();
  }
  if(Number.isInteger(input.target))input.customTarget=input.target;
  return withYard(q,input,yardFor(project));
 }
 function save(i,values){
  const key=rows[i]?.key;
  if(!key||!values||results[i].status==='hold')return false;
  const prior=load(i),policy=yardFor(project);
  const stored=Object.fromEntries([...Object.keys(bounds),...locations].filter(k=>values[k]!=null).map(k=>[k,values[k]]));
  if(prior.recipe&&stored.target===prior.target){
   if(prior.customTarget)stored.target=prior.customTarget;else delete stored.target;
  }else if(stored.target===policy.target||(!prior.customTarget&&stored.target===prior.target))delete stored.target;
  if(prior.recipe&&!values.recipe){
   const opt=policy.optimization,id=parcelID(results[i]);
   project.irrigationYard={...policy,optimization:{...opt,records:{...opt.records,[id]:{...opt.records[id],released:true}}}};
  }
  saved.set(key,{key,values:stored,...(locations.some(k=>values[k])?{frame:frame(results[i])}:{})});
  project.lotIrrigation={version:1,lots:[...saved.values()]};
  changed();return true;
 }
 return {load,save};
}
