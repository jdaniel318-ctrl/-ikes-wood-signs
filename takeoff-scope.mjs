import {quantities} from './takeoff-model.mjs';
import {sheetText} from './takeoff-plan-reader.mjs?v=planview11';
import {sheetIdentity} from './takeoff-sheet-identity.mjs?v=fieldbook27';

// Each scope owns its item names, metrics and source provider. IDs in older
// project backups are item-array positions and must be resolved by name.
export const sidewalkScope={
 id:'sidewalks-ramps',name:'Sidewalks & ramps',
 items:{walk:{name:'Concrete sidewalks',mode:'strip'},ramp:{name:'ADA ramps',mode:'count'},extra:{name:'Sidewalk flares and landings',mode:'area',aliases:['Ramp area outside sidewalk (plan symbols only)']}},
 metrics:[['walk','LF','Sidewalk length'],['walk','SF','Sidewalk area'],['ramp','EA','Accessible ramps']],
 readSheets:readWalkSheets
};
export const scopes=[sidewalkScope];
const norm=s=>s.trim().toLowerCase();
export function categories(project,scope){
 const names=new Map();
 for(const [key,item] of Object.entries(scope.items))for(const name of [item.name,...(item.aliases||[])])names.set(norm(name),key);
 return project.items.map(x=>names.get(norm(x.name)));
}
export function scopeTotals(project,scope,pages){
 const names=categories(project,scope), totals={}, records=[], sheets=[], seen=new Map();
 for(const s of project.sheets){
  const subtotal={}, entries=[];
  for(const m of s.marks){
   const category=names[m.item];if(!category)continue;
   // Identical geometry on another verified copy of a sheet represents the same feature.
   const page=pages?.get(s);
   if(page){
    const key=JSON.stringify([page,category,m.mode,m.points,m.width,m.depth,m.mode==='count'?null:s.scale]);
    if(seen.has(key)&&seen.get(key)!==s)continue;
    seen.set(key,s);
   }
   const q=quantities(m,s.scale);
   const r={s,m,category,q};records.push(r);entries.push(r);
   for(const [u,v] of Object.entries(q)){
    const k=category+u;
    subtotal[k]=(subtotal[k]??0)+v;totals[k]=(totals[k]??0)+v;
   }
  }
  if(entries.length)sheets.push({s,entries,subtotal});
 }
 return {totals,records,sheets};
}
// A net footprint is only additive to the strip geometry from which the walk
// was deducted. A changed width, trace, or scale needs a fresh overlap review.
function stripKey(m){return JSON.stringify([m.mode,m.width,m.points]);}
function sameWalks(marks,reference){
 const saved=marks.map(stripKey).sort(),expected=reference.map(stripKey).sort();
 return saved.length===expected.length&&saved.every((k,i)=>k===expected[i]);
}
function rampId(m){return /^R\d+(?=\s*\|)/i.exec(m.tag)?.[0].toUpperCase();}
function netMark(m){return m.mode==='area'&&(m.areaBasis==='outside-walk'||/\|\s*net area(?:\s*\(rear edge\))?$/i.test(m.tag));}
let knownTemplates=null;
export function loadConcreteBasis(){return reference();}
export function concreteBreakdown(summary){
 let complete=summary.sheets.length>0,net=0,measured=false;
 for(const {s,entries} of summary.sheets){
  const walks=entries.filter(r=>r.category==='walk').map(r=>r.m);
  const netRows=entries.filter(r=>r.category==='extra');
  const counts=entries.filter(r=>r.category==='ramp');
  const rampIds=new Set(counts.map(r=>rampId(r.m)).filter(Boolean));
  const covered=new Set();
  for(const r of netRows){
   if(!netMark(r.m)){complete=false;continue;}
   const id=rampId(r.m);if(id)covered.add(id);
   measured=true;net+=r.q.SF;
  }
  const count=counts.reduce((n,r)=>n+r.q.EA,0);
  if(!count||rampIds.size!==count||covered.size!==count||[...rampIds].some(id=>!covered.has(id)))complete=false;
  const reference=Object.values(knownTemplates||{}).find(t=>Math.abs(t.scale-s.scale)<1e-8&&sameWalks(walks,t.marks.filter(m=>m.category==='walk')));
  if(!reference){complete=false;continue;}
  // Some ramps have two disjoint net polygons. Presence of the ramp ID
  // alone cannot establish coverage of both pieces.
  const netKey=m=>JSON.stringify([rampId(m),m.points]);
  const locations=counts.map(r=>netKey(r.m)).sort(),expectedLocations=reference.marks.filter(m=>m.category==='ramp').map(netKey).sort();
  if(locations.length!==expectedLocations.length||locations.some((v,i)=>v!==expectedLocations[i]))complete=false;
  const keys=netRows.map(r=>netKey(r.m)).sort();
  const expected=reference.marks.filter(m=>m.category==='extra').map(netKey).sort();
  if(keys.length!==expected.length||keys.some((v,i)=>v!==expected[i]))complete=false;
 }
 return {net:measured?net:null,combined:complete?summary.totals.walkSF+net:null};
}
let referencePromise;
const signatureCache=new WeakMap();
async function reference(){
 if(!referencePromise)referencePromise=fetch(new URL('./takeoff-berkley-walks.json?v=fieldbook27',import.meta.url))
   .then(r=>{if(!r.ok)throw Error('The measured reference could not be loaded. Please retry.');return r.json();})
   .then(data=>(knownTemplates=data))
   .catch(e=>{referencePromise=null;throw e;});
 return referencePromise;
}
async function signature(page,ops){
 if(signatureCache.has(page))return signatureCache.get(page);
 // Cheap text test avoids processing all the other drawings in a civil set.
 const words=(await sheetText(page)).map(t=>t.str).join(' ').replace(/\s+/g,' ').toUpperCase();
 const id=words.includes('HACKBERRY')&&words.includes('SITE LAYOUT')?await sheetIdentity(page,ops):'';
 signatureCache.set(page,id);return id;
}
async function readWalkSheets(project,getDoc,getOps,progress){
 const templates=await reference(), matches=new Map();let failed=0;
 for(const [index,s] of project.sheets.entries()){
  if(project.sources[s.source].type!=='pdf')continue;
  progress(index+1,project.sheets.length);
  try{
   const doc=await getDoc(project.sources[s.source]),page=await doc.getPage(s.page);
   const id=await signature(page,getOps());if(!templates[id])continue;
   if(!matches.has(id))matches.set(id,[]);
   matches.get(id).push(s);
  }catch{failed++;}
 }
 return {matches,templates,failed};
}
export function applyMeasuredSheets(project,scope,scan){
 const cats=categories(project,scope);let added=0,conflicts=0,retained=0;
 for(const [id,copies] of scan.matches){
  const template=scan.templates[id];
  const s=copies.find(sh=>sh.marks.some(m=>cats[m.item]))||copies[0];
  if(s.scale!=null&&Math.abs(s.scale-template.scale)>template.scale*.001){conflicts++;continue;}
  for(const category of Object.keys(scope.items)){
   // Preserve a user's manual work and intentional removals. Don't count the
   // same drawing twice if the PDF also appears as an extracted sheet.
   if(copies.some(sh=>sh.takeoffSources?.[scope.id]?.[category]===id||sh.marks.some(m=>cats[m.item]===category))){retained++;continue;}
   if(category==='extra'&&!sameWalks(s.marks.filter(m=>cats[m.item]==='walk'),template.marks.filter(m=>m.category==='walk'))){conflicts++;continue;}
   const records=template.marks.filter(m=>m.category===category);
   if(!records.length)continue;
   let item=cats.indexOf(category);
   if(item<0){item=project.items.length;project.items.push({name:scope.items[category].name,mode:scope.items[category].mode,visible:true});cats.push(category);}
   for(const record of records){
    const {category:unused,...m}=record;
    s.marks.push({...m,item,points:m.points.map(p=>p.slice())});added++;
   }
   s.scale??=template.scale;
   s.takeoffSources??={};s.takeoffSources[scope.id]??={};s.takeoffSources[scope.id][category]=id;
  }
 }
 return {added,conflicts,retained};
}
