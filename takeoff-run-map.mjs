// Builder's map. A run identifies physical neighbors only. The approval
// controller checks every parcel separately, including exceptions in the run.
import {trackPlan,viewMatrix,toMatrix,anchored,clamp,sourcePoint,screenPoint,fitRatio} from './takeoff-turn.mjs?v=r42';
import {mark} from './takeoff-property-measures.mjs?v=lotgauge13';

const valid=(ps,n)=>Array.isArray(ps)&&ps.length>=n&&ps.every(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]));
const sheetOf=lot=>String(lot.sheetIndex??0);
const number=lot=>{
 const n=Number(/^\s*(?:lot\s*#?\s*)?(\d+)\s*$/i.exec(lot.name)?.[1]);
 return Number.isSafeInteger(n)?n:NaN;
};
const bounds=points=>{
 let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
 for(const [x,y] of points){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
 return {left,right,top,bottom,w:right-left,h:bottom-top};
};

// Use interior sides exclusively when the community has assigned edge roles.
// For raw unclassified outlines, consider only substantial edges. All checks
// use the source drawing's coordinates, independent of zoom or sheet scale.
function sides(lot){
 const ps=lot.points;
 if(!valid(ps,3))return;
 const mapped=Array.isArray(lot.roles)&&lot.roles.some(role=>role&&role!=='unset');
 const box=bounds(ps),edges=[];
 let area=0,fx=0,fy=0,longest=0;
 ps.forEach(([x,y],i)=>{
  const [a,b]=ps[(i+1)%ps.length],dx=a-x,dy=b-y,len=Math.hypot(dx,dy);
  area+=x*b-a*y;
  if(lot.roles?.[i]==='front'){fx+=dx;fy+=dy;}
  if(!len||mapped&&!['a','b'].includes(lot.roles[i]))return;
  longest=Math.max(longest,len);
  edges.push({x,y,u:dx/len,v:dy/len,len});
 });
 if(!area||!longest||!Number.isFinite(area))return;
 const sign=Math.sign(area);
 return {lot,box,sign,fx:fx*sign,fy:fy*sign,size:Math.sqrt(Math.abs(area)/2),
  edges:mapped?edges:edges.filter(e=>e.len>=.6*longest)};
}
function neighbors(a,b){
 // Do not link lot backs or frontages facing opposite sides of a block.
 if(a.fx*b.fx+a.fy*b.fy<0)return false;
 const size=Math.min(a.size,b.size),tol=.013*size,A=a.box,B=b.box;
 if(A.left>B.right+tol||B.left>A.right+tol||A.top>B.bottom+tol||B.top>A.bottom+tol)return false;
 let common=0;
 for(const p of a.edges)for(const q of b.edges){
  const dot=p.u*q.u+p.v*q.v;
  if(dot*a.sign*b.sign>-.9995)continue;
  const x=q.x-p.x,y=q.y-p.y,from=x*p.u+y*p.v,to=from+dot*q.len;
  const lo=Math.max(0,Math.min(from,to)),hi=Math.min(p.len,Math.max(from,to));
  if(hi<=lo)continue;
  const gap=y*p.u-x*p.v,slope=(q.v*p.u-q.u*p.v)/dot;
  if(Math.max(Math.abs(gap+(lo-from)*slope),Math.abs(gap+(hi-from)*slope))>tol)continue;
  common+=hi-lo;
  if(common>=.28*size)return true;
 }
 return false;
}
export function findRun(lots,startRi,endRi){
 const start=lots.find(p=>p.ri===startRi),end=lots.find(p=>p.ri===endRi);
 if(!start||!end||sheetOf(start)!==sheetOf(end))return [];
 const from=sides(start);
 if(!from)return [];
 if(startRi===endRi)return [startRi];
 const first=number(start),last=number(end),step=Math.sign(last-first);
 const same=lots.filter(p=>sheetOf(p)===sheetOf(start));
 // Prefer a fully verified consecutive run, never an inferred numeric range.
 if(step&&Math.abs(last-first)<same.length){
  const ids=new Map();
  for(const p of same){
   const n=number(p);
   ids.set(n,ids.has(n)?null:p);
  }
  let prev=from;
  const path=[startRi];
  for(let n=first+step;step*(last-n)>=0;n+=step){
   const p=ids.get(n),q=p&&sides(p);
   if(!q||!neighbors(prev,q))break;
   path.push(p.ri);
   if(p===end)return path;
   prev=q;
  }
 }
 // A physical run can use nonconsecutive or nonnumeric labels. Require a
 // unique, continuous path. Reject turns onto a different block or a route
 // around the back of a cul-de-sac just to reach the other endpoint.
 const candidates=same.filter(p=>!step||!Number.isFinite(number(p))||
  step*(number(p)-first)>=0&&step*(last-number(p))>=0).map(sides).filter(Boolean);
 const keys=new Set(candidates.map(p=>p.lot.ri));
 if(keys.size!==candidates.length||!keys.has(endRi))return [];
 const queue=[from],parents=new Map([[startRi,null]]),depth=new Map([[startRi,0]]),ambiguous=new Set();
 for(const a of queue){
  const here=a.lot.ri;
  if(here===endRi)break;
  for(const b of candidates){
   const next=b.lot.ri,d=depth.get(here)+1;
   if(depth.get(next)<d||step*(number(b.lot)-number(a.lot))<=0||!neighbors(a,b))continue;
   if(depth.has(next))ambiguous.add(next);
   else{parents.set(next,here);depth.set(next,d);queue.push(b);}
   if(ambiguous.has(here))ambiguous.add(next);
  }
 }
 if(!parents.has(endRi)||ambiguous.has(endRi))return [];
 const path=[];
 for(let ri=endRi;ri!=null;ri=parents.get(ri))path.push(ri);
 return path.reverse();
}

// Keep the number inside the largest interior span, even on curved corners.
function parcel(lot){
 const ps=lot.points;
 if(!valid(ps,3))return null;
 const box=bounds(ps);
 let width=0,center;
 for(const f of [.5,.4,.6]){
  const y=box.top+box.h*f,xs=[];
  ps.forEach(([x,v],i)=>{
   const [a,b]=ps[(i+1)%ps.length];
   if((v>y)!==(b>y))xs.push(x+(a-x)*(y-v)/(b-v));
  });
  xs.sort((a,b)=>a-b);
  for(let i=1;i<xs.length;i+=2){
   const span=xs[i]-xs[i-1];
   if(span>width){center=[xs[i]-span/2,y];width=span;}
  }
  if(width>=box.w*.65)break;
 }
 if(!center)return null;
 return {lot,center,box,size:Math.min(width,box.h),id:String(lot.name??'').replace(/^Lot\s*/i,'')};
}
const controls=[
 ['zoomOut','Zoom out','M5 12h14'],
 ['zoomIn','Zoom in','M5 12h14M12 5v14'],
 ['fit','Fit entire sheet','M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5'],
 ['focus','Find start or selected lot','M12 2v3m0 14v3M2 12h3m14 0h3M5 12a7 7 0 1 0 14 0a7 7 0 1 0-14 0M10 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0']
];
const kinds={clear:'Clear',tight:'Tight fit',exceptions:'Exception',approved:'Approved'};
export function mountRunMap(container,{lots=[],onPick,onSheet,sheet}){
 const root=document.createElement('div');
 root.className='rm-map';
 root.innerHTML=`<div class="rm-stage"><svg role="group" aria-label="Community lots" xmlns="http://www.w3.org/2000/svg"><g class="rm-parcels"></g><g class="rm-labels" aria-hidden="true"></g></svg></div>
 <select data-rm="sheet" aria-label="Community plan sheet" hidden></select>
 <div class="rm-tools" role="group" aria-label="Map controls">${controls.map(([action,label,path])=>`<button type="button" data-rm="${action}" title="${label}" aria-label="${label}"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg></button>`).join('')}</div>
 <div class="rm-message" role="status"></div>`;
 container.replaceChildren(root);
 const get=s=>root.querySelector(s);
 const stage=get('.rm-stage'),svg=get('svg'),shapes=get('.rm-parcels'),labels=get('.rm-labels');
 const picker=get('select'),tools=get('.rm-tools'),message=get('.rm-message'),button=k=>get('[data-rm="'+k+'"]');
 let items=[],visible=[],ordered=[],box,matrix,width=0,height=0,scale=1,zoom=1,angle=0,cx=0,cy=0,targetRi;
 sheet=String(sheet??'');
 function frame(turn){
  const top=picker.hidden?0:52,bottom=52;
  const w=Math.max(1,width-28),h=Math.max(1,height-top-bottom-22);
  return {w,h,offset:(top-bottom)/2,min:fitRatio(w,h,box.w,box.h,turn)};
 }
 function draw(){
  if(!width||!height||!box)return;
  const {w,h,offset,min}=frame(angle);
  scale=Math.min(w/box.w,h/box.h);
  zoom=clamp(zoom,min,32);
  matrix={...viewMatrix(width,height,cx,cy,zoom*scale,angle),zoom};
  matrix.originY+=offset;
  svg.setAttribute('viewBox','0 0 '+width+' '+height);
  shapes.setAttribute('transform','matrix('+toMatrix(matrix).join(' ')+')');
  button('zoomOut').disabled=zoom<=min;
  button('zoomIn').disabled=zoom>=32;
  const busy=[];
  for(const {caption,center,id,size,lot} of ordered){
   const [x,y]=screenPoint(matrix,...center);
   const room=size*matrix.scale/(Math.max(2,id.length)*.6+.36);
   const font=lot.anchor?13:clamp(room,8.5,15);
   const dx=lot.anchor?Math.max(12,5+id.length*4):id.length*.31*font+.5,dy=lot.anchor?11:font*.52;
   const show=lot.anchor||room>=5.75&&x>-dx&&x<width+dx&&y>-dy&&y<height+dy&&
    !busy.some(b=>Math.abs(x-b.x)<dx+b.dx&&Math.abs(y-b.y)<dy+b.dy);
   caption.style.display=show?'':'none';
   if(!show)continue;
   busy.push({x,y,dx,dy});
   caption.setAttribute('transform','translate('+x+' '+y+')');
   caption.setAttribute('font-size',font);
  }
 }
 function change(pt,x,y,nextZoom,turn){
  if(!box)return;
  angle=turn;
  const {min,offset}=frame(angle);
  zoom=clamp(nextZoom,min,32);
  const [u,v]=anchored(width,height,pt,x,y-offset,zoom*scale,angle);
  cx=clamp(u,box.left,box.right);cy=clamp(v,box.top,box.bottom);
  draw();
 }
 const motion=trackPlan(stage,{current:()=>matrix,change,coast:()=>true});
 function fit(){
  motion.reset();
  if(!box)return;
  zoom=1;angle=0;cx=box.left+box.w/2;cy=box.top+box.h/2;
  draw();
 }
 function focus(ri=targetRi){
  const item=items.find(p=>p.lot.ri===ri);
  if(!item||!width||!height)return false;
  if(sheetOf(item.lot)!==sheet){
   sheet=sheetOf(item.lot);render(true);onSheet?.(item.lot.sheetIndex??0);
  }
  motion.reset();
  [cx,cy]=item.center;
  const {w,h}=frame(angle);
  zoom=Math.max(zoom,Math.min(w/item.box.w,h/item.box.h)*.44/scale);
  draw();return true;
 }
 function reveal(item){
  if(!matrix||!item)return;
  const [x,y]=screenPoint(matrix,...item.center);
  if(x>=12&&x<=width-12&&y>=(picker.hidden?12:60)&&y<=height-60)return;
  motion.reset();[cx,cy]=item.center;draw();
 }
 function magnify(factor){
  motion.reset();zoom*=factor;draw();
 }
 function render(reset){
  const active=visible.find(p=>p.shape===document.activeElement);
  visible=items.filter(p=>sheetOf(p.lot)===sheet);
  const rank=p=>p.lot.anchor?3:p.lot.checked?2:p.lot.muted?0:1;
  ordered=[...visible].sort((a,b)=>rank(b)-rank(a));
  picker.value=sheet;
  tools.hidden=!visible.length;
  const target=visible.find(p=>p.lot.anchor)||visible.find(p=>p.lot.checked);
  targetRi=target?.lot.ri;
  button('focus').disabled=!target;
  message.textContent=visible.length?'':'No mapped lots';
  shapes.replaceChildren();labels.replaceChildren();
  box=visible.length?bounds(visible.flatMap(p=>p.lot.points)):null;
  if(!box){matrix=null;motion.reset();return;}
  for(const paths of new Set(visible.map(p=>p.lot.curbs))){
   if(Array.isArray(paths))for(const ps of paths)if(valid(ps,2))mark(shapes,'polyline',{points:ps.join(' '),'aria-hidden':true});
  }
  const focused=visible.find(p=>p.lot.ri===active?.lot.ri)||target||visible[0];
  for(const item of [...ordered].reverse()){
   const {lot,id}=item;
   const state=kinds[lot.kind]?lot.kind:'exceptions';
   const style=lot.anchor?'rm-anchor':lot.checked?'rm-checked':lot.muted?'rm-muted':'';
   const attrs={role:'button',tabindex:item===focused?0:-1,'aria-label':[lot.name,kinds[state],lot.anchor?'Run start':''].filter(Boolean).join(', '),'aria-pressed':!!lot.checked};
   item.shape=mark(shapes,'polygon',{...attrs,points:lot.points.join(' '),class:style,'data-rm-lot':lot.ri,'data-rm-state':state});
   const caption=item.caption=mark(labels,'g',{class:style});
   if(lot.anchor){
    const w=Math.max(24,10+id.length*8);
    mark(caption,'rect',{x:-w/2,y:-11,width:w,height:22,rx:11});
   }
   mark(caption,'text',{dy:'.35em','text-anchor':'middle'},id);
  }
  if(reset)fit();else draw();
  if(active)focused.shape.focus({preventScroll:true});
 }
 function update(next={}){
  if('lots' in next)lots=next.lots;
  items=lots.map(parcel).filter(Boolean);
  const sheets=new Set(items.map(p=>sheetOf(p.lot)));
  const old=sheet;
  if(!sheets.has(sheet)){
   const preferred=items.find(p=>p.lot.anchor)||items.find(p=>p.lot.checked)||items[0];
   sheet=preferred?sheetOf(preferred.lot):'';
  }
  picker.hidden=sheets.size<2;
  picker.replaceChildren();
  for(const key of sheets){
   const {lot}=items.find(p=>sheetOf(p.lot)===key);
   picker.add(new Option(lot.code||'Sheet '+(Number(key)+1),key));
  }
  render(old!==sheet||!box);
 }
 picker.onchange=()=>{sheet=picker.value;render(true);onSheet?.(visible[0]?.lot.sheetIndex??0);};
 button('fit').onclick=fit;
 button('focus').onclick=()=>focus();
 button('zoomIn').onclick=()=>magnify(1.5);
 button('zoomOut').onclick=()=>magnify(1/1.5);
 const target=e=>visible.find(p=>p.shape===e.target);
 stage.addEventListener('click',e=>{const p=target(e);if(p)onPick(p.lot.ri);});
 stage.addEventListener('keydown',e=>{
  const p=target(e);
  if(!p)return;
  if(e.key==='Enter'||e.key===' '){if(!e.repeat)onPick(p.lot.ri);}
  else if(e.key==='Home')fit();
  else if(['+','=','-'].includes(e.key))magnify(e.key==='-'?1/1.5:1.5);
  else if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
   const step=['ArrowLeft','ArrowUp'].includes(e.key)?-1:1;
   const next=visible[(visible.indexOf(p)+step+visible.length)%visible.length];
   p.shape.tabIndex=-1;next.shape.tabIndex=0;
   reveal(next);
   next.shape.focus({preventScroll:true});
  }else return;
  e.preventDefault();e.stopPropagation();
 });
 stage.addEventListener('wheel',e=>{
  if(!matrix)return;
  e.preventDefault();motion.reset();
  const r=stage.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
  change(sourcePoint(matrix,x,y),x,y,zoom*Math.exp(clamp(-e.deltaY*.002,-.6,.6)),angle);
 },{passive:false});
 function resize(){width=stage.clientWidth;height=stage.clientHeight;motion.reset();draw();}
 const observer=new ResizeObserver(resize);
 resize();observer.observe(stage);update({lots});
 return {update,fit,focus,destroy(){observer.disconnect();motion.destroy();root.remove();}};
}
