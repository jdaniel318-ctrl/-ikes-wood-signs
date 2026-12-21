import {partition} from './takeoff-mylot-areas.mjs?v=r65';

// Dimensions are horizontal feet, in a frame looking from the street to the garage.
// Width 0 means the garage opening. Run is measured to the elbow's center.
export const defaults={driveWidth:0,walkWidth:4,walkRun:6,entryOffset:0,exclude:0,waste:0,coverage:100};
export const bounds={driveWidth:[0,50],walkWidth:[2,10],walkRun:[1,50],entryOffset:[-60,60],exclude:[0,1000000],waste:[0,50],coverage:[0,100]};
export function clean(o={}){
 const d={...defaults};
 for(const [k,[min,max]] of Object.entries(bounds))if(Number.isFinite(o?.[k])&&o[k]>=min&&o[k]<=max)d[k]=o[k];
 return d;
}
const span=(p,i)=>[Math.min(...p.map(a=>a[i])),Math.max(...p.map(a=>a[i]))];
const mid=([a,b])=>(a+b)/2;
const box=(x,y,u,v)=>[[x,y],[u,y],[u,v],[x,v]];
const byX=(p,x)=>{for(let i=1;i<p.length;i++){const [a,b]=p[i-1],[c,d]=p[i];if(x>=Math.min(a,c)-1e-6&&x<=Math.max(a,c)+1e-6&&Math.abs(c-a)>1e-6)return b+(d-b)*(x-a)/(c-a);}return NaN;};
const dist=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
function frame(r){
 const {angle,origin}=r.t?.pose||{angle:0,origin:r.lot.points[0]};
 const c=Math.cos(angle*Math.PI/180)*r.scale,s=Math.sin(angle*Math.PI/180)*r.scale;
 return ([x,y])=>[(x-origin[0])*c+(y-origin[1])*s,(y-origin[1])*c-(x-origin[0])*s];
}
function linesNear(lines,transform,near){
 const a=[];
 for(const v of lines||[]){
  let p=null,run=null;
  for(const point of v){
   const q=transform(point);
   if(p&&near([p,q])){if(!run){run=[p];a.push(run);}run.push(q);}else run=null;
   p=q;
  }
 }
 return a;
}
// Offset each measured walk centerline using mitered joins. Keep disconnected
// strips distinct. The union removes any overlaps at corners and sheet joins.
function ribbon(points,width){
 const n=points.length,side=[],other=[],vectors=[];
 for(let i=1;i<n;i++){
  const a=points[i-1],b=points[i],d=dist(a,b)||1;
  vectors.push([(a[1]-b[1])/d,(b[0]-a[0])/d]);
 }
 for(let i=0;i<n;i++){
  const a=vectors[Math.max(0,i-1)],b=vectors[Math.min(i,n-2)];
  const m=width/2/Math.max(.5,1+a[0]*b[0]+a[1]*b[1]),dx=(a[0]+b[0])*m,dy=(a[1]+b[1])*m;
  side.push([points[i][0]+dx,points[i][1]+dy]);other.unshift([points[i][0]-dx,points[i][1]-dy]);
 }
 return side.concat(other);
}
function context(r,q,v){
 const [l,h]=span(q.boundary,0),[t,b]=span(q.boundary,1);
 const near=(ps,pad=30)=>!ps.every(p=>p[0]<l-pad)&&!ps.every(p=>p[0]>h+pad)&&!ps.every(p=>p[1]<t-pad)&&!ps.every(p=>p[1]>b+pad);
 q.curbs=linesNear(r.civil?.curbs,v,near);
 q.sidewalks=[];
 for(const m of r.civil?.walks||[])if(m.width>0)for(const p of linesNear([m.points],v,near)){
  const path=p.filter((z,i)=>!i||dist(z,p[i-1])>.0001);
  if(path.length>1)q.sidewalks.push(ribbon(path,m.width));
 }
 q.inlets=(r.civil?.inlets||[]).filter(a=>a.poly?.length>2).map(({id,poly})=>({id,poly:poly.map(v)})).filter(a=>near(a.poly,18));
}
export function withNeighbors(q,r,rows){
 if(!q.boundary.length)return q;
 const v=frame(r),[l,h]=span(q.boundary,0),[u,b]=span(q.boundary,1);
 const neighbors=[];
 for(const other of rows)if(other.sheetIndex===r.sheetIndex&&other.lot!==r.lot&&other.lotIndex!==r.lotIndex){
  const p=other.lot.points.map(v);
  if(p.some(([x,y])=>x>=l-12&&x<=h+12&&y>=u-12&&y<=b+12))neighbors.push(p);
 }
 return {...q,neighbors};
}
export function estimate(r,input={}){
 const o=clean(input),lot=r.lot,q={name:lot.name,code:r.code,plan:r.model?.name||'',reverse:!!r.reverse,kept:!!r.kept,saved:!!r.saved,source:r.originLabel||'Best clearance',porch:r.model?.parts?.some(p=>p.kind==='porch')||false,reason:r.reason||'',status:'hold',boundary:[],parts:[],drive:[],walks:[],curbs:[],inlets:[],sidewalks:[],settings:o,lotSF:null,houseSF:null,driveSF:null,walkSF:null,sodSF:null,walkLF:null,driveLF:null,crossSF:null,outsideSF:null,insideSF:null,publicSF:null};
 function stop(message){return {...q,reason:message,parts:[],drive:[],walks:[],entry:null};}
 try{
  if(!(r.scale>0)||!lot.points?.length)return stop('Set the scale and trace this lot.');
  const v=frame(r);
  q.boundary=lot.points.map(v);q.lotSF=partition(q.boundary).lot;
  context(r,q,v);
  if(r.parcelLabel==='mismatch')return stop('The printed lot number differs from this outline. Verify the parcel in Lot fit.');
  if(!r.usable||!r.t?.fit?.fits||!r.t?.fit?.inLot||r.t.access?.blocked)return stop(r.reason||'Check the house fit and driveway.');
  const home=r.t.fit.rings.map(p=>p.map(v));
  q.parts=r.model.parts.map(({kind},i)=>({kind,points:home[i]}));
  const garage=q.parts.find(p=>p.kind==='garage'),body=q.parts.find(p=>p.kind==='body');
  if(!garage||!body)return stop('Choose a foundation with a garage.');
  const [ga,gb]=span(garage.points,0),gx=(ga+gb)/2,gy=span(garage.points,1)[1];
  const width=o.driveWidth||r.model.doorWidth;
  if(!(width>=2)||width>gb-ga+.0001)return stop('Check the drive width against the garage. Use the plan width or adjust it.');
  const a=Math.abs((r.t.access?.width||0)-width)<1e-5?r.t.access:r.resizeDrive?.(width);
  if(a?.blocked||a?.hits?.length)return stop(a.reason||'Driveway conflicts with an inlet.');
  if(!a?.drive?.length)return stop(a?.reason||'Confirm the path from the garage to the front of the property.');
  const curve=a.curb?.length>=2?a.curb.map(v):a.drive.slice(1,-1).map(v);
  const left=gx-width/2,right=gx+width/2,depth=byX(curve,gx)-gy;
  if(!Number.isFinite(depth)||depth<=0||Math.abs(curve[0][0]-left)>.08||Math.abs(curve.at(-1)[0]-right)>.08)return stop('Check the drive at the street.');
  q.drive=[[left,gy],...curve,[right,gy]];
  q.driveWidth=width;q.doorWidth=r.model.doorWidth;q.driveEnd=a.curb?.length>=2?'Back of curb':'Front lot line';
  const [ba,bb]=span(body.points,0),by=span(body.points,1)[1];
  const stoop=q.parts.filter(p=>p.kind==='extra'&&span(p.points,1)[1]>by+.01).sort((a,b)=>Math.abs(mid(span(a.points,0))-(gx<mid([ba,bb])?gb:ga))-Math.abs(mid(span(b.points,0))-(gx<mid([ba,bb])?gb:ga)))[0];
  const pine=!stoop&&Math.abs((bb-ba)-40)<.01&&Math.abs((gb-ga)-21)<.01&&Math.abs(by-gy+4)<.01&&Math.abs(span(body.points,1)[0]-by+56)<.01&&/pinecrest/i.test(q.plan);
  const garageLeft=gx<(ba+bb)/2;
  const open=garageLeft?[gb,bb]:[ba,ga];
  if(!stoop&&open[1]-open[0]<o.walkWidth-.01)return stop('Confirm the front entry beside this garage.');
  const entryX=(stoop?mid(span(stoop.points,0)):pine?(garageLeft?gb+2.5:ga-2.5):mid(open))+o.entryOffset;
  const entryY=stoop?span(stoop.points,1)[1]:by;
  q.entry=[entryX,entryY];q.entrySource=stoop?'Front stoop':pine?'5 ft recessed entry':'Assumed front entry';
  const [aa,ab]=span((stoop||body).points,0);
  if(entryX<aa-1e-4||entryX>ab+.0001)return stop('The entry offset misses the front face. Adjust the offset.');
  const ww=o.walkWidth,z=ww/2,side=entryX<gx?left:right;
  if(Math.abs(entryX-side)<z-.0001||entryX>=left&&entryX<=right)return stop('The entry falls inside the drive. Check the walk and entry.');
  const elbow=Math.max(entryY+o.walkRun,Math.max(gy,entryY)+z);
  q.walkWidth=ww;
  q.walks=[box(entryX-z,entryY,entryX+z,elbow+z),box(Math.min(entryX,side),elbow-z,Math.max(entryX,side),elbow+z)];
  const p=partition(q.boundary,{home,public:q.sidewalks,drive:[q.drive],walk:q.walks});
  const net=p.inside.drive+p.outside.drive;
  if(p.outside.home>.02||!(p.inside.home>0))return stop('Confirm the house footprint inside the property.');
  if(p.outside.walk>.02||p.gross.walk-p.inside.walk>.02||elbow+z>byX(curve,side)+.01)return stop('The lead walk leaves the yard or crosses a structure. Adjust the run or offset.');
  if(!(net>0)||!(p.inside.walk>0))return stop('Check driveway and lead walk alignment.');
  if(o.exclude>p.remaining+.001)return stop('Extra deductions exceed the remaining yard. Reduce the exclusion.');
  const rawDrive=partition(q.drive,{house:home});
  if(rawDrive.inside.house>.02)return stop('Driveway overlaps a foundation projection. Review the entrance.');
  const sod=Math.max(0,p.remaining-o.exclude)*o.coverage/100;
  // Keep estimate-only assumptions distinct from safety and access checks.
  // The builder can acknowledge these along with a tight buffer. The
  // takeoff itself continues to show "Review" and its full explanation.
  const siteIssues=[],estimateNotes=[];
  if(a.status!=='clear')siteIssues.push(a.reason||'Verify garage access and inlets.');
  if(!a.curb?.length)siteIssues.push('Off-lot approach excluded until curb is mapped.');
  if(a.water?.length)siteIssues.push('Waterline easement at drive.');
  if(width<r.model.doorWidth-.01)siteIssues.push('Drive narrower than garage opening.');
  if(!q.sidewalks.length)estimateNotes.push('No public sidewalk mapped here. Check crossing.');
  if(!stoop&&!pine)estimateNotes.push('Check assumed entry position.');
  const details=[...siteIssues,...estimateNotes].filter(note=>!q.reason.includes(note));
  const reason=[q.reason,...new Set(details)].filter(Boolean).join(' · ');
  return {...q,status:r.state==='review'||r.state==='tight'||reason?'review':'fit',reason,siteIssues,estimateNotes,
   garage:garageLeft?'Left':'Right',driveLF:depth,walkLF:p.inside.walk/ww,run:elbow-entryY,driveSF:net,walkSF:p.inside.walk,sodSF:sod,
   rawSF:p.remaining,orderSF:sod*(1+o.waste/100),lotSF:p.lot,houseSF:p.inside.home,publicSF:p.inside.public,insideSF:p.inside.drive,
   outsideSF:p.outside.drive,crossSF:Math.max(0,p.gross.drive-net),grossSF:p.gross.drive,flatSF:net+p.inside.walk};
 }catch{return stop('Review lot lines, scale and foundation before measuring.');}
}
