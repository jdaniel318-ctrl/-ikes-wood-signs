import {checkHome,findPlacement,frontAngle,frontClearance,placementKind,betterPlacement,ready} from './takeoff-setbacks.mjs?v=lotgauge13';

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
function lotSignature(lot,scale){
 return JSON.stringify(["centered-yards-1ft",lot.name,lot.points,lot.roles,lot.apex??null,!!lot.through,
  ...['front','street','rear','a','b'].map(k=>lot.rules[k]),scale]);
}
function placementKey(entry){
 const {id,label,home}=entry;
 return JSON.stringify([id,label,home.width,home.depth,home.center,home.angle]);
}
function classify(lot,scale,entry){
 if(!entry.home)return 'unplaced';
 if(placementKind(entry)==='standard')return 'clear';
 const record=lot.frontApprovals;
 return record?.lot===lotSignature(lot,scale)&&Array.isArray(record.placements)&&
  record.placements.some(p=>p===placementKey(entry))?'approved':'pending';
}
export function savedEntry(lot,scale,check){
 if(!lot.home||!check?.fits)return null;
 const home=lot.home;
 const entry={id:null,label:'Saved footprint',width:home.width,depth:home.depth,home,...check,kind:placementKind(check)};
 entry.status=classify(lot,scale,entry);
 return entry;
}
export function setApproval(lot,scale,entry,approve){
 if(!entry?.home||!['pending','approved'].includes(classify(lot,scale,entry)))return;
 const signature=lotSignature(lot,scale),old=lot.frontApprovals;
 const records=old?.lot===signature&&Array.isArray(old.placements)?old.placements:[];
 const key=placementKey(entry),placements=records.filter(p=>p!==key);
 if(approve)placements.push(key);
 if(placements.length){
  const lastPick=approve?key:old?.chosen===key?null:old?.chosen;
  lot.frontApprovals={lot:signature,placements,chosen:lastPick??null};
 }
 else delete lot.frontApprovals;
}
export function confirmApproval(lot,entry){
 return window.confirm('Approve '+entry.label+' ('+size(entry)+') on '+lot.name+'?\n\n'+
  clearanceSummary(entry)+'. This allows this placement on the plan and in the PDF for this lot.');
}
export function clearanceSummary(entry){
 if(!entry.home)return 'No placement found';
 const yardLines=Object.entries(entry.margins||{}).filter(([k])=>k!=='Front').map(([k,v])=>{
  const near=Math.abs(v-1)<.005&&Math.abs(v-1)>1e-10;
  let value=Math.max(0,v).toFixed(near?4:2);
  if(near&&Number(value)===1)value=(v<1?'<':'>')+value;
  return k+' '+value+' ft';
 });
 return [frontClearance(entry.frontMargin).label,...yardLines].join(' · ');
}
export function declineDeeper(lot,scale,entry,decline){
 if(entry.kind!=='deeper'||entry.status!=='pending')return;
 const signature=lotSignature(lot,scale),key=placementKey(entry);
 const old=lot.deeperDecisions;
 const keys=old?.lot===signature&&Array.isArray(old.keys)?old.keys.filter(k=>k!==key):[];
 if(decline)keys.push(key);
 if(keys.length)lot.deeperDecisions={lot:signature,keys};
 else delete lot.deeperDecisions;
}
export function placementEntry(lot,scale,home,id,label){
 const check=checkHome(lot,home,scale);
 const entry={id,label,width:home.width,depth:home.depth,home,...check,kind:placementKind(check),fromSaved:true};
 entry.status=check.fits?classify(lot,scale,entry):'unplaced';
 return entry;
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
   if(!reason){
    const turns=[0];
    if(allowTurns)for(let deg=1;deg<=10;deg++)turns.push(-deg,deg);
    for(const turn of turns){
     const rotation=Math.round((angle+turn)*10)/10;
     const candidate=findPlacement(lot,{width:model.width,depth:model.depth,angle:rotation},scale);
     if(!candidate)continue;
     const next=checkHome(lot,candidate,scale);
     if(betterPlacement(next,rotation,check,home?.angle,angle)){home=candidate;check=next;}
     if(placementKind(check)==='standard'&&Math.abs(1-check.frontMargin)<1e-6)break;
    }
   }
   tested.set(key,{home,...(check||{}),kind:placementKind(check),fromSaved:!!home&&home===saved});
  }
  const entry={id:model.id,label:model.name,width:model.width,depth:model.depth,...tested.get(key)};
  entry.status=classify(lot,scale,entry);
  const decision=lot.deeperDecisions;
  entry.declined=entry.kind==='deeper'&&decision?.lot===lotSignature(lot,scale)&&
   Array.isArray(decision.keys)&&decision.keys.includes(placementKey(entry));
  return entry;
 });
 const savedOption=savedEntry(lot,scale,savedCheck);
 const approvedChoice=[...results,savedOption].find(r=>r?.status==='approved'&&placementKey(r)===lot.frontApprovals?.chosen);
 const kept=lot.keptPlacement,model=kept&&models.find(m=>m.id===kept.modelId);
 const sameSize=model&&model.width===kept.home.width&&model.depth===kept.home.depth;
 const keptEntry=kept&&!reason&&(sameSize||kept.modelId===null)
  ?placementEntry(lot,scale,kept.home,kept.modelId,kept.modelId===null&&kept.custom?'Custom':model?.name||'Saved footprint'):null;
 const keptFlag=kept&&(!keptEntry||keptEntry.status==='unplaced')?'Saved adjustment needs review after changes to the lot or house type.':'';
 return {results,reason,saved,savedCheck,savedOption,approvedChoice,angle,keptEntry,keptFlag};
}
const bySize=(a,b)=>b.width*b.depth-a.width*a.depth||b.width-a.width;
export function largestClear(review){
 return review.results.filter(r=>r.status==='clear').sort(bySize)[0]||null;
}
export function resolveChoice(review,preferred='',manual=false){
 const ranked=[...review.results].sort(bySize);
 const explicit=manual?review.savedOption:ranked.find(r=>r.id===preferred);
 const eligible=e=>e&&['clear','approved'].includes(e.status);
 const selected=eligible(review.keptEntry)?review.keptEntry:null;
 const drawing=eligible(explicit)?explicit:selected||largestClear(review);

 const flagged=ranked.filter(entry=>entry.status==='pending');
 if(explicit?.status==='pending'&&!flagged.includes(explicit))flagged.push(explicit);
 if(review.keptEntry?.status==='pending'&&!flagged.includes(review.keptEntry))flagged.push(review.keptEntry);
 const explanation=flagged.map(entry=>entry.label+' · '+size(entry)+' '+(entry.declined?'was declined':'needs approval')+' ('+
  (entry.kind==='deeper'?'deeper placement, ':'')+clearanceSummary(entry)+').').join(' ');
 return {drawing,requested:explicit||ranked[0]||null,flagged,explanation};

}
export function largestLabel(review){
 const largest=largestClear(review);
 return largest?'Largest without approval · '+largest.label+' · '+size(largest):'No tested model clears all automatic-fit buffers.';
}
export function choiceTitle(choice){
 if(choice.drawing)return 'Shown · '+choice.drawing.label+' · '+size(choice.drawing)+(choice.drawing.status==='approved'?' · approved exception':'');
 return 'No tested house clears all buffers';
}
export function selectDrawing(review,models,preferred=''){
 return resolveChoice(review,preferred).drawing;
}
export function lotRows(project){
 return project.sheets.flatMap((sheet,sheetIndex)=>(sheet.lots||[]).map((lot,lotIndex)=>({sheetIndex,lotIndex,lot,scale:sheet.scale})));
}
