// Shared drawing primitives. Each export creates a fresh document with its own data.
// Render paths as PDF vectors to keep the house, heads and routes crisp on zoom.
import {homeLabel,mix,rateError} from './takeoff-irrigation-install.mjs?v=r77';

const W=792,H=612,L=25,R=W-L;
const currency=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const usd=n=>Number.isFinite(n)?currency.format(n):'—';
const num=(n,d=0)=>Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:d}):'—';
const mark=(...a)=>a.filter(Boolean).join('  ·  ');
const options=q=>mark(q.reverse?'Reverse':'Per plan',q.garage?'Garage '+q.garage.toLowerCase():null,q.porch?'Covered porch':'No porch');
const ink='21364C',soft='496077',green='106658',pale='EAF5F0',rule='D0DEE5',wash='F3F7FA',white='FFFFFF',rust='894919',amber='FFF3E1';
const zone=id=>id?['296FC1','03817B','8A4BC1','C25923','BF3774','4C7621','5756C1','986113'][(id-1)%8]:'253B58';

async function makeSheet(){
 const {default:P}=await import('./takeoff-pdf-writer.mjs');
 const pdf=await P.PDFDocument.create();
 const [reg,bold]=await Promise.all([P.StandardFonts.Helvetica,P.StandardFonts.HelveticaBold].map(f=>pdf.embedFont(f)));
 const chars=new Set(reg.getCharacterSet());
 const clean=v=>Array.from(String(v??'').replace(/\s+/g,' ').trim(),s=>chars.has(s.codePointAt(0))?s:'?').join('');
 const colors=new Map();
 function color(hex){
  if(!colors.has(hex))colors.set(hex,P.rgb(...hex.match(/../g).map(b=>parseInt(b,16)/255)));
  return colors.get(hex);
 }
 let page;
 function box(x,y,w,h,fill){
  page.drawRectangle({x,y:H-y-h,width:w,height:h,color:color(fill)});
 }
 function text(x,y,w,value,size=9,shade=ink,heavy=false,align='left'){
  const font=heavy?bold:reg;
  let str=clean(value);
  if(!str||w<=0)return;
  const width=()=>font.widthOfTextAtSize(str,size);
  const nw=width();
  if(nw>w){
   size=Math.max(size*.88,size*w/nw);
   if(width()>w){
    str=str.slice(0,Math.ceil(3*w/size));
    while(str.length>1&&width()>w-font.widthOfTextAtSize('…',size))str=str.slice(0,-1);
    str+='…';
   }
  }
  if(align==='right')x-=width();else if(align==='center')x-=width()/2;
  page.drawText(str,{x,y:H-y,size,font,color:color(shade)});
 }
 function table(x,columns,list,values,{height=15,limit=24,warning=()=>false}={}){
  if(list.length>limit)throw Error('Too many rows for this sheet.');
  const step=Math.min(height,(532-172)/Math.max(list.length,1));
  box(x,152,R-x,19,'EAF0F5');
  const line=(data,y,isHead=false,warn=false)=>{
   for(let j=0;j<columns.length;j++){
    const [caption,offset,width,right,heavy]=columns[j];
    const cell=isHead?caption:data[j];
    const first=Array.isArray(cell)?cell[0]:cell;
    const top=Array.isArray(cell)?y-4.4:y;
    const emph=j===columns.length-1||heavy;
    const put=(v,at,sz,c,b)=>text(x+offset,at,width,v,sz,c,b,right?'right':'left');
    put(first,top,isHead?8:8.65,isHead?soft:warn?rust:j===columns.length-1?green:ink,isHead||emph);
    if(Array.isArray(cell))put(cell[1],top+9.7,7.65,warn?rust:soft,false);
   }
  };
  line([],164.5,true);
  list.forEach((v,i)=>{
   const y=172+i*step,warn=warning(v);
   if(warn||i%2===1)box(x,y,R-x,step,warn?amber:wash);
   line(values(v),y+step/2+3,false,warn);
  });
 }
 function lotMap(q,p){
  const x=25,y=152,w=299,h=337;
  const bounds=[...q.boundary,...q.drive];
  const xs=bounds.map(a=>a[0]),ys=bounds.map(a=>a[1]);
  const left=Math.min(...xs),top=Math.min(...ys),width=Math.max(...xs)-left,height=Math.max(...ys)-top;
  const k=Math.min((w-41)/width,(h-31)/height);
  const ox=x+(w-width*k)/2-left*k,oy=y+(h-height*k)/2-top*k-4;
  const xy=([a,b])=>[ox+k*a,oy+k*b];
  const point=pt=>{const [a,b]=xy(pt);return {x:a,y:H-b};};
  function path(points,fill,stroke,sw=.55){
   if(!points?.length)return;
   const d=points.map((pt,i)=>(i?'L':'M')+xy(pt).map(v=>v.toFixed(2)).join(' ')).join(' ')+(fill?' Z':'');
   page.drawSvgPath(d,{x:0,y:H,...(fill?{color:color(fill)}:{}),...(stroke?{borderColor:color(stroke),borderWidth:sw}:{})});
  }
  function segment(a,b,shade,thick=1){
   page.drawLine({start:{x:a[0],y:H-a[1]},end:{x:b[0],y:H-b[1]},thickness:thick,color:color(shade)});
  }
  function dot(a,r,shade,label){
   page.drawCircle({x:a[0],y:H-a[1],size:r,borderWidth:.65,borderColor:color(white),color:color(shade)});
   if(label)text(a[0],a[1]+r*.40,1.64*r,label,1.15*r,white,true,'center');
  }
  box(x,y,w,h,'F4F8FA');
  page.pushOperators(P.pushGraphicsState(),P.rectangle(x,H-y-h,w,h),P.clip(),P.endPath());
  path(q.boundary,'DFF0E7','668978');
  // Front beds are clipped at the property line, as on the live plan.
  const lotPath=q.boundary.map(point);
  page.pushOperators(P.pushGraphicsState(),P.moveTo(lotPath[0].x,lotPath[0].y),...lotPath.slice(1).map(a=>P.lineTo(a.x,a.y)),P.closePath(),P.clip(),P.endPath());
  for(const b of p.beds||[])path(b,'E9CC9F');
  page.pushOperators(P.popGraphicsState());
  for(const a of q.sidewalks||[])path(a,'DFE6EA','BAC9CD');
  for(const a of [q.drive,...q.walks])path(a,'F8F7EF','A1ABA8');
  for(const part of q.parts)path(part.points,({body:'506980',garage:'BDD5EA',porch:'F6DD9D'})[part.kind]||'CCD1D4','324B61');
  for(const a of q.inlets||[])if(a.poly)path(a.poly,'929FB1','526175');
  path([...q.boundary,q.boundary[0]],null,'557D6F',.75);
  for(const r of p.pipes)path(r.points,null,white,2.4);
  for(const r of p.pipes)path(r.points,null,zone(r.zone),r.zone?1.15:1.9);
  const wire=p.wire||[];
  for(let i=1;i<wire.length;i++)page.drawLine({start:point(wire[i-1]),end:point(wire[i]),thickness:1.3,color:color('973F73'),dashArray:[3,1.5]});
  p.heads.forEach((a,i)=>dot(xy([a.x,a.y]),Math.max(3.2,Math.min(4.8,k*2.1)),zone(a.zone),String(i+1)));
  const marks=[[p.source,'S','153855'],[p.manifold,'V','734725'],[p.controller,'C','973F73']].filter(a=>a[0]);
  const labels=[];
  for(const [pt,letter,shade] of marks){
   const a=xy(pt);
   if(letter==='C'){
    // The controller often sits on the inside of a wall beside a head.
    // Move the label toward the garage center and pin the actual location.
    const garage=q.parts.find(part=>part.kind==='garage')?.points.map(xy)||[];
    const middle=garage.length?[0,1].map(axis=>garage.reduce((n,w)=>n+w[axis],0)/garage.length):a;
    const alpha=Math.min(1,14/(Math.hypot(a[0]-middle[0],a[1]-middle[1])||1));
    const label=a.map((n,j)=>n+(middle[j]-n)*alpha);
    segment(a,label,shade,1);dot(a,2.3,shade);dot(label,6.5,shade,letter);continue;
   }
   const b=[a[0]<x+w/2?x+9:x+w-9,Math.min(y+h-18,Math.max(y+9,a[1]))];
   for(let i=0;i<6&&labels.some(v=>v[0]===b[0]&&Math.abs(v[1]-b[1])<16);i++)b[1]+=a[1]>y+h/2?-16:16;
   labels.push(b);segment(a,b,white,1.7);segment(a,b,shade,.85);dot(a,2.8,shade);dot(b,6.5,shade,letter);
  }
  text(x+w/2,y+h-5,w-15,'STREET',7,soft,true,'center');
  page.pushOperators(P.popGraphicsState());
  text(x+w/2,501,w-8,'S  Supply    V  Valves    C  Controller    – –  Control cable',8.4,soft,true,'center');
  const z=p.zones.length;
  if(z<=10){
   const step=(w-4)/z;
   p.zones.forEach((a,i)=>{const mid=x+2+step*(i+.5);box(x+4+step*i,510,step-4,3,zone(a.id));text(mid,524,step-3,'Z'+a.id+' · '+a.heads,8,ink,true,'center');});
  }else text(x+w/2,522,w-6,z+' zones · Numbers identify individual heads.',8.5,soft,true,'center');
 }
 return {pdf,box,text,table,lotMap,add:()=>{page=pdf.addPage([W,H]);}};
}

