export const defaults = [
 ['Concrete sidewalks','strip'],['Sidewalk flares and landings','area'],['Concrete aprons','area'],['Concrete paving','area'],['Curb and gutter','line'],['ADA ramps','count'],['Road pavement','area'],['Aggregate base','volume'],['Pavement markings','line'],['Striping symbols and signs','count'],['Storm drain pipe','line'],['Storm structures','count'],['Water main','line'],['Water services','line'],['Hydrants and valves','count'],['Sanitary sewer main','line'],['Sewer laterals','line'],['Sanitary manholes','count'],['Dry utility trench','line'],['Utility structures','count'],['Clearing and grubbing','area'],['Disturbed area','area'],['Topsoil','volume'],['Excavation allowance','volume'],['Fill allowance','volume'],['Silt fence','line'],['Inlet protection','count'],['Erosion control blanket','area'],['Seeding and sod','area'],['Plantings','count'],['Retaining wall','line'],['Fence','line'],['Site lighting','count'],['Parking stalls','count'],['Pavement demolition','area']
];
export const methods={strip:'Centerline × width',line:'Linear path',area:'Footprint polygon',volume:'Footprint × average depth',count:'Count locations'};
export const units=['LF','SF','CY','EA'];
export const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
export function quantities(mark,scale){
 const {points,mode}=mark;
 if(mode==='count')return {EA:points.length};
 const lf=points.slice(1).reduce((v,p,i)=>v+distance(p,points[i]),0)*scale;
 if(mode==='line')return {LF:lf};
 if(mode==='strip')return {LF:lf,SF:lf*mark.width};
 const sf=Math.abs(points.reduce((v,p,i)=>{const q=points[(i+1)%points.length];return v+p[0]*q[1]-q[0]*p[1];},0))*scale*scale/2;
 return mode==='volume'?{SF:sf,CY:sf*mark.depth/27}:{SF:sf};
}
export function simplePolygon(points){
 const orient=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 const on=(p,a,b)=>p[0]>=Math.min(a[0],b[0])&&p[0]<=Math.max(a[0],b[0])&&p[1]>=Math.min(a[1],b[1])&&p[1]<=Math.max(a[1],b[1]);
 for(let i=0;i<points.length;i++){
  const a=points[i],b=points[(i+1)%points.length];
  if(distance(a,b)<1e-8)return false;
  for(let j=i+2;j<points.length;j++){
   if(!i && j===points.length-1)continue;
   const c=points[j],d=points[(j+1)%points.length],u=orient(a,b,c),v=orient(a,b,d),w=orient(c,d,a),x=orient(c,d,b);
   if((u*v<0&&w*x<0)||(!u&&on(c,a,b))||(!v&&on(d,a,b))||(!w&&on(a,c,d))||(!x&&on(b,c,d)))return false;
  }
 }
 return quantities({points,mode:'area'},1).SF>0;
}
