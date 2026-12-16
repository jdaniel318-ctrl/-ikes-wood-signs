const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const multiply=(m,n)=>[m[0]*n[0]+m[2]*n[1],m[1]*n[0]+m[3]*n[1],m[0]*n[2]+m[2]*n[3],m[1]*n[2]+m[3]*n[3],m[0]*n[4]+m[2]*n[5]+m[4],m[1]*n[4]+m[3]*n[5]+m[5]];
const point=(m,x,y)=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];
function midpoint(p){return p.reduce(([x,y],[a,b])=>[x+a/p.length,y+b/p.length],[0,0]);}
function edgeDistance(p,a,b){
 const x=b[0]-a[0],y=b[1]-a[1],t=Math.min(1,Math.max(0,((p[0]-a[0])*x+(p[1]-a[1])*y)/(x*x+y*y||1)));
 return distance(p,[a[0]+t*x,a[1]+t*y]);
}
function similarity(c,s,x,y){return [c,s,-s,c,x,y];}
const apply=(m,p)=>point(m,...p);
export function inverse(m){const k=m[0]*m[0]+m[1]*m[1];return similarity(m[0]/k,-m[1]/k,(-m[0]*m[4]-m[1]*m[5])/k,(m[1]*m[4]-m[0]*m[5])/k);}

// Read vector geometry in the PDF viewport's coordinates, including rotated form objects.
export async function civilGeometry(page,lib){
 const op=lib.OPS,list=await page.getOperatorList({annotationMode:lib.AnnotationMode.DISABLE});
 let matrix=page.getViewport({scale:1}).transform;
 const stack=[],edges=[],rings=[],leaders=[],circles=[];
 function path(data){
  let vertices=[],curves=0;
  function finish(close){
   if(curves===4&&vertices.length===5&&distance(vertices[0],vertices[4])<.12){
    const q=vertices.slice(0,4),center=midpoint(q),r=q.map(p=>distance(p,center));
    if(Math.min(...r)>1&&Math.max(...r)<12&&Math.max(...r)/Math.min(...r)<1.03)circles.push({center,radius:r[0]});
   }
   if(!curves&&vertices.length>1){
    if(close&&distance(vertices[0],vertices.at(-1))>.02)vertices.push(vertices[0]);
    for(let j=1;j<vertices.length;j++)if(distance(vertices[j-1],vertices[j])>3)edges.push([vertices[j-1],vertices[j]]);
    const closed=distance(vertices[0],vertices.at(-1))<.12;
    if(closed&&vertices.length>=5&&vertices.length<=13){
     const poly=vertices.slice(0,-1),center=midpoint(poly),radius=Math.max(...poly.map(p=>distance(p,center)));
     if(radius>1&&radius<45)rings.push({poly,center,radius});
    }else if(!closed&&vertices.length<=5&&distance(vertices[0],vertices.at(-1))>4){
     leaders.push([vertices[0],vertices.at(-1)]);
    }
   }
   vertices=[];curves=0;
  }
  for(let j=0;j<data.length;){
   const f=data[j++];
   if(f===4){finish(true);continue;}
   if(f===0)finish(false);
   if(f===2||f===3){curves++;j+=f===2?4:2;}
   if(f<0||f>3)return;
   vertices.push(point(matrix,data[j++],data[j++]));
  }
  finish(false);
 }
 for(let i=0;i<list.fnArray.length;i++){
  if(i&&i%24000===0)await new Promise(r=>setTimeout(r,0));
  const f=list.fnArray[i],a=list.argsArray[i];
  if(f===op.save)stack.push(matrix);
  else if(f===op.restore||f===op.paintFormXObjectEnd)matrix=stack.pop()||matrix;
  else if(f===op.transform)matrix=multiply(matrix,a);
  else if(f===op.paintFormXObjectBegin){stack.push(matrix);if(a[0])matrix=multiply(matrix,a[0]);}
  else if(f===op.constructPath&&[op.stroke,op.closeStroke,op.fillStroke,op.eoFillStroke].includes(a[0])&&a[1]?.[0])path(a[1][0]);
 }
 return {edges,rings,leaders,circles};
}
function fit(pairs){
 const a=midpoint(pairs.map(p=>p[0])),b=midpoint(pairs.map(p=>p[1]));
 let dot=0,cross=0,norm=0;
 for(const [p,q] of pairs){
  const x=p[0]-a[0],y=p[1]-a[1],u=q[0]-b[0],v=q[1]-b[1];
  dot+=u*x+v*y;cross+=v*x-u*y;norm+=x*x+y*y;
 }
 if(norm===0)return null;
 const c=dot/norm,s=cross/norm;
 return similarity(c,s,b[0]-c*a[0]+s*a[1],b[1]-s*a[0]-c*a[1]);
}

