import {partition} from './takeoff-mylot-areas.mjs?v=r65';

// These are illustrative project allowances, separate from civil bid pricing.
// A target is a way to compare qualified options. It is never a fit rule.
export const demo={goal:35,drive:8,walk:10,sod:0.65};
const finite=Number.isFinite;
export const fields=[
 ['goal','Rear yard goal (ft)',0,10000],
 ['drive','Driveway ($/sq ft)',0.01,10000],
 ['walk','Front sidewalk ($/sq ft)',0.01,10000],
 ['sod','Sod ordered ($/sq ft)',0.01,10000]
];
export function preferences(source){
 const valid=fields.every(([k,,min,max])=>finite(source?.[k])&&source[k]>=min&&source[k]<=max);
 return valid?Object.fromEntries(fields.map(([k])=>[k,source[k]])):{...demo};
}
export function isExample(p){return ['drive','walk','sod'].every(k=>p[k]===demo[k]);}

const money=n=>finite(n)?n.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}):'—';
const num=(n,d=0)=>finite(n)?Number(n.toFixed(5)).toLocaleString('en-US',{maximumFractionDigits:d}):'—';
const feet=n=>finite(n)?num(n,2)+' ft':'—';
const area=n=>finite(n)?num(n)+' sq ft':'—';
const delta=(a,b,d=0)=>Math.round(a*10**d)-Math.round(b*10**d);
const cents=n=>Math.round((n+1e-8)*100)/100;
export function costs(q,p){
 if(!q||q.status==='hold'||![q.driveSF,q.walkSF,q.orderSF].every(x=>finite(x)&&x>=0))return null;
 const drive=cents(q.driveSF*p.drive),walk=cents(q.walkSF*p.walk),sod=cents(q.orderSF*p.sod);
 return {drive,walk,sod,total:cents(drive+walk+sod)};
}
const span=(points,j)=>{
 let min=Infinity,max=-Infinity;
 for(const v of points){min=Math.min(min,v[j]);max=Math.max(max,v[j]);}
 return [min,max];
};
// Local +Y faces the street. Intersect the actual property with the half-plane
// behind the backmost foundation edge, with mapped hard surfaces removed first.
// This yields the same polygon for the sketch and the reported area.
export function backyard(q){
 const house=q.parts.map(p=>p.points),points=house.flat();
 const [x0,x1]=span(q.boundary,0),[y0]=span(q.boundary,1);
 const [back,front]=span(points,1),[left,right]=span(points,0);
 const band=[[x0,y0],[x1,y0],[x1,back],[x0,back]];
 const r=partition(q.boundary,{house,public:q.sidewalks,drive:[q.drive],walk:q.walks,back:[band]});
 return {area:r.inside.back,cells:r.cells.back,width:right-left,depth:front-back};
}
function measure(a,index,p){
 const q=a.q,bill=costs(q,p);
 if(!bill||!finite(q.houseSF)||!q.parts?.length||!['fit','review'].includes(a.status))return null;
 const edges=a.candidate?.t?.fit?.rows||[];
 const rear=edges.filter(y=>['rear','apex'].includes(y.role)&&finite(y.distance)).sort((u,v)=>u.distance-v.distance)[0];
 try{
  const yard=backyard(q);
  return {a,q,index,bill,yard,rear:rear?.distance??null,tip:rear?.role==='apex',extra:rear?.clearance??null,
   clear:a.status==='fit'&&q.status==='fit',area:q.houseSF};
 }catch{return null;}
}
const depth=r=>finite(r.rear)?Math.round(r.rear*1e6):-1;
const reaches=(r,goal)=>finite(r.rear)&&r.rear+1e-6>=goal;
const byArea=(a,b)=>delta(b.area,a.area,2);
const byDepth=(a,b)=>depth(b)-depth(a);
const byPrice=(a,b)=>delta(a.bill.total,b.bill.total,2);
const stable=(a,b)=>Number(a.a.reverse)-Number(b.a.reverse)||a.index-b.index;
const bySize=(a,b)=>byArea(a,b)||byPrice(a,b)||byDepth(a,b)||stable(a,b);
const byYard=(a,b)=>byDepth(a,b)||bySize(a,b);
const byPlan=(a,b)=>Number(b.clear)-Number(a.clear)||a.index-b.index;
const otherPlan=(list,a)=>list.find(b=>b.a.key!==a.a.key);
export function compareSet(all,porch,p){
 const items=all.map((a,i)=>measure(a,i,p)).filter(Boolean).sort(byPlan);
 // Match Community fit. A fixed footprint remains eligible in either
 // porch mode. Determine optionality before filtering out blocked variants.
 const optional=new Set(all.filter(x=>x.porch).map(x=>x.key));
 const switches=new Set(all.filter(x=>!x.porch&&optional.has(x.key)).map(x=>x.key));
 const cleared=items.filter(r=>r.clear);
 const matching=cleared.filter(r=>!switches.has(r.a.key)||r.a.porch===porch);
 const pool=matching.length?matching:cleared;
 const ranked=[...pool].sort(bySize);
 const target=ranked.filter(r=>reaches(r,p.goal));
 const deepest=ranked.filter(r=>depth(r)>=0).sort(byYard);
 const largest=ranked[0];
 const best=target[0]||deepest[0]||largest;
 const mine=cleared.find(x=>x.a.mine),chosen=cleared.find(x=>x.a.chosen);
 const first=best||items[0];
 const next=!first?null:best!==largest?largest:
  otherPlan(ranked,first)||otherPlan(cleared,first)||cleared.find(x=>x!==first)||
  otherPlan(items,first)||items.find(x=>x!==first)||null;
 return {all,items,cleared,ranked,pool,largest,best,first,next,mine,chosen,p,porch,
  met:!!target.length,alternative:!!pool.length&&!matching.length,
  hasPorch:switches.size>0};
}

