import {readProjectYards} from './takeoff-yard-reader.mjs?v=planview11';
import {sheetInfo,findLots} from './takeoff-plan-reader.mjs?v=planview11';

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
  $('communityYards').hidden=!s.lots?.length;
  $('communityYards').disabled=host.unavailable();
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
 const form=$('yardReviewForm'), fields=$('intakeYards'), evidence={}, edited=new Set(), readings=new WeakMap();
 let addMode=false, dialogRun=0;
 for(const [key,label] of yards){
  const wrapper=document.createElement('label'),input=document.createElement('input'),note=document.createElement('small');
  input.name=key;input.required=true;input.type='number';input.step='any';input.min='0';input.inputMode='decimal';
  input.oninput=()=>edited.add(key);evidence[key]=note;wrapper.append(label+' (ft)',input,note);fields.append(wrapper);
 }
 async function openYards(add){
  const s=host.sheet(),p=host.project();if(host.unavailable()||!s?.scale)return;
  const run=++dialogRun;addMode=add;edited.clear();
  for(const [key] of yards){
   form.elements[key].value=p.intakeYards?.[key]??'';
   evidence[key].textContent=p.intakeYards?.[key]!=null?'Saved community value':'';
  }
  $('saveYards').textContent=add?'Add outlines and see overview':'Save setbacks';
  $('yardSource').textContent='Checking the saved plan sheets for labeled yard distances…';
  $('yardReview').showModal();
  let scan=readings.get(p);
  if(!scan || scan.count!==p.sheets.length){
   scan={count:p.sheets.length,promise:readProjectYards(p,host.sourceDoc,(i,total)=>{
    if(run===dialogRun&&$('yardReview').open)$('yardSource').textContent='Reading setback notes · sheet '+i+' of '+total;
   })};readings.set(p,scan);
  }
  try{
   const {values,missed}=await scan.promise;
   if(run!==dialogRun||host.project()!==p||!$('yardReview').open)return;
   if(missed)readings.delete(p);
   const any=Object.keys(values).length>0;
   $('yardSource').textContent=(any?'Check the cited plan notes before saving.':'No labeled numeric yard distances found in the readable plan text.')+(missed?' '+missed+' sheets could not be read.':'');
   for(const [key] of yards){
    const match=values[key];if(!match)continue;
    const src=match.sources.map(m=>m.sheet+' · '+m.text).join(' / ');
    if(match.value==null){evidence[key].textContent='Several values found. Check '+src;continue;}
    const input=form.elements[key];
    if(!missed&&!edited.has(key)&&p.intakeYards?.[key]==null)input.value=match.value;
    evidence[key].textContent=src+(input.valueAsNumber!==match.value?' · Check against your entry.':'');
   }
  }catch{
   readings.delete(p);
   if(run===dialogRun&&$('yardReview').open)$('yardSource').textContent='Could not read the setback notes. You can enter or keep the values below.';
  }
 }
 $('useLots').onclick=()=>openYards(true);
 $('communityYards').onclick=()=>openYards(false);
 $('cancelYards').onclick=()=>$('yardReview').close();
 form.onsubmit=e=>{
  e.preventDefault();const s=host.sheet(),p=host.project(),rules={};
  for(const [key] of yards){
   const value=form.elements[key].valueAsNumber;if(!Number.isFinite(value)||value<0)return;rules[key]=value;
  }
  if(!s?.scale)return;
  const old=p.intakeYards;
  if(old)for(const sh of p.sheets)for(const lot of sh.lots||[]){
   if(!lot.needsPlanReview||lot.preset!=='custom')continue;
   for(const [key] of yards)if(lot.rules[key]===old[key]&&!lot.yardOverrides?.includes(key))lot.rules[key]=rules[key];
  }
  if(addMode){
   const lots=s.lots??=[];
   for(const c of unused(s))lots.push({name:title(c.number),points:c.points,roles:c.points.map(()=>'unset'),rules:{...rules},preset:'custom',needsPlanReview:true});
   s.pdfIntake.reviewed=true;state(s).show=false;
  }
  p.intakeYards=rules;
  $('yardReview').close();host.touch();host.changeScale();host.showOverview();
 };
 return {inspect,scan,draw,update,hasScan:s=>!!states.get(s)?.found};
}
