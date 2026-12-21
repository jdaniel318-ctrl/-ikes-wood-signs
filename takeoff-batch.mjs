// The lot-approval policy owns matching and eligibility. This dialog only stages
// requests. Nothing is approved until the separate review step is confirmed.
import {detailsFor} from './takeoff-home-details.mjs?v=r71a';
import {mountRunMap,findRun} from './takeoff-run-map.mjs?v=r73';

const esc=t=>String(t??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const lots=n=>n+' lot'+(n===1?'':'s');
const options=(items,selected)=>items.map((item,i)=>'<option value="'+i+'"'+(item===selected?' selected':'')+'>'+esc(item.label)+'</option>').join('');
const filters={all:'All',clear:'Clear',tight:'Tight fits',exceptions:'Exceptions',approved:'Approved',selected:'Selected'};

function drawing(project,a){
 if(!a?.q?.parts?.some(p=>p.kind==='extra'))return;
 if(!a.q.parts.some(p=>p.kind==='body'))return;
 return detailsFor(project,a);
}

// Group by foundation identity, never just by a marketing name. Include a
// variant even if it needs an individual check on every lot.
function catalog(project,data,results){
 const homes=new Map();
 results.forEach((_,ri)=>{
  for(const a of data.offers(ri)){
   const key=data.variantKey(a);
   if(!key)continue;
   const id=JSON.stringify([a.key,a.foundation]);
   if(!homes.has(id)){
    const label=[a.plan,a.foundation!=='Unspecified'&&!a.plan.includes(a.foundation)&&a.foundation].filter(Boolean).join(' · ');
    homes.set(id,{label,variants:[]});
   }
   const {variants}=homes.get(id);
   if(variants.some(v=>v.key===key))continue;
   const details=drawing(project,a);
   const covered=details?.sections.some(s=>s.finish==='covered');
   const porch=a.porch?'Covered porch':covered?'Fixed covered porch':details?.ready===false?'No optional porch':'No porch';
   variants.push({key,label:[a.reverse?'Reverse':'Per plan',a.garage,porch].join(' · ')});
  }
 });
 const list=[...homes.values()];
 const seen=new Map();
 for(const h of list){
  const i=(seen.get(h.label)||0)+1;
  seen.set(h.label,i);
  if(i>1)h.label+=' ('+i+')';
 }
 return list;
}

const selectable=r=>r?.kind==='clear'||r?.kind==='tight';
const feet=value=>value>0&&value<.005?'<0.01 ft':Number(value.toFixed(2))+' ft';
const minExtra=rows=>Math.min(...rows.map(r=>r.tight.minimum));
const nameOf=r=>[r.name,r.code].filter(Boolean).join(' · ');
const label=r=>esc(nameOf(r));
const bySize=(a,b)=>b.rows.length-a.rows.length;

export function openBatch({data,results,project,showModal,valid,statusFor,review,committed,back}){
 if(!valid())return;
 const homes=data.explicit?catalog(project,data,results):[];
 const title=['Approve multiple lots',project.name].filter(Boolean).join(' · ');
 if(!homes.length){
  const d=showModal('ba-dialog ba-empty',title,'<div class="ba-message"><h3>No placements available</h3><p>Choose offered plans in Community fit and check the lot layouts first.</p><button type="button" data-batch="back">Back</button></div>');
  d.querySelector('[data-batch=back]').onclick=back;
  return;
 }
 let home=homes[0],variant=home.variants[0],filter='all',query='',scroll=0,rows=[],groups=[];
 let mode='run',anchor=null,sheet,scope=null,undo=null,groupKey=null;
 const selected=new Map(),multi=new Set(data.rows.map(r=>r.sheetIndex)).size>1;
 const parcels=data.rows.map((r,ri)=>({ri,name:r.lot.name,code:r.code,sheetIndex:r.sheetIndex,
  points:r.lot.points,roles:r.lot.roles,curbs:r.civil?.curbs}));
 function readRow(ri){
  const q=results[ri],r=data.rows[ri];
  const matches=data.offers(ri).flatMap((a,index)=>data.variantKey(a)===variant.key?[{a,index}]:[]);
  const {a,index}=matches.length===1?matches[0]:{};
  const status=statusFor(ri),check=a?data.batchEligibility(ri,index):null;
  const kind=status!=='available'?'exceptions':check?.eligible?(check.tight?'tight':'clear'):check?.approved?'approved':'exceptions';
  let note='';
  if(kind==='exceptions'){
   note=status==='sold'?'Sold':status==='reserved'?'Reserved':
     check?.reason||(matches.length>1?'Multiple matching layouts':'No matching layout');
  }else if(kind!=='approved'){
   const n=data.approvals(ri).indices.length;
   if(n)note='Keeps '+n+' existing approval'+(n===1?'':'s');
  }
  const name=q.name,code=multi?(q.code||'Sheet '+(r.sheetIndex+1)):'';
  const needsDrawing=!!(check?.eligible&&drawing(project,a)?.ready===false);
  return {ri,index,kind,note,name,code,needsDrawing,tight:kind==='tight'?check.tight:null};
 }
 // Never let a review of another lot, a filter or a change in eligibility
 // silently replace a staged approval with a new lot or different placement.
 function refresh(){
  rows=results.map((_,ri)=>readRow(ri));
  const sets=new Map();
  for(const r of rows)if(r.tight){
   const key=r.tight.group;
   if(!sets.has(key))sets.set(key,{key,rows:[]});
   sets.get(key).rows.push(r);
  }
  groups=[...sets.values()].sort(bySize);
  groups.forEach((g,i)=>{
   g.number=i+1;g.min=minExtra(g.rows);
   for(const r of g.rows)r.number=g.number;
  });
  if(!sets.has(groupKey))groupKey=null;
  let changed=false;
  for(const [ri,old] of selected){
   const r=rows[ri];
   if(!selectable(r)||r.index!==old.index||r.kind!==old.kind||r.tight?.token!==old.tight?.token||
      r.needsDrawing!==old.needsDrawing||r.note!==old.note||nameOf(r)!==nameOf(old)){
    selected.delete(ri);changed=true;
   }
  }
  return changed;
 }
 const chosen=()=>rows.filter(r=>selected.has(r.ri));
 const locked=()=>chosen().find(r=>r.tight)?.tight.group;
 const count=k=>k==='selected'?selected.size:k==='all'?rows.length:rows.filter(r=>r.kind===k).length;
 const heading=()=>'<h3>'+esc(home.label)+'</h3><p>'+esc(variant.label)+'</p>';
 const pills=arr=>'<ul class="ba-lots">'+arr.map(r=>'<li>'+label(r)+'</li>').join('')+'</ul>';
 const changeNotice='Some lots changed. Check the updated selection before approving.';
 function reset(){
  selected.clear();anchor=null;scope=undo=groupKey=null;filter='all';query='';scroll=0;mode='run';
 }
 function choose(message=''){
  if(!valid())return;
  if(refresh()&&!message)message=changeNotice;
  const d=showModal('ba-dialog ba-picker',title,`
   <section class="ba-setup">
    <div class="ba-controls">
     <label>Home &amp; foundation<select data-batch="home">${options(homes,home)}</select></label>
     <label>Placement<select data-batch="variant">${options(home.variants,variant)}</select></label>
    </div>
    <div role="status" class="ba-alert" ${message?'':'hidden'}>${esc(message)}</div>
   </section>
   <div class="ba-toolbar">
    <div class="ba-filters" role="group" aria-label="Filter lots">${Object.entries(filters).map(([k,v])=>`<button type="button" data-ba-filter="${k}">${v} <span>${count(k)}</span></button>`).join('')}</div>
    <input type="search" value="${esc(query)}" placeholder="Find a lot" aria-label="Find a lot" data-batch="search">
   </div>
   <div class="ba-work">
    <section class="ba-mapcard">
     <div class="ba-tools">
      <div role="group" class="ba-switch" aria-label="Map selection">
       <button type="button" data-batch="run"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 5h20v14H2zM9 5v14m6-14v14"/></svg>Select run</button>
       <button type="button" data-batch="single">One lot</button>
      </div>
      <p data-batch="guide" role="status"></p>
      <button type="button" data-batch="stop" hidden>Reset start</button>
     </div>
     <div class="ba-map" data-batch="map"></div>
    </section>
    <section class="ba-side">
     <div class="ba-actions">
      <button type="button" data-batch="all"></button>
      <button type="button" data-batch="groups">Tight groups</button>
      <span data-batch="shown"></span>
     </div>
     <div class="ba-group" hidden data-batch="groupBox">
      <div><select aria-label="Matching tight fits" data-batch="group"></select><button type="button" data-batch="match">Select group</button></div>
      <p data-batch="description"></p>
     </div>
     <div class="ba-rows" data-batch="list" role="region" aria-label="Lots" tabindex="0"></div>
    </section>
   </div>
   <div class="ba-foot">
    <div role="status"><b data-batch="count"></b><small data-batch="hint"></small></div>
    <button type="button" data-batch="undo" hidden>Undo run</button>
    <button type="button" data-batch="none">Clear selection</button>
    <button type="button" data-batch="back">Cancel</button>
    <button type="button" class="lq-primary" data-batch="next">Review selection</button>
   </div>`);
  const get=k=>d.querySelector('[data-batch="'+k+'"]');
  const list=get('list');
  let map,shown=[],visible=new Set(),shownClear=[],matched=[],guide='';
  function modeText(){
   get('run').setAttribute('aria-pressed',mode==='run');
   get('single').setAttribute('aria-pressed',mode==='single');
   get('stop').hidden=anchor===null;
   get('guide').textContent=guide||(mode==='single'?'Tap a lot to add, remove or review it.':
    anchor===null?'Tap the first and last lots along the same street.':rows[anchor].name+' starts the run. Tap the last lot.');
  }
  function renderMap(){
   const lots=parcels.map(p=>({...p,kind:rows[p.ri].kind,checked:selected.has(p.ri),anchor:p.ri===anchor,muted:!visible.has(p.ri)}));
   if(!map){
    map=mountRunMap(get('map'),{lots,sheet,onPick:pick,onSheet:next=>{
     sheet=next;anchor=null;guide='';scope=null;undo=null;show();
    }});
    d.cleanup=()=>map.destroy();
   }else map.update({lots});
   modeText();
  }
  function show(offset=0){
   const term=query.trim().toLowerCase(),lock=locked();
   const match=r=>!term||(/^\d+$/.test(term)?r.name.replace(/^lot\s*#?\s*/i,'')===term:[r.name,results[r.ri].code].join(' ').toLowerCase().includes(term));
   const group=groups.find(g=>g.key===groupKey);
   const inFilter=r=>filter==='all'||filter===r.kind&&(!group||r.tight?.group===group.key)||filter==='selected'&&selected.has(r.ri);
   shown=(scope?scope.map(ri=>rows[ri]):rows.filter(inFilter)).filter(match);
   visible=new Set(shown.map(r=>r.ri));
   shownClear=shown.filter(r=>r.kind==='clear');
   const justTight=filter==='tight'&&groups.length>0&&!scope;
   for(const el of d.querySelectorAll('[data-ba-filter]')){
    const k=el.dataset.baFilter;
    el.setAttribute('aria-pressed',!scope&&filter===k);
    el.querySelector('span').textContent=count(k);
   }
   get('groupBox').hidden=!justTight;
   get('group').innerHTML='<option value="">All tight fits · '+groups.length+' group'+(groups.length===1?'':'s')+'</option>'+
    groups.map((g,i)=>'<option value="'+i+'"'+(g===group?' selected':'')+'>Group '+g.number+' · '+lots(g.rows.length)+' · '+esc(feet(g.min))+' min extra</option>').join('');
   matched=group?shown.filter(r=>r.tight?.group===group.key):[];
   get('match').textContent=term?'Select matches':'Select group';
   get('match').disabled=!group||!!lock&&lock!==group.key||matched.every(r=>selected.has(r.ri));
   get('description').textContent=group?(lock&&lock!==group.key?'Finish the selected group first. ':'' )+group.rows[0].tight.lines.join(' '):
    'Choose a group with matching clearances and warnings, or select a run on the map.';
   const n=selected.size,tight=chosen().filter(r=>r.tight);
   get('count').textContent=lots(n)+' selected';
   get('hint').textContent=tight.length?tight.length+' tight · Group '+tight[0].number+' · '+feet(minExtra(tight))+' minimum extra':
     n?'Clear placements only. Review before approving.':'Only confirmed approvals go to sales.';
   get('none').disabled=!n&&anchor===null;
   get('next').disabled=!n||anchor!==null;
   get('undo').hidden=!undo;
   get('all').hidden=justTight||!!scope||!['all','clear'].includes(filter);
   get('all').textContent=(term?'Select clear matches':'Select all clear')+' · '+shownClear.length;
   get('all').disabled=shownClear.every(r=>selected.has(r.ri));
   get('groups').hidden=!scope&&(justTight||!groups.length||filter!=='all');
   get('groups').textContent=scope?'Show all lots':'Tight groups · '+groups.length+' ›';
   get('shown').textContent=scope?scope.filter(ri=>selected.has(ri)).length+' of '+scope.length+' in run selected':shown.length+' shown';
   d.querySelector('.ba-actions').hidden=justTight;
   list.innerHTML=shown.map(r=>{
    const checked=selected.has(r.ri),different=r.tight&&lock&&lock!==r.tight.group;
    const can=selectable(r)&&!different;
    const status=r.tight?'Tight fit · Group '+r.number:r.kind==='clear'?'Clear':r.kind==='approved'?'Approved':'Exception';
    const notes=[r.tight&&feet(r.tight.minimum)+' extra',different&&'Different group',r.note,r.needsDrawing&&'Check drawing before PDF'].filter(Boolean);
    return `<div class="ba-row ba-${r.kind}${checked?' ba-picked':''}">
     <label><input type="checkbox" data-ba-check="${r.ri}" ${checked?'checked':''} ${can?'':'disabled'}><span><b>${esc(r.name)}</b>${r.code?'<small>'+esc(r.code)+'</small>':''}</span></label>
     <div class="ba-info"><strong>${status}</strong>${notes.map(x=>'<span>'+esc(x)+'</span>').join('')}</div>
     <button type="button" data-ba-review="${r.ri}" aria-label="Review ${label(r)}">Review <span aria-hidden="true">›</span></button>
    </div>`;
   }).join('')||'<p class="ba-message">'+(term?'No lots match your search.':filter==='selected'?'No lots selected yet.':filter==='clear'?'No new clear lots. Check Tight fits or Exceptions.':filter==='exceptions'?'No exceptions for this placement.':filter==='tight'?'No tight fits for this placement.':'No approvals yet for this placement.')+'</p>';
   list.scrollTop=offset;
   renderMap();
  }
  function visit(ri){
   if(!valid()||!rows[ri])return;
   scroll=list.scrollTop;anchor=null;undo=null;
   review(ri,rows[ri].index,()=>choose());
  }
  function setMode(next){
   mode=next;anchor=null;guide='';
   if(next==='run'&&(scope||['approved','selected','exceptions'].includes(filter))){scope=null;filter='all';groupKey=null;}
   if(next==='run'&&query){query=get('search').value='';map.fit();}
   show(list.scrollTop);
  }
  function toggle(ri,checked){
   const r=rows[ri],lock=locked();
   if(!selectable(r))return visit(ri);
   if(checked&&r.tight&&lock&&lock!==r.tight.group){
    guide='Different tight fit. Finish this group first or clear your selection.';modeText();return;
   }
   anchor=null;guide='';undo=null;
   if(checked)selected.set(ri,r);else selected.delete(ri);
   show(list.scrollTop);
   list.querySelector('[data-ba-check="'+ri+'"]')?.focus({preventScroll:true});
  }
  function pick(ri){
   if(!valid()||!rows[ri])return;
   if(mode==='single'){
    if(!visible.has(ri)&&!selected.has(ri)){
     guide='This lot is outside the list. Tap All to include it.';modeText();return;
    }
    return toggle(ri,!selected.has(ri));
   }
   if(anchor===null){anchor=ri;guide='';show(list.scrollTop);return;}
   const path=findRun(parcels,anchor,ri);
   if(!path.length){
    guide='No connected run from '+rows[anchor].name+'. Try a closer lot or One lot.';modeText();return;
   }
   // Retain every parcel in the path for inspection, including ineligible ones.
   // Never sweep a second group, an existing approval or a hidden lot into a run.
   const candidates=path.map(i=>rows[i]).filter(r=>visible.has(r.ri)&&selectable(r));
   const key=locked()||candidates.find(r=>r.tight)?.tight.group;
   undo=[...selected.keys()];
   for(const r of candidates)if(!r.tight||r.tight.group===key)selected.set(r.ri,r);
   const skipped=path.filter(i=>!selected.has(i)).length;
   guide=[rows[anchor].name+(ri===anchor?'':' → '+rows[ri].name),(selected.size-undo.length)+' added',skipped+' skipped'].join(' · ');
   anchor=null;mode='single';scope=path;filter='all';query=get('search').value='';groupKey=null;
   show();
  }
  function change(nextHome,nextVariant){
   if(nextHome===home&&nextVariant===variant)return;
   home=nextHome;variant=nextVariant;
   const message=selected.size?'Selection cleared for the new placement.':'';
   reset();choose(message);
  }
  function setFilter(k){
   if(query)map.fit();
   filter=k;scope=anchor=null;guide='';query=get('search').value='';
   groupKey=k==='tight'?locked()||(groups.length===1?groups[0].key:null):null;
   if(['exceptions','approved','selected'].includes(k))mode='single';
   show();
  }
  get('home').onchange=e=>{const h=homes[+e.target.value];change(h,h.variants[0]);};
  get('variant').onchange=e=>change(home,home.variants[+e.target.value]);
  get('run').onclick=get('stop').onclick=()=>setMode('run');
  get('single').onclick=()=>setMode('single');
  get('search').oninput=e=>{
   query=e.target.value;anchor=null;scope=null;guide='';mode='single';show();
   if(query&&shown.length===1)map.focus(shown[0].ri);else map.fit();
  };
  d.querySelector('.ba-filters').onclick=e=>{
   const el=e.target.closest('[data-ba-filter]');
   if(el)setFilter(el.dataset.baFilter);
  };
  get('groups').onclick=()=>setFilter(scope?'all':'tight');
  get('group').onchange=e=>{
   groupKey=groups[e.target.value]?.key??null;anchor=null;guide='';show();
  };
  function addAll(items){
   const key=locked()||items.find(r=>r.tight)?.tight.group;
   if(!valid()||!items.length||items.some(r=>!selectable(r)||r.tight&&r.tight.group!==key))return;
   anchor=undo=null;guide='';
   for(const r of items)selected.set(r.ri,r);
   show(list.scrollTop);
  }
  get('all').onclick=()=>addAll(shownClear);
  get('match').onclick=()=>addAll(matched);
  get('none').onclick=()=>{reset();get('search').value='';show();};
  get('undo').onclick=()=>{
   if(!undo)return;
   const prior=undo;reset();get('search').value='';
   for(const ri of prior)if(selectable(rows[ri]))selected.set(ri,rows[ri]);
   show();
  };
  list.onchange=e=>{
   if(e.target.matches('[data-ba-check]'))toggle(+e.target.dataset.baCheck,e.target.checked);
  };
  list.onclick=e=>{
   const el=e.target.closest('[data-ba-review]');
   if(el)visit(+el.dataset.baReview);
  };
  get('back').onclick=back;
  get('next').onclick=()=>{
   if(!valid()||anchor!==null)return;
   scroll=list.scrollTop;undo=null;
   if(refresh()||!selected.size)return choose(changeNotice);
   confirmLots();
  };
  show(scroll);
 }
 function confirmLots(){
  const picks=chosen(),pending=picks.filter(r=>r.needsDrawing),tight=picks.filter(r=>r.tight),clear=picks.filter(r=>!r.tight);
  const info=tight[0]?.tight;
  if(tight.some(r=>r.tight.group!==info.group))return choose(changeNotice);
  const omitted=scope?scope.filter(ri=>!selected.has(ri)).map(ri=>rows[ri]):[];
  const d=showModal('ba-dialog ba-confirm','Review approvals · '+project.name,`
   <section class="ba-message">
    ${heading()}
    <p>Sales will see this placement on ${lots(picks.length)}. Existing approvals, sales notes and estimates stay in place.</p>
    ${info?`<div class="ba-tight-review">
     <h3>${lots(tight.length)} · Tight fit within setbacks</h3>
     <p><b>${esc(feet(minExtra(tight)))} minimum extra clearance</b> across these lots</p>
     ${info.lines.map(s=>'<p>'+esc(s)+'</p>').join('')}
     ${info.notes.map(s=>'<p class="ba-caution">'+esc(s)+'</p>').join('')}
     ${pills(tight)}
    </div>`:''}
    ${clear.length?'<h3>Clear placements · '+lots(clear.length)+'</h3>'+pills(clear):''}
    ${pending.length?'<p class="ba-alert">Check the drawing before preparing customer PDFs for '+lots(pending.length)+'.</p>':''}
    ${omitted.length?'<details class="ba-omitted"><summary>'+lots(omitted.length)+' skipped in this run</summary>'+pills(omitted)+'</details>':''}
    <p>${count('exceptions')} exception${count('exceptions')===1?'':'s'} excluded · ${count('approved')} already approved</p>
    ${info?`<label class="ba-confirm-tight"><input type="checkbox" data-batch="ack"><span>I reviewed the shared clearances and warnings for ${lots(tight.length)} and accept the tight fit. The setback rules stay unchanged.</span></label>`:''}
   </section>
   <div class="ba-foot">
    <button type="button" data-batch="back">Back</button>
    <button type="button" class="ba-apply" data-batch="apply" ${info?'disabled':''}>Approve for sales · ${picks.length}</button>
   </div>`);
  d.querySelector('[data-batch=back]').onclick=()=>choose();
  const apply=d.querySelector('[data-batch=apply]'),ack=d.querySelector('[data-batch=ack]');
  if(ack)ack.onchange=()=>{apply.disabled=!ack.checked;};
  apply.onclick=()=>{
   if(!valid()||apply.disabled||info&&!ack?.checked)return;
   apply.disabled=true;
   // Use the exact receipts presented on this screen and recheck before any write.
   if(refresh()||picks.some(r=>!selected.has(r.ri))||
      !data.approveMany(picks.map(({ri,index,tight})=>({ri,index,tightToken:tight?.token}))))
    return choose('No batch approvals were saved. '+changeNotice);
   reset();committed();
   if(!valid())return;
   refresh();
   const n=count('exceptions');
   const done=showModal('ba-dialog ba-confirm','Approved for sales · '+project.name,`
    <section class="ba-message">
     ${heading()}
     <h3 role="status">${lots(picks.length)} approved for sales</h3>
     ${pills(picks)}
     ${n?'<p>Review the remaining '+n+' exception'+(n===1?'':'s')+' individually as needed.</p>':''}
    </section>
    <div class="ba-foot">
     <button type="button" data-batch="more">More lots</button>
     ${n?'<button type="button" data-batch="exceptions">Review exceptions · '+n+'</button>':''}
     <button type="button" class="lq-primary" data-batch="done">Done</button>
    </div>`);
   done.querySelector('[data-batch=done]').onclick=back;
   for(const el of done.querySelectorAll('[data-batch=more],[data-batch=exceptions]'))el.onclick=()=>{
    filter=el.dataset.batch==='more'?'all':'exceptions';mode=filter==='all'?'run':'single';choose();
   };
  };
 }
 choose();
}
