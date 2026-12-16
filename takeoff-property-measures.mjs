import {mapWindow,placeLabel} from './takeoff-map-labels.mjs?v=curbrelief23';
import {edgeNames,frontDirection,rect} from './takeoff-setbacks.mjs?v=lotgauge13';

const subtract=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const length=v=>Math.hypot(...v);
const along=(p,v,t)=>[p[0]+t*v[0],p[1]+t*v[1]];
const midpoint=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];

function project(p,a,b){
  const v=subtract(b,a),d=subtract(p,a),square=v[0]*v[0]+v[1]*v[1];
  const t=square?Math.max(0,Math.min(1,(d[0]*v[0]+d[1]*v[1])/square)):0;
  return along(a,v,t);
}
// Return endpoints on the finite property and footprint segments. Center the
// witness along the shared run when two parallel edges are equally close.
function witness(a,b,c,d){
  const u=subtract(b,a),v=subtract(d,c),ac=subtract(c,a),det=cross(u,v);
  if(Math.abs(det)>1e-12){
    const t=cross(ac,v)/det,s=cross(ac,u)/det;
    if(t>=0&&t<=1&&s>=0&&s<=1){const p=along(a,u,t);return {a:p,b:p,dist:0};}
  }
  const pairs=[[a,project(a,c,d)],[b,project(b,c,d)],[project(c,a,b),c],[project(d,a,b),d]]
    .map(([p,q])=>({a:p,b:q,dist:length(subtract(p,q))})).sort((p,q)=>p.dist-q.dist);
  const best=pairs[0];
  if(Math.abs(det)<=1e-10*Math.max(1,length(u)*length(v))){
    const tied=pairs.filter(p=>p.dist-best.dist<1e-9).sort((p,q)=>length(subtract(q.a,best.a))-length(subtract(p.a,best.a)));
    return {a:midpoint(best.a,tied[0].a),b:midpoint(best.b,tied[0].b),dist:best.dist};
  }
  return best;
}
export function propertyMeasures(lot,home,scale){
  const box=rect(home,scale),primary=new Set(frontDirection(lot).indices),nearest=new Map();
  function measure(role,a,b){
    for(let j=0;j<4;j++){
      const w=witness(a,b,box[j],box[(j+1)%4]);
      if(!nearest.has(role)||w.dist<nearest.get(role).dist)nearest.set(role,w);
    }
  }
  lot.points.forEach((a,i)=>{
    const role=lot.roles[i];
    if(role==='unset')return;
    const name=role==='front'&&!primary.has(i)?'Other frontage':edgeNames[role];
    measure(name,a,lot.points[(i+1)%lot.points.length]);
  });
  if(lot.apex!=null){const p=lot.points[lot.apex];measure('Rear tip',p,p);}
  return Array.from(nearest,([role,w])=>({role,a:w.a,b:w.b,feet:w.dist*scale}));
}
const ns='http://www.w3.org/2000/svg';
export function mark(parent,tag,attrs,text){
  const el=document.createElementNS(ns,tag);
  for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);
  if(text!=null)el.textContent=text;
  parent.append(el);return el;
}
export function sizeLabel(parent,home,scale,unit,detail=false){
  const {width,depth,center,angle}=home,short=width+'×'+depth;
  const full=width+' × '+depth+' ft';
  const available=Math.min(width,depth)/scale;
  const spacious=available/unit>Math.max(48,full.length*6.1);
  const text=detail||spacious?full:short;
  const fontSize=Math.min((detail?13:11)*unit,available*1.45/(text.length*.64+1));
  const compact=!detail&&!spacious;
  const tilt=compact?((angle%180+270)%180)-90:0;
  return mark(parent,'text',{x:center[0],y:center[1],'text-anchor':'middle',dy:'.34em',
    'font-size':fontSize,'font-weight':650,fill:'#173c38',stroke:'#fffffa','stroke-width':fontSize*.16,
    'stroke-linejoin':'round','paint-order':'stroke','pointer-events':'none','data-box-size':full,
    ...(tilt?{transform:'rotate('+tilt+' '+center.join(' ')+')'}:{})},text);
}
export function drawMeasures(parent,lot,home,scale,unit){
  const layer=mark(parent,'g',{'pointer-events':'none','aria-label':'House to property lines'});
  const window=mapWindow(parent.ownerSVGElement), center=home.center;
  const box=rect(home,scale);
  const occupied=[[Math.min(...box.map(p=>p[0])),Math.min(...box.map(p=>p[1])),
    Math.max(...box.map(p=>p[0])),Math.max(...box.map(p=>p[1]))]];
  // Keep the words clear of the selected boundary as well as the house.
  // Short boxes follow diagonal and curved property lines without blocking their interiors.
  for(let i=0;i<lot.points.length;i++){
    const a=lot.points[i],b=lot.points[(i+1)%lot.points.length],v=subtract(b,a);
    const pieces=Math.min(80,Math.max(1,Math.ceil(length(v)/(13*unit))));
    let from=a;
    for(let j=1;j<=pieces;j++){
      const to=along(a,v,j/pieces);
      occupied.push([Math.min(from[0],to[0]),Math.min(from[1],to[1]),
        Math.max(from[0],to[0]),Math.max(from[1],to[1])]);
      from=to;
    }
  }
  function line(p,q,width,color) {
    mark(layer,'line',{x1:p[0],y1:p[1],x2:q[0],y2:q[1],stroke:color,'stroke-width':width*unit});
  }
  for(const {role,a,b,feet} of propertyMeasures(lot,home,scale)){
    const mid=midpoint(a,b),v=subtract(b,a),len=length(v);
    const tick=len?[-v[1]*3.6*unit/len,v[0]*3.6*unit/len]:[2*unit,2*unit];
    line(a,b,2.8,'white');line(a,b,1.25,'#405371');
    for(const p of [a,b])line(along(p,tick,-1),along(p,tick,1),1.65,'#394d69');
    const name=({'Other frontage':'2nd frontage','Side street':'Street side'})[role]||role;
    const value=feet.toFixed(2)+' ft', width=Math.max(name.length*7.8,value.length*10.3)*unit,height=35*unit;
    const out=subtract(mid,center),dist=length(out)||1,dx=out[0]/dist,dy=out[1]/dist;
    const normal=[dx,dy],tangent=[-dy,dx];
    const start=along(mid,normal,11*unit+Math.abs(dx)*width/2+Math.abs(dy)*height/2);
    const candidates=[];
    for(const depth of [0,19,38]){
      for(const shift of [0,1,-1,2,-2])
        candidates.push(along(along(start,normal,depth*unit),tangent,shift*(height+3*unit)));
    }
    const bounds=placeLabel(mid,candidates,width,height,occupied,window,unit);
    const [l,t,r,bottom]=bounds, x=(l+r)/2;
    const end=[Math.max(l,Math.min(mid[0],r)),Math.max(t,Math.min(mid[1],bottom))];
    if(length(subtract(mid,end))>3*unit)line(mid,end,.9,'#62758a');
    const group=mark(layer,'g',{'data-yard-measure':role,'data-feet':feet.toFixed(6),'data-label-bounds':bounds.join(' '),
      'aria-label':name+' '+value,'font-family':'system-ui,sans-serif','text-anchor':'middle',
      'paint-order':'stroke','stroke-linejoin':'round',stroke:'white','stroke-width':3.3*unit});
    mark(group,'text',{x,y:t+13*unit,'font-size':12.5*unit,'font-weight':630,fill:'#40536c'},name);
    mark(group,'text',{x,y:t+31*unit,'font-size':17.5*unit,'font-weight':730,fill:'#21334c'},value);
  }
}
