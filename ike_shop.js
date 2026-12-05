/* Ike's Shopcraft — a distinct design request for review, never a production order. */
(function (g) {
  'use strict';
  if (!g.document || g.IkeShop) return;
  const BUILD='8.8.20.87';
  const core=()=>g.IkeShopCore,fonts=()=>g.IkeCarveFonts;
  const clone=value=>g.structuredClone?g.structuredClone(value):JSON.parse(JSON.stringify(value));
  const canonical=value=>Array.isArray(value)?'['+value.map(canonical).join(',')+']':value&&typeof value==='object'?'{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}':JSON.stringify(value);
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const size=bytes=>bytes<1024*1024?Math.max(1,Math.ceil(bytes/1024))+' KB':(bytes/(1024*1024)).toFixed(2)+' MiB';
  const node=(s,id)=>s.root.querySelector('#'+id);
  let current=null;
  function alive(s){try{return current===s&&!s.closed&&s.root.open&&s.parent.isConnected&&s.parent.getClientRects().length>0&&getComputedStyle(s.parent).visibility!=='hidden'&&s.options.guard()===true;}catch(_){return false;}}
  function assertLive(s){if(!alive(s))throw Object.assign(Error('The shop context changed. Reopen a fresh sign request to continue.'),{code:'AUTH'});}
  function canSend(s){try{return s.options.mode==='deployed'&&alive(s)&&typeof s.options.canSend==='function'&&s.options.canSend()===true;}catch(_){return false;}}
  function locked(s){return ['attempted','provider-accepted','unconfirmed'].includes(s.request.delivery.status);}
  function status(s,message,tone='info'){if(current!==s||s.closed)return;node(s,'ishStatus').textContent=message;node(s,'ishStatus').dataset.tone=tone;}
  function revoke(s){for(const url of s.urls)URL.revokeObjectURL(url);s.urls=[];}
  function clearPackage(s){revoke(s);s.bundle=null;s.bundleRequest=null;s.handoff=null;s.shareReady=false;node(s,'ishPackage').hidden=true;node(s,'ishFiles').replaceChildren();}
  const steps=[['Your board','ishPhotoSection','ishChoosePhoto'],['Your design','ishDesignSection','ishEditDesign'],['Your details','ishDetailsSection','ishName'],['Review','ishReviewSection','ishApproval'],['Confirmation','ishPackage','ishPackageTitle']];
  function showStep(s){
    s.root.dataset.plank=String(s.step===0);
    node(s,'ishTitle').textContent=s.step===0?'Ike’s Wood Signs':'Your custom sign';
    node(s,'ishClose').textContent=s.step===0?'← Back to shop':'Close';
    steps.forEach((item,i)=>{node(s,item[1]).hidden=i!==s.step||(i===4&&!s.bundle);});
    s.root.querySelector('.ish-art-column').hidden=s.step>1;
    s.root.querySelector('.ish-workgrid').hidden=s.step>2;
    s.root.querySelector('.ish-intro').hidden=s.step!==0;
    node(s,'ishDelivery').hidden=s.step!==4;
    node(s,'ishNext').hidden=s.step>=3;
    if(s.step===3){
      const r=s.request,words=g.CarvewrightCore.layerList(r.design).filter(x=>x.type==='text').map(x=>x.text.value).join(' · ');
      node(s,'ishReviewSummary').innerHTML='<div class="ish-review-proof">'+node(s,'ishDesignPreview').innerHTML+'</div><dl><dt>Wording</dt><dd>'+esc(words||'Artwork design')+'</dd><dt>Contact</dt><dd>'+esc(r.customer.name)+'<br>'+esc([r.customer.email,r.customer.phone].filter(Boolean).join(' · '))+'</dd><dt>Quantity and finish</dt><dd>'+esc(r.details.quantity)+' · '+esc(r.details.finish)+'</dd>'+(r.details.plankMeasurement?'<dt>Board measurement</dt><dd>'+esc(core().measureSummary(r.details.plankMeasurement))+'</dd>':'')+'<dt>Price</dt><dd>'+esc(core().priceSummary(r.details))+'</dd><dt>Notes</dt><dd>'+esc(r.details.notes||'None')+'</dd></dl>';
    }
  }
  function navigate(s,step){
    if(step>s.step){
      let error='';
      if(s.step===0&&!s.request.photos.length)error='Add a photo of your board before continuing.';
      if(s.step===1){const layout=g.CarvewrightCore.layout(s.request.design,fonts());if(!layout.ok||layout.blank)error='Add your words or artwork before continuing.';}
      if(s.step===2){
        const check=completeCheck(s);
        if(!check.ok){
          error=check.errors.join(' ');
          const fields={
            'Enter the customer name (up to 160 characters).':'ishName',
            'Enter a valid customer email address.':'ishEmail',
            'Enter a valid contact phone number.':'ishPhone',
            'Enter an email address or phone number for Ike to reply.':'ishEmail'
          };
          const first=check.errors.find(message=>fields[message]);
          if(first&&g.BlackFlagInput?.showFieldError){
            const alternative=first==='Enter an email address or phone number for Ike to reply.'?node(s,'ishPhone'):null;
            g.BlackFlagInput.showFieldError(node(s,fields[first]),first,alternative);
          }
        }
      }
      if(error){status(s,error,'error');return;}
    }
    s.step=Math.max(0,Math.min(s.bundle?4:3,step));controls(s);
    s.root.querySelector('.ish-main').scrollTop=0;
    const heading=node(s,steps[s.step][1]).querySelector('h2');heading.tabIndex=-1;heading.focus({preventScroll:true});
    status(s,s.step===4?deliveryText(s):'Step '+(s.step+1)+' of 4 · '+steps[s.step][0]);
  }
  function draftStatus(s,text,state){if(!alive(s))return;const n=node(s,'ishDraftStatus');n.textContent=text;n.dataset.state=state;}
  function queueDraft(s){
    if(!s.remember||!s.draftStore||s.draftFailure)return;
    clearTimeout(s.draftTimer);draftStatus(s,'Saving progress on this device…','pending');
    s.draftTimer=setTimeout(()=>flushDraft(s).catch(()=>{}),250);
  }
  function flushDraft(s){
    clearTimeout(s.draftTimer);
    if(!s.remember||!s.draftStore)return s.draftQueue;
    const snapshot=clone(s.request),generation=s.generation;
    // Approval is never carried across recovery; exact artwork and answers are.
    snapshot.approval=null;snapshot.proof=null;if(!Number.isFinite(snapshot.details.quantity))snapshot.details.quantity=null;
    s.draftQueue=s.draftQueue.then(async()=>{
      assertLive(s);if(!s.remember)return;
      s.draftToken=await s.draftStore.writeDraft(snapshot,s.draftToken);assertLive(s);
      if(s.generation===generation){s.draftSavedGeneration=generation;draftStatus(s,'Progress saved on this device. Use New request to remove it.','saved');}
    }).catch(error=>{s.draftFailure=true;draftStatus(s,error.message||'Progress could not be saved. Keep this page open.','error');throw error;});
    return s.draftQueue;
  }
  async function forgetDraft(s){
    clearTimeout(s.draftTimer);s.remember=false;
    await s.draftQueue.catch(()=>{});assertLive(s);
    if(s.draftStore){s.draftToken=await s.draftStore.writeDraft(null,s.draftToken);assertLive(s);}
    s.draftQueue=Promise.resolve();s.draftFailure=false;s.recovery=null;node(s,'ishRecovery').hidden=true;node(s,'ishRemember').checked=false;
    draftStatus(s,'Progress is not kept on this device.','off');
  }
  async function offerDraft(s){
    if(!s.draftStore)return;
    try{
      const saved=await s.draftStore.readDraft();assertLive(s);s.draftToken=saved?.token||null;s.recovery=saved?.request||null;
      node(s,'ishRecovery').hidden=!s.recovery;s.draftReady=true;controls(s);
    }catch(error){if(alive(s)){s.draftFailure=true;s.draftReady=true;s.draftReadFailed=true;draftStatus(s,'Device recovery is unavailable. You can continue and download your design.','error');controls(s);}}
  }
  function invalidate(s,visual=true){if(s.step===4)s.step=3;const hadProof=!!s.request.proof;s.generation++;s.dirty=true;s.request.approval=null;s.request.proof=null;s.request.delivery={status:'not-sent'};s.approved=false;s.deliveryView=null;clearPackage(s);if(!visual&&hadProof)preview(s);render(s,visual);queueDraft(s);status(s,'Request changed. Check the updated design, details and photographs, then approve it again.');}
  function completeCheck(s){try{return core().validate(s.request,fonts(),{complete:true});}catch(e){return {ok:false,errors:[e.message||'Check the request details.']};}}
  function controls(s){
    if(current!==s||s.closed)return;
    const unavailable=s.busy||s.editing||s.closingDraft||!alive(s),frozen=locked(s),check=completeCheck(s);
    s.root.setAttribute('aria-busy',String(s.busy));
    s.root.querySelectorAll('button,input,textarea,select').forEach(n=>{n.disabled=unavailable||frozen||s.conflict;});
    node(s,'ishClose').disabled=false;node(s,'ishNewRequest').disabled=unavailable||!!s.draftStore&&!s.draftReady;
    node(s,'ishRemember').disabled=unavailable||!s.draftReady||s.draftFailure||!!s.recovery||frozen;
    node(s,'ishResume').disabled=unavailable||!s.recovery||s.dirty;
    node(s,'ishDiscard').disabled=unavailable||!s.draftReady;
    node(s,'ishPrevious').disabled=unavailable||s.step===0;
    node(s,'ishNext').disabled=unavailable||s.step>=(s.bundle?4:3);
    node(s,'ishNext').textContent=s.step===4?'Confirmation':'Next: '+steps[Math.min(s.step+1,4)][0];
    node(s,'ishStepLabel').textContent=steps[s.step][0];
    node(s,'ishPhotoInput').disabled=unavailable||frozen||s.conflict;
    node(s,'ishAddDetail').disabled=node(s,'ishPhotoInput').disabled||s.request.photos.length>=3;
    for(const id of ['ishCameraInput','ishTakePhoto','ishChoosePhoto'])node(s,id).disabled=node(s,'ishPhotoInput').disabled;
    node(s,'ishApproval').disabled=unavailable||frozen||s.conflict||!check.ok;
    node(s,'ishPrepare').disabled=unavailable||frozen||s.conflict||!check.ok||!s.approved||!!s.bundle;
    node(s,'ishPrepare').textContent=s.busy?'Working…':s.options.mode==='deployed'?'Submit order request':'Finish preview';
    node(s,'ishDownload').disabled=unavailable||s.conflict||!s.bundle;
    node(s,'ishSend').disabled=unavailable||frozen||s.conflict||!s.bundle||!canSend(s);
    node(s,'ishSend').hidden=!['failed','blocked'].includes(s.request.delivery.status);
    node(s,'ishManual').hidden=!['failed','blocked'].includes(s.request.delivery.status);
    node(s,'ishSend').textContent=s.request.delivery.status==='failed'||s.request.delivery.status==='blocked'?'Try sending this request again':'Send request to Ike';
    node(s,'ishShare').disabled=unavailable||frozen||s.conflict||!s.handoff||!s.shareReady||!canSend(s);
    node(s,'ishShare').hidden=!s.shareReady;
    node(s,'ishMailHelp').textContent=s.shareReady?'Choose Mail to attach the complete file. Mail may leave To and Subject blank: enter Ike’s address above and your sign name, then tap Send.':'Download the complete ZIP, open the addressed email below, attach your download and tap Send.';
    node(s,'ishDownload').className='';
    node(s,'ishMail').disabled=unavailable||frozen||s.conflict||!s.handoff||!canSend(s);
    node(s,'ishApproval').checked=s.approved;
    const errors=node(s,'ishValidation');errors.hidden=check.ok;errors.textContent=check.ok?'':check.errors.join(' ');
    showStep(s);
    node(s,'ishPhotoLimit').textContent=s.request.photos.length+' of 3 photographs added · one sign request';
  }
  function preview(s){
    const box=node(s,'ishDesignPreview'),design=s.request.design,layout=g.CarvewrightCore.layout(design,fonts());
    if(s.request.proof&&s.request.approval){const image=document.createElement('img');image.src=s.request.proof.dataUrl;image.alt='Frozen preview of the design approved for this request';box.replaceChildren(image);node(s,'ishProofState').textContent='Frozen approved preview — this exact image is in the ZIP.';}
    else if(s.request.board){const photo=s.request.photos.find(p=>p.id===s.request.board.photoId);try{box.innerHTML=g.BoardcraftPhoto.scene(design,photo,s.request.board,fonts()).svg;node(s,'ishProofState').textContent=s.request.board.frameConfirmed?'Your board and your design · Ike confirms the final dimensions.':'Your board · open the editor to place your words where you want them.';}catch(_){box.textContent='Open the editor to adjust the layout area on your board.';node(s,'ishProofState').textContent='The board layout needs another look.';}}
    else if(layout.ok&&!layout.blank){box.innerHTML=g.CarvewrightCore.toSvg(design,fonts());node(s,'ishProofState').textContent='Layout on a reference blank. Add your own board photograph to see it on your wood.';}
    else{box.innerHTML='<div class="ish-empty"><span aria-hidden="true">Aa</span><strong>Make your sign</strong><p>Add lettering and graphics, then set your requested size.</p></div>';node(s,'ishProofState').textContent='Your design will appear here.';}
    const stock=design.stock,inch=n=>Number((n/25.4).toFixed(3));
    node(s,'ishSpecs').textContent='Reference layout: '+inch(stock.widthMm)+' × '+inch(stock.heightMm)+' in. Ike confirms your actual board size and thickness before making it.';
    if(s.request.details.plankMeasurement)node(s,'ishSpecs').textContent=core().measureSummary(s.request.details.plankMeasurement);
    if(s.request.boardSetup)node(s,'ishSpecs').textContent='Your supplied board: '+inch(stock.widthMm)+' × '+inch(stock.heightMm)+' × '+inch(stock.thicknessMm)+' in. '+(s.request.boardSetup.pricingLengthFt===null?'':'Pricing length: '+s.request.boardSetup.pricingLengthFt+' ft. ')+'Ike confirms the wood and final fit.';
    box.classList.toggle('ish-has-photo',!!s.request.board);
    node(s,'ishEditDesign').textContent=layout.ok&&!layout.blank?'Edit sign design':'Create sign design';
  }
  function photos(s){
    const list=node(s,'ishPhotoList');list.replaceChildren();
    for(const photo of s.request.photos){
      const selected=s.request.board?.photoId===photo.id,card=document.createElement('article'),image=document.createElement('img'),copy=document.createElement('div'),name=document.createElement('strong'),meta=document.createElement('span'),actions=document.createElement('div'),remove=document.createElement('button');
      card.className='ish-photo';image.src=photo.dataUrl;image.alt=(selected?'Your board: ':'Additional reference: ')+photo.originalName;name.textContent=selected?'Your board':photo.originalName;meta.textContent=selected?'Used in your sign preview':'Additional reference picture';remove.type='button';remove.dataset.photoRemove=photo.id;remove.textContent='Remove';remove.setAttribute('aria-label','Remove '+photo.originalName);copy.append(name,meta);actions.className='ish-photo-actions';
      if(!selected){const use=document.createElement('button');use.type='button';use.dataset.photoBoard=photo.id;use.textContent='Use as my board';actions.append(use);}actions.append(remove);card.append(image,copy,actions);list.append(card);
    }
  }
  function deliveryText(s){
    const result=s.deliveryView||s.request.delivery;
    if(result.status==='provider-accepted')return 'Ike will review your approved proof and contact you to confirm the sign and price.';
    if(result.status==='unconfirmed')return 'Delivery is unconfirmed. The provider may already have received this request. Check with Ike before sending another copy. Your complete package is still available to download.';
    if(result.status==='attempted')return 'This request has a recorded send attempt. Keep this page open for the result. If the result cannot be confirmed, check with Ike before sending another copy.';
    if(result.status==='failed'||result.status==='blocked')return result.message||'This request was not accepted by the email provider. You can download the complete package or deliberately try sending again.';
    if(s.options.mode!=='deployed')return (s.options.mode==='sea_trial'?'Sea Trial':'Private Preview')+' — this request stays in memory and cannot send email.';
    if(!canSend(s))return 'Sending is unavailable in this shop context. You can keep the complete package by downloading it.';
    return 'Ike reviews your approved design before confirming the order.';
  }
  function packageView(s){
    const section=node(s,'ishPackage');section.hidden=!s.bundle;if(!s.bundle)return;
    node(s,'ishPackageMeta').textContent=s.bundle.name+' · '+size(s.bundle.bytes.byteLength)+' · saved request revision '+s.bundleRequest.revision;
    const state=(s.deliveryView||s.request.delivery).status;
    node(s,'ishPackageTitle').textContent=state==='provider-accepted'?'Order request submitted':state==='unconfirmed'||state==='attempted'?'Checking your order':s.options.mode!=='deployed'?'Your preview is complete':'Order request pending';
    node(s,'ishRecipient').textContent='Request '+s.request.id;
    const image=node(s,'ishReceiptProof');
    if(s.request.proof && image.getAttribute('src')!==s.request.proof.dataUrl)image.src=s.request.proof.dataUrl;
    node(s,'ishPackageSummary').textContent=s.request.customer.name+' · '+[s.request.customer.email,s.request.customer.phone].filter(Boolean).join(' · ')+' · Quantity '+s.request.details.quantity+' · Finish: '+s.request.details.finish;
    node(s,'ishPackageNotes').textContent=s.request.details.notes||'No additional notes.';
    const list=node(s,'ishFiles');list.replaceChildren();for(const file of s.bundle.files){const row=document.createElement('li'),name=document.createElement('span'),bytes=document.createElement('span');name.textContent=file.name;bytes.textContent=size(file.bytes.byteLength);row.append(name,bytes);list.append(row);}
    node(s,'ishPackageHash').textContent='Archive SHA-256: '+s.bundle.sha256;
  }
  function render(s,visual=true){if(current!==s||s.closed)return;s.root.dataset.requestId=s.request.id;priceView(s);if(visual){preview(s);photos(s);}packageView(s);node(s,'ishDelivery').textContent=deliveryText(s);node(s,'ishDelivery').dataset.state=(s.deliveryView||s.request.delivery).status;controls(s);}
  function fields(s){priceFields(s);for(const [id,value]of Object.entries({ishName:s.request.customer.name,ishEmail:s.request.customer.email,ishPhone:s.request.customer.phone,ishQuantity:s.request.details.quantity,ishFinish:s.request.details.finish,ishNotes:s.request.details.notes}))node(s,id).value=value;node(s,'ishPhotoInput').value='';node(s,'ishCameraInput').value='';}
  async function run(s,action){
    if(s.busy||s.editing)return;try{assertLive(s);}catch(_){close(true);return;}
    s.busy=true;controls(s);let generation=s.generation;
    const valid=()=>{assertLive(s);if(s.generation!==generation)throw Object.assign(Error('The request changed before this action completed.'),{code:'STALE'});};
    valid.acceptContentChange=()=>{assertLive(s);generation=s.generation;};
    try{await action(valid,generation);valid();}
    catch(error){if(current===s&&!s.closed){if(error.code==='AUTH'||!alive(s))close(true);else{if(error.code==='CONFLICT'||error.code==='STALE'){s.conflict=true;s.approved=false;s.request.approval=null;s.request.proof=null;clearPackage(s);render(s);}status(s,error.code==='CONFLICT'?'A newer or changed request was saved. This package is blocked. Start a fresh request to continue.':error.message||'This action could not be completed.','error');}}}
    finally{if(current===s&&!s.closed){s.busy=false;controls(s);if(s.pendingStep!==null){const step=s.pendingStep;s.pendingStep=null;navigate(s,step);}}}
  }
  function saved(s,request){s.request=request;s.savedSignature=canonical(request);s.dirty=false;queueDraft(s);}
  async function recheck(s,valid){
    if(!s.bundle||!s.bundleRequest||!s.savedSignature)throw Error('Prepare a complete package first.');
    const latest=await s.store.load(s.request.id);valid();
    if(!latest||latest.revision!==s.request.revision||canonical(latest)!==s.savedSignature)throw Object.assign(Error('The saved request revision changed.'),{code:'CONFLICT'});
    if(!await core().approvalMatches(latest,fonts()))throw Object.assign(Error('The approved request content changed.'),{code:'STALE'});valid();
    const fingerprint=await core().fingerprint(latest,fonts());valid();
    if(fingerprint!==s.bundle.manifest.contentFingerprint||!await core().verifyPackage(s.bundleRequest,s.bundle,fonts()))throw Object.assign(Error('The package no longer matches the reviewed request.'),{code:'STALE'});valid();return latest;
  }
  async function prepare(s,valid){
    if(locked(s)||s.conflict||!s.approved)throw Error('Review and approve this request before preparing the package.');const check=completeCheck(s);if(!check.ok)throw Error(check.errors.join(' '));
    const reviewed=await core().review(clone(s.request),fonts());valid();
    const request=await s.store.save(reviewed,s.request.revision);valid();saved(s,request);
    if(s.remember){await flushDraft(s).catch(()=>{});valid();}
    const bundle=await core().buildPackage(clone(request),fonts());valid();s.bundle=bundle;s.bundleRequest=clone(request);s.pendingStep=4;render(s);
  }
  async function submitReview(s,valid,generation){
    await prepare(s,valid);
    if(s.options.mode==='deployed'){
      status(s,'Submitting your order request…');
      await send(s,valid,generation);
    }
  }
  async function prepareHandoff(s,valid){
    s.handoff=null;s.shareReady=false;if(!canSend(s)||locked(s)||!s.bundle)return;
    const request=s.request,bundle=s.bundle,bundleRequest=s.bundleRequest,generation=s.generation;
    const ticket=await g.IkeShopDelivery.prepareHandoff({request:bundleRequest,bundle,config:s.config,guard:()=>alive(s)&&s.request===request&&s.bundle===bundle&&s.bundleRequest===bundleRequest&&s.generation===generation,canSend:()=>canSend(s)});
    valid();s.handoff=ticket;s.shareReady=ticket.canShare();
  }
  function useEditor(s){
    if(s.busy||s.editing||locked(s)||s.conflict)return;assertLive(s);s.editing=true;controls(s);
    const photo=s.request.board&&s.request.photos.find(p=>p.id===s.request.board.photoId);
    try{const opened=g.CarvewrightStudio.openEmbedded({preferLetteringOnDetectedBoard:true,draft:clone(s.request.design),suppliedStock:s.request.boardSetup?clone(s.request.design.stock):null,...(photo?{boardPhoto:{photo:clone(photo),board:clone(s.request.board),boardArea:s.boardArea?.photoId===photo.id?s.boardArea:null}}:{}),parent:s.root,guard:()=>alive(s),onUse:(design,board,area)=>{assertLive(s);const check=g.CarvewrightCore.validate(design,fonts());if(!check.ok)throw Error(check.errors.join(' '));if(photo){g.BoardcraftPhoto.checkHandoff(design,photo,board,area,fonts());s.boardArea=clone(area);const b=g.BoardcraftPhoto.validate(design,photo,board,fonts(),{requireConfirmed:true});if(!b.ok)throw Error(b.errors.join(' '));}const nextBoard=photo?board:null;if(canonical(design)!==canonical(s.request.design)||canonical(nextBoard)!==canonical(s.request.board)){if(s.request.boardSetup&&['widthMm','heightMm','thicknessMm'].some(k=>design.stock[k]!==s.request.design.stock[k]))delete s.request.boardSetup;s.request.design=clone(design);if(s.request.design.title==='Untitled design'&&design.text.value.trim())s.request.design.title=design.text.value.trim().slice(0,120);s.request.board=nextBoard?clone(nextBoard):null;invalidate(s);}},onClose:()=>{s.editing=false;if(alive(s)){render(s);node(s,'ishEditDesign').focus({preventScroll:true});}}});if(opened===false){s.editing=false;controls(s);}}
    catch(error){s.editing=false;controls(s);throw error;}
  }
  function localShopRates(s){
    return (s.options.shopRates||[]).filter(row=>row.enabled && Number.isFinite(row.rate) && row.rate>0)
      .map(row=>({species:row.name,centsPerFoot:Math.round(row.rate*100)}));
  }
  async function loadPlankRates(s){
    if(s.options.mode!=='deployed')return localShopRates(s);
    try{
      const published=await g.FleetProofLinks.ikeRates(()=>alive(s));
      return published===null?localShopRates(s):Array.isArray(published)?published:[];
    }catch(_){return [];}
  }
  function applyPlankRate(s){
    const q=s.request.details.plankQuote;
    if(!q)return;
    const rate=s.plankRates?.find(r=>r.species.toLowerCase()===q.species.toLowerCase());
    q.centsPerFoot=Number.isSafeInteger(rate?.centsPerFoot)&&rate.centsPerFoot>0&&rate.centsPerFoot<=1000000?rate.centsPerFoot:0;
  }
  function scaledReading(scan, type, photoId) {
    if(!scan.card.gaugeFrameClear||scan.card.gaugeUnstable)throw Error('Keep both ends of the plank in view and the gauge flat near its center.');
    const reading=scan.card.shopGauge?g.IkePhotoSize.measure(scan.card,type,g.CarvewrightCapture):
      g.SightlineBoard.sensitivity(scan.card,type,g.CarvewrightCapture,g.IkePhotoSize.measure);
    if(reading.layoutOnly)throw Error('The card is too small in this photo to measure reliably. Take a closer, straight-on photo of the whole plank.');
    return {photoId,method:scan.card.shopGauge?'shop-gauge':'index-card',lengthMm:reading.lengthMm,widthMm:reading.widthMm};
  }
  async function priceBoard(s,photo,valid,reportedFeet=0,sweep=null,skipRecord=false){
    const [rates,info,scan]=await Promise.all([
      loadPlankRates(s),
      g.CountercraftRecognition?.analyze(photo).catch(()=>null),
      g.IkePhotoSize?.shopScan(photo,g.BlackFlagWoodwright).catch(()=>null)
    ]);
    const species=g.CountercraftRecognition?.species(info?.species);
    const wood=species?.speciesResolved?core().priceSpecies.find(name=>name.toLowerCase()===species.speciesName.toLowerCase())||'':'';
    const matched=!skipRecord && scan?.reference && scan.reference===g.IkePhotoSize.referenceId;
    let measurement=sweep?{...sweep,photoId:photo.id}:null;
    if(!measurement && matched){
      const [lengthMm,widthMm]=g.IkePhotoSize.referenceMm;
      measurement={method:'tape-record',photoId:photo.id,lengthMm,widthMm};
    }
    let guidance=scan?.card?.gaugeUnstable?'Place the large gauge flat near the center of the plank and photograph both ends.':'';
    if(!measurement && scan?.card?.shopGauge){
      try{measurement=scaledReading(scan,'index-3x5',photo.id);}
      catch(error){guidance=error.message;}
    }
    const savedStock=measurement?.method==='tape-record'?2:0;
    const nominal=reportedFeet||savedStock;
    const measuredFeet=measurement?Number((measurement.lengthMm/304.8).toFixed(4)):0;
    const feet=nominal||measuredFeet;
    valid();
    s.plankRates=rates;s.plankScan=scan;s.plankScanId=photo.id;s.plankSpeciesEvidence=info?.species;node(s,'ishUnknownSpecies').open=false;node(s,'ishTagSpecies').value='';node(s,'ishGrainResult').textContent='';s.plankGuidance=guidance;
    if(measurement)s.request.details.plankMeasurement=measurement;else delete s.request.details.plankMeasurement;
    s.request.details.plankQuote={species:wood,feet,centsPerFoot:0,basis:measurement&&!nominal?'measured':'photo'};
    applyPlankRate(s);priceFields(s);
  }
  function priceFields(s){
    const q=s.request.details.plankQuote;
    node(s,'ishWoodSpecies').value=q?.species||'';
    node(s,'ishPlankFeet').value=q?.feet||'';
  }
  function priceView(s){
    const summary=core().priceSummary(s.request.details);
    const r=s.request, m=r.details.plankMeasurement, photo=r.photos.find(p=>p.id===r.board?.photoId);
    const scan=s.plankScanId===photo?.id?s.plankScan:null;
    const image=node(s,'ishPlankHero'), img=photo?.dataUrl||'ike-plank-example.webp';
    if(image.getAttribute('src')!==img)image.setAttribute('src',img);
    image.alt=photo?'Your selected board photograph':'Example of a whole plank photographed from above';
    node(s,'ishPhotoHeading').textContent=photo?'Your plank is ready':'Photograph your plank';
    node(s,'ishPhotoInstruction').textContent=photo?'Try your words and lettering on this piece of wood.':'For a new plank, lay the shop gauge flat on the wood. Photograph the whole plank from above.';
    node(s,'ishTakePhoto').textContent=photo?'Retake board photo':'Take a photo';
    node(s,'ishChoosePhoto').textContent=photo?'Change board photo':'Choose from Photos';
    node(s,'ishAddDetail').hidden=!photo;
    node(s,'ishPhotoCaption').textContent=photo?(r.details.plankQuote?.species||'Your plank'):'Example photo';
    node(s,'ishReadout').textContent=m?core().measureSummary(m):photo?(s.plankGuidance||'For dimensions, include the shop gauge flat on the face or open a camera scan.'):'Whole plank in view';
    node(s,'ishCardChoice').hidden=!photo||!!m||!scan?.card||!!scan.card.shopGauge||!!scan.card.gaugeUnstable||!scan.card.gaugeFrameClear;
    node(s,'ishUnknownSpecies').hidden=!photo||!!r.details.plankQuote?.species;
    node(s,'ishWrongMatch').hidden=m?.method!=='tape-record';
    node(s,'ishStartDesign').hidden=!photo;
    node(s,'ishQuietPrice').textContent=photo?summary:'Based on wood species and plank length.';
    node(s,'ishPlankPrice').textContent=summary;
    node(s,'ishDetailsPrice').textContent='Wood price · '+summary;
    node(s,'ishReceiptPrice').textContent='Wood price · '+summary;
  }
  async function locateBoard(s,photo,valid,sweep=null){
    await priceBoard(s,photo,valid,0,sweep);
    const area=g.IkePhotoSize?.faceArea(photo,s.plankScan)||null;
    s.boardArea=area;
    return g.BoardcraftPhoto.createBoard(s.request.design,photo,0,area);
  }
  async function importSweep(s,file,valid){
    if(file.size>9*1024*1024)throw Error('Choose a Sightline scan smaller than 9 MB.');
    const packet=JSON.parse(await file.text());
    const measured=g.CarvewrightCapture.readNative(packet);
    const bytes=Uint8Array.from(atob(packet.imageJpegBase64),c=>c.charCodeAt(0));
    const [lengthMm,widthMm]=[measured.widthMm,measured.heightMm].sort((a,b)=>b-a);
    if(widthMm<25.4||lengthMm>3048)throw Error('This scan is outside the shop’s board size range.');
    const photo=await core().normalizePhoto(new File([bytes],'Sightline-board.jpg',{type:'image/jpeg'}));
    valid();
    const previous=s.request.board?.photoId;
    const other=s.request.photos.filter(p=>p.id!==previous && p.originalSha256!==photo.originalSha256);
    if(other.length>=3)throw Error('Remove one reference photo before opening the scan.');
    const board=await locateBoard(s,photo,valid,{method:'camera-sweep',lengthMm,widthMm});
    s.request.photos=[photo,...other];s.request.board=board;delete s.request.boardSetup;
    invalidate(s);valid.acceptContentChange();status(s,'Board photo and camera measurement added.');
  }
  async function addPhotos(s,files,valid){
    if(locked(s)||s.conflict||!files.length)return;
    if(files.length>3)throw Error('Choose up to three photographs at a time.');
    const keep=s.replacePhoto?s.request.photos.filter(p=>p.id!==s.request.board?.photoId):s.request.photos.slice();
    const known=new Set(keep.map(photo=>photo.originalSha256).filter(Boolean));
    const added=[];
    let duplicates=0;
    for(const file of files){
      let photo;
      try{
        if(file.size>10*1024*1024)throw Error('Each original photograph must be 10 MiB or smaller.');
        photo=await core().normalizePhoto(file);
      }catch(error){
        valid();
        throw Error((file.name||'Selected photo')+' — '+(error.message||'Choose another photograph.'));
      }
      valid();
      if(known.has(photo.originalSha256)){
        duplicates++;
        continue;
      }
      known.add(photo.originalSha256);
      added.push(photo);
    }
    if(!added.length){
      status(s,'Already added. Your existing board and references are ready to use.');
      return;
    }
    if(keep.length+added.length>3)throw Error('Keep up to three different photographs. Choose fewer pictures or remove an existing reference.');
    const board=(!s.replacePhoto&&s.request.board)||await locateBoard(s,added[0],valid);
    if(s.replacePhoto)delete s.request.boardSetup;
    s.request.photos=keep.concat(added);
    s.request.board=board;
    invalidate(s);
    valid.acceptContentChange();
    status(s,(added.length===1?'One photo added.':added.length+' photos added.')+(duplicates?' Repeated pictures were skipped.':'')+' Open the sign editor to place your words on your board.');
  }
  async function download(s,valid){
    await recheck(s,valid);valid();revoke(s);const url=URL.createObjectURL(new Blob([s.bundle.bytes],{type:'application/zip'}));s.urls.push(url);const link=document.createElement('a');link.href=url;link.download=s.bundle.name;link.rel='noopener';link.hidden=true;
    link.addEventListener('click',event=>{try{valid();}catch(_){event.preventDefault();}});s.root.append(link);valid();link.click();link.remove();status(s,'Complete ZIP download started. Keep this file as your copy of the request.','success');
  }
  async function send(s,valid,generation){
    if(locked(s)||s.conflict)return;if(!canSend(s))throw Error('Sending is unavailable in this shop context.');if(!s.bundle)throw Error('Review the current proof before submitting.');
    await recheck(s,valid);valid();
    const attempt=clone(s.request);attempt.delivery={status:'attempted',attemptId:g.crypto.randomUUID(),attemptedAt:new Date().toISOString(),recipient:s.config.recipient};
    const attempted=await s.store.save(attempt,s.request.revision);valid();saved(s,attempted);render(s);
    // Bookkeeping is a new saved revision. Rebuild its archive without changing approved content.
    const bundle=await core().buildPackage(clone(s.request),fonts());valid();s.bundle=bundle;s.bundleRequest=clone(s.request);render(s);await recheck(s,valid);valid();
    let result;
    try{result=await g.IkeShopDelivery.send({request:clone(s.request),bundle:s.bundle,config:clone(s.config),guard:()=>alive(s)&&s.generation===generation,canSend:()=>canSend(s)});}
    catch(_){result={status:'unconfirmed',message:'The send result could not be confirmed. Check with Ike before sending again.',attemptId:attempt.delivery.attemptId,packageSha256:s.bundle.sha256,recipient:s.config.recipient};}
    valid();s.deliveryView=clone(result);render(s);
    const finished=clone(s.request);finished.delivery={status:result.status,attemptedAt:attempt.delivery.attemptedAt};for(const key of ['message','attemptId','providerAcceptedAt','packageSha256','recipient'])if(result[key]!==undefined)finished.delivery[key]=result[key];
    const recorded=await s.store.save(finished,s.request.revision);valid();saved(s,recorded);s.deliveryView=null;
    if(result.status==='provider-accepted'&&s.remember){await forgetDraft(s).catch(()=>{});valid();}
    if(['failed','blocked'].includes(result.status)){s.bundle=await core().buildPackage(clone(recorded),fonts());valid();s.bundleRequest=clone(recorded);await prepareHandoff(s,valid);valid();}
    render(s);status(s,deliveryText(s),result.status==='provider-accepted'?'success':result.status==='failed'||result.status==='blocked'?'error':'info');
  }
  function input(s,event){
    if(s.busy||s.editing||locked(s)||s.conflict||!alive(s))return;const target=event.target;
    if(target.id==='ishRemember'){
      if(!s.draftReady||s.recovery||s.draftFailure)return;
      if(target.checked){s.remember=true;queueDraft(s);}else run(s,()=>forgetDraft(s));return;
    }
    if(target.id==='ishApproval'){s.approved=target.checked;if(!s.approved){s.request.approval=null;s.request.proof=null;clearPackage(s);s.generation++;}render(s);return;}
    const contact={ishName:'name',ishEmail:'email',ishPhone:'phone'},details={ishFinish:'finish',ishNotes:'notes'};
    if(contact[target.id])s.request.customer[contact[target.id]]=target.value;
    else if(details[target.id])s.request.details[details[target.id]]=target.value;
    else if(['ishWoodSpecies','ishTagSpecies','ishPlankFeet'].includes(target.id)){
      const q=s.request.details.plankQuote||{species:'',feet:0,centsPerFoot:0,basis:'selected'};
      if(target.id!=='ishPlankFeet')q.species=target.value;
      else q.feet=target.value===''?0:Number(target.value);
      if(target.id==='ishPlankFeet'||q.basis!=='measured')q.basis='selected';
      s.request.details.plankQuote=q;applyPlankRate(s);if(target.id==='ishTagSpecies')priceFields(s);
    }else if(target.id==='ishQuantity')s.request.details.quantity=target.value.trim()===''?NaN:Number(target.value);
    else return;invalidate(s,false);
  }
  async function click(s,event){
    const button=event.target.closest('button');if(!button||!s.root.contains(button))return;
    if(button.id==='ishClose'){close();return;}if(s.busy||s.editing)return;if(!alive(s)){close(true);return;}
    if(button.id==='ishStartDesign'){navigate(s,1);return;}
    if(button.id==='ishGrain'){node(s,'ishGrainInput').click();return;}
    if(button.id==='ishOpenSweep'){node(s,'ishSweepInput').click();return;}
    if(button.id==='ishWrongMatch'){
      const photo=s.request.photos.find(p=>p.id===s.request.board?.photoId);
      if(photo)await run(s,async valid=>{await priceBoard(s,photo,valid,0,null,true);invalidate(s);valid.acceptContentChange();status(s,'Saved board match removed.');});
      return;
    }
    if(button.dataset.ishCard){
      const photo=s.request.photos.find(p=>p.id===s.request.board?.photoId);
      if(photo && s.plankScanId===photo.id)await run(s,async valid=>{
        const m=scaledReading(s.plankScan,button.dataset.ishCard,photo.id);
        const q=s.request.details.plankQuote;
        s.request.details.plankMeasurement=m;
        if(q && !(q.basis==='selected' && q.feet>0)){q.feet=Number((m.lengthMm/304.8).toFixed(4));q.basis='measured';priceFields(s);}
        invalidate(s);valid.acceptContentChange();status(s,'Board measured using the card.');
      });
      return;
    }
    if(button.id==='ishPrevious'||button.id==='ishNext'){navigate(s,s.step+(button.id==='ishNext'?1:-1));return;}
    if(button.id==='ishDiscard'){await run(s,()=>forgetDraft(s));return;}
    if(button.id==='ishResume'){
      if(!s.recovery||s.dirty)return;
      await run(s,async valid=>{
        let recovered=clone(s.recovery);const committed=await s.store.load(recovered.id);valid();
        if(committed&&['attempted','provider-accepted','unconfirmed'].includes(committed.delivery?.status))throw Error('This request has a recorded send attempt. Check with Ike before sending another copy.');
        if(committed&&committed.revision!==recovered.revision){
          // A completed prepare may precede recovery persistence when a tab is
          // interrupted. Only exact content equality can advance that revision.
          let same=false;try{same=await core().fingerprint(committed,fonts())===await core().fingerprint(recovered,fonts());}catch(_){}valid();
          if(!same)throw Error('This request changed in another operation. Keep your downloaded package or start a new request.');
          recovered=clone(committed);
        }
        s.plankRates=await loadPlankRates(s);valid();
        s.request=recovered;applyPlankRate(s);s.request.approval=null;s.request.proof=null;s.approved=false;s.dirty=true;s.savedSignature=null;s.recovery=null;s.remember=true;s.generation++;valid.acceptContentChange();
        node(s,'ishRecovery').hidden=true;node(s,'ishRemember').checked=true;fields(s);render(s);queueDraft(s);status(s,'Your progress is restored. Check your design and details before approving again.','success');
      });return;
    }
    if(button.id==='ishNewRequest'){
      if((s.dirty||s.bundle||locked(s)||s.recovery)&&!g.confirm('Start a fresh request? This removes saved progress on this device for this shop. Download your design first if you need a copy.'))return;
      await run(s,async valid=>{
        let recoveryRetained=false;
        if(s.draftStore){
          try{
            if(s.draftReadFailed){const previous=await s.draftStore.readDraft();valid();s.draftToken=previous?.token||null;s.draftReadFailed=false;}
            await forgetDraft(s);valid();
          }catch(error){
            valid();if(error.code!=='STORAGE')throw error;
            if(!g.confirm('Device storage is unavailable, so saved progress cannot be removed. Clear only this on-screen request? Previously saved progress may remain on this device.'))return;
            clearTimeout(s.draftTimer);s.remember=false;s.draftStore.close();s.draftStore=null;s.draftReady=false;s.recovery=null;node(s,'ishRecovery').hidden=true;node(s,'ishRemember').checked=false;recoveryRetained=true;
          }
        }
        clearPackage(s);s.request=core().createRequest();s.savedSignature=null;s.approved=false;s.deliveryView=null;s.dirty=false;s.conflict=false;s.generation++;valid.acceptContentChange();s.step=0;fields(s);render(s);status(s,recoveryRetained?'A fresh on-screen request is ready. Previously saved progress may remain on this device.':'A fresh sign request is ready.');s.pendingStep=0;
      });return;
    }
    if(locked(s)&&button.id!=='ishDownload')return;
    if(button.id==='ishOpenDesign'){node(s,'ishOpenDesignInput').click();return;}
    if(button.id==='ishSaveDesign'){await run(s,async valid=>{const packet=await core().exportStart(s.request,fonts());valid();const url=URL.createObjectURL(new Blob([JSON.stringify(packet,null,2)+'\n'],{type:'application/json'}));s.urls.push(url);const a=document.createElement('a');a.href=url;a.download=(s.request.design.title.replace(/[^a-z0-9]+/gi,'-').slice(0,60)||'My-sign')+'.ike.json';a.hidden=true;s.root.append(a);valid();a.click();a.remove();status(s,'Design download started. This file keeps your board, measurements and artwork; contact details are excluded.','success');});return;}
    if(button.id==='ishAddDetail'){s.replacePhoto=false;node(s,'ishPhotoInput').click();return;}
    if(button.id==='ishTakePhoto'){s.replacePhoto=!!s.request.board;node(s,'ishCameraInput').click();return;}
    if(button.id==='ishChoosePhoto'){s.replacePhoto=!!s.request.board;node(s,'ishPhotoInput').click();return;}
    if(button.id==='ishMail'){
      try{if(!canSend(s)||!s.handoff)throw Error('Prepare the complete package in Ike’s live shop first.');const uri=s.handoff.mailto();status(s,'Email draft requested. Attach '+s.bundle.name+' from your downloads, check Ike’s address and send it in Mail.');g.location.href=uri;}catch(error){status(s,error.message,'error');}return;
    }
    if(button.id==='ishShare'){
      if(!canSend(s)||!s.handoff)return;
      const ticket=s.handoff;s.busy=true;controls(s);
      try{
        // Native sharing must start in this tap, before any asynchronous work.
        // Package verification happened when this immutable ticket was prepared.
        const pending=ticket.share(),result=await pending;
        if(alive(s)&&s.handoff===ticket)status(s,result.message,result.status==='blocked'?'error':'info');
      }catch(error){if(alive(s))status(s,error.message||'Sharing could not open. Download the ZIP and attach it in Mail.','error');}
      finally{if(alive(s)){s.busy=false;controls(s);}}return;
    }
    if(button.id==='ishEditDesign'){try{useEditor(s);}catch(error){status(s,error.message,'error');}return;}
    if(button.dataset.photoBoard){const photo=s.request.photos.find(p=>p.id===button.dataset.photoBoard);if(photo)await run(s,async valid=>{s.request.board=await locateBoard(s,photo,valid);delete s.request.boardSetup;invalidate(s);valid.acceptContentChange();status(s,'This photo is now your board.');});return;}
    if(button.dataset.photoRemove){
      await run(s,async valid=>{
        const remaining=s.request.photos.filter(photo=>photo.id!==button.dataset.photoRemove);
        if(s.request.board?.photoId===button.dataset.photoRemove){
          s.request.board=remaining.length?await locateBoard(s,remaining[0],valid):null;
          if(!remaining.length){s.boardArea=null;s.plankScan=null;s.plankGuidance='';delete s.request.details.plankMeasurement;delete s.request.details.plankQuote;priceFields(s);}
          delete s.request.boardSetup;
        }
        s.request.photos=remaining;invalidate(s);valid.acceptContentChange();
      });return;
    }
    await run(s,(valid,generation)=>button.id==='ishPrepare'?submitReview(s,valid,generation):button.id==='ishDownload'?download(s,valid):button.id==='ishSend'?send(s,valid,generation):undefined);
  }
  function shell(){return `<div class="ish-shell"><header class="ish-header"><div class="ish-brand"><img class="ish-ike-character" src="ike_character.png" width="48" height="66" alt="Ike’s Wood Signs"><div><span class="ish-eyebrow">IKE’S WOOD SIGNS</span><h1 id="ishTitle" tabindex="-1">Your custom sign</h1></div></div><div class="ish-header-actions"><button id="ishNewRequest" type="button">New request</button><button id="ishClose" type="button" aria-label="Close sign request">Close</button></div></header>
    <main class="ish-main"><div id="ishRecovery" class="ish-recovery" hidden><p>Saved progress is available on this device. Resume only if this is your private device.</p><button id="ishResume" type="button">Resume my request</button><button id="ishDiscard" type="button">Remove saved progress</button></div><section class="ish-intro"><span class="ish-review-badge">MADE PERSONAL. REVIEWED BY IKE.</span><h2>Start with your board. Make the words your own.</h2><p>Photograph the piece of wood you have chosen, then try your words, lettering and artwork on it. Ike gets your complete design to review, refine and make.</p></section>
    <div class="ish-workgrid"><div class="ish-art-column">
    <section id="ishPhotoSection" class="ish-card">
      <ol class="ish-plank-steps" aria-label="Order progress"><li aria-current="step">1 &nbsp; Your plank</li><li>2 &nbsp; Your design</li><li>3 &nbsp; Your details</li><li>4 &nbsp; Review</li></ol>
      <div class="ish-plank-grid"><div class="ish-plank-copy">
        <h2 id="ishPhotoHeading">Photograph your plank</h2><p id="ishPhotoInstruction"></p>
        <div class="ish-plank-actions"><button id="ishStartDesign" class="ish-primary" type="button" hidden>Design my sign →</button><button id="ishTakePhoto" type="button">Take a photo</button><button id="ishChoosePhoto" type="button">Choose from Photos</button></div>
        <input id="ishCameraInput" type="file" accept="image/*" capture="environment" aria-label="Take a photo of this board" hidden><input id="ishPhotoInput" type="file" accept="image/*" multiple aria-label="Choose my own photographs" hidden>
        <button id="ishOpenDesign" class="ish-text-link" type="button">Open a saved design</button><input id="ishOpenDesignInput" type="file" accept=".json,application/json" aria-label="Open a saved design" hidden>
        <div id="ishCardChoice" hidden><p>Which size is the card on your plank?</p><button type="button" data-ish-card="index-3x5">3 × 5 in</button> <button type="button" data-ish-card="index-4x6">4 × 6 in</button></div>
      </div><figure class="ish-plank-figure"><img id="ishPlankHero" alt=""><figcaption><strong id="ishPhotoCaption"></strong><span id="ishReadout"></span><button id="ishWrongMatch" class="ish-text-link" type="button" hidden>Different plank?</button></figcaption></figure></div>
      <p class="ish-plank-line"><strong>Wood price</strong> <span id="ishQuietPrice"></span></p>
      <details id="ishUnknownSpecies" class="ish-photo-tools" hidden><summary>Identify the wood for pricing</summary>
        <p>Take a close photo of the grain on this plank, or choose the species printed on its tag.</p>
        <button id="ishGrain" type="button">Photograph the grain</button><input id="ishGrainInput" type="file" accept="image/*" capture="environment" hidden>
        <label>Species on the tag<select id="ishTagSpecies"><option value="">Choose species</option>${core().priceSpecies.map(name=>'<option>'+esc(name)+'</option>').join('')}</select></label><p id="ishGrainResult" role="status"></p></details>
      <details class="ish-photo-tools"><summary>Board photos &amp; measurement options</summary>
        <button id="ishAddDetail" type="button" hidden>Add a detail photo</button><p id="ishPhotoLimit" class="ish-caption"></p><div id="ishPhotoList" class="ish-photo-list"></div>
        <p>For a new board, lay the shop gauge flat near the center of its top face, long side along the plank. Use the large gauge for long planks. Take one straight-on photo with the whole plank in view. A detail photo can also become your main board photo.</p>
        <button id="ishOpenSweep" type="button">Open a Sightline scan</button><input id="ishSweepInput" type="file" accept=".json,application/json" hidden>
        <a href="ike-shop-gauge.pdf" target="_blank" rel="noopener">Print the shop gauge</a>
      </details></section>
    <section id="ishDesignSection" class="ish-card"><div class="ish-section-heading"><span class="ish-step">2</span><h2>Make it yours</h2></div><div id="ishDesignPreview" class="ish-design-preview"></div><p id="ishProofState" class="ish-caption"></p><p id="ishSpecs" class="ish-specs"></p><div class="ish-plank-price"><strong>Wood price</strong><p id="ishPlankPrice" role="status"></p><details><summary>Check plank species and length</summary><div class="ish-two-fields"><label>Wood species<select id="ishWoodSpecies"><option value="">Unsure</option>${core().priceSpecies.map(name=>'<option>'+esc(name)+'</option>').join('')}</select></label><label>Pricing length in feet<input type="number" inputmode="decimal" min="0.01" max="100" step="any" id="ishPlankFeet" placeholder="e.g. 2"></label></div><small>Use the length on the plank or its tag. Ike checks the wood before production.</small></details></div><button id="ishEditDesign" class="ish-primary ish-wide" type="button">Create sign design</button><button id="ishSaveDesign" type="button">Save design for later</button><p class="ish-note">Try your own words, lettering, colors and graphics. Move the layout to suit your board; Ike confirms the finished size.</p></section></div>
    <section id="ishDetailsSection" class="ish-card ish-details"><div class="ish-section-heading"><span class="ish-step">3</span><h2>How can Ike reach you?</h2></div><p class="ish-note">Leave your name and an email address or phone number so Ike can follow up.</p><label for="ishName">Your name<input id="ishName" maxlength="160" autocomplete="off" data-bf-trim="preserve"></label><label for="ishEmail">Email address<input id="ishEmail" type="email" maxlength="254" autocomplete="off" autocapitalize="off" inputmode="email" data-bf-trim="preserve"></label><label for="ishPhone">Phone number<input id="ishPhone" type="tel" maxlength="80" autocomplete="off" inputmode="tel" data-bf-trim="preserve"></label><div class="ish-two-fields"><label for="ishQuantity">Quantity<input id="ishQuantity" type="number" min="1" max="100" step="1" inputmode="numeric"></label><label for="ishFinish">Requested finish<input id="ishFinish" maxlength="120" autocomplete="off" data-bf-trim="preserve"></label></div><p id="ishDetailsPrice" class="ish-wood-total" role="status"></p><label for="ishNotes">Anything Ike should know?<textarea id="ishNotes" rows="5" maxlength="4000" placeholder="Wood preferences, mounting, timing or other details…" data-bf-trim="preserve"></textarea></label><label class="ish-check ish-remember"><input id="ishRemember" type="checkbox"><span>Remember progress on my private device</span></label><p class="ish-note">Includes your photos and contact details. Leave off on a shared device. A download is still your backup.</p><p id="ishDraftStatus" class="ish-caption" role="status" data-state="off">Progress is not kept on this device.</p><p class="ish-note">One sign is all you need to start. Quantity is for additional copies of this design.</p></section></div>
    <section id="ishReviewSection" class="ish-card ish-approval"><div class="ish-section-heading"><span class="ish-step">4</span><h2>Review your sign</h2></div><div id="ishReviewSummary"></div><p id="ishValidation" class="ish-validation" role="status"></p><label class="ish-check" for="ishApproval"><input id="ishApproval" type="checkbox"><span>I checked my words, layout, details and pictures. I’m ready for Ike to review this design and confirm the wood, size and price.</span></label><button id="ishPrepare" class="ish-primary" type="button">Submit order request</button></section>
    <section id="ishPackage" class="ish-card ish-package" hidden aria-labelledby="ishPackageTitle"><div class="ish-section-heading"><h2 id="ishPackageTitle" tabindex="-1">Order request</h2></div><strong id="ishRecipient" class="ish-recipient"></strong><div class="ish-review-proof"><img id="ishReceiptProof" alt="Your approved sign"></div><button id="ishDownload" type="button">Download complete ZIP</button><button id="ishSend" class="ish-primary" type="button" hidden>Retry submission</button><details id="ishManual" class="ish-file-details" hidden><summary>Send a copy manually</summary><div class="ish-mail-handoff"><p id="ishMailHelp" class="ish-note">Choose Mail to attach the complete file. Mail may leave To and Subject blank: enter Ike’s address above and your sign name, then tap Send.</p><div class="ish-package-actions"><button id="ishShare" class="ish-primary" type="button">Share with Mail…</button></div><p class="ish-note">No Mail sharing option? Download the ZIP, then open the addressed email below and attach your download.</p><button id="ishMail" type="button">Open addressed email…</button><p class="ish-note">An email draft does not attach the ZIP automatically. Finish sending in Mail.</p></div></details><p id="ishReceiptPrice" class="ish-wood-total"></p><p id="ishPackageSummary"></p><p id="ishPackageNotes" class="ish-package-notes"></p><details class="ish-file-details"><summary>File contents and request details</summary><p id="ishPackageMeta" class="ish-package-meta"></p><ul id="ishFiles" class="ish-files"></ul><p class="ish-note">Includes the approved preview, photographs, sign details, editable design and SVG/DXF artwork. Ike confirms the size and machine setup before production.</p><p id="ishPackageHash" class="ish-hash"></p></details></section>
    <p id="ishDelivery" class="ish-delivery" role="status"></p></main><footer class="ish-footer"><nav class="ish-navigation" aria-label="Sign request steps"><button id="ishPrevious" type="button">Back</button><span id="ishStepLabel">Your board</span><button id="ishNext" type="button" class="ish-primary">Next: Your design</button></nav><p id="ishStatus" role="status" aria-live="polite">Start with your board photo, then make your sign your own.</p></footer></div>`;}
  function open(options){
    if(options?.sharedDevice===true)throw Error('Use the protected shop kiosk for a shared device. Mail tools are for a personal device.');
    if(!options||options.scope?.projectId!=='ikes-wood-signs'||typeof options.guard!=='function'||options.guard()!==true||!['deployed','preview','sea_trial'].includes(options.mode))throw Error('Open a sign request from Ike’s shop.');
    if(!core()?.createRequest||!g.IkeShopStore?.create||!g.IkeShopDelivery?.send||!g.IkeShopDelivery?.prepareHandoff||!g.BoardcraftPhoto?.scene||!g.CarvewrightStudio?.openEmbedded||!g.CarvewrightPortable||!fonts())throw Error('The sign request files are incomplete. Reload the complete release.');
    const parent=options.parent||document.body;if(!parent.isConnected)throw Error('The shop is no longer open.');if(current&&!close())return false;
    const root=document.createElement('dialog');root.id='ikeShop';root.className='ish-modal';root.setAttribute('aria-labelledby','ishTitle');root.innerHTML=shell();document.body.append(root);
    const s={root,parent,options:{...options,scope:clone(options.scope)},step:0,pendingStep:null,draftStore:null,draftReady:false,draftFailure:false,draftQueue:Promise.resolve(),draftToken:null,draftTimer:null,draftSavedGeneration:-1,remember:false,recovery:null,config:clone(options.deliveryConfig||{}),request:core().createRequest(),origin:document.activeElement,store:null,bundle:null,bundleRequest:null,handoff:null,shareReady:false,savedSignature:null,deliveryView:null,approved:false,dirty:false,conflict:false,busy:false,editing:false,closed:false,generation:0,urls:[],timer:null};current=s;root.showModal();
    try{s.store=g.IkeShopStore.create({scope:s.options.scope,guard:()=>{assertLive(s);return true;},memoryOnly:options.mode!=='deployed'});}catch(error){close(true);throw error;}
    root.addEventListener('input',event=>{event.stopPropagation();input(s,event);});root.addEventListener('click',event=>{event.stopPropagation();click(s,event);});
    root.addEventListener('change',event=>{event.stopPropagation();if(event.target.id==='ishGrainInput'){
      const file=event.target.files?.[0];event.target.value='';
      if(file&&!s.busy&&!s.editing&&!locked(s)&&!s.conflict&&alive(s))run(s,async valid=>{
        const boardPhoto=s.request.photos.find(p=>p.id===s.request.board?.photoId);
        if(!boardPhoto)return;
        const closeup=await core().normalizePhoto(file);
        if(closeup.originalSha256===boardPhoto.originalSha256)throw Error('Choose a different view showing the grain on this plank.');
        const first=s.plankScanId===boardPhoto.id&&s.plankSpeciesEvidence||((await g.CountercraftRecognition.analyze(boardPhoto)).species);
        const second=await g.CountercraftRecognition.analyze(closeup);
        const species=g.CountercraftRecognition.species(first,second.species);
        valid();
        const name=species.speciesResolved&&core().priceSpecies.find(n=>n.toLowerCase()===species.speciesName.toLowerCase());
        if(!name){node(s,'ishGrainResult').textContent='The two photos leave the species uncertain. Choose the species on the tag, or continue designing.';return;}
        s.request.details.plankQuote.species=name;applyPlankRate(s);priceFields(s);invalidate(s);valid.acceptContentChange();
        status(s,'Wood identified from the two photos.');
      });return;
    }if(event.target.id==='ishSweepInput'){
      const file=event.target.files?.[0];event.target.value='';
      if(file && !s.busy && !s.editing && !locked(s) && !s.conflict && alive(s))run(s,valid=>importSweep(s,file,valid));
      return;
    }if(event.target.id==='ishOpenDesignInput'){const input=event.target,file=input.files?.[0];input.value='';if(!file||s.busy||s.editing||locked(s)||s.conflict||!alive(s))return;if(s.dirty&&!g.confirm('Open this saved design? It replaces this request’s artwork and board pictures. Contact details stay as entered.'))return;run(s,async valid=>{if(file.size>8*1024*1024)throw Error('Choose a saved design smaller than 8 MiB.');const text=await file.text();valid();const imported=await core().importStart(text,fonts());valid();s.request.design=imported.design;s.request.photos=imported.photos;s.request.board=imported.board;if(imported.boardSetup)s.request.boardSetup=imported.boardSetup;else delete s.request.boardSetup;
      const primary=imported.photos.find(p=>p.id===imported.board?.photoId)||imported.photos[0];
      if(primary)await priceBoard(s,primary,valid,imported.boardSetup?.pricingLengthFt);
      else{s.plankScan=null;s.plankGuidance='';delete s.request.details.plankMeasurement;delete s.request.details.plankQuote;priceFields(s);}
      invalidate(s);valid.acceptContentChange();status(s,'Saved design opened. Your board size and artwork are ready; check the placement before using this design.','success');});return;}if(!['ishPhotoInput','ishCameraInput'].includes(event.target.id)||s.busy||s.editing||locked(s)||!alive(s))return;const input=event.target,files=Array.from(input.files||[]);if(files.length)run(s,valid=>addPhotos(s,files,valid)).finally(()=>{if(alive(s))input.value='';});});
    root.addEventListener('cancel',event=>{event.stopPropagation();if(event.target!==root)return;event.preventDefault();close();});root.addEventListener('close',()=>{if(current===s)close(true);});
    if(options.mode==='deployed'&&options.sharedDevice!==true){s.draftStore=g.IkeShopStore.create({scope:s.options.scope,guard:()=>{assertLive(s);return true;},draftStore:true});offerDraft(s);}
    else draftStatus(s,'Device recovery is off in previews and shared shop sessions.','off');
    fields(s);render(s);node(s,'ishTitle').focus({preventScroll:true});s.timer=setInterval(()=>{if(!alive(s))close(true);else controls(s);},400);return true;
  }
  function close(force=false){
    const s=current;if(!s)return true;
    if(!force&&s.busy&&!g.confirm('Close this request? If sending has started, it may already have reached the email provider. Keep this page open to see the result.'))return false;
    if(!force&&s.remember&&s.draftFailure){if(!g.confirm('Your latest progress could not be saved. Close without saving these changes?'))return false;return close(true);}
    if(!force&&s.remember){
      if(s.closingDraft)return false;s.closingDraft=true;controls(s);
      flushDraft(s).then(()=>{if(current===s)close(true);}).catch(()=>{if(alive(s)){s.closingDraft=false;controls(s);status(s,'Progress could not be saved. Keep this page open or download your design.','error');}});return false;
    }
    if(!force&&!s.busy&&(s.dirty||s.bundle)&&s.request.delivery.status!=='provider-accepted'&&!g.confirm('Close this request? Download its complete package first if you need a copy. The next request starts with blank details and no pictures.'))return false;
    s.closed=true;s.generation++;clearInterval(s.timer);clearTimeout(s.draftTimer);s.draftStore?.close();if(s.editing)g.CarvewrightStudio.close(true);s.store?.close();revoke(s);s.bundle=null;s.bundleRequest=null;s.handoff=null;s.request=null;current=null;if(s.root.open)s.root.close();s.root.remove();if(s.origin?.isConnected)s.origin.focus({preventScroll:true});if(typeof s.options.onClose==='function')s.options.onClose();return true;
  }
  g.addEventListener('focus',()=>{if(current&&!alive(current))close(true);});
  g.addEventListener('beforeunload',event=>{if(current&&(current.dirty||current.request.delivery.status==='attempted')){event.preventDefault();event.returnValue='';}});
  g.IkeShop=Object.freeze({build:BUILD,open,close,isOpen:()=>!!current&&alive(current)});
})(typeof window!=='undefined'?window:globalThis);
