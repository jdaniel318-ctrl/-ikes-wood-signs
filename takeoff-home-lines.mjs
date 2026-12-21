// evaluateFit already measured each property segment against every part of
// the selected placement, including the garage and any covered porch.
export function propertyLines(a){
 const {fit,pose}=a?.candidate?.t||{};
 if(a?.status!=='fit'||a.q?.status!=='fit'||!fit?.fits||!fit.inLot||!Array.isArray(fit.rows))return [];
 const rows=fit.rows.filter(r=>Number.isFinite(r?.distance)&&r.distance>=0);
 const result=[];
 function add(label,row){
  if(!row)return;
  // Use measured endpoints in the same street-facing frame as the rings.
  // Never estimate a width from the bounding box of a curved or angled lot.
  const d={label,feet:row.distance},scale=a.candidate?.scale;
  if(scale>0&&pose?.origin&&Number.isFinite(pose.angle)&&row.from&&row.to){
   const theta=pose.angle*Math.PI/180,c=Math.cos(theta)*scale,s=Math.sin(theta)*scale;
   const local=([x,y])=>[(x-pose.origin[0])*c+(y-pose.origin[1])*s,(y-pose.origin[1])*c-(x-pose.origin[0])*s];
   const p=local(row.from),q=local(row.to);
   if(Math.abs(Math.hypot(p[0]-q[0],p[1]-q[1])-d.feet)<.001)d.segment=[p,q];
  }
  result.push(d);
 }
 // A rear tip is a projected setback line, not a measured property segment.
 add('Front',rows.find(r=>r.role==='front'));
 add('Rear',rows.find(r=>r.role==='rear'));
 add('Street side',rows.find(r=>r.role==='street'));
 const sides=rows.filter(r=>r.role==='a'||r.role==='b');
 if(sides.length===1)add('Side',sides[0]);
 if(sides.length===2&&result.length<=2&&Number.isFinite(pose?.angle)){
  // Side A and B can be assigned in either order. Project each witness
  // from the house to the boundary onto the right axis facing the house.
  const angle=pose.angle*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  const direction=({from,to})=>{
   const dx=to?.[0]-from?.[0],dy=to?.[1]-from?.[1];
   const x=dx*c+dy*s,y=dy*c-dx*s;
   return Math.abs(x)>Math.abs(y)+1e-8?Math.sign(x):0;
  };
  const left=sides.find(row=>direction(row)===-1),right=sides.find(row=>direction(row)===1);
  if(left&&right){add('Left',left);add('Right',right);}
 }
 return result;
}
