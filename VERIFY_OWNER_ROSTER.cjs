'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const deck = fs.readFileSync('captain.js','utf8');
const block = deck.slice(deck.indexOf("    const billingPanel = byId('admiralVesselBilling')"),deck.indexOf("    byId('admiralDeckRunReadiness').onclick"));
function node(){
  return {hidden:false,children:[],attrs:{},textContent:'',replaceChildren(...nodes){this.children=nodes;},append(n){this.children.push(n);},
    setAttribute(k,v){this.attrs[k]=v;},getClientRects(){return this.hidden?[]:[{}];}};
}
function mount(read,authenticated=true,setPin) {
  const elements=new Map(),events={},copied=[];
  const byId=id=>{if(!elements.has(id))elements.set(id,node());return elements.get(id);};
  byId('governOwnerAccess').hidden=true;byId('admiralVesselBilling').hidden=true;
  const status={reusable:authenticated,startedAt:42};
  const window={DarkSkyAdmiralSession:{status:()=>status},DarkSkyReadOwnerRoster:read, DarkSkySetHarborPin:setPin,
    addEventListener:(k,f)=>events[k]=f,BlackFlagVesselBilling:{mount:()=>()=>{}}};
  vm.runInNewContext(block,{window,deck:node(),byId,document:{createElement:node},URL,location:{href:'https://example.org/fleet/index.html'},
    navigator:{clipboard:{writeText:async u=>{copied.push(u);}}},MutationObserver:class{observe(){}}});
  return {byId,events,copied,status,open:()=>byId('governOwnerButton').onclick(),rows:()=>byId('admiralOwnerRows').children};
}
const tick=()=>new Promise(done=>setImmediate(done));
const rows=[{project_id:'ike',vessel:'Ike’s',owner_state:'owner_assigned',owners:[{email:'owner@example.invalid',confirmed:true,primary:true}],invitation_state:null}];
test('The Admiral roster is loaded on demand, gives a scope-only link and clears on leave',async()=>{
  let reads=0;const r=mount(async()=>{reads++;return rows;});
  assert.equal(reads,0);r.open();await tick();assert.equal(reads,1);
  const [row]=r.rows();assert.match(row.children[1].textContent,/Primary owner.*Email verified/);
  assert.match(row.children[2].textContent,/No vessel invitation recorded/);
  await row.children[3].onclick();assert.deepEqual(r.copied,['https://example.org/fleet/owners.html?project=ike']);
  r.byId('governReadinessButton').onclick();assert.equal(r.rows().length,0);
});
test('Expired Admiral access and late network responses cannot populate the roster',async()=>{
 let reads=0;const closed=mount(async()=>{reads++;return rows;},false);closed.open();assert.equal(reads,0);
 let finish;const r=mount(()=>new Promise(done=>finish=done));r.open();r.status.reusable=false;r.events['darksky:admiral-session-ended']();
 finish(rows);await tick();assert.equal(r.rows().length,0);assert.ok(r.byId('governOwnerAccess').hidden);
});
test('The database roster is read only, Admiral gated and not executable by anonymous clients',()=>{
 const sql=fs.readFileSync('OWNER_ACCESS_ROSTER.sql','utf8');
 assert.match(sql,/a\.user_id = \(select auth\.uid\(\)\).*a\.authority_role = 'admiral'/);
 assert.match(sql,/and a\.active and a\.revoked_at is null/);
 assert.match(sql,/t\.vessel_id = v\.id/);
 assert.match(sql,/m\.vessel_id = v\.id and m\.role = 'project_owner' and m\.active and m\.revoked_at is null/);
 assert.match(sql,/language sql stable security invoker/);
 assert.match(sql,/revoke all on function public\.admiral_read_owner_roster\(\) from public, anon, authenticated/);
 const billing=fs.readFileSync('VESSEL_SANDBOX_BILLING.sql','utf8').split('function public.owner_read_sandbox_billing')[1].split('$function$')[0];
 assert.match(billing,/m\.user_id=auth\.uid\(\) and m\.vessel_id=v\.id/);
 assert.match(billing,/bf_sandbox_billing\.accounts a where a\.vessel_id=scope/);
});

test('The Admiral sets a four-digit PIN once, and closing the panel clears pending form state',async()=>{
  let calls=0, complete;
  const r=mount(async()=>[],true,pin=>{
    assert.equal(pin,'0112');calls++;
    return new Promise(resolve=>{complete=resolve;});
  });
  r.open();
  const settings=r.byId('admiralHarborSettings'),pin=r.byId('admiralHarborPin'),confirm=r.byId('admiralHarborConfirm');
  const submit=()=>r.byId('admiralHarborPinForm').onsubmit({preventDefault(){}});
  settings.open=true;pin.value='0112';confirm.value='1234';
  await submit();assert.equal(calls,0);
  confirm.value=pin.value;
  const first=submit();await submit();
  assert.equal(calls,1);assert.equal(pin.value,'');assert.equal(confirm.value,'');
  r.byId('governReadinessButton').onclick();
  complete({status:'saved'});await first;
  assert.equal(settings.open,false);assert.equal(r.byId('admiralHarborStatus').textContent,'');
  assert.equal(r.byId('admiralHarborSave').disabled,false);
});
test('An expired or hidden Admiral workspace cannot submit the Harbor PIN',async()=>{
  let calls=0;const r=mount(async()=>[],true,async()=>{calls++;return {status:'saved'};});
  const submit=()=>r.byId('admiralHarborPinForm').onsubmit({preventDefault(){}});
  r.byId('admiralHarborSettings').open=true;r.byId('admiralHarborPin').value=r.byId('admiralHarborConfirm').value='0294';
  await submit();assert.equal(calls,0);
  r.open();r.byId('admiralHarborSettings').open=true;
  r.status.reusable=false;r.byId('admiralHarborPin').value=r.byId('admiralHarborConfirm').value='0294';
  await submit();assert.equal(calls,0);
});
