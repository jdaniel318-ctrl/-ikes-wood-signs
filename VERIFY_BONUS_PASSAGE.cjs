'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const cartridge=JSON.parse(fs.readFileSync(__dirname+'/brassline.ship.json'));
const scripts=new Map([...cartridge.player.matchAll(/<script id="([^"]+)">([\s\S]*?)<\/script>/g)].map(m=>[m[1],m[2]]));
const ctx=vm.createContext({Image:class{}});
for(const name of ['rules','cabinet-model','bonus-model','canopy-swing','signature-bonus'])vm.runInContext(scripts.get(name),ctx);
const {B,C,S,V}=vm.runInContext('({B:BrassBonus,C:ReelCabinet,S:SignatureBonus,V:CanopySwing})',ctx);
assert(cartridge.edition>=19);assert.equal(B.practice('other'),null);
const ids=Object.keys(ctx.BrasslineRules.games);
assert.deepEqual([...Object.keys(S.scenes),'jungle'].sort(),ids.slice().sort());
for(const id of ids){
  const live=C.create(id),initial=C.balance(live),p=B.practice(id),session=B.begin(p);
  assert.equal(session.title,B.themes[id].titles[2]);
  assert.equal(B.begin(p),null);
  for(const [offset,expected] of [[0,25],[.58,10],[4,0]]){
    B.wave(session,()=>.55);assert(!B.impact(session,NaN));
    const before=session.points;
    assert(B.impact(session,session.target+session.width*offset));
    assert.equal(session.points-before,expected);assert(!B.impact(session,session.target));
  }
  assert(B.finish(session));assert(!B.finish(session));assert.equal(C.balance(live),initial);
  assert.equal(session.points,35);
}
// Execute actual animation/input handlers with a deterministic clock and canvas drawing context.
const noop=()=>{};
const gradient=()=>({addColorStop:noop});
const context=new Proxy({createLinearGradient:gradient,createRadialGradient:gradient},{get:(o,k)=>k in o?o[k]:noop});
const frameTable=new Map();let handle=0,now=0;
function frame(){const callbacks=[...frameTable.values()];frameTable.clear();for(const cb of callbacks)cb(now);now+=1000/120;}
const make=tag=>({tag,clientWidth:1024,clientHeight:640,style:{},children:[],setAttribute:noop,focus:noop,getContext:()=>context,append(...children){this.children.push(...children);}});
Object.assign(ctx,{document:{hidden:false,createElement:make},devicePixelRatio:1,Path2D:class{},ResizeObserver:class{observe(){}disconnect(){}},
  requestAnimationFrame:cb=>{frameTable.set(++handle,cb);return handle;},cancelAnimationFrame:id=>frameTable.delete(id)});
for(const id of Object.keys(S.scenes)){
  for(const reduced of [false,true]){
    for(const roundNo of [1,2,3]){
      const r={round:roundNo,s:{id},phase:'choose',width:12,target:75};
      const samples=[];
      // Try a set of release times across a cycle, with early taps and delayed taps.
      for(let sample=0;sample<=48;sample++){
        const root=make('main');let paused=false;
        const values=[];const stage=S.mount(root,r,{matches:reduced},()=>paused,i=>values.push(i));
        const key=root.children.find(e=>e.tag==='button');
        if(id==='train'){key.onclick();assert.equal(key.textContent,'Strike');}
        if(id==='harbor'){const input=root.children[2].children[0];input.value=sample*100/48;input.oninput();}
        const speed=(.26+.028*roundNo)*(reduced?.70:1);
        for(let n=0;n<=Math.round(sample/48/speed*120);n++)frame();
        key.onclick();key.onclick();paused=true;
        for(let n=0;n<90;n++)frame();
        assert.deepEqual(values,[]);paused=false;
        for(let n=0;n<95;n++)frame();
        assert.equal(values.length,1);assert(Number.isFinite(values[0]));samples.push(values[0]);
        stage.close();assert.equal(frameTable.size,0);
      }
      for(const outcome of ['green','gold','miss'])assert(samples.some(x=>V.zone(x,75,12)===outcome),[id,roundNo,reduced,outcome].join(' '));
    }
  }
}
console.log('PASS six isolated practice entries, exact-once banking, five interactive scenes, 1470 timed inputs, pause, reduced motion, and three possible results.');
// The landing chime uses the shared opt-in audio switch and respects visibility.
(async()=>{
  const notes=[];
  const param=()=>({setValueAtTime:noop,exponentialRampToValueAtTime:noop});
  class Audio {
    state='suspended';currentTime=0;
    async resume(){this.state='running';}
    createOscillator(){const o={frequency:param(),connect:noop,start(){notes.push(o.frequency.value);},stop:noop,disconnect:noop};return o;}
    createGain(){return {gain:param(),connect:noop,disconnect:noop};}
  }
  const audio=vm.createContext({AudioContext:Audio,document:{hidden:false}});
  vm.runInContext(scripts.get('sound'),audio);
  const sound=audio.CabinetSound;
  sound.sound('gold');assert.deepEqual(notes,[]);
  assert(await sound.toggle());notes.length=0;sound.sound('gold');assert.deepEqual(notes,[880,1318.51,1760]);
  notes.length=0;audio.document.hidden=true;sound.sound('gold');assert.deepEqual(notes,[]);
  audio.document.hidden=false;assert.equal(await sound.toggle(),false);
  sound.sound('gold');assert.deepEqual(notes,[]);console.log('PASS gold chime, mute, and hidden-stage suppression.');
})().catch(e=>{console.error(e);process.exitCode=1;});
