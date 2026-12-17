(function(g){'use strict';
const C=g.CountercraftCore,S=g.IkeShopCore,D=g.CarvewrightCore,F=g.IkeCarveFonts,B=g.BoardcraftPhoto,$=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=p=>p.totalCents===null?'Ike will confirm the price':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(p.totalCents/100);
if(!g.isSecureContext||!g.crypto?.subtle){$('ccApp').innerHTML='<section class="cc-card"><h1>Open Ike’s secure shop link.</h1><p>This browser needs the complete HTTPS site to protect your design and contact details. No request was started.</p></section>';return;}
const params=new URLSearchParams(location.search),launch=g.CountercraftConfig.consumePreview(new URLSearchParams(location.hash.slice(1)).get('launch')),preview=!!launch,tokenRoute=params.has('receipt')||params.has('review'),scope=tokenRoute?g.CountercraftConfig.receiptScope(params):launch?.scope||g.CountercraftConfig.activeLocation(),flow=g.CountercraftFlow.create();
if(launch)history.replaceState({},'',location.pathname+location.search);
if(!scope||params.has('preview')&&!launch){
  $('ccMode').hidden=true;$('ccHelp').hidden=true;
  $('ccApp').innerHTML=params.has('preview')
    ?'<section class="cc-card cc-recovery"><h1>Preview ended.</h1><p>Return to the Engine and open Test Center to start a fresh preview. Refreshing or reopening a preview does not carry its session forward.</p><p>No request was sent from this preview. Its photo and details are not restored here.</p><a class="cc-return" href="index.html">← Return to Engine</a></section>'
    :'<section class="cc-card"><h1>Please ask Ike to open this station.</h1><p>This device is not ready for a customer session. Your details have not been collected.</p></section>';
  return;
}
if(preview)$('ccEngineReturn').hidden=false;
// Engine-only previews allow five extra minutes for screenshot-led testing.
// Live/trial timings stay aligned with the backend idle-v1 session policy.
const idleWarningMs=preview?420000:120000,idleExpiryMs=idleWarningMs+30000;
let sessionEpoch=0,expired=false,lastActivity=Date.now(),lastTouch=0,touchFlight=false,ending=false;
function active(promise){const epoch=sessionEpoch,stale=()=>Object.assign(Error('This customer session has ended.'),{code:'STALE_CUSTOMER'});return Promise.resolve(promise).then(value=>{if(epoch!==sessionEpoch||expired){if(value?.getTracks)value.getTracks().forEach(t=>t.stop());throw stale();}return value;},error=>{if(epoch!==sessionEpoch||expired)throw stale();throw error;});}
let store,session,client,started=false,busy=false,editing=false,stream=null,cameraEpoch=0,checkpointTimer,idleTimer,saveText=preview?'Private Preview · stays in memory':'Starting protected session…',receipt=null,transfer=null,tokenSession=null,tokenRecord=null;
let resumeToken=params.has('resume')?new URLSearchParams(location.hash.slice(1)).get('token'):null;if(resumeToken)history.replaceState({},'',location.pathname+location.search);
const emptyPublication={scope,revision:1,enabled:false,stocks:[],rates:[],recoveryKey:null};
function previewPublication(){
 if(!preview||!Array.isArray(launch.woodRates))return emptyPublication;
 try{return C.publication({...emptyPublication,rates:launch.woodRates});}
 catch(_){return emptyPublication;}
}
const previewWood=previewPublication();
const sampleStock={id:'SAMPLE-24',revision:1,species:'Cedar',nominalInches:24,available:true,actualMm:null};
let pub=emptyPublication;const rawCall=g.CountercraftClient.transport(scope),call=(action,input)=>active(rawCall(action,input));
function status(text,error=false){
 if(expired||!$('ccStatus'))return;
 const local=$('ccFieldError'),step=flow.state().step;
 const field=error?(/Enter your name/.test(text)?'ccName':/email address or phone/.test(text)?'ccEmail':/available contact/.test(text)?'ccContact':/confirm the placement/i.test(text)?'ccPlacement':/approval box/.test(text)?'ccApproval':''):'';
 document.querySelectorAll('[aria-invalid="true"]').forEach(n=>{n.removeAttribute('aria-invalid');n.removeAttribute('aria-describedby');});
 if(local){local.textContent=field?text:'';local.hidden=!field;}
 $('ccStatus').textContent=field?'':text;$('ccStatus').dataset.error=String(error&&!field);
 if(field&&local&&step>0){const n=$(field);n?.setAttribute?.('aria-invalid','true');n?.setAttribute?.('aria-describedby','ccFieldError');n?.focus({preventScroll:true});}
}
const fieldError='<p id="ccFieldError" class="cc-field-error" role="alert" hidden></p>';
function words(d){return D.layerList(d).filter(l=>l.type==='text').map(l=>l.text.value).join('\n');}
function currentPrice(){
 const st=flow.state(),price=C.price(pub,st.stockId,st.request.details.quantity);
 if(!preview||st.stockId)return price;
 const first=st.plankEvidence[0],size=first?.layoutSize;
 const wood=g.CountercraftRecognition?.species(first?.species);
 const reference=first?.dismissedMatch||first?.measurementConflict ? null : first?.sizeScan?.reference;
 const species=g.IkePhotoSize?.pricingSpecies?.(reference,first?.species,wood) ?? (wood?.speciesResolved?wood.speciesName:'');
 const measured=size&&!size.layoutOnly&&!first.measurementConflict&&C.photoSizeNote(st);
 const centsPerFoot=pub.rates.find(row=>row.species===species)?.centsPerFoot||0;
 const stockFeet=!measured&&!size&&!first?.weakShopSheet&&!first?.dismissedMatch&&!first?.measurementConflict
   ? g.CountercraftRecognition?.pricingLength?.(species,first?.length,first?.sizeScan) : 0;
 const chosen=first?.pricingLengthFeet;
 const chosenFeet=Number.isSafeInteger(chosen)&&chosen>0&&chosen<=100?chosen:0;
 const feet=chosenFeet||stockFeet||0;
 const basis=chosenFeet?'selected':'photo';
 const totalCents=S.woodTotalCents({species,centsPerFoot,feet,basis},price.quantity);
 return {...price,species:species||null,centsPerFoot:centsPerFoot||null,measuredLengthMm:measured?size.lengthMm:null,
   pricingFeet:feet,basis,totalCents,state:totalCents===null?'review-needed':'preview-'+basis};
}
function woodPriceText(price){
 if(!preview||price.stockId)return money(price);
 if(price.totalCents!==null){
   if(price.basis==='photo')return 'About '+money(price)+' · '+price.species+' · '+price.pricingFeet+' ft stock';
   if(price.basis==='selected')return money(price)+' · '+price.species+' · '+Number(price.pricingFeet.toFixed(4))+' ft';
   return money(price)+' · '+price.species;
 }
 if(!price.pricingFeet)return 'Stock length pending';
 if(!price.species)return 'Wood species pending';
 return 'No current rate for '+price.species;
}
function snapshot(){const st=flow.state();return {schema:'countercraft-request-v1',request:S.clone(st.request),stockId:st.stockId,boardSpec:S.clone(st.boardSpec),price:currentPrice(),contactPreference:st.contactPreference,requestedPickup:st.requestedPickup,plankEvidence:S.clone(st.plankEvidence),lettering:S.clone(st.lettering),approval:null};}
// Display the existing quote alongside its basis. Never calculate a new sale price from a photo.
function shopDimensions(mm){
 return mm.map(value=>{
   const inches=value/25.4,sixteenths=Math.round(inches*16);
   if(Math.abs(inches*16-sixteenths)>1e-6)return Number(inches.toFixed(4));
   const whole=Math.floor(sixteenths/16);
   let part=sixteenths%16,den=16;
   if(!part)return whole;
   while(part%2===0){part/=2;den/=2;}
   return (whole?whole+' ':'')+part+'/'+den;
 }).join(' × ')+' in';
}
function boardPrice(st,price,withSize=true){
 const example=preview&&price.stockId===sampleStock.id, pending=price.totalCents===null;
 const measured=st.boardSpec?.source==='shop-measured';
 const label=example?'Example price':pending&&!price.stockId?'Photo only':preview?'Preview estimate':'Wood price';
 const inches=price.nominalInches, qty=price.quantity;
 const basis=inches?inches+' in stock':price.pricingFeet?price.pricingFeet+' ft stock':'';
 const rate=price.centsPerFoot?money({totalCents:price.centsPerFoot})+' per ft':'';
 const billing=[price.stockId,price.species,basis,rate,qty>1?'Qty '+qty:''].filter(Boolean).join(' · ');
 const size=measured?shopDimensions(st.boardSpec.actualMm):C.photoSizeNote(st);
 let note='';
 if(example)note='Practice board only.';
 else if(!price.stockId&&preview)note='Ike will check the board and price before cutting.';
 else if(!price.stockId)note=st.step===1&&pub.stocks.some(s=>s.available)?'Choose a matching rack code for the shop price, or continue with the photo.':'Ike will check the wood species and stock length.';
 else if(!measured)note='Ike will check the board size before cutting.';
 return '<div class="cc-board-price" data-pending="'+pending+'">'+
   '<div class="cc-quote-top"><span>'+label+'</span><strong id="ccPrice">'+esc(woodPriceText(price))+'</strong></div>'+
   (billing&&price.stockId?'<div class="cc-stock-basis">'+esc(billing)+'</div>':!pending&&rate?'<div class="cc-stock-basis">'+esc(rate)+'</div>':'')+
   (withSize&&size?'<div id="ccPhotoMeasurement"><b>'+(measured?'Measured board':'Board size')+'</b> · '+esc(size)+'</div>':'')+
   (note?'<div class="cc-quote-note">'+esc(note)+'</div>':'')+'</div>';
}
function stockChoice(st){
 const stock=pub.stocks.filter(x=>x.available);
 if(!stock.length)return '';
 return '<label class="cc-shop-tag">Rack code (optional)<select id="ccStock"><option value="">Photo only · ask Ike to confirm</option>'+
  stock.map(s=>'<option value="'+esc(s.id)+'" '+(s.id===st.stockId?'selected':'')+'>'+esc(s.id+' · '+s.species+' · '+s.nominalInches+' in stock')+'</option>').join('')+
  '</select><small>Use the code on your plank. Changing it resets the design placement.</small></label>';
}
const enlargeButton='<button type="button" class="cc-enlarge" aria-haspopup="dialog">Enlarge proof <span aria-hidden="true">⤢</span></button>';
// The same artwork is enlarged without recalculating the fit or editing the order.
$('ccApp').addEventListener('click',event=>{
 const opener=event.target.closest('.cc-enlarge');
 if(!opener||busy||editing||ending||expired)return;
 const previewBox=opener.closest('.cc-card')?.querySelector('.cc-preview');
 if(!previewBox)return;
 const modal=document.createElement('dialog');
 modal.className='cc-full-proof';
 modal.setAttribute('aria-label','Enlarged sign proof');
 modal.innerHTML='<div class="cc-full-heading"><strong>Your sign</strong><button type="button">Close</button></div><div class="cc-full-board"></div>';
 const board=modal.lastElementChild;
 if(previewBox.dataset.original==='true'){
   board.dataset.original='true';
   modal.querySelector('strong').textContent='Original photo';
 }
 for(const item of previewBox.children)board.append(item.cloneNode(true));
 modal.querySelector('button').onclick=()=>modal.close();
 modal.onclose=()=>{modal.remove();if(opener.isConnected&&!$('ccCover')?.open)opener.focus({preventScroll:true});};
 $('ccApp').append(modal);modal.showModal();
});
function savedSpecs(s){
 const board=C.boardSummary(s);
 const fields=[];
 const design=s.request.design;
 if(s.lettering){
   const style='Ike’s Style '+s.lettering.style;
   fields.push(['Lettering',s.lettering.resolved?style:style+' · Ike will send a proof'] );
 }else{
   const labels=g.CarvewrightCore.layerList(design)
     .filter(layer=>layer.type==='text'&&layer.text?.value?.trim())
     .map(layer=>g.IkeCarveFonts.fonts[layer.text.fontId]?.name).filter(Boolean);
   if(labels.length)fields.push(['Lettering',[...new Set(labels)].join(', ')]);
 }
 if(s.stockId)fields.push(['Your plank',[board.species,s.stockId].join(' · ')]);
 const size=board.measured?shopDimensions(s.boardSpec.actualMm):C.photoSizeNote(s);
 if(size)fields.push(['Board size',size]);
 return fields.map(([name,value])=>'<dt>'+esc(name)+'</dt><dd>'+esc(value)+'</dd>').join('');
}
function boardNote(){const b=C.boardSummary(snapshot());return b.measured?'Shop measurements: '+b.dimensions+' · '+b.species+'. Your design uses this size.':'Ike will confirm your board’s measurements before production.';}


function letteringMarkup(){const chosen=flow.state().lettering;return '<details><summary>Prefer Ike’s shop lettering?</summary><p class="cc-note">Add a shop-style reference to your request. Your layout below uses the selected lettering; Ike will show you a matching proof for approval before making the sign.</p><div class="cc-row">'+['A','B'].filter(id=>id!=='B'||!isStyleB(flow.state().request.design.text.fontId)).map(id=>{const p=g.IkeGlyphBench.pack(id);return '<button type="button" class="cc-secondary" data-shop-style="'+id+'" aria-pressed="'+String(chosen?.style===id)+'"><img style="width:100%;max-height:100px;object-fit:contain" src="'+p.anchorImage+'" alt="'+esc(p.anchorText)+' finished sign reference">'+esc(p.label)+'</button>';}).join('')+'</div><button type="button" class="cc-secondary" data-shop-style="">Use my chosen lettering</button><p class="cc-note">'+(chosen?'Requested: Ike’s Style '+chosen.style+'. Ike’s matching proof is still needed.':'Your selected lettering stays in your proof.')+'</p></details>';}
function readyControls(){document.querySelectorAll('#ccApp button,#ccActions button,#ccApp input,#ccApp select,#ccApp textarea').forEach(n=>n.disabled=busy||editing);
 if($('ccPlacement') && needsBoardPlacement())$('ccPlacement').disabled=true;
}
async function run(fn){if(busy||editing||ending||expired)return;const epoch=sessionEpoch;busy=true;readyControls();try{await fn();}catch(e){if(epoch===sessionEpoch)status(e.message||'This step could not finish.',true);}finally{if(epoch===sessionEpoch){busy=false;readyControls();armIdle();}}}
async function checkpoint(){if(preview||!client||!started||receipt)return;clearTimeout(checkpointTimer);await active(client.checkpoint(snapshot()));saveText='Protected on this iPad';const n=document.querySelector('.cc-save');if(n)n.textContent=saveText;}
function changed(){const epoch=sessionEpoch;flow.state().request.approval=null;flow.state().request.proof=null;saveText=preview?'Private Preview · stays in memory':'Saving protected draft…';clearTimeout(checkpointTimer);checkpointTimer=setTimeout(()=>checkpoint().catch(e=>{if(epoch!==sessionEpoch)return;saveText='Draft checkpoint not saved';status(e.message,true);}),450);}
function steps(){return '<ol class="cc-steps">'+['Your plank','Your design','Your details','Review & send'].map((s,i)=>'<li '+(i===flow.state().step?'aria-current="step"':'')+'>'+String(i+1)+'. '+s+'</li>').join('')+'</ol>';}
function buttons(next){$('ccActions').innerHTML=(flow.state().step?'<button id="ccBack" class="cc-secondary">Back</button>':'')+'<span class="cc-save">'+esc(saveText)+'</span><button id="ccNext" class="cc-next">'+esc(next)+'</button>';if($('ccBack'))$('ccBack').onclick=()=>run(async()=>{await checkpoint();flow.back();render();if(flow.state().step===0&&flow.state().request.photos.length)status('Choose a new board photo or use the current design.');});$('ccNext').onclick=nextStep;}
function needsBoardPlacement() {
 const st=flow.state(),board=st.request.board,photo=st.request.photos[0];
 return !!(board && photo && !B.usableRegion(photo,board.quarterTurns,st.plankEvidence[0]?.boardArea));
}
function proofMarkup(editingBoard=false){const r=flow.state().request;
 if(editingBoard && needsBoardPlacement()){
   return '<img src="'+esc(r.photos[0].dataUrl)+'" alt="Your board photo">';
 }
 if(r.proof&&!editingBoard)return '<img src="'+r.proof.dataUrl+'" alt="The exact sign proof for this request">';if(!r.board&&!r.design.text.value.trim()&&!r.design.layers?.length)return '<div class="cc-empty"><b>Your words here</b><p>Your sign starts blank. Make it yours.</p></div>';try{return r.board?B.scene(r.design,r.photos.find(p=>p.id===r.board.photoId),r.board,F).svg:D.toSvg(r.design,F);}catch(e){
 const photo=r.photos.find(p=>p.id===r.board?.photoId);
 return (photo?'<img src="'+esc(photo.dataUrl)+'" alt="Your original board">':'')+'<span class="cc-proof-error">'+esc(styleNote()||e.message)+'</span>';
}}
// A published station may still use an earlier server-side outline catalog.
function isStyleB(id){return id==='ike-style-b'||id==='ike-style-b-modeled';}
function offeredStyleB(){return g.IkeBoardProof.stationStyle(session,preview);}
function availableFonts(){
 const shop=offeredStyleB(),ids=g.BlackFlagDesignAssets.fontOrder;
 const offered=shop?[...ids,shop]:[...ids];
 const saved=flow.state().request.design.text.fontId;
 if(saved==='ike-style-b'&&!offered.includes(saved))offered.push(saved);
 return offered;
}
function styleNote(){
 const r=flow.state().request;
 if(!isStyleB(r.design.text.fontId))return '';
 const missing=D.validate(r.design,F).missingGlyphs||[];
 if(!missing.length)return '';
 return 'Choose another lettering style for '+missing.map(c=>'“'+c+'”').join(', ')+'.';
}
const swatches = new Map();
function letteringChoices(selected) {
 const styles = [['berkshire-swash','Swash'],['studio-sans','Block'],['rye','Western'],['lobster','Script']];
 const shop=offeredStyleB();
 if(shop)styles.push([shop,'Ike’s Style B']);
 return '<div class="cc-buttons cc-font-choices" role="group" aria-label="Lettering samples">'+styles.map(([id,label])=>{
   const name=F.fonts[id].name;
   if(!swatches.has(id)){
     const draft=D.createDraft();
     draft.text.fontId=id;
     draft.text.value=F.fonts[id].sample||'Aa';
     const sample=D.layout(draft,F), box=sample.bounds;
     swatches.set(id,'<svg aria-hidden="true" width="42" height="24" viewBox="'+[box.xMin-1,box.yMin-1,box.width+2,box.height+2].join(' ')+'"><g fill="currentColor">'+D.renderPaths(sample)+'</g></svg>');
   }
   return '<button type="button" style="min-width:0;padding:6px 2px" data-counter-font="'+id+'" aria-label="'+esc(name)+'" aria-pressed="'+(id===selected)+'" class="'+(id===selected?'':'cc-secondary')+'">'+swatches.get(id)+'<small style="display:block">'+esc(label)+'</small></button>';
 }).join('')+'</div>';
}
function photoInputs(){
 return '<input hidden id="ccFile" type="file" accept="image/*"><input hidden id="ccCameraFile" type="file" accept="image/*" capture="environment">';
}
function sweepOption(replacePhotos){
 const hint=replacePhotos?'Use the scan’s board photo and face measurements in place of your current board photo. Your wording carries over.':'Use a scan from the Sightline app to bring in a rectangular board’s photo and measured face dimensions.';
 return '<details class="cc-sweep-option"><summary>Have a saved Sightline scan?</summary><p>'+hint+'</p>'+
   '<button type="button" id="ccChooseSweep" class="cc-secondary">Open saved scan</button><input type="file" id="ccSweepFile" accept=".json,application/json" hidden></details>';
}
function captureStep(){
 const photo=flow.state().request.photos[0];
 const sample=preview?'<button type="button" id="ccSample" class="cc-inline">Try a sample board</button>':'';
 const choose='<button type="button" id="ccChoose" class="cc-secondary">Choose a photo</button>';
 if(photo){
   return '<h1>Your board photo</h1><p class="cc-lead">Keep working with this board, or choose a different photo.</p>'+
     '<section class="cc-card cc-capture-start"><img src="'+esc(photo.dataUrl)+'" alt="Your board for this sign"><div>'+
     '<div class="cc-buttons"><button type="button" id="ccResumeBoard">Keep this board &amp; design</button><button type="button" id="ccTake" class="cc-secondary">Retake photo</button>'+
     choose+'</div>'+sample+sweepOption(true)+'</div>'+photoInputs()+'</section>';
 }
 return `
   <section class="cc-photo-welcome" aria-labelledby="ccPhotoHeading">
     <div class="cc-photo-invite">
       <h1 id="ccPhotoHeading">Let’s see <em>your board.</em></h1>
       <div class="cc-photo-advice">
         <span class="cc-ike-tip-portrait" aria-hidden="true"></span>
         <div><strong>Ike’s photo tip</strong><p>Take one photo from above with every edge in view. Keep the shop reference on the plank if one is supplied.</p></div>
       </div>
       <div class="cc-buttons">
         <button type="button" id="ccTake"><span class="cc-camera-icon" aria-hidden="true"></span>Take a photo</button>
         ${choose}
       </div>
       ${sample}
     </div>
     <div class="cc-framing-demo" role="img" aria-label="A blank plank with space between every edge and the camera frame">
       <div class="cc-photo-finder">
         <div class="cc-plank-shadow"><div class="cc-drawn-plank"></div></div>
       </div>
     </div>
   </section>
   <div class="cc-saved-scan">${sweepOption(false)}</div>
   ${photoInputs()}`;
}
const scaleImage=g.IkeBoardProof.scaleImage;
function scaleMarkup(st){
 const photos=st.request.photos, first=st.plankEvidence[0]||{}, applied=C.photoSizeNote(st);
 if(st.boardSpec)return '<p class="cc-size-result">'+esc(boardNote())+'</p>';
 if(st.stockId)return '<p class="cc-size-result">Board selected. Ike will check its actual dimensions.</p>';
 const scaleIndex=st.plankEvidence[1]?.scaleView?1:0;
 const info=st.plankEvidence[scaleIndex]||{}, photo=photos[scaleIndex], card=info.sizeScan?.card;
 if(applied){
   const size=first.layoutSize, paired=size.method==='sightline-pair';
   const traceCard=paired?first.sizeScan?.card:card, tracePhoto=paired?photos[0]:photo;
   const widths=paired&&Array.isArray(size.profile)&&size.profile.length===2&&size.profile.every(Number.isFinite)
     ?'<p>Width at the dashed lines, 5% in from each end: '+size.profile.map(v=>(v/25.4).toFixed(1)+' in').join(' / ')+'.</p>':'';
   const trace=size.source==='photo-card'&&traceCard&&info.photoId===size.scalePhotoId
     ?'<details open><summary>Length and center width</summary>'+scaleImage(tracePhoto,traceCard,!!widths)+'<p>Blue marks the length and center width. Yellow outlines the card.</p>'+widths+'</details>':'';
   return '<div class="cc-size-result"><strong>'+esc(applied)+'</strong>'+trace+'<button class="cc-inline" id="ccClearSize">Clear this size</button></div>';
 }
 const matched=first.sizeScan?.reference&&first.sizeScan.reference===g.IkePhotoSize?.referenceId&&!first.dismissedMatch;
 const secondary=st.plankEvidence[1];
 const length=g.CountercraftRecognition?.length(first.length,secondary?.length);
 const knownFamily=length?.resolved&&[2,4,6].includes(length.feet);
 const possibleFamily=!knownFamily&&[2,4,6].includes(length?.candidateFeet)&&length.score>=.62;
 const headline=first.nativeScan?'Sightline measurement':matched?'Looks like your measured board':
   knownFamily||possibleFamily?'Looks like '+(knownFamily?length.feet:length.candidateFeet)+' ft stock':'Board size still open';
 const hint=knownFamily||possibleFamily?'This is a stock length suggested by the board’s shape. Ike checks the exact size.':'You can place lettering now. For dimensions in inches, use a Sightline scan or a photo with a known-size card.';
 const species=g.CountercraftRecognition?.species(first.species,secondary?.species);
 const wood=species?.speciesResolved?'<p>Photo suggests '+esc(species.speciesName)+'.</p>':'';
 const result=first.nativeScan?'<p>'+esc((first.nativeScan.lengthMm/25.4).toFixed(1))+' × '+esc((first.nativeScan.widthMm/25.4).toFixed(1))+' in from your saved scan.</p><button class="cc-secondary" id="ccUseSweep">Use scan measurements</button>':matched?'':'<p>'+hint+'</p>'+wood;
 const matchChoice=matched&&!first.nativeScan?'<p>Earlier shop record: 23 9/16 in long × 9 1/4 in wide at center. A later tape photo reads about 24 in long. Ike will verify the length.</p><div class="cc-buttons"><button type="button" id="ccUseMatch" class="cc-secondary">Use earlier size for lettering</button><button id="ccDifferent" class="cc-inline">Different board</button></div>':'';
 const detected=card&&!first.weakShopSheet?'<p>Check the yellow card outline and the two blue board measurements. Select the actual size of your card.</p>'+scaleImage(photo,card)+'<div class="cc-buttons">'+
   ['3x5','4x6'].map(size=>'<button class="cc-secondary" data-card-size="index-'+size+'" data-photo="'+scaleIndex+'">'+size.replace('x',' × ')+' in</button>').join('')+'</div>':'';
 const manual=photo?'<button id="ccMarkEdges" class="cc-inline">Mark the edges yourself</button><div id="ccEdgePicker"></div>':'';
 return '<div class="cc-size-result"><strong>'+esc(headline)+'</strong>'+result+matchChoice+(!first.nativeScan&&!matched?sweepOption(true):'')+
  '<details '+(card?'open':'')+'><summary>Optional index-card measurement</summary>'+
  '<p>Lay a blank 3 × 5 or 4 × 6 in index card flat on the wood. Keep both ends in view. Choose the size only if the reference is already in your board photo.</p>'+detected+manual+'</details></div>';
}
function openEdgePicker(photo,info,stillCurrent) {
 const host=$('ccEdgePicker'),points=[];
 const prompts=['Card · first corner','Card · other end of the long side','Card · next corner across the short side','Card · last corner','Board · middle of the first end','Board · middle of the opposite end','Board · one side at the midpoint','Board · opposite side at the midpoint'];
 host.innerHTML='<p>Mark the four corners of the card first, then the ends and sides of the board.</p><label>Index card size<select id="ccMarkType"><option value="">Choose size</option><option value="index-3x5">3 × 5 in</option><option value="index-4x6">4 × 6 in</option></select></label><p id="ccMarkPrompt" role="status"></p>'+scaleImage(photo,null)+'<div class="cc-buttons"><button id="ccMarkUndo" class="cc-secondary">Undo last mark</button><button id="ccMarkUse">Use this measurement</button></div>';
 const svg=host.querySelector('svg'),layer=svg.querySelector('g'),type=$('ccMarkType');
 const geometry=()=>({reference:points.slice(0,4),across:points.slice(4,6),down:points.slice(6,8),w:photo.width,h:photo.height});
 function update(){
   layer.innerHTML=points.map(([x,y])=>'<circle cx="'+x+'" cy="'+y+'" r="'+(photo.width*.008)+'" fill="#ffe760" stroke="#192e32"/>').join('');
   if(points.length===8)layer.innerHTML+=scaleTrace(geometry());
   $('ccMarkUndo').disabled=points.length===0;
   $('ccMarkUse').disabled=points.length!==8||!type.value;
   $('ccMarkPrompt').textContent=points.length===8?'Check your lines, then use this measurement.':(points.length+1)+' of 8 · '+prompts[points.length];
 }
 svg.onclick=e=>{
   if(!stillCurrent()||points.length===8)return;
   const transform=svg.getScreenCTM();if(!transform)return;
   const pt=svg.createSVGPoint();pt.x=e.clientX;pt.y=e.clientY;const mapped=pt.matrixTransform(transform.inverse());
   if(mapped.x<0||mapped.x>photo.width||mapped.y<0||mapped.y>photo.height)return;
   points.push([mapped.x,mapped.y]);update();
 };
 $('ccMarkUndo').onclick=()=>{if(stillCurrent()){points.pop();update();}};
 type.onchange=update;
 $('ccMarkUse').onclick=()=>run(async()=>{
   if(!stillCurrent()||points.length!==8||!type.value)return;
   const card=geometry(), result=g.SightlineBoard.sensitivity(card,type.value,g.CarvewrightCapture,g.IkePhotoSize.measure);
   if(result.layoutOnly)throw Error('The scale check was inconclusive. You can keep designing.');
   flow.applyPhotoSize({...result,scalePhotoId:photo.id});info.sizeScan={...info.sizeScan,card};
   changed();await checkpoint();render();
 });
 update();
}
function photoTools(st){
 return '<details id="ccBoardOptions" class="cc-photo-tools"><summary>Board photo &amp; measurements</summary>' +
   (preview&&st.plankEvidence[0]&&!st.stockId?'<label>Stock length in inches (whole-foot increments)<input id="ccPricingInches" type="text" maxlength="16" placeholder="For example, 24" value="'+esc(st.plankEvidence[0]?.pricingLengthInches||'')+'"></label><button id="ccApplyPricingLength" type="button" class="cc-secondary">Use pricing length</button>':'')+
   scaleMarkup(st)+'<div class="cc-buttons"><button id="ccTake" class="cc-secondary">Retake photo</button><button id="ccChoose" class="cc-secondary">Replace photo</button><button id="ccRotate" class="cc-secondary">Rotate board ↻</button></div>'+
 '</details>'+photoInputs();
}
function designStep(st) {
 const r=st.request,price=currentPrice(),size=C.photoSizeNote(st);
 return '<h1>Design your sign</h1><div class="cc-grid cc-design-grid"><section class="cc-card cc-board-work">'+
  '<div class="cc-proof-heading"><h2>Your sign</h2>'+enlargeButton+'<button type="button" id="ccCompare" class="cc-secondary" aria-pressed="false">Original photo</button></div><button type="button" id="ccProof" class="cc-preview cc-edit-preview" aria-label="Position lettering on your plank">'+proofMarkup(true)+'</button>'+
  '<div class="cc-plank-caption">'+
  boardPrice(st,price)+
  (!st.stockId&&!size&&st.plankEvidence[0]?.sizeScan?.referenceCandidate?'<p class="cc-note">Possible match to a saved cedar board. Confirm this board’s size before using its dimensions. You can keep designing.</p>':'')+
  (st.plankEvidence[0]?.measurementConflict?'<p class="cc-note">The scale readings disagree. You can keep designing while the size is checked.</p>':'')+
  '</div>'+
  (needsBoardPlacement()?'<p role="status">Choose Position lettering to mark the usable wood, or retake the photo with every edge visible.</p>':'')+
  '<label class="cc-words">Words on your sign<textarea id="ccWording" data-preserve-edge-space spellcheck="false" rows="1" placeholder="Your words here">'+esc(r.design.text.value)+'</textarea></label>'+
  '<div class="cc-design-actions"><button type="button" id="ccLayout">Position lettering</button>'+
  '<button type="button" id="ccAddArtwork" class="cc-secondary">Add artwork</button></div></section>'+
  '<section class="cc-card cc-board-settings"><h2>Lettering</h2>'+
  letteringChoices(r.design.text.fontId)+'<p id="ccStyleNote" class="cc-note" aria-live="polite">'+esc(styleNote())+'</p>'+
  '<label class="cc-check"><input id="ccPlacement" type="checkbox" '+(r.board?.frameConfirmed?'checked':'')+'>My design is where I want it.</label>'+fieldError+
  '<details><summary>Lettering and finish</summary><label>Lettering<select id="ccFont">'+availableFonts().map(id=>[id,F.fonts[id]]).map(([id,font])=>'<option value="'+esc(id)+'" '+(id===r.design.text.fontId?'selected':'')+'>'+esc(font.name)+'</option>').join('')+'</select></label>'+
  letteringMarkup()+'<label>Finish<input id="ccFinish" value="'+esc(r.details.finish)+'" maxlength="120"></label></details>'+
  stockChoice(st)+photoTools(st)+'</section></div>';
}
function contactStep(st){
 const r=st.request;
 return '<h1>How can Ike reach you?</h1><div class="cc-grid cc-contact-grid">'+
   '<section class="cc-card cc-contact-form">'+
   (preview?'<button type="button" id="ccSampleContact" class="cc-secondary">Use sample contact details</button>':'')+
   '<label>Your name<input id="ccName" autocomplete="off" maxlength="160" value="'+esc(r.customer.name)+'"></label>'+
   '<div class="cc-row"><label>Email<input id="ccEmail" type="email" autocomplete="off" maxlength="254" value="'+esc(r.customer.email)+'"></label>'+
   '<label>Phone<input id="ccPhone" type="tel" autocomplete="off" maxlength="80" value="'+esc(r.customer.phone)+'"></label></div>'+
   '<label>Best way to reach you<select id="ccContact"><option value="email" '+(st.contactPreference==='email'?'selected':'')+'>Email</option>'+
   '<option value="phone" '+(st.contactPreference==='phone'?'selected':'')+'>Phone</option></select></label>'+fieldError+
   '<details class="cc-pickup" '+(r.details.notes||st.requestedPickup?'open':'')+'><summary>Add a note or pickup request</summary>'+
   '<label>Note for Ike<textarea id="ccNotes" maxlength="5000">'+esc(r.details.notes)+'</textarea></label>'+
   '<label>Requested pickup<input id="ccPickup" maxlength="120" value="'+esc(st.requestedPickup)+'" placeholder="For example, before next weekend"></label>'+
   '<p class="cc-note">Ike will confirm your pickup date.</p></details></section>'+
   '<figure class="cc-card cc-contact-sign"><figcaption class="cc-proof-heading">Your sign'+enlargeButton+'</figcaption><div class="cc-preview">'+proofMarkup()+'</div>'+boardPrice(st,currentPrice())+'</figure></div>';
}
function reviewStep(st){
 const r=st.request,price=currentPrice();
 return '<h1>Is this your sign?</h1><div class="cc-grid cc-review-grid">'+
   '<section class="cc-card"><div class="cc-proof-heading"><h2>Check your design</h2>'+enlargeButton+'</div><div class="cc-preview">'+proofMarkup()+'</div><dl class="cc-summary">'+
   '<dt>Wording</dt><dd>'+esc(words(r.design)||'Artwork only')+'</dd>'+savedSpecs(snapshot())+
   '<dt>Finish</dt><dd>'+esc(r.details.finish)+'</dd></dl></section>'+
   '<section class="cc-card"><h2>Your request</h2><dl class="cc-summary">'+
   '<dt>Name</dt><dd>'+esc(r.customer.name)+'</dd><dt>Contact</dt><dd>'+esc(r.customer[st.contactPreference])+'</dd>'+
   (r.details.notes?'<dt>Note for Ike</dt><dd>'+esc(r.details.notes)+'</dd>':'')+
   (st.requestedPickup?'<dt>Requested pickup</dt><dd>'+esc(st.requestedPickup)+'</dd>':'')+'</dl>'+
   boardPrice(st,price,false)+
   '<label class="cc-check"><input id="ccApproval" type="checkbox">I checked the wording and placement. This is the design I want Ike to review.</label>'+fieldError+
   '<p class="cc-note">'+(preview?'Practice only. No order or payment will be sent.':'No payment is due now. Ike will confirm the final price and pickup date.')+'</p></section></div>';
}
function refreshProof(){
 const n=$('ccProof'),compare=$('ccCompare');
 if(n){delete n.dataset.original;n.innerHTML=proofMarkup(true);}
 if(compare){compare.ariaPressed='false';compare.textContent='Original photo';}
 if($('ccStyleNote'))$('ccStyleNote').textContent=styleNote();const price=$('ccPrice');if(price)price.textContent=woodPriceText(currentPrice());}
function render(){if(expired||ending)return;$('ccExit').hidden=!started;if(!started)return welcome();if(receipt)return showReceipt();const st=flow.state(),r=st.request;$('ccApp').dataset.step=String(st.step);$('ccApp').classList.toggle('cc-plank-step',st.step===0);document.body.classList.toggle('cc-plank-screen',st.step===0);let html=steps();
 if(st.step===0){html+=captureStep();$('ccActions').replaceChildren();}
 if(st.step===1){html+=designStep(st);buttons('Add contact info →');}
 if(st.step===2){html+=contactStep(st);buttons('Review my sign →');}
 if(st.step===3){html+=reviewStep(st);buttons(preview?'Finish preview':'Send this design to Ike');}
 const keepBoardOptions=st.step===1&&$('ccBoardOptions')?.open;
 $('ccApp').innerHTML=html;if(keepBoardOptions&&$('ccBoardOptions'))$('ccBoardOptions').open=true;bind();$('ccApp').focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});readyControls();}
