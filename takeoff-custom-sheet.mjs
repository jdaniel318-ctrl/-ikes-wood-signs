// AcornDoor custom fit. The canvas and the one-page handout use the same
// projected lot, complete foundation and finite-edge measurement witnesses.
import {frontDirection, inside} from './takeoff-setbacks.mjs?v=lotgauge13';

const navy='#192F49',ink='#24374E',muted='#526780',blue='#385387',sea='#006D60',white='#FFFFFF';
const limit='#118066',grass='#E3F3EB',rule='#D5E1E7',rust='#AC3541',amber='#965811';
const driveFill='#D8E2EF',driveEdge='#4D6683',waterEdge='#28799B',inletInk='#143D55';
const blockedDrive='#F36B70',blockedEdge='#B31B2A',blockedInlet='#A70F20';
const street=e=>['front','other','street'].includes(e.role);
const deg=Math.PI/180, clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const clean=t=>String(t??'').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/gu,' ').replace(/\s+/g,' ').trim().slice(0,200);
const short=v=>(Math.abs(v)<0.005?0:v).toFixed(2);
const mid=([x,y],[u,v])=>[(x+u)/2,(y+v)/2];
const norm=([x,y],[u,v])=>Math.hypot(x-u,y-v);
const aligned=a=>((a+540)%360+360)%360-180;
const neatAngle=a=>aligned(a)>90?aligned(a)-180:aligned(a)<-90?aligned(a)+180:aligned(a);
const extent=ps=>[Math.min(...ps.map(p=>p[0])),Math.min(...ps.map(p=>p[1])),Math.max(...ps.map(p=>p[0])),Math.max(...ps.map(p=>p[1]))];
function measure(v){
  // Prefer exact architectural fractions. Do not round a decimal-foot input
  // onto the nearest eighth inch when the two values differ.
  const ticks=Math.round(v*96);
  if(Math.abs(ticks-v*96)>1e-5)return Number(v.toFixed(4))+'′';
  const feet=Math.floor(ticks/96),inches=Math.floor(ticks%96/8),frac=['','⅛','¼','⅜','½','⅝','¾','⅞'][ticks%8];
  return (feet||!ticks?feet+'′':'')+(inches||frac?(inches||'')+frac+'″':'');
}
const dimensions=model=>({
  w:Math.max(...model.parts.map(p=>p.x+p.w)),d:Math.max(...model.parts.map(p=>p.y+p.d)),
  garage:model.parts.find(p=>p.kind==='garage'),porch:model.parts.find(p=>p.kind==='porch')
});
const partRect=p=>[[p.x,p.y],[p.x+p.w,p.y],[p.x+p.w,p.y+p.d],[p.x,p.y+p.d]];
function fitText(draw,s,size,max,bold,min=size){
  s=clean(s);
  let width=draw.width(s,size,bold);
  if(width>max){size=Math.max(min,max*size/width);width=draw.width(s,size,bold);}
  if(width>max+.01){
    const chars=Array.from(s);
    while(chars.length&&draw.width(chars.join('')+'…',size,bold)>max)chars.pop();
    s=chars.join('')+'…';
  }
  return {s,size};
}

// Drawing primitives in points, origin at the upper left, angles clockwise.
function paintCanvas(ctx){
  const font=(sz,bold)=>(bold?'bold ':'')+sz+'px Arial, sans-serif';
  function path(ps,fill,stroke,lw=1,dash=[],closed=false){
    if(!ps.length)return;
    ctx.beginPath();ctx.moveTo(...ps[0]);
    for(let i=1;i<ps.length;i++)ctx.lineTo(...ps[i]);
    if(closed)ctx.closePath();
    if(fill){ctx.fillStyle=fill;ctx.fill();}
    if(stroke){ctx.setLineDash(dash);ctx.strokeStyle=stroke;ctx.lineWidth=lw;ctx.stroke();}
  }
  function box(x,y,w,h,fill,stroke,r=0,lw=.8){
    ctx.beginPath();if(ctx.roundRect)ctx.roundRect(x,y,w,h,r);else ctx.rect(x,y,w,h);
    if(fill){ctx.fillStyle=fill;ctx.fill();}
    if(stroke){ctx.setLineDash([]);ctx.strokeStyle=stroke;ctx.lineWidth=lw;ctx.stroke();}
  }
  function dot([x,y],r,fill,stroke){
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill();
    if(stroke){ctx.setLineDash([]);ctx.strokeStyle=stroke;ctx.lineWidth=.75;ctx.stroke();}
  }
  function text(x,y,s,size,bold=false,color=ink,align='left',a=0){
    ctx.save();ctx.translate(x,y);ctx.rotate(a*deg);ctx.font=font(size,bold);ctx.textAlign=align;
    ctx.fillStyle=color;ctx.fillText(s,0,0);ctx.restore();
  }
  function width(s,size,bold){ctx.font=font(size,bold);return ctx.measureText(s).width;}
  return {path,box,dot,text,width};
}

