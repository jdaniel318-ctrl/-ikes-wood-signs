// Shared drawing primitives. Each export creates a fresh document with its own data.
// Render paths as PDF vectors to keep the house, heads and routes crisp on zoom.
import {homeLabel,mix,rateError} from './takeoff-irrigation-install.mjs?v=r80a';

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
 function table(x,columns,list,values,{height=15,limit=24,warning=()=>false,end=R,size=8.65,link}={}){
  if(list.length>limit)throw Error('Too many rows for this sheet.');
  const step=Math.min(height,(532-172)/Math.max(list.length,1));
  box(x,152,end-x,19,'EAF0F5');
  const line=(data,y,isHead=false,warn=false)=>{
   for(let j=0;j<columns.length;j++){
    const [caption,offset,width,right,heavy]=columns[j];
    const cell=isHead?caption:data[j];
    const first=Array.isArray(cell)?cell[0]:cell;
    const top=Array.isArray(cell)?y-4.4:y;
    const emph=j===columns.length-1||heavy;
    const put=(v,at,sz,c,b)=>text(x+offset,at,width,v,sz,c,b,right?'right':'left');
    put(first,top,isHead?8:size,isHead?soft:warn?rust:j===columns.length-1?green:ink,isHead||emph);
    if(Array.isArray(cell))put(cell[1],top+9.7,7.65,warn?rust:soft,false);
   }
  };
  line([],164.5,true);
  list.forEach((v,i)=>{
   const y=172+i*step,warn=warning(v);
   if(warn||i%2===1)box(x,y,end-x,step,warn?amber:wash);
   line(values(v),y+step/2+3,false,warn);
   if(link)jump(x,y,end-x,step,link(v));
  });
 }
 function lotMap(q,p,w=299,scope=p){
  const cut=scope.cutY??p.cutY;
  const partial=Number.isFinite(cut)&&q.boundary.some(a=>a[1]<cut);
  const x=25,y=152,h=partial?323:337;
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
   if(label){
    const size=r*Math.min(1.15,2.8/label.length);
    text(a[0],a[1]+size*.35,1.64*r,label,size,white,true,'center');
   }
  }
  box(x,y,w,h,'F4F8FA');
  page.pushOperators(P.pushGraphicsState(),P.rectangle(x,H-y-h,w,h),P.clip(),P.endPath());
  path(q.boundary,'DFF0E7','668978');
  // Front beds are clipped at the property line, as on the live plan.
  const lotPath=q.boundary.map(point);
  page.pushOperators(P.pushGraphicsState(),P.moveTo(lotPath[0].x,lotPath[0].y),...lotPath.slice(1).map(a=>P.lineTo(a.x,a.y)),P.closePath(),P.clip(),P.endPath());
  for(const b of p.beds||[])path(b,'E9CC9F');
  // Plan coordinates increase toward the street. Mask non-target lawn
  // inside the lot outline, then draw all real site features and routes.
  if(partial){
   const edge=oy+k*cut;
   const depth=Math.min(h,Math.max(0,edge-y));
   page.pushOperators(P.pushGraphicsState(),P.rectangle(x,H-y-depth,w,depth),P.clip(),P.endPath());
   box(x,y,w,depth,'F1F3F6');
   for(let a=x-depth;a<x+w;a+=8)segment([a,y+depth],[a+depth,y],'D0D8DF',.6);
   page.pushOperators(P.popGraphicsState());
   if(edge>=y&&edge<y+h)page.drawLine({start:{x,y:H-edge},end:{x:x+w,y:H-edge},thickness:1.25,color:color('356476'),dashArray:[4,2]});
  }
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
  const marks=[[p.source,'S','153855'],[p.manifold,'V','734725'],[p.controller,'C','973F73']].filter(a=>a[0]);
  const labels=[],reserved=[];
  for(const [pt,letter,shade] of marks){
   const a=xy(pt);
   if(letter==='C'){
    // The controller often sits on the inside of a wall beside a head.
    // Move the label toward the garage center and pin the actual location.
    const garage=q.parts.find(part=>part.kind==='garage')?.points.map(xy)||[];
    const middle=garage.length?[0,1].map(axis=>garage.reduce((n,w)=>n+w[axis],0)/garage.length):a;
    const alpha=Math.min(1,14/(Math.hypot(a[0]-middle[0],a[1]-middle[1])||1));
    const label=a.map((n,j)=>n+(middle[j]-n)*alpha);
    reserved.push([a,2.3],[label,6.5]);
    segment(a,label,shade,1);dot(a,2.3,shade);dot(label,6.5,shade,letter);continue;
   }
   const b=[a[0]<x+w/2?x+9:x+w-9,Math.min(y+h-18,Math.max(y+9,a[1]))];
   for(let i=0;i<6&&labels.some(v=>v[0]===b[0]&&Math.abs(v[1]-b[1])<16);i++)b[1]+=a[1]>y+h/2?-16:16;
   reserved.push([a,2.8],[b,6.5]);
   labels.push(b);segment(a,b,white,1.7);segment(a,b,shade,.85);dot(a,2.8,shade);dot(b,6.5,shade,letter);
  }
  // Pin the actual point and offset just its label when it would be
  // obscured by another head or a service marker on this printed scale.
  const anchors=p.heads.map(a=>xy([a.x,a.y]));
  const positioned=anchors.map((a,i)=>{
   const r=i<99?5.35:6.8;
   const open=b=>b[0]>x+r&&b[0]<x+w-r&&b[1]>y+r&&b[1]<y+h-10-r&&
    !reserved.some(([pt,d])=>Math.hypot(pt[0]-b[0],pt[1]-b[1])<d+r+.5);
   let label=a;
   if(!open(label)){
    search:for(const distance of [10,13,17,22,28,35]){
     for(let j=0;j<16;j++){
      const theta=j*Math.PI/8;
      const b=[a[0]+Math.cos(theta)*distance,a[1]+Math.sin(theta)*distance];
      if(open(b)&&!anchors.some((pt,k)=>i!==k&&Math.hypot(pt[0]-b[0],pt[1]-b[1])<r+5.9)){
       label=b;break search;
      }
     }
    }
   }
   reserved.push([label,r]);
   return {a,r,label,shade:zone(p.heads[i].zone)};
  });
  for(const {a,label,shade} of positioned)if(a!==label){
   segment(a,label,white,1.9);segment(a,label,shade,.9);dot(a,2.1,shade);
  }
  positioned.forEach(({label,r,shade},i)=>dot(label,r,shade,String(i+1)));
  text(x+w/2,y+h-5,w-15,'STREET',7,soft,true,'center');
  page.pushOperators(P.popGraphicsState());
  if(partial)text(x+w/2,487,w-8,'Green = included lawn    /    Hatching = outside scope',8.3,green,true,'center');
  text(x+w/2,501,w-8,'S  Supply    V  Valves    C  Controller    – –  Control cable',8.4,soft,true,'center');
  const z=p.zones.length;
  if(z<=10){
   const step=(w-4)/z;
   p.zones.forEach((a,i)=>{const mid=x+2+step*(i+.5);box(x+4+step*i,510,step-4,3,zone(a.id));text(mid,524,step-3,'Z'+a.id+' · '+a.heads,8,ink,true,'center');});
  }else text(x+w/2,522,w-6,z+' zones · Numbers identify individual heads.',8.5,soft,true,'center');
 }
 // Queue local destinations by sheet number. A PDF page reference only exists
 // once its destination has been drawn. No URLs or app state are embedded.
 const links=[];
 function jump(x,y,w,h,no){
  if(no)links.push({from:page,rect:[x,H-y-h,x+w,H-y],no});
 }
 function button(x,y,w,label,no){
  if(!no)return;
  box(x,y,w,19,pale);
  text(x+w/2,y+12.5,w-6,label,8.7,green,true,'center');
  jump(x,y-4,w,27,no);
 }
 async function save(){
  const pages=pdf.getPages();
  for(const {from,rect,no} of links){
   const dest=pages[no-1];
   if(!dest)throw Error('The irrigation packet changed. Reopen and try again.');
   const link=pdf.context.obj({Type:'Annot',Subtype:'Link',Rect:rect,Border:[0,0,0],Dest:[dest.ref,'XYZ',0,H,0]});
   from.node.addAnnot(pdf.context.register(link));
  }
  return new Blob([await pdf.save()],{type:'application/pdf'});
 }
 function indexGrid(nav,no){
  const {rows,first,count}=nav;
  const start=(no-first)*slots;
  const span=(R-L+4)/10;
  rows.slice(start,start+slots).forEach((r,j)=>{
   const x=L+(j%10)*span,y=152+Math.floor(j/10)*42.4,w=span-4;
   const low=below(r),fg=!r.page?soft:low?'A52A25':r.review?rust:green;
   box(x,y,w,39,!r.page?'E9EDF1':low?'FCEBE8':r.review?amber:pale);
   box(x,y,2,39,fg);
   text(x+6,y+11,w-9,r.name,9,ink,true);
   text(x+6,y+23,w-9,r.page?mark(reachPct(r.reach,r),'p. '+r.page):r.code,8,soft);
   const status=r.review&&low?'Layout + low':low?'Below '+goalPct(r):r.review?'Review layout':num(r.zones)+' zones';
   text(x+6,y+33.5,w-9,r.page?status:'Excluded',8,fg,true);
   jump(x,y,w,39,r.page);
  });
  box(L,539,R-L,20,wash);
  text(L+8,553,R-L-16,'Review layout = check placement. Low = sampled sod reach below the selected target. Excluded lots have no plan in this packet.',9,ink,true);
  button(L,573,118,'Community totals',1);
  text((L+R)/2,586,270,mark('Lot index '+(no-first+1)+' of '+count,'Rows '+(start+1)+'–'+Math.min(rows.length,start+slots)+' of '+rows.length),9,soft,true,'center');
  if(no>first)button(R-196,573,96,'Previous index',no-1);
  if(no<first+count-1)button(R-96,573,96,'Next index',no+1);
 }
 function schedule(heads,offset=0,x=582,end=R){
  const width=end-x,step=Math.min(15,345/Math.min(36,heads.length-offset));
  box(x,152,width,18,green);
  text(x+6,164,width-12,mark('Head schedule',heads.length>36?(offset+1)+'–'+Math.min(offset+36,heads.length)+' of '+heads.length:''),9,white,true);
  box(x,170,width,16,'EAF0F5');
  const line=(cells,y,h)=>{
   const columns=[[20,16],[49,25],[84,30],[123,35],[179,51]];
   cells.forEach((v,j)=>{
    const [a,b]=columns[j];
    text(x+width*a/185,y,width*b/185,v,h?Math.min(9,step*.81):8,h?j===1?zone(h.zone):ink:soft,!h||j<2,'right');
   });
  };
  line(['ID','Zone','Arc','Start','Throw (ft)'],181);
  heads.slice(offset,offset+36).forEach((h,j)=>{
   const y=187+j*step;
   if(j%2)box(x,y,width,step,wash);
   box(x,y+.4,2.5,step-.8,zone(h.zone));
   line([num(offset+j+1),num(h.zone),num(h.arc)+'°',h.arc===360?'—':num(h.angle,1)+'°',num(h.radius,2)],y+step/2+Math.min(3,step*.28),h);
  });
 }
 function lotDetail(q,p,offset,privateSheet,scope=p){
  // Keep the plotted head numbers stable on continuation pages. Material
  // quantities appear once, regardless of the number of schedule pages.
  lotMap(q,p,privateSheet&&!offset?244:299,scope);
  if(!offset)schedule(p.heads);
  else{
   schedule(p.heads,offset,335,546);
   if(offset+36<p.heads.length)schedule(p.heads,offset+36,556,R);
  }
 }
 return {pdf,box,text,table,lotDetail,button,indexGrid,save,add:()=>{page=pdf.addPage([W,H]);}};
}

