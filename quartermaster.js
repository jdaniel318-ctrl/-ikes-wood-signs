/* Quartermaster 8.8.20.76. Device and opt-in cloud business support under the existing Admiral gate. */
(function(g){
 'use strict';
 if(!g.document||g.BlackFlagQuartermasterUI)return;
 const BUILD='8.8.20.76',SESSION='darkSkySupabaseAdmiralSessionV1';
 const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const clone=v=>JSON.parse(JSON.stringify(v));
 const uuid=()=>g.crypto.randomUUID();
 const money=c=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(Number(c||0)/100);
 const date=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
 let captain=null;
 let root=null,deck=null,origin=null,openState=false,opening=false,busy=false,epoch=0,mark='',actor=null,store=null,state=null,doc=null,tab='overview',step='details',dirty=false,saveInFlight=false,saveError=null,partId=null,businesses=[],selected='',hint='',timer=null,observer=null,downloadUrls=[];
 let sync=null,localStore=null,storageMode='local',cloudPreview=null,recoveries=[],recoveryId=uuid(),recoveryFlight=Promise.resolve(),recoveryError=null,pendingResult=null;
 let touchEditing=false,editingViewport=null,editingFrame=0,revealEditingField=false;
 const samples=[
 ['DEMO-SID-200-WH','Vinyl siding, white','200 sq ft/carton sample coverage','carton','189.00','8'],
 ['DEMO-STR-12','Starter strip','12 ft per piece','piece','8.50','16'],
 ['DEMO-JCH-12-WH','J-channel, white','12 ft per piece','piece','9.75','24'],
 ['DEMO-OUT-10-WH','Outside corner, white','10 ft per piece','piece','29.50','6'],
 ['DEMO-IN-10-WH','Inside corner, white','10 ft per piece','piece','25.00','2'],
 ['DEMO-UTR-12-WH','Undersill trim, white','12 ft per piece','piece','8.25','12'],
 ['DEMO-FLS-50-AL','Aluminum flashing coil','24 in by 50 ft per roll','roll','47.50','2'],
 ['DEMO-WRP-900','Housewrap','9 ft by 100 ft per roll','roll','115.00','2'],
 ['DEMO-NAIL-5','Siding fasteners','5 lb per box; sample product','box','24.50','4'],
 ['DEMO-SEAL-WH','White exterior sealant','10 oz per tube','tube','7.50','12'],
 ['DEMO-LAB-EXT','Installation labor','Sample job allowance','job','3200.00','1'],
 ['DEMO-SVC-DISP','Removal and disposal','Sample job allowance','job','350.00','1']
 ];
 function config(){const c=g.BlackFlagV3Identity?.productionAuth?.readClientConfig?.();if(!c?.url||!c?.publishableKey||!g.DarkSkySupabase?.create)throw Error('Fleet identity configuration is unavailable.');return c;}
 function client(){if(captain)return captain.client;const c=config();return g.DarkSkySupabase.create({url:c.url,publishableKey:c.publishableKey,sessionKey:SESSION,build:BUILD});}
 function context(){try{
  if(captain){
   const session=captain.client.readSession();
   if(!captain.active()||session?.user?.id!==captain.userId||!session.access_token||session.expires_at&&Number(session.expires_at)<=Date.now())return null;
   return {accountId:captain.userId,backend:captain.backend,environment:captain.environment,site:new URL('./',location.href).href,businessId:captain.projectId,vesselId:captain.vesselId};
  }const c=config(),s=g.DarkSkyAdmiralSession?.status?.(),u=client().readSession()?.user;if(!s?.reusable||!s.startedAt||!u?.id)return null;return {accountId:String(u.id),backend:new URL(c.url).href.replace(/\/$/,''),environment:String(c.environment||'staging'),site:new URL('./',location.href).href,startedAt:s.startedAt};}catch(_){return null;}}
 async function verifyWorkspace(){
  if(!captain)return client().verifyAdmiralAuthority();
  const host=captain;
  try{if(await host.verify()&&host===captain&&host.active())return true;}catch(_){}
  if(captain===host&&openState)close(true,'Reopen the Captain Station to verify access.');
  return false;
 }
 function contextMark(c){return c?JSON.stringify(c):'';}
 function deckVisible(){return !!deck?.isConnected&&!deck.hidden&&!deck.classList.contains('hidden')&&deck.getAttribute('aria-hidden')!=='true';}
 function allowed(){return openState&&!!mark&&mark===contextMark(context())&&deckVisible()&&!!root?.open;}
 function guard(){if(!allowed())throw Object.assign(Error('The signed-in workspace changed. Reopen Quotes & invoices.'),{code:'AUTH'});return true;}
 function status(text,tone='info'){const n=$('qmStatus');if(n){n.textContent=text;n.dataset.tone=tone;}}
 function launchMessage(text){const n=$('qmEntryStatus');if(n)n.textContent=text;}
 function saveFailureText(error){
  if(error?.code==='CONFLICT')return 'Another window changed this business. Your edits are kept here. Reopen the saved copy before making further changes.';
  const message=/quantity/i.test(error?.message||'')?'Enter a quantity greater than zero, using up to four decimal places.':/unit price/i.test(error?.message||'')?'Enter a valid price with up to two decimal places.':/tax rate/i.test(error?.message||'')?'Enter a valid tax rate.':error?.name==='QuotaExceededError'?'This device could not store the change. Check available storage, then retry.':error?.message||'The device could not save the change. Retry when storage is available.';
  return 'Save failed. '+message+' Your edits are kept here.';
 }
 // Floating browser accessory bars may not resize the viewport. Keep actions above
 // the form for the entire touch-edit session, including blur between pointer down/up.
 function setTouchEditing(active){
  if(!root)return;
  touchEditing=active;
  const dock=$('qmDocumentDock'),content=$('qmContent');
  if(active){root.setAttribute('data-qm-editing','');if(dock.nextElementSibling!==content)content.before(dock);}
  else{root.removeAttribute('data-qm-editing');root.removeAttribute('data-qm-compact');root.removeAttribute('data-qm-viewport');root.style.removeProperty('--qm-edit-height');root.style.removeProperty('--qm-edit-top');if(content.nextElementSibling!==dock)content.after(dock);cancelAnimationFrame(editingFrame);editingFrame=0;revealEditingField=false;}
  $('qmDoneEditing').hidden=!active;
 }
 function syncEditingViewport(reveal=false){
  if(!touchEditing||!root?.open)return;
  revealEditingField=revealEditingField||reveal;
  if(editingFrame)return;
  editingFrame=requestAnimationFrame(()=>{
   editingFrame=0;if(!touchEditing||!root?.open)return;
   const v=g.visualViewport;
   // Magnification owns its own pan/zoom. Never resize the layout to a zoomed view.
   if(v&&Math.abs(v.scale-1)<.05&&v.height>0){root.setAttribute('data-qm-viewport','');root.toggleAttribute('data-qm-compact',v.height<360);root.style.setProperty('--qm-edit-height',Math.max(120,Math.min(900,v.height-12))+'px');root.style.setProperty('--qm-edit-top',(v.offsetTop+6)+'px');}
   else{root.removeAttribute('data-qm-compact');root.removeAttribute('data-qm-viewport');root.style.removeProperty('--qm-edit-height');root.style.removeProperty('--qm-edit-top');}
   const reveal=revealEditingField;revealEditingField=false;
   if(reveal&&(!v||Math.abs(v.scale-1)<.05)){
    const field=document.activeElement,content=$('qmContent');
    if(field?.matches('#qmEditor input[data-qm-edit],#qmEditor textarea[data-qm-edit],#qmEditor select[data-qm-edit]')){
     const b=field.getBoundingClientRect(),c=content.getBoundingClientRect(),tabs=root.querySelector('.qm-tabs').getBoundingClientRect();
     const top=Math.max(c.top,tabs.bottom)+10,bottom=c.bottom-10;
     const delta=b.top<top||b.height>bottom-top?b.top-top:b.bottom>bottom?b.bottom-bottom:0;
     if(delta)content.scrollTop+=delta;
    }
   }
  });
 }
 function editingResize(){syncEditingViewport(true);}
 function editingScroll(){syncEditingViewport();}
 function editingFocus(event){
  if(!allowed()||busy||tab!=='editor'||doc?.status!=='draft')return;
  if(!(g.navigator.maxTouchPoints>0||g.matchMedia('(any-pointer: coarse)').matches))return;
  if(!event.target.matches('#qmEditor input[data-qm-edit]:not([type=checkbox]),#qmEditor textarea[data-qm-edit],#qmEditor select[data-qm-edit]'))return;
  setTouchEditing(true);syncEditingViewport(true);
 }
 function quickReview(){return step==='details'&&doc?.status==='draft'&&!!g.BlackFlagQuartermaster.jobCharge(doc)&&!!$('qmSaveReview');}
 function syncSaveUI(){
  if(!root)return;
  const phase=sync?.status().pending?'pending':saveInFlight?'saving':saveError?'failed':dirty?'unsaved':state?'saved':'unavailable';
  const text={pending:'Save result unconfirmed',saving:'Saving…',failed:'Save failed · edits kept',unsaved:'Unsaved changes',saved:storageMode==='cloud'?'Saved across devices':'Saved on this device',unavailable:'No saved workspace open'}[phase];
  root.dataset.saveState=phase;if($('qmStorageKind'))$('qmStorageKind').textContent=storageMode==='cloud'?(captain?'Private ship records · across devices':'Across devices · private to this account'):'Device records · 25 MiB backup capacity';
  if($('qmStorageLabel'))$('qmStorageLabel').textContent=text;
  if($('qmDockSaveState'))$('qmDockSaveState').textContent=text;
  if($('qmSaveState'))$('qmSaveState').textContent=state?(phase==='saved'?`${storageMode==='cloud'?'Cloud':'Saved device'} workspace · revision ${state.revision}`:`${text} · last saved revision ${state.revision}`):'Choose a business to begin.';
  const dock=$('qmDocumentDock');if(dock)dock.hidden=tab!=='editor'||!doc;
  if($('qmDockMessage')){$('qmDockMessage').hidden=!saveError;$('qmDockMessage').textContent=saveError?saveFailureText(saveError):'';}
  if(doc){
   $('qmDockStep').textContent={details:'1 of 3 · Customer & job',items:'2 of 3 · Items & quantities',review:'3 of 3 · Review & PDF'}[step];
   const reviewed=doc.taxConfirmed&&doc.taxRate!=='';
   let total='Review amounts';
   try{const totals=g.BlackFlagQuartermaster.calculateTotals(doc.lines,reviewed?doc.taxRate:'0');total=money(totals.totalCents);}catch(_){}
   $('qmRunningTotal').textContent=total;
   $('qmTotalLabel').textContent=reviewed?(doc.type==='quote'?'Quote total':'Invoice total'):'Subtotal before tax';
   $('qmSaveDocument').textContent=saveInFlight?'Saving…':saveError?.code==='CONFLICT'?'Save blocked':saveError?'Retry save':dirty?'Save draft':doc.status==='finalized'?'Finalized':'Saved';
   $('qmNextStep').textContent={details:quickReview()?'Save & review':'Continue to items',items:'Review document',review:'Prepare PDF'}[step];
  }
  for(const [id,label]of [['qmSaveBusiness','Save business details'],['qmSavePart','Save item']])if($(id))$(id).textContent=saveInFlight?'Saving…':saveError?'Retry save':label;
  const guidance=$('qmReviewGuidance');if(guidance)guidance.textContent=saveInFlight?'Saving your draft. PDF and finalization will be available when the save completes.':saveError?'Your changes are not saved. '+(saveError.code==='CONFLICT'?'Reopen the saved copy to resolve the conflict.':'Retry the save before preparing a PDF or finalizing.'):dirty?'Save your changes to include them in the PDF.':doc?.status==='finalized'?'This finalized copy is read-only. You can open or download its PDF.':doc&&(!doc.taxConfirmed||doc.taxRate==='')?'Your draft is saved. Enter the tax rate and confirm your review before finalizing.':'Your draft is saved. Prepare a PDF now, or finalize when you are ready to lock this copy.';
 }
 function controls(){if(!root)return;syncSaveUI();renderSync();root.setAttribute('aria-busy',String(busy));root.querySelectorAll('button,input,select,textarea').forEach(n=>{n.disabled=busy||!allowed()||n.hasAttribute('data-qm-retired')||(n.hasAttribute('data-qm-edit')&&doc?.status==='finalized');});if($('qmClose'))$('qmClose').disabled=false;if($('qmPdf'))$('qmPdf').disabled=busy||!doc||dirty||!!saveError||!allowed();if($('qmFinalize'))$('qmFinalize').disabled=busy||!doc||doc.status==='finalized'||dirty||!!saveError||!allowed();if($('qmConvertInvoice'))$('qmConvertInvoice').disabled=busy||doc?.type!=='quote'||doc?.status!=='finalized'||!allowed();if($('qmSaveDocument'))$('qmSaveDocument').disabled=busy||!doc||doc.status==='finalized'||(!dirty&&!saveError)||saveError?.code==='CONFLICT'||!allowed();if($('qmNextStep'))$('qmNextStep').disabled=busy||!doc||!allowed()||(step==='review'&&(dirty||!!saveError));
  if(saveError?.code==='CONFLICT'){if($('qmSaveReview'))$('qmSaveReview').disabled=true;if(quickReview())$('qmNextStep').disabled=true;}
  if(sync?.status().pending)root.querySelectorAll('button,input,select,textarea').forEach(n=>{if(!['qmClose','qmCloudCheck','qmPendingDownload','qmPendingRetry','qmPendingDiscard','qmBusiness'].includes(n.id))n.disabled=true;});
  for(const id of ['qmCloudInspect','qmCloudEnable','qmCloudOpen','qmCloudLocal'])if($(id))$(id).disabled=busy||dirty||!allowed()||!!sync?.status().pending;
  if(captain&&$('qmBusiness'))$('qmBusiness').disabled=true;
  if($('qmRestoreFile')&&storageMode==='cloud')$('qmRestoreFile').disabled=true;
 }
 async function task(fn,{saving=false}={}){if(!allowed()||busy){if(!allowed())close(true,'Your Admiral session ended. Sign in again to reopen this workspace.');return;}const e=epoch,m=mark;busy=true;saveInFlight=saving;if(saving)status(storageMode==='cloud'?'Saving across devices…':'Saving changes on this device…');controls();try{if(saving&&dirty&&tab==='editor'&&sync){captureRecovery();await recoveryFlight;if(recoveryError)throw recoveryError;}if(!await verifyWorkspace())throw Error('Workspace access could not be verified.');if(e!==epoch||m!==mark||!allowed())throw Error('The workspace changed before this action completed.');const valid=()=>{if(e!==epoch||m!==mark)throw Error('This action was cancelled.');return guard();};await fn(valid);valid();if(saving)saveError=null;}catch(error){if(e===epoch&&root){if(saving)saveError={code:error.code,name:error.name,message:error.message};status(saving?saveFailureText(saveError):error?.code==='CONFLICT'?'Another action updated this business. Reopen the saved record before making further changes. Your unsaved form has been kept.':error.message||'The action could not be completed.','error');if(!allowed())close(true,'Your Admiral session ended. Saved device records remain available after sign-in.');}}finally{if(e===epoch){busy=false;saveInFlight=false;controls();}}}
 function dirtyNow(){dirty=true;captureRecovery();clearDownload();status(saveError?saveFailureText(saveError):'Unsaved changes. Save before finalizing or preparing a PDF.',saveError?'error':'info');controls();}
 function discard(){const yes=!dirty||g.confirm('Leave these unsaved changes? Earlier saved records will stay intact.');if(yes&&dirty)clearRecovery();return yes;}
 function clearDownload(){downloadUrls.forEach(u=>URL.revokeObjectURL(u));downloadUrls=[];const n=$('qmDownloadReady');if(n){n.hidden=true;n.replaceChildren();}}
 function preparedDownload(bytes,type,name,label){
  clearDownload();const url=URL.createObjectURL(new Blob([bytes],{type}));downloadUrls.push(url);
  const box=$('qmDownloadReady');box.hidden=false;const copy=document.createElement('span');copy.textContent=label;
  const pdf=type==='application/pdf',checkAccess=e=>{if(!allowed()){e.preventDefault();close(true,pdf?'Sign in again before opening or downloading this PDF.':'Sign in again before downloading.');}};
  const a=document.createElement('a');a.href=url;a.download=name;a.className='qm-download';a.textContent=pdf?'Download PDF':'Download backup';a.addEventListener('click',checkAccess);
  if(pdf){
   a.target='_blank';a.rel='noopener noreferrer';
   const open=document.createElement('a');open.href=url;open.target='_blank';open.rel='noopener noreferrer';open.className='qm-open-pdf';open.textContent='Open PDF in new tab';open.addEventListener('click',checkAccess);
   const actions=document.createElement('div');actions.className='qm-actions';actions.append(open,a);box.append(copy,actions);
  }else box.append(copy,a);
  box.scrollIntoView({block:'nearest',behavior:'smooth'});
 }
 function captureRecovery(){
  if(!sync||!dirty||tab!=='editor'||doc?.status!=='draft')return;
  const owner=sync,id=recoveryId,value={document:clone(doc),baseRevision:doc.revision,mode:storageMode,step};
  recoveryFlight=recoveryFlight.catch(()=>{}).then(()=>owner.putRecovery(id,value)).then(()=>{if(owner===sync)recoveryError=null;}).catch(error=>{if(owner===sync){recoveryError=error;status('Draft recovery could not be stored on this device. Keep this page open until you can save.','error');}});
 }
 async function clearRecovery(){if(!sync)return;const owner=sync,id=recoveryId;await recoveryFlight;try{await owner.removeRecovery(id);if(owner===sync){recoveries=recoveries.filter(r=>r.id!==id);recoveryId=uuid();recoveryError=null;}}catch(_){} }
 function renderSync(){
  const box=$('qmSyncPanel'),recovery=$('qmRecoveryPanel');if(!box||!recovery)return;box.hidden=!sync;recovery.hidden=true;if(!sync)return;
  const pending=sync.status().pending||pendingResult?.state==='unchecked',name=state?.business.name||selectedBusiness()?.name||'This business';
  if(pending){box.innerHTML=`<div class="qm-sync-card qm-sync-attention"><div><small>SAVE RECOVERY</small><h3>Check this save before continuing</h3><p>${pendingResult?.state==='retryable'?'The server has not recorded this change. You can retry the retained request.':pendingResult?.state==='conflict'?'The saved cloud workspace has changed. Download your retained change, then open the latest saved copy.':'Your change is retained on this device. Check whether the server received it before sending anything again.'}</p></div><div class="qm-actions"><button id="qmCloudCheck" class="qm-primary">Check save result</button><button id="qmPendingDownload">Keep recovery file</button>${pendingResult?.state==='retryable'?'<button id="qmPendingRetry">Retry retained save</button>':''}${['retryable','conflict'].includes(pendingResult?.state)?'<button id="qmPendingDiscard">Discard retained request</button>':''}</div></div>`;
  }else if(storageMode==='cloud'){
   const receipt=sync.status(),when=receipt.savedAt?new Date(receipt.savedAt).toLocaleString():'';
   const compact=captain&&state&&receipt.cloudRevision>0;
   const expanded=compact&&box.querySelector('details.qm-sync-details')?.open;
   const card=`<div class="qm-sync-card qm-sync-connected"><div><small>TRADE WINDS · ACROSS DEVICES</small><h3>${esc(name)}</h3><p>${state?`${receipt.cloudRevision?'Cloud revision '+receipt.cloudRevision+' · '+esc(when):'Save your business details to start this ship’s books.'}`:'Cloud records could not be opened. Retry to verify the saved copy.'}</p></div><div class="qm-actions"><button id="qmCloudRefresh">Refresh saved records</button>${captain?'':'<button id="qmCloudLocal">Open device records</button>'}</div></div>`;
   box.innerHTML=compact?`<details class="qm-sync-details" ${expanded?'open':''}><summary>Sync details</summary>${card}</details>`:card;
  }else if(cloudPreview){
   const cloud=cloudPreview.workspace;
   box.innerHTML=`<div class="qm-sync-card"><div><small>ACROSS DEVICES · PREVIEW</small><h3>${esc(name)}</h3><p>This device: ${state?.catalog.length||0} catalog items · ${state?.documents.length||0} documents.${cloud?` Cloud: ${cloud.catalog.length} catalog items · ${cloud.documents.length} documents.`:' No cloud workspace exists yet.'}</p><p>${cloud?'Open the existing cloud copy. Device records stay here and are not merged or replaced.':'Copy this saved business workspace to your private cloud. Its document numbers and revisions will stay the same. Device records stay here.'} ${selected.startsWith('planned:')?'HouseHull remains a planning workspace.':''}</p></div><div class="qm-actions"><button id="${cloud?'qmCloudOpen':'qmCloudEnable'}" class="qm-primary">${cloud?'Open cloud workspace':'Use across devices'}</button><button id="qmCloudInspect">Check again</button></div></div>`;
  }else{
   box.hidden=tab==='editor';
   box.innerHTML=`<div class="qm-sync-card"><div><small>TRADE WINDS</small><h3>Take this business across devices</h3><p>Preview your saved records, then choose whether to use them on your other devices.</p></div><button id="qmCloudInspect">Preview across devices</button></div>`;
  }
  const waiting=recoveries.filter(r=>r.value.mode===storageMode&&r.id!==recoveryId);
  if(waiting.length&&!pending){recovery.hidden=false;recovery.innerHTML=`<div class="qm-sync-card qm-sync-attention"><div><small>DRAFT RECOVERY · THIS DEVICE</small><h3>${waiting.length===1?'An unsaved draft is waiting':`${waiting.length} unsaved drafts are waiting`}</h3><p>These changes are separate from saved business records. Resume only when the saved document revision still matches.</p>${waiting.map(r=>{const d=r.value.document,current=state?.documents.find(x=>x.id===d.id),can=current?.status==='draft'&&current.revision===r.value.baseRevision;return `<div class="qm-recovery-row"><strong>${esc(d.job?.name||d.number||'Unsaved draft')}</strong><span>${can?'Ready to resume':'Saved revision changed · recovery file available'}</span><div class="qm-actions">${can?`<button data-qm-recover="${esc(r.id)}">Resume draft</button>`:''}<button data-qm-recovery-file="${esc(r.id)}">Keep recovery file</button><button data-qm-forget="${esc(r.id)}">Discard recovery</button></div></div>`;}).join('')}</div></div>`;}
 }
 async function useCloud(valid){const owner=sync;state=await owner.open();valid();storageMode='cloud';store?.close();store=g.BlackFlagQuartermaster.createStore({scope:owner.scope,indexedDB:g.indexedDB,guard, persistence:owner.persistence});await owner.preference('cloud');valid();}
 async function finishReconciliation(result,valid){
  pendingResult=result;valid();
  if(result.state==='confirmed'){
   if(dirty&&!result.owned){pendingResult=null;saveError=null;renderAll();status('The other save is confirmed. Your separate unsaved draft is still here. Review it against the latest saved copy before saving.');return;}
   const id=doc?.id;await useCloud(valid);doc=id?clone(state.documents.find(d=>d.id===id)||null):null;dirty=false;saveError=null;await clearRecovery();valid();pendingResult=null;renderAll();status('Save confirmed across devices. The retained request was not sent again.','success');
  }else{renderAll();status(result.state==='conflict'?'Cloud records changed. Your retained request is available for review.':result.state==='retryable'?'No server receipt exists for this request. An explicit retry is available.':'No pending save remains.');}
 }
 async function syncClick(b){
  if(!sync)return false;
  const id=b.id;if(captain&&['qmCloudLocal','qmCloudInspect','qmCloudEnable'].includes(id))return true;const recId=b.dataset.qmRecover||b.dataset.qmRecoveryFile||b.dataset.qmForget;
  if(!['qmCloudInspect','qmCloudEnable','qmCloudOpen','qmCloudRefresh','qmCloudLocal','qmCloudCheck','qmPendingRetry','qmPendingDownload','qmPendingDiscard'].includes(id)&&!recId)return false;
  if(['qmCloudInspect','qmCloudEnable','qmCloudOpen','qmCloudLocal'].includes(id)&&dirty){status('Save or discard your current edits before switching storage.');return true;}
  await task(async valid=>{
   if(id==='qmCloudInspect'){cloudPreview=await sync.inspect();valid();renderSync();status('Across-devices preview ready. No business records were changed.');}
   else if(id==='qmCloudEnable'){
    if(!g.confirm(`Use ${selectedBusiness().name} across devices? Copy its saved catalog and documents to your account’s cloud workspace. Device records stay here.`))return;
    state=await sync.enable(await localStore.load());valid();await useCloud(valid);doc=null;dirty=false;saveError=null;cloudPreview=null;tab='overview';renderAll();status('Business is ready across devices. Original device records remain intact.','success');
   }else if(id==='qmCloudOpen'){await useCloud(valid);doc=null;dirty=false;saveError=null;tab='overview';recoveries=await sync.getRecovery();valid();renderAll();status('Cloud workspace opened. Original device records remain intact.','success');}
   else if(id==='qmCloudRefresh'){
    if(!discard())return;await useCloud(valid);doc=null;dirty=false;saveError=null;tab='overview';recoveries=await sync.getRecovery();valid();renderAll();status('Latest saved cloud records opened.','success');
   }else if(id==='qmCloudLocal'){
    if(!g.confirm('Open the original records stored on this device? Later cloud changes are not copied back.'))return;
    store?.close();localStore=g.BlackFlagQuartermaster.createStore({scope:sync.scope,indexedDB:g.indexedDB,guard});store=localStore;state=await store.load();valid();await sync.preference('local');valid();storageMode='local';doc=null;dirty=false;saveError=null;cloudPreview=null;tab='overview';recoveries=await sync.getRecovery();valid();renderAll();status('Original device records opened. Cloud records remain intact.');
   }else if(id==='qmCloudCheck')await finishReconciliation(await sync.checkPending(),valid);
   else if(id==='qmPendingRetry'){await finishReconciliation(await sync.retryPending(),valid);status('Retained save confirmed across devices.','success');}
   else if(id==='qmPendingDownload'){const retained=await sync.getPending();valid();if(!retained)throw Error('No retained request remains.');preparedDownload(JSON.stringify({schema:'blackflag.quartermaster.recovery.v1',scope:sync.scope,pending:retained},null,2),'application/json','Quartermaster-save-recovery-'+date()+'.json','Private save recovery is ready. This is not a business backup.');$('qmDownloadReady a').textContent='Download recovery';}
   else if(id==='qmPendingDiscard'){
    if(!g.confirm('Discard the retained request without sending it? Keep a recovery file first if you need these changes. Saved cloud records remain intact.'))return;
    const result=await sync.discardPending();valid();if(dirty&&!result.owned){pendingResult=null;saveError=null;renderAll();status('The retained request was cleared. Your separate unsaved draft is still here.');return;}if(result.workspace){await useCloud(valid);}else{storageMode='local';store=localStore;state=await store.load();valid();}pendingResult=null;dirty=false;saveError=null;doc=null;tab='overview';renderAll();status('Retained request cleared. Saved records reopened.');
   }else if(recId){
    const record=recoveries.find(r=>r.id===recId);if(!record)throw Error('Recovery draft is unavailable.');
    if(b.dataset.qmRecoveryFile){preparedDownload(JSON.stringify({schema:'blackflag.quartermaster.recovery.v1',scope:sync.scope,recovery:record},null,2),'application/json','Quartermaster-draft-recovery-'+date()+'.json','Private draft recovery is ready. This is not a business backup.');$('qmDownloadReady a').textContent='Download recovery';}
    else if(b.dataset.qmForget){if(!g.confirm('Discard this unsaved recovery draft? Saved records will remain intact.'))return;await sync.removeRecovery(recId);valid();recoveries=recoveries.filter(r=>r.id!==recId);renderSync();}
    else{if(!discard())return;const latest=await store.load();valid();const saved=latest.documents.find(d=>d.id===record.value.document.id);if(!saved||saved.status!=='draft'||saved.revision!==record.value.baseRevision)throw Error('Saved revision changed. Keep the recovery file and review the current saved copy.');state=latest;doc=clone(record.value.document);recoveryId=uuid();dirty=true;saveError=null;step=['details','items','review'].includes(record.value.step)?record.value.step:'details';tab='editor';captureRecovery();await recoveryFlight;if(recoveryError)throw recoveryError;valid();renderAll();status('Unsaved draft copied into this editor. Review it, then save. The original recovery remains available.');}
   }
  });return true;
 }

 function field(id,label,value='',type='text',extra=''){return `<label>${label}<input id="${id}" type="${type}" value="${esc(value)}" ${extra} autocomplete="off"></label>`;}
 function shell(){
  const icon=body=>`<svg class="qm-ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`;
  return `<div class="qm-shell"><header class="qm-head"><div class="qm-head-title"><div class="qm-brand-mark" aria-hidden="true"><img src="black_flag_platform_icon.png" alt="" width="40" height="40"></div><div><small>BLACK FLAG · ADMIRAL BUSINESS SUPPORT</small><h1 id="qmTitle" tabindex="-1">Quotes &amp; invoices</h1></div></div><div class="qm-head-actions"><span class="qm-release">Quartermaster ${BUILD}</span><button id="qmClose" type="button">${icon('<path d="m10 6-6 6 6 6M4 12h16"/>')}<span>Back to Command</span></button></div></header><main id="qmContent"><div class="qm-scope"><label><span>Business workspace</span><select id="qmBusiness"><option value="">Choose a business</option></select></label><div class="qm-scope-copy"><strong><span class="qm-device-dot" aria-hidden="true"></span><span id="qmStorageLabel">No saved workspace open</span></strong><span id="qmStorageKind">Device records · 25 MiB backup capacity</span><details class="qm-storage-details" ${captain?'hidden':''}><summary>Storage &amp; backup details</summary><p>Device records stay on this browser until you choose across devices. Keep a private backup before moving work. Supported backup capacity: 25 MiB compact JSON; changes that exceed it are not saved.</p><div id="qmScopeName"></div></details></div></div><nav class="qm-tabs" role="tablist" aria-label="Business support"><button data-qm-tab="overview" role="tab">${icon('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>')}<span>Overview</span></button><button data-qm-tab="catalog" role="tab">${icon('<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 5v9l9 5 9-5V8M12 13v9M7.5 5.5l9 5"/>')}<span>Parts &amp; services</span></button><button data-qm-tab="documents" role="tab">${icon('<path d="M14 3H6a2 2 0 0 0-2 2v15h16V9l-6-6Zm0 0v6h6M8 13h8M8 17h5"/>')}<span>Quotes &amp; invoices</span></button><button data-qm-tab="editor" id="qmEditorTab" role="tab" hidden>${icon('<path d="m15 4 5 5M4 20l5-1L21 7l-5-5L4 14v6Z"/>')}<span>Document</span></button><button data-qm-tab="settings" role="tab">${icon('<path d="M4 7h6m4 0h6M4 17h10m4 0h2"/><circle cx="12" cy="7" r="2"/><circle cx="16" cy="17" r="2"/>')}<span>Business &amp; backup</span></button></nav><p id="qmStatus" role="status" aria-live="polite">Verifying Admiral authority…</p><div class="qm-workspace-content"><section id="qmSyncPanel" aria-label="Across devices" hidden></section><section id="qmRecoveryPanel" aria-label="Draft recovery" hidden></section><section id="qmOverview" class="qm-panel"></section><section id="qmCatalog" class="qm-panel" hidden></section><section id="qmDocuments" class="qm-panel" hidden></section><section id="qmEditor" class="qm-panel" hidden></section><section id="qmSettings" class="qm-panel" hidden></section><div id="qmDownloadReady" hidden></div></div></main><aside id="qmDocumentDock" class="qm-document-dock" aria-label="Document actions" hidden><div class="qm-dock-context"><strong id="qmDockStep" tabindex="-1"></strong><span id="qmDockSaveState"></span></div><div class="qm-dock-total"><span id="qmTotalLabel">Quote total</span><strong id="qmRunningTotal"></strong></div><div class="qm-dock-actions"><button id="qmDoneEditing" type="button" hidden>Done editing</button><button id="qmSaveDocument" class="qm-primary" type="button">Save draft</button><button id="qmNextStep" type="button">Continue to items</button></div><p id="qmDockMessage" hidden></p></aside><footer class="qm-foot"><span id="qmSaveState">Choose a business to begin.</span><span>USD · Nothing is sent or ordered automatically.</span></footer></div>`;
 }
 function backupLimit(){return g.BlackFlagQuartermaster.BACKUP_MAX_BYTES;}
 function selectedBusiness(){return businesses.find(b=>b.id===selected);}
 function ready(){return !!state?.business?.name&&!!state?.business?.prefix;}
 function isHouseHull(){if(captain)return false;return selected==='planned:househull-exterior'||/house\s*hull/i.test(selectedBusiness()?.name||'')||selected==='househull-exterior';}
 function renderOverview(){
  const n=$('qmOverview');if(!state){n.innerHTML='<div class="qm-empty"><strong>Start with a business</strong>Choose the business whose catalog and documents you want to work on.</div>';return;}
  const active=state.catalog.filter(x=>x.active),drafts=state.documents.filter(x=>x.status==='draft'),finalized=state.documents.filter(x=>x.status==='finalized'),houseHull=isHouseHull(),recent=[...state.documents].reverse().slice(0,3);
  const icon=body=>`<svg class="qm-ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`,arrow=icon('<path d="M5 12h14m-5-5 5 5-5 5"/>'),paper=icon('<path d="M14 3H6a2 2 0 0 0-2 2v15h16V9l-6-6Zm0 0v6h6M8 13h8M8 17h5"/>');
  const artwork=houseHull?`<svg class="qm-house-elevation" viewBox="0 0 360 210" aria-hidden="true" focusable="false"><g class="qm-art-guides"><path d="M24 18v12m-6-6h12M46 184v18m285-18v18M46 195h285m-290 5 10-10m275 10 10-10M349 106v70m-5-75 10 10m-10 60 10 10M338 106h19M338 176h19"/><path d="M46 184V99M331 184v-72" stroke-dasharray="3 5"/></g><g class="qm-art-structure"><path d="M18 176h324M46 99l113-71 114 71M38 99l121-78 122 78M61 94v82h196V94M219 60V32h20v41M215 32h28M257 176h74v-66l-77-26M267 89l72 21h-82"/><path d="M64 104h190M64 115h24m37 0h19m34 0h16m37 0h23M64 126h24m37 0h19m34 0h16m37 0h23M64 137h24m37 0h19m34 0h16m37 0h23M64 148h80m34 0h76M64 159h80m34 0h76M64 170h80m34 0h76M261 120h66M261 132h10m50 0h6M261 144h10m50 0h6M261 156h10m50 0h6M261 168h10m50 0h6" class="qm-art-siding"/><path d="M88 109h37v34H88zM93 114h27v24H93zM106.5 114v24M93 126h27M194 109h37v34h-37zM199 114h27v24h-27zM212.5 114v24M199 126h27M144 115h34v61h-34zM150 121h22v32h-22zM150 158h22v12h-22zM146 66h27v27h-27zM150 70h19v19h-19zM159.5 70v19M150 79.5h19M271 126h50v50h-50zM275 132h42M275 140h42M275 148h42M275 156h42M275 164h42M137 176v5h48v-5"/><path d="M184 158h2M41 176v-18m0 9c-12-2-16-10-10-15 8-5 11 5 10 15Zm0-4c1-13 9-19 14-12 5 7-4 13-14 12Z"/></g></svg>`:`<svg class="qm-document-art" viewBox="0 0 360 210" aria-hidden="true" focusable="false"><g class="qm-art-guides"><path d="M66 35h20m-10-10v20M274 163h20m-10-10v20M62 191h235"/><circle cx="192" cy="103" r="82" stroke-dasharray="3 7"/></g><g class="qm-art-structure"><path d="M129 40h111l22 22v119H129z"/><path d="M97 25h101l29 29v117H97z" fill="#f4f3e9"/><path d="M198 25v29h29M115 79h94M115 96h94M115 113h94M115 130h94M115 147h45M115 49h48M115 60h31M179 79v51"/></g></svg>`;
  n.innerHTML=`<div class="qm-studio-hero ${houseHull?'qm-househull-hero':'qm-business-hero'}"><div class="qm-hero-copy"><span class="qm-studio-eyebrow">${houseHull?'EXTERIOR PROJECT WORKSPACE':'YOUR BUSINESS WORKSPACE'}</span><h2 title="${esc(state.business.name||selectedBusiness()?.name)}">${esc(state.business.name||selectedBusiness()?.name)}</h2><p>${houseHull?'Good work starts with a clear quote.':'Your products, services and customer documents.'}</p><div class="qm-actions"><button id="qmNewQuote" class="qm-primary" type="button">${icon('<path d="M12 5v14M5 12h14"/>')}<span>New quote</span></button><button id="qmNewInvoice" type="button">New invoice</button></div></div><div class="qm-hero-art">${artwork}</div><div class="qm-studio-metrics"><div><strong>${active.length}</strong><span>Active parts<br> &amp; services</span></div><div><strong>${drafts.length}</strong><span>Saved drafts</span></div><div><strong>${finalized.length}</strong><span>Finalized copies</span></div></div></div><div class="qm-overview-workgrid"><section class="qm-recent"><div class="qm-recent-head"><h3>Recent documents</h3><span>${state.documents.length} saved</span></div>${recent.length?`<div class="qm-recent-list">${recent.map(x=>{const type=x.type==='quote'?'Quote':'Invoice',customer=x.customer?.name||'Customer not entered',job=x.job?.name||'Job not entered';return `<button class="qm-recent-row" data-qm-open-doc="${esc(x.id)}" type="button" aria-label="Open ${esc(type)} ${esc(x.number)} for ${esc(customer)}"><span class="qm-recent-icon">${paper}</span><span class="qm-recent-identity"><strong title="${esc(customer)}">${esc(customer)}</strong><span class="qm-recent-job" title="${esc(job)}">${esc(job)}</span><span class="qm-recent-number" title="${esc(x.number)}">${esc(type)} · ${esc(referenceLabel(x))}</span></span><span class="qm-recent-value"><strong>${esc(money(x.totals?.totalCents||0))}</strong><span class="qm-recent-status"><span class="qm-pill ${x.status==='finalized'?'finalized':'draft'}">${x.status==='finalized'?'Finalized':'Draft'}</span>${x.isSample?'<span class="qm-recent-sample">Sample</span>':''}</span></span><span class="qm-recent-arrow">${arrow}</span></button>`;}).join('')}</div>`:'<div class="qm-recent-empty"><span class="qm-recent-icon">'+paper+'</span><div><strong>Your first document starts here.</strong><p>Create a quote or invoice above. Saved work will appear here.</p></div></div>'}</section><aside class="qm-workspace-links" aria-label="Workspace essentials"><button id="qmOverviewCatalog" class="qm-workspace-link" type="button"><span class="qm-link-icon">${icon('<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 5v9l9 5 9-5V8M12 13v9M7.5 5.5l9 5"/>')}</span><span><strong>Open parts &amp; services</strong><small>Part numbers, units &amp; pricing</small></span>${arrow}</button><button id="qmOverviewSetup" class="qm-workspace-link" type="button"><span class="qm-link-icon">${icon('<path d="M4 7h6m4 0h6M4 17h10m4 0h2"/><circle cx="12" cy="7" r="2"/><circle cx="16" cy="17" r="2"/>')}</span><span><strong>Business setup</strong><small>Business details &amp; backup</small></span>${arrow}</button></aside></div>${houseHull?`<div class="qm-studio-example"><div class="qm-example-symbol">${icon('<path d="m3 11 9-7 9 7M5 10v10h14V10M9 20v-7h6v7"/>')}</div><div class="qm-example-copy"><h3>Your HouseHull example</h3><p>Example quantities and prices are illustrative.</p></div><div class="qm-actions"><button id="qmSampleCatalog" type="button">Load example catalog</button><button id="qmExampleQuote" type="button">Create example quote ${arrow}</button></div></div>`:''}<p class="qm-studio-note">Each business keeps its own records. You decide when to share a PDF; supplier orders, payments and ledger entries are separate.</p>`;
 }
 function renderCatalog(query=''){const n=$('qmCatalog');if(!state){n.innerHTML='<div class="qm-empty">Choose a business first.</div>';return;}const q=query.toLowerCase(),items=state.catalog.filter(x=>[x.code,x.description,x.supplierSku,x.manufacturerPart].join(' ').toLowerCase().includes(q));n.innerHTML=`<div class="qm-toolbar"><div><h2>Parts &amp; services</h2><p class="qm-muted">One catalog for this business’s quotes and invoices.</p></div><button id="qmAddPart" class="qm-primary" type="button">Add part or service</button></div><label>Search code, description or supplier reference<input id="qmCatalogSearch" type="search" value="${esc(query)}" placeholder="Find an item"></label><div id="qmPartForm" class="qm-card" hidden style="margin-top:18px"></div><div class="qm-table-scroll" style="margin-top:18px"><table><thead><tr><th>Part / service</th><th>Description</th><th>Unit &amp; package</th><th>Sell price</th><th>Action</th></tr></thead><tbody>${items.length?items.map(x=>`<tr data-qm-search="${esc([x.code,x.description,x.supplierSku,x.manufacturerPart].join(' ').toLowerCase())}"><td><b class="qm-code">${esc(x.code)}</b><small>${x.active?'Active':'Retired'} · revision ${x.revision}</small></td><td>${esc(x.description)}<small>${esc(x.specification||'')}</small>${x.supplierSku?`<small>Supplier SKU: ${esc(x.supplierSku)}</small>`:''}</td><td>${esc(x.unit)}<small>${esc(x.packageDescription||'Package not defined')}</small></td><td class="qm-right">${x.unitPrice===''?'Not set':esc(money(Math.round(Number(x.unitPrice)*100)))}</td><td><button type="button" data-qm-edit-item="${esc(x.id)}" ${x.active?'':'data-qm-retired disabled'}>Edit</button>${x.active?` <button type="button" data-qm-retire="${esc(x.id)}">Retire</button>`:''}</td></tr>`).join(''):'<tr><td colspan="5">No matching items. Add a part or service to begin.</td></tr>'}</tbody></table></div>`;}
 function showPart(id){if(!ready()){switchTab('settings');status('Save the business name and part-number prefix before adding items.');return;}if(!discard())return;partId=id||null;dirty=false;saveError=null;const x=state.catalog.find(x=>x.id===id)||{kind:'material',unit:'piece',unitPrice:'',cost:''};const n=$('qmPartForm');n.hidden=false;n.innerHTML=`<h3>${id?'Edit catalog item':'New catalog item'}</h3><div class="qm-grid"><label>Item kind<select id="qmPartKind"><option value="material" ${x.kind==='material'?'selected':''}>Material / product</option><option value="service" ${x.kind==='service'?'selected':''}>Labor / service</option></select></label>${field('qmPartCode','Business part / service number',x.code||'','text',`maxlength="64" ${id?'readonly':''} placeholder="Leave blank to assign automatically"`)}${field('qmPartDescription','Description',x.description||'','text','maxlength="240"')}${field('qmPartSpec','Variant / size / color / profile',x.specification||'','text','maxlength="300"')}${field('qmPartUnit','Purchasing / billing unit',x.unit||'','text','maxlength="40" placeholder="piece, carton, hour, job…"')}${field('qmPartPackage','Package / stock quantity',x.packageDescription||'','text','maxlength="300" placeholder="12 ft per piece, 200 sq ft per carton…"')}${field('qmPartPrice','Selling price per displayed unit (USD)',x.unitPrice||'','text','inputmode="decimal" maxlength="20" placeholder="Not set"')}${field('qmPartCost','Internal cost per unit (optional)',x.cost||'','text','inputmode="decimal" maxlength="20"')}${field('qmPartManufacturer','Manufacturer part number',x.manufacturerPart||'','text','maxlength="120"')}${field('qmPartSupplier','Supplier name',x.supplier||'','text','maxlength="160"')}${field('qmPartSku','Supplier SKU',x.supplierSku||'','text','maxlength="120"')}<p class="qm-muted">Supplier references keep leading zeros. Internal cost stays out of customer PDFs. Different package sizes need separate verified catalog definitions in this release.</p></div><div class="qm-actions" style="margin-top:18px"><button id="qmSavePart" class="qm-primary" type="button">Save item</button><button id="qmCancelPart" type="button">Cancel</button></div>`;n.scrollIntoView({block:'start',behavior:'smooth'});$('qmPartDescription').focus({preventScroll:true});controls();}
 let documentPage=0;
 const documentPageSize=50;
 function normalizeSearch(value){return value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase();}
 function referenceLabel(d){
  if(!captain||d.type!=='quote')return d.number;
  const match=/^(.+)-QTE-\d{4}-L[0-9A-F]{32}-(\d{6,})$/i.exec(d.number);
  return match?match[1]+'-Q'+match[2]:d.number;
 }
 function referenceMarkup(d){
  const label=referenceLabel(d);
  if(label===d.number)return '<span class="qm-code">'+esc(d.number)+'</span>';
  return '<details class="qm-reference"><summary aria-label="Show full reference for '+esc(label)+'">'+esc(label)+'</summary><span>Full quote reference</span><code>'+esc(d.number)+'</code></details>';
 }
 function creationReceipt(d){
  return state?.operations?.find(op=>op.kind==='createDocument'&&op.documentId===d.id);
 }
 function documentMatches(d,words,status){
  if(status!=='all'&&d.status!==status)return false;
  const text=normalizeSearch([d.number,referenceLabel(d),d.customer?.name,d.job?.name,d.type].join(' '));
  return words.every(word=>text.includes(word));
 }
 function filterDocuments(reset=true){
  const search=$('qmDocumentSearch'),status=$('qmDocumentStatus');
  if(!search||!status||!state)return;
  if(reset)documentPage=0;
  const words=normalizeSearch(search.value.trim()).split(/\s+/).filter(Boolean);
  const matches=state.documents.filter(d=>documentMatches(d,words,status.value)).reverse();
  const count=matches.length,start=Math.min(documentPage,Math.max(0,Math.ceil(count/documentPageSize)-1))*documentPageSize;
  documentPage=start/documentPageSize;
  const end=Math.min(count,start+documentPageSize);
  $('qmDocumentRows').innerHTML=matches.slice(start,end).map(documentRow).join('');
  $('qmDocumentCount').textContent=(count>documentPageSize?(start+1)+'–'+end+' of '+count+' matching':count+' of '+state.documents.length)+' document'+(state.documents.length===1?'':'s');
  $('qmDocumentNoMatch').hidden=count!==0;
  $('qmPreviousDocuments').hidden=start===0;
  $('qmNextDocuments').hidden=end>=count;
 }
 function renderDocuments(){
  const n=$('qmDocuments'),sameBusiness=n.dataset.business===selected;
  const query=sameBusiness?$('qmDocumentSearch')?.value||'':'';
  const status=sameBusiness?$('qmDocumentStatus')?.value||'all':'all';
  n.dataset.business=selected;
  if(!state){n.innerHTML='<div class="qm-empty">Choose a business first.</div>';return;}
  const header='<div class="qm-toolbar"><div><h2>Quotes &amp; invoices</h2><p class="qm-muted">Drafts stay editable. Finalized copies preserve their original details.</p></div><div class="qm-actions"><button data-qm-new="quote" class="qm-primary" type="button">New quote</button><button data-qm-new="invoice" type="button">New invoice</button></div></div>';
  if(!state.documents.length){n.innerHTML=header+'<div class="qm-empty"><strong>No documents yet</strong>Start with a job amount or choose from your catalog.</div>';return;}
  const filters=`<div class="qm-grid"><label>Find a document<input id="qmDocumentSearch" type="search" placeholder="Number, customer, job or type" value="${esc(query)}"></label><label>Status<select id="qmDocumentStatus">${[['all','All statuses'],['draft','Draft'],['finalized','Finalized']].map(([key,label])=>`<option value="${key}" ${status===key?'selected':''}>${label}</option>`).join('')}</select></label></div><p class="qm-muted" id="qmDocumentCount" role="status" aria-atomic="true"></p>`;
  n.innerHTML=header+filters+`<div class="qm-table-scroll"><table><thead><tr><th>Document</th><th>Customer / job</th><th>Status</th><th>Total</th><th>Action</th></tr></thead><tbody id="qmDocumentRows"></tbody><tbody><tr id="qmDocumentNoMatch" hidden><td colspan="5">No documents match. <button type="button" id="qmClearDocumentFilter">Clear filters</button></td></tr></tbody></table></div><div class="qm-actions"><button type="button" id="qmPreviousDocuments" hidden>Previous 50</button><button type="button" id="qmNextDocuments" hidden>Next 50</button></div>`;
  filterDocuments(!sameBusiness);
 }
 function documentRow(d){
   const type=d.type==='quote'?'Quote':'Invoice',customer=d.customer?.name||'',job=d.job?.name||'';
   return `<tr><td><b>${type}</b><small class="qm-code" title="${esc(d.number)}">${esc(referenceLabel(d))}</small></td><td>${esc(customer||'Customer not entered')}<small>${esc(job)}</small></td><td><span class="qm-pill ${esc(d.status)}">${d.status==='finalized'?'FINALIZED':'DRAFT'}</span>${d.isSample?'<small>Sample</small>':''}</td><td class="qm-right">${money(d.totals?.totalCents||0)}</td><td><button data-qm-open-doc="${esc(d.id)}" aria-label="Open ${type.toLowerCase()} ${esc(d.number)}" type="button">Open</button></td></tr>`;
 }
 function renderSettings(){const n=$('qmSettings');if(!state){n.innerHTML='<div class="qm-empty">Choose a business first.</div>';return;}const b=state.business,t=selectedBusiness();n.innerHTML=`<h2>Business &amp; backup</h2><p class="qm-muted">These details appear on this business’s documents.</p><div class="qm-card"><div class="qm-grid">${field('qmBizName','Business name',b.name||t.name,'text','maxlength="180"')}${field('qmBizPrefix','Part and document prefix',b.prefix||t.prefix||'','text','maxlength="12" placeholder="HH"')}${field('qmBizAddress','Business address',b.address||'','text','maxlength="600"')}${field('qmBizEmail','Contact email',b.email||'','email','maxlength="180"')}${field('qmBizPhone','Contact phone',b.phone||'','text','maxlength="80"')}</div><div class="qm-actions" style="margin-top:18px"><button id="qmSaveBusiness" class="qm-primary" type="button">Save business details</button></div></div><div class="qm-card"><h3>Keep a private backup</h3><p class="qm-muted">The backup contains this business’s catalog, costs and documents. Keep it private. Supported capacity is 25 MiB of compact JSON; every saved change must fit this same export and restore limit. Restore accepts the same account, business and site context; conflicting existing records are held for review.</p><div class="qm-actions"><button id="qmBackup" type="button">Prepare backup file</button></div><label class="qm-file-label" ${captain?'hidden':''} style="margin-top:16px">Restore a matching backup into an empty workspace<input id="qmRestoreFile" type="file" accept="application/json,.json"></label><p class="qm-muted">Existing records are not silently replaced. Across devices is optional for each business. Restoring a backup is available only in an empty device workspace.</p></div>`;}
 function lineOf(x,quantity='1'){return {id:uuid(),itemId:x.id,itemRevision:x.revision,kind:x.kind,code:x.code,description:x.description,specification:x.specification||'',packageDescription:x.packageDescription||'',manufacturerPart:x.manufacturerPart||'',supplierSku:x.supplierSku||'',quantity,unit:x.unit,unitPrice:x.unitPrice};}
 function preview(d){let totals=null;try{totals=g.BlackFlagQuartermaster.calculateTotals(d.lines,d.taxRate);}catch(_){}const amountText=key=>totals?money(totals[key]):'Review amounts';const b=d.business||state.business;return `<div class="qm-review"><div class="qm-review-head"><div><h3>${esc(b.name||'Business name')}</h3><div class="qm-muted">${esc(b.address||'')}<br>${esc([b.email,b.phone].filter(Boolean).join(' · '))}</div></div><div class="qm-review-number"><b>${d.type==='quote'?'QUOTE':'INVOICE'}</b>${referenceMarkup(d)}<div class="qm-muted">Revision ${d.revision} · ${esc(d.issueDate||'Date required')}</div><span class="qm-pill ${d.status}">${d.status==='finalized'?'FINALIZED':'DRAFT'}</span> ${d.isSample?'<span class="qm-pill">SAMPLE</span>':''}</div></div><div class="qm-grid"><div><strong>${d.type==='quote'?'Prepared for':'Bill to'}</strong><p>${esc(d.customer.name||'Customer required')}<br>${esc(d.customer.address||'')}</p></div><div><strong>Job / property</strong><p>${esc(d.job.name||'')}<br>${esc(d.job.address||'')}</p></div></div>${d.quoteReference?`<p class="qm-muted">From quote ${esc(d.quoteReference.number)} · revision ${d.quoteReference.revision}</p>`:''}<div class="qm-table-scroll"><table><thead><tr><th>Part / service</th><th>Description</th><th>Qty / unit</th><th class="qm-right">Price</th><th class="qm-right">Amount</th></tr></thead><tbody>${d.lines.map(l=>{let amount='Review';try{amount=money(g.BlackFlagQuartermaster.calculateTotals([l],'0').totalCents);}catch(_){}return `<tr><td data-label="Part / service" class="qm-code">${esc(l.code)}</td><td data-label="Description">${esc(l.description)}<small>${esc(l.specification||l.packageDescription||'')}</small></td><td data-label="Quantity">${esc(l.quantity)} ${esc(l.unit)}</td><td data-label="Unit price" class="qm-right">${esc(l.unitPrice)}</td><td data-label="Amount" class="qm-right">${amount}</td></tr>`;}).join('')}</tbody></table></div><div class="qm-summary"><span>Subtotal</span><span>${amountText('subtotalCents')}</span><span>Tax ${esc(d.taxRate||'not reviewed')}%</span><span>${amountText('taxCents')}</span><strong>${d.type==='quote'?'Quote total':'Total due'}</strong><strong>${amountText('totalCents')}</strong></div>${d.notes?`<h3 style="margin-top:20px">Scope / notes</h3><p class="qm-muted" style="white-space:pre-wrap">${esc(d.notes)}</p>`:''}${d.terms?`<h3 style="margin-top:20px">Terms</h3><p class="qm-muted" style="white-space:pre-wrap">${esc(d.terms)}</p>`:''}</div>`;}
 function flatAmountField(d){
  const line=g.BlackFlagQuartermaster.jobCharge(d);
  if(d.status!=='draft'||(d.lines.length&&!line)||line&&line.quantity!=='1')return '';
  return `<label>Flat job amount before tax (USD)<input id="qmFlatAmount" data-qm-edit inputmode="decimal" type="text" maxlength="20" autocomplete="off" placeholder="0.00" value="${esc(line?.unitPrice||'')}" aria-describedby="qmFlatHint qmFlatError"><small id="qmFlatHint">For a flat-price job. Saving the first charge adds “Job charge” to this business’s catalog.</small><small id="qmFlatError" role="status"></small></label>`;
 }
 function taxFields(d,flat=false){return `${field(flat?'qmFlatTaxRate':'qmTaxRate','Tax rate (%) — enter 0 if applicable',d.taxRate,'text','data-qm-edit data-qm-doc="taxRate" inputmode="decimal" maxlength="12" placeholder="Not reviewed"')}<label class="qm-check"><input id="${flat?'qmFlatTaxConfirmed':'qmTaxConfirmed'}" data-qm-tax-review data-qm-edit type="checkbox" ${d.taxConfirmed?'checked':''}>I have reviewed the tax treatment for this document.</label>`;}
 function renderEditor(){setTouchEditing(false);const n=$('qmEditor');if(!doc){n.innerHTML='<div class="qm-empty">Open or create a document first.</div>';return;}const d=doc,ro=d.status==='finalized',flatField=flatAmountField(d);$('qmEditorTab').hidden=false;n.innerHTML=`<div class="qm-doc-head"><div><h2>${ro?'Finalized':'Prepare'} ${d.type==='quote'?'quote':'invoice'}</h2>${referenceMarkup(d)}</div><div class="qm-actions"><button id="qmBackDocuments" type="button">All documents</button></div></div><div class="qm-editor-steps" role="tablist" aria-label="Document steps"><button data-qm-step="details" aria-selected="${step==='details'}" type="button">1 · Customer &amp; job</button><button data-qm-step="items" aria-selected="${step==='items'}" type="button">2 · Items &amp; quantities</button><button data-qm-step="review" aria-selected="${step==='review'}" type="button">3 · Review &amp; PDF</button></div>${ro?'<div class="qm-callout">This finalized copy is read-only. Catalog and price changes will not change it.</div>':''}<div id="qmStepDetails" ${step==='details'?'':'hidden'}><div class="qm-card"><div class="qm-grid">${field('qmCustomerName','Customer name',d.customer.name,'text','data-qm-edit data-qm-doc="customer.name" maxlength="180"')}${field('qmJobName','Job / project name',d.job.name,'text','data-qm-edit data-qm-doc="job.name" maxlength="180"')}${flatField}${flatField?taxFields(d,true):''}${field('qmCustomerAddress','Customer address',d.customer.address,'text','data-qm-edit data-qm-doc="customer.address" maxlength="600"')}${field('qmCustomerEmail','Customer email',d.customer.email,'email','data-qm-edit data-qm-doc="customer.email" maxlength="180"')}${field('qmCustomerPhone','Customer phone',d.customer.phone,'text','data-qm-edit data-qm-doc="customer.phone" maxlength="80"')}${field('qmJobAddress','Job / property address',d.job.address,'text','data-qm-edit data-qm-doc="job.address" maxlength="600"')}${field('qmIssueDate','Document date',d.issueDate,'date','data-qm-edit data-qm-doc="issueDate"')}${d.type==='quote'?field('qmValidUntil','Valid until (optional)',d.validUntil,'date','data-qm-edit data-qm-doc="validUntil"'):field('qmDueDate','Due date (optional)',d.dueDate,'date','data-qm-edit data-qm-doc="dueDate"')}<label class="qm-span">Scope of proposed work / customer notes<textarea id="qmNotes" data-qm-edit data-qm-doc="notes" maxlength="5000">${esc(d.notes)}</textarea></label><label class="qm-span">Terms / exclusions<textarea id="qmTerms" data-qm-edit data-qm-doc="terms" maxlength="5000">${esc(d.terms)}</textarea></label></div></div><div class="qm-actions">${flatField?'<button id="qmSaveReview" data-qm-edit class="qm-primary" type="button">Save &amp; review</button>':''}<button data-qm-step="items" type="button">Continue to items</button></div></div><div id="qmStepItems" ${step==='items'?'':'hidden'}><div class="qm-card"><div class="qm-actions"><label style="flex:1;min-width:200px">Catalog item<select id="qmItemPicker" data-qm-edit><option value="">Choose a part or service</option>${state.catalog.filter(x=>x.active).map(x=>`<option value="${esc(x.id)}">${esc(x.code+' · '+x.description+' / '+x.unit)}</option>`).join('')}</select></label><button id="qmAddLine" data-qm-edit class="qm-primary" type="button" style="align-self:end">Add item</button></div><p class="qm-muted">Quantity uses the displayed unit. Enter cartons as cartons, pieces as pieces. Product conversions and waste allowances must be verified separately.</p></div><div class="qm-table-scroll"><table><thead><tr><th>Item</th><th>Quantity</th><th>Unit</th><th>Unit price</th><th>Amount</th><th></th></tr></thead><tbody>${d.lines.map((l,i)=>`<tr><td><b>${esc(l.description)}</b><small class="qm-code">${esc(l.code)}</small><small>${esc(l.packageDescription)}</small></td><td><input aria-label="Quantity for ${esc(l.description)}" data-qm-line="${i}" data-qm-prop="quantity" ${l===g.BlackFlagQuartermaster.jobCharge(d)&&l.quantity==='1'?'readonly':''} data-qm-edit inputmode="decimal" value="${esc(l.quantity)}"></td><td>${esc(l.unit)}</td><td><input aria-label="Unit price for ${esc(l.description)}" data-qm-line="${i}" data-qm-prop="unitPrice" data-qm-edit inputmode="decimal" value="${esc(l.unitPrice)}"></td><td class="qm-right" id="qmLineAmount${i}">${(()=>{try{return money(g.BlackFlagQuartermaster.calculateTotals([l],'0').totalCents);}catch(_){return 'Review';}})()}</td><td><button data-qm-remove-line="${i}" data-qm-edit type="button" aria-label="Remove ${esc(l.description)}">Remove</button></td></tr>`).join('')||'<tr><td colspan="6">Add a catalog item here or enter a flat job amount in Customer &amp; job.</td></tr>'}</tbody></table></div><div class="qm-card" style="margin-top:18px"><div class="qm-grid">${taxFields(d)}</div></div><button data-qm-step="review" class="qm-primary" type="button">Review document</button></div><div id="qmStepReview" ${step==='review'?'':'hidden'}>${preview(d)}<div class="qm-actions"><button id="qmFinalize" class="qm-primary" type="button">Finalize ${d.type} &amp; prepare PDF</button><button id="qmPdf" type="button">Prepare PDF</button>${!captain&&d.type==='invoice'&&d.status==='finalized'&&d.taxConfirmed&&!d.isSample&&!selected.startsWith('planned:')?'<button id="qmPaymentDesk" type="button">Review in payment desk ↗</button>':''}${d.type==='quote'?'<button id="qmConvertInvoice" type="button">Create invoice from quote</button>':''}</div><p id="qmReviewGuidance" class="qm-review-guidance"></p><p class="qm-muted">Finalizing locks this saved copy; it does not send it, order material or record a payment. PDF downloads use this business’s saved details.</p></div>`;
   const lookup=g.BlackFlagServiceAddress;
   if (!ro && lookup && (g.BlackFlagAddressEnabledForBusiness || lookup.supports)(selectedBusiness())) {
     lookup.mount($('qmCustomerAddress'));
     lookup.mount($('qmJobAddress'));
   }
   controls();}
 function renderAll(){if(!root)return;renderOverview();renderCatalog();renderDocuments();renderSettings();renderEditor();showTab();$('qmSaveState').textContent=state?`${storageMode==='cloud'?'Cloud':'Saved device'} workspace · revision ${state.revision}`:'Choose a business to begin.';$('qmScopeName').textContent=selectedBusiness()?`${selectedBusiness().name}${selected.startsWith('planned:')?' · planning workspace':''}`:'';controls();}
 function showTab(){if(tab!=='editor')setTouchEditing(false);root.dataset.qmView=tab;for(const [key,id]of Object.entries({overview:'qmOverview',catalog:'qmCatalog',documents:'qmDocuments',editor:'qmEditor',settings:'qmSettings'}))$(id).hidden=key!==tab;root.querySelectorAll('[data-qm-tab]').forEach(n=>{n.setAttribute('aria-selected',String(n.dataset.qmTab===tab));n.tabIndex=n.dataset.qmTab===tab?0:-1;});}
 function switchTab(next){if(!allowed())return;if(dirty&&tab!==next&&!discard())return;if(dirty&&tab!==next){dirty=false;saveError=null;if(doc)doc=clone(state.documents.find(x=>x.id===doc.id)||doc);renderAll();status('Unsaved changes discarded. Earlier saved records are unchanged.');}if(tab!==next&&!dirty&&saveError){saveError=null;status('Saved workspace reopened.');}tab=next;clearDownload();showTab();$('qmContent').scrollTop=0;controls();}
 async function chooseBusiness(id,valid){
  valid();store?.close();localStore?.close();sync?.close();store=null;localStore=null;sync=null;state=null;doc=null;selected=id;dirty=false;saveError=null;partId=null;storageMode='local';cloudPreview=null;pendingResult=null;recoveries=[];recoveryId=uuid();recoveryFlight=Promise.resolve();recoveryError=null;clearDownload();$('qmEditorTab').hidden=true;
  if(!id){renderAll();return;}if(!businesses.some(x=>x.id===id))throw Error('Choose a verified business entry.');
  const scope={accountId:captain?'ship:'+captain.vesselId:actor.accountId,backend:actor.backend,environment:actor.environment,site:actor.site,businessId:id},scopeEpoch=epoch;
  const scopedGuard=()=>{if(scopeEpoch!==epoch||selected!==id)throw Error('The selected business changed.');return guard();};
  if(captain){
   if(id!==captain.projectId)throw Error('Reopen the appointed ship.');
   storageMode='cloud';tab='overview';
   const initial=g.BlackFlagQuartermaster.blankWorkspace(scope);initial.business.name=captain.name;
   sync=g.BlackFlagQuartermasterSync.create({scope,client:client(),guard:scopedGuard,indexedDB:g.indexedDB,core:g.BlackFlagQuartermaster,journalOwner:captain.userId,initialWorkspace:initial});
   await useCloud(valid);recoveries=await sync.getRecovery();valid();if(await sync.getPending())pendingResult={state:'unchecked'};valid();renderAll();status('Private ship workspace opened.','success');return;
  }
  localStore=g.BlackFlagQuartermaster.createStore({scope,indexedDB:g.indexedDB,guard:scopedGuard});store=localStore;state=await store.load();valid();tab='overview';
  if(g.BlackFlagQuartermasterSync){sync=g.BlackFlagQuartermasterSync.create({scope,client:client(),guard:scopedGuard,indexedDB:g.indexedDB,core:g.BlackFlagQuartermaster});
   try{storageMode=await sync.preference();valid();if(storageMode==='cloud')await useCloud(valid);recoveries=await sync.getRecovery();valid();const pending=await sync.getPending();valid();if(pending)pendingResult={state:'unchecked'};}
   catch(error){if(storageMode==='cloud'){state=null;store=null;}renderAll();throw error;}
  }
  renderAll();status(storageMode==='cloud'?'Cloud business workspace opened. Saved revisions are available on your other devices.':'Business workspace opened. Records remain separate from every other business.','success');
 }
 // A tab keeps its reservation key through an interrupted save. Each creation action,
 // including converting a quote, uses the same key for the server and the local store.
 async function numberedDraft(type,valid,sourceQuoteId=null){
  const newCreationKey=()=>{
   const key=uuid();
   return g.BlackFlagQuartermasterPDF?.creationOperationId?.(key,captain?.brand,state.scope.businessId)||key;
  };
  if(type!=='invoice')return store.createDocument({type,operationId:newCreationKey()});
  const scope=state.scope;
  const shipWorkspace=scope.accountId.startsWith('ship:');
  const keyParts=[scope,sourceQuoteId,storageMode];
  if(shipWorkspace)keyParts.push(client().readSession().user.id);
  const key='qm.invoice.pending.'+JSON.stringify(keyParts);
  let operationId=g.sessionStorage.getItem(key);
  if(g.navigator?.onLine===false){
   if(shipWorkspace)throw Error('Reconnect to reserve a number for this ship.');
   if(operationId)throw Error('Reconnect to check the pending invoice number, then tap New invoice again.');
   if(!g.confirm('This device is offline. Create an invoice with the original long device number? Choose Cancel to wait for a short fleet number.'))return null;
   valid();return store.createDocument({type,operationId:newCreationKey(),sourceQuoteId});
  }
  if(!operationId){operationId=newCreationKey();g.sessionStorage.setItem(key,operationId);}
  const create=async number=>{
   valid();
   const result=await store.createDocument({type,operationId,sourceQuoteId,...(number?{reservedNumber:number}:{})});
   valid();g.sessionStorage.removeItem(key);return result;
  };
  const prior=state.operations.find(o=>o.kind==='createDocument'&&o.id===operationId);
  if(prior)return create();
  const reserve=code=>client().rpc('quartermaster_reserve_invoice_number',{
   p_scope:scope,p_document:operationId,p_code:code
  },'Fleet invoice numbering is unavailable.');
  let receipt;
  try{
   valid();receipt=await reserve(null);valid();
   if(receipt?.needsCode===true){
    const prefix=state.business.prefix.toUpperCase();
    const choice=g.prompt('Enter the three-character fleet code for '+state.business.name+'. This sets its invoice series. Leading zeros are kept.',/^[A-Z0-9]{3}$/.test(prefix)?prefix:'');
    if(choice===null)return null;
    const code=choice.trim().toUpperCase();
    if(!/^[A-Z0-9]{3}$/.test(code))throw Error('Enter exactly three letters or digits for the invoice fleet code.');
    receipt=await reserve(code);valid();
   }
  }catch(error){
   valid();
   if(error.code==='PGRST202'){
    if(shipWorkspace)throw Error('Fleet invoice numbering must be installed before creating an invoice for this ship.');
    if(g.confirm('Fleet numbering has not been installed. Create this invoice using the original long device number? Choose Cancel to wait for short numbers.'))return create();
    return null;
   }
   if(/invoice[ _]code[ _]taken/.test(error.message||''))throw Error('Another ship already uses that invoice code. Verify this ship’s code, then try again.');
   if(/invoice[ _]series[ _]already[ _]registered/.test(error.message||''))throw Error('Another device registered the ship’s code. Try again to use that series.');
   if(error instanceof TypeError||error.name==='AbortError')throw Error('The fleet could not confirm the number. Reconnect and repeat this action to retrieve the reservation.');
   throw error;
  }
  if(receipt?.documentId!==operationId||receipt?.businessId!==scope.businessId||typeof receipt.number!=='string')throw Error('Fleet numbering returned an incomplete receipt. Retry to retrieve the same reservation.');
  return create(receipt.number);
 }
 async function createDocument(type,valid){if(!ready()){tab='settings';showTab();status('Save the business name and document prefix first.');return;}const created=await numberedDraft(type,valid);valid();if(!created)return;doc=created;state=await store.load();valid();doc=clone(doc);doc.issueDate=date();dirty=true;step='details';tab='editor';renderAll();$('qmContent').scrollTop=0;status('New numbered draft created. Enter the customer and job, then enter a flat job amount or add catalog items.');}
 async function loadExamples(valid){if(!isHouseHull())throw Error('The exterior example belongs in the HouseHull workspace.');if(!ready()){state=await store.saveBusiness({id:selected,name:state.business.name||'HouseHull',prefix:state.business.prefix||'HH',address:state.business.address||'',email:state.business.email||'',phone:state.business.phone||''},state.revision);valid();}for(const s of samples){if(state.catalog.some(x=>x.code===s[0]))continue;state=await store.saveItem({kind:s[0].startsWith('DEMO-LAB')||s[0].startsWith('DEMO-SVC')?'service':'material',code:s[0],description:s[1],specification:s[2],packageDescription:s[2],unit:s[3],unitPrice:s[4],cost:'',manufacturerPart:'',supplier:'',supplierSku:''},state.revision);valid();}renderAll();status('Example catalog saved. DEMO codes and rates are illustrative, not verified supplier data.','success');}
 async function exampleQuote(valid){await loadExamples(valid);doc=await store.createDocument({type:'quote',operationId:uuid()});valid();state=await store.load();valid();doc=clone(doc);doc.issueDate=date();doc.customer={name:'Sample Customer',address:'123 Example Lane, Sampletown, ST 00000',email:'',phone:''};doc.job={name:'Example exterior siding package',address:'123 Example Lane'};doc.lines=samples.map(s=>lineOf(state.catalog.find(x=>x.code===s[0]),s[5]));doc.taxRate='0';doc.taxConfirmed=true;doc.isSample=true;doc.notes='SAMPLE FOR REVIEW. Quantities, prices, coverage and product references are illustrative. Verify measurements and actual supplier products before quoting work.';doc.terms='Illustrative document only; not an order or payment request.';state=await store.saveDocument(doc,state.revision);valid();doc=clone(state.documents.find(x=>x.id===doc.id));dirty=false;saveError=null;step='review';tab='editor';renderAll();$('qmContent').scrollTop=0;status('Example quote saved: $6,271.00 before any actual tax configuration.','success');}
 async function saveDocument(valid){doc.isSample=!!doc.isSample||doc.lines.some(l=>l.code.startsWith('DEMO-'));if(doc.status==='draft')doc.business=clone(state.business);state=await store.saveDocument(doc,state.revision);valid();doc=clone(state.documents.find(x=>x.id===doc.id));dirty=false;saveError=null;await clearRecovery();valid();renderAll();status(storageMode==='cloud'?'Draft saved across devices.':'Draft saved on this device.','success');}
 async function click(event){const b=event.target.closest('button');if(!b||!root?.contains(b))return;if(b.id==='qmClose'){close();return;}if(b.id==='qmPaymentDesk'){
      if(captain)return;
      if(!allowed()||busy||dirty||saveError)return;
      const saved=state?.documents.find(x=>x.id===doc?.id);
      if(!saved||saved.status!=='finalized'||saved.type!=='invoice'||saved.isSample||!saved.taxConfirmed||selected.startsWith('planned:'))return;
      const amount=g.BlackFlagQuartermaster.calculateTotals(saved.lines,saved.taxRate);
      const data={shipId:selected,reference:saved.number,subtotalCents:amount.subtotalCents,taxCents:amount.taxCents,sourceEnvironment:actor.environment==='production'?'production':'staging'};
      const url=new URL('fleet-payments.html',location.href);
      url.hash=new URLSearchParams({invoice:JSON.stringify(data),businessName:saved.business.name});
      g.open(url.href,'_blank','noopener,noreferrer');return;
    }if(!allowed()||busy)return;if(b.id==='qmClearDocumentFilter'){
   $('qmDocumentSearch').value='';$('qmDocumentStatus').options[0].selected=true;
   filterDocuments();$('qmDocumentSearch').focus();return;
  }
  if(b.id==='qmPreviousDocuments'||b.id==='qmNextDocuments'){
   documentPage+=b.id==='qmNextDocuments'?1:-1;
   filterDocuments(false);$('qmDocumentCount').setAttribute('tabindex','-1');$('qmDocumentCount').focus();return;
  }
  const saveReview=b.id==='qmSaveReview'||(b.id==='qmNextStep'&&quickReview());
  if(await syncClick(b))return;if(b.id==='qmDoneEditing'){document.activeElement?.blur();setTouchEditing(false);$('qmDockStep').focus({preventScroll:true});return;}if(b.dataset.qmTab){switchTab(b.dataset.qmTab);return;}if(b.dataset.qmStep||(b.id==='qmNextStep'&&step!=='review'&&!saveReview)){step=b.dataset.qmStep||(step==='details'?'items':'review');clearDownload();renderEditor();$('qmContent').scrollTop=0;return;}if(b.id==='qmOverviewSetup'){switchTab('settings');return;}if(b.id==='qmOverviewCatalog'){switchTab('catalog');return;}if(b.id==='qmBackDocuments'){switchTab('documents');return;}if(b.id==='qmAddPart'||b.dataset.qmEditItem){showPart(b.dataset.qmEditItem);return;}if(b.id==='qmCancelPart'){if(discard()){dirty=false;saveError=null;partId=null;renderCatalog();controls();}return;}
 if(b.id==='qmAddLine'){const item=state.catalog.find(x=>x.id===$('qmItemPicker').value&&x.active);if(!item){status('Choose an active catalog item first.','error');return;}doc.lines.push(lineOf(item));doc.isSample=doc.isSample||item.code.startsWith('DEMO-');dirtyNow();renderEditor();return;}
 if(b.dataset.qmRemoveLine!==undefined){doc.lines.splice(Number(b.dataset.qmRemoveLine),1);dirtyNow();renderEditor();return;}
 if(b.dataset.qmOpenDoc){if(!discard())return;await task(async valid=>{const latest=await store.load();valid();const saved=latest.documents.find(x=>x.id===b.dataset.qmOpenDoc);if(!saved)throw Error('Saved document not found in the current workspace.');state=latest;doc=clone(saved);dirty=false;saveError=null;partId=null;step=doc.status==='finalized'?'review':'details';tab='editor';clearDownload();renderAll();$('qmContent').scrollTop=0;status(storageMode==='cloud'?'Saved document reopened from cloud storage.':'Saved document reopened from device storage.');});return;}
 await task(async valid=>{
 if(b.id==='qmSaveBusiness'){const startAfterSetup=!ready()&&['invoice','quote'].includes(captain?.intent);const business={id:selected,name:$('qmBizName').value.trim(),prefix:$('qmBizPrefix').value.trim(),address:$('qmBizAddress').value.trim(),email:$('qmBizEmail').value.trim(),phone:$('qmBizPhone').value.trim()};state=await store.saveBusiness(business,state.revision);valid();dirty=false;saveError=null;renderAll();if(startAfterSetup){switchTab('documents');status('Business details saved. Choose New '+captain.intent+' to create your numbered draft.','success');}else status('Business details saved. Earlier finalized documents retain their original details.','success');}
 else if(b.id==='qmSavePart'){const item={...(partId?{id:partId}:{}),kind:$('qmPartKind').value,code:$('qmPartCode').value.trim(),description:$('qmPartDescription').value.trim(),specification:$('qmPartSpec').value.trim(),unit:$('qmPartUnit').value.trim(),packageDescription:$('qmPartPackage').value.trim(),unitPrice:$('qmPartPrice').value.trim(),cost:$('qmPartCost').value.trim(),manufacturerPart:$('qmPartManufacturer').value.trim(),supplier:$('qmPartSupplier').value.trim(),supplierSku:$('qmPartSku').value.trim()};state=await store.saveItem(item,state.revision);valid();dirty=false;saveError=null;partId=null;renderAll();status('Catalog item saved. Finalized documents remain unchanged.','success');}
 else if(b.dataset.qmRetire){if(!discard())return;if(!g.confirm('Retire this item from new work? Historical documents will keep its details.'))return;state=await store.retireItem(b.dataset.qmRetire,state.revision);valid();dirty=false;saveError=null;partId=null;renderAll();status('Item retired; historical references preserved.','success');}
 else if(b.id==='qmSampleCatalog')await loadExamples(valid);
 else if(b.id==='qmExampleQuote')await exampleQuote(valid);
 else if(b.id==='qmNewQuote'||b.id==='qmNewInvoice'||b.dataset.qmNew){if(!discard())return;dirty=false;saveError=null;await createDocument(b.dataset.qmNew||(b.id==='qmNewQuote'?'quote':'invoice'),valid);}
 else if(saveReview){
   if(dirty||saveError)await saveDocument(valid);
   valid();step='review';renderEditor();$('qmContent').scrollTop=0;
  }
 else if(b.id==='qmSaveDocument')await saveDocument(valid);
 else if(b.id==='qmFinalize'){if(dirty)throw Error('Save this draft before finalizing.');if(!g.confirm('Finalize this copy? Its details will become read-only. Nothing is sent or ordered.'))return;const prepared=await store.prepareFinalization(doc.id,state.revision);valid();const bytes=await g.BlackFlagQuartermasterPDF.render(clone(prepared),creationReceipt(prepared));valid();state=await store.finalizeDocument(doc.id,uuid(),state.revision,prepared);valid();doc=clone(state.documents.find(x=>x.id===doc.id));dirty=false;saveError=null;step='review';renderAll();preparedDownload(bytes,'application/pdf',g.BlackFlagQuartermasterPDF.filename(doc),'Finalized PDF ready. Open or download your copy.');status(storageMode==='cloud'?'Document finalized across devices. Its number and details are preserved.':'Document finalized locally. Its number and item details are preserved.','success');}
 else if(b.id==='qmConvertInvoice'){if(doc.type!=='quote'||doc.status!=='finalized')throw Error('Finalize the quote before creating its invoice.');const created=await numberedDraft('invoice',valid,doc.id);valid();if(!created)return;doc=created;state=await store.load();valid();doc=clone(doc);doc.issueDate=date();dirty=true;step='details';tab='editor';renderAll();$('qmContent').scrollTop=0;status('Separately numbered invoice draft created, linked to the exact finalized quote. Review and save it.');}
 else if(b.id==='qmPdf'||b.id==='qmNextStep'){if(dirty)throw Error('Save the draft before preparing its PDF.');const source=state.documents.find(x=>x.id===doc.id);if(!source)throw Error('Saved document not found.');const bytes=await g.BlackFlagQuartermasterPDF.render(clone(source),creationReceipt(source));valid();preparedDownload(bytes,'application/pdf',g.BlackFlagQuartermasterPDF.filename(source),'PDF is ready. Open it in a new tab or download a copy. Your workspace stays open.');status('PDF prepared from the saved document snapshot.','success');}
 else if(b.id==='qmBackup'){const backup=await store.exportBackup();valid();preparedDownload(JSON.stringify(backup),'application/json',`Quartermaster-${(state.business.prefix||'business').replace(/[^a-z0-9-]/ig,'')}-${date()}.json`,'Private business backup is ready.');status('Backup prepared. Keep the downloaded file private.','success');}
 },{saving:saveReview||['qmSaveDocument','qmSaveBusiness','qmSavePart'].includes(b.id)});}
 function input(event){if(!allowed()||busy)return;const n=event.target;if(n.id==='qmFlatAmount'&&doc?.status==='draft'){
   const value=n.value.trim();
   g.BlackFlagQuartermaster.setJobAmount(doc,value);
   let error='';
   if(value)try{g.BlackFlagQuartermaster.calculateTotals([g.BlackFlagQuartermaster.jobCharge(doc)],'0');}catch(_){error='Enter a dollar amount with up to two decimal places.';}
   n.setAttribute('aria-invalid',String(!!error));$('qmFlatError').textContent=error;dirtyNow();return;
  }if(n.id==='qmDocumentSearch'){filterDocuments();return;}if(n.id==='qmCatalogSearch'){root.querySelectorAll('[data-qm-search]').forEach(row=>{row.hidden=!row.dataset.qmSearch.includes(n.value.toLowerCase());});return;}if(n.dataset.qmDoc&&doc?.status==='draft'){const keys=n.dataset.qmDoc.split('.');if(keys.length===2)doc[keys[0]][keys[1]]=n.value;else doc[keys[0]]=n.value;if(n.dataset.qmDoc==='taxRate'){
    doc.taxConfirmed=false;
    root.querySelectorAll('[data-qm-tax-review]').forEach(box=>{box.checked=false;});
    root.querySelectorAll('[data-qm-doc="taxRate"]').forEach(rate=>{if(rate!==n)rate.value=n.value;});
   }dirtyNow();}else if(n.dataset.qmLine!==undefined&&doc?.status==='draft'){const l=doc.lines[Number(n.dataset.qmLine)];if(l){l[n.dataset.qmProp]=n.value;dirtyNow();try{$('qmLineAmount'+n.dataset.qmLine).textContent=money(g.BlackFlagQuartermaster.calculateTotals([l],'0').totalCents);}catch(_){$('qmLineAmount'+n.dataset.qmLine).textContent='Review';}}}else if(n.closest('#qmPartForm')||n.closest('#qmSettings')&&n.id!=='qmRestoreFile')dirtyNow();}
 async function change(event){const n=event.target;if(captain&&['qmBusiness','qmRestoreFile'].includes(n.id))return;if(n.id==='qmDocumentStatus'){if(allowed()&&!busy)filterDocuments();return;}if(n.id==='qmBusiness'){if(!discard()){$('qmBusiness').value=selected;return;}await task(async valid=>{await chooseBusiness(n.value,valid);});return;}if(n.hasAttribute('data-qm-tax-review')&&allowed()&&!busy&&doc?.status==='draft'){doc.taxConfirmed=n.checked;root.querySelectorAll('[data-qm-tax-review]').forEach(box=>{box.checked=n.checked;});dirtyNow();return;}if(n.id==='qmRestoreFile'){if(storageMode==='cloud'){status('Restore a backup into an empty device workspace, then preview across devices.','error');return;}const f=n.files?.[0];if(!f)return;await task(async valid=>{if(f.size>backupLimit())throw Error('Backup is larger than the supported 25 MiB compact JSON restore capacity.');const text=await f.text();valid();let envelope;try{envelope=JSON.parse(text);}catch(_){throw Error('Choose a valid Quartermaster JSON backup.');}state=await store.restoreBackup(envelope,state.revision);valid();dirty=false;saveError=null;doc=null;renderAll();status('Matching backup restored on this device.','success');});n.value='';}}
 async function open(){if(allowed()){root.focus();return true;}if(openState||opening)return false;deck=captain?captain.container:$('admiralDeck');const ctx=context();if(!ctx||!deckVisible()){launchMessage('Sign in through the Admiral gate to open business support.');return false;}const initial=contextMark(ctx);opening=true;try{if(!await verifyWorkspace()||initial!==contextMark(context())||!deckVisible()){launchMessage('Admiral authority could not be verified. Sign in again.');return false;}actor=ctx;mark=initial;epoch++;openState=true;busy=false;state=null;doc=null;selected='';tab='overview';step='details';dirty=false;saveError=null;origin=document.activeElement;root=document.createElement('dialog');root.id='quartermasterWorkspace';root.setAttribute('aria-labelledby','qmTitle');root.innerHTML=shell();deck.appendChild(root);if(!captain&&origin?.closest('#fleetCatalog'))$('qmClose').querySelector('span').textContent='Back to Services & programs';if(captain){$('qmClose').querySelector('span').textContent='Back to Captain Station';root.querySelector('.qm-head-title small').textContent=captain.name+' · Captain Station';
  const brand=captain.brand;
  root.dataset.qmLivery=brand?.livery||'ship';
  root.querySelector('.qm-head-title small').textContent='Captain Station';
  $('qmTitle').textContent=captain.name;
  const purpose=document.createElement('span');
  purpose.className='qm-ship-purpose';purpose.textContent='Quotes & invoices';
  $('qmTitle').after(purpose);
  if(brand?.logoUrl){try{const url=new URL(brand.logoUrl,location.href);if(url.origin===location.origin||url.protocol==='https:'){const img=root.querySelector('.qm-brand-mark img');img.referrerPolicy='no-referrer';img.onerror=()=>{img.onerror=null;img.src=brand.localMark||'black_flag_platform_icon.png';};img.src=url.href;}}catch(_){}}
  if(/^#[0-9a-f]{6}$/i.test(brand?.accent||''))root.querySelector('.qm-head').style.borderTop='4px solid '+brand.accent;
 }root.addEventListener('click',click);root.addEventListener('input',input);root.addEventListener('focusin',editingFocus);editingViewport=g.visualViewport;editingViewport?.addEventListener('resize',editingResize);editingViewport?.addEventListener('scroll',editingScroll);g.addEventListener('resize',editingResize);root.addEventListener('change',change);root.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)&&e.target.matches('[data-qm-tab]')){e.preventDefault();if(busy||!allowed())return;const tabs=[...root.querySelectorAll('[data-qm-tab]')].filter(n=>!n.hidden&&!n.disabled),i=tabs.indexOf(e.target);if(i<0||!tabs.length)return;const next=e.key==='Home'?0:e.key==='End'?tabs.length-1:(i+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;switchTab(tabs[next].dataset.qmTab);if(tab===tabs[next].dataset.qmTab)tabs[next].focus({preventScroll:true});}});root.addEventListener('cancel',e=>{e.preventDefault();close();});const ownedRoot=root,ownedEpoch=epoch;root.addEventListener('close',()=>{if(openState&&root===ownedRoot&&epoch===ownedEpoch)close(true);});root.showModal();$('qmTitle').focus({preventScroll:true});renderAll();let lastAccessCheck=Date.now();
 timer=setInterval(()=>{
  if(openState&&!allowed())close(true,'Your session ended. Sign in to reopen saved documents.');
  else if(captain&&!document.hidden&&Date.now()-lastAccessCheck>=60000){lastAccessCheck=Date.now();checkCaptainOnReturn();}
 },1000);await task(async valid=>{
 if(captain){
  businesses=[{id:captain.projectId,name:captain.name,prefix:''}];
  const picker=$('qmBusiness');picker.replaceChildren(new Option(captain.name,captain.projectId));picker.disabled=true;
  picker.closest('label').hidden=true;const shipLabel=document.createElement('strong');shipLabel.textContent=captain.name;picker.closest('label').after(shipLabel);
  await chooseBusiness(captain.projectId,valid);valid();
  const intent=captain.intent;
  if(intent==='documents')switchTab('documents');
  else if(intent==='quote'||intent==='invoice'){
   if(sync?.status().pending||pendingResult?.state==='unchecked'||recoveries.length){status('Review the pending save or recovered edits before starting another document.');return;}
   if(!ready()){switchTab('settings');status('Save your business name and document prefix, then choose New '+intent+' in Documents. No number has been issued.');return;}
   await createDocument(intent,valid);
  }
  return;
 }
 let rows=[];try{const data=await client().rpc('admiral_list_vessels_for_branding',{},'Business directory unavailable.');valid();if(!Array.isArray(data?.records))throw Error('Invalid business directory.');rows=data.records.filter(x=>x.mission_class!=='admiral_program').map(x=>{if(typeof x.project_id!=='string'||!x.project_id.trim()||typeof x.display_name!=='string'||!x.display_name.trim())throw Error('Incomplete business identity.');return {id:x.project_id,name:x.display_name,prefix:''};});if(new Set(rows.map(x=>x.id)).size!==rows.length)throw Error('Duplicate business identities.');}catch(error){valid();status('Business directory unavailable. The local HouseHull planning workspace remains available.');}businesses=rows;if(!rows.some(x=>/house\s*hull/i.test(x.name)||x.id==='househull-exterior'))businesses.push({id:'planned:househull-exterior',name:'HouseHull',prefix:'HH'});$('qmBusiness').innerHTML='<option value="">Choose a business</option>'+businesses.map(x=>`<option value="${esc(x.id)}">${esc(x.name)}${x.id.startsWith('planned:')?' · planning':''}</option>`).join('');const first=businesses.find(x=>x.id===hint)||businesses.find(x=>/house\s*hull/i.test(x.name))||businesses[0];hint='';if(first){$('qmBusiness').value=first.id;await chooseBusiness(first.id,valid);}else status('No businesses are available.');});return allowed();}catch(error){close(true);launchMessage('Business support could not open: '+error.message);return false;}finally{opening=false;}}
 function close(force=false,message=''){if(!openState)return;if(!force&&!discard())return;setTouchEditing(false);editingViewport?.removeEventListener('resize',editingResize);editingViewport?.removeEventListener('scroll',editingScroll);editingViewport=null;g.removeEventListener('resize',editingResize);openState=false;epoch++;busy=false;saveInFlight=false;mark='';actor=null;dirty=false;saveError=null;clearInterval(timer);timer=null;clearDownload();store?.close();localStore?.close();sync?.close();store=null;localStore=null;sync=null;recoveries=[];state=null;doc=null;businesses=[];selected='';partId=null;if(root){const old=root;root=null;if(old.open)old.close();old.replaceChildren();old.remove();}if(origin?.isConnected&&deckVisible())origin.focus({preventScroll:true});launchMessage(message);captain=null;}
 let accessCheck=null;
 function checkCaptainOnReturn(){
  const host=captain,dialog=root;
  if(!host||!openState||!dialog)return;
  if(document.hidden){dialog.style.visibility='hidden';return;}
  if(accessCheck?.host===host)return;
  const running={host};accessCheck=running;
  void verifyWorkspace().then(ok=>{
   if(ok&&captain===host&&root===dialog&&!document.hidden)dialog.style.visibility='';
  }).finally(()=>{if(accessCheck===running)accessCheck=null;});
 }
 document.addEventListener('visibilitychange',checkCaptainOnReturn);
 g.addEventListener('focus',checkCaptainOnReturn);
 function requestOpen(businessHint=''){if(captain)return false;hint=typeof businessHint==='string'?businessHint:'';if(allowed())return true;if(typeof g.DarkSkyOpenAdmiralGate!=='function'){launchMessage('The Admiral gate is still loading. Try again shortly.');return false;}g.DarkSkyOpenAdmiralGate('engine','quartermaster');return true;}
 async function openForCaptain(host){
  if(opening||openState||!host.active()||!host.container.isConnected)return false;
  captain=host;
  try{
   const shown=await open();
   if(!shown||!state&&!sync?.status().pending){if(openState)close(true);throw Error('Ship documents could not be opened.');}
   return true;
  }finally{if(!openState&&captain===host)captain=null;}
 }
 function mount(){const d=$('admiralDeck');if(d){deck=d;const actions=d.querySelector('.admiral-deck-head-actions');if(actions&&!$('qmAdmiralOpen')){const b=document.createElement('button');b.id='qmAdmiralOpen';b.type='button';b.textContent='QUOTES & INVOICES';b.addEventListener('click',()=>open());actions.prepend(b);}if(!observer){observer=new MutationObserver(()=>{if(openState&&!deckVisible())close(true,'The Admiral workspace closed. Saved records have been kept.');});observer.observe(d,{attributes:true,attributeFilter:['class','hidden','aria-hidden']});}}const b=$('quartermasterEngineOpen');if(b&&!b.dataset.qmBound){b.dataset.qmBound='1';b.addEventListener('click',()=>requestOpen());}}
 g.BlackFlagQuartermasterUI=Object.freeze({build:BUILD,requestOpen,open,close,openForCaptain,closeCaptain:box=>{if(captain?.container===box)close(true);},isWorkspaceOpen:allowed});
 for(const e of ['darksky:admiral-session-ended','darksky:admiral-session-unavailable'])g.addEventListener(e,()=>close(true,'Your Admiral session ended. Sign in again to reopen saved business work.'));
 g.addEventListener('darksky:admiral-session-changed',()=>{mount();if(openState&&mark!==contextMark(context()))close(true,'The signed-in account or secure workspace changed.');});
 g.addEventListener('darksky:admiral-deck-ready',mount);g.addEventListener('focus',()=>{if(openState&&!allowed())close(true,'The secure workspace changed. Reopen Quotes & Invoices.');});
 g.addEventListener('beforeunload',e=>{if(openState&&dirty){e.preventDefault();e.returnValue='';}});mount();
})(typeof window!=='undefined'?window:globalThis);
