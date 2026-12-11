import {checkHome,findPlacement,frontAngle,frontScore,inFrontBand,ready} from './takeoff-setbacks.mjs?v=frontband1';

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
 const savedCheck=!reason&&lot.home?checkHome(lot,lot.home,scale):null;
 const saved=savedCheck?.fits?lot.home:null;
 const angle=frontAngle(lot);
 const tested=new Map();
 const results=models.map(model=>{
  const key=model.width+'x'+model.depth;
  if(!tested.has(key)){
   const savedMatch=saved&&saved.width===model.width&&saved.depth===model.depth;
   let home=savedMatch?saved:null,check=home?savedCheck:null;
   // Keep a manual placement within the requested band. Otherwise search for
   // a preferred preview without changing the saved footprint on the lot.
   if(!reason&&!(home&&inFrontBand(check.frontMargin))){
    const turns=allowTurns?[0,-5,5,-10,10]:[0];
    const angles=turns.map(turn=>Math.round((angle+turn)*10)/10);
    if(savedMatch&&!angles.includes(saved.angle))angles.push(saved.angle);
    for(const rotation of angles){
     const candidate=findPlacement(lot,{width:model.width,depth:model.depth,angle:rotation},scale);
     if(!candidate)continue;
     const next=checkHome(lot,candidate,scale);
     if(!check||frontScore(next.frontMargin)<frontScore(check.frontMargin)-1e-6){home=candidate;check=next;}
     if(check&&frontScore(check.frontMargin)<=1e-6)break;
    }
   }
   tested.set(key,{home,margin:check?.margin,role:check?.role,frontMargin:check?.frontMargin,
    otherMargin:check?.otherMargin,otherRole:check?.otherRole,fromSaved:!!home&&home===saved});

  }
  return {id:model.id,...tested.get(key)};
 });
 return {results,reason,saved,savedCheck,angle};
}
export function selectDrawing(result,models,preferred=''){
 const pick=r=>({home:r.home,label:models.find(m=>m.id===r.id).name,frontMargin:r.frontMargin,margin:r.margin,role:r.role});
 const preferredFit=result.results.find(r=>r.id===preferred&&r.home);
 if(preferredFit)return pick(preferredFit);
 if(result.saved){
  const match=result.results.find(r=>r.home&&r.home.width===result.saved.width&&r.home.depth===result.saved.depth);
  return match?pick(match):{home:result.saved,label:'Saved footprint',frontMargin:result.savedCheck.frontMargin};
 }
 const first=result.results.find(r=>r.home);
 return first?pick(first):null;
}
export function lotRows(project){
 return project.sheets.flatMap((sheet,sheetIndex)=>(sheet.lots||[]).map((lot,lotIndex)=>({sheetIndex,lotIndex,lot,scale:sheet.scale})));
}
