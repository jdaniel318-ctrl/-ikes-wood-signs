// Reorder whole heads only. The caller still routes each circuit, audits
// every nozzle and prices the actual quantities. No head or tree is edited.
const units=x=>Math.round(x*1e6);

// A cluster only pays once for the part of a feed it shares. Trace each
// tree edge at most once, recording the common trunk length of each pair.
// A new branch joins an earlier head's path at a known depth. It shares
// that earlier head's other trunks up to, but not beyond, the join.
function trunks(heads,feed,net){
 if(!feed||!Number.isInteger(net.man)||!(net.step>0))return null;
 const {step,cell,man}=net,n=heads.length;
 const costs=new Float64Array(n*n),nodes=new Map([[man,{owner:-1,cost:0}]]);
 const path=[];
 let left=Math.min(feed.length,24000);
 for(let i=0;i<n;i++){
  let at=heads[i].i;
  while(!nodes.has(at)){
   if(!left--||!(at>=0&&at<feed.length))return null;
   path.push(at);at=feed[at];
  }
  const join=nodes.get(at);
  if(join.owner>=0)for(let j=0;j<i;j++)
   costs[i*n+j]=costs[j*n+i]=Math.min(join.cost,costs[join.owner*n+j]);
  let cost=join.cost;
  while(path.length){
   const next=path.pop();
   const paved=cell?.[next]===2,prior=cell?.[at]===2;
   cost+=Math.round(100*(step*(paved||prior?2:1)+(paved&&!prior?24:0)));
   nodes.set(next,{owner:i,cost});at=next;
  }
  costs[i*n+i]=cost;
 }
 return costs;
}

// Fitting the remaining demands is independent of geometry. Count each
// flow class (quarter, half, three-quarter or full circle) instead of
// permuting equivalent heads. The first empty valve may always take a
// largest head. A partially filled valve has no such restriction.
function packingTest(weights,capacity){
 const cache=new Map();
 let work=24000;
 return function fit(counts,bins,room){
  let total=0,items=0,first=-1,last;
  for(let j=0;j<counts.length;j++)if(counts[j]){
   total+=counts[j]*weights[j];items+=counts[j];
   if(items>bins*Math.floor(capacity/weights[j])+Math.floor(room/weights[j]))return false;
   if(first<0)first=j;
   last=j;
  }
  if(total>bins*capacity+room)return false;
  if(total<=room||(bins>0&&total<=capacity)||first===last)return true;
  const fresh=room<weights[last];
  if(fresh){bins--;room=capacity;}
  const key=bins+'/'+room+'/'+counts.join(',');
  if(cache.has(key))return cache.get(key);
  function place(j,free){
   if(--work<0)return false;
   if(j>last||free<weights[last])return fit(counts,bins,0);
   const qty=counts[j],w=weights[j],most=Math.min(qty,Math.floor(free/w));
   // Once only the smallest type remains, moving as many as possible
   // into this valve cannot make any later valve harder to fill.
   const least=j===last?most:fresh&&j===first?1:0;
   for(let q=most;q>=least&&work>0;q--){
    counts[j]=qty-q;
    const ok=place(j+1,free-q*w);
    counts[j]=qty;
    if(ok)return true;
   }
   return false;
  }
  const ok=place(first,room);
  cache.set(key,ok);
  return ok;
 };
}

