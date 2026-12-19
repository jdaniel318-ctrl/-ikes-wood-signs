
// takeoff-sheet-routing.mjs
const __acf57_2 = (() => {

// Use sheet descriptions and PDF destinations. A sheet number has no fixed meaning across projects.
function sheetKind(text) {
 const name = text.replace(/_/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
 if (/\b(?:utility|utilities|waterline|sanitary|sewer)\s+(?:plan|layout)\b/.test(name))return 'utility';
 if (/\bgrading plan\b/.test(name))return 'grading';
 if (/\b(cover|index of sheets|sheet index|general notes)\b/.test(name)) return 'cover';
 if (/\b(profiles?|details?|calculations?|erosion|sediment|swppp|grading|drainage|utility layout|storm water compliance|stormwater compliance)\b/.test(name)) return 'other';
 if (/\boverall\b.*\b(plan|layout)\b|\b(overall site|overall lot)\b/.test(name)) return 'overall';
 if (/\b(record(?:ed)?|final|subdivision|preliminary) plat\b|^(?:plat|plat of subdivision)$|\b(lot|parcel) (plan|layout)\b/.test(name)) return 'plat';
 if (/\b(site|paving|roadway|street|pavement) (plan|layout)\b|\bgeometric (plan|layout)\b/.test(name)) return 'layout';
 if (/\b(development master plan|master plan|key plan)\b/.test(name)) return 'master';
 return '';
}
const labels = {cover:'Cover', overall:'Overall plan', plat:'Lot layout', layout:'Site layout', master:'Master plan'};
function sheetLabel(s) {
 if(s.pdfIntake?.drawing)return 'Page '+s.page+' · '+(s.pdfIntake.code?s.pdfIntake.code+' · ':'')+s.pdfIntake.drawing;
 if(!/ · p\. \d+$/.test(s.title||''))return s.title;
 const info=s.pdfIntake, label=labels[info?.kind];
 if (label) return (info.code || 'Page '+s.page)+' · '+label;
 return info?.code && !s.title.startsWith(info.code+' · ') ? info.code+' · '+s.title : s.title;
}

async function bookmarkSheets(doc) {
 const hints=new Map();
 let outline;
 try { outline=await doc.getOutline(); } catch { return hints; }
 const entries=[];
 function collect(items) {
  for (const item of items || []) {
   if (item.items?.length) collect(item.items);
   if (item.dest && sheetKind(item.title)) entries.push(item);
  }
 }
 collect(outline);
 for (const item of entries) {
  try {
   const dest=typeof item.dest==='string'?await doc.getDestination(item.dest):item.dest;
   if (!Array.isArray(dest)) continue;
   const index=Number.isInteger(dest[0])?dest[0]:await doc.getPageIndex(dest[0]);
   if (index<0 || index>=doc.numPages || hints.has(index+1)) continue;
   const codes=item.title.replace(/_/g,' ').match(/\b[A-Z]{1,3}[-.]\d{1,3}(?:\.\d+)?\b/gi) || [];
   hints.set(index+1,{kind:sheetKind(item.title),code:codes.at(-1)?.toUpperCase()||''});
  } catch { /* A broken bookmark does not invalidate the other destinations. */ }
 }
 return hints;
}

function preferredSheet(sheets, mode) {
 const priority = mode==='lot' ? {plat:4,overall:4,layout:3,numbered:2,master:1}
                              : {layout:4,overall:3,plat:2,master:1};
 let choice=null, bestRank=0, bestCoverage=-1;
 for (const s of sheets) {
  const info=s.pdfIntake;
  const existing=mode==='lot'?s.lots?.length:s.marks?.length;
  const regular=priority[info?.kind]||0;
  const secondary=mode==='lot'&&info?.labelCount>=6?({grading:2.8,utility:1.9,road:1.7,drainage:1.6}[info.kind]||0):0;
  const rank=existing?5:regular||secondary;
  const coverage=existing || (mode==='lot'?info?.labelCount:0) || 0;
  if (rank && (rank>bestRank || rank===bestRank && coverage>bestCoverage)) {
   choice=s;bestRank=rank;bestCoverage=coverage;
  }
 }
 return choice;
}

return {sheetKind: sheetKind, sheetLabel: sheetLabel, bookmarkSheets: bookmarkSheets, preferredSheet: preferredSheet};
})();

// takeoff-lot-studio.mjs
const sheetLabel = __acf57_2.sheetLabel;
import {icon} from './takeoff-home.mjs?v=r61';
import {propertyMeasures} from './takeoff-property-measures.mjs?v=curbrelief23';
import {checkHome} from './takeoff-setbacks.mjs?v=lotgauge13';


const $=id=>document.getElementById(id);
const cardTitle=(key,title)=>'<div class="ac-cardhead"><i>'+icon(key)+'</i><h2>'+title+'</h2></div>';
const yardOrder=['Front','Side A','Side B','Side street','Other frontage','Rear','Rear tip'];
const yardStatus=lot=>lot.needsPlanReview?'Preliminary':lot.roles?.includes('unset')?'Yards unassigned':'Reviewed yards';
const yardLabel=role=>({'Side street':'Street side','Other frontage':'2nd frontage'})[role]||role;
function put(id,value){
 const node=$(id);
 if(node.textContent!==value)node.textContent=value;
}

export function lotStudio(){
 const grid=$('planGrid');
 grid.insertAdjacentHTML('beforebegin',`
 <section id="lotStudio" hidden aria-label="Lot fit detail">
  <div class="ls-crumb"><button class="ac-crumb" id="lsHome">${icon('back')}<span></span></button><span aria-hidden="true">/</span> Lot fit</div>
  <div class="ls-heading"><div>
   <div id="lsSelector"><h1 id="lsTitle"></h1></div>
   <div class="ls-sub"><span id="lsHouse"></span><strong id="lsSize"></strong><span id="lsYards" class="ls-badge"></span></div>
  </div><div id="lsActions"><button type="button" id="lsCustom" aria-haspopup="dialog" disabled>${icon('adjust')} Custom size</button><button type="button" id="lsPDF" aria-haspopup="dialog">${icon('layers')} Lot PDF</button></div></div>
  <div class="ls-board">
   <section class="ac-surface ls-map">
    <div class="ls-maphead">${cardTitle('layers','Lot plan')}<span class="ls-badge" id="lsSheet"></span></div>
    <div id="lsViewport"><div id="lsScale" hidden aria-hidden="true"><span></span><i></i></div></div>
    <div class="ls-layers"><div id="lsSetbacks"></div><div id="lsCivil"></div><button id="lsInletToggle" hidden type="button" aria-pressed="true">${icon('drain')} Inlets</button><button id="lsFull" type="button">${icon('expand')} Full screen</button><div id="lsLayerStatus"></div></div>
   </section>
   <div class="ls-inspector">
    <section class="ac-surface ls-card">${cardTitle('quantities','Property lines')}<p id="lsDistanceLabel">House box to lot line</p><dl id="lsDistances"></dl></section>
    <section class="ac-surface ls-card ls-inlet"><div class="ls-inlet-heading">${cardTitle('drain','Curb inlets')}<span id="lsInletSheet" class="ls-badge" hidden></span></div><p id="lsInletMessage" role="status"></p><div id="lsInletList"></div></section>
    <section class="ac-surface ls-card">${cardTitle('spin','Placement')}<strong class="ls-reason" id="lsReason"></strong><p id="lsExplanation"></p><div class="ls-rule" id="lsMargin" hidden><span>Front setback clearance</span><b></b></div><div id="lsNotes"></div></section>
   </div>
  </div>
  <div id="lsMessage"></div><button type="button" class="ls-tools" id="lsTools" aria-controls="planGrid" aria-expanded="false">${icon('adjust')} Plan &amp; lot tools</button>
 </section>`);
 let selected=null,metricsKey='',curbList=[];
 const slots=[];
 for(const [id,to,parent] of [['lotSelect','lsSelector'],['gaugeTools','lsActions'],['planStage','lsViewport'],['streetLayer','lsCivil'],['civilStatus','lsLayerStatus'],['showSetbacks','lsSetbacks',true],['lotReviewFlags','lsNotes'],['status','lsMessage']]){
  const node=parent?$(id).parentElement:$(id);
  const position=document.createComment('Original '+id+' position');
  node.before(position);slots.push({node,position,to:$(to)});
 }
 const picker=$('lotSelect'),switchLabel=$('showSetbacks').parentElement;
 const pickLabel=picker.getAttribute('aria-label');
 function more(open){
  $('lsTools').setAttribute('aria-expanded',String(open));
  document.body.toggleAttribute('data-lot-tools',open);
 }
 $('lsTools').onclick=()=>more(!$('lsTools').matches('[aria-expanded=true]'));
 $('lsHome').onclick=()=>document.querySelector('#acRail .ac-brand').click();
 $('lsFull').onclick=()=>$('adjustHouse').click();
 const toggle=$('lsInletToggle');
 function setInlets(on){
  toggle.setAttribute('aria-pressed',String(on));
  $('civilMarks').classList.toggle('ls-hide-inlets',!on);
 }
 toggle.onclick=()=>setInlets(toggle.getAttribute('aria-pressed')!=='true');
 function show(lot,project,sheet){
  if(document.body.dataset.acornPage!=='lot')lot=null;
  lot=lot||null;
  if(selected===lot)return;
  const entering=!selected&&!!lot;
  const leaving=!!selected&&!lot;
  selected=lot;curbList=[];metricsKey='';delete $('civilMarks').dataset.locatedId;more(false);setInlets(true);
  $('lotStudio').hidden=!lot;document.body.toggleAttribute('data-lot-studio',!!lot);
  if(entering){
   for(const s of slots)s.to.prepend(s.node);
   picker.setAttribute('aria-label','Lot on this sheet');
   $('adjustHouse').textContent='Move or rotate';$('drainLayer').textContent='Drainage sheet';
   switchLabel.lastChild.textContent='Setbacks';
  }else if(leaving){
   for(const s of slots)s.position.after(s.node);
   if(pickLabel===null)picker.removeAttribute('aria-label');else picker.setAttribute('aria-label',pickLabel);
   $('adjustHouse').textContent='Move or rotate · Full screen';$('drainLayer').textContent='Drainage & inlets';
   switchLabel.lastChild.textContent='Green setback lines';
  }
  if(!lot)return;
  $('lsHome').querySelector('span').textContent=project||'Project home';
  put('lsTitle',lot.name);put('lsSheet',sheetLabel(sheet));
  put('lsYards',yardStatus(lot));
  drainage(lot,null,'Checking the drainage sheets…');
 }
 function drainage(lot,plan,message){
  if(!lot||lot!==selected)return;
  const all=plan?.inlets||[],matched=all.filter(f=>f.curb);curbList=matched;
  const list=$('lsInletList'),badge=$('lsInletSheet');
  toggle.hidden=!all.length;
  list.replaceChildren();
  const sources=[...new Set(matched.map(f=>f.sheet))];
  badge.hidden=sources.length!==1;badge.textContent=sources.length===1?sources[0]:'';
  const located=$('civilMarks').dataset.locatedId;
  if(!matched.some(f=>f.id===located))delete $('civilMarks').dataset.locatedId;
  $('lsInletMessage').hidden=!!matched.length;
  put('lsInletMessage',matched.length?'':message);
  for(const f of matched){
   const row=document.createElement('button');
   row.type='button';row.className='ls-curb-row';row.dataset.curbId=f.id;
   row.setAttribute('aria-pressed',String(f.id===located));
   const heading=document.createElement('strong'),where=document.createElement('span'),spec=document.createElement('small');
   heading.textContent='Inlet '+f.id;where.textContent=f.curb;
   spec.textContent=f.description.replace(/,\s*L\s*=\s*([\d.]+)'/i,' · $1 ft long')+(sources.length>1?' · '+f.sheet:'');
   row.setAttribute('aria-label','Locate Inlet '+f.id+' · '+f.curb+' · '+spec.textContent);
   row.append(heading,where,spec);list.append(row);
  }
 }
 $('lsInletList').onclick=event=>{
  const row=event.target.closest('[data-curb-id]');
  if(!row)return;
  const layer=$('civilMarks'),id=row.dataset.curbId;
  const marker=[...layer.querySelectorAll('[data-inlet]')].find(g=>g.dataset.inlet===id&&g.dataset.curb);
  if(!marker)return;
  setInlets(true);layer.dataset.locatedId=id;
  for(const g of layer.querySelectorAll('[data-inlet]'))g.classList.toggle('ls-located',g===marker);
  for(const b of $('lsInletList').children)b.setAttribute('aria-pressed',String(b===row));
  const port=$('view'),vp=port.getBoundingClientRect(),rect=marker.getBoundingClientRect();
  if(rect.left<vp.left||rect.top<vp.top||rect.right>vp.right||rect.bottom>vp.bottom){
   port.scrollBy((rect.left+rect.right-vp.left-vp.right)/2,(rect.top+rect.bottom-vp.top-vp.bottom)/2);
  }
  port.scrollIntoView({block:'nearest',inline:'nearest'});
 };
 function placement(lot,context,house,row){
  if(selected!==lot)return;
  const h=context?.home;
  put('lsTitle',lot.name);put('lsYards',yardStatus(lot));
  put('lsHouse',h?context.label:'');put('lsSize',h?h.width+' × '+h.depth+' ft':'');
  $('lsFull').hidden=!h;
  const turn=h&&house?.home===h&&house?.yardTurn;
  const adjusted=!!h&&(house?.adjusted||h===lot.keptPlacement?.home);
  const front=$('lsMargin'),scaleBar=$('lsScale');
  scaleBar.hidden=!context?.scale;
  if(context?.scale){
   const marks=$('marks'),world=marks.viewBox.baseVal.width,pxPerFoot=marks.clientWidth/world/context.scale;
   const step=[1,2,5,10,20,50,100,200,500,1000].filter(v=>v*pxPerFoot<=68).pop();
   if(step&&Number.isFinite(pxPerFoot)&&pxPerFoot>0){
    scaleBar.querySelector('span').textContent=step+' ft';scaleBar.querySelector('i').style.width=(step*pxPerFoot)+'px';
   }else scaleBar.hidden=true;
  }
  const currentWhy=$('lotFitTop').textContent;
  // Include geometry and the displayed model in the key, even on older saved projects.
  const key=JSON.stringify([h,context?.scale,context?.yards?.points,context?.yards?.roles,context?.yards?.rules,context?.yards?.apex,context?.yards?.through,house?.status,turn,!!adjusted,currentWhy]);
  if(key===metricsKey)return;metricsKey=key;
  const list=$('lsDistances');list.replaceChildren();front.hidden=true;
  if(!h){
   put('lsDistanceLabel','Select a house placement to see its distances.');
   put('lsReason',row?.issue||$('lotFitTop').firstElementChild?.textContent||'Placement pending');
   put('lsExplanation',$('lotFitTop').querySelector('small')?.textContent||'');return;
  }
  put('lsDistanceLabel','House box to lot line');
  const distances=propertyMeasures(context.yards,h,context.scale);
  distances.sort((a,b)=>yardOrder.indexOf(a.role)-yardOrder.indexOf(b.role));
  for(const m of distances){
   const group=document.createElement('div'),name=document.createElement('dt'),value=document.createElement('dd');
   name.textContent=yardLabel(m.role);value.textContent=m.feet.toFixed(2)+' ft';
   group.append(name,value);list.append(group);
  }
  const result=checkHome(context.yards,h,context.scale);
  if(Number.isFinite(result.frontMargin)){
   front.hidden=false;front.lastElementChild.textContent=result.frontMargin.toFixed(2)+' ft';
  }
  let reason=h&&adjusted&&lot.keptPlacement?.custom?'Custom footprint · this lot only':adjusted?'Saved adjustment':'House placement';
  let desc=house?.front?.split(' · ').slice(1).join(' · ')||'';
  if(turn&&!adjusted){
   reason=Math.abs(turn.turn)+'° '+(turn.turn>0?'clockwise':'counterclockwise')+' turn';
   desc='Softens the backyard angle with '+turn.neighbor+'.';
  }else if(!result.fits){
   reason=result.inLot?'Inside the '+result.role.toLowerCase()+' setback':'Outside the lot boundary';
   desc='Open the placement editor to adjust the house.';
  }else if(!desc){
   desc=$('lotFitTop').querySelector('small')?.textContent||'';
  }
  put('lsReason',reason);put('lsExplanation',desc);
 }
 return {inlets:lot=>lot===selected?curbList:[],show,drainage,placement,active:()=>!!selected};
}
