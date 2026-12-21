import {lotDocuments} from './takeoff-lot-documents.mjs?v=r71a';
import {applyYardTurn,yardTurnLabel} from './takeoff-yard-turns.mjs?v=yardsense18';
import {softenReviews} from './takeoff-sheet-fits.mjs?v=r42';
import {frontClearance} from './takeoff-setbacks.mjs?v=lotgauge13';
import {modelsOf,size,reviewLot,lotRows,resolveChoice,setApproval,confirmApproval,declineDeeper,choiceTitle,largestLabel,largestClear,clearanceSummary} from './takeoff-fit-models.mjs?v=r42';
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
   }if(allowTurns)softenReviews(rows,result);resolve(result);}catch(e){reject(e);}
  }
  try{worker=new Worker(new URL('./takeoff-fit-worker.mjs?v=r65',import.meta.url),{type:'module'});}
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
 let manualMode=false;
 let open=false,editing=null,original='',featuredPreview='',previewLot=null,singleCache=null,bulk=null,renderNumber=0,exporting=false;
 const project=host.project;
 function forgetPacket(){
  documents.forget();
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
  $('formTitle').textContent=m?'Edit house type':'New house type';$('storeModel').textContent=m?'Save changes':'Add house type';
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
  if(!confirm('Remove '+m.name+' from this project’s house types?'))return;
  if(editing===id)closeForm();project().housePlans=models().filter(m=>m.id!==id);
  if(project().featuredHouseId===id)delete project().featuredHouseId;
  host.touch();refreshAll();
 }
 function options(){
  const all=models(),preferred=$('preferredPlan'),filter=$('modelFilter'),old=filter.value;
  preferred.replaceChildren(new Option('Current lot recommendations',''),...all.map(m=>new Option(m.name,m.id)));
  preferred.value=all.some(m=>m.id===project().featuredHouseId)?project().featuredHouseId:'';
  filter.replaceChildren(new Option('All lots',''),new Option('Awaiting placement approval','@pending'),new Option('Front clearance at or below 6 in','@six'),new Option('Front clearance outside preferred range','@outside'),...all.map(m=>new Option('Fits '+m.name,m.id)));
  filter.value=([...filter.options].some(o=>o.value===old))?old:'';
 }
 function renderMatrix(rows,results){
  const target=$('matrixRows'),frag=document.createDocumentFragment(),all=models(),id=$('modelFilter').value;
  for(const [i,row] of rows.entries()){
   const review=results[i],fits=review.results.filter(r=>r.home).map(r=>r.id);
   const frontResults=review.results.filter(r=>r.home);
   if(id==='@pending'){if(!frontResults.some(r=>r.status==='pending'))continue;}
   else if(id==='@six'){if(!frontResults.some(r=>frontClearance(r.frontMargin).low))continue;}
   else if(id==='@outside'){if(!frontResults.some(r=>!frontClearance(r.frontMargin).band))continue;}
   else if(id&&!fits.includes(id))continue;
   const tr=el('tr'),first=el('th');
   first.scope='row';first.append(button(row.lot.name,()=>host.goToLot(row.sheetIndex,row.lotIndex)));
   first.append(el('small',project().sheets[row.sheetIndex].title));
   if(row.lot.screeningNote)first.append(el('small','Preliminary · '+row.lot.screeningNote));tr.append(first);
   const fitCell=el('td');
   if(row.lot.keptPlacement?.custom&&review.keptEntry){
    const saved=review.keptEntry;
    fitCell.append(el('strong','Custom · '+size(saved)+' · '+({clear:'saved',approved:'approved exception',pending:'approval needed',unplaced:'recheck placement'}[saved.status]||'review')));
   }
   for(const r of frontResults){
    const model=all.find(m=>m.id===r.id),tag=frontClearance(r.frontMargin),line=el('div',model.name+' · '+clearanceSummary(r));
    if(r.status==='pending'){
     const other=largestClear(review);line.className='frontNotice';
     line.append(el('small',r.kind==='deeper'?(r.declined?'Deeper placement declined':'Deeper placement awaiting approval'):'Tight clearance · approval required'+(other?' · Clear option: '+other.label:'')));
    }else if(r.status==='approved'){line.className='frontNotice';line.append(el('small','Approved for this lot'));}
    else if(tag.low)line.className='frontNotice';
    fitCell.append(line);
   }
   if(!frontResults.length&&!fitCell.firstChild)fitCell.textContent=review.reason?'Review lot setup':'—';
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
   entry.promise=host.screenRows(rows).then(screened=>{entry.rows=screened;return calculate(screened,all,allowTurns,count=>{if(open&&bulk===entry&&!exporting)$('catalogStatus').textContent='Checking lots '+count+' of '+rows.length+'…';});})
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
  if(!all.length)target.append(el('p','Add your first house type to check it against the lots.'));
  $('allPDF').disabled=!entry.rows.length;$('catalogStatus').textContent='Checking '+entry.rows.length+' lots…';$('matrixRows').replaceChildren();
  try{
   const results=await entry.promise;if(!open||seq!==renderNumber)return;
   stats.forEach((n,i)=>{
    const count=status=>results.filter(r=>r.results[i].status===status).length;
    n.textContent=(count('clear')+count('approved'))+' lots available · '+count('pending')+' awaiting approval';
   });
   $('catalogStatus').textContent=results.length+' lots checked against '+all.length+' house type'+(all.length===1?'':'s')+'.';
   renderMatrix(entry.rows,results);
  }catch(e){if(seq===renderNumber)$('catalogStatus').textContent='Could not compare lots. '+e.message;}
 }
 $('modelFilter').onchange=()=>{if(bulk?.results)renderMatrix(bulk.rows,bulk.results);};
 $('allowTurns').onchange=()=>{project().allowSmallTurns=$('allowTurns').checked;host.touch();refreshAll();};
 $('preferredPlan').onchange=()=>{project().featuredHouseId=$('preferredPlan').value;host.touch();};
 function localReview(lot,scale,automaticTurn){
  const all=models(),allowTurns=project().allowSmallTurns!==false;
  const turn=allowTurns?(automaticTurn??(lot===host.lot()?host.automaticTurn():null)):null;
  const key=JSON.stringify([lot,scale,all,allowTurns,turn]);
  if(key!==singleCache?.key){
   const result=reviewLot(lot,scale,all,allowTurns);
   if(turn)result.results=result.results.map(e=>applyYardTurn(lot,scale,e,turn));
   singleCache={key,result};
  }
  return singleCache.result;
 }
 function shownMessage(drawing){return drawing?drawing.label+' · '+size(drawing)+'. '+clearanceSummary(drawing)+'.':'';}
 function single(){
  const l=host.lot(),target=$('planFits'),top=$('lotFitTop');target.replaceChildren();top.replaceChildren();
  if(previewLot!==l){clearPreview();previewLot=l;}
  top.hidden=!l;$('singlePlans').hidden=!l;$('onePDF').disabled=!l;if(!l)return;
  if(l.needsPlanReview){
   top.append(el('strong',l.name+' — Outline needs review'));
   top.append(el('small','Confirm the property lines and yard assignments in Lot boundaries and setbacks.'));
   $('singlePlans').hidden=true;return;
  }
  const scale=host.sheet().scale,review=localReview(l,scale);
  if(featuredPreview&&!review.results.some(r=>r.id===featuredPreview))clearPreview();
  const choice=currentChoice();
  const invalidManual=manualMode&&l.home&&!review.savedOption;
  const title=invalidManual?'Test footprint · '+size(l.home)+' · outside buildable area':choiceTitle(choice);
  top.append(el('strong',l.name+' — '+title));
  if(!choice.drawing||choice.drawing.id!==largestClear(review)?.id||choice.drawing.status!=='clear')top.append(el('small',largestLabel(review)));
  else top.append(el('small','Largest model that clears all buffers'));
  const selected=choice.drawing;
  if(selected?.yardTurn)top.append(el('small',yardTurnLabel(selected.yardTurn)));
  if(selected){const line=el('small',clearanceSummary(selected));if(frontClearance(selected.frontMargin).low)line.className='frontNotice';top.append(line);}

  function refresh(requested=''){
   manualMode=false;featuredPreview=requested;host.cancelMarking();host.focus();single();host.paint();host.announceSelection();
  }
  function approve(entry){
   if(!confirmApproval(l,entry))return;
   setApproval(l,scale,entry,true);declineDeeper(l,scale,entry,false);host.touch();
   if(entry.id===null){manualMode=true;single();host.paint();host.announceSelection();}else refresh(entry.id);
  }
  top.classList.remove('offer');
  const sorted=[...review.results].sort((a,b)=>b.width*b.depth-a.width*a.depth||b.width-a.width);
  for(const entry of sorted){
   const row=el('div'),detail=el('div'),actions=el('div');actions.className='houseActions';
   detail.append(el('strong',entry.label),el('small',size(entry)));row.append(detail);
   if(!entry.home){detail.append(el('small',review.reason||'No placement found'));target.append(row);continue;}
   const summary=el('small',clearanceSummary(entry));detail.append(summary);
   if(entry.status!=='clear'||frontClearance(entry.frontMargin).low)summary.className='frontNotice';
   if(entry.status==='pending'){
    row.classList.add('requiresApproval');
    detail.append(el('small',entry.declined?'Deeper option declined':entry.kind==='deeper'?'Deeper placement requires approval':'Tight clearance requires approval'));
    actions.append(button(entry.kind==='deeper'?'Approve deeper placement…':'Approve tight placement…',()=>approve(entry)));
   }else{
    const b=button(choice.drawing?.id===entry.id?'Shown':'View',()=>refresh(entry.id));
    b.setAttribute('aria-label','View '+entry.label+' on '+l.name);actions.append(b);
    if(entry.status==='approved'){
     detail.append(el('small','Approved for '+l.name));
     actions.append(button('Revoke approval',()=>{setApproval(l,scale,entry,false);host.touch();refresh();}));
    }
   }
   if(actions.children.length)row.append(actions);target.append(row);
  }
  if(!sorted.length)target.append(el('p','Add a model on the House types page.'));
  $('restoreDrawing').hidden=!featuredPreview&&!manualMode;
 }
 function clearPreview(){featuredPreview='';manualMode=false;$('restoreDrawing').hidden=true;}
 function testManual(){clearPreview();manualMode=true;}
 $('restoreDrawing').onclick=()=>{clearPreview();single();host.paint();host.announceSelection();};
 function currentChoice(){
  const l=host.lot();if(!l||host.lot()!==previewLot)return null;
  return resolveChoice(localReview(l,host.sheet().scale),featuredPreview,manualMode);
 }
 function preview(fallback){
  const choice=currentChoice();
  if(manualMode&&fallback&&!localReview(host.lot(),host.sheet().scale).savedOption)return fallback;
  return choice?.drawing?.home;
 }
 function manualAlternative(){return largestClear(localReview(host.lot(),host.sheet().scale));}
 function choiceMessage(){
  const choice=currentChoice();if(!choice)return '';
  return '';
 }
 function refreshAll(){clearPreview();if(open)renderPage();else if(host.lot()){single();host.paint();}}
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
 async function printRows(one,signal){
  const p=project(),s=host.sheet(),l=host.lot(),ctx=host.displayed();
  if(one&&l&&ctx?.lot===l&&ctx.yards&&(ctx.home||host.placementsReady()||!l.needsPlanReview)){
   // Export exactly the footprint being reviewed, including a local preview.
   const house=ctx.home?{home:ctx.home,label:ctx.label,id:ctx.id,width:ctx.home.width,depth:ctx.home.depth,status:ctx.status}:null;
   return [{sheet:s,index:s.lots.indexOf(l),yards:ctx.yards,house,draft:!!(featuredPreview||manualMode)}];
  }
  // For a single community sheet, keep the exact completed on-screen fit
  // and avoid rerunning the search for every lot before printing.
  if(!one&&s&&!p.featuredHouseId&&p.sheets.every(sh=>sh===s||!sh.lots?.length)){
   const matched=host.finishedHouses(s);
   if(matched)return matched;
  }
  const entry=batch(),reviews=await entry.promise;
  if(signal.aborted)return [];
  const rows=[];
  for(const [i,row] of entry.rows.entries()){
   const sheet=p.sheets[row.sheetIndex],index=row.lotIndex;
   if(one&&(sheet!==s||sheet.lots[index]!==l))continue;
   const review=reviews[i];
   const kept=review.keptEntry,prefer=one?featuredPreview:(p.featuredHouseId||'');
   const house=kept&&['approved','clear'].includes(kept.status)?kept:resolveChoice(review,prefer,one&&manualMode).drawing;
   rows.push({sheet,index,yards:row.lot,house});
  }
  return rows;
 }
 const documents=lotDocuments({host,printRows,commit,count:()=>lotRows(project()).length,
   working:on=>{exporting=on;}});
 $('allPDF').onclick=()=>documents.show(false);
 $('onePDF').onclick=$('lsPDF').onclick=()=>documents.show(true);
 return {leave,single,preview,currentChoice,testManual,manualAlternative,choiceMessage,clearPreview,commit,draftChanged,forgetPacket,opened:()=>open};
}
