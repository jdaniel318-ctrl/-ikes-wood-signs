import {sheetText} from './takeoff-plan-reader.mjs?v=planview11';
import {sheetKind} from './takeoff-sheet-routing.mjs?v=sheetpilot7';
export const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!=null)node.textContent=text;if(cls)node.className=cls;return node;};
const $=id=>document.getElementById(id);
const meta=new WeakMap(), previews=new WeakMap();
const kindTitles={cover:'Cover sheet',overall:'Overall plan',layout:'Site layout',plat:'Lot layout',master:'Master plan'};
const codePattern=/\b[A-Z]{1,4}[-.]\d{1,3}(?:\.\d+)?\b/i;
const friendly=t=>t.trim().replace(/\s+/g,' ').toLowerCase().replace(/^./,c=>c.toUpperCase()).replace(/\b(ada|bmp|swppp|ii|iii|iv)\b/gi,x=>x.toUpperCase()).replace(/\bcomplaince\b/gi,'compliance');
function group(title,kind){
 if(['overall','plat','layout','master'].includes(kind))return 'Layout';
 if(/drainage|storm(?: ?water| sewer)|hydraulic/i.test(title))return 'Drainage';
 if(/detail|typical section/i.test(title))return 'Details';
 if(/grading|erosion|sediment|swppp|^EC /i.test(title))return 'Grading & erosion';
 if(/utility|utilities|waterline|sanitary/i.test(title))return 'Utilities';
 return 'Other';
}
export function sheetDescription(s){
 if(meta.has(s))return meta.get(s);
 const kind=s.pdfIntake?.kind,typed=s.title||'';
 const code=s.pdfIntake?.code||typed.match(/^([A-Z]{1,4}[-.]\d+(?:\.\d+)?)\b/i)?.[1]||('Page '+s.page);
 const clean=typed.replace(/^\s*[A-Z]{1,4}[-.]\d+(?:\.\d+)?\s*[·:–—-]?\s*/i,'').trim();
 const title=kindTitles[kind]||(clean&&!/\.(pdf|jpeg|jpg|png|webp)\b|\bp\.\s*\d+$|[0-9a-f]{8}-[0-9a-f]{4}/i.test(clean)?clean:'Drawing');
 return {code,title,group:group(title,kind||sheetKind(title)),streets:''};
}
// PDF exports often repeat a file prefix before the actual sheet bookmark.
const bookmarkCache=new WeakMap();
function bookmarkTitles(doc){
 if(bookmarkCache.has(doc))return bookmarkCache.get(doc);
 const load=(async()=>{
  const titles=new Map();
  async function visit(list){
   for(const entry of list||[]){
    if(entry.items?.length)await visit(entry.items);
    if(!entry.dest||/^insert from|^sheets and views/i.test(entry.title))continue;
    const raw=entry.title.replaceAll('_',' ').trim();
    const parts=raw.split(/(?:^|[- ])(?:[A-Z]{1,4}[-.]\d+(?:\.\d+)?)(?=[ -]|$)/ig).map(v=>v.trim().replace(/^[-·: ]+|[-·: ]+$/g,'')).filter(Boolean);
    const label=parts.at(-1)||raw;if(!label||label.length>100||/\.pdf|[0-9a-f]{8}-[0-9a-f]{4}/i.test(label))continue;
    try{const dest=typeof entry.dest==='string'?await doc.getDestination(entry.dest):entry.dest;
     if(!Array.isArray(dest))continue;const n=(Number.isInteger(dest[0])?dest[0]:await doc.getPageIndex(dest[0]))+1;
     if(!titles.has(n))titles.set(n,friendly(label));
    }catch{/* Ignore a broken bookmark. */}
   }
  }
  await visit(await doc.getOutline());return titles;
 })().catch(()=>new Map());
 bookmarkCache.set(doc,load);return load;
}
async function indexSheet(s,page,bookmark){
 const base=sheetDescription(s),v=page.getViewport({scale:1}),tokens=await sheetText(page);
 const margin=tokens.filter(t=>{const [x,y]=v.convertToViewportPoint(t.transform[4],t.transform[5]);return x>v.width*.9||y>v.height*.92;}).sort((a,b)=>b.height-a.height);
 const border=margin.map(t=>t.str.trim());
 let title=base.title;
 if(title==='Drawing'||title===bookmark){
  const t=border.find(x=>/\b(cover sheet|general notes|layout|grading|drainage|erosion|stormwater|sediment|details?|profiles?|demolition|typical sections?|storm sewer|waterline|sanitary|landscape plan|utilities)\b/i.test(x)&&x.length<=95&&!/^(see |sheet |project |note[: ])/i.test(x));
  if(t||bookmark)title=t?friendly(t):bookmark;
 }
 const streets=new Set();
 for(const {str} of tokens){
  const t=str.trim().replace(/\s+/g,' ');
  if(/^(?:[a-z][a-z.'-]* ){1,3}(?:drive|court|street|terrace|road|lane|avenue|way)$/i.test(t)&&!/^[(\d]|^(?:to|proposed|existing|see|typical|road|street) /i.test(t))streets.add(t.toLowerCase().replace(/\b[a-z]/g,c=>c.toUpperCase()));
 }
 const code=base.code.startsWith('Page ')?border.find(x=>x.match(codePattern)?.[0]===x)||base.code:base.code;
 meta.set(s,{code,title,group:group(title,s.pdfIntake?.kind||sheetKind(title)),streets:[...streets].join(' · ')});
}
async function drawSource(host,p,s,canvas,width){
 const source=p.sources[s.source],doc=await host.sourceDoc(source),ctx=canvas.getContext('2d');
 if(source.type==='pdf'){
  const page=await doc.getPage(s.page),view=page.getViewport({scale:1});
  const viewport=page.getViewport({scale:Math.min(width/view.width,Math.sqrt(9500000/(view.width*view.height)))});
  canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
  await page.render({canvasContext:ctx,viewport}).promise;return [view.width,view.height];
 }
 const w=doc.naturalWidth,h=doc.naturalHeight,r=Math.min(width/w,Math.sqrt(9500000/(w*h)));
 canvas.width=Math.max(1,Math.round(w*r));canvas.height=Math.max(1,Math.round(h*r));ctx.drawImage(doc,0,0,canvas.width,canvas.height);return [w,h];
}
function previewImage(host,p,s,width){
 let cache=previews.get(s);if(!cache){cache=new Map();previews.set(s,cache);}
 if(!cache.has(width)){
  const canvas=el('canvas');const result=drawSource(host,p,s,canvas,width).then(()=>canvas.toDataURL('image/jpeg',.85)).finally(()=>{canvas.width=canvas.height=1;});
  cache.set(width,result);result.catch(()=>cache.delete(width));
 }
 return cache.get(width);
}
export function drawings(host){
 const root=$('acSheetList');
 root.innerHTML=`<p id="fbProjectMeta"></p><div class="fb-filter"><input type="search" id="fbSearch" aria-label="Search plan sheets" placeholder="Search sheet number, title or street"><select id="fbGroup" aria-label="Sheet group"></select></div>
 <div class="fb-library"><section class="fb-card fb-index"><h2 id="fbCount">Plan sheets</h2><div id="fbRows"></div></section>
 <section class="fb-card fb-preview"><div class="fb-rowtitle"><b class="fb-code" id="fbCode"></b><h2 id="fbTitle"></h2></div>
 <div id="fbPaper"></div><p id="fbStreet"></p><div class="fb-sheetactions"><button class="primary" id="fbOpen">Open drawing</button><details><summary>File details</summary><p id="fbFile"></p></details></div></section></div>`;
 const dialog=el('dialog');dialog.id='fbDrawing';dialog.setAttribute('aria-labelledby','fbDrawTitle');
 dialog.innerHTML=`<div class="fb-drawbar"><div><small id="fbFrom"></small><h2 id="fbDrawTitle"></h2></div><div><button id="fbMinus" aria-label="Zoom drawing out">−</button><button id="fbFit">Fit sheet</button><button id="fbPlus" aria-label="Zoom drawing in">+</button><button id="fbDone">Done</button></div></div><p id="fbKey" hidden>Teal · sidewalk runs    Amber · ramps and net ramp area</p><div id="fbScroll"><div id="fbDrawingPaper"></div></div><div role="status" id="fbDrawStatus"></div>`;
 document.body.append(dialog);
 let project=null, selected=null, query='',filter='All sheets',active=false,session=0,renderID=0,viewerID=0,zoom=1,size=[1,1],origin=null,indexJobs=new WeakMap();
 const visible=()=>active&&project===host.project();
 const thumbObserver=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){
  const img=entry.target;thumbObserver.unobserve(img);const s=img.sheet;const p=project;
  previewImage(host,p,s,135).then(url=>{if(img.isConnected)img.src=url;}).catch(()=>{img.hidden=true;});
 }},{root:$('fbRows'),rootMargin:'50px'});
 function details(){
  const token=++renderID,s=selected,p=project;const panel=root.querySelector('.fb-preview');panel.hidden=!s;if(!s)return;
  const d=sheetDescription(s);$('fbCode').textContent=d.code;$('fbTitle').textContent=d.title;
  $('fbStreet').textContent=d.streets||('Page '+s.page);
  $('fbFile').textContent=p.sources[s.source].name+' · Page '+s.page;
  const box=$('fbPaper');box.replaceChildren(el('span','Loading drawing…'));
  previewImage(host,p,s,880).then(url=>{if(token===renderID&&visible()){const img=el('img');img.src=url;img.alt=d.code+' '+d.title;box.replaceChildren(img);}}).catch(()=>{if(token===renderID)box.textContent='Preview unavailable. Open the drawing to retry.';});
 }
 function listing(){
  if(!visible())return;thumbObserver.disconnect();
  const groups=[...new Set(project.sheets.map(s=>sheetDescription(s).group))].sort();
  $('fbGroup').replaceChildren(...['All sheets',...groups].map(g=>new Option(g,g)));$('fbGroup').value=filter;
  const text=query.trim().toLowerCase(),sheetNo=/^([a-z]{0,4})[ .-]?(\d+(?:\.\d+)?)$/.exec(text);
  const sheets=project.sheets.filter(s=>{
   const d=sheetDescription(s);if(filter!=='All sheets'&&d.group!==filter)return false;
   if(sheetNo){
    const id=/^([a-z]{1,4})[ .-]?(\d+(?:\.\d+)?)$/i.exec(d.code);
    return id&&(!sheetNo[1]||id[1].toLowerCase()===sheetNo[1])&&id[2]===sheetNo[2];
   }
   return [d.code,d.title,d.streets].join(' ').toLowerCase().includes(text);
  });
  if(!sheets.includes(selected))selected=sheets[0];
  $('fbCount').textContent=(filter==='All sheets'?'Sheets':filter)+' · '+sheets.length;
  const rows=sheets.map(s=>{
   const d=sheetDescription(s),b=el('button',null,'fb-sheetrow'),img=el('img'),words=el('span'),heading=el('strong',d.title);
   img.alt='';img.sheet=s;b.setAttribute('aria-pressed',String(s===selected));words.append(el('small',d.code),heading,el('span',d.streets||'Page '+s.page));
   b.append(img,words);b.onclick=()=>{selected=s;for(const row of $('fbRows').children)row.setAttribute('aria-pressed',String(b===row));details();};return b;
  });
  if(!rows.length){const p=el('p',project.sheets.length?'No sheets match this search.':'Upload a plan set to view its sheets.');rows.push(p);
    if(!project.sheets.length){const b=el('button','Upload plans');b.onclick=()=>$('add').click();rows.push(b);}}
  $('fbRows').replaceChildren(...rows);for(const img of $('fbRows').querySelectorAll('img'))thumbObserver.observe(img);details();
 }
 function inspectMetadata(p,s){
  if(indexJobs.has(s))return indexJobs.get(s);
  const job=(async()=>{
   if(p.sources[s.source].type!=='pdf')return;
   const doc=await host.sourceDoc(p.sources[s.source]),titles=await bookmarkTitles(doc);
   const page=await doc.getPage(s.page);await indexSheet(s,page,titles.get(s.page));
  })().catch(()=>{/* Scanned drawings keep their basic file and page labels. */});
  indexJobs.set(s,job);return job;
 }
 async function openIndex(){
  const p=host.project();if(project!==p){project=p;filter=p.sheets.some(s=>sheetDescription(s).group==='Layout')?'Layout':'All sheets';query='';$('fbSearch').value='';selected=p.sheets.find(s=>sheetDescription(s).title==='Site layout');}
  $('fbProjectMeta').textContent=[p.name,p.sheets.length+' sheet'+(p.sheets.length===1?'':'s')].filter(Boolean).join(' · ');
  active=true;listing();const token=++session;
  // Read the embedded index first so the entire set is searchable while the
  // title blocks and street names are being filled in.
  for(const [i,source] of p.sources.entries()){
   if(source.type!=='pdf'||!visible()||token!==session)continue;
   try{
    const titles=await bookmarkTitles(await host.sourceDoc(source));
    for(const sh of p.sheets){
     if(sh.source!==i||meta.has(sh))continue;
     const d=sheetDescription(sh),title=titles.get(sh.page);
     if(title&&d.title==='Drawing')meta.set(sh,{...d,title,group:group(title,sh.pdfIntake?.kind||sheetKind(title))});
    }
   }catch{/* The source can still be browsed by page. */}
  }
  if(!visible()||token!==session)return;listing();
  for(const s of p.sheets){
   if(!visible()||token!==session)return;
   await inspectMetadata(p,s);
  }
  if(visible()&&token===session)listing();
 }
 $('fbSearch').oninput=e=>{query=e.target.value;listing();};$('fbGroup').onchange=e=>{filter=e.target.value;listing();};
 function fit(){
  const sc=$('fbScroll'),paper=$('fbDrawingPaper');if(!dialog.open)return;
  paper.style.width=Math.max(1,Math.min(sc.clientWidth-18,(sc.clientHeight-18)*size[0]/size[1])*zoom)+'px';
  $('fbMinus').disabled=zoom<=1;$('fbPlus').disabled=zoom>=6;
 }
 new ResizeObserver(fit).observe($('fbScroll'));
 $('fbFit').onclick=()=>{zoom=1;fit();$('fbScroll').scrollTo(0,0);};$('fbMinus').onclick=()=>{zoom=Math.max(1,zoom/1.5);fit();};$('fbPlus').onclick=()=>{zoom=Math.min(6,zoom*1.5);fit();};
 $('fbDone').onclick=()=>dialog.close();dialog.onclose=()=>{viewerID++;$('fbDrawingPaper').replaceChildren();origin?.focus({preventScroll:true});};
 async function openDrawing(s,records=null){
  if(!s||dialog.open)return;origin=document.activeElement;const p=host.project(),d=sheetDescription(s),token=++viewerID;
  $('fbFrom').textContent=p.name+' / '+(records?'Quantities':'Plan sheets');$('fbDrawTitle').textContent=d.code+' · '+d.title;
  $('fbKey').hidden=!records;$('fbDrawStatus').textContent='Opening drawing…';$('fbDrawingPaper').replaceChildren();zoom=1;dialog.showModal();
  const c=el('canvas');
  try{
   const dims=await drawSource(host,p,s,c,2600);if(token!==viewerID)return;size=dims;
   if(records){const ctx=c.getContext('2d');ctx.save();ctx.scale(c.width/dims[0],c.height/dims[1]);ctx.lineJoin='round';ctx.lineCap='round';
    for(const {m,category} of [...records].sort((a,b)=>Number(a.m.mode==='count')-Number(b.m.mode==='count'))){
     ctx.beginPath();if(m.mode==='count'){for(const [x,y] of m.points){ctx.moveTo(x+8,y);ctx.arc(x,y,8,0,Math.PI*2);}ctx.fillStyle='#E9AC44';ctx.fill();ctx.lineWidth=2;ctx.strokeStyle='#64451b';ctx.stroke();}
     else{m.points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));if(['area','volume'].includes(m.mode))ctx.closePath();
      if(category==='extra'){ctx.fillStyle='#e6ae3b77';ctx.fill();}
      ctx.strokeStyle=category==='walk'?'#167C6C':'#AB7324';ctx.lineWidth=4;ctx.stroke();}
    }ctx.restore();
   }
   $('fbDrawingPaper').replaceChildren(c);fit();$('fbScroll').scrollTo(0,0);$('fbDrawStatus').textContent='';
  }catch{if(token===viewerID)$('fbDrawStatus').textContent='Could not read this drawing. Close it and try again.';}
 }
 $('fbOpen').onclick=()=>openDrawing(selected);$('fbPaper').onclick=()=>openDrawing(selected);
 return {openIndex,openDrawing,async sourceLabels(p,sheets,refresh){
  const pending=sheets.filter(s=>!indexJobs.has(s));
  if(!pending.length)return;
  for(const s of pending)await inspectMetadata(p,s);
  if(host.project()===p&&document.body.dataset.acornPage==='quantity')refresh();
 },hide(){active=false;session++;renderID++;thumbObserver.disconnect();}};
}