function bind(){const boundEpoch=sessionEpoch,sessionCurrent=()=>boundEpoch===sessionEpoch&&started&&!ending&&!expired&&!flow.state().frozen;document.querySelectorAll('[data-shop-style]').forEach(n=>n.onclick=()=>run(async()=>{const style=n.dataset.shopStyle;
 const shop=offeredStyleB();
 const covered=style==='B'&&shop&&Array.from(flow.state().request.design.text.value).every(c=>c==='\n'||F.fonts[shop].glyphs[c]);
 flow.set('lettering',style&&!covered?{style,resolved:false}:null);
 if(covered)flow.set('font',shop);
 changed();render();}));const map={ccWording:'wording',ccFont:'font',ccFinish:'finish',ccName:'name',ccEmail:'email',ccPhone:'phone',ccContact:'contactPreference',ccNotes:'notes',ccPickup:'requestedPickup'};for(const [id,field]of Object.entries(map)){
 const n=$(id);if(!n)continue;const contact=['name','email','phone'].includes(field);
 const update=(finish=false)=>{if(boundEpoch!==sessionEpoch||!started||ending||expired)return;try{
   if(contact){const value=finish?n.value.trim():n.value.trimStart();if(value!==n.value){const caret=n.selectionStart,end=n.selectionEnd??caret,leading=n.value.length-n.value.trimStart().length,adjust=i=>Math.min(value.length,Math.max(0,i-leading));n.value=value;if(caret!==null&&caret!==undefined)try{n.setSelectionRange(adjust(caret),adjust(end));}catch{}}}
   if(flow.set(field,n.value)){
     if(field==='font'&&isStyleB(n.value)&&flow.state().lettering?.style==='B')flow.set('lettering',null);
     changed();
   }status('');
   if(field==='wording'||field==='font')refreshProof();
   if(field==='font')document.querySelectorAll('[data-counter-font]').forEach(button=>{
     const selected=button.dataset.counterFont===n.value;
     button.setAttribute('aria-pressed',String(selected));
     button.classList.toggle('cc-secondary',!selected);
   });
   if($('ccPlacement'))$('ccPlacement').checked=!!flow.state().request.board?.frameConfirmed;
 }catch(e){status(e.message,true);}};
 n.addEventListener('input',()=>update(false));
 if(contact){n.addEventListener('blur',()=>update(true));n.addEventListener('paste',()=>setTimeout(()=>update(true),0));}
}
 document.querySelectorAll('[data-counter-font]').forEach(button=>{
   button.onclick=()=>{
     if(!sessionCurrent()||busy||editing)return;
     const select=$('ccFont');
     select.value=button.dataset.counterFont;
     select.dispatchEvent(new Event('input',{bubbles:true}));
   };
 });
 if($('ccCompare'))$('ccCompare').onclick=()=>{
   const button=$('ccCompare'),proof=$('ccProof'),original=button.ariaPressed!=='true';
   button.ariaPressed=String(original);button.textContent=original?'Show design':'Original photo';if(original)proof.dataset.original='true';else delete proof.dataset.original;
 };
 if(preview&&$('ccSampleContact'))$('ccSampleContact').onclick=()=>{
   if(!sessionCurrent()||busy||editing)return;
   flow.set('name','Sample Customer');
   flow.set('email','sample@example.invalid');
   flow.set('phone','');
   flow.set('contactPreference','email');
   changed();render();
 };
 if(preview&&$('ccSample'))$('ccSample').onclick=()=>run(async()=>{
   const response=await active(fetch('ike_calibration_2ft_cedar_reference.jpg'));
   if(!response.ok)throw Error('The sample photo could not load. Try again or choose a photo.');
   const blob=await active(response.blob());
   await addPhoto(new File([blob],'sample-cedar.jpg',{type:'image/jpeg'}),true);
 });
 if($('ccResumeBoard'))$('ccResumeBoard').onclick=()=>run(async()=>{flow.next();render();});
 if($('ccUseMatch'))$('ccUseMatch').onclick=()=>run(async()=>{
   const info=flow.state().plankEvidence[0];
   if(info?.sizeScan?.reference!==g.IkePhotoSize.referenceId)return;
   const [lengthMm,widthMm,thicknessMm]=g.IkePhotoSize.referenceMm;
   flow.applyPhotoSize({source:'matched-tape',lengthMm,widthMm,thicknessMm,referenceId:g.IkePhotoSize.referenceId});
   changed();await checkpoint();render();
 });
 if($('ccApplyPricingLength'))$('ccApplyPricingLength').onclick=()=>run(async()=>{
   const first=flow.state().plankEvidence[0],raw=$('ccPricingInches').value.trim();
   const inches=raw?g.CarvewrightCapture.tapeMillimetres(raw)/25.4:0;
   const stockFeet=Math.round(inches/12);
   // Tape parsing converts through mm; allow only floating point noise, not fractions.
   if(raw&&(!Number.isSafeInteger(stockFeet)||stockFeet<1||stockFeet>100||Math.abs(inches-12*stockFeet)>1e-8))throw Error('Use a whole-foot stock length: 12, 24, 36 inches, and so on.');
   first.pricingLengthInches=raw;first.pricingLengthFeet=stockFeet;
   changed();await checkpoint();render();
 });
 if($('ccDifferent'))$('ccDifferent').onclick=()=>run(async()=>{flow.state().plankEvidence[0].dismissedMatch=true;changed();await checkpoint();render();});
 if($('ccClearSize'))$('ccClearSize').onclick=()=>run(async()=>{const first=flow.state().plankEvidence[0];
   if(preview&&first?.layoutSize?.source==='matched-tape')first.dismissedMatch=true;
   flow.clearPhotoSize();changed();await checkpoint();render();});
 document.querySelectorAll('[data-card-size]').forEach(button=>button.onclick=()=>run(async()=>{
   const info=flow.state().plankEvidence[Number(button.dataset.photo)];
   const result=g.SightlineBoard.sensitivity(info.sizeScan.card,button.dataset.cardSize,g.CarvewrightCapture,g.IkePhotoSize.measure);
   if(result.layoutOnly)throw Error('The scale check was inconclusive. You can keep designing.');
   flow.applyPhotoSize({...result,scalePhotoId:info.photoId});
   changed();await checkpoint();render();
 }));
 if($('ccMarkEdges'))$('ccMarkEdges').onclick=()=>{
   if(!sessionCurrent()||busy)return;
   const st=flow.state(),i=st.plankEvidence[1]?.scaleView?1:0,info=st.plankEvidence[i];
   if(!info)return;
   openEdgePicker(st.request.photos[i],info,sessionCurrent);
 };
 if($('ccChooseSweep'))$('ccChooseSweep').onclick=()=>{if(sessionCurrent())$('ccSweepFile').click();};
 if($('ccSweepFile'))$('ccSweepFile').onchange=e=>{
   const file=e.target.files?.[0];e.target.value='';
   if(file&&sessionCurrent())return run(()=>importSweep(file));
 };
 if($('ccUseSweep'))$('ccUseSweep').onclick=()=>run(async()=>{
   if(!sessionCurrent())return;
   const scan=flow.state().plankEvidence[0]?.nativeScan;
   if(scan){flow.applyPhotoSize({source:'native-sweep',...scan});changed();await checkpoint();render();}
 });
 if($('ccStock'))$('ccStock').onchange=()=>run(async()=>{flow.selectStock(pub,$('ccStock').value);changed();await checkpoint();render();status(flow.state().boardSpec?'Your shop board’s measurements are ready. Position your design on the photo.':'Board selected. Continue your design; measurements remain to be confirmed.');});
 if($('ccPlacement'))$('ccPlacement').onchange=()=>{
   if(!sessionCurrent())return;
   const st=flow.state(),box=$('ccPlacement');
   try{
     if(box.checked)checkCurrentPlacement(st);
     st.request.board.frameConfirmed=box.checked;changed();status('');
   }catch(error){box.checked=false;st.request.board.frameConfirmed=false;changed();status(error.message,true);}
 };
 if($('ccApproval'))$('ccApproval').onchange=()=>{if(sessionCurrent())status('');};
 function openDesignTool(tool, trigger){
   if(!sessionCurrent()||busy||editing)return;
   const epoch=sessionEpoch,st=flow.state(),photo=st.request.photos[0];
   editing=true;readyControls();
   try{
     g.CarvewrightStudio.openEmbedded({
       customerFacing:true,availableFonts:availableFonts(),customerTool:tool,draft:S.clone(st.request.design),measuredStock:st.boardSpec,
       boardPhoto:{photo:S.clone(photo),board:S.clone(st.request.board),boardArea:S.clone(st.plankEvidence[0]?.boardArea||null)},
       resolvePlankFace:async()=>{
         const current=st.plankEvidence[0]?.boardArea;
         if(current?.source!=='woodwright-inset-candidate'&&B.usableRegion(photo,0,current))return current;
         return g.IkePhotoSize.faceArea(photo,await g.IkePhotoSize.analyze(photo,g.BlackFlagWoodwright));
       },
       parent:$('ccApp'),guard:()=>sessionCurrent()&&epoch===sessionEpoch&&!receipt,
       onUse:(design,board,area)=>{
         if(!sessionCurrent())throw Error('Reopen the sign request to use this design.');
         B.checkHandoff(design,photo,board,area,F);
         flow.useDesign(design,board);
         const evidence=st.plankEvidence[0] ||= {photoId:photo.id};
         evidence.boardArea=S.clone(area);
         delete evidence.needsPlacement;
         changed();
       },
       onClose:()=>{if(epoch!==sessionEpoch)return;editing=false;render();$(trigger)?.focus({preventScroll:true});}
     });
   }catch(e){editing=false;status(e.message,true);readyControls();}
 }
 for(const [id,tool] of [['ccProof','lettering'],['ccLayout','lettering'],['ccAddArtwork','artwork']]){
   const button=$(id);if(button)button.onclick=()=>openDesignTool(tool,id);
 }
 if($('ccTake'))$('ccTake').onclick=()=>{
   if(!sessionCurrent()||busy||editing)return;
   // iPad Safari can identify itself as a desktop Mac.
   const deviceCamera=/iPhone|iPad|iPod|Android/i.test(navigator.userAgent)||
     (/Mac/i.test(navigator.platform||navigator.userAgent)&&navigator.maxTouchPoints>1);
   // The native camera picker needs the button's original user gesture.
   if(deviceCamera)return $('ccCameraFile').click();
   return run(openCamera);
 };
 if($('ccChoose'))$('ccChoose').onclick=()=>{if(sessionCurrent())$('ccFile').click();};
 for(const id of ['ccFile','ccCameraFile'])if($(id))$(id).onchange=e=>{
   if(!sessionCurrent())return;
   const file=e.target.files?.[0];e.target.value='';if(file)run(()=>addPhoto(file));
 };
 if($('ccRotate'))$('ccRotate').onclick=()=>run(async()=>{const r=flow.state().request;r.board=B.createBoard(r.design,r.photos[0],((r.board?.quarterTurns||0)+1)%4,flow.state().plankEvidence[0]?.boardArea);changed();render();status('Board orientation updated. Check the lettering on your board.');});}
