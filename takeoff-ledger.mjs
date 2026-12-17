import {outline} from './takeoff-boundaries.mjs?v=r35';
import {quantities} from './takeoff-model.mjs';
import {streetLedger, savedScopes, siteScale, systemReport} from './takeoff-atlas-math.mjs?v=ledger29';

export const labels={walk:'Sidewalks & ramps',pave:'Asphalt',curb:'Curb & gutter',water:'Water',sanitary:'Sanitary',storm:'Storm'};
export const units={walk:'LF',pave:'SF',curb:'LF',water:'LF',sanitary:'LF',storm:'LF'};
export const utilityPages={water:6,sanitary:7,storm:8};
export const pendingStreet='Street to verify';
const sum=(items,read)=>items.reduce((v,x)=>v+read(x),0);
const distance=(pts)=>pts.slice(1).reduce((v,p,i)=>v+Math.hypot(p[0]-pts[i][0],p[1]-pts[i][1]),0);
const norm=s=>String(s||'').toLowerCase().trim();
const copper=n=>Math.round(n*100);
function newBook(scope){
 return {scope,rows:new Map(),features:[],checks:[],pipes:[],total:null,basis:'Pending',unit:units[scope]};
}
function row(book,name){
 name=name||pendingStreet;
 if(!book.rows.has(name))book.rows.set(name,{name,qty:0,sf:0,ea:0,extra:0});
 return book.rows.get(name);
}
function add(book,name,value,feature){
 row(book,name).qty+=value;
 if(feature?.points?.length)book.features.push({...feature,street:name,scope:book.scope});
}
function check(book,kind,title,body,sheets=[],street='',id=''){
 book.checks.push({kind,title,body,sheets,street,id});
}
// Round once at job level, then allocate the last cents to rows with largest remainders.
function reconcile(rows,field,target){
 const sorted=rows.map(r=>({r,c:Math.floor(r[field]*100+1e-8),raw:r[field]*100}));
 let delta=copper(target)-sum(sorted,x=>x.c);
 sorted.sort((a,b)=>(b.raw-b.c)-(a.raw-a.c)||a.r.name.localeCompare(b.r.name));
 for(let i=0;i<sorted.length;i++) sorted[i].r[field]=(sorted[i].c+(i<delta?1:0))/100;
}
const verifiedScale=s=>s&&(s.scale==null||Math.abs(s.scale-siteScale)<1e-8);
export function makeBooks(project,summary,basis,concrete){
 const data=basis?.data,pages=basis?.pages||new Map(),get=n=>basis?.sources.get(n);
 const books=Object.fromEntries(Object.keys(labels).map(k=>[k,newBook(k)]));
 const manual=savedScopes(project,pages),walk=books.walk;
 const ledger=streetLedger(summary,pages,data,basis?.templates);
 const rampStreet=new Map();
 function streetFor(m){
  const v=String(m.street||m.tag||'').trim(),known=ledger.rows.find(r=>norm(r.name)===norm(v))?.name||data?.sections.find(r=>norm(r.street)===norm(v))?.street;
  return known||(m.street&&String(m.street).trim())||(/^(?:[\p{L}\p{N}.'’-]+ )+(?:street|drive|lane|court|terrace|road|way|avenue|boulevard|circle|place)$/iu.test(v)?v:pendingStreet);
 }
 for(const r of ledger.rows){
  if(r.lf||r.sf){const v=row(walk,r.name==='Street to review'?pendingStreet:r.name);v.qty+=r.lf;v.sf+=r.sf;}
 }
 for(const f of ledger.features){
  const street=(f.street||f.streets?.[0])||pendingStreet;
  const name=street==='Street to review'?pendingStreet:street;
  walk.features.push({...f,scope:'walk',street:name,kind:f.category==='ramp'?'point':'line'});
 }
 const rampAt=new Map(walk.features.filter(f=>f.category==='ramp').map(f=>[JSON.stringify([project.sheets.indexOf(f.s),f.points]),f.street]));
 for(const {s,m,category,q} of summary.records){
  if(category!=='ramp'||q.EA==null)continue;
  const pageIndex=project.sheets.indexOf(s),owner=rampAt.get(JSON.stringify([pageIndex,m.points]))||pendingStreet;
  row(walk,owner).ea+=q.EA;
  rampStreet.set(pageIndex+'|'+String(m.tag||'').split('|')[0].trim(),owner);
 }
 for(const {s,m,category,q} of summary.records){
  if(category==='extra'&&q.SF!=null&&concrete?.combined!=null){
   const owner=rampStreet.get(project.sheets.indexOf(s)+'|'+String(m.tag||'').split('|')[0].trim())||pendingStreet;
   row(walk,owner).extra+=q.SF;
  }
 }
 if(summary.records.length){walk.coverage='Sidewalk length and area come from saved traces. Each shared ramp counts once in the job.';walk.total=summary.totals.walkLF??null;walk.area=summary.totals.walkSF??null;walk.ramps=summary.totals.rampEA??null;walk.basis='Measured';}
 if(data?.rampCounts){
  for(const [key,count] of Object.entries(data.rampCounts)){
   const s=get(+key);if(!s)continue;
   const saved=summary.records.filter(r=>pages.get(r.s)===+key&&r.category==='ramp').reduce((n,r)=>n+(r.q.EA||0),0);
   const reference=basis.templates?.[data.walkKeys[+key===4?0:1]];
   if(reference){
    const original=reference.marks.filter(m=>m.category==='walk').map(m=>quantities(m,reference.scale));
    const entries=summary.records.filter(r=>pages.get(r.s)===+key&&r.category==='walk');
    for(const u of ['LF','SF']){
     const expected=sum(original,q=>q[u]||0),measured=sum(entries,r=>r.q[u]||0);
     if(entries.length&&copper(measured)!==copper(expected))check(walk,'review','Sidewalk '+u+' on C-'+key,'Saved '+measured.toFixed(2)+' '+u+' · reference trace '+expected.toFixed(2)+' '+u+'. Check coverage, width and drawing scale.',[+key]);
    }
   }
   if(saved!==count)check(walk,'review','Ramp count on C-'+key,'Saved '+saved+' EA · drawing '+count+' CG-12 callouts.',[+key]);
  }
 }
 for(const k of ['pave','curb']){
  const b=books[k],valid=[4,5].filter(n=>verifiedScale(get(n)));
  for(const n of [4,5])if(get(n)&&!valid.includes(n))check(b,'coverage','Check C-'+n+' scale','The saved scale differs from the printed layout scale. Its reference geometry is excluded from the estimate.',[n]);
  for(const f of data?.roadFeatures||[])if(f.scope===k&&valid.includes(f.page)){
   add(b,f.street,f.value,{...f,...outline(f),world:true,kind:k==='pave'?'area':'line',s:get(f.page)});
  }
  if(b.rows.size){
   b.basis=valid.length===2?'Plan estimate':'Partial estimate';
   const method=k==='pave'?'Area inside the pavement edges':'Length along the plotted backs of curb';
   b.coverage=method+' on '+valid.map(n=>'C-'+n).join(' and ')+'. Drawing overlap is counted once. Intersections are apportioned at the street entrances. An independent job '+b.unit+' schedule total is unavailable for comparison.';
   if(valid.length<2)check(b,'coverage','Layout coverage is partial','A matching C-4 and C-5 at their printed scales are needed for the job estimate.',valid);
   if(valid.includes(4)){
    const part=b.features.find(f=>f.turnaroundSF);
    const note=k==='curb'?'The measured curb follows the approach. Confirm where the curb ends and whether the temporary turnaround needs additional curb.':
      part?'Includes approximately '+part.turnaroundSF.toLocaleString('en-US',{minimumFractionDigits:2})+' SF inside the turnaround paving outline. The estimate flags only this area. Confirm the surface and limits on C-4.':
      'The gross layout includes the Zelkova turnaround. Confirm its surfacing. The street remains flagged until the limits are known.';
    check(b,'review','Temporary turnaround',note,[4],'Zelkova Drive');
   }
   if(k==='pave'&&get(3)){
    check(b,'review','Hackberry pavement section','C-3 names Hackberry Court. C-4 labels Hackberry Drive. The material estimate uses the Court section provisionally.',[3,4],'Hackberry Drive');
   }
  }
 }
 for(const k of Object.keys(utilityPages)){
  const b=books[k],page=utilityPages[k];if(!get(page))continue;
  const report=systemReport(data,k);b.total=report.total;b.basis='Plan schedule';b.report=report;
  if(k==='water'){
   for(const entry of report.rows){
    const size=parseInt(entry.label,10),traces=(data.waterTraces||[]).filter(f=>f.size===size);
    const sheets=[...new Set([page,...traces.map(f=>f.p)])],missing=sheets.filter(n=>!get(n));
    // Registered trace vertices are already transformed into C-3 coordinates.
    // If one source is unavailable, do not distribute the whole schedule over a partial trace.
    const lengths=traces.map(f=>f.points?.length>=2?distance(f.points)*100/72:0);
    const traced=sum(lengths,n=>n);
    if(!traced||missing.length||!lengths.every(n=>Number.isFinite(n)&&n>0)){
     entry.traceLF=null;
     add(b,pendingStreet,entry.lf);
     check(b,'coverage',size+' in main · street allocation pending','The layout coverage for this pipe size is incomplete.'+(missing.length?' Check '+missing.map(n=>'C-'+n).join(' and ')+'.':''),sheets.filter(get));continue;
    }
    entry.traceLF=copper(traced)/100;
    traces.forEach((f,i)=>{
     const allocated=entry.lf*lengths[i]/traced;
     add(b,f.street,allocated,{...f,kind:'line',world:true,page:f.p,s:get(f.p),allocated,traceLF:lengths[i]});
    });
    const delta=(copper(traced)-copper(entry.lf))/100;
    if(delta)check(b,'review',size+' in water main · trace differs','Layout trace '+traced.toFixed(2)+' LF · C-6 schedule '+entry.lf.toFixed(2)+' LF · difference '+(delta>0?'+':'')+delta.toFixed(2)+' LF. Street estimates divide the scheduled footage in proportion to the traced lengths.',sheets);
   }
   b.coverage='C-6 sets the job total. Street shares use the mapped length of each pipe size.'+(b.rows.has(pendingStreet)?' Some street allocations are pending.':'');
  }else{
   for(const r of report.pipes){
    const prof=data.profiles[k]?.[r.id],p=prof&&get(prof.p)?prof:null;
    const onPlan=r.planPages.some(get);
    const assigned=r.streetBasis==='Profile'?Boolean(p):onPlan;
    const street=assigned?r.street:pendingStreet;
    const marker=r.points?.length&&onPlan?{points:r.points,world:true,kind:r.points.length===1?'point':'line',id:r.id,pages:r.planPages,page:r.planPages.find(get)}:null;
    add(b,street,r.lf,marker);
    const issues=[];
    if(p){
     if(copper(p.lf)!==copper(r.lf))issues.push('length');
     if(p.slope!=null&&r.slope!=null&&Number(p.slope)!==Number(r.slope))issues.push('slope');
     if(p.inverts&&r.inverts&&p.inverts.some((v,i)=>copper(v)!==copper(r.inverts[i])))issues.push('end elevations');
     const mat=p.material.toUpperCase(),schedule=r.material.toUpperCase();
     const diam=mat.match(/(\d+(?:\.\d+)?)\s*"/);
     if(mat.includes('???'))issues.push('profile size missing');
     else if(diam&&Number(diam[1])!==Number(r.size))issues.push('size');
     if(schedule.includes('HERCP')&&!mat.includes('HERC'))issues.push('elliptical section to confirm');
     if(schedule.includes('VERIFY'))issues.push('schedule material class incomplete');
     if((/PVC/.test(schedule)!==/PVC/.test(mat))||(/D\.I\.|DUCTILE/.test(schedule)!==/D\.I\.|DUCTILE/.test(mat)))issues.push('material');
     const classOf=v=>v.match(/(?:CLASS|CL)\s*([IVX]+|\d+)/)?.[1];
     if(classOf(schedule)&&classOf(mat)&&classOf(schedule)!==classOf(mat))issues.push('class');
     if(issues.length)check(b,'review','Run '+r.id+' · '+issues.join(', '),'C-'+page+' lists '+r.lf.toFixed(2)+' LF, '+r.material+'. C-'+p.p+' shows '+p.lf.toFixed(2)+' LF, '+p.material+'.',[page,p.p],street,r.id);
    }
    b.pipes.push({...r,street,streetBasis:assigned?r.streetBasis:pendingStreet,profile:p,issues,status:!p?'Schedule only':issues.length?'Review':'Checked'});
   }
   const checked=b.pipes.filter(x=>x.profile);
   b.coverage=checked.length+' of '+report.pipes.length+' scheduled runs have a comparable profile. '+(report.pipes.length-checked.length)+' are schedule only.';
  }
 }
 for(const [k,b] of Object.entries(books)){
  const marks=manual[k];
  if(marks){
   b.manual=marks;
   for(const f of marks.features){
    const label=String(f.m.runId||f.m.tag||'').trim().replace(/^(?:(?:storm|sanitary)\s+)?run\s*#?\s*/i,'');
    const pipe=b.pipes.find(r=>norm(r.id)===norm(label));
    if(pipe&&copper(f.value)!==copper(pipe.lf)){
     check(b,'review','Run '+pipe.id+' · measured length differs','Saved trace '+f.value.toFixed(2)+' LF · schedule '+pipe.lf.toFixed(2)+' LF. Confirm the trace covers this entire run.',[utilityPages[k]],pipe.street,pipe.id);
    }
   }
   if(!b.rows.size&&b.total==null){
    for(const f of marks.features)add(b,streetFor(f.m),f.value,{s:f.s,points:f.m.points,value:f.value,kind:k==='pave'?'area':'line',m:f.m,page:pages.get(f.s)});
    b.basis='Saved measurements';b.coverage='Total of saved measurements. Site coverage needs review.';
   }else b.coverage=(b.coverage||'')+' Saved checks are listed separately to avoid counting the same work twice.';
  }
  if(b.rows.size&&b.total==null&&k!=='walk')b.total=sum([...b.rows.values()],r=>r.qty);
  if(b.rows.has(pendingStreet)){
   check(b,'coverage','Street assignment needed','The job total includes quantities awaiting a confirmed street.',[],pendingStreet);
  }
  const rows=[...b.rows.values()];if(rows.length&&b.total!=null)reconcile(rows,'qty',b.total);
  if(k==='walk'&&rows.length&&b.area!=null)reconcile(rows,'sf',b.area);
  if(k==='walk'&&rows.length&&concrete?.combined!=null)reconcile(rows,'extra',concrete.net);
  if(b.total!=null)b.total=copper(b.total)/100;
  b.rows=new Map(rows.sort((a,b)=> (a.name===pendingStreet)-(b.name===pendingStreet)||b.qty-a.qty||a.name.localeCompare(b.name)).map(r=>[r.name,r]));
 }
 return books;
}
