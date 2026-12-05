'use strict';
// Check the first, untouched customer result against independent shop tape readings.
// Run locally with Playwright: node CHECK_ONE_PHOTO_FIELD.cjs /path/to/boards.json
// JSON format: {"boards":[{"id":"A","file":"A.jpg","lengthIn":24,"widthIn":9,"species":"Cedar"}],
// "rates":[{"name":"Cedar","rate":9,"enabled":true}]}. One first photo per distinct plank.
// Use a representative consecutive batch, keep known calibration boards in a separate batch,
// and record expected dimensions at the center lines before looking at the software result.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {chromium}=require('playwright');
const origin='https://one-photo.invalid';
const modules=['carve_fonts','fleet_design_assets','carve_core','carvewright_core','woodwright_fit',
  'carvewright_capture_core','sightline_board','ike_photo_size','countercraft_recognition','boardcraft_photo',
  'carvewright_clipper','carvewright_cam','carvewright_portable','ike_shop_core','ike_shop_store',
  'fleet_proof_links','ike_shop_delivery','carvewright_studio','ike_shop'];
function inches(text){
  return text.trim().split(/\s+/).reduce((total,part)=>{
    const [n,d]=part.split('/').map(Number);return total+n/(d??1);
  },0);
}
async function check(manifest){
  if(!manifest)throw Error('Supply the JSON file with one first photo and taped length and center width per plank.');
  const batch=JSON.parse(fs.readFileSync(manifest,'utf8'));
  if(!Array.isArray(batch.boards)||!batch.boards.length)throw Error('No boards in this batch.');
  const capture=require('./carvewright_capture_core.js');
  const ids=new Set(),images=new Set(),results=[];
  const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
  try{
    const page=await browser.newPage();
    await page.route('**/*',route=>{
      const url=new URL(route.request().url()),name=url.pathname.slice(1);
      if(url.origin!==origin)return route.abort();
      if(!name)return route.fulfill({contentType:'text/html;charset=utf-8',body:'<main id="host"></main>'+modules.map(m=>'<script src="/'+m+'.js"></script>').join('')});
      if(!modules.some(m=>name===m+'.js'))return route.abort();
      return route.fulfill({contentType:'text/javascript;charset=utf-8',path:path.join(__dirname,name)});
    });
    await page.goto(origin);
    await page.evaluate(rates=>IkeShop.open({mode:'preview',scope:{projectId:'ikes-wood-signs',backend:'offline',
      environment:'test',site:location.origin,deploymentId:'field-check'},shopRates:rates,parent:document.getElementById('host'),guard:()=>true}),batch.rates||[]);
    for(const row of batch.boards){
      if(typeof row.id!=='string'||!row.id.trim()||ids.has(row.id)||
        ![row.lengthIn,row.widthIn].every(v=>Number.isFinite(v)&&v>=1&&v<=120)||row.widthIn>row.lengthIn)throw Error('Each plank needs its own ID and valid center-line tape readings.');
      ids.add(row.id);
      const file=path.resolve(path.dirname(manifest),row.file);
      const digest=crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
      if(images.has(digest))throw Error('A photo appears twice in the batch.');
      images.add(digest);
      const before=await page.locator('#ishPlankHero').getAttribute('src');
      await page.locator('#ishPhotoInput').setInputFiles(file);
      await page.waitForFunction(old=>document.getElementById('ikeShop').getAttribute('aria-busy')==='false'&&document.getElementById('ishPlankHero').getAttribute('src')!==old,before);
      const read=await page.locator('#ishReadout').innerText(),quote=await page.locator('#ishQuietPrice').innerText();
      const match=/^([\d ./]+) in long × ([\d ./]+) in wide/.exec(read);
      const raw=await page.locator('#ishReadout').evaluate(el=>({length:Number(el.dataset.lengthMm),width:Number(el.dataset.widthMm)}));
      const measured=Number.isFinite(raw.length)&&Number.isFinite(raw.width)&&!!match;
      const lengthError=measured?raw.length/25.4-row.lengthIn:null;
      const widthError=measured?raw.width/25.4-row.widthIn:null;
      const outside=measured&&[lengthError,widthError,inches(match[1])-row.lengthIn,inches(match[2])-row.widthIn]
        .some(error=>!capture.withinBoardTolerance(error*25.4));
      const priceReady=quote.startsWith('$');
      const speciesWrong=priceReady&&row.species?quote.split(' · ')[1]!==row.species:null;
      results.push({id:row.id,read,quote,outsideTolerance:outside,lengthErrorIn:lengthError,widthErrorIn:widthError,priceReady,speciesWrong});
    }
  }finally{await browser.close();}
  const manual=results.filter(r=>r.lengthErrorIn===null).length;
  const outside=results.filter(r=>r.outsideTolerance).length;
  const checkingPrices=Array.isArray(batch.rates)&&batch.rates.length>0;
  const incomplete=results.filter(r=>r.lengthErrorIn===null||(checkingPrices&&!r.priceReady)).length;
  const report={checkingPrices,needsSizeOrPriceReview:incomplete,boards:results.length,automatic:results.length-manual,needsMeasurement:manual,
    observedFallbackPercent:100*manual/results.length,axisToleranceIn:0.10,automaticOutsideTolerance:outside,
    automaticWrongSpecies:results.filter(r=>r.speciesWrong===true).length,pricePending:results.filter(r=>!r.priceReady).length,
    scope:'First-photo raw millimeter readings and customer-visible dimensions, checked independently on each axis. Rates and stock conventions are supplied by the shop. Batch representativeness and independent tape readings require field confirmation.',results};
  console.log(JSON.stringify(report,null,2));
  if(outside||report.automaticWrongSpecies||incomplete/results.length>.01)process.exitCode=1;
}
check(process.argv[2]).catch(error=>{console.error(error.message);process.exitCode=2;});