async function importSweep(file){
 if(file.size>9*1024*1024)throw Error('Choose a Sightline scan smaller than 9 MB.');
 const input=await active(file.text());
 let packet;
 try{packet=JSON.parse(input);}catch{throw Error('Choose the JSON file saved by Sightline.');}
 const measurement=g.CarvewrightCapture.readNative(packet);
 const jpeg=Uint8Array.from(atob(packet.imageJpegBase64),ch=>ch.charCodeAt(0));
 const face={captureId:measurement.captureId,lengthMm:measurement.widthMm,widthMm:measurement.heightMm};
 await addPhoto(new File([jpeg],'sightline-board.jpg',{type:'image/jpeg'}),false,g.CarvewrightCapture.withinBoardTolerance(packet.spreadMm)?face:null);
}
async function addPhoto(file,sample=false,nativeScan=null){
 const p=await active(S.normalizePhoto(file)),st=flow.state(),r=st.request;
 const info=await active(g.CountercraftRecognition.analyze(p).catch(()=>({species:null,length:null,orientation:null})));
 if(g.IkePhotoSize){
   try{
     const scan=await active(g.IkePhotoSize.shopScan(p,g.BlackFlagWoodwright,file));
     info.sizeScan={reference:scan.reference,referenceCandidate:scan.referenceCandidate??null,card:scan.card,framedAspect:scan.framedAspect??null};
     if(scan.shopPaperReading||scan.codedGaugeReading)info.shopSheet=scan.shopPaperReading||scan.codedGaugeReading;
     if((scan.shopPaperType||scan.codedGaugeSeen)&&!info.shopSheet)info.weakShopSheet=true;
     const face=g.IkePhotoSize.faceArea(p,scan);
     if(face)info.boardArea=face;
     else if(scan.region)info.boardArea={photoId:p.id,region:{x:scan.region.x,y:scan.region.y,w:scan.region.w,h:scan.region.h},source:'woodwright-inset-candidate',requiresVisualReview:true,productionCertified:false};
   }catch(e){if(e.code==='STALE_CUSTOMER')throw e;}
 }
 info.photoId=p.id;
 if(nativeScan)info.nativeScan=nativeScan;
 // A replacement starts a fresh physical board and removes previous measurements.
   if(!info.boardArea)info.needsPlacement=true;
   r.photos=[p];st.plankEvidence=[info];
   if(preview)pub=sample?{...emptyPublication,stocks:[sampleStock],rates:[{species:'Cedar',centsPerFoot:1500}]}:previewWood;
   flow.selectStock(pub,sample?sampleStock.id:'');
   if(info.boardArea?.source==='woodwright-inset-candidate')info.boardArea.fit='stock-interior';
   r.board=B.createBoard(r.design,p,0,info.boardArea);
   const matched=preview&&!st.stockId&&info.sizeScan?.reference===g.IkePhotoSize?.referenceId&&!!info.sizeScan?.reference;
   const [lengthMm,widthMm,thicknessMm]=matched?g.IkePhotoSize.referenceMm:[];
   const independent=[nativeScan,info.shopSheet].filter(Boolean);
   const agrees=(a,b)=>['lengthMm','widthMm'].every(k=>g.CarvewrightCapture.withinBoardTolerance(a[k]-b[k]));
   const readings=matched?[...independent,{lengthMm,widthMm}]:independent;
   if(preview&&readings.some((a,i)=>readings.slice(i+1).some(b=>!agrees(a,b)))){
     info.measurementConflict=true;info.dismissedMatch=true;
   }else if(nativeScan)flow.applyPhotoSize({source:'native-sweep',...nativeScan});
   else if(info.shopSheet&&!st.stockId)flow.applyPhotoSize({...info.shopSheet,scalePhotoId:p.id});
   else if(matched)flow.applyPhotoSize({source:'matched-tape',referenceId:info.sizeScan.reference,lengthMm,widthMm,thicknessMm});
   if(st.step===0)flow.next();
 changed();await checkpoint();render();
 status(sample?'Sample cedar board ready. The $30 price is for practice.':'');
}
async function openCamera(){const request=++cameraEpoch;try{
 if(!stream?.getVideoTracks().some(t=>t.readyState==='live')){
  const acquired=await active(navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1440},aspectRatio:{ideal:4/3},resizeMode:{ideal:'none'}},audio:false}));
  if(request!==cameraEpoch||document.hidden){acquired.getTracks().forEach(t=>t.stop());return;}stream=acquired;
 }
 const track=stream.getVideoTracks()[0];
 const zoom=track?.getCapabilities?.().zoom;
 if(Number.isFinite(zoom?.min)&&track.applyConstraints){
   await active(track.applyConstraints({advanced:[{zoom:zoom.min}]}).catch(()=>{}));
 }
 if(request!==cameraEpoch||document.hidden)return;
 stream.getTracks().forEach(t=>t.enabled=true);$('ccVideo').srcObject=stream;$('ccCamera').showModal();
 }catch(e){if(request!==cameraEpoch)return;const current=!document.hidden;stopCamera();if(current&&!expired&&e.code!=='STALE_CUSTOMER'){
    const picker=$('ccCameraFile'),button=$('ccTake');
    if(!picker||!button)return;
    const epoch=sessionEpoch;
    button.onclick=()=>{
      if(epoch===sessionEpoch&&started&&!ending&&!expired&&!busy&&!editing)picker.click();
    };
    picker.disabled=false;
    picker.click();
    status('If the camera didn’t open, tap the photo button again or choose a saved photo.');
  }}}
