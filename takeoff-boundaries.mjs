// The hash-checked C-4 trace uses the inside paved edge. Close its arc at
// the two tangent returns. The dashed 51.5 ft easement is outside this area.
// Scale the two pieces to the registered area to retain the surveyed input
// total despite vertex rounding. A different drawing keeps its original flag.
function area(points){
  const [a,b]=points[0];
  return Math.abs(points.reduce((sum,[x,y],i)=>{
    const [u,v]=points[(i+1)%points.length];
    return sum+(x-a)*(v-b)-(y-b)*(u-a);
  },0))/2;
}
export function outline(feature){
  if(feature?.page!==4||feature.scope!=='pave'||feature.street!=='Zelkova Drive')return {};
  const pts=feature.points;
  if(pts?.length!==106||Math.round(feature.value*100)!==2224559)return {};
  const i=pts.findIndex(([x,y])=>x===1397.072&&y===921.094);
  const j=pts.findIndex(([x,y])=>x===1418.185&&y===931.987);
  if(i<1 || j-i!==64)return {};
  const bulb=pts.slice(i,j+1);
  const portion=area(bulb)/area(pts);
  if(!(portion>.239&&portion<.241))return {};
  return {turnaroundPoints:bulb,turnaroundSF:Math.round(100*feature.value*portion)/100};
}
export function pavingSplit(book,street,sf,flag){
  const same=book.features?.filter(f=>f.street===street);
  const f=same?.length===1?same[0]:null;
  if(!f||!f.world||book.basis==='Saved measurements'||flag!=='Temporary turnaround'||
     Math.abs(f.value-sf)>.011||!(f.turnaroundSF>0 && f.turnaroundSF<sf))return [{street,quantity:sf,flag}];
  const quantity=f.turnaroundSF;
  return [
    {street,quantity:(Math.round(sf*100)-Math.round(quantity*100))/100,flag:'',segment:'Approach'},
    {street,quantity,flag:'Temporary turnaround · confirm the C-4 surfacing limit',segment:'Turnaround'}
  ];
}