async function paintPdf(){
  // Only load the writer on export. No foundation PDF, project records or
  // unrelated plans are attached to the new customer document.
  const {default:P}=await import('./takeoff-pdf-writer.mjs');
  const doc=await P.PDFDocument.create(),H=612,page=doc.addPage([792,H]);
  const fonts=await Promise.all([P.StandardFonts.Helvetica,P.StandardFonts.HelveticaBold].map(f=>doc.embedFont(f)));
  const colors=new Map(),pending=[];
  function rgb(hex){
    if(!colors.has(hex))colors.set(hex,P.rgb(...hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255)));
    return colors.get(hex);
  }
  function path(ps,fill,stroke,lw=1,dash=[],closed=false){
    if(ps.length<2)return;
    const ops=[P.pushGraphicsState()];
    if(fill)ops.push(P.setFillingColor(rgb(fill)));
    if(stroke)ops.push(P.setStrokingColor(rgb(stroke)),P.setLineWidth(lw),P.setLineJoin(1),P.setDashPattern(dash,0));
    ops.push(P.moveTo(ps[0][0],H-ps[0][1]));
    for(let i=1;i<ps.length;i++)ops.push(P.lineTo(ps[i][0],H-ps[i][1]));
    if(closed)ops.push(P.closePath());
    page.pushOperators(...ops,fill&&stroke?P.fillAndStroke():fill?P.fill():P.stroke(),P.popGraphicsState());
  }
  function rect(x,y,w,h,r=0){
    const ops=[P.moveTo(x+r,H-y)];
    for(const [cx,cy,start] of [[x+w-r,y+r,-90],[x+w-r,y+h-r,0],[x+r,y+h-r,90],[x+r,y+r,180]]){
      for(let i=0;i<=4;i++){
        const a=(start+i*22.5)*deg;
        ops.push(P.lineTo(cx+r*Math.cos(a),H-cy-r*Math.sin(a)));
      }
    }
    return [...ops,P.closePath()];
  }
  function box(x,y,w,h,fill,stroke,r=0,lw=.8){
    if(!r){
      page.drawRectangle({x,y:H-y-h,width:w,height:h,color:fill?rgb(fill):undefined,borderColor:stroke?rgb(stroke):undefined,borderWidth:stroke?lw:0});
      return;
    }
    const ops=[P.pushGraphicsState()];
    if(fill)ops.push(P.setFillingColor(rgb(fill)));
    if(stroke)ops.push(P.setStrokingColor(rgb(stroke)),P.setLineWidth(lw));
    page.pushOperators(...ops,...rect(x,y,w,h,r),fill&&stroke?P.fillAndStroke():fill?P.fill():P.stroke(),P.popGraphicsState());
  }
  function start(x,y,w,h,r){
    page.pushOperators(P.pushGraphicsState(),...rect(x,y,w,h,r),P.clip(),P.endPath());
  }
  function stop(){page.pushOperators(P.popGraphicsState());}
  function dot([x,y],r,fill,stroke){page.drawCircle({x,y:H-y,size:r,color:rgb(fill),borderWidth:stroke ? .75 : 0,borderColor:stroke?rgb(stroke):undefined});}
  // Helvetica covers WinAnsi. Render unsupported customer names as an
  // isolated high-resolution stamp rather than discarding their characters.
  const latin=s=>s.replaceAll('′',"'").replaceAll('″','"').replace(/(\d)([⅛⅜⅝⅞])/g,'$1 $2').replaceAll('⅛','1/8').replaceAll('⅜','3/8').replaceAll('⅝','5/8').replaceAll('⅞','7/8');
  let probe;
  const font=(size,bold)=>(bold?'bold ':'')+size+'px Arial, sans-serif';
  function width(s,size,bold){
    try{return fonts[+!!bold].widthOfTextAtSize(latin(s),size);}
    catch{
      if(typeof document==='undefined')return size*s.length;
      probe??=document.createElement('canvas').getContext('2d');
      probe.font=font(size,bold);return probe.measureText(s).width;
    }
  }
  function text(x,y,s,size,bold=false,color=ink,align='left',a=0){
    const f=fonts[+!!bold],v=latin(s),w=width(s,size,bold),angle=a*deg,c=Math.cos(angle),sn=Math.sin(angle);
    const offset=align==='right'?w:align==='center'?w/2:0;
    const params={x:x-c*offset,y:H-y+sn*offset,rotate:P.degrees(-a)};
    try{page.drawText(v,{...params,size,font:f,color:rgb(color)});}
    catch(e){
      if(typeof document==='undefined')throw e;
      const surface=document.createElement('canvas'),k=5;
      surface.width=Math.ceil((w+2)*k);surface.height=Math.ceil(size*1.65*k);
      const g=surface.getContext('2d'),baseline=size*1.15;
      g.scale(k,k);g.font=font(size,bold);g.fillStyle=color;g.fillText(s,1,baseline,w+.5);
      const dy=surface.height/k-baseline;
      pending.push(doc.embedPng(surface.toDataURL()).then(image=>page.drawImage(image,{
        x:params.x-c-sn*dy,y:params.y+sn-c*dy,width:image.width/k,height:image.height/k,rotate:params.rotate
      })));
      surface.width=surface.height=1;
    }
  }
  return {path,box,dot,text,width,start,stop,doc,finish:async()=>{await Promise.all(pending);return doc.save();}};
}

