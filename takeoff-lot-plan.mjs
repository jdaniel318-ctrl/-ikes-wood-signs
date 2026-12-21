// Print directly to the PDF in vectors. All rings and all witnesses use one
// equal X/Y scale. Keep the street end at the bottom, even on reversed plans.
const ink='#203f3d',light='#eef4ee',green='#437266',muted='#526965',white='#ffffff';
const key={
 body:['House','#526b83','#263f55'],garage:['Garage','#c7d8e6','#395571'],
 covered:['Covered porch','#f8dab2','#875421'],patio:['Open patio','#f2e3ce','#926d49'],
 entry:['Entry step','#dedbd5','#736f64'],drive:['Drive & walk','#edede9','#868d88']
};
const bounds=points=>{
 let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity;
 for(const [x,y] of points){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}
 return {l,t,r,b,x:(l+r)/2,y:(t+b)/2,w:r-l,h:b-t};
};
const validPoint=p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]);
// Sales and the printed drawing share the same scale, footprint and layer order.
const order=['patio','entry','body','covered','garage'];
function layout({outline,drivePath,walks=[],sidewalks=[],parts}){
 const frame=bounds([...outline,...drivePath,...walks.flat(),...parts.flatMap(p=>p.points)]);
 const scale=Math.min(322/frame.w,399/frame.h);
 if(!Number.isFinite(scale)||scale<=0)throw Error('Invalid lot outline.');
 const place=([x,y])=>[306+(x-frame.x)*scale,385+(y-frame.y)*scale];
 const sections=parts.map(p=>({type:p.kind==='porch'?'covered':p.kind==='extra'?(p.finish==='enclosed'?'body':p.finish):p.kind,ring:p.points.map(place)}));
 const door=sections.find(s=>s.type==='garage');
 let opening=null;
 if(door){
  const g=bounds(door.ring),a=place(drivePath[0]),b=place(drivePath.at(-1));
  const l=Math.max(g.l,Math.min(a[0],b[0])),r=Math.min(g.r,Math.max(a[0],b[0]));
  if(r>l+.5)opening=[l,g.b,r,g.b];
 }
 return {place,sections,opening,land:outline.map(place),paving:[drivePath,...walks].map(r=>r.map(place)),sidewalks:sidewalks.map(r=>r.map(place))};
}

export function lotThumbnail(v){
 const {sections,opening,land,paving,sidewalks}=layout(v);
 const points=ring=>ring.map(([x,y])=>x.toFixed(3)+','+y.toFixed(3)).join(' ');
 const poly=(ring,fill,stroke='none',w=1,extra='')=>`<polygon points="${points(ring)}" fill="${fill}" stroke="${stroke}" stroke-width="${w}" ${extra}/>`;
 const svg=['<svg xmlns="http://www.w3.org/2000/svg" viewBox="105 164 402 468" width="402" height="468" aria-hidden="true" stroke-linejoin="round">'];
 svg.push('<defs><clipPath id="sq-land">'+poly(land,white)+'</clipPath><pattern id="sq-cover" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="'+key.covered[1]+'"/><path d="M0 6L6 0" stroke="#b48048" stroke-width=".65"/></pattern></defs>',poly(land,light));
 svg.push('<g clip-path="url(#sq-land)">',...sidewalks.map(r=>poly(r,'#f8f8f6','#9ca59e',.65)),'</g>');
 for(const ring of paving)svg.push(poly(ring,key.drive[1],key.drive[2]));
 svg.push(poly(land,'none',green,1.6,'stroke-dasharray="5 2.3"'));
 for(const type of order){
  const parts=sections.filter(s=>s.type===type),[,fill,stroke]=key[type];
  for(const {ring} of parts)svg.push(poly(ring,type==='covered'?'url(#sq-cover)':fill,stroke,type==='body'?2.3:1.2));
  if(type==='body'&&parts.length>1)for(const {ring} of parts)svg.push(poly(ring,fill,fill,.85));
 }
 if(opening){
  const [x,y,r]=opening;
  svg.push(`<path d="M${x} ${y}H${r}" stroke="white" stroke-width="4"/><path d="M${x} ${y}H${r}" stroke="${ink}" stroke-width="1"/>`);
 }
 svg.push('<path d="M218 611H264M348 611H394" stroke="#a7b9b2"/><text x="306" y="617" fill="#526965" font-family="Arial,sans-serif" font-weight="600" font-size="17" text-anchor="middle">Street</text></svg>');
 return svg.join('');
}

