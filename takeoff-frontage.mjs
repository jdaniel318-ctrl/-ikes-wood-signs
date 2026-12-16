// Screen yard assignments using neighboring parcel edges and parallel plan linework.
function segments(points) {
  return points.map((a, i) => {
    const b = points[(i + 1) % points.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
    return {a, b, length, x: dx / length, y: dy / length};
  });
}
function indexLines(lines, cell) {
  const grid = new Map();
  for (const line of lines) {
    const steps = Math.max(1, Math.ceil(line.length / cell));
    let previous;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, x = line.a[0] + t * (line.b[0] - line.a[0]), y = line.a[1] + t * (line.b[1] - line.a[1]);
      const key = Math.floor(x / cell) + ',' + Math.floor(y / cell);
      if (key === previous) continue;
      previous = key;
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(line);
    }
  }
  return (x, y) => {
    const column = Math.floor(x / cell), row = Math.floor(y / cell), found = new Set();
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      for (const line of grid.get((column+i) + ',' + (row+j)) || []) found.add(line);
    }
    return found;
  };
}
function fourRuns(edges) {
  const starts = [];
  edges.forEach((edge, i) => {
    const prev = edges[(i + edges.length - 1) % edges.length];
    if (edge.x * prev.x + edge.y * prev.y < .80) starts.push(i);
  });
  if (starts.length !== 4) return null;
  return starts.map((start, i) => {
    const indices = [];
    for (let j = start; ; j = (j+1) % edges.length) {
      indices.push(j);
      if ((j+1) % edges.length === starts[(i+1) % 4]) return indices;
    }
  });
}
function offsetsAt(edge, x, y, sign, nearby) {
  const values = [];
  for (const line of nearby(x, y)) {
    const dot = line.x * edge.x + line.y * edge.y;
    if (Math.abs(dot) < .965) continue;
    const along = ((x - line.a[0])*edge.x + (y - line.a[1])*edge.y) / dot;
    if (along < 0 || along > line.length) continue;
    values.push(((line.a[0]+along*line.x-x)*edge.y - (line.a[1]+along*line.y-y)*edge.x) * sign);
  }
  return values;
}
export function inferFrontages(lots, scale, drawings) {
  const byLot = lots.map(l => segments(l.points));
  const neighbors = indexLines(byLot.flat(), 30 / scale);
  const ink = drawings.flatMap(([a,b]) => {
    const line = segments([a,b])[0];
    return line.length >= 3 / scale ? [line] : [];
  });
  const nearbyInk = indexLines(ink, 30 / scale);
  const readings = byLot.map(edges => {
    const own = new Set(edges);
    const outside = (x,y) => [...neighbors(x,y)].filter(line => !own.has(line));
    const sign = Math.sign(edges.reduce((sum,{a,b}) => sum+a[0]*b[1]-b[0]*a[1],0));
    return edges.map(edge => {
      let shared=0,curb=0,paired=0;
      const samples=Math.max(1,Math.ceil(edge.length*scale/9));
      for(let j=0;j<samples;j++){
        const t=(j+.5)/samples,x=edge.a[0]+edge.x*edge.length*t,y=edge.a[1]+edge.y*edge.length*t;
        if(offsetsAt(edge,x,y,sign,outside).some(d=>Math.abs(d)*scale<2)){shared++;continue;}
        const offsets=offsetsAt(edge,x,y,sign,nearbyInk).map(d=>d*scale);
        const near=offsets.filter(d=>d>=4&&d<=24);
        if(near.length){
          curb++;
          if(offsets.some(d=>d>Math.min(...near)+1.5&&d<=60))paired++;
        }
      }
      return {...edge,shared:shared/samples,curb:curb/samples,paired:paired/samples};
    });
  });
  const proposals=readings.map((edges,i)=>{
    if(!lots[i].roles.includes('unset'))return null;
    const runs=fourRuns(edges);
    if(!runs)return null;
    const stats=runs.map(indices=>{
      const total=indices.reduce((sum,i)=>sum+edges[i].length,0);
      const mean=key=>indices.reduce((sum,i)=>sum+edges[i].length*edges[i][key],0)/total;
      return {shared:mean('shared'),curb:mean('curb')};
    });
    const f=stats.findIndex(s=>s.curb>=.65&&s.shared<.12);
    if(f<0||stats[(f+1)%4].shared<.65||stats[(f+3)%4].shared<.65||stats[(f+2)%4].curb>.35)return null;
    const roles=Array(edges.length);
    ['front','a','rear','b'].forEach((role,j)=>runs[(f+j)%4].forEach(k=>roles[k]=role));
    return {roles,uncertain:false,reason:'Check the street frontage and the two shared side lines.'};
  });
  // Fronts of adjacent interior lots provide evidence for which leg of a corner
  // follows the same street. Never use a house size to choose the yard assignments.
  const anchors=readings.map((edges,i)=>{
    const roles=lots[i].roles.includes('front')?lots[i].roles:proposals[i]?.roles;
    return edges.filter((e,j)=>roles?.[j]==='front');
  });
  return readings.map((edges,i)=>{
    const lot=lots[i];
    if(!lot.roles.includes('unset')||edges.some(e=>!e.length))return null;
    const anchorLines=anchors.flatMap((a,k)=>k===i?[]:a);
    const linked=edge=>{
      let score=0;
      for(const front of anchorLines){
        const distance=Math.min(...[edge.a,edge.b].flatMap(p=>[front.a,front.b].map(q=>Math.hypot(p[0]-q[0],p[1]-q[1])*scale)));
        const alignment=Math.abs(edge.x*front.x+edge.y*front.y);
        if(distance<12)score=Math.max(score,(1-distance/12)*alignment);
      }
      return score;
    };
    const basic=proposals[i];
    const compatible=basic&&lot.roles.every((r,k)=>r==='unset'||r===basic.roles[k]);
    const inferred=compatible?basic:irregularYards(edges,lot,scale,linked);
    if(!inferred)return null;
    // Preserve assignments already supplied by the user, including a partial review.
    const roles=lot.roles.map((v,k)=>v==='unset'?inferred.roles[k]:v);
    const through=lot.through??inferred.through??false;
    const apex=lot.apex??(roles.includes('rear')||through?null:inferred.apex??null);
    const conflict=lot.roles.some((r,k)=>r!=='unset'&&r!==inferred.roles[k]);
    const unequal=lot.rules?.a!==lot.rules?.b;
    const uncertain=inferred.uncertain!==false || unequal || conflict || through!==!!inferred.through || apex!==(inferred.apex??null);
    const reviewRoles=new Set(inferred.reviewRoles||['front','rear']);
    if(unequal){reviewRoles.add('a');reviewRoles.add('b');}
    if(conflict)lot.roles.forEach((r,i)=>{if(r!=='unset'&&r!==inferred.roles[i])reviewRoles.add(r);});
    let reason=inferred.reason;
    if(unequal)reason+=' The two interior side setbacks differ. Check which side uses each.';
    if(conflict)reason+=' Check where the saved yard assignments meet the inferred edges.';
    return {...inferred,roles,through,apex,uncertain,reason,reviewRoles:[...reviewRoles]};
  });
}
function irregularYards(edges,lot,scale,linked){
  const dot=(a,b)=>a.x*b.x+a.y*b.y;
  // A single parallel line can also be a utility or easement line. Prefer a
  // family of parallel lines when the sheet contains that stronger street cue.
  const paired=edges.some(e=>e.paired>=.55&&e.length*scale>=8);
  const withRoad=edges.map((edge,i)=>({...edge,curb:paired?edge.paired:edge.curb,i,link:linked(edge)}));
  const marked=withRoad.filter(e=>lot.roles[e.i]==='front');
  const candidates=marked.length?marked:withRoad.filter(e=>e.shared<.55&&(e.curb>=.3||e.link>=.6));
  if(!candidates.length)return null;
  function score(e){
    const parallelSides=edges.reduce((sum,s)=>sum+s.shared*s.length*(1-Math.abs(dot(s,e)))**2,0);
    const frontage=withRoad.filter(s=>dot(s,e)>.78&&s.shared<.55);
    const continuity=Math.max(...frontage.map(s=>s.link));
    const curbLength=frontage.reduce((n,s)=>n+s.length*s.curb,0)*scale;
    return 5*continuity+2*e.curb+Math.min(1.7,parallelSides*scale/75)+Math.min(1,curbLength/45)+Math.min(.6,e.length*scale/60);
  }
  const primary=candidates.map(edge=>({edge,score:score(edge)})).sort((a,b)=>b.score-a.score)[0].edge;
  // Classify runs around the parcel, separating a turning curb from an opposite frontage.
  const signedArea=edges.reduce((n,e)=>n+e.a[0]*e.b[1]-e.b[0]*e.a[1],0);
  const sign=Math.sign(signedArea);
  const lateral=e=>sign*(primary.x*e.y-primary.y*e.x)>=0?'a':'b';
  const roles=withRoad.map(edge=>{
    const alignment=dot(primary,edge),road=edge.shared<.5&&(edge.curb>=.42||edge.link>.65);
    if(edge===primary||alignment>.68&&edge.shared<.45&&(road||alignment>.88))return 'front';
    if(road&&alignment<-.59)return 'front';
    if(road)return 'street';
    if(alignment<-.52)return 'rear';
    return lateral(edge);
  });
  // Follow a continuous curb through changes in tangent. A bend in the same
  // curb is a corner return, not evidence of a second, opposite frontage.
  const n=edges.length;
  const roadRun=new Set([primary.i]);
  for(const step of [-1,1]){
    let previous=primary.i;
    for(let count=1;count<n;count++){
      const k=(previous+step+n)%n;
      if(roadRun.has(k)||edges[k].shared>=.5||dot(edges[k],edges[previous])<.78)break;
      roadRun.add(k);previous=k;
    }
  }
  if(roadRun.size<n){
    const first=[...roadRun].find(i=>!roadRun.has((i+n-1)%n));
    const last=[...roadRun].find(i=>!roadRun.has((i+1)%n));
    const firstSide=edges[(first+n-1)%n].shared>=.5,lastSide=edges[(last+1)%n].shared>=.5;
    const otherLeg=edges[[...roadRun].reduce((k,i)=>dot(primary,edges[i])<dot(primary,edges[k])?i:k,primary.i)];
    const distinctFlanks=firstSide&&lastSide&&(first+n-1)%n!==(last+1)%n;
    const abutsRear=[edges[(first+n-1)%n],edges[(last+1)%n]].some(e=>dot(primary,e)<-.85);
    const corner=dot(primary,otherLeg)<.55&&(!distinctFlanks||abutsRear||dot(primary,otherLeg)<-.72);
    for(const i of roadRun)roles[i]=corner&&dot(edges[i],otherLeg)>dot(edges[i],primary)?'street':'front';
    if(distinctFlanks&&!corner){
      // With a curved frontage, long shared flanks can converge at a rear tip.
      const remainder=edges.map((_,i)=>i).filter(i=>!roadRun.has(i));
      const next=(last+1)%n,prev=(first+n-1)%n;
      if(remainder.length===2){roles[next]='a';roles[prev]='b';}
    }
  }
  // Join short sampling gaps on one continuous curve when its neighbors agree.
  for(let i=0;i<roles.length;i++){
    const prev=roles[(i+roles.length-1)%roles.length],next=roles[(i+1)%roles.length];
    if(prev===next&&edges[i].length*scale<5&&edges[i].shared<.5)roles[i]=prev;
  }
  const frontRuns=roles.filter((r,i)=>r==='front'&&roles[(i+roles.length-1)%roles.length]!=='front').length;
  const opposite=frontRuns>1&&withRoad.some(e=>roles[e.i]==='front'&&dot(primary,e)<-.59);
  let apex=null;
  if(!roles.includes('rear')&&!opposite){
    // Pointed rears have no rear segment. Offset the rearmost vertex parallel to the front.
    const depth=p=>sign*(primary.x*(p[1]-primary.a[1])-primary.y*(p[0]-primary.a[0]));
    apex=edges.reduce((best,e,i)=>depth(e.a)>depth(edges[best].a)?i:best,0);
  }
  const reason=(opposite?'Possible double frontage. Check both street-facing runs.':roles.includes('street')?'Check the primary frontage and the side-street split.':'Check the assumed front and opposite rear against the plan.')+(apex!=null?' Verify the pointed rear.':'');
  // Adjust the review prompt only after the yard roles have been chosen.
  // Routine frontage prompts use a 55% evidence threshold. Competing street
  // legs, missing corroboration and ambiguous rear geometry still need review.
  const coverageNeeded=.55;
  const runsFor=role=>withRoad.filter(e=>roles[e.i]===role);
  function coverage(run,key){
    const length=run.reduce((sum,e)=>sum+e.length,0);
    return length?run.reduce((sum,e)=>sum+e.length*e[key],0)/length:0;
  }
  const fronts=runsFor('front'),street=runsFor('street'),rear=runsFor('rear');
  const flanks=withRoad.filter(e=>['a','b'].includes(roles[e.i]));
  const frontLink=Math.max(0,...fronts.map(e=>e.link));
  const competingLink=Math.max(0,...street.map(e=>e.link));
  // A single, well-marked street and two clearly shared interior sides can also
  // identify the front where the neighboring lots lack a verified front anchor.
  const interiorStreet=!street.length && coverage(fronts,'curb')>=.90 &&
    coverage(runsFor('a'),'shared')>=.90 && coverage(runsFor('b'),'shared')>=.90 &&
    coverage(rear,'curb')<=.10;
  const supported=paired && frontRuns===1 && !opposite && apex==null && rear.length>0 &&
    coverage(fronts,'curb')>=coverageNeeded && (interiorStreet || (frontLink>=coverageNeeded && frontLink-competingLink>=.25)) && (!street.length||coverage(street,'curb')>=coverageNeeded) &&
    coverage(flanks,'shared')>=coverageNeeded && coverage(rear,'curb')<=.35;
  const reviewRoles=opposite?['front']:street.length?['front','street']:['front','rear'];
  return {roles,through:opposite,apex,reason,reviewRoles,uncertain:!supported};
}
