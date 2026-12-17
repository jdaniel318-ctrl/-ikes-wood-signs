import {distance, quantities} from './takeoff-model.mjs';
export const siteScale=50/72;
export const validNumber=n=>Number.isFinite(n)&&n>0;
export const sum=(values)=>values.reduce((total,n)=>total+n,0);
export function sampleFor(sheet,data){
 if(!sheet || (sheet.scale!=null&&Math.abs(sheet.scale-siteScale)>1e-8))return null;
 const area=quantities({mode:'area',points:data.pavement},siteScale).SF;
 const sides=data.curbs.map(points=>quantities({mode:'line',points},siteScale).LF);
 return {area,sides,curb:sum(sides)};
}
export function courseAmount(area,inches,density){
 if(!validNumber(area)||!validNumber(inches))return null;
 const cubicFeet=area*inches/12;
 return {cy:cubicFeet/27,tons:validNumber(density)?cubicFeet*density/2000:null};
}
export function systemReport(data,system){
 if(system==='water'){
  const rows=data.water.filter(row=>row[2]==='LF').map(([label,lf])=>({label,lf}));
  return {rows,total:sum(rows.map(r=>r.lf)),extras:data.water.filter(row=>row[2]==='EA')};
 }
 const pipes=data[system],groups=new Map();
 for(const p of pipes){
  const label=system==='storm'&&p.material.includes('HERCP')?p.material:p.size+'″ '+p.material;
  groups.set(label,(groups.get(label)||0)+Math.round(p.lf*100));
 }
 const rows=[...groups].map(([label,cents])=>({label,lf:cents/100}));
 return {rows,total:sum([...groups.values()])/100,pipes};
}
// The split station is the closest point on the measured walk to the corner ramp.
// Using distances along the trace assigns every interval exactly once.
function splitStation(points,cumulative,target){
 let best=Infinity,station=0;
 for(let i=1;i<points.length;i++){
  const [x,y]=points[i-1],dx=points[i][0]-x,dy=points[i][1]-y,span=cumulative[i]-cumulative[i-1];
  if(span===0)continue;
  const t=Math.max(0,Math.min(1,((target[0]-x)*dx+(target[1]-y)*dy)/(span*span)));
  const error=Math.hypot(x+t*dx-target[0],y+t*dy-target[1]);
  if(error<best){best=error;station=cumulative[i-1]+t*span;}
 }
 return station;
}
function declaredStreet(m){
 const direct=String(m.street||'').trim();
 if(direct)return direct;
 const tag=String(m.tag||'').trim();
 return /^(?:[\p{L}\p{N}.’'-]+ )+(?:street|drive|lane|court|terrace|way|road|boulevard|avenue|place|circle)$/iu.test(tag)?tag:'Street to review';
}
function portion(points,cum,from,to){
 const section=[];
 for(let i=1;i<points.length;i++){
  const start=Math.max(from,cum[i-1]),end=Math.min(to,cum[i]),span=cum[i]-cum[i-1];
  if(end<=start||span<=0)continue;
  const pointAt=s=>points[i-1].map((a,k)=>a+(points[i][k]-a)*(s-cum[i-1])/span);
  if(!section.length)section.push(pointAt(start));section.push(pointAt(end));
 }
 return section;
}
const geometry=m=>JSON.stringify(m.points);
const compiled=new WeakMap();
function templateIndex(template,routes){
 if(compiled.has(template))return compiled.get(template);
 const walks=new Map(),ramps=new Map(),anchors=new Map();
 for(const m of template.marks.filter(m=>m.category==='ramp')){
  const [id,intersection]=m.tag.split(' | ');
  anchors.set(id,m.points[0]);ramps.set(geometry(m),intersection.split(' / '));
 }
 template.marks.filter(m=>m.category==='walk').forEach((m,i)=>{
  const cum=[0];m.points.slice(1).forEach((p,j)=>cum.push(cum[j]+distance(p,m.points[j])));
  const [ids,names]=routes[i],cuts=[0,...ids.map(id=>splitStation(m.points,cum,anchors.get(id))),cum.at(-1)];
  walks.set(geometry(m),names.map((street,j)=>({street:street==='North tie-in'?'Tie-ins to verify':street,points:portion(m.points,cum,cuts[j],cuts[j+1])})));
 });
 const index={walks,ramps};compiled.set(template,index);return index;
}
export function streetLedger(summary,pages,data,templates){
 const rows=new Map(),features=[];
 const get=name=>{if(!rows.has(name))rows.set(name,{name,lf:0,sf:0,ramps:0,sheets:new Set()});return rows.get(name);};
 for(const {s,m,category,q} of summary.records){
  const page=pages.get(s),i=page===4?0:page===5?1:-1;
  const template=i>=0&&templates?.[data.walkKeys[i]];
  const index=template?templateIndex(template,data.routes[i]):null;
  if(category==='walk'){
   const pieces=index?.walks.get(geometry(m));
   if(!pieces||!['strip','line'].includes(m.mode)){
    const r=get(declaredStreet(m));r.lf+=q.LF||0;r.sf+=q.SF||0;r.sheets.add(s);
    features.push({s,page,category,points:m.points,street:r.name,mode:m.mode});continue;
   }
   for(const {street,points} of pieces){
    const r=get(street),measured=quantities({...m,points},s.scale);
    r.lf+=measured.LF;r.sf+=measured.SF||0;r.sheets.add(s);
    features.push({s,page,category,points,street,mode:m.mode});
   }
  }else if(category==='ramp'&&m.mode==='count'){
   const streets=index?.ramps.get(geometry(m))||[declaredStreet(m)];
   for(const name of streets){const r=get(name);r.ramps+=q.EA;r.sheets.add(s);}
   features.push({s,page,category,points:m.points,streets});
  }
 }
 return {rows:[...rows.values()].sort((a,b)=>b.lf-a.lf),features};
}
const extraItems=new Map([['road pavement','pave'],['curb and gutter','curb'],['water main','water'],['sanitary sewer main','sanitary'],['storm drain pipe','storm']]);
export function savedScopes(project,pages){
 const result={},seen=new Map();
 for(const s of project.sheets)for(const m of s.marks){
  const scope=extraItems.get(project.items[m.item]?.name?.trim().toLowerCase()),unit=scope==='pave'?'SF':'LF';
  if(!scope||!validNumber(s.scale))continue;
  const n=quantities(m,s.scale)[unit];if(n==null)continue;
  const page=pages?.get(s),key=JSON.stringify([page,scope,m.mode,m.points,m.width,m.depth,s.scale]);
  if(page&&seen.has(key)&&seen.get(key)!==s)continue;
  if(page)seen.set(key,s);
  const item=result[scope]??={value:0,unit,features:[]};item.value+=n;item.features.push({s,m,value:n});
 }
 return result;
}

export function scheduledFootprints(paving,sections){
 const normalized=s=>String(s??'').trim().toLowerCase();
 const footprints=(paving?.features||[]).map(f=>{
  // An exact street label or an estimator's explicit section selection is required.
  const label=f.m.takeoffSection??f.m.tag;
  const section=sections.find(row=>normalized(row.street)===normalized(label));
  return {...f,section};
 });
 const covered=footprints.filter(f=>f.section),pending=sum(footprints.filter(f=>!f.section).map(f=>f.value));
 const courses=covered.length?[0,1,2].map(i=>sum(covered.map(f=>courseAmount(f.value,f.section.depths[i])?.cy||0))):null;
 return {footprints,courses,pending,area:sum(covered.map(f=>f.value))};
}
