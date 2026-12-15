import {sheetInfo,findLots} from './takeoff-plan-reader.mjs?v=lotreader10';

const $=id=>document.getElementById(id);
const yards=[['front','Front'],['rear','Rear'],['street','Side street'],['a','Side A'],['b','Side B']];
const title=n=>'Lot '+n;
const numberOf=name=>/^(?:lot\s*[#-]?\s*)?0*([1-9]\d*)$/i.exec(name.trim())?.[1];

export function planIntake(host){
 const states=new WeakMap();
 const summary=s=>s?.pdfIntake;
 const state=s=>{if(!states.has(s))states.set(s,{});return states.get(s);};
 async function inspect(s,page){
  const info=await sheetInfo(page);
  state(s).info=info;
  const previous=s.pdfIntake||{};
  s.pdfIntake={...previous,code:info.code||previous.code||'',kind:previous.kind||info.kind,
   feetPerInch:info.feetPerInch??previous.feetPerInch??null,labelCount:info.labelCount,indexed:true};
  return info.labelCount;
 }
 async function scan(s){
  const src=host.project().sources[s.source];if(src.type!=='pdf')return;
  const entry=state(s);entry.error='';
  let step='open the PDF page';
  const label=s.pdfIntake?.code||s.title;
  host.say('Reading '+label+'…');
  try{
   const page=await (await host.sourceDoc(src)).getPage(s.page);
   step='read the lot numbers';
   if(!entry.info)await inspect(s,page);
   step='read the boundary lines';
   host.say('Reading numbered lots and linework on '+label+'…');
   entry.found=(await findLots(page,host.pdfLib(),entry.info)).filter(c=>host.simplePolygon(c.points));
   entry.show=true;
   if(entry.found.length&&!s.pdfIntake.kind)s.pdfIntake.kind='numbered';
   host.say(entry.found.length?'Finished reading the numbered outlines on '+label+'.':'Finished checking '+label+'.');
  }catch(error){
   entry.error='Could not '+step+' on '+label+'. Tap Find lot outlines to retry.';
   console.warn('Lot outline reader:',step,error);
   host.say(entry.error);
  }
  update();host.paint();return entry.found?.length||0;
 }
 function unused(s){
  const existing=new Set(host.project().sheets.flatMap(sh=>(sh.lots||[]).map(l=>numberOf(l.name))));
  return (states.get(s)?.found||[]).filter(c=>!existing.has(String(c.number)));
 }
 function update(){
  const s=host.sheet(),panel=$('sheetIntake');
  panel.hidden=!s||!summary(s)||!host.lotActive();
  if(panel.hidden)return;
  const e=state(s),free=unused(s),printed=summary(s).feetPerInch;
  $('intakeHeading').textContent=(summary(s).code||s.title)+' · Plan review';
  $('readScale').hidden=!!s.scale||!Number.isFinite(printed)||printed<=0;
  $('readScale').textContent='Use printed scale · 1″ = '+printed+'′';
  $('readScale').disabled=host.unavailable();
  $('readLots').hidden=!!e.found||(!e.error&&s.pdfIntake.reviewed===true);
  $('readLots').disabled=host.unavailable();
  $('useLots').hidden=!free.length;
  $('useLots').disabled=!s.scale||host.unavailable();
  $('useLots').textContent='Add '+free.length+' outline'+(free.length===1?'':'s')+' for review';
  $('outlineVisibility').hidden=!free.length;
  $('previewLots').checked=e.show!==false;
  const message=e.error||(
   e.found?(free.length?free.length+' proposed lot outlines. Check the dashed outlines against the property lines.':
    e.found.length?'The numbered outlines found here are already in this community.':
    e.info?.labelCount?'Lot numbers were found, but no matching closed boundaries were recognized. You can trace a lot from the plan.':'No group of readable lot numbers was found. You can trace a lot from the plan.') :
   s.pdfIntake.reviewed?'Outlines added. Select a lot to review its boundary and yard assignments.':'Read the numbered outlines on this sheet or trace a lot.');
  $('intakeMessage').textContent=message+(!s.scale?(printed?' Confirm the printed scale or calibrate with a known dimension.':' Set sheet scale with a known dimension.'):'');
 }
 function draw(unit){
  const s=host.sheet(),e=states.get(s);if(!e?.show)return;
  for(const c of unused(s))host.node('polygon',{points:c.points.map(p=>p.join(',')).join(' '),fill:'none',stroke:'#285d8c','stroke-dasharray':4*unit+' '+3*unit,'stroke-width':1.5*unit,'pointer-events':'none'});
 }
 $('readLots').onclick=()=>host.run(()=>scan(host.sheet()));
 $('readScale').onclick=()=>{
  const s=host.sheet(),feet=summary(s)?.feetPerInch;
  if(!s||s.scale||!Number.isFinite(feet)||feet<=0||host.unavailable())return;
  s.scale=feet/72;host.changeScale();host.touch();host.paint();host.say('Using the printed scale of 1″ = '+feet+'′ on '+(summary(s).code||s.title)+'.');
 };
 $('previewLots').onchange=()=>{state(host.sheet()).show=$('previewLots').checked;host.paint();};
 const fields=$('intakeYards');
 for(const [key,label] of yards){
  const wrapper=document.createElement('label'),input=document.createElement('input');
  input.name=key;input.required=true;input.type='number';input.step='any';input.min='.01';input.inputMode='decimal';wrapper.append(label+' (ft)',input);fields.append(wrapper);
 }
 $('useLots').onclick=()=>{
  if(host.unavailable()||!host.sheet()?.scale)return;
  for(const [key] of yards)$('yardReviewForm').elements[key].value=host.project().intakeYards?.[key]??'';
  $('yardReview').showModal();
 };
 $('cancelYards').onclick=()=>$('yardReview').close();
 $('yardReviewForm').onsubmit=e=>{
  e.preventDefault();const s=host.sheet(),p=host.project(),rules={};
  for(const [key] of yards){
   const value=e.target.elements[key].valueAsNumber;if(!Number.isFinite(value)||value<=0)return;rules[key]=value;
  }
  const free=unused(s);if(!s?.scale||!free.length)return;
  const lots=s.lots??=[],first=lots.length;
  for(const c of free)lots.push({name:title(c.number),points:c.points,roles:c.points.map(()=>'unset'),rules:{...rules},preset:'custom',needsPlanReview:true});
  p.intakeYards=rules;s.pdfIntake.reviewed=true;state(s).show=false;
  $('yardReview').close();host.touch();host.selectLot(first);
  $('editLots').open=true;host.say('Select a lot, assign its yard edges and confirm its outline against the plan.');
 };
 return {inspect,scan,draw,update,hasScan:s=>!!states.get(s)?.found};
}
