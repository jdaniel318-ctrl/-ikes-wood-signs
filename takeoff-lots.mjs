import {sizeGrips} from './takeoff-custom-size.mjs?v=r42';
import {modelsOf} from './takeoff-fit-models.mjs?v=r42';
import {yardTurnLabel} from './takeoff-yard-turns.mjs?v=yardsense18';
import {notePanel,lotNotes,drawNote} from './takeoff-note-map.mjs?v=yardsense18';
import {placementEditor} from './takeoff-placement-editor.mjs?v=r42';
import {mark,sizeLabel,drawMeasures} from './takeoff-property-measures.mjs?v=curbrelief23';
import {screenLot} from './takeoff-overview-worker.mjs?v=r42';
import {communityOverview} from './takeoff-overview.mjs?v=r42';
import {defaultRules,edgeNames,inside,nearestEdge,ready,contours,rect,checkHome,frontClearance,frontAngle,findPlacement} from './takeoff-setbacks.mjs?v=lotgauge13';
import {housePlans} from './takeoff-house-plans.mjs?v=r71a';
import {savedEntry,setApproval,confirmApproval,clearanceSummary} from './takeoff-fit-models.mjs?v=r42';
const $=id=>document.getElementById(id);
const palette={front:'#006d96',street:'#985700',rear:'#982f72',a:'#6f53ab',b:'#705133',unset:'#737d79'};
const lineGreen='#00883f';
const pointString=p=>p.map(q=>q.map(x=>+x.toFixed(2)).join(',')).join(' ');
const units=n=>Number(n.toFixed(1)).toLocaleString('en-US');
export function lotWorkspace(host){
 const {sheet,svg,say,touch,paint}=host;
 let active=false,index=-1,action='',trace=[],visible=true,cache=new WeakMap(),scaleSeen=null;
 const overall=communityOverview({...host,yardTurnsReady:()=>{if(lot()&&!lot().needsPlanReview&&!editor.active())catalog.single();},openLot:i=>{select(i,true);if(!$('lotReviewFlags').hidden)$('lotReviewFlags').open=true;}});
 const lot=()=>sheet()?.lots?.[index];
 let editor,selectedLayer=null,selectedContext=null,lastUnit=1,selectedYards=null;
 const notes=notePanel($('lotReviewFlags'),paintSelected);
 const locked=()=>action==='trace'||!!editor?.active();
 function announceSelection(){host.rememberLot(index);say(lot()?[lot().name+' selected.',catalog.choiceMessage()].filter(Boolean).join(' '):'Select a lot to test a home.');}
 const catalog=housePlans({...host,displayed:()=>selectedContext,automaticTurn:()=>overall.row(index)?.house?.yardTurn,placementsReady:overall.placementsReady,screenRows:overall.screenRows,finishedHouses:overall.finishedHouses,lot,locked,focus,announceSelection,restoreMode(){
  $('quantMode').setAttribute('aria-pressed',String(!active));$('lotMode').setAttribute('aria-pressed',String(active));
  $('quantityReport').hidden=active;
 },cancelMarking(){if(!locked()){action='';$('lotDone').hidden=true;}}});
 function pointOnSheet(event){
  const r=svg.getBoundingClientRect(),sh=host.shape();
  return [(event.clientX-r.left)*sh.w/r.width,(event.clientY-r.top)*sh.h/r.height];
 }
 editor=placementEditor({svg,models:()=>modelsOf(host.project()),context:()=>selectedContext,position:pointOnSheet,redraw:paintSelected,controls:host.controls, getZoom:host.zoom, setZoom:host.setZoom, fitLot:focus, syncPlan:host.syncPlan,
   commit(l,entry){
    if(entry)overall.stagePlacement(index,{id:entry.id,label:entry.label,width:entry.width,depth:entry.depth,
      home:l.keptPlacement.home,points:pointString(rect(entry.home,sheet().scale)),adjusted:true,
      front:frontClearance(entry.frontMargin).label,clearances:clearanceSummary(entry)});
    catalog.clearPreview();changed(l);host.controls();
   },say,available:()=>!!selectedContext?.yards&&!host.busy()&&!action});
 function resetSelection(){editor.clear();selectedContext=null;selectedLayer=null;editor.sync(null);$('lotReviewFlags').hidden=true;}
 function paintSelected(){
  if(!selectedLayer?.isConnected)return;
  selectedLayer.replaceChildren();
  const note=!action&&!host.busy()&&!editor.active()&&notes.active();
  if(selectedContext?.home||editor.active())drawSelectedHouse(!note);
  if(note&&selectedYards)drawNote(selectedLayer,selectedYards,note,sheet().scale,lastUnit);
  host.labelsChanged();
 }
 let scrollLabelFrame=0;
 $('view').addEventListener('scroll',()=>{
  if(!selectedLayer?.isConnected||scrollLabelFrame)return;
  scrollLabelFrame=requestAnimationFrame(()=>{scrollLabelFrame=0;paintSelected();});
 },{passive:true});
 function drawSelectedHouse(measure){
  const c=editor.originContext()||selectedContext,before=editor.comparing();
  const h=before?editor.origin():editor.home()||c.home;
  const conflict=!checkHome(c.yards,h,c.scale).fits;
  const isCustom=(!before&&editor.custom())||c.label==='Custom';
  const ink=conflict?'#bc2d35':isCustom?'#4259ad':overall.color(c.id);
  if(!before&&editor.active()&&c.home)mark(selectedLayer,'polygon',{points:pointString(rect(editor.origin(),c.scale)),fill:'none',stroke:'#566e6b','stroke-width':lastUnit,'stroke-dasharray':[4*lastUnit,3*lastUnit].join(' '),'pointer-events':'none'});
  const corners=rect(h,c.scale),points=corners.map(p=>p.join(',')).join(' ');
  // Leave underlying plan details lightly visible. Reserve this footprint for
  // the house and its handles when positioning the inlet callouts.
  const xs=corners.map(p=>p[0]),ys=corners.map(p=>p[1]);
  const bounds=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
  mark(selectedLayer,'polygon',{points,fill:'#fff','fill-opacity':.72,'pointer-events':'none'});
  const box=mark(selectedLayer,'polygon',{points,fill:ink,'fill-opacity':conflict?.44:.23,stroke:ink,'data-conflict':String(conflict),
    'data-label-bounds':bounds.join(' '),
    'stroke-width':1.65*lastUnit,'data-gauge-house':c.lot.name,'data-home':c.lot.name});
  if(!$('lotFocus').open)mark(box,'title',{},c.lot.name+' · '+c.label);
  const dim=sizeLabel(selectedLayer,h,c.scale,lastUnit,true);
  const name=before?'Original':isCustom?'Custom':(c.label||'').replace(/\s*·\s*test$/i,'');
  const available=Math.min(h.width,h.depth)/(c.scale*lastUnit);
  const textSize=Math.min(16,available/(dim.textContent.length*.56+1));
  if(textSize>=11){
   dim.setAttribute('font-weight','730');dim.setAttribute('font-size',textSize*lastUnit);
   dim.setAttribute('fill',conflict?'#77191d':'#142c53');
   dim.setAttribute('stroke-width',lastUnit*2.6);
   if(name&&available>Math.max(72,name.length*8.3)){
    dim.setAttribute('y',h.center[1]+8*lastUnit);
    mark(selectedLayer,'text',{x:h.center[0],y:h.center[1]-5*lastUnit,'font-size':13*lastUnit,'font-weight':660,
      'text-anchor':'middle',fill:conflict?'#77191d':'#203c65',stroke:'#fff','stroke-width':lastUnit*2.4,
      'stroke-linejoin':'round','paint-order':'stroke','pointer-events':'none'},name);
   }
  }
  if(measure&&!action&&!host.busy())drawMeasures(selectedLayer,c.yards,h,c.scale,lastUnit);
  if(!before&&editor.active()&&$('lotFocus').open){
   if(editor.sizing())sizeGrips(selectedLayer,h,c.scale,lastUnit,conflict?ink:'#3557b1');
   else drawTurnHandle(h,c.scale);
  }
 }
 function drawTurnHandle(home,scale){
  const corner=rect(home,scale)[1];
  const dx=corner[0]-home.center[0],dy=corner[1]-home.center[1],length=Math.hypot(dx,dy);
  if(!length)return;
  const x=corner[0]+dx/length*18*lastUnit,y=corner[1]+dy/length*18*lastUnit;
  mark(selectedLayer,'line',{x1:corner[0],y1:corner[1],x2:x,y2:y,stroke:'#566ba7','stroke-width':2*lastUnit,'pointer-events':'none'});
  const handle=mark(selectedLayer,'g',{'data-turn-handle':'',transform:'translate('+x+' '+y+') scale('+lastUnit+')',
    'aria-label':'Drag to rotate house',cursor:'grab'});
  mark(handle,'title',{},'Drag to rotate house');
  mark(handle,'circle',{r:24,fill:'transparent','pointer-events':'all'});
  mark(handle,'circle',{r:15,cy:1.5,fill:'#273557',opacity:'.32'});
  mark(handle,'circle',{r:15,fill:'#5065aa',stroke:'white','stroke-width':2});
  mark(handle,'path',{d:'M 6 -2 A 6.5 6.5 0 1 0 5 5 M 6 -7 L 6 -2 L 1 -2',fill:'none',stroke:'white','stroke-width':2,'stroke-linecap':'round','stroke-linejoin':'round'});
 }
 const ruleInputs={};const rulesGrid=document.querySelector('.ruleGrid');
 for(const [key,title] of Object.entries(edgeNames)){
  const label=document.createElement('label'),input=document.createElement('input');
  label.textContent=title+' (ft)';input.type='number';input.min='0';input.step='any';input.inputMode='decimal';
  input.id='yard-'+key;label.append(input);rulesGrid.append(label);ruleInputs[key]=input;
  input.onchange=()=>{const l=lot();if(!l)return;const v=input.valueAsNumber;
   if(!Number.isFinite(v)||v<0){input.value=l.rules[key];say('Enter a setback of zero or more feet.');return;}
   l.rules[key]=v;l.yardOverrides=[...new Set([...(l.yardOverrides||[]),key])];changed(l);};
  $('edgeRole').add(new Option(title,key));
 }
 function element(tag,attrs,text){
  const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);
  if(text)el.textContent=text;svg.appendChild(el);return el;
 }
 function setActive(v){
  if(host.busy()||locked()||!catalog.leave())return;
  resetSelection();active=v;action='';$('quantMode').setAttribute('aria-pressed',String(!v));$('lotMode').setAttribute('aria-pressed',String(v));
  for(const id of ['measureAside','measureActions','quantityReport'])$(id).hidden=v;
  $('lotAside').hidden=!v;
  if(!v && host.zoom()>6)host.setZoom(1);
  if(v){index=-1;host.setZoom(1);$('view').scrollTo(0,0);}
  refresh();paint();host.controls();say(!sheet()?'Open a saved community or upload its plan PDF.':v?(sheet().pdfIntake?.secondary&&!sheet().lots?.length?'Review the plan before adding lot boundaries.':'Tap a lot or select its number to test a home.'):'Choose an item and start a measurement.');
  return true;
 }
 function openTask(v){
  if(host.busy()||locked())return;
  if(setActive(v))return host.switchTask(v?'lot':'quantity');
 }
 $('quantMode').onclick=()=>openTask(false);$('lotMode').onclick=()=>openTask(true);
 function openProject(p){
  resetSelection();catalog.leave(true);
  active=true;action='';
  index=-1;$('editLots').open=false;
  $('quantMode').setAttribute('aria-pressed','false');$('lotMode').setAttribute('aria-pressed','true');
  for(const id of ['measureAside','measureActions','quantityReport'])$(id).hidden=true;
  $('lotAside').hidden=false;refresh();paint();
 }
 function changeSheet(){resetSelection();if(catalog.opened())catalog.leave();action='';trace=[];index=-1;$('editLots').open=false;refresh();}
 function changed(l){cache.delete(l);touch();refresh();paint();}
 function controls(){
  const busy=host.busy(),l=lot(),cal=!!sheet()?.scale;
  $('editLots').inert=!!editor?.active();$('singlePlans').inert=!!editor?.active();
  $('plansMode').disabled=busy||locked();$('managePlans').disabled=busy||locked();$('onePDF').disabled=busy||locked()||!l;$('lsPDF').disabled=busy||locked()||!l;
  $('quantMode').disabled=busy||locked();$('lotMode').disabled=busy||locked();
  $('lotSelect').disabled=busy||locked()||!(sheet()?.lots?.length);
  $('focusLot').disabled=busy||locked()||!l;$('overview').disabled=busy||locked()||!host.shape();
  $('newLot').disabled=busy||locked()||!cal;$('homePanel').disabled=busy||locked()||!l||!!ready(l);
 }
 function refreshList(){
  const lots=sheet()?.lots||[];
  $('lotSelect').replaceChildren(...(lots.length?[new Option('Community overview',-1),...lots.map((l,i)=>new Option(l.name,i))]:[new Option('No lots on this sheet','')]));
  if(lots.length)$('lotSelect').value=String(index);
 }
 function refresh(){
  $('lotFitTop').hidden=!active||!lot();
  visible=sheet()?.lotLinesVisible!==false;$('showSetbacks').checked=visible;
  refreshList();const l=lot(),drawing=action==='trace';
  $('suggestYards').hidden=true;
  $('verifyOutline').hidden=!l?.needsPlanReview;
  $('interiorFront').hidden=!l?.needsPlanReview||l.points.length!==4;
  $('editFields').hidden=!l||drawing;$('traceButtons').hidden=!drawing;$('newLot').hidden=drawing;
  $('lotDone').hidden=!['place','edge','tip','interiorFront'].includes(action);
  $('clearTip').hidden=l?.apex==null;$('clearHome').hidden=!l?.home;
  $('lotUndo').disabled=!trace.length;$('lotClose').disabled=trace.length<3;
  $('lotNote').textContent=l?(l.note||''):!sheet()?'Upload a community plan PDF or open a saved community.':sheet().lots?.length?'Tap a numbered lot for a closer review.':sheet().scale?'Trace the property boundary to add a lot.':'Calibrate a sheet before tracing a lot.';
  $('zoningBasis').textContent=l?'Aim for 1 ft behind the green front line. Keep an extra 1 ft at both sides and the rear. Check the recorded plat and easements separately.':'';
  if(l){
   if(l.through)$('zoningBasis').textContent+=' Front clearance uses the longest marked frontage.';
   $('lotName').value=l.name;$('lotPreset').value=l.preset||'custom';$('throughLot').checked=!!l.through;
   for(const [k,input] of Object.entries(ruleInputs))input.value=l.rules[k];
   if(l.home){$('houseW').value=l.home.width;$('houseD').value=l.home.depth;$('houseAngle').value=l.home.angle;}
   else $('houseAngle').value=frontAngle(l);
  }
  status();if(active&&!catalog.opened())catalog.single();controls();
 }
 function status(){
  $('approveManual').hidden=true;
  const o=$('fitResult'),l=lot();o.textContent='';delete o.dataset.frontAlert;o.dataset.fit='pending';if(!l)return;
  const why=ready(l);
  if(why){if(!l.needsPlanReview)o.textContent=why;return;}
  if(!l.home)return;
  const res=checkHome(l,l.home,sheet().scale);
  o.dataset.fit=res.fits?'yes':'no';
  const dims=units(l.home.width)+' × '+units(l.home.depth)+' ft';
  const tag=frontClearance(res.frontMargin);
  if(res.fits&&(tag.low||!tag.band||res.otherMargin<1-1e-6))o.dataset.frontAlert='yes';
  o.textContent=res.fits?dims+' fits this outline here. '+tag.label+(res.otherRole?'. '+Number(res.otherMargin.toFixed(2))+' ft to spare at '+res.otherRole.toLowerCase()+'.':'.'):
   !res.inLot?dims+' crosses the lot boundary at this placement.':dims+' misses the '+res.role.toLowerCase()+' setback by '+units(Math.max(0,-res.margin))+' ft here.';
  const entry=savedEntry(l,sheet().scale,res);
  if(entry&&(entry.status==='pending'||entry.status==='approved')){
   const approve=entry.status==='pending',b=$('approveManual');b.hidden=false;
   b.textContent=approve?'Approve this footprint…':'Revoke footprint approval';
   if(approve){
    const alt=catalog.manualAlternative();
    o.textContent+=' Approval required. '+(alt?'Largest clear fit · '+alt.label+' ('+alt.width+' × '+alt.depth+' ft).':'No tested house clears all the buffers.');
   }else o.textContent+=' Approved for '+l.name+'.';
   b.onclick=()=>{
    if(approve&&!confirmApproval(l,entry))return;
    setApproval(l,sheet().scale,entry,approve);catalog.testManual();changed(l);say(o.textContent);
   };
  }
 }
 function path(points,color,width,attrs={}){
  return element('polygon',{points:pointString(points),fill:'none',stroke:color,'stroke-width':width,'stroke-linejoin':'round',...attrs});
 }
 function draw(unit){
  const s=sheet();if(!s)return;
  lastUnit=unit;selectedLayer=null;selectedContext=null;selectedYards=null;
  overall.update(s,index);
  if(scaleSeen!==s.scale){cache=new WeakMap();scaleSeen=s.scale;}
  // Keep nearby footprints in view when comparing the back yards of adjacent lots.
  let nearby=null;
  if($('lotFocus').open&&lot()){
   const shape=lot().points,pad=8/s.scale;
   nearby={x0:Math.min(...shape.map(p=>p[0]))-pad,x1:Math.max(...shape.map(p=>p[0]))+pad,
    y0:Math.min(...shape.map(p=>p[1]))-pad,y1:Math.max(...shape.map(p=>p[1]))+pad};
  }
  for(const [j,l] of (s.lots||[]).entries()){
   const selected=j===index;
   if(!selected&&nearby&&(
    l.points.every(p=>p[0]<nearby.x0)||l.points.every(p=>p[0]>nearby.x1)||
    l.points.every(p=>p[1]<nearby.y0)||l.points.every(p=>p[1]>nearby.y1)))continue;
   overall.draw(l,j,unit,visible,selected,path,element);
   if(visible&&s.scale&&selected&&!l.needsPlanReview){
    if(!cache.has(l))cache.set(l,contours(l,s.scale).map(pointString));
    for(const points of cache.get(l)){
     element('polygon',{points,fill:'none',stroke:lineGreen,'stroke-width':(selected?2.5:1.5)*unit,'stroke-linejoin':'round','data-envelope':l.name});
    }
   }
   if(l.needsPlanReview&&!selected&&!overall.row(j))path(l.points,'#285d8c',1.2*unit,{'stroke-dasharray':(4*unit)+' '+(3*unit)});
   if(selected){
    path(l.points,'#355f6b',1.15*unit,{'stroke-dasharray':(4*unit)+' '+(3*unit)});
    const row=overall.row(j),proposal=row?.proposal;
    const showAssumptions=l.needsPlanReview&&!!proposal&&$('editLots').open&&!action;
    const displayedRoles=showAssumptions?proposal.roles:l.roles;
    if(showAssumptions||['edge','tip','interiorFront'].includes(action))l.points.forEach((p,i)=>{
     const b=l.points[(i+1)%l.points.length];
     element('line',{x1:p[0],y1:p[1],x2:b[0],y2:b[1],stroke:palette[displayedRoles[i]],'stroke-width':3*unit,...(showAssumptions?{'stroke-dasharray':(5*unit)+' '+(3*unit)}:{})});
    });
    if((showAssumptions||action==='edge')&&l.needsPlanReview){
     // Label each run at its longest segment so curved frontages stay readable.
     for(let start=0;start<displayedRoles.length;start++){
      const role=displayedRoles[start],n=displayedRoles.length;
      if(role==='unset'||displayedRoles[(start+n-1)%n]===role)continue;
      let i=start,best=i,span=0;
      do{const a=l.points[i],b=l.points[(i+1)%n],d=Math.hypot(b[0]-a[0],b[1]-a[1]);
       if(d>span){span=d;best=i;}i=(i+1)%n;
      }while(i!==start&&displayedRoles[i]===role);
      const a=l.points[best],b=l.points[(best+1)%n];
      element('text',{x:(a[0]+b[0])/2,y:(a[1]+b[1])/2-3*unit,'font-size':12*unit,'text-anchor':'middle',
       fill:palette[role],stroke:'white','stroke-width':3*unit,'paint-order':'stroke','pointer-events':'none'},edgeNames[role]+(showAssumptions?'?':''));
     }
    }
    const tip=showAssumptions?proposal.apex:l.apex;
    if(tip!=null&&(showAssumptions||action==='tip')){
     const [cx,cy]=l.points[tip];element('circle',{cx,cy,r:4*unit,fill:palette.rear});
     if(showAssumptions)element('text',{x:cx,y:cy-6*unit,'font-size':12*unit,fill:palette.rear,stroke:'white','stroke-width':3*unit,'paint-order':'stroke','text-anchor':'middle'},'Rear tip?');
    }
    const yards=screenLot(l,proposal),choice=l.needsPlanReview?null:catalog.currentChoice();
    const h=l.needsPlanReview?row?.house:choice?.drawing;
    const home=l.needsPlanReview?h?.home:catalog.preview(l.home);
    if(s.scale&&!ready(yards)){
     const manual=!h||home!==h.home;
     selectedContext={lot:l,yards,home,scale:s.scale,id:manual?null:h.id,label:manual?'Saved footprint':h.label,
      custom:!!(home&&h?.label==='Custom'&&h.id===null&&l.keptPlacement?.custom),status:manual?null:h.status};
     if(editor.originContext()?.lot===l)selectedContext=editor.originContext();
    }
    if(l.needsPlanReview){
     $('suggestYards').hidden=!row?.suggestion;
     const top=$('lotFitTop');
     if(top.firstElementChild)top.firstElementChild.textContent=l.name+' · '+(h?'Preliminary · '+h.label+' · '+h.width+' × '+h.depth+' ft':row?.complete?'No tested house clears all buffers':'Yard review');
     if(top.lastElementChild!==top.firstElementChild&&top.lastElementChild)
      top.lastElementChild.textContent=h?[h.adjusted?'Saved adjustment':h.yardTurn?yardTurnLabel(h.yardTurn):'',h.front?.replace(/^Front /,'Front setback clearance ')].filter(Boolean).join(' · '):row?.issue||'';
    }
    if(host.studio.active()){
     host.studio.placement(l,selectedContext,h,row);
    }
    selectedYards=yards;
    notes.update(l,lotNotes(l,row));
   }
  }
  if(index<0)$('lotReviewFlags').hidden=true;
  if(editor.active()&&editor.originContext().lot===lot())selectedContext=editor.originContext();
  if(!selectedContext&&lot()?.keptPlacement)selectedContext={lot:lot()};
  if(selectedYards){
   selectedLayer=element('g',{'data-selected-overlay':lot().name});
   paintSelected();
  }
  editor.sync(!action&&!host.busy()?selectedContext:null);
  if(locked()&&trace.length){
   element('polyline',{points:pointString(trace),fill:'none',stroke:'#235989','stroke-width':2*unit});
   for(const [cx,cy] of trace)element('circle',{cx,cy,r:3*unit,fill:'#235989'});
  }
 }
 let fittedPreview=null;

 function focus(){
  const current=lot(),shape=host.shape(),view=$('view');
  if(!current?.points.length||!shape||!view.clientWidth||!view.clientHeight)return;
  const xs=current.points.map(point=>point[0]),ys=current.points.map(point=>point[1]);
  const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
  const sheetFit=Math.min(view.clientWidth/shape.w,view.clientHeight/shape.h);
  const lotFit=Math.min(view.clientWidth/Math.max(1,right-left),view.clientHeight/Math.max(1,bottom-top));
  const editing=$('lotFocus').open;
  // Leave a band of adjacent lots around the boundary in the inline preview.
  host.setZoom(lotFit*(editing ? .83 : host.studio.active() ? .74 : .60)/sheetFit);
  const paper=$('paper');
  const centerX=paper.offsetLeft+(left+right)/2*svg.clientWidth/shape.w;
  const centerY=paper.offsetTop+(top+bottom)/2*svg.clientHeight/shape.h;
  view.scrollTo(centerX-view.clientWidth/2,centerY-view.clientHeight/2);
  if(!editing)fittedPreview={lot:current,width:view.clientWidth,height:view.clientHeight,zoom:host.zoom()};
 }
 function revealPreview(){
  if(host.studio.active()){window.scrollTo(0,0);return;}
  const view=$('view'),bounds=view.getBoundingClientRect();
  // Only move the app page, leaving the map's internal scroll and the outer site alone.
  const viewport=window.visualViewport;
  const top=viewport?.offsetTop||0,height=viewport?.height||document.documentElement.clientHeight;
  const gap=Math.min(12,Math.max(0,(height-bounds.height)/2));
  if(bounds.top<top+gap)window.scrollBy(0,bounds.top-top-gap);
  else if(bounds.bottom>top+height-gap)window.scrollBy(0,bounds.bottom-top-height+gap);
 }
 function resizeView(){
  if(editor.resized())return true;
  const view=$('view');
  if(!active||catalog.opened()||!fittedPreview||fittedPreview.lot!==lot()||fittedPreview.zoom!==host.zoom()||!view.clientWidth)return false;
  if(fittedPreview.width!==view.clientWidth||fittedPreview.height!==view.clientHeight)focus();
  return true;
 }
 function select(i,zoom=false){
  if(editor.active())return;
  resetSelection();catalog.clearPreview();index=i;action='';refresh();paint();announceSelection();
  if(zoom){focus();revealPreview();}
 }
 function showOverview(){
  if(editor.active())return;
  resetSelection();catalog.clearPreview();index=-1;action='';$('editLots').open=false;
  refresh();host.setZoom(1);$('view').scrollTo(0,0);paint();host.rememberLot(-1);
  say('Tap a lot to review its setbacks and house placement.');
 }
 $('lotSelect').onchange=()=>{const i=Number($('lotSelect').value);if(i<0)showOverview();else select(i,true);};
 $('focusLot').onclick=()=>{focus();revealPreview();};$('overview').onclick=showOverview;
 $('showSetbacks').onchange=()=>{visible=$('showSetbacks').checked;if(sheet()){sheet().lotLinesVisible=visible;touch();}paint();};
 $('newLot').onclick=()=>{
  if(!sheet()?.scale||host.busy())return;
  action='trace';trace=[];refresh();host.controls();say('Tap each corner along the property line in order. Add points along curves, then close the lot.');
 };
 $('lotUndo').onclick=()=>{trace.pop();refresh();paint();};
 function stopAction(){action='';trace=[];refresh();host.controls();paint();}
 $('lotCancel').onclick=()=>{stopAction();say('Lot trace canceled.');};
 $('lotDone').onclick=()=>{stopAction();say('Select a lot or test a home.');};
 $('lotClose').onclick=()=>{
  if(trace.length<3||!host.simplePolygon(trace)){say('Trace at least three corners in order without crossing edges.');return;}
  const lots=sheet().lots??=[],base=lots[index],names=new Set(lots.map(l=>l.name));let n=lots.length+1;
  while(names.has('Lot '+n))n++;
  const l={name:'Lot '+n,points:trace.slice(),roles:trace.map(()=>'unset'),rules:{...(base?.rules||host.project().intakeYards||defaultRules)},preset:base?.preset||'custom'};
  lots.push(l);index=lots.length-1;action='edge';trace=[];touch();refresh();host.controls();paint();
  say('Choose a yard, then tap each matching property edge. Assign all edges to draw the green line.');
 };
 $('lotName').onchange=()=>{const l=lot();if(!l)return;const val=$('lotName').value.trim();if(val)l.name=val;changed(l);};
 $('lotPreset').onchange=()=>{const l=lot();if(!l)return;l.preset=$('lotPreset').value;if(l.preset==='petersburg2022')l.rules={...defaultRules};changed(l);};
 $('throughLot').onchange=()=>{const l=lot();if(!l)return;l.through=$('throughLot').checked;changed(l);};
 $('suggestYards').onclick=()=>{
  const l=lot(),proposal=overall.row(index)?.proposal;
  if(!l?.needsPlanReview||!proposal)return;
  l.roles=[...proposal.roles];l.through=proposal.through;l.apex=proposal.apex;action='edge';changed(l);say('Check the marked edges, then confirm the outline and yards.');
 };
 $('verifyOutline').onclick=()=>{
  const l=lot();if(!l?.needsPlanReview||host.busy())return;
  const issue=ready({...l,needsPlanReview:false});
  if(issue){say(issue);return;}
  delete l.needsPlanReview;action='';changed(l);announceSelection();
 };
 $('interiorFront').onclick=()=>{
  if(lot()?.points.length!==4)return;
  action='interiorFront';refresh();paint();say('For an interior lot, tap its front property edge. Check Side A, Rear and Side B before confirming.');
 };
 $('assignEdge').onclick=()=>{action='edge';refresh();paint();say('Choose a yard, then tap the property edge to assign it. Tap Done marking when finished.');};
 $('selectTip').onclick=()=>{action='tip';refresh();paint();say('Tap the pointed rear vertex. The rear line will run parallel to the primary front chord.');};
 $('clearTip').onclick=()=>{const l=lot();delete l.apex;changed(l);};
 $('deleteLot').onclick=()=>{if(lot()&&confirm('Delete '+lot().name+' and its home footprint?')){sheet().lots.splice(index,1);index=Math.min(index,sheet().lots.length-1);touch();stopAction();announceSelection();}};
 function dimensions(){
  const w=$('houseW').valueAsNumber,d=$('houseD').valueAsNumber,a=$('houseAngle').valueAsNumber;
  return w>0&&d>0&&Number.isFinite(a)?{width:w,depth:d,angle:a}:null;
 }
 function updateHome(){
  catalog.testManual();
  const l=lot(),spec=dimensions();
  if(l?.home&&spec){Object.assign(l.home,spec);touch();status();catalog.single();paint();}
  else if(l?.home){say('Enter positive home dimensions and a rotation.');refresh();}
 }
 for(const id of ['houseW','houseD','houseAngle'])$(id).onchange=updateHome;
 $('turnHouse').onclick=()=>{$('houseAngle').value=(Number($('houseAngle').value)+90)%360;updateHome();};
 $('faceFront').onclick=()=>{$('houseAngle').value=frontAngle(lot());updateHome();};
 $('findHome').onclick=()=>{
  catalog.testManual();
  const spec=dimensions(),l=lot();if(!l||ready(l))return;
  if(!spec){say('Enter the home width and depth in feet.');return;}
  const home=findPlacement(l,spec,sheet().scale);
  if(!home){
   const msg='No placement found on the search grid at this angle. Try another rotation or tap a position.';
   say(msg);$('fitResult').textContent=msg;$('fitResult').dataset.fit='pending';return;
  }
  l.home=home;action='';touch();refresh();focus();paint();say($('fitResult').textContent);
 };
 $('placeHome').onclick=()=>{
  catalog.testManual();
  if(!dimensions()){say('Enter the home width and depth in feet.');return;}
  action='place';$('lotDone').hidden=false;say('Tap where the center of the home should sit. Tap again to try another placement.');
 };
 $('clearHome').onclick=()=>{catalog.clearPreview();const l=lot();delete l.home;action='';touch();refresh();paint();};
 svg.addEventListener('click',e=>{
  if(!active||!host.shape()||host.busy()||editor.skipClick())return;
  const r=svg.getBoundingClientRect(),sh=host.shape(),p=[(e.clientX-r.left)*sh.w/r.width,(e.clientY-r.top)*sh.h/r.height],l=lot();
  if(action==='trace'){
   if(!trace.length||Math.hypot(trace.at(-1)[0]-p[0],trace.at(-1)[1]-p[1])>.001)trace.push(p);
   $('lotUndo').disabled=!trace.length;$('lotClose').disabled=trace.length<3;paint();say(trace.length+' lot points marked.');return;
  }
  if((action==='edge'||action==='interiorFront')&&l){
   const i=nearestEdge(p,l),a=l.points[i],b=l.points[(i+1)%l.points.length],dx=b[0]-a[0],dy=b[1]-a[1];
   const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));
   if(Math.hypot(p[0]-a[0]-dx*t,p[1]-a[1]-dy*t)>14*sh.w/r.width){say('Tap closer to the selected lot’s property edge.');return;}
   if(action==='interiorFront'){
    for(const [offset,role] of ['front','a','rear','b'].entries())l.roles[(i+offset)%4]=role;
    action='edge';changed(l);say('Check the four assigned yards. Change any edge, then confirm the outline and yards.');return;
   }
   l.roles[i]=$('edgeRole').value;changed(l);say(edgeNames[l.roles[i]]+' assigned. '+(ready(l)||'Green setback line updated.'));return;
  }
  if(action==='tip'&&l){
   const ds=l.points.map(a=>Math.hypot(a[0]-p[0],a[1]-p[1]));const v=Math.min(...ds);
   if(v>14*sh.w/r.width){say('Tap closer to a lot corner.');return;}
   l.apex=ds.indexOf(v);action='';changed(l);say('Pointed rear marked.');return;
  }
  if(action==='place'&&l){
   catalog.testManual();
   const spec=dimensions();if(!spec||ready(l))return;
   l.home={...spec,center:p};touch();$('clearHome').hidden=false;status();catalog.single();paint();say($('fitResult').textContent);return;
  }
  const i=(sheet()?.lots||[]).findIndex(v=>inside(p,v.points));
  if(i>=0&&i!==index)select(i,true);
 });
 $('editLots').addEventListener('toggle',()=>{if(active&&lot())paint();});
 return {screenRows:overall.screenRows,selected:lot,yards:()=>selectedYards,persistFits:overall.persistCompleted,openTask,overviewSheet:s=>{overall.update(s,-1);return overall.snapshot();},resizeView,editing:editor.active,active:()=>active,showOverview,locked,controls,forgetPacket:catalog.forgetPacket,hasCatalogDraft:catalog.draftChanged,commitCatalog:catalog.commit,leaveCatalog:catalog.leave,showLot(i){setActive(true);select(i,true);},openProject,changeSheet,changeScale(){cache=new WeakMap();refresh();},paint:draw};
}
