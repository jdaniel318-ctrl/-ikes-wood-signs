// A new, local document from the approved customer fields only. No source
// pages, annotations, attachments, project data or application links travel.
const clean=s=>String(s??'').replace(/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/gu,' ').replace(/\s+/g,' ').trim().slice(0,200);
const fmt=(v,unit,d=0)=>Number.isFinite(v)?Number(v.toFixed(5)).toLocaleString('en-US',{maximumFractionDigits:d})+' '+unit:'—';
const area=n=>fmt(n,'sq ft');
const distance=n=>fmt(n,'ft',2);
const point=p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]);
const ring=ps=>Array.isArray(ps)&&ps.length>=3&&ps.every(point);
const ink='#1F3451',muted='#506580',blue='#465EAA',accent='#206753',rule='#D9E2ED';
const cover={body:'#344F70',garage:'#92A9C8',porch:'#C7D5EF',extra:'#B8C6D4'};
const green='#95D7B4',drive='#88B6EB',walk='#F1BC72';
function extent(item){
 if(!clean(item?.name)||!ring(item.outline)||!ring(item.drivePath)||!item.parts?.length||
    !item.parts.every(p=>ring(p.points)))throw Error('Check the layout before exporting.');
 let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
 for(const ps of [item.outline,item.drivePath])for(const [x,y] of ps){
  l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
 }
 if(!(r>l&&b>t))throw Error('Check the lot dimensions before exporting.');
 return {cx:(l+r)/2,cy:(t+b)/2,w:r-l,h:b-t};
}
// Keep only the visible portion of each public walk. A street can run far
// beyond the subject property, even when the other lots are absent.
function clip(points,x,y,w,h){
 let p=points;
 for(const [axis,edge,sign] of [[0,x,1],[0,x+w,-1],[1,y,1],[1,y+h,-1]]){
  const q=[];
  for(let i=0;i<p.length;i++){
   const a=p[(i+p.length-1)%p.length],b=p[i],v=(a[axis]-edge)*sign,z=(b[axis]-edge)*sign;
   if((v>=0)!==(z>=0))q.push([a[0]+(b[0]-a[0])*v/(v-z),a[1]+(b[1]-a[1])*v/(v-z)]);
   if(z>=0)q.push(b);
  }
  p=q;
 }
 return p;
}
export async function approvedPDF({lot,project,items}){
 if(!Array.isArray(items)||!items.length)throw Error('Approve a layout for this lot first.');
 const frames=items.map(extent);
 const {default:P}=await import('./takeoff-pdf-writer.mjs');
 const doc=await P.PDFDocument.create(),H=612,W=792;
 doc.setTitle('AcornDoor | Home options');
 doc.setCreator('AcornDoor');doc.setProducer('AcornDoor');
 const regular=await doc.embedFont(P.StandardFonts.Helvetica);
 const strong=await doc.embedFont(P.StandardFonts.HelveticaBold);
 const colors=new Map(),color=hex=>{
  if(!colors.has(hex))colors.set(hex,P.rgb(...hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255)));
  return colors.get(hex);
 };
 const pages=Math.ceil(items.length/2);
 const scale=Math.min(...frames.map(f=>Math.min(222/f.w,174/f.h)));
 for(let start=0;start<items.length;start+=2){
  const page=doc.addPage([W,H]),pair=items.slice(start,start+2),pending=[];
  const box=(x,y,w,h,c)=>page.drawRectangle({x,y:H-y-h,width:w,height:h,color:color(c)});
  function line(x,y,r,b,c,width=.7){
   page.drawLine({start:{x,y:H-y},end:{x:r,y:H-b},color:color(c),thickness:width});
  }
  // Draw all polygons in a band together so adjacent trapezoids don't
  // produce white seams at the edges of the measured backyard.
  function paths(rings,fill,stroke,lw=.7){
   const ops=[P.pushGraphicsState()];
   if(fill)ops.push(P.setFillingColor(color(fill)));
   if(stroke)ops.push(P.setStrokingColor(color(stroke)),P.setLineWidth(lw),P.setLineJoin(1));
   let used=false;
   for(const ps of rings){
    if(!ring(ps))continue;
    used=true;
    ops.push(P.moveTo(ps[0][0],H-ps[0][1]));
    for(let i=1;i<ps.length;i++)ops.push(P.lineTo(ps[i][0],H-ps[i][1]));
    ops.push(P.closePath());
   }
   if(!used)return;
   ops.push(fill&&stroke?P.fillAndStroke():fill?P.fill():P.stroke(),P.popGraphicsState());
   for(let i=0;i<ops.length;i+=2048)page.pushOperators(...ops.slice(i,i+2048));
  }
  function text(x,y,s,size=11,bold=false,c=ink,max=730,align='left'){
   s=clean(s);if(!s)return;
   const font=bold?strong:regular,left=w=>align==='center'?x-w/2:align==='right'?x-w:x;
   let w;
   try{w=font.widthOfTextAtSize(s,size);}
   catch{
    // Preserve names outside the PDF standard fonts on iPad.
    if(typeof document==='undefined')throw Error('This name requires browser text support.');
    const canvas=document.createElement('canvas'),g=canvas.getContext('2d');
    const k=4,f=(bold?'bold ':'')+size*k+'px Arial, sans-serif';
    g.font=f;w=Math.min(max-2,g.measureText(s).width/k);
    canvas.width=Math.ceil((w+2)*k);canvas.height=Math.ceil(size*1.65*k);
    g.font=f;g.fillStyle=c;g.fillText(s,k,size*1.15*k,w*k);
    const pixels=canvas.toDataURL('image/png');
    pending.push(doc.embedPng(pixels).then(im=>page.drawImage(im,{x:left(w)-1,y:H-y+size*1.15-im.height/k,width:im.width/k,height:im.height/k})));
    canvas.width=canvas.height=1;
    return;
   }
   if(w>max){
    size=Math.max(Math.min(9,size),size*max/w);
    if(font.widthOfTextAtSize(s,size)>max){
     const a=Array.from(s);
     while(a.length&&font.widthOfTextAtSize(a.join('')+'…',size)>max)a.pop();
     s=a.join('')+'…';
    }
    w=font.widthOfTextAtSize(s,size);
   }
   page.drawText(s,{x:left(w),y:H-y,font,size,color:color(c)});
  }
  function diagram(item,f,x,y,w,h){
   const xy=([u,v])=>[x+w/2+(u-f.cx)*scale,y+h/2+(v-f.cy)*scale];
   const draw=(rings,fill,stroke,lw)=>paths(rings.map(p=>p.map(xy)),fill,stroke,lw);
   box(x,y,w,h,'#F2F6FA');
   draw([item.outline],'#E2EFE8');
   draw(item.yardCells,green);
   draw([item.drivePath],drive,'#5384B8');
   draw(item.walks,walk,'#B68846',.5);
   for(const p of item.sidewalks){
    const clipped=clip(p.map(xy),x+1,y+1,w-2,h-2);
    paths([clipped],'#FFFFFF','#ADBBCB',.6);
   }
   draw([item.outline],null,'#397463',1);
   for(const k of ['body','extra','porch','garage'])for(const p of item.parts){
    if(p.kind===k)draw([p.points],cover[k],'#29405D');
   }
  }
  const pad=34,end=W-pad,mid=232,slot=(end-mid)/pair.length;
  const center=j=>mid+slot*(j+.5);
  // AcornDoor's white doorway mark on a compact indigo tile.
  box(pad,22,23,23,blue);
  line(38,40,43,27,'#FFFFFF',1.5);line(43,27,48,27,'#FFFFFF',1.5);
  line(48,27,53,40,'#FFFFFF',1.5);line(40,35,51,35,'#FFFFFF',1.5);
  text(65,39,'AcornDoor',16,true);
  text(end,37,project,13,true,muted,480,'right');
  text(pad,77,clean(lot)+'  ·  '+(items.length===1?'Home layout':'Home options'),26,true,ink,600);
  text(end,75,(start/2+1)+' / '+pages,11,false,muted,90,'right');
  line(pad,91,end,91,ink,1.2);
  text(pad,117,'READING THE PLAN',10,true,blue);
  text(pad,139,'The driveway faces down.',11,false,muted);
  if(items.length>1)text(pad,155,'Layouts use the same scale.',11,false,muted);
  const legend=[[green,'Backyard'],[cover.body,'House'],[cover.garage,'Garage']];
  if(items.some(i=>i.porch))legend.push([cover.porch,'Covered porch']);
  legend.push([drive,'Driveway'],[walk,'Front sidewalk']);
  if(items.some(i=>i.sidewalks.length))legend.push(['#FFFFFF','Public sidewalk']);
  legend.forEach(([shade,title],i)=>{
   const y=178+i*25;
   if(shade==='#FFFFFF'){
    box(pad,y,12,12,'#ADBBCB');
    box(pad+1,y+1,10,10,shade);
   }else box(pad,y,12,12,shade);
   text(pad+21,y+10,title,11);
  });
  const rows=[
   ['Backyard',a=>area(a.backyard)],['Distance to rear line',a=>distance(a.rear)],
   ['House footprint',a=>area(a.footprint)],['Overall width × depth',a=>distance(a.width)+' × '+distance(a.depth)],
   ['Driveway',a=>area(a.drive)],['Front sidewalk',a=>area(a.walk)],['Sod',a=>area(a.sod)]
  ];
  rows.forEach(([title,read],i)=>{
   const y=363+25*i;
   if(i===0)box(pad,y,end-pad,25,'#E7F4ED');
   if(i>0&&i%2===0)box(pad,y,end-pad,25,'#F2F6FA');
   text(pad+9,y+16.7,title,11.5,i===0,i===0?accent:ink);
   pair.forEach((item,j)=>text(center(j),y+16.7,read(item),12,true,i===0?accent:ink,slot-20,'center'));
  });
  pair.forEach((item,j)=>{
   const x=mid+slot*j,c=center(j),max=slot-18;
   const count=items.length>1?'OPTION '+String(start+j+1).padStart(2,'0'):'LAYOUT';
   text(c,110,count+(item.highlight===true?'   ·   Worth a look':''),10,true,muted,max,'center');
   text(c,132,item.name,19,true,ink,max,'center');
   const specs=[item.orientation,item.garage,item.porch?'Covered porch':'No porch'];
   if(item.foundation&&item.foundation!=='Unspecified')specs.push(item.foundation);
   text(c,148,specs.join('  ·  '),10,false,muted,max,'center');
   diagram(item,frames[start+j],x+5,158,slot-10,194);
  });
  if(pair.length===2)line(mid+slot,363,mid+slot,538,rule);
  line(pad,539,end,539,rule);
  text(pad,558,'Footprint includes the garage and any covered porch. Backyard begins behind the rearmost wall or porch.',10,false,muted,724);
  text(pad,574,'Driveway area excludes public sidewalk crossings. Measurements are preliminary estimates. Confirm final placement with your builder.',10,false,muted,724);
  await Promise.all(pending);
 }
 return new Blob([await doc.save()],{type:'application/pdf'});
}
