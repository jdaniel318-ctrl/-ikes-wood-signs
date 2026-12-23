import {installerScope} from './takeoff-irrigation-installer.mjs?v=r80a';

export function mountIndex({el,community,results,plans,index,openLot,esc,state,preferred=5}){
 const s=installerScope({community,results,plans});
 const byIndex=new Map(s.lots.map(r=>[r.i,r]));
 const all=results.map((q,i)=>byIndex.get(i)||{i,name:q.name,code:q.code,excluded:true,home:'No layout'});
 const filters=[['all','All lots',()=>true],['low','Below '+s.reachTarget+'%',r=>r.reach<r.reachTarget],['review','Review layout',r=>r.review],
  ['spacing','Head spacing',r=>r.wallRisk||r.pairRisk],['extra','Over '+preferred+' zones',r=>r.zones>preferred],['excluded','Excluded',r=>r.excluded]];
 el.innerHTML='<div class="ic-top"><div><h2>Lot index</h2><p>'+esc(s.community)+' · '+esc(s.scopeLabel)+' · '+s.lots.length+' of '+s.total+' layouts · '+s.zones+' zones · '+(s.zones/Math.max(1,s.lots.length)).toFixed(2)+' avg · '+s.heads.toLocaleString('en-US')+' heads</p></div>'+
  '<input type="search" placeholder="Lot, sheet or house" aria-label="Find lot plans"></div>'+
  '<div class="ix-filters">'+filters.map(([id,label,test])=>'<button type="button" data-ix="'+id+'">'+label+' <b>'+all.filter(test).length+'</b></button>').join('')+'</div>'+
  '<div class="ix-grid" aria-label="Lot plans"></div><p class="ix-hint">Tap a lot for the layout. Reach is sampled on selected sod only. Check nozzle spacing, usable flow and pressure in the field.</p>';
 const grid=el.querySelector('.ix-grid'),search=el.querySelector('input'),buttons=[...el.querySelectorAll('[data-ix]')];
 search.value=state.text||'';
 function render(){
  const id=state.filter||'all',test=filters.find(f=>f[0]===id)[2],query=search.value.trim().toLowerCase();
  for(const b of buttons)b.setAttribute('aria-pressed',b.dataset.ix===id?'true':'false');
  const rows=all.filter(r=>test(r)&&[r.name,r.home,r.code,r.placement].join(' ').toLowerCase().includes(query));
  grid.innerHTML=rows.map(r=>{
   const low=r.reach<r.reachTarget,check=r.wallRisk||r.pairRisk;
   const label=[low?'Below '+r.reachTarget+'%':'',check?'Check spacing':'',r.review?'Review layout':'',r.excluded?'Excluded':''].filter(Boolean).join(' · ');
   return '<button type="button" data-lot="'+r.i+'" class="'+(low?'ix-under':r.excluded?'ix-out':check||r.review?'ix-check':'')+'"'+(r.i===index?' aria-current="true"':'')+'>'+
    '<span><b>'+esc(r.name)+'</b><strong>'+(r.excluded?'—':r.reach+'%')+'</strong></span>'+
    '<small>'+esc(r.home)+'</small><small>'+esc(r.code)+(r.excluded?'':' · '+r.heads+' heads · '+r.zones+' zones')+'</small>'+
    (label?'<em>'+label+'</em>':'')+'</button>';
  }).join('')||'<p>No matching lots.</p>';
  grid.scrollTop=0;
 }
 for(const b of buttons)b.onclick=()=>{state.filter=b.dataset.ix;render();};
 search.oninput=()=>{state.text=search.value;render();};
 grid.onclick=e=>{const b=e.target.closest('[data-lot]');if(b){state.scroll=grid.scrollTop;openLot(+b.dataset.lot);}};
 render();grid.scrollTop=state.scroll||0;
}