export async function productionPDF({results,plans,order,project,selection,fullPlan,alive=()=>true,progress=()=>{}}){
 const {pdf,box,text,table,lotMap,add}=await makeSheet();
 const date=new Date().toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
 const lot=Number.isInteger(selection),byLot=selection==='lots',packet=selection==='packet',n=results.length;
 if(!n||lot&&(selection<0||selection>=n)||(!lot&&!byLot&&!packet&&selection!=='order'))throw Error('Select an irrigation sheet.');
 const title=lot?results[selection].name+' · Irrigation install':byLot?'Installed costs by lot':'Community material list';
 pdf.setTitle(mark(project.name,packet?'Irrigation production packet':title));pdf.setAuthor('AcornDoor');pdf.setSubject('Production estimate · Irrigation');
 const indicesToPrint=packet?results.map((_,i)=>i).filter(i=>!order.lots[i].error):[];
 const lists=Math.ceil(n/16),rows=Math.ceil(n/lists);
 const pages=packet?1+lists+indicesToPrint.length:byLot?lists:1;
 const scope=order.priced+' of '+n+' lots priced';
 const basis=mark(order.bidId==='library'&&!project.irrigationPrices?'Starter material rates':order.bidName,project.irrigationInstall&&!rateError(project.irrigationInstall)?'Saved crew rates':'Example crew rates');
 const excluded=results.filter((_,i)=>order.lots[i].error).map(q=>q.name);
 const checks=results.filter((q,i)=>!order.lots[i].error&&q.status==='review').length;
 function moneyBox(x,width,label,amount,note,accent=false){
  text(x+10,102,width-18,label,8.5,accent?'D3EDE5':soft,true);
  text(x+10,121,width-18,usd(amount),16,accent?white:ink,true);
  text(x+10,134,width-18,note,8.1,accent?'D3EDE5':soft);
 }
 function header(no,heading,sub,totals){
  const lot=totals!==order;
  add();
  box(0,0,W,4,green);
  text(L,24,228,'AcornDoor   /   IRRIGATION   /   INTERNAL COSTS',9,green,true);
  text(258,24,338,project.name,10,ink,true);
  text(R,24,165,date+'     /     '+no+' of '+pages,8.8,soft,true,'right');
  text(L,55,540,heading,22,ink,true);
  text(R,54,195,lot?'LOT ESTIMATE   /   USD':scope,10,excluded.length&&!lot?rust:green,true,'right');
  text(L,73,R-L,sub,10,soft);
  box(L,86,R-L,56,wash);
  if(totals.error||!lot&&!order.priced){
   text(L+10,109,R-L-20,'Excluded from pricing',13,rust,true);
   text(L+10,128,R-L-20,totals.error||'No valid layouts to price.',10,ink);
   return;
  }
  box(575,86,R-575,56,green);
  box(268,95,.8,38,rule);box(418,95,.8,38,rule);
  moneyBox(L,243,'Delivered materials',totals.delivered,mark(usd(totals.total)+' net',usd(totals.freight)+' freight',usd(totals.tax)+' tax'));
  moneyBox(268,150,'Labor',totals.labor,num(totals.laborHours,2)+' person hours');
  moneyBox(418,157,'Equipment',totals.equipment,num(totals.machineHours,2)+' machine hours');
  moneyBox(575,R-575,lot?'Installed on this lot':'Installed community',totals.installed,
   lot?num(totals.trench)+' ft of trench':usd(totals.installed/order.priced)+' per priced lot',true);
 }
 function footer(primary,secondary,flag=false){
  box(L,539,R-L,22,flag?amber:pale);
  text(L+8,553,R-L-16,primary,9,flag?rust:green,true);
  text(L,575,R-L,secondary,8.7,soft);
  box(L,583,R-L,.6,rule);
  text(L,597,R-L,order.bidWarning||mark('Production estimate only',basis,'Excludes permits and testing. Confirm rates, supply and backflow before ordering.'),8.5,order.bidWarning?rust:soft,true);
 }
 function communitySheet(){
  header(1,title,mark('Consolidated purchase quantities',order.lines.length+' materials',num(order.trench)+' ft of trench',checks?checks+' layouts to review':''),order);
  const cols=[['Material',7,180],['Supplier',196,133],['Needed',404,67,true],['Packs × size',501,89,true],['Buy',577,68,true],['Net / pack',652,67,true],['Total',735,76,true]];
  table(L,cols,order.lines,r=>[r.name,r.supplier,num(r.qty)+' '+r.unit,num(r.packs)+' × '+num(r.pack),num(r.packs*r.pack)+' '+r.unit,usd(r.netPrice),usd(r.total)]);
  const counts=mix(plans.filter((_,i)=>!order.lots[i].error));
  footer(mark('Manifolds',counts||'Check layouts',usd(order.savings)+' discounts included'),excluded.length?'Excluded from these totals · '+excluded.join(', '):'Quantities include takeoff allowances. Each material rounds up once to the next whole pack for this order.');
 }
 function lotPages(no,start,end){
  header(no,'Installed costs by lot',mark(packet?'Individual plans start on page '+(lists+2):'Community totals on every page','Rows '+(start+1)+'–'+end+' of '+n,checks?checks+' layouts to review':''),order);
  const cols=[['Lot',6,53,false,true],['House and placement',64,179,false,true],['Area (sf)',282,40,true],['Heads',318,31,true],['Zones',353,30,true],['Trench (ft)',406,48,true],['Delivered',488,75,true],['Labor',564,70,true],['Equipment',643,73,true],['Installed',735,86,true]];
  const indices=Array.from({length:end-start},(_,i)=>start+i);
  table(L,cols,indices,i=>{
   const q=results[i],p=plans[i],a=order.lots[i];
   const id=[q.name,packet&&!a.error?'p. '+(indicesToPrint.indexOf(i)+lists+2):q.code||''];
   if(a.error)return [id,[homeLabel(q)||'No home',q.reason||a.error],null,null,null,null,null,null,null,'Excluded'];
   return [id,[homeLabel(q),options(q)],num(q.houseSF),num(p.heads),num(p.zones),num(a.trench),usd(a.delivered),usd(a.labor),usd(a.equipment),usd(a.installed)];
  },{height:24,limit:16,warning:i=>!!order.lots[i].error});
  footer(mark('Delivered includes materials, freight and tax',usd(order.total)+' net',usd(order.freight)+' freight',usd(order.tax)+' tax'),
   mark('Area includes house, garage and selected porch',excluded.length?excluded.length+' excluded lots are omitted from totals':'All lots included','Shared purchases reflect each lot’s takeoff.'));
 }
 function installation(i,no=1){
  const q=results[i],p=fullPlan(i),a=order.lots[i];
  if(p.error||a.error)throw Error('Check lot layout before generating its installation sheet.');
  header(no,mark(q.name,homeLabel(q)),mark(q.code,options(q),num(q.houseSF)+' sq ft footprint',num(p.heads.length)+' heads',num(p.zones.length)+' zones',num(p.coverage,1)+'% sod reach'),a);
  lotMap(q,p);
  const cols=[['Installation materials',7,163],['Supplier',176,102],['Needed',344,60,true],['Lot share',423,72,true]];
  table(335,cols,a.lines,r=>[r.id==='manifold'?r.name+' · '+p.zones.length+' outlets':r.name,r.supplier,num(r.qty)+' '+r.unit,usd(r.total)]);
  const flags=p.warnings||[],extra=mark(q.status==='review'?'Check placement':'',p.omitted?num(p.omitted)+' sq ft isolated':'',p.crossings?p.crossings+(p.crossings===1?' crossing':' crossings'):'',p.bedSF?num(p.bedSF)+' sq ft front beds excluded':'');
  footer(mark(num(p.area)+' sq ft sod',num(p.unreached)+' sq ft beyond reach',num(p.wireLength,1)+' ft cable route',extra,flags.length?flags.length+' field checks in Lot plan':''),mark('Z = zone and head count',plans[i].basis+' inputs',q.irrigationOverride?'House override':q.irrigationNotice?'House changed':'Lot quantities',scope,'Lot share reflects the combined order. Check service positions.'),q.status==='review'||p.coverage<95||p.omitted>0);
 }
 for(let i=0;i<pages;i++){
  if(!alive())throw Error('Export closed.');
  progress('Sheet '+(i+1)+' / '+pages);
  if(packet){
   if(i===0)communitySheet();
   else if(i<=lists)lotPages(i+1,(i-1)*rows,Math.min(i*rows,n));
   else installation(indicesToPrint[i-lists-1],i+1);
  }else if(lot)installation(selection);
  else if(byLot)lotPages(i+1,i*rows,Math.min((i+1)*rows,n));
  else communitySheet();
  await new Promise(resolve=>setTimeout(resolve,0));
 }
 if(!alive())throw Error('Export closed.');
 return new Blob([await pdf.save()],{type:'application/pdf'});
}

