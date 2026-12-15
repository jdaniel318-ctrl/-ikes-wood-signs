import {checkHome,findPlacement,frontAngle,frontClearance,placementKind,betterPlacement,ready} from './takeoff-setbacks.mjs?v=planintake6';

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
  const places=Math.abs(v-1)<.005&&Math.abs(v-1)>1e-6?4:2;
  return k+' '+Math.max(0,v).toFixed(places)+' ft';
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
 return {results,reason,saved,savedCheck,savedOption,approvedChoice,angle};
}
export function nearestClear(review,requested){
 let best=null,distance=Infinity,widthGap=Infinity;
 for(const option of review.results){
  if(option.status!=='clear'||option.id===requested.id)continue;
  const dw=Math.abs(option.width-requested.width),dd=option.depth-requested.depth;
  const next=dw*dw+dd*dd;
  if(next<distance||(next===distance&&dw<widthGap)){
   best=option;distance=next;widthGap=dw;
  }
 }
 return best;
}
const bySize=(a,b)=>b.width*b.depth-a.width*a.depth||b.width-a.width;
export function largestClear(review){
 return review.results.filter(r=>r.status==='clear').sort(bySize)[0]||null;
}
export function resolveChoice(review,preferred='',manual=false){
 const ranked=[...review.results].sort(bySize);
 const explicit=ranked.find(r=>r.id===preferred);
 const requested=manual?review.savedOption:explicit||review.approvedChoice||ranked[0]||review.savedOption||null;
 if(!requested)return {drawing:null,requested,offer:null,explanation:''};
 const candidates=[requested,...ranked.filter(r=>r!==requested)];
 const skipped=[];
 for(const entry of candidates){
  if(entry.status==='clear'||entry.status==='approved'){
   return {drawing:entry,requested,offer:null,explanation:skipped.join(' ')};
  }
  if(entry.kind==='deeper'&&!entry.declined){
   return {drawing:null,requested,offer:entry,explanation:'Deeper placement meets the side and rear buffers. Approve it or decline to consider the next model.'};
  }
  if(entry.declined)skipped.push(entry.label+' deeper placement declined.');
  else if(!entry.home)skipped.push(entry.label+' had no placement in the search.');
  else{
   const limited=entry.otherMargin<1-1e-6?entry.otherRole.toLowerCase()+' '+Math.max(0,entry.otherMargin).toFixed(2)+' ft':'front '+Math.max(0,entry.frontMargin).toFixed(2)+' ft';
   skipped.push(entry.label+' needs approval ('+limited+'). No deeper placement met all buffers in the search.');
  }
 }
 return {drawing:null,requested,offer:null,explanation:'No house available without an exception.'};
}
export function largestLabel(review){
 const largest=largestClear(review);
 return largest?'Largest without approval · '+largest.label+' · '+size(largest):'No tested model clears all automatic-fit buffers.';
}
export function choiceTitle(choice){
 if(choice.offer)return 'Proposed deeper · '+choice.offer.label+' · '+size(choice.offer);
 if(choice.drawing)return 'Shown · '+choice.drawing.label+' · '+size(choice.drawing)+(choice.drawing.status==='approved'?' · approved exception':'');
 return 'No house shown';
}
export function selectDrawing(review,models,preferred=''){
 return resolveChoice(review,preferred).drawing;
}
export function lotRows(project){
 return project.sheets.flatMap((sheet,sheetIndex)=>(sheet.lots||[]).map((lot,lotIndex)=>({sheetIndex,lotIndex,lot,scale:sheet.scale})));
}
