import {frontClearance} from './takeoff-setbacks.mjs?v=frontband1';
import {modelsOf,size,reviewLot,lotRows} from './takeoff-fit-models.mjs?v=frontband1';
const $=id=>document.getElementById(id);
function el(tag,content){const node=document.createElement(tag);if(content!=null)node.textContent=content;return node;}
function button(label,action){const b=el('button',label);b.type='button';b.onclick=action;return b;}
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
function calculate(rows,models,allowTurns,progress){
 return new Promise((resolve,reject)=>{
  let worker;
  async function local(){
   try{const result=[];for(const [i,row] of rows.entries()){
    if(i%5===0){progress(i);await tick();}result.push(reviewLot(row.lot,row.scale,models,allowTurns));
   }resolve(result);}catch(e){reject(e);}
  }
  try{worker=new Worker(new URL('./takeoff-fit-worker.mjs?v=frontband1',import.meta.url),{type:'module'});}
  catch{local();return;}
  worker.onmessage=({data})=>{
   if(data.results){worker.terminate();resolve(data.results);}
   else if(data.error){worker.terminate();reject(Error(data.error));}
   else progress(data.count);
  };
  worker.onerror=e=>{e.preventDefault();worker.terminate();local();};
  worker.postMessage({rows,models,allowTurns});
 });
}
export function housePlans(host){
 let open=false,editing=null,original='',featuredPreview='',previewLot=null,singleCache=null,bulk=null,renderNumber=0,exporting=false;
 const project=host.project;
 function forgetPacket(){
  const a=$('packetLink');
  if(a.hasAttribute('href')){URL.revokeObjectURL(a.href);a.removeAttribute('href');}
  a.hidden=true;
 }
 function models(){return modelsOf(project());}
 const fields=()=>[$('modelName').value,$('modelW').value,$('modelD').value];
 const draftChanged=()=>!$('modelForm').hidden&&JSON.stringify(fields())!==original;
 function closeForm(){editing=null;$('modelForm').hidden=true;$('modelName').setCustomValidity('');}
 function edit(id){
  if(draftChanged()&&!commit())return;
  const m=models().find(m=>m.id===id);editing=id;$('modelName').setCustomValidity('');
  $('modelName').value=m?.name??'';$('modelW').value=m?.width??'';$('modelD').value=m?.depth??'';
  original=JSON.stringify(fields());$('modelForm').hidden=false;
  $('formTitle').textContent=m?'Edit house plan':'New house plan';$('storeModel').textContent=m?'Save changes':'Add plan';
  $('modelName').focus();
 }
 function commit(){
  if(!draftChanged())return true;
  const name=$('modelName').value.trim(),w=$('modelW'),d=$('modelD');
  if(!name){$('modelName').setCustomValidity('Enter a house name.');$('modelName').reportValidity();return false;}
  $('modelName').setCustomValidity('');
  if(models().some(m=>m.id!==editing&&m.name.toLowerCase()===name.toLowerCase())){
   $('modelName').setCustomValidity('Choose a distinct name for this plan.');$('modelName').reportValidity();return false;}
  if(!$('modelForm').reportValidity())return false;
  const m={id:editing||crypto.randomUUID(),name,width:w.valueAsNumber,depth:d.valueAsNumber};
  if(editing)models().splice(models().findIndex(v=>v.id===editing),1,m);else models().push(m);
  closeForm();host.touch();refreshAll();return true;
 }
 $('modelName').oninput=()=>$('modelName').setCustomValidity('');
 $('addModel').onclick=()=>edit(null);$('discardModel').onclick=closeForm;
 $('modelForm').onsubmit=e=>{e.preventDefault();if(commit())closeForm();};
 function remove(id){
  const m=models().find(m=>m.id===id);
  if(!confirm('Remove '+m.name+' from this project’s house plans?'))return;
  if(editing===id)closeForm();project().housePlans=models().filter(m=>m.id!==id);
  if(project().featuredHouseId===id)delete project().featuredHouseId;
  host.touch();refreshAll();
 }
 function options(){
  const all=models(),preferred=$('preferredPlan'),filter=$('modelFilter'),old=filter.value;
  preferred.replaceChildren(new Option('Saved footprint or first fit',''),...all.map(m=>new Option(m.name,m.id)));
  preferred.value=all.some(m=>m.id===project().featuredHouseId)?project().featuredHouseId:'';
  filter.replaceChildren(new Option('All lots',''),new Option('Front clearance at or below 6 in','@six'),new Option('Front clearance outside preferred range','@outside'),...all.map(m=>new Option('Fits '+m.name,m.id)));
  filter.value=([...filter.options].some(o=>o.value===old))?old:'';
 }
 function renderMatrix(rows,results){
  const target=$('matrixRows'),frag=document.createDocumentFragment(),all=models(),id=$('modelFilter').value;
  for(const [i,row] of rows.entries()){
   const review=results[i],fits=review.results.filter(r=>r.home).map(r=>r.id);
   const frontResults=review.results.filter(r=>r.home);
   if(id==='@six'){if(!frontResults.some(r=>frontClearance(r.frontMargin).low))continue;}
   else if(id==='@outside'){if(!frontResults.some(r=>!frontClearance(r.frontMargin).band))continue;}
   else if(id&&!fits.includes(id))continue;
   const tr=el('tr'),first=el('th');
   first.scope='row';first.append(button(row.lot.name,()=>host.goToLot(row.sheetIndex,row.lotIndex)));
   first.append(el('small',project().sheets[row.sheetIndex].title));tr.append(first);
   const fitCell=el('td');
   for(const r of frontResults){
    const model=all.find(m=>m.id===r.id),tag=frontClearance(r.frontMargin),line=el('div',model.name+' · '+tag.label);
    if(tag.low||!tag.band)line.className='frontNotice';fitCell.append(line);
   }
   if(!frontResults.length)fitCell.textContent=review.reason?'Review lot setup':'—';
   tr.append(fitCell,
    el('td',review.reason?review.reason:all.filter(m=>!fits.includes(m.id)).map(m=>m.name).join(', ')||'—'));
   frag.append(tr);
  }
  target.replaceChildren(frag);
  if(!target.children.length){const tr=el('tr'),td=el('td',rows.length?'No lots match this filter.':'Calibrate a plan sheet and trace a lot to compare homes.');td.colSpan=3;tr.append(td);target.append(tr);}
 }
 function batch(){
  const rows=lotRows(project()),all=models(),allowTurns=project().allowSmallTurns!==false,key=JSON.stringify([rows,all,allowTurns]);
  if(!bulk||bulk.key!==key){
   const entry={key,rows,results:null};bulk=entry;
   entry.promise=calculate(rows,all,allowTurns,count=>{if(open&&bulk===entry&&!exporting)$('catalogStatus').textContent='Checking lots '+count+' of '+rows.length+'…';})
    .then(r=>{entry.results=r;return r;}).catch(e=>{if(bulk===entry)bulk=null;throw e;});
  }
  return bulk;
 }
 async function renderPage(){
  const seq=++renderNumber;options();$('allowTurns').checked=project().allowSmallTurns!==false;
  const entry=batch(),all=models(),target=$('modelCards');target.replaceChildren();
  const stats=[];
  for(const m of all){
   const card=el('article'),head=el('h3',m.name),dim=el('p',size(m)),qty=el('strong','Checking…'),actions=el('div');
   const editButton=button('Edit',()=>edit(m.id)),removeButton=button('Remove',()=>remove(m.id));
   editButton.setAttribute('aria-label','Edit '+m.name);removeButton.setAttribute('aria-label','Remove '+m.name);
   actions.append(editButton,removeButton);card.append(head,dim,qty,actions);target.append(card);stats.push(qty);
  }
  if(!all.length)target.append(el('p','Add your first house plan to check it against the lots.'));
  $('allPDF').disabled=!entry.rows.length;$('catalogStatus').textContent='Checking '+entry.rows.length+' lots…';$('matrixRows').replaceChildren();
  try{
   const results=await entry.promise;if(!open||seq!==renderNumber)return;
   stats.forEach((n,i)=>{n.textContent='Fits '+results.filter(r=>r.results[i].home).length+' of '+results.length+' lots';});
   $('catalogStatus').textContent=results.length+' lots checked against '+all.length+' house plan'+(all.length===1?'':'s')+'.';
   renderMatrix(entry.rows,results);
  }catch(e){if(seq===renderNumber)$('catalogStatus').textContent='Could not compare lots. '+e.message;}
 }
 $('modelFilter').onchange=()=>{if(bulk?.results)renderMatrix(bulk.rows,bulk.results);};
 $('allowTurns').onchange=()=>{project().allowSmallTurns=$('allowTurns').checked;host.touch();refreshAll();};
 $('preferredPlan').onchange=()=>{project().featuredHouseId=$('preferredPlan').value;host.touch();};
 function localReview(lot,scale){
  const all=models(),allowTurns=project().allowSmallTurns!==false,key=JSON.stringify([lot,scale,all,allowTurns]);
  if(key!==singleCache?.key)singleCache={key,result:reviewLot(lot,scale,all,allowTurns)};
  return singleCache.result;
 }
 function single(){
  const l=host.lot(),target=$('planFits');target.replaceChildren();
  if(previewLot!==l){clearPreview();previewLot=l;}
  $('onePDF').disabled=!l;$('singlePlans').hidden=!l;
  if(!l)return;
  const review=localReview(l,host.sheet().scale),all=models();
  for(const [i,r] of review.results.entries()){
   const m=all[i],row=el('div'),detail=el('div'),name=el('strong',m.name);
   detail.append(name,el('small',size(m)+' · '+(review.reason?'Review':r.home?'Fits':'No placement found')));row.append(detail);
   if(r.home){
    const tag=frontClearance(r.frontMargin),summary=el('small',tag.label);
    if(tag.low||!tag.band)summary.className='frontNotice';detail.append(summary);
    const b=button(featuredPreview===m.id?'Shown':'View',()=>{
    featuredPreview=m.id;previewLot=l;host.cancelMarking();host.focus();single();host.paint();
    host.say(m.name+' fits '+l.name+'. '+tag.label+(r.otherRole?'. '+Number(r.otherMargin.toFixed(2))+' ft to spare at '+r.otherRole.toLowerCase()+'.':'.'));
   });b.setAttribute('aria-label','View '+m.name+' on '+l.name);row.append(b);}
   target.append(row);
  }
  if(!all.length)target.append(el('p','Add a model on the House plans page.'));
  if(featuredPreview&&!review.results.some(r=>r.id===featuredPreview&&r.home))clearPreview();
  $('restoreDrawing').hidden=!featuredPreview;
 }
 function clearPreview(){featuredPreview='';$('restoreDrawing').hidden=true;}
 $('restoreDrawing').onclick=()=>{clearPreview();single();host.paint();};
 function preview(){if(!featuredPreview||host.lot()!==previewLot)return null;
  return localReview(previewLot,host.sheet().scale).results.find(r=>r.id===featuredPreview)?.home;}
 function refreshAll(){clearPreview();if(open)renderPage();else if(host.lot())single();}
 function show(){
  if(host.busy()||host.locked())return;
  open=true;host.cancelMarking();$('planGrid').hidden=true;$('quantityReport').hidden=true;$('catalogPage').hidden=false;
  $('plansMode').setAttribute('aria-pressed','true');for(const id of ['quantMode','lotMode'])$(id).setAttribute('aria-pressed','false');
  renderPage();
 }
 function leave(reset=false){
  if(!reset&&draftChanged()&&!commit())return false;
  if(reset){forgetPacket();closeForm();clearPreview();bulk=null;singleCache=null;}
  open=false;++renderNumber;host.restoreMode();$('plansMode').setAttribute('aria-pressed','false');$('catalogPage').hidden=true;$('planGrid').hidden=false;return true;
 }
 $('plansMode').onclick=show;$('managePlans').onclick=show;
 async function packet(one){
  if(exporting||(!one&&!commit()))return;
  const p=project(),all=models(),rows=one?[{lot:host.lot(),scale:host.sheet().scale,sheetIndex:p.sheets.indexOf(host.sheet())}]:lotRows(p);
  if(!rows.length||!rows[0].lot)return;
  const signal=$('packetStatus');signal.hidden=false;$('appContent').inert=true;exporting=true;
  try{
   signal.textContent='Preparing lot fit PDF…';await tick();
   const reviews=one?[localReview(rows[0].lot,rows[0].scale)]:await batch().promise;
   const {createPacket}=await import('./takeoff-fit-packet.mjs?v=frontband1');
   const blob=await createPacket({project:p,models:all,rows,reviews,sourceDoc:host.sourceDoc,
    preferred:(one?featuredPreview:'')||p.featuredHouseId||'',progress:(n,total)=>{signal.textContent='Preparing lot page '+n+' of '+total+'…';}});
   const name=(p.name||'Community')+' - '+(one?rows[0].lot.name:'All lots');
   forgetPacket();const a=$('packetLink');
   a.href=URL.createObjectURL(blob);a.download=name.replace(/[^\p{L}\p{N} ._-]/gu,'_')+'.pdf';
   a.textContent='Download prepared PDF · '+(one?rows[0].lot.name:rows.length+' lots');a.hidden=false;
   $('appContent').inert=false;a.click();
   const msg=rows.length+'-page lot PDF prepared.';host.say(msg);$('catalogStatus').textContent=msg;
  }catch(e){const msg='Could not prepare the PDF. '+e.message;host.say(msg);$('catalogStatus').textContent=msg;}
  finally{$('appContent').inert=false;exporting=false;signal.hidden=true;}
 }
 $('allPDF').onclick=()=>packet(false);$('onePDF').onclick=()=>packet(true);
 return {leave,single,preview,clearPreview,commit,draftChanged,forgetPacket,opened:()=>open};
}
