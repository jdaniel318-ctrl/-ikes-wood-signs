// Local redesign for lots near another valve cut. A saved edit records the
// cell, direction and arc. Rebuild the throw from mapped barriers on replay.
const shifts=[[0,0]];
for(const n of [1,2,4])for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)if(x||y)shifts.push([x*n,y*n]);
const flow=(s,arc)=>Math.round(s.flow*arc/360*1e6)/1e6;
const far=(x,y,p)=>(x-p[0])**2+(y-p[1])**2>=6.25;
function site(c,h,i,tools){
 const {g,s,service}=c;
 if(g.turf[i]!==1||!Number.isFinite(service.network.cost[i]))return;
 const [x,y]=g.xy(i);
 if(!far(x,y,service.source)||!far(x,y,service.manifold)||tools.nearWall(g,x,y))return;
 if((x-h.x)**2+(y-h.y)**2>32*g.step*g.step+1e-7)return;
 const slices=tools.clearances(g,x,y,h.angle,s.radius);
 return {x,y,i,slices};
}
function spray(s,h,point,start,arc){
 let radius=s.radius;
 for(let j=0;j<arc/15;j++)radius=Math.min(radius,point.slices[(j+start)%24]);
 radius=Math.floor(radius*4)/4;
 if(radius<Math.max(2,Math.min(s.radius*.45,4)))return;
 return {x:point.x,y:point.y,i:point.i,angle:(h.angle+start*15)%360,radius,arc,flow:flow(s,arc)};
}
export function rebuild(c,h,item,tools){
 const [,,i,start,arc,throwQ,angle]=item;
 if(item.length!==7||start<0||start>=24||![90,180,270,360].includes(arc)||arc>h.arc)return;
 const point=site(c,h,i,tools);
 const result=point&&spray(c.s,h,point,start,arc);
 if(result&&result.radius*4===throwQ&&Math.round(result.angle*1e6)===angle)return result;
}

