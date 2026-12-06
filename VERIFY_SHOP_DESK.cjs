'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {chromium}=require('playwright');
const root=__dirname, origin='https://shopdesk.invalid';
const project='ikes-wood-signs', user={id:'fixture-owner',email:'shop@example.invalid',user_metadata:{dark_sky_owner_password_set:true}};
async function check(browser,width,height,tag){
 const ctx=await browser.newContext({viewport:{width,height},hasTouch:true,deviceScaleFactor:1});
 try{
  await ctx.addInitScript(({user})=>sessionStorage.setItem('darkSkySupabaseOwnerSessionV1',JSON.stringify({user,expires_at:Date.now()+3600000,access_token:'local-fixture',flow_type:''})),{user});
  const page=await ctx.newPage();page.setDefaultTimeout(7500);
  const calls=[];page.on('pageerror',e=>console.log('pageerror',e.message));
  await ctx.route('**/*',async r=>{
   const u=new URL(r.request().url());const name=u.pathname.slice(1);
   if(u.origin===origin&&/^[a-zA-Z0-9_./-]+$/.test(name)&&!name.includes('..')&&fs.existsSync(path.join(root,name))&&fs.statSync(path.join(root,name)).isFile())return r.fulfill({path:path.join(root,name)});
   if(u.pathname==='/auth/v1/user')return r.fulfill({json:user});
   if(u.pathname==='/rest/v1/fleet_vessels')return r.fulfill({json:[{id:'fixture-vessel',namespace:'bf.project.'+project,display_name:'Ike’s Wood Signs',project_id:project}]});
   if(u.pathname==='/rest/v1/fleet_memberships')return r.fulfill({json:[{id:'owner',vessel_id:'fixture-vessel',user_id:user.id,role:'project_owner',active:true,revoked_at:null}]});
   if(u.pathname==='/functions/v1/countercraft'){
    const b=r.request().postDataJSON();calls.push(b.action);
    assert.equal(b.action,'owner-list');assert.equal(b.scope.projectId,project);
    return r.fulfill({json:{publication:{rates:[{species:'Pine',centsPerFoot:700},{species:'Cedar',centsPerFoot:900}],stocks:[],enabled:true},jobs:[]}});
   }
   return r.fulfill({json:[],status:404});
  });
  await page.goto(origin+'/owner.html?project='+project+'&view=portal');
  const nav=page.getByRole('navigation',{name:'Business workspace'});
  const action=nav.getByRole('button',{name:'Price a board'});await action.click();
  const wood=page.locator('#ccQuoteSpecies'),length=page.locator('#ccQuoteInches'),out=page.locator('#ccQuoteResult');
  await wood.waitFor();assert.equal(await wood.inputValue(),'');
  await wood.selectOption({label:'Cedar'});await length.fill('30');assert.equal(await out.locator('strong').innerText(),'$22.50');
  assert.equal(await out.locator('span').innerText(),'Cedar · 2.5 ft × $9.00/ft');
  await length.blur();
  const box=await out.boundingBox();assert(box);
  if(box.y+box.height>height)await page.locator('.workspace-head').scrollIntoViewIfNeeded();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.waitForFunction(()=>!document.querySelector('#workspace').classList.contains('stage-in'));
  if(process.env.SHOP_DESK_PREVIEWS)await page.screenshot({animations:'disabled',path:path.join(process.env.SHOP_DESK_PREVIEWS,'ShopDesk-'+tag+'.png')});
  for(const [v,t] of [['23 9/16','$17.67'],['23.5625','$17.67'],['24','$18.00'],['240','$180.00']]){
   await length.fill(v);assert.equal(await out.locator('strong').innerText(),t);
  }
  await length.fill('241');assert.equal(await out.locator('strong').innerText(),'');
  await length.fill('30');await wood.selectOption({label:'Pine'});assert.equal(await out.locator('strong').innerText(),'$17.50');
  await nav.getByRole('button',{name:'Shop inbox'}).click();await page.locator('#ccQuickQuote').click();
  await wood.selectOption({label:'Cedar'});await length.fill('30');assert.equal(await out.locator('strong').innerText(),'$22.50');
  await page.locator('#ccQuoteBack').click();await page.locator('#ccSetup').click();await page.locator('.cc-rate-details summary').click();
  await page.locator('[data-rate="1"][data-field="centsPerFoot"]').fill('10.25');await wood.selectOption({label:'Cedar'});await length.fill('24');assert.equal(await out.locator('strong').innerText(),'$20.50');
  await page.locator('[data-rate="1"][data-field="centsPerFoot"]').fill('');assert.equal(await out.locator('strong').innerText(),'');
  assert(calls.every(s=>s==='owner-list'));
  console.log('PASS '+tag+' owner navigation, inbox, shop setup, fractions, blank and edited rates, no writes');
 }finally{await ctx.close();}
}
(async()=>{
 const {dailyTask}=require('./business_deck.js');
 assert.deepEqual(dailyTask('legacy-plumbing',[['orders']]),['orders','Review service requests']);
 assert.deepEqual(dailyTask('signal-restoration',[['orders']]),['orders','Review restoration requests']);
 assert.deepEqual(dailyTask('bf-p-f92f87e8ec44',[['orders']]),['orders','Review service requests']);
 assert.deepEqual(dailyTask('bor-north-richmond',[['orders']]),['orders','Review restoration requests']);
 assert.equal(dailyTask('bf-p-f92f87e8ec44',[['settings']]),null);
 assert.equal(dailyTask('another-vessel',[['settings']]),null);
 assert.equal(dailyTask('ikes-wood-signs',[['settings']]),null);
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{await check(b,1194,834,'iPad');await check(b,393,852,'iPhone');}finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
