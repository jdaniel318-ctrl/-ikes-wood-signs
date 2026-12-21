import {communityTurn} from './takeoff-community-turn.mjs?v=r42';
import * as capYards from './takeoff-setbacks.mjs?v=lotgauge13';
import {modelsOf,lotRows} from './takeoff-fit-models.mjs?v=r42';
import {mark,sizeLabel} from './takeoff-property-measures.mjs?v=lotgauge13';

const $=id=>document.getElementById(id);
const icons={
 lotqty:'M2 11l8-7 8 7 M5 9v11h8 M15 20l6-9 2 1-6 9z M8 15v-3h4v3z',
 community:'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2z M9 3v16 M15 5v16',
 capacity:'M4 8V4h4m8 0h4v4m0 8v4h-4m-8 0H4v-4 M7 7h10v10H7z M7 12h10 M12 7v10',
 custom:'M4 5h8v4h7v11H4z M15 5h5 M17.5 2.5v5 M8 13h7v7',
 drain:'M3 7h18v10H3z M7 9v6m4-6v6m4-6v6m3-6v6',
 spin:'M4 12a8 8 0 1 1 4 7 M4 6v6h6',
 expand:'M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5',
 home:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 lot:'M3 7l13-4 5 13-13 5z M7 9l7-2 3 7-7 3z',
 quantities:'M3 15L15 3l6 6L9 21z M9 9l3 3 M12 6l2 2 M6 12l2 2',
 sheets:'M5 3h10l4 4v14H5z M14 3v5h5 M8 12h8 M8 16h6',
 houses:'M2 11l10-8 10 8 M5 10v11h14V10 M10 21v-7h4v7',
 layers:'M2 8l10-5 10 5-10 5z M3 12l9 5 9-5 M3 16l9 5 9-5',
 mix:'M4 20v-6h3v6z M10 20V8h3v12z M16 20V4h3v16z',
 flag:'M5 21V4 M5 5c5-4 8 3 14-1v10c-6 4-9-3-14 1',
 adjust:'M3 7h6m5 0h7 M3 17h10m5 0h3 M9 4h5v6H9z M13 14h5v6h-5z',
 back:'M14 5l-7 7 7 7',next:'M9 5l7 7-7 7',check:'M4 12l5 5L20 6',
 move:'M7 4h.1 M16 4h.1 M7 11h.1 M16 11h.1 M7 18h.1 M16 18h.1',
 pin:'M12 21s7-7 7-12a7 7 0 10-14 0c0 5 7 12 7 12z M12 7a2 2 0 100 4 2 2 0 000-4',
 exit:'M11 4H4v16h7 M10 12h11 M17 8l4 4-4 4'
};
export const icon=k=>'<svg class="ac-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="'+icons[k]+'"/></svg>';
const navButton=(id,label,k,count='')=>'<button data-route="'+id+'">'+icon(k)+'<span>'+label+'</span>'+(count?'<small id="'+count+'"></small>':'')+'</button>';
const handle=kind=>'<button class="ac-handle" data-handle="'+kind+'" aria-label="Move '+(kind==='mix'?'House mix':'Review queue')+' to the other position" title="Drag, or tap to swap positions">'+icon('move')+'</button>';
const groups=[['empty','No automatic fit'],['larger','Larger house to review'],['other','Placement to review']];
const offerGroups=[['tight','Tight fits'],['review','Check placement'],['empty','No fit found']];
const offerState={chosen:'Customer choice',approved:'Approved for sales',estimate:'My estimate',preview:'Preview',tight:'Tight fit',review:'Check placement',empty:'No fit found'};
const approved=row=>row?.status==='chosen'||row?.status==='approved';
const palette=['#659dbc','#ac93c4','#56a38e','#b77b98','#849aba','#8f9d60','#d0995c','#5d77ab','#93857a','#58aeb2','#c97e75','#8678bf'];
const numberLabel=(n,one)=>n+' '+one+(n===1?'':'s');
const normalized=layout=>({version:1,size:layout?.size==='wide'?'wide':'standard',order:layout?.order?.[0]==='queue'?['queue','mix']:['mix','queue'],location:typeof layout?.location==='string'?layout.location.trim().slice(0,120):''});
function nameOf(name){return name?.replace(/ · test$/,'')||'Saved footprint';}
function reviewGroup(row){
 if(!row?.priority?.length)return null;
 if(!row.house)return 'empty';
 return row.notes?.some(note=>note.home&&note.home.width*note.home.depth>row.house.width*row.house.depth)?'larger':'other';
}

