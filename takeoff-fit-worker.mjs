import {softenReviews} from './takeoff-sheet-fits.mjs?v=yardsense18';
import {reviewLot} from './takeoff-fit-models.mjs?v=lotgauge13';
self.onmessage=({data:{rows,models,allowTurns}})=>{
 try{
  const results=[];
  for(const [i,row] of rows.entries()){
   results.push(reviewLot(row.lot,row.scale,models,allowTurns));
   if((i+1)%8===0)self.postMessage({count:i+1});
  }
  if(allowTurns)softenReviews(rows,results);
  self.postMessage({results});
 }catch(e){self.postMessage({error:e.message});}
};
