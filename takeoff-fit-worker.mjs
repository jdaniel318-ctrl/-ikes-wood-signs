import {softenReviews} from './takeoff-sheet-fits.mjs?v=r42';
import {reviewLot} from './takeoff-fit-models.mjs?v=r42';
if(typeof self!=='undefined'&&typeof document==='undefined')self.onmessage=({data})=>{
 const {rows,models,allowTurns}=data;
 if(data.job==='capacity'){
  for(const [i,row] of rows.entries()){
   let result;
   try{result=capacityFor(row.lot,row.scale,data.options);}
   catch{result={issue:'Check this lot’s boundary, scale and yards.'};}
   self.postMessage({i,result});
  }
  return;
 }
 try{
  const results=[];
  for(const [i,row] of rows.entries()){
   results.push(reviewLot(row.lot,row.scale,models,allowTurns));
   if((i+1)%8===0)self.postMessage({count:i+1});
  }
  if(allowTurns)softenReviews(rows,results);
  self.postMessage({results});
 }catch(e){self.postMessage({error:e.message});}
};

import {validLot,ready,checkHome,frontDirection,frontAngle,placementKind} from './takeoff-setbacks.mjs?v=lotgauge13';
import {simplePolygon} from './takeoff-model.mjs';

// Work in feet in a local coordinate system attached to the frontage.
// A line segment with a required clearance sweeps a strip and two round ends.
// Project its intersection with [l,r] onto the y axis. The two straight
// portions are clipped analytically, so short curved-front segments retain
// their true endpoints rather than imposing an infinite setback line.
function sliceEdge(e,l,r,pad,outer){
 const {x,y,u,v,nx,ny,slope}=e;
 if(outer?r<x-pad||l>u+pad:r<=x-pad+6e-11||l>=u+pad-6e-11)return false;
 let a=Infinity,b=-Infinity;
 let distance=Math.max(0,l-x,x-r);
 if(distance<=pad){
  const d=Math.sqrt(Math.max(0,pad*pad-distance*distance));a=y-d;b=y+d;
 }
 distance=Math.max(0,l-u,u-r);
 if(distance<=pad){
  const d=Math.sqrt(Math.max(0,pad*pad-distance*distance));a=Math.min(a,v-d);b=Math.max(b,v+d);
 }
 if(u-x>1e-12){
  for(let sign=-1;sign<=1;sign+=2){
   const ox=sign*pad*nx,oy=sign*pad*ny;
   const lo=Math.max(l-ox,x),hi=Math.min(r-ox,u);
   if(lo>hi)continue;
   a=Math.min(a,y+oy+((slope>0?lo:hi)-x)*slope);
   b=Math.max(b,y+oy+((slope>0?hi:lo)-x)*slope);
  }
 }
 e.lo=a;e.hi=b;return b>=a;
}
export function capacityFor(lot,scale,options={}){
 const width=options.width||0,depth=options.depth||0;
 if(!Number.isFinite(scale)||scale<=0)return {issue:'Set the sheet scale.'};
 if(!validLot(lot)||!simplePolygon(lot.points))return {issue:'Review the property outline in Lot fit.'};
 const issue=ready(lot);if(issue)return {issue};
 if([width,depth].some(n=>!Number.isFinite(n)||n<0))return {issue:'Check your dimensions.'};
 const front=frontDirection(lot),primary=new Set(front.indices),base=frontAngle(lot);
 if(!primary.size)return {issue:'Check the front property line.'};
 const [ox,oy]=front.origin;
 const feet=lot.points.map(([x,y])=>[(x-ox)*scale,(y-oy)*scale]);
 const turns=[0];
 if(options.allowTurns!==false)for(let i=1;i<=10;i++)turns.push(-i,i);
 const n=feet.length,low=new Float64Array(n),high=new Float64Array(n),touchLow=new Float64Array(n),touchHigh=new Float64Array(n);
 const down=d=>Math.floor(d*4+1e-10)*.25,up=d=>Math.ceil(d*4-1e-10)*.25;
 let best=null,area=0,budget=12000000,limited=false,balance=null;
 for(const turn of turns){
  if(limited||width&&depth&&best)break;
  const angle=Math.round((base+turn)*10)/10,rad=angle*Math.PI/180,c=Math.cos(rad),s=Math.sin(rad);
  const pts=feet.map(([x,y])=>[c*x+s*y,-s*x+c*y]);
  const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);
  const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
  if(width>maxX-minX+1e-10||depth>maxY-minY+1e-10)continue;
  const edges=pts.map(([x,y],i)=>{
   let [u,v]=pts[(i+1)%n];
   if(u<x){[x,u]=[u,x];[y,v]=[v,y];}
   const len=Math.hypot(u-x,v-y),main=primary.has(i);
   return {x,y,u,v,nx:(y-v)/len,ny:(u-x)/len,slope:u===x?0:(v-y)/(u-x),
    main,pad:lot.rules[lot.roles[i]]+(main?.5:1),lo:0,hi:0};
  });
  let tip=null;
  if(lot.apex!=null){
   let [nx,ny]=[-front.chord[1],front.chord[0]];
   const [x,y]=feet[lot.apex];
   if(x*nx+y*ny>0){nx=-nx;ny=-ny;}
   tip={x:c*nx+s*ny,y:-s*nx+c*ny,k:x*nx+y*ny+lot.rules.rear+1};
  }
  function inside(x,y){
   let yes=false;
   for(const e of edges)if((e.y>y)!==(e.v>y)&&x<e.x+(y-e.y)*(e.u-e.x)/(e.v-e.y))yes=!yes;
   return yes;
  }
  let preferred=-Infinity,refining=false,leader=null;
  function validate(x,y,w,d){
   const home={center:[ox+(c*x-s*y)/scale,oy+(s*x+c*y)/scale],width:w,depth:d,angle};
   const check=checkHome(lot,home,scale);
   if(placementKind(check)!=='standard')return;
   const margins=check.margins,sides=[margins['Side A'],margins['Side B'],margins['Side street']].filter(Number.isFinite);
   // Among equal sizes prefer a full foot in front, then even side yards.
   const even=sides.length>1?Math.max(...sides)-Math.min(...sides):Math.abs(x);
   const score=check.frontMargin*100000-even;
   if(w*d>area||refining&&score>preferred){
    best={home,turn,check};area=w*d;preferred=score;leader={x,y,w,d};
   }
  }
  // For a range of possible left and right coordinates, every candidate
  // contains [l,r]. Its free intervals bound depth from above. The wider
  // interval [outerL,outerR] bounds possible contact with the front band.
  // For an exact trial the inner and outer intervals coincide.
  function assess(l,r,outerL,outerR,w,trial){
   if(l>r)return true;
   const minDepth=refining?leader.d:depth||Math.max(.25,down(area/w)+.25);
   if(!refining&&minDepth*w<=area+1e-9)return false;
   let bottom=minY,top=maxY;
   if(tip){
    const limit=(tip.k-tip.x*(tip.x>0?l:r))/tip.y;
    if(tip.y>0)bottom=Math.max(bottom,limit);else top=Math.min(top,limit);
   }
   if(top-bottom<minDepth-1e-10)return false;
   let count=0,contacts=0;
   for(const e of edges){
    if(sliceEdge(e,l,r,e.pad,false)){
     let j=count++;
     while(j&&low[j-1]>e.lo){low[j]=low[j-1];high[j]=high[j-1];--j;}
     low[j]=e.lo;high[j]=e.hi;
    }
    if(e.main&&sliceEdge(e,outerL,outerR,e.pad+.5,true)){
     touchLow[contacts]=e.lo;touchHigh[contacts]=e.hi;contacts++;
    }
   }
   if(!contacts)return false;
   const mid=(l+r)/2;
   for(let j=0;j<=count;j++){
    const end=j===count?top:Math.min(low[j],top),length=end-bottom;
    if(length>=minDepth-2e-11&&inside(mid,(bottom+end)/2)){
     const d=refining?leader.d:depth||down(length);
     for(let k=0;k<contacts;k++){
      if(touchLow[k]>end+2e-11||touchHigh[k]<bottom-2e-11)continue;
      if(!trial)return true;
      if(!refining&&w*d<=area+1e-9)continue;
      const a=Math.max(bottom,touchLow[k]-d),b=Math.min(end-d,touchHigh[k]);
      if(a>b+2e-11)continue;
      if(refining){
       validate(mid,a+d/2,w,d);
       if(b>a+1e-9)validate(mid,b+d/2,w,d);
      }else validate(mid,(a+b+d)/2,w,d);
     }
    }
    if(j===count)break;
    bottom=Math.max(bottom,high[j]);
    if(top-bottom<minDepth-1e-10)break;
   }
   return false;
  }
  // Branch on the actual left and right coordinates rather than snapping a
  // center to a grid. Only the two requested dimensions are quantized.
  function visit(a,b,p,q){
   if(limited)return;
   const maxW=width||down(q-a),maxD=depth||maxY-minY;
   if(maxW<=0||maxW*maxD<=area+1e-9)return;
   const minW=width||Math.max(.25,up(p-b),down(area/maxD)+.25);
   if(minW>maxW||minW>q-a+2e-11||maxW<p-b-2e-11)return;
   a=Math.max(a,p-maxW);b=Math.min(b,q-minW);
   p=Math.max(p,a+minW);q=Math.min(q,b+maxW);
   if(a>b+2e-11||p>q+2e-11)return;
   if((budget-=n)<0){limited=true;return;}
   if(!assess(b,p,a,q,maxW,false))return;
   const w=Math.min(maxW,Math.max(minW,Math.round((p+q-a-b)*2)*.25));
   const x=(Math.max(a,p-w)+Math.min(b,q-w))/2;
   assess(x,x+w,x,x+w,w,true);
   if(maxW*maxD<=area+1e-9)return;
   if(maxW===minW){
    if(b-a<1e-11||x<=a||x>=b){
     assess(a,a+w,a,a+w,w,true);assess(b,b+w,b,b+w,w,true);
     return;
    }
    visit(a,x,a+w,x+w);visit(x,b,x+w,b+w);return;
   }
   if(b-a>=q-p){
    const m=(a+b)/2;
    visit(a,m,p,q);visit(m,b,p,q);
   }else{
    const m=(p+q)/2;
    visit(a,b,m,q);visit(a,b,p,m);
   }
  }
  const w0=width||.25;
  visit(minX,maxX-w0,minX+w0,maxX);
  if(leader)balance=()=>{
   refining=true;
   const w=leader.w,center=leader.x;
   function sample(mid){assess(mid-w/2,mid+w/2,mid-w/2,mid+w/2,w,true);}
   sample(center);
   // Check for a better centered equal-area placement without changing size.
   const room=maxX-minX-w;
   for(let j=0;j<=24;j++)sample(minX+w/2+room*j/24);
   for(let step=Math.max(.125,room/24);step>.001;step/=2){
    const x=leader.x;sample(x-step);sample(x+step);
   }
  };
 }
 if(balance)balance();
 return best?{...best,limited}:limited?{issue:'Search incomplete. Check the lot outline.',limited:true}:{noFit:true};
}

