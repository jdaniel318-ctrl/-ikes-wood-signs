'use strict';
const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const cart=JSON.parse(fs.readFileSync(__dirname+'/brassline.ship.json'));
assert.equal(cart.edition,18);
const runtime=vm.createContext({Image:class {}});
for(const id of ['rules','cabinet-model','bonus-model','canopy-swing']){
  vm.runInContext(cart.player.match(new RegExp('<script id="'+id+'">([\\s\\S]*?)</script>'))[1],runtime);
}
const {sample,crossing,pointAt,zone}=vm.runInContext('CanopySwing',runtime);
const bonus=vm.runInContext('BrassBonus',runtime);
function near(a,b,tolerance=1e-8){assert(Math.abs(a-b)<tolerance, a+' vs '+b);}
for(let round=1;round<=3;round++){
  const half=2.06-(round-1)*.115;
  const forward=sample(half*.5,round), back=sample(half*1.5,round), apex=sample(half,round);
  near(forward.x,back.x);near(forward.y,back.y);near(forward.vx,-back.vx);
  assert(crossing(forward).x-forward.x>.20);assert(crossing(back).x-back.x<-.20);
  near(crossing(apex).x,apex.x);
  const landings=[];
  for(let i=0;i<600;i++){
    const t=i*half/300, s=sample(t,round), a=sample(t-.00001,round), b=sample(t+.00001,round);
    near((b.x-a.x)/.00002,s.vx);near((b.y-a.y)/.00002,s.vy);
    const impact=crossing(s), end=pointAt(s,impact.time);
    near(end.x,impact.x);near(end.y,.76);near(pointAt(s,0).y,s.y);
    assert(pointAt(s,impact.time-.00001).y<.76);
    near((pointAt(s,.00001).x-s.x)/.00001,s.vx);
    near((pointAt(s,.00001).y-pointAt(s,-.00001).y)/.00002,s.vy);
    landings.push(impact.position);
  }
  const width=16-2*round;
  for(let target=42;target<=90;target++){
    assert(landings.some(p=>zone(p,target,width)==='gold'));
    assert(landings.some(p=>zone(p,target,width)==='green'));
    assert(landings.some(p=>zone(p,target,width)==='miss'));
  }
}
const training=bonus.begin(bonus.practiceVine());
for(const [position,delta] of [[75.5,25],[86.4,10],[-32.8,0]]){
  bonus.wave(training,()=>.68);assert.equal(training.target,75);
  const old=training.points;assert(bonus.take(training,position));
  assert.equal(training.points-old,delta);assert(!bonus.take(training,position));
}
assert(bonus.finish(training));assert(!bonus.finish(training,true));
console.log('PASS release velocity continuity, 1800 flights, 147 target/round combinations, practice awards.');
