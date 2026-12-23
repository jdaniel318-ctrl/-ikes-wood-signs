import {rebuild} from './takeoff-irrigation-tune.mjs?v=r84';
// Search the screened sites from the physical solver. A replacement uses
// a priced spray arc at the configured full-circle rate. Throw alone never
// earns a flow reduction. Also try narrower sectors inside an existing fan.
function pool(c,base){
 const options=c.spares.slice();
 for(const h of base.heads){
  for(let arc=90;arc<h.arc;arc+=90){
   const flow=Math.round(arc*c.s.flow/360*1e6)/1e6;
   for(let d=0;d<=(h.arc===360?345:h.arc-arc);d+=15)
    options.push({...h,angle:(h.angle+d)%360,arc,flow});
  }
 }
 return options;
}
const distance=(a,b)=>(a.x-b.x)**2+(a.y-b.y)**2;
// Patch indices are local to the original seed, never the newly selected
// valve count. Keep a site and arc witness so a changed pool fails closed.
export function replay(c,base,changes,tools){
 const close=tools.tooClose;
 if(!base||!Array.isArray(changes)||!changes.length||changes.length>base.heads.length)return;
 const catalog=pool(c,base),heads=base.heads.slice();
 let last=-1;
 for(const item of changes){
  if(!Array.isArray(item)||!item.every(Number.isInteger))return;
  const [n,k,i,arc]=item;
  if(n<=last||n>=heads.length)return;
  last=n;
  if(k===-1&&item.length===2){heads[n]=null;continue;}
  if(k===-2){
   const test=rebuild(c,heads[n],item,tools);
   if(!test)return;
   heads[n]=test;continue;
  }
  const test=catalog[k];
  if(item.length!==6||!test||test.i!==i||test.arc!==arc||test.radius*4!==item[4]||
    Math.round(test.angle*1e6)!==item[5]||test.flow>heads[n].flow||distance(test,heads[n])>225)return;
  heads[n]=test;
 }
 const chosen=heads.filter(Boolean);
 if(!chosen.length||chosen.some((a,i)=>chosen.some((b,j)=>j<i&&close(a,b))))return;
 return chosen;
}