// Keep the frontage down and near-perpendicular side lines vertical. This
// frame depends on the lot only, so dragging a footprint never moves the lot.
function frame(lot,X,Y,W,H,camera,streetPad,civil,scale){
  const ps=lot.points,front=frontDirection(lot);
  const winding=Math.sign(ps.reduce((sum,p,i)=>{const q=ps[(i+1)%ps.length];return sum+p[0]*q[1]-q[0]*p[1];},0))||1;
  const [u,v]=front.chord;
  let angle=Math.atan2(-winding*v,-winding*u)/deg;
  const primary=new Set(front.indices);
  const edges=ps.map((a,i)=>{
    const b=ps[(i+1)%ps.length],r=lot.roles[i],role=r==='front'&&!primary.has(i)?'other':r;
    return {a,b,role,length:norm(a,b),angle:Math.atan2(b[1]-a[1],b[0]-a[0])/deg};
  });
  const side=edges.filter(e=>(e.role==='a'||e.role==='b')&&Math.abs(neatAngle(e.angle-angle-90))<10).sort((a,b)=>b.length-a.length)[0];
  if(side)angle+=neatAngle(side.angle-angle-90);
  let c=Math.cos(angle*deg),s=Math.sin(angle*deg);
  const project=([x,y])=>[x*c+y*s,-x*s+y*c];
  // Include the curb apron and a band of roadway in the fixed lot frame.
  const envelope=ps.map(project);
  if(streetPad)for(const e of edges)if(street(e)){
    for(const [x,y] of [project(e.a),project(e.b)])
      envelope.push([x-streetPad,y-streetPad],[x+streetPad,y+streetPad]);
  }
  const features=inletSymbols(civil,edges,winding,scale);
  for(const f of features)if(f.fronting)for(const p of f.points)envelope.push(project(p));
  const [l,t,r,b]=extent(envelope),padX=Math.min(38,.11*W),padY=Math.min(35,.11*H);
  let k=Math.min((W-2*padX)/Math.max(.0001,r-l),(H-2*padY)/Math.max(.0001,b-t));
  let ox=X+W/2-k*(l+r)/2,oy=Y+H/2-k*(t+b)/2;
  // View gestures never modify a pose or the page generated by makeLotPDF.
  if(camera){
    const x=(l+r)/2,y=(t+b)/2,cs=Math.cos(camera.turn),sn=Math.sin(camera.turn);
    k*=camera.zoom;angle-=camera.turn/deg;
    c=Math.cos(angle*deg);s=Math.sin(angle*deg);
    ox=X+W/2+camera.dx-k*(cs*x-sn*y);
    oy=Y+H/2+camera.dy-k*(sn*x+cs*y);
  }
  return {angle,k,edges,winding,features,
    at:p=>{const [u,v]=project(p);return [ox+k*u,oy+k*v];},
    back:(x,y)=>[(c*(x-ox)-s*(y-oy))/k,(s*(x-ox)+c*(y-oy))/k]
  };
}

// Find the exterior of overlapping / adjoining rectangles. Do not plot
// internal construction lines through the floor or through the garage.
function union(parts){
  const axes=(a,b)=>[...new Set(parts.flatMap(p=>[p[a],p[a]+p[b]]))].sort((a,b)=>a-b);
  const xs=axes('x','w'),ys=axes('y','d');
  const cells=ys.slice(1).map((v,i)=>xs.slice(1).map((u,j)=>{
    const x=(u+xs[j])/2,y=(v+ys[i])/2;
    let kind='';
    for(const p of parts)if(p.x<x&&p.x+p.w>x&&p.y<y&&p.y+p.d>y){
      if(p.kind==='garage'||p.kind==='porch')return p.kind;
      kind='body';
    }
    return kind;
  }));
  const border=[];
  for(let i=0;i<cells.length;i++)for(let j=0;j<cells[i].length;j++){
    if(!cells[i][j])continue;
    const [a,b,c,d]=partRect({x:xs[j],y:ys[i],w:xs[j+1]-xs[j],d:ys[i+1]-ys[i]});
    if(!cells[i-1]?.[j])border.push([a,b]);if(!cells[i]?.[j+1])border.push([b,c]);
    if(!cells[i+1]?.[j])border.push([c,d]);if(!cells[i]?.[j-1])border.push([d,a]);
  }
  // Largest unoccluded body area for the house label.
  let room=null,score=0;
  for(let i=0;i<cells.length;i++){
    const columns=xs.slice(1).map(()=>true);
    for(let n=i;n<cells.length;n++){
      let start=0;
      for(let j=0;j<columns.length;j++){
        if(!columns[j]||cells[n][j]!=='body'){columns[j]=false;start=j+1;continue;}
        const w=xs[j+1]-xs[start],d=ys[n+1]-ys[i],value=Math.min(w,d*2.8)*Math.sqrt(w*d);
        if(value>score){room={x:xs[start],y:ys[i],w,d};score=value;}
      }
    }
  }
  return {border,room};
}
function bounds([cx,cy],w,h,a=0){
  const c=Math.abs(Math.cos(a*deg)),s=Math.abs(Math.sin(a*deg)),dx=(w*c+h*s)/2,dy=(h*c+w*s)/2;
  return [cx-dx,cy-dy,cx+dx,cy+dy];
}
const hit=(a,b,p=2)=>a[0]<b[2]+p&&a[2]>b[0]-p&&a[1]<b[3]+p&&a[3]>b[1]-p;

