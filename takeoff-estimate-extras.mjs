import {quotePanel,bindQuotePanel} from './takeoff-quote-compare.mjs?v=r44';

const escapeText=s=>String(s??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const usd=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const money=cents=>cents==null?'—':usd.format(cents/100);
const num=value=>value==null?'Pending':Number(value).toLocaleString('en-US',{maximumFractionDigits:2});
const scopes={walk:'Sidewalks & ramps',pave:'Asphalt',curb:'Curb & gutter',water:'Water',sanitary:'Sanitary',storm:'Storm',erosion:'Erosion & sediment control',site:'Earthwork & site',other:'Other work',allowances:'Job allowances'};
export function renderEstimateExtras(ctx,m){return quotePanel(ctx,m)}

export function estimateReport(ctx,m,lotCount=0){
  const groups=new Map(),flags=[],title=escapeText(ctx.project.name?.trim()||'Untitled project');
  const date=new Date().toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
  const partial=m.unpriced>0||m.pending>0||!m.priced||ctx.checkingPlan;
  const amount=money(m.priced?m.totalCents:null);
  for(const item of [...m.items,...m.allowances.rows.filter(a=>a.enabled).map(a=>({...a,scope:'allowances',note:'Additional to quoted work.'}))]){
    if(!groups.has(item.scope))groups.set(item.scope,[]);
    groups.get(item.scope).push(item);
    const reasons=[...new Set((item.parts||[]).filter(p=>p.flag).map(p=>(p.run!=null?'Run '+p.run+' · ':'')+p.flag))];
    if(reasons.length)flags.push({item,reasons});
  }
  function line(item){
    const source=item.override||item.benchmark;
    const basis=item.included?'Included elsewhere':item.scope==='allowances'?'Job allowance':item.override?(['contractor-quote','contractor-sheet'].includes(item.override.origin)?'Contractor quote':'Project rate'):item.benchmark?'Public reference':'Awaiting rate';
    const note=[basis,source?.source||source?.title,source?.date,item.override?.quoteSpec,item.note].filter(Boolean).map(escapeText).join(' · ');
    const status=item.included?'Included':item.quantity==null?'Pending':item.cents==null?'Unpriced':money(item.cents);
    const flag=flags.findIndex(entry=>entry.item===item);
    return '<tr><td><b>'+escapeText(item.label)+'</b>'+(flag>=0?' <span class="warning">Flag '+(flag+1)+'</span>':'')+
      '<small>'+note+'</small></td><td>'+num(item.quantity)+' '+escapeText(item.unit)+'</td><td>'+(item.rate==null?'—':usd.format(item.rate))+'</td><td><b>'+status+'</b></td></tr>';
  }
  const detail=[...groups].map(([key,items])=>{
    const priced=items.filter(i=>i.cents!=null);
    const sum=priced.reduce((n,i)=>n+i.cents,0);
    return '<table><thead><tr><th>'+escapeText(scopes[key]||key)+'</th><th>Quantity</th><th>Unit rate</th><th>Amount</th></tr></thead><tbody>'+
      items.map(line).join('')+'<tr class="total"><td colspan="3">Priced in this scope</td><td>'+(priced.length?money(sum):'Unpriced')+'</td></tr></tbody></table>';
  }).join('');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${title} · Site estimate</title><style>
  *{box-sizing:border-box}body{font:14px/1.43 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#1b2b42;margin:0 auto;padding:28px;max-width:970px;overflow-wrap:anywhere}
  header,section{display:flex;justify-content:space-between;align-items:baseline;gap:10px;flex-wrap:wrap}
  header{border-bottom:2px solid #485d9f;color:#455887;padding-bottom:10px;letter-spacing:.02em}
  h1,h2,h3{letter-spacing:-.025em;margin:18px 0 6px;line-height:1.2;break-after:avoid}h1{font-size:30px}h2{font-size:19px}
  .sum{padding:18px 0 12px;border-bottom:1px solid #bec9db;margin-bottom:16px}.sum strong{display:block;font-size:29px;letter-spacing:-.04em;color:#2f4f97}
  .sum>div:last-child{color:#48596e}p,small{color:#495b70;margin:4px 0}small{display:block;font-size:.87em}
  .warning{color:#835612;font-weight:650}article{border-left:3px solid #d7ab70;padding-left:12px;margin:12px 0;break-inside:avoid}
  table{border-spacing:0;border-collapse:collapse;width:100%;margin:16px 0}thead{display:table-header-group}tr{break-inside:avoid}
  th,td{padding:9px 6px;border-bottom:1px solid #d9e0e9;text-align:right;vertical-align:top;white-space:nowrap;font-variant-numeric:tabular-nums}
  th{color:#334d84;background:#eef2fa;border-top:1px solid #c1cde0}td:first-child,th:first-child{text-align:left;width:58%;white-space:normal}
  .total{font-weight:bold;break-before:avoid}footer{border-top:1px solid #bdc8d7;margin-top:22px;padding-top:10px;color:#536680}
  @media screen and (max-width:640px){body{padding:14px;font-size:13px}.sum strong{font-size:23px}table,tbody,thead,tr{display:block}
    tr{display:grid;grid-template-columns:repeat(3,1fr);gap:5px;border-bottom:1px solid #d9e0e9;padding:8px 0}
    tr.total,tr.street{display:flex;justify-content:space-between}th,td{padding:2px;border:none;white-space:normal;text-align:left}
    td:first-child,th:first-child{width:auto;grid-column:1/-1}th:last-child,td:last-child{text-align:right}}
  @page{size:auto;margin:14mm}@media print{body{font-size:9.4pt;max-width:none;padding:0}th,td{padding:5pt 4pt}table{margin:10pt 0}h1{font-size:22pt}.sum strong{font-size:21pt}thead{break-after:avoid}}
  </style><body><header><b>AcornDoor &nbsp; / &nbsp; Site estimate</b><span>${date} · USD</span></header>
  <h1>${title}</h1><section class="sum"><div>${partial?'Partial estimate · ':''}Priced subtotal<strong>${amount}</strong>
  ${m.priced&&lotCount?money(Math.round(m.totalCents/lotCount))+' per lot · '+num(lotCount)+' named lots · priced work only':''}</div>
  <div>${m.priced} priced · ${m.unpriced} unpriced · ${m.included} included elsewhere<br>${m.pending} pending quantity checks<br>
  <span class="warning">${flags.length} flagged items · ${money(m.provisionalCents)} included in subtotal</span></div></section>
  <h2>Basis and exclusions</h2><p>${ctx.checkingPlan?'Plan checks are still running. ':''}Only priced quantities and enabled, priced allowances contribute to the subtotal. Unpriced work and missing quantities remain open. Items included elsewhere carry no additional charge.</p>
  <p>Public rates are estimating references. Confirm installed costs, plan revisions and site conditions before quoting. No separate tax, waste or markup is added unless shown as a line item or built into a rate.</p>
  ${m.streets.length?'<h2>Cost by street</h2><table><thead><tr class="street"><th>Allocation</th><th>Unpriced items</th><th>Priced share</th></tr></thead><tbody>'+
    m.streets.map(s=>'<tr class="street"><td>'+escapeText(s.name)+'</td><td>'+s.unpriced.size+'</td><td>'+money(s.priced?s.cents:null)+'</td></tr>').join('')+
    '</tbody></table><p>Street amounts divide the same subtotal. A single item can span multiple streets.</p>':''}
  <h2>Scope and rates</h2>${detail||'<p>No items in this estimate.</p>'}
  ${flags.length?'<h2>Plan flags</h2><p>Flagged dollars are already included in the priced subtotal. Each amount covers only the affected portion.</p>'+
    flags.map(({item,reasons},i)=>'<article><b>Flag '+(i+1)+' · '+escapeText(item.label)+' · '+(item.included?'Included elsewhere':item.cents==null?'Unpriced':money(item.provisionalCents))+'</b>'+
      reasons.map(reason=>'<p>'+escapeText(reason)+'</p>').join('')+'</article>').join(''):''}
  <footer>${title} · ${date} · Priced subtotal <b>${amount}</b>${partial?' · Partial estimate':''}</footer></body></html>`;
}

export function bindEstimateExtras(root,ctx,model){
  bindQuotePanel(root,ctx,model);
  const button=root.querySelector('[data-est-print]');
  button.disabled=!!ctx.checkingPlan;
  button.onclick=()=>{
    const dashboard=root.querySelector('.ed-dashboard');
    if(dashboard?.guardDraft?.()||ctx.isCurrent?.()===false)return;
    const dialog=document.createElement('dialog');
    dialog.className='ad-estimate-preview';
    dialog.setAttribute('aria-label','Estimate preview');
    dialog.innerHTML='<div><b>Estimate preview</b><button type="button" data-print-now disabled>Print / PDF</button><button type="button" data-print-close>Close</button></div><iframe title="Printable estimate"></iframe>';
    const preview=dialog.querySelector('iframe'),print=dialog.querySelector('[data-print-now]');
    preview.onload=()=>{print.disabled=false};
    preview.srcdoc=estimateReport(ctx,model,Number(root.querySelector('[data-lot-count]')?.dataset.lotCount)||0);
    print.onclick=()=>{preview.contentWindow.focus();preview.contentWindow.print()};
    dialog.querySelector('[data-print-close]').onclick=()=>dialog.close();
    dialog.addEventListener('close',()=>{dialog.remove();if(button.isConnected)button.focus({preventScroll:true});},{once:true});
    document.body.append(dialog);
    dialog.showModal();
  };
}
