// All geometry is in the fitted home's local frame, in feet, with +Y toward the street.
// Transform only at draw time so measurement text stays legible at different lot depths.
let serial=0;
const esc=t=>String(t??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const point=p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]);
const valid=(p,k=3)=>Array.isArray(p)&&p.length>=k&&p.every(point);
const rings=list=>Array.isArray(list)?list.filter(p=>valid(p)):[];
const fmt=(n,d=0)=>Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:d}):'';
const label=(n,d=2)=>Number.isFinite(n)?fmt(n,d)+'′':'';
const fixed=n=>+n.toFixed(2);
const pair=([x,y])=>fixed(x)+' '+fixed(y);
function box(p){
 const xs=p.map(a=>a[0]),ys=p.map(a=>a[1]);
 const l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),b=Math.max(...ys);
 return {l,r,t,b,w:r-l,h:b-t,x:(l+r)/2,y:(t+b)/2};
}
function inside([x,y],p){
 let hit=false;
 for(let i=0,j=p.length-1;i<p.length;j=i++){
  const [a,b]=p[i],[c,d]=p[j];
  if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)hit=!hit;
 }
 return hit;
}
const dark='#253c55',forest='#165543',blue='#294f91',brown='#894706';
export function lotMap(q,focus='all'){
 const area=q?.boundary;
 if(!valid(area))return '';
 const id='adlq'+(++serial),W=520,H=500;
 const drive=valid(q.drive)?q.drive:[],walks=rings(q.walks),sidewalks=rings(q.sidewalks);
 const parts=(q.parts||[]).filter(a=>valid(a.points)),full=!!parts.length&&!!drive.length;
 const closeWalk=focus==='walk'&&walks.length,closeDrive=focus==='drive'&&drive.length;
 const close=closeWalk||closeDrive;
 const target=closeWalk?walks.flat():closeDrive?drive.concat(walks.flat()):area.concat(drive);
 const f=box(target);
 const k=closeWalk?Math.min(14,288/(f.w||1),231/(f.h||1)):closeDrive?Math.min(10,340/f.w,322/f.h):Math.min(423/f.w,409/f.h);
 if(!Number.isFinite(k)||k<=0)return '';
 const xy=([x,y])=>[(x-f.x)*k+260,(y-f.y)*k+(closeWalk?270:closeDrive?288:243)];
 const ring=ps=>ps.map(xy);
 const path=(p,stroke='none',weight=1,fill='none',closed=true,attrs='')=>
  '<path d="M'+p.map(pair).join('L')+(closed?'Z':'')+'" stroke="'+stroke+'" stroke-width="'+weight+'" fill="'+fill+'" '+attrs+'/>';
 const line=(p,c,w,extra='')=>path(p,c,w,'none',false,extra);
 const rect=(x,y,w,h,color,r=0,edge='none',opacity=1)=>'<rect x="'+fixed(x)+'" y="'+fixed(y)+'" width="'+fixed(w)+'" height="'+fixed(h)+'" rx="'+r+'" fill="'+color+'" stroke="'+edge+'" opacity="'+opacity+'"/>';
 const dot=([x,y],r,c,edge='none',sw=1)=>'<circle cx="'+fixed(x)+'" cy="'+fixed(y)+'" r="'+r+'" fill="'+c+'" stroke="'+edge+'" stroke-width="'+sw+'"/>';
 const text=(x,y,t,c,s=13,b=650,ext='')=>'<text x="'+fixed(x)+'" y="'+fixed(y+s*.345)+'" text-anchor="middle" fill="'+c+'" font-size="'+s+'" font-weight="'+b+'" '+ext+'>'+esc(t)+'</text>';
 const fill=name=>'url(#'+id+name+')';
 const a=ring(area),p=parts.map(part=>({...part,points:ring(part.points),b:box(ring(part.points))}));
 const d=ring(drive),db=d.length?box(d):null,ws=walks.map(ring),wb=ws.length?box(ws.flat()):null;
 const side=sidewalks.map(ring),features=(q.inlets||[]).filter(i=>valid(i.poly)).map(i=>({id:i.id,p:ring(i.poly)}));
 const obstacles=[];
 function free(x,y,w,h,pad=3){
  return x-w/2>6&&x+w/2<W-6&&y-h/2>6&&y+h/2<H-6&&
   !obstacles.some(b=>x+w/2>b.l-pad&&x-w/2<b.r+pad&&y+h/2>b.t-pad&&y-h/2<b.b+pad);
 }
 function reserve(x,y,w,h){obstacles.push({l:x-w/2,r:x+w/2,t:y-h/2,b:y+h/2});}
 const bg='#f5f8fc',sod=focus==='sod'?'#9edcb7':close?'#daeede':'#b9e2c7';
 const title=[q.name,q.plan,q.driveLF!=null?'Drive '+label(q.driveLF):'',q.walkLF!=null?'Lead walk '+label(q.walkLF):'',q.sodSF!=null?'Sod '+fmt(q.sodSF)+' square feet':''].filter(Boolean).join(', ');
 let o='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 500" width="100%" height="100%" role="img" aria-label="'+esc(title)+'" class="lq-drawing" style="position:static;display:block;width:100%;height:100%;overflow:hidden;background:'+bg+';font-family:Inter,-apple-system,BlinkMacSystemFont,Segoe UI,Arial,sans-serif;font-variant-numeric:tabular-nums" stroke-linecap="round" stroke-linejoin="round" stroke="none" fill="none"><title>'+esc(title)+'</title>';
 o+='<defs><pattern id="'+id+'dots" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".85" fill="#cfdce8"/></pattern>'+
 '<pattern id="'+id+'stripes" width="11" height="11" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><path d="M0 0V11" stroke="#3d926a" stroke-width="1.2" opacity=".17"/></pattern>'+
 '<pattern id="'+id+'porch" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#b9c9da"/><path d="M0 0V6" stroke="#879cb6" stroke-width="2"/></pattern>'+
 '<pattern id="'+id+'grate" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="4" fill="#435669"/><path d="M0 0V4" stroke="white" stroke-width="2"/></pattern>'+
 '<linearGradient id="'+id+'roof" x1="0" y1="0" x2=".6" y2="1"><stop stop-color="#748ca9"/><stop offset="1" stop-color="#475f7f"/></linearGradient></defs>';
 o+=rect(-1000,-1000,2520,2500,bg);
 for(const n of rings(q.neighbors))o+=path(ring(n),'#c9d5e1',1.1,'#eef3f8');
 o+=rect(-1000,-1000,2520,2500,fill('dots'));
 o+=path(a,'#fff',5,full?sod:'#e5edf6');
 if(full)o+=path(a,'none',1,fill('stripes'));
 o+=path(a,!full?'#566e8c':focus==='sod'?'#185f47':'#357658',2);
 // Sidewalk bands span the drive crossing. Keep the crossing visually separate.
 if(d.length)o+=path(d,closeDrive?'#224c99':'#456fae',closeDrive?2.5:1.5,focus==='sod'?'#bcd1ee':'#94b4e8');
 if(side.length){
  for(const s of side)o+=path(s,'#9caebe',1.8,'#f9fcff');
  for(const s of side)o+=path(s,'#f9fcff',.35,'#f9fcff');
 }
 for(const c of q.curbs||[])if(valid(c,2))o+=line(ring(c),'#7c8c9e',2.2);
 if(d.length){
  // Signify only the original property crossing. Off-lot apron stays visible.
  o+='<clipPath id="'+id+'drive">'+path(d,'none',0,'#fff')+'</clipPath>';
  o+=path(a,'#32557a',1.5,'none',true,'stroke-dasharray="4 4" clip-path="'+fill('drive')+'"');
 }
 for(const inlet of features){
  const b=box(inlet.p);
  o+=path(inlet.p,dark,1.8,fill('grate'));
  obstacles.push(b);
 }
 for(const w of ws)o+=path(w,brown,2,'#f4b761');
 for(const w of ws)o+=path(w,'#f4b761',.45,'#f4b761');
 for(const r of p)o+=path(r.points,dark,2.8,dark);
 const body=p.find(r=>r.kind==='body'),garage=p.find(r=>r.kind==='garage');
 for(const r of p.filter(r=>r!==garage)){
  o+=path(r.points,dark,.7,r.kind==='body'?fill('roof'):r.kind==='porch'?fill('porch'):'#a8bbce');
  if(r.kind==='porch'&&r.b.w>43&&r.b.h>18)o+=text(r.b.x,r.b.y,'Porch',dark,11);
 }
 if(garage){
  const b=garage.b;
  o+=path(garage.points,dark,1.4,'#c5d5e6');
  if(b.w>35&&b.h>23&&b.y>12&&b.y<H-22&&b.x>27&&b.x<W-27)o+=text(b.x,b.y,'Garage',dark,Math.min(14,b.w/4.15),650);
  const w=(q.doorWidth>0?q.doorWidth:q.driveWidth||0)*k;
  if(w>0){
   const half=Math.min(w/2,b.w/2);
   o+=line([[b.x-half,b.b],[b.x+half,b.b]],dark,5.2)+line([[b.x-half+1,b.b],[b.x+half-1,b.b]],'#f4f9ff',2.1);
  }
 }
 if(point(q.entry)&&wb){
  const start=xy(q.entry);
  if(closeWalk&&db&&ws.length>1){
   const elbow=box(ws[1]),end=[db.x>wb.x?db.l:db.r,elbow.y];
   o+=line([start,[start[0],elbow.y],end],brown,1.6,'stroke-dasharray="5 5"')+dot(end,4,'#fff',brown,2);
  }
  o+=dot(start,closeWalk?5:3.7,'#fff',brown,2);
 }
 if(body){
  const b=body.b,y=(b.t+Math.min(b.b,garage?.b.t??b.b))/2;
  const max=Math.floor((b.w-6)/7.1),name=String(q.plan||'House').split(' · ')[0];
  if(y>12&&y<H-12&&b.x-b.w/2>-10&&b.x+b.w/2<W+10&&max>4&&y-b.t>9){
   const value=name.length>max?name.slice(0,max-1)+'…':name;
   o+=text(b.x,y,value,'#fff',Math.min(16,(b.w-8)/(value.length*.72)),700);
  }
 }
 for(const r of p)obstacles.push(r.b);
 if(wb)obstacles.push(wb);
 if(db)obstacles.push(db);
 if(full&&!close&&Number.isFinite(q.sodSF)){
  const tag=fmt(q.sodSF)+' sf',w=tag.length*8.8+6;
  const b=box(a),high=Math.min(...p.map(h=>h.b.t));
  let best=null;
  for(let y=b.t+23;y<high-19;y+=3)for(let x=b.l+w/2;x<b.r-w/2;x+=3){
   if(!free(x,y,w,38))continue;
   if(![-1,0,1].every(t=>[-1,1].every(u=>inside([x+t*(w/2+2),y+u*20],a))))continue;
   const cost=Math.abs((body?.b.x??b.x)-x)+1.3*Math.abs((high+b.t)/2-y);
   if(!best||cost<best.cost)best={x,y,cost};
  }
  if(best){
   const {x,y}=best;
   const adjusted=q.rawSF>q.sodSF+.001;
   o+=text(x,y-10,adjusted?'NET SOD':'SOD',forest,11,750,'letter-spacing="1.8"')+text(x,y+8,tag,forest,16,720);
   reserve(x,y,w,38);
  }
 }
 if(!full&&!parts.length){
  const b=box(a);o+=text(b.x,b.y,q.name,dark,17,700);reserve(b.x,b.y,92,24);
 }
 if(db&&!closeWalk&&q.driveLF>0){
  // Vertical centerline run, measured from the face of the garage.
  const y0=db.t,y1=y0+k*q.driveLF,mid=(y0+y1)/2;
  const out=wb&&wb.x>db.x?-1:1,edge=out===1?db.r:db.l;
  const x=edge+out*17,h=label(q.driveLF).length*8.4+10;
  if(free(x,mid,20,h)&&y1-y0>=h+8&&y0>=2&&y1<=H-2){
   const ink='#244886';
   for(const y of [y0,y1]){
    const runEnd=y===y1&&Math.abs(db.b-y1)>2;
    o+=line([[runEnd?db.x:edge+out*3,y],[x+out*6,y]],ink,1)+line([[x-3,y+3],[x+3,y-3]],ink,1.6);
    if(runEnd)o+=dot([db.x,y],2.4,ink,'white',.8);
   }
   o+=line([[x,y0],[x,y1]],ink,1.2);
   o+='<g transform="translate('+pair([x,mid])+') rotate(-90)">'+rect(-h/2,-10,h,20,'#f7faff',6,'#a8bcda')+text(0,0,label(q.driveLF),blue,13,700)+'</g>';
   reserve(x,mid,20,h);
  }
  const badge=label(q.driveWidth);
  if(badge&&db.w>badge.length*7+4&&mid>40&&mid<H-20&&(!wb||wb.b<mid-13)){
   const detail=closeDrive&&db.w>68&&Number.isFinite(q.driveSF)&&mid-y0>52&&(!wb||wb.b<mid-39);
   const ink='#163d7d',y=detail?mid+17:mid,offset=badge.length*3.8+2;
   if(detail)o+=text(db.x,mid-12,fmt(q.driveSF)+' sf',ink,16,720);
   if(db.w/2>offset+11)for(const side of [-1,1]){
    const x=db.x+(db.w/2-4)*side;
    o+=line([[db.x+offset*side,y],[x,y]],ink,1.2)+line([[x-side*4,y-3],[x,y],[x-side*4,y+3]],ink,1.2);
   }
   o+=text(db.x,y,badge,ink,13,700);
  }
 }
 if(wb&&q.walkLF>0){
  const side=db&&db.x<wb.x?1:-1,cap='Walk '+label(q.walkLF);
  const detail=closeWalk&&q.walkWidth>0&&Number.isFinite(q.walkSF);
  const note=detail?label(q.walkWidth)+' wide · '+fmt(q.walkSF)+' sf':'';
  const w=Math.max(cap.length*7.3+9,note.length*6.4+14),h=detail?46:23;
  const anchor=box(ws[0]),ax=anchor.x,ay=anchor.y;
  for(const [x,y] of [[ax+side*(w/2+25),ay+21],[ax+side*(w/2+25),ay+39],[ax+side*(w/2+18),ay],[ax+side*(w/2+54),ay-21],[ax+side*(w/2+85),ay+12]]){
   if(!free(x,y,w,h))continue;
   o+=line([[ax,ay],[x-side*(w/2+9),y],[x,y]],brown,1.3)+dot([ax,ay],2.6,brown)+rect(x-w/2,y-h/2,w,h,'#fff7e3',7,'#c68939')+text(x,detail?y-9:y,cap,brown,13);
   if(detail)o+=text(x,y+9,note,brown,12,550);
   reserve(x,y,w,h);break;
  }
 }
 if(!close){
  // Show real long edges only. Short plat segments never become a fake lot width.
  const center=box(a),ordered=a.map(([x,y],i)=>{
   const [u,v]=a[(i+1)%a.length],length=Math.hypot(u-x,v-y);
   return {x,y,u,v,length};
  }).sort((u,v)=>v.length-u.length);
  let marked=0;
  for(const {x,y,u,v,length} of ordered){
   if(marked>=3||length<115)break;
   const dx=(u-x)/length,dy=(v-y)/length,mx=(x+u)/2,my=(y+v)/2;
   if(Math.abs(dy)<.48&&my>center.y)continue;
   const sign=inside([mx-dy*1.3,my+dx*1.3],a)?-1:1;
   const lx=mx-dy*sign*15,ly=my+dx*sign*15;
   const dim=label(length/k,1),ww=dim.length*7.8+6;
   const rw=Math.abs(dx)*ww+Math.abs(dy)*16,rh=Math.abs(dy)*ww+Math.abs(dx)*16;
   if(!free(lx,ly,rw,rh))continue;
   const angle=(Math.atan2(dy,dx)*180/Math.PI+450)%180-90;
   o+='<g transform="translate('+pair([lx,ly])+') rotate('+fixed(angle)+')">'+text(0,0,dim,'#465a73',12.8,600,'stroke="'+bg+'" stroke-width="4" paint-order="stroke"')+'</g>';
   reserve(lx,ly,rw,rh);marked++;
  }
  for(let i=0;i<a.length;i++){
   const [x,y]=a[i],d=b=>Math.hypot(x-b[0],y-b[1]);
   if(d(a[(i+1)%a.length])>43||d(a[(i+a.length-1)%a.length])>43)o+=dot([x,y],2.7,'#fff',full?'#357658':'#566e8c',1.5);
  }
 }
 for(const feature of features){
  const b=box(feature.p),t='Inlet '+String(feature.id??'').slice(0,7),w=t.length*6.6+8;
  if(b.x<0||b.x>W||b.y<0||b.y>H)continue;
  for(const [x,y] of [[b.x,b.b+13],[b.r+w/2+4,b.y],[b.l-w/2-4,b.y]]){
   if(!free(x,y,w,19))continue;
   o+=text(x,y,t,dark,12,650,'stroke="'+bg+'" stroke-width="4" paint-order="stroke"');reserve(x,y,w,19);break;
  }
 }
 const units=[1,2,5,10,20,50,100,200,500].find(u=>u*k>=36)||500;
 const L=units*k,caption=units+' ft';
 if(!close&&L<95&&free(18+L/2,H-22,L+10,28)){
  o+=line([[18,H-18],[18,H-13],[18+L,H-13],[18+L,H-18]],dark,1.6)+text(18+L/2,H-28,caption,dark,11.5,680,'stroke="'+bg+'" stroke-width="4" paint-order="stroke"');
 }
 return o+'</svg>';
}
