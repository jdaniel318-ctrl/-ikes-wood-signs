// Only estimator-entered inputs live on a project. The line items are derived
// on every read, with stable keys so repricing and revisions use the same basis.
import {haulDefaults,haulKeys,haulVolumes,exampleHaul} from './takeoff-haul.mjs?v=r38';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>n.toLocaleString('en-US',{maximumFractionDigits:2});
const loads=n=>fmt(n)+(n===1?' load':' loads');
// Legacy projects have none of the four fields. An incomplete new set fails
// validation so a damaged save cannot be priced at the old or default basis.
const usesLoose=d=>haulKeys.some(k=>Object.hasOwn(d,k));
const legacyLine=i=>i.key==='site:import'||i.key==='site:export';
const round=n=>Math.round((n+Number.EPSILON)*100)/100;
const groups=[
  ['Clearing & concrete',[['clear','Clearing and grubbing','AC'],['drive','Driveways and aprons','SF']]],
  ['Erosion control',[['silt','Silt fence','LF'],['inlets','Inlet protection excluding culverts','EA'],['entrances','Construction entrances','EA'],['dike','Diversion dike','LF'],['traps','Sediment traps','EA'],['culvert','Culvert inlet protection','EA']]],
  ['Utility trench',[['length','Length','ft'],['width','Average width','ft'],['depth','Average depth','ft'],['bedding','Bedding depth (optional)','in']]],
  ['Restoration',[['topArea','Topsoil area','SF'],['thickness','Depth','in'],['seed','Seeding','SF']]],
  ['Signs & striping',[['stop','STOP signs','EA'],['signs','Other street signs','EA'],['paint','Pavement markings','LF']]],
  ['General conditions',[['mob','Initial mobilization','LS'],['test','Testing','LS']]]
];
const extras=groups.flatMap(([,rows])=>rows);
const clean=v=>typeof v==='string'?v.trim().slice(0,180):'';
const blank=v=>v==null||v==='';
const valid=(n,min=0,max=1e8)=>Number.isFinite(n)&&n>=min&&n<=max;
const numeric=(n,label,min=0,max=1e8)=>{
  if(!valid(n,min,max))throw Error('Check '+label+'.');
  return n;
};
const emptyRow=r=>['area','old','next'].every(k=>blank(r[k]));
export function siteBalance(state){
  let cut=0,fill=0;
  const zones=[];
  if(state.method==='direct'){
    if(!blank(state.cut)||!blank(state.fill)){
      cut=numeric(state.cut,'bank cut in CY. Enter 0 if none');
      fill=numeric(state.fill,'compacted fill in CY. Enter 0 if none');
    }
  } else if(state.method==='grade'){
    if(!Array.isArray(state.cells)||state.cells.length>500)throw Error('Use up to 500 areas.');
    for(const [i,r] of state.cells.entries()){
      if(emptyRow(r)&&!clean(r.name))continue;
      const name=clean(r.name)||'Area '+(i+1);
      const area=numeric(r.area,name+' area',0.01);
      const old=numeric(r.old,name+' existing elevation',-1e5,1e5);
      const next=numeric(r.next,name+' proposed elevation',-1e5,1e5);
      const volume=(next-old)*area/27;
      cut+=Math.max(-volume,0); fill+=Math.max(volume,0);
      zones.push({name,area,old,next,volume});
    }
  } else throw Error('Choose one earthwork method.');
  const usable=numeric(state.usable,'usable cut percentage from 0 to 100',0,100)/100;
  const yieldFactor=numeric(state.yield,'compacted yield from 0.01% to 200%',0.01,200)/100;
  numeric(cut,'total cut'); numeric(fill,'total fill');
  const reusedBank=Math.min(cut*usable,fill/yieldFactor);
  const reused=reusedBank*yieldFactor;
  return {zones,cut,fill,reused,importCY:Math.max(0,fill-reused),exportCY:Math.max(0,cut-reusedBank)};
}
// References are available only for plan pages matched by the register's PDF digest.
// The two erosion schedules describe phases, with potential carryover between them.
const planOptions=[
 {key:'phase1',page:11,title:'C-11 · Phase I',values:{silt:3823,inlets:20,entrances:1,dike:870,traps:3},
  note:'Check carryover into Phase II. Verify the third trap against the two details on C-15.'},
 {key:'phase2',page:13,title:'C-13 · Phase II',values:{silt:6274,entrances:2,dike:1138,traps:2,culvert:2},
  note:'Inlet protection reads “34 AC.” Verify the count before pricing. Culvert inlets are listed separately.'},
 {key:'limit',page:13,title:'C-13 · Clearing allowance',values:{clear:24},
  note:'Gross disturbance limit only. Confirm actual clearing limits and deduct prior work.'},
 {key:'stop',page:4,title:'C-4 / C-5 · Signs',values:{stop:5},
  note:'One repeated R1-1 schedule. Count the five 30 × 30 in signs once.'}
];
function optionsFor(ctx){
  const has=n=>ctx.basis?.sources?.has(n);
  return planOptions.filter(o=>has(o.page)||(o.key==='stop'&&has(5)));
}
function planChoices(ctx){
  const options=optionsFor(ctx);
  if(!options.length)return '';
  return '<details class="sw-plan"><summary>Use plan quantities</summary>'+
    hint('Preview a schedule before saving. The two erosion phases can share work. Choose one starting phase, then adjust for items that carry over.')+
    options.map(o=>'<div class="sw-option"><span><strong>'+esc(o.title)+'</strong>'+
      Object.entries(o.values).map(([key,n])=>{
        const [,label,unit]=extras.find(([k])=>key===k);
        return esc(label)+' '+fmt(n)+' '+unit;
      }).join(' · ')+'<small>'+esc(o.note)+'</small></span>'+
      '<button type="button" data-sw-preset="'+o.key+'" aria-label="Use '+esc(o.title)+'">Use quantities</button></div>').join('')+
      '<div data-sw-notice role="status"></div></details>';
}
function basisNote(state,key,n){
  const p=planOptions.find(o=>state.preset?.split(',').includes(o.key)&&Object.hasOwn(o.values,key));
  if(!p)return 'Entered project quantity.';
  const adjusted=p.values[key]!==n?' · adjusted from '+fmt(p.values[key]):'';
  return p.title+adjusted+'. '+p.note;
}
function compute(state){
  const balance=siteBalance(state);
  const lines=[];
  function add(key,label,unit,n,note,haul){
    numeric(n,label);
    if(n<1e-7)return;
    if(round(n)===0)throw Error(label+' is below 0.01 '+unit+'. Combine small quantities.');
    lines.push({key:'site:'+key,scope:'site',label,unit,quantity:round(n),note,...haul});
  }
  const {cut,fill,importCY,exportCY}=balance;
  const source=state.method==='grade'?balance.zones.length+' grade area(s)':'Entered cut and fill';
  const factors=source+' · '+state.usable+'% usable · '+state.yield+'% compacted yield. ';
  add('cut','Excavation · bank volume','CY',cut,factors+'Excavation only. Exclude off-site haul and fill placement.');
  add('fill','Fill placement · compacted','CY',fill,factors+'Place and compact reused soil and imported fill after delivery. Exclude material purchase and delivery.');
  if(usesLoose(state)){
    const {inLCY,outLCY,inLoads,outLoads}=haulVolumes(balance,state);
    const check=(exampleHaul(state)?'Example factors and capacities. ':'')+'Confirm with the supplier and hauler.';
    // The v1 quote format uses CY. Keep the basis in the specification and
    // use distinct keys so old bank or compacted prices are never carried over.
    add('importLoose','Imported fill · delivered per loose CY (LCY)','CY',inLCY,
      factors+fmt(importCY)+' compacted CY × '+state.looseIn+' LCY/compacted CY. '+loads(inLoads)+' at up to '+state.loadIn+' LCY each. Material and delivery only. Exclude placement. '+check,
      {haulLoads:inLoads,haulCapacity:state.loadIn});
    add('exportLoose','Export haul & disposal · per loose CY (LCY)','CY',outLCY,
      factors+fmt(exportCY)+' bank CY × '+state.looseOut+' LCY/bank CY. '+loads(outLoads)+' at up to '+state.loadOut+' LCY each. Exclude excavation. '+check,
      {haulLoads:outLoads,haulCapacity:state.loadOut});
  }else{
    add('import','Legacy import · delivered per compacted CY','CY',importCY,factors+'Legacy basis. Material and delivery only, priced per compacted CY.');
    add('export','Legacy export · haul & disposal per bank CY','CY',exportCY,factors+'Legacy basis. Surplus and unusable cut only, priced per bank CY.');
  }
  const x=state.extra||{};
  for(const [key,label,unit] of extras){
    const n=x[key];
    if(blank(n))continue;
    numeric(n,label);
    if(unit==='EA'&&!Number.isInteger(n))throw Error('Use whole units for '+label.toLowerCase()+'.');
    if(unit==='LS'&&n!==0&&n!==1)throw Error('Enter 1 for a lump sum or leave blank.');
    if(unit!=='ft'&&unit!=='in'&&key!=='topArea')add(key,label,unit,n,basisNote(state,key,n));
  }
  if(x.length||x.width||x.depth||x.bedding){
    if(![x.length,x.width,x.depth].every(n=>n>0))throw Error('Enter trench length, width and depth together.');
    add('trench','Trench excavation · bank volume','CY',x.length*x.width*x.depth/27,
      x.length+' × '+x.width+' × '+x.depth+' ft ÷ 27. Rectangular excavation. Exclude work covered by grading or pipe rates.');
  }
  if(x.bedding){
    if(x.bedding>x.depth*12+1e-9)throw Error('Bedding cannot be deeper than the trench.');
    add('bed','Trench bedding · placed volume','CY',x.length*x.width*x.bedding/324,
      x.length+' ft × '+x.width+' ft × '+x.bedding+' in ÷ 324. Full-width layer under pipe. Exclude bedding in pipe rates. No waste.');
  }
  if(x.topArea||x.thickness){
    if(!(x.topArea>0&&x.thickness>0))throw Error('Enter topsoil area and depth together.');
    add('topsoil','Topsoil · placed volume','CY',x.topArea*x.thickness/324,
      x.topArea+' SF × '+x.thickness+' in ÷ 324. Excludes waste.');
  }
  return {lines,balance};
}
export function siteBidItems(project){
  const state=project?.estimatePricing?.siteWork;
  if(state==null)return [];
  try{
    if(state.version!==1||!clean(state.source))throw Error('Check site input source.');
    return compute(state).lines.map(line=>({...line,note:line.note+' Basis · '+clean(state.source),
      parts:[{street:'Job-wide',quantity:line.quantity,flag:state.reviewed===true?'':'Provisional quantity · verify site inputs and rate inclusions.'}]}));
  }catch{
    // Damaged or newer data must not masquerade as a verified zero cost.
    return [{key:'site:check',scope:'site',label:'Review site inputs',unit:'LS',quantity:null,partial:true,
      note:'Check the saved earthwork inputs before pricing.',parts:[]}];
  }
}
const number=(name,label,value,min=0,max=1e8,step='any')=>
  '<label>'+esc(label)+'<input name="'+name+'" type="number" inputmode="decimal" min="'+min+'" max="'+max+'" step="'+step+'" value="'+esc(value)+'"></label>';
