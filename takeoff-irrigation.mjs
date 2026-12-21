// Production draft in the street-facing, foot-based frame used for lot quantities.
import {trackPlan,viewMatrix,sourcePoint,anchored,clamp} from './takeoff-turn.mjs?v=r42';
import {planIrrigation,defaults,bounds} from './takeoff-irrigation-model.mjs?v=r73';
const esc=v=>String(v??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(n,d=1)=>Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:d}):'—';
const zoneColor=i=>i===0?'#253b58':['#296fc1','#03817b','#8a4bc1','#c25923','#bf3774','#4c7621','#5756c1','#986113'][(i-1)%8];
const labels={radius:'Max. throw (ft)',gpm:'Usable flow (GPM)',flow:'360° nozzle (GPM)',waste:'Pipe waste (%)'};
const keys=Object.keys(labels);
const caution='Early estimate only. Verify water supply, flow at operating pressure, pressure loss, pipe sizes, nozzle spacing and local backflow requirements before ordering.';
const placement=q=>[q.plan,q.reverse?'Reverse':'Per plan',q.garage&&'Garage '+q.garage.toLowerCase(),q.porch?'With porch':'No optional porch'].filter(Boolean).join(' · ');
const basis='Based on the current Lot quantities layout.';
export const file=(project,q)=>[project.name,q.code,q.name,q.plan,q.garage,q.porch?'Porch':'','Irrigation'].filter(Boolean).map(x=>String(x).trim().replace(/[^a-zA-Z0-9_-]+/g,'-').slice(0,45)).join('-');
const pipeLength=p=>p.pipes.reduce((n,r)=>n+r.length,0);
function warnings(q,p){
 return [...new Set([q.reason,p.omitted>0&&fmt(p.omitted)+' sq ft of isolated lawn omitted from this takeoff.',...p.warnings].filter(Boolean))];
}
function sector({x,y,radius:r,arc,angle,zone}){
 const color=zoneColor(zone);
 const attrs='fill="'+color+'" fill-opacity=".12" stroke="'+color+'" stroke-opacity=".42" stroke-width=".23"';
 if(arc>=360)return '<circle cx="'+x+'" cy="'+y+'" r="'+r+'" '+attrs+'/>';
 const pt=a=>[x+r*Math.cos(a*Math.PI/180),y+r*Math.sin(a*Math.PI/180)].join(' ');
 return '<path d="M'+x+' '+y+' L'+pt(angle)+' A'+r+' '+r+' 0 '+(arc>180?1:0)+' 1 '+pt(angle+arc)+' Z" '+attrs+'/>';
}
function drawing(q,p,zone,spray,numbers=false){
 const pts=[...q.boundary,...q.drive];
 const xs=pts.map(a=>a[0]),ys=pts.map(a=>a[1]);
 const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
 const u=Math.max(w,h)/145;
 const pad=Math.max(8*u,...p.heads.map(head=>head.radius*.32));
 const edge=pad+7*u;
 const view=[x-edge,y-pad,w+2*edge,h+2*pad+6*u];
 const polygon=(ps,fill,stroke,sw=.32)=>'<polygon points="'+ps.map(([a,b])=>[+a,+b]).join(' ')+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+sw*u+'"/>';
 const selected=a=>!zone||!a.zone||a.zone===zone;
 const heads=p.heads.filter(selected);
 const pipes=p.pipes.filter(selected);
 const road=polygon(q.drive,'#f2f1ec','#9dacae')+q.walks.map(s=>polygon(s,'#f2f1ec','#9dacae')).join('');
 const house=q.parts.map(a=>polygon(a.points,({garage:'#bfd2e8',body:'#526b85',porch:'#f4cf95'})[a.kind]||'#c4cddb','#314658')).join('');
 const end=y+h+pad;
 const line=(run,color,sw)=>'<polyline points="'+run.points.map(pt=>pt.join(',')).join(' ')+'" stroke="'+color+'" stroke-width="'+sw*u+'" fill="none" stroke-linejoin="round" stroke-linecap="round"/>';
 const pinX=p.source[0]<x+w/2?x-edge+4*u:x+w+edge-4*u;
 const mid=(p.source[1]+p.manifold[1])/2;
 const marker=(pt,letter,color,dir)=>{
  const py=mid+dir*4*u,run={points:[pt,[pinX,py]]};
  return line(run,'white',.95)+line(run,color,.49)+
   '<circle cx="'+pt[0]+'" cy="'+pt[1]+'" r="'+1.45*u+'" fill="'+color+'" stroke="white" stroke-width="'+.45*u+'"/>'+
   '<g transform="translate('+pinX+' '+py+')"><circle r="'+3*u+'" fill="'+color+'" stroke="white" stroke-width="'+.5*u+'"/><text y="'+1.18*u+'" text-anchor="middle" font-family="sans-serif" font-size="'+3.55*u+'" font-weight="700" fill="white">'+letter+'</text></g>';
 };
 const dir=p.source[1]<=p.manifold[1]?-1:1;
 const artwork=polygon(q.boundary,'#ddf0e5','#679683',.48)+(q.sidewalks||[]).map(s=>polygon(s,'#e1e7e9','#bdc7ce')).join('')+road+house+
  (q.inlets||[]).filter(a=>a.poly?.length).map(a=>polygon(a.poly,'#8794a6','#526175')).join('')+
  polygon(q.boundary,'none','#557d6f',.36)+
  (spray?heads.map(sector).join(''):'')+
  pipes.map(a=>line(a,'#fff',1.28)).join('')+pipes.map(a=>line(a,zoneColor(a.zone),a.zone ? .68 : .94)).join('')+
  heads.map(a=>{
   const id=p.heads.indexOf(a)+1;
   const number=numbers?'<text x="'+a.x+'" y="'+(a.y+.64*u)+'" font-family="sans-serif" font-size="'+(id>=100?1.43:1.74)*u+'" font-weight="700" text-anchor="middle" fill="#fff">'+id+'</text>':'';
   return '<circle cx="'+a.x+'" cy="'+a.y+'" r="'+(numbers?2:1.4)*u+'" stroke="#fff" stroke-width="'+.46*u+'" fill="'+zoneColor(a.zone)+'"><title>Head '+id+' · Zone '+a.zone+' · '+a.arc+'° · '+fmt(a.radius)+' ft · '+fmt(a.flow,2)+' GPM</title></circle>'+number;
  }).join('')+
  marker(p.manifold,'V','#68482e',-dir)+marker(p.source,'S','#183b61',dir)+
  '<text x="'+(x+w/2)+'" y="'+(end+3.35*u)+'" fill="#566d7c" font-size="'+3.5*u+'" font-family="sans-serif" text-anchor="middle">Street</text>';
 return {view,artwork};
}
export function planFile(project,q,p,s){
 const {view,artwork}=drawing(q,p,0,true,true);
 const title=[project.name,q.code,q.name].filter(Boolean).join(' · ');
 const rows=Math.ceil(p.zones.length/4),height=1010+rows*30;
 const text=(x,y,message,size=16)=>'<text x="'+x+'" y="'+y+'" font-size="'+size+'">'+esc(message)+'</text>';
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="820" height="'+height+'" viewBox="0 0 820 '+height+'" font-family="sans-serif" fill="#22324a"><rect width="100%" height="100%" fill="#fff"/>'+
  text(34,40,'AcornDoor · Irrigation · Production draft',19)+text(34,77,title.slice(0,60),22)+text(34,106,placement(q).slice(0,80),17)+
  '<svg x="30" y="126" width="760" height="682" viewBox="'+view.join(' ')+'">'+artwork+'</svg>'+
  text(34,836,p.heads.length+' heads · '+fmt(pipeLength(p))+' ft routed pipe · '+fmt(p.coverage)+'% sampled yard coverage')+
  text(34,862,'S = supply · V = valves at or near supply · '+s.gpm+' GPM per zone · '+s.radius+' ft maximum throw')+
  p.zones.map((z,i)=>'<g fill="'+zoneColor(z.id)+'">'+text(34+i%4*190,899+Math.floor(i/4)*30,'Zone '+z.id+' · '+fmt(z.flow,2)+' GPM',15)+'</g>').join('')+
  text(34,height-94,basis,15)+text(34,height-68,'Draft for estimating only. Review field checks and allowances in the lot CSV.',16)+text(34,height-40,'Confirm supply, pressure, piping, nozzle placement and backflow requirements before ordering.',15)+'</svg>';
 return new Blob([svg],{type:'image/svg+xml;charset=utf-8'});
}
export function lotFile(project,q,p,s){
 const csv=(...cells)=>cells.map(v=>{
  let a=typeof v==='number'?String(+v.toFixed(3)):String(v??'').replace(/[\r\n\t]+/g,' ');
  if(typeof v==='string'&&/^\s*[=+@-]/.test(a))a="'"+a;
  return '"'+a.replace(/"/g,'""')+'"';
 }).join(',');
 const fields=[['Project',project.name],['Sheet',q.code],['Lot',q.name],['Placement',placement(q)],['Stage','Production draft'],['Basis',basis],...keys.map(k=>[labels[k],s[k]]),
  ['Supply point',s.source?'User placement':'Assumed'],['Source X (ft)',p.source[0]],['Source Y (ft)',p.source[1]],['Valve manifold X (ft)',p.manifold[0]],['Valve manifold Y (ft)',p.manifold[1]],['Yard (sq ft)',p.area],['Sampled coverage (%)',p.coverage]];
 const rows=[csv('Irrigation takeoff','Quantity','Unit','Basis'),...p.materials.map(m=>csv(m.name,m.qty,m.unit,m.note)),'',
  csv('Zone','Heads','Flow (GPM)','Routed pipe (ft)'),...p.zones.map(z=>csv(z.id,z.heads,z.flow,z.length)),'',
  csv('Plan','Value'),...fields.map(a=>csv(...a)),'',csv('Field checks'),...[caution,...warnings(q,p)].map(m=>csv(m)),'',
  csv('Head schedule · Production draft'),
  csv('Coordinates are local feet from the Lot quantities placement origin. X increases to the right and Y increases down the drawing toward the street.'),
  csv('Start angle is clockwise from positive X. Spray sweeps clockwise through the listed arc. The boundary vertices below are local references only.'),
  csv('Head','Zone','X (ft)','Y (ft)','Arc (deg)','Start angle (deg)','Radius (ft)','Flow (GPM)'),
  ...p.heads.map((h,i)=>csv(i+1,h.zone,h.x,h.y,h.arc,h.angle,h.radius,h.flow)),'',
  csv('Lot vertex','X (ft)','Y (ft)'),...q.boundary.map(([x,y],i)=>csv(i+1,x,y))];
 return new Blob(['\uFEFF'+rows.join('\r\n')],{type:'text/csv;charset=utf-8'});
}

export function openIrrigation({project,results,pos,showModal,valid,load,save,download,exportAll,setDirty=()=>{}}){
 if(!valid()||!results[pos])return;
 let ri=pos,q,zone=0,spray=true,placing=false,dirty=false,tab='materials',p,source,s,baseline;
 const title=['Irrigation','Production',project.name].filter(Boolean).join(' · ');
 const d=showModal('ir-dialog',title,`
 <div class="ir-header">
  <select aria-label="Irrigation lot" data-ir="lot">${results.map((a,i)=>'<option value="'+i+'">'+esc([a.name,a.code].filter(Boolean).join(' · '))+'</option>').join('')}</select>
  <div class="ir-home"><h3 data-ir="name"></h3><small data-ir="description"></small><small>${basis}</small></div>
  <span class="ir-badge">Early estimate</span>
 </div>
 <section class="ir-grid">
  <div class="ir-drawing">
   <div class="ir-tools">
    <select data-ir="zone" aria-label="Show irrigation zone"></select>
    <label><input type="checkbox" checked data-ir="spray">Spray</label>
    <button type="button" data-ir="place">Set supply</button>
   </div>
   <div class="ir-board" data-ir="board"><div data-ir="canvas"></div><span data-ir="prompt" role="status" hidden></span>
    <div data-ir="zoom" class="ir-zoom"><button type="button" data-ir="plus" aria-label="Zoom in">+</button><button type="button" data-ir="minus" aria-label="Zoom out">−</button><button type="button" data-ir="fit" aria-label="Fit irrigation plan">Fit</button></div></div>
   <div class="ir-key"><span data-ir="head" role="status"><i></i>Tap a head</span><span><i></i>Pipe</span><span data-ir="supply"></span><span data-ir="valve"></span></div>
  </div>
  <div class="ir-estimate">
   <div data-ir="summary" class="ir-stats"></div>
   <div class="ir-tabs" role="group" aria-label="Irrigation details">
    <button type="button" data-ir-tab="materials">Materials</button><button type="button" data-ir-tab="zones">Zones</button><button type="button" data-ir-tab="settings">Assumptions</button>
   </div>
   <div class="ir-panel" data-ir="panel" tabindex="0">
    <div data-ir="materials"></div>
    <div data-ir="zones" hidden></div>
    <form data-ir="settings" hidden>
     <h3>Inputs for this lot</h3>
     <p>Start with example values. Enter usable flow at operating pressure and match the nozzle to its performance chart.</p>
     <div class="ir-fields">${keys.map(k=>'<label>'+labels[k]+'<input name="'+k+'" type="number" step="any" required inputmode="decimal" min="'+bounds[k][0]+'" max="'+bounds[k][1]+'"></label>').join('')}</div>
     <p data-ir="settingsHint"></p>
     <div class="ir-edit"><button type="button" data-ir="auto">Reset supply</button><button type="button" data-ir="reset">Use examples</button></div>
     <p data-ir="error" role="alert" hidden></p>
     <button type="submit" data-ir="save" class="lq-primary">Save assumptions</button>
    </form>
   </div>
   <details class="ir-checks" data-ir="checks"><summary data-ir="checkTitle"></summary><div data-ir="notes"></div></details>
  </div>
 </section>
 <footer class="ir-foot">
  <div><b role="status" data-ir="status"></b><small>Both project exports use this draft and each other lot’s saved or example inputs.</small></div>
  <button type="button" data-ir="pack">All plans ZIP</button><button type="button" data-ir="all">All lots CSV</button><button type="button" data-ir="plan">Save plan SVG</button><button type="button" data-ir="csv" class="lq-primary">Lot CSV</button>
 </footer>`);
 const get=k=>d.querySelector('[data-ir="'+k+'"]');
 const form=get('settings'),field=k=>form.elements.namedItem(k);
 const tabs=[...d.querySelectorAll('[data-ir-tab]')];
 const active=()=>valid()&&d.open&&d.classList.contains('ir-dialog');
 function view(key){
  tab=key;
  for(const b of tabs){
   const show=b.dataset.irTab===key;
   b.setAttribute('aria-pressed',show);
   get(b.dataset.irTab).hidden=!show;
  }
  get('panel').scrollTop=0;
 }
 function setInputs(values){
  for(const k of keys)field(k).value=values[k]??defaults[k];
  source=Array.isArray(values.source)?values.source.slice():null;
 }
 function values(){
  const current=Object.fromEntries(keys.map(k=>[k,field(k).valueAsNumber]));
  if(source)current.source=source.slice();
  return current;
 }
 function editState(){
  dirty=JSON.stringify(values())!==baseline;
  setDirty(dirty);
  const invalid=keys.find(k=>!field(k).validity.valid);
  get('status').textContent=dirty?'Unsaved inputs · Save in Assumptions':load(ri)?.gpm?'Lot inputs on file':'Using example inputs';
  get('all').disabled=get('pack').disabled=!!invalid;
  get('error').hidden=!invalid;
  if(invalid){
   const [min,max]=bounds[invalid];
   get('error').textContent=labels[invalid]+' must be between '+min+' and '+max+'.';
  }
  return !invalid;
 }
 function place(on,msg=''){
  placing=on;
  get('place').textContent=on?'Cancel':'Set supply';
  get('place').setAttribute('aria-pressed',on);
  get('board').classList.toggle('ir-placing',on);
  get('prompt').textContent=msg||(on?'Tap the lawn at the water supply.':'');
  get('prompt').hidden=!msg&&!on;
 }
 // Keep the original foot grid when zooming, so picking a supply after
 // panning stores the exact same coordinate as it would in the fitted view.
 const stage=get('canvas');
 let extents=null,zoom=1,cx,cy;
 function matrix(){
  if(!extents||!get('map'))return null;
  const w=stage.clientWidth,h=stage.clientHeight;
  if(!w||!h)return null;
  const scale=Math.min(w/extents[2],h/extents[3])*zoom;
  return {...viewMatrix(w,h,cx,cy,scale,0),zoom};
 }
 function transform(){
  if(!extents||!get('map'))return;
  const [x,y,w,h]=extents;
  const a=w/(2*zoom),b=h/(2*zoom);
  cx=clamp(cx,x+a,x+w-a);cy=clamp(cy,y+b,y+h-b);
  get('map').setAttribute('viewBox',[cx-a,cy-b,2*a,2*b].join(' '));
  get('plus').disabled=zoom>=10;
  get('minus').disabled=get('fit').disabled=zoom<=1;
 }
 function change(pt,x,y,next){
  const m=matrix();if(!m)return;
  zoom=clamp(next,1,10);
  [cx,cy]=anchored(m.width,m.height,pt,x,y,m.scale*zoom/m.zoom,0);
  transform();
 }
 const motion=trackPlan(stage,{current:matrix,change});
 d.cleanup=()=>motion.destroy();
 get('plus').onclick=()=>{zoom=Math.min(10,zoom*1.65);transform();};
 get('minus').onclick=()=>{zoom=Math.max(1,zoom/1.65);transform();};
 get('fit').onclick=()=>{zoom=1;transform();};
 stage.addEventListener('wheel',e=>{
  const m=matrix();if(!m)return;
  e.preventDefault();
  const rect=stage.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;
  change(sourcePoint(m,x,y),x,y,zoom*Math.exp(clamp(-e.deltaY*.002,-.6,.6)));
 },{passive:false});
 function draw(){
  if(p.error)return;
  const {view,artwork}=drawing(q,p,zone,spray);
  get('zone').value=String(zone);
  get('canvas').innerHTML='<svg data-ir="map" viewBox="'+view.join(' ')+'" role="img" aria-label="'+esc([q.name,q.plan,'Irrigation draft',zone?'Zone '+zone:'All zones'].join(' · '))+'">'+artwork+'</svg>';
  motion.reset();extents=view;
  if(zoom===1){cx=view[0]+view[2]/2;cy=view[1]+view[3]/2;}
  transform();
  get('head').innerHTML='<i></i>Tap a head';
  get('supply').textContent='S · Supply'+(source?'':' (assumed)');
  get('valve').textContent='V · Valves';
  for(const el of d.querySelectorAll('[data-ir-zone]'))el.setAttribute('aria-pressed',Number(el.dataset.irZone)===zone);
 }
 function render(){
  if(!active())return;
  s=values();
  const ok=editState();
  zone=0;place(false);
  if(!ok)p={error:'Check the highlighted inputs in Assumptions.'};
  else if(q.status==='hold')p={error:q.reason||'Confirm a house placement and driveway in Lot quantities.'};
  else p=planIrrigation(q,s);
  for(const key of ['plan','csv','zone','spray','place','save'])get(key).disabled=!!p.error;
  get('zoom').hidden=!!p.error;
  get('auto').disabled=!source;
  get('settingsHint').textContent=source?'This lot uses your chosen supply point.':'The water supply location is assumed. Use Set supply to move it to a point on the lawn.';
  const notes=p.error?[p.error]:warnings(q,p);
  get('checkTitle').textContent='Field checks'+(notes.length?' · '+notes.length+' flagged':'');
  get('notes').innerHTML='<p>'+caution+'</p>'+(notes.length?'<ul>'+notes.map(note=>'<li>'+esc(note)+'</li>').join('')+'</ul>':'');
  get('zone').innerHTML='<option value="0">All zones</option>';
  if(p.error){
   get('canvas').innerHTML='<p role="alert">'+esc(p.error)+'</p>';
   get('summary').hidden=true;
   get('supply').textContent=get('valve').textContent='';
   get('zones').innerHTML=get('materials').innerHTML='<p>Select a lot with a usable placement and check the inputs before estimating.</p>';
   return;
  }
  get('summary').hidden=false;
  get('summary').innerHTML=[[p.heads.length,'Heads'],[p.zones.length,'Zones'],[fmt(pipeLength(p),0)+' ft','Routed pipe'],[fmt(p.coverage,0)+'%','Sampled cover']].map(([n,l])=>'<div><b>'+n+'</b><small>'+l+'</small></div>').join('');
  for(const z of p.zones)get('zone').add(new Option('Zone '+z.id+' · '+fmt(z.flow,2)+' GPM',String(z.id)));
  get('materials').innerHTML='<table><thead><tr><th>Material</th><th>Quantity</th></tr></thead><tbody>'+p.materials.map(m=>'<tr><td><b>'+esc(m.name)+'</b><small>'+esc(m.note)+'</small></td><td>'+fmt(m.qty,2)+' '+esc(m.unit)+'</td></tr>').join('')+'</tbody></table>';
  get('zones').innerHTML='<p>Tap a zone to isolate its heads and pipes. Estimated spray reaches '+fmt(p.coverage)+'% of the sampled '+fmt(p.area,0)+' sq ft yard. Check overlap and overspray in the field.</p>'+
   p.zones.map(z=>'<button type="button" data-ir-zone="'+z.id+'"><i style="background:'+zoneColor(z.id)+'"></i>Zone '+z.id+'<span>'+z.heads+' heads · '+fmt(z.length)+' ft</span><b>'+fmt(z.flow,2)+' GPM</b></button>').join('');
  draw();
 }
 function loadRow(i){
  zoom=1;ri=i;q=results[ri];get('lot').value=String(ri);
  get('name').textContent=q.plan||'No house selected';
  get('description').textContent=q.plan?placement(q).slice(q.plan.length+3):'Check the lot layout';
  get('checks').open=false;
  setInputs(load(ri)||{});baseline=JSON.stringify(values());render();view(tab);
 }
 get('lot').onchange=e=>{
  if(!active())return;
  if(dirty&&!confirm('Discard the unsaved irrigation inputs on '+q.name+'?')){get('lot').value=String(ri);return;}
  loadRow(+e.target.value);
 };
 for(const b of tabs)b.onclick=()=>view(b.dataset.irTab);
 get('zone').onchange=e=>{zone=+e.target.value;draw();};
 get('zones').onclick=e=>{
  const el=e.target.closest('[data-ir-zone]');
  if(el){zone=zone===+el.dataset.irZone?0:+el.dataset.irZone;draw();}
 };
 get('spray').onchange=e=>{spray=e.target.checked;draw();};
 get('place').onclick=()=>place(!placing);
 get('canvas').onclick=e=>{
  if(!active()||p?.error)return;
  const svg=get('map'),matrix=svg?.getScreenCTM();
  if(!matrix)return;
  const pt=svg.createSVGPoint();pt.x=e.clientX;pt.y=e.clientY;
  const pos=pt.matrixTransform(matrix.inverse());
  const point=[pos.x,pos.y].map(v=>+v.toFixed(3));
  if(!placing){
   let nearest=null,dist=19;
   for(const h of p.heads){
    if(zone&&zone!==h.zone)continue;
    const d=Math.hypot(h.x-pos.x,h.y-pos.y)*Math.abs(matrix.a);
    if(d<dist){nearest=h;dist=d;}
   }
   const h=nearest;
   if(h)get('head').textContent='Head '+(1+p.heads.indexOf(h))+' · Zone '+h.zone+' · '+h.arc+'° · '+fmt(h.radius)+' ft · '+fmt(h.flow,2)+' GPM';
   else get('head').innerHTML='<i></i>Tap a head';
   return;
  }
  const attempt=planIrrigation(q,{...s,source:point});
  if(attempt.error)return place(true,attempt.error);
  source=point;render();view('settings');
 };
 get('auto').onclick=()=>{source=null;render();};
 get('reset').onclick=()=>{setInputs(defaults);render();};
 form.oninput=render;
 form.onsubmit=e=>{
  e.preventDefault();
  if(!active()||p.error||!form.reportValidity())return;
  if(save(ri,values())){
   baseline=JSON.stringify(values());editState();
   get('status').textContent='Inputs applied to '+q.name;
  }else get('status').textContent='Unable to apply inputs. Reopen Lot quantities.';
 };
 get('plan').onclick=()=>{if(active()&&!p.error)download(file(project,q)+'.svg',planFile(project,q,p,s));};
 get('csv').onclick=()=>{if(active()&&!p.error)download(file(project,q)+'.csv',lotFile(project,q,p,s));};
 get('all').hidden=get('pack').hidden=!exportAll;
 get('pack').onclick=()=>{if(active()&&form.checkValidity())exportAll(get('pack'),ri,values(),true);};
 get('all').onclick=()=>{if(active()&&form.checkValidity())exportAll(get('all'),ri,values());};
 loadRow(ri);
}