// Clip before serializing. A PDF for one lot should never contain the rest
// of the subdivision's roadway geometry hidden under the clipping mask.
function cropRoad(poly,rect){
  for(let i=0;i<4&&poly.length;i++){
    const j=i%2,edge=rect[i],keep=p=>i<2?p[j]>=edge:p[j]<=edge;
    const clipped=[];
    let a=poly.at(-1);
    for(const b of poly){
      if(keep(a)!==keep(b)){
        const t=(edge-a[j])/(b[j]-a[j]);
        clipped.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]);
      }
      if(keep(b))clipped.push(b);
      a=b;
    }
    poly=clipped;
  }
  return poly;
}
function roadEdges(path,ps,rect,color,weight,dashes=[]){
  for(let i=1;i<ps.length;i++){
    const a=ps[i-1],b=ps[i];
    let start=0,end=1;
    for(let j=0;j<2;j++){
      const d=b[j]-a[j];
      if(!d){if(a[j]<rect[j]||a[j]>rect[j+2])end=-1;continue;}
      const lo=(rect[j]-a[j])/d,hi=(rect[j+2]-a[j])/d;
      start=Math.max(start,Math.min(lo,hi));end=Math.min(end,Math.max(lo,hi));
    }
    if(start>=end)continue;
    const point=t=>[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])];
    path([point(start),point(end)],null,color,weight,dashes);
  }
}
// Match the physical structure along each frontage, including the side
// street of a corner lot. A shared opening can serve two adjoining lots.
// These are visibility checks only. Access uses the actual structure
// against the full driveway, including its apron.
function inletSymbols(civil,edges,winding,scale){
  if(!civil?.inlets?.length)return [];
  const valid=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
  const frontages=[];
  for(const [i,e] of edges.entries())if(street(e)&&e.length>0){
    const [x,y]=e.a,dx=(e.b[0]-x)/e.length,dy=(e.b[1]-y)/e.length;
    const prev=edges[(i+edges.length-1)%edges.length];
    // Include the outside of a bend where two frontage normals diverge.
    const corner=street(prev)&&winding*((x-prev.a[0])*dy-(y-prev.a[1])*dx)>0;
    frontages.push({x,y,dx,dy,prev,corner,length:e.length});
  }
  const features=[];
  for(const inlet of civil.inlets){
    const face=valid(inlet?.a)&&valid(inlet?.b)?[inlet.a,inlet.b]:null;
    const points=inlet?.poly?.length>=3&&inlet.poly.every(valid)?inlet.poly:face;
    if(!points)continue;
    const id=String(inlet.id??'unlabeled');
    const anchor=face?mid(...face):valid(inlet.point)?inlet.point:mid(points[0],points[Math.floor(points.length/2)]);
    const fronting=frontages.some(({x,y,dx,dy,prev,corner,length})=>{
      // Use the curb reader's 24 ft search band. Allow half a foot for
      // registration at the ends without showing the next lot's inlets.
      const local=points.map(([a,b])=>[
        scale*((a-x)*dx+(b-y)*dy),scale*winding*((a-x)*dy-(b-y)*dx)
      ]);
      if(cropRoad(local,[-.5,-.5,length*scale+.5,24]).length)return true;
      return corner&&local.some(([u,v],i)=>u<0&&Math.hypot(u,v)<=24&&
        (points[i][0]-x)*(x-prev.a[0])+(points[i][1]-y)*(y-prev.a[1])>0);
    });
    features.push({id,points,face,anchor,fronting});
  }
  return features;
}

// Share the same frontage selection in the diagram and the access summary.
// Do not use a lot's bounding box to label inlets across a street.
export function frontageInlets(civil,lot,scale){
 if(!civil?.inlets?.length||!lot?.roles)return [];
 const ps=lot.points;
 const winding=Math.sign(ps.reduce((sum,p,i)=>{const q=ps[(i+1)%ps.length];return sum+p[0]*q[1]-q[0]*p[1];},0))||1;
 const edges=ps.map((a,i)=>{const b=ps[(i+1)%ps.length];return {a,b,role:lot.roles[i],length:norm(a,b)};});
 return inletSymbols(civil,edges,winding,scale).filter(f=>f.fronting).map(f=>f.id);
}

