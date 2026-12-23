import {yardName,goal} from './takeoff-irrigation-policy.mjs?v=r84';
import {revision} from './takeoff-irrigation-bid-data.mjs?v=r84';
// One production takeoff per parcel. Unit rates are editable examples in USD.
// Crew trenching is clock time. All other labor inputs are person time.
export const installFields=[
 ['rate','Labor per person ($/hr)',36,0,10000],
 ['crew','Workers trenching',3,1,50],
 ['speed','Trenching (ft per crew hr)',150,1,5000],
 ['setup','Fixed labor per lot (person hr)',3,0,500],
 ['head','Minutes per head',8,0,600],
 ['zone','Minutes per zone',25,0,900],
 ['machine','Trencher ($/hr)',55,0,10000],
 ['move','Equipment setup per lot ($)',45,0,10000]
];
export const exampleRates=Object.fromEntries(installFields.map(([k,,v])=>[k,v]));
export function rateError(o){
 for(const [k,label,,lo,hi] of installFields){
  const n=o?.[k];
  if(!Number.isFinite(n)||n<lo||n>hi||Math.round(n*100)/100!==n||k==='crew'&&!Number.isInteger(n))
   return label+' must be '+(k==='crew'?'a whole number ':'')+'from '+lo+' to '+hi+(k==='crew'?'.':' with up to two decimals.');
 }
 return '';
}
export function ratesFor(project){return rateError(project.irrigationInstall)?{...exampleRates}:{...project.irrigationInstall};}
export const money=n=>Math.round((n+Number.EPSILON)*100)/100;
export const count=v=>Array.isArray(v)?v.length:v;
export function summarizePlan(p){
 if(p.error)return {error:p.error};
 return {materials:p.materials,totalFlow:Array.isArray(p.heads)?+p.heads.reduce((n,h)=>n+h.flow,0).toFixed(6):p.totalFlow,heads:count(p.heads),zones:count(p.zones),trenchLength:p.trenchLength,coverage:p.coverage,
  overlap:p.overlap,overlapExact:p.overlapExact,coverageExact:p.coverageExact,omitted:p.omitted||0,
  unreached:p.unreached,wallRisk:p.wallRisk||0,pairRisk:p.pairRisk||0,
  drawingID:Array.isArray(p.heads)?revision([p.heads.map(h=>[h.x,h.y,h.zone,h.arc,h.radius,h.angle]),p.pipes.map(x=>[x.zone,x.points]),p.beds,p.wire]):p.drawingID,
  scope:p.scope??'full',scopeLabel:p.scopeLabel||yardName(p),rearFeet:p.rearFeet??30,reachTarget:goal(p),target:p.target??5,
  cutY:p.cutY??null,yardArea:p.yardArea??p.area,minZones:p.minZones??count(p.zones),peak:Array.isArray(p.zones)?Math.max(...p.zones.map(z=>z.flow)):p.peak,
  area:p.area,bedSF:p.bedSF,wireLength:p.wireLength,mainLength:p.mainLength,lateralLength:p.lateralLength,
  warnings:p.warnings||[],source:p.source,controller:p.controller,manifold:p.manifold};
}
export function mix(plans){
 const sizes=new Map();
 for(const p of plans)if(!p.error&&count(p.zones))sizes.set(count(p.zones),(sizes.get(count(p.zones))||0)+1);
 return [...sizes].sort((a,b)=>a[0]-b[0]).map(([n,l])=>l+' × '+n+' outlets').join(' · ');
}
export function nozzleMix(plans){
 const groups=new Map();
 for(const p of plans)for(const m of p.materials||[])if(m.name.includes('° spray nozzle')){
  const key=m.name.replace(' spray nozzle ·','');
  groups.set(key,(groups.get(key)||0)+m.qty);
 }
 return [...groups].sort(([a],[b])=>a.localeCompare(b,'en',{numeric:true})).map(([k,n])=>n+' × '+k).join(' · ');
}
export function homeLabel(q){
 return [q.plan,q.foundation&&!String(q.plan).toLowerCase().includes(String(q.foundation).toLowerCase())?q.foundation:''].filter(Boolean).join(' · ');
}
export function workCost(p,r){
 const trench=p.trenchLength;
 if(!Number.isFinite(trench)||trench<0)throw Error('Check the trench layout.');
 const machineHours=money(trench/r.speed);
 const laborHours=money(trench/r.speed*r.crew+r.setup+(count(p.heads)*r.head+count(p.zones)*r.zone)/60);
 // Round time once before extending rates. Prices use whole cents on each lot.
 const extend=(hrs,rate)=>Math.round(Math.round(hrs*100)*Math.round(rate*100)/100)/100;
 return {trench,laborHours,machineHours,labor:extend(laborHours,r.rate),equipment:money(extend(machineHours,r.machine)+r.move)};
}
export function installed(order,plans,rates){
 const issue=rateError(rates);if(issue)throw Error(issue);
 const amounts=['laborHours','machineHours','labor','equipment','installed'];
 const result={...order,rates,priced:0,trench:0};
 for(const k of amounts)result[k]=0;
 result.lots=order.lots.map((lot,i)=>{
  if(lot.error)return lot;
  const v=workCost(plans[i],rates);
  const out={...lot,...v,installed:money(lot.delivered+v.labor+v.equipment)};
  result.trench+=v.trench;
  for(const k of amounts)result[k]+=Math.round(out[k]*100);
  result.priced++;
  return out;
 });
 for(const k of amounts)result[k]/=100;
 if(result.priced&&Math.round((result.delivered+result.labor+result.equipment)*100)!==Math.round(result.installed*100))throw Error('Check delivered shares.');
 return result;
}