// Estimate what each head contributes by taking it out of the working
// raster. Credit new single and double reach separately. Keep a spatial
// budget for displaced double reach, even if total overlap improves.
export function refits(c,base,metrics,limit,close,cap,goal){
 const catalog=pool(c,base),{hits,samples,total,footprint}=metrics;
 const heads=base.heads.slice(),original=hits.slice(),picks=new Map(),out=[];
 const shiftLimit=Math.floor(.025*total),lossLimit=Math.floor(.006*total);
 let dry=metrics.dry,multi=metrics.multi,shift=0,cached=0,work=0;
 const maxMoves=10,cache=new Map(),sparse=new Map();
 const order=heads.map((_,i)=>i).reverse();
 const active=()=>heads.filter(Boolean);
 const demand=()=>active().reduce((t,h)=>t+h.flow,0);
 // Try larger improvements first on lots that force the average upward.
 // Three-zone offsets are equally useful on smaller lots near a break.
 const needed=Math.ceil((demand()-1e-7)/cap);
 const deep=needed>goal||demand()-(needed-1)*cap<=c.s.flow*1.5;
 function improve(k,reduce){
  const h=heads[k];
  if(!h||picks.has(k)||picks.size>=maxMoves||work>9000000)return;
  let one=0,two=0,lost=0;
  for(const j of samples[k]){
   if(--hits[j]===0)one++;
   else if(hits[j]===1){two++;if(original[j]>=2)lost++;}
  }
  const minWet=one-Math.min(limit-dry,lossLimit),minMulti=two+base.plan.multi-multi;
  let best;
  const inspect=(index,test,spray,wet,twice,restore)=>{
   const loss=one-wet,delta=twice-two,moved=lost-restore;
   if(wet<minWet||twice<minMulti||shift+moved>shiftLimit)return;
   const dist=test?Math.sqrt(distance(test,h)):0;
   const cost=loss+(.34*moved)-(.63*delta)+dist*2;
   const saving=h.flow-(test?.flow||0);
   if(!reduce&&cost>=-Math.max(15,total*.0005))return;
   const score=(saving/c.s.flow)*total*.06-cost;
   if(!best||score>best.score)best={score,test,index,spray,loss,delta,moved};
  };
  if(reduce&&minWet<=0&&minMulti<=0)inspect(-1,null,[],0,0,0);
  for(let m=0;m<catalog.length;m++){
   const test=catalog[m];
   if(test===h||(reduce?test.flow>=h.flow:test.flow!==h.flow))continue;
   const d=distance(test,h);
   if(d>(reduce?Math.min(15,h.radius*.95):Math.min(9,h.radius*.65))**2)continue;
   const r=test.radius*2/c.g.step;
   if(Math.PI*r*r*test.arc/360+4*r+3<Math.max(0,minMulti)+Math.max(0,minWet))continue;
   if(heads.some(p=>p&&p!==h&&close(test,p,.58)))continue;
   let spray=cache.get(m);
   if(!spray){
    let coarse=sparse.get(m);
    if(!coarse){coarse=footprint(test,false,5);sparse.set(m,coarse);}
    let wet=0,twice=0;
    for(let a=0;a<coarse.length;a++){
     const j=coarse[a];
     if(!hits[j])wet++;else if(hits[j]===1)twice++;
    }
    if(wet*25+85<minWet*.72||twice*25+85<minMulti*.72)continue;
    if(cached>1800000)continue;
    spray=Uint32Array.from(footprint(test));cache.set(m,spray);cached+=spray.length;
   }
   if((work+=spray.length)>9000000)break;
   let wet=0,twice=0,restore=0;
   for(let a=0;a<spray.length;a++){
    const j=spray[a];
    if(!hits[j])wet++;
    else if(hits[j]===1){twice++;if(original[j]>=2)restore++;}
   }
   inspect(m,test,spray,wet,twice,restore);
  }
  if(best){
   const {test,index,spray,loss,delta,moved}=best;
   heads[k]=test;samples[k]=spray;dry+=loss;multi+=delta;shift+=moved;
   picks.set(k,test?[k,index,test.i,test.arc,test.radius*4,Math.round(test.angle*1e6)]:[k,-1]);
  }
  for(const j of samples[k])hits[j]++;
 }
 function save(){
  if(!picks.size||picks.size===out.at(-1)?.moves.length)return;
  const moves=[...picks.values()].sort((a,b)=>a[0]-b[0]);
  out.push({heads:active(),moves,shiftedOverlap:shift>0});
 }
 for(const k of order)improve(k,true);
 save();
 if(deep){
  // Recover dry or double-covered edge cells first, then use the added
  // margin to test lower-flow nozzles elsewhere on this same lot.
  const prior=demand();
  for(const k of order)improve(k,false);
  for(const k of order)improve(k,true);
  if(demand()<prior-1e-7||!out.length)save();
 }
 return out;
}

// Preserve the seed index through a trim or repair. This also handles a
// fresh comparison against a previously approved, already edited layout.
export function bySeed(c,heads,recipe){
 const omitted=new Set((recipe?.edit===5?recipe.moves:[]).filter(x=>x[1]===-1).map(x=>x[0]));
 const result=new Map();
 let index=0;
 for(const h of heads){
  while(omitted.has(index))index++;
  result.set(recipe?.edit===1?c.heads.indexOf(h):index,h);index++;
 }
 return result;
}
export function changesFrom(original,next){
 const changes={added:0,removed:0,moved:0,nozzles:0};
 for(const [i,h] of next){
  const a=original.get(i);
  if(!a){changes.added++;continue;}
  if(a.i!==h.i)changes.moved++;
  if(h.arc!==a.arc||h.radius!==a.radius||h.angle!==a.angle)changes.nozzles++;
 }
 changes.removed=original.size-next.size+changes.added;
 return Object.values(changes).some(Boolean)?changes:null;
}
