// Sales uses the original parcel coordinates, with no plan image, fit or estimate layer.
import {trackPlan,viewMatrix,toMatrix,anchored,clamp,sourcePoint,screenPoint,fitRatio} from './takeoff-turn.mjs?v=r42';
import {mark} from './takeoff-property-measures.mjs?v=lotgauge13';

const line=(ps,n)=>Array.isArray(ps)&&ps.length>=n&&ps.every(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]));
const sheetOf=lot=>String(lot.sheetIndex??0);
const eligible=lot=>lot.approved&&lot.match;
const bounds=points=>{
 let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
 for(const [x,y] of points){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
 return {left,right,top,bottom,w:right-left,h:bottom-top};
};
// The midpoint of an interior span stays on the lot even at curved or indented corners.
function parcel(lot){
 const ps=lot.points;
 if(!line(ps,3))return null;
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
 ['focus','Find selected lot','M12 2v3m0 14v3M2 12h3m14 0h3M5 12a7 7 0 1 0 14 0a7 7 0 1 0-14 0M10 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0']
];
export function mountSalesMap(container,{lots=[],selected,onSelect}){
 const root=document.createElement('div');
 root.className='sm-map';
 root.innerHTML=`<div class="sm-stage"><svg role="group" aria-label="Community lots" xmlns="http://www.w3.org/2000/svg"><g class="sm-parcels"></g><g class="sm-labels" aria-hidden="true"></g></svg></div>
 <select data-sm="sheet" aria-label="Community plan sheet" hidden></select>
 <div class="sm-tools" role="group" aria-label="Map controls">${controls.map(([action,label,path])=>`<button type="button" data-sm="${action}" title="${label}" aria-label="${label}"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg></button>`).join('')}</div>
 <div class="sm-message" role="status"></div>`;
 container.replaceChildren(root);
 const get=s=>root.querySelector(s);
 const stage=get('.sm-stage'),svg=get('svg'),shapes=get('.sm-parcels'),labels=get('.sm-labels');
 const picker=get('select'),tools=get('.sm-tools'),message=get('.sm-message'),button=k=>get('[data-sm="'+k+'"]');
 let sheet,items=[],visible=[],matches=[],box,matrix,width=0,height=0,scale=1,zoom=1,angle=0,cx=0,cy=0;
 // Reserve the controls at fit, but allow the plan to pan beneath them.
 function frame(turn){
  const top=picker.hidden?0:52,bottom=52;
  const w=Math.max(1,width-32),h=Math.max(1,height-top-bottom-24);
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
  // Place selected and matching labels first. Nearby parcels regain their numbers on zoom.
  const busy=[];
  for(let i=visible.length-1;i>=0;i--){
   const item=visible[i];
   const {caption,center,id,size,lot,badge}=item;
   const [x,y]=screenPoint(matrix,...center);
   const room=size*matrix.scale/(Math.max(2,id.length)*.64+.44);
   const font=badge?13:clamp(room,8,15);
   const dx=badge?Math.max(12,5+id.length*4):id.length*.315*font+.5,dy=badge?11:font*.5;
   const show=badge||room>=(eligible(lot)?6:6.8)&&x>-dx&&x<width+dx&&y>-dy&&y<height+dy&&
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
 function focus(ri=selected){
  const item=items.find(p=>p.lot.ri===ri&&eligible(p.lot));
  if(!item)return false;
  if(sheetOf(item.lot)!==sheet){sheet=sheetOf(item.lot);render(true);}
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
  const hadFocus=shapes.contains(document.activeElement);
  visible=items.filter(p=>sheetOf(p.lot)===sheet);
  matches=visible.filter(p=>eligible(p.lot));
  const chosen=matches.find(p=>p.lot.ri===selected);
  picker.value=sheet;
  tools.hidden=!visible.length;
  button('focus').disabled=!items.some(p=>p.lot.ri===selected&&eligible(p.lot));
  message.textContent=!visible.length?'No mapped lots':!matches.length?'No matching lots on this sheet':'';
  shapes.replaceChildren();labels.replaceChildren();
  box=visible.length?bounds(visible.flatMap(p=>p.lot.points)):null;
  if(!box){matrix=null;motion.reset();return;}
  // Street outlines are optional and must already be in this sheet's coordinates.
  for(const paths of new Set(visible.map(p=>p.lot.curbs))){
   if(Array.isArray(paths))for(const ps of paths)if(line(ps,2))mark(shapes,'polyline',{points:ps.join(' '),'aria-hidden':true});
  }
  const rank=p=>p===chosen?2:eligible(p.lot)?1:0;
  visible.sort((a,b)=>rank(a)-rank(b));
  for(const item of visible){
   const {lot,id}=item,active=eligible(lot),badge=item===chosen;
   const status=['available','reserved','sold'].includes(lot.status)?lot.status:'reserved';
   const attrs=active?{role:'button',tabindex:item===(chosen||matches[0])?0:-1,'aria-label':lot.name+', '+status,'aria-pressed':badge}:{'aria-hidden':true};
   item.shape=mark(shapes,'polygon',{...attrs,points:lot.points.join(' '),'data-sm-lot':lot.ri,'data-sm-state':active?status:'context'});
   // The selected layout is the only house shown. Never infer a default
   // house for another parcel or show an unverified projection.
   if(badge&&lot.footprint?.length&&lot.footprint.every(p=>line(p.points,3))){
    const home=mark(shapes,'g',{class:'sm-placement','aria-hidden':true,'pointer-events':'none'});
    for(const p of lot.footprint)mark(home,'polygon',{points:p.points.join(' '),'data-sm-part':p.kind});
   }
   const caption=item.caption=mark(labels,'g',{class:active?'sm-match':''});
   item.badge=badge;
   if(badge){
    const w=Math.max(24,10+id.length*8);
    mark(caption,'rect',{x:-w/2,y:-11,width:w,height:22,rx:11});
   }
   mark(caption,'text',{dy:'.35em','text-anchor':'middle'},id);
  }
  if(reset)fit();else draw();
  if(hadFocus)(chosen||matches[0])?.shape.focus({preventScroll:true});
 }
 function update(next={}){
  const previous=selected;
  if('selected' in next)selected=next.selected;
  if('lots' in next){lots=next.lots;items=lots.map(parcel).filter(Boolean);}
  const sheets=new Set(items.map(p=>sheetOf(p.lot)));
  const target=items.find(p=>eligible(p.lot)&&p.lot.ri===selected);
  const old=sheet;
  if(!sheets.has(sheet)||previous!==selected||next.focus){
   const preferred=target||items.find(p=>eligible(p.lot))||items[0];
   sheet=preferred?sheetOf(preferred.lot):'';
  }
  picker.hidden=sheets.size<2;
  picker.replaceChildren();
  for(const key of sheets){
   const rows=items.filter(p=>sheetOf(p.lot)===key);
   const name=rows[0].lot.code||'Sheet '+(Number(key)+1);
   picker.add(new Option(name+' · '+rows.filter(p=>eligible(p.lot)).length+' matching',key));
  }
  render(old!==sheet||!box);
  if(next.focus)focus();
  else if(previous!==selected)reveal(target);
 }
 picker.onchange=()=>{
  sheet=picker.value;render(true);
  if(matches.length&&!matches.some(p=>p.lot.ri===selected))onSelect(matches[0].lot.ri);
 };
 button('fit').onclick=fit;
 button('focus').onclick=()=>focus();
 button('zoomIn').onclick=()=>magnify(1.5);
 button('zoomOut').onclick=()=>magnify(1/1.5);
 const target=e=>matches.find(p=>p.shape===e.target);
 stage.addEventListener('click',e=>{
  const p=target(e);if(p)onSelect(p.lot.ri);
 });
 stage.addEventListener('keydown',e=>{
  const p=target(e);
  if(!p)return;
  if(e.key==='Enter'||e.key===' ')onSelect(p.lot.ri);
  else if(e.key==='Home')fit();
  else if(['+','=','-'].includes(e.key))magnify(e.key==='-'?1/1.5:1.5);
  else if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
   const step=['ArrowLeft','ArrowUp'].includes(e.key)?-1:1;
   const next=matches[(matches.indexOf(p)+step+matches.length)%matches.length];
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
 resize();observer.observe(stage);update({lots,selected});
 return {update,fit,focus,destroy(){observer.disconnect();motion.destroy();root.remove();}};
}
