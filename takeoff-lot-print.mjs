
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

// takeoff-lot-print.mjs
const sheetLabel = __acf57_2.sheetLabel;
// Browser-side, one US Letter page per lot. Only the cropped plan image and
// plotted geometry go into a handout. No project data or source PDF attachment.
import PDF from './takeoff-pdf-writer.mjs';
import {checkHome, contours, edgeNames, frontAngle, inside, placementKind, ready, rect} from './takeoff-setbacks.mjs?v=lotgauge13';
import {propertyMeasures} from './takeoff-property-measures.mjs?v=curbrelief23';


const {PDFDocument,StandardFonts,rgb,PDFName,PDFHexString,pushGraphicsState,popGraphicsState,rectangle,clip,endPath}=PDF;
const W=612,H=792,L=36,R=W-L,extent=R-L;
const mapBox={x:L,y:130,w:extent,h:340};
const color=hex=>rgb(...hex.match(/../g).map(c=>parseInt(c,16)/255));
const ink=color('1c2f4a'),blue=color('4259ad'),darkBlue=color('334886'),teal=color('08796f'),red=color('ad313f'),amber=color('945112');
const muted=color('51637b'),grey=color('687e95'),line=color('d3dee7'),paper=color('f2f6f9'),white=rgb(1,1,1);
const paleTeal=color('e1f3ef'),paleRed=color('fcebed'),paleAmber=color('fef2dc');
const yardsOrder=['Front','Side A','Side B','Side street','Other frontage','Rear','Rear tip'];
const roleLabel=r=>({'Other frontage':'2nd frontage','Side street':'Street side'})[r]||r;
const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
const clean=s=>String(s??'').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g,' ').replace(/\s+/g,' ').trim();
const fixed=(num,places=2)=>Number(num.toFixed(places)).toLocaleString('en-US',{maximumFractionDigits:places});
const precise=n=>fixed(n,4);
const dimension=h=>precise(h.width)+' × '+precise(h.depth)+' ft';
const valid=p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]);
const midpoint=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const limits=points=>{
 let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
 for(const [x,y] of points){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}
 return [l,t,r,b];
};
function abort(signal){
 if(!signal)return;
 signal.throwIfAborted?.();
 if(signal.aborted)throw signal.reason||new DOMException('Export canceled','AbortError');
}
const delay=()=>new Promise(r=>setTimeout(r,0));
const release=canvas=>{if(canvas){canvas.width=1;canvas.height=1;}};
function surface(w,h){
 const canvas=document.createElement('canvas');
 canvas.width=w;canvas.height=h;
 return canvas;
}
function viewport(points){
 const {x,y,w,h}=mapBox,[l,t,r,b]=limits(points);
 const k=Math.min((w-145)/Math.max(.001,r-l),(h-84)/Math.max(.001,b-t));
 const ox=x+w/2-k*(l+r)/2,oy=y+h/2-k*(t+b)/2;
 return {k,ox,oy,at:([u,v])=>[ox+k*u,oy+k*v]};
}

// Cache at most one raster across a batch. Individual exports render a sharp
// local crop. Repeated exports of different lots never embed the whole sheet.
function underlay(project,sourceDoc,batch,signal){
 let cached=null;
 async function render(page,canvas,transform){
  const task=page.render({canvasContext:canvas.getContext('2d'),viewport:page.getViewport({scale:1}),transform});
  const cancel=()=>task.cancel();
  signal?.addEventListener('abort',cancel,{once:true});
  try{await task.promise;}finally{signal?.removeEventListener('abort',cancel);}
 }
 async function load(s){
  const src=project.sources?.[s.source];
  if(!src||!sourceDoc||typeof document==='undefined')return null;
  if(cached?.src===src&&cached.page===s.page)return cached;
  release(cached?.canvas);
  cached={src,page:s.page};
  const data=await sourceDoc(src);abort(signal);
  if(src.type!=='pdf'){cached.image=data;return cached;}
  const page=await data.getPage(s.page);abort(signal);
  if(!batch){cached.pdf=page;return cached;}
  const {width:w,height:h}=page.getViewport({scale:1});
  const factor=Math.min(3850/Math.max(w,h),Math.sqrt(8400000/(w*h)),4);
  const canvas=surface(Math.ceil(w*factor),Math.ceil(h*factor));
  try{await render(page,canvas,[factor,0,0,factor,0,0]);}
  catch(e){release(canvas);throw e;}
  Object.assign(cached,{canvas,image:canvas,factor});
  return cached;
 }
 async function draw(book,s,view){
  let scratch;
  try{
   const bg=await load(s);abort(signal);
   if(!bg?.pdf&&!bg?.image)return false;
   const {x,y,w,h}=mapBox,ratio=batch?1.25:2.25;
   const {k,ox,oy}=view,dx=(ox-x)*ratio,dy=(oy-y)*ratio;
   scratch=surface(w*ratio,h*ratio);
   if(bg.pdf)await render(bg.pdf,scratch,[k*ratio,0,0,k*ratio,dx,dy]);
   else{
    const ctx=scratch.getContext('2d'),factor=k*ratio/(bg.factor||1);
    ctx.fillStyle='white';ctx.fillRect(0,0,scratch.width,scratch.height);
    ctx.setTransform(factor,0,0,factor,dx,dy);ctx.drawImage(bg.image,0,0);
   }
   abort(signal);
   const file=await new Promise(done=>scratch.toBlob(done,'image/jpeg',batch?.79:.90));
   if(!file)return false;
   const img=await book.doc.embedJpg(await file.arrayBuffer());
   book.page.drawImage(img,{x,y:H-y-h,width:w,height:h,opacity:.23});
   return true;
  }catch(e){
   abort(signal);
   // A missing remote plan must never suppress the plotted geometry.
   return false;
  }finally{release(scratch);}
 }
 return {draw,close(){release(cached?.canvas);cached=null;}};
}

