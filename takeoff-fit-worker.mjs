import {reviewLot} from './takeoff-fit-models.mjs?v=planintake6';
self.onmessage=({data:{rows,models,allowTurns}})=>{
 try{
  const results=[];
  for(const [i,row] of rows.entries()){
   results.push(reviewLot(row.lot,row.scale,models,allowTurns));
   if((i+1)%8===0)self.postMessage({count:i+1});
  }
  self.postMessage({results});
 }catch(e){self.postMessage({error:e.message});}
};
