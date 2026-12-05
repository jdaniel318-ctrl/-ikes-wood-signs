/* Local planar calibration. Both photos must show the same face and the same known card. */
(function (root) {
  'use strict';
  const W = 512, H = 192;
  const distance = (p,q) => Math.hypot(p[0]-q[0], p[1]-q[1]);
  const midpoint = line => line[0].map((v,i)=>(v+line[1][i])/2);
  const sumSquares = values => values.reduce((s,v)=>s+v*v,0);
  const applyError = 'Could not match enough grain across both ends. Use two clear photos of the same face.';

  function solve(matrix, rhs) {
    const rows = matrix.map((row,i)=>[...row,rhs[i]]);
    const n = rhs.length;
    for (let col=0; col<n; col++) {
      let pivot=col;
      for(let k=col+1;k<n;k++) if(Math.abs(rows[k][col])>Math.abs(rows[pivot][col])) pivot=k;
      if(Math.abs(rows[pivot][col])<1e-11) return null;
      [rows[col],rows[pivot]]=[rows[pivot],rows[col]];
      const divisor=rows[col][col];
      for(let j=col;j<=n;j++) rows[col][j]/=divisor;
      for(let i=0;i<n;i++) {
        if(i===col) continue;
        const multiple=rows[i][col];
        for(let j=col;j<=n;j++) rows[i][j]-=multiple*rows[col][j];
      }
    }
    return rows.map(row=>row[n]);
  }
  function leastSquares(rows, rhs, damping=0) {
    const n=rows[0].length;
    const normal=Array.from({length:n},()=>Array(n).fill(0)), b=Array(n).fill(0);
    rows.forEach((row,k)=>row.forEach((x,i)=>{
      b[i]+=x*rhs[k]; for(let j=0;j<n;j++)normal[i][j]+=x*row[j];
    }));
    for(let i=0;i<n;i++)normal[i][i]+=damping;
    return solve(normal,b);
  }
  function project(h,[x,y]) {
    const w=1+h[6]*x+h[7]*y;
    return [(h[0]*x+h[1]*y+h[2])/w,(h[3]*x+h[4]*y+h[5])/w];
  }
  function homography(pairs) {
    const rows=[],rhs=[];
    for(const [[x,y],[u,v]] of pairs) {
      rows.push([x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]);
      rhs.push(u,v);
    }
    return leastSquares(rows,rhs);
  }
  function frame(card) {
    const x=midpoint(card.across)[0], y=midpoint(card.down)[1];
    const width=distance(...card.across), height=distance(...card.down);
    const portrait=height>width;
    function unit([u,v]) {
      const a=(u-x)/width, b=(v-y)/height;
      return portrait?[b,-a]:[a,b];
    }
    return {unit,x,y,width,height,portrait};
  }
  async function texture(photo,card) {
    const img=new Image();
    await new Promise((ok,fail)=>{img.onload=ok;img.onerror=()=>fail(Error('The board photo could not be opened.'));img.src=photo.dataUrl;});
    const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const f=frame(card), sx=img.naturalWidth/card.w,sy=img.naturalHeight/card.h;
    ctx.translate(W/2,H/2);
    if(f.portrait){ctx.scale(W/f.height,H/f.width);ctx.rotate(-Math.PI/2);}
    else ctx.scale(W/f.width,H/f.height);
    ctx.translate(-f.x,-f.y);ctx.drawImage(img,0,0,img.naturalWidth/sx,img.naturalHeight/sy);
    const rgb=ctx.getImageData(0,0,W,H).data, gray=new Float32Array(W*H), integral=new Float64Array((W+1)*(H+1));
    for(let y=0;y<H;y++){
      let row=0;
      for(let x=0;x<W;x++){
        const i=y*W+x;gray[i]=.299*rgb[4*i]+.587*rgb[4*i+1]+.114*rgb[4*i+2];row+=gray[i];
        integral[(y+1)*(W+1)+x+1]=integral[y*(W+1)+x+1]+row;
      }
    }
    const out=new Float32Array(W*H);
    for(let y=3;y<H-3;y++)for(let x=3;x<W-3;x++){
      const a=(y-3)*(W+1)+x-3,b=(y+4)*(W+1)+x-3;
      out[y*W+x]=gray[y*W+x]-(integral[b+7]-integral[b]-integral[a+7]+integral[a])/49;
    }
    return out;
  }
  function landmarks(a,b,flip) {
    const pairs=[], offsets=[];
    for(let y=-7;y<=7;y+=2)for(let x=-7;x<=7;x+=2) offsets.push(y*W+x);
    const target=flip?b.slice().reverse():b;
    const norm=(x,y)=>[(x+.5)/W-.5,(y+.5)/H-.5];
    for(let y=24;y<H-23;y+=13)for(let x=24;x<W-23;x+=15){
      const center=y*W+x;
      const patch=offsets.map(k=>a[center+k]);
      const mean=patch.reduce((s,v)=>s+v,0)/patch.length;
      const ref=patch.map(v=>v-mean), energy=sumSquares(ref);
      if(energy<64)continue;
      let best=0,dx=0,dy=0;
      function score(i,j){
        const p=center+j*W+i;let dot=0,ss=0,sum=0;
        for(let n=0;n<offsets.length;n++){
          const v=target[p+offsets[n]];dot+=ref[n]*v;ss+=v*v;sum+=v;
        }
        return dot/Math.sqrt(energy*Math.max(.01,ss-sum*sum/ref.length));
      }
      for(let j=-15;j<=15;j++)for(let i=-15;i<=15;i++){
        const v=score(i,j);if(v>best){best=v;dx=i;dy=j;}
      }
      if(best<.68||Math.abs(dx)===15||Math.abs(dy)===15)continue;
      const refine=(l,r)=>Math.max(-.5,Math.min(.5,.5*(l-r)/(l-2*best+r||-1)));
      const u=x+dx+refine(score(dx-1,dy),score(dx+1,dy)), v=y+dy+refine(score(dx,dy-1),score(dx,dy+1));
      pairs.push([flip?norm(W-1-u,H-1-v):norm(u,v),norm(x,y)]);
    }
    return pairs;
  }
  function fitGrain(pairs) {
    if(pairs.length<16)return null;
    let seed=9347,best=[];
    const next=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed%pairs.length;};
    function inliers(h) {
      return pairs.filter(([p,q])=>{
        const xy=project(h,p);return Math.hypot((xy[0]-q[0])*W,(xy[1]-q[1])*H)<1.65;
      });
    }
    for(let i=0;i<180;i++){
      const ids=new Set();while(ids.size<4)ids.add(next());
      const h=homography([...ids].map(k=>pairs[k]));if(!h)continue;
      const good=inliers(h);if(good.length>best.length)best=good;
    }
    if(best.length<16)return null;
    let h=homography(best);if(!h)return null;
    best=inliers(h);
    const span=axis=>Math.max(...best.map(p=>p[1][axis]))-Math.min(...best.map(p=>p[1][axis]));
    if(best.length<16||span(0)<.48||span(1)<.42)return null;
    h=homography(best);
    return h?{h,count:best.length}:null;
  }
  // Fit the eight printed centers. Shift one observation out at a time and check
  // the resulting board endpoints, where extrapolated scale errors matter most.
  function gaugeCorners(pixels,w,h,raw,capture,board,measure) {
    if(!capture||!board.gaugeFrameClear)return null;
    const unit=[[0,0],[1,0],[1,1],[0,1]];
    const patterns=[['10110','01001','11010'],['10011','10100','01101']];
    const luminance=(x,y)=>{const i=(y*w+x)*4;return (pixels[i]*.299+pixels[i+1]*.587+pixels[i+2]*.114);};
    let recognizedFactor=0;
    for(const turn of [0,2]){
      const order=raw.slice(turn).concat(raw.slice(0,turn));
      const guess=capture.homography(unit,order);
      const span=distance(order[0],order[1]), radius=Math.ceil(span*.041);
      if(radius<3)continue;
      const pairs=[], observed=[];
      let valid=true;
      for(let row=0;row<3;row++)for(let col=0;col<5;col++){
        const pos=[.18+.16*col,.24+.26*row];
        const [px,py]=capture.project(guess,pos).map(Math.round);
        if(px-radius<0||py-radius<0||px+radius>=w||py+radius>=h){valid=false;continue;}
        let mass=0,sx=0,sy=0,black=0;
        for(let y=py-radius;y<=py+radius;y++)for(let x=px-radius;x<=px+radius;x++){
          const shade=luminance(x,y);
          const weight=Math.max(0,180-shade);
          mass+=weight;sx+=weight*x;sy+=weight*y;if(shade<110)black++;
        }
        const expected=Math.PI*(span*.0176)**2;
        const ink=black>expected*.15;observed.push(ink?'1':'0');if(!ink)continue;
        if(black<expected*.5||black>expected*1.6||mass<=0){valid=false;continue;}
        pairs.push([pos,[sx/mass,sy/mass]]);
      }
      const pattern=patterns.findIndex(bits=>bits.join('')===observed.join(''));
      if(pattern<0)continue;
      recognizedFactor=pattern+1;
      if(!valid||pairs.length!==8)continue;
      const factor=pattern+1;
      function fit(subset){
        const H=homography(subset);
        if(!H)return null;
        return unit.map(uv=>project(H,uv));
      }
      const corners=fit(pairs);
      if(!corners||corners.some((p,i)=>distance(p,order[i])>Math.max(2,span*.022)))continue;
      try{
        const full=measure(corners,factor);
        const stable=pairs.every((_,i)=>{
          const reduced=fit(pairs.filter((p,j)=>j!==i));
          if(!reduced)return false;
          const m=measure(reduced,factor);
          return capture.withinBoardTolerance(m.lengthMm-full.lengthMm)&&capture.withinBoardTolerance(m.widthMm-full.widthMm);
        });
        if(stable)return {corners,factor};
      }catch{ /* Insufficient view of the face. Leave the reading unresolved. */ }
    }
    return recognizedFactor?{factor:recognizedFactor,corners:null}:null;
  }

  function fitScale(cards,ratio) {
    // Solve in card-length units, fitting all edges and both diagonals at both card positions.
    const target=[[0,0],[1,0],[1,ratio],[0,ratio]], start=homography(cards[0].map((p,i)=>[p,target[i]]));
    if(!start)throw Error('The first card is too oblique.');
    const inCardUnits=cards.map(q=>q.map(p=>project(start,p)));
    if(distance(midpoint([inCardUnits[0][0],inCardUnits[0][2]]),midpoint([inCardUnits[1][0],inCardUnits[1][2]]))<1.5)
      throw Error('Move the same card to the other end of the board for the second photo.');
    const sides=[[0,1,1],[1,2,ratio],[2,3,1],[3,0,ratio],[0,2,Math.hypot(1,ratio)],[1,3,Math.hypot(1,ratio)]];
    function residual(h){
      const quads=inCardUnits.map(q=>q.map(p=>project(h,p))), q=quads[0];
      return [q[0][0],q[0][1],q[1][1]-q[0][1],...quads.flatMap(quad=>sides.map(([a,b,d])=>distance(quad[a],quad[b])-d))];
    }
    let h=[1,0,0,0,1,0,0,0], damp=.001;
    for(let iter=0;iter<45;iter++){
      const r=residual(h);
      const cols=h.map((_,i)=>{const v=h.slice();v[i]+=.000001;return residual(v).map((n,j)=>(n-r[j])/.000001);});
      const step=leastSquares(r.map((_,j)=>cols.map(c=>c[j])),r.map(v=>-v),damp);
      if(!step)break;
      const proposal=h.map((n,j)=>n+step[j]);
      if(sumSquares(residual(proposal))<sumSquares(r)){
        h=proposal;damp=Math.max(.0000001,damp/3);if(sumSquares(step)<1e-15)break;
      }else damp*=8;
    }
    if(!residual(h).every(v=>Number.isFinite(v)&&Math.abs(v)<.025))throw Error('The cards disagree on scale. Check the card size and keep it flat on the same face.');
    return p=>project(h,project(start,p));
  }
  async function measurePair(first,second,c1,c2,type,capture) {
    const size=capture.referenceSize(type), f1=frame(c1),f2=frame(c2);
    const [a,b]=await Promise.all([texture(first,c1),texture(second,c2)]);
    const fits=[false,true].map(flip=>fitGrain(landmarks(a,b,flip))).filter(Boolean).sort((x,y)=>y.count-x.count);
    if(!fits.length||(fits[1]&&fits[1].count>.8*fits[0].count))throw Error(applyError);
    const match=fits[0], scale=fitScale([c1.reference.map(f1.unit),c2.reference.map(p=>project(match.h,f2.unit(p)))],size.heightMm/size.widthMm);
    const measure=(line,map)=>distance(...line.map(p=>scale(map(p))))*size.widthMm;
    const mapper=p=>project(match.h,f2.unit(p));
    const spans=(c,f)=>[measure(c.across,f),measure(c.down,f)].sort((x,y)=>y-x);
    const [l,w]=spans(c1,f1.unit),[l2,w2]=spans(c2,mapper);
    if(![l,w,l2,w2].every(v=>Number.isFinite(v)&&v>=25.4&&v<=3048)||Math.abs(l-l2)>6.35||Math.abs(w-w2)>9.525)
      throw Error('The board edges disagree between photos. Check the endpoints or use a shop measurement.');
    const widths=c1.endWidths?.map(line=>measure(line,f1.unit));
    const profile=widths?.length===2&&widths.every(v=>Number.isFinite(v)&&v>=25.4&&v<=3048)?widths:null;
    return {source:'photo-card',method:'sightline-pair',profile,referenceType:type,scalePhotoId:second.id,
      lengthMm:(l+l2)/2,widthMm:(w+w2)/2,matchedPoints:match.count,requiresShopConfirmation:true};
  }
  function sensitivity(card,type,capture,measure) {
    const nominal=measure(card,type,capture);
    const step=card.sourcePixel||1;let worst=0;
    try{
      for(let i=0;i<4;i++)for(let axis=0;axis<2;axis++)for(const delta of [-step,step]){
        const reference=card.reference.map(p=>p.slice());reference[i][axis]+=delta;
        const sample=measure({...card,reference},type,capture);
        worst=Math.max(worst,Math.abs(sample.lengthMm-nominal.lengthMm),Math.abs(sample.widthMm-nominal.widthMm));
      }
    }catch{worst=Infinity;}
    return {...nominal,method:'sightline-single',layoutOnly:!capture.withinBoardTolerance(worst)};
  }
  root.SightlineBoard=Object.freeze({measurePair,sensitivity,gaugeCorners});
})(globalThis);
