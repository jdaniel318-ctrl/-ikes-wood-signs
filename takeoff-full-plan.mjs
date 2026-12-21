import {angleKey,screenPoint,toMatrix} from './takeoff-turn.mjs?v=r42';
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
import {sheetWindow} from './takeoff-sheet-window.mjs?v=r42';
import {quantities,simplePolygon,distance} from './takeoff-model.mjs';
const $=id=>document.getElementById(id);
const fmt=(n,d=2)=>n.toLocaleString('en-US',{maximumFractionDigits:d});
const result=(m,scale)=>Object.entries(quantities(m,scale)).map(([u,v])=>fmt(v)+' '+u).join(' · ');
const minPoints={line:2,strip:2,area:3,volume:3,count:1,scale:2};
const glyphs={
 previous:'M15 5l-7 7 7 7',next:'M9 5l7 7-7 7',layers:'M2 8l10-5 10 5-10 5z M3 12l9 5 9-5 M3 16l9 5 9-5',
 measure:'M3 15L15 3l6 6L9 21z M9 9l3 3 M12 6l2 2 M6 12l2 2',
 back:'M8 4L3 9l5 5 M3 9h12a5 5 0 0 1 0 10h-4',expand:'M3 9V3h6 M15 3h6v6 M3 15v6h6 M15 21h6v-6',
 minus:'M5 12h14',plus:'M5 12h14 M12 5v14',close:'M6 6l12 12 M6 18L18 6',
 cross:'M4 5l16 14 M20 5L4 19'
};
const icon=k=>'<svg viewBox="0 0 24 24" class="fp-icon" aria-hidden="true"><path d="'+glyphs[k]+'"/></svg>';
const btn=(id,label,k,cls='',show=false)=>'<button id="'+id+'" type="button" class="'+cls+'" title="'+label+'" aria-label="'+label+'">'+(k?icon(k):'')+(!k||show?'<span>'+label+'</span>':'')+'</button>';
const svg=(parent,tag,attrs)=>{
 const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
 for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);
 parent.append(el);return el;
};
function boundary(points,pad=0){
 let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
 for(const [x,y] of points){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}
 return l<r&&t<b?[l-pad,t-pad,r+pad,b+pad]:null;
}
const names={line:'Length',area:'Area',count:'Count',strip:'Run',volume:'Volume',scale:'Scale'};
const shapeMode=m=>m==='strip'?'line':m==='volume'?'area':m;
function markPath(group,m,color,extra=false){
 const pts=m.points;
 if(!pts?.length)return;
 const polygon=shapeMode(m.mode)==='area';
 const props={stroke:color,'stroke-width':extra?2.5:2,'stroke-linecap':'round','stroke-linejoin':'round','vector-effect':'non-scaling-stroke'};
 if(m.mode==='count'){
  for(const [cx,cy] of pts)svg(group,'circle',{cx,cy,r:6,fill:color,...props,stroke:'white','stroke-width':1.3});
 }else if(pts.length>1){
  svg(group,polygon?'polygon':'polyline',{points:pts.map(p=>p.join(',')).join(' '),fill:polygon?color:'none','fill-opacity':.19,...props});
 }
}
function chrome(){
 return `<div class="fp-head">
  <div class="fp-pages">${btn('fpPrev','Previous sheet','previous')}
   <label class="fp-sheetChoice"><small id="fbFrom"></small><b id="fbDrawTitle"></b><select id="fpSheets" aria-label="Jump to sheet"></select></label>
   ${btn('fpNext','Next sheet','next')}
  </div>
  <div class="fp-tools">${btn('fpReturn','Previous drawing','back')}${btn('fpLayers','Layers','layers','',true)}${btn('fpMeasure','Measure','measure','',true)}${btn('fbDone','Done',null,'fp-main')}</div>
 </div>
 <div class="fp-scene">
  <div id="fbScroll" tabindex="0" aria-label="Plan. Pinch to zoom, twist two fingers to rotate and drag to move. Use arrow keys to pan.">
   <canvas class="fp-sheet" hidden></canvas><canvas class="fp-sharp" hidden></canvas>
   <svg class="fp-ink" aria-hidden="true"><g id="fpGeometry"></g><g id="fpTrace"></g></svg>
   <div id="fpLabel" hidden></div>
  </div>
  <button id="fpReview" type="button" hidden></button>
  <div id="fbDrawStatus"  role="status" hidden></div>
  <div class="fp-zoom"><button id="fpStraight" type="button" title="Reset rotation" hidden>↺ <span></span></button>${btn('fbMinus','Zoom out','minus')}${btn('fbFit','Fit')}${btn('fbPlus','Zoom in','plus')}</div>
  <div class="fp-scaleBox" id="fpScaleBox" hidden><span id="fpScaleValue"></span><i></i></div>
  <div class="fp-pop" id="fpLayerPanel" hidden>
   <div class="fp-line"><strong>Drawing layers</strong>${btn('fpLayerDone','Close layers','close')}</div>
   <label><input id="fpShowLots" type="checkbox"><span>Lot outlines</span></label>
   <label><input id="fpShowMarks" type="checkbox"><span>Saved takeoff</span></label>
   <p id="fpLayerInfo"></p>
  </div>
  <form id="fpSavePanel" class="fp-pop" hidden>
   <div class="fp-line"><strong>Add to takeoff</strong>${btn('fpDismiss','Close form','close')}</div>
   <label>Item<select id="fpItem" required></select></label>
   <label id="fpDepthRow" hidden><span></span><input id="fpDepth" type="number" min=".001" step="any" inputmode="decimal"></label>
   <label>Label or lot <input id="fpTag" type="text" maxlength="120" placeholder="Optional"></label>
   <p id="fpSaveInfo"></p><b id="fpAmount"></b>
   <p>This adds a measured item to the project. Check for overlap with existing quantities.</p>
   <button class="fp-main" type="submit" id="fpCommit">Add to takeoff</button>
  </form>
  <form class="fp-pop" id="fpCalPanel" hidden>
   <div class="fp-line"><strong>Set check scale</strong>${btn('fpCancelCal','Cancel scale','close')}</div>
   <label>Known length in feet<input required min=".001" step="any" type="number" inputmode="decimal" id="fpFeet"></label>
   <p>This scale stays in this view until you add a measurement.</p>
   <button class="fp-main" type="submit">Use length</button>
  </form>
 </div>
 <div class="fp-dock" id="fpDock" hidden>
  <div id="fpModes" aria-label="Measurement method">
   ${['line','area','count','scale'].map(k=>'<button type="button" data-fp-mode="'+k+'">'+names[k]+'</button>').join('')}
  </div>
  <div id="fpRead" role="status"></div>
  <div class="fp-actions">${btn('fpUndo','Undo','back','',true)}${btn('fpClear','Clear')}${btn('fpAdd','Add to takeoff',null,'fp-main')}</div>
 </div>`;
}
export function fullPlan(host,description){
 const dialog=document.createElement('dialog');dialog.id='fbDrawing';dialog.setAttribute('aria-labelledby','fbDrawTitle');dialog.innerHTML=chrome();document.body.append(dialog);
 const stage=$('fbScroll'),sheetSelect=$('fpSheets'),groups=$('fpGeometry'),trace=$('fpTrace'),lotCheck=$('fpShowLots'),markCheck=$('fpShowMarks');
 const panels=['fpSavePanel','fpLayerPanel','fpCalPanel'];
 const states=new WeakMap();
 let project=null,s=null,records=null,sourceSheet=null,previous=null,origin=null,active=null,dimensions=null,frame=null,token=0;
 let measuring=false,manual=null,notice=0,lastScale=0,review=-1;
 const surface=sheetWindow(stage,{draw,tap,coast:()=>!measuring&&!manual});
 const title=sh=>{const d=description(sh);return d.code+' · '+d.title;};
 const valid=()=>dialog.open&&project===host.project()&&project.sheets.includes(s);
 const calibrated=()=>s.scale||active.scale;
 const mode=()=>manual?.mode||active.mode;
 const points=()=>manual?.points||active.points[active.mode];
 const menu=()=>panels.find(k=>!$(k).hidden);
 function pop(name){
  for(const id of panels)$(id).hidden=name!==id;
  $('fpLayers').setAttribute('aria-expanded',String(name==='fpLayerPanel'));
 }
 function status(msg='',short=false){
  clearTimeout(notice);const node=$('fbDrawStatus');node.textContent=msg;node.hidden=!msg;
  if(short)notice=setTimeout(()=>{node.hidden=true;},3200);
 }
 function remember(){
  if(!active)return;
  const v=surface.snapshot();if(v)active.view=v;
  active.lots=lotCheck.checked;active.marks=markCheck.checked;
 }
 function close(){
  if(!dialog.open)return;
  sceneWatch.disconnect();hideReview();remember();token++;surface.clear();status();pop();dialog.close();
  if(manual)host.repaint();
  if(origin?.isConnected)origin.focus({preventScroll:true});
  project=s=active=dimensions=frame=origin=records=sourceSheet=previous=manual=null;
  trace.replaceChildren();groups.replaceChildren();sheetSelect.replaceChildren();$('fpLabel').hidden=true;
 }
 function back(){
  if(menu()){if(menu()==='fpCalPanel')active.points.scale=[];pop();update();return;}
  if(measuring&&!manual){measuring=false;update();return;}
  close();
 }
 dialog.oncancel=e=>{e.preventDefault();back();};$('fbDone').onclick=close;
 window.addEventListener('message',e=>{
  if(dialog.open&&e.origin===location.origin&&e.source===window.parent&&e.data==='request-takeoff-close'){e.stopImmediatePropagation();back();}
 },true);
 dialog.addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();back();return;}
  if(e.target.closest('input,select,form'))return;
  const moves={ArrowUp:[0,80],ArrowDown:[0,-80],ArrowLeft:[80,0],ArrowRight:[-80,0]};
  if(moves[e.key]){e.preventDefault();surface.pan(...moves[e.key]);}
  if(e.key==='+'||e.key==='=')surface.step(1.5);
  if(e.key==='-')surface.step(1/1.5);
  if(e.key==='0')surface.fit();
 });
 function hideReview(){
  review=-1;$('fpReview').hidden=true;
 }
 $('fpReview').onclick=()=>{
  if(!valid()||review<0||!host.previews?.(s))return;
  const lot=review,page=s;close();host.reviewLot(page,lot);
 };
 const sceneWatch=new MutationObserver(()=>{
  if(valid()&&lotCheck.checked&&host.previews?.(s))renderLayers();
 });
 function renderLayers(){
  groups.replaceChildren();if(!dimensions)return;
  const previews=host.previews?.(s);
  if(lotCheck.checked){
   for(const [i,lot] of (s.lots||[]).entries()){
    markPath(groups,{mode:'area',points:lot.points},i===review?'#b54616':'#4167b2');
    const house=previews?.[i]?.house;
    if(house?.parts){
     const weight={body:0,extra:1,garage:2,porch:3};
     for(const {kind,points} of [...house.parts].sort((a,b)=>(weight[a.kind]??1)-(weight[b.kind]??1))){
      const fill=kind==='garage'?'#c9dae9':kind==='porch'?'#f6e4bd':house.color||'#377e74';
      svg(groups,'polygon',{'data-part':kind,points,fill,'fill-opacity':.86,stroke:'#385660','stroke-width':1.1,'vector-effect':'non-scaling-stroke'});
     }
    }else if(house?.points)svg(groups,'polygon',{points:house.points,fill:'#377e74','fill-opacity':.62,stroke:'#145456','stroke-width':1.5,'vector-effect':'non-scaling-stroke'});
   }
  }
  $('fpShowLots').nextElementSibling.textContent=previews?'Lots and house previews':'Lot outlines';
  const marks=records&&s===sourceSheet?records:s.marks.filter(m=>project.items[m.item]?.visible).map(m=>({m}));
  if(markCheck.checked)for(const {m,category} of marks)markPath(groups,m,category==='extra'||m.mode==='count'?'#b66a0b':'#007b71',true);
  $('fpLayerInfo').textContent=(s.lots?.length||0)+' lot boundaries · '+marks.length+' measured items. Teal shows paths and areas. Amber shows counts and extra walk areas.';
  lotCheck.disabled=!s.lots?.length;markCheck.disabled=!marks.length;
  $('fpLayers').disabled=lotCheck.disabled&&markCheck.disabled;
  $('fpLayers').setAttribute('aria-pressed',String(lotCheck.checked&&!lotCheck.disabled||markCheck.checked&&!markCheck.disabled));
  lastScale=0;if(frame)draw(frame);
 }
 function draw(v){
  if(!dimensions||!valid())return;
  frame=v;
  const {scale:k,zoom}=v;
  angleKey($('fpStraight'),v.angle);
  groups.setAttribute('transform','matrix('+toMatrix(v).join(' ')+')');
  if(k!==lastScale){
   for(const c of groups.querySelectorAll('circle'))c.setAttribute('r',6/k);
   lastScale=k;
   const cssScale=calibrated();
   $('fpScaleBox').hidden=!cssScale;
   if(cssScale){
    const available=95*cssScale/k,power=Math.pow(10,Math.floor(Math.log10(available)));
    const feet=[1,2,5,10].filter(a=>a*power<=available).at(-1)*power;
    $('fpScaleValue').textContent=fmt(feet,4)+' ft';
    $('fpScaleBox').querySelector('i').style.width=feet*k/cssScale+'px';
   }
  }
  $('fbMinus').disabled=zoom<=v.minZoom+1e-7;$('fbPlus').disabled=zoom>=24;
  $('fbFit').textContent=zoom===1?'Fit':Math.round(zoom*100)+'% · Fit';
  drawCheck();
 }
 function ready(){
  const pts=points(),m=mode();
  return pts.length>=minPoints[m]&&(m==='count'||!!calibrated())&&m!=='scale'&&
   (shapeMode(m)!=='area'||simplePolygon(pts));
 }
 function read(){
  const pts=points(),m=mode();
  if(m==='scale')return pts.length===2?'Enter the known length.':pts.length?'Tap the second endpoint.':'Tap one end of a known length.';
  if(m!=='count'&&!calibrated())return 'Set scale first or choose Count.';
  if(pts.length<minPoints[m])return pts.length?pts.length+' marked · Tap the next point.':m==='count'?'Tap each location.':m==='area'?'Tap around a boundary.':'Tap two or more points.';
  if(!ready())return 'Boundary crosses or has no area. Undo a point.';
  return result(manual||{mode:m,points:pts},calibrated());
 }
 function drawCheck(){
  trace.replaceChildren();const label=$('fpLabel');label.hidden=true;
  if(!measuring||!dimensions||!frame)return;
  const {width,height}=frame;
  const pts=points().map(([u,v])=>screenPoint(frame,u,v));
  if(!pts.length)return;
  const m=mode();
  if(m!=='count')markPath(trace,{points:pts,mode:m},'#c54c10',true);
  for(const [cx,cy] of pts)svg(trace,'circle',{cx,cy,r:5,fill:'#d04c0b',stroke:'white','stroke-width':1.7});
  const [a,b]=pts.at(-1);
  if(a<0||b<0||a>width||b>height||!ready())return;
  label.hidden=false;label.textContent=read();
  label.style.left=clamp(a+12,6,width-label.offsetWidth-6)+'px';
  label.style.top=clamp(b-42,5,height-44)+'px';
 }
 function update(){
  if(!valid())return;
  $('fpMeasure').setAttribute('aria-pressed',String(measuring));$('fpMeasure').disabled=!dimensions||!!manual;
  $('fpDock').hidden=!measuring;
  $('fpModes').hidden=!!manual;
  $('fpClear').disabled=$('fpUndo').disabled=!points().length;
  $('fpClear').hidden=!!manual;
  $('fpRead').textContent=measuring?(manual?project.items[manual.item].name+' · ':'')+read():'';
  $('fpAdd').textContent=manual?'Finish':'Add to takeoff';
  $('fpAdd').disabled=!dimensions||!ready()||!host.canAdd(s,manual);
  for(const b of dialog.querySelectorAll('[data-fp-mode]')){
   b.setAttribute('aria-pressed',String(b.dataset.fpMode===mode()));b.hidden=b.dataset.fpMode==='scale'&&!!s.scale;
  }
  drawCheck();
 }
 function tap(pt,k){
  if(!valid()||!dimensions)return;
  if(menu()){back();return;}
  if(!measuring){
   if(lotCheck.checked&&s.lots?.length){
    const i=s.lots.findIndex(lot=>inside(pt,lot.points));
    if(i>=0){
     const rows=host.previews?.(s),name=s.lots[i].name||'Lot '+(i+1);
     if(!rows){status(name,true);return;}
     const house=rows[i]?.house;review=i;status();
     $('fpReview').textContent=name+(house?' · '+house.label+' · '+house.width+' × '+house.depth+' ft':'')+(rows[i]?.status&&document.body.dataset.acornPage==='home'?'  ·  Lot approvals  ›':'  ·  Open Lot fit  ›');
     $('fpReview').hidden=false;renderLayers();return;
    }
    hideReview();renderLayers();
   }
   return;
  }
  const m=mode(),pts=points();
  if(m!=='count'&&m!=='scale'&&!calibrated()){status('Choose Scale and tap a known plan dimension.',true);return;}
  if(pts.length&&distance(pt,pts.at(-1))<3/k)return;
  pts.push(pt);status();
  if(m==='scale'&&pts.length===2){$('fpFeet').value='';pop('fpCalPanel');$('fpFeet').focus({preventScroll:true});}
  update();
 }
 function inside([x,y],ring){
  let hit=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
   const [a,b]=ring[i],[c,d]=ring[j];if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)hit=!hit;
  }
  return hit;
 }
 function pickMode(k){
  if(manual)return;
  if(active.mode==='scale'||k==='scale')active.points.scale=[];
  active.mode=k;pop();status();update();
 }
 $('fpCalPanel').onsubmit=e=>{
  e.preventDefault();if(!valid()||points().length!==2||mode()!=='scale')return;
  const ratio=$('fpFeet').valueAsNumber/distance(...points());
  if(!Number.isFinite(ratio)||ratio<=0)return;
  active.scale=ratio;lastScale=0;pickMode('line');if(frame)draw(frame);
  status('Check scale set for this drawing.',true);
 };
 $('fpCancelCal').onclick=()=>pickMode('line');
 $('fpModes').onclick=e=>{const b=e.target.closest('[data-fp-mode]');if(b)pickMode(b.dataset.fpMode);};
 $('fpUndo').onclick=()=>{points().pop();status();update();};
 $('fpClear').onclick=()=>{points().length=0;status();update();};
 $('fpMeasure').onclick=()=>{measuring=!measuring;hideReview();renderLayers();pop();status();update();};
 $('fpLayers').onclick=()=>pop(menu()==='fpLayerPanel'?'':'fpLayerPanel');
 $('fpLayerDone').onclick=()=>pop();
 lotCheck.onchange=markCheck.onchange=()=>{hideReview();renderLayers();};
 $('fpStraight').onclick=()=>surface.straighten();
 $('fbFit').onclick=()=>surface.fit();$('fbPlus').onclick=()=>surface.step(1.6);$('fbMinus').onclick=()=>surface.step(1/1.6);
 function finish(m){
  if(!valid()||!ready()||!host.canAdd(s,manual))return;
  const hold=manual;
  const ok=host.add(s,m,calibrated(),hold);
  if(!ok){status('The project is busy. Try again when the current edit is complete.',true);return;}
  if(hold){manual=null;measuring=false;nav();}
  else active.points[active.mode]=[];
  pop();records=null;markCheck.checked=true;renderLayers();update();status('Added to takeoff · '+result(m,s.scale),true);
 }
 const item=$('fpItem');
 function candidate(){
  const i=Number(item.value),m=project.items[i]?.mode,depth=$('fpDepth').valueAsNumber;
  if(!item.value||shapeMode(m)!==mode())return null;
  const mark={item:i,mode:m,points:points().map(p=>p.slice()),tag:$('fpTag').value.trim(),width:0,depth:0};
  if(m==='strip')mark.width=depth;
  if(m==='volume')mark.depth=depth;
  return mark;
 }
 function preview(){
  const m=candidate(),sized=m?.mode==='strip'||m?.mode==='volume';
  $('fpDepthRow').hidden=!sized;$('fpDepth').required=sized;$('fpDepth').disabled=!sized;
  $('fpDepthRow').firstChild.textContent=m?.mode==='strip'?'Run width in feet':'Average depth in feet';
  const ok=m&&(!sized||$('fpDepth').valueAsNumber>0);
  $('fpCommit').disabled=!ok;
  $('fpAmount').textContent=ok?result(m,calibrated()):'';
  $('fpSaveInfo').textContent=!s.scale&&mode()!=='count'?'Adding this item will also set the scale of '+description(s).code+' from your check.':'';
 }
 $('fpAdd').onclick=()=>{
  if(!ready()||!host.canAdd(s,manual))return;
  if(manual){finish(manual);return;}
  const rows=project.items.flatMap((entry,i)=>entry.visible&&shapeMode(entry.mode)===mode()?[new Option(entry.name,String(i))]:[]);
  if(!rows.length){status('No matching item is visible. Select a layer under Measurement tools.',true);return;}
  item.replaceChildren(new Option('Choose an item…',''),...rows);
  $('fpTag').value='';$('fpDepth').value='';pop('fpSavePanel');preview();
 };
 item.onchange=()=>{$('fpDepth').value='';preview();};$('fpDepth').oninput=preview;
 $('fpSavePanel').onsubmit=e=>{e.preventDefault();const m=candidate();if(m&&$('fpCommit').disabled===false)finish(m);};
 $('fpDismiss').onclick=()=>pop();
 function nav(){
  const i=project.sheets.indexOf(s);
  $('fbFrom').textContent=(project.name||'Plan')+'  ·  '+(i+1)+' of '+project.sheets.length;
  $('fbDrawTitle').textContent=title(s);sheetSelect.value=String(i);
  $('fpPrev').disabled=!!manual||i===0;$('fpNext').disabled=!!manual||i===project.sheets.length-1;
  sheetSelect.disabled=!!manual;
  $('fpReturn').hidden=!previous||!!manual;
  if(previous)$('fpReturn').title='Go back to '+title(previous);
 }
 async function change(next,box=null,homePose=null){
  if(!dialog.open||!project.sheets.includes(next)||next===s||manual&&s)return;
  const id=++token;
  hideReview();remember();previous=s;s=next;dimensions=frame=null;
  const p=project,file=p.sources[s.source];
  if(!states.has(s))states.set(s,{points:{line:[],area:[],count:[],scale:[]},mode:s.scale?'line':'scale',view:null,scale:null,lots:false,marks:false});
  active=states.get(s);active.points.scale=[];
  if(s.scale&&active.mode==='scale')active.mode='line';
  if(!s.scale&&active.scale&&s.marks.some(m=>m.mode!=='count'))active.scale=null;
  if(s===sourceSheet&&(records||manual))active.marks=true;
  if(box)active.lots=true;
  lotCheck.checked=active.lots;markCheck.checked=active.marks;
  nav();pop();groups.replaceChildren();trace.replaceChildren();$('fpLabel').hidden=$('fpScaleBox').hidden=true;
  $('fbMinus').disabled=$('fbFit').disabled=$('fbPlus').disabled=$('fpLayers').disabled=true;
  $('fpStraight').hidden=true;$('fbFit').textContent='Fit';lastScale=0;update();status('Opening '+description(s).code+'…');
  try{
   const dims=await surface.open(async()=>{
    const doc=await host.sourceDoc(file);
    if(id!==token)throw Error('Changed sheet');
    return file.type==='pdf'?{page:await doc.getPage(next.page)}:{image:doc};
   },box||homePose?null:active.view,box,homePose);
   if(!dims||id!==token||!valid())return;
   dimensions=dims;status();$('fbFit').disabled=false;
   renderLayers();update();
  }catch{
   if(id!==token||!valid())return;
   status('This drawing could not open. Choose another sheet or close and retry.');
  }
 }
 sheetSelect.onchange=()=>change(project.sheets[Number(sheetSelect.value)]);
 $('fpPrev').onclick=()=>change(project.sheets[project.sheets.indexOf(s)-1]);
 $('fpNext').onclick=()=>change(project.sheets[project.sheets.indexOf(s)+1]);
 $('fpReturn').onclick=()=>change(previous);
 function open(sh,items=null,context='sheet'){
  if(!sh||dialog.open||!host.project().sheets.includes(sh))return;
  project=host.project();sourceSheet=sh;records=items;origin=document.activeElement;manual=host.draftFor(sh);
  measuring=!!manual||context==='measure';
  sheetSelect.replaceChildren(...project.sheets.map((page,i)=>new Option(title(page),i)));
  if($('acParcels'))sceneWatch.observe($('acParcels'),{childList:true});
  dialog.showModal();
  const lot=host.lotFor(sh);
  const box=context==='community'?boundary((sh.lots||[]).flatMap(l=>l.points)):
   context==='lot'&&lot?boundary(lot.points,Math.max(1,28/(sh.scale||1))):null;
  change(sh,box,context==='community'?host.homeView?.(sh):null);
  $('fbDone').focus({preventScroll:true});
 }
 return {open,close};
}