// A separate fresh document, never a redacted or hidden production sheet.
// Only allowlisted takeoff data and the physical drawing enter this renderer.
export async function installerPDF({scope:s,mode='summary',index,drawing,alive=()=>true,progress=()=>{}}){
 const one=mode==='single',packet=mode==='packet';
 const lots=one?s.lots.filter(r=>r.i===index):packet?s.lots:[];
 if(!s.lots.length||one&&!lots.length||!['single','packet','summary'].includes(mode))throw Error('Select a valid bid scope.');
 const {pdf,add,box,text,table,lotMap}=await makeSheet();
 const date=new Date().toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
 const excluded=s.excluded.map(r=>r.name).join(', ');
 const overflow=!one&&excluded.length>87,extra=overflow?Math.ceil(s.excluded.length/24):0;
 const pages=(one?0:1)+extra+lots.length;
 let pageNo=0;
 pdf.setTitle(mark(s.community,'Irrigation quantities',one?lots[0].name:packet?'Lot plans':'Community'));
 pdf.setSubject('Preliminary irrigation quantities for installation bids');pdf.setAuthor('AcornDoor');
 function start(title,sub,r,flag){
  add();progress('Preparing sheet '+(++pageNo)+' of '+pages);
  box(0,0,W,4,green);
  text(L,24,250,'AcornDoor   /   IRRIGATION   /   INSTALLER BID',9,green,true);
  text(281,24,303,s.community,10,ink,true);
  text(R,24,178,date+'     /     '+pageNo+' of '+pages,9,soft,true,'right');
  text(L,53,525,title,21,ink,true);
  text(R,52,205,flag,10,green,true,'right');
  text(L,71,R-L,sub,10,soft);
  box(L,83,R-L,59,pale);
  const stats=[['Sprinkler heads',num(r.heads)],['Zones',num(r.zones)],['Trenching',num(r.trench,1)+' ft'],
   [r===s?'Layouts to review':'Sod target',r===s?num(r.review):num(r.sod)+' sq ft']];
  stats.forEach(([title,value],i)=>{
   const x=L+(R-L)/4*i;
   if(i)box(x,94,.7,37,'C3DDD4');
   text(x+12,102,161,title,9,green,true);
   text(x+12,126,161,value,17,ink,true);
  });
 }
 function finish(r,warning){
  box(L,539,R-L,20,warning?amber:pale);
  text(L+8,552,R-L-16,warning||'Preliminary quantities. Confirm water supply, coverage, pipe sizing and backflow requirements.',9,warning?rust:green,true);
  const arcs=r.nozzles.split(' · ');
  const groups=['short','medium','long'].map((size,k)=>{
   const entries=arcs.filter(a=>a.endsWith(' '+size)).map(a=>a.slice(0,-size.length-1));
   return entries.length?['Up to 10 ft','Over 10 to 15 ft','Over 15 ft'][k]+' — '+entries.join(', '):'';
  });
  text(L,573,R-L,mark('Nozzle mix',...groups),8.6,soft);
  box(L,581,R-L,.6,rule);
  text(L,597,R-L,s.reply,9,ink,true);
 }
 if(!one){
  start('Irrigation quantities',s.request,s,s.lots.length+' of '+s.total+' lots included');
  const cols=[['Category',8,154],['Material',173,211],['Breakdown',396,241],['Quantity',732,83,true]];
  table(L,cols,s.items,(m)=>[m.group,m.name,m.id==='manifold'?s.manifolds:'',num(m.qty)+' '+m.unit]);
  const warn=mark(overflow?s.excluded.length+' excluded lots on the following sheets':excluded?'Excluded — '+excluded:'',
   s.examples?s.examples+' lots with example inputs':'',s.drafts?'Includes unsaved draft':'');
  finish(s,warn);
  for(let j=0;j<extra;j++){
   if(!alive())throw Error('Closed.');
   start('Lots excluded from this request','Do not include these lots in the installation bid.',s,'Excluded lots');
   table(L,[['Lot',8,440],['Sheet',732,260,true]],s.excluded.slice(24*j,24*(j+1)),a=>[a.name,a.code]);
   finish(s,'These lots have no complete takeoff. They are excluded from all quantities.');
  }
 }
 for(const r of lots){
  if(!alive())throw Error('Closed.');
  start(mark(r.name,r.home),mark(r.code,r.placement,Number.isFinite(r.footprint)?num(r.footprint)+' sq ft footprint':'',
   Number.isFinite(r.beds)?num(r.beds)+' sq ft front beds excluded':'',Number.isFinite(r.reach)?num(r.reach,1)+'% sampled sod reach':''),r,'Preliminary installation plan');
  lotMap(...drawing(r));
  table(335,[['Installation materials',8,282],['Quantity',422,110,true]],r.items,
   m=>[m.id==='manifold'?m.name+' · '+r.zones+' outlets':m.name,num(m.qty)+' '+m.unit]);
  finish(r,mark(r.review?'Review layout':'',r.draft?'Unsaved draft':r.example?'Example inputs':'',s.request));
  await new Promise(resolve=>setTimeout(resolve,0));
 }
 if(!alive())throw Error('Closed.');
 return new Blob([await pdf.save()],{type:'application/pdf'});
}