const slots=90;
const sheetCount=n=>1+Math.ceil(Math.max(0,n-36)/72);
const goal=r=>Number.isFinite(r.reachTarget)?r.reachTarget:95;
const goalPct=r=>num(goal(r),1)+'%';
const below=r=>Number.isFinite(r.reach??r.coverage)&&(r.reach??r.coverage)<goal(r);
const reachPct=(n,r)=>Number.isFinite(n)?(n<goal(r)&&n>=goal(r)-.05?'<'+num(goal(r),1):num(n,1))+'%':'—';
const zoneGoal=r=>Number.isInteger(r.target)?r.target:5;
function yardLabel(r){
 if(r.scope==='front')return 'Front only to front wall';
 if(r.scope==='sides')return 'Front + sides to rear wall';
 if(r.scope==='rear')return 'Front + sides + up to '+num(r.rearFeet??30,2)+' ft behind rear wall';
 return 'Full yard';
}
const common=(lots,value,other)=>{
 const set=new Set(lots.map(value));
 return set.size===1?[...set][0]:other;
};
const threshold=lots=>common(lots,goalPct,'target');
function intent(lots){
 if(!lots.length)return 'No included layouts';
 const targets=lots.map(zoneGoal),low=Math.min(...targets),high=Math.max(...targets);
 const average=lots.reduce((sum,r)=>sum+(Array.isArray(r.zones)?r.zones.length:r.zones||0),0)/lots.length;
 const pct=threshold(lots);
 return mark(common(lots,yardLabel,'Scope varies by lot'),pct==='target'?'Reach target varies by lot':pct+' sampled reach target on included sod',
  (low===high?low:low+'–'+high)+(high===1?' zone':' zones')+' preferred',
  lots.length>1?num(average,2)+' zones per included lot':'');
}
const aimNote='Head IDs match the plan. Start is clockwise from the right (90° toward the street). Sweep clockwise through the arc. Throw is the modeled radius.';
function fieldNote(r){
 return mark(r.review?'Review layout':'',below(r)?'Below '+goalPct(r)+' sod reach':'',
  Number.isFinite(r.unreached)?num(r.unreached)+' sq ft outside modeled reach':'',
  r.wallRisk?num(r.wallRisk)+(r.wallRisk===1?' head near a wall':' heads near walls'):'',
  r.pairRisk?num(r.pairRisk)+(r.pairRisk===1?' close head pair':' close head pairs'):'');
}
function indexFor(included,excluded,first,following=0){
 const rows=[...included,...excluded].sort((a,b)=>a.i-b.i),count=Math.ceil(rows.length/slots);
 const byId=new Map();
 rows.forEach((r,j)=>{r.back=first+Math.floor(j/slots);byId.set(r.i,r);});
 let page=first+count+following;
 for(const r of included){r.page=page;page+=sheetCount(r.heads);}
 return {rows,first,count,byId,pages:page-1};
}
function indexCaption(nav){
 const active=nav.rows.filter(r=>r.page);
 return mark('Tap a lot to open its plan',active.filter(r=>r.review).length+' layouts to review',
  active.filter(below).length+' below '+threshold(active)+' sod reach',(nav.rows.length-active.length)+' excluded');
}

