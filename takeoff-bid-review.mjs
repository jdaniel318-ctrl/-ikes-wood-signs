// Read only. Reuse each allocation's integer cents from estimateModel, even
// when the whole line has a price but only one of its runs is provisional.
const esc = value => String(value ?? '').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const money = cents => (cents/100).toLocaleString('en-US',{style:'currency',currency:'USD'});
const quantity = n => n == null ? 'Quantity pending' : n.toLocaleString('en-US',{maximumFractionDigits:2});
const csv = value => {
  const str=String(value??'');
  return '"'+(/^[\s\u200b]*[＝＋－＠=+@\-\t\r\n]/.test(str)?"'":'')+str.replaceAll('"','""')+'"';
};

export function reviewRows(ctx,model,groups) {
  const rows=[];
  for(const item of model.items)for(const p of item.parts) {
    if(!p.flag)continue;
    const book=ctx.books?.[item.scope];
    const pipe=p.run!=null && book?.pipes?.find(x=>String(x.id)===String(p.run));
    const pages=new Set();
    for(const check of book?.checks||[]) {
      if(check.title && String(p.flag).includes(check.title) &&
        (!check.id || String(check.id)===String(p.run)) &&
        (!check.street || check.street===p.street)){
        for(const n of check.sheets||[])if(Number.isInteger(n))pages.add(n);
      }
    }
    if(item.scope==='water'&&book?.report)pages.add(6);
    if(pipe){
      if(item.scope==='storm')pages.add(8);
      if(item.scope==='sanitary')pages.add(7);
      if(pipe.profile?.p)pages.add(pipe.profile.p);
    }
    const sheets=Array.from(pages).map(n=>'C-'+n).join(' · ');
    const scope=groups[item.scope]||item.scope;
    const action=pipe?(pipe.profile||item.key==='storm8'?'Compare Run '+p.run+' drawings':'View Run '+p.run+' schedule'):
      book && ['walk','curb','pave','sanitary','storm','water'].includes(item.scope)?'View takeoff':'';
    rows.push({item,p,scope,sheets,action,pipe:!!pipe,compare:!!pipe?.profile,
      terms:[scope,item.label,p.street,p.flag,p.run!=null?'Run '+p.run:'',sheets].join(' ').toLowerCase()});
  }
  return rows.sort((a,b)=>Number(b.compare)-Number(a.compare)|| (b.p.cents||0)-(a.p.cents||0));
}

