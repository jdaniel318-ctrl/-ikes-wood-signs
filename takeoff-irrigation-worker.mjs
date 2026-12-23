import {summarizePlan} from "./takeoff-irrigation-install.mjs?v=r80a";
// Run the same solver as the production plan off the UI thread. Only geometry
// and lot settings are sent here. The application retains the supplier prices.
import {planIrrigation,candidatePlans} from './takeoff-irrigation-model.mjs?v=r80a';
self.onmessage=({data:{i,q,input,variants}})=>{
 try{
  if(variants){
   const plan=candidatePlans(q,input).map(({plan,recipe})=>({...summarizePlan(plan),recipe}));
   self.postMessage({i,plan});return;
  }
  const p=planIrrigation(q,input);
  self.postMessage({i,plan:summarizePlan(p)});
 }catch{self.postMessage({i,plan:{error:'Unable to calculate. Check lot geometry.'}});}
};
