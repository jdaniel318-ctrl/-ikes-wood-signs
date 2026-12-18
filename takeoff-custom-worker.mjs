// A replaceable worker keeps the lot picker responsive on slower tablets.
import {searchFit} from './takeoff-custom-geometry.mjs?v=r45';
import {contours} from './takeoff-setbacks.mjs?v=lotgauge13';
self.onmessage=({data:{lot,scale,model}})=>{
 try{
  const poses=[false,true].map(r=>searchFit(lot,scale,model,r));
  self.postMessage({poses,lines:contours(lot,scale)});
 }catch(e){self.postMessage({error:e.message||'Unable to test this lot.'});}
};