// Printed lot numbers only identify a neighborhood. Align using matching complete parcel
// segments, then require independent, non-collinear corners including the selected lot.
export function registerLot(lot,sheet,coarse,geometry){
 const {cos:c,sin:s,point:p,from:a,extent}=coarse,k=Math.hypot(c,s);
 const seed=similarity(c,s,p[0]-c*a[0]+s*a[1],p[1]-s*a[0]-c*a[1]);
 const near=geometry.edges.filter(([u,v])=>distance(u,p)<extent*2.8&&distance(v,p)<extent*2.8);
 const matches=[],vertices=new Map();
 const tolerance=Math.min(extent*.005,k*(sheet.scale>0?.35/sheet.scale:.18));
 for(const l of sheet.lots){
  const poly=l.points;
  if(distance(apply(seed,midpoint(poly)),p)>extent*1.65)continue;
  for(let i=0;i<poly.length;i++){
   const start=poly[i],end=poly[(i+1)%poly.length],u=apply(seed,start),v=apply(seed,end),len=distance(u,v);
   if(len<extent*.06)continue;
   // Dashed lines frequently end exactly at a parcel corner even when no complete
   // side is a single stroke. Require both endpoint agreement and the same bearing.
   for(const [q,r] of near){
    const elen=distance(q,r);
    if(elen<Math.max(2,tolerance*5)||Math.abs((r[0]-q[0])*(v[1]-u[1])-(r[1]-q[1])*(v[0]-u[0]))>elen*len*.045)continue;
    for(const [base,expected] of [[start,u],[end,v]]){
     const dq=distance(expected,q),dr=distance(expected,r),err=Math.min(dq,dr);
     if(err>tolerance)continue;
     const id=base.map(x=>x.toFixed(2)).join(','),previous=vertices.get(id);
     if(!previous||err<previous.err)vertices.set(id,{pair:[base,dq<dr?q:r],err,selected:l===lot||!!previous?.selected});
     else if(l===lot)previous.selected=true;
    }
   }
   if(len<extent*.14)continue;
   for(const edge of near){
    const forward=distance(edge[0],u)<=distance(edge[1],u),q=forward?edge[0]:edge[1],r=forward?edge[1]:edge[0];
    if(distance(q,u)>extent*.14||Math.hypot((r[0]-q[0])-(v[0]-u[0]),(r[1]-q[1])-(v[1]-u[1]))>Math.max(.55,len*.028))continue;
    matches.push({pairs:[[start,q],[end,r]],selected:l===lot});
   }
  }
 }
 let best=null,ambiguous=false;
 for(const sample of matches){
  const transform=fit(sample.pairs);if(!transform)continue;
  const pairs=new Map(),onLot=new Set();
  for(const m of matches){
   if(m.pairs.some(([u,v])=>distance(apply(transform,u),v)>tolerance))continue;
   for(const pair of m.pairs){
    const id=pair[0].map(x=>x.toFixed(2)).join(',');
    pairs.set(id,pair);if(m.selected)onLot.add(id);
   }
  }
  if(pairs.size<5||onLot.size<2||best&&pairs.size<best.count)continue;
  const distinct=[...pairs.values()],m=fit(distinct),bias=apply(m,midpoint(lot.points));
  if(best&&pairs.size===best.count){
   if(distance(best.bias,bias)>2*tolerance)ambiguous=true;
   continue;
  }
  const controls=distinct.map(pair=>pair[1]),far=controls.reduce((a,b)=>distance(b,controls[0])>distance(a,controls[0])?b:a);
  const origin=controls[0],spread=distance(origin,far);
  const perpendicular=q=>Math.abs((far[0]-origin[0])*(q[1]-origin[1])-(far[1]-origin[1])*(q[0]-origin[0]))/spread;
  if(!spread||Math.max(...controls.map(perpendicular))<extent*.20)continue;
  const maxError=Math.max(...distinct.map(([u,v])=>distance(apply(m,u),v)));
  if(maxError>tolerance)continue;
  best={matrix:m,count:pairs.size,bias,maxError,controls};ambiguous=false;
 }
 if(best||ambiguous)return ambiguous?null:best;
 const fixed=[...vertices.values()],onLot=fixed.filter(v=>v.selected);
 if(fixed.length<6||onLot.length<3||fixed.length===onLot.length)return null;
 const fitted=fit(fixed.map(v=>v.pair));
 if(!fitted)return null;
 const controls=onLot.map(v=>v.pair[1]),first=controls[0],far=controls.reduce((a,b)=>distance(first,a)>distance(first,b)?a:b);
 const area=Math.max(...controls.map(q=>Math.abs((far[0]-first[0])*(q[1]-first[1])-(far[1]-first[1])*(q[0]-first[0]))));
 if(area<extent*extent*.045)return null;
 const maxError=Math.max(...fixed.map(({pair:[u,v]})=>distance(apply(fitted,u),v)));
 return maxError<=tolerance?{matrix:fitted,count:fixed.length,maxError,controls:fixed.map(v=>v.pair[1])}:null;
}

