import {haulVolumes,haulRows} from './takeoff-haul.mjs?v=r41';
// Rows in the linked plan register partition a clipped cell by actual surface.
// -1 pavement, -2 walk, 0 other, 1–82 numbered lots. Mixed cells use pairs
// of [surface id, hundredths SF]. No area or section volume is counted twice.
import {included,delta} from './takeoff-grade-model.mjs?v=r41';
import {siteBalance} from './takeoff-site.mjs?v=r41';
export function checkLand(g){
 const valid=id=>Number.isInteger(id)&&id>=-2&&id<=82;
 if(g.land?.length!==g.cells.length||Object.keys(g.lotShapes||{}).length!==82)throw Error('Lot coverage missing.');
 for(let i=1;i<=82;i++){
  const s=g.lotShapes[i];
  if(!(s?.a>0&&s.p?.length>=4&&s.p.every(v=>v.length===2&&v.every(Number.isFinite))))throw Error('Check lot '+i);
 }
 g.land.forEach((r,i)=>{
   const c=g.cells[i];
   if(Number.isInteger(r)&&valid(r)&&(!c[5]||r===-1)&&(!c[8]||r===-2))return;
   if(!Array.isArray(r)||!r.length||r.length%2)throw Error('Check parcel map.');
   let t=0;const seen=new Set();
   for(let p=0;p<r.length;p+=2){
    if(!valid(r[p])||seen.has(r[p])||!Number.isInteger(r[p+1])||r[p+1]<=0)throw Error('Check split area.');
    t+=r[p+1];seen.add(r[p]);
   }
   if(c[4]!==t||(c[5]&&!seen.has(-1))||(c[8]&&!seen.has(-2)))throw Error('Area mismatch at '+i);
 });
 return g;
}
const blank=id=>({id,area:0,net:0,sparse:0,existing:0,finish:0,deep:0,fillArea:0,rows:[]});
export function analyze(g,o,m,zone){
 if(!Number.isInteger(zone)||zone< -1||zone>4)throw Error('Choose a valid street.');
 const scope=zone<0?m:m.zones[zone];
 const lots=new Map(),works=[blank(0),blank(-1),blank(-2),blank('lots')];
 let part=0;
 for(let i=0;i<g.cells.length;i++){
  const c=g.cells[i];
  if(!included(c,o)||(zone!==-1&&c[6]!==zone))continue;
  const terms=g.land[i],frags=typeof terms==='number'?[terms,c[4]]:terms;
  const dz=(c[3]-c[2])/100+o.strip/12;
  const cellPos=Math.max(0,delta(c,o)*c[4]/100);
  let lotSF=0;
  for(let j=0;j<frags.length;j+=2)if(frags[j]>0)lotSF+=frags[j+1]/100;
  // Cap potential reductions at both finished positive lift and modeled cell fill.
  const cap=Math.max(0,Math.min((c[3]-c[2])/100,lotSF?cellPos/lotSF:0));
  for(let j=0;j<frags.length;j+=2){
   const id=frags[j],area=frags[j+1]/100;
   const section=id===-1?c[5]:id===-2?c[8]:0;
   const v=(dz*area-(o.subgrade?section/100:0))/27;
   const a=works[id>0?3:-id];
   a.area+=area;a.net+=v;
   if(c[7])a.sparse+=area;
   if(id<=0)continue;
   let s=lots.get(id);
   if(!s){s=blank(id);lots.set(id,s);}
   s.area+=area;s.existing+=c[2]*area/100;s.finish+=c[3]*area/100;s.net+=v;
   if(c[7])s.sparse+=area;
   if(dz>=4)s.deep+=area;
   if(cap>0){s.fillArea+=area;s.rows.push([area,cap]);}
  }
 }
 const byLot=[...lots.values()].sort((a,b)=>b.net-a.net||a.id-b.id);
 for(const s of byLot){
  s.existing/=s.area;s.finish/=s.area;s.full=g.lotShapes[s.id].a;
  if(s.area>s.full+1)throw Error('Check lot footprint.');
  part+=s.net;
 }
 const amount=key=>works.reduce((t,x)=>t+x[key],0);
 if(Math.abs(amount('net')-(scope.fill-scope.cut))>.001||Math.abs(amount('area')-scope.area)>.01||Math.abs(part-works[3].net)>.001)throw Error('Lot breakdown needs review.');
 return {scope,byLot,works,zone};
}
export function trial(o,m,rows,inches){
 if(!Number.isFinite(inches)||inches<0||inches>12)throw Error('Select up to 12 in.');
 let reduction=0;
 for(const s of rows)for(const [area,cap] of s.rows)reduction+=area*Math.min(cap,inches/12)/27;
 const change=siteBalance({method:'direct',cut:m.cut,fill:Math.max(0,m.fill-reduction),usable:o.usable,yield:o.yield});
 const haul=haulVolumes(change,o);
 return {...haul,fewerLoads:m.inLoads-haul.inLoads,lessLoose:Math.max(0,m.inLCY-haul.inLCY),reduction,avoided:Math.max(0,m.importCY-change.importCY),...change};
}
export const surfaceNames=['Other ground','Pavement','Sidewalks','Numbered lots'];
export function exportBalance(g,o,m){
 const out=[];
 const row=(...args)=>out.push(args.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(','));
 const f=v=>v.toFixed(3);
 row('Berkley · R41','Modeled grades only','C-3 to C-5, C-8 to C-10, C-13/14, C-17, C-21 to C-24');
 row('Plan SHA-256',g.plan);
 row('Surface',o.subgrade?'Subgrade':'Finish grade','Strip in',o.strip,'Sparse included',!o.dense,'Usable %',o.usable,'Yield %',o.yield);
 haulRows(o,m).forEach(r=>row(...r));
 row('Net CY = fill less cut before reuse losses. Street sections partition the job. The whole-site section repeats their sum.');
 row('Lot shares exclude roads and walks. Blank or missing portions have no comparison. Other ground includes remaining land within the work limits.');
 row('Six-inch example reduces only modeled positive lot fill. No change to streets or drainage has been designed or approved.');
 for(const zone of [-1,0,1,2,3,4]){
  const d=analyze(g,o,m,zone);
  row(); row(zone===-1?'Whole site':g.labels[zone]+' · nearest street area','Area SF','Net CY');
  d.works.forEach((w,i)=>row(surfaceNames[i],f(w.area),f(w.net)));
  row('Total',f(d.scope.area),f(d.scope.fill-d.scope.cut));
  row('Lot','Compared SF','Lot SF','Existing avg ft','Finish avg ft','Net CY','Sparse SF','4+ feet fill SF','6 in less placed CY','6 in less loose delivery CY (lot alone)');
  for(const s of d.byLot)row(s.id,f(s.area),f(s.full),f(s.existing),f(s.finish),f(s.net),f(s.sparse),f(s.deep),f(trial(o,m,[s],6).reduction),f(trial(o,m,[s],6).lessLoose));
 }
 return '\uFEFF'+out.join('\r\n');
}