async function documentFor(project,title){
 const doc=await PDFDocument.create();
 doc.setTitle([clean(project.name)||'Community',clean(title),'Lot fit'].filter(Boolean).join('  /  '));
 doc.setCreator('AcornDoor');doc.setAuthor('AcornDoor');doc.setProducer('AcornDoor');
 const [regular,bold]=await Promise.all([StandardFonts.Helvetica,StandardFonts.HelveticaBold].map(n=>doc.embedFont(n)));
 return {doc,regular,bold};
}

// Layout uses points measured down from the upper-left corner. Standard
// Latin names stay searchable. Other scripts are painted at print resolution.
function drawing(document){
 const {doc,regular,bold}=document,page=doc.addPage([W,H]),pending=[];
 let probe;
 function width(s,size,strong=false){
  const font=strong?bold:regular;
  try{return font.widthOfTextAtSize(s,size);}
  catch{
   if(typeof window==='undefined')return s.length*size;
   probe??=surface(1,1).getContext('2d');probe.font=(strong?'bold ':'')+size+'px Arial, sans-serif';
   return probe.measureText(s).width;
  }
 }
 function text(value,x,y,size=10,strong=false,tone=ink,max=extent,align='left',min=size){
  let s=clean(value);if(!s||max<=0)return;
  const font=strong?bold:regular;
  let w=width(s,size,strong);
  if(w>max&&size>min){size=Math.max(min,size*max/w);w=width(s,size,strong);}
  if(w>max+.001){
   const chars=Array.from(s);let low=0,high=chars.length;
   while(low+1<high){const n=(low+high)>>1;if(width(chars.slice(0,n).join('')+'…',size,strong)<=max)low=n;else high=n;}
   s=chars.slice(0,low).join('')+'…';w=width(s,size,strong);
  }
  const left=x-(align==='right'?w:align==='center'?w/2:0);
  try{font.encodeText(s);page.drawText(s,{x:left,y:H-y,size,font,color:tone});}
  catch{
   if(typeof window==='undefined'){
    page.drawText(s.replace(/[^\x20-\x7e]/g,'?'),{x:left,y:H-y,size,font,color:tone});return;
   }
   const k=4,stamp=surface(Math.ceil((w+1)*k),Math.ceil(size*1.6*k)),g=stamp.getContext('2d');
   g.scale(k,k);g.font=(strong?'bold ':'')+size+'px Arial, sans-serif';g.fillStyle='rgb('+[tone.red,tone.green,tone.blue].map(v=>Math.round(255*v)).join(',')+')';
   const baseline=size*1.15;g.fillText(s,0,baseline,w+.5);
   const h=stamp.height/k,sw=stamp.width/k;
   pending.push(doc.embedPng(stamp.toDataURL()).then(img=>page.drawImage(img,{x:left,y:H-y+baseline-h,width:sw,height:h})));
   release(stamp);
  }
 }
 function paragraph(value,x,y,size,max,lines=2,leading=12,tone=muted){
  let s='',row=0;
  for(const word of clean(value).split(' ')){
   const test=s?s+' '+word:word;
   if(s&&row<lines-1&&width(test,size)>max){
    text(s,x,y+row*leading,size,false,tone,max);s=word;row++;
   }else s=test;
  }
  text(s,x,y+row*leading,size,false,tone,max);
 }
 function box(x,y,w,h,fill,stroke,b=.7,opacity=1){
  page.drawRectangle({x,y:H-y-h,width:w,height:h,color:fill,borderWidth:stroke?b:0,borderColor:stroke,opacity});
 }
 function rule(a,b,tone=line,thickness=.7,dashArray){
  page.drawLine({start:{x:a[0],y:H-a[1]},end:{x:b[0],y:H-b[1]},thickness,color:tone,dashArray});
 }
 function dot([x,y],r,fill,stroke,b=.6){
  page.drawCircle({x,y:H-y,size:r,color:fill,borderWidth:stroke?b:0,borderColor:stroke});
 }
 function poly(points,fill,stroke,b=.7,opacity=1,dash){
  if(points.length<3)return;
  const path=points.map(([x,y],i)=>(i?'L':'M')+x.toFixed(3)+' '+y.toFixed(3)).join(' ')+' Z';
  page.drawSvgPath(path,{x:0,y:H,color:fill,borderColor:stroke,borderWidth:stroke?b:0,opacity,borderDashArray:dash});
 }
 return {doc,page,text,width,rule,box,dot,poly,paragraph,finish:()=>Promise.all(pending)};
}

