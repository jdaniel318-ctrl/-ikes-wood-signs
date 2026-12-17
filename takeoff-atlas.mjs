import {el,sheetDescription} from './takeoff-drawings.mjs?v=fieldbook27';
import {atlasBasis,sheetImage} from './takeoff-atlas-source.mjs?v=atlas28';
import {sampleFor,courseAmount,systemReport,streetLedger,savedScopes,scheduledFootprints} from './takeoff-atlas-math.mjs?v=atlas28';

const $=id=>document.getElementById(id);
const fmt=n=>n==null?'Pending':n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const esc=s=>String(s??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const tabs={home:'Overview',walk:'Sidewalks & ramps',pave:'Asphalt',curb:'Curb & gutter',utility:'Utilities'};
const systems={water:'Water',sanitary:'Sanitary',storm:'Storm'};
const systemPages={water:6,sanitary:7,storm:8};
const courses=[['surface','SM-9.5A surface'],['base','BM-25.0 asphalt base'],['stone','21B aggregate base']];
const crops={3:[392,100,1928,1090],4:[805,570,678,425],6:[1240,592,660,420],7:[330,760,670,420],8:[1300,240,670,420],24:[1871,568,419,236]};
const icons={home:'▦',walk:'╱',pave:'▱',curb:'∥',utility:'⌘',street:'↗'};
const svgNS='http://www.w3.org/2000/svg';
function svgNode(tag,attrs){
 const n=document.createElementNS(svgNS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n;
}
function textRow(a,b){return '<div class="qa-kv"><span>'+esc(a)+'</span><strong>'+esc(b)+'</strong></div>';}
function panel(title,body){return '<section class="qa-card"><h3>'+esc(title)+'</h3>'+body+'</section>';}
function detail(title,body){return '<details class="qa-card"><summary>'+esc(title)+'</summary>'+body+'</details>';}
function table(head,rows){
 return '<div class="qa-table-scroll"><table><thead><tr>'+head.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+
 rows.map(row=>'<tr>'+row.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
const note=s=>'<p class="qa-note">'+esc(s)+'</p>';
function card(key,title,metric,caption,badge,clickable=true){
 const tag=clickable?'button':'section',attr=clickable?' type="button" data-scope="'+key+'"':'';
 return '<'+tag+attr+' class="qa-card qa-metric qa-'+key+'"><span class="qa-cardhead"><i aria-hidden="true">'+icons[key]+'</i><b>'+esc(title)+'</b>'+
 (clickable?'<span aria-hidden="true" class="qa-chevron">›</span>':'')+'</span><strong class="qa-number">'+esc(metric)+'</strong><span class="qa-foot"><span>'+esc(caption)+'</span><em>'+esc(badge)+'</em></span></'+tag+'>';
}
const unit=(v,u)=>v==null?'Pending':(u==='EA'?v:fmt(v))+' '+u;
const pointsAttr=points=>points.map(p=>p.join(',')).join(' ');
export function quantitiesAtlas(host){
 const root=$('qaAtlas'),rail=$('qaRail'),more=$('qaMore'),map=$('qaMap'),streets=$('qaStreets');
 const nav=$('qaNav');nav.replaceChildren(...Object.entries(tabs).map(([key,title])=>{
  const b=el('button',title);b.type='button';b.dataset.scope=key;return b;
 }));
 let project=null,summary=null,concrete=null,basis=null,tab='home',system='water',selected='',focusMark=null,loading=false,error='',ticket=0;
 let sourceSnapshot=[],sheetSnapshot=[],ledger={rows:[],features:[]},manual={},sample=null,activeSheet=null,mapToken=0;
 let renderedSheet=null,renderedCrop='',lastImage=null;
 const sheetFor=n=>basis?.sources.get(n);
 const systemOf=key=>basis&&sheetFor(systemPages[key])?systemReport(basis.data,key):null;
 function measuredInput(){
  return project.sources.length===sourceSnapshot.length&&project.sources.every((s,i)=>sourceSnapshot[i][0]===s&&sourceSnapshot[i][1]===s.data)
   &&project.sheets.length===sheetSnapshot.length&&project.sheets.every((s,i)=>sheetSnapshot[i][0]===s&&sheetSnapshot[i][1]===s.page&&sheetSnapshot[i][2]===s.source);
 }
 function resolveSources(){
  const p=project,rev=++ticket;basis=null;error='';loading=true;renderedSheet=null;lastImage=null;
  sourceSnapshot=p.sources.map(s=>[s,s.data]);sheetSnapshot=p.sheets.map(s=>[s,s.page,s.source]);
  atlasBasis(p).then(result=>{
   if(rev!==ticket||p!==host.project())return;
   basis=result;loading=false;if(document.body.dataset.acornPage==='quantity')host.refresh();
  }).catch(()=>{if(rev===ticket){loading=false;error='Could not verify the plan sources.';if(document.body.dataset.acornPage==='quantity')render();}});
 }
 function update(p,report,checkedConcrete){
  const changed=p!==project;
  if(changed){project=p;tab='home';system='water';selected='';focusMark=null;streets.open=false;}
  summary=report;concrete=checkedConcrete;
  if(changed||!measuredInput())resolveSources();
  render();
 }
 const warning=()=>error|| (loading?'Checking source drawings…':basis?.blocked.size?'Multiple drawing versions need review.':'A matching source drawing is required.');
 function geomState(){
  return sheetFor(4)&&!sample?'Calibration differs from the C-4 printed scale. Review the sheet scale.':warning();
 }
 function rowForStreet(){return ledger.rows.find(r=>r.name===selected);}
 function markStreet(mark){
  const label=String(mark.tag||'').trim(),known=ledger.rows.find(r=>r.name.toLowerCase()===label.toLowerCase())?.name||
   (sheetFor(3)&&basis.data.sections.find(r=>r.street.toLowerCase()===label.toLowerCase())?.street);
  if(known)return known;
  return /^(?:[\p{L}\p{N}.'’-]+ )+(?:street|drive|lane|court|terrace|road|way|avenue|boulevard|circle|place)$/iu.test(label)?label:'';
 }
 function streetMarks(k,name=selected){
  const group=manual[k];if(!group||!name)return group;
  const features=group.features.filter(f=>markStreet(f.m)===name);
  return features.length?{unit:group.unit,features,value:features.reduce((n,f)=>n+f.value,0)}:null;
 }
 function selectStreet(name){focusMark=null;selected=name;streets.open=false;render();$('qaToolbar').scrollIntoView({block:'nearest'});}
 function cardValues(){
  const t=summary.totals,r=rowForStreet(),applies=!selected||selected==='Catalpa Terrace';
  const covered=sample&&applies;
  const count=t.rampEA,lf=t.walkLF;
  const walk=selected&&r?unit(r.lf,'LF'):selected?'Pending':unit(lf,'LF');
  const wcaption=selected?(r?r.ramps+' ramps at shared corners':'Street measurement pending'):count!=null?count+' accessible ramps':'Run the site takeoff to measure walks';
  const scopeCard=(key,title,id,u)=>{
   const meas=streetMarks(key);if(meas)return card(key,title,unit(meas.value,u),selected||'Saved measurements · all sheets','Measured');
   return card(key,title,unit(covered?sample[id]:null,u),covered?'Catalpa Terrace · straight run':selected||'Community takeoff',covered?'Sample':'Pending');
  };
  let metrics=card('walk',tabs.walk,walk,wcaption,selected?'Street split':summary.records.length?'Measured':'Pending')+
   scopeCard('pave','Asphalt','area','SF')+scopeCard('curb','Curb & gutter','curb','LF');
  metrics+='<button class="qa-card qa-utility" type="button" data-scope="utility"><span class="qa-cardhead"><i aria-hidden="true">⌘</i><b>Utilities</b><span class="qa-chevron">›</span></span><span class="qa-systems">';
  for(const [k,title] of Object.entries(systems)){
   const listed=systemOf(k),traced=streetMarks(k);
   const v=selected?traced?.value:listed?.total??traced?.value;
   metrics+='<span>'+title+(traced&&(selected||!listed)?' · saved':'')+'<b>'+esc(unit(v,'LF'))+'</b></span>';
  }
  return metrics+'</span><span class="qa-foot">'+(selected?'Saved street lengths where assigned':'Community plan schedules')+'</span></button>';
 }
 function optionsTable(){
  if(!sheetFor(3))return '';
  return detail('Pavement sections by street · C-3',table(['Road as scheduled','SM-9.5A','BM-25.0','21B'],basis.data.sections.map(r=>[r.street,...r.depths.map(d=>d+' in')]))+
   note('C-3 lists Hackberry Court. The layout labels Hackberry Drive. Confirm the match before using this section there.')+'<button type="button" data-source="3">Open C-3 schedule</button>');
 }
 function savedPavement(){
  const sections=sheetFor(3)?basis.data.sections:[],coverage=scheduledFootprints(streetMarks('pave'),sections);
  if(!coverage.footprints.length)return '';
  if(!sections.length)return panel('Saved paving material',note('A verified pavement section is needed to calculate material for the measured area.'));
  const items=coverage.footprints.map(({s,m,value,section})=>{
   const i=manual.pave.features.findIndex(f=>f.m===m);
   const opts='<option value="">Section to review</option>'+sections.map(r=>'<option'+(r===section?' selected':'')+'>'+esc(r.street)+'</option>').join('');
   return '<label>'+esc(sheetDescription(s).code+' · '+(m.tag||'Paving footprint')+' · '+unit(value,'SF'))+'<select data-section-index="'+i+'">'+opts+'</select></label>';
  }).join('');
  const rows=coverage.courses?courses.map(([key,name],i)=>{
   const cy=coverage.courses[i],d=project.takeoffMixDensities?.[key];
   return [name,unit(cy,'CY'),Number.isFinite(d)&&d>0?unit(cy*27*d/2000,'US tons'):'Density needed'];
  }):[];
  return panel('Material for saved paving',textRow('Area with a section',unit(coverage.area,'SF'))+textRow('Area to assign',unit(coverage.pending,'SF'))+
   (rows.length?table(['Course','Compacted volume','Material weight'],rows):'')+
   '<details><summary>Assign pavement sections</summary><div class="qa-assign">'+items+'</div></details>');
 }
 function densityControls(){
  const fields=courses.map(([key,name])=>'<label>'+esc(name)+'<input inputmode="decimal" type="number" min="0.01" step="any" name="'+key+'" placeholder="lb/ft³" value="'+(Number.isFinite(project.takeoffMixDensities?.[key])?project.takeoffMixDensities[key]:'')+'"></label>').join('');
  return detail('Compacted material densities',note('Enter the supplier’s compacted density in lb/ft³ for each course you want to convert to US short tons.')+'<form class="qa-density">'+fields+'<button type="submit">Save densities</button></form>');
 }
 function materials(){
  const depths=basis.data.sections.find(r=>r.street==='Catalpa Terrace').depths;
  const rows=courses.map(([key,name],i)=>{
   const density=project.takeoffMixDensities?.[key],q=courseAmount(sample.area,depths[i],density);
   return [name,depths[i]+' in',unit(q.cy,'CY'),q.tons==null?'Density needed':unit(q.tons,'US tons')];
  });
  return panel('Material for the sample footprint',table(['Course','Thickness','Compacted volume','Material weight'],rows)+
   note('Before waste. Volume = SF × inches ÷ 324. US tons = SF × inches ÷ 12 × density ÷ 2,000.'))+optionsTable();
 }
 function showScope(){
  const applies=!selected||selected==='Catalpa Terrace';
  const t=summary.totals,r=rowForStreet(),data=basis?.data;
  const saved=(k)=>{
   const saved=streetMarks(k);if(!saved)return '';
   const marks=saved.features.map(f=>'<button type="button" class="qa-system" data-mark="'+manual[k].features.indexOf(f)+'" aria-pressed="'+(f.m===focusMark)+'"><span>'+esc(f.m.tag||sheetDescription(f.s).code)+'</span><b>'+esc(unit(f.value,saved.unit))+'</b></button>').join('');
   return panel('Saved project measurements',textRow(selected||'Measured across saved sheets',unit(saved.value,saved.unit))+
    '<details><summary>Locate measurements on plan</summary>'+marks+'</details>');
  };
  if(tab==='home'){
   rail.innerHTML=cardValues();more.innerHTML=optionsTable();return;
  }
  if(tab==='walk'){
   const totals=selected?{lf:r?.lf,sf:r?.sf,n:r?.ramps}:{lf:t.walkLF,sf:t.walkSF,n:t.rampEA};
   rail.innerHTML=card('walk','Sidewalk length',unit(totals.lf,'LF'),selected||'Across saved sheets',selected?'Street split':t.walkLF!=null?'Saved':'Pending',false)+
    panel('Sidewalk and ramps',textRow('Walk area',unit(totals.sf,'SF'))+textRow(selected?'Ramps at this street':'Accessible ramps',unit(totals.n,'EA'))+
     (!selected?textRow('Walk + net ramp concrete',unit(concrete.combined,'SF')):''));
   more.innerHTML='';return;
  }
  if(tab==='pave'||tab==='curb'){
   const paving=tab==='pave',u=paving?'SF':'LF',v=sample&&applies?(paving?sample.area:sample.curb):null;
   rail.innerHTML=card(tab,paving?'Asphalt footprint':'Rollface curb & gutter',unit(v,u),sample?'Catalpa Terrace · straight run':selected||'Reference footprint',v!=null?'Sample':'Pending',false)+
    saved(tab);
   if(!sample||!applies)rail.innerHTML+=panel('Coverage',note(!applies?'This street has no verified sample.':geomState()));
   else if(paving){
    rail.innerHTML+=panel('Pavement section',sheetFor(3)?basis.data.sections.find(r=>r.street==='Catalpa Terrace').depths.map((d,i)=>textRow(courses[i][1],d+' in')).join(''):note('C-3 is needed for layer thicknesses.'));
   }else rail.innerHTML+=panel('Measured curb runs',textRow('Lot 38 side',unit(sample.sides[0],'LF'))+textRow('Lot 61 side',unit(sample.sides[1],'LF')));
   more.innerHTML=paving?savedPavement()+(sample&&applies&&sheetFor(3)?materials():optionsTable())+(sheetFor(3)&&(sample&&applies||manual.pave)?densityControls():''):
    sheetFor(24)?panel('Rollface detail · C-24',textRow('Section width','36 in')+textRow('#57 stone bedding','4 in minimum')+textRow('Stone behind curb','1 ft')+
     '<button type="button" data-source="24">Open C-24 detail</button>'+note('Measure each curb separately, including curves and returns. Record openings and transitions for bid-specific deductions.')):'';
   return;
  }
  const rec=systemOf(system);
  rail.innerHTML=panel('Utility systems',Object.entries(systems).map(([k,title])=>'<button type="button" class="qa-system" aria-pressed="'+(system===k)+'" data-system="'+k+'"><span>'+title+'</span><b>'+esc(unit(systemOf(k)?.total,'LF'))+'</b></button>').join(''))+
   card('utility',systems[system]+' pipe',unit(rec?.total,'LF'),'Community schedule · C-'+systemPages[system],rec?'Plan-listed':'Pending',false)+saved(system);
  if(selected)rail.innerHTML+=note('The plan schedule covers the community. '+(streetMarks(system)?'Saved street measurements are listed separately.':'Measured pipe on '+selected+' is pending.'));
  if(!rec){more.innerHTML=panel('Utility schedule',note(warning()));return;}
  more.innerHTML=panel('Pipe by size and material',table(['Description','Plan length'],rec.rows.map(r=>[r.label,unit(r.lf,'LF')])));
  if(system==='water')more.innerHTML+=detail('Fittings, hydrants and services',table(['Item','Plan count'],rec.extras.map(([a,b])=>[a,b+' EA'])));
  else more.innerHTML+=detail('Pipe schedule · '+rec.pipes.length+' runs',table(['Run','Size¹','Material','Length'],rec.pipes.map(p=>[p.id,p.size+' in',p.material,unit(p.lf,'LF')]))+note('¹ Sizes follow the schedule. Elliptical dimensions appear in the material description.'));
  if(system==='storm')more.innerHTML+=detail('Drainage structures · C-8',table(['Structure','Plan description'],data.structures));
 }
 function mapSpec(){
  const p=project;let n=3,region=crops[3];
  if(focusMark){
   const entry=manual[tab==='utility'?system:tab]?.features.find(f=>f.m===focusMark);
   if(entry){
    const {s,m}=entry;
    let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
    for(const [x,y] of m.points){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
    const pad=Math.max(25,.18*Math.max(right-left,bottom-top));
    return {s,n:basis?.pages.get(s),region:[left-pad,top-pad,right-left+2*pad,bottom-top+2*pad]};
   }
   focusMark=null;
  }
  const isSample=['pave','curb'].includes(tab)&&sample&&(!selected||selected==='Catalpa Terrace');
  if(isSample){n=4;region=crops[4];}
  else if(['pave','curb'].includes(tab)&&streetMarks(tab)){const s=streetMarks(tab).features[0].s;return {s,n:basis?.pages.get(s),region:null};}
  if(tab==='utility'){n=systemPages[system];region=crops[n];}
  let s=sheetFor(n);
  if(!s&&n===3)s=(selected&&rowForStreet()?.sheets.values().next().value)||sheetFor(4);
  if(!s){
   const key=tab==='utility'?system:tab;
   s=manual[key]?.features[0]?.s||((tab==='home'||tab==='walk')&&summary.sheets[0]?.s)||p.sheets.find(sh=>sh.pdfIntake?.kind==='overall')||p.sheets[0];region=null;
  }
  if(s!==sheetFor(n))region=null;
  return {s,n:basis?.pages.get(s),region};
 }
 function overlay(svg,view,s,n){
  svg.setAttribute('viewBox',view.join(' '));svg.replaceChildren();
  const makePath=(points,color,fill='none',width=2,close=false)=>{
   svg.append(svgNode(close?'polygon':'polyline',{points:pointsAttr(points),stroke:color,fill,'fill-opacity':.37,'stroke-width':width,'vector-effect':'non-scaling-stroke','stroke-linejoin':'round','stroke-linecap':'round'}));
  };
  const transform=(pt,page)=>n===3&&[4,5].includes(page)?pt.map((v,i)=>v*.5+basis.data.origins[page-4][i]):pt;
  if(['home','walk'].includes(tab)||selected&&n===3){
   const span=Math.max(view[2]/Math.max(map.clientWidth,1),view[3]/Math.max(map.clientHeight,1));
   for(const f of ledger.features){
    if(f.s!==s&&!(n===3&&[4,5].includes(f.page)))continue;
    const active=!selected||f.street===selected||f.streets?.includes(selected),pts=f.points.map(pt=>transform(pt,f.page));
    if(f.category==='walk')makePath(pts,active?'#147969':'#9fb6ac','none',active?2.2:1);
    else for(const [x,y] of pts){
     const r=(active?3.9:2)*span;
     svg.append(svgNode('polygon',{points:pointsAttr([[x,y-r],[x+r,y],[x,y+r],[x-r,y]]),fill:active?'#e6a84f':'#c1c8c2',stroke:active?'#7c5328':'#a6b0a9','stroke-width':.8,'vector-effect':'non-scaling-stroke'}));
    }
   }
  }
  if(!focusMark&&sample&&(!selected||selected==='Catalpa Terrace')&&(n===3||n===4)){
   if(['home','pave'].includes(tab))makePath(basis.data.pavement.map(pt=>transform(pt,4)),'#705881','#887099',2,true);
   if(tab==='curb')for(const edge of basis.data.curbs)makePath(edge.map(pt=>transform(pt,4)),'#a25e24','none',3.3);
  }
  {
   const key=tab==='utility'?system:tab;
   for(const f of streetMarks(key)?.features||[])if(f.s===s&&(!focusMark||focusMark===f.m)){
    const closed=['area','volume'].includes(f.m.mode);makePath(f.m.points,'#3e6ba8',closed?'#7094c4':'none',2,closed);
   }
  }
 }
 function renderMap(){
  const {s,n,region}=mapSpec();activeSheet=s;const seq=++mapToken,srcBtn=$('qaSource');
  srcBtn.hidden=!s;srcBtn.textContent=s?'Open '+sheetDescription(s).code:'';
  $('qaMapTitle').textContent=focusMark?(focusMark.tag||'Saved measurement'):tab==='utility'?(n===systemPages[system]?systems[system]+' layout':'Project drawing'):selected||(['pave','curb'].includes(tab)&&n===4?'Catalpa Terrace':'Community plan');
  const svg=$('qaOverlay'),img=$('qaSheet'),msg=$('qaMapStatus');
  const entries=[];
  if(tab==='home'||tab==='walk'||selected&&n===3){
   const visible=ledger.features.filter(f=>f.s===s||n===3&&[4,5].includes(f.page));
   if(visible.some(f=>f.category==='walk'))entries.push(['Sidewalk','#147969']);
   if(visible.some(f=>f.category==='ramp'))entries.push(['Accessible ramp','#cc923d',true]);
  }
  if(!focusMark&&sample&&(!selected||selected==='Catalpa Terrace')&&[3,4].includes(n)){
   if(['pave','home'].includes(tab))entries.push(['Asphalt sample','#887099']);
   if(tab==='curb')entries.push(['Measured curb','#a25e24']);
  }
  if(streetMarks(tab==='utility'?system:tab)?.features.some(f=>f.s===s))entries.push(['Saved marks','#3e6ba8']);
  $('qaKey').replaceChildren(...entries.map(([label,color,point])=>{
   const entry=el('span'),mark=el('i');mark.style.backgroundColor=color;if(point)mark.dataset.point='';
   entry.append(mark,document.createTextNode(label));return entry;
  }));
  if(!entries.length)$('qaKey').textContent=s?sheetDescription(s).title:'Community plan';
  const cropKey=(region||[]).join(',');
  function paint(image){
   if(seq!==mapToken||s!==activeSheet)return;msg.hidden=true;
   if(img.getAttribute('src')!==image.src)img.src=image.src;
   map.style.aspectRatio=image.view[2]+' / '+image.view[3];overlay(svg,image.view,s,n);
   img.hidden=false;svg.removeAttribute('hidden');
  }
  if(s&&s===renderedSheet&&cropKey===renderedCrop&&lastImage){paint(lastImage);return;}
  img.hidden=true;svg.replaceChildren();svg.setAttribute('hidden','');msg.hidden=false;msg.textContent=s?'Opening drawing…':'Upload a plan to see it here.';
  renderedSheet=s;renderedCrop=cropKey;lastImage=null;if(!s)return;
  sheetImage(project,s,host.sourceDoc,region).then(image=>{if(seq===mapToken){lastImage=image;paint(image);}})
   .catch(()=>{if(seq===mapToken)msg.textContent='Drawing unavailable. Use Open sheet to retry.';});
 }
 function render(){
  if(!summary||project!==host.project())return;
  ledger=streetLedger(summary,basis?.pages||new Map(),basis?.data,basis?.templates);manual=savedScopes(project,basis?.pages);
  sample=basis?sampleFor(sheetFor(4),basis.data):null;
  const names=new Set(ledger.rows.map(r=>r.name));if(sample)names.add('Catalpa Terrace');
  for(const group of Object.values(manual))for(const f of group.features){const name=markStreet(f.m);if(name)names.add(name);}
  if(selected&&!names.has(selected))selected='';
  $('qaExport').disabled=loading||!(summary.records.length||sample||Object.keys(manual).length||Object.keys(systems).some(k=>systemOf(k)));
  root.dataset.tab=tab;$('qaWalkTools').hidden=!['home','walk'].includes(tab);
  $('qaWalkHistory').hidden=tab!=='walk';
  for(const b of nav.children)b.setAttribute('aria-pressed',String(b.dataset.scope===tab));
  $('qaFilter').hidden=!selected;$('qaFilter').textContent=selected+'  ×';
  $('qaMessage').textContent=loading?'Checking plan sources…':error||(basis?.blocked.size?'Review competing sheet revisions for '+[...basis.blocked].map(n=>'C-'+n).join(', ')+'.':'');
  $('qaRetry').hidden=!error;
  showScope();renderMap();
  const list=$('qaStreetRows');
  list.replaceChildren(...[...names].map(name=>{
   const r=ledger.rows.find(v=>v.name===name),b=el('button',null,'qa-streetrow');b.type='button';b.dataset.street=name;
   b.append(el('strong',name),el('span',r?fmt(r.lf)+' LF walk · '+r.ramps+' corner ramps':name==='Catalpa Terrace'&&sample?'Asphalt and curb sample':'Saved street measurements'),el('b','›'));return b;
  }));
  $('qaStreetNote').textContent=names.size?'Sidewalk runs split at corner ramps. Each shared ramp counts once in the project.':'Street assignments appear when measured runs are available.';
 }
 function exportSummary(){
  const rows=[['Scope','Item','Coverage','Basis','Quantity','Unit','Source']];
  const add=(scope,item,coverage,basis,value,unit,source)=>{
   if(value!=null)rows.push([scope,item,coverage,basis,typeof value==='number'?Number(value.toFixed(4)):value,unit,source]);
  };
  const t=summary.totals,walkSource=summary.sheets.map(r=>sheetDescription(r.s).code).join(', ');
  for(const [name,v,u] of [['Sidewalk length',t.walkLF,'LF'],['Sidewalk area',t.walkSF,'SF'],['Accessible ramps',t.rampEA,'EA'],['Net ramp area',concrete.net,'SF'],['Walk + net ramps',concrete.combined,'SF']])
   add(tabs.walk,name,'Measured sheets',name==='Net ramp area'&&concrete.combined==null?'Saved polygons · review overlap':'Saved geometry',v,u,walkSource);
  for(const r of ledger.rows){
   const src=[...r.sheets].map(s=>sheetDescription(s).code).join(', ');
   add(tabs.walk,'Sidewalk length',r.name,'Street split',r.lf,'LF',src);
   add(tabs.walk,'Sidewalk area',r.name,'Street split',r.sf,'SF',src);
   add(tabs.walk,'Corner ramps',r.name,'Shared across streets',r.ramps,'EA',src);
  }
  if(sheetFor(3)){
   const checked=scheduledFootprints(manual.pave,basis.data.sections);
   if(checked.courses)courses.forEach(([key,name],i)=>{
    const cy=checked.courses[i],d=project.takeoffMixDensities?.[key];
    add('Asphalt',name,'Assigned saved footprints','Compacted volume',cy,'CY','Saved geometry and C-3');
    if(Number.isFinite(d)&&d>0)add('Asphalt',name,'Assigned saved footprints','Estimated US short tons at '+d+' lb/ft³',cy*27*d/2000,'US tons','Saved geometry and C-3');
   });
   if(checked.pending)add('Asphalt','Area awaiting pavement section','Saved footprints','Unassigned',checked.pending,'SF','Saved geometry');
  }
  const coverage='Catalpa Terrace · one straight run';
  if(sample){
   add('Asphalt','Paved footprint',coverage,'Geometry',sample.area,'SF','C-4');
   add('Curb & gutter','Both sides',coverage,'Geometry',sample.curb,'LF','C-4');
   const section=sheetFor(3)&&basis.data.sections.find(r=>r.street==='Catalpa Terrace');
   if(section)courses.forEach(([key,name],i)=>{
    const depth=section.depths[i],density=project.takeoffMixDensities?.[key],result=courseAmount(sample.area,depth,density);
    add('Asphalt',name,coverage,'Compacted thickness',depth,'in','C-3');
    add('Asphalt',name,coverage,'Compacted volume before waste',result.cy,'CY','C-3, C-4');
    if(result.tons!=null){
     add('Asphalt',name,coverage,'Entered compacted density',density,'lb/ft³','Project input');
     add('Asphalt',name,coverage,'Estimated US short tons before waste',result.tons,'US tons','C-3, C-4');
    }
   });
  }
  for(const k of Object.keys(systems)){
   const r=systemOf(k);if(!r)continue;
   const source='C-'+systemPages[k];
   for(const o of r.rows)add(systems[k],o.label,'Community','Schedule item',o.lf,'LF',source);
   for(const [a,b] of r.extras||[])add(systems[k],a,'Community','Schedule item',b,'EA',source);
   add(systems[k],'Pipe total','Community','Schedule subtotal',r.total,'LF',source);
  }
  for(const [k,r] of Object.entries(manual))add(tabs[k]||systems[k],'Saved marks','Measured sheets','Separate measurement',r.value,r.unit,[...new Set(r.features.map(f=>sheetDescription(f.s).code))].join(', '));
  for(const [k,group] of Object.entries(manual)){
   const names=new Set(group.features.map(f=>markStreet(f.m)).filter(Boolean));
   for(const name of names){
    const r=streetMarks(k,name);
    add(tabs[k]||systems[k],'Saved street subtotal',name,'Measured geometry',r.value,r.unit,[...new Set(r.features.map(f=>sheetDescription(f.s).code))].join(', '));
   }
  }
  const csv=rows.map(row=>row.map(value=>{
   let str=String(value);if(/^[=+@\t\r-]/.test(str))str="'"+str;
   return '"'+str.replaceAll('"','""')+'"';
  }).join(',')).join('\r\n');
  host.download((project.name||'Community').replace(/[^a-z0-9 -]/gi,'_')+'-quantities.csv',new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
 }
 root.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.scope){focusMark=null;tab=b.dataset.scope;render();}
  else if(b.dataset.system){focusMark=null;system=b.dataset.system;render();}
  else if(b.hasAttribute('data-mark')){
   const f=manual[tab==='utility'?system:tab]?.features[Number(b.dataset.mark)];
   if(f){focusMark=focusMark===f.m?null:f.m;render();$('qaMapTitle').scrollIntoView({block:'nearest'});}
  }
  else if(b.hasAttribute('data-street'))selectStreet(b.dataset.street);
  else if(b.dataset.source){const s=sheetFor(Number(b.dataset.source));if(s)host.openDrawing(s);}
  else if(b.id==='qaFilter')selectStreet('');
  else if(b.id==='qaSource'&&activeSheet)host.openDrawing(activeSheet);
  else if(b.id==='qaExport')exportSummary();
  else if(b.id==='qaRetry'){resolveSources();render();}
 });
 root.addEventListener('change',e=>{
  if(!e.target.matches('[data-section-index]')||!sheetFor(3))return;
  const f=manual.pave?.features[Number(e.target.dataset.sectionIndex)],value=e.target.value;
  if(!f||value&&!basis.data.sections.some(r=>r.street===value))return;
  f.m.takeoffSection=value;host.edit();render();
 });
 root.addEventListener('submit',e=>{
  if(!e.target.matches('.qa-density'))return;e.preventDefault();
  const values={};for(const [key] of courses){
   const input=e.target.elements.namedItem(key);
   if(input.value){const v=input.valueAsNumber;if(!Number.isFinite(v)||v<=0){input.reportValidity();return;}values[key]=v;}
  }
  project.takeoffMixDensities=values;host.edit();render();
 });
 return {update,pages:p=>p===project?basis?.pages:null};
}
