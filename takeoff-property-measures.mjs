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
  const layer=mark(parent,'g',{'pointer-events':'none','aria-label':'House to property lines'}),occupied=[];
  const corner=rect(home,scale),xs=corner.map(p=>p[0]),ys=corner.map(p=>p[1]);
  const center=home.center;
  occupied.push({x:center[0],y:center[1],w:Math.min(74*unit,Math.max(...xs)-Math.min(...xs)),h:Math.min(20*unit,Math.max(...ys)-Math.min(...ys))});
  const line=(a,b,width=.95)=>mark(layer,'line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],stroke:'#48665d','stroke-width':width*unit});
  for(const {role,a,b,feet} of propertyMeasures(lot,home,scale)){
    line(a,b);const v=subtract(b,a),len=length(v),tick=len?[-v[1]*3.4*unit/len,v[0]*3.4*unit/len]:[2*unit,2*unit];
    for(const p of [a,b])line(along(p,tick,-1),along(p,tick,1));
    const mid=midpoint(a,b),out=subtract(mid,center),s=length(out)||1,dx=out[0]/s,dy=out[1]/s;
    const name=role==='Front'?'Front lot line':role==='Other frontage'?'2nd frontage':role==='Side street'?'Street side':role;
    const text=name+'  '+feet.toFixed(2)+' ft',w=(text.length*6.35+9)*unit,h=16*unit;
    const outward=[dx,dy],perp=[-dy,dx];
    let p;
    for(const shift of [0,1,-1,2,-2,3,-3]){
      p=along(along(mid,outward,8*unit+Math.abs(dx)*w*.46),perp,shift*h);
      if(!occupied.some(r=>Math.abs(r.x-p[0])<(r.w+w)/2&&Math.abs(r.y-p[1])<(r.h+h)/2))break;
    }
    occupied.push({x:p[0],y:p[1],w,h});
    const end=[Math.max(p[0]-w/2,Math.min(mid[0],p[0]+w/2)),Math.max(p[1]-h/2,Math.min(mid[1],p[1]+h/2))];
    if(length(subtract(end,mid))>4*unit)line(mid,end,.65);
    const g=mark(layer,'g',{'data-yard-measure':role,'data-feet':feet.toFixed(6)});
    mark(g,'rect',{x:p[0]-w/2,y:p[1]-h/2,width:w,height:h,rx:2*unit,fill:'#fcfdf8','fill-opacity':.91});
    mark(g,'text',{x:p[0],y:p[1],dy:'.34em','text-anchor':'middle',fill:'#304d46','font-size':11.5*unit},text);
  }
}