function labelHouse(project,lot){
 const saved=lot.keptPlacement;
 if(saved?.home)return {home:saved.home,label:saved.custom?'Custom':project.housePlans?.find(m=>m.id===saved.modelId)?.name||'Saved footprint'};
 if(lot.home)return {home:lot.home,label:'Saved footprint'};
 return null;
}
function lotState(project,row){
 const sheet=row.sheet||project.sheets?.[row.sheetIndex],index=row.index??row.lotIndex;
 const lot=sheet?.lots?.[index]||row.lot;
 if(!sheet||!lot||!Array.isArray(lot.points)||lot.points.length<3||!lot.points.every(valid))throw new Error('Choose a lot with a traced boundary.');
 const yards=row.yards||(row.lot?.screeningNote?row.lot:lot);
 const scale=Number(row.scale??sheet.scale);
 const calibrated=Number.isFinite(scale)&&scale>0;
 const issue=!calibrated?'Set the drawing scale to calculate distances.':!Array.isArray(yards.roles)||yards.roles.length!==lot.points.length||!yards.rules?
  'Assign each property edge and its required yard.':ready(yards);
 const preliminary=!!(lot.needsPlanReview||yards.screeningNote||yards.yardEdgesUncertain);
 const house=row.house===undefined?labelHouse(project,lot):row.house;
 const home=house?.home;
 if(home&&(!valid(home.center)||![home.width,home.depth,home.angle].every(Number.isFinite)||home.width<=0||home.depth<=0))throw new Error('Check the house dimensions on '+lot.name+'.');
 const shape=calibrated&&home?rect(home,scale):null;
 const check=!issue&&shape?checkHome(yards,home,scale):null;
 const matches=Array.isArray(row.inlets)?row.inlets.filter(f=>f.curb&&f.id!=null&&valid(f.center)):[];
 const view=viewport([...lot.points,...(shape||[]),...matches.map(f=>f.center)]);
 const extra=check?.margins||{};
 const offsets=check?propertyMeasures(yards,home,scale):[];
 const names=new Set((yards.roles||[]).map(k=>edgeNames[k]).filter(Boolean));
 if(yards.apex!=null)names.add('Rear tip');
 if(yards.through)names.add('Other frontage');
 const measures=yardsOrder.flatMap(role=>{
  const witness=offsets.find(m=>m.role===role);
  if(!witness&&!names.has(role))return [];
  const key=({'Front':'front','Side A':'a','Side B':'b','Rear':'rear','Rear tip':'rear','Side street':'street','Other frontage':'front'})[role];
  const setback=yards.rules?.[key],margin=extra[role];
  return [{role,witness,setback,margin}];
 });
 const area=Math.abs(lot.points.reduce((sum,a,i)=>{const b=lot.points[(i+1)%lot.points.length];return sum+a[0]*b[1]-a[1]*b[0];},0))/2;
 const custom=!!(house?.custom||house?.label==='Custom'||(lot.keptPlacement?.custom&&house?.id==null&&home&&home.width===lot.keptPlacement.home.width&&home.depth===lot.keptPlacement.home.depth));
 const label=custom?'Custom':clean(house?.label)||'House box';
 return {sheet,index,lot,yards,home,house,shape,scale,check,preliminary,issue,matches,view,measures,label,
  calibrated,lotSF:calibrated?area*scale*scale:null,draft:!!row.draft,inlets:row.inlets};
}
function result(state){
 const {issue,check,house,home,yards}=state;
 const conflict=(title,why)=>({title,why,tone:red,light:paleRed});
 const review=(title,why)=>({title,why,tone:amber,light:paleAmber});
 if(issue)return review('Lot setup required',issue);
 if(!home)return review('No house placed','Review the yard assignments and house dimensions before choosing a placement.');
 if(!check.inLot)return conflict('Outside property','The footprint crosses or lies outside the property. Move or resize it before use.');
 if(!check.fits)return conflict('Setback conflict','The footprint extends beyond the buildable area. Check the highlighted setbacks.');
 const kind=placementKind(check);
 if(kind!=='standard'||house?.status==='pending'){
  const note=kind==='deeper'?'Front clearance exceeds the 1 ft target.':check.frontMargin<.5-1e-10?'Front clearance is under 0.50 ft.':'An additional yard clearance is under 1 ft.';
  return house?.status==='approved'?review('Recorded exception',note+' An exception was recorded for this placement.'):
   review('Approval required',note+' Review this placement before use.');
 }
 if(check.frontMargin<=.5+1e-10)return review('Front buffer warning','The footprint is exactly 6 inches inside the front setback. Check the placement tolerance.');
 return {title:'Within setbacks',why:clean(yards.screeningNote)||'The footprint meets the selected setbacks and placement buffers.',tone:teal,light:paleTeal};
}