export async function productionPDF({results,plans,order,project,selection,fullPlan,alive=()=>true,progress=()=>{}}){
 const {pdf,box,text,table,lotDetail,button,indexGrid,save,add}=await makeSheet();
 const date=new Date().toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
 const lot=Number.isInteger(selection),byLot=selection==='lots',packet=selection==='packet',n=results.length;
 if(!n||lot&&(selection<0||selection>=n)||(!lot&&!byLot&&!packet&&selection!=='order'))throw Error('Select an irrigation sheet.');
 const title=lot?results[selection].name+' · Irrigation install':byLot?'Installed costs by lot':'Community material list';
 pdf.setTitle(mark(project.name,packet?'Irrigation production packet':title));pdf.setAuthor('AcornDoor');pdf.setSubject('Production estimate · Irrigation');
 const indicesToPrint=packet?results.map((_,i)=>i).filter(i=>!order.lots[i].error):[];
 const lists=Math.ceil(n/16),rows=Math.ceil(n/lists);
 const record=i=>({i,name:results[i].name,code:results[i].code,review:results[i].status==='review',
  reach:plans[i].coverage,reachTarget:plans[i].reachTarget,zones:plans[i].zones,heads:plans[i].heads});
 const nav=packet?indexFor(indicesToPrint.map(record),results.flatMap((q,i)=>order.lots[i].error?[{i,name:q.name,code:q.code}]:[]),2,lists):null;
 const pages=packet?nav.pages:byLot?lists:lot?sheetCount(plans[selection].heads):1;
 const scope=order.priced+' of '+n+' lots priced';
 const basis=mark(order.bidId==='library'&&!project.irrigationPrices?'Starter material rates':order.bidName,project.irrigationInstall&&!rateError(project.irrigationInstall)?'Saved crew rates':'Preliminary crew rates');
 const excluded=results.filter((_,i)=>order.lots[i].error).map(q=>q.name);
 const checks=results.filter((q,i)=>!order.lots[i].error&&q.status==='review').length;
 const included=plans.filter((p,i)=>!order.lots[i].error),communityIntent=intent(included);
 const low=included.filter(below).length;
 const reviewNote=mark(checks?checks+' layouts to review':'',low?low+' below '+threshold(included)+' sod reach':'');
 function moneyBox(x,width,label,amount,note,accent=false){
  text(x+10,102,width-18,label,8.5,accent?'D3EDE5':soft,true);
  text(x+10,121,width-18,usd(amount),16,accent?white:ink,true);
  text(x+10,134,width-18,note,8.1,accent?'D3EDE5':soft);
 }
 function header(no,heading,sub,totals,back=nav?.first,description=communityIntent){
  const lot=totals!==order;
  add();
  box(0,0,W,4,green);
  text(L,24,228,'AcornDoor   /   IRRIGATION   /   INTERNAL COSTS',9,green,true);
  text(258,24,back?208:338,project.name,10,ink,true);
  if(back)button(476,11,104,'Lot index',back);
  text(R,24,165,date+'     /     '+no+' of '+pages,8.8,soft,true,'right');
  text(L,50,540,heading,21,ink,true);
  text(R,49,195,lot?'LOT ESTIMATE   /   USD':scope,10,excluded.length&&!lot?rust:green,true,'right');
  text(L,65,R-L,sub,9.6,soft);
  text(L,78,R-L,description,9.4,green,true);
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
 function footer(primary,secondary,flag=false,plan=false){
  box(L,538,R-L,19,flag?amber:pale);
  text(L+8,550.5,R-L-16,primary,9,flag?rust:green,true);
  text(L,plan?569:573,R-L,secondary,8.7,soft);
  if(plan)text(L,581,R-L,aimNote,8.6,soft);
  box(L,plan?585:580,R-L,.6,rule);
  text(L,596,R-L,order.bidWarning||mark('Production estimate',basis,'Lot shares reflect the combined order. Excludes permits and testing. Verify rates, supply and backflow.'),8.5,order.bidWarning?rust:soft,true);
 }
 function communitySheet(){
  header(1,title,mark('Consolidated purchase quantities',order.lines.length+' materials',num(order.trench)+' ft of trench',reviewNote),order);
  const cols=[['Material',7,180],['Supplier',196,133],['Needed',404,67,true],['Packs × size',501,89,true],['Buy',577,68,true],['Net / pack',652,67,true],['Total',735,76,true]];
  table(L,cols,order.lines,r=>[r.name,r.supplier,num(r.qty)+' '+r.unit,num(r.packs)+' × '+num(r.pack),num(r.packs*r.pack)+' '+r.unit,usd(r.netPrice),usd(r.total)]);
  const counts=mix(plans.filter((_,i)=>!order.lots[i].error));
  footer(mark('Manifolds',counts||'Check layouts',usd(order.savings)+' discounts included'),excluded.length?'Excluded from these totals · '+excluded.join(', '):'Quantities include takeoff allowances. Each material rounds up once to the next whole pack for this order.');
 }
 function lotPages(no,start,end){
  header(no,'Installed costs by lot',mark(packet?'Tap a priced lot to open its plan':'Community totals on every page','Rows '+(start+1)+'–'+end+' of '+n,reviewNote),order,nav?.byId.get(start)?.back);
  const cols=[['Lot',6,53,false,true],['House and placement',64,179,false,true],['Area (sf)',282,40,true],['Heads',318,31,true],['Zones',353,30,true],['Trench (ft)',406,48,true],['Delivered',488,75,true],['Labor',564,70,true],['Equipment',643,73,true],['Installed',735,86,true]];
  const indices=Array.from({length:end-start},(_,i)=>start+i);
  table(L,cols,indices,i=>{
   const q=results[i],p=plans[i],a=order.lots[i];
   const id=[q.name,packet&&!a.error?'p. '+nav.byId.get(i).page:q.code||''];
   if(a.error)return [id,[homeLabel(q)||'No home',q.reason||a.error],null,null,null,null,null,null,null,'Excluded'];
   return [id,[homeLabel(q),mark(q.status==='review'?'Review':'',below(p)?'Below '+goalPct(p):'',options(q))],num(q.houseSF),num(p.heads),num(p.zones),num(a.trench),usd(a.delivered),usd(a.labor),usd(a.equipment),usd(a.installed)];
  },{height:24,limit:16,warning:i=>!!order.lots[i].error||results[i].status==='review'||below(plans[i]),link:i=>nav?.byId.get(i)?.page});
  footer(mark('Delivered includes materials, freight and tax',usd(order.total)+' net',usd(order.freight)+' freight',usd(order.tax)+' tax'),
   mark('Area includes house, garage and selected porch',excluded.length?excluded.length+' excluded lots are omitted from totals':'All lots included','Shared purchases reflect each lot’s takeoff.'));
 }
 function installation(i,no,p,offset){
  const q=results[i],a=order.lots[i];
  if(p.error||a.error||p.heads.length!==plans[i].heads)throw Error('Check lot layout before generating its installation sheet.');
  header(no,mark(q.name,homeLabel(q),offset?'Head schedule continued':''),mark(q.code,options(q),q.irrigationOverride?'House override':q.irrigationNotice?'House changed':'',num(q.houseSF)+' sq ft footprint',num(p.heads.length)+' heads',num(p.zones.length)+' zones',reachPct(p.coverage,p)+' sod reach'),a,nav?.byId.get(i)?.back,intent([p]));
  lotDetail(q,p,offset,true);
  if(!offset){
   const cols=[['Material',5,112],['Supplier',120,68],['Needed',233,42,true],['Lot share',292,56,true]];
   table(277,cols,a.lines,r=>[r.id==='manifold'?r.name+' · '+p.zones.length+' outlets':r.name,r.supplier,num(r.qty)+' '+r.unit,usd(r.total)],{end:574,size:8});
  }
  const flags=p.warnings||[],extra=mark(p.omitted?num(p.omitted)+' sq ft isolated':'',p.crossings?p.crossings+(p.crossings===1?' crossing':' crossings'):'',p.bedSF?num(p.bedSF)+' sq ft front beds excluded':'');
  const review=q.status==='review',r={review,reach:p.coverage,reachTarget:p.reachTarget,unreached:p.unreached,wallRisk:plans[i].wallRisk,pairRisk:plans[i].pairRisk};
  const basis=plans[i].basis==='Example'?'Preliminary assumptions':plans[i].basis+' inputs';
  footer(mark(fieldNote(r),basis,flags.length?flags.length+' field checks':''),
   mark(num(p.area)+' sq ft included sod',num(p.wireLength,1)+' ft cable route',extra,scope,'Verify service locations.'),
   review||below(r)||p.omitted>0||r.pairRisk||r.wallRisk,true);
 }
 let no=0;
 function next(){
  if(!alive())throw Error('Export closed.');
  progress('Sheet '+(++no)+' / '+pages);
  return no;
 }
 const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
 if(packet||selection==='order'){next();communitySheet();await pause();}
 if(packet)for(let j=0;j<nav.count;j++){
  header(next(),'Lot index',indexCaption(nav),order,null);
  indexGrid(nav,no);
  await pause();
 }
 if(byLot||packet)for(let j=0;j<lists;j++){
  lotPages(next(),j*rows,Math.min((j+1)*rows,n));
  await pause();
 }
 for(const i of lot?[selection]:indicesToPrint){
  if(!alive())throw Error('Export closed.');
  const p=fullPlan(i);
  for(let offset=0;offset<Math.max(1,plans[i].heads);offset+=offset?72:36){
   installation(i,next(),p,offset);
   await pause();
  }
 }
 if(!alive())throw Error('Export closed.');
 return save();
}

// A separate fresh document, never a redacted or hidden production sheet.
// Only allowlisted takeoff data and the physical drawing enter this renderer.
export async function installerPDF({scope:s,mode='summary',index,drawing,alive=()=>true,progress=()=>{}}){
 const one=mode==='single',packet=mode==='packet';
 const lots=one?s.lots.filter(r=>r.i===index):packet?s.lots:[];
 if(!s.lots.length||one&&!lots.length||!['single','packet','summary'].includes(mode))throw Error('Select a valid bid scope.');
 const {pdf,add,box,text,table,lotDetail,button,indexGrid,save}=await makeSheet();
 const date=new Date().toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
 const excluded=s.excluded.map(r=>r.name).join(', ');
 const overflow=!one&&excluded.length>65,extra=overflow?Math.ceil(s.excluded.length/24):0;
 const communityIntent=intent(s.lots);
 const nav=packet?indexFor(lots.map(({i,name,code,review,reach,reachTarget,zones,heads})=>({i,name,code,review,reach,reachTarget,zones,heads})),s.excluded.map(({i,name,code})=>({i,name,code})),2+extra):null;
 const pages=packet?nav.pages:one?sheetCount(lots[0].heads):1+extra;
 let pageNo=0;
 pdf.setTitle(mark(s.community,'Irrigation quantities',one?lots[0].name:packet?'Lot plans':'Community'));
 pdf.setSubject('Preliminary irrigation quantities for installation bids');pdf.setAuthor('AcornDoor');
 function start(title,sub,r,flag,back=nav?.first){
  add();progress('Preparing sheet '+(++pageNo)+' of '+pages);
  box(0,0,W,4,green);
  text(L,24,250,'AcornDoor   /   IRRIGATION   /   INSTALLER BID',9,green,true);
  text(281,24,back?183:303,s.community,10,ink,true);
  if(back)button(476,11,104,'Lot index',back);
  text(R,24,178,date+'     /     '+pageNo+' of '+pages,9,soft,true,'right');
  text(L,49,525,title,21,ink,true);
  text(R,48,205,flag,10,green,true,'right');
  text(L,63,R-L,sub,9.6,soft);
  text(L,76,R-L,r===s?communityIntent:intent([r]),9.4,green,true);
  box(L,83,R-L,59,pale);
  const stats=[['Sprinkler heads',num(r.heads)],['Zones',num(r.zones)],['Trenching',num(r.trench,1)+' ft'],
   [r===s?'Review layout   /   Below '+threshold(s.lots):'Included sod',r===s?num(r.review)+'   /   '+num(s.lots.filter(below).length):num(r.sod)+' sq ft']];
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
  if(r!==s){
   text(L,570,R-L,aimNote,8.6,soft);
   box(L,574,R-L,.6,rule);
   text(L,585,R-L,s.request,9,ink,true);
   text(L,597,R-L,s.reply,8.8,soft);
   return;
  }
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
   s.examples?s.examples+(s.examples===1?' lot uses':' lots use')+' preliminary assumptions':'',s.drafts?'Includes unsaved draft':'');
  finish(s,warn);
  for(let j=0;j<extra;j++){
   if(!alive())throw Error('Closed.');
   start('Lots excluded from this request','Do not include these lots in the installation bid.',s,'Excluded lots');
   table(L,[['Lot',8,440],['Sheet',732,260,true]],s.excluded.slice(24*j,24*(j+1)),a=>[a.name,a.code]);
   finish(s,'These lots have no complete takeoff. They are excluded from all quantities.');
  }
 }
 if(packet)for(let j=0;j<nav.count;j++){
  if(!alive())throw Error('Closed.');
  start('Lot index',indexCaption(nav),s,s.lots.length+' of '+s.total+' lots included',null);
  indexGrid(nav,pageNo);
 }
 for(const r of lots){
  if(!alive())throw Error('Closed.');
  const [q,p]=drawing(r);
  if(p.heads.length!==r.heads)throw Error('The lot plan changed. Reopen and try again.');
  for(let offset=0;offset<Math.max(1,r.heads);offset+=offset?72:36){
   if(!alive())throw Error('Closed.');
   start(mark(r.name,r.home,offset?'Head schedule continued':''),mark(r.code,r.placement,Number.isFinite(r.footprint)?num(r.footprint)+' sq ft footprint':'',
    Number.isFinite(r.beds)?num(r.beds)+' sq ft front beds excluded':'',Number.isFinite(r.reach)?reachPct(r.reach,r)+' sampled sod reach':''),r,'Preliminary installation plan',nav?.byId.get(r.i)?.back);
   lotDetail(q,p,offset,false,r);
   if(!offset)table(335,[['Installation materials',7,163],['Quantity',232,60,true]],r.items,
    m=>[m.id==='manifold'?m.name+' · '+r.zones+' outlets':m.name,num(m.qty)+' '+m.unit],{end:574});
   finish(r,mark(fieldNote(r),r.draft?'Unsaved draft':r.example?'Preliminary assumptions':'','Verify supply, pressure and head spacing.'));
   await new Promise(resolve=>setTimeout(resolve,0));
  }
 }
 if(!alive())throw Error('Closed.');
 return save();
}
