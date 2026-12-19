// A replaceable worker keeps the lot picker responsive on slower tablets.
import {searchFit} from './takeoff-custom-geometry.mjs?v=r52';
import {contours} from './takeoff-setbacks.mjs?v=lotgauge13';
self.onmessage=({data:{lot,scale,model,community=false}})=>{
 try{
  // Avoid rendering contours in community searches, and avoid mirroring
  // a simple rectangle. The single-lot editor always expects two poses.
  const directions=community&&model.parts.length===1?[false]:[false,true];
  const poses=directions.map(r=>searchFit(lot,scale,model,r));
  self.postMessage(community?{community,poses}:{poses,lines:contours(lot,scale)});
 }catch(e){self.postMessage({community,error:e.message||'Unable to test this lot.'});}
};