// Screen the nearby cells on a sparse grid, then evaluate the best trials
// with the exact same offset sod samples used for approval. Revisit sites
// after neighboring changes to allow a pair of moves to free one valve.
export function tune(c,base,metrics,limit,goal,tools){
 const {g,s}=c,{footprint,hits,total}=metrics;
 const samples=metrics.samples.slice();
 const heads=base.heads.slice(),before=hits.slice(),choices=[],used=new Map();
 let dry=metrics.dry,multi=metrics.multi,shift=0,work=0,mode=0,cached=0;
 const maxShift=Math.floor(.025*total),loss=Math.floor(.006*total);
 const demand=()=>heads.reduce((sum,h)=>sum+(h?.flow||0),0);
 const candidates=k=>{
  if(choices[k])return choices[k];
  const h=base.heads[k],pool=[];
  for(const [dx,dy] of shifts){
   const pt=site(c,h,h.i+dx+dy*g.cols,tools);
   if(!pt)continue;
   for(let arc=h.arc;arc>=90;arc-=90){
    if(arc===h.arc-270&&h.radius>14)continue;
    // Partial fans can rotate towards either edge of the old sector.
    for(let j=0;j<24;j++){
     if(arc===360&&j)break;
     if(h.arc<360&&j>(h.arc-arc)/15+3&&j<21)continue;
     const test=spray(s,h,pt,j,arc);
     if(!test||test.radius<h.radius*.58)continue;
     if(arc===h.arc&&h.i===pt.i&&j===0&&test.radius===h.radius)continue;
     if(arc===h.arc&&test.radius<h.radius*.92)continue;
     const cost=Math.hypot(dx,dy)*g.step;
     pool.push({test,cost,item:[k,-2,pt.i,j,arc,test.radius*4,Math.round(test.angle*1e6)]});
    }
   }
  }
  return choices[k]=pool;
 };
 // Keep the two meters independent. This lets one efficient nozzle gain
 // new overlap before a second, nearby arc can be made smaller.
 function adjust(k,cut,weight){
  const old=heads[k];
  if(!old||used.size>=(mode?20:14)&&!used.has(k)||work>=12000000)return;
  let one=0,two=0,lost=0;
  for(const j of samples[k]){
   if(--hits[j]===0)one++;
   else if(hits[j]===1){two++;if(before[j]>=2)lost++;}
  }
  const wetMin=one-Math.min(limit-dry,loss),doubleMin=two+base.plan.multi-multi;
  const minimum=Math.max(0,wetMin)+Math.max(0,doubleMin);
  const trial=[];
  if(cut&&wetMin<=0&&doubleMin<=0)trial.push({item:[k,-1],cost:0,test:null,points:[],estimate:Infinity});
  for(const t of candidates(k)){
   const h=t.test;
   if(cut?h.arc>=old.arc:h.arc!==old.arc)continue;
   if(t.item===used.get(k))continue;
   const r=h.radius*2/g.step;
   if(Math.PI*r*r*h.arc/360+4*r+4<minimum)continue;
   if(heads.some(p=>p&&p!==old&&tools.tooClose(h,p,.58)))continue;
   if(!t.coarse){
    if(cached>3000000)continue;
    t.coarse=Uint32Array.from(footprint(h,false,5));cached+=t.coarse.length;
   }
   const points=t.coarse;
   let wet=0,twice=0,kept=0;
   for(let a=0;a<points.length;a++){
    const j=points[a];
    if(hits[j]===0)wet++;
    else if(hits[j]===1){twice++;if(before[j]>=2)kept++;}
   }
   if(wet*25+130<wetMin*.76||twice*25+130<doubleMin*.76)continue;
   t.estimate=wet+weight*twice+.18*kept-.18*t.cost;
   trial.push(t);
  }
  trial.sort((a,b)=>b.estimate-a.estimate);
  let best,top=cut?-Infinity:Math.max(12,total*.00025);
  for(let i=0;i<Math.min(cut?18:10,trial.length);i++){
   const t=trial[i];
   let points=t.points;
   if(!points){
    points=Uint32Array.from(footprint(t.test));
    if(cached<=2900000){t.points=points;cached+=points.length;}
   }
   if((work+=points.length)>12000000)break;
   let wet=0,twice=0,kept=0;
   for(let a=0;a<points.length;a++){
    const j=points[a];
    if(hits[j]===0)wet++;
    else if(hits[j]===1){twice++;if(before[j]>=2)kept++;}
   }
   if(wet<wetMin||twice<doubleMin||shift+lost-kept>maxShift)continue;
   const benefit=wet-one+weight*(twice-two)+(mode===1?.65:mode===2?.2:.18)*(kept-lost)-t.cost*3+
    (old.flow-(t.test?.flow||0))*total*.025/s.flow;
   if(benefit>top){best={t,wet,twice,kept};top=benefit;}
  }
  if(best){
   const {t,wet,twice,kept}=best;
   dry+=one-wet;multi+=twice-two;shift+=lost-kept;
   heads[k]=t.test;samples[k]=t.points;used.set(k,t.item);
  }
  for(const j of samples[k])hits[j]++;
 }
 const order=heads.map((h,i)=>i).sort((a,b)=>heads[a].radius-heads[b].radius||b-a);
 // Start with an overlap-building pass. If it misses, reset the same
 // raster and try protecting dry edges first, then reducing flow first.
 // The cache is per lot. Never accept a trial on the sparse screen alone.
 for(mode=0;mode<3;mode++){
  if(mode){
   hits.set(before);used.clear();dry=metrics.dry;multi=metrics.multi;shift=0;
   heads.splice(0,heads.length,...base.heads);samples.splice(0,samples.length,...metrics.samples);
  }
  for(let pass=0;pass<(mode?3:2);pass++){
   if(mode===2&&!pass){
    for(const k of order)adjust(k,true,.23);
    if(demand()<=goal+1e-7)break;
   }
   for(const k of order){
    const weight=mode===1?.025:mode===2?.33:dry>=limit-total*.001?.4:1.45;
    adjust(k,false,weight);
   }
   for(const k of order){
    adjust(k,true,mode===1?.18:mode===2?.6:.85);
    if(demand()<=goal+1e-7)break;
   }
   if(demand()<=goal+1e-7)break;
  }
  if(demand()<=goal+1e-7||work>=12000000)break;
 }
 if(demand()>goal+1e-7)return;
 // Undo moves that are no longer needed after the last nozzle change.
 // Reduce unnecessary field changes without moving the flow target.
 for(const k of [...used.keys()].reverse()){
  const h=base.heads[k];
  if(!heads[k]||h.arc!==heads[k].arc||heads.some((p,i)=>p&&i!==k&&tools.tooClose(h,p,.58)))continue;
  let d=dry,m=multi,w=shift;
  for(const j of samples[k]){
   if(--hits[j]===0)d++;
   else if(hits[j]===1){m--;if(before[j]>=2)w++;}
  }
  for(const j of metrics.samples[k]){
   if(hits[j]===0)d--;
   else if(hits[j]===1){m++;if(before[j]>=2)w--;}
  }
  if(d<=limit&&m>=base.plan.multi&&w<=shift){
   heads[k]=h;samples[k]=metrics.samples[k];used.delete(k);dry=d;multi=m;shift=w;
  }
  for(const j of samples[k])hits[j]++;
 }
 const moves=[...used.values()].sort((a,b)=>a[0]-b[0]);
 return {heads:heads.filter(Boolean),moves,shiftedOverlap:shift>0};
}