function stopCamera(){
 cameraEpoch++;stream?.getTracks().forEach(track=>track.stop());stream=null;
 if($('ccVideo'))$('ccVideo').srcObject=null;if($('ccCamera')?.open)$('ccCamera').close();
}
$('ccCapture').onclick=()=>run(async()=>{const captureEpoch=cameraEpoch,v=$('ccVideo');if(!v.videoWidth)throw Error('The camera is not ready yet.');const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;c.getContext('2d').drawImage(v,0,0);const blob=await active(new Promise(resolve=>c.toBlob(resolve,'image/jpeg',.9)));if(captureEpoch!==cameraEpoch||document.hidden)return;if(!blob)throw Error('The photograph could not be saved. Try again.');stopCamera();await addPhoto(new File([blob],'my-plank.jpg',{type:'image/jpeg'}));});$('ccCloseCamera').onclick=stopCamera;$('ccCamera').oncancel=stopCamera;
function checkCurrentPlacement(st){
 const r=st.request;
 if(needsBoardPlacement())throw Error('Choose Position lettering to mark the usable wood first.');
 B.checkHandoff(r.design,r.photos[0],r.board,st.plankEvidence[0]?.boardArea,F);
}
function nextStep(){return run(async()=>{const st=flow.state();status('');if(st.step===1||st.step===3)checkCurrentPlacement(st);if(st.step===1){C.checkBoard(snapshot(),pub);const layout=D.layout(st.request.design,F);if(!layout.ok)throw Error(styleNote()||layout.errors.join(' '));if(!st.request.board?.frameConfirmed)throw Error('Check the box to confirm the placement you see.');}if(st.step<3){const previousStep=st.step;flow.next();if(st.step===3){try{st.request=await active(S.review(st.request,F));}catch(e){st.step=previousStep;throw e;}}await checkpoint();render();return;}if(!$('ccApproval')?.checked)throw Error('Check the approval box after reviewing your sign and details.');const approved=await active(C.approve(snapshot(),F));if(preview){flow.freeze();showPreviewHandoff(approved);return;}await active(client.prepare(approved));flow.freeze();try{receipt=await active(client.submit());render();}catch(e){submissionError(e);}});}
let testBook=null, testSelection=null;
function clearBook(){testBook?.clear();testBook=null;testSelection=null;}
function testInbox(openNumber){
 if(!preview||!testBook)return;
 testSelection=null;const book=testBook,app=$('ccApp');
 app.dataset.step='test-inbox';app.innerHTML='<section class="cc-card"><div class="cc-eyebrow">Engine rehearsal · this tab only</div><h1>Simulated shop orders</h1><div class="cc-list" id="ccTestJobs"></div></section>';
 for(const number of book.numbers()){
   const job=book.read(number),b=document.createElement('button');b.type='button';b.className='cc-job-row';
   b.textContent=number+' · '+g.IkeHandoff.wording(job.versions[0])+' · revision '+job.versions.length;
   b.onclick=()=>openTestOrder(number);
   $('ccTestJobs').append(b);
 }
 function openTestOrder(number){
   if(!book.numbers().includes(number))return;
   testSelection=number;
   const panel=document.createElement('section');
   app.replaceChildren(panel);
   g.IkeHandoff.shopTest({host:panel,book,number,guard:()=>testBook===book&&testSelection===number&&panel.isConnected&&!expired,showList:()=>testInbox()});
   app.focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});
 }
 $('ccActions').innerHTML='<button id="ccEndTest" class="cc-next">End rehearsal</button>'+(book.numbers().length<2?'<button id="ccNextTest" class="cc-secondary">Start another test</button>':'<span class="cc-save">Two requests in this rehearsal</span>');
 $('ccEndTest').onclick=()=>nextCustomer();
 if($('ccNextTest'))$('ccNextTest').onclick=()=>nextCustomer(false,true);
 if(openNumber)openTestOrder(openNumber);
 window.scrollTo({top:0,behavior:'instant'});
}
function showPreviewHandoff(approved) {
 stopCamera();
 const r=approved.request,price=approved.price;
 const fields='<dt>Wording</dt><dd>'+esc(words(r.design)||'Artwork only')+'</dd>'+savedSpecs(approved)+
   '<dt>Finish</dt><dd>'+esc(r.details.finish)+'</dd>'+
   (approved.requestedPickup?'<dt>Requested pickup</dt><dd>'+esc(approved.requestedPickup)+'</dd>':'')+
   '<dt>'+(approved.stockId===sampleStock.id?'Example price':'Preview estimate')+'</dt><dd>'+esc(woodPriceText(price))+(price.nominalInches?' · '+esc(price.nominalInches)+' in stock':'')+'</dd>';
 $('ccApp').dataset.step='complete';
 $('ccApp').innerHTML='<section class="cc-card cc-success"><div class="cc-eyebrow">Private Preview · nothing sent</div>'+
   '<h1>Your preview is complete.</h1><p class="cc-lead">This rehearsal stays on this device. It sends no order or email.</p>'+
   '<div class="cc-grid"><div class="cc-preview"><img src="'+esc(r.proof.dataUrl)+'" alt="The sign proof you approved"></div>'+
   '<dl class="cc-summary">'+fields+'</dl></div></section>';
 $('ccActions').innerHTML='<span class="cc-save">Private Preview · memory only</span><button type="button" id="ccShopReview" class="cc-secondary">See Ike’s review</button><button id="ccAgain" class="cc-next">Start another preview</button>';
 if(testBook){
   const number=testBook.receive(approved);
   $('ccApp').querySelector('h1').textContent='Preview complete';
   $('ccActions').querySelector('.cc-save').textContent=number;
   $('ccShopReview').textContent='View simulated order';$('ccShopReview').className='cc-next';
   $('ccShopReview').onclick=()=>testInbox(number);
   $('ccAgain').className='cc-secondary';
   $('ccAgain').textContent='End rehearsal';$('ccAgain').onclick=()=>nextCustomer();
   return;
 }
 $('ccShopReview').onclick=()=>showShopRehearsal(approved);
 $('ccAgain').onclick=()=>nextCustomer();
 $('ccApp').focus({preventScroll:true});
 window.scrollTo({top:0,behavior:'instant'});
}
function showShopRehearsal(approved){
 const app=$('ccApp'),request=approved.request;
 app.dataset.step='shop-preview';
 app.innerHTML='<div class="cc-eyebrow">Private Preview · shop rehearsal</div><h1>Ike’s review</h1>'+
   '<div class="cc-grid">'+g.IkeBoardProof.card(approved,'Customer-approved proof')+
   '<section class="cc-card"><h2>Review &amp; next step</h2><p class="cc-price">'+esc(woodPriceText(approved.price))+'</p>'+
   '<p>'+esc(request.customer.name)+'</p>'+g.IkeBoardProof.requestDetails(approved)+
   '<fieldset><legend>Before production approval</legend>'+[
   'I checked this plank and its actual dimensions.','I confirmed the approved price.','I reviewed the artwork, fit and production feasibility.'
   ].map(text=>'<label class="cc-check"><input type="checkbox">'+text+'</label>').join('')+'</fieldset>'+
   '<label>What does the customer need to clarify?<textarea id="ccTrialReason" rows="2" maxlength="2000" placeholder="For example, confirm the pickup day"></textarea></label>'+
   '<button id="ccTrialDetails" type="button" class="cc-secondary">Practice requesting details</button><p id="ccTrialResult" role="status"></p>'+
   '<p class="cc-note">Practice only. This request stays in this preview.</p></section></div>';
 $('ccActions').innerHTML='<button id="ccReviewBack" class="cc-secondary">Customer proof</button><button id="ccAgain" class="cc-next">Start another preview</button>';
 $('ccTrialDetails').onclick=()=>{
   const reason=$('ccTrialReason').value.trim();
   try{
     const job=C.transition({status:'received',version:1,revision:1,customerApprovedRevision:1},{status:'needs-details',reason});
     $('ccTrialResult').textContent='Practice status: '+job.status.replace(/-/g,' ')+' · '+reason;
   }catch(e){$('ccTrialResult').textContent=e.message;$('ccTrialReason').focus();}
 };
 $('ccReviewBack').onclick=()=>showPreviewHandoff(approved);
 $('ccAgain').onclick=()=>nextCustomer();
 app.focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});
}
function submissionError(e){if(expired||ending||e.code==='STALE_CUSTOMER')return;if(e.code==='review-required'){pub=e.publication;flow.reReview();flow.reconcileStock(pub);saveText='Review updated shop details';render();status(e.message,true);}else showUnconfirmed(e.message);}
function showUnconfirmed(message){if(expired||ending)return;$('ccActions').innerHTML='<span class="cc-save">Result unconfirmed · work retained for Ike</span><button id="ccCheck" class="cc-next">Check result</button><button id="ccRetry" class="cc-secondary">Retry same request</button>';status(message,true);$('ccCheck').onclick=()=>run(async()=>{try{const result=await active(client.check());if(result){receipt=result;render();}else status('No complete receipt yet. Retry this same request when the connection is ready, or ask Ike.');}catch(e){submissionError(e);}});$('ccRetry').onclick=()=>run(async()=>{try{receipt=await active(client.submit());render();}catch(e){submissionError(e);}});}
function welcome(){
 const app=$('ccApp');
 if('scrollRestoration' in history)history.scrollRestoration='manual';
 app.dataset.step='welcome';
 app.classList.remove('cc-plank-step');
 document.body.classList.remove('cc-plank-screen');
 started=false;
 $('ccExit').hidden=true;
 app.innerHTML=`
   <section class="cc-welcome" aria-labelledby="ccWelcomeTitle">
     <div class="cc-welcome-copy">
       <h1 id="ccWelcomeTitle">Make a sign<br><em>with Ike.</em></h1>
       <p class="cc-lead">Take a photo of your plank and try your lettering on the wood.</p>
       <button id="ccBegin" type="button">Design my sign <span aria-hidden="true">→</span></button>
     </div>
     <div class="cc-ike-panel">
       <div class="cc-ike-portrait">
         <img src="ike_character.png" alt="Ike in his blue shop shirt, leaning on a wooden plank." width="240" height="460">
       </div>
     </div>
   </section>
   ${preview?'<div class="cc-welcome-tools"><button type="button" id="ccRunHandoff" class="cc-secondary">Test the shop handoff <span aria-hidden="true">→</span></button></div>':''}`;
 $('ccActions').replaceChildren();
 if(g.BlackFlagViewport)g.BlackFlagViewport.landAtHeader($('ccWelcomeTitle'));
 else window.scrollTo({top:0,behavior:'instant'});
 if($('ccRunHandoff'))$('ccRunHandoff').onclick=()=>{testBook=g.IkeHandoff.rehearsal();$('ccBegin').click();};
 $('ccBegin').onclick=()=>{expired=false;return run(async()=>{if(!preview){await active(g.CountercraftPrivacy.sealBrowser());store=g.CountercraftStore.create({scope});session=await active(g.CountercraftClient.start(scope,store,call));if(session.sessionPolicy!=='idle-v1'){const token=session.token;session=null;void rawCall('end',{token}).catch(()=>{});throw Error('Ike needs to update this station’s privacy service before customer use.');}pub=session.publication;client=g.CountercraftClient.create({scope,session,store,call});saveText='Protected on this iPad';if(resumeToken){const restored=await call('resume',{token:session.token,resumeToken});resumeToken=null;flow.restore(restored.snapshot);const updated=flow.reconcileStock(pub);if(flow.state().request.photos.length)flow.next();if(updated.changed)status(updated.message);}}started=true;lastActivity=Date.now();await checkpoint();render();armIdle();});};}