// style 0 follows common trenches; 1 favors the direct pipe tree. A
// geometry-only call can omit the optional routing data. Both versions
// return a flat permutation for the existing contiguous-route solver.
export function packedOrder(heads,body,cap,style=0,net={}){
 const n=heads.length,capacity=Math.floor(cap*1e6+1e-7);
 if(n<2||n>80||!Number.isSafeInteger(capacity)||capacity<=0)return heads.slice();
 const demand=heads.map(h=>units(h.flow));
 if(demand.some(w=>!Number.isSafeInteger(w)||w<=0||w>capacity))return heads.slice();
 const weights=[...new Set(demand)].sort((a,b)=>b-a);
 const types=demand.map(w=>weights.indexOf(w)),counts=weights.map(()=>0);
 for(const t of types)counts[t]++;
 const total=demand.reduce((s,x)=>s+x,0);
 if(total<=capacity||total>20*capacity)return heads.slice();
 let k=Math.ceil(total/capacity),large=0;
 for(let j=0;j<weights.length;j++){
  large+=counts[j];
  k=Math.max(k,Math.ceil(large/Math.floor(capacity/weights[j])));
 }
 const canPack=packingTest(weights,capacity);
 while(k<=20&&!canPack(counts,k,0))k++;
 if(k>20)return heads.slice();

 const tree=trunks(heads,style?net.direct:net.prev,net);
 const xs=body.map(p=>p[0]),ys=body.map(p=>p[1]);
 const cx=(Math.min(...xs)+Math.max(...xs))/2,cy=(Math.min(...ys)+Math.max(...ys))/2;
 const x=heads.map(h=>Math.round(h.x*100)),y=heads.map(h=>Math.round(h.y*100));
 const depth=heads.map((h,i)=>tree?tree[i*n+i]:Math.round(100*(Math.abs(h.x-cx)+Math.abs(h.y-cy))));
 const angle=heads.map(h=>Math.round(Math.atan2(h.y-cy,h.x-cx)*1e6));
 const geo=new Float64Array(n*n);
 for(let i=0;i<n;i++)for(let j=0;j<i;j++)
  geo[i*n+j]=geo[j*n+i]=Math.abs(x[i]-x[j])+Math.abs(y[i]-y[j]);

 function cost(row){
  let branch=0,spread=0;
  for(let j=0;j<row.length;j++){
   const i=row[j],start=i*n;
   let shared=0;
   for(let l=0;l<j;l++){
    if(tree)shared=Math.max(shared,tree[start+row[l]]);
    spread+=geo[start+row[l]];
   }
   branch+=depth[i]-shared;
  }
  return branch+Math.round(spread*(tree ? .4 : 2)/row.length)+(row.length===1?3000:0);
 }

 // Grow neighboring groups without stranding the other heads. Within
 // a flow class, all candidates leave identical residual capacity.
 function arrange(pass){
  const groups=[],left=counts.slice(),used=new Uint8Array(n);
  const picks=new Int16Array(weights.length),scores=new Float64Array(weights.length);
  for(let z=0;z<k;z++){
   const row=[];
   let free=capacity;
   while(free>=weights.at(-1)){
    picks.fill(-1);scores.fill(Infinity);
    for(let i=0;i<n;i++)if(!used[i]&&demand[i]<=free){
     const t=types[i];
     let score;
     if(!row.length){
      score=pass===0?-depth[i]:pass===1?angle[i]:pass===2?-angle[i]:-demand[i];
     }else{
      let nearest=Infinity,shared=0;
      for(const j of row){
       nearest=Math.min(nearest,geo[i*n+j]);
       if(tree)shared=Math.max(shared,tree[i*n+j]);
      }
      const seed=geo[i*n+row[0]];
      score=pass===0?2*nearest+seed-4*shared:
        pass===3?seed+nearest+depth[i]-2*shared:2*seed+nearest-shared;
     }
     if(score<scores[t]){picks[t]=i;scores[t]=score;}
    }
    let accepted=false;
    while(true){
     let t=-1;
     for(let j=0;j<picks.length;j++)if(picks[j]>=0&&(t<0||scores[j]<scores[t]))t=j;
     if(t===-1)break;
     const i=picks[t];
     left[t]--;
     if(canPack(left,k-z-1,free-demand[i])){
      row.push(i);used[i]=1;free-=demand[i];accepted=true;break;
     }
     left[t]++;picks[t]=-1;
    }
    if(!accepted)break;
   }
   if(!row.length)return null;
   groups.push({row,free,cost:cost(row)});
  }
  if(used.includes(0))return null;
  return groups;
 }

 // Exchange single heads or move an endpoint into spare capacity. Only
 // keep improvements in the shared route estimate at the same count.
 function improve(groups){
  for(let pass=0;pass<3;pass++){
   let changed=false;
   for(let a=0;a<k;a++)for(let b=0;b<a;b++){
    const A=groups[a],B=groups[b];
    let top=A.cost+B.cost,best;
    for(let u=-1;u<A.row.length;u++)for(let v=-1;v<B.row.length;v++){
     if((u<0&&(v<0||B.row.length===1))||(v<0&&A.row.length===1))continue;
     const ia=A.row[u],ib=B.row[v];
     const delta=(u<0?0:demand[ia])-(v<0?0:demand[ib]);
     if(A.free+delta<0||B.free-delta<0)continue;
     if(u<0){A.row.push(ib);B.row.splice(v,1);}
     else if(v<0){B.row.push(ia);A.row.splice(u,1);}
     else {A.row[u]=ib;B.row[v]=ia;}
     const ca=cost(A.row),cb=cost(B.row);
     if(ca+cb<top){
      top=ca+cb;
      best=[{row:A.row.slice(),free:A.free+delta,cost:ca},{row:B.row.slice(),free:B.free-delta,cost:cb}];
     }
     if(u<0){A.row.pop();B.row.splice(v,0,ib);}
     else if(v<0){B.row.pop();A.row.splice(u,0,ia);}
     else {A.row[u]=ia;B.row[v]=ib;}
    }
    if(best){groups[a]=best[0];groups[b]=best[1];changed=true;}
   }
   if(!changed)break;
  }
 }

 let chosen,price=Infinity;
 for(let pass=0;pass<(n<=40?4:2);pass++){
  const groups=arrange(pass);
  if(!groups)continue;
  if(n<=48)improve(groups);
  const amount=groups.reduce((sum,g)=>sum+g.cost,0);
  if(amount<price){
   chosen=groups.flatMap(g=>g.row.map(i=>heads[i]));
   price=amount;
  }
 }
 return chosen??heads.slice();
}
