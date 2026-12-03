'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const path=require('node:path'), crypto=require('node:crypto');
const read=n=>fs.readFileSync(path.join(__dirname,n),'utf8');
const realm={};realm.window=realm;vm.createContext(realm);
vm.runInContext(read('fleet-replay.js'),realm);
const clock=realm.FleetReplay.clock(2,.5);
clock.play();clock.tick(100);assert.equal(clock.tick(1100),.5);
clock.pause();clock.tick(3000);assert.equal(clock.time,.5);clock.play();clock.tick(4100);clock.tick(7100);
assert(clock.ended&&!clock.running);clock.play();assert.equal(clock.time,0);
vm.runInContext(read('lantern-sail-wind.js'),realm);
assert.equal(realm.LanternWind.gustStrength(2.9),0);assert.equal(realm.LanternWind.gustStrength(0),0);assert(realm.LanternWind.gustStrength(2)>.99);
for(const f of ['race','film'])vm.runInContext(read('lantern-sail-'+f+'.js'),realm);
const F=realm.LanternSailFilm;
function finish(gap,lateral,rivalTime=null){
  const frames=[];
  for(let i=0;i<=60;i++){
    const clock=34+i/10,s=1200-(40-clock)*29;
    frames.push({clock,racers:[{id:0,s,x:lateral*Math.sin(i/8),v:29,done:i===60?40:null},
      {id:1,s:Math.min(1200,s-gap),x:.3,v:29,done:rivalTime},{id:2,s:s-92,x:-.3,v:27,done:null}]});
  }
  return {frames,finish:{time:40,rank:rivalTime?2:1}};
}
assert.equal(F.highlight(finish(80,.9)).title,'The victory sweep');
assert.equal(F.highlight(finish(6,0)).view.rival,1);
assert.equal(F.highlight(finish(80,0)).title,'First across!');
assert.equal(F.highlight(finish(0,0,36)).title,'Second across!');
const html=JSON.parse(read('fleet-arcade.ship.json')).player;
assert(html.includes(read('fleet-replay.js')));
const loader=read('lantern-sail-loader.js');
assert(loader.includes('sha384-'+crypto.createHash('sha384').update(read('fleet-replay.js')).digest('base64')));
const text=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x=>x[1]).find(s=>s.includes('function createNinth('));
const key='return {update,draw,input(id,down){\n      if(!down||';
const moduleText=text.replace(key,'return {read:()=>({phase,age,pitch,play,call,feedback,occupied,runs,outs,strikes}),update,draw,input(id,down){\n      if(!down||');assert.notEqual(text,moduleText);
function testPitch(side,location,height,offset=0,opening=null){
 const seq=[.55,.55,.5];
 function pickPitch(){seq.push(.02,side,.99,location,height);}
 if(opening==='twoOut')for(let n=0;n<3;n++)seq.push(.02,.55,.99,0,.5);
 pickPitch();
 const math=Object.create(Math);math.random=()=>seq.length?seq.shift():.55;
 const env={Math:math,Image:class{},window:{games:{}}};vm.runInNewContext(moduleText,env);
 let film=null;
 const game=env.window.games.sluggers.create({hud(){},tone(){},controls(){},end(){},replay(value){film=value;},hideReplay(){film=null;}},3);
 const state=game.read;
 function until(fn){for(let n=0;n<4800&&!fn(state());n++)game.update(1/240);assert(fn(state()),JSON.stringify(state()));}
 function take(){until(s=>s.phase==='pitch');until(s=>s.phase!=='pitch');}
 take();if(opening==='twoOut'){take();take();take();}
 until(s=>s.phase==='pitch');until(s=>s.age>=(1+offset)*s.pitch.speed-.12);game.input('swing',true);
 until(s=>s.phase!=='pitch');return {state,until,game,film:()=>film};
}


for(const [offset,action,runs,outs,offer] of [[.055,'swing',3,1,true],[.10,'swing',2,2,true],[.10,'power',2,1,false]]){
 const a=testPitch(.9,.2,.45,offset);a.until(s=>s.phase==='decision');a.game.input(action,true);
 a.until(s=>s.phase==='call');
 const initial=a.state();assert.equal(initial.runs,runs);assert.equal(initial.outs,outs);
 const shot=a.film();assert.equal(Boolean(shot),offer);
 if(offer){
   assert.equal(shot.label,'Replay at home');const texts=[];
   const ctx=new Proxy({fillText(str){texts.push(str);},measureText(){return {width:20};},createRadialGradient(){return {addColorStop(){}};},createLinearGradient(){return {addColorStop(){}};}},
      {get(obj,key){return key in obj?obj[key]:()=>{};}});
   shot.draw(ctx,0);assert(!texts.some(t=>t==='SAFE AT HOME'||t==='OUT AT HOME'));
   shot.draw(ctx,shot.duration);assert(texts.includes(runs===3?'SAFE AT HOME':'OUT AT HOME'));
   assert.equal(a.state().runs,runs);assert.equal(a.state().outs,outs);
 }
}
console.log('PASS replay clock and pins, cloth pressure, three finish edits, and live safe/out/hold outcomes with read-only replay.');
const original=JSON.parse(fs.readFileSync(path.join(__dirname,'brassline.ship.json'),'utf8'));
assert.equal(original.edition,16);
assert.equal(JSON.parse(read('fleet-arcade.ship.json')).edition,20);
const slots=original.player;
const source=id=>slots.split('<script id="'+id+'">')[1].split('</script>')[0];
const cabinetRealm=vm.createContext({});
for(const id of ['rules','cabinet-model','bonus-model'])vm.runInContext(source(id),cabinetRealm);
const C=cabinetRealm.ReelCabinet, R=cabinetRealm.BrasslineRules;
for(const id of Object.keys(R.games)){
  for(const bet of [1,2,3]){
    const s=C.create(id);s.nextLevel=bet;
    const strips=C.stripsFor(id);let i=0;
    C.paidSpin(s,()=>{const b=strips[i++];return (b.indexOf('J')+.5)/b.length;});
    assert.equal(s.phase,'spinning');C.stop(s);C.land(s);
    assert.equal(s.win,bet*R.award(id,['J','J','J']));assert.equal(C.balance(s),500-10*bet+s.win);
  }
}
assert.equal(Object.keys(R.games).length,6);
const lesson=C.create('vault',0);C.paidSpin(lesson);C.stop(lesson);C.land(lesson);
const before=R.line(lesson.board).join('');
assert.equal(lesson.phase,'nudge');C.nudge(lesson,{reel:1,dir:'up'});
assert.equal(lesson.phase,'settled');assert(lesson.win>0);const after=R.line(lesson.board,lesson.move).join('');
assert.equal(before[0]+before[2],after[0]+after[2]);assert.notEqual(before[1],after[1]);
assert.equal(before,'HAH');assert.equal(after,'HHH');assert.equal(lesson.win,10);
assert.equal(lesson.wagered,0);assert(slots.includes('id="tryBar"')&&slots.includes('id="nudgeProof"'));
console.log('PASS six cabinets and three stakes, isolated practice, original before-and-after BAR alignment.');
