import {softenYards,applyYardTurn} from './takeoff-yard-turns.mjs?v=yardsense18';
import {ready, contours, rect, frontClearance} from './takeoff-setbacks.mjs?v=lotgauge13';
import {reviewLot, resolveChoice, clearanceSummary} from './takeoff-fit-models.mjs?v=lotgauge13';
import {inferFrontages} from './takeoff-frontage.mjs?v=yardsense18';
import {simplifyRing} from './takeoff-plan-reader.mjs?v=planview11';

const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
const polygon=points=>points.map(([x,y])=>x.toFixed(2)+','+y.toFixed(2)).join(' ');
// Review visibility is independent of whether a placement is eligible or needs approval.
const reviewDistance=.60, numericTolerance=1e-10;
function marginText([yard,feet]){
  const label=yard==='Side street'?'Street side':yard;
  let value=Math.max(0,feet).toFixed(2)+' ft';
  if(feet<reviewDistance-numericTolerance && value==='0.60 ft')value='under 0.60 ft';
  if(yard==='Front' && feet<.5-numericTolerance && value==='0.50 ft')value='under 0.50 ft';
  return label+' '+value+' clear of the setback line';
}
function nearSetback(entry) {
  if(!entry?.fits)return '';
  const margins=Object.entries(entry.margins||{}).filter(([,feet])=>Number.isFinite(feet))
    .sort((a,b)=>a[1]-b[1]);
  if(!margins.length || margins[0][1]>=reviewDistance-numericTolerance)return '';
  const nearest=margins[0];
  if(entry.status!=='pending')return entry.label+' · '+marginText(nearest)+' · warning only.';
  // Describe the yard requiring approval, even when the front is closer and passes.
  const limiting=margins.find(([yard,feet])=>feet<(yard==='Front' ? .5 : 1)-numericTolerance);
  if(!limiting)return entry.label+' · '+marginText(nearest)+' · deeper placement needs approval.';
  const prefix=limiting[1]>=reviewDistance-numericTolerance?marginText(nearest)+'. ':'';
  const buffer=limiting[0]==='Front'?'0.50':'1.00';
  return entry.label+' · '+prefix+marginText(limiting)+' ('+buffer+' ft buffer). Approval required.';
}
export function placementReviews(review,choice){
  const shown=choice.drawing,notes=[];
  if(review.keptFlag)notes.push(review.keptFlag);
  else if(review.keptEntry?.status==='pending')notes.push('Saved placement needs approval after a lot or house change.');
  if(!shown)notes.push('No tested house clears the automatic placement rules.');
  else if(shown.status!=='approved')notes.push(nearSetback(shown));
  const shownArea=shown?shown.width*shown.depth:0;
  for(const entry of choice.flagged){
    if(entry.id&&!entry.declined&&entry.width*entry.depth>shownArea)notes.push(nearSetback(entry));
  }
  return [...new Set(notes.filter(Boolean))];
}
// Send the placement actually tested with each note, including its rotation.
function placementNotes(review,choice,lot){
  const notes=[];
  function add(entry,state){
    if(!entry?.home)return;
    const key=JSON.stringify([entry.id,entry.home,state]);
    if(notes.some(n=>n.key===key))return;
    const title=entry.label+' · '+entry.width+' × '+entry.depth+' ft';
    const limits=Object.entries(entry.margins||{}).filter(([role,feet])=>{
      if(!Number.isFinite(feet))return false;
      if(role==='Front')return feet<reviewDistance-numericTolerance || feet>1+numericTolerance&&entry.kind==='deeper';
      return feet<1-numericTolerance;
    });
    const detail=entry.kind==='deeper'?'The tested position sits deeper than the preferred front band.':'';
    notes.push({key,title,state,detail,home:entry.home,limits,kind:'placement'});
  }
  for(const e of choice.flagged)add(e,e.declined?'Declined':'Needs approval');
  const shown=choice.drawing;
  if(shown?.status==='approved')add(shown,'Approved exception');
  else if(shown&&nearSetback(shown))add(shown,'Warning only');
  if(review.keptFlag)notes.push({key:'saved-adjustment',kind:'saved',title:'Saved adjustment',detail:review.keptFlag,home:lot.keptPlacement?.home});
  if(!shown)notes.push({key:'no-fit',kind:'boundary',title:'No automatic fit',detail:'No tested house clears all automatic placement rules. The outlined lot and its buildable area are shown.'});
  return notes;
}
export function screenLot(lot,proposal){
  if(!lot.needsPlanReview)return lot;
  const screened={...lot,needsPlanReview:false,yardEdgesUncertain:proposal?.uncertain??lot.roles.includes('unset'),screeningNote:proposal?.reason||'Verify the property outline and yard assignments.'};
  if(proposal)Object.assign(screened,{roles:proposal.roles,through:proposal.through,apex:proposal.apex});
  return screened;
}
export async function overviewResults({lots,scale,ink,models,turns,skip=[],retained=[]},emit,current=()=>true) {
  const inferred=ink?.length?inferFrontages(lots,scale,ink):[];
  const processed=[],screenedLots=[],baseHouses=[];
  for(const r of retained){
    screenedLots[r.i]=screenLot(lots[r.i],r.proposal);
    baseHouses[r.i]=r.house;
  }
  for (let i=0;i<lots.length;i++) {
    if (!current()) return;
    if (skip[i]) continue;
    const original=lots[i], preliminary=!!original.needsPlanReview;
    const proposal=preliminary?inferred[i]:null;
    const lot=screenLot(original,proposal);screenedLots[i]=lot;
    const issue=ready(lot);
    const rings=issue?[]:contours(lot,scale).map(r=>polygon(simplifyRing(r)));
    const priority=issue?[issue]:!rings.length?['No buildable area found with these setbacks.']:[];
    const result={i,preliminary,suggestion:proposal?.roles,proposal,issue,rings,priority};
    processed.push({lot,result});
    emit({phase:'yards',result});
    if (i%4===3) await pause();
  }
  emit({phase:'houses'});
  for (const {lot,result} of processed) {
    if (!current()) return;
    if (!result.issue && (models.length||lot.keptPlacement) && result.rings.length) {
      const review=reviewLot(lot,scale,models,turns);
      const choice=resolveChoice(review),entry=choice.drawing;
      const tag=entry&&frontClearance(entry.frontMargin);
      const house=entry?{status:entry.status,fromSaved:entry.fromSaved,id:entry.id,label:entry.label,width:entry.width,depth:entry.depth,home:entry.home,adjusted:entry===review.keptEntry,points:polygon(rect(entry.home,scale)),front:tag.label,clearances:clearanceSummary(entry)}:null;
      baseHouses[result.i]=house;
      const flags=choice.flagged.map(r=>r.label+' · '+(r.declined?'deeper placement declined':'approval required'));
      if(review.keptFlag)flags.push(review.keptFlag);
      if(entry?.status==='approved')flags.push(entry.label+' · approved placement exception');
      if(tag?.low)flags.push(entry.label+' · front at 6 in (warning)');
      if(!entry)flags.push('No tested house clears all buffers');
      emit({phase:'fit',i:result.i,house,flags,warning:!!flags.length,priority:placementReviews(review,choice),notes:placementNotes(review,choice,lot),explanation:choice.explanation});
    }
    await pause();
  }
  const turnsByLot=[];
  if(turns&&current()){
    for(const t of softenYards(screenedLots,baseHouses,scale)){
      const base=baseHouses[t.i],entry=applyYardTurn(screenedLots[t.i],scale,base,t);
      turnsByLot.push({i:t.i,house:{...base,home:entry.home,yardTurn:t,points:polygon(rect(entry.home,scale)),
        front:frontClearance(entry.frontMargin).label,clearances:clearanceSummary(entry)}});
    }
  }
  if(current())emit({phase:'done',turnsByLot});
}
if (typeof WorkerGlobalScope!=='undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage=({data})=>overviewResults(data,m=>self.postMessage(m)).catch(e=>self.postMessage({phase:'error',message:e.message}));
}