// All witness endpoints come from the same finite line segments as Lot fit.
// Position callouts in page space so their type remains legible on short edges.
function crosses(a,b,box){
 let lo=0,hi=1;
 for(let i=0;i<2;i++){
  const diff=b[i]-a[i];
  if(Math.abs(diff)<1e-9){if(a[i]<box[i]||a[i]>box[i+2])return false;continue;}
  const from=(box[i]-a[i])/diff,to=(box[i+2]-a[i])/diff;
  lo=Math.max(lo,Math.min(from,to));hi=Math.min(hi,Math.max(from,to));if(hi<lo)return false;
 }
 return true;
}
const overlaps=(a,b,pad=2)=>a[0]<b[2]+pad&&a[2]>b[0]-pad&&a[1]<b[3]+pad&&a[3]>b[1]-pad;
function touches(ring,box){
 return ring.length&&(inside(midpoint(box.slice(0,2),box.slice(2)),ring)||ring.some((p,i)=>crosses(p,ring[(i+1)%ring.length],box)));
}
const closest=([x,y],[l,t,r,b])=>[clamp(x,l,r),clamp(y,t,b)];
const along=([x,y],[u,v],k)=>[x+k*u,y+k*v];
const vector=(a,b)=>{const d=distance(a,b)||1;return [(b[0]-a[0])/d,(b[1]-a[1])/d];};
function arrange(label,placed,boundary,house,witnesses,inlets){
 const {x,y,w,h}=mapBox,{a,direction,anchor,width,height,point}=label;
 const hx=width/2,hy=height/2;
 const phi=Math.atan2(direction[1],direction[0]);
 let best=null,score=Infinity;
 for(const delta of [0,20,-20,45,-45,70,-70,90,-90,120,-120,155,-155,180]){
  const angle=phi+Math.PI*delta/180,normal=[Math.cos(angle),Math.sin(angle)];
  const reach=Math.abs(normal[0])*hx+Math.abs(normal[1])*hy;
  for(const gap of [8,20,37,56,79]){
   const base=along(a,normal,reach+gap),cx=clamp(base[0],x+hx+7,x+w-hx-7),cy=clamp(base[1],y+hy+7,y+h-hy-7);
   const box=[cx-hx,cy-hy,cx+hx,cy+hy],tip=closest(anchor,box);
   let cost=distance(tip,anchor)+Math.abs(delta)*.24+Math.hypot(cx-base[0],cy-base[1])*.45;
   if(cost>=score)continue;
   if(touches(house,box))cost+=30000;
   if(touches(boundary,box))cost+=340;
   if(inside([cx,cy],boundary))cost+=65;
   for(const p of placed){
    if(overlaps(p.box,box,4))cost+=50000;
    if(crosses(anchor,tip,p.box))cost+=1200;
    if(p.anchor&&crosses(p.anchor,p.tip,box))cost+=1200;
   }
   for(const [from,to] of witnesses)if(crosses(from,to,box))cost+=650;
   for(const loc of inlets)if(distance(loc,closest(loc,box))<6)cost+=1000;
   if(house.some((p,i)=>crosses(anchor,tip,limits([p,house[(i+1)%house.length]]))))cost+=20;
   if(point&&distance(closest(anchor,box),anchor)<6)cost+=500;
   if(cost<score){best={...label,box,cx,cy,tip};score=cost;}
  }
 }
 return best;
}
function keyPlan(book,state,boundary,placed){
 const lots=state.sheet.lots;
 if(!lots||lots.length<10||lots.length>500)return;
 const {x,y,w,h}=mapBox,iw=123,ih=66;
 const corners=[[x+10,y+10],[x+w-iw-10,y+10],[x+10,y+h-ih-10],[x+w-iw-10,y+h-ih-10]];
 const corner=corners.find(([l,t])=>{
  const b=[l-7,t-7,l+iw+7,t+ih+7];
  return !touches(boundary,b)&&!placed.some(p=>overlaps(b,p.box)||crosses(p.anchor,p.tip,b));
 });
 if(!corner)return;
 const [ax,ay]=corner,shown=lots.filter(l=>Array.isArray(l.points)&&l.points.length>=3&&l.points.every(valid));
 if(!shown.length)return;
 const [l,t,r,b]=limits(shown.flatMap(lot=>lot.points));
 const k=Math.min((iw-19)/Math.max(.01,r-l),(ih-17)/Math.max(.01,b-t));
 const at=([u,v])=>[ax+iw/2+k*(u-(l+r)/2),ay+ih/2+k*(v-(t+b)/2)];
 book.box(ax,ay,iw,ih,white,line,.7,.96);
 for(const other of shown)book.poly(other.points.map(at),color('d8e1ec'),color('95a7bc'),.32);
 const bounds=limits(state.lot.points);
 const pin=at(midpoint(bounds.slice(0,2),bounds.slice(2)));
 book.dot(pin,5.6,white,blue,.75);book.dot(pin,3.3,blue);
 placed.push({box:[ax,ay,ax+iw,ay+ih]});
}
const layerName=h=>clean(h).replace(/\s*·\s*test$/i,'');
function houseCaption(book,state,at){
 const {home,scale,view,label,check}=state;
 const [u,v]=at(home.center),n=Math.min(home.width,home.depth)*view.k/scale;
 // A centered circular safe area fits at all house angles.
 const name=layerName(label),size=dimension(home),space=n*.815;
 const font=Math.min(11,space/book.width(size,1,true));
 const conflict=check&&!check.fits;
 if(font<6.5)return;
 const tone=conflict?red:white;
 if(conflict){
  const tw=Math.min(space,Math.max(book.width(size,font,true),book.width(name,Math.min(10.5,font),true)));
  book.box(u-tw/2-3,v-(n>44?14:7),tw+6,n>44?29:14,white,undefined,0,.95);
 }
 if(n>44){
  book.text(name,u,v-2,Math.min(10.5,font),true,tone,space,'center',7);
  book.text(size,u,v+font,Math.min(10,font),true,tone,space,'center',6.5);
 }else book.text(size,u,v+font*.34,font,true,tone,space,'center',6.5);
}
function dimensionMarks(book,state,boundary,house){
 const {at}=state.view;
 const {check,matches,home}=state;
 const center=home?at(home.center):midpoint(limits(boundary).slice(0,2),limits(boundary).slice(2));
 const items=[],witnesses=[],inlets=[];
 for(const {role,witness,margin} of state.measures){
  if(!witness)continue;
  const a=at(witness.a),b=at(witness.b),d=distance(a,b),anchor=a;
  const direction=d>.1?vector(b,a):vector(center,a);
  const name=roleLabel(role),amount=witness.feet.toFixed(2)+' ft';
  const width=Math.max(book.width(name,8,true),book.width(amount,10.4,true))+14;
  const tone=margin< -1e-6?red:ink;
  const n=[-direction[1],direction[0]];
  witnesses.push([a,b]);
  if(d>.1){
   book.rule(a,b,white,2.8);book.rule(a,b,tone,.85);
   for(const p of [a,b])book.rule(along(p,n,-3.2),along(p,n,3.2),tone,1.05);
  }else book.dot(a,2.4,red,white,.6);
  items.push({a,direction,anchor,name,amount,width,height:29,tone});
 }
 for(const inlet of matches){
  const a=at(inlet.center),direction=vector(center,a),name=String(inlet.id);
  const width=Math.max(22,book.width(name,9.5,true)+8);
  inlets.push(a);
  if(inlet.poly?.length>=3&&inlet.poly.every(valid))book.poly(inlet.poly.map(at),amber,white,.7);
  else book.dot(a,3,amber,white,.65);
  items.push({a,direction,anchor:a,width,height:20,point:true,name,tone:amber});
 }
 const placed=[];
 for(const label of items){
  const p=arrange(label,placed,boundary,house,witnesses,inlets);if(p)placed.push(p);
 }
 for(const {anchor,tip,tone,point} of placed){
  if(distance(anchor,tip)<1)continue;
  book.rule(anchor,tip,white,1.75);book.rule(anchor,tip,point?tone:muted,.7);
  if(point)book.dot(anchor,1.55,tone,white,.5);
 }
 for(const p of placed){
  const {box:[x,y],cx,cy,width,height,point,name,amount,tone}=p;
  if(point){
   book.box(x,y,width,height,amber,white,1);
   book.text(name,cx,cy+3.3,9.5,true,white,width-4,'center');
  }else{
   book.box(x,y,width,height,white,line,.7,.98);
   book.text(name,cx,y+10.5,8,true,muted,width-6,'center');
   book.text(amount,cx,y+23,10.4,true,tone,width-6,'center');
  }
 }
 return placed;
}
async function diagram(book,state,bg){
 const {x,y,w,h}=mapBox,{at,k}=state.view,{sheet,lot,shape,scale,yards,issue,check}=state;
 const {page,box,poly,rule,text}=book;
 const footprint=check&&!check.fits?red:blue;
 const boundary=lot.points.map(at),house=shape?.map(at)||[];
 const frame=[x,y,x+w,y+h];
 box(x,y,w,h,paper);
 page.pushOperators(pushGraphicsState(),rectangle(x,H-y-h,w,h),clip(),endPath());
 const rendered=await bg.draw(book,sheet,state.view);
 const neighbors=[];
 for(const other of sheet.lots||[]){
  if(other===lot||other.name===lot.name||!other.points?.length||!other.points.every(valid))continue;
  const pts=other.points.map(at),bounds=limits(pts);
  if(!overlaps(bounds,frame,0))continue;
  poly(pts,white,color('96a9bd'),.63,.36);
  neighbors.push({bounds,name:other.name});
 }
 poly(boundary,white,ink,1.5);
 const rings=issue?[]:contours(yards,scale);state.hasArea=rings.length>0;
 for(const ring of rings)poly(ring.map(at),paleTeal,teal,1.15,.8,[4,2]);
 if(house.length){
  if(check&&!check.fits){
   poly(house,red,red,1.45,.26);
   if(!check.inLot)poly(boundary,undefined,ink,1.35);
   for(const ring of rings)poly(ring.map(at),undefined,teal,1.15,1,[4,2]);
  }else poly(house,footprint,darkBlue,1.1,.98);
  houseCaption(book,state,at);
 }
 const placed=dimensionMarks(book,state,boundary,house);
 keyPlan(book,state,boundary,placed);
 if(!rendered){
  for(const {bounds:[l,t,r,b],name} of neighbors){
   const cx=(l+r)/2,cy=(t+b)/2;
   if(cx<x+32||cx>x+w-32||cy<y+12||cy>y+h-12)continue;
   const label=[cx-25,cy-8,cx+25,cy+8];
   if(!placed.some(p=>overlaps(p.box,label))&&!touches(boundary,label))text(name,cx,cy+3,9,true,grey,48,'center');
  }
 }
 page.pushOperators(popGraphicsState());
 box(x,y,w,h,undefined,line,.8);
 const labelY=y+h+20;
 rule([L+1,labelY-3],[L+17,labelY-3],ink,1.5);text('Property',L+23,labelY,9,false,muted);
 let x0=L+82;
 if(rings.length){
  rule([x0,labelY-3],[x0+17,labelY-3],teal,1.6,[4,2]);text('Buildable area',x0+22,labelY,9,false,muted);x0+=103;
 }
 if(house.length){
  box(x0,labelY-10,12,10,footprint);text('House box',x0+18,labelY,9,false,muted);x0+=85;
 }
 if(state.matches.length){
  box(x0,labelY-10,10,10,amber);text('Curb inlet',x0+16,labelY,9,false,muted);
 }
 if(state.calibrated){
  const factor=k/scale,target=77/factor,interval=10**Math.floor(Math.log10(target));
  const ft=([1,2,5].filter(n=>n*interval<=target).at(-1)||1)*interval;
  const span=ft*factor,left=R-span;
  text(precise(ft)+' ft',left-8,labelY,9,true,muted,68,'right');
  rule([left,labelY-2],[R,labelY-2],ink,1.15);
  for(const d of [0,.5,1])rule([left+d*span,labelY-7],[left+d*span,labelY-1],ink,1.05);
 }else text('Unscaled plan',R,labelY,9,true,amber,100,'right');
 return rendered;
}

