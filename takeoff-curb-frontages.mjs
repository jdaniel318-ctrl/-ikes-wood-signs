import {frontDirection} from './takeoff-setbacks.mjs?v=lotgauge13';

function segment(p,a,b) {
  const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);
  if(!length)return null;
  const t=((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(length*length);
  const clamped=Math.min(1,Math.max(0,t));
  return {t,dist:Math.hypot(p[0]-a[0]-clamped*dx,p[1]-a[1]-clamped*dy),
    side:((p[0]-a[0])*dy-(p[1]-a[1])*dx)/length,length};
}
function perimeterDistance(p,points) {
  let best=Infinity;
  for(let i=0;i<points.length;i++){
    const hit=segment(p,points[i],points[(i+1)%points.length]);
    if(hit)best=Math.min(best,hit.dist);
  }
  return best;
}
export function associateCurbs(sheet,lot,yards,inlets) {
  const points=lot.points,scale=sheet.scale;
  const roles=yards?.roles||[], primary=new Set(roles.includes('front')?frontDirection(yards).indices:[]);
  const orientation=Math.sign(points.reduce((area,p,i)=>{
    const q=points[(i+1)%points.length];return area+p[0]*q[1]-q[0]*p[1];
  },0));
  const runs=[];
  for(let i=0;i<points.length;i++){
    const role=roles[i];
    if(role==='front'||role==='street')runs.push({a:points[i],b:points[(i+1)%points.length],
      curb:role==='street'?'Street-side curb':primary.has(i)?'Front curb':'2nd frontage'});
  }
  const tolerance=.75/scale; // Registration and shared-endpoint tolerance, in sheet units.
  for(const inlet of inlets){
    inlet.curb='';
    if(!scale||!orientation||!runs.length)continue;
    // An inlet straddling the projected division between two lots can serve both.
    const samples=[inlet.center,...inlet.poly];
    let best=Infinity;
    for(const p of samples){
      const own=perimeterDistance(p,points);
      const candidates=runs.map(run=>({run,hit:segment(p,run.a,run.b)})).filter(({hit})=>
        hit && hit.t*hit.length>=-tolerance && (hit.t-1)*hit.length<=tolerance &&
        hit.side*orientation>=-tolerance && hit.dist<=own+tolerance);
      if(!candidates.length)continue;
      let other=Infinity;
      for(const neighbor of sheet.lots){
        if(neighbor!==lot && neighbor.points?.length)other=Math.min(other,perimeterDistance(p,neighbor.points));
      }
      if(other+tolerance<own)continue;
      for(const {run,hit} of candidates){
        // Use the existing frontage reader's 24-ft curb search band when there
        // is no opposing parcel. On wider corridors the opposite parcel gives
        // a second, independent limit measured along the outward normal.
        if(hit.dist*scale>24 && !hasOppositeParcel(p,run,sheet.lots,lot,orientation,hit.dist))continue;
        const score=hit.dist+(p===inlet.center?0:tolerance);
        if(score<best){best=score;inlet.curb=run.curb;}
      }
    }
  }
}
function hasOppositeParcel(p,run,lots,selected,orientation,offset) {
  const dx=run.b[0]-run.a[0],dy=run.b[1]-run.a[1],n=Math.hypot(dx,dy);
  const nx=orientation*dy/n,ny=-orientation*dx/n;
  let opposite=Infinity;
  for(const lot of lots){
    if(lot===selected)continue;
    for(let i=0;i<lot.points.length;i++){
      const a=lot.points[i],b=lot.points[(i+1)%lot.points.length];
      const ex=b[0]-a[0],ey=b[1]-a[1],det=nx*ey-ny*ex;
      if(Math.abs(det)<1e-8||Math.abs(dx*ex+dy*ey)<.8*n*Math.hypot(ex,ey))continue;
      const ax=a[0]-p[0],ay=a[1]-p[1],t=(ax*ey-ay*ex)/det,u=(ax*ny-ay*nx)/det;
      if(t>=0&&u>=0&&u<=1)opposite=Math.min(opposite,t);
    }
  }
  return Number.isFinite(opposite)&&offset<opposite;
}