export function textPositions(items,view){
 return items.map(i=>({str:i.str.trim(),p:point(view.transform,i.transform[4],i.transform[5]),h:i.height*view.userUnit,w:i.width*view.userUnit}));
}
// Associate structure numbers and descriptions on the same printed schedule row.
export function structureSchedule(text){
 const result=new Map(),names=text.filter(t=>/^Structure (?:Name|No\.?|Number)$/i.test(t.str));
 for(const head of names){
  const desc=text.filter(t=>/^Description$/i.test(t.str)&&t.p[0]>head.p[0]&&Math.abs(t.p[1]-head.p[1])<head.h).sort((a,b)=>a.p[0]-b.p[0])[0];
  if(!desc)continue;
  for(const row of text){
   if(!/^\d+$/.test(row.str)||row.p[1]<=head.p[1]||Math.abs(row.p[0]+row.w/2-head.p[0]-head.w/2)>head.w*.52)continue;
   const value=text.find(t=>/^(?:D\.?I\.?[- ]\w|(?:drop|curb) inlet\b)/i.test(t.str)&&Math.abs(t.p[1]-row.p[1])<head.h*.45&&Math.abs(t.p[0]+t.w/2-desc.p[0]-desc.w/2)<desc.w*.8);
   if(value)result.set(row.str,value.str);
  }
 }
 return result;
}
// Follow the numbered callout to a closed outline. Independently require a D.I. corner
// elevation leader ending at a vertex of that same outline before highlighting it.
export function identifyInlets(geometry,text,schedule){
 const out=[];
 const notes=text.filter(t=>/^D\.?\s*I\.?\s+COR(?:NER)?\s*=/i.test(t.str));
 if(!schedule.size)return out;
 const corners=[];
 for(const note of notes){
  for(const [u,v] of geometry.leaders){
   for(const [end,other] of [[u,v],[v,u]])if(distance(note.p,end)<note.h*1.35&&distance(end,other)>note.h*2)corners.push(other);
  }
 }
 const candidates=geometry.rings.filter(r=>{
  if(r.poly.some(p=>corners.some(q=>distance(p,q)<.36)))return true;
  // Small square inlets use a centered circular grate and a TOP elevation.
  if(r.poly.length!==4)return false;
  const sides=r.poly.map((p,i)=>distance(p,r.poly[(i+1)%4]));
  if(Math.max(...sides)/Math.min(...sides)>1.12)return false;
  return geometry.circles.some(c=>distance(c.center,r.center)<r.radius*.12&&c.radius>r.radius*.45&&c.radius<r.radius*.72);
 });
 for(const tag of text){
  if(!schedule.has(tag.str))continue;
  const center=[tag.p[0]+tag.w/2,tag.p[1]-tag.h*.35],found=new Set();
  for(const [u,v] of geometry.leaders){
   for(const [end,tip] of [[u,v],[v,u]]){
    if(Math.abs(end[0]-center[0])>tag.w/2+tag.h*.92||Math.abs(end[1]-center[1])>tag.h*.62||distance(end,tip)<tag.h*1.4)continue;
    for(const ring of candidates){
     if(distance(tip,ring.center)>ring.radius+.5)continue;
     if(ring.poly.some((q,i)=>edgeDistance(tip,q,ring.poly[(i+1)%ring.poly.length])<.44))found.add(ring);
    }
   }
  }
  if(found.size===1){const [ring]=found;if(!out.some(item=>item.ring===ring))out.push({id:tag.str,description:schedule.get(tag.str),ring});}
 }
 return out;
}
