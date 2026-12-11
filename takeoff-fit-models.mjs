import {checkHome,findPlacement,frontAngle,ready} from './takeoff-setbacks.mjs?v=planfit2';

export const examples=()=>[
 {id:'test-harbor',name:'Harbor · test',width:40,depth:46},
 {id:'test-cove',name:'Cove · test',width:32,depth:40},
 {id:'test-ridge',name:'Ridge · test',width:40,depth:60}
];
export function modelsOf(project){
 const models=project.housePlans??=examples();
 if(project.housePlanDefaultsVersion==null){
  const oldRidge=models.find(m=>m.id==='test-ridge'&&m.name==='Ridge · test'&&m.width===52&&m.depth===60);
  if(oldRidge)oldRidge.width=40;
  project.housePlanDefaultsVersion=2;
 }
 return models;
}
export const size=m=>m.width+' × '+m.depth+' ft';
export function validPlans(plans){
 return Array.isArray(plans)&&plans.every(m=>m&&typeof m.id==='string'&&m.id.length>0&&
  typeof m.name==='string'&&m.name.trim().length>0&&Number.isFinite(m.width)&&m.width>0&&Number.isFinite(m.depth)&&m.depth>0)&&
  new Set(plans.map(m=>m.id)).size===plans.length;
}
export function reviewLot(lot,scale,models,allowTurns=true){
 const reason=scale?ready(lot):'Set the sheet scale.';
 const saved=(!reason&&lot.home&&checkHome(lot,lot.home,scale).fits)?lot.home:null;
 const angle=frontAngle(lot);
 const tested=new Map();
 const results=models.map(model=>{
  const key=model.width+'x'+model.depth;
  if(!tested.has(key)){
   const savedMatch=saved&&saved.width===model.width&&saved.depth===model.depth;
   let home=savedMatch?saved:null;
   if(!home&&!reason){
    for(const turn of allowTurns?[0,-5,5,-10,10]:[0]){
     home=findPlacement(lot,{width:model.width,depth:model.depth,angle:Math.round((angle+turn)*10)/10},scale);
     if(home)break;
    }
   }
   const check=home?checkHome(lot,home,scale):null;
   tested.set(key,{home,margin:check?.margin,role:check?.role,fromSaved:!!savedMatch});
  }
  return {id:model.id,...tested.get(key)};
 });
 return {results,reason,saved,angle};
}
export function selectDrawing(result,models,preferred=''){
 const pick=r=>({home:r.home,label:models.find(m=>m.id===r.id).name,margin:r.margin,role:r.role});
 const preferredFit=result.results.find(r=>r.id===preferred&&r.home);
 if(preferredFit)return pick(preferredFit);
 if(result.saved){
  const match=result.results.find(r=>r.fromSaved);
  return match?pick(match):{home:result.saved,label:'Saved footprint'};
 }
 const first=result.results.find(r=>r.home);
 return first?pick(first):null;
}
export function lotRows(project){
 return project.sheets.flatMap((sheet,sheetIndex)=>(sheet.lots||[]).map((lot,lotIndex)=>({sheetIndex,lotIndex,lot,scale:sheet.scale})));
}
