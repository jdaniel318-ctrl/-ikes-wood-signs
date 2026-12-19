
// takeoff-sheet-routing.mjs
const __acf57_2 = (() => {

// Use sheet descriptions and PDF destinations. A sheet number has no fixed meaning across projects.
function sheetKind(text) {
 const name = text.replace(/_/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
 if (/\b(?:utility|utilities|waterline|sanitary|sewer)\s+(?:plan|layout)\b/.test(name))return 'utility';
 if (/\bgrading plan\b/.test(name))return 'grading';
 if (/\b(cover|index of sheets|sheet index|general notes)\b/.test(name)) return 'cover';
 if (/\b(profiles?|details?|calculations?|erosion|sediment|swppp|grading|drainage|utility layout|storm water compliance|stormwater compliance)\b/.test(name)) return 'other';
 if (/\boverall\b.*\b(plan|layout)\b|\b(overall site|overall lot)\b/.test(name)) return 'overall';
 if (/\b(record(?:ed)?|final|subdivision|preliminary) plat\b|^(?:plat|plat of subdivision)$|\b(lot|parcel) (plan|layout)\b/.test(name)) return 'plat';
 if (/\b(site|paving|roadway|street|pavement) (plan|layout)\b|\bgeometric (plan|layout)\b/.test(name)) return 'layout';
 if (/\b(development master plan|master plan|key plan)\b/.test(name)) return 'master';
 return '';
}
const labels = {cover:'Cover', overall:'Overall plan', plat:'Lot layout', layout:'Site layout', master:'Master plan'};
function sheetLabel(s) {
 if(s.pdfIntake?.drawing)return 'Page '+s.page+' · '+(s.pdfIntake.code?s.pdfIntake.code+' · ':'')+s.pdfIntake.drawing;
 if(!/ · p\. \d+$/.test(s.title||''))return s.title;
 const info=s.pdfIntake, label=labels[info?.kind];
 if (label) return (info.code || 'Page '+s.page)+' · '+label;
 return info?.code && !s.title.startsWith(info.code+' · ') ? info.code+' · '+s.title : s.title;
}

async function bookmarkSheets(doc) {
 const hints=new Map();
 let outline;
 try { outline=await doc.getOutline(); } catch { return hints; }
 const entries=[];
 function collect(items) {
  for (const item of items || []) {
   if (item.items?.length) collect(item.items);
   if (item.dest && sheetKind(item.title)) entries.push(item);
  }
 }
 collect(outline);
 for (const item of entries) {
  try {
   const dest=typeof item.dest==='string'?await doc.getDestination(item.dest):item.dest;
   if (!Array.isArray(dest)) continue;
   const index=Number.isInteger(dest[0])?dest[0]:await doc.getPageIndex(dest[0]);
   if (index<0 || index>=doc.numPages || hints.has(index+1)) continue;
   const codes=item.title.replace(/_/g,' ').match(/\b[A-Z]{1,3}[-.]\d{1,3}(?:\.\d+)?\b/gi) || [];
   hints.set(index+1,{kind:sheetKind(item.title),code:codes.at(-1)?.toUpperCase()||''});
  } catch { /* A broken bookmark does not invalidate the other destinations. */ }
 }
 return hints;
}

function preferredSheet(sheets, mode) {
 const priority = mode==='lot' ? {plat:4,overall:4,layout:3,numbered:2,master:1}
                              : {layout:4,overall:3,plat:2,master:1};
 let choice=null, bestRank=0, bestCoverage=-1;
 for (const s of sheets) {
  const info=s.pdfIntake;
  const existing=mode==='lot'?s.lots?.length:s.marks?.length;
  const regular=priority[info?.kind]||0;
  const secondary=mode==='lot'&&info?.labelCount>=6?({grading:2.8,utility:1.9,road:1.7,drainage:1.6}[info.kind]||0):0;
  const rank=existing?5:regular||secondary;
  const coverage=existing || (mode==='lot'?info?.labelCount:0) || 0;
  if (rank && (rank>bestRank || rank===bestRank && coverage>bestCoverage)) {
   choice=s;bestRank=rank;bestCoverage=coverage;
  }
 }
 return choice;
}

return {sheetKind: sheetKind, sheetLabel: sheetLabel, bookmarkSheets: bookmarkSheets, preferredSheet: preferredSheet};
})();

// takeoff-drawings.mjs
const sheetKind = __acf57_2.sheetKind;
import {fullPlan} from './takeoff-full-plan.mjs?v=r42';
import {sheetText} from './takeoff-plan-reader.mjs?v=planview11';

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
 const title=s.pdfIntake?.drawing||kindTitles[kind]||(clean&&!/\.(pdf|jpeg|jpg|png|webp)\b|\bp\.\s*\d+$|[0-9a-f]{8}-[0-9a-f]{4}/i.test(clean)?clean:'Drawing');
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
 if(!s.pdfIntake?.drawing&&(title==='Drawing'||title===bookmark)){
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
 // Use the existing full-page drawing when available. A second render of
 // a compressed scan for its thumbnail can cost more than the entire file.
 const paper=host.currentPaper(s);
 if(paper&&paper.width>1&&paper.height>1){
  canvas.width=width;canvas.height=Math.max(1,Math.round(width*paper.height/paper.width));
  const g=canvas.getContext('2d');g.imageSmoothingQuality='high';
  g.drawImage(paper,0,0,width,canvas.height);
  return [paper.width,paper.height];
 }
 const source=p.sources[s.source],doc=await host.sourceDoc(source),ctx=canvas.getContext('2d');
 if(source.type==='pdf'){
  const page=await doc.getPage(s.page),view=page.getViewport({scale:1});
  const viewport=page.getViewport({scale:Math.min((width<=180?width*4:width)/view.width,Math.sqrt(9500000/(view.width*view.height)))});
  canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
  try{await page.render({canvasContext:ctx,viewport}).promise;}finally{page.cleanup();}
  if(width<=180&&canvas.width>width){
    const tiny=el('canvas');tiny.width=width;tiny.height=Math.max(1,Math.round(width*view.height/view.width));
    const g=tiny.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(canvas,0,0,width,tiny.height);
    canvas.width=width;canvas.height=tiny.height;ctx.drawImage(tiny,0,0);tiny.width=tiny.height=1;
  }
  return [view.width,view.height];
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
 root.innerHTML=`<div class="pcPlanAdd"><p id="fbProjectMeta"></p><div id="pcManage"><button type="button" id="pcRemove">Remove plan</button><button type="button" id="pcReplace" class="ac-pill">Replace plan</button></div><input id="pcReplacement" hidden type="file" accept="application/pdf,.pdf"></div><div class="fb-filter"><input type="search" id="fbSearch" aria-label="Search plan sheets" placeholder="Search sheet number, title or street"><select id="fbGroup" aria-label="Sheet group"></select></div>
 <div class="fb-library"><section class="fb-card fb-index"><h2 id="fbCount">Plan sheets</h2><div id="fbRows"></div></section>
 <section class="fb-card fb-preview"><div class="fb-rowtitle"><b class="fb-code" id="fbCode"></b><h2 id="fbTitle"></h2></div>
 <div id="fbPaper"></div><p id="fbStreet"></p><div class="fb-sheetactions"><button class="primary" id="fbOpen">Full screen</button><details><summary>File details</summary><p id="fbFile"></p></details></div></section></div>`;
 const {open:openDrawing}=fullPlan(host,sheetDescription);
 let project=null, selected=null, query='',filter='All sheets',active=false,session=0,renderID=0,indexJobs=new WeakMap();
 const visible=()=>active&&project===host.project();
 let thumbnailQueue=Promise.resolve();
 const thumbObserver=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){
  const img=entry.target;thumbObserver.unobserve(img);const s=img.sheet;const p=project;
  thumbnailQueue=thumbnailQueue.then(async()=>{
    if(!img.isConnected||!visible()||p!==project)return;
    // Wait for an in-flight preview and avoid decoding an image-only cover
    // for a thumbnail until the user actually opens it.
    const reuse=previews.get(s)?.get(880);
    if(!reuse&&(s.pdfIntake?.imageOnly||p.sources[s.source].data?.length>42000000)){img.hidden=true;return;}
    const url=await (reuse||previewImage(host,p,s,135));if(img.isConnected){img.hidden=false;img.src=url;}
  }).catch(()=>{img.hidden=true;});
 }},{root:$('fbRows'),rootMargin:'50px'});
 function details(){
  const token=++renderID,s=selected,p=project;const panel=root.querySelector('.fb-preview');panel.hidden=!s;if(!s)return;
  const d=sheetDescription(s);$('fbCode').textContent=d.code;$('fbTitle').textContent=d.title;
  $('fbStreet').textContent=d.streets||('Page '+s.page);
  $('fbFile').textContent=p.sources[s.source].name+' · Page '+s.page;
  const box=$('fbPaper');box.replaceChildren(el('span','Loading drawing…'));
  previewImage(host,p,s,880).then(url=>{if(token===renderID&&visible()){const img=el('img');img.src=url;img.alt=d.code+' '+d.title;box.replaceChildren(img);
    const thumb=$('fbRows').querySelector('[aria-pressed="true"] img');
    if(thumb?.sheet===s&&thumb.hidden)thumb.src=url;}}).catch(()=>{if(token===renderID)box.textContent='Preview unavailable. Open the drawing to retry.';});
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
    return (!sheetNo[1]&&(String(s.page)===sheetNo[2]||d.code===sheetNo[2]))||id&&(!sheetNo[1]||id[1].toLowerCase()===sheetNo[1])&&id[2]===sheetNo[2];
   }
   return [d.code,d.title,d.streets].join(' ').toLowerCase().includes(text);
  });
  if(!sheets.includes(selected))selected=sheets[0];
  $('fbCount').textContent=(filter==='All sheets'?'Sheets':filter)+' · '+sheets.length;
  const rows=sheets.map(s=>{
   const d=sheetDescription(s),b=el('button',null,'fb-sheetrow'),img=el('img'),words=el('span'),heading=el('strong',d.title);
   img.alt='';img.sheet=s;
   if(project.sources[s.source].data?.length>42000000){
    const tag=el('b','P. '+s.page,'pcPageNo');b.append(tag);img.hidden=true;
    img.onload=()=>{tag.hidden=true;img.hidden=false;};
   }
   b.setAttribute('aria-pressed',String(s===selected));words.append(el('small',d.code),heading,el('span',(project.sources.length>1?'File '+(s.source+1)+' · p. '+s.page+(s.pdfIntake?.date?' · '+s.pdfIntake.date:''):(d.streets||'Page '+s.page))));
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
   const page=await doc.getPage(s.page);try{await indexSheet(s,page,titles.get(s.page));}finally{page.cleanup();}
  })().catch(()=>{/* Scanned drawings keep their basic file and page labels. */});
  indexJobs.set(s,job);return job;
 }
 $('pcRemove').onclick=()=>host.removePlan();
 $('pcReplace').onclick=()=>host.chooseReplacement();
 $('pcReplacement').onchange=ev=>{const file=ev.target.files?.[0];ev.target.value='';if(file)host.replacePlan(file);};
 async function openIndex(reset=false){
  const p=host.project();if(project!==p||reset){project=p;filter=p.sheets.some(s=>sheetDescription(s).group==='Layout')?'Layout':'All sheets';query='';$('fbSearch').value='';selected=p.sheets.find(s=>s.pdfIntake?.primary&&s.pdfIntake?.run>=8)||p.sheets.find(s=>sheetDescription(s).title==='Site layout')||p.sheets.find(s=>host.currentPaper(s));}
  $('pcManage').hidden=!p.sources.length;
  $('fbProjectMeta').textContent=[p.name,p.sheets.length+' sheet'+(p.sheets.length===1?'':'s'),p.sources.length===1?p.sources[0].name:''].filter(Boolean).join(' · ');
  active=true;listing();const token=++session;
  const row=$('fbRows').querySelector('[aria-pressed="true"]');
  if(row){
   const scroller=$('fbRows');
   scroller.scrollTop=Math.max(0,row.getBoundingClientRect().top-scroller.getBoundingClientRect().top+scroller.scrollTop-scroller.clientHeight*.25);
  }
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
 $('fbOpen').onclick=()=>openDrawing(selected);$('fbPaper').onclick=()=>openDrawing(selected);
 return {openIndex,openDrawing,async sourceLabels(p,sheets,refresh){
  const pending=sheets.filter(s=>!indexJobs.has(s));
  if(!pending.length)return;
  for(const s of pending)await inspectMetadata(p,s);
  if(host.project()===p&&document.body.dataset.acornPage==='quantity')refresh();
 },hide(){active=false;session++;renderID++;thumbObserver.disconnect();
  if(project&&project!==host.project()){project=selected=null;$('fbRows').replaceChildren();$('fbPaper').replaceChildren();}
 }};
}
