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
async function run({query='', fragment='type=invite&access_token=sample', memberships=[], status=200, verifyStatus=200, confirmed=true}={}) {
  const calls = [], buttons = [], elements = {};
  const location = new URL(home+'account-return.html'+query+'#'+fragment);
  let next = null, sanitized=false;
  location.replace = url=>{next=new URL(url);};
  const document = {
    getElementById(id){return elements[id] ||= {replaceChildren(){buttons.length=0;}, append(b){buttons.push(b);}};},
    createElement(){return {addEventListener(_,fn){this.click=fn;}};}
  };
  const fetch = async (url, init) => {
    assert.ok(sanitized);
    const parsed = new URL(url); calls.push(parsed.pathname);
    if(parsed.pathname==='/auth/v1/verify')return {ok:verifyStatus===200,status:verifyStatus,json:async()=>({access_token:'sample'})};
    assert.equal(init.headers.Authorization,'Bearer sample');
    if(parsed.pathname==='/auth/v1/user')return {ok:status===200,status,json:async()=>({id:'test-owner',email_confirmed_at:confirmed ? '2026-11-30' : null})};
    assert.equal(parsed.pathname,'/rest/v1/fleet_memberships');
    assert.equal(parsed.searchParams.get('user_id'),'eq.test-owner');
    assert.equal(parsed.searchParams.get('role'),'eq.project_owner');
    assert.equal(parsed.searchParams.get('active'),'eq.true');assert.equal(parsed.searchParams.get('revoked_at'),'is.null');
    return {ok:true,json:async()=>memberships.map(id=>({vessel:{project_id:id,display_name:id}}))};
  };
  await vm.runInNewContext(landing,{document,URL,URLSearchParams,AbortSignal,location,fetch,history:{replaceState:()=>{sanitized=true;}}});
  return {calls,buttons,heading:()=>elements.heading.textContent,next:()=>next};
}
test('No assignment stays pending; a later read opens the assigned vessel',async()=>{
 const memberships=[];const r=await run({memberships});assert.equal(r.heading(),'Awaiting vessel assignment');
 assert.equal(r.next(),null);memberships.push('voyagekeeper');await r.buttons[0].click();
 assert.equal(r.next().pathname,'/black-flag/owner.html');assert.equal(r.next().searchParams.get('project'),'voyagekeeper');
});
test('Multiple assignments require a choice; explicit scope never falls back to another vessel',async()=>{
 const r=await run({memberships:['a','b']});assert.equal(r.heading(),'Choose your vessel');r.buttons[1].click();assert.equal(r.next().searchParams.get('project'),'b');
 const other=await run({query:'?project=vk',memberships:['a']});assert.equal(other.heading(),'Awaiting vessel assignment');assert.equal(other.next(),null);
});
test('Typed invite hashes resolve, invalid links never open a workspace, and errors can be retried',async()=>{
 const r=await run({fragment:'type=invite&token_hash=sample',memberships:['vk'],query:'?view=vessel-billing'});assert.equal(r.calls[0],'/auth/v1/verify');assert.equal(r.next().searchParams.get('view'),'vessel-billing');
 for(const c of [{fragment:'error=denied'},{confirmed:false},{fragment:'code=old'},{status:401},{fragment:'token_hash=sample&type=invite',verifyStatus:403}]) {
   const bad=await run(c);assert.equal(bad.next(),null);assert.equal(bad.heading(),'Open a fresh sign-in link');assert.ok(!bad.calls.includes('/rest/v1/fleet_memberships'));
 }
 const down=await run({status:503});assert.equal(down.heading(),'Vessel access could not be checked');
});