const variant=x=>[x.a.reverse?'Reverse':'Per plan',x.a.garage,x.a.porch?'With porch':'No porch'].filter(Boolean).join(' · ');
export const identity=x=>x.a.plan+' · '+variant(x);
const list=words=>words.length>1?words.slice(0,-1).join(', ')+' and '+words.at(-1):words[0];
export function trade(a,b,first='A',second='B'){
 if(!a||!b||a===b)return '';
 const amounts=[];
 const change=(x,y,what)=>{
  const n=delta(+x.toFixed(5),+y.toFixed(5));
  if(n)amounts.push(area(Math.abs(n))+(n>0?' more ':' less ')+what);
 };
 change(a.yard.area,b.yard.area,'backyard');
 const footprint=delta(+a.area.toFixed(5),+b.area.toFixed(5));
 if(footprint)amounts.push('a footprint '+area(Math.abs(footprint))+(footprint>0?' larger':' smaller'));
 if(!amounts.length){
  change(a.q.driveSF,b.q.driveSF,'driveway');
  change(a.q.walkSF,b.q.walkSF,'sidewalk to the door');
 }
 const cost=delta(a.bill.total,b.bill.total);
 let text=amounts.length?first+' has '+list(amounts)+' than '+second:'';
 if(cost)text+=(text?', with ':first+' has ')+money(Math.abs(cost))+(cost>0?' higher':' lower')+' estimated site costs'+(text?'':' than '+second);
 return text?text+'.':'These layouts have the same displayed areas and cost.';
}
export function why(set){
 const {best:b,largest:g,p,met,alternative,pool,hasPorch}=set;
 if(!b)return 'No layout has cleared all checks. Review the flagged items before offering a house.';
 const mixed=pool.some(r=>r.a.porch!==b.a.porch);
 const scope=hasPorch&&!mixed?(b.a.porch?' with a porch':' without a porch'):'';
 const start=alternative?'No layout clears the preferred porch setting. ':'';
 const goal=feet(p.goal),place=b.tip?' to the rear tip line':' to the rear line';
 const distance=x=>!reaches(x,p.goal)&&feet(x.rear)===goal?'just under '+goal:feet(x.rear);
 const same=pool.filter(x=>byArea(x,b)===0&&(met?reaches(x,p.goal):byDepth(x,b)===0));
 let s;
 if(pool.length===1)s='This is the only cleared layout'+scope+'.'+(finite(b.rear)?' It leaves '+distance(b)+place+'.':'');
 else if(!finite(b.rear))s='This is the largest cleared footprint'+scope+'. Rear depth is unavailable.';
 else if(!met)s='No measured layout'+scope+' reaches the '+goal+' goal. This one leaves the most depth at '+distance(b)+'.';
 else if(byArea(b,g)===0)s='The largest cleared footprint'+scope+' leaves '+feet(b.rear)+place+', meeting the '+goal+' goal.';
 else s='This is the largest footprint'+scope+' that meets the '+goal+' goal. It leaves '+feet(b.rear)+place+'. '+(finite(g.rear)?label(g,set)+' leaves '+distance(g)+'.':'Rear distance for '+label(g,set)+' is unverified.');
 if(same.some(x=>byPrice(x,b)>0))s+=' Lower site cost breaks a size tie.';
 else if(same.some(x=>x!==b&&byPrice(x,b)===0&&byDepth(x,b)>0))s+=' More rear depth breaks a tie on size and cost.';
 else if(same.some(x=>x!==b&&byPrice(x,b)===0&&byDepth(x,b)===0&&x.a.key===b.a.key))s+=' Both garage sides tie.';
 const other=set.all.find(x=>x.key===b.a.key&&x.porch===b.a.porch&&x.reverse!==b.a.reverse);
 if(other&&other.status!=='fit'&&/inlet/i.test(other.reason)){
  const inlet=other.reason.match(/#\d+/g)?.join(', ');
  s+=' The other garage side needs an inlet check'+(inlet?' ('+inlet+')':'')+'.';
 }else if(other?.status==='hold'&&/setback/i.test(other.reason))s+=' The opposite orientation fails a setback.';
 const porch=set.all.find(x=>x.key===b.a.key&&x.porch&&x.reverse===b.a.reverse);
 if(!b.a.porch&&porch?.status==='hold'&&/setback/i.test(porch.reason))s+=' Adding a porch crosses a setback.';
 return start+s;
}

const esc=v=>String(v??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const fullMoney=n=>n.toLocaleString('en-US',{style:'currency',currency:'USD'});
const size=r=>num(r.yard.width,2)+' × '+num(r.yard.depth,2)+' ft';
const color={body:'#344d70',garage:'#93a9c5',extra:'#b2bed2',porch:'#c9d5e8'};
const dims=x=>{
 const a=[...x.q.boundary,...x.q.drive];
 const [l,r]=span(a,0),[t,b]=span(a,1);
 return {l,r,t,b,w:r-l,h:b-t};
};
// Same feet per viewBox unit in both columns, including a curved approach.
function sketch(r,scale){
 const {q,yard}=r,b=dims(r);
 const xy=([x,y])=>[+(55+(x-(b.l+b.r)/2)*scale).toFixed(3),+(68+(y-(b.t+b.b)/2)*scale).toFixed(3)];
 const path=(polys,fill,stroke='none',weight=.8,close=true)=>{
  const d=polys.filter(p=>p?.length>1).map(p=>'M'+p.map(xy).join('L')+(close?'Z':'')).join('');
  return d?`<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${weight}"/>`:'';
 };
 return `<svg class="lc-sketch" viewBox="0 0 110 136" role="img" aria-label="${esc(identity(r))}. Backyard shaded green, ${area(yard.area)}." stroke-linejoin="round">
 ${path([q.boundary],'#e3efea')}${path(yard.cells,'#93d6b3')}
 ${path([q.drive],'#8ab5ee','#517fbe')}${path(q.walks,'#efb76a','#b58035',.45)}
 ${path(q.sidewalks,'#fff','#afbed0',.6)}${path(q.curbs,'none','#889ab0',1,false)}
 ${path([q.boundary],'none','#3c7468',1.1)}
 ${['body','extra','porch','garage'].map(k=>path(q.parts.filter(h=>h.kind===k).map(h=>h.points),color[k],'#29435e',.7)).join('')}
 </svg>`;
}
export const label=(r,set)=>{
 const ids=[...new Set(set.items.filter(x=>x.a.plan===r.a.plan).map(x=>x.a.key))];
 return r.a.plan+(ids.length>1?' · '+(r.a.foundation||'Plan')+' '+(ids.indexOf(r.a.key)+1):'');
};
const fact=(note,k)=>note?'<span class="lc-'+k+'">'+esc(note)+'</span>':'';
function column(x,tag,set,customer,scale){
 const {a,q}=x,others=customer?set.cleared:set.items;
 const choices=others.map(y=>`<option value="${y.index}"${x===y?' selected':''}>${esc(label(y,set)+' · '+variant(y)+(y.clear?'':' · Review only'))}</option>`).join('');
 const hint=customer?(x.index===set.highlight?'Worth a look':''):
  [set.approval.indices.includes(x.index)?'Approved':'',x===set.best?'Suggested':'',x===set.largest?'Largest':'',a.chosen?'Customer choice':'',a.mine?'My estimate':''].filter(Boolean).join(' · ');
 return `<div class="lc-card">
  ${sketch(x,scale)}
  <div class="lc-data">
   <div class="lc-kicker"><span>${tag}</span>${!x.clear?fact('Review only','warn'):fact(hint,'hint')}</div>
   <div class="lc-select"><b>${esc(label(x,set))}</b><span aria-hidden="true">⌄</span>
   <select data-lc-pick="${tag}" aria-label="Layout ${tag}" ${others.length===1?'disabled':''}>${choices}</select></div>
   <small>${esc(variant(x))}</small>
   <small>${esc(size(x))}${a.foundation&&a.foundation!=='Unspecified'?' · '+esc(a.foundation):''}</small>
  </div>
 </div>`;
}
function metrics(rows,customer,expanded,set){
 const both=rows.length>1,lines=[];
 function line(name,get,format=area,precision=0,kind='',detail=null){
  const values=rows.map(get);
  const cells=rows.map((x,i)=>'<td>'+format(values[i])+(detail?'<small>'+esc(detail(x))+'</small>':'')+'</td>').join('');
  let gap='';
  if(both){
   const [v,w]=values,d=finite(v)&&finite(w)?delta(+w.toFixed(5),+v.toFixed(5),precision)/10**precision:0;
   const show=!finite(v)||!finite(w)?'—':!d?'Same':(d>0?'+':'−')+format(Math.abs(d));
   gap='<td class="lc-change">'+show+'</td>';
  }
  lines.push(`<tr class="${kind}"><th scope="row">${esc(name)}</th>${cells}${gap}</tr>`);
 }
 const front=r=>feet(r.q.walkLF)+' × '+feet(r.q.walkWidth);
 const drive=r=>feet(r.q.driveLF)+' long · '+feet(r.q.driveWidth)+' wide';
 const cross=r=>r.q.sidewalks.length?r.q.crossSF:null;
 const publicArea=r=>r.q.sidewalks.length?r.q.publicSF:null;
 line('Backyard',r=>r.yard.area,area,0,'lc-yard');
 line(rows.some(r=>r.tip)?'To rear line / tip':'To rear lot line',r=>r.rear,feet,2);
 line('House footprint',r=>r.area);
 line('Driveway · net',r=>r.q.driveSF,area,0,'',drive);
 line('Sidewalk to door',r=>r.q.walkSF,area,0,'',front);
 line('Public sidewalk crossing',cross);
 line('Sod · net',r=>r.q.sodSF,area,0,'',!customer&&rows.some(r=>r.q.settings.waste>0)?r=>area(r.q.orderSF)+' ordered':null);
 if(!customer)line('Est. site cost',r=>r.bill.total,money,0,'lc-total');
 if(expanded){
  line('Beyond rear setback',r=>r.extra,feet,2);
  line('Driveway · gross',r=>r.q.grossSF);
  line('Public walk in lot',publicArea);
  if(!customer){
   line('Sod ordered',r=>r.q.orderSF);
   line('Driveway cost',r=>r.bill.drive,fullMoney,2);
   line('Front walk cost',r=>r.bill.walk,fullMoney,2);
   line('Sod cost',r=>r.bill.sod,fullMoney,2);
   line('Total to cents',r=>r.bill.total,fullMoney,2,'lc-total');
  }
 }
 return `<table class="lc-grid" aria-label="House and site comparison"><thead><tr><th scope="col">On this lot</th>
 ${rows.map((x,i)=>'<th scope="col">'+(i?'B':'A')+' · '+esc(label(x,set))+'</th>').join('')}${both?'<th scope="col">B minus A</th>':''}
 </tr></thead><tbody>${lines.join('')}</tbody></table>`;
}
function costsNote(p){
 return (isExample(p)?'Example rates':'Project rates')+' per sq ft · Driveway '+fullMoney(p.drive)+' · Front walk '+fullMoney(p.walk)+' · Sod '+fullMoney(p.sod);
}
const explanation=`<p>Backyard is the green portion of the lot behind the farthest wall or porch, less mapped paving. Rear distance runs from the nearest foundation edge to the rear property line or the setback reference line at a pointed tip. Neither measure accounts for slopes or easements.</p>
 <p>Footprint counts the foundation, garage and shown projections once. It measures ground coverage. Interior living area may differ. Width and depth span the entire outline.</p>
 <p>Driveway length runs from the garage to the back of curb, or only to the front lot line where no curb is mapped. Net area follows the actual frontage and excludes the public sidewalk crossing.</p>
 <p>The private sidewalk connects the entry to the driveway. Public crossing is the sidewalk strip taken out of the driveway. The public walk in the lot may overlap that strip. Both belong to the public sidewalk scope. A dash indicates missing data.</p>`;
const scopeNote='Includes driveway, private sidewalk and sod with waste. Excludes public work, grading, utilities and house construction.';
const reasonFor=r=>r.a.reason||r.q.reason||'Review the fit and driveway first.';
function settingsPanel(p){
 return `<form class="lc-form">
  <h3>Backyard goal and unit rates</h3>
  <p>The goal guides suggestions across this project. It leaves setbacks, the largest house setting and saved choices unchanged.</p>
  <div class="lq-fields">${fields.map(([k,title,min,max])=>`<label>${title}<input name="${k}" type="number" inputmode="decimal" step="0.01" min="${min}" max="${max}" required value="${p[k]}"></label>`).join('')}</div>
  <p>Use installed prices per square foot. The starting rates are examples. Replacing them changes these lot estimates only. Community bid prices stay separate.</p>
  <p>${scopeNote} Sod pricing uses the order quantity, including waste set under Assumptions.</p>
  <div class="lc-form-actions"><button type="button" data-act="defaults">Use examples</button><button type="button" data-act="cancel">Cancel</button><button class="lq-primary" type="submit">Apply to project</button></div>
 </form>`;
}
function consequences(set,rows){
 const best=set.best;
 if(!best)return '<strong>Review needed</strong><p>'+esc(why(set))+'</p>';
 const selected=rows.includes(best);
 const line=(selected?'':'The suggested layout is '+variant(best)+'. ')+why(set);
 const compare=rows.length===2&&rows.every(x=>x.clear)?
  rows[1]===best?trade(rows[1],rows[0],'B','A'):trade(rows[0],rows[1]):'';
 return `<strong>Why ${esc(label(best,set))}${selected?' · '+(rows[0]===best?'A':'B'):''}</strong><p>${esc(line)}${compare?' '+esc(compare):''}</p>`;
}
function summary(set,pair,customer,expanded){
 const rows=pair.filter(Boolean),[a,b]=rows;
 const scale=Math.min(...rows.map(r=>{const box=dims(r);return Math.min(100/box.w,126/box.h);}));
 const review=rows.filter(r=>!r.clear);
 const body=rows.map((x,i)=>column(x,i?'B':'A',set,customer,scale)).join('');
 const more=expanded?`<div class="lc-method">${explanation}
 <p>${customer?'Sod covers the estimated lawn area across the whole lot, including any lawn in the backyard.':'Net sod uses '+num(a.q.settings.coverage,2)+'% coverage after '+area(a.q.settings.exclude)+' of other deductions. The order includes '+num(a.q.settings.waste,2)+'% waste. Costs use unrounded areas.'}</p>
 ${customer?'':'<p>For houses with optional porches, the suggestion and Largest use the porch setting in Assumptions when available. Fixed plans stay in consideration. AcornDoor suggests the largest footprint that meets the rear goal. If none do, it suggests the deepest yard. Equal qualifying areas favor lower site costs, then more depth. The estimate follows the customer’s choice first, then your estimate pick, saved placement or automatic selection.</p>'}
 </div>`:'';
 const notes=customer?'':`<div class="lc-allowance"><b>${esc(costsNote(set.p))}</b><p>${scopeNote}</p></div>`;
 return `<div class="lc-cards ${b?'':'lc-only'}">${body}</div>
 ${customer?'':`<div class="lc-why">${consequences(set,rows)}</div>`}
 ${review.length===2&&reasonFor(a)===reasonFor(b)?'<p class="lc-review"><b>Both layouts</b> · '+esc(reasonFor(a))+'</p>':review.map(r=>`<p class="lc-review"><b>${r===a?'A':'B'} · Review only</b> ${esc(reasonFor(r))}</p>`).join('')}
 ${metrics(rows,customer,expanded,set)}
 ${notes}${more}
 <div class="lc-extras"><button data-act="detail" aria-expanded="${expanded}">${expanded?'Fewer details':customer?'How we measured':'Cost breakdown & measurements'}</button>
 ${customer?'':`<button data-act="offers">All ${set.all.length} layouts · ${set.cleared.length} clear</button>`}</div>`;
}

// The comparison is a preview. Only the explicit actions below can persist
// project rates or request a recommendation. Customer choices stay in the
// existing, separately validated confirmation flow.
export function mountComparison(d,initial,{save,dirty,recommend,offers,present,chosenOnHold,mineOnHold,startIndex}){
 let set=initial,expanded=false,editing=false;
 const preview=set.items.find(x=>x.index===startIndex);
 let pair=[preview||set.first,set.next];
 if(preview&&preview!==set.first)pair[1]=set.first;

 const $=selector=>d.querySelector(selector),box=$('.lc-frame');
 function place(side,x){
  if(!x)return;
  if(pair[1-side]===x)pair.reverse();else pair[side]=x;
 }
 function update(focus){
  if(editing){
   box.innerHTML=settingsPanel(set.p);
   const form=$('.lc-form');
   form.oninput=()=>dirty(true);
   form.onsubmit=e=>{
    e.preventDefault();
    if(!form.reportValidity())return;
    const values=Object.fromEntries(fields.map(([k])=>[k,form.elements.namedItem(k).valueAsNumber]));
    dirty(false);
    const old=set;
    set=save(preferences(values));
    // Reprice the two visible layouts in place, unless the goal changed.
    // If a price tie-break changes the winner, include it in the new pair.
    pair=set.p.goal!==old.p.goal||set.best?.index!==old.best?.index?[set.first,set.next]:
     pair.map(x=>x&&set.items.find(y=>y.index===x.index));
    editing=false;expanded=false;update('rates');
   };
   return;
  }
  const [a,b]=pair;
  const n=set.approval.indices.length;
  const switcher=n?`<button data-act="customer">Customer view · ${n}</button>`:'<span class="ap-private">Builder only</span>';
  const mark=(x,t)=>x?.clear?`<button data-mark="${x.index}" ${x.a.mine?'disabled':''}>${x.a.mine?'Estimate · ':'Estimate with '}${t}</button>`:'';
  const owner=set.mine?'My estimate · '+identity(set.mine):mineOnHold?'Estimate needs review':'';
  const current=set.chosen?'Customer choice · '+identity(set.chosen):chosenOnHold?'Customer choice on hold':'';
  const badges=[current,owner].filter(Boolean).map(t=>'<small>'+esc(t)+'</small>').join('');
  const footer=`<div class="lc-bottom">
    <div>${badges||'<small>Estimates stay private. Select the layouts customers can see under Customer options.</small>'}</div>
    <div>${mark(a,'A')}${mark(b,'B')}<button class="lq-primary" data-act="offers">Customer options</button></div>
   </div>`;
  const shortcuts=`${set.best?'<button data-act="suggest" aria-pressed="'+(a===set.best)+'">Suggested</button><button data-act="largest" aria-pressed="'+(a===set.largest)+'">Largest</button>':''}<button data-act="rates">Goal & rates</button>`;
  box.innerHTML=`<div class="lc-top"><div>${shortcuts}</div>${switcher}</div>
   <div class="lc-scroll">${summary(set,pair,false,expanded)}</div>
   <p hidden class="lc-review" role="alert"></p>${footer}`;

  if(focus){
   const el=focus.startsWith('pick')?$('[data-lc-pick="'+focus.at(-1)+'"]'):$('[data-act="'+focus+'"]');
   el?.focus({preventScroll:true});
  }
 }
 box.onchange=e=>{
  const tag=e.target.dataset.lcPick;
  if(!tag)return;
  const option=set.items.find(y=>y.index===Number(e.target.value));
  place(tag==='A'?0:1,option);
  update('pick'+tag);
 };
 box.onclick=e=>{
  const button=e.target.closest('button');
  if(!button||button.disabled)return;
  const action=button.dataset.act;
  if(button.hasAttribute('data-mark')){
   const row=pair.find(x=>x?.index===Number(button.dataset.mark));
   if(!row?.clear)return;
   if(!recommend(row.index)){
    const error=$('[role=alert]');error.hidden=false;error.textContent='This layout needs another check. Reopen Lot quantities before estimating.';
   }
   return;
  }
  switch(action){
   case 'customer':if(set.approval.indices.length)present();return;
   case 'suggest':place(0,set.best);break;
   case 'largest':place(0,set.largest);break;
   case 'detail':{
    const scroll=$('.lc-scroll'),top=scroll.scrollTop;
    expanded=!expanded;update('detail');
    $('.lc-scroll').scrollTop=expanded?Math.max(0,$('.lc-total')?.offsetTop-50||top):top;
    return;
   }
   case 'rates':editing=true;break;
   case 'cancel':dirty(false);editing=false;break;
   case 'defaults':
    for(const [k] of fields)$('.lc-form').elements.namedItem(k).value=demo[k];
    dirty(true);return;
   case 'offers':offers(pair.map(x=>x?.clear?x.index:null));return;
   default:return;
  }
  update(action);
 };
 update();
}


// This screen is an in-person presentation. It receives only the approved
// subset, with no builder switches, private picks, prices or review notes.
export function customerSet(set){
 const {indices,highlight}=set.approval;
 const items=indices.map(i=>set.cleared.find(r=>r.index===i)).filter(Boolean);
 return {items,cleared:items,highlight};
}
export function customerHandout(set){
 return set.items.map(r=>{
  const {a,q,yard}=r;
  return {name:label(r,set),orientation:a.reverse?'Reverse':'Per plan',garage:a.garage,
   foundation:a.foundation==='Unspecified'?'':a.foundation,porch:a.porch,highlight:set.highlight===r.index,
   footprint:q.houseSF,backyard:yard.area,rear:r.rear,drive:q.driveSF,walk:q.walkSF,sod:q.sodSF,
   width:yard.width,depth:yard.depth,outline:q.boundary,parts:q.parts,drivePath:q.drive,
   walks:q.walks,yardCells:yard.cells,sidewalks:q.sidewalks};
 });
}
export function mountCustomer(d,set){
 const box=d.querySelector('.lc-frame'),items=set.items;
 if(!items.length)return;
 const first=items[0],pair=[first,otherPlan(items,first)||items[1]];
 const cue=items.find(x=>x.index===set.highlight);
 if(cue&&!pair.includes(cue))pair[cue.a.key===first.a.key?0:1]=cue;
 let expanded=false;
 function paint(){
  box.innerHTML=`<div class="ap-customer-head"><b>${items.length===1?'Your layout':items.length+' layouts to explore'}</b><span>${items.length>2?'Tap a house name to change the comparison.':'Green shows the backyard.'}</span></div>
   <div class="lc-scroll">${summary(set,pair,true,expanded)}
   <p class="ap-fine">Preliminary measurements. Confirm placement and final dimensions with your builder.</p></div>`;
 }
 box.onchange=e=>{
  const tag=e.target.dataset.lcPick;
  if(!tag)return;
  const x=items.find(y=>y.index===Number(e.target.value)),i=tag==='A'?0:1;
  if(!x||!x.clear)return;
  if(pair[1-i]===x)pair.reverse();else pair[i]=x;
  paint();box.querySelector('[data-lc-pick="'+tag+'"]')?.focus({preventScroll:true});
 };
 box.onclick=e=>{
  if(!e.target.closest('[data-act=detail]'))return;
  expanded=!expanded;paint();
  if(expanded)box.querySelector('.lc-method')?.scrollIntoView({block:'nearest'});
 };
 paint();
}

