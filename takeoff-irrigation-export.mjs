// The job total is based on one current quantity estimate per parcel. Sales variants
// are intentionally excluded from the loop so a second offer cannot double a lot.
import {productionZip} from './takeoff-pdf-zip.mjs?v=r73';
import {file,planFile,lotFile} from './takeoff-irrigation.mjs?v=r76';
import {planIrrigation,defaults,bounds} from './takeoff-irrigation-model.mjs?v=r76';
import {normalizeBook} from './takeoff-irrigation-prices.mjs?v=r76';
import {bidOrder} from './takeoff-irrigation-bids.mjs?v=r76';
import {summarizePlan,installed,ratesFor,homeLabel} from './takeoff-irrigation-install.mjs?v=r76';
import {costRows,installationRows,shoppingRows} from './takeoff-irrigation-cost-file.mjs?v=r76';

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
 const store=project.lotIrrigation;
 const saved=new Map(store?.version===1&&Array.isArray(store.lots)?store.lots.filter(r=>typeof r?.key==='string').map(r=>[r.key,r]):[]);
 function load(i){
  const record=saved.get(rows[i]?.key);
  if(!record)return {};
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
  return input;
 }
 function save(i,values){
  const key=rows[i]?.key;
  if(!key||!values||results[i].status==='hold')return false;
  saved.set(key,{key,values,...(locations.some(k=>values[k])?{frame:frame(results[i])}:{})});
  project.lotIrrigation={version:1,lots:[...saved.values()]};
  changed();return true;
 }
 return {load,save};
}
export async function communityFile({button,project,results,current,values,pack,load,valid,line,download}){
 const d=button.closest('dialog');
 if(!d?.open||!valid()||button.disabled||button.dataset.busy)return;
 const alive=()=>valid()&&button.isConnected&&d.open;
 const label=button.textContent,targets=[...d.querySelectorAll('.ip-nav,.ir-header,.ir-grid,.ir-foot')];
 const status=d.querySelector('[data-ir=status]');
 const initial=status.textContent;
 button.dataset.busy='true';button.disabled=true;
 for(const t of targets)t.inert=true;
 let complete='';
 try{
  const archive=pack?productionZip():null;
  const totals=new Map(),lots=[],detail=[],plans=[],singles=[];
  const book=normalizeBook(project.irrigationPrices);
  let included=0;
  for(let i=0;i<results.length;i++){
   if(!alive())return;
   button.textContent=(i+1)+' / '+results.length;
   if(i%2===0)await new Promise(done=>setTimeout(done,8));
   if(!alive())return;
   const q=results[i],input=i===current?values:load(i),s={...defaults,...input};
   const basis=i===current?'Current draft':input.gpm?'Saved':'Example';
   const id=[q.code,q.name,homeLabel(q),q.plan?(q.reverse?'Reverse':'Per plan'):'',q.garage,q.plan?(q.porch?'Yes':'No'):''];
   let plan;
   try{plan=planIrrigation(q,s);}catch{plan={error:'Unable to calculate. Check lot geometry.'};}
   // Retain just the takeoff, never the entire community's drawing geometry.
   plans.push({...summarizePlan(plan),basis});
   if(plan.error){
    lots.push(line(...id,'Skipped',basis,...Array(16).fill(''),[q.reason,plan.error].filter(Boolean).join(' ')));
    continue;
   }
   if(archive){
    const base=String(i+1).padStart(3,'0')+'-'+file(project,q).slice(0,136);
    archive.add(base+'.svg',await planFile(project,q,plan,s).arrayBuffer());
    singles.push({base,q,plan:{...plan,gaps:[],beds:[]},s,i});
   }
   included++;
   lots.push(line(...id,q.status==='review'?'Included · review':'Included',basis,
    s.radius,s.gpm,s.flow,s.waste,s.source?'Placed':'Assumed',plan.source[0],plan.source[1],
    plan.area,plan.coverage,plan.heads.length,plan.zones.length,s.bed,plan.bedSF,s.target,plan.overlap,plan.unreached,[...new Set([q.reason,...plan.warnings].filter(Boolean))].join(' ')));
   for(const {name,qty,unit,note} of plan.materials){
    const key=JSON.stringify([name,unit]);
    const m=totals.get(key)||{name,unit,qty:0,lots:0};
    m.qty+=qty;m.lots++;totals.set(key,m);
    detail.push(line(...id,name,qty,unit,note));
   }
  }
  const header=['Sheet','Lot','House','Orientation','Garage','Optional porch'];
  const prices=installed(bidOrder(plans,book,project.irrigationBids),plans,ratesFor(project));
  const csv=[line('AcornDoor · Irrigation takeoff',project.name),line('Lots included',included,'Skipped',results.length-included),
   line('Production draft. One current estimate per lot. Includes review lots and per-lot pipe allowances.'),
   line('Sod only. Check the front planting strip width on each lot. Gaps and multiple arcs are sampled, not a watering schedule.'),
   line('Flow reserves the stated full-circle GPM by arc for every throw. Check actual nozzles and matched precipitation.'),
   line('Confirm supply, usable flow, pressure loss, pipe sizes, fittings, routing and local backflow requirements before ordering.'),
   line('Totals group like items. Check each lot for nozzle throws, controller stations, valve counts and field checks.'),'',
   ...costRows(project,results,plans,prices.bidBook||book,prices,line),'',
   line('Material','Total','Unit','Lots'),...[...totals.values()].map(m=>line(m.name,m.qty,m.unit,m.lots)),'',
   line(...header,'Estimate','Inputs','Max throw (ft)','Usable flow (GPM)','360° flow (GPM)','Pipe waste (%)','Supply','Supply X (ft)','Supply Y (ft)','Sod target (sq ft)','Sampled sod reach (%)','Heads','Zones','Front planting strip (ft)','Beds excluded (sq ft)','Target zones','Multiple arcs (%)','Unreached sod (sq ft)','Review notes'),...lots,'',
   line(...header,'Material','Quantity','Unit','Basis'),...detail];
  if(!alive())return;
  const name=String(project.name||'AcornDoor').replace(/[^a-z0-9_-]+/gi,'-').slice(0,75);
  const totalsFile=new Blob(['\uFEFF'+csv.join('\r\n')],{type:'text/csv;charset=utf-8'});
  if(archive){
   archive.add('000-Community-takeoff.csv',await totalsFile.arrayBuffer());
   const table=rows=>new TextEncoder().encode('\uFEFF'+rows.join('\r\n')).buffer;
   archive.add('001-Total-materials.csv',table(shoppingRows(prices,plans,line)));
   archive.add('002-Installed-by-lot.csv',table(installationRows(results,plans,prices,line)));
   for(const {base,q,plan,s,i} of singles){
    if(!alive())return;
    archive.add(base+'.csv',await lotFile(project,q,plan,s,{order:prices,i}).arrayBuffer());
   }
   if(alive())download(name+'-Irrigation-Production.zip',archive.finish());
  }else download(name+'-Irrigation-All-lots.csv',totalsFile);
  complete=included+' lots included · '+(results.length-included)+' skipped';
  const unpriced=included-prices.lots.filter(r=>!r.error&&Number.isFinite(r.total)).length;
  if(unpriced>0)complete+=' · '+unpriced+' included without pricing';
 }catch{complete='Could not export. Try Lot CSV.';}
 finally{
  for(const t of targets)t.inert=false;
  delete button.dataset.busy;button.textContent=label;button.disabled=false;
  if(alive())status.textContent=complete?complete+(initial.startsWith('Unsaved')?' · Unsaved inputs':''):initial;
 }
}
