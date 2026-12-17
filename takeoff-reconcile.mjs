// All lengths below are integer hundredths of a foot. The two sides of a
// comparison always cover the same pipe sizes or run IDs. Missing ≠ zero.
const esc = v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const value = n=>Number.isFinite(n)?fmt.format(n/100)+' LF':'Unavailable';
const delta = n=>Number.isFinite(n)?(n>0?'+':'')+value(n):'—';
const lf = n=>Math.round(n*100);
const sum = (rows,key)=>rows.reduce((v,row)=>v+row[key],0);
const pages={water:6,sanitary:7,storm:8};
const names={water:'Water',sanitary:'Sanitary',storm:'Storm'};
const pending='Street to verify';
const unique=rows=>[...new Set(rows)];
const bySize=p=>/HERCP/i.test(p.material)?p.material:p.size+'″ '+p.material;
const runButton=(r,text)=>'<button type="button" data-run="'+esc(r.id)+'">'+esc(text)+'</button>';
const note=text=>'<p class="qa-note">'+esc(text)+'</p>';

// Split the job's rounded trace between streets without creating an extra
// hundredth on Roberson Street. Never change measured geometry or cost data.
function reconcile(rows,key,target){
 const ranked=rows.map(row=>{
  const exact=row[key]*100;
  row[key]=Math.floor(exact+1e-9);
  return {row,fraction:exact-row[key]};
 }).sort((a,b)=>b.fraction-a.fraction||a.row.name.localeCompare(b.row.name));
 const extra=target-sum(rows,key);
 for(const {row} of ranked.slice(0,Math.max(0,extra)))row[key]++;
}
function waterRows(b,street){
 const result=[];
 for(const entry of b.report.rows){
  const features=b.features.filter(f=>f.size===parseInt(entry.label,10)&&f.allocated>0);
  const grouped=new Map();
  for(const f of features){
   const row=grouped.get(f.street)||{name:f.street,booked:0,observed:0,pages:[]};
   row.booked+=f.allocated;
   // Older saved test books do not keep the unscaled trace length.
   row.observed+=f.traceLF??f.points.slice(1).reduce((s,[x,y],i)=>s+Math.hypot(x-f.points[i][0],y-f.points[i][1]),0)*100/72;
   row.pages.push(f.page);
   grouped.set(f.street,row);
  }
  let segments=[...grouped.values()];
  if(segments.length&&entry.traceLF!==null){
   const observed=entry.traceLF??sum(segments,'observed');
   reconcile(segments,'observed',lf(observed));
   reconcile(segments,'booked',lf(entry.lf));
  }else segments=[{name:pending,booked:lf(entry.lf),observed:null,pages:[]}];
  if(street)segments=segments.filter(row=>row.name===street);
  if(!segments.length)continue;
  const booked=sum(segments,'booked');
  const observed=segments.every(v=>Number.isFinite(v.observed))?sum(segments,'observed'):null;
  result.push({label:entry.label,booked,observed,diff:observed==null?null:observed-booked,segments});
 }
 return result;
}
function groupedPipes(b,street){
 const groups=new Map();
 for(const p of b.pipes){
  if(street&&p.street!==street)continue;
  const label=bySize(p),runs=groups.get(label)||[];
  const profileLF=Number.isFinite(p.profile?.lf)?lf(p.profile.lf):null;
  const saved=(b.manual?.features||[]).filter(f=>{
   const label=String(f.m.runId||f.m.tag||'').trim().replace(/^(?:(?:storm|sanitary)\s+)?run\s*#?\s*/i,'');
   return label.toLowerCase()===String(p.id).toLowerCase();
  }).map(f=>lf(f.value));
  const booked=lf(p.lf),diff=profileLF==null?null:profileLF-booked;
  const issues=[...(p.issues||[])];
  if(diff&&!issues.includes('length'))issues.push('length');
  if(saved.some(n=>n!==booked))issues.push('saved trace differs');
  runs.push({...p,booked,observed:profileLF,diff,issues,saved});
  groups.set(label,runs);
 }
 return [...groups].map(([label,runs])=>{
  const compared=runs.filter(r=>r.observed!=null);
  const paired=sum(compared,'booked');
  const observed=compared.length?sum(compared,'observed'):null;
  return {label,runs,booked:sum(runs,'booked'),paired,observed,
    diff:observed==null?null:observed-paired, count:compared.length,
    differing:compared.filter(r=>r.diff!==0).length,review:runs.filter(r=>r.issues.length).length};
 });
}

export function auditUtility(b,street=''){
 if(!b?.report||!Object.hasOwn(pages,b.scope))return null;
 const water=b.scope==='water';
 const groups=water?waterRows(b,street):groupedPipes(b,street);
 const runs=groups.flatMap(g=>g.runs||[]);
 const paired=water?groups.filter(g=>g.observed!=null):runs.filter(p=>p.observed!=null);
 const booked=sum(groups,'booked'),matched=sum(paired,'booked');
 const observed=paired.length?sum(paired,'observed'):null;
 return {groups,runs,booked,matched,observed,diff:observed==null?null:observed-matched,
   differing:paired.filter(row=>row.diff!==0).length,compared:paired.length,
   review:runs.filter(p=>p.issues.length),missing:runs.filter(r=>r.observed==null)};
}

const stat=(label,text,warn=false)=>'<div'+(warn?' class="qr-warn"':'')+'><small>'+esc(label)+'</small><strong>'+esc(text)+'</strong></div>';
const changes=n=>'<b'+(n?' class="qr-warn"':'')+'>'+delta(n)+'</b>';
function waterBody(audit,street){
 const {groups,booked,observed,diff,differing}=audit;
 const whole=groups.every(g=>g.observed!=null);
 return '<div class="qr-stats">'+stat(street?'Street allocation':'C-6 schedule',value(booked))+
  stat('Layout trace',whole?value(observed):'Incomplete')+
  stat('Net difference',whole?delta(diff):'Pending',!!differing||!whole)+'</div>'+
  note(street?'The allocation is this street’s share of C-6 by pipe size. The difference is the trace minus that share.':
    'The estimate uses C-6 quantities. Each difference is the layout trace minus the schedule. Opposite differences can offset each other.')+
  '<div class="qr-row qr-water qr-label"><b>Pipe size</b><b>'+(street?'Allocated':'Schedule')+'</b><b>Trace</b><b>Difference</b></div>'+
  groups.map(g=>{
   const head='<span class="qr-row qr-water"><strong>'+esc(g.label)+'</strong><span>'+value(g.booked)+'</span><span>'+value(g.observed)+'</span>'+changes(g.diff)+'</span>';
   if(g.observed==null)return '<div class="qr-segment">'+head+note('Layout coverage is incomplete. This size stays in the schedule total until the street split can be confirmed.')+'</div>';
   if(street)return head;
   return '<details class="qr-segment"><summary>'+head+'</summary>'+
    '<div class="qr-segments">'+g.segments.map(r=>'<div class="qr-row qr-water"><span>'+esc(r.name)+'<small>'+unique(r.pages).map(n=>'C-'+esc(n)).join(' · ')+'</small></span><span>'+value(r.booked)+'</span><span>'+value(r.observed)+'</span>'+changes(r.observed-r.booked)+'</div>').join('')+
    note('Street amounts divide the schedule in proportion to traced length. They are estimates.')+'</div></details>';
  }).join('');
}

function pipeBody(audit,page,street){
 const {groups,runs,booked,matched,observed,diff,differing,compared,review,missing}=audit;
 const priority=review.find(r=>r.profile);
 const summary=compared?
   'The '+compared+' paired '+(compared===1?'run has ':'runs have ')+value(matched)+' scheduled and '+value(observed)+' in profiles. '+
    (differing?differing+' length '+(differing===1?'difference':'differences')+'. Net change '+delta(diff)+'.':'Paired lengths agree.'):'No comparable profile lengths are available.';
 return '<div class="qr-stats">'+stat('C-'+page+(street?' · street':' · whole job'),value(booked))+
   stat('Runs with lengths to compare',compared+' of '+runs.length)+
   stat('Schedule only',value(sum(missing,'booked')),!!missing.length)+'</div>'+
   note(summary+' The estimate uses C-'+page+' lengths. Profile differences below cover paired runs only.')+
   (priority?'<div class="qr-next"><span><b>'+review.length+' '+(review.length===1?'run needs':'runs need')+' review</b><br>Run '+esc(priority.id)+' · '+esc(priority.issues.join(', '))+'</span>'+
     runButton(priority,'Compare Run '+priority.id+' · C-'+page+' / C-'+priority.profile.p)+'</div>':'')+
   '<div class="qr-row qr-label"><b>Pipe size and material</b><b>Scheduled</b><b>Paired runs</b><b>Profile − schedule</b></div>'+
   groups.map(g=>'<details class="qr-segment"><summary><span class="qr-row"><strong>'+esc(g.label)+
     (g.review?'<small class="qr-warn">'+g.review+' to review</small>':'')+'</strong><span>'+value(g.booked)+'</span><span>'+g.count+' of '+g.runs.length+'</span>'+changes(g.diff)+'</span></summary>'+
     '<div class="qr-segments">'+(g.count?note('Paired lengths · C-'+page+' schedule '+value(g.paired)+' · profiles '+value(g.observed)+(g.differing?' · '+g.differing+' differing':'')):'')+
     g.runs.map(r=>'<div class="qr-row qr-run"><div>'+runButton(r,(r.profile?'Compare ':'Open ')+'Run '+r.id)+'<small>'+esc(r.street)+'</small></div>'+
       '<span>'+value(r.booked)+'</span><span>'+(r.observed==null?'Schedule only':value(r.observed)+'<small>C-'+esc(r.profile.p)+' profile</small>')+'</span>'+changes(r.diff)+
       (r.issues.length?'<small class="qr-warn">'+esc(r.issues.join(' · '))+'</small>':'')+
       r.saved.map(n=>'<small>Saved trace '+value(n)+' · trace minus schedule '+delta(n-r.booked)+'</small>').join('')+'</div>').join('')+
     '</div></details>').join('')+
   note('Open a pipe size to review individual runs. A matching length alone does not confirm the section, material or class.');
}

export function renderReconciliation(b,street='',sourceButton=()=>''){
 const audit=auditUtility(b,street);
 if(!audit)return '';
 const page=pages[b.scope],water=b.scope==='water';
 let buttons=sourceButton(page,'Open C-'+page+' schedule');
 if(water&&audit.groups.some(g=>g.segments.some(s=>s.pages.includes(7))))buttons+=sourceButton(7,'Open C-7 layout');
 return '<section class="qa-card qr-audit"><div class="qr-top"><div><small>'+esc(names[b.scope])+' · '+esc(street||'Whole job')+'</small>'+
   '<h3>Pipe by size and material</h3></div><div>'+buttons+'</div></div>'+
   (!audit.groups.length?note('No scheduled pipe is assigned to this street.'):water?waterBody(audit,street):pipeBody(audit,page,street))+'</section>';
}

// Use the existing 7-column community export and keep comparison lengths
// in the notes column to avoid introducing duplicate bid quantities.
export function reconciliationCSV(b){
 const audit=auditUtility(b);
 if(!audit)return [];
 const row=(item,coverage,check)=>[names[b.scope],item,coverage,'Comparison only','','',check];
 if(b.scope==='water')return audit.groups.map(g=>row(g.label,'Job','C-6 schedule '+value(g.booked)+
  (g.observed==null?' · incomplete coverage':' · layout '+value(g.observed)+' · layout minus schedule '+delta(g.diff))));
 return audit.runs.map(r=>row('Run '+r.id,r.street,'C-'+pages[b.scope]+' schedule '+value(r.booked)+
  (r.observed==null?' · no comparable profile length':' · C-'+r.profile.p+' profile '+value(r.observed)+' · profile minus schedule '+delta(r.diff))+
  (r.issues.length?' · '+r.issues.join(' / '):'')+r.saved.map(n=>' · saved trace '+value(n)+' · trace minus schedule '+delta(n-r.booked)).join('')));
}
