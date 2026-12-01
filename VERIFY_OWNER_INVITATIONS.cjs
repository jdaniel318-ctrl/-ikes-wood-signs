'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {test} = require('node:test');

function script(file, id) {
  const html = fs.readFileSync(file, 'utf8');
  return html.split('<script id="' + id + '">')[1].split('</script>')[0];
}
const home = 'https://fleet.example/black-flag/';
const dispatch = script('index.html', 'accountReturnDispatch');
const landing = script('account-return.html', 'accountReturn');
test('Only the bare fleet URL opens the locked Harbor', () => {
  const rootEntry = script('index.html', 'fleetHarborRoot');
  for (const suffix of ['', 'index.html', 'index.html?engine=1', '?project=ikes-wood-signs',
    '?surface=admiral-recovery', '#access_token=sample&type=invite', '#client-preview=sample']) {
    const location = new URL(home + suffix);
    const document = {documentElement:{style:{}}};
    let destination;
    location.replace = url => { destination = url; };
    vm.runInNewContext(rootEntry, {location,document,URL,window:{}});
    assert.equal(destination, suffix ? undefined : home+'harbor.html');
  }
});

function route(suffix) {
  const location = new URL(home + suffix);
  let target = null, clean = null;
  location.replace = next => { target = new URL(next); };
  vm.runInNewContext(dispatch, {URL,URLSearchParams,location,window:{},history:{replaceState:(_,__,url)=>{ clean=url; }}});
  return {target,clean};
}
test('Invite returns avoid the command deck and keep credentials out of the query', () => {
  for (const suffix of ['#access_token=sample&type=invite','?token_hash=sample&type=invite','?code=sample','?error=access_denied','?surface=admiral-recovery#type=invite&access_token=sample']) {
    const {target,clean} = route(suffix);
    assert.equal(target.pathname, '/black-flag/account-return.html');
    assert.equal(clean, '/black-flag/');
    assert.equal(target.search, '');
  }
  for (const suffix of ['', '?surface=admiral-recovery#access_token=sample&type=recovery','?surface=admiral-recovery-request','#type=recovery&access_token=sample','#client-preview=sample']) assert.equal(route(suffix).target,null);
  assert.equal(route('?surface=owner&project=vk#type=recovery&access_token=sample').target.searchParams.get('project'),'vk');
});
const entry = fs.readFileSync('owner_entry.js','utf8');
async function run({query='',fragment='',memberships=[],saved=false,confirmed=true,verifyError=false,serverError=0,loginError=false}={}) {
  const rows = memberships, calls = [], sites = [], elements = new Map(), events = {};
  let stored = saved ? {access_token:'test',user:{id:'owner'}} : null;
  let clean, next;
  const location = new URL(home+'owners.html'+query+(fragment?'#'+fragment:''));
  location.replace = u => { next = new URL(u); };
  function node() {
    return {
      children:[], value:'', textContent:'', hidden:false, handlers:{},
      addEventListener(name, fn){this.handlers[name]=fn;},
      click(){return this.handlers.click?.();},
      replaceChildren(...items){this.children=items;}, append(item){this.children.push(item);},
      reset(){}, focus(){}, reportValidity(){return true;}
    };
  }
  const el = id => {if (!elements.has(id)) elements.set(id,node());return elements.get(id);};
  const client = {
    clearSession(){stored=null;},saveSession(s){stored=s;},currentSession:async()=>stored,
    async user(){return {id:'owner',email_confirmed_at:confirmed ? '2026-11-30' : null};},
    headers:t=>t?{Authorization:'Bearer '+t}:{},
    async signInWithPassword(){if(loginError)throw Error('denied');stored={access_token:'test'};},
    async signOut(){stored=null;},
    async request(path, init){
      assert.ok(clean && !clean.includes('#') && !clean.includes('token'));
      const url = new URL(path,home);
      calls.push({url,init});
      if (url.pathname==='/auth/v1/verify') { if(verifyError)throw Error('expired');return {access_token:'test'}; }
      if (url.pathname==='/auth/v1/otp') return {};
      assert.equal(url.pathname,'/rest/v1/fleet_memberships');
      assert.equal(init.headers.Authorization,'Bearer test');
      for(const [k,v] of Object.entries({user_id:'eq.owner',role:'eq.project_owner',active:'eq.true',revoked_at:'is.null'})) assert.equal(url.searchParams.get(k),v);
      if(serverError)throw Object.assign(Error(),{status:serverError});
      return rows.map(id=>({vessel:{project_id:id,display_name:id}}));
    }
  };
  const window={BlackFlagBusinessDeck:require('./business_deck.js'),addEventListener:(name,fn)=>events[name]=fn,CountercraftPrivacy:{isLocked:()=>false},
    DarkSkySupabase:{create:cfg=>{assert.equal(cfg.sessionKey,'darkSkySupabaseOwnerSessionV1');assert.equal(cfg.guardSession,true);return client;}}};
  await vm.runInNewContext(entry,{window,document:{getElementById:el,createElement:node},URL,URLSearchParams,location,history:{replaceState:(_,__,url)=>{clean=url;}}});
  return {el,events,calls,next:()=>next,session:()=>stored,heading:()=>el('heading').textContent,buttons:()=>el('actions').children};
}
test('Legacy callback forwards supported credentials in fragment only and scrubs its location',()=>{
  for(const suffix of ['?type=invite&token_hash=sample&project=ike','?project=ike#type=invite&access_token=sample']) {
    const location=new URL(home+'account-return.html'+suffix);
    let next,clean;location.replace=url=>next=new URL(url);
    vm.runInNewContext(landing,{URL,URLSearchParams,location,history:{replaceState:(_,__,url)=>clean=url}});
    assert.equal(clean,location.pathname);assert.equal(next.pathname,'/black-flag/owners.html');
    assert.equal(next.search,'?project=ike');assert.match(next.hash,/sample/);
  }
});
test('The signed-out shared entrance fetches no roster; password routes to the existing owner workspace',async()=>{
  const r=await run({memberships:['ikes-wood-signs']});
  assert.equal(r.heading(),'Owner entrance');assert.equal(r.calls.length,0);
  r.el('email').value='owner@example.com';r.el('password').value='sample-password';
  await r.el('login').handlers.submit({preventDefault(){}});
  assert.equal(r.next().pathname,'/black-flag/owner.html');
  assert.equal(r.next().searchParams.get('project'),'ikes-wood-signs');
  assert.equal(r.next().hash,'');
});
test('Each branded owner sign-in shows only the requested business before login',async()=>{
  const destinations = [
    ["ikes-wood-signs", "Ike's Wood Signs"],
    ["bf-p-f92f87e8ec44", "Legacy Plumbing"],
    ["bor-north-richmond", "Signal Restoration"],
    ["beccas-bloom-shop", "Becca's Bloom Shop"],
    ["bf-p-fc2816b8254a4845", "VoyageKeeper Recovery Test"],
    ["mugshot-after-dark", "Mugs After Dark"],
    ["grizzly-bear", "Grizzly Bear"]
  ];
  for (const [project, name] of destinations) {
    const page=await run({query:'?project='+project});
    assert.equal(page.el('brandName').textContent,name);
    assert.equal(page.heading(),'Owner sign-in');
    assert.ok(page.el('brandMark').src);
    assert.equal(page.calls.length,0);
  }
});
test('Email request targets the shared callback, retains scoped destination, and never creates a user',async()=>{
  const r=await run({query:'?project=ike&view=vessel-billing'});
  r.el('email').value='owner@example.com';await r.el('emailLink').click();
  const [{url,init}]=r.calls;
  assert.equal(url.pathname,'/auth/v1/otp');
  assert.equal(url.searchParams.get('redirect_to'),home+'account-return.html?project=ike&view=vessel-billing');
  assert.equal(JSON.parse(init.body).create_user,false);
});
test('Pending can recheck, multiple assignments prompt, and single assignment skips picker',async()=>{
  const rows=[],r=await run({memberships:rows,saved:true});assert.equal(r.heading(),'Awaiting vessel assignment');
  rows.push('voyagekeeper');await r.buttons()[0].click();assert.equal(r.next().searchParams.get('project'),'voyagekeeper');
  const choices=await run({memberships:['vk','ike','ike'],saved:true});assert.equal(choices.heading(),'My ships');
  assert.deepEqual(choices.buttons().map(b=>b.textContent),['ike','vk','Use another account']);
  choices.buttons()[0].click();assert.equal(choices.next().searchParams.get('project'),'ike');
});
test('Explicit scope survives sign-in and never opens another vessel on missing or revoked membership',async()=>{
  for(const rows of [['vk'],[]]){
    const r=await run({query:'?project=ike&view=vessel-billing',memberships:rows,saved:true});
    assert.equal(r.calls[0].url.searchParams.get('vessel.project_id'),'eq.ike');
    assert.equal(r.heading(),'Awaiting vessel assignment');assert.equal(r.next(),undefined);
  }
  const bad=await run({query:'?project=ike&project=vk',saved:true});assert.equal(bad.calls.length,0);assert.equal(bad.next(),undefined);
});
test('Invitation and recovery sessions preserve flow type; stale email, unconfirmed identity and outages stay outside the vessel',async()=>{
  for(const type of ['invite','recovery']){
    const r=await run({query:'?project=ike&view=vessel-billing',fragment:'type='+type+'&token_hash=sample',memberships:['ike']});
    assert.equal(r.calls[0].url.pathname,'/auth/v1/verify');assert.equal(r.session().flow_type,type);
    assert.equal(r.next().searchParams.get('view'),'vessel-billing');assert.equal(r.next().hash,'');
  }
  for(const opts of [{fragment:'error=denied'},{fragment:'code=old'},{fragment:'type=invite&token_hash=bad',verifyError:true},{fragment:'access_token=test',confirmed:false}]){
    const r=await run({...opts,memberships:['ike'],saved:true});assert.equal(r.next(),undefined);assert.equal(r.session(),null);
    assert.ok(!r.calls.some(c=>c.url.pathname.includes('memberships')));
  }
  const down=await run({saved:true,serverError:503});assert.equal(down.heading(),'Vessel access could not be checked');
  const retry=await run({memberships:['ike','vk'],saved:true});await retry.buttons().at(-1).click();assert.equal(retry.heading(),'Owner entrance');assert.equal(retry.session(),null);
});
