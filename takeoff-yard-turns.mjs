import {checkHome,frontDirection,rect,placementKind} from './takeoff-setbacks.mjs?v=lotgauge13';

// Translate perpendicular to the front chord until the *finite* front edges
// have their original minimum clearance. Curved frontages are checked directly.
export function turnAtFront(lot,scale,home,angle){
  const target=checkHome(lot,home,scale).frontMargin;
  const {indices,chord,origin}=frontDirection(lot);
  if(!indices.length||!Number.isFinite(target))return null;
  const toward=[-chord[1],chord[0]];
  if(toward[0]*(home.center[0]-origin[0])+toward[1]*(home.center[1]-origin[1])<0){
    toward[0]*=-1;toward[1]*=-1;
  }
  const turned={...home,angle};
  const at=offset=>({...turned,center:home.center.map((v,j)=>v+offset*toward[j]/scale)});
  const gap=h=>checkHome(lot,h,scale).frontMargin-target;
  const initial=gap(turned);
  if(Math.abs(initial)<=1e-12)return turned;
  const reach=Math.hypot(home.width,home.depth)*Math.abs(Math.sin((angle-home.angle)*Math.PI/360));
  const limit=4*reach+.01;
  let lo=0,hi=Math.max(.01,Math.abs(initial)),side=initial>0?-1:1;
  for(;;){
    hi=Math.min(hi,limit);
    if(gap(at(hi*side))*initial<=0)break;
    if(hi===limit)return null;
    hi*=2;
  }
  for(let i=0;i<50;i++){
    const mid=(lo+hi)/2,h=at(mid*side),difference=gap(h);
    if(Math.abs(difference)<=1e-12)return h;
    if(difference*initial>0)lo=mid;else hi=mid;
  }
  const result=at((lo+hi)/2*side);
  return Math.abs(gap(result))<=1e-11?result:null;
}