async function nextCustomer(automatic=false,continueTest=false){
 if(ending)return;
 if(!automatic&&!receipt&&started&&!preview&&!confirm('Finish this customer session? Protected unfinished work stays on this iPad for Ike.'))return;
 if(!continueTest)clearBook();else testSelection=null;
 ending=true;const detached=!$('ccApp'),departingClient=client,token=session?.token,reviewToken=tokenSession;
 // Capture the latest draft before blanking the screen. Recovery is owner-only.
 const saved=started&&!receipt&&departingClient?departingClient.checkpoint(snapshot()).catch(()=>{}):Promise.resolve();
 sessionEpoch++;expired=true;clearTimeout(checkpointTimer);clearTimeout(idleTimer);stopCamera();
 if(editing)g.CarvewrightStudio.close(true);editing=false;
 session=null;client=null;transfer=null;receipt=null;tokenSession=null;tokenRecord=null;resumeToken=null;flow.reset();if(preview)pub=emptyPublication;started=false;busy=false;
 $('ccApp')?.replaceChildren();$('ccActions')?.replaceChildren();if($('ccStatus'))$('ccStatus').textContent='';if($('ccCover')?.open)$('ccCover').close();
 // UI is already blank. A slow network must never keep the previous customer visible.
 void saved.finally(()=>departingClient?.end());if(token)void rawCall('end',{token}).catch(()=>{});if(reviewToken)void rawCall('token-end',{token:reviewToken}).catch(()=>{});
 g.CountercraftPrivacy.release();ending=false;if(detached)return;expired=false;welcome();
 if(continueTest&&preview&&testBook)$('ccBegin').click();
 if(automatic)status('This station is ready for a new customer. Ask Ike about unfinished work.');
}
function showReceipt(){stopCamera();$('ccApp').dataset.step='complete';window.scrollTo({top:0,behavior:'instant'});const r=flow.state().request;$('ccApp').innerHTML='<div class="cc-grid"><section class="cc-card cc-success"><div class="cc-success-mark">✓</div><div class="cc-eyebrow" style="margin-top:20px">'+esc(receipt.number)+'</div><h1>Received by Ike’s shop.</h1><p>Your request is in Ike’s shop order list. Ike will get in touch about price and pickup.</p><button id="ccKeep" class="cc-secondary">Keep a receipt on my phone</button><div id="ccTransfer" class="cc-transfer"></div></section><section class="cc-card"><div class="cc-preview"><img src="'+r.proof.dataUrl+'" alt="Your submitted sign proof"></div>'+boardPrice(flow.state(),currentPrice())+'<p>'+esc(words(r.design))+'</p></section></div>';$('ccActions').innerHTML='<span class="cc-save">Verified shop receipt · revision '+receipt.revision+'</span><button id="ccDone" class="cc-next">Next customer →</button>';$('ccDone').onclick=nextCustomer;$('ccKeep').onclick=()=>run(async()=>{transfer=await call('receipt-token',{token:session.token});const url=new URL(g.CountercraftConfig.link('?receipt=1',scope,transfer.token));const box=$('ccTransfer');box.innerHTML=g.CountercraftQR.svg(url.href)+'<p class="cc-note">Scan with your phone within 15 minutes. This private link opens once. No phone is needed to finish.</p>';});status('Your complete request and its proof were received.');}
async function tokenBoot(){const fragment=new URLSearchParams(location.hash.slice(1)),token=fragment.get('token');history.replaceState({},'',location.pathname+location.search);$('ccMode').textContent='Your private receipt';if(!token)throw Error('This private link is missing or already used. Ask Ike for a fresh link.');const exchanged=await call('exchange',{token});tokenSession=exchanged.token;if(exchanged.kind==='review-session')await active(g.CountercraftPrivacy.sealBrowser());tokenRecord=await call('token-read',{token:tokenSession});const r=tokenRecord.record.snapshot.request,p=tokenRecord.record.snapshot.price,isReview=tokenRecord.kind==='review-session';if(isReview&&tokenRecord.sessionPolicy!=='idle-v1')throw Error('Ike needs to update this station’s privacy service before customer review.');if(isReview){started=true;$('ccExit').hidden=false;lastActivity=Date.now();armIdle();}$('ccMode').textContent=isReview?'Review with Ike':'Your receipt';$('ccApp').innerHTML='<section class="cc-card"><div class="cc-eyebrow">'+esc(tokenRecord.number)+' · revision '+tokenRecord.revision+'</div><h1>'+(isReview?'Check the updated sign.':'Your sign request.')+'</h1>'+enlargeButton+'<div class="cc-preview"><img src="'+r.proof.dataUrl+'" alt="Exact saved sign proof"></div><dl class="cc-summary"><dt>Wording</dt><dd>'+esc(words(r.design))+'</dd><dt>Finish / quantity</dt><dd>'+esc(r.details.finish)+' · '+r.details.quantity+'</dd>'+savedSpecs(tokenRecord.record.snapshot)+(isReview?'<dt>Ike’s change summary</dt><dd>'+esc(tokenRecord.correctionSummary||'Ask Ike to explain this revision before approving.')+'</dd>':'')+'<dt>Wood price</dt><dd>'+esc(money(p))+(p.nominalInches?' · '+esc(p.nominalInches)+' in stock':'')+'</dd><dt>Requested pickup</dt><dd>'+esc(tokenRecord.record.snapshot.requestedPickup||'No preference')+'</dd></dl>'+(isReview?'<label class="cc-check"><input type="checkbox" id="ccAmendApprove">I have reviewed this proof, dimensions, material, lettering, quantity and price.</label>':'<p>Received by Ike’s shop. Ike reviews the request before accepting production.</p>')+'</section>';$('ccActions').innerHTML=isReview?'<button id="ccDecline" class="cc-secondary">Ask for another change</button><button id="ccAccept" class="cc-next">Approve this revision</button>':'<button id="ccPrint" class="cc-next">Save / print my receipt</button>';if(isReview){for(const [id,answer]of [['ccDecline','decline'],['ccAccept','accept']])$(id).onclick=()=>run(async()=>{if(answer==='accept'&&!$('ccAmendApprove').checked)throw Error('Review the updated proof and specifications, then check the box.');await call('review-respond',{token:tokenSession,answer,digest:tokenRecord.record.snapshot.approval.digest});tokenSession=null;g.CountercraftPrivacy.release();$('ccActions').innerHTML='<a class="cc-link" href="countercraft.html?shop=1">Finish customer review</a>';status(answer==='accept'?'Your approval was recorded for this revision. Ike still confirms production.':'Your request for another change was recorded.');});}else $('ccPrint').onclick=()=>window.print();}
$('ccExit').onclick=()=>nextCustomer(false);
$('ccHelp').onclick=()=>status('Ask Ike for a hand with this step. Your sign stays on this screen.');$('ccContinue').onclick=()=>{if(Date.now()-lastActivity>=idleExpiryMs)return nextCustomer(true);$('ccCover').close();activity();};$('ccFresh').onclick=()=>nextCustomer(true);$('ccCover').oncancel=e=>e.preventDefault();
function armIdle(){
 clearTimeout(idleTimer);if(!started||ending)return;
 const elapsed=Date.now()-lastActivity;
 if(elapsed>=idleExpiryMs){void nextCustomer(true);return;}
 if(elapsed>=idleWarningMs&&!$('ccCover').open)$('ccCover').showModal();
 idleTimer=setTimeout(armIdle,Math.max(1,(elapsed<idleWarningMs?idleWarningMs:idleExpiryMs)-elapsed));
}
function activity(){
 if(!started||ending||expired)return;
 if(Date.now()-lastActivity>=idleExpiryMs){void nextCustomer(true);return;}
 if($('ccCover').open)return;lastActivity=Date.now();armIdle();
 if(!preview&&(session?.token||tokenSession)&&!touchFlight&&Date.now()-lastTouch>30000){const epoch=sessionEpoch;touchFlight=true;lastTouch=Date.now();void call(tokenSession?'token-touch':'touch',{token:tokenSession||session.token}).catch(()=>{if(epoch===sessionEpoch)void nextCustomer(true);}).finally(()=>{touchFlight=false;});}
}
for(const event of ['pointerdown','keydown','input'])document.addEventListener(event,activity,{passive:true,capture:true});
g.addEventListener('countercraft:locked',()=>{if(started)void nextCustomer(true);});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)armIdle();else stopCamera();});
g.addEventListener('pagehide',()=>{clearBook();sessionEpoch++;expired=true;clearTimeout(idleTimer);clearTimeout(checkpointTimer);stopCamera();client?.end();tokenSession=null;tokenRecord=null;$('ccApp')?.replaceChildren();$('ccActions')?.replaceChildren();});g.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
$('ccMode').textContent=preview?'Engine preview · nothing sent':scope.mode==='sea_trial'?'Controlled trial · synthetic customers only':'Your private session';
if(params.has('receipt')||params.has('review'))run(tokenBoot);else welcome();
})(globalThis);