function lotDrawing(draw,data,X,Y,W,H,camera){
  const {lot,model,pose,reverse,result,scale,contours=[],labels={},sight,civil,access}=data;
  const {path,box,text,dot,width}=draw;
  const mapped=civil?.curbs?.length||civil?.pavement?.length;
  const view=frame(lot,X,Y,W,H,camera,mapped?21/scale:0,civil,scale),{at,k,edges,winding}=view;
  const unit=k/scale,boundary=lot.points.map(at),shapes=result.rings.map(r=>r.map(at));
  const {w,garage,porch}=dimensions(model),a=pose.angle*deg,c=Math.cos(a),s=Math.sin(a);
  const local=([u,v])=>{const x=(reverse?w-u:u)/scale,y=v/scale;return at([pose.origin[0]+c*x+s*y,pose.origin[1]+s*x-c*y]);};
  const tilt=neatAngle(pose.angle-view.angle);
  const occupied=[];
  const within=b=>b[0]>=X+3&&b[1]>=Y+3&&b[2]<=X+W-3&&b[3]<=Y+H-3;
  const vacant=b=>within(b)&&!occupied.some(v=>hit(b,v));
  function center(p,msg,size,color=navy,ang=0,strong=true){
    text(p[0]-Math.sin(ang*deg)*.345*size,p[1]+Math.cos(ang*deg)*.345*size,msg,size,strong,color,'center',ang);
  }
  box(X,Y,W,H,'#EFF4EF');
  const n=edges.length,extentBox=[X-3,Y-3,X+W+3,Y+H+3];
  if(mapped){
    for(const edge of civil.streetEdges||[])roadEdges(path,edge.map(at),extentBox,'#BDC9D3',1);
    for(const poly of civil.pavement||[])path(cropRoad(poly.map(at),extentBox),'#E1E7ED',null,0,[],true);
    for(const line of civil.curbs||[])roadEdges(path,line.map(at),extentBox,'#8C9FB1',1.65);
  }
  // Preserve the original frontage shading for plans without a street layer.
  else for(const [i,e] of edges.entries())if(street(e)&&e.length>0){
    const p=at(e.a),q=at(e.b);
    path([p,q],null,'#DCE6F1',60);
    if(street(edges[(i+n-1)%n]))dot(p,30,'#DCE6F1');
  }
  path(boundary,white,null,0,[],true);
  for(const ring of contours)path(ring.map(at),grass,null,0,[],true);
  if(sight?.length>=3){
    path(sight.map(at),'#FCEBCF',null,0,[],true);
    path([at(sight[0]),at(sight.at(-1))],null,'#B38343',.95,[4,2.5]);
  }
  const drive=access?.drive?.map(at);
  if(drive?.length){
    path(drive,access.blocked?blockedDrive:driveFill,access.blocked?blockedEdge:driveEdge,
      access.blocked?2.4:1.15,access.status==='unknown'?[4,2.5]:[],true);
    for(const water of access.water||[]){
      const poly=water.poly.map(at);
      roadEdges(path,[...poly,poly[0]],extentBox,waterEdge,1.5,[5,2.5]);
      occupied.push(extent(poly));
    }
    if(drive.length>2)occupied.push(extent(drive.slice(1,-1)));
  }
  path(boundary,null,navy,1.8,[],true);
  lot.roles.forEach((r,i)=>{if(r!==lot.roles[(i+lot.roles.length-1)%lot.roles.length])dot(boundary[i],2.3,white,navy);});
  for(const ring of contours)path(ring.map(at),null,limit,1.35,[4,2.2],true);

  const {border,room}=union(model.parts);
  const base=result.fits?'#D4E4F9':'#FBE1DC',edge=result.fits?'#253F6C':rust;
  for(const r of shapes)path(r,base,base,.4,[],true);
  if(garage)path(partRect(garage).map(local),result.fits?'#48649A':'#AA3842',edge,.9,[],true);
  if(porch)path(partRect(porch).map(local),result.fits?sea:'#B05339',edge,.9,[],true);
  for(const segment of border)path(segment.map(local),null,edge,1.6);
  if(garage&&model.doorWidth>0&&model.doorWidth<=garage.w){
    const dx=(garage.w-model.doorWidth)/2,door=[local([garage.x+dx,garage.y]),local([garage.x+garage.w-dx,garage.y])];
    path(door,null,edge,4);path(door,null,white,1.6);
  }

  function tag(p,primary,sub,size,sz,color,subColor=color){
    if(!p)return;
    const maxW=p.w*unit-5,maxH=p.d*unit-4;
    if(maxW<15||maxH<7)return;
    const fs=Math.min(size,maxW/Math.max(1,width(primary,1,true)),maxH*.62);
    const withSub=!!sub&&maxH>=fs+sz+2&&width(sub,sz,false)<maxW;
    const floor=p===room?6.6:5.65;
    const available=withSub?fs:Math.min(size,maxH*.82);
    if(available<floor)return;
    const line=fitText(draw,primary,available,maxW,true,floor),height=line.size+(withSub?sz+2:0);
    if(p!==room&&line.s!==primary)return;
    const [u,v]=local([p.x+p.w/2,p.y+p.d/2]);
    const xx=Math.sin(tilt*deg),yy=Math.cos(tilt*deg);
    const tw=Math.max(width(line.s,line.size,true),withSub?width(sub,sz,false):0);
    const boundsText=bounds([u,v],tw,height,tilt);
    if(!vacant(boundsText))return;
    occupied.push(boundsText);
    const pos=offset=>[u-xx*offset,v+yy*offset];
    center(pos(withSub?-(sz+2)/2:0),line.s,line.size,color,tilt);
    if(withSub)center(pos((line.size+2)/2),sub,sz,subColor,tilt,false);
  }
  tag(garage,'Garage',model.doorWidth>0?measure(model.doorWidth)+' door':'',12.4,9.5,white);
  if(porch&&porch.w*unit>44&&porch.d*unit>26)tag(porch,'Covered','porch',9.5,9,white);
  else tag(porch,'Porch','',9.5,0,white);
  tag(room,clean(model.name)||'House',measure(w)+' wide',16,10.6,navy,blue);

  const inlets=[];
  for(const {id,face,points,anchor,fronting} of view.features){
    const blocked=access?.hits?.includes(id),near=access?.near?.some(v=>v.id===id);
    if(!blocked&&!near&&!fronting)continue;
    const poly=points.map(at),rect=extent(poly);
    if(!hit(rect,extentBox))continue;
    const tone=blocked?blockedInlet:near?amber:inletInk;
    const line=face?.map(at);
    if(line)path(line,null,white,blocked?6:5);
    if(poly.length>2)path(poly,tone,white,blocked?1.6:1.1,[],true);
    if(line)path(line,null,tone,blocked?3.8:3);
    occupied.push(rect);
    inlets.push({anchor:at(anchor),id,blocked,near,tone,rect});
  }

  // Draw all witness endpoints before the labels. Label placement prefers
  // each segment midpoint, with a leader if its label needs to slide away.
  const rows=result.rows.filter(r=>r.from&&r.to).map(row=>{
    const u=at(row.from),v=at(row.to),warn=row.clearance < -1e-6;
    const tone=warn?rust:navy;
    path([u,v],null,tone,1.15);
    for(const p of [u,v])dot(p,2.5,tone,white);
    return {...row,u,v,warn};
  }).sort((a,b)=>norm(a.u,a.v)-norm(b.u,b.v));
  for(const {u,v,distance,clearance,warn} of rows){
    const p=mid(u,v),len=norm(u,v);
    if(camera&&(p[0]<X-10||p[1]<Y-10||p[0]>X+W+10||p[1]>Y+H+10))continue;
    const amount=short(distance)+'′',small=(warn&&clearance>-.005?'<0.01':short(Math.abs(clearance)))+'′ '+(warn?'over':'clear');
    const fs=len<54?11.4:12.4,ss=len<54?8.1:8.9;
    const bw=Math.max(width(amount,fs,true)+10,width(small,ss,true)+8),bh=30;
    const dx=(v[0]-u[0])/(len||1),dy=(v[1]-u[1])/(len||1);
    const tests=[p];
    for(const d of [8,16,28,42,60,85])for(const t of [0,1,-1,2,-2]){
      tests.push([p[0]+dx*d-dy*t*17,p[1]+dy*d+dx*t*17]);
    }
    let best=null,score=Infinity;
    function consider(q){
      const pos=[clamp(q[0],X+bw/2+4,X+W-bw/2-4),clamp(q[1],Y+bh/2+4,Y+H-bh/2-4)];
      const area=bounds(pos,bw,bh);
      const value=norm(p,pos)+occupied.filter(rect=>hit(area,rect)).length*1000+
        (shapes.some(poly=>inside(pos,poly))?160:0);
      if(value<score){score=value;best=pos;}
    }
    for(const t of tests){consider(t);if(score<.1)break;}
    if(score>=1000)for(let y=Y+bh/2+5;y<Y+H-bh/2;y+=bh+3)for(let x=X+bw/2+5;x<X+W-bw/2;x+=bw+4)consider([x,y]);
    const [x,y]=best,b=bounds(best,bw,bh);
    if(norm(best,p)>14)path([p,[clamp(p[0],b[0],b[2]),clamp(p[1],b[1],b[3])]],null,muted,.8);
    box(b[0],b[1],bw,bh,white,warn?'#D49696':'#B7C9D6',4,.8);
    text(x,y-1,amount,fs,true,warn?rust:navy,'center');
    text(x,y+10,small,ss,true,warn?rust:clearance<=.5?amber:sea,'center');
    occupied.push(b);
  }
  // Keep the crossing itself and the full curb opening visible. Labels
  // prefer the roadway, with an anchored leader back to the physical inlet.
  inlets.sort((a,b)=>Number(b.blocked)-Number(a.blocked)||Number(b.near)-Number(a.near));
  for(const {anchor:[x,y],id,blocked,tone,rect} of inlets){
    const msg='Inlet '+id,fs=blocked?11.5:11,bw=width(msg,fs,true)+14,bh=21;
    let best=null,cost=Infinity;
    // At close zoom both ends can be much farther from the midpoint
    // than a label offset. Search out from the actual symbol bounds.
    for(const gap of [8,26,48,72]){
      const left=rect[0]-bw/2-gap,right=rect[2]+bw/2+gap,up=rect[1]-bh/2-gap,down=rect[3]+bh/2+gap;
      for(const [u,v] of [[x,down],[x,up],[left,y],[right,y],[left,up],[right,up],[left,down],[right,down]]){
        const pos=[clamp(u,X+4+bw/2,X+W-4-bw/2),clamp(v,Y+4+bh/2,Y+H-4-bh/2)];
        const b=bounds(pos,bw,bh);
        if(!vacant(b))continue;
        const score=norm(pos,[x,y])+(inside(pos,boundary)?50:0);
        if(score<cost){best={pos,b};cost=score;}
      }
      if(best&&cost<50)break;
    }
    if(!best)continue;
    const {pos,b}=best;
    path([[x,y],[clamp(x,b[0],b[2]),clamp(y,b[1],b[3])]],null,tone,1);
    box(b[0],b[1],bw,bh,blocked?tone:white,tone,4,1);
    center(pos,msg,fs,blocked?white:tone);
    occupied.push(b);
  }
  if(drive?.length>2)occupied.push(extent(drive));
  // Edge names follow the longest clear segment for each yard.
  const named=new Set();
  // Keep the dimension and its clearance. Only add a front edge caption
  // for a named road or a custom label, including on curved frontages.
  const road=clean(labels?.front);
  if(!road||/^front(?:\s*yard)?$/i.test(road))named.add('front');
  for(const e of [...edges].sort((a,b)=>b.length-a.length)){
    if(named.has(e.role))continue;
    const u=at(e.a),v=at(e.b),length=norm(u,v);
    const label=clean(labels?.[e.role]||({a:'Side A',b:'Side B',street:'Street side',rear:'Rear yard',other:'Other frontage'})[e.role]).toUpperCase();
    if(!label||length<30)continue;
    const fs=Math.min(11.2,length*1.48/width(label,1,true));
    if(fs<7.8)continue;
    const ang=neatAngle(e.angle-view.angle);
    const m=mid(u,v),d=[(v[0]-u[0])/length,(v[1]-u[1])/length],outside=[d[1]*winding,-d[0]*winding];
    const offsets=mapped&&street(e)?[Math.max(21,20*unit),Math.max(32,25*unit),16]:[16];
    place: for(const offset of offsets)for(const shift of [0,.12,-.12,.24,-.24,.35,-.35]){
      const pos=[m[0]+outside[0]*offset+shift*length*d[0],m[1]+outside[1]*offset+shift*length*d[1]];
      const b=bounds(pos,width(label,fs,true),fs+1,ang);
      if(!vacant(b)||inside(pos,boundary))continue;
      center(pos,label,fs,labels?.[e.role]?navy:muted,ang);occupied.push(b);named.add(e.role);break place;
    }
  }
  // A curved frontage may contain many individually tiny segments. Label
  // the tangent near its middle rather than leaving the orientation unclear.
  for(const row of rows)if(!named.has(row.role)){
    const role=row.role,label=clean(labels?.[role]||({rear:'Rear yard',apex:'Rear tip'})[role]||row.label).toUpperCase();
    if(!label)continue;
    const start=Math.max(0,edges.findIndex((e,i)=>e.role===role&&edges[(i+n-1)%n].role!==role));
    const segs=[...edges.slice(start),...edges.slice(0,start)].filter(e=>e.role===role&&e.length>0);
    const anchors=[];
    if(role==='apex'&&lot.apex!=null)anchors.push({p:boundary[lot.apex],a:0});
    else if(segs.length){
      const total=segs.reduce((sum,e)=>sum+e.length,0);
      for(const f of [.5,.35,.65]){
        let t=total*f;
        for(const e of segs){
          if(t>e.length){t-=e.length;continue;}
          const u=at(e.a),v=at(e.b);
          anchors.push({p:[u[0]+(v[0]-u[0])*t/e.length,u[1]+(v[1]-u[1])*t/e.length],a:e.angle-view.angle});
          break;
        }
      }
    }
    const offsets=mapped&&['front','other','street'].includes(role)?[20*unit,26*unit,16]:[16];
    anchor: for(const offset of offsets)for(const {p,a} of anchors){
      const adj=role==='apex'?1:winding;
      const pos=[p[0]+Math.sin(a*deg)*offset*adj,p[1]-Math.cos(a*deg)*offset*adj];
      const b=bounds(pos,width(label,9.8,true),11,neatAngle(a));
      if(vacant(b)&&!inside(pos,boundary)){
        center(pos,label,9.8,muted,neatAngle(a));occupied.push(b);named.add(role);break anchor;
      }
    }
  }
  // True graphic scale in local feet. Prefer background or open rear yard.
  const target=74/unit,exp=10**Math.floor(Math.log10(target)),feet=(target/exp>=5?5:target/exp>=2?2:1)*exp;
  const sw=feet*unit,barLabel=Number(feet.toPrecision(3))+' ft';
  for(const [x,y] of [[X+W-sw-25,Y+21],[X+17,Y+21],[X+W-sw-25,Y+H-14],[X+17,Y+H-14],[X+W*.62,Y+H*.15],[X+W*.18,Y+H*.18]]){
    const b=[x-6,y-16,x+sw+16,y+5];
    if(!vacant(b)||shapes.some(r=>inside([x+sw/2,y],r)))continue;
    if([0,.25,.5,.75,1].some(f=>inside([x+sw*f,y],boundary)!==inside([x,y-12],boundary)))continue;
    box(x,y,sw/2,3.5,navy,navy,0,.6);box(x+sw/2,y,sw/2,3.5,white,navy,0,.6);
    text(x,y-4.5,'0',8.5,false,muted,'center');text(x+sw,y-4.5,barLabel,8.5,false,muted,'center');break;
  }
  return view;
}