const length=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
const middle=(p,q)=>[(p[0]+q[0])/2,(p[1]+q[1])/2];
function distance(p,a,b){
  const x=b[0]-a[0],y=b[1]-a[1],d=x*x+y*y;
  const t=d?Math.max(0,Math.min(1,((p[0]-a[0])*x+(p[1]-a[1])*y)/d)):0;
  return Math.hypot(p[0]-a[0]-t*x,p[1]-a[1]-t*y);
}
function edges(lot,accept){
  return lot.points.flatMap((p,i)=>accept(i)?[[p,lot.points[(i+1)%lot.points.length]]]:[]);
}
const toRun=(point,edges)=>Math.min(...edges.map(([a,b])=>distance(point,a,b)));
function trial(parcel,home,turn){
  const box=rect(home,parcel.scale),front=parcel.face,rear=2-front;
  const back=box.slice(rear,rear+2),depths=back.map(p=>toRun(p,parcel.rear)*parcel.scale);
  return {home,turn,back,depths,taper:Math.abs(depths[0]-depths[1]),
    approach:toRun(middle(box[front],box[front+1]),parcel.front)*parcel.scale};
}
function parcel(lot,house,scale,i){
  if(!house?.home||!scale||lot.yardEdgesUncertain||lot.through||lot.apex!=null)return null;
  const primary=new Set(frontDirection(lot).indices);
  const front=edges(lot,i=>primary.has(i)),rear=edges(lot,i=>lot.roles[i]==='rear');
  const sides=edges(lot,i=>lot.roles[i]==='a'||lot.roles[i]==='b');
  if(!front.length||!rear.length||!sides.length)return null;
  const box=rect(house.home,scale);
  const face=toRun(middle(box[0],box[1]),front)<toRun(middle(box[2],box[3]),front)?0:2;
  const frontMid=middle(box[face],box[face+1]),rearMid=middle(box[2-face],box[3-face]);
  const depth=length(frontMid,rearMid);
  if(!depth)return null;
  const facing=frontMid.map((v,j)=>(v-rearMid[j])/depth);
  const frozen=!!(lot.home||lot.keptPlacement||lot.frontApprovals||lot.deeperDecisions||house.adjusted||house.fromSaved||house.status!=='clear');
  const p={i,lot,scale,house,front,rear,sides,face,facing,frozen};
  p.base=trial(p,house.home,0);
  return p;
}
// Match a real shared interior segment, allowing for subdivision in one trace.
function sharedSegment(p,q){
  const tolerance=1/p.scale,minRun=8/p.scale;
  let best=null,longest=minRun;
  for(const [a,b] of p.sides)for(const [c,d] of q.sides){
    const len=length(a,b);if(len<=minRun)continue;
    const ux=(b[0]-a[0])/len,uy=(b[1]-a[1])/len;
    const side=s=>(s[0]-a[0])*uy-(s[1]-a[1])*ux;
    if(Math.max(Math.abs(side(c)),Math.abs(side(d)))>tolerance)continue;
    const t=[c,d].map(s=>(s[0]-a[0])*ux+(s[1]-a[1])*uy);
    const lo=Math.max(0,Math.min(...t)),hi=Math.min(len,Math.max(...t));
    if(hi-lo<=longest)continue;
    longest=hi-lo;best=[lo,hi].map(k=>[a[0]+k*ux,a[1]+k*uy]);
  }
  return best;
}
function options(p){
  const list=[p.base];
  if(p.frozen)return list;
  const base=p.base,lot=p.lot,scale=p.scale;
  const original=checkHome(lot,base.home,scale);
  if(placementKind(original)!=='standard'||original.frontMargin<.60-1e-10)return list;
  for(let deg=-4;deg<=4;deg++){
    if(!deg)continue;
    const home=turnAtFront(lot,scale,base.home,base.home.angle+deg);
    if(!home||placementKind(checkHome(lot,home,scale))!=='standard')continue;
    const t=trial(p,home,deg);
    if(t.approach-base.approach>1 || Math.min(...t.depths)<Math.min(...base.depths)-.5)continue;
    // A slightly more tapered yard is worth considering when the street approach
    // shortens and the shared transition improves for the pair as a whole.
    if(t.taper>base.taper && (t.taper-base.taper>1.5||t.approach>=base.approach))continue;
    list.push(t);
  }
  return list;
}
const angleGap=(a,b)=>Math.abs(((a.home.angle-b.home.angle)%180+270)%180-90);
const depthGap=(link,a,b)=>Math.abs(a.depths[link.ai]-b.depths[link.bi]);
function pairTrials(link){
  const {a,b}=link,baseAngle=angleGap(a.base,b.base),choices=[];
  for(const x of a.options)for(const y of b.options){
    if(!x.turn&&!y.turn)continue;
    const gain=link.before-depthGap(link,x,y),angleGain=baseAngle-angleGap(x,y);
    const approach=Math.max(0,x.approach-a.base.approach)+Math.max(0,y.approach-b.base.approach);
    if(gain<1||angleGain<-.01||approach>1.25)continue;
    const taperGain=a.base.taper+b.base.taper-x.taper-y.taper;
    const score=gain+.7*taperGain+.09*angleGain-.42*approach-.10*(Math.abs(x.turn)+Math.abs(y.turn));
    choices.push({link,x,y,score});
  }
  return choices;
}
export function softenYards(lots,houses,scale){
  const parcels=lots.map((l,i)=>parcel(l,houses[i],scale,i)).filter(Boolean),links=[];
  for(const [i,a] of parcels.entries())for(const b of parcels.slice(i+1)){
    if(a.facing[0]*b.facing[0]+a.facing[1]*b.facing[1]<Math.SQRT1_2)continue;
    const segment=sharedSegment(a,b);if(!segment)continue;
    const corner=p=>distance(p.base.back[0],...segment)<=distance(p.base.back[1],...segment)?0:1;
    const l={a,b,ai:corner(a),bi:corner(b)};
    l.before=depthGap(l,a.base,b.base);links.push(l);
  }
  for(const p of new Set(links.flatMap(l=>[l.a,l.b])))p.options=options(p);
  const candidates=links.flatMap(pairTrials).sort((u,v)=>v.score-u.score||u.link.a.i-v.link.a.i||u.link.b.i-v.link.b.i);
  const placed=new Map(),changes=[];
  for(const {link,x,y} of candidates){
    const {a,b}=link;
    if(placed.has(a)||placed.has(b))continue;
    // A corner improvement for one neighbor must still work for the next neighbor.
    const selected=p=>p===a?x:p===b?y:placed.get(p)||p.base;
    const hurtsNeighbor=links.some(l=>(l.a===a||l.a===b||l.b===a||l.b===b)&&
      depthGap(l,selected(l.a),selected(l.b))>l.before+1.25);
    if(hurtsNeighbor)continue;
    placed.set(a,x);placed.set(b,y);
    for(const [p,t,other] of [[a,x,b],[b,y,a]])if(t.turn){
      changes.push({i:p.i,id:p.house.id,home:t.home,turn:t.turn,neighbor:other.lot.name,
        before:link.before,after:depthGap(link,x,y),approach:t.approach-p.base.approach});
    }
  }
  return changes;
}

export function applyYardTurn(lot,scale,entry,turn){
  if(!turn||!entry||entry.id!==turn.id||entry.status!=='clear'||entry.fromSaved)return entry;
  const check=checkHome(lot,turn.home,scale);
  if(placementKind(check)!=='standard')return entry;
  return {...entry,...check,home:turn.home,yardTurn:turn};
}
export function yardTurnLabel(turn){
  return 'Automatic '+Math.abs(turn.turn)+'° '+(turn.turn>0?'clockwise':'counterclockwise')+
    ' turn · backyard transition with '+turn.neighbor;
}
