import {yardName,goal} from './takeoff-irrigation-policy.mjs?v=r80a';
import {blankBidCSV,revision} from './takeoff-irrigation-bid-data.mjs?v=r80a';
// Installer requests are made from physical takeoffs. They never receive the
// private order, a bid, install rates, a price library or a production export.
import {quantities,quantityItems} from './takeoff-irrigation-prices.mjs?v=r80a';
import {mix,nozzleMix,homeLabel,summarizePlan} from './takeoff-irrigation-install.mjs?v=r80a';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const label=v=>String(v??'').replace(/[\u0000-\u001f\u007f]/g,' ').trim();
const fileBase=s=>label(s).replace(/[^a-z0-9_-]+/gi,'-').slice(0,75)||'Irrigation';
const num=n=>n.toLocaleString('en-US',{maximumFractionDigits:1});
const note=(...parts)=>parts.filter(Boolean).join(' · ');
const request='Supply all materials, labor and equipment for a complete irrigation installation.';
const reply='Verify quantities and site conditions. Quote the complete installation separately. List changes and exclusions.';
const physical=qty=>quantityItems.filter(r=>qty[r.id]>0).map(({id,group,name,unit})=>({id,group,name,unit,qty:qty[id]}));
const trench=p=>Math.round(p.trenchLength*1e6)/1e6;

