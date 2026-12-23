// Only write the community preference on Save. Supplied GPM and prior plans
// remain available for an apples-to-apples comparison and approval.
import {valueFor,valueError,sameValue,allowanceError,allowanceFor,reserveFor,reserveName,reserveError,flowLimit,zoneLimit,flowText} from './takeoff-irrigation-reserve.mjs?v=r83';

export function reserveEditor({el,project,plans,inputs,goal,esc,back,save,initial,initialCap,usd,warning}){
 const money=usd||new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format;
 const cap=allowanceFor(project);
 const capText=n=>allowanceError(n)?'Check cap':money(n)+' cap per lot';
 const pref=reserveFor(project),name=esc(project.name||'Community');
 const lots=inputs.map((v,i)=>({v,plan:plans[i]})).filter(l=>!l.plan.error);
 const sample=lots.filter(({v})=>v.gpm==null).length;
 const get=k=>el.querySelector('[data-reserve="'+k+'"]');
 const drafts={gpm:'0',percent:'0'},draft=initial||pref;
 let unit=draft.unit==='percent'?'percent':'gpm';
 drafts[unit]=reserveError(draft)?'':String(draft.value);
 el.innerHTML='<div class="io-top"><div><h2>Community limits</h2><small>'+name+' · '+lots.length+' included lots · Saved · '+reserveName(pref)+' · '+capText(cap)+'</small></div>'+
  '<button type="button" data-reserve="cancel">Cancel</button></div>'+
  '<div class="io-scroll"><div class="io-reserve">'+
  '<div class="io-notes"><h3>Minimum reserve per lot</h3>'+
  '<p>Leave at least this much of each lot’s supply available at peak flow.</p>'+
  '<div class="irv-units" role="group" aria-label="Reserve units"><button type="button" data-reserve="gpm">Fixed GPM</button><button type="button" data-reserve="percent">% of supply</button></div>'+
  '<label><span data-reserve="label"></span><input type="number" data-reserve="value" inputmode="decimal" min="0" step="0.01" aria-describedby="irv-hint irv-error"></label>'+
  '<div class="irv-choices" data-reserve="choices" role="group" aria-label="Quick reserve values"></div>'+
  '<p id="irv-hint" data-reserve="hint"></p>'+
  '<div class="irv-budget"><label>Maximum extra cost per lot ($)<input data-reserve="budget" type="number" step="0.01" min="0" inputmode="decimal" aria-describedby="irv-cost irv-error"></label>'+
  '<div class="irv-choices iv-presets" role="group" aria-label="Extra cost presets">'+[0,5,10,15,20,25].map(n=>'<button type="button" data-budget="'+n+'">$'+n+'</button>').join('')+'</div>'+
  '<p id="irv-cost">Compared with each lot’s lowest installed estimate at the minimum. Choose $0 for no increase.</p></div>'+
  '<p role="alert" id="irv-error" class="io-caution" data-reserve="error" hidden></p></div>'+
  '<div><div class="io-notes iv-pref"><h3>Value and zone goals</h3>'+
  '<div class="iv-double"><label>Average zones per lot<input data-reserve="target" type="number" step="1" min="1" max="20" inputmode="numeric"></label>'+
  '<label>Value per added GPM ($)<input data-reserve="rate" type="number" step="0.01" min="0" max="1000000" inputmode="decimal"></label></div>'+
  '<p>Best value uses your dollar value for each extra GPM, then subtracts added cost. The zone plan first tries to meet the community average.</p>'+
  '<label>Minimum community savings ($)<input data-reserve="floor" type="number" step="0.01" min="0" inputmode="decimal" placeholder="Optional"></label>'+
  '<p>Measured against the current installed estimate. Leave blank for no floor. Enter 0 to prevent an overall increase.</p></div>'+
  '<h3>Zone limits for '+name+' (GPM)</h3>'+
  '<div data-reserve="impact" aria-live="polite"></div>'+
  '<p>'+(sample?sample+' of '+lots.length+' lots use example supply values. ':'')+'Verify usable flow at working pressure for each lot.</p>'+
  '<p>Every plan must maintain at least '+goal+'% modeled reach and the lot’s existing overlap. A hold blocks approval.</p></div>'+
  '</div></div><div class="io-bottom"><div aria-live="polite"><b data-reserve="confirm"></b><small data-reserve="explain">Only '+name+' changes. Approval is separate.</small></div>'+
  '<button type="button" data-reserve="save" class="lq-primary">Save &amp; compare</button></div>';
 el.closest('dialog').scrollTop=0;
 const input=get('value'),budget=get('budget');
 budget.value=allowanceError(initialCap??cap)?'':String(initialCap??cap);
 const existing=valueFor(project);
 for(const k of ['target','rate','floor']){get(k).value=existing[k]??'';get(k).oninput=update;}
 const dollars=()=>budget.value.trim()===''?NaN:budget.valueAsNumber;
 let shown;
 const presets=el.querySelectorAll('[data-budget]');
 for(const b of presets)b.onclick=()=>{budget.value=b.dataset.budget;update();};
 budget.oninput=update;
 function error(text){
  get('error').textContent=text;
  get('error').hidden=!text;
  get('explain').textContent=text||'Applies to '+(project.name||'this community')+' only. Layouts change after approval.';
  get('explain').classList.toggle('io-up',!!text);
 }
 function update(){
  const r={unit,value:input.value.trim()===''?NaN:input.valueAsNumber},costError=allowanceError(dollars()),prefs={target:get('target').valueAsNumber,rate:get('rate').valueAsNumber,
   floor:get('floor').value===''&&!get('floor').validity.badInput?null:get('floor').valueAsNumber},msg=reserveError(r)||costError||valueError(prefs);
  budget.setAttribute('aria-invalid',String(!!costError));
  for(const b of presets)b.setAttribute('aria-pressed',String(dollars()===+b.dataset.budget));
  drafts[unit]=input.value;
  input.setAttribute('aria-invalid',String(!!reserveError(r)));
  get('save').disabled=!!msg;
  for(const b of get('choices').children)b.setAttribute('aria-pressed',String(+b.dataset.amount===r.value));
  error(msg);
  shown=msg?null:{r,budget:dollars(),prefs};
  get('confirm').textContent=msg?'Check limits':reserveName(r)+' minimum · '+capText(shown.budget)+' · '+prefs.target+' zones'+(prefs.floor===null?'':' · Save '+money(prefs.floor));
  if(msg){get('impact').innerHTML='';return null;}
  const groups=new Map();
  let over=0,empty=0;
  for(const {v,plan} of lots){
   const supply=flowLimit(v),limit=zoneLimit(v,r);
   if(!groups.has(supply))groups.set(supply,{supply,limit,n:0});
   groups.get(supply).n++;
   if(plan.peak>limit)over++;
   if(!limit)empty++;
  }
  get('impact').innerHTML='<table><thead><tr><th>Supply</th><th>Held back</th><th>Zone limit</th><th>Lots</th></tr></thead><tbody>'+
   [...groups.values()].sort((a,b)=>a.supply-b.supply).map(({supply,limit,n})=>
    '<tr><td>'+flowText(supply)+'</td><td>'+flowText(supply-limit)+'</td><td><b>'+flowText(limit)+'</b></td><td>'+n+'</td></tr>').join('')+'</tbody></table>'+
   '<p class="irv-count"><b>'+over+' of '+lots.length+'</b> current layouts exceed this limit.</p>'+
   (empty?'<p class="io-caution">No flow left on '+empty+(empty===1?' lot.':' lots.')+' Approval will be blocked until you reduce the reserve or correct the supply.</p>':'');
  return r;
 }
 function change(k){
  unit=k;
  const pct=unit==='percent';
  for(const u of ['percent','gpm'])get(u).setAttribute('aria-pressed',String(u===unit));
  get('label').textContent=pct?'Minimum (%)':'Minimum (GPM)';
  get('hint').textContent=pct?'The minimum scales with each lot’s supply.':'The same minimum applies to every lot.';
  input.max=pct?'99.99':'100';input.value=drafts[unit];
  get('choices').innerHTML=(pct?[0,5,10,15,20]:[0,0.5,1,1.5,2]).map(v=>'<button type="button" data-amount="'+v+'">'+v+(pct?'%':'')+'</button>').join('');
  for(const b of get('choices').children)b.onclick=()=>{input.value=b.dataset.amount;update();};
  update();
 }
 get('cancel').onclick=back;
 for(const u of ['percent','gpm'])get(u).onclick=()=>change(u);
 input.oninput=update;
 get('save').onclick=()=>{
  // The last displayed pair must still match both controls at submission.
  const draft=shown,next=update();
  if(!next)return;
  if(!draft||!sameValue(shown.prefs,draft.prefs)||draft.budget!==shown.budget||draft.r.unit!==next.unit||draft.r.value!==next.value){
   error('The limits changed. Check your inputs and tap Save & compare again.');return;
  }
  if(!save(next,draft.budget,draft.prefs))error('Could not save your limits. Your layouts are unchanged. Check the cap and retry.');
 };
 change(unit);
 if(warning)error(warning);
}
