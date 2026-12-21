// The lot-approval policy owns matching and eligibility. This dialog only stages
// requests. Nothing is approved until the separate review step is confirmed.
import {detailsFor} from './takeoff-home-details.mjs?v=r71a';

const esc=t=>String(t??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const lots=n=>n+' lot'+(n===1?'':'s');
const options=(items,selected)=>items.map((item,i)=>'<option value="'+i+'"'+(item===selected?' selected':'')+'>'+esc(item.label)+'</option>').join('');
const filters={all:'All',clear:'Clear',exceptions:'Exceptions',approved:'Approved',selected:'Selected'};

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

export function openBatch({data,results,project,showModal,valid,statusFor,review,committed,back}){
 if(!valid())return;
 const homes=data.explicit?catalog(project,data,results):[];
 const title=['Approve multiple lots',project.name].filter(Boolean).join(' · ');
 if(!homes.length){
  const d=showModal('ba-dialog ba-empty',title,'<div class="ba-message"><h3>No placements available</h3><p>Choose offered plans in Community fit and check the lot layouts first.</p><button type="button" data-batch="back">Back</button></div>');
  d.querySelector('[data-batch=back]').onclick=back;
  return;
 }
 let home=homes[0],variant=home.variants[0],filter='all',query='',scroll=0,rows;
 const selected=new Set();
 const multi=new Set(data.rows.map(r=>r.sheetIndex)).size>1;
 function readRow(ri){
  const q=results[ri],r=data.rows[ri];
  const matches=data.offers(ri).flatMap((a,index)=>data.variantKey(a)===variant.key?[{a,index}]:[]);
  const {a,index}=matches.length===1?matches[0]:{};
  const status=statusFor(ri);
  const check=a?data.batchEligibility(ri,index):null;
  const kind=status!=='available'?'exceptions':check?.eligible?'clear':check?.approved?'approved':'exceptions';
  let note='';
  if(kind==='exceptions'){
   note=status==='sold'?'Sold':status==='reserved'?'Reserved':
     check?.reason||(matches.length>1?'Multiple matching layouts':'No matching layout');
  }else if(kind==='clear'){
   const n=data.approvals(ri).indices.length;
   if(n)note='Keeps '+n+' existing approval'+(n===1?'':'s');
  }
  const name=q.name,code=multi?(q.code||'Sheet '+(r.sheetIndex+1)):'';
  return {ri,index,kind,note,name,code,needsDrawing:kind==='clear'&&drawing(project,a)?.ready===false};
 }
 function refresh(){
  rows=results.map((_,ri)=>readRow(ri));
  let changed=false;
  for(const ri of selected)if(rows[ri]?.kind!=='clear'){
   selected.delete(ri);
   changed=true;
  }
  return changed;
 }
 const chosen=()=>rows.filter(r=>selected.has(r.ri));
 const count=kind=>kind==='selected'?selected.size:kind==='all'?rows.length:rows.filter(r=>r.kind===kind).length;
 const label=r=>esc([r.name,r.code].filter(Boolean).join(' · '));
 const heading=()=>'<h3>'+esc(home.label)+'</h3><p>'+esc(variant.label)+'</p>';
 const pills=arr=>'<ul class="ba-lots">'+arr.map(r=>'<li>'+label(r)+'</li>').join('')+'</ul>';
 const changeNotice='Some lots changed during review. Check the list and review your selection again.';
 function choose(message=''){
  if(!valid())return;
  if(refresh()&&!message)message=changeNotice;
  const d=showModal('ba-dialog',title,`
   <section class="ba-setup">
    <div class="ba-controls">
     <label>Home &amp; foundation<select data-batch="home">${options(homes,home)}</select></label>
     <label>Placement<select data-batch="variant">${options(home.variants,variant)}</select></label>
    </div>
    <p>Choose clear lots for this placement. Review tight fits and other exceptions one lot at a time.</p>
    <div role="status" class="ba-alert" ${message?'':'hidden'}>${esc(message)}</div>
   </section>
   <div class="ba-toolbar">
    <div class="ba-filters" role="group" aria-label="Filter lots">${Object.entries(filters).map(([k,v])=>`<button type="button" data-ba-filter="${k}" aria-pressed="${filter===k}">${v} <span>${count(k)}</span></button>`).join('')}</div>
    <input type="search" value="${esc(query)}" placeholder="Find a lot" aria-label="Find a lot" data-batch="search">
   </div>
   <div class="ba-actions">
    <button type="button" data-batch="all"></button>
    <button type="button" data-batch="none">Clear selection</button>
    <span data-batch="shown"></span>
   </div>
   <div class="ba-rows" data-batch="list" role="region" aria-label="Lots" tabindex="0"></div>
   <div class="ba-foot">
    <div role="status"><b data-batch="count"></b><small data-batch="hint"></small></div>
    <button type="button" data-batch="back">Cancel</button>
    <button type="button" class="lq-primary" data-batch="next">Review selection</button>
   </div>`);
  const get=k=>d.querySelector('[data-batch="'+k+'"]');
  const list=get('list');
  let clear=[];
  function counts(){
   const n=selected.size;
   get('count').textContent=lots(n)+' selected';
   get('hint').textContent=n?'Only confirmed approvals go to sales.':'No changes yet';
   get('none').disabled=get('next').disabled=!n;
   get('all').disabled=clear.every(r=>selected.has(r.ri));
   d.querySelector('[data-ba-filter=selected] span').textContent=n;
  }
  function show(offset=0){
   const term=query.trim().toLowerCase();
   const shown=rows.filter(r=>(filter==='all'||filter===r.kind||filter==='selected'&&selected.has(r.ri))&&
     (!term||(/^\d+$/.test(term)?r.name.replace(/^lot\s*#?\s*/i,'')===term:[r.name,results[r.ri].code].join(' ').toLowerCase().includes(term))));
   clear=shown.filter(r=>r.kind==='clear');
   get('all').textContent=(term?'Select clear matches':'Select all clear')+' · '+clear.length;
   get('shown').textContent=shown.length+' shown';
   list.innerHTML=shown.map(r=>{
    const can=r.kind==='clear',checked=selected.has(r.ri);
    return `<div class="ba-row ba-${r.kind}${checked?' ba-picked':''}">
     <label><input type="checkbox" data-ba-check="${r.ri}" ${checked?'checked':''} ${can?'':'disabled'}><span><b>${esc(r.name)}</b>${r.code?'<small>'+esc(r.code)+'</small>':''}</span></label>
     <div class="ba-info"><strong>${can?'Clear':r.kind==='approved'?'Approved':'Exception'}</strong>${r.note?'<span>'+esc(r.note)+'</span>':''}${r.needsDrawing?'<span>Check drawing before PDF</span>':''}</div>
     <button type="button" data-ba-review="${r.ri}" aria-label="Review ${label(r)}">Review <span aria-hidden="true">›</span></button>
    </div>`;
   }).join('')||'<p class="ba-message">'+(term?'No lots match your search.':filter==='selected'?'No lots selected yet.':filter==='clear'?'No new clear lots. Open Exceptions to check individual placements.':filter==='exceptions'?'No exceptions for this placement.':'No approvals yet for this placement.')+'</p>';
   list.scrollTop=offset;
   counts();
  }
  function change(nextHome,nextVariant){
   if(nextHome===home&&nextVariant===variant)return;
   home=nextHome;variant=nextVariant;
   const message=selected.size?'Selection cleared for the new placement.':'';
   selected.clear();
   filter='all';query='';scroll=0;
   choose(message);
  }
  get('home').onchange=e=>{const h=homes[+e.target.value];change(h,h.variants[0]);};
  get('variant').onchange=e=>change(home,home.variants[+e.target.value]);
  get('search').oninput=e=>{query=e.target.value;show();};
  d.querySelector('.ba-filters').onclick=e=>{
   const el=e.target.closest('[data-ba-filter]');
   if(!el)return;
   filter=el.dataset.baFilter;
   for(const b of d.querySelectorAll('[data-ba-filter]'))b.setAttribute('aria-pressed',b===el);
   show();
  };
  get('all').onclick=()=>{for(const r of clear)selected.add(r.ri);show(list.scrollTop);};
  get('none').onclick=()=>{selected.clear();show(list.scrollTop);};
  list.onchange=e=>{
   const ri=+e.target.dataset.baCheck;
   if(rows[ri]?.kind!=='clear')return;
   if(e.target.checked)selected.add(ri);else selected.delete(ri);
   if(filter==='selected')show(list.scrollTop);
   else{e.target.closest('.ba-row').classList.toggle('ba-picked',e.target.checked);counts();}
  };
  list.onclick=e=>{
   const el=e.target.closest('[data-ba-review]');
   if(!el||!valid())return;
   const {ri,index}=rows[+el.dataset.baReview];
   scroll=list.scrollTop;
   review(ri,index,()=>choose());
  };
  get('back').onclick=back;
  get('next').onclick=()=>{
   if(!valid())return;
   scroll=list.scrollTop;
   if(refresh()||!selected.size)return choose(changeNotice);
   confirmLots();
  };
  show(scroll);
 }
 function confirmLots(){
  const picks=chosen(),pending=picks.filter(r=>r.needsDrawing);
  const d=showModal('ba-dialog ba-confirm','Review approvals · '+project.name,`
   <section class="ba-message">
    ${heading()}
    <p>Sales will see this placement on ${lots(picks.length)}. Existing approvals, sales notes and estimate choices stay in place.</p>
    ${pending.length?'<p class="ba-alert">Check the drawing before preparing customer PDFs for '+lots(pending.length)+'.</p>':''}
    <h3>Approve on ${lots(picks.length)}</h3>
    ${pills(picks)}
    <p>${count('exceptions')} exception${count('exceptions')===1?'':'s'} excluded · ${count('approved')} already approved</p>
   </section>
   <div class="ba-foot">
    <button type="button" data-batch="back">Back</button>
    <button type="button" class="ba-apply" data-batch="apply">Approve for sales · ${picks.length}</button>
   </div>`);
  d.querySelector('[data-batch=back]').onclick=()=>choose();
  const apply=d.querySelector('[data-batch=apply]');
  apply.onclick=()=>{
   if(!valid()||apply.disabled)return;
   apply.disabled=true;
   // A matched index alone is not an identity if the offered placements changed.
   if(refresh()||picks.some(r=>rows[r.ri].index!==r.index)||
      !data.approveMany(picks.map(({ri,index})=>({ri,index}))))return choose('No batch approvals were saved. '+changeNotice);
   selected.clear();
   committed();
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
    filter=el.dataset.batch==='more'?'all':'exceptions';query='';scroll=0;choose();
   };
  };
 }
 choose();
}
