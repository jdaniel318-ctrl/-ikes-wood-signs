import {ready, contours, rect, frontClearance} from './takeoff-setbacks.mjs?v=lotgauge13';
import {reviewLot, resolveChoice, clearanceSummary} from './takeoff-fit-models.mjs?v=lotgauge13';
import {inferFrontages} from './takeoff-frontage.mjs?v=fitfirst12';
import {simplifyRing} from './takeoff-plan-reader.mjs?v=planview11';

const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
const polygon=points=>points.map(([x,y])=>x.toFixed(2)+','+y.toFixed(2)).join(' ');
export function screenLot(lot,proposal){
  if(!lot.needsPlanReview)return lot;
  const screened={...lot,needsPlanReview:false,screeningNote:proposal?.reason||'Verify the property outline and yard assignments.'};
  if(proposal)Object.assign(screened,{roles:proposal.roles,through:proposal.through,apex:proposal.apex});
  return screened;
}
export async function overviewResults({lots,scale,ink,models,turns,skip=[]},emit,current=()=>true) {
  const inferred=ink?.length?inferFrontages(lots,scale,ink):[];
  const processed=[];
  for (let i=0;i<lots.length;i++) {
    if (!current()) return;
    if (skip[i]) continue;
    const original=lots[i], preliminary=!!original.needsPlanReview;
    const proposal=preliminary?inferred[i]:null;
    const lot=screenLot(original,proposal);
    const issue=ready(lot);
    const rings=issue?[]:contours(lot,scale).map(r=>polygon(simplifyRing(r)));
    const result={i,preliminary,suggestion:proposal?.roles,proposal,issue,rings};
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
      const house=entry?{id:entry.id,label:entry.label,width:entry.width,depth:entry.depth,home:entry.home,adjusted:entry===review.keptEntry,points:polygon(rect(entry.home,scale)),front:tag.label,clearances:clearanceSummary(entry)}:null;
      const flags=choice.flagged.map(r=>r.label+' · '+(r.declined?'deeper placement declined':'approval required'));
      if(review.keptFlag)flags.push(review.keptFlag);
      if(entry?.status==='approved')flags.push(entry.label+' · approved placement exception');
      if(tag?.low)flags.push(entry.label+' · front at 6 in (warning)');
      if(!entry)flags.push('No tested house clears all buffers');
      emit({phase:'fit',i:result.i,house,flags,warning:!!flags.length,explanation:choice.explanation});
    }
    await pause();
  }
  emit({phase:'done'});
}
if (typeof WorkerGlobalScope!=='undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage=({data})=>overviewResults(data,m=>self.postMessage(m)).catch(e=>self.postMessage({phase:'error',message:e.message}));
}
