// Run the same solver as the production plan off the UI thread. Only geometry
// and lot settings are sent here. The application retains the supplier prices.
import {planIrrigation} from './takeoff-irrigation-model.mjs?v=r75';
self.onmessage=({data:{i,q,input}})=>{
 try{
  const p=planIrrigation(q,input);
  self.postMessage({i,plan:p.error?{error:p.error}:{materials:p.materials,heads:p.heads.length,zones:p.zones.length}});
 }catch{self.postMessage({i,plan:{error:'Unable to calculate. Check lot geometry.'}});}
};
