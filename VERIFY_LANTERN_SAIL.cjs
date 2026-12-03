'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
const realm={};realm.window=realm;vm.createContext(realm);
for(const name of ['art','wind','race','film','game'])vm.runInContext(read('lantern-sail-'+name+'.js'),realm);
const art=realm.LanternSailArt, Race=realm.LanternSailRace, model=Race.model;
assert(art.contains(.5,.5));assert(!art.contains(.001,.001));assert(art.starterDino().length>4);
function play(boost,steer){
  const run=realm.LanternSailFilm.record();
  model.start(0,(type,data)=>{if(type==='finish')run.finish=data;if(type==='gust')run.gustTime=model.state.clock;},()=>.5);
  assert.equal(model.gust(),false);model.pause();model.tick(1);assert.equal(model.state.clock,0);model.resume();
  for(let i=0;i<5000&&!run.finish;i++){
    model.tick(1/60);
    if(boost && i===840){assert(model.gust());assert(!model.gust());}
    if(steer)model.drag(Math.sin(i/115)*.75);
    run.capture();
  }
  run.capture(true);assert(run.finish.time>20);assert(run.finish.rank>=1&&run.finish.rank<=3);
  assert.equal(run.frames.at(-1).racers[0].s,1200);
  assert(run.frames.length>500);assert.equal(run.frames[0].racers[0].s,0);
  assert.equal(realm.LanternSailFilm.at(run,1e6),run.frames.at(-1));return run;
}
const a=play(true,true),b=play(false,false);
assert.notEqual(a.finish.time,b.finish.time);assert.equal(b.gustTime,null);assert(a.gustTime>0);
const loader=read('lantern-sail-loader.js');
for(const [,name,pin] of loader.matchAll(/"(lantern-sail[^"]+?\.(?:css|js))": "(sha384-[^"]+)"/g)){
  assert.equal('sha384-'+crypto.createHash('sha384').update(read(name)).digest('base64'),pin);
}
assert(read('index.html').includes('id="lantern-sail-launch"'));
assert(JSON.parse(read('regatta-player.json')).document.includes('id="lantern-sail-entry"'));
assert(read('captain.js').includes("case 'regatta:lantern-sail'"));
assert(read('lantern-sail-game.js').includes("new Worker('./fleet-studio-worker.js')"));
console.log('PASS sail stamp, both launches, SRI, pause, single gust, steerable outcome and individual replay recording.');