function header(book,project,state,status,date){
 const {rule,text,box,width,dot}=book;
 const {lot,sheet,preliminary,draft}=state;
 box(L,32,25,25,blue);
 rule([41,51],[46,38],white,1.8);rule([46,38],[51,38],white,1.8);
 rule([51,38],[56,51],white,1.8);rule([44,46],[53,46],white,1.6);
 text('AcornDoor',69,50,15,true);
 rule([161,35],[161,54],line,.9);
 text('LOT FIT REVIEW',173,48.5,9.5,true,blue);
 text('Prepared '+date,R,48.5,9.5,false,muted,192,'right');
 rule([L,67],[R,67],line,.85);
 text(lot.name,L,97,29,true,ink,354,'left',16);
 const sheetName=clean(sheetLabel(sheet)||sheet.pdfIntake?.code||('Sheet '+(sheet.page||'')));
 const projectName=clean(project.name)||'Community';
 text(projectName,L,116,11,true,ink,210,'left',9);
 const projectW=Math.min(210,width(projectName,11,true));
 const cut=L+projectW+11;
 rule([cut,107],[cut,118],line,.95);
 text(sheetName,cut+11,116,10.5,false,muted,R-cut-199,'left',8.9);
 const sw=width(status.title,11,true)+35;
 box(R-sw,77,sw,24,status.light);
 dot([R-sw+13,89],3.1,status.tone);
 text(status.title,R-10,93,11,true,status.tone,sw-24,'right');
 const sub=[draft?'Draft':'',preliminary?'Preliminary yards':state.issue?'Setup pending':'Assigned yards'].filter(Boolean).join('  /  ');
 text(sub,R,116,9.6,false,muted,179,'right',8.5);
}
function marginText(n){
 const a=Math.abs(n),cut=a<=1e-6?0:a;
 const sign=n< -1e-6?'-':cut>0?'+':'';
 if(cut&&cut<.005)return cut<.00005?(n<0?'>-0.0001':'<0.0001'):sign+cut.toFixed(4);
 if([.5,1].some(t=>Math.abs(cut-t)>1e-10&&Math.abs(cut-t)<.005)){
  const s=cut.toFixed(4);
  return sign+([.5,1].includes(Number(s))?(cut<Number(s)?'<':'>'):'')+s;
 }
 return sign+cut.toFixed(2);
}
function clearanceTable(book,state){
 const {box,text,rule}=book,{measures,check}=state;
 const width=306,end=L+width;
 text('Property clearances',L,527,14.5,true);
 text('FEET',end,526,8.5,true,muted,65,'right');
 box(L,539,width,20,paper);
 const cols=[L+8,L+149,L+222,end-8];
 for(const [i,label] of ['Yard','House to line','Setback','Extra'].entries())
  text(label,cols[i],552.5,9,true,muted,i===0?85:64,i===0?'left':'right');
 if(!measures.length){
  book.paragraph('Assign front, side and rear yards to calculate property distances.',L,583,10.3,width-20,3,14,muted);
  return;
 }
 const height=Math.min(24,112/measures.length);
 for(const [i,{role,setback,witness,margin}] of measures.entries()){
  const baseline=559+(i+.5)*height+3.65;
  const danger=margin< -1e-6;
  const close=role==='Front'?margin<=.5+1e-10||margin>1+1e-10:margin<1-1e-10;
  const tone=danger?red:close?amber:teal;
  if(danger)box(L,559+i*height,width,height,paleRed);
  const vals=[roleLabel(role),witness?witness.feet.toFixed(2):'—',Number.isFinite(setback)?precise(setback):'—',
   Number.isFinite(margin)&&check.inLot?marginText(margin):'—'];
  vals.forEach((s,j)=>text(s,cols[j],baseline,10.3,j===1||j===3,j===3&&s!=='—'?tone:j===2?muted:ink,j===0?80:63,j===0?'left':'right',8.3));
  rule([L,559+(i+1)*height],[end,559+(i+1)*height],line,.55);
 }
}
function lotFacts(book,state){
 const {text,rule}=book,{home,house,label,lotSF,check,matches,yards}=state;
 const x=L+330,w=R-x;
 const pair=(key,value,y)=>{
  text(key,x,y,9.6,false,muted,78);text(value,R,y,10.1,true,ink,w-82,'right',8);
 };
 text('Placement',x,527,14.5,true);
 if(home){
  if(layerName(label)!==label)text('Example model',R,526,9.2,false,muted,111,'right');
  text(layerName(label),x,553,12.1,true,blue,99,'left',8.6);
  text(dimension(home),R,553,12.1,true,ink,w-108,'right',8.3);
  pair('Box area',fixed(home.width*home.depth)+' sq ft',573);
 }else if(state.lotSF!=null){
  pair('Lot area',fixed(lotSF,0)+' sq ft',553);pair('House box','Unplaced',573);
 }else{
  pair('Lot area','Scale required',553);pair('House box','Unplaced',573);
 }
 if(check){
  const turn=((home.angle-frontAngle(yards))%360+540)%360-180;
  const rotation=Math.abs(turn)<.05?'Aligned':fixed(Math.abs(turn),1)+'° '+(turn>0?'clockwise':'counterclockwise');
  pair('Front rotation',rotation,591);
 }else if(home)pair('From front','Unverified',591);
 else pair('Buildable area',state.issue?'Check yard edges':state.hasArea?'See plan':'None found',591);
 rule([x,603],[R,603],line,.7);
 if(matches.length){
  text('Curb inlets',x,619,10.2,true,ink);
  if(matches.length<=2)for(const [i,f] of matches.entries()){
   const y=637+i*21;
   text('#'+f.id,x,y,9.6,true,amber,30,'left',7.5);
   text(f.curb,x+32,y,9.2,false,muted,75,'left',7.5);
   const desc=clean(f.description).replace(/,\s*L\s*=\s*([\d.]+)'/i,' · $1 ft');
   text([desc,clean(f.sheet)].filter(Boolean).join('  /  '),R,y,9,true,ink,w-109,'right',7.6);
  }else{
   const items=matches.map(f=>'#'+f.id+(f.sheet?' ('+f.sheet+')':''));
   book.paragraph(items.join('    ·    '),x,635,9.3,w,3,12,muted);
  }
 }else{
  if(home&&lotSF!=null)pair('Lot area',fixed(lotSF,0)+' sq ft',621);
  if(house?.yardTurn?.neighbor)pair('Yard alignment',house.yardTurn.neighbor,640);
  else if(check)pair('Front buffer',marginText(check.frontMargin)+' ft',640);
  if(Array.isArray(state.inlets)&&!state.issue)text('No matched curb inlet on this view.',x,660,9.3,false,muted,w);
 }
}
function footer(book,state,status,rendered,index,total){
 const {box,text,rule}=book;
 let note=status.why;
 if(state.yards.apex!=null)note+=' Rear tip clearance uses the projected setback.';
 if(!rendered)note+=' Source image unavailable. Traced geometry shown.';
 if(state.draft)note='Unsaved preview. '+note;
 box(L,685,extent,42,paper);box(L,685,3,42,status.tone);
 text('REVIEW',L+13,709,9.1,true,status.tone,58);
 book.paragraph(note,L+76,book.width(note,9.7)>extent-90?702:709,9.7,extent-90,2,12.7,ink);
 rule([L,741],[R,741],line,.8);
 text('Planning review only. Verify the plat, easements and house projections before layout.',L,759,9.1,false,muted,467,'left',8);
 text((index+1)+'  /  '+total,R,759,9.1,true,muted,70,'right');
}
function bookmarks(doc,labels){
 if(labels.length<2)return;
 const ctx=doc.context,root=ctx.nextRef(),pages=doc.getPages(),refs=pages.map(()=>ctx.nextRef());
 labels.forEach((label,i)=>{
  const item={Title:PDFHexString.fromText(label),Parent:root,Dest:[pages[i].ref,'Fit']};
  if(i)item.Prev=refs[i-1];if(i+1<refs.length)item.Next=refs[i+1];
  ctx.assign(refs[i],ctx.obj(item));
 });
 ctx.assign(root,ctx.obj({Type:'Outlines',First:refs[0],Last:refs.at(-1),Count:refs.length}));
 doc.catalog.set(PDFName.of('Outlines'),root);
}

// A single {sheet,index,yards,house,inlets} or rows of the same shape.
// Set house:null to preserve an explicitly empty preview. In onFile mode,
// emit one Uint8Array at a time instead of retaining a combined document.
export async function lotPrint(options){
 const {project,sourceDoc,progress,onFile,signal,date=new Date()}=options;
 const rows=options.rows||[options];
 if(!rows.length)throw new Error('Add a traced lot before exporting.');
 abort(signal);
 const day=new Date(date).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
 const background=underlay(project,sourceDoc,rows.length>1,signal);
 let combined=null;
 const labels=[];
 try{
  for(const [i,row] of rows.entries()){
   abort(signal);
   const state=lotState(project,row),status=result(state),title=clean(state.lot.name);
   if(!combined)combined=await documentFor(project,onFile||rows.length===1?title:'');
   const output=drawing(combined);
   header(output,project,state,status,day);
   const rendered=await diagram(output,state,background);
   abort(signal);
   clearanceTable(output,state);
   lotFacts(output,state);
   footer(output,state,status,rendered,onFile?0:i,onFile?1:rows.length);
   await output.finish();abort(signal);
   if(onFile){
    const bytes=await combined.doc.save();abort(signal);await onFile(bytes,row,i);combined=null;
   }else labels.push(title);
   progress?.(i+1,rows.length);
   if(i+1<rows.length)await delay();
  }
  abort(signal);
  if(onFile)return null;
  bookmarks(combined.doc,labels);
  const bytes=await combined.doc.save();abort(signal);return bytes;
 }finally{background.close();}
}
