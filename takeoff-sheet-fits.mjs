import {resolveChoice} from './takeoff-fit-models.mjs?v=lotgauge13';
import {softenYards,applyYardTurn} from './takeoff-yard-turns.mjs?v=yardsense18';

// Batch exports and the catalog use the same adjacent parcels as the plan preview.
export function softenReviews(rows,reviews){
  const groups=new Map();
  rows.forEach((row,i)=>{
    if(!groups.has(row.sheetIndex))groups.set(row.sheetIndex,[]);
    groups.get(row.sheetIndex).push(i);
  });
  for(const indices of groups.values()){
    const scale=rows[indices[0]].scale;
    if(!scale)continue;
    const lots=indices.map(i=>rows[i].lot),houses=indices.map(i=>resolveChoice(reviews[i]).drawing);
    for(const turn of softenYards(lots,houses,scale)){
      const review=reviews[indices[turn.i]],lot=lots[turn.i];
      review.results=review.results.map(e=>applyYardTurn(lot,scale,e,turn));
    }
  }
}
