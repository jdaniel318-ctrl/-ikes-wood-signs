'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const file=n=>fs.readFileSync(__dirname+'/'+n);
const body=file('brassline.ship.json'),pack=JSON.parse(body),h=pack.player;
assert.equal(pack.edition,17);assert(body.length<=2_000_000);
const digest=crypto.createHash('sha256').update(body).digest('hex');
assert(file('fun_program.js').toString().includes(digest));
const asset=JSON.parse(file('DEPLOYMENT_MANIFEST.json')).lazy_program_assets['brassline.ship.json'];
assert.equal(asset.sha256,digest);assert.equal(asset.bytes,body.length);
const scripts=new Map([...h.matchAll(/<script id="([^"]+)">([\s\S]*?)<\/script>/g)].map(m=>[m[1],m[2]]));
for(const code of scripts.values())new vm.Script(code);
const ctx=vm.createContext({Image:class{}});
for(const id of ['rules','cabinet-model','bonus-model','canopy-swing'])vm.runInContext(scripts.get(id),ctx);
const {B,C,V}=vm.runInContext('({B:BrassBonus,C:ReelCabinet,V:CanopySwing})',ctx);
const live=C.create('jungle'),initial=C.balance(live),practice=B.practiceVine();
const training=B.begin(practice);assert.equal(B.begin(practice),null);
for(let i=0;i<3;i++){B.wave(training,()=>.5);B.take(training,training.target);}
assert(B.finish(training));assert.equal(training.points,75);assert.equal(C.balance(live),initial);assert.equal(live.lastBonusWin,null);
live.nextLevel=3;C.paidSpin(live);
Object.assign(live,{phase:'settled',win:30,outcome:'landed'});const choices=[.02,.92];assert(B.earn(live,()=>choices.shift()));
assert(B.ready(live,'dial'));const actual=B.begin(live);const oldBalance=C.balance(live);
for(const shift of [0,7,-7]){B.wave(actual,()=>.6);const target=actual.target,width=actual.width;
 for(let i=0;i<=100;i++)assert.equal(V.zone(i,target,width),Math.abs(i-target)<=width/3?'gold':Math.abs(i-target)<=width?'green':'miss');
 assert(B.take(actual,target+shift));assert(!B.take(actual,target+shift));}
assert(B.finish(actual));assert(!B.finish(actual,true));assert.equal(actual.points,135);assert.equal(live.lastBonusWin+live.win,165);assert.equal(C.balance(live),oldBalance+135);
assert.match(scripts.get('bonus-games'),/You earned a bonus!/);assert.match(scripts.get('game'),/bonusFlare/);
console.log('PASS Canopy Gold · cartridge identity, 303 landing samples, isolated practice, 75 + 30 + 30, exactly one bonus award.');
