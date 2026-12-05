/* Save the verified package before sending a regular order email with its private link.
 * Provider acknowledgement is not evidence of delivery to Ike's inbox. */
(function(root,factory){
  'use strict';
  const api=factory(root,typeof module==='object'&&module.exports?require('./ike_shop_core.js'):root.IkeShopCore);
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.IkeShopDelivery=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(root,Core){
  'use strict';
  const ENDPOINT='https://api.web3forms.com/submit',TIMEOUT_MS=15000,inFlight=new Set(),outcomes=new Map();
  function sameBytes(a,b){if(a.length!==b.length)return false;for(let i=0;i<a.length;i++)if(a[i]!==b[i])return false;return true;}
  function samePackage(a,b){return a.name===b.name&&a.sha256===b.sha256&&JSON.stringify(a.manifest)===JSON.stringify(b.manifest)&&sameBytes(a.bytes,b.bytes)&&a.files.length===b.files.length&&a.files.every((f,i)=>{const g=b.files[i];return f.name===g.name&&f.mime===g.mime&&f.sha256===g.sha256&&sameBytes(f.bytes,g.bytes);});}
  function allowed(guard,canSend){
    if(typeof guard!=='function'||typeof canSend!=='function')return false;
    try{return guard()===true&&canSend()===true;}catch(_){return false;}
  }
  function remember(key,status){outcomes.set(key,status);while(outcomes.size>64)outcomes.delete(outcomes.keys().next().value);}
  async function prepareHandoff(options){
    if(!options||typeof options!=='object')throw Error('Prepare the complete saved request before opening an email handoff.');
    // Verify private copies now; the final user tap must not wait on hashing or ZIP creation.
    const request=Core.clone(options.request),bundle=Core.copyPackage(options.bundle),config=Core.clone(options.config);
    if(!Core.emailValid(config?.recipient))throw Error('The intended shop recipient is missing or invalid. Keep the complete ZIP.');
    if(request.projectId!=='ikes-wood-signs'||!Number.isSafeInteger(request.revision)||request.revision<1||request.design?.revision!==request.revision)throw Error('Save the current Ike request before preparing its email handoff.');
    const valid=Core.validate(request,undefined,{complete:true});
    if(!valid.ok)throw Error('The request is incomplete or changed. Prepare its complete package again.');
    if(request.delivery.recipient!==undefined&&request.delivery.recipient!==config.recipient)throw Error('The intended recipient changed after this request was prepared. Prepare it again.');
    const initialRequest=JSON.stringify(request),initialConfig=JSON.stringify(config),contentKey=request.id+':'+request.approval?.contentFingerprint;
    function assertCurrent(){
      if(!allowed(options.guard,options.canSend))throw Error('Email handoff is available only from the active live Ike shop.');
      if(['attempted','provider-accepted','unconfirmed'].includes(request.delivery.status)||inFlight.has(request.id)||outcomes.has(contentKey))throw Error('This request has an active, accepted or unconfirmed attempt. Check with Ike before sending another copy.');
      if(JSON.stringify(Core.clone(options.request))!==initialRequest||JSON.stringify(Core.clone(options.config))!==initialConfig||!samePackage(bundle,Core.copyPackage(options.bundle)))throw Error('The request, recipient or complete ZIP changed. Prepare the current package again.');
    }
    assertCurrent();
    if(!await Core.verifyPackage(request,bundle))throw Error('The complete ZIP does not match the saved request, approved design or required pictures. Prepare it again.');
    assertCurrent();
    const file=typeof root.File==='function'?new root.File([bundle.bytes],bundle.name,{type:'application/zip'}):null;
    const navigator=options.navigatorImpl===undefined?root.navigator:options.navigatorImpl;
    const subject="Ike's sign request — "+request.design.title+' — '+request.id;
    const body=['Sign request: '+request.id,'Design: '+request.design.title,'Ike reviews before production.','','Attach the downloaded complete ZIP before sending:',bundle.name,'','This draft does not attach the ZIP automatically.','ZIP SHA-256: '+bundle.sha256].join('\r\n');
    const uri='mailto:'+encodeURIComponent(config.recipient).replace(/%40/g,'@')+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body);
    const result=(status,message)=>Object.freeze({status,message,recipient:config.recipient,packageSha256:bundle.sha256,filename:bundle.name});
    function supported(){
      try{return !!file&&typeof navigator?.canShare==='function'&&typeof navigator?.share==='function'&&navigator.canShare({files:[file]})===true;}catch(_){return false;}
    }
    function canShare(){try{assertCurrent();const yes=supported();assertCurrent();return yes;}catch(_){return false;}}
    function mailto(){assertCurrent();return uri;}
    function share(){
      try{
        assertCurrent();const yes=supported();assertCurrent();
        if(!yes)return Promise.resolve(result('unavailable','This device cannot share this ZIP directly. Download the complete package, then attach it to the email draft.'));
        const failed=error=>error?.name==='AbortError'?result('cancelled','Sharing was cancelled. The complete ZIP remains available.'):result('unavailable','The device did not confirm a handoff. Check your mail app before trying again; the complete ZIP remains available.');
        inFlight.add(request.id);
        let handoff;
        // Deliberately synchronous: preserve the final tap's transient user activation.
        try{handoff=navigator.share({files:[file],title:subject,text:'Sign design: '+request.design.title+'\nFor: '+config.recipient+'\nRequest: '+request.id+'\n'+request.details.notes+'\nIke reviews before production.'});}
        catch(error){inFlight.delete(request.id);return Promise.resolve(failed(error));}
        return Promise.resolve(handoff).then(()=>result('handed-off','The complete ZIP was handed to your chosen app. Choose Mail and send it to '+config.recipient+'. Email sending and inbox receipt are not confirmed.'),failed).finally(()=>inFlight.delete(request.id));
      }catch(error){return Promise.resolve(result('blocked',String(error?.message||'The request changed. Prepare the complete package again.')));}
    }
    return Object.freeze({canShare,mailto,share});
  }
  async function send(options){
    let request,bundle,config,lock,contentKey,dispatched=false;
    const base={attemptId:'',packageSha256:'',recipient:''};
    const result=(status,message,extra)=>Object.assign({},base,{status,message},extra||{});
    try{
      if(!options||typeof options!=='object')return result('blocked','The complete saved request and delivery context are required.');
      // Snapshot before the first await; edits cannot switch the attachment while it is checked.
      request=Core.clone(options.request);config=Core.clone(options.config);
      if(Core.attemptIdValid(request.delivery?.attemptId))base.attemptId=request.delivery.attemptId;
      if(Core.emailValid(config?.recipient))base.recipient=config.recipient;
      if(!allowed(options.guard,options.canSend))return result('blocked','Sending is available only from the active deployed Ike shop.');
      if(!Core.emailValid(config?.recipient))return result('blocked','The shop recipient is missing or invalid. Keep the package and ask the shop owner to confirm delivery settings.');
      if(typeof config.accessKey!=='string'||!config.accessKey.trim()||config.accessKey.length>512||/[\u0000-\u0020\u007f]/.test(config.accessKey))return result('blocked','The shop delivery service is not configured. Keep the complete package.');
      bundle=Core.copyPackage(options.bundle);base.packageSha256=bundle.sha256;
      if(request.projectId!=='ikes-wood-signs'||!Number.isSafeInteger(request.revision)||request.revision<1||request.design?.revision!==request.revision)return result('blocked','Save the current Ike request before sending its complete package.');
      if(['provider-accepted','unconfirmed'].includes(request.delivery?.status))return result('blocked','This request was already accepted by the provider or has an unconfirmed attempt. Check with Ike before sending it again.');
      if(request.delivery?.status!=='attempted'||!Core.attemptIdValid(request.delivery.attemptId))return result('blocked','Save the delivery attempt identifier and timestamp before sending this complete request.');
      if(request.delivery.recipient!==undefined&&request.delivery.recipient!==config.recipient)return result('blocked','The configured recipient changed after this delivery attempt was saved. Prepare it again.');
      const valid=Core.validate(request,undefined,{complete:true});if(!valid.ok)return result('blocked','The request is incomplete or changed. Review and prepare the complete package again.');
      const attemptId=base.attemptId;
      lock=request.id;contentKey=request.id+':'+request.approval?.contentFingerprint;
      if(inFlight.has(lock)){lock=null;return result('blocked','This request already has a delivery attempt in progress.');}
      if(outcomes.has(contentKey)){lock=null;return result('blocked','This approved request already has an accepted or unconfirmed attempt. Check with Ike before sending it again.');}
      inFlight.add(lock);
      const initialRequest=JSON.stringify(request);
      if(!await Core.verifyPackage(request,bundle))return result('blocked','The package does not match this saved revision, approved design or required pictures. Prepare it again.');
      // Copy/compare caller-owned bytes after all asynchronous checks. A changed source is never sent.
      if(JSON.stringify(Core.clone(options.request))!==initialRequest||!samePackage(bundle,Core.copyPackage(options.bundle)))return result('blocked','The request or attachment changed while it was being checked. Prepare the current package again.');
      const fetcher=options.fetchImpl===undefined?(typeof root.fetch==='function'?root.fetch.bind(root):null):options.fetchImpl;
      if(typeof fetcher!=='function'||!root.FleetProofLinks)return result('blocked','Proof storage is unavailable. Your package is ready to download.');
      if(!allowed(options.guard,options.canSend))return result('blocked','The shop session changed before proof storage.');
      let proofLink;
      try {
        proofLink = await root.FleetProofLinks.save(root.FleetProofLinks.ike, bundle.bytes,
          () => allowed(options.guard, options.canSend), fetcher);
      } catch (_) {
        return result('failed','Your order email has not been sent. The shop could not save its proof link. Your design is still here.');
      }
      const wording = root.CarvewrightCore.layerList(request.design)
        .filter(layer => layer.type === 'text').map(layer => layer.text.value).join(' · ');
      const order = {
        access_key: config.accessKey, subject: "NEW IKE'S WOOD SIGN ORDER — " + request.id,
        from_name: "Ikes Wood Signs Online Orders", order_number: request.id, customer_name: request.customer.name,
        ...(request.customer.email ? {email: request.customer.email, replyto: request.customer.email} : {}),
        customer_phone: request.customer.phone || 'Not supplied', exact_wording: wording || 'Artwork only',
        quantity: request.details.quantity, finish: request.details.finish, price: Core.priceSummary(request.details),
        ...(request.details.plankMeasurement?{board_measurement:Core.measureSummary(request.details.plankMeasurement)}:{}),
        approved_proof: proofLink, attempt_id: attemptId, notes: request.details.notes || 'None',
        message: 'Open the approved proof or download the complete order ZIP using the private link above. The link is available for 30 days.'
      };
      // The host provides exact project/deployment/session guards. Run them immediately
      // before calling fetch; there is no await between this check and dispatch.
      if(!allowed(options.guard,options.canSend))return result('blocked','The Ike shop session changed before sending. The complete package remains available.');
      if(JSON.stringify(Core.clone(options.request))!==initialRequest||!samePackage(bundle,Core.copyPackage(options.bundle)))return result('blocked','The approved request changed before sending. Review the current design.');
      const controller=typeof AbortController==='function'?new AbortController():null;let timer;
      const timeout=new Promise(resolve=>{timer=setTimeout(()=>{controller?.abort();resolve({kind:'uncertain'});},TIMEOUT_MS);});
      dispatched=true;
      try{
        const network=(async()=>{
          const response=await fetcher(ENDPOINT,{method:'POST',body:JSON.stringify(order),headers:{'Content-Type':'application/json',Accept:'application/json'},...(controller?{signal:controller.signal}:{})});
          let value;try{value=await response.json();}catch(_){return {kind:'uncertain'};}
          if(response.ok===true&&response.status>=200&&response.status<300&&value?.success===true)return {kind:'accepted'};
          if(response.status>=200&&response.status<500&&value?.success===false)return {kind:'rejected',httpStatus:response.status};
          return {kind:'uncertain'};
        })();
        const response=await Promise.race([network,timeout]);
        if(response.kind==='accepted'){remember(contentKey,'provider-accepted');return result('provider-accepted','Your order request was submitted for Ike to review.',{providerAcceptedAt:new Date().toISOString()});}
        if(response.kind==='rejected')return result('failed','The email service declined the order notification. Your proof is saved. You can retry this request.',{httpStatus:response.httpStatus});
        remember(contentKey,'unconfirmed');return result('unconfirmed','The provider response did not confirm the result. The request may have been accepted. Check with Ike before sending again; the complete ZIP is retained.');
      }catch(_){remember(contentKey,'unconfirmed');return result('unconfirmed','The delivery response was interrupted. The request may have been accepted. Check with Ike before sending again; the complete ZIP is retained.');}
      finally{clearTimeout(timer);}
    }catch(_){
      if(dispatched){if(contentKey)remember(contentKey,'unconfirmed');return result('unconfirmed','Delivery could not be confirmed. Check with Ike before sending again; keep the complete ZIP.');}
      return result('blocked','The complete saved request or package could not be verified. Prepare the current request again.');
    }finally{if(lock)inFlight.delete(lock);}
  }
  return Object.freeze({send,prepareHandoff});
});