export function projectHome(host){
 const app=$('appContent');
 app.insertAdjacentHTML('afterbegin',`
 <nav id="acRail" aria-label="AcornDoor">
 <button class="ac-brand" data-route="home" aria-label="AcornDoor project home"><span class="ac-mark" aria-hidden="true"><svg viewBox="0 0 38 38"><path d="M8 28l8-19h6l8 19" stroke="#fff" stroke-width="2.7" fill="none"/><path d="M13.7 22h11" stroke="#cbe5ff" stroke-width="2"/></svg></span><b>AcornDoor</b></button>
 <div class="ac-navgroup"><p>Workspace</p>${navButton('home','Project home','home')}${navButton('lot','Lot fit','lot')}${navButton('capacity','Lot capacity','capacity')}${navButton('community','Community fit','community')}${navButton('custom','Custom lot fits','custom')}${navButton('lotqty','Lot quantities','lotqty')}${navButton('quantity','Quantities','quantities')}</div>
 <div class="ac-navgroup"><p>Library</p>${navButton('sheets','Plan sheets','sheets','acSheetCount')}${navButton('catalog','House types','houses','acModelCount')}</div>
 <button id="acExit" title="Back to Engine Room">Black Flag ${icon('exit')}</button></nav>
 <section id="acCapacity" aria-label="Lot capacity" hidden></section>
 <section id="acCustom" aria-label="Custom lot fits" hidden></section>
 <section id="loOverview" aria-labelledby="loTitle" hidden>
 <button class="ac-crumb" data-route="home">${icon('back')}<span id="loCrumb"></span></button>
 <div class="lo-head">
  <div><h1 id="loTitle">Lot fit</h1><p id="loSummary" role="status"></p></div>
  <div class="lo-actions"><select id="loSelect" aria-label="Go to lot"></select>
  <button class="ac-pill" id="loTools" aria-controls="planGrid" aria-expanded="false">${icon('adjust')}<span>Plan tools</span></button></div>
 </div>
 <div id="loBoard">
  <div class="lo-chart ac-surface"><div id="loMapSlot"></div><div id="loLegend"></div></div>
  <section class="lo-side ac-surface" aria-labelledby="loListTitle">
   <div class="ac-cardhead"><i>${icon('flag')}</i><h2 id="loListTitle">Lot review</h2></div>
   <div class="lo-tabs"><button id="loReview" aria-pressed="true">Review</button><button id="loAll" aria-pressed="false">All lots</button></div>
   <div id="loQueue"></div>
  </section>
 </div>
 </section>
 <section id="acHome" aria-labelledby="acTitle">
 <button class="ac-crumb" data-route="projects">${icon('back')} Projects</button>
 <div class="ac-heading"><div><h1 id="acTitle">Project home</h1><p id="acSubtitle"></p><label id="acLocationLabel" hidden>Project location<input id="acLocation" maxlength="120" placeholder="City, state"></label></div><div class="ac-launch">
 <button type="button" id="acSales" class="ac-pill" hidden>${icon('houses')}Sales view</button>
 <button type="button" id="acBatch" class="ac-pill" hidden>${icon('check')}Approve lots</button>
 <button id="acCustomize" class="ac-pill"></button></div></div>
 <div id="pcHomeNote" role="status" hidden><div><strong></strong><span></span></div><button id="pcHomeGo" type="button" class="ac-pill" data-route="lot">Open Lot fit</button></div>
 <div id="acBoard" data-size="standard">
 <section id="acPlan" class="ac-surface" aria-label="Community plan"><div id="acMap"><canvas id="acBasemap" aria-hidden="true"></canvas><svg id="acParcels" aria-label="Select a lot on the community plan"></svg></div>
 <div class="ac-maphead"><span class="ac-glass" id="acPlanTitle">${icon('layers')} Community plan</span>
 <label class="ac-glass" id="acMapChoice" hidden>${icon('layers')}<select id="acMapMode" aria-label="Homes on the community plan"><option value="offers">Offered plans</option><option value="types">House types</option></select></label>
 <span id="acCode" class="ac-glass"></span><div id="acSizes" aria-label="Plan card width" hidden><button data-size="standard">Standard</button><button data-size="wide">Wide</button></div></div>
 <div id="acTurnKeys"><button type="button" id="acStraight" class="ac-glass" title="Reset rotation" hidden>↺ <span></span></button><button type="button" id="acFit" class="ac-glass" title="Show entire community" hidden>Fit</button></div>
 <p id="acEmpty" hidden></p><button id="acStats" class="ac-glass" title="Open Lot fit"></button></section>
 <div id="acCards">
 <section id="acMix" class="ac-widget ac-surface" data-card="mix"><div class="ac-cardhead"><i>${icon('mix')}</i><h2>House mix</h2>${handle('mix')}</div>
 <div class="ac-metric"><strong id="acHomes">0</strong><span id="acHomeUnit">house previews</span></div><div id="acBar" aria-hidden="true"></div><ul id="acLegend"></ul>
 <div id="acOfferKey" hidden><span>${icon('check')}<b id="acApproved"></b></span><span id="acOfferHint"></span></div></section>
 <section id="acQueue" class="ac-widget ac-surface" data-card="queue"><div class="ac-cardhead"><i>${icon('flag')}</i><h2>Review queue</h2>${handle('queue')}</div>
 <div class="ac-metric"><strong id="acReviews">0</strong><span id="acReviewUnit">lots to review</span></div><div id="acGroups"></div></section></div></div>
 <button id="acContinue" class="ac-surface"><i>${icon('lot')}</i><span><b>Continue lot review</b><small id="acContinueLine"></small></span>${icon('next')}</button>
 </section>
 <section id="acDirectory" hidden><button class="ac-crumb" data-route="home">${icon('back')} Project home</button><h1 id="acDirTitle">Projects</h1><div id="acSheetList"></div></section>
 <div id="acNotice" role="status" hidden><span></span><button id="acManageSave" hidden>Project tools</button></div>
 <dialog id="acReviewDialog"><div class="ac-dialoghead"><h2 id="acReviewTitle"></h2><button id="acCloseReview" aria-label="Close review list">Close</button></div><ul id="acReviewList"></ul></dialog>`);
 let pendingPage=null;
 let page='home',layout=normalized(),editing=false,frame=0,groupKey='',lastProject=null;
 let lo=false,tools=false,allLots=false,queueKey='',pickerKey='',lastLotSheet=null;
 const turn=communityTurn(()=>!editing&&(page==='home'||(lo&&!tools)));
 let planRows=[],reviewSets=new Map(),entry=null,activeReview=null,noticeTimer=0;
 let offered=null,showOffers=true,focusPlan='',rosterKey='';
 function mapMode(available){
   const menu=$('acMapMode');
   if(available?.phase==='done'){
    const models=available.models,key=JSON.stringify(models);
    if(key!==rosterKey){
     rosterKey=key;
     const group=document.createElement('optgroup');group.label='Show one home';
     for(const m of models)group.append(new Option(m.name,'plan:'+m.id));
     menu.replaceChildren(new Option('Offered plans','offers'),group,new Option('House types','types'));
    }
    if(!models.some(m=>m.id===focusPlan))focusPlan='';
    if(showOffers&&focusPlan)available={...available,rows:available.focus(focusPlan)};
   }
   menu.value=showOffers&&available?(focusPlan?'plan:'+focusPlan:'offers'):'types';
   return showOffers&&available||null;
 }
 const reviewTypes=()=>offered?offerGroups:groups;
 const groupOf=row=>!offered?reviewGroup(row):row?.priority?.length?(row.status==='tight'?'tight':row.status==='empty'?'empty':'review'):null;
 $('acMapMode').onchange=()=>{
   const value=$('acMapMode').value;
   showOffers=value!=='types';focusPlan=value.startsWith('plan:')?value.slice(5):'';
   mapKey=queueKey=groupKey=listSignature='';schedule();
 };
 let rasterKey='',mapKey='',mapImage=null,mapSheet=null,fitSignature=null,rasterGeneration=0,legendSignature='',listSignature='';
 const snapshot=()=>({p:host.project(),s:host.sheet()});
 function showsMap(){return page==='home';}
 function schedule(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;render();});}
 function setStatus(text,warning=false){
   const notice=$('acNotice');clearTimeout(noticeTimer);
   const show=page==='home'&&(warning||notice.dataset.saving==='yes');
   notice.hidden=!show;notice.querySelector('span').textContent=text;notice.dataset.warning=String(warning);$('acManageSave').hidden=!warning;
   if(show&&!warning&&!text.includes('Saving changes')){
     delete notice.dataset.saving;noticeTimer=setTimeout(()=>{notice.hidden=true;},3200);
   }
 }
 let closeCapacity=null;
 function showPage(next){
   if(next!=='lot')syncLot(false);
   if(closeCapacity){closeCapacity();closeCapacity=null;}
   $('acCapacity').hidden=next!=='capacity';
   $('acCustom').hidden=!['custom','community','lotqty'].includes(next);
   $('acCustom').setAttribute('aria-label',next==='lotqty'?'Lot quantities':next==='community'?'Community fit':'Custom lot fits');
   page=next;document.body.dataset.acornPage=next;host.pageChanged?.(next);
   $('acHome').hidden=page!=='home';$('acDirectory').hidden=!['projects','sheets'].includes(page);
   for(const el of $('acRail').querySelectorAll('[data-route]')){
     if(el.dataset.route===page)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');
   }
   $('acWorkspaceTitle').textContent=({lot:'Lot fit',catalog:'House types',lotqty:'Lot quantities',quantity:'Quantities'})[page]||'AcornDoor';
   $('acWorkspaceProject').textContent=host.project().name;
   $('acDirTitle').textContent=page==='projects'?'Projects':'Plan sheets';
   $('acSheetList').hidden=page!=='sheets';
   $('acNotice').hidden=true;
   if(page==='home'&&$('saveStatus').parentElement.dataset.state==='warning')setStatus($('saveStatus').textContent,true);
   window.scrollTo(0,0);schedule();
   if(next==='capacity')closeCapacity=capWorkspace($('acCapacity'),host,()=>navigate('home'),async row=>{
     if(!host.editable()||page!=='capacity')return;
     const project=host.project(),sheet=project.sheets[row.sheetIndex];
     if(sheet!==host.sheet())await host.showSheet(row.sheetIndex);
     if(page==='capacity'&&host.project()===project&&sheet===host.sheet())openLot(row.lotIndex);
   });
 }
 async function navigate(next){
   if(!host.editable()){
     if(host.loading())pendingPage=next;
     return;
   }
   if(['custom','community','lotqty'].includes(page)&&(next===page||!host.canLeaveCustom()))return;
   pendingPage=null;if(!host.commitCatalog())return;
   if(editing)finish();
   if(next==='home'){
     showPage('home');await host.overall();schedule();return;
   }
   if(next==='projects'||next==='sheets'||next==='custom'||next==='community'||next==='lotqty'||next==='capacity'){showPage(next);return;}
   const follow=next==='lot'&&['custom','community','lotqty','capacity'].includes(page);
   showPage(next);
   if(next==='catalog')$('plansMode').click();
   else{await host.openTask(next,follow);host.paint();}
 }
 for(const el of app.querySelectorAll('[data-route]'))el.onclick=()=>navigate(el.dataset.route);
 $('acExit').onclick=host.back;
 $('acSales').onclick=()=>host.openSales('sales');
 $('acBatch').onclick=()=>host.openSales('batch');
 $('acManageSave').onclick=()=>navigate('projects');
 function reset(){
   turn.sync(null);editing=false;lastProject=host.project();layout=normalized(lastProject.homeLayout);
   offered=null;showOffers=true;focusPlan='';rosterKey='';$('acMapMode').replaceChildren(new Option('Offered plans','offers'),new Option('House types','types'));activeReview=null;$('acReviewDialog').close();
   mapKey='';groupKey='';legendSignature='';listSignature='';planRows=[];entry=null;
   showPage('home');applyLayout();
 }
 function finish(){
   const p=host.project(),changed=JSON.stringify(layout)!==JSON.stringify(normalized(p.homeLayout));
   editing=false;applyLayout();render();
   if(changed){$('acNotice').dataset.saving='yes';host.saveLayout(normalized(layout));}
 }
 $('acCustomize').onclick=()=>{
   if(!host.editable())return;
   if(editing)finish();else{editing=true;$('acLocation').value=layout.location||(typeof host.project().location==='string'?host.project().location:'');applyLayout();}
   schedule();
 };
 function applyLayout(){
   const board=$('acBoard'),cards=$('acCards');board.dataset.size=layout.size;
   board.dataset.editing=String(editing);
   $('acLocationLabel').hidden=!editing;
   const first=layout.order[0]==='queue'?$('acQueue'):$('acMix');
   if(cards.firstElementChild!==first)cards.prepend(first);
   $('acSizes').hidden=!editing;$('acCode').hidden=editing||!host.sheet();
   for(const el of $('acSizes').children)el.setAttribute('aria-pressed',String(el.dataset.size===layout.size));
   const btn=$('acCustomize');btn.innerHTML=icon(editing?'check':'adjust')+(editing?'Done':'Customize');btn.setAttribute('aria-pressed',String(editing));
   for(const el of cards.querySelectorAll('[data-handle]'))el.hidden=!editing;
   mapKey='';schedule();
 }
 $('acLocation').oninput=e=>{layout.location=e.target.value;};
 $('acSizes').onclick=e=>{const size=e.target.closest('button')?.dataset.size;if(size&&editing){layout.size=size;applyLayout();}};
 function swap(){
   if(!editing)return;
   const cards=Array.from($('acCards').children),positions=cards.map(card=>card.getBoundingClientRect());
   layout.order.reverse();applyLayout();
   if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
     cards.forEach((card,i)=>{
       const next=card.getBoundingClientRect(),dx=positions[i].left-next.left,dy=positions[i].top-next.top;
       card.animate?.([{transform:'translate('+dx+'px,'+dy+'px)'},{transform:'none'}],{duration:170,easing:'ease-out'});
     });
   }
 }
 for(const btn of $('acCards').querySelectorAll('[data-handle]')){
   let drag=null,ignoreClick=false;
   btn.onclick=()=>{if(!ignoreClick)swap();ignoreClick=false;};
   btn.onpointerdown=e=>{if(e.button!==0)return;ignoreClick=false;drag={id:e.pointerId,x:e.clientX,y:e.clientY};btn.setPointerCapture(e.pointerId);};
   const card=btn.closest('[data-card]');
   btn.onpointermove=e=>{
     if(drag?.id!==e.pointerId)return;
     const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
     if(Math.hypot(dx,dy)>6)drag.moved=true;
     if(drag.moved){card.classList.add('ac-moving');card.style.transform='translate('+dx+'px,'+dy+'px)';}
   };
   function drop(e,cancel=false){
     if(drag?.id!==e.pointerId)return;
     const moved=drag.moved;drag=null;card.classList.remove('ac-moving');card.style.transform='';
     if(moved){ignoreClick=true;
       const other=Array.from($('acCards').children).find(el=>el!==card).getBoundingClientRect();
       if(!cancel&&e.clientX>=other.left&&e.clientX<=other.right&&e.clientY>=other.top&&e.clientY<=other.bottom)swap();
     }
   }
   btn.onpointerup=e=>drop(e);btn.onpointercancel=e=>drop(e,true);
 }
 function openLot(i){
   if(editing||!host.editable()||!host.sheet()?.lots?.[i])return;
   $('acReviewDialog').close();showPage('lot');host.openLot(i);
 }
 // The dashboard opens the offer review. The Lot fit map and studio retain their
 // own editing route, including when yard edges still need to be confirmed.
 function inspect(i){
   if(editing||!host.editable()||!host.sheet()?.lots?.[i])return;
   if(page==='home'&&offered&&host.reviewOffered&&mapSheet===host.sheet()){
     $('acReviewDialog').close();host.reviewOffered(i,planRows[i]?.option);return;
   }
   openLot(i);
 }
 $('acParcels').onclick=e=>{const hit=e.target.closest('[data-lot]');if(hit)inspect(Number(hit.dataset.lot));};
 $('acParcels').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){const hit=e.target.closest('[data-lot]');if(hit){e.preventDefault();inspect(Number(hit.dataset.lot));}}};
 $('acContinue').onclick=async()=>{
   const target=entry,project=host.project(),s=project.sheets[target?.sheet],lot=s?.lots?.[target?.lot];
   if(!lot)return;
   if(s!==host.sheet())await host.showSheet(target.sheet);
   if(page==='home'&&project===host.project()&&host.sheet()===s&&s.lots[target.lot]===lot)openLot(target.lot);
 };
 $('acStats').onclick=()=>navigate('lot');
 $('acCloseReview').onclick=()=>$('acReviewDialog').close();
 $('acReviewDialog').addEventListener('close',()=>{activeReview=null;listSignature='';});
 function reviewList(){
   if(!activeReview)return;
   const list=reviewSets.get(activeReview)||[],s=host.sheet();
   const key=JSON.stringify([activeReview,list.map(i=>[i,s?.lots[i]?.name,planRows[i]?.house?.label,planRows[i]?.priority])]);
   if(key===listSignature)return;listSignature=key;
   const title=reviewTypes().find(g=>g[0]===activeReview);
   if(!title){$('acReviewDialog').close();return;}
   $('acReviewTitle').textContent=title[1];
   $('acReviewList').replaceChildren(...list.map(i=>{
     const li=document.createElement('li'),btn=document.createElement('button'),desc=document.createElement('small');
     const row=planRows[i];btn.textContent=s.lots[i].name+(row.house?' · '+nameOf(row.house.label):'');
     desc.textContent=row.priority.join(' · ');btn.append(desc);btn.onclick=()=>inspect(i);li.append(btn);return li;
   }));
 }
 function summaries(models,s,rows,phase){
   const counts=new Map(models.map((m,i)=>[m.id,{label:nameOf(m.name),n:0,color:palette[i%palette.length]}])
    .filter(([id])=>!offered||!focusPlan||id===focusPlan));
   $('acMix').querySelector('h2').textContent=offered&&focusPlan?'Selected home':'House mix';
   reviewSets=new Map(reviewTypes().map(([k])=>[k,[]]));
   let homes=0;
   rows.forEach((r,i)=>{
     const h=r?.house;
     if(h){const key=h.id??('local:'+h.label);homes++;if(!counts.has(key))counts.set(key,{label:nameOf(h.label),n:0,color:h.label==='Custom'?'#4661bb':'#819aa3'});counts.get(key).n++;}
     const group=groupOf(r);if(group)reviewSets.get(group).push(i);
   });
   const values=[...counts.values()].sort((a,b)=>b.n-a.n),sig=JSON.stringify(values);
   if(sig!==legendSignature){
     legendSignature=sig;
     $('acLegend').replaceChildren(...values.map(v=>{
       const li=document.createElement('li'),dot=document.createElement('i'),n=document.createElement('b');dot.style.background=v.color;n.textContent=v.n;
       li.append(dot,document.createTextNode(v.label),n);return li;
     }));
     $('acBar').replaceChildren(...values.filter(v=>v.n).map(v=>{const part=document.createElement('i');part.style.flex=v.n;part.style.background=v.color;return part;}));
   }
   const listed=[...reviewSets.values()].flat(),total=listed.length;
   const displayGroups=reviewTypes().filter(([k])=>k!=='other'||reviewSets.get(k).length);
   const gkey=JSON.stringify(displayGroups.map(([k,label])=>[k,label,reviewSets.get(k).length,editing]));
   if(gkey!==groupKey){
     groupKey=gkey;$('acGroups').replaceChildren(...displayGroups.map(([k,label])=>{
       const b=document.createElement('button'),n=document.createElement('b');n.textContent=reviewSets.get(k).length;b.dataset.group=k;
       b.append(document.createTextNode(label),n);b.disabled=editing||!Number(n.textContent);
       b.onclick=()=>{activeReview=k;reviewList();$('acReviewDialog').showModal();};return b;
     }));
   }
   reviewList();$('acReviews').textContent=total;$('acReviewUnit').textContent=total===1?'lot to review':'lots to review';$('acHomes').textContent=homes;
   const lots=s?.lots||[],busy=lots.length&&s.scale&&phase!=='done'&&phase!=='error';
   $('acStats').textContent=lots.length?numberLabel(lots.length,'lot')+' · '+numberLabel(homes,'home')+(busy?' · Checking…':phase==='error'?' · Check interrupted':''):'Open Lot fit';
   $('acOfferKey').hidden=!offered||phase!=='done';
   $('acHomeUnit').textContent=homes===1?'house preview':'house previews';
   if(offered){
     const ready=phase==='done';
     if(ready){
       const n=rows.filter(approved).length;
       $('acApproved').textContent=numberLabel(n,'lot')+' approved';
       $('acOfferHint').textContent=focusPlan?'Tap a lot to check this home.':'Tap a lot to review its options.';
     }else{
       const text=phase==='error'?'Check interrupted':offered.progress||'Checking offered plans…';
       $('acHomes').textContent=$('acReviews').textContent='–';
       $('acHomeUnit').textContent=text;
       $('acReviewUnit').textContent=phase==='error'?'Open Community fit to review plans.':'Checking lots…';
       $('acStats').textContent=numberLabel(lots.length,'lot')+' · '+(phase==='error'?'Check interrupted':'Checking…');
     }
   }
   const p=host.project(),last=host.recent(),lastSheet=p.sheets[last?.sheet],recent=lastSheet?.lots?.[last?.lot];
   const valid=recent&&(!last.name||recent.name===last.name);
   const i=valid?last.lot:(listed[0]??(lots.length?0:-1));
   entry=i>=0?{sheet:valid?last.sheet:p.sheets.indexOf(s),lot:i}:null;
   const target=valid?recent:lots[i],house=entry&&p.sheets[entry.sheet]===s?rows[i]?.house:null;
   $('acContinue').querySelector('b').textContent=valid?'Continue lot review':'Start lot review';
   $('acContinueLine').textContent=target?[target.name,house&&nameOf(house.label),house&&house.width+' × '+house.depth+' ft'].filter(Boolean).join(' · '):'Add lot boundaries to the plan to begin.';
   $('acContinue').disabled=editing||!entry;$('acStats').disabled=editing;
   return counts;
 }
 // Keep one registered PDF and one set of accessible parcel hit targets. Only
 // the overview presentation changes. Selecting a lot still enters the studio.
 function setTools(value){
   tools=value;
   document.body.toggleAttribute('data-lo-tools',tools);
   $('loTools').setAttribute('aria-expanded',String(tools));
   $('loTools').querySelector('span').textContent=tools?'Back to map':'Plan tools';
   $('loBoard').hidden=tools;
 }
 function syncLot(active){
   const s=host.sheet();
   const show=!!(active&&page==='lot'&&s?.lots?.length&&s.scale&&host.shape());
   if(show!==lo){
     lo=show;
     document.body.toggleAttribute('data-lo-overview',lo);
     $('loOverview').hidden=!lo;setTools(false);
     if(lo){
       $('loMapSlot').append($('acPlan'));
       if(s!==lastLotSheet){lastLotSheet=s;allLots=false;queueKey=pickerKey='';}
       window.scrollTo(0,0);
     }else $('acBoard').prepend($('acPlan'));
     turn.sync(null);mapKey=rasterKey='';
   }
   if(lo)schedule();
   return lo&&!tools;
 }
 $('loTools').onclick=()=>{
   if(!host.editable())return;
   setTools(!tools);
   if(tools)host.reflow();else host.paint();
   schedule();window.scrollTo(0,0);
 };
 $('loSelect').onchange=()=>{
   const i=Number($('loSelect').value);$('loSelect').value='-1';
   if(i>=0)openLot(i);
 };
 for(const all of [true,false])$(all?'loAll':'loReview').onclick=()=>{
   if(allLots===all)return;
   allLots=all;schedule();
 };
 function lotPanel(s,rows,counts,phase){
   const lots=s.lots,review=[...reviewSets.values()].flat(),homes=rows.filter(r=>r?.house).length;
   const nameKey=JSON.stringify(lots.map(l=>l.name));
   $('loCrumb').textContent=host.project().name||'Project home';
   $('loSelect').disabled=$('loTools').disabled=!host.editable();
   if(nameKey!==pickerKey){
     pickerKey=nameKey;
     $('loSelect').replaceChildren(new Option('Go to lot…',-1),...lots.map((l,i)=>new Option(l.name,i)));
   }
   const complete=phase==='done',pending=phase==='error'?'Check interrupted':offered?.progress||'Checking placements…';
   const preliminary=s?.pdfIntake?.preliminary;
   const delta=preliminary?.coverAcres?Math.round(preliminary.outlineArea-preliminary.coverAcres*43560):0;
   const badge=preliminary?.held?.length?'Preliminary · Held '+preliminary.held.slice(0,4).join(', ')+(preliminary.held.length>4?'…':'')+' · ':preliminary?'Preliminary · '+(delta?Math.abs(delta).toLocaleString('en-US')+' sq ft '+(delta>0?'above':'below')+' cover at import · ':'Check plat · '):'';
   $('loSummary').textContent=badge+[numberLabel(lots.length,'lot'),offered&&!complete?'':numberLabel(homes,'house preview'),complete?review.length+' to review':pending].filter(Boolean).join(' · ');
   const mode=allLots||(!review.length&&complete);
   $('loReview').textContent='Review ('+review.length+')';
   $('loReview').disabled=complete&&!review.length;
   $('loReview').setAttribute('aria-pressed',String(!mode));
   $('loAll').textContent='All lots ('+lots.length+')';
   $('loAll').setAttribute('aria-pressed',String(mode));
   const key=JSON.stringify([mode,nameKey,phase,!!offered,[...counts.values()],rows.map(r=>[r?.house?.label,r?.house?.width,r?.house?.depth,r?.status,r?.priority,groupOf(r)])]);
   if(key===queueKey)return;
   queueKey=key;
   const legend=$('loLegend');legend.replaceChildren();
   for(const [id,c] of counts){
     const h=rows.find(r=>r?.house&&(r.house.id??('local:'+r.house.label))===id)?.house;
     if(!h)continue;
     const item=document.createElement('span'),dot=document.createElement('i'),size=document.createElement('small');
     dot.style.background=c.color;size.textContent=h.width+' × '+h.depth+' ft';
     item.append(dot,document.createTextNode(c.label));if(!offered)item.append(size);legend.append(item);
   }
   if(offered&&rows.some(approved)){
     const item=document.createElement('span');item.innerHTML=icon('check');item.className='ac-sales-key';
     item.append(document.createTextNode('Approved'));legend.append(item);
   }
   if(review.length){
     const item=document.createElement('span'),dot=document.createElement('i');
     dot.className='lo-warn';item.append(dot,document.createTextNode('Review'));legend.append(item);
   }
   const queue=$('loQueue'),frag=document.createDocumentFragment();
   const indices=mode?lots.map((l,i)=>i):review;
   if(!indices.length)frag.append(document.createTextNode(pending));
   for(const i of indices){
     const row=rows[i],h=row?.house,type=groupOf(row),button=document.createElement('button');
     const line=document.createElement('span'),name=document.createElement('b'),tag=document.createElement('small');
     button.type='button';button.dataset.index=i;button.onclick=()=>openLot(i);
     name.textContent=lots[i].name;
     tag.textContent=h?nameOf(h.label)+' · '+h.width+' × '+h.depth+' ft':(row?'No automatic fit':pending);
     if(offered)tag.textContent=[h&&nameOf(h.label),offerState[row?.status]||pending].filter(Boolean).join(' · ');
     if(type){
       button.className='lo-flag';
       if(!offered&&h)tag.textContent=type==='larger'?'Larger house to review':'Check placement';
       button.title=row.priority.join(' · ');
     }
     line.append(name,tag);button.innerHTML=icon('next');button.prepend(line);frag.append(button);
   }
   queue.replaceChildren(frag);queue.scrollTop=0;
 }
 function lotNumber(g,lot,h,unit,width){
   const points=lot.points;
   let x=0,y=0,area=0;
   for(let i=0;i<points.length;i++){
     const [a,b]=points[i],[c,d]=points[(i+1)%points.length],cross=a*d-b*c;
     area+=cross;x+=(a+c)*cross;y+=(b+d)*cross;
   }
   const center=h?.home?.center||(area?[x/(3*area),y/(3*area)]:points[0]);
   if(!center)return;
   const name=String(lot.name||'').replace(/^Lot\s*/i,'');
   const size=Math.min(14,Math.max(7,width/72,h?.parts&&h.width/(unit*host.sheet().scale)>65?14:0))*unit;
   if(name.length>6)return;
   const model=h?.parts&&nameOf(h.label).split(' · ')[0];
   const room=model&&Math.min(h.width,h.depth)/(host.sheet().scale*unit);
   if(model&&room>=Math.max(82,model.length*9+12)){
     mark(g,'text',{x:center[0],y:center[1]-size*1.18,'text-anchor':'middle','font-size':size*.94,'font-weight':700,
       fill:'#182e45',stroke:'#fff','stroke-width':size*.16,'stroke-linejoin':'round','paint-order':'stroke',
       'pointer-events':'none','aria-hidden':'true'},model);
   }
   mark(g,'text',{x:center[0],y:center[1],dy:'.35em','text-anchor':'middle','font-size':size,'font-weight':740,
     fill:'#182e45',stroke:'#fffffa','stroke-width':size*.22,'stroke-linejoin':'round','paint-order':'stroke',
     'pointer-events':'none','aria-hidden':'true'},name);
 }
 function showFoundation(g,h,unit,fill){
   // Retain the solver's sheet coordinates for the actual hand and porch.
   // Overlay the garage on the body even when the rectangles overlap.
   const weight={body:0,extra:1,garage:2,porch:3};
   const parts=[...h.parts].sort((a,b)=>(weight[a.kind]??1)-(weight[b.kind]??1));
   for(const {kind,points} of parts){
     const other=kind==='garage'||kind==='porch';
     mark(g,'polygon',{'data-part':kind,points,fill:other?(kind==='garage'?'#c9dae9':'#f6e4bd'):fill,
       'fill-opacity':other ? .96:.90,stroke:'#385660','stroke-width':.64*unit,'stroke-linejoin':'round'});
   }
 }
 function stampLot(g,lot,ready,unit){
   const [ax,ay]=lot.points[0],n=lot.points.length;
   const [mx,my]=lot.points.reduce(([u,v],[x,y])=>[u+x/n,v+y/n],[0,0]);
   const x=ax+(mx-ax)*.24,y=ay+(my-ay)*.24,r=ready?4.6:2.8;
   const pin=mark(g,'g',{transform:'translate('+x+' '+y+') scale('+unit+')','pointer-events':'none','aria-hidden':'true'});
   mark(pin,'circle',{cx:0,cy:0,r,fill:ready?'#176955':'#bd6b15',stroke:'white','stroke-width':.9});
   if(ready)mark(pin,'path',{d:'M-2.1 0l1.5 1.55 2.9-3.1',fill:'none',stroke:'white','stroke-width':1.3,'stroke-linecap':'round','stroke-linejoin':'round'});
 }
 function drawMap(s,shape,rows,counts,signature,phase){
   const stage=$('acMap'),svg=$('acParcels'),canvas=$('acBasemap'),width=stage.clientWidth,height=stage.clientHeight;
   if(!width||!height)return;
   turn.sync(shape&&!editing?s:null);
   if(!shape||!s){
     svg.replaceChildren();canvas.hidden=true;rasterKey=null;mapKey='';return;
   }
   const lots=s.lots||[],factor=Math.min(devicePixelRatio||1,2);
   const dimensions=[width,height,factor,lots.length,lo,s.lotLinesVisible].join('|');
   if(mapSheet!==s||mapImage!==shape||fitSignature!==signature||rasterKey!==dimensions){
     mapSheet=s;mapImage=shape;mapKey='';fitSignature=signature;rasterKey=dimensions;rasterGeneration++;
     let left=shape.w,top=shape.h,right=0,bottom=0;
     for(const lot of lots)for(const [x,y] of lot.points){left=Math.min(x,left);right=Math.max(x,right);top=Math.min(y,top);bottom=Math.max(y,bottom);}
     if(!lots.length){left=top=0;right=shape.w;bottom=shape.h;}
     const padding=lo?(width<500?13:22):width<450?24:35;
     const units=Math.max((right-left)/Math.max(1,width-padding*2),(bottom-top)/Math.max(1,height-130),.001);
     const w=units*width,h=units*height,x=(right+left-w)/2,y=(bottom+top-h)/2;
     svg.setAttribute('viewBox',[x,y,w,h].join(' '));
     canvas.hidden=false;canvas.width=Math.round(width*factor);canvas.height=Math.round(height*factor);
     // A tablet can drop a large canvas under memory pressure. Parcel
     // geometry and selection work even when the raster is unavailable.
     let ink,mask;
     try{
       const ctx=canvas.getContext('2d');
       ctx.fillStyle=lots.length?'#d2e2d4':'#f7f8f4';ctx.fillRect(0,0,canvas.width,canvas.height);
       if(lots.length){
         ctx.save();ctx.scale(factor/units,factor/units);ctx.translate(-x,-y);
         ctx.beginPath();
         for(const lot of lots){
           lot.points.forEach(([px,py],i)=>i?ctx.lineTo(px,py):ctx.moveTo(px,py));ctx.closePath();
         }
         ctx.fillStyle='#f4f2e4';ctx.strokeStyle='#f4f2e4';ctx.lineWidth=10*units;
         ctx.shadowColor='#f3f1de';ctx.shadowBlur=18*factor;ctx.fill();ctx.stroke();ctx.restore();
       }
       // Soften distant sheet margins while keeping streets beside the parcels readable.
       ink=document.createElement('canvas');ink.width=canvas.width;ink.height=canvas.height;
       const image=ink.getContext('2d');
       image.drawImage(host.canvas,-x/units*factor,-y/units*factor,shape.w/units*factor,shape.h/units*factor);
       if(lots.length){
         mask=document.createElement('canvas');mask.width=width;mask.height=height;
         const wash=mask.getContext('2d');wash.fillStyle='rgba(255,255,255,.12)';wash.fillRect(0,0,width,height);
         wash.scale(1/units,1/units);wash.translate(-x,-y);wash.beginPath();
         for(const lot of lots){
           lot.points.forEach(([px,py],i)=>i?wash.lineTo(px,py):wash.moveTo(px,py));wash.closePath();
         }
         wash.fillStyle=wash.strokeStyle='#fff';wash.lineJoin='round';wash.lineWidth=9*units;
         wash.shadowColor='#fff';wash.shadowBlur=16;wash.fill();wash.stroke();
         image.globalCompositeOperation='destination-in';image.drawImage(mask,0,0,ink.width,ink.height);
       }
       ctx.globalCompositeOperation='multiply';ctx.globalAlpha=lots.length?(lo ? .75:.39):.84;
       ctx.drawImage(ink,0,0);
     }catch(error){
       canvas.hidden=true;
       console.warn('Plan image unavailable. Keeping parcel outlines.',error);
     }finally{
       if(ink)ink.width=ink.height=1;
       if(mask)mask.width=mask.height=1;
     }
   }
   // The worker may return a different orientation in its final neighborhood pass.
   const key=[rasterGeneration,phase,!!offered,rows.filter(r=>r?.rings?.length).length,rows.filter(r=>r?.complete).length,editing].join('|');
   if(mapKey===key)return;mapKey=key;
   const selected=svg.contains(document.activeElement)?document.activeElement?.dataset?.lot:null;
   const unit=svg.viewBox.baseVal.width/width,layer=document.createDocumentFragment();
   for(const [i,lot] of lots.entries()){
     const row=rows[i],h=row?.house,fill=counts.get(h?.id??('local:'+h?.label))?.color||'#819aa3';
     const state=offered&&offerState[row?.status];
     const g=mark(layer,'g',{'data-lot':i,role:'button',tabindex:editing?-1:0,'aria-label':lot.name+(h?' · '+nameOf(h.label)+' · '+h.width+' × '+h.depth+' ft':'')+(state?' · '+state:'')});
     if(state)g.dataset.offer=row.status;
     mark(g,'title',{},g.getAttribute('aria-label'));
     mark(g,'polygon',{points:lot.points.map(p=>p.join(',')).join(' '),fill:lo&&row?.priority?.length?'#ffedc9':'#f3f3e7','fill-opacity':.87,stroke:lo?'#768f84':'#8a9c8e','stroke-width':(lo ? .95:.65)*unit,'stroke-opacity':lo ? .94:.65});
     if(!lo||s.lotLinesVisible!==false)for(const ring of row?.rings||[])mark(g,'polygon',{points:ring,fill:'#e4eddf','fill-opacity':.35,stroke:'#76957c','stroke-width':.65*unit,...(row.preliminary?{'stroke-dasharray':2*unit+' '+unit}:{})});
     if(h?.parts)showFoundation(g,h,unit,fill);
     else if(h){
       mark(g,'polygon',{points:h.points,fill,'fill-opacity':.85,stroke:'#46656a','stroke-width':.65*unit});
       if(!lo&&h.home)sizeLabel(g,h.home,s.scale,unit);
     }
     if(lo||offered)lotNumber(g,lot,h,unit,width);
     if(offered&&(approved(row)||row?.priority?.length))stampLot(g,lot,approved(row),unit);
     else if(row?.priority?.length){const [cx,cy]=lot.points[0];mark(g,'circle',{cx,cy,r:(lo?3.4:2.4)*unit,fill:lo?'#bd6b15':'#a76727',stroke:'#fff','stroke-width':.7*unit});}
   }
   svg.replaceChildren(layer);
   if(selected!=null)svg.querySelector('[data-lot="'+selected+'"]')?.focus({preventScroll:true});
 }
 function render(){
   if(pendingPage&&host.editable()){
     const next=pendingPage;pendingPage=null;navigate(next);return;
   }
   const {p,s}=snapshot();if(lastProject!==p){reset();return;}
   const models=modelsOf(p);$('acSheetCount').textContent=p.sheets.length;$('acModelCount').textContent=models.length;
   if(lo){
     if(!s||!host.shape())return;
     if(tools){$('loTools').disabled=!host.editable();return;}
   }else if(!showsMap())return;
   const opening=host.opening();
   const title=p.name||opening||'Project home';$('acTitle').textContent=title;
   const place=layout.location||(typeof p.location==='string'?p.location.trim():null);
   $('acSubtitle').textContent=editing?'Drag the cards or tap a grip to swap their order.':place||[p.sheets.length?numberLabel(p.sheets.length,'plan sheet'):'',p.sources.length?numberLabel(p.sources.length,'plan file'):''].filter(Boolean).join(' · ')||(opening?'Opening your saved community…':'Create a community or open a saved project.');
   if(!editing&&s?.pdfIntake?.preliminary)$('acSubtitle').textContent+=' · Preliminary lot lines · Check plat';
   const check=$('pcHomeNote'),notice=!editing&&!opening&&host.planNotice?.();
   check.hidden=!notice;
   if(notice){
    check.querySelector('strong').textContent=notice.title;
    check.querySelector('span').textContent=notice.detail;
    check.classList.toggle('warn',notice.warn);
    $('pcHomeGo').disabled=!host.editable();
   }
   $('acCustomize').disabled=!host.editable();
   const hasLots=p.sheets.some(sheet=>sheet.lots?.length);
   for(const id of ['acSales','acBatch']){
    $(id).hidden=editing||!hasLots;
    $(id).disabled=!!opening||!host.editable();
   }
   $('acCode').hidden=editing||!s;$('acCode').textContent=s?.pdfIntake?.code||s&&'Sheet '+s.page||'';
   const shape=host.shape(),available=shape&&s&&host.offeredOverview?.(s);
   offered=mapMode(available);
   $('acMapChoice').hidden=!available||editing;
   $('acPlanTitle').hidden=!!available&&!editing;
   const result=offered||host.overview(shape?s:null);
   planRows=result?.rows||[];
   const counts=summaries(offered?.models||models,s,planRows,result?.phase);
   if(offered){
     planRows=planRows.map(r=>r?.house?{...r,house:{...r.house,color:counts.get(r.house.id)?.color}}:r);
   }
   const empty=$('acEmpty');empty.hidden=!!s;
   if(!s&&!empty.childElementCount){
     const title=document.createElement('strong'),action=document.createElement('button');title.textContent='Add a community plan';
     action.textContent='Upload plans';action.onclick=()=>$('add').click();empty.append(title,action);
   }
   if(!s){
     empty.firstElementChild.textContent=opening?'Opening community plan…':'Add a community plan';
     empty.lastElementChild.hidden=!!opening;
     if(opening){$('acHomes').textContent='–';$('acReviews').textContent='–';$('acStats').hidden=true;}
   }
   $('acStats').hidden=!!opening&&!s;
   if(lo)lotPanel(s,planRows,counts,result?.phase);
   drawMap(s,shape,planRows,counts,result?.signature,result?.phase);
 }
 new ResizeObserver(()=>{if(showsMap()||lo)schedule();}).observe($('acMap'));
 // Commands inside the established workspaces can also change task.
 for(const [id,next] of [['managePlans','catalog'],['lotMode','lot'],['quantMode','quantity'],['plansMode','catalog']]){
   $(id).addEventListener('click',()=>{if(!showsMap()&&!$(id).disabled&&!$('catalogPage').hidden&&next==='catalog')showPage('catalog');});
 }
 const routeObserver=new MutationObserver(()=>{
   if(['lot','catalog','quantity'].includes(page)){
     const actual=!$('catalogPage').hidden?'catalog':$('lotMode').getAttribute('aria-pressed')==='true'?'lot':'quantity';
     if(actual!==page)showPage(actual);
   }
 });
 routeObserver.observe($('catalogPage'),{attributes:true,attributeFilter:['hidden']});
 reset();return {reset,schedule,openLot,inspect,syncLot,homeView:turn.pose,lotPreviews(s){
   return (showsMap()||(lo&&!tools))&&!editing&&host.sheet()===s&&mapSheet===s?planRows:null;
 },navigate,outsideWorkspace:()=>['home','sheets','projects','custom','community','lotqty','capacity'].includes(page),setStatus};
}