export function drawLot(canvas,data,camera){
  const context=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  const ratio=canvas.clientWidth>0?w/canvas.clientWidth:1;
  const px=ratio*clamp(Math.min(w/ratio/460,h/ratio/590),.83,1.5);
  context.save();
  try{
    context.setTransform(px,0,0,px,0,0);context.lineJoin='round';context.lineCap='butt';context.textBaseline='alphabetic';
    const offsets=camera&&{...camera,dx:camera.dx*ratio/px,dy:camera.dy*ratio/px};
    const view=lotDrawing(paintCanvas(context),data,0,0,w/px,h/px,offsets);
    return {toSheet:(x,y)=>view.back(x/px,y/px),toCanvas:p=>view.at(p).map(v=>v*px)};
  }finally{context.restore();}
}

function rowName(row,labels){
  const hint=clean(labels?.[row.role]);
  if(row.role==='rear'&&row.kind==='porch')return 'Rear (porch)';
  if(!hint)return row.label;
  const shortName=hint.replace(/\s+(Drive|Court|Street|Road|Lane|Boulevard|Way|Avenue|Place)\.?$/i,'');
  return shortName+(['a','b','street'].includes(row.role)?' side':row.role==='front'?' front':'');
}
function caption(data,dimensions){
  const {garage,porch,w,d}=dimensions,fields=[data.reverse?'Option B':'Option A'];
  if(garage){
    const offset=(garage.x+garage.w/2-w/2)*(data.reverse?-1:1);
    fields.push(Math.abs(offset)<.01?'Center garage':offset<0?'Garage left':'Garage right');
  }else fields.push(data.reverse?'Reverse':'Per plan');
  if(porch)fields.push(porch.y+porch.d/2>d/2?'Covered rear porch':'Covered porch');
  if(!porch&&data.omitPorch)fields.push('No covered porch');
  return fields.join('   ·   ');
}
export async function makeLotPDF(data){
  const {lot,model,projectName,reverse,result,labels,sight,access}=data;
  if(access?.blocked)throw Error('Move the driveway clear of the inlet before exporting.');
  if(!result?.fits||!result.inLot||!result.rows?.length||result.rows.some(r=>![r.distance,r.setback,r.clearance].every(Number.isFinite)||r.clearance<-1e-6)){
    throw Error('Place the full foundation inside the buildable area before exporting.');
  }
  const draw=await paintPdf(),{path,text,box,width,doc}=draw;
  const name=clean(model.name)||'House',project=clean(projectName)||'Community',lotName=clean(lot.name)||'Lot';
  const dims=dimensions(model),{w,d,porch}=dims;
  doc.setTitle([project,lotName,name,reverse?'Option B':'Option A'].join('  /  '));
  doc.setAuthor('AcornDoor');doc.setCreator('AcornDoor');doc.setProducer('AcornDoor');
  draw.start(17,17,434,578,8);
  lotDrawing(draw,data,17,17,434,578);
  draw.stop();box(17,17,434,578,null,'#CEDBDD',8);
  const x=472,end=771,span=end-x;
  function write(px,y,s,size,bold,color,max,align='left',min=8.5){
    const line=fitText(draw,s,size,max,bold,min);
    text(px,y,line.s,line.size,bold,color,align);
  }
  const hr=(y,x0=x,x1=end)=>path([[x0,y],[x1,y]],null,rule,.8);
  box(x,23,23,23,'#415A95',null,5);
  path([[x+5,40.8],[x+9.3,28.4],[x+14.1,28.4],[x+18.5,40.8]],null,white,1.35);
  path([[x+9.1,36.8],[x+17,36.8]],null,white,1.25);
  text(x+30,40.3,'AcornDoor',16,true,navy);
  const date=new Date().toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'}).toUpperCase();
  text(end,39,date,9.6,true,muted,'right');hr(59);
  write(x,84,project.toUpperCase(),10.4,true,sea,span);
  const title=fitText(draw,lotName,31,112,true,14),separator=x+width(title.s,title.size,true)+13;
  text(x-1,121,title.s,title.size,true,navy);
  path([[separator,98],[separator,122]],null,'#CAD6E0',1.3);
  write(separator+12,119,name,23,true,navy,end-separator-12,'left',11.5);
  write(x,144,caption(data,dims),12.2,false,ink,span);
  hr(163);
  text(x,190,'Setback clearances',16.6,true,navy);
  box(x,204,span,26,'#EEF3F8',null,3);
  const cols=[x+5,x+155,x+222,end-6],caps=[93,54,61,64];
  ['Lot line','Distance','Setback','Clearance'].forEach((v,i)=>text(cols[i],221,v,9.8,true,i===3?sea:muted,i?'right':'left'));
  const dy=124/Math.max(4,result.rows.length),font=Math.min(11.35,dy*.51);
  result.rows.forEach((r,i)=>{
    const y=230+(i+.5)*dy+.35*font;
    [rowName(r,labels),...([r.distance,r.setback,r.clearance].map(v=>short(v)+' ft'))].forEach((s,j)=>{
      write(cols[j],y,s,font,j===3,j===3?(r.clearance<=.5?amber:sea):ink,caps[j],j?'right':'left',8);
    });
    hr(230+dy*(i+1));
  });
  text(x+4,373,'Clearance is the space beyond the setback.',10.3,false,muted);
  text(x,407,'Plan dimensions',15.3,true,navy);
  const lines=[[porch?'Overall with porch':'Overall footprint',measure(w)+' × '+measure(d)]];
  if(porch)lines.push(['Covered porch',measure(porch.w)+' × '+measure(porch.d)]);
  else if(dims.garage)lines.push(['Garage',measure(dims.garage.w)+' × '+measure(dims.garage.d)]);
  lines.forEach(([a,b],i)=>{
    text(x+3,430+22*i,a,11.6,false,ink);
    write(end-5,430+22*i,b,11.8,true,navy,168,'right');
  });
  hr(468);
  function key(left,y,s,fill,stroke,dash){
    if(fill)box(left,y-9.5,17,11,fill,stroke,1.7,.7);
    else path([[left,y-3],[left+19,y-3]],null,stroke,1.6,dash);
    text(left+24,y,s,10.6,false,muted);
  }
  key(x+3,491,'Property line',null,navy);
  key(x+139,491,'Buildable limit',null,limit,[4,2]);
  if(sight?.length>=3)key(x+3,513,'Sight easement','#FCEBCF','#B38343');
  else key(x+3,513,'House footprint','#D4E4F9','#253F6C');
  if(access?.drive?.length)key(x+139,513,'Projected drive',driveFill,driveEdge);
  else key(x+139,513,'Buildable area',grass,'#74AB92');
  if(access?.water?.length){
    const crossing=access.water[0];
    const msg=access.water.length===1?'Driveway crosses the '+(crossing.id||'waterline easement')+
      (crossing.sheet?' ('+crossing.sheet+')':'')+'.':'Driveway crosses waterline easements.';
    path([[x+3,528],[x+22,528]],null,waterEdge,1.5,[5,2.5]);
    write(x+27,531,msg,9.8,false,waterEdge,span-27);
  }
  hr(access?.water?.length?539:532);
  text(x,553,'PRELIMINARY LOT PLAN',9.9,true,muted);
  text(x,571,'Based on the foundation'+(porch?' and porch':'')+' outline. Subject to survey and',9.95,false,muted);
  write(x,584.5,'verification of '+(lot.roles.includes('street')?'corner ':'')+
    (access?.status==='unknown'?'setbacks, easements and driveway access.':'setbacks and easements.'),9.95,false,muted,span);
  return draw.finish();
}
