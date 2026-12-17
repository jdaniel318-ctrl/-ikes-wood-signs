/* Ike's exact-vessel workbench. Authentication and durable writes stay at the gateway. */
(function(g){'use strict';
const C=g.CountercraftCore,S=g.IkeShopCore,F=g.IkeCarveFonts,O=g.CountercraftOwnerCore;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const label=s=>String(s||'').replace(/-/g,' '),money=c=>c==null?'Price needs review':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(c/100);
function download(name,body,type='application/json'){const url=URL.createObjectURL(new Blob([body],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);}
function mount({container,scope,getBearer,guard=()=>true,initialRates=[],initialView='inbox'}){
 const call=g.CountercraftClient.transport(scope,async()=>{if(!guard())throw Error('Sign in again as Ike’s owner.');const t=await getBearer();if(!t)throw Error('Sign in again as Ike’s owner.');return t;}),store=g.CountercraftStore.create({scope});
 const opKey='countercraft-owner-pending:'+C.canonical(scope),ops=O.operations({call,key:opKey,storage:{get:k=>{try{return JSON.parse(localStorage.getItem(k));}catch(_){return null;}},set:(k,v)=>localStorage.setItem(k,JSON.stringify(v)),remove:k=>localStorage.removeItem(k)}});
 let data={publication:null,jobs:[]},job=null,query='',filter='open',scroll=0,busy=false,amendment=null;
 const lanes=[
  ['open','Open requests',null],
  ['review','To review',['received','needs-details','awaiting-customer-approval']],
  ['production','Production',['ready-for-production','in-production']],
  ['pickup','Ready for pickup',['ready-for-pickup']]
 ];
 const $=id=>container.querySelector('#'+id),active=()=>container.isConnected&&guard();
 container.classList.add('cc-owner');
 if(initialView==='quote')container.classList.add('cc-owner-quote');
 function say(message,error=false){const n=$('ccOwnerStatus');if(n){n.textContent=message;n.style.color=error?'#a12625':'';}}
 function shell(content){container.innerHTML=(scope.mode==='sea_trial'?'<div class="cc-eyebrow">Sea Trial · synthetic requests only</div>':'')+'<p id="ccOwnerStatus" role="status" class="cc-owner-status"></p><div id="ccOwnerBody">'+content+'</div>';if(ops.pending())pendingNotice();}
 function pendingNotice(){const p=ops.pending();if(!p)return;const n=document.createElement('div');n.className='cc-hold';n.innerHTML='<b>One update is unconfirmed.</b><p>Check the saved result before making another change.</p><button id="ccReconcile">Check update result</button> <button id="ccStopAttempt" class="cc-secondary">Close unconfirmed attempt</button>';$('ccOwnerBody').prepend(n);$('ccReconcile').onclick=()=>run(async()=>{const r=await ops.check();if(r){await refresh();say(r.cancelled?'Attempt closed without a job change.':'Saved update found.');}else say('No saved result yet. Check again, or close this attempt before editing.',true);});$('ccStopAttempt').onclick=()=>run(async()=>{const r=await call('owner-dismiss',{operationId:p.operationId});ops.clearUncommitted();await refresh();say(r.cancelled?'Attempt closed. A late response cannot apply it.':'The update had already completed; saved records refreshed.');});}
 async function run(fn){if(busy||!active())return;busy=true;container.querySelectorAll('button').forEach(b=>b.disabled=true);try{await fn();}catch(e){say(e.message||'This action could not be confirmed.',true);if(ops.pending()&&!$('ccReconcile'))pendingNotice();}finally{busy=false;if(container.isConnected)container.querySelectorAll('button').forEach(b=>b.disabled=false);}}
 async function refresh(){
  let result;
  try { result=await call('owner-list'); }
  catch(error){
   if(!active())return;
   const title=initialView==='quote'?'Shop rates unavailable':'Shop inbox unavailable';
   shell('<section class="cc-shop-empty"><h3>'+title+'</h3><p>Check the connection to this shop and try again.</p><div class="cc33-actions"><button id="ccRetryInbox">Try again</button><button id="ccQuickQuote" type="button">Price a board locally</button></div></section>');
   $('ccRetryInbox').onclick=()=>run(refresh);
   $('ccQuickQuote').onclick=()=>quickQuote(true);
   say(error.message,true);
   return;
  }
  if(!active())return;
  data=result;
  if(job){job=await call('owner-job',{jobId:job.id});if(active())detail();}
  else if(initialView==='quote')quickQuote();
  else inbox();
 }
 function inbox(){
  job=null;amendment=null;
  const hasJobs=data.jobs.length>0;
  const settingsButton='<button id="ccSetup" class="cc-secondary">Shop iPad &amp; prices</button>';
  shell(`
   <div class="cc-inbox">
     <section class="cc33-work" aria-label="Shop overview"><div class="cc33-title"><div><small>Ike’s Wood Signs</small><h2>Shop floor</h2></div>
       <button type="button" id="ccQuickQuote">Price a board <span aria-hidden="true">→</span></button></div>
       <div class="cc33-lanes" aria-label="Filter requests">${lanes.map(([key,name,statuses])=>{
        const count=data.jobs.filter(j=>statuses?statuses.includes(j.status):!O.closed.includes(j.status)).length;
        return '<button type="button" data-shop-lane="'+key+'" aria-pressed="'+(filter===key)+'"><b>'+count+'</b><span>'+name+'</span></button>';
       }).join('')}</div>${nextPickup(data.jobs)}</section>
     <div id="ccFeatured" hidden></div>
     <div class="cc-inbox-tools">
       <button id="ccRefresh" class="cc-secondary">Refresh requests</button>

       ${hasJobs?settingsButton:''}
     </div>
     <div class="cc-row" ${hasJobs?'':'hidden'}>
       <label>Find a request<input id="ccSearch" type="search" autocomplete="off" placeholder="Customer, wording or request number" value="${esc(query)}"></label>
       <label>Show<select id="ccFilter">${['open','review','production','pickup','all',...Object.keys(C.transitions)].map(s=>'<option value="'+s+'" '+(filter===s?'selected':'')+'>'+esc(lanes.find(l=>l[0]===s)?.[1]||label(s))+'</option>').join('')}</select></label>
     </div>
     <div id="ccJobs" class="cc-list"></div>
     <details class="cc-shop-options">
       <summary>Shop tools &amp; backup</summary>
       <p><a href="carvewright_capture.html" target="_blank" rel="noopener">Try camera measurement · Sightline ↗</a></p>
       <p class="cc-note">Unsubmitted drafts are on the iPad where they started.</p>
       <div class="cc-buttons"><button id="ccBackup" class="cc-secondary">Download complete shop backup</button><button id="ccRestoreTest" class="cc-secondary">Rehearse a backup</button><button id="ccCleanup" class="cc-secondary">Clean expired incomplete uploads</button><button id="ccRecovery" class="cc-secondary">Review this iPad’s protected drafts</button></div>
       <input multiple id="ccBackupFile" type="file" accept=".json,application/json" hidden>
     </details>
   </div>`);
  const lead=data.jobs.find(j=>j.status==='received') || data.jobs.find(j=>!O.closed.includes(j.status));
  let leadRequest;
  const readLead=()=>leadRequest ||= call('owner-job',{jobId:lead.id}).catch(error=>{leadRequest=null;throw error;});
  function openRequest(id){
   return run(async()=>{
    scroll=window.scrollY;
    const record=id===lead?.id?await readLead():await call('owner-job',{jobId:id});
    if(active()){job=record;detail();window.scrollTo(0,0);}
   });
  }
  if($('ccNextPickup'))$('ccNextPickup').onclick=()=>openRequest($('ccNextPickup').dataset.job);
  async function showLead(host){
   try{
    const record=await readLead();
    if(!active()||!host.isConnected)return;
    const snap=record.revisions.find(r=>r.revision===record.revision)?.snapshot;
    if(!snap?.request)throw Error('The saved design could not be opened.');
    const q=snap.request, proof=q.proof?.dataUrl;
    const photo=q.photos?.find(p=>p.id===q.board?.photoId) || q.photos?.[0];
    const src=proof||photo?.dataUrl;
    const title=wording(q.design)||record.title||'Artwork design';
    host.innerHTML=`<figure class="cc-lead-board">${src?'<img src="'+esc(src)+'" alt="'+(proof?'Saved sign design':'Original board photograph')+'">':'<p>Board photo unavailable</p>'}${g.IkeBoardProof.woodLine(snap)}</figure>
       <div class="cc-lead-info"><p class="cc-lead-status">${esc(label(record.status))} · ${esc(record.number)}</p>
       <h3>${esc(title)}</h3><p>${esc(q.customer?.name||'Customer')}</p>
       <dl class="cc-lead-pickup"><dt>Requested pickup</dt><dd>${esc(snap.requestedPickup||'To arrange')}</dd></dl>${inboxCue(record)}
       <button data-job="${esc(record.id)}">Review request <span aria-hidden="true">→</span></button></div>`;
    host.querySelector('[data-job]').onclick=()=>openRequest(record.id);
   }catch(error){
    if(!active()||!host.isConnected)return;
    host.querySelector('p').textContent='The sign preview could not be loaded.';
   }
  }
  function rows(){
   const lane=lanes.find(l=>l[0]===filter)?.[2];
   const jobs=lane?O.filter(data.jobs,query,'open').filter(j=>lane.includes(j.status)):O.filter(data.jobs,query,filter);
   container.querySelectorAll('[data-shop-lane]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.shopLane===filter)));
   const featured=lead && !query.trim() && filter==='open';
   const list=featured?jobs.filter(j=>j.id!==lead.id):jobs;
   const host=$('ccJobs'), spotlight=$('ccFeatured');
   spotlight.hidden=!featured;spotlight.replaceChildren();
   const row=j=>'<button class="cc-job-row" data-job="'+esc(j.id)+'"><span><strong>'+esc(j.title||'Artwork design')+'</strong><small>'+esc(j.summary?.name||'Customer')+' · '+esc(j.number)+'</small>'+inboxCue(j)+'</span><span>'+esc(label(j.status))+' →<small>'+esc(new Date(j.updatedAt).toLocaleString())+'</small></span></button>';
   if(jobs.length){
    spotlight.innerHTML=featured?'<article class="cc-lead" aria-label="Featured sign request"><div class="cc-lead-info"><p>Opening the saved sign…</p><h3>'+esc(lead.title||'Sign request')+'</h3><button data-job="'+esc(lead.id)+'">Review request →</button></div></article>':'';
    host.innerHTML=list.map(row).join('');
    host.querySelectorAll('[data-job]').forEach(b=>b.onclick=()=>openRequest(b.dataset.job));
    if(featured){
     spotlight.querySelector('[data-job]').onclick=()=>openRequest(lead.id);
     void showLead(spotlight.querySelector('.cc-lead'));
    }
   }else if(hasJobs){
    host.innerHTML='<p class="cc-shop-empty">No matching requests. Try another name or status.</p>';
   }else{
    const open=data.publication?.enabled;
    host.innerHTML='<section class="cc-shop-empty cc-welcome"><div><h3>'+(open?'No sign requests yet':'Set up this iPad to receive requests')+'</h3><p>'+
      (open?'Customer requests for this location appear here.':'Customers can send Ike their board photo, wording and pickup request.')+'</p><button id="ccSetup">'+
      (open?'Shop iPad &amp; prices':'Set up the shop iPad')+'</button></div><img src="ike_character.png" alt=""></section>';
    $('ccSetup').onclick=()=>run(setup);
   }
  }
  container.querySelectorAll('[data-shop-lane]').forEach(b=>b.onclick=()=>{
   filter=b.dataset.shopLane;$('ccFilter').value=filter;query='';$('ccSearch').value='';rows();
  });
  rows();$('ccSearch').oninput=e=>{query=e.target.value;rows();};$('ccFilter').onchange=e=>{filter=e.target.value;rows();};$('ccRefresh').onclick=()=>run(refresh);$('ccQuickQuote').onclick=()=>quickQuote(false);$('ccSetup').onclick=()=>run(setup);$('ccRecovery').onclick=()=>run(recovery);$('ccCleanup').onclick=()=>run(async()=>{const r=await call('owner-cleanup');say('Cleaned '+r.files+' unreferenced files from '+r.batches+' expired upload attempts. Saved job media was retained.');});
  $('ccBackup').onclick=()=>run(async()=>{const b=await call('owner-backup'),base='Ike-Countercraft-'+new Date().toISOString().slice(0,10)+'-'+b.checksum.slice(0,8);shell('<button id="ccBackupBack" class="cc-secondary">← Inbox</button><h2>Save your complete shop backup</h2><p>'+b.counts.jobs+' jobs and '+b.assets.length+' verified media files. Save the index and every numbered part together.</p><div class="cc-list"><button id="ccBackupIndex">Save index</button>'+b.history.map((p,n)=>'<button data-backup-history="'+n+'">Save history '+(n+1)+' of '+b.history.length+'</button>').join('')+b.parts.map((p,n)=>'<button data-backup-part="'+n+'">Save media '+(n+1)+' of '+b.parts.length+'</button>').join('')+'</div><p class="cc-note">Each part is downloaded separately so a growing shop does not require one oversized transfer. After saving all files, use Rehearse backup in the inbox and select the complete set.</p>');$('ccBackupBack').onclick=inbox;$('ccBackupIndex').onclick=()=>{download(base+'-index.json',JSON.stringify(b));$('ccBackupIndex').textContent='Index prepared — save it in Files';};container.querySelectorAll('[data-backup-history]').forEach(button=>button.onclick=()=>run(async()=>{const n=Number(button.dataset.backupHistory),p=await call('owner-backup-history',{checksum:b.checksum,part:n});download(base+'-history-'+String(n+1).padStart(3,'0')+'.json',JSON.stringify(p));button.textContent='History '+(n+1)+' prepared — save it in Files';}));container.querySelectorAll('[data-backup-part]').forEach(button=>button.onclick=()=>run(async()=>{const n=Number(button.dataset.backupPart),p=await g.CountercraftBackup.part(b,n,path=>call('owner-backup-asset',{path}));download(base+'-part-'+String(n+1).padStart(3,'0')+'.json',JSON.stringify(p));button.textContent='Part '+(n+1)+' prepared — save it in Files';}));});
  $('ccRestoreTest').onclick=()=>$('ccBackupFile').click();$('ccBackupFile').onchange=e=>run(async()=>{const files=e.target.files;if(!files.length)return;const r=await g.CountercraftBackup.rehearseFiles(files,scope);say('Isolated rehearsal passed: '+r.jobs+' jobs and '+r.assets+' verified media files. Saved shop records were not changed.');});
 }
 function openTicket(saved){
  const source=shopTicket(saved,scope.mode==='sea_trial'),order=job,dialog=document.createElement('dialog');
  dialog.className='cc34-ticket';
  dialog.setAttribute('aria-label','Shop ticket');
  dialog.innerHTML='<div class="cc34-top"><strong>Shop ticket</strong><button type="button" hidden>Print / PDF</button><button type="button" class="cc-secondary">Close</button></div><details hidden><summary>Private notes · excluded from print</summary><p></p></details><iframe title="Shop ticket preview"></iframe>';
  const [print,close]=dialog.querySelectorAll('button'),frame=dialog.querySelector('iframe');
  const notes=ticketText(saved.revisions.find(r=>r.revision===saved.revision)?.snapshot?.request?.details?.notes),reason=(saved.events||[]).slice().reverse().map(e=>ticketText(e.details?.reason)).find(Boolean);
  if(notes||reason){
   dialog.querySelector('details').hidden=false;
   dialog.querySelector('p').textContent=[notes&&'Customer · '+notes,reason&&'Latest handoff · '+reason].filter(Boolean).join('\n');
  }
  const valid=()=>dialog.isConnected&&dialog.open&&active()&&order===job;
  const cleanup=()=>{clearInterval(timer);dialog.remove();};
  const timer=setInterval(()=>{if(!valid())cleanup();},500);
  dialog.onclose=cleanup;
  close.onclick=()=>dialog.close();
  print.onclick=()=>{
   if(!valid()||ops.pending()){dialog.close();return;}
   try{frame.contentWindow.focus();frame.contentWindow.print();}
   catch{say('Print unavailable. Check print settings and try again.',true);dialog.close();}
  };
  frame.onload=()=>{
   const doc=frame.contentDocument;
   if(!doc?.querySelector('footer'))return;
   const img=doc.querySelector('figure img');
   if(img&&!img.naturalWidth){img.hidden=true;doc.querySelector('figure strong').hidden=false;}
   print.hidden=false;
  };
  frame.srcdoc=source;
  container.append(dialog);
  dialog.showModal();
 }
 function current(){return job.revisions.find(r=>r.revision===job.revision);}
 function detail(){const r=current(),s=r.snapshot,q=s.request;amendment=null;shell('<button id="ccInbox" class="cc-secondary">← Back to inbox</button><div class="cc-owner-heading"><div><h2>'+esc(job.number)+' · '+esc(q.customer.name)+'</h2><p>'+esc(label(job.status))+' · revision '+job.revision+' · customer approved revision '+job.customerApprovedRevision+'</p></div><div class="cc34-actions"><button id="ccTicket" type="button" aria-haspopup="dialog">Shop ticket</button><button id="ccRefreshJob" class="cc-secondary">Refresh saved job</button></div></div>'+(job.stockConflict?'<p class="cc-hold">Another open request names this same rack code. Check the physical plank before accepting either job.</p>':'')+'<div class="cc-grid cc-request-review">'+g.IkeBoardProof.card(s,proofTitle(job))+'<section class="cc-card"><h3>'+esc(wording(q.design)||job.title||'Artwork design')+'</h3><p class="cc-review-status">'+esc(label(job.status))+'</p>'+g.IkeBoardProof.requestDetails(s)+'<label>Move to<select id="ccNextStatus">'+(C.transitions[job.status]||[]).map(x=>'<option value="'+x+'">'+esc(label(x))+'</option>').join('')+'</select></label><label>Reason / handoff note<textarea id="ccReason" maxlength="2000" placeholder="What needs to happen next?"></textarea></label><label>Confirmed pickup timing<input id="ccConfirmed" maxlength="120" placeholder="Only enter a date Ike has confirmed"></label><fieldset class="cc-checks"><legend>Before production approval</legend>'+[['material','I checked this plank and its actual dimensions.'],['price','I confirmed the approved price.'],['geometry','I reviewed the artwork, fit and production feasibility.']].map(([k,l])=>'<label class="cc-check"><input type="checkbox" id="ccCheck-'+k+'">'+l+'</label>').join('')+'</fieldset><div class="cc-buttons">'+((C.transitions[job.status]||[]).length?'<button id="ccSaveStatus">Save next step</button>':'')+(!O.closed.includes(job.status)?'<button id="ccAmend" class="cc-secondary">Propose design / price change</button>':'')+(job.status==='awaiting-customer-approval'?'<button id="ccReviewHandoff">Customer review on this iPad</button>':'')+'</div><p class="cc-note">A changed design or price needs the customer’s approval before production.</p></section></div><details id="ccHandoff"><summary>Compare proofs &amp; inspect Carvewright outlines</summary><div id="ccHandoffBody"></div></details><div class="cc-buttons"><button id="ccJobSheet" class="cc-secondary">Download job sheet</button><button id="ccPackage" class="cc-secondary">Download design package</button><button id="ccContactEdit" class="cc-secondary">Correct contact details</button></div><details><summary>Revision & activity history</summary>'+job.revisions.map(x=>'<div class="cc-event">Revision '+x.revision+' · '+esc(money(x.snapshot.price.totalCents))+'<small>'+esc(new Date(x.createdAt).toLocaleString())+'</small><img style="max-width:240px" src="'+x.snapshot.request.proof.dataUrl+'" alt="Saved revision '+x.revision+' proof"></div>').join('')+job.events.slice().reverse().map(e=>'<div class="cc-event">'+esc(label(e.action))+'<small>'+esc(new Date(e.at).toLocaleString())+' · '+esc(e.details?.reason||'')+(e.details?.confirmedPickup?' · Pickup: '+esc(e.details.confirmedPickup):'')+'</small></div>').join('')+'</details>');
  const order=job;
  const existingTime=pickupTime(order);
  if(existingTime){
   const timing=document.createElement('small');
   timing.className='cc34-timing';
   timing.textContent='Last confirmation · '+existingTime;
   $('ccConfirmed').before(timing);
  }
  $('ccTicket').onclick=()=>run(async()=>{
   if(ops.pending())throw Error('Check the pending update first.');
   const saved=await call('owner-job',{jobId:order.id});
   if(!active()||job!==order)return;
   if(['id','version','revision','status','customerApprovedRevision'].some(k=>saved[k]!==order[k]))throw Error('Job changed. Refresh it before printing.');
   openTicket(saved);
  });

  const approved=Number.isInteger(job.revision)&&job.customerApprovedRevision===job.revision;
  const handoff=$('ccHandoff');
  if(handoff){
    const state=document.createElement('section');state.className='cc33-approval';
    const tag=document.createElement('b');
    tag.textContent=approved?'Proof approved · revision '+job.revision:'Customer approval required';
    state.append(tag);
    if(!approved)state.append(document.createTextNode(' Review the current proof with the customer before production.'));
    else state.append(document.createTextNode(' Confirm the physical board, price and artwork before cutting.'));
    handoff.before(state);
  }
  if(!approved){
   for(const option of $('ccNextStatus')?.options||[])if(['ready-for-production','in-production'].includes(option.value))option.disabled=true;
  }
  $('ccHandoff').ontoggle=()=>{
    const host=$('ccHandoffBody');
    if(!active()||job!==order||!host||!$('ccHandoff').open||host.childElementCount)return;
    const original=order.revisions.find(x=>x.revision===1);
    if(original)g.IkeHandoff.proofPair(host,original.snapshot,s,order.revision);
    g.IkeHandoff.outlines(host,{snapshot:s,number:order.number,revision:order.revision,
      approved:order.customerApprovedRevision===order.revision,
      guard:()=>active()&&job===order,
      verify:async()=>{
        const saved=await call('owner-job',{jobId:order.id});
        if(saved.version!==order.version||saved.revision!==order.revision)throw Error('This job changed. Refresh it before saving artwork.');
        await g.CountercraftExports.build(saved,F);
      }});
    const photoSize=g.IkeBoardProof.photoMeasurements(s);
    if(photoSize&&!O.closed.includes(order.status)){
      const prepare=document.createElement('button');prepare.type='button';prepare.className='cc-secondary';
      prepare.textContent='Use photo dimensions in shop setup';
      prepare.onclick=()=>run(async()=>{if(active()&&job===order)await setup(photoSize);});host.append(prepare);
    }
  };
  $('ccInbox').onclick=()=>{inbox();window.scrollTo(0,scroll);};$('ccRefreshJob').onclick=()=>run(refresh);
  if($('ccSaveStatus'))$('ccSaveStatus').onclick=()=>run(async()=>{const input={jobId:job.id,expectedVersion:job.version,status:$('ccNextStatus').value,reason:$('ccReason').value,confirmedPickup:$('ccConfirmed').value,checks:Object.fromEntries(['material','price','geometry'].map(k=>[k,$('ccCheck-'+k).checked]))};if(!approved&&['ready-for-production','in-production'].includes(input.status))throw Error('Review the current proof with the customer first.');C.transition(job,input);await ops.send('owner-command',input);await refresh();say('Saved next step verified.');});
  if($('ccAmend'))$('ccAmend').onclick=editAmendment;if($('ccReviewHandoff'))$('ccReviewHandoff').onclick=()=>run(async()=>{if(!confirm('Hand this iPad to the customer to review this exact revision? Owner access will end.'))return;const t=await call('review-token',{jobId:job.id});await handoff('?review=1#token='+t.token);});
  $('ccJobSheet').onclick=()=>download(job.number+'-r'+job.revision+'-job-sheet.html',jobSheet(job),'text/html');$('ccPackage').onclick=()=>run(async()=>{const b=await g.CountercraftExports.build(job,F);download(job.number+'-r'+job.revision+'.zip',b.bytes,'application/zip');say('Exact saved design package prepared. Machining release remains a separate check.');});$('ccContactEdit').onclick=contactEdit;
 }
 function contactEdit(){const s=current().snapshot;shell('<button id="ccCancel" class="cc-secondary">← Back to job</button><h2>Correct contact details</h2><p>Design, price and the customer’s approval stay unchanged. The correction is retained in the history.</p><label>Name<input id="ccContactName" value="'+esc(s.request.customer.name)+'"></label><label>Email<input id="ccContactEmail" type="email" value="'+esc(s.request.customer.email)+'"></label><label>Phone<input id="ccContactPhone" type="tel" value="'+esc(s.request.customer.phone)+'"></label><label>Preferred contact<select id="ccContactPreference"><option value="email">Email</option><option value="phone">Phone</option></select></label><label>Reason<input id="ccContactReason" maxlength="2000"></label><button id="ccContactSave">Save contact correction</button>');$('ccContactPreference').value=s.contactPreference;$('ccCancel').onclick=detail;$('ccContactSave').onclick=()=>run(async()=>{await ops.send('contact-correct',{jobId:job.id,expectedVersion:job.version,customer:{name:$('ccContactName').value,email:$('ccContactEmail').value,phone:$('ccContactPhone').value},contactPreference:$('ccContactPreference').value,reason:$('ccContactReason').value});await refresh();say('Contact correction saved; design approval retained.');});}
 function editAmendment(){amendment=C.clone(current().snapshot);shell('<button id="ccCancelAmend" class="cc-secondary">← Back to saved job</button><h2>Propose a change</h2><p class="cc-note">The existing customer-approved revision stays in the history. A proposal cannot enter production until the customer approves it.</p><div class="cc-grid"><section class="cc-card"><div id="ccAmendProof" class="cc-preview"><img src="'+amendment.request.proof.dataUrl+'" alt="Current design"></div><button id="ccEditLayout" class="cc-secondary">Edit design & board placement</button></section><section class="cc-card"><label>Measured shop board<select id="ccAmendStock"><option value="" disabled selected>Choose another measured board</option>'+((data.publication?.stocks||[]).filter(s=>s.available&&s.actualMm).map(s=>'<option value="'+esc(s.id)+'">'+esc(s.id+' · '+s.species)+'</option>').join(''))+'</select></label><p id="ccAmendBoard" class="cc-note">'+esc(C.boardSummary(amendment).dimensions)+' · '+(amendment.boardSpec?'measured shop board':'reference size; select a measured shop board before production')+'</p><label>Confirmed total (USD)<input id="ccAmendPrice" type="number" min="0.01" step="0.01" inputmode="decimal" value="'+(amendment.price.totalCents==null?'':(amendment.price.totalCents/100).toFixed(2))+'"></label><label>Finish<input id="ccAmendFinish" value="'+esc(amendment.request.details.finish)+'"></label><label>Quantity<input id="ccAmendQuantity" type="number" min="1" max="100" value="'+amendment.request.details.quantity+'"></label>'+(amendment.lettering?'<label class="cc-check"><input type="checkbox" id="ccLetteringResolved">This proof shows the agreed lettering for the Style '+esc(amendment.lettering.style)+' request.</label>':'')+'<label>What changed?<textarea id="ccAmendReason" maxlength="2000"></textarea></label><button id="ccPublishAmend">Save proposal for customer review</button></section></div>');$('ccCancelAmend').onclick=detail;$('ccAmendStock').onchange=()=>{try{if(!$('ccAmendStock').value)return;const f=g.CountercraftFlow.create();f.restore(amendment);f.selectStock(data.publication,$('ccAmendStock').value);const st=f.state();amendment.request=st.request;amendment.stockId=st.stockId;amendment.boardSpec=st.boardSpec;amendment.price=C.price(data.publication,st.stockId,st.request.details.quantity);$('ccAmendPrice').value=amendment.price.totalCents==null?'':(amendment.price.totalCents/100).toFixed(2);$('ccAmendBoard').textContent=C.boardSummary(amendment).dimensions+' · measured shop board';$('ccAmendProof').textContent='Position the design on this board to prepare its new proof.';say('Board updated. Open Edit design & board placement to confirm the fit.');}catch(e){say(e.message,true);}};$('ccEditLayout').onclick=()=>{const shop=g.IkeBoardProof.stationStyle(data,false);
 const styles=[...g.BlackFlagDesignAssets.fontOrder];
 if(shop)styles.push(shop);
 g.CarvewrightStudio.openEmbedded({availableFonts:styles,draft:S.clone(amendment.request.design),measuredStock:amendment.boardSpec,boardPhoto:{photo:amendment.request.photos.find(p=>p.id===amendment.request.board?.photoId)||amendment.request.photos[0],board:amendment.request.board,boardArea:amendment.plankEvidence?.[0]?.boardArea},parent:$('ccOwnerBody'),guard:active,onUse:async(design,board,area)=>{C.checkBoard({...amendment,request:{design}});const updated={...amendment.request,design,board,approval:null,proof:null};
 const photo=updated.photos.find(p=>p.id===board.photoId);
 g.BoardcraftPhoto.checkHandoff(design,photo,board,area,F);
 const reviewed=await S.review(updated,F);if(!active())throw Error('Reopen the shop request.');
 amendment.request=reviewed;amendment.plankEvidence ||= [];
 const evidence=amendment.plankEvidence[0] ||= {photoId:photo.id};evidence.boardArea=S.clone(area);delete evidence.needsPlacement;
 $('ccAmendProof').innerHTML='<img src="'+reviewed.proof.dataUrl+'" alt="Updated proposed proof">';}});};$('ccPublishAmend').onclick=()=>run(async()=>{const amount=Number($('ccAmendPrice').value),reason=$('ccAmendReason').value.trim();if(!Number.isFinite(amount)||amount<=0||Math.abs(amount*100-Math.round(amount*100))>.00001)throw Error('Enter a price with no more than two decimal places.');if(!reason)throw Error('Explain the proposed change.');
 const request=amendment.request,photo=request.photos.find(p=>p.id===request.board?.photoId);
 g.BoardcraftPhoto.checkHandoff(request.design,photo,request.board,amendment.plankEvidence?.[0]?.boardArea,F);if(amendment.lettering)amendment.lettering.resolved=$('ccLetteringResolved').checked;amendment.price.totalCents=Math.round(amount*100);amendment.request.details.finish=$('ccAmendFinish').value;amendment.request.details.quantity=Number($('ccAmendQuantity').value);amendment.price.quantity=amendment.request.details.quantity;amendment.request=await S.review(amendment.request,F);await ops.send('amend',{jobId:job.id,expectedVersion:job.version,snapshot:amendment,reason});await refresh();say('Proposal saved. Review it with the customer before production.');});}
 function shopRates(){
   return C.clone(data.publication?.rates||initialRates.filter(r=>r.enabled&&r.rate>0)
     .map(r=>({species:r.name,centsPerFoot:Math.round(r.rate*100)})));
 }
 function quoteCard(local=false){
   return `<section class="cc-board-quote" aria-label="Board price calculator">
     <div class="cc-quote-fields">
       <label ${local?'hidden':''}>Wood species<select id="ccQuoteSpecies"></select></label>
       ${local?'<label>Wood rate ($/ft)<input id="ccLocalRate" type="text" maxlength="8" inputmode="decimal" autocomplete="off" placeholder="Enter a rate"></label>':''}
       <label>Board length <span>(inches)</span><input id="ccQuoteInches" type="text" maxlength="16" autocomplete="off" placeholder="e.g. 30 or 23 9/16"></label>
     </div>
     <label class="cc33-stock"><input type="checkbox" id="ccBillStock"><span>Bill the next whole inch<small>Pricing only. The measured length stays the same.</small></span></label>
     <section class="cc-wood-total" aria-label="Wood price">
       <span class="cc-total-label">Wood price</span>
       <output id="ccQuoteResult" for="ccQuoteSpecies ccQuoteInches" aria-live="polite" aria-atomic="true"></output>
     </section>
   </section>`;
 }
 function bindQuote(rates,chooseWood){
   const species=$('ccQuoteSpecies'),length=$('ccQuoteInches'),result=$('ccQuoteResult');
   function show(amount,detail){
     const total=document.createElement('strong'),basis=document.createElement('span');
     total.textContent=amount;basis.textContent=detail;result.replaceChildren(total,basis);
     result.classList.toggle('is-priced',Boolean(amount));
   }
   const local=$('ccLocalRate'),roundUp=$('ccBillStock');
   function update(){
     if(!local&&!rates.length)return show('','Add a rate under Shop inbox → Shop iPad & prices.');
     if(local&&(!/^\d{1,5}(?:\.\d{1,2})?$/.test(local.value.trim())||!(Number(local.value)>0)||Number(local.value)>10000))return show('','Enter a wood rate from $0.01 to $10,000 per foot.');
     const rate=local?{species:'Manual rate',centsPerFoot:Math.round(Number(local.value)*100)}:species.value===''?null:rates[Number(species.value)];
     if(!rate)return show('','Choose a wood species to start.');
     if(!rate.species.trim()||!(rate.centsPerFoot>0))return show('','This wood needs a rate.');
     const rateText=money(rate.centsPerFoot)+'/ft';
     if(!length.value.trim())return show('',rate.species+' · '+rateText+' · Enter a length.');
     let inches;
     try{inches=g.CarvewrightCapture.tapeMillimetres(length.value.trim(),240)/25.4;}
     catch(error){return show('',error.message);}
     const measured=Number(inches.toFixed(7));
     const billed=roundUp.checked?Math.ceil(measured):measured;
     const cents=C.stockUnitCents(billed,rate.centsPerFoot);
     if(cents===null)return show('','Enter a valid board length.');
     show(money(cents),rate.species+' · '+length.value.trim().replace(/[″”"]$/,'')+' in measured · '+billed+' in billed at '+rateText);
     if(billed!==measured){const hint=document.createElement('small');hint.textContent='At measured length '+money(C.stockUnitCents(measured,rate.centsPerFoot));result.append(hint);}
   }
   function options(){
     const previous=species.value;
     species.replaceChildren(...rates.map((rate,i)=>new Option(rate.species||'Unnamed wood',String(i))));
     if(chooseWood)species.prepend(new Option('Choose wood…',''));
     if(Array.from(species.options).some(o=>o.value===previous))species.value=previous;
     update();
   }
   if(local)local.oninput=update;
   roundUp.onchange=update;species.onchange=update;length.oninput=update;options();
   return options;
 }
 function quickQuote(offline=false){
   if(!active())return;
   const rates=offline?[]:shopRates(),local=!rates.length;
   const back=offline?'<button id="ccQuoteBack" type="button" class="cc-secondary">Retry connection</button>':
    initialView==='quote'?'':'<button id="ccQuoteBack" type="button" class="cc-secondary">← Inbox</button>';
   shell('<section class="cc33-calculator">'+back+
    '<div class="cc33-title"><div><small>Ike’s Wood Signs</small><h2>Price a board</h2></div></div>'+
    (local?'<p class="cc33-context">Shop rates unavailable. Enter a one-time rate below. This calculation stays on this screen.</p>':'')+
    quoteCard(local)+'<p class="cc33-note">Wood only. This check leaves saved prices, orders and cutting dimensions unchanged.</p></section>');
   if($('ccQuoteBack'))$('ccQuoteBack').onclick=offline?()=>run(refresh):inbox;
   bindQuote(rates,true);
 }
 async function setup(photoSize=null){
 const p=data.publication,trial=scope.mode==='sea_trial';
 let stocks=C.clone(p?.stocks||[]),measures=stocks.map(s=>({values:s.actualMm?s.actualMm.map(v=>String(Number((v/25.4).toFixed(6)))):['','',''],confirmed:!!s.actualMm,edited:false})),rates=shopRates();
 shell(`<div class="cc-station">
   <div class="cc-station-heading"><button id="ccBackSetup" class="cc-secondary">← Inbox</button><h2>Shop iPad</h2></div>
   <section class="cc-station-action" aria-label="Customer requests">
     <div id="ccStationStep" aria-live="polite">Checking this iPad…</div>
     <div id="ccSaveIssue" class="cc-save-issue" role="status" hidden><strong>Shop settings could not be confirmed</strong><p>Check what the shop saved before trying again.</p></div>
   </section>
   <details class="cc-rate-details cc-shop-options"><summary>Wood prices &amp; planks</summary>
     <p class="cc-note">Set the price per foot for each wood. Changes apply when you save.</p>
     <div id="ccRates"></div><button id="ccAddRate" class="cc-secondary">Add species rate</button>
     <h3>Check a price</h3>${quoteCard()}
     <h3>Rack codes</h3><div id="ccStocks"></div><button id="ccAddStock" class="cc-secondary">Add plank</button>
     ${p?.enabled?'<label class="cc-check"><input id="ccEnabled" type="checkbox" checked>Accept customer requests at this location</label>':''}
     <button id="ccPublish">Save shop settings</button>
   </details>
   ${p?'<details class="cc-shop-options"><summary>Devices &amp; recovery keys</summary><div id="ccDevices"></div><button id="ccListDevices" class="cc-secondary">Refresh devices</button><button id="ccRotateKey" class="cc-secondary">Rotate recovery key</button></details>':''}
 </div>`);
 const quoteOptions=bindQuote(rates,false);
 function drawRates(){ quoteOptions();$('ccRates').innerHTML=rates.map((r,i)=>'<div class="cc-row"><label>Species<input data-rate="'+i+'" data-field="species" value="'+esc(r.species)+'"></label><label>USD / foot<input data-rate="'+i+'" data-field="centsPerFoot" type="number" min="0.01" step="0.01" value="'+(r.centsPerFoot/100).toFixed(2)+'"></label></div>').join('');container.querySelectorAll('[data-rate]').forEach(n=>n.oninput=()=>{rates[Number(n.dataset.rate)][n.dataset.field]=n.dataset.field==='centsPerFoot'?Math.round(Number(n.value)*100):n.value;quoteOptions();});}
 function drawStocks(){ $('ccStocks').innerHTML=stocks.map((s,i)=>'<fieldset><legend>Plank '+(i+1)+'</legend><div class="cc-row"><label>Unique rack code<input data-stock="'+i+'" data-field="id" value="'+esc(s.id)+'"></label><label>Species<input data-stock="'+i+'" data-field="species" value="'+esc(s.species)+'"></label><label>Pricing length (in)<input data-stock="'+i+'" data-field="nominalInches" type="number" min="0.01" max="240" step="any" inputmode="decimal" value="'+(s.nominalInches??'')+'"></label><label class="cc-check"><input data-stock="'+i+'" data-field="available" type="checkbox" '+(s.available?'checked':'')+'>Available</label></div><p class="cc-note">Measure the actual board for its design. Pricing length stays separate. Leave all three measurements blank until measured.</p><div class="cc-row">'+['Length','Width','Thickness'].map((name,n)=>'<label>'+name+' (in)<input data-measure="'+i+'" data-axis="'+n+'" type="number" min="0.001" step="any" inputmode="decimal" value="'+esc(measures[i].values[n])+'"></label>').join('')+'</div><label class="cc-check"><input type="checkbox" data-confirm-board="'+i+'" '+(measures[i].confirmed?'checked':'')+'>I measured this board and confirmed its species.</label></fieldset>').join('');
 function revision(i){stocks[i].revision=(p?.stocks[i]?.revision||0)+1;}
 function unconfirm(i){measures[i].confirmed=false;container.querySelector('[data-confirm-board="'+i+'"]').checked=false;}
 container.querySelectorAll('[data-stock]').forEach(n=>n.oninput=()=>{const i=Number(n.dataset.stock),s=stocks[i];s[n.dataset.field]=n.dataset.field==='available'?n.checked:n.dataset.field==='nominalInches'?Number(n.value):n.value;revision(i);if(['id','species'].includes(n.dataset.field))unconfirm(i);});
 container.querySelectorAll('[data-measure]').forEach(n=>n.oninput=()=>{const i=Number(n.dataset.measure);measures[i].values[Number(n.dataset.axis)]=n.value;measures[i].edited=true;revision(i);unconfirm(i);});
 container.querySelectorAll('[data-confirm-board]').forEach(n=>n.onchange=()=>{measures[Number(n.dataset.confirmBoard)].confirmed=n.checked;});
 }

 if(photoSize){
   stocks.push({id:'',revision:1,species:'',nominalInches:null,available:true,actualMm:null});
   measures.push({values:g.IkeBoardProof.inchesForReview(photoSize.mm),confirmed:false,edited:true});
 }
 drawRates();drawStocks();
 if(photoSize){
   $('ccStocks').closest('details').open=true;
   const draft=$('ccStocks').lastElementChild;
   const note=document.createElement('p');note.className='cc-note';note.textContent=photoSize.note+' Check the dimensions, enter this plank’s rack code, species and pricing length, then confirm to publish.';
   draft.querySelector('legend').after(note);
   draft.querySelector('input').focus();
   $('ccBackSetup').textContent='← Back to request';
 }
 $('ccAddRate').onclick=()=>{rates.push({species:'',centsPerFoot:100});drawRates();};$('ccAddStock').onclick=()=>{stocks.push({id:'',revision:1,species:'',nominalInches:24,available:true,actualMm:null});measures.push({values:['','',''],confirmed:false,edited:true});drawStocks();};$('ccBackSetup').onclick=photoSize?detail:inbox;
 async function saveSettings(enabled){
   for(const [i,stock] of stocks.entries()){
     const m=measures[i],mm=m.edited?C.measurementsFromInches(m.values):stock.actualMm;
     if(mm&&(!m.confirmed||!stock.species.trim()))throw Error('Confirm the measurements and species for plank '+(i+1)+'.');
     stock.actualMm=mm;
   }
   C.publication({scope,revision:(p?.revision||0)+1,enabled,stocks,rates});
   try{
     data.publication=await call('publish',{expectedVersion:p?.revision||0,enabled,stocks,rates});
   }catch(error){
     if(active()&&!$('ccCheckSaved')){
       const check=document.createElement('button');
       check.id='ccCheckSaved';check.className='cc-secondary';check.textContent='Check saved settings';
       const panel=$('ccSaveIssue');
       panel.hidden=false;panel.append(check);panel.scrollIntoView({block:'nearest'});
       check.onclick=()=>run(async()=>{
         const current=await call('owner-list');
         if(!active())return;
         if((current.publication?.revision||0)===(p?.revision||0)){
           say('Your changes are still here. Try saving again.');
           check.remove();$('ccSaveIssue').hidden=true;
         }else{
           data=current;
           const saved=current.publication;
           const matches=saved && saved.enabled===enabled &&
             C.canonical(saved.rates)===C.canonical(rates) && C.canonical(saved.stocks)===C.canonical(stocks);
           await setup();
           if(active()&&!$('ccCheckDevice'))say(matches?'Shop settings saved.':'The shop has newer settings. Review the saved rates and planks.');
         }
       });
     }
     throw error;
   }
 }
 $('ccPublish').onclick=()=>run(async()=>{
   await saveSettings(Boolean($('ccEnabled')?.checked));
   if(!active())return;
   await setup();
   if(!active())return;
   container.querySelector('.cc-rate-details').open=true;
   if(!$('ccCheckDevice'))say('Shop settings saved.');
 });
 async function stationStep(){
   const host=$('ccStationStep');
   if(!p?.enabled){
     host.innerHTML=`<h3>Take sign requests here</h3>
       <p>Customers can design a sign on this iPad and send the photo, wording and wood price to Ike’s inbox.</p>
       <button id="ccEnableRequests">Enable ${trial?'trial':'customer'} requests</button>
       <small>${rates.length?'Uses the rates under Wood prices &amp; planks.':'Add wood rates below for automatic pricing.'}</small>`;
     $('ccEnableRequests').onclick=()=>run(async()=>{
       await saveSettings(true);
       if(active())await setup();
     });
     return;
   }
   let local,registered;
   try{
     local=await store.device();
     if(local?.id&&local.privateKey)registered=(await call('devices')).find(d=>d.id===local.id&&!d.revokedAt);
   }catch(error){
     if(!active()||!host.isConnected)return;
     host.innerHTML='<h3>Check this iPad’s connection</h3><button id="ccCheckDevice">Check again</button>';
     $('ccCheckDevice').onclick=()=>run(stationStep);
     say(error.message||'The shop could not confirm this iPad.',true);
     return;
   }
   if(!active()||!host.isConnected)return;
   if(!registered){
     host.innerHTML=`<h3>Connect this iPad</h3><p>Customer requests are on. Connect this browser to send signs to this shop’s inbox.</p>
       <label>Device name<input id="ccDeviceName" maxlength="120" value="Ike’s counter iPad"></label>
       <button id="ccEnroll">Connect this iPad</button>`;
     $('ccEnroll').onclick=()=>run(async()=>{
       const name=$('ccDeviceName').value.trim();
       if(!name)throw Error('Enter a name for this iPad.');
       const key=await g.CountercraftStore.makeDevice(),device=await call('enroll',{key:key.publicJwk,label:name});
       try{
         await store.saveDevice({...key,id:device.id});
       }catch(error){
         try{await call('revoke-device',{deviceId:device.id});}
         catch(revokeError){throw Error('The shop registered this browser, but the iPad could not save its connection. Review the entry under Devices & recovery keys before reconnecting.');}
         throw Error('This browser could not save its connection. Check Safari storage and try again.');
       }
       if(active())await stationStep();
     });
     return;
   }
   say('');
   host.innerHTML=`<h3>Ready for a customer</h3>
     <p>${esc(registered.label)} is connected. Opening customer mode signs you out and starts a fresh sign request.</p>
     <button id="ccStartShop">Open customer mode</button><small>Close other fleet tabs before handing over the iPad.</small>`;
   $('ccStartShop').onclick=()=>run(async()=>{
     if(confirm('Sign out and open '+(trial?'a synthetic trial':'customer mode')+' at '+scope.deploymentId+'?'))await handoff('?shop=1');
   });
 }
 await stationStep();
 if(!active()||!$('ccListDevices'))return;
 $('ccListDevices').onclick=()=>run(async()=>{const ds=await call('devices');$('ccDevices').innerHTML=ds.map(d=>'<p>'+esc(d.label)+' · '+(d.revokedAt?'Revoked':'Enrolled')+' '+(!d.revokedAt?'<button class="cc-secondary" data-revoke="'+d.id+'">Revoke</button>':'')+'</p>').join('');container.querySelectorAll('[data-revoke]').forEach(b=>b.onclick=()=>run(async()=>{await call('revoke-device',{deviceId:b.dataset.revoke});b.replaceWith(document.createTextNode('Revoked'));await stationStep();say('Device revoked.');}));});$('ccRotateKey').onclick=()=>run(async()=>{if(confirm('Rotate the recovery key? Existing protected drafts will retain their old key versions.')){await call('rotate-key');say('New recovery key saved. Older protected drafts remain recoverable.');}});
 }
 async function handoff(suffix){const next=new URL('countercraft.html'+suffix,location.href);next.searchParams.set('location',scope.deploymentId);next.searchParams.set('mode',scope.mode);await call('handoff');g.CountercraftConfig.selectLocation(scope);await g.CountercraftPrivacy.sealBrowser();location.replace(next.href);}
 async function recovery(){const rows=await store.list();shell('<button id="ccBackRecovery" class="cc-secondary">← Inbox</button><h2>Protected drafts on this iPad</h2><p class="cc-note">Open one with your verified owner session. Nothing is submitted or retried automatically.</p><div class="cc-list">'+rows.map((e,i)=>'<button class="cc-job-row" data-recover="'+i+'">Protected draft · '+esc(new Date(e.updatedAt).toLocaleString())+'<small>'+Math.ceil(e.bytes/1024)+' KiB →</small></button>').join('')+(rows.length?'':'<p>No protected drafts on this browser.</p>')+'</div><div id="ccRecovered"></div>');$('ccBackRecovery').onclick=inbox;container.querySelectorAll('[data-recover]').forEach(b=>b.onclick=()=>run(async()=>{const envelope=rows[Number(b.dataset.recover)],opened=await call('recover',{envelope}),pending=opened.pending,s=pending?.snapshot||opened.snapshot,receipt=pending?.operationId?await call('owner-reconcile',{operationId:pending.operationId}):null;$('ccRecovered').innerHTML='<section class="cc-card"><h3>'+esc(receipt?.receipt?'Confirmed request '+receipt.receipt.number:pending?'Submission result unconfirmed':'Unsubmitted draft')+'</h3><p>'+esc(s?.request?.customer?.name||'No customer name yet')+'</p><p>'+esc(s?.request?.design?.text?.value||'No wording yet')+'</p><p class="cc-note">'+(receipt?.receipt?'Open the saved job in your inbox. This local recovery copy can be removed.':'Keep this recovery copy until the work has been reviewed with the customer. Download it to your private files to retain the exact draft; no job receipt is implied.')+'</p>'+(!receipt?.receipt?'<button id="ccResumeCustomer">Resume with customer on this iPad</button> ':'')+'<button id="ccRecoveryDownload" class="cc-secondary">Download protected recovery file</button> <button id="ccRecoveryDelete" class="cc-secondary">Remove this recovery copy</button></section>';if($('ccResumeCustomer'))$('ccResumeCustomer').onclick=()=>run(async()=>{if(!confirm('Resume this draft with the customer? The interrupted attempt will be closed, and owner access will end.'))return;const t=await call('recover-resume',{envelope});await handoff('?shop=1&resume=1#token='+t.token);});$('ccRecoveryDownload').onclick=()=>download('Ike-protected-draft-'+envelope.draftId+'.json',JSON.stringify(envelope));$('ccRecoveryDelete').onclick=()=>run(async()=>{if(confirm('Permanently remove this iPad’s protected draft? Saved cloud jobs are unaffected.')){await store.remove(envelope.draftId);await recovery();}});}));}
 shell('<h2>'+(initialView==='quote'?'Loading shop rates…':'Opening your shop inbox…')+'</h2>');void run(refresh);
 return {refresh,close:()=>{container.replaceChildren();job=null;amendment=null;store.forget();}};
}
/* Read only. The paper copy omits customer records, prices, freeform notes and history. */
const ticketText=v=>typeof v==='string'?v.trim():'';
function pickupTime(j){
 for(const record of [j,j.summary,...(j.events||[]).slice().reverse().map(e=>e.details)]){
  if(typeof record?.confirmedPickup==='string')return ticketText(record.confirmedPickup);
 }
 return '';
}
function nextPickup(jobs){
 // Pickup timing is often free text. Never infer a date from "Friday" or from a request.
 const upcoming=[],now=Date.now();
 for(const job of jobs){
  if(O.closed.includes(job.status))continue;
  const time=pickupTime(job);
  if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(Z|[+-]\d\d:\d\d)$/.test(time))continue;
  const at=Date.parse(time);
  if(at>=now)upcoming.push({job,at});
 }
 const first=upcoming.sort((a,b)=>a.at-b.at)[0];
 if(!first)return '';
 const date=new Date(first.at).toLocaleString('en-US',{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
 return '<button class="cc34-next" type="button" id="ccNextPickup" data-job="'+esc(first.job.id)+'"><span>Next dated pickup</span><b>'+esc(first.job.number)+' · '+esc(date)+' →</b></button>';
}
function inboxCue(j){
 if(O.closed.includes(j.status))return '';
 const cue=[];
 if(j.stockConflict)cue.push('Check rack code');
 if(j.status==='awaiting-customer-approval'||(Number.isSafeInteger(j.revision)&&j.customerApprovedRevision!==undefined&&j.customerApprovedRevision!==j.revision))cue.push('Proof pending');
 else if(Number.isSafeInteger(j.revision)&&j.revision>0&&j.customerApprovedRevision===j.revision)cue.push('Proof approved');
 const timing=pickupTime(j);
 if(timing)cue.push('Confirmed pickup · '+timing);
 else if(j.status==='ready-for-pickup')cue.push('Check pickup time');
 return cue.length?'<small class="cc34-cue">'+esc(cue.join(' · '))+'</small>':'';
}
function ticketInches(mm){
 const inches=mm/25.4;
 let n=Math.round(inches*64),d=64;
 if(Math.abs(n/64-inches)>1e-8)return String(Number(inches.toFixed(6)));
 while(d>1&&n%2===0){n/=2;d/=2;}
 return d===1?String(n):(n>=d?Math.floor(n/d)+' ':'')+n%d+'/'+d;
}
function printPickup(value,missing){
 const text=ticketText(value);
 if(!text)return missing;
 // Keep freeform instructions private. Only ordinary dates and time words go on paper.
 if(/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)?)?$/.test(text))return text;
 const timing=/^(?:mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs(?:day)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|after|before|at|around|from|by|noon|midnight|am|pm|a|p|m|morning|evening|afternoon|today|tomorrow|next|between|and|to|st|nd|rd|th|[ecmp][ds]?t)$/i;
 if(/[^\da-z.,:\/\s-]/i.test(text)||/(?:\d[ .-]*){7}/.test(text)||(text.match(/[a-z]+/ig)||[]).some(word=>!timing.test(word)))return 'See timing in owner view';
 return text;
}
function shopTicket(j,trial){
 const s=j.revisions.find(r=>r.revision===j.revision)?.snapshot;
 if(!s?.request||!Number.isSafeInteger(j.revision)||j.revision<1)throw Error('Refresh the job to review its current proof.');
 const q=s.request,details=q.details||{},approved=j.customerApprovedRevision===j.revision&&j.status!=='awaiting-customer-approval';
 const warnings=[],proof=q.proof?.dataUrl;
 let board=null;
 try{board=C.checkBoard(s);}catch{warnings.push('Board dimensions conflict with this layout.');}
 if(O.closed.includes(j.status))warnings.push('This job is closed.');
 if(!approved)warnings.push('Get customer approval for the current proof.');
 if(j.stockConflict)warnings.push('Rack code shared with another job. Check the physical plank.');
 if(!board)warnings.push('Measure and confirm the actual shop board.');
 if(!Number.isSafeInteger(s.price?.totalCents)||s.price.totalCents<=0)warnings.push('Confirm pricing in the shop.');
 if(s.price?.stockId&&s.price.stockId!==s.stockId||s.price?.species&&board&&s.price.species!==board.species)warnings.push('Pricing and board records differ. Verify the plank.');
 if(s.price?.quantity&&s.price.quantity!==details.quantity)warnings.push('Priced and requested counts differ.');
 if(s.lettering&&!s.lettering.resolved)warnings.push('Confirm the requested letter style.');
 if(!Number.isInteger(details.quantity)||details.quantity<1)warnings.push('Confirm the sign count.');
 if(!ticketText(details.finish))warnings.push('Confirm the finish.');
 const proofURL=typeof proof==='string'&&proof.length<3*1024*1024&&/^data:image\/(?:png|jpeg|webp);base64,[a-zA-Z0-9+/]+=*$/.test(proof)?proof:'';
 if(!proofURL)warnings.push('Saved proof unavailable. Review the artwork in the shop.');
 const bill=s.price?.nominalInches;
 if(!Number.isFinite(bill)||bill<=0)warnings.push('Confirm the pricing length.');
 if(['price','material','geometry'].some(k=>j.checks?.[k]!==true))warnings.push('Complete shop checks before work.');
 const cells=(k,v)=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd></div>';
 const dims=board?board.actualMm.map(ticketInches).join(' × ')+' in':'To measure';
 const measured=board?'<small>'+board.actualMm.map(n=>esc(n)).join(' × ')+' mm</small>':'';
 const notes=ticketText(details.notes)||j.events?.some(e=>ticketText(e.details?.reason));
 const checked=[['material','Material'],['price','Price'],['geometry','Artwork & fit']].map(([k,name])=>cells(name,j.checks?.[k]===true?'Checked':'No saved check')).join('');
 return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
 <title>Shop ticket · ${esc(j.number)}</title>
 <style>
 *{box-sizing:border-box}body{margin:0;padding:24px 30px;color:#2e2922;background:white;font:14px/1.4 system-ui,sans-serif;overflow-wrap:anywhere}
 header,footer,.bar{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px}
 header{padding-bottom:10px;border-bottom:2px solid #264f43;color:#264f43;font-weight:700}
 h1{margin:15px 0 2px;font:700 29px/1.2 Georgia,serif;color:#2b4139}p{margin:3px 0 12px}
 .bar{padding:9px 12px;background:#f2f7f4;border:1px solid #91b1a2;border-radius:9px;color:#1c5541}
 .alert{color:#7b360a;border:1px solid #d3ab74;background:#fff6e9;padding:9px 12px;border-radius:9px;margin:8px 0}
 .alert ul{margin:3px 0 0;padding-left:18px}
 figure{margin:13px 0;border:1px solid #ceccc1;border-radius:12px;background:#faf9f5;padding:9px;text-align:center}
 img{display:block;object-fit:contain;width:100%;height:155px}figcaption{white-space:pre-wrap;font-size:16px;font-weight:650;line-height:1.3;margin-top:6px}
 dl{display:grid;grid-template-columns:1fr 1fr;gap:10px 18px;border-top:1px solid #ccc7bd;margin:11px 0;padding-top:11px}
 dt,small,footer{color:#615f55;font-size:12px}dd{margin:1px 0;font-weight:650}
 .checks{grid-template-columns:repeat(3,1fr)}footer{border-top:2px solid #264f43;padding-top:10px}
 figure,dl,.bar,footer,.alert{break-inside:avoid} [hidden]{display:none}
 @media screen and (max-width:540px){body{padding:16px}h1{font-size:23px}.checks,dl{grid-template-columns:1fr}img{height:122px}}
 @page{margin:13mm} @media print{body{padding:0;font-size:10pt}h1{font-size:20pt}img{height:39mm}dl{margin:9px 0;padding-top:9px}figure{margin:10px 0}}
 </style><body><header><b>Ike’s Wood Signs</b><span>${trial?'Trial · ':''}Shop ticket · revision ${j.revision}</span></header>
 <h1>${esc(j.number)}</h1><p>${esc(label(j.status))} · ${esc(new Date().toLocaleString('en-US'))}</p>
 <div class="${approved?'bar':'bar alert'}"><b>${approved?'Customer approved this proof':'Approval pending'}</b><span>For reference only</span></div>
 ${warnings.length?'<aside class="alert"><b>Hold for review</b><ul>'+warnings.map(m=>'<li>'+esc(m)+'</li>').join('')+'</ul></aside>':''}
 <figure>${proofURL?'<img src="'+esc(proofURL)+'" alt="Saved proof">':''}<strong class="alert" hidden>Proof failed to load. Hold for review.</strong>
 <figcaption>${esc(wording(q.design)||'Artwork only')}</figcaption></figure>
 <dl>${cells('Rack code',s.stockId||'To select')}${cells('Wood',board?.species||s.price?.species||'To confirm')}
 <div><dt>Shop measurements · L × W × T</dt><dd>${esc(dims)}</dd>${measured}</div>
 ${cells('Pricing length only',Number.isFinite(bill)&&bill>0?bill+' in':'To confirm')}
 ${cells('Finish',details.finish||'To confirm')}${cells('Sign count',Number.isInteger(details.quantity)&&details.quantity>0?details.quantity:'To confirm')}
 ${cells('Requested pickup',printPickup(s.requestedPickup,'No request'))}${cells('Confirmed pickup',printPickup(pickupTime(j),'No confirmation'))}
 </dl>
 <b>Saved shop checks</b><dl class="checks">${checked}</dl>
 ${notes?'<p>Review the private job notes in the owner view.</p>':''}
 <footer><b>${esc(j.number)} · revision ${j.revision}</b>Verify the current order and physical board before work. This copy never authorizes cutting.</footer></body></html>`;
}
function boardDetails(s){const b=C.boardSummary(s);if(!b.measured)return '<dt>Board size</dt><dd>'+esc(C.photoSizeNote(s)||'Ike will confirm the actual dimensions.')+'</dd>';return '<dt>'+ (b.measured?'Measured shop board':'Reference size')+'</dt><dd>'+esc(b.dimensions)+(b.measured?' · '+esc(b.species)+' · confirmed by the shop':' · measurements to be confirmed')+'</dd><dt>Edge margin</dt><dd>'+esc(b.marginInches)+' in</dd>'; }
function savedLettering(design){
 const layers=g.CarvewrightCore.layerList(design).filter(layer=>layer.type==='text'&&layer.text.value.trim());
 return layers.map(layer=>F?.fonts?.[layer.text.fontId]?.name||layer.text.fontId).filter((name,i,names)=>names.indexOf(name)===i).join(', ')||'Artwork only';
}
function proofTitle(job){
 return job.customerApprovedRevision===job.revision?'Customer-approved proof':'Proposed proof';
}
function wording(d){return g.CarvewrightCore.layerList(d).filter(l=>l.type==='text').map(l=>l.text.value).join('\n');}
function jobSheet(j){const r=j.revisions.find(x=>x.revision===j.revision),s=r.snapshot,q=s.request,source=g.IkeBoardProof.letteringNote(q.design);return '<!doctype html><html lang="en"><meta charset="utf-8"><title>'+esc(j.number)+'</title><style>body{font:16px/1.5 system-ui;max-width:900px;margin:36px auto;padding:24px;color:#173047}img{max-width:100%}dt{font-weight:bold}dd{white-space:pre-wrap;margin:0 0 15px}small{color:#576574}h1{border-bottom:3px solid #154785}</style><h1>Ike’s Wood Signs · '+esc(j.number)+'</h1><p>'+esc(label(j.status))+' · saved revision '+j.revision+' · customer approved revision '+j.customerApprovedRevision+'</p><h2>'+esc(proofTitle(j))+'</h2><img src="'+q.proof.dataUrl+'" alt="Exact saved proof"><dl><dt>Customer</dt><dd>'+esc(q.customer.name+'\n'+q.customer.email+'\n'+q.customer.phone)+'</dd><dt>Exact wording</dt><dd>'+esc(wording(q.design))+'</dd><dt>Lettering in proof</dt><dd>'+esc(savedLettering(q.design))+'</dd>'+(source?'<dt>Style B letter shapes</dt><dd>'+esc(source)+'</dd>':'')+'<dt>Plank / finish / quantity</dt><dd>'+esc((s.stockId||'Shop board to be selected')+' / '+q.details.finish+' / '+q.details.quantity)+'</dd>'+boardDetails(s)+'<dt>Price</dt><dd>'+esc(money(s.price.totalCents))+'</dd><dt>Requested pickup</dt><dd>'+esc(s.requestedPickup||'Not specified')+'</dd><dt>Notes</dt><dd>'+esc(q.details.notes)+'</dd></dl><h2>Activity</h2>'+j.events.map(e=>'<p>'+esc(label(e.action))+' — '+esc(e.at)+'<br><small>'+esc(e.details?.reason||'')+' '+esc(e.details?.confirmedPickup||'')+'</small></p>').join('')+'<p>Artwork reference only. Machine setup and physical production checks remain with Ike.</p></html>';}
g.CountercraftOwner=Object.freeze({mount,jobSheet});})(globalThis);