// Orient the primary street front down without mirroring the lot. All geometry
// shares one projection, including the graphic scale and the existing contour.
function capDiagram(lot,scale,result,api){
 const ps=lot?.points;
 const valid=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
 if(!Array.isArray(ps)||ps.length<3||!ps.every(valid)||!Array.isArray(lot.roles)||lot.roles.length!==ps.length)return '';
 const W=420,H=394,n=ps.length;
 const hasScale=Number.isFinite(scale)&&scale>0;
 const home=hasScale&&result?.home;
 const show=home&&valid(home.center)&&[home.angle,home.width,home.depth].every(Number.isFinite)&&home.width>0&&home.depth>0;
 const front=api.frontDirection(lot);
 const order=Math.sign(ps.reduce((sum,[x,y],i)=>{
  const [u,v]=ps[(i+1)%n];
  return sum+x*v-y*u;
 },0))||1;
 const c=front.indices.length?-order*front.chord[0]:1,s=front.indices.length?-order*front.chord[1]:0;
 const orient=([x,y])=>[x*c+y*s,y*c-x*s];
 const local=ps.map(orient),xs=local.map(p=>p[0]),ys=local.map(p=>p[1]);
 const l=Math.min(...xs),t=Math.min(...ys),r=Math.max(...xs),b=Math.max(...ys);
 const k=Math.min((W-72)/(r-l),(H-72)/(b-t));
 if(!(k>0&&Number.isFinite(k)))return '';
 const at=([x,y])=>[W/2+(x-(l+r)/2)*k,H/2+(y-(t+b)/2)*k];
 const project=p=>at(orient(p));
 const ring=local.map(at);
 const units=k/scale;
 const round=x=>+x.toFixed(2);
 const esc=v=>String(v).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
 const dim=show?round(home.width)+' × '+round(home.depth)+' ft':'';
 const desc=[lot.name,dim,front.indices.length?'Front at bottom':''].filter(Boolean).join(' · ');
 const ink='#263C56',blue='#39599F',muted='#53677F';
 const path=points=>points.map(p=>p.map(round).join(',')).join(' ');
 const point=(a,b,q=.5)=>[a[0]+q*(b[0]-a[0]),a[1]+q*(b[1]-a[1])];
 const line=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
 const neat=deg=>((deg+450)%180+180)%180-90;
 let out='<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="xMidYMid meet" role="img" aria-label="'+esc(desc)+'" font-family="inherit" stroke-linejoin="round"><title>'+esc(desc)+'</title>';
 function txt(x,y,label,size,weight,color,deg=0,spacing=0){
  out+='<text text-anchor="middle" transform="translate('+round(x)+' '+round(y)+') rotate('+round(deg)+')" y="'+round(.345*size)+'" font-size="'+round(size)+'" font-weight="'+weight+'" fill="'+color+'" letter-spacing="'+spacing+'">'+esc(label)+'</text>';
 }
 // The grid spacing and graphic scale both refer to measured feet on this sheet.
 out+='<rect width="420" height="394" fill="#EFF5F4"/>';
 const step=64/units,base=10**Math.floor(Math.log10(step)),len=(step>=5*base?5:step>=2*base?2:1)*base;
 const sw=len*units;
 if(hasScale&&sw>20&&sw<75){
  let grid='';
  for(let i=0;i<=W/sw+1;i++){
   for(const d of i?[1,-1]:[1])grid+='M'+round(W/2+d*i*sw/2)+' 0v'+H+'M0 '+round(H/2+d*i*sw/2)+'h'+W;
  }
  out+='<path d="'+grid+'" fill="none" stroke="#DBE7E5" stroke-width=".7"/>';
 }
 const primary=new Set(front.indices);
 const edges=ring.map((a,i)=>{
  const q=ring[(i+1)%n],role=lot.roles[i];
  return {a,q,role:role==='front'&&!primary.has(i)?'other':role,d:line(a,q)};
 });
 for(const e of edges)if(['front','other','street'].includes(e.role)){
  out+='<polyline points="'+path([e.a,e.q])+'" stroke="#DCE7F2" stroke-width="48" stroke-linecap="round"/>';
 }
 out+='<polygon points="'+path(ring)+'" fill="white"/>';
 if(hasScale&&lot.rules&&n<=400){
  const contours=api.contours(lot,scale);
  for(const poly of contours)if(poly.length>=3){
   out+='<polygon points="'+path(poly.map(project))+'" fill="#DDF3EC" stroke="#097B68" stroke-width="1.45" stroke-dasharray="4 3"/>';
  }
 }
 out+='<polygon points="'+path(ring)+'" fill="none" stroke="'+ink+'" stroke-width="1.85"/>';
 edges.forEach(({a:[x,y],role},i)=>{
  if(edges[(i+n-1)%n].role!==role)out+='<circle cx="'+round(x)+'" cy="'+round(y)+'" r="2.35" fill="white" stroke="'+ink+'" stroke-width="1.3"/>';
 });
 if(show){
  const corners=api.rect(home,scale).map(project);
  const angle=neat(home.angle-Math.atan2(s,c)*180/Math.PI);
  const [cx,cy]=project(home.center),bw=home.width*units,bh=home.depth*units;
  out+='<polygon points="'+path(corners)+'" fill="#CCDDF9" stroke="'+blue+'" stroke-width="1.65"/>';
  out+='<g transform="translate('+round(cx)+' '+round(cy)+') rotate('+round(angle)+')">';
  // Inset drafting marks stay inside the box, leaving its margins readable.
  if(bw>=62&&bh>=62){
   let marks='';
   for(const x of [-1,1])for(const y of [-1,1])marks+='M'+round(x*(bw/2-6))+' '+round(y*(bh/2-15))+'v'+y*9+'h'+(-x*9);
   out+='<path d="'+marks+'" fill="none" stroke="#7896CA" stroke-width="1.3"/>';
  }
  const fit=(a,max)=>Math.min(max,(bw-12)/[...a].reduce((w,ch)=>w+(' .'.includes(ch)?.29:ch==='×'?.74:/\d/.test(ch)?.65:.44),0));
  const sf=Math.round(home.width*home.depth).toLocaleString('en-US')+' SF';
  const size=fit(dim,16),sub=fit(sf,12.5),area=bh>=60&&sub>=11;
  if(size>=11.5&&bh>21){
   txt(0,area?-9:0,dim,size,730,'#17345F');
   if(area)txt(0,10,sf,sub,570,blue);
  }else if(bh>=41&&bw>23){
   const a=round(home.width)+'′',b='× '+round(home.depth)+'′',size=Math.max(5,Math.min(fit(a,14),fit(b,14)));
   const y=area&&bh>72?-10:0;
   txt(0,y-8,a,size,700,'#17345F');txt(0,y+8,b,size,700,'#17345F');
   if(y)txt(0,18,sf,sub,570,blue);
  }else if(size>4&&bh>8)txt(0,0,dim,Math.min(size,bh-3),730,'#17345F');
  out+='</g>';
 }
 const occupied=[];
 const clear=([a,b,c,d])=>a>4&&b>4&&c<W-4&&d<H-4&&!occupied.some(([x,y,z,v])=>a<z+3&&b<v+3&&c>x-3&&d>y-3);
 // Use actual edge runs rather than compass labels. Curved frontages often
 // comprise many short segments, so label the middle of the whole run.
 const groups=[];
 edges.forEach((edge,i)=>{
  if(edges[(i+n-1)%n].role===edge.role)return;
  const run=[];let j=i,length=0;
  do{
   const v=edges[j];if(v.d>0)run.push(v);length+=v.d;j=(j+1)%n;
  }while(j!==i&&edges[j].role===edge.role);
  if(run.length)groups.push({role:edge.role,run,length});
 });
 const labels={front:'FRONT',rear:'REAR',street:'STREET SIDE',other:'OTHER FRONT',a:'SIDE A',b:'SIDE B'};
 const drawn=new Set();
 for(const {role,run,length} of groups.sort((u,v)=>Number(v.role==='front')-Number(u.role==='front')||v.length-u.length)){
  if(drawn.has(role)||!Object.hasOwn(labels,role))continue;
  const label=labels[role],fs=role==='front'?12.5:11.5,tw=label.length*(fs*.76+.6);
  if(length<tw*.7&&role!=='front')continue;
  const choices=[];
  for(const fraction of [.5,.4,.6,.32,.68,.24,.76]){
   let d=fraction*length;
   let edge=run[0];
   for(const seg of run){if(d<=seg.d){edge=seg;break;}d-=seg.d;}
   const a=edge.a,q=edge.q,p=point(a,q,d/edge.d);
   const dx=(q[0]-a[0])/edge.d,dy=(q[1]-a[1])/edge.d;
   const x=p[0]+order*dy*13,y=p[1]-order*dx*13;
   const rad=Math.atan2(dy,dx),deg=neat(rad*180/Math.PI);
   const w=(tw*Math.abs(dx)+fs*Math.abs(dy))/2,h=(tw*Math.abs(dy)+fs*Math.abs(dx))/2;
   const bounds=[x-w,y-h,x+w,y+h];
   if(!clear(bounds))continue;
   if([-.5,-.25,0,.25,.5].some(j=>api.inside([x+tw*j*dx-order*dy*7,y+tw*j*dy+order*dx*7],ring)))continue;
   const penalty=Math.max(...run.flatMap(e=>[e.a,e.q]).map(([u,v])=>{
    const off=(u-p[0])*dx+(v-p[1])*dy;
    return Math.abs(off)>tw/2?0:Math.abs((u-p[0])*dy-(v-p[1])*dx);
   }));
   choices.push({x,y,deg,bounds,score:penalty+Math.abs(.5-fraction)*12});
  }
  if(!choices.length)continue;
  const {x,y,deg,bounds}=choices.sort((a,b)=>a.score-b.score)[0];
  txt(x,y,label,fs,role==='front'?750:620,role==='front'?ink:muted,deg,.75);
  occupied.push(bounds);drawn.add(role);
 }
 if(hasScale&&sw>20&&sw<75){
  for(const [x,y] of [[W-23-sw,25],[18,25],[W-23-sw,H-15],[18,H-15]]){
   if(!clear([x-8,y-19,x+sw+17,y+5]))continue;
   out+='<path d="M'+round(x)+' '+y+'h'+round(sw)+'v4H'+round(x)+'z" fill="white" stroke="'+ink+'" stroke-width="1"/><rect x="'+round(x)+'" y="'+y+'" width="'+round(sw/2)+'" height="4" fill="'+ink+'"/>';
   txt(x,y-8,'0',10.5,600,muted);txt(x+sw,y-8,+len.toPrecision(3)+' ft',10.5,600,muted);
   break;
  }
 }
 return out+'</svg>';
}

