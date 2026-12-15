import {ready, contours, rect, frontClearance} from './takeoff-setbacks.mjs?v=planview11';
import {reviewLot, resolveChoice} from './takeoff-fit-models.mjs?v=planintake6';
import {inferFrontages} from './takeoff-frontage.mjs?v=planview11';
import {simplifyRing} from './takeoff-plan-reader.mjs?v=planview11';

const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
const polygon=points=>points.map(([x,y])=>x.toFixed(2)+','+y.toFixed(2)).join(' ');
export async function overviewResults({lots,scale,ink,models,turns,preferred,skip=[]},emit,current=()=>true) {
  const inferred=ink.length?inferFrontages(lots,scale,ink):[];
  const processed=[];
  for (let i=0;i<lots.length;i++) {
    if (!current()) return;
    if (skip[i]) continue;
    const original=lots[i], preliminary=!!original.needsPlanReview;
    const suggestion=preliminary && original.roles.every(r=>r==='unset') ? inferred[i] : null;
    const lot={...original,needsPlanReview:false,roles:suggestion||original.roles};
    const issue=ready(lot);
    const rings=issue?[]:contours(lot,scale).map(r=>polygon(simplifyRing(r)));
    const result={i,preliminary,suggestion,issue,rings};
    processed.push({lot,result});
    emit({phase:'yards',result});
    if (i%4===3) await pause();
  }
  emit({phase:'houses'});
  for (const {lot,result} of processed) {
    if (!current()) return;
    if (!result.issue && models.length && result.rings.length) {
      const review=reviewLot(lot,scale,models,turns);
      const choice=resolveChoice(review,preferred),entry=choice.offer||choice.drawing;
      const warning=!!choice.offer || entry?.status==='approved' || review.results.some(r=>r.status==='pending'&&!r.declined&&(!entry||r.width*r.depth>=entry.width*entry.depth));
      const house=entry?{id:entry.id,label:entry.label,width:entry.width,depth:entry.depth,points:polygon(rect(entry.home,scale)),front:frontClearance(entry.frontMargin).label,offer:!!choice.offer,approved:entry.status==='approved'}:null;
      emit({phase:'fit',i:result.i,house,warning,explanation:choice.explanation});
    }
    await pause();
  }
  emit({phase:'done'});
}
if (typeof WorkerGlobalScope!=='undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage=({data})=>overviewResults(data,m=>self.postMessage(m)).catch(e=>self.postMessage({phase:'error',message:e.message}));
}
