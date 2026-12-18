import {communityTurn} from './takeoff-community-turn.mjs?v=r42';
import {modelsOf} from './takeoff-fit-models.mjs?v=r42';
import {mark,sizeLabel} from './takeoff-property-measures.mjs?v=lotgauge13';

const $=id=>document.getElementById(id);
const icons={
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
const palette=['#659dbc','#ac93c4','#56a38e','#b77b98','#849aba','#8f9d60'];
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
 <div class="ac-navgroup"><p>Workspace</p>${navButton('home','Project home','home')}${navButton('lot','Lot fit','lot')}${navButton('custom','Custom lot fits','custom')}${navButton('quantity','Quantities','quantities')}</div>
 <div class="ac-navgroup"><p>Library</p>${navButton('sheets','Plan sheets','sheets','acSheetCount')}${navButton('catalog','House types','houses','acModelCount')}</div>
 <button id="acExit" title="Back to Engine Room">Black Flag ${icon('exit')}</button></nav>
 <section id="acCustom" aria-label="Custom lot fits" hidden></section>
 <section id="acHome" aria-labelledby="acTitle">
 <button class="ac-crumb" data-route="projects">${icon('back')} Projects</button>
 <div class="ac-heading"><div><h1 id="acTitle">Project home</h1><p id="acSubtitle"></p><label id="acLocationLabel" hidden>Project location<input id="acLocation" maxlength="120" placeholder="City, state"></label></div><button id="acCustomize" class="ac-pill"></button></div>
 <div id="acBoard" data-size="standard">
 <section id="acPlan" class="ac-surface" aria-label="Community plan"><div id="acMap"><canvas id="acBasemap" aria-hidden="true"></canvas><svg id="acParcels" aria-label="Select a lot on the community plan"></svg></div>
 <div class="ac-maphead"><span class="ac-glass">${icon('layers')} Community plan</span><span id="acCode" class="ac-glass"></span><div id="acSizes" aria-label="Plan card width" hidden><button data-size="standard">Standard</button><button data-size="wide">Wide</button></div></div>
 <div id="acTurnKeys"><button type="button" id="acStraight" class="ac-glass" title="Reset rotation" hidden>↺ <span></span></button><button type="button" id="acFit" class="ac-glass" title="Show entire community" hidden>Fit</button></div>
 <p id="acEmpty" hidden></p><button id="acStats" class="ac-glass" title="Open Lot fit"></button></section>
 <div id="acCards">
 <section id="acMix" class="ac-widget ac-surface" data-card="mix"><div class="ac-cardhead"><i>${icon('mix')}</i><h2>House mix</h2>${handle('mix')}</div>
 <div class="ac-metric"><strong id="acHomes">0</strong><span>house previews</span></div><div id="acBar" aria-hidden="true"></div><ul id="acLegend"></ul></section>
 <section id="acQueue" class="ac-widget ac-surface" data-card="queue"><div class="ac-cardhead"><i>${icon('flag')}</i><h2>Review queue</h2>${handle('queue')}</div>
 <div class="ac-metric"><strong id="acReviews">0</strong><span id="acReviewUnit">lots to review</span></div><div id="acGroups"></div></section></div></div>
 <button id="acContinue" class="ac-surface"><i>${icon('lot')}</i><span><b>Continue lot review</b><small id="acContinueLine"></small></span>${icon('next')}</button>
 </section>
 <section id="acDirectory" hidden><button class="ac-crumb" data-route="home">${icon('back')} Project home</button><h1 id="acDirTitle">Projects</h1><div id="acSheetList"></div></section>
 <div id="acNotice" role="status" hidden><span></span><button id="acManageSave" hidden>Project tools</button></div>
 <dialog id="acReviewDialog"><div class="ac-dialoghead"><h2 id="acReviewTitle"></h2><button id="acCloseReview" aria-label="Close review list">Close</button></div><ul id="acReviewList"></ul></dialog>`);
 let pendingPage=null;
 let page='home',layout=normalized(),editing=false,frame=0,groupKey='',lastProject=null;
 const turn=communityTurn(()=>!editing&&page==='home');
 let planRows=[],reviewSets=new Map(),entry=null,activeReview=null,noticeTimer=0;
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
 function showPage(next){
   $('acCustom').hidden=next!=='custom';
   page=next;document.body.dataset.acornPage=next;host.pageChanged?.(next);
   $('acHome').hidden=page!=='home';$('acDirectory').hidden=!['projects','sheets'].includes(page);
   for(const el of $('acRail').querySelectorAll('[data-route]')){
     if(el.dataset.route===page)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');
   }
   $('acWorkspaceTitle').textContent=({lot:'Lot fit',catalog:'House types',quantity:'Quantities'})[page]||'AcornDoor';
   $('acWorkspaceProject').textContent=host.project().name;
   $('acDirTitle').textContent=page==='projects'?'Projects':'Plan sheets';
   $('acSheetList').hidden=page!=='sheets';
   $('acNotice').hidden=true;
   if(page==='home'&&$('saveStatus').parentElement.dataset.state==='warning')setStatus($('saveStatus').textContent,true);
   window.scrollTo(0,0);schedule();
 }
 async function navigate(next){
   if(!host.editable()){
     if(host.loading())pendingPage=next;
     return;
   }
   if(page==='custom'&&(next==='custom'||!host.canLeaveCustom()))return;
   pendingPage=null;if(!host.commitCatalog())return;
   if(editing)finish();
   if(next==='home'){
     showPage('home');await host.overall();schedule();return;
   }
   if(next==='projects'||next==='sheets'||next==='custom'){showPage(next);return;}
   showPage(next);
   if(next==='catalog')$('plansMode').click();
   else{await host.openTask(next);host.paint();}
 }
 for(const el of app.querySelectorAll('[data-route]'))el.onclick=()=>navigate(el.dataset.route);
 $('acExit').onclick=host.back;
 $('acManageSave').onclick=()=>navigate('projects');
 function reset(){
   turn.sync(null);editing=false;lastProject=host.project();layout=normalized(lastProject.homeLayout);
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
 $('acParcels').onclick=e=>{const hit=e.target.closest('[data-lot]');if(hit)openLot(Number(hit.dataset.lot));};
 $('acParcels').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){const hit=e.target.closest('[data-lot]');if(hit){e.preventDefault();openLot(Number(hit.dataset.lot));}}};
 $('acContinue').onclick=async()=>{
   if(!entry)return;
   if(entry.sheet!==host.project().sheets.indexOf(host.sheet()))await host.showSheet(entry.sheet);
   openLot(entry.lot);
 };
 $('acStats').onclick=()=>navigate('lot');
 $('acCloseReview').onclick=()=>$('acReviewDialog').close();
 $('acReviewDialog').addEventListener('close',()=>{activeReview=null;listSignature='';});
 function reviewList(){
   if(!activeReview)return;
   const list=reviewSets.get(activeReview)||[],s=host.sheet();
   const key=JSON.stringify([activeReview,list.map(i=>[i,planRows[i]?.priority])]);
   if(key===listSignature)return;listSignature=key;
   $('acReviewTitle').textContent=groups.find(g=>g[0]===activeReview)[1];
   $('acReviewList').replaceChildren(...list.map(i=>{
     const li=document.createElement('li'),btn=document.createElement('button'),desc=document.createElement('small');
     const row=planRows[i];btn.textContent=s.lots[i].name+(row.house?' · '+nameOf(row.house.label):'');
     desc.textContent=row.priority.join(' · ');btn.append(desc);btn.onclick=()=>openLot(i);li.append(btn);return li;
   }));
 }
 function summaries(models,s,rows,phase){
   const counts=new Map(models.map((m,i)=>[m.id,{label:nameOf(m.name),n:0,color:palette[i%palette.length]}]));
   reviewSets=new Map(groups.map(([k])=>[k,[]]));
   let homes=0;
   rows.forEach((r,i)=>{
     const h=r?.house;
     if(h){const key=h.id??('local:'+h.label);homes++;if(!counts.has(key))counts.set(key,{label:nameOf(h.label),n:0,color:h.label==='Custom'?'#4661bb':'#819aa3'});counts.get(key).n++;}
     const group=reviewGroup(r);if(group)reviewSets.get(group).push(i);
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
   const displayGroups=groups.filter(([k])=>k!=='other'||reviewSets.get(k).length);
   const gkey=JSON.stringify(displayGroups.map(([k])=>[k,reviewSets.get(k).length,editing]));
   if(gkey!==groupKey){
     groupKey=gkey;$('acGroups').replaceChildren(...displayGroups.map(([k,label])=>{
       const b=document.createElement('button'),n=document.createElement('b');n.textContent=reviewSets.get(k).length;
       b.append(document.createTextNode(label),n);b.disabled=editing||!Number(n.textContent);
       b.onclick=()=>{activeReview=k;reviewList();$('acReviewDialog').showModal();};return b;
     }));
   }
   reviewList();$('acReviews').textContent=total;$('acReviewUnit').textContent=total===1?'lot to review':'lots to review';$('acHomes').textContent=homes;
   const lots=s?.lots||[],busy=lots.length&&s.scale&&phase!=='done'&&phase!=='error';
   $('acStats').textContent=lots.length?numberLabel(lots.length,'lot')+' · '+numberLabel(homes,'home')+(busy?' · Checking…':phase==='error'?' · Check interrupted':''):'Open Lot fit';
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
 function drawMap(s,shape,rows,counts,signature,phase){
   const stage=$('acMap'),svg=$('acParcels'),canvas=$('acBasemap'),width=stage.clientWidth,height=stage.clientHeight;
   if(!width||!height)return;
   turn.sync(shape&&!editing?s:null);
   if(!shape||!s){
     svg.replaceChildren();canvas.hidden=true;rasterKey=null;mapKey='';return;
   }
   const lots=s.lots||[],factor=Math.min(devicePixelRatio||1,2);
   const dimensions=[width,height,factor,lots.length].join('|');
   if(mapSheet!==s||mapImage!==shape||fitSignature!==signature||rasterKey!==dimensions){
     mapSheet=s;mapImage=shape;mapKey='';fitSignature=signature;rasterKey=dimensions;rasterGeneration++;
     let left=shape.w,top=shape.h,right=0,bottom=0;
     for(const lot of lots)for(const [x,y] of lot.points){left=Math.min(x,left);right=Math.max(x,right);top=Math.min(y,top);bottom=Math.max(y,bottom);}
     if(!lots.length){left=top=0;right=shape.w;bottom=shape.h;}
     const padding=width<450?24:35;
     const units=Math.max((right-left)/Math.max(1,width-padding*2),(bottom-top)/Math.max(1,height-130),.001);
     const w=units*width,h=units*height,x=(right+left-w)/2,y=(bottom+top-h)/2;
     svg.setAttribute('viewBox',[x,y,w,h].join(' '));
     canvas.hidden=false;canvas.width=Math.round(width*factor);canvas.height=Math.round(height*factor);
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
     const ink=document.createElement('canvas');ink.width=canvas.width;ink.height=canvas.height;
     const image=ink.getContext('2d');
     image.drawImage(host.canvas,-x/units*factor,-y/units*factor,shape.w/units*factor,shape.h/units*factor);
     if(lots.length){
       const mask=document.createElement('canvas');mask.width=width;mask.height=height;
       const wash=mask.getContext('2d');wash.fillStyle='rgba(255,255,255,.12)';wash.fillRect(0,0,width,height);
       wash.scale(1/units,1/units);wash.translate(-x,-y);wash.beginPath();
       for(const lot of lots){
         lot.points.forEach(([px,py],i)=>i?wash.lineTo(px,py):wash.moveTo(px,py));wash.closePath();
       }
       wash.fillStyle=wash.strokeStyle='#fff';wash.lineJoin='round';wash.lineWidth=9*units;
       wash.shadowColor='#fff';wash.shadowBlur=16;wash.fill();wash.stroke();
       image.globalCompositeOperation='destination-in';image.drawImage(mask,0,0,ink.width,ink.height);
       mask.width=mask.height=1;
     }
     ctx.globalCompositeOperation='multiply';ctx.globalAlpha=lots.length?0.39:0.84;
     ctx.drawImage(ink,0,0);ink.width=ink.height=1;
   }
   // The worker may return a different orientation in its final neighborhood pass.
   const key=[rasterGeneration,phase,rows.filter(r=>r?.rings?.length).length,rows.filter(r=>r?.complete).length,editing].join('|');
   if(mapKey===key)return;mapKey=key;
   const selected=svg.contains(document.activeElement)?document.activeElement?.dataset?.lot:null;
   const unit=svg.viewBox.baseVal.width/width,layer=document.createDocumentFragment();
   for(const [i,lot] of lots.entries()){
     const row=rows[i],h=row?.house,fill=counts.get(h?.id??('local:'+h?.label))?.color||'#819aa3';
     const g=mark(layer,'g',{'data-lot':i,role:'button',tabindex:editing?-1:0,'aria-label':lot.name+(h?' · '+nameOf(h.label)+' · '+h.width+' × '+h.depth+' ft':'')});
     mark(g,'title',{},g.getAttribute('aria-label'));
     mark(g,'polygon',{points:lot.points.map(p=>p.join(',')).join(' '),fill:'#f3f3e7','fill-opacity':.87,stroke:'#8a9c8e','stroke-width':.65*unit,'stroke-opacity':.65});
     for(const ring of row?.rings||[])mark(g,'polygon',{points:ring,fill:'#e4eddf','fill-opacity':.35,stroke:'#76957c','stroke-width':.65*unit,...(row.preliminary?{'stroke-dasharray':2*unit+' '+unit}:{})});
     if(h){
       mark(g,'polygon',{points:h.points,fill,'fill-opacity':.85,stroke:'#46656a','stroke-width':.65*unit});
       sizeLabel(g,h.home,s.scale,unit);
     }
     if(row?.priority?.length){const [cx,cy]=lot.points[0];mark(g,'circle',{cx,cy,r:2.4*unit,fill:'#a76727',stroke:'#fff','stroke-width':.7*unit});}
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
   if(!showsMap())return;
   const opening=host.opening();
   const title=p.name||opening||'Project home';$('acTitle').textContent=title;
   const place=layout.location||(typeof p.location==='string'?p.location.trim():null);
   $('acSubtitle').textContent=editing?'Drag the cards or tap a grip to swap their order.':place||[p.sheets.length?numberLabel(p.sheets.length,'plan sheet'):'',p.sources.length?numberLabel(p.sources.length,'plan file'):''].filter(Boolean).join(' · ')||(opening?'Opening your saved community…':'Create a community or open a saved project.');
   $('acCustomize').disabled=!host.editable();
   $('acCode').hidden=editing||!s;$('acCode').textContent=s?.pdfIntake?.code||s&&'Sheet '+s.page||'';
   const shape=host.shape(),result=host.overview(shape?s:null);
   planRows=result?.rows||[];
   const counts=summaries(models,s,planRows,result?.phase);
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
   drawMap(s,shape,planRows,counts,result?.signature,result?.phase);
 }
 new ResizeObserver(()=>{if(showsMap())schedule();}).observe($('acMap'));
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
 reset();return {reset,schedule,openLot,homeView:turn.pose,lotPreviews(s){
   return showsMap()&&!editing&&host.sheet()===s&&mapSheet===s?planRows:null;
 },navigate,outsideWorkspace:()=>['home','sheets','projects','custom'].includes(page),setStatus};
}