export function questionCSV(rows){
  const header=['Scope','Plan sheets','Run','Item','Street','Quantity','Unit','Plan issue','Response'];
  // A custom item's label, basis or location may contain private notes.
  return [header,...rows.filter(({item})=>!item.manual).map(({scope,sheets,item,p})=>[scope,sheets,p.run,item.label,p.street,p.quantity,item.unit,p.flag,''])]
    .map(row=>row.map(csv).join(',')).join('\r\n');
}
export function renderBidReview(ctx,model){
  const pending=ctx.checkingPlan;
  const hasFlags=model.items.some(item=>item.parts.some(p=>p.flag));
  return `<details class="qa-card br-panel" data-est-section="review"><summary>Review plan flags</summary>
    ${pending||!hasFlags?'<p class="qa-note">'+(pending?'Checking the plan sheets…':'No flags on the current estimate. Check each takeoff for plan coverage.')+'</p>':
    `<div class="br-filter">
      <input type="search" placeholder="Search run, street or sheet" aria-label="Search run, street or sheet" data-br-search>
      <select aria-label="Filter plan flags by scope" data-br-scope><option value="">All scopes</option></select>
    </div>
    <div class="br-summary" role="status"></div>
    <div class="br-list"></div>
    <div class="br-foot"><span>Export visible plan issues and quantities with a response column. Prices and custom items stay private.</span>
      <button type="button" data-br-export>Export questions CSV</button></div>`}
  </details>`;
}
export function bindBidReview(root,ctx,model,groups,dashboard) {
  const section=root.querySelector('.br-panel'), search=section?.querySelector('[data-br-search]');
  if(!search)return;
  const select=section.querySelector('[data-br-scope]'),list=section.querySelector('.br-list');
  const summary=section.querySelector('.br-summary'),download=section.querySelector('[data-br-export]');
  const rows=reviewRows(ctx,model,groups);
  const scopes=new Map(rows.map(r=>[r.item.scope,r.scope]));
  for(const [key,title] of scopes)select.add(new Option(title,key));
  let shown=[];
  const render=()=>{
    const q=search.value.trim().toLowerCase();
    const number=/^(?:run\s*)?#?\s*(\d+)$/.exec(q);
    shown=rows.filter(r=>(!select.value||r.item.scope===select.value)&&
      (number?r.p.run!=null&&Number(r.p.run)===Number(number[1]):q.split(/\s+/).every(s=>r.terms.includes(s))));
    const items=new Set(shown.map(r=>r.item.key)).size;
    const unpriced=new Set(shown.filter(r=>r.p.cents==null&&!r.item.included).map(r=>r.item.key)).size;
    const cents=shown.reduce((s,r)=>s+(r.p.cents??0),0);
    summary.innerHTML=items?`<span><b>${items} bid item${items===1?'':'s'}</b>${unpriced?' · '+unpriced+' unpriced':''} · ${shown.length} flagged row${shown.length===1?'':'s'}</span><strong>${money(cents)} in subtotal</strong>`:'No matching flags.';
    if(q||select.value){
      const clear=document.createElement('button');
      clear.type='button';clear.textContent='Clear filters';
      clear.onclick=()=>{search.value=select.value='';render();search.focus();};
      summary.append(clear);
    }
    list.innerHTML=shown.map(({item,p,scope,sheets,pipe,action},i)=>{
      const price=item.included?'Included elsewhere':p.cents==null?'Unpriced':money(p.cents);
      const detail=[scope,sheets].filter(Boolean).join('   /   ');
      return `<article class="br-row">
        <div class="br-heading"><div><small>${esc(detail)}</small><h4>${esc(item.label)}</h4></div>
          <b>${price}</b></div>
        <div class="br-location">${esc(p.street)} · ${quantity(p.quantity)} ${p.quantity==null?'':esc(item.unit)}</div>
        <p>${esc(p.flag)}</p>
        <div class="br-actions">${action?`<button type="button" data-estimate-scope="${esc(item.scope)}" data-estimate-checks ${!pipe&&ctx.books[item.scope].rows?.has(p.street)?'data-estimate-street="'+esc(p.street)+'"':''} ${pipe?'data-estimate-run="'+esc(p.run)+'"':''}>${esc(action)} <span aria-hidden="true">→</span></button>`:''}
          <button type="button" data-br-edit="${i}">${item.rate==null&&!item.included?'Price item':'Review rate'}</button></div>
      </article>`;
    }).join('');
    download.disabled=!shown.some(r=>!r.item.manual)||!ctx.download;
  };
  search.oninput=select.onchange=render;
  download.onclick=()=>{
    if(download.disabled||ctx.isCurrent?.()===false)return;
    const name=(ctx.project.name||'Project').replace(/[^a-z\d -]/gi,'_').slice(0,80);
    ctx.download(name+'-plan-questions.csv',new Blob(['\ufeff',questionCSV(shown)],{type:'text/csv;charset=utf-8'}));
  };
  list.addEventListener('click',e=>{
    const btn=e.target.closest('[data-br-edit]');
    if(!btn)return;
    const item=shown[Number(btn.dataset.brEdit)]?.item;
    const row=[...root.querySelectorAll('[data-est-item]')].find(r=>r.dataset.estItem===item?.key);
    if(!row)return;
    dashboard.setFilter('all',true);
    row.closest('[data-est-group]').open=true;
    row.open=true;
    row.querySelector('summary').focus({preventScroll:true});
  });
  // Keep this large list out of the initial dashboard layout.
  section.addEventListener('toggle',()=>{if(section.open)render();});
}
