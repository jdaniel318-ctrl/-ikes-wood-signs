'use strict';
// Run with Playwright and Chromium. The only email address used belongs to a fixture.
// Both remote services are intercepted before any network traffic leaves the browser.
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=__dirname,origin='https://ike-fixture.invalid';
const scripts=['carve_fonts','fleet_design_assets','carve_core','carvewright_core','woodwright_fit','carvewright_capture_core','sightline_board','ike_photo_size','countercraft_recognition','boardcraft_photo','carvewright_clipper','carvewright_cam','carvewright_portable','ike_shop_core','ike_shop_store','fleet_proof_links','ike_shop_delivery','carvewright_studio','ike_shop'];
const shell='<main id="host">Ike’s test shop</main>'+scripts.map(s=>'<script src="/'+s+'.js"></script>').join('');
async function exercise(browser,width,mode,outcome,source=''){
  const stockPhoto=source==='stock-photo';
  const tapeEntry=source==='tape',autoSheet=source==='sheet';
  const context=await browser.newContext({viewport:{width,height:900},hasTouch:true});
  const encrypted=new Map(),emails=[],errors=[];
  let writes=0,rateReads=0,fail=outcome;
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),name=url.pathname.slice(1);
    if(url.pathname.endsWith('/rpc/ike_order_shop_rates')){
      rateReads++;
      return route.fulfill({json:[{species:'Cedar',centsPerFoot:900},{species:'Pine',centsPerFoot:700}]});
    }
    if(url.pathname.endsWith('/rpc/ike_save_order_proof')){
      writes++;const {p_id,p_data}=req.postDataJSON();
      if(fail==='storage')return route.fulfill({status:503,json:{}});
      encrypted.set(p_id,p_data);return route.fulfill({json:p_id});
    }
    if(url.pathname.endsWith('/rpc/ike_open_order_proof')) return route.fulfill({json:encrypted.get(req.postDataJSON().p_id)||null});
    if(url.origin==='https://api.web3forms.com'){
      assert.equal(req.headers()['content-type'],'application/json');
      emails.push(req.postDataJSON());
      if(fail==='uncertain')return route.abort();
      return route.fulfill({status:fail==='rejected'?400:200,json:{success:fail!=='rejected'}});
    }
    if(url.origin!==origin)throw Error('Unexpected remote resource '+url.origin);
    if(!name)return route.fulfill({contentType:'text/html; charset=utf-8',body:shell});
    if(!scripts.map(s=>s+'.js').includes(name)&&!['ike-proof.html','ike_proof_view.js','ike_character.png'].includes(name))return route.abort();
    return route.fulfill({path:path.join(root,name),...(name.endsWith('.js')?{contentType:'text/javascript; charset=utf-8'}:{})});
  });
  try{
    const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(8000);
    await p.goto(origin);const seed=await p.evaluate(async ({mode,autoSheet})=>{
      const scope={projectId:'ikes-wood-signs',backend:'offline',environment:'test',site:location.origin,deploymentId:'fixture'};
      IkeShop.open({scope,parent:document.getElementById('host'),guard:()=>true,canSend:()=>true,mode,deliveryConfig:{accessKey:'test',recipient:'shop@example.invalid'}});
      const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;
      const ctx=canvas.getContext('2d');ctx.fillStyle='#dedacb';ctx.fillRect(0,0,640,480);ctx.fillStyle='#a06331';ctx.fillRect(60,230,510,170);
      if(autoSheet){
        canvas.width=1400;canvas.height=650;const inch=50;
        ctx.fillStyle='#546878';ctx.fillRect(0,0,1400,650);
        ctx.fillStyle='#996035';ctx.fillRect(100,100,24*inch,9*inch);
        const x=100+(24-8.5)*inch/2,y=100+(9-5.5)*inch/2;
        ctx.fillStyle='#f8f8f6';ctx.fillRect(x,y,8.5*inch,5.5*inch);
        for(const [u,v] of [[.25,.5],[.75,.25],[.75,.75]]){
          ctx.fillStyle='#1d308b';ctx.beginPath();ctx.arc(x+u*8.5*inch,y+v*5.5*inch,10,0,2*Math.PI);ctx.fill();
        }
      }
      const jpeg=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg'));
      const photo=await IkeShopCore.normalizePhoto(new File([jpeg],'board.jpg',{type:'image/jpeg'}));
      const d=CarvewrightCore.createDraft();d.text.value='Order proof';d.title='Order proof';
      let r=IkeShopCore.createRequest(d);r.photos=[photo];r.board=BoardcraftPhoto.createBoard(d,photo);r.board.frameConfirmed=true;
      return {saved:await IkeShopCore.exportStart(r,IkeCarveFonts),photo:photo.dataUrl.split(',')[1]};
    },{mode,autoSheet});
    const tapeRecord=width===390&&outcome==='accepted'&&!tapeEntry&&!autoSheet&&!stockPhoto;
    if(stockPhoto){
      await p.locator('#ishPhotoInput').setInputFiles(process.env.IKE_PRICING_STOCK_PHOTO);
    }else if(tapeRecord){
      await p.locator('#ishPhotoInput').setInputFiles(process.env.IKE_FIELD_PHOTO || path.join(root,'Original-board-photo.jpg'));
    }else if(width===390){
      await p.locator('#ishPhotoInput').setInputFiles({name:'board.jpg',mimeType:'image/jpeg',buffer:Buffer.from(seed.photo,'base64')});
    }else{
      await p.locator('#ishOpenDesignInput').setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(seed.saved))});
    }
    await p.waitForFunction(()=>document.querySelector('#ishPhotoList img'));
    if(autoSheet){
      assert.match(await p.locator('#ishReadout').innerText(),/shop reference sheet/);
      assert.equal(await p.locator('#ishPhotoList img').count(),1);
    }
    if(tapeEntry){
      await p.locator('#ishTapeTools summary').click();await p.locator('#ishTapeLength').fill('24');
      await p.locator('#ishTapeWidth').fill('9');await p.locator('#ishApplyTape').click();
      await p.waitForFunction(()=>document.querySelector('#ishReadout').textContent.includes('customer tape reading'));
    }
    await p.locator('#ishNext').click();
    if(stockPhoto){
      assert.match(await p.locator('#ishPlankPrice').innerText(),/About \$18\.00 · Cedar/);
    }else if(tapeRecord){
      assert.match(await p.locator('#ishSpecs').innerText(),/23 9\/16 in long/);
      assert.match(await p.locator('#ishPlankPrice').innerText(),/\$17\.67/);
    }else if(outcome==='accepted'){
      await p.locator('.ish-plank-price summary').click();
      await p.locator('#ishWoodSpecies').selectOption('Cedar');if(!tapeEntry&&!autoSheet)await p.locator('#ishPlankFeet').fill('2');
      const quoted=await p.locator('#ishPlankPrice').innerText();
      if(autoSheet)assert(Math.abs(Number(quoted.match(/^\$([\d.]+)/)[1])-18)<.10);
      else assert.match(quoted,/\$18\.00/);
    }
    await p.locator('#ishEditDesign').click();
    if(width===390){
      assert.equal(await p.locator('#cweLetteringTab').getAttribute('aria-selected'),'true','Detected board starts with lettering');
      await p.locator('#cweWording').fill('Order proof');
    }else{
      await p.locator('#cweFrameY').fill('70');await p.locator('#cweFrameApply').click();
    }
    await p.locator('#cweSave').click();
    await p.waitForFunction(()=>!document.querySelector('#carvewrightStudio'),{},{timeout:2000}).catch(async e=>{throw Error((await p.locator('#carvewrightStudio').innerText()).slice(-1400));});
    await p.locator('#ishNext').click();
    await p.locator('#ishName').fill('Test customer');await p.locator('#ishEmail').fill('customer@example.invalid');
    if(width===390 && source!=='single')await p.locator('#ishQuantity').fill('3');
    const price=await p.locator('#ishDetailsPrice').innerText();
    if(autoSheet)assert(Math.abs(Number(price.match(/\$([\d.]+)/)[1])-54)<.30);
    else if(stockPhoto)assert(price.includes('About $54.00'));
    else if(tapeRecord)assert(price.includes(source==='single'?'$17.67':'$53.01'));
    else if(outcome==='accepted')assert(price.includes(width===390?'$54.00':'$18.00'));
    await p.locator('#ishNotes').fill('Email test only');await p.locator('#ishNext').click();
    assert((await p.locator('#ishReviewSummary').innerText()).includes(price.replace('Wood price · ','')));
    await p.locator('#ishApproval').check();const submit=p.locator('#ishPrepare');
    assert.equal(await submit.innerText(),mode==='deployed'?'Submit order request':'Finish preview');
    await submit.evaluate(b=>{b.click();b.click();});
    await p.waitForFunction(()=>document.querySelector('#ikeShop').getAttribute('aria-busy')==='false'&&!document.querySelector('#ishPackage').hidden);
    if(mode!=='deployed'){
      assert.equal(writes,0);assert.equal(rateReads,0);assert.equal(emails.length,0);
      assert.match(await p.locator('#ishPackageTitle').innerText(),/preview is complete/i);return;
    }
    assert.equal(writes,1);
    assert.equal(emails.length,outcome==='storage'?0:1);
    if(outcome==='storage'||outcome==='rejected'){
      assert.match(await p.locator('#ishDelivery').innerText(),outcome==='storage'?/save its proof link/:/declined/);
      assert(await p.locator('#ishDownload').isEnabled());fail='';
      await p.locator('#ishSend').click();
      await p.waitForFunction(()=>document.getElementById('ishPackageTitle').textContent==='Order request submitted');
      assert.equal(emails.length,outcome==='storage'?1:2);
    }
    if(outcome==='uncertain'){
      assert.match(await p.locator('#ishDelivery').innerText(),/unconfirmed/i);
      assert(await p.locator('#ishSend').isHidden());return;
    }
    const message=emails.at(-1);assert.equal('Wood price · '+message.price,price);assert.equal(await p.locator('#ishReceiptPrice').innerText(),price);assert.equal(message.replyto,'customer@example.invalid');assert.equal(message.email,message.replyto);
    assert.equal(message.exact_wording,'Order proof');assert.equal(message.notes,'Email test only');assert(!('attachment' in message));
    assert.equal(await p.locator('#ishPackageTitle').innerText(),'Order request submitted');
    const owner=await context.newPage();await owner.goto(message.approved_proof);
    await owner.locator('#proof:visible').waitFor();
    assert.equal(await owner.locator('#woodPrice').innerText(),price);
    if(stockPhoto)assert(!message.board_measurement);
    if(tapeRecord){
      assert.match(message.board_measurement,/23 9\/16 in long × 9 1\/4 in wide at center/);
      assert.equal(await owner.locator('#boardMeasurement').innerText(),message.board_measurement);
    }
    if(tapeEntry){
      assert.match(message.board_measurement,/24 in long × 9 in wide at center · customer tape reading/);
      assert.equal(await owner.locator('#boardMeasurement').innerText(),message.board_measurement);
    }
    if(autoSheet){
      assert.match(message.board_measurement,/shop reference sheet/);
      assert.equal(await owner.locator('#boardMeasurement').innerText(),message.board_measurement);
    }
    const pixels=page=>page.evaluate(async()=>{
      const img=document.getElementById('proof')||document.getElementById('ishReceiptProof');await img.decode();
      const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
      const ctx=c.getContext('2d');ctx.drawImage(img,0,0);return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',ctx.getImageData(0,0,c.width,c.height).data)));
    });
    assert.deepEqual(await pixels(owner),await pixels(p));assert(await owner.locator('#package').isVisible());
    if(source==='single' && process.env.IKE_PRICE_FIXTURE){
      const download=owner.waitForEvent('download');
      await owner.locator('#package').click();
      await (await download).saveAs(path.resolve(process.env.IKE_PRICE_FIXTURE));
    }
    if(autoSheet && process.env.ORDER_CNC_FIXTURE){
      const download=owner.waitForEvent('download');
      await owner.locator('#package').click();
      await (await download).saveAs(path.resolve(process.env.ORDER_CNC_FIXTURE));
    }
    assert.deepEqual(errors,[]);
  }finally{await context.close();}
}
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  try{for(const [width,mode,outcome,source] of [[1024,'deployed','accepted'],[390,'deployed','accepted'],[390,'deployed','accepted','single'],[390,'deployed','accepted','tape'],[390,'deployed','accepted','sheet'],[1024,'deployed','storage'],[1024,'deployed','rejected'],[1024,'deployed','uncertain'],[1024,'preview',''],[1024,'sea_trial','']]){
    await exercise(browser,width,mode,outcome,source);console.log('PASS',width,mode,outcome,source||'');
  }
    if(process.env.IKE_PRICING_STOCK_PHOTO){
      await exercise(browser,390,'deployed','accepted','stock-photo');
      console.log('PASS three photo-priced boards through owner notification and approved proof');
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
