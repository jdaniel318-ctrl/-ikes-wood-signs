// Production-only reserve comparisons. All differences use cents from matched
// pooled orders. No installer view or public export imports these helpers.
import {reserveName,sameReserve,flowText} from './takeoff-irrigation-reserve.mjs?v=r84';
import {increment,premium,spare,extra} from './takeoff-irrigation-hybrid.mjs?v=r84';

const count=(n,label='lot')=>n+' '+label+(n===1?'':'s');
const delta=(a,b)=>(Math.round(a*100)-Math.round(b*100))/100;
export const changeText=(n,usd)=>n===0?'$0.00':(n<0?'−':'+')+usd(Math.abs(n));
export const floorOf=s=>s.scenarios.find(t=>sameReserve(t.reserve,s.reserve));
export const planName=r=>!r.study?'Installed plan':({hybrid:'Hybrid',value:'Best value',zones:'Zone goal',minimum:'Minimum only'})[r.study.kind];
export const recommend=r=>r.unresolved.length?'review':r.study.benefit.upgraded?'hybrid':'minimum';
export const lotsWithExtra=(r,inputs)=>r.rows.filter(t=>t.after&&!t.issue&&extra(inputs[t.i],t.after,r.reserve)>0);
export function reason(row,input,min){
 if(!row.after)return 'Excluded';
 if(row.issue)return 'On hold';
 if(increment(row)<0)return 'Less spare flow than minimum plan';
 if(row.minimum&&row.after.zones!==row.minimum.zones&&!increment(row))return 'Zone change';
 if(increment(row)>0)return premium(row)>0?'Added within limit':'Added at no cost';
 return extra(input,row.after,min)>0?'Already above minimum':'At minimum';
}
const small=n=>Number(n.toFixed(2)).toLocaleString('en-US');
export function optionsPanel({r,usd}){
 const s=r.study,min=floorOf(s),hybrid=s.hybrid,stats=s.benefit;
 const held=r.unresolved.length,added=delta(hybrid.installed,min.installed);
 const active=s.kind==='minimum'?min:s[s.kind];
 const gain=stats.upgraded;
 const overlap=stats.builtin+gain-stats.above;
 const rec=held?'Review required':r.approved?'Reserve comparison':gain?'Hybrid comparison':'Minimum only';
 const amount=added>0?usd(added)+' extra':added<0?usd(-added)+' saved':'no added cost';
 const why=held?count(held)+' on hold. Review supply and layout before approval.':
  gain?count(stats.builtin)+' start above minimum. Hybrid adds reserve on '+count(gain)+
   (overlap?', including '+overlap+' already above minimum':'')+'. '+
   (stats.free?stats.free+' at no increase. ':'')+amount.charAt(0).toUpperCase()+amount.slice(1)+' overall.':
  count(stats.builtin)+' already above minimum. No further gains found within '+usd(s.budget)+' per lot.';
 const button=(k,text)=>'<button type="button" data-opt="'+k+'">'+text+'</button>';
 const chip=(k,label)=>'<button type="button" data-opt="'+k+'" aria-pressed="'+(s.kind===k)+'">'+label+'</button>';
 const picker=r.approved?'<b>Approved · '+planName(r)+'</b>':held?'<b>Preview with holds</b>':
  '<div class="ip-segments" role="group" aria-label="Select a plan to review">'+chip('minimum','Minimum only')+chip('hybrid','Hybrid')+'</div>';
 const action=held?button('problems','Review holds'):s.stats.above?
  (s.stats.upgraded?button('gains',count(s.stats.upgraded)+' gained vs. min ›'):'')+
   button('extra',s.stats.above+' above minimum ›'):button('details','Review lots ›');
 const lines=[hybrid,...s.scenarios].map((t,j)=>{
  const type=!j?'Hybrid':reserveName(t.reserve);
  const status=!j?'By lot':t===min?'Minimum':t.reserve.value<s.reserve.value?'Below minimum':'Uniform';
  const start='<tr class="'+(active===t?'is-selected':t.reserve.value<s.reserve.value?'is-lower':'')+'"><td>'+
   (!j||t===min?'<b>'+type+'</b>':'<button type="button" data-step="'+(j-1)+'" aria-label="Edit minimum to '+type+'">'+type+' ›</button>')+
   '<small>'+status+'</small></td>';
  if(t.held||t.unpriced)return start+'<td colspan="7">'+(t.held?count(t.held)+' on hold':'Supplier quote incomplete')+'</td></tr>';
  const cost=k=>'<td>'+usd(t[k])+'</td>';
  return start+'<td>'+small(t.average)+'</td><td>'+t.zones+'</td>'+cost('materials')+cost('labor')+cost('equipment')+
   '<td><b>'+usd(t.installed)+'</b></td><td>'+(held?'—':changeText(delta(t.installed,min.installed),usd))+'</td></tr>';
 }).join('');
 return '<div class="is-compare" data-opt="matrix"><div class="is-pick">'+(!r.approved&&['value','zones'].includes(s.kind)?'<b>Viewing '+planName(r)+'</b>':'')+picker+
  '<span>'+reserveName(s.reserve)+' minimum · '+usd(s.budget)+' cap per lot</span>'+button('settings','Edit limits')+
  (!r.approved&&!held&&s.budget===0?button('ten','Save &amp; compare $10 cap'):'')+'</div>'+
  '<div class="is-rec"><div><strong>'+rec+'</strong><div>'+why+'</div></div>'+action+'</div>'+
  '<div class="is-prices" tabindex="0"><table><thead><tr><th>Reserve</th><th>Avg. left<br>GPM</th><th>Zones</th><th>Materials</th><th>Labor</th><th>Equipment</th><th>Installed</th><th>vs. minimum</th></tr></thead><tbody>'+lines+'</tbody></table></div>'+
  '<small>Avg. left is unused supply at peak flow. Tap a reserve to preview a new minimum.</small></div>';
}
export function studySummary(r,usd){
 const s=r.study,stats=s.stats,m=floorOf(s),chosen=s.kind==='minimum'?m:s[s.kind];
 if(r.unresolved.length)return '<p>Resolve holds to compare complete orders.</p>';
 const differences=[['materials','Materials'],['labor','Labor'],['equipment','Equipment'],['installed','Installed']]
  .map(([k,label])=>'<tr><td>'+label+'</td><td>'+usd(m[k])+'</td><td>'+changeText(delta(chosen[k],m[k]),usd)+'</td></tr>').join('');
 return '<p><b>'+planName(r)+' · '+reserveName(r.reserve)+' minimum · '+usd(s.budget)+' extra allowed per lot</b><br>'+
  count(stats.above)+' above minimum. '+count(stats.builtin)+' started above it. '+count(stats.upgraded)+' gained reserve, including '+stats.free+' at no increase.</p>'+
  '<table class="is-delta"><thead><tr><th>Community</th><th>Minimum only</th><th>Change</th></tr></thead><tbody>'+differences+'</tbody></table>'+
  (stats.unmodifiedCost?'<p>Shared purchases changed the combined cost on lots with unchanged reserve by '+changeText(stats.unmodifiedCost,usd)+'. This is included above.</p>':'');
}
export function lotStudy(row,input,r,usd){
 if(!row.minimum||row.issue||!r.study)return '';
 const m=row.minimum,a=row.after;
 const vals=(name,v,w,z)=>'<tr><td>'+name+'</td><td>'+v+'</td><td>'+w+'</td><td>'+z+'</td></tr>';
 const change=k=>changeText(delta(a[k],m[k]),usd);
 const price=(name,k)=>vals(name,usd(m[k]),usd(a[k]),change(k));
 const heading='<div class="is-detail"><b>'+reason(row,input,r.reserve)+' · '+flowText(spare(input,a))+' GPM held back</b>';
 if(r.study.kind==='minimum')return heading+'<small>Minimum only · '+reserveName(r.reserve)+' required per lot.</small></div>';
 return heading+
  '<small>'+reserveName(r.reserve)+' required · '+usd(r.study.budget)+' extra allowed per lot. Prices include this lot’s share of the community order.</small>'+
  '<table><thead><tr><th>Reserve comparison</th><th>Minimum only</th><th>'+planName(r)+'</th><th>Change</th></tr></thead><tbody>'+
  vals('Reserve (GPM)',flowText(spare(input,m)),flowText(spare(input,a)),(increment(row)>0?'+':'')+flowText(increment(row)))+
  vals('Zones',m.zones,a.zones,a.zones-m.zones)+price('Materials','delivered')+price('Labor','labor')+
  price('Equipment','equipment')+price('Installed','installed')+'</tbody></table></div>';
}
export function studyCSV(r,inputs,results,line){
 if(!r.study)return [];
 const s=r.study,min=floorOf(s);
 const data=[line('Reserve comparison','Production only',planName(r),'Minimum',reserveName(r.reserve),'Maximum extra per lot',s.budget),
  line('Policy','Status','Average unused GPM','Zones','Materials','Labor','Equipment','Installed','Difference from minimum')];
 for(const t of [s.hybrid,...s.scenarios]){
  const label=t===s.hybrid?'Hybrid':reserveName(t.reserve);
  if(t.held||t.unpriced)data.push(line(label,t.held?count(t.held)+' on hold':'Supplier quote incomplete'));
  else data.push(line(label,t.reserve.value<s.reserve.value?'Below minimum':t===min?'Minimum':'Eligible',t.average,t.zones,t.materials,t.labor,t.equipment,t.installed,min.held?'':delta(t.installed,min.installed)));
 }
 data.push(line('Lot','Sheet','Reserve result','Required GPM','Minimum plan unused GPM','Selected unused GPM','Gain GPM','Minimum installed','Selected installed','Change materials','Change labor','Change equipment','Change installed'));
 for(const row of r.rows){
  const {i,after:a,minimum:m}=row,v=inputs[i],label=[results[i].name,results[i].code,reason(row,v,s.reserve)];
  data.push(!a||row.issue?line(...label):line(...label,+flowText(spare(v,a)-extra(v,a,s.reserve)),spare(v,m),spare(v,a),increment(row),
   m.installed,a.installed,delta(a.delivered,m.delivered),delta(a.labor,m.labor),delta(a.equipment,m.equipment),premium(row)));
 }
 return data;
}