export async function lotPlan({P,page,preview:v,distances,text,regular,bold,stroke,color,rounded}){
 const width=612,height=792;
 const {place,sections,opening,land,paving,sidewalks}=layout(v);
 const start=()=>page.pushOperators(P.pushGraphicsState());
 const end=()=>page.pushOperators(P.popGraphicsState());
 const path=points=>{
  const [a,...b]=points;
  page.pushOperators(P.moveTo(a[0],height-a[1]));
  for(const [x,y] of b)page.pushOperators(P.lineTo(x,height-y));
  page.pushOperators(P.closePath());
 };
 function polygon(points,fill,border,w=.9,dash){
  start();
  if(dash)page.pushOperators(P.setDashPattern(dash,0));
  if(fill)page.pushOperators(P.setFillingColor(color(fill)));
  if(border)page.pushOperators(P.setStrokingColor(color(border)),P.setLineWidth(w));
  path(points);
  page.pushOperators(fill?border?P.fillAndStroke():P.fill():P.stroke());
  end();
 }
 const rect=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
 function hatch(points,side){
  const b=bounds(points);start();path(points);page.pushOperators(P.clip(),P.endPath());
  for(let x=b.l-b.h;x<b.r;x+=5.8)stroke(x,b.b,x+b.h,b.t,side,.5);
  end();
 }
 const dot=([x,y],r,fill)=>page.drawCircle({x,y:height-y,size:r,color:color(fill)});
 function draw(kind,ring){
  const [,fill,border]=key[kind];
  polygon(ring,fill,border,kind==='body'?1.25:1);
  if(kind==='covered')hatch(ring,'#b48048');
  if(kind==='patio'){
   start();path(ring);page.pushOperators(P.clip(),P.endPath());
   const b=bounds(ring);
   for(let y=b.t+5;y<b.b;y+=5)stroke(b.l,y,b.r,y,'#c7ab88',.5);
   end();
  }
 }
 start();page.pushOperators(P.setFillingColor(color(white)),P.setStrokingColor(color('#dce4df')),P.setLineWidth(.8),
  ...rounded(36,164,540,465,14),P.fillAndStroke());end();
 polygon(land,light);
 start();path(land);page.pushOperators(P.clip(),P.endPath());
 for(const walk of sidewalks)polygon(walk,'#f8f8f6','#9ca59e',.65);
 end();
 for(const path of paving)draw('drive',path);
 polygon(land,null,green,1.4,[5,2.3]);
 // Use a shared fill to keep seams between adjoining enclosed rooms
 // from suggesting a separate patio or porch.
 for(const type of order){
  const same=sections.filter(s=>s.type===type);
  if(type==='body'&&same.length>1){
   for(const {ring} of same)polygon(ring,key.body[1],key.body[2],2.45);
   for(const {ring} of same)polygon(ring,key.body[1],key.body[1],.85);
  }else for(const {ring} of same)draw(type,ring);
 }
 if(opening){stroke(...opening,white,3.5);stroke(...opening,ink,1);}
 // Reserve a label gutter on each side for all lot shapes, with at most
 // three dimensions on either side. Align small witnesses without overlap.
 const groups=[[],[]];
 for(const d of distances){
  const seg=d.segment?.length===2&&d.segment.every(validPoint)?d.segment.map(place):null;
  const mid=seg?bounds(seg):null;
  const safe=mid&&mid.l>=143&&mid.r<=469&&mid.t>=183&&mid.b<=587;
  const side=d.label==='Left'?0:d.label==='Right'?1:safe&&Math.abs(seg[1][0]-306)>3?Number(seg[1][0]>306):d.label==='Rear'?0:1;
  const target=safe?mid.y:d.label==='Rear'?230:d.label==='Front'?530:365;
  groups[side].push({d,seg:safe?seg:null,target});
 }
 for(const [side,group] of groups.entries()){
  const sorted=group.sort((a,b)=>a.target-b.target);
  let prev=145;
  for(const [i,{d,seg,target}] of sorted.entries()){
   const y=Math.min(567-58*(sorted.length-1-i),Math.max(206,prev+58,target));prev=y;
   const x=side?488:124,align=side?'left':'right';
   if(seg){
    const [[x1,y1],[x2,y2]]=seg,dx=x2-x1,dy=y2-y1,len=Math.hypot(dx,dy);
    const u=len?dy/len:1,z=len?-dx/len:0;
    stroke(x1,y1,x2,y2,white,2.8);stroke(x1,y1,x2,y2,green,1.15);
    for(const [a,b] of seg){
     stroke(a-u*3,b-z*3,a+u*3,b+z*3,white,2.5);
     stroke(a-u*3,b-z*3,a+u*3,b+z*3,green,1.1);
    }
    const adj=side?-1:1,edge=x+adj*11;
    // Tie long, upright dimensions at the midpoint. Use the outer end
    // for horizontal dimensions so the leader stays outside the boundary.
    const upright=Math.abs(dy)>Math.abs(dx),tx=upright?(x1+x2)/2:x2,ty=upright?(y1+y2)/2:y2;
    const lineColor='#618478';
    stroke(x+adj*4,y,edge,y,lineColor,.75);
    stroke(edge,y,tx,ty,white,2.1);stroke(edge,y,tx,ty,lineColor,.8);
    dot([tx,ty],2.15,green);
   }
   await text(x,y-5,d.label,regular,11,76,align,muted);
   await text(x,y+13,d.feet.toLocaleString('en-US',{maximumFractionDigits:2})+' ft',bold,14,76,align,ink);
  }
 }
 stroke(227,607,274,607,'#a7b9b2');stroke(338,607,385,607,'#a7b9b2');
 await text(306,611,'Street',bold,12,62,'center',muted);
 const symbols=Object.keys(key).filter(k=>k==='drive'||sections.some(s=>s.type===k));
 const rows=symbols.length>4?[symbols.slice(0,3),symbols.slice(3)]:[symbols];
 for(const [i,entries] of rows.entries()){
  const y=rows.length===1?682:666+i*29;
  const widths=entries.map(k=>regular.widthOfTextAtSize(key[k][0],12)+25);
  const total=widths.reduce((a,b)=>a+b,0)+22*(entries.length-1);
  let x=(width-total)/2;
  for(const [j,k] of entries.entries()){
   draw(k,rect(x,y-10,17,12));await text(x+24,y,key[k][0],regular,12,widths[j]-22,'left',ink);
   x+=22+widths[j];
  }
 }
 stroke(36,719,576,719,'#c8d6cf');
 await text(306,746,'Distances to property lines are approximate. Final placement may vary.',regular,11,530,'center',muted);
}
