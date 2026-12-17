import {haulDefaults,haulVolumes,haulRows} from './takeoff-haul.mjs?v=r38';
// Grid cell fields: column, row, existing/proposed in hundredths ft, clipped
// hundredths SF, pavement hundredths CF, nearest corridor, quality, walk hundredths CF.
// A dense cell (0) and a perimeter/sparse cell (1) can contribute. A gap (2) never does.
import {siteBalance} from './takeoff-site.mjs?v=r38';
export const planId='79e7c4c6a3be020392b53315f69afba1c068beffaccfc9760ab4b92dc363bfa9';
export const required=[3,4,5,8,9,10,13,14,17,21,22,23,24];
export function gradeMatch(basis){
 if(!basis||basis.gradeHash!==planId||required.some(n=>basis.blocked?.has(n)))return false;
 const index=basis.sources.get(9)?.source;
 return index!=null&&required.every(n=>{
   const s=basis.sources.get(n);
   return s&&s.source===index&&s.page===n;
 });
}
export const defaults=()=>({...haulDefaults(),subgrade:true,usable:100,yield:100,strip:0,dense:false});
export function verifyGrid(g){
 if(g.plan!==planId||g.step!==5||!(g.w>0&&g.h>0&&g.w<1000&&g.h<1000)||JSON.stringify(g.labels)!==JSON.stringify(['Hackberry Drive','Cypress Court','Catalpa Terrace','Zelkova Drive','Roberson Street'])||g.cells.length<39000)throw Error('Check the grade grid release.');
 const seen=new Set();
 let area=0;
 for(const r of g.cells){
  const [x,y,eg,fg,sf,road,zone,q,walk]=r;
  if(r.length!==9||!r.every(Number.isSafeInteger)||x<0||y<0||x>=g.w||y>=g.h||eg<11000||fg<11000||eg>18000||fg>18000||sf<=0||sf>2500||road<0||walk<0||road+walk>sf+1||zone<0||zone>=5||q<0||q>2||seen.has(y*g.w+x))throw Error('Invalid grade comparison cell.');
  seen.add(y*g.w+x);area+=sf;
 }
 if(Math.abs(area/100-1005090)>8)throw Error('Unexpected comparison area.');
 return g;
}
export const included=(cell,o)=>cell[7]===0||(!o.dense&&cell[7]===1);
export function delta(cell,o){
 const [,,eg,fg,sf,road,,,walk]=cell;
 return (fg-eg)/100-(o.subgrade?(road+walk)/sf:0)+o.strip/12;
}
function totals(){return {area:0,cut:0,fill:0,road:0,walk:0,cutArea:0,fillArea:0}}
export function compare(g,o){
 if(typeof o.subgrade!=='boolean'||typeof o.dense!=='boolean'||!Number.isFinite(o.strip)||o.strip<0||o.strip>36)throw Error('Enter 0–36 inches of stripping.');
 const job=totals(),zones=g.labels.map(totals);
 let gap=0,sparse=0,count=0;
 for(const cell of g.cells){
  const area=cell[4]/100;
  if(cell[7]===1)sparse+=area;
  if(cell[7]===2)gap+=area;
  if(!included(cell,o))continue;
  count++;
  const volume=area*delta(cell,o)/27;
  for(const target of [job,zones[cell[6]]]){
   target.area+=area;target.road+=cell[5]/2700;target.walk+=cell[8]/2700;
   if(volume<0){target.cut-=volume;target.cutArea+=area;}
   if(volume>0){target.fill+=volume;target.fillArea+=area;}
  }
 }
 const b=siteBalance({method:'direct',cut:job.cut,fill:job.fill,usable:o.usable,yield:o.yield});
 const net=job.fill-job.cut;
 const strip=job.area*o.strip/324;
 return {...haulVolumes(b,o),...job,count,net,strip,finishNet:net+(o.subgrade?job.road+job.walk:0)-strip,netSub:net-(o.subgrade?0:job.road+job.walk)-strip,
  reused:b.reused,importCY:b.importCY,exportCY:b.exportCY,zones,gap,sparse};
}
export function gradeCSV(g,o,m){
 const row=(...args)=>args.map(n=>'"'+String(n).replaceAll('"','""')+'"').join(',');
 const csv=[row('Berkley · Berkeley Estates Section Three','Preliminary planning only','C-8–10, C-13/14, C-17, C-21–23','SHA-256',g.plan),
 row('Surface',o.subgrade?'Subgrade, C-3 to C-5 and C-24':'Finish grade','Usable %',o.usable,'Compacted yield %',o.yield,'Strip in',o.strip,'Sparse included',!o.dense),
 ...haulRows(o,m).map(r=>row(...r)),
 row('Cut bank CY','Fill compacted on site CY','Reuse compacted CY','Shortfall after compaction CY','Surplus bank CY','Strip held on site CY','Area SF','Gap SF','Sparse SF'),
 row(...[m.cut,m.fill,m.reused,m.importCY,m.exportCY,m.strip,m.area,m.gap,m.sparse].map(n=>n.toFixed(2))),
 row('Excludes pads, unsuitable undercut and utility trenches. Outgoing assumes all unusable and surplus cut leaves. Confirm actual loose conversion and payloads.'),
 row('Street areas assigned by proximity. Earthwork moves across areas before calculating imports and exports.'),
 row('Nearest street','Area SF','Cut CY','Fill CY','Fill less cut CY'),
 ...m.zones.map((s,i)=>row(g.labels[i],s.area.toFixed(2),s.cut.toFixed(2),s.fill.toFixed(2),(s.fill-s.cut).toFixed(2))),
 row('Grid origin','C-9 PDF top left, x right, y down, sheet points, 72 points per 50 ft. Box centers may lie outside clipped cells.'),
 row('Column','Row','Center X pt','Center Y pt','Nearest street','Area SF','Quality','Included','Existing ft','Proposed finish ft','Section CF','Earth change ft','Cut CY','Fill CY')];
 for(const cell of g.cells){
  const [x,y,eg,fg,sf,r,z,q,w]=cell,inc=included(cell,o),v=delta(cell,o)*sf/2700;
  csv.push(row(x,y,(g.origin[0]+(x+.5)*7.2).toFixed(2),(g.origin[1]+(y+.5)*7.2).toFixed(2),g.labels[z],(sf/100).toFixed(2),['Interpolated','Edge or sparse','Gap'][q],inc?'yes':'no',
   q===2?'':(eg/100).toFixed(2),q===2?'':(fg/100).toFixed(2),((r+w)/100).toFixed(2),
   inc?delta(cell,o).toFixed(5):'',inc?Math.max(0,-v).toFixed(5):'',inc?Math.max(0,v).toFixed(5):''));
 }
 return '\uFEFF'+csv.join('\r\n');
}