const gradeRow=(r={},i=1)=>'<div class="sw-grade">'+
  '<label>Area name<input name="zone" maxlength="60" placeholder="Area '+i+'" value="'+esc(r.name)+'"></label>'+
  number('area','Area · SF',r.area,.01)+number('old','Existing · ft',r.old,-1e5,1e5)+number('next','Proposed · ft',r.next,-1e5,1e5)+
  '<button type="button" data-sw-drop aria-label="Remove grade area '+i+'">×</button><small data-sw-result></small></div>';
const hint=s=>'<p class="qa-note">'+s+'</p>';
function initial(ctx){
  const d=ctx.project.estimatePricing?.siteWork||{};
  return {version:1,usable:100,yield:100,method:'grade',...usesLoose(d)?{}:haulDefaults(),...d,cells:Array.isArray(d.cells)?d.cells.filter(Boolean).slice(0,500):[]};
}
function inputs(ctx,saved){
  const d=initial(ctx);
  const values=d.extra||{};
  const legacy=saved.filter(legacyLine);
  return `<div class="sw-body">
    <input type="text" hidden name="edits" value="">
    <input type="hidden" name="preset" value="${esc(typeof d.preset==='string'?d.preset:'')}">
    <button type="button" data-open-grade>Compare existing &amp; proposed grades →</button>
    ${planChoices(ctx)}
    <div class="sw-head"><h4>Cut &amp; fill</h4>
    <label><select name="method" aria-label="Earthwork input method">
      <option value="grade">By grading area</option><option value="direct" ${d.method==='direct'?'selected':''}>Known volumes</option>
    </select></label></div>
    <div data-sw-grades>
      ${hint('Enter non-overlapping areas with mean elevations on the same datum. Split at the cut/fill boundary.')}
      <div data-sw-cells>${(d.cells.length?d.cells:[{}]).map((r,i)=>gradeRow(r,i+1)).join('')}</div>
      <button type="button" data-sw-add>+ Add area</button>
    </div>
    <div data-sw-direct>
      ${hint('Enter both volumes from the grading report. Use 0 where there is no cut or fill.')}
      <div class="sw-fields">${number('cut','Bank cut · CY',d.cut)}${number('fill','Compacted fill · CY',d.fill)}</div>
    </div>
    <div class="sw-fields">${number('usable','Usable cut · %',d.usable,0,100)}${number('yield','Compacted yield · %',d.yield,.01,200)}</div>
    ${hint('100% assumes no loss. At 90% yield, 100 bank CY of usable cut produces 90 compacted CY. Check project soil data.')}
    <h4>Loose haul assumptions</h4>
    ${legacy.length?'<div class="sw-change"><b>Review the change to loose CY</b><p>'+legacy.map(i=>esc(i.label)+' · '+fmt(i.quantity)+' CY').join('<br>')+'</p>The saved estimate still uses these quantities and rates. The preview below uses loose yards. Saving replaces the legacy lines and clears their rates after confirmation. Enter new prices per loose CY.</div>':''}
    ${hint('LCY means loose cubic yards on the truck. Starting values are examples. Confirm conversion factors and usable truck capacities with the supplier and hauler.')}
    <div class="sw-fields">
      ${number('looseIn','Import · LCY per compacted CY',d.looseIn,.01,10)}
      ${number('loadIn','Inbound · LCY per truck',d.loadIn,.01,500)}
      ${number('looseOut','Export · LCY per bank CY',d.looseOut,.01,10)}
      ${number('loadOut','Outbound · LCY per truck',d.loadOut,.01,500)}
    </div>
    <div class="sw-balance" data-sw-balance aria-live="polite"></div>
    <details class="sw-help"><summary>How the balance works</summary>
    ${hint('Area in SF × elevation change in ft ÷ 27 gives CY. Lower grades create cut. Higher grades need fill. The selected method alone feeds this estimate.')}
    ${hint('Reuse equals usable bank cut × yield, capped at required fill. Import covers the remaining compacted volume. Export assumes all unusable and surplus bank cut leaves the site. A job may need both.')}
    ${hint('Multiply the compacted deficit by the import factor and the bank surplus by the export factor. Divide each loose volume by truck capacity and round up to whole loads. Price the loose volume, including any partial last load.')}
    ${hint('Price excavation per bank CY and placement per compacted CY. Imported material and delivery are separate from placement after delivery. Exclude excavation from haul and disposal. Check stripping, rock, stockpiles and trench work separately.')}
    </details>
    <details class="sw-additional" ${Object.values(values).some(v=>v>0)?'open':''}><summary>Additional site work</summary>
      ${hint('Enter only work outside existing quotes, manual quantities and job allowances. Leave unused lines blank. Use 1 for a lump sum.')}
      ${groups.map(([title,fields])=>'<h4>'+esc(title)+'</h4><div class="sw-fields">'+fields.map(([k,label,unit])=>number(k,label+' · '+unit,values[k],0,unit==='LS'?1:1e8,['EA','LS'].includes(unit)?1:'any')).join('')+'</div>').join('')}
    </details>
    <div class="sw-footer">
      <label>Source sheets or quantity basis<input name="source" type="text" maxlength="180" placeholder="Drawing, report or field measurement" value="${esc(d.source)}" required></label>
      <label class="sw-verify"><input name="reviewed" type="checkbox" ${d.reviewed===true&&!legacy.length?'checked':''}> I checked quantities, haul assumptions and exclusions for overlapping work.</label>
      <div class="sw-lines" data-sw-lines></div>
      <div class="sw-actions">
       <button type="submit" data-sw-save>Save site quantities</button>
       <button type="button" data-sw-price>Price site work →</button>
      </div>
      <div data-sw-status role="status"></div>
    </div>
  </div>`;
}
export function renderSite(ctx,m){
  const failed=m.items.some(i=>i.key==='site:check');
  return '<details class="qa-card sw-panel" data-est-section="site"><summary>Earthwork &amp; site</summary>'+
    (failed?'<p role="alert">Stored quantities need review. Recheck all entries before saving.</p>':'')+
    '<form data-site-edits novalidate>'+inputs(ctx,m.items)+'</form></details>';
}
export function bindSite(root,ctx,m){
  const form=root.querySelector('[data-site-edits]');
  if(!form)return;
  const q=selector=>form.querySelector(selector);
  const field=name=>form.elements.namedItem(name);
  const rows=()=>[...form.querySelectorAll('.sw-grade')];
  const value=input=>input.validity.badInput?NaN:input.value===''?null:input.valueAsNumber;
  form.gradeComparison=ctx.project?.estimatePricing?.siteWork?.gradeComparison;
  const saved=m.items.filter(i=>i.scope==='site');
  const data=()=>{
    const grade=field('method').value==='grade';
    return {version:1,method:grade?'grade':'direct',source:clean(field('source').value),
      preset:field('preset').value,reviewed:field('reviewed').checked,usable:value(field('usable')),yield:value(field('yield')),
      ...Object.fromEntries(haulKeys.map(k=>[k,value(field(k))])),
      cut:grade?null:value(field('cut')),fill:grade?null:value(field('fill')),
      cells:grade?rows().map(row=>({name:clean(row.querySelector('[name=zone]').value),
        ...Object.fromEntries(['area','old','next'].map(k=>[k,value(row.querySelector('[name='+k+']'))]))})) : [],
      extra:Object.fromEntries(extras.map(([k])=>[k,value(field(k))]).filter(([,n])=>n!=null))};
  };
  function preview(){
    const d=data(),grade=d.method==='grade';
    for(const [el,hide] of [[q('[data-sw-grades]'),!grade],[q('[data-sw-direct]'),grade]]){
      el.hidden=hide;
      for(const input of el.querySelectorAll('input'))input.disabled=hide;
    }
    const result=q('[data-sw-balance]'),out=q('[data-sw-lines]');
    q('[data-sw-price]').hidden=!saved.length;
    q('[data-sw-price]').disabled=Boolean(field('edits').value);
    q('[data-sw-status]').textContent='';
    if(q('[data-sw-notice]'))q('[data-sw-notice]').textContent='';
    rows().forEach((row,i)=>{
      const r=d.cells[i],span=row.querySelector('[data-sw-result]');
      span.textContent='';
      if(!r||!(r.area>0)||![r.old,r.next].every(Number.isFinite))return;
      const diff=r.next-r.old;
      span.textContent=diff?(diff<0?'Cut ':'Fill ')+fmt(Math.abs(diff)*r.area/27)+' CY':'No grade change';
    });
    const cell=(name,n,unit)=>'<div><span>'+name+'</span><strong>'+fmt(n)+'</strong><small>'+unit+'</small></div>';
    try{
      const balance=siteBalance(d);
      const {cut,fill,importCY,exportCY,reused}=balance;
      const {inLCY,outLCY,inLoads,outLoads}=haulVolumes(balance,d);
      result.innerHTML=cut||fill?cell('Cut',cut,'Bank CY')+cell('Fill',fill,'Compacted CY')+
        cell('Import',inLCY,'Loose CY · '+loads(inLoads))+cell('Export',outLCY,'Loose CY · '+loads(outLoads))+
        '<small>Reused on site · '+fmt(reused)+' compacted CY. Remaining fill · '+fmt(importCY)+' compacted CY. Outgoing cut · '+fmt(exportCY)+' bank CY.</small>'+
        '<small>'+(exampleHaul(d)?'Example haul assumptions. ':'')+'Price material and delivery per loose CY. Place and compact fill separately after delivery.</small>':'<small>Enter grades or known volumes to see imports and exports.</small>';
    }catch(e){result.innerHTML='<small>'+esc(e.message)+'</small>';}
    try{
      const {lines}=compute(d);
      const removed=saved.filter(s=>!lines.some(l=>l.key===s.key));
      out.innerHTML=(lines.length?'<b>'+lines.length+' job-wide item'+(lines.length===1?'':'s')+' · '+(d.reviewed?'Checked':'Flagged for review')+'</b>'+
        lines.map(l=>'<div><span>'+esc(l.label)+'</span><b>'+fmt(l.quantity)+' '+esc(l.unit)+'</b></div>').join(''):'')+
        (removed.length?'<p class="sw-change">Saving will remove these lines and their rates from the current estimate. '+removed.map(i=>esc(i.label)).join(', ')+'.</p>':'');
    }catch(e){out.textContent=e.message;}
  }
  function update(e){
    if(e.target!==field('reviewed'))field('reviewed').checked=false;
    field('edits').value='changed';
    preview();
  }
  form.addEventListener('input',update);
  form.addEventListener('change',update);
  form.addEventListener('click',e=>{
    const pick=e.target.closest('[data-sw-preset]');
    if(pick){
      const o=optionsFor(ctx).find(row=>row.key===pick.dataset.swPreset);
      if(!o||ctx.isCurrent?.()===false)return;
      const isPhase=o.key.startsWith('phase');
      const keys=isPhase?groups[1][1].map(([k])=>k):Object.keys(o.values);
      if(keys.some(k=>field(k).value!==''||field(k).validity.badInput)){
        const msg=isPhase?'Replace all six erosion fields with this phase? Entries absent from this schedule will be cleared.':'Replace the existing quantity with this plan value?';
        if(!window.confirm(msg))return;
      }
      for(const k of keys)field(k).value=o.values[k]??'';
      const tags=new Set(field('preset').value.split(',').filter(Boolean));
      if(isPhase){tags.delete('phase1');tags.delete('phase2');}
      tags.add(o.key);
      field('preset').value=[...tags].join(',');
      if(!field('source').value.trim())field('source').value='Plan quantities · see item notes';
      q('.sw-additional').open=true;
      field('edits').dispatchEvent(new Event('input',{bubbles:true}));
      q('[data-sw-notice]').textContent=o.title+' loaded for review. Check Additional site work and save when ready.';
      return;
    }
    if(e.target.closest('[data-sw-add],[data-sw-drop]')){
      const add=e.target.closest('[data-sw-add]');
      if(add&&rows().length>=500){q('[data-sw-status]').textContent='Use up to 500 areas.';return;}
      if(!add)e.target.closest('.sw-grade').remove();
      if(add||!rows().length)q('[data-sw-cells]').insertAdjacentHTML('beforeend',gradeRow({},rows().length+1));
      rows().forEach((row,i)=>{
        row.querySelector('[name=zone]').placeholder='Area '+(i+1);
        row.querySelector('[data-sw-drop]').setAttribute('aria-label','Remove grade area '+(i+1));
      });
      field('edits').dispatchEvent(new Event('input',{bubbles:true}));
      if(add)rows().at(-1).querySelector('input').focus();
    }
    if(e.target.closest('[data-sw-price]')){
      if(field('edits').value||ctx.isCurrent?.()===false)return;
      const group=root.querySelector('[data-est-group=site]');
      if(!group)return;
      root.querySelector('.ed-tabs [data-ed-filter=all]').click();
      group.open=true;
      const line=group.querySelector('[data-est-item][data-missing=true]')||group.querySelector('[data-est-item]');
      if(line)line.open=true;
      (line||group).querySelector('summary').focus();
    }
  });
  form.addEventListener('reset',()=>{
    form.gradeComparison=ctx.project?.estimatePricing?.siteWork?.gradeComparison;
    q('.sw-body').outerHTML=inputs(ctx,saved);
    preview();
  });
  form.onsubmit=e=>{
    e.preventDefault();
    if(ctx.isCurrent?.()===false)return;
    const d=data(),status=q('[data-sw-status]');
    try{
      const {lines}=compute(d);
      if(!lines.length&&!saved.length)throw Error('Add a grading area, volume or site quantity first.');
      const removing=saved.filter(s=>!lines.some(l=>l.key===s.key));
      if(!d.source&&lines.length){field('source').focus();throw Error('Enter the source sheets or quantity basis.');}
      const conversion=removing.some(legacyLine)?' Legacy import and export rates cannot carry over. Price any new haul lines per loose CY.':'';
      if(removing.length&&!window.confirm('Remove '+removing.length+' site item(s) and their saved rates from this estimate?'+conversion))return;
      const settings=ctx.project.estimatePricing||{},rates={...settings.rates};
      for(const row of removing)delete rates[row.key];
      d.cells=d.cells.filter(r=>!emptyRow(r));
      const basis=form.gradeComparison;
      if(d.method==='direct'&&basis&&basis.cut===d.cut&&basis.fill===d.fill)d.gradeComparison=basis;
      const next={...settings,rates};
      if(lines.length)next.siteWork=d;else delete next.siteWork;
      ctx.onChange(next);
      const message=root.querySelector('[data-sw-status]');
      if(message)message.textContent=lines.length?'Site quantities saved. Open Price site work to review the rates.':'Site quantities removed.';
    }catch(err){status.textContent=err.message;}
  };
  preview();
}