export function editInstall({el,project,plans,order,index,commit,setPriceDirty,usd,qty,esc,results}){
 const saved=ratesFor(project);
 let changed=false;
 const current=order.lots[index]?.error?order.lots.findIndex(x=>!x.error):index;
 const group=(title,msg,fields)=>'<section><h3>'+title+'</h3><p>'+msg+'</p><div>'+fields.map(([k,label,,min,max])=>
  '<label>'+label+'<input type="number" inputmode="'+(k==='crew'?'numeric':'decimal')+'" name="'+k+'" min="'+min+'" max="'+max+'" step="'+(k==='crew'?1:0.01)+'" required></label>').join('')+'</div></section>';
 el.innerHTML='<div class="ip-library-head"><div><h2>Labor &amp; equipment</h2><p>Set rates for '+esc(project.name)+'. Each lot uses its own house layout, trench length, heads and zones.</p></div><button type="button" data-it="defaults">Use examples</button></div>'+
 '<div class="it-grid"><form>'+
 group('Labor','Enter loaded hourly cost per worker. Fixed hours cover setup, tie-in, controller and cleanup. Head and zone minutes are per person.',installFields.slice(0,6))+
 group('Equipment','Machine hours follow trenching time. Include transport, fuel or other fixed equipment charges in setup.',installFields.slice(6))+
 '</form><aside><div data-it="sample"></div><p>Count shared outdoor pipe and cable trenches once. Crew time is multiplied by crew size. Hours round to hundredths per lot.</p><p>Direct cost only. Add permits, testing and other job charges separately. Check productivity against the field.</p></aside></div>'+
 '<div class="ip-save"><div role="status" data-it="state"></div><button type="button" data-it="discard">Discard</button><button type="button" data-it="apply" class="lq-primary">Save rates</button></div>';
 const get=k=>el.querySelector('[data-it="'+k+'"]'),form=el.querySelector('form');
 const read=()=>Object.fromEntries(installFields.map(([k])=>[k,form.elements.namedItem(k).valueAsNumber]));
 let label=project.irrigationInstall?(rateError(project.irrigationInstall)?'Invalid saved inputs · Using examples':'Saved project rates'):'Example inputs · Replace with crew rates';
 function write(o){for(const [k] of installFields)form.elements.namedItem(k).value=o[k];render();}
 function render(){
  const r=read(),issue=rateError(r);
  changed=installFields.some(([k])=>r[k]!==saved[k])||!!(project.irrigationInstall&&rateError(project.irrigationInstall));
  setPriceDirty(changed);
  get('apply').disabled=!!issue||!changed;
  get('discard').disabled=!changed;
  get('state').textContent=issue||(changed?'Preview only · Save to apply across this community':label);
  if(issue||current<0){get('sample').textContent=issue||'No usable layouts yet.';return;}
  const job=installed(order,plans,r),l=job.lots[current],p=plans[current];
  const block=(name,v,cap)=>'<section><h3>'+esc(name)+'</h3><small>'+esc(cap)+'</small>'+
   [['Delivered materials',usd(v.delivered)],['Labor · '+qty(v.laborHours)+' hr',usd(v.labor)],['Equipment · '+qty(v.machineHours)+' hr',usd(v.equipment)],['Installed',usd(v.installed)]].map(([k,n])=>'<div><span>'+k+'</span><b>'+n+'</b></div>').join('')+'</section>';
  get('sample').innerHTML=block(results[current].name+' · '+homeLabel(results[current]),l,qty(Math.round(l.trench))+' ft trench · '+p.heads+' heads · '+p.zones+' zones')+block('Community estimate',job,job.priced+' of '+plans.length+' lots · '+order.bidName);
 }
 form.oninput=render;
 form.onsubmit=e=>e.preventDefault();
 get('defaults').onclick=()=>write(exampleRates);
 get('discard').onclick=()=>{write(saved);changed=false;setPriceDirty(false);get('state').textContent=label;get('discard').disabled=true;};
 get('apply').onclick=()=>{
  const r=read();if(rateError(r)||!form.reportValidity())return;
  if(!commit(r)){get('state').textContent='Could not save rates. Reopen Irrigation.';return;}
  Object.assign(saved,r);label='Rates saved for this community';render();
 };
 write(saved);
 return {dirty:()=>changed};
}