// Keep the viewBox tied to parcel boundaries so a new test never moves the map.
// A tinted parcel without a house represents a status, never an invented box.
function capMap(rows,results,selected,api,options={}){
 const esc=s=>String(s??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 const pt=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
 const fixed=options.width>0&&options.depth>0;
 let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
 const parcels=[];
 for(const {lot,id,scale} of rows){
  const ps=lot?.points;
  if(!Number.isInteger(id)||!Array.isArray(ps)||ps.length<3||!ps.every(pt))continue;
  let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
  for(const [x,y] of ps){x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1);}
  if(!(x1>x0&&y1>y0))continue;
  left=Math.min(left,x0);top=Math.min(top,y0);right=Math.max(right,x1);bottom=Math.max(bottom,y1);
  parcels.push({lot,id,scale,span:Math.min(x1-x0,y1-y0)});
 }
 if(!parcels.length)return '';
 const unit=Math.min(980/(right-left),1260/(bottom-top));
 if(!Number.isFinite(unit)||unit<=0)return '';
 const round=v=>Math.round(v*100)/100;
 const W=round((right-left)*unit+44),H=round((bottom-top)*unit+44);
 const loc=([x,y])=>[round((x-left)*unit+22),round((y-top)*unit+22)];
 const points=p=>p.map(t=>loc(t).join(',')).join(' ');
 const widths=parcels.map(r=>r.span*unit).sort((a,b)=>a-b);
 const fs=Math.max(4,Math.min(23,widths[Math.floor(widths.length/2)]*.305));
 const line=Math.min(1.35,fs*.095);
 function centroid(ps){
  const [u,v]=ps[0];let total=0,x=0,y=0;
  for(let i=1;i<ps.length-1;i++){
   const a=ps[i][0]-u,b=ps[i][1]-v,c=ps[i+1][0]-u,d=ps[i+1][1]-v;
   const k=a*d-b*c;total+=k;x+=(a+c)*k;y+=(b+d)*k;
  }
  const mid=total?[u+x/(3*total),v+y/(3*total)]:ps[0];
  if(api.inside(mid,ps))return mid;
  // On a concave parcel, use the widest interior interval on a scanline.
  let best=0,p=ps[0];
  for(const dy of [0,.1,-.1]){
   const Y=mid[1]+dy/unit,cross=[];
   ps.forEach(([x,y],i)=>{
    const [a,b]=ps[(i+1)%ps.length];
    if((y>Y)!==(b>Y))cross.push(x+(Y-y)*(a-x)/(b-y));
   });
   cross.sort((a,b)=>a-b);
   for(let i=1;i<cross.length;i+=2){
    const d=cross[i]-cross[i-1];if(d>best){best=d;p=[cross[i]-d/2,Y];}
   }
  }
  return p;
 }
 let svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+W+' '+H+'" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" role="group" aria-label="Lot capacity map" font-family="inherit" stroke-linejoin="round">';
 svg+='<rect width="'+W+'" height="'+H+'" fill="#E8F1EF"/>';
 let active='';
 for(const {lot,id,scale,span} of parcels){
  const r=results[id],h=r?.home,focus=id===selected;
  const fit=h&&scale>0&&Number.isFinite(scale)&&pt(h.center)&&[h.angle,h.width,h.depth].every(Number.isFinite)&&h.width>0&&h.depth>0;
  const issue=r?.issue||r?.limited||h&&!fit;
  const area=fit?h.width*h.depth:0;
  const shade=fixed||area>=3000?'#0B786A':area>=2400?'#3F64A4':'#7463A6';
  const fill=fit?'#FFFFFC':issue?'#D9E0ED':r?.noFit?'#F5D9B8':'#F4F6F8';
  const name=String(lot.name||'Lot '+(id+1));
  const label=name.replace(/^\s*lot\s*#?\s*/i,'').trim()||String(id+1);
  const status=fit?h.width+' × '+h.depth+' ft · '+Math.round(area).toLocaleString('en-US')+' SF'+(issue?' · Needs review':''):issue?'Needs review':r?.noFit?'No box found':'Checking';
  const title=esc(name+' · '+status);
  const [x,y]=loc(fit?h.center:centroid(lot.points));
  const tw=Math.max(.7,label.length*.63);
  let sz=Math.min(fs,span*unit*.73/tw);
  if(fit){
   const rad=h.angle*Math.PI/180,c=Math.abs(Math.cos(rad)),s=Math.abs(Math.sin(rad));
   const available=Math.min(h.width/(c*tw+s*.8),h.depth/(s*tw+c*.8))*unit/scale;
   sz=Math.min(sz,Math.max(fs*.73,available*.92));
  }
  const outline=points(lot.points);
  let part='<g data-parcel="'+id+'" tabindex="0" role="button" aria-pressed="'+focus+'" aria-label="'+title+'"><title>'+title+'</title>';
  part+='<polygon points="'+outline+'" fill="'+fill+'" stroke="#758895" stroke-width="'+round(line)+'"/>';
  if(focus){
   part+='<polygon points="'+outline+'" fill="'+(fit?'#CCDDF9':fill)+'" stroke="#FFFFFF" stroke-width="'+round(line*5.2)+'"/>';
   part+='<polygon points="'+outline+'" fill="none" stroke="#152F62" stroke-width="'+round(line*3.2)+'"/>';
  }
  if(fit)part+='<polygon points="'+points(api.rect(h,scale))+'" fill="'+shade+'"/>';
  if(issue&&fit)part+='<polygon points="'+outline+'" fill="none" stroke="#A36621" stroke-width="'+round(line*1.6)+'" stroke-dasharray="3 2"/>';
  const color=fit?'#FFFFFF':issue?'#364867':r?.noFit?'#873E10':'#77869B';
  const halo=fit?' stroke="'+shade+'" stroke-width="'+round(sz*.125)+'" paint-order="stroke fill"':'';
  part+='<text x="'+x+'" y="'+round(y+sz*.35)+'" text-anchor="middle" font-size="'+round(sz)+'" font-weight="730" fill="'+color+'"'+halo+'>'+esc(label)+'</text></g>';
  if(focus)active=part;else svg+=part;
 }
 return svg+active+'</svg>';
}

import * as capGesture from './takeoff-turn.mjs?v=r42';
function capacityMotion(el,enabled){
 const stage=el('Stage'),layer=el('Layer');
 const {trackPlan,anchored,viewMatrix,toMatrix,clamp,fitRatio}=capGesture;
 let u=.5,v=.5,zoom=1,angle=0;
 function current(){
  const w=stage.clientWidth,h=stage.clientHeight;
  if(!w||!h||!enabled())return null;
  return {...viewMatrix(w,h,u*w,v*h,zoom,angle),zoom};
 }
 function paint(){
  const m=current();
  layer.style.transform=m?'matrix('+toMatrix(m).join(',')+')':'';
  el('In').disabled=zoom>=9;el('Out').disabled=zoom<=fitRatio(stage.clientWidth,stage.clientHeight,stage.clientWidth,stage.clientHeight,angle)+.00001;
 }
 function change(point,x,y,next,t){
  const w=stage.clientWidth,h=stage.clientHeight;
  if(!w||!h)return;
  zoom=clamp(next,Math.min(zoom,fitRatio(w,h,w,h,t)),9);angle=t;
  const [a,b]=anchored(w,h,point,x,y,zoom,t);
  u=clamp(a/w,0,1);v=clamp(b/h,0,1);paint();
 }
 const motion=trackPlan(stage,{current,change,coast:()=>true});
 function fit(){motion.reset();u=v=.5;zoom=1;angle=0;paint();}
 function step(r){
  motion.reset();const m=current();if(!m)return;
  const next=clamp(zoom*r,fitRatio(m.width,m.height,m.width,m.height,angle),9);
  if(next<=1&&angle===0){fit();return;}
  change([m.width*u,m.height*v],m.width/2,m.height/2,next,angle);
 }
 el('Fit').onclick=fit;el('In').onclick=()=>step(1.6);el('Out').onclick=()=>step(1/1.6);
 const obs=new ResizeObserver(()=>{motion.reset();paint();});obs.observe(stage);
 return {fit,destroy(){motion.destroy();obs.disconnect();}};
}

// Capacity is a read-only calculation. Its state lives only on this page.
// Screen copies of the same yard assignments used for Lot fit.
function capWorkspace(root,host,back,goLot){
 const project=host.project(),turns=project.allowSmallTurns!==false;
 const rows=lotRows(project).map((r,i)=>({...r,id:i,preliminary:!!r.lot.needsPlanReview,
  sheetName:project.sheets[r.sheetIndex]?.pdfIntake?.code||'Sheet '+(r.sheetIndex+1)}));
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const el=k=>root.querySelector('#cp'+k),num=n=>Number(n).toLocaleString('en-US',{maximumFractionDigits:2});
 const sf=h=>Math.round(h.width*h.depth).toLocaleString('en-US');
 const ft=n=>n.toFixed(2)+' ft',def={width:0,depth:0,allowTurns:turns};
 const area=r=>r?.home?r.home.width*r.home.depth:0;
 const turnLabel=t=>!t?'0°':(t>0?'+':'−')+Math.abs(t)+'°';
 const collator=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
 const byLot=(a,b)=>collator.compare(a.lot.name,b.lot.name)||a.sheetIndex-b.sheetIndex;
 const ordered=[...rows].sort(byLot),multi=new Set(rows.map(r=>r.sheetIndex)).size>1;
 const mode=o=>o.width&&o.depth?num(o.width)+' × '+num(o.depth)+' ft box':o.width?'Depth at '+num(o.width)+' ft wide':o.depth?'Width at '+num(o.depth)+' ft deep':'Largest box by area';
 const lowFront=r=>r?.check?.frontMargin<.60-1e-10;
 const flags=(q,r)=>{
  const s=[];
  if(r?.limited)s.push('Search incomplete');
  if(q.lot.yardEdgesUncertain)s.push('Check yards');
  if(lowFront(r))s.push('Tight front');
  if(r?.home&&Math.min(r.home.width,r.home.depth)<15)s.push('Narrow box');
  return s;
 };
 const glyph=(d)=>'<svg class="cp-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="'+d+'"/></svg>';
 const arrow=glyph('M9 5l7 7-7 7');
 root.dataset.state='opening';
 root.innerHTML=`<div class="cp-head">
  <div><button id="cpBack">${icon('back')} <span>${esc(project.name||'Project home')}</span></button><h1>Lot capacity</h1></div>
  <div class="cp-actions"><button id="cpHelpBtn">${glyph('M4 4h16v16H4z M8 9h8m-8 4h5')} Fit rules</button>
   <button id="cpCsv" disabled>${glyph('M12 3v12 M7 10l5 5 5-5 M4 15v5h16v-5')} Export CSV</button></div>
 </div>
 <section class="cp-settings" id="cpOptions">
  <div class="cp-mode"><div id="cpMode">Largest box by area</div><div id="cpProgress" role="status">Reading lot lines…</div></div>
  <form id="cpForm" novalidate>
   <label>Width (ft)<input id="cpWidth" type="text" maxlength="10" inputmode="decimal" placeholder="Auto" autocomplete="off"></label>
   <span class="cp-times" aria-hidden="true">×</span>
   <label>Depth (ft)<input id="cpDepth" type="text" maxlength="10" inputmode="decimal" placeholder="Auto" autocomplete="off"></label>
   <button type="submit" id="cpRun" disabled>Check lots</button><button type="button" id="cpReset" disabled>Reset</button>
  </form>
 </section>
 <p id="cpHint">Leave both fields blank for maximum area. Enter one dimension to find the other, or both to test a box.</p>
 <div id="cpWarn" role="status" hidden></div>
 <div class="cp-layout">
  <section class="cp-list">
   <div class="cp-filters">
    <button id="cpSwitch" disabled>Map</button>
    <div id="cpSheetTitle" hidden></div>
    <select id="cpSheet" aria-label="Map sheet" hidden></select>
    <label class="cp-search">${glyph('M16 10a6.5 6.5 0 1 0-13 0 6.5 6.5 0 0 0 13 0 M14.5 14.5L21 21')}<input type="search" aria-label="Find a lot" id="cpSearch" placeholder="Find a lot" autocomplete="off"></label>
    <select aria-label="Filter lot capacity results" id="cpFilter"><option value="all">All lots</option><option value="fit">Box fits</option><option value="no">No box found</option><option value="yards">Check yards</option><option value="tight">Tight front</option><option value="review">Needs review</option></select>
   </div>
   <div id="cpCommunity" hidden>
    <div id="cpStage"><div id="cpLayer"></div></div>
    <div id="cpKeys"></div>
    <div class="cp-map-tools"><span>Tap a lot · Pinch or turn</span><button id="cpOut" aria-label="Zoom out">−</button><button id="cpFit">Fit plan</button><button id="cpIn" aria-label="Zoom in">+</button></div>
   </div>
   <div id="cpCols" class="cp-grid">${['Lot','Width','Depth','Area (sf)','Turn'].map((label,i)=>'<button data-col="'+i+'">'+label+'</button>').join('')}</div>
   <div id="cpRows" aria-label="Capacity by lot"></div>
   <div class="cp-count"><span id="cpCount"></span><span id="cpDot">Check yards</span><span>Width × depth in ft</span></div>
  </section>
  <section id="cpDetail" aria-label="Selected house box"></section>
 </div>
 <dialog id="cpInfo"><div><h2>Fit rules</h2><button id="cpDone">Done</button></div>
  <p><b>Largest box by area</b> searches for the widest and deepest combination with the most square feet. The two dimensions belong to the same placement.</p>
  <p><b>Setbacks</b> come from each lot. The box must clear the primary front setback by 0.50 to 1.00 ft and all other setbacks by at least 1.00 ft. Front clearances below 0.60 ft carry a warning.</p>
  <p><b>Search</b> uses ¼ ft steps for automatic dimensions. Entered dimensions stay fixed. ${turns?'The box can turn up to 10° either way in 1° steps from the front.':'Turning is disabled in Lot fit.'} The plan shows the primary street at the bottom.</p>
  <p><b>Preliminary only.</b> Confirm lot lines, inferred yards, easements and other restrictions on the plat. Use Custom lot fits for the actual foundation, porch and garage.</p>
  <p>Checking boxes leaves automatic placements and saved custom fits unchanged. CSV includes every lot in the current calculation.</p>
 </dialog>`;
 const current=host.currentParcel?.()?.original;
 let closed=false,job=0,worker=null,options={...def},results=[],selected=ordered.find(q=>q.lot===current)?.id??ordered[0]?.id??-1;
 let view=[],column=0,direction=1,defaultResults=null,frame=0,stamp=null,readyRows=false;
 const live=()=>!closed&&host.project()===project&&!root.hidden;
 const stop=()=>{job++;worker?.terminate();worker=null;cancelAnimationFrame(frame);frame=0;};
 let mapping=false,mapSheet=rows[selected]?.sheetIndex;
 const mapMotion=capacityMotion(el,()=>mapping&&live());
 const sheets=[...new Set(rows.map(q=>q.sheetIndex))];
 for(const i of sheets)el('Sheet').add(new Option(rows.find(q=>q.sheetIndex===i).sheetName,String(i)));
 function showMap(){
  if(!mapping)return;
  const plan=ordered.filter(q=>q.sheetIndex===mapSheet);
  const layer=el('Layer'),keys=el('Keys');
  el('SheetTitle').textContent=(plan[0]?.sheetName||'Plan')+' · '+plan.length+' lots';
  const focus=document.activeElement?.closest?.('#cpLayer [data-parcel]')?.dataset.parcel;
  layer.innerHTML=capMap(plan,results,selected,capYards,options);
  if(focus)layer.querySelector('[data-parcel="'+Number(focus)+'"]')?.focus({preventScroll:true});
  const colors=options.width&&options.depth?[['#0B786A','Fits']]:[['#7463A6','Below 2,400 sf'],['#3F64A4','2,400 to <3,000'],['#0B786A','3,000+']];
  if(plan.some(q=>results[q.id]?.noFit))colors.push(['#F5D9B8','No box']);
  if(plan.some(q=>results[q.id]?.issue))colors.push(['#D9E0ED','Review']);
  keys.innerHTML=colors.map(([color,name])=>'<span><i style="background:'+color+'"></i>'+esc(name)+'</span>').join('');
 }
 function toggleMap(){
  mapping=!mapping;
  if(mapping){
   mapSheet=rows[selected]?.sheetIndex??mapSheet;
   el('Sheet').value=String(mapSheet);
  }
  mapMotion.fit();
  el('Community').hidden=!mapping;el('SheetTitle').hidden=!mapping||multi;el('Sheet').hidden=!mapping||!multi;
  for(const item of [el('Rows'),el('Cols'),el('Count').parentNode,el('Search').parentNode,el('Filter')])item.hidden=mapping;
  el('Switch').innerHTML=mapping?glyph('M5 6h14M5 12h14M5 18h14')+'List':glyph('M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15 M15 6v15')+'Map';
  el('Search').value='';el('Filter').value='all';
  render(true);
  if(!mapping)select(rows[selected],true);
 }
 el('Switch').onclick=toggleMap;
 el('Sheet').onchange=()=>{mapSheet=Number(el('Sheet').value);selected=ordered.find(q=>q.sheetIndex===mapSheet)?.id;mapMotion.fit();render(true);};
 function pick(e){
  const hit=e.target.closest('[data-parcel]');
  if(hit){e.preventDefault();select(rows[Number(hit.dataset.parcel)]);}
 }
 el('Layer').onclick=pick;
 el('Layer').onkeydown=e=>{if(e.key==='Enter'||e.key===' ')pick(e);};
 const leave=()=>{closed=true;stop();mapMotion.destroy();el('Info')?.close();root.replaceChildren();delete root.dataset.state;};
 el('Back').onclick=back;
 el('HelpBtn').onclick=()=>el('Info').showModal();el('Done').onclick=()=>el('Info').close();
 function warn(msg=''){el('Warn').textContent=msg;el('Warn').hidden=!msg;}
 function status(r){return r?.home?'Fits':r?.issue?'Review':r?.noFit?'No box':'Checking';}
 const roles={'Front':'front','Side A':'a','Side B':'b','Side street':'street','Other frontage':'front','Rear':'rear','Rear tip':'rear'};
 function details(force=false){
  const q=rows[selected],r=results[selected],h=r?.home,detail=el('Detail');
  if(!force&&stamp?.id===selected&&stamp?.result===r&&stamp?.n===view.length)return;
  stamp={id:selected,result:r,n:view.length};
  if(!q){
   detail.innerHTML='<div class="cp-placeholder">'+(rows.length?'No lots match this view.':'Add a plan with lot boundaries to begin.')+'</div>';return;
  }
  const lot=q.lot,ix=view.indexOf(q),flag=flags(q,r);
  const lines=Object.entries(roles).filter(([key])=>Number.isFinite(r?.check?.margins[key])).map(([key,role])=>{
   const need=lot.rules[role],gap=r.check.margins[key];
   const low=key==='Front'&&lowFront(r);
   return `<tr><th>${key==='Side street'?'Street side':key}</th><td>${ft(need+gap)}</td><td>${ft(need)}</td><td class="${low?'cp-tight':''}">${low&&gap>=.595?'&lt;0.60 ft':ft(gap)}</td></tr>`;
  }).join('');
  const notes=[];
  if(r?.limited)notes.push('Search incomplete. This is the largest box found so far.');
  if(lot.yardEdgesUncertain)notes.push(lot.screeningNote||'Verify the yard assignments on the plat.');
  if(lowFront(r))notes.push('Tight front buffer. Confirm the street setback.');
  if(flag.includes('Narrow box'))notes.push('This narrow rectangle may be impractical for a house.');
  let drawing='';
  if(r&&!r.issue&&capYards.validLot(lot)&&q.scale>0){
   try{drawing=capDiagram(lot,q.scale,r,capYards);}catch{}
  }
  const info=!r?'Checking dimensions…':r.issue||(!h?(options.width&&options.depth?'This box does not fit within the buffers.':'No box found with these dimensions and buffers.'):'');
  const heading=h?num(h.width)+' × '+num(h.depth)+' ft':status(r);
  const tag=h?sf(h)+' sf · '+(r.turn?turnLabel(r.turn)+' turn':'Front aligned'):esc(q.sheetName);
  detail.innerHTML=`<div class="cp-selection">
    <div><small>${esc(q.sheetName)} · ${q.preliminary||lot.yardEdgesUncertain?'Preliminary yards':'Preliminary'}</small><h2 id="cpTitle">${esc(lot.name)}</h2></div>
    <div class="cp-arrows"><button id="cpPrev" aria-label="Previous lot" ${ix<1?'disabled':''}>${arrow}</button><button id="cpNext" aria-label="Next lot" ${ix>=view.length-1?'disabled':''}>${arrow}</button></div>
   </div>
   <div class="cp-focus"><b>${heading}</b><span>${tag}</span></div>
   ${drawing?'<div class="cp-plot">'+drawing+'</div><div class="cp-key"><span>Property</span><span>Setback</span>'+(h?'<span>House box</span>':'')+'</div>':''}
   ${info?'<p class="cp-issue">'+esc(info)+'</p>':''}
   ${lines?'<table><thead><tr><th>Lot line</th><th>Distance</th><th>Setback</th><th>Clear</th></tr></thead><tbody>'+lines+'</tbody></table>':''}
   ${notes.length?'<p class="cp-note">'+esc(notes.join(' '))+'</p>':''}
   <div class="cp-foot"><span>Box study only · Check the plat</span><button id="cpLot">Open Lot fit ${arrow}</button></div>`;
  el('Prev').onclick=()=>select(view[ix-1],true);
  el('Next').onclick=()=>select(view[ix+1],true);
  el('Lot').onclick=()=>goLot(q);
 }
 function select(q,scroll=false){
  if(!q)return;
  const wrap=el('Rows');selected=q.id;host.selectParcel?.(q);
  wrap.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed','false');
  const row=wrap.querySelector('[data-row="'+selected+'"]');row?.setAttribute('aria-pressed','true');
  if(scroll&&row){
   const y=row.getBoundingClientRect(),v=wrap.getBoundingClientRect();
   if(y.bottom>v.bottom)wrap.scrollTop+=y.bottom-v.bottom+1;
   if(y.top<v.top)wrap.scrollTop-=v.top-y.top+1;
  }
  details(true);showMap();
  if(!scroll&&root.clientWidth<800)el('Detail').scrollIntoView({block:'start',behavior:'auto'});
 }

 function render(reset=false){
  if(!live())return;
  const total=rows.length,solved=results.filter(Boolean),done=solved.length;
  const query=el('Search').value.trim().toLowerCase(),f=el('Filter').value;
  const fits=solved.filter(r=>r.home).length,issues=solved.filter(r=>r.issue||r.limited).length;
  el('Progress').textContent=done!==total?'Checking '+done+' of '+total+' lots…':total?fits+' of '+total+' lots'+(options.width&&options.depth?' fit':' sized')+(issues?' · '+issues+' to review':''):'No lots on plan';
  view=ordered.filter(q=>{
   const r=results[q.id],name=q.lot.name.toLowerCase();
   if(mapping)return q.sheetIndex===mapSheet;
   if(query&&!name.includes(query))return false;
   return f==='all'||f==='fit'&&r?.home||f==='no'&&r?.noFit||f==='tight'&&lowFront(r)||f==='yards'&&q.lot.yardEdgesUncertain||f==='review'&&(r?.issue||r?.limited);
  });
  const value=r=>[0,r.home.width,r.home.depth,area(r),r.turn][column];
  if(column||direction<0)view.sort((a,b)=>{
   if(!column)return direction*byLot(a,b);
   const x=results[a.id],y=results[b.id];
   if(!x?.home||!y?.home)return (+!!y?.home)-(+!!x?.home)||byLot(a,b);
   return direction*(value(x)-value(y))||byLot(a,b);
  });
  for(const [i,b] of [...el('Cols').children].entries()){
   b.dataset.sort=i===column?(direction>0?'asc':'desc'):'';
   b.setAttribute('aria-label','Sort by '+b.textContent+(i===column&&direction>0?' descending':' ascending'));
  }
  if(!view.some(q=>q.id===selected))selected=view[0]?.id??-1;
  const wrap=el('Rows'),saved=reset?0:wrap.scrollTop;
  wrap.innerHTML=view.map(q=>{
   const r=results[q.id],h=r?.home;
   const tag=q.lot.yardEdgesUncertain?'<i title="Check yards" aria-label="Check yards"></i>':'';
   const label=multi?'<small>'+esc(q.sheetName)+'</small>':'';
   const first='<strong>'+esc(q.lot.name)+tag+label+'</strong>';
   const dims=h?'<b>'+num(h.width)+'</b><b>'+num(h.depth)+'</b><span>'+sf(h)+'</span><span>'+turnLabel(r.turn)+'</span>':'<span class="cp-status">'+status(r)+'</span>';
   return '<button class="cp-grid" data-row="'+q.id+'" aria-pressed="'+(q.id===selected)+'">'+first+dims+'</button>';
  }).join('')||'<div class="cp-placeholder">'+(total?'No matching lots.':'No lots yet.')+'</div>';
  wrap.scrollTop=saved;
  el('Count').textContent=view.length+' of '+total+' lots';
  el('Dot').hidden=!view.some(q=>q.lot.yardEdgesUncertain);
  details(reset);showMap();
  if(done===total&&readyRows){
   root.dataset.state='done';el('Csv').disabled=!total;
   if(!options.width&&!options.depth)defaultResults=results;
  }
 }
 function refresh(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;render();});}
 el('Cols').onclick=e=>{
  const b=e.target.closest('[data-col]');if(!b)return;
  const key=Number(b.dataset.col);direction=key===column?-direction:key?-1:1;column=key;render(true);
 };
 el('Rows').onclick=e=>{const b=e.target.closest('[data-row]');if(b)select(rows[Number(b.dataset.row)]);};
 el('Filter').onchange=el('Search').oninput=()=>render(true);
 function run(o){
  if(!live()||!readyRows)return;
  stop();warn();const id=job,active=()=>live()&&job===id;
  options=o;stamp=null;
  const free=!o.width&&!o.depth;
  el('Mode').textContent=mode(o);
  el('Reset').disabled=free;el('Csv').disabled=true;
  root.dataset.state='working';results=free&&defaultResults?defaultResults:[];
  if(free&&defaultResults||!rows.length){render(true);return;}
  const list=rows.map(q=>({lot:q.lot,scale:q.scale}));
  render(true);
  async function fallback(){
   if(!active())return;
   worker?.terminate();worker=null;
   try{
    const {capacityFor}=await import('./takeoff-fit-worker.mjs?v=r65');
    let start=performance.now();
    for(let i=0;i<list.length;i++){
     if(!active())return;
     if(!results[i])try{results[i]=capacityFor(list[i].lot,list[i].scale,o);}catch{results[i]={issue:'Check the boundary and yard edges.'};}
     if(performance.now()-start>18){
      refresh();await new Promise(resolve=>setTimeout(resolve,5));start=performance.now();
     }
    }
    if(active())refresh();
   }catch{
    if(active()){root.dataset.state='error';el('Progress').textContent='Calculation interrupted';warn('Reopen Lot capacity to try again.');}
   }
  }
  try{
   const w=worker=new Worker(new URL('./takeoff-fit-worker.mjs?v=r65',import.meta.url),{type:'module'});
   w.onmessage=({data})=>{
    if(!active()||w!==worker)return;
    if(!data?.result){fallback();return;}
    results[data.i]=data.result;refresh();
    if(data.i===list.length-1){w.terminate();worker=null;}
   };
   w.onerror=w.onmessageerror=e=>{e.preventDefault();if(worker===w)fallback();};
   w.postMessage({job:'capacity',options:o,rows:list});
  }catch{fallback();}
 }
 function parse(input){
  const v=input.value.trim().replace(',','.');
  if(!v)return 0;
  const n=Number(v);
  if(!/^(?:\d+\.?\d{0,2}|\.\d{1,2})$/.test(v)||n<.01||n>1000){
   warn('Enter decimal feet from 0.01 to 1,000 with up to two decimal places, or leave the field blank for Auto.');
   input.focus();return null;
  }
  return n;
 }
 el('Form').oninput=()=>{
  el('Reset').disabled=false;
  if(readyRows)warn('Tap Check lots to apply these dimensions. Current results show '+mode(options).toLowerCase()+'.');
 };
 el('Form').onsubmit=e=>{
  e.preventDefault();
  const width=parse(el('Width'));if(width==null)return;
  const depth=parse(el('Depth'));if(depth==null)return;
  run({...def,width,depth});
 };
 el('Reset').onclick=()=>{
  el('Width').value=el('Depth').value='';el('Filter').value='all';el('Search').value='';column=0;direction=1;run({...def});
 };
 el('Csv').onclick=()=>{
  if(!live()||root.dataset.state!=='done')return;
  const data=[],cell=v=>{
   let s=String(v??'').replace(/[\r\n\t]/g,' ');
   if(typeof v==='string'&&/^\s*[=+\-@]/.test(s))s="'"+s;
   return '"'+s.replaceAll('"','""')+'"';
  };
  const add=(...r)=>data.push(r.map(cell).join(','));
  add('Project','Plan sheet','Lot','Preliminary box study','Result','Width ft','Depth ft','Footprint sf','Turn deg','Front clear ft','Rear clear ft','Side A clear ft','Side B clear ft','Street side clear ft','Other frontage clear ft','Rear tip clear ft','Front setback ft','Rear setback ft','Side A setback ft','Side B setback ft','Street setback ft','Front buffer ft','Other buffers ft','Yards','Review','Search');
  for(const row of ordered){
   const lot=row.lot,r=results[row.id],h=r.home,set=lot.rules;
   const gaps=['Front','Rear','Side A','Side B','Side street','Other frontage','Rear tip'].map(key=>{
    const d=r.check?.margins[key];return Number.isFinite(d)?+d.toFixed(4):'';
   });
   add(project.name,row.sheetName,lot.name,mode(options),status(r),h?.width,h?.depth,h?+area(r).toFixed(4):'',r.turn,...gaps,set.front,set.rear,set.a,set.b,set.street,'0.50 to 1.00',1,row.preliminary||lot.yardEdgesUncertain?'Preliminary':'Assigned',
    [r.issue,...flags(row,r),lot.yardEdgesUncertain&&lot.screeningNote].filter(Boolean).join(' · '),'Auto sizes every 0.25 ft. '+(turns?'Turns up to 10 degrees.':'Front aligned.')+' Confirm plat and easements.');
  }
  const file=(project.name||'Project').replace(/[^\w -]/g,'_').slice(0,70)+'-Lot-capacity'+(options.width?'-W'+options.width:'')+(options.depth?'-D'+options.depth:'')+'.csv';
  host.download(file,new Blob(['\uFEFF'+data.join('\r\n')],{type:'text/csv;charset=utf-8'}));
 };
 async function load(){
  try{
   const screened=rows.length?await host.screen(rows):[];
   if(!live())return;
   for(const [i,q] of screened.entries())rows[i].lot=q.lot;
   readyRows=true;el('Run').disabled=el('Switch').disabled=!rows.length;
   el('Width').disabled=el('Depth').disabled=!rows.length;
   el('Switch').innerHTML=glyph('M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15 M15 6v15')+'Map';
   run({...def});
  }catch{
   if(!live())return;
   root.dataset.state='error';warn('Could not read the lot lines. Check the project sheets and reopen Lot capacity.');el('Progress').textContent='Check plan sheets';
  }
 }
 el('Width').disabled=el('Depth').disabled=true;
 load();return leave;
}