export function installerScope({community,results,plans}){
 if(results.length!==plans.length)throw Error('Incomplete takeoff.');
 const lots=[],excluded=[],included=[],sum=Object.create(null);
 let length=0,review=0,examples=0,drafts=0;
 results.forEach((q,i)=>{
  const p=plans[i],{qty,error}=quantities(p);
  const name=label(q.name)||'Lot '+(i+1),code=label(q.code);
  if(error||q.status==='hold'||!Number.isFinite(p.trenchLength)||p.trenchLength<0){
   excluded.push({i,name,code});return;
  }
  const check=q.status==='review',example=p.basis==='Example',draft=p.basis==='Current draft';
  const lot={
   i,name,code,scope:p.scope||'full',scopeLabel:p.scopeLabel||yardName(p),rearFeet:p.rearFeet??30,target:p.target??5,
   reachTarget:goal(p),cutY:p.cutY??null,yardArea:Math.round(p.yardArea??p.area),home:label(homeLabel(q)),placement:note(q.reverse?'Reverse':'Per plan',
    q.garage?'Garage '+label(q.garage).toLowerCase():'',q.porch?'Covered porch':'No porch'),
   review:check,example,draft,items:physical(qty),trench:trench(p),
   heads:qty.body||0,zones:qty.valve||0,manifolds:mix([p]),nozzles:nozzleMix([p]),
   sod:Math.round(p.area),beds:Math.round(p.bedSF),reach:Math.round(p.coverage*10)/10,
   unreached:Math.round(p.unreached||0),wallRisk:p.wallRisk||0,pairRisk:p.pairRisk||0,
   footprint:Math.round(q.houseSF)
  };
  lot.drawingID=p.drawingID||summarizePlan(p).drawingID;
  lot.revision=revision([label(community),name,code,lot.home,lot.placement,lot.footprint,lot.sod,
   lot.trench,lot.nozzles,lot.items.map(m=>[m.id,m.unit,m.qty]),lot.drawingID,
   p.source,p.manifold,p.controller,q.boundary,q.parts?.map(a=>[a.kind,a.points]),q.drive,q.walks,q.sidewalks]);
  // Preserve R78 identifiers for an unchanged full-yard 95% specification.
  // Keep private rates out of the scope key. Changes to area or required
  // reach must be reviewed even if a route happens to stay the same.
  if(lot.scope!=='full'||lot.reachTarget!==95)lot.revision=revision([lot.revision,lot.scopeLabel,lot.reachTarget,lot.cutY]);
  for(const {id,qty:n} of lot.items)sum[id]=(sum[id]||0)+n;
  length+=lot.trench;review+=+check;examples+=+example;drafts+=+draft;
  lots.push(lot);included.push(p);
 });
 const first=lots[0]||{};
 return {scope:first.scope||'full',scopeLabel:first.scopeLabel||'Full yard',rearFeet:first.rearFeet??30,
  reachTarget:goal(first),target:first.target??5,community:label(community)||'Community',request,reply,lots,excluded,total:results.length,
  review,below:lots.filter(r=>r.reach<r.reachTarget).length,examples,drafts,items:physical(sum),trench:Math.round(length*1e6)/1e6,heads:sum.body||0,
  zones:sum.valve||0,manifolds:mix(included),nozzles:nozzleMix(included)};
}
const lotStatus=r=>note(r.reach<r.reachTarget?'Below '+r.reachTarget+'% · '+r.reach+'% reach · '+r.unreached+' sf gap':'',r.wallRisk||r.pairRisk?'Check head spacing':'',r.review?'Review layout':'',r.example?'Preliminary inputs':'',r.draft?'Unsaved draft':'');
const line=values=>values.map(value=>{
 let cell=label(value);
 if(typeof value==='string'&&/^[=+@-]/.test(cell))cell="'"+cell;
 return '"'+cell.replace(/"/g,'""')+'"';
}).join(',');
const excludedNames=s=>s.excluded.map(r=>note(r.name,r.code)).join(', ');
const scopeNote=s=>note(s.lots.length+' of '+s.total+' lots',s.excluded.length?'Excluded from bid — '+excludedNames(s):'',
 s.review?s.review+' layouts to review':'',s.below?s.below+' below '+s.reachTarget+'% reach':'',s.examples?s.examples+' with preliminary inputs':'',s.drafts?'Includes unsaved draft':'');
const checkSelection=(s,mode,i)=>{
 const chosen=mode==='single'?s.lots.filter(r=>r.i===i):s.lots;
 if(!['summary','single','packet'].includes(mode)||!chosen.length)throw Error('Select a valid layout.');
 return chosen;
};

export function installerCSV(s,mode='summary',i){
 const rows=[],lots=checkSelection(s,mode,i),total=mode==='summary';
 const base=['Community',...(total?[]:['Lot','Sheet','Home and foundation','Placement','Layout notes'])];
 rows.push(line([...base,'Category','Item','Quantity','Unit','Details']));
 const terms=note(s.scopeLabel,'Target '+s.reachTarget+'% of selected sod',s.scope==='rear'?'Rear depth from rear wall':'','Preliminary quantities',s.request,s.reply,mode==='single'?'':scopeNote(s));
 // Deliberately keep totals and lot detail in separate CSVs to avoid double counting.
 for(const [index,r] of (total?[s]:lots).entries()){
  const heading=[s.community,...(total?[]:[r.name,r.code,r.home,r.placement,note(r.scopeLabel,'Target '+r.reachTarget+'%',r.zones+' zones',lotStatus(r))])];
  rows.push(line([...heading,'Site work','Trenching',r.trench,'ft',index?'':terms]));
  for(const m of r.items)rows.push(line([...heading,m.group,m.name,m.qty,m.unit,
   m.id==='manifold'?r.manifolds:m.id==='nozzle'?r.nozzles:'']));
 }
 return new Blob(['\uFEFF'+rows.join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'});
}

// Only the points and numeric marks used by the shared vector renderer cross
// this boundary. Do not copy project data or serialize private notes to files.
export function installerDrawing(r,q,p){
 const {qty,error}=quantities(p);
 if(error||r.scope!==(p.scope||'full')||r.reachTarget!==goal(p)||r.scopeLabel!==(p.scopeLabel||yardName(p))||r.drawingID!==summarizePlan(p).drawingID||r.heads!==p.heads.length||r.zones!==p.zones.length||r.trench!==trench(p)||
   r.items.length!==physical(qty).length||r.items.some(m=>qty[m.id]!==m.qty)){
  throw Error('Layout changed. Reopen Installer bid.');
 }
 return [
  {boundary:q.boundary,drive:q.drive,walks:q.walks||[],sidewalks:q.sidewalks||[],
   parts:q.parts.map(({kind,points})=>({kind,points})),inlets:(q.inlets||[]).map(({poly})=>({poly}))},
  {beds:p.beds,wire:p.wire,source:p.source,manifold:p.manifold,controller:p.controller,
   pipes:p.pipes.map(({points,zone})=>({points,zone})),heads:p.heads.map(({x,y,zone,angle,arc,radius})=>({x,y,zone,angle,arc,radius})),
   zones:p.zones.map(({id,heads})=>({id:Number(id),heads:Number(heads)}))}
 ];
}

export function mountInstaller({el,community,results,plans,fullPlan,index,download,active}){
 const s=installerScope({community,results,plans});
 if(!s.lots.length){
  el.innerHTML='<p class="ip-empty" role="alert">No irrigation layouts are available for bidding. Review the lot plans first.</p>';
  return;
 }
 let mode='summary',selected=s.lots.find(r=>r.i===index),ticket=0,blob=null;
 const modes=[['summary','Community totals','One combined material list'],
  ['packet','All lot plans','Totals and a plan for each included lot'],
  ['single','One lot','Irrigation layout and materials']];
 el.innerHTML='<div class="iq-grid"><aside class="iq-controls"><span class="iq-tag">Quantities only</span>'+
  '<h2>Installer bid</h2><p>Ask the installer to supply materials, labor and equipment. Your costs and supplier details stay private.</p>'+
  '<div class="iq-modes" role="group" aria-label="Bid scope">'+modes.map(([id,title,desc])=>
   '<button type="button" data-mode="'+id+'"><b>'+title+'</b><small>'+desc+'</small></button>').join('')+'</div>'+
  '<select aria-label="Lot to include" hidden><option disabled value="">Choose an included lot</option>'+s.lots.map(r=>'<option value="'+r.i+'">'+esc(note(r.name,r.code,r.home))+'</option>').join('')+'</select>'+
  '<div class="iq-buttons"><button type="button" data-iq="pdf" class="lq-primary">Save PDF</button><button type="button" data-iq="csv">Save CSV</button>'+
  '<button type="button" data-iq="share" hidden>Share PDF</button><button type="button" data-iq="blank">Blank bid CSV</button></div><p class="iq-help">Ask the contractor to fill in the last column and return this CSV. Import it under Contractor bids.</p>'+
  '<p class="iq-status" role="status" aria-live="polite"></p></aside>'+
  '<div class="iq-preview"><div class="iq-heading"></div><div class="iq-scroll" tabindex="0" aria-label="Installer quantities"></div></div></div>';
 const find=sel=>el.querySelector(sel),select=find('select'),status=find('.iq-status');
 const pdf=find('[data-iq=pdf]'),csv=find('[data-iq=csv]'),share=find('[data-iq=share]');
 const title=()=>fileBase(s.community)+'-Installer-'+(mode==='summary'?'Quantities':mode==='packet'?'By-Lot':fileBase(selected.name+'-'+selected.home)+'-Plan');
 const file=()=>new File([blob],title()+'.pdf',{type:'application/pdf'});
 function render(){
  ticket++;blob=null;share.hidden=true;pdf.disabled=false;
  const one=mode==='single',packet=mode==='packet',r=one?selected:s;
  for(const b of el.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(mode===b.dataset.mode));
  select.hidden=!one;select.value=selected?.i??'';
  find('[data-iq=blank]').disabled=pdf.disabled=csv.disabled=one&&!selected;
  if(one&&!selected){
   pdf.textContent='Save PDF';csv.textContent='Save CSV';
   status.textContent='Choose an included lot to prepare its files.';
   find('.iq-heading').innerHTML='<h3>'+esc(results[index]?.name||'Current lot')+' is excluded</h3><p>Review its layout or choose another lot.</p>';
   find('.iq-scroll').replaceChildren();
   return;
  }
  const headline=one?note(r.name,r.home):s.community+' · '+s.lots.length+' of '+s.total+' lots';
  const details=one?note(r.code,r.placement,lotStatus(r)):note(s.excluded.length?s.excluded.length+' excluded':'All lots included',
   s.review?s.review+' layouts to review':'',s.below?s.below+' below '+s.reachTarget+'% reach':'',s.examples?s.examples+' with preliminary inputs':'',s.drafts?'Includes unsaved draft':'');
  find('.iq-heading').innerHTML='<h3>'+esc(headline)+'</h3><p>'+esc(note(s.scopeLabel,'Target '+s.reachTarget+'%',details))+'</p>'+
   (!one&&s.excluded.length?'<details><summary>Excluded lots</summary><p>'+esc(excludedNames(s))+'</p></details>':'')+
   '<div class="iq-numbers">'+[['Heads',r.heads],['Zones',r.zones],['Trench (ft)',r.trench]].map(([k,v])=>'<div><b>'+num(v)+'</b>'+k+'</div>').join('')+'</div>';
  const list=find('.iq-scroll');
  list.innerHTML=packet?
   '<table><thead><tr><th>Lot / sheet</th><th>House</th><th>Heads</th><th>Zones</th></tr></thead><tbody>'+
   s.lots.map(a=>'<tr><td>'+esc(a.name)+'<small>'+esc(a.code)+'</small></td><td>'+esc(a.home)+'<small>'+esc(note(a.placement,lotStatus(a)))+'</small></td><td>'+num(a.heads)+'</td><td>'+num(a.zones)+'</td></tr>').join('')+'</tbody></table>':
   '<table><thead><tr><th>Material</th><th>Quantity</th></tr></thead><tbody>'+
   r.items.map(m=>'<tr><td>'+esc(m.name)+(m.id==='manifold'?'<small>'+esc(r.manifolds)+'</small>':m.id==='nozzle'?'<details><summary>Arc and throw</summary><small>'+esc(r.nozzles)+'</small></details>':'')+'</td><td>'+num(m.qty)+' '+esc(m.unit)+'</td></tr>').join('')+'</tbody></table>';
  list.scrollTop=0;
  csv.textContent=packet?'By lot CSV':'Save CSV';
  if(packet){pdf.textContent='Prepare PDF';status.textContent='The PDF includes drawings. The CSV lists materials by lot.';}
  else prepare();
 }
 async function prepare(){
  const id=++ticket,alive=()=>ticket===id&&active();
  pdf.disabled=true;pdf.textContent='Preparing…';status.textContent='Preparing a quantities-only PDF…';
  try{
   const {installerPDF}=await import('./takeoff-irrigation-sheet.mjs?v=r80a');
   if(!alive())return;
   const ready=await installerPDF({scope:s,mode,index:selected?.i,alive,progress:n=>{if(alive())status.textContent=n;},
    drawing:r=>installerDrawing(r,results[r.i],fullPlan(r.i))});
   if(!alive())return;
   blob=ready;pdf.textContent='Save PDF';
   status.textContent='Ready to share. Verify preliminary quantities before issuing the bid.';
   try{share.hidden=!(navigator.share&&navigator.canShare?.({files:[file()]}));}catch{share.hidden=true;}
  }catch(err){
   if(!alive())return;
   pdf.textContent='Retry PDF';status.textContent='PDF unavailable. Check layouts or save the quantities CSV.';
   console.error('Installer PDF',err);
  }finally{if(alive())pdf.disabled=false;}
 }
 for(const b of el.querySelectorAll('[data-mode]'))b.onclick=()=>{if(b.dataset.mode!==mode){mode=b.dataset.mode;render();}};
 select.onchange=()=>{selected=s.lots.find(r=>r.i===Number(select.value));render();};
 pdf.onclick=()=>{if(active()){if(blob)download(title()+'.pdf',blob);else prepare();}};
 csv.onclick=()=>{if(active())download(title()+'.csv',installerCSV(s,mode,selected?.i));};
 find('[data-iq=blank]').onclick=()=>{if(active())download(title()+'-Blank-Bid.csv',blankBidCSV(s,mode==='single'?selected.i:null));};
 // Keep the share call synchronous with a tap. The user picks the destination.
 share.onclick=async()=>{
  if(!active()||!blob)return;
  const id=ticket;
  try{await navigator.share({files:[file()]});}
  catch(e){if(active()&&ticket===id&&e.name!=='AbortError')status.textContent='Sharing unavailable. Save the PDF and attach it from Files.';}
 };
 render();
 return {destroy(){ticket++;blob=null;}};
}
