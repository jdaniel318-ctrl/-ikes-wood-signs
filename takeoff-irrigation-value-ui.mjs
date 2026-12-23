// No installer/customer imports. The snapshots here are in the private report.
import {zoneLimit,flowText} from './takeoff-irrigation-reserve.mjs?v=r84';
import {priority,valuePrice,floorOK} from './takeoff-irrigation-value.mjs?v=r84';
import {premium,increment,spare} from './takeoff-irrigation-hybrid.mjs?v=r84';
import {floorOf,planName,changeText} from './takeoff-irrigation-options.mjs?v=r84';

export const kinds=['value','zones','hybrid','minimum'];
const desc={minimum:'Lowest cost found',hybrid:'More spare flow per lot',zones:'Aim for the zone average',value:'Reserve benefit less cost'};
const label=k=>planName({study:{kind:k}});
const fix=n=>(Math.round((n+Number.EPSILON)*100)/100).toFixed(2);
const cells=arr=>arr.map(t=>'<td>'+t+'</td>').join('');
const heads=arr=>'<thead><tr>'+arr.map(t=>'<th scope="col">'+t+'</th>').join('')+'</tr></thead>';
const button=(key,t)=>'<button type="button" data-opt="'+key+'">'+t+'</button>';
export function priceLabel(row,usd){
 const unit=valuePrice(row);
 return unit===null?(increment(row)<0?'Less reserve':row.minimum?.zones!==row.after?.zones?'Zone change':premium(row)?'Shared order':''):
  unit===0?'No increase':usd(unit)+'/GPM';
}
export function flagReport(r,inputs,results){
 for(const t of r.rows){
  t.review=priority(t,inputs[t.i],r.reserve,r.goal,results[t.i]);
 }
 return r.rows.filter(t=>t.review.tier==='priority').length;
}
export const reviewLabels={priority:'Priority',watch:'Watch',clear:'No flags',excluded:'Excluded'};
const countTier=(r,tier)=>r.rows.filter(t=>t.review.tier===tier).length;
export function redesign(row){
 if(!row.after||row.issue||row.before.drawingID===row.after.drawingID)return {};
 const recipe=row.next?.recipe;
 const refit=recipe?.refit&&['moved','nozzles','removed'].every(k=>Number.isInteger(recipe.refit[k]))?recipe.refit:null;
 return {refit,grouped:recipe?.packing===0||recipe?.packing===1,shifted:!!recipe?.shiftedOverlap};
}
// A necessary flow bound for this set of heads. The search also checks
// actual zone assignments, reach, overlap and the delivered order price.
export function flowGap(row,limit){
 const b=row.after;
 if(!b||row.issue||!Number.isFinite(b.totalFlow)||b.zones<2||!(limit>0))return null;
 return Math.max(0,Math.round((b.totalFlow-(b.zones-1)*limit)*1e6)/1e6);
}
export function designNote(row,input,reserve){
 if(!row.after||row.issue)return '';
 const {refit,grouped,shifted}=redesign(row),b=row.after;
 const parts=[];
 if(refit){
  if(refit.moved)parts.push('Heads moved '+refit.moved);
  if(refit.nozzles)parts.push('Nozzle changes '+refit.nozzles);
  if(refit.removed)parts.push('Heads removed '+refit.removed);
  if(Number.isInteger(refit.added)&&refit.added)parts.push('Heads added '+refit.added);
 }
 if(grouped)parts.push('Regrouped by flow');
 if(shifted)parts.push('Overlap pattern changed');
 const limit=zoneLimit(input,reserve),gap=flowGap(row,limit);
 if(!parts.length&&gap===null)return '';
 const flow=gap===null?'':'Combined head demand is '+flowText(b.totalFlow)+' GPM. '+
  (gap?'One fewer zone would require at least '+flowText(gap)+' GPM less demand at the '+flowText(limit)+' GPM limit.':
   'One fewer zone has enough combined capacity. Each group of heads must still fit the '+flowText(limit)+' GPM limit.');
 return '<p class="iv-design">'+(parts.length?'<b>'+parts.join(' · ')+'</b> ':'')+flow+'</p>';
}
export function lotChoices(row,r,input,usd){
 const c=row.comparison;
 if(!r.study?.prefs||!c||row.issue||!kinds.every(k=>c[k]&&
     ['peak','zones','installed','coverage','overlap'].every(h=>Number.isFinite(c[k][h]))))return '';
 const rows=kinds.map(k=>{
  const a=c[k],selected=r.study.kind===k,t={minimum:c.minimum,after:a};
  return '<tr'+(selected?' class="io-em"':'')+'><td>'+(selected?'✓ ':'')+label(k)+'</td>'+
   cells([a.zones,flowText(spare(input,a)),a.coverage.toFixed(1)+'%',a.overlap.toFixed(1)+'%',
     usd(a.installed),k==='minimum'?'—':changeText(premium(t),usd)+(increment(t)>0?'<small>'+priceLabel(t,usd)+'</small>':'')])+'</tr>';
 }).join('');
 const n=Number.isInteger(c.fewest)?c.fewest:null;
 const note=n===null?'':n===row.after.zones?'This uses the fewest qualifying zones found.':
  'Before pricing, a layout with '+n+(n===1?' zone':' zones')+' passed the checks.';
 const inc=increment(row),net=Math.round((inc*r.study.prefs.rate-premium(row))*100)/100;
 const detail=inc>0?' The extra '+flowText(inc)+' GPM is valued at '+usd(inc*r.study.prefs.rate)+
  (net===0?', matching the added cost.':', '+usd(Math.abs(net))+(net<0?' below':' above')+' the added cost.'):'';
 return '<div class="iv-detail"><b>Community plans for this lot</b><div><table>'+
  heads(['Plan','Zones','GPM left','Reach','Overlap','Installed','vs. minimum'])+
  '<tbody>'+rows+'</tbody></table></div><small>'+note+detail+' Each price includes this lot’s share of that plan’s order.</small></div>';
}
function choices(r){
 const s=r.study;
 return kinds.map(kind=>{
  const t=kind==='minimum'?floorOf(s):s[kind];
  const savings=(Math.round(r.before.installed*100)-Math.round(t.installed*100))/100;
  return {...t,kind,savings,met:s.prefs.floor===null||savings>=s.prefs.floor};
 });
}
export function goalMessage(r){
 const s=r.study;
 if(!s?.prefs||r.unresolved.length)return '';
 const goal=s.prefs.target*r.n,over=r.after.zones-goal;
 return r.after.zones+' / '+goal+' zones · '+(over>0?over+' above goal':over<0?-over+' below goal':'Zone goal met');
}
function savingsMessage(r,usd){
 const floor=r.study.prefs.floor;
 if(floor==null)return 'No savings floor';
 const margin=Math.round(r.savings*100)-Math.round(floor*100);
 return margin===0?'Savings goal met':usd(Math.abs(margin)/100)+(margin>0?' above savings goal':' short of savings goal');
}
export function valuePanel(r,usd,flags){
 const s=r.study,p=s.prefs,goal=p.target*r.n;
 const held=r.unresolved.length;
 const over=r.after.zones-goal;
 const name=planName(r);
 const summary=held?'Resolve holds first':!floorOK(r)?'Below savings goal':
  over>0?'Above zone goal':p.floor==null?'Zone goal met':'Both goals met';
 const zoneLine=r.after.zones+' / '+goal+' zones'+(over>0?' · '+over+' over goal':over<0?' · '+(-over)+' under goal':'');
 const why=held?'Each included lot needs a qualifying layout.':
  '<strong>'+zoneLine+'</strong><br>'+(p.floor==null?'':savingsMessage(r,usd)+'. ')+
  (!floorOK(r)?'Approval is blocked.':over>0&&Number.isFinite(s.physical)?
   'Fewest found before pricing · '+s.physical+'.'+(s.zones.zones!==s.physical&&s.zones.zones<=r.after.zones?' With spending limits · '+s.zones.zones+'.':''):
   'All '+r.n+' lots pass the spray and flow checks.');
 const floor=p.floor==null?'No savings floor':'Save at least '+usd(p.floor);
 const watch=countTier(r,'watch');
 const info='<div class="iv-side"><b class="'+(held||over>0||!floorOK(r)?'iv-miss':'')+'">'+summary+'</b><div class="iv-number">'+(held?'—':fix(r.after.zones/r.n))+' <small>/ '+fix(p.target)+' avg</small></div>'+
  '<div>'+why+'</div><div class="iv-limit">'+usd(s.budget)+' cap per lot · '+usd(p.rate)+'/GPM<br>'+floor+'</div>'+
  button('iv-edit','Edit limits')+'<div class="iv-queues">'+(flags?button('priority','Priority · '+flags+' ›'):'')+
  (watch?button('watch','Watch · '+watch+' ›'):'')+(!flags&&!watch?button('iv-list','Review lots ›'):'')+'</div></div>';
 const list=held?'':choices(r).map(t=>{
  const active=s.kind===t.kind,chosen=s.recommended===t.kind&&t.met;
  const txt=label(t.kind);
  const title=r.approved?'<strong>'+txt+'</strong>':'<button data-kind="'+t.kind+'" type="button" aria-pressed="'+active+'">'+txt+'</button>';
  return '<tr class="'+(active?'is-selected':'')+'"><td>'+title+'<small>'+(!t.met?'Below savings goal':active?(r.approved?'Approved':'Selected')+(chosen&&!r.approved?' · Suggested':''):chosen&&!r.approved?'Suggested':desc[t.kind])+'</small></td>'+
   cells([t.zones+'<small>'+fix(t.zones/r.n)+' avg</small>',fix(t.average),usd(t.installed),'<b>'+usd(t.savings)+'</b>'])+'</tr>';
 }).join('');
 const designs=r.rows.map(redesign),revised=designs.filter(d=>d.refit).length,grouped=designs.filter(d=>d.grouped).length;
 const note=(revised?' · Revised head layouts on '+revised+(revised===1?' lot':' lots'):'')+
  (grouped?' · Regrouped by flow on '+grouped+(grouped===1?' lot':' lots'):'');
 const compare=held?'<div class="io-caution">'+held+' on hold. '+button('iv-held','Review holds')+'</div>':
 '<div class="iv-sheet"><table>'+heads(['Plan','Zones','Avg. left (GPM)','Installed','Savings'])+'<tbody>'+list+'</tbody></table></div>'+
 '<div class="iv-note"><b>'+name+note+'</b><br>'+
 ({value:'Each extra GPM is worth '+usd(p.rate)+' in the comparison. Best value favors gains worth more than their added cost.',
  zones:'Tests flow grouping and head layouts against the community goal, then compares spare flow and installed cost. See Review totals for the breakdown.',
  minimum:'Uses the lowest installed costs found for the requested reserve. Lot costs include their share of the combined material order.',
  hybrid:'Seeks extra reserve on each lot within the cap. Gains use the minimum plan as the starting point.'})[s.kind]+'</div>';
 const caps=s.caps.map((t,i)=>{
  const diff=i?Math.round((t.extra-s.caps[i-1].extra)*100)/100:0;
  const gain=i?t.gain-s.caps[i-1].gain:0;
  const tip=t.cap>s.budget?'Above cap':p.floor!=null&&t.savings<p.floor?'Below goal':t.cap===s.suggested?'Suggested':'';
  const price=usd(t.cap);
  return '<tr class="'+(t.cap===s.suggested?'is-selected':'')+'"><td>'+(r.approved?price:'<button type="button" data-cap="'+t.cap+'">'+price+' ›</button>')+
   '<small>'+tip+'</small></td>'+cells([t.count,t.above,t.zones,fix(t.average),usd(t.extra),gain>0?usd(diff/gain):'—',usd(t.savings)])+'</tr>';
 }).join('');
 return '<div class="iv-panel iv-plans">'+info+'<div class="iv-orders">'+compare+'</div></div>'+
 '<div class="iv-panel iv-caps" hidden><div class="iv-side"><b>Hybrid spending test</b><div class="iv-number">'+(s.suggested==null?'—':usd(s.suggested))+'</div>'+
 '<div>'+(held?'Resolve holds before comparing caps.':s.suggested==null?'No tested hybrid met both spending limits.':'Suggested cap within your limits. Each GPM of extra reserve counts as '+usd(p.rate)+', less the extra installed cost. Ties favor a lower cap.')+'</div>'+
 '<div class="iv-limit">The table compares hybrid plans. Best value can choose a different mix.</div>'+button('iv-budget','Edit limits')+'</div>'+
 '<div class="iv-orders">'+(held?'<p>Resolve holds first.</p>':'<div class="iv-sheet"><table>'+heads(['Cap / lot','Gained','Above min.','Zones','Avg. GPM left','Added cost','Step $/GPM','Savings'])+'<tbody>'+caps+'</tbody></table></div>'+
 '<div class="iv-note">Gains and added cost are relative to minimum only. Step $/GPM is the cost per additional GPM from the prior cap. A dash means no net gain.'+(r.approved?'':' Tap a cap to preview the setting before saving.')+'</div>')+'</div></div>';
}
export function valueSummary(r,usd){
 if(!r.study?.prefs||r.unresolved.length)return '';
 const p=r.study.prefs;
 const lost=r.rows.filter(t=>t.after&&t.after.peak>t.before.peak).length;
 const surplus=r.rows.reduce((a,t)=>a+Math.max(0,(t.after?.zones??p.target)-p.target),0);
 const offset=r.rows.reduce((a,t)=>a+Math.max(0,p.target-(t.after?.zones??p.target)),0);
 const t=r.study.trial;
 const trial=t?'<p class="io-caution"><b>Outside spending limits · '+t.zones+' zones ('+fix(t.zones/r.n)+' average)</b><br>One tested mix passed the spray and flow checks. It would '+
  (t.savings>=0?'save ':'cost an extra ')+usd(Math.abs(t.savings))+'. '+
  (t.cap>r.study.budget?'It needs a per-lot cap of '+usd(t.cap)+'. ':'')+
  (p.floor!=null&&t.savings<p.floor?'It falls '+usd(p.floor-t.savings)+' short of the savings goal. ':'')+
  'This comparison is separate from the selected plan.</p>':'';
 const designs=r.rows.map(redesign),refits=designs.filter(d=>d.refit).map(d=>d.refit);
 const sum=key=>refits.reduce((n,d)=>n+(Number.isInteger(d[key])?d[key]:0),0),groups=designs.filter(d=>d.grouped).length;
 const evidence=refits.length||groups?'<p><b>Revised head layouts · '+refits.length+' lots</b><br>Heads moved '+sum('moved')+
  ' · Nozzle changes '+sum('nozzles')+' · Heads removed '+sum('removed')+' · Heads added '+sum('added')+'. Flow grouping used on '+groups+' lots. A lot can use both changes.</p>':'';
 return '<p><b>'+goalMessage(r)+'</b><br>'+savingsMessage(r,usd)+' · '+usd(p.rate)+' per added GPM</p>'+
 '<p>Lots over '+p.target+' contribute '+surplus+' extra zones. Smaller layouts offset '+offset+'. '+
  (Number.isFinite(r.study.physical)?'The smallest qualifying layouts found total '+r.study.physical+' zones before pricing.':'')+'</p>'+trial+evidence+
 '<p><b>Priority '+countTier(r,'priority')+' · Watch '+countTier(r,'watch')+' · No flags '+countTier(r,'clear')+'</b><br>'+
 'Check placements, cost increases and combinations of spray and flow concerns first. Watch lists other cautions. '+
 lost+' lots have less spare flow than their original layout. Reserve gains compare with the minimum-only plan.</p>';
}
export function valueCSV(r,results,inputs,line){
 if(!r.study?.prefs)return [];
 const s=r.study,p=s.prefs;
 const out=[line('Private production goals','Zones per lot',p.target,'Value per added GPM',p.rate,'Minimum savings',p.floor??'Off','Selected plan',planName(r)),
  line('Held lots',r.unresolved.length,'Zone total goal',p.target*r.n,'Physical fewest found',s.physical??'','Savings goal met',r.unresolved.length?'Hold':floorOK(r)?'Yes':'No',
   'Zones over goal',r.unresolved.length?'':Math.max(0,r.after.zones-p.target*r.n),'Savings margin',r.unresolved.length||p.floor==null?'':(Math.round(r.savings*100)-Math.round(p.floor*100))/100)];
 if(!r.unresolved.length){
  if(s.trial)out.push(line('Outside spending limits only','Zones',s.trial.zones,'Cap required for this mix',s.trial.cap,'Savings',s.trial.savings));
  out.push(line('Plan','Zones','Avg unused GPM','Installed','Savings','Savings test'));
  for(const t of choices(r))out.push(line(label(t.kind),t.zones,t.average,t.installed,t.savings,t.met?'Pass':'Below goal'));
  out.push(line('Hybrid cap','Lots gained','Above minimum','Zones','Avg unused GPM','Added cost','Installed','Savings','Suggested cap'));
  for(const t of s.caps)out.push(line(t.cap,t.count,t.above,t.zones,t.average,t.extra,t.installed,t.savings,s.suggested===t.cap?'Yes':''));
 }
 out.push(line('Lot','Sheet','Original unused GPM','Minimum plan GPM left','Chosen GPM left','Gain vs minimum GPM','Change vs original GPM','Extra cost vs minimum','Cost per added GPM','Review reasons','Fewest qualifying zones before pricing'));
 for(const t of r.rows){
  const q=results[t.i],v=inputs[t.i],price=valuePrice(t);
  out.push(!t.after||t.issue?line(q.name,q.code,'','','','','','','',t.issue||'Excluded'):
    line(q.name,q.code,spare(v,t.before),spare(v,t.minimum),spare(v,t.after),increment(t),+flowText(t.before.peak-t.after.peak),premium(t),price==null?'':+price.toFixed(2),t.review.reasons.join(' · '),t.comparison?.fewest??''));
 }
 if(!r.unresolved.length){
  out.push(line('Lot','Sheet','Community plan','Zones','GPM left','Reach (%)','Overlap (%)','Installed','Savings vs original'));
  for(const t of r.rows)if(t.after&&t.comparison)for(const k of kinds){
   const a=t.comparison[k],q=results[t.i];
   if(a)out.push(line(q.name,q.code,label(k),a.zones,spare(inputs[t.i],a),a.coverage,a.overlap,a.installed,(Math.round(t.before.installed*100)-Math.round(a.installed*100))/100));
  }
 }
 return out;
}
