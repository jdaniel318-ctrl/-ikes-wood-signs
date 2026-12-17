// Controls alter the visible plan only. Prices always come from the same street
// allocations as the estimate, never from measuring rendered pixels.
const create=(tag,cls='',text='')=>{
 const el=document.createElement(tag);if(cls)el.className=cls;if(text)el.textContent=text;return el;
};
function button(title,action,cls='',label=title){
 const b=create('button',cls,title);b.type='button';b.setAttribute('aria-label',label);
 b.addEventListener('click',action);return b;
}
const layer=f=>f.category==='ramp'?'ramp':f.scope;
const amount=(v,u)=>Number.isFinite(v)?v.toLocaleString('en-US',{maximumFractionDigits:2,minimumFractionDigits:u==='EA'?0:2})+' '+u:'Pending';
const usd=c=>(c/100).toLocaleString('en-US',{style:'currency',currency:'USD'});
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
// Hit testing is in drawing coordinates with a fixed on-screen tap radius.
function near([x,y],f,r){
 const pts=f.points;
 if(f.kind==='point'||pts.length===1){
  return Math.min(...pts.map(([u,v])=>Math.hypot(x-u,y-v)))-.28*r;
 }
 const area=f.kind==='area';let distance=Infinity,inside=false;
 for(let i=area?0:1;i<pts.length;i++){
  const [u,v]=pts[i], [a,b]=pts[i?i-1:pts.length-1],dx=u-a,dy=v-b;
  const t=clamp(((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1),0,1);
  distance=Math.min(distance,Math.hypot(x-a-t*dx,y-b-t*dy));
  if(area&&(v>y)!==(b>y)&&x<a+dx*(y-b)/dy)inside=!inside;
 }
 return inside?0.12*r:distance;
}
const xy=e=>[e.clientX,e.clientY];
function gesture(points){
 const [[a,b],[x,y]=[a,b]]=points;
 return {x:(x+a)/2,y:(y+b)/2,d:Math.hypot(x-a,y-b)};
}
export function planExplorer(map,actions){
 const card=map.closest('.qa-mapcard'),heading=card.querySelector('header');
 const svg=map.querySelector('#qaOverlay'),img=map.querySelector('#qaSheet');
 const holder=create('div','qm-surface'),detailTile=create('div','qm-tile');
 holder.append(img,detailTile,svg);map.prepend(holder);
 let detailTimer=0,detailEpoch=0;
 function clearTile(){
  detailEpoch++;clearTimeout(detailTimer);detailTile.replaceChildren();detailTile.hidden=true;
 }
 // Once a zoom or pan settles, request just the visible portion at finer
 // resolution. The previous full sheet stays underneath until decoding ends.
 function refine(){
  const epoch=++detailEpoch;
  clearTimeout(detailTimer);
  if(!drawn||z<1.4||!state?.tile||!map.clientWidth||!map.clientHeight){clearTile();return}
  detailTimer=setTimeout(async()=>{
   if(detailEpoch!==epoch||!map.clientWidth||!map.clientHeight)return;
   const [x,y,w,h]=state.box,W=map.clientWidth,H=map.clientHeight;
   const scale=Math.min(W/w,H/h),rw=w*scale,rh=h*scale;
   const cx=w/2-dx*W/(scale*z),cy=h/2-dy*H/(scale*z);
   const u=Math.max(0,Math.floor(cx-.56*W/(scale*z))),v=Math.max(0,Math.floor(cy-.56*H/(scale*z)));
   const cw=Math.min(w,Math.ceil(cx+.56*W/(scale*z)))-u,ch=Math.min(h,Math.ceil(cy+.56*H/(scale*z)))-v;
   if(cw<=0||ch<=0||Math.min(2.3,1500/cw,1300/ch)<=1.1*Math.min(2.3,1500/w,1300/h)){clearTile();return}
   try{
    const result=await state.tile([x+u,y+v,cw,ch]);if(detailEpoch!==epoch)return;
    const detail=new Image();detail.alt='';detail.src=result.src;await detail.decode();if(detailEpoch!==epoch)return;
    Object.assign(detailTile.style,{left:((W-rw)/2+u*scale)+'px',top:((H-rh)/2+v*scale)+'px',width:cw*scale+'px',height:ch*scale+'px'});
    detailTile.replaceChildren(detail);detailTile.hidden=false;
   }catch{/* The fitted source remains visible. */}
  },320);
 }
 const bar=create('div','qm-controls'),footer=create('div','qm-facts');
 const street=create('select'),scope=create('select'),feature=create('select');
 street.setAttribute('aria-label','Filter map and quantities by street');
 scope.setAttribute('aria-label','Quantity to display');
 feature.setAttribute('aria-label','Inspect a map feature');
 footer.hidden=true;footer.setAttribute('aria-live','polite');
 const dlg=create('dialog','qm-screen');
 dlg.setAttribute('aria-label','Full screen quantity plan');
 card.after(dlg);
 const expand=button('Full screen',()=>dlg.open?exit():enter(),'qm-expand');
 heading.append(expand);
 const out=button('−',()=>zoom(1/1.45),'qm-step','Zoom out'),plus=button('+',()=>zoom(1.45),'qm-step','Zoom in');
 const home=button('Fit',()=>view(1,0,0),'qm-fit','Reset zoom and pan');
 const zoomTools=create('div','qm-zoom');zoomTools.append(out,home,plus);
 const choose=create('div','qm-choose');choose.append(scope,street,feature);
 bar.append(choose,zoomTools);map.before(bar);map.after(footer);
 let state=null,entries=[],z=1,dx=0,dy=0,picked=-1,session='',drawn=false;
 const pointers=new Map(),off=new Set();
 let start=null,moved=false,frame=0;
 function restore(){
  if(card.parentNode!==dlg)return;
  dlg.before(card);expand.textContent='Full screen';expand.setAttribute('aria-label',expand.textContent);
  expand.focus({preventScroll:true});adapt();
 }
 function exit(){if(dlg.open)dlg.close();restore();}
 function enter(){
  dlg.append(card);expand.textContent='Done';expand.setAttribute('aria-label','Close full screen');
  dlg.showModal();expand.focus({preventScroll:true});adapt();
 }
 dlg.addEventListener('close',()=>{if(!dlg.open)restore()});
 const clear=()=>{
  pointers.clear();start=null;moved=false;
 };
 function view(scale,x,y){
  const old=z;
  z=clamp(scale,1,9);
  let maxX=(z-1)/2,maxY=maxX;
  if(state?.box&&map.clientWidth&&map.clientHeight){
   const ratio=state.box[2]/state.box[3]*map.clientHeight/map.clientWidth;
   maxX=Math.max(0,(z*Math.min(1,ratio)-1)/2);
   maxY=Math.max(0,(z*Math.min(1,1/ratio)-1)/2);
  }
  dx=clamp(x,-maxX,maxX);dy=clamp(y,-maxY,maxY);
  holder.style.transform='translate('+dx*100+'%,'+dy*100+'%) scale('+z+')';
  map.classList.toggle('qm-pannable',z>1);
  home.textContent=z===1?'Fit':Math.round(z*100)+'%';
  out.disabled=!drawn||z<=1;plus.disabled=!drawn||z>=9;home.disabled=!drawn;
  if(z!==old)adaptStrokes();
  refine();
 }
 function adaptStrokes(){
  if(!state?.box||!drawn||!map.clientWidth||!map.clientHeight)return;
  const pixel=Math.max(state.box[2]/map.clientWidth,state.box[3]/map.clientHeight);
  const factor=Math.pow(z,.7);
  for(const n of svg.children){
   if(n.localName==='circle')n.setAttribute('r',4.5*pixel/factor);
   n.setAttribute('stroke-width',((+n.dataset.pick===picked?4:n.localName==='polygon'?1.4:n.localName==='circle'?1:2.4)/factor).toFixed(2));
  }
 }
 function adapt(){
  clearTile();
  cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{view(z,dx,dy);adaptStrokes()});
 }
 new ResizeObserver(adapt).observe(map);
 new MutationObserver(()=>{
  if(dlg.open&&(document.body.dataset.acornPage!=='quantity'||card.closest('[hidden]')))exit();
 }).observe(document.body,{attributes:true,subtree:true,attributeFilter:['hidden','data-acorn-page']});
 function zoom(factor,x=0,y=0){
  const target=clamp(z*factor,1,9);
  view(target,x-(x-dx)*target/z,y-(y-dy)*target/z);
 }
 map.tabIndex=0;map.setAttribute('role','group');
 map.setAttribute('aria-label','Plan viewer. Tap a trace to inspect it. Use plus or minus to zoom and arrow keys to pan.');
 map.addEventListener('keydown',e=>{
  const step=.13;
  const fn={'+':()=>zoom(1.45),'=':()=>zoom(1.45),'-':()=>zoom(1/1.45),'0':()=>view(1,0,0),
   ArrowLeft:()=>view(z,dx+step,dy),ArrowRight:()=>view(z,dx-step,dy),ArrowUp:()=>view(z,dx,dy+step),ArrowDown:()=>view(z,dx,dy-step)};
  if(!drawn||e.metaKey||e.ctrlKey||!Object.hasOwn(fn,e.key))return;
  e.preventDefault();fn[e.key]();
 });
 map.addEventListener('wheel',e=>{
  if(!drawn||(!dlg.open&&!e.ctrlKey))return;
  e.preventDefault();const b=map.getBoundingClientRect();
  zoom(Math.exp(-.002*e.deltaY),(e.clientX-b.left)/b.width-.5,(e.clientY-b.top)/b.height-.5);
 },{passive:false});
 map.addEventListener('pointerdown',e=>{
  if(!drawn||e.button!==0)return;
  if(!pointers.size)start=xy(e);
  pointers.set(e.pointerId,xy(e));
  if(pointers.size>1)moved=true;
  if(map.hasPointerCapture&&!map.hasPointerCapture(e.pointerId)&&e.isTrusted)map.setPointerCapture(e.pointerId);
 });
 map.addEventListener('pointermove',e=>{
  if(!pointers.has(e.pointerId)||!start)return;
  if(!moved&&Math.hypot(e.clientX-start[0],e.clientY-start[1])<5)return;
  moved=true;const before=gesture(pointers.values());pointers.set(e.pointerId,xy(e));
  const after=gesture(pointers.values()),rect=map.getBoundingClientRect();
  const u=(before.x-rect.left)/rect.width-.5,v=(before.y-rect.top)/rect.height-.5;
  const target=before.d>1?clamp(z*after.d/before.d,1,9):z;
  view(target,u-(u-dx)*target/z+(after.x-before.x)/rect.width,v-(v-dy)*target/z+(after.y-before.y)/rect.height);
 });
 map.addEventListener('pointercancel',clear);
 map.addEventListener('lostpointercapture',e=>{if(pointers.has(e.pointerId))clear()});
 map.addEventListener('pointerup',e=>{
  if(!pointers.delete(e.pointerId)||pointers.size)return;
  if(!moved&&drawn){
   const matrix=svg.getScreenCTM();
   if(matrix){
    const {x,y}=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
    const r=(e.pointerType==='touch'?19:12)/Math.hypot(matrix.a,matrix.b);
    let hit=-1,min=r;
    entries.forEach((f,i)=>{
     if(off.has(layer(f)))return;
     const d=near([x,y],f,r);
     if(d<min){min=d;hit=i}
    });
    inspect(hit);
   }
  }
  clear();
 });
 street.onchange=()=>actions.street(street.value);
 scope.onchange=()=>actions.scope(scope.value);
 feature.onchange=()=>inspect(+feature.value,true);
 function describe(f){
  const {books,labels,sheet,unitName,sections}=state;
  const b=books[f.scope],pipe=f.id!=null?b.pipes.find(p=>String(p.id)===String(f.id)):null;
  const name=layer(f),title=labels[name]+(pipe?' · '+pipe.id:'');
  let detail='';
  if(pipe)detail=amount(pipe.lf,'LF')+' · '+(pipe.material.includes('HERCP')?'':pipe.size+'″ ')+pipe.material+' · '+pipe.status;
  else if(f.allocated!=null)detail=f.size+'″ PVC · '+amount(f.allocated,'LF')+' allocated';
  else if(name==='ramp')detail=(f.streets||[f.street]).join(' / ')+' · counted once';
  else if(f.value!=null)detail=amount(f.value,b.unit);
  else if(name==='walk'&&f.walkLF!=null)detail=amount(f.walkLF,'LF');
  if(f.turnaroundSF)detail+=' · '+amount(f.turnaroundSF,'SF')+' provisional turnaround';
  if(name==='pave'){
   const s=sections?.find(r=>r[0]===f.street);
   if(s?.[2]?.depths)detail+=' · '+s[2].depths.join(' / ')+' in surface, base, stone'+(s[3]==='Provisional'?' (provisional)':'');
  }
  const source=f.page?'C-'+f.page:f.s?unitName(f.s):sheet;
  return {title,detail,source,pipe,b};
 }
 function streetPrice(street,scope){
  const parts=state.pricing().items.filter(v=>scope==='home'||v.scope===scope).flatMap(v=>v.parts.filter(p=>p.street===street));
  const paid=parts.filter(p=>p.cents!=null);
  if(!paid.length)return parts.length?'No separate price':'Street pricing pending';
  const cents=paid.reduce((t,p)=>t+p.cents,0),flagged=paid.reduce((t,p)=>t+(p.flag?p.cents:0),0);
  return usd(cents)+' priced on street'+(flagged?' · '+usd(flagged)+' flagged within that amount':'');
 }
 function streetSummary(){
  const {scope:k,selected:name,books,scopes}=state;
  if(!name)return;
  const b=books[k],row=b?.rows.get(name);
  const info=create('div','qm-copy');
  info.append(create('strong','',row?scopes[k]+' · '+amount(row.qty,b.unit):'All priced scopes on '+name));
  info.append(create('span','qm-price',streetPrice(name,k)));
  const commands=create('div','qm-actions');
  if(b?.checks.some(c=>!c.street||c.street===name))
   commands.append(button('Review flags',()=>{exit();actions.flags(k,name)},'qm-flag'));
  commands.append(button('All streets',()=>actions.street('')));
  footer.append(info,commands);footer.hidden=false;
 }
 function inspect(i,center=false){
  picked=i;feature.value=String(i);
  for(const node of svg.children){
   const hidden=off.has(node.dataset.quantity);
   node.style.display=hidden?'none':'';
   node.style.opacity=i===-1||Number(node.dataset.pick)===i?'1':'.35';
  }
  adaptStrokes();footer.replaceChildren();footer.hidden=i===-1;
  const f=entries[i];if(!f){streetSummary();return;}
  const {title,detail,source,pipe,b}=describe(f);
  const row=b.rows.get(f.street),streetTotal=row?amount(row.qty,b.unit):null;
  const info=create('div','qm-copy');
  info.append(create('strong','',[f.street,title].filter(Boolean).join(' · ')),create('span','',[detail,source].filter(Boolean).join(' · ')));
  const facts=[];
  if(streetTotal)facts.push('Street total '+streetTotal);
  if(f.street)facts.push(streetPrice(f.street,f.scope));
  if(facts.length)info.append(create('span','qm-price',facts.join(' · ')));
  const commands=create('div','qm-actions');
  if(pipe)commands.append(button('Compare run '+pipe.id,()=>{exit();actions.compare(f.scope,pipe.id)},'qm-primary'));
  const flags=b.checks.filter(c=>(!c.street||c.street===f.street)&&(!c.id||c.id===pipe?.id));
  if(flags.length&&!pipe)commands.append(button('Review flags',()=>{exit();actions.flags(f.scope,f.street)},'qm-flag'));
  if(row&&state.selected!==f.street)commands.append(button('Focus street',()=>actions.street(f.street)));
  commands.append(button('×',()=>inspect(-1),'qm-dismiss','Dismiss feature details'));
  footer.append(info,commands);
  if(center&&state.box){
   const [x,y,w,h]=state.box,px=f.points.map(p=>p[0]),py=f.points.map(p=>p[1]);
   const X=Math.min(...px),Y=Math.min(...py),W=Math.max(...px)-X,H=Math.max(...py)-Y;
   const zoom=clamp(.72*Math.min(w/(W||1),h/(H||1)),1,5),ratio=Math.min(map.clientWidth/w,map.clientHeight/h);
   view(zoom,zoom*(x+w/2-X-W/2)*ratio/map.clientWidth,zoom*(y+h/2-Y-H/2)*ratio/map.clientHeight);
  }
 }
 function options(){
  feature.replaceChildren(new Option('Inspect a trace','-1'));
  entries.forEach((f,i)=>{
   if(off.has(layer(f)))return;
   const {title,detail,pipe}=describe(f);
   const label=pipe?(state.scope==='home'?state.scopes[f.scope]+' ':'')+'Run '+pipe.id:title;
   feature.append(new Option([label,f.street,detail].filter(Boolean).join(' · '),i));
  });
  feature.disabled=!drawn||feature.options.length<2;
 }
 function begin(data){
  state=data;entries=data.entries;clear();drawn=false;
  if(session!==data.session){session=data.session;z=1;dx=dy=0}
  if(data.scope!==scope.value)off.clear();
  street.replaceChildren(new Option('All streets',''),...data.streets.map(v=>new Option(v,v)));
  street.value=data.selected;street.disabled=data.streets.length===0;
  scope.replaceChildren(...Object.entries(data.scopes).map(([k,v])=>new Option(v,k)));scope.value=data.scope;
  const legend=card.querySelector('#qaKey');
  if(entries.length)legend.replaceChildren();
  for(const name of new Set(entries.map(layer))){
   const dot=create('i');dot.style.backgroundColor=data.colors[name];
   if(name==='ramp'||name==='storm')dot.dataset.point='';
   const b=button(data.labels[name],()=>{
    if(off.has(name))off.delete(name);else off.add(name);
    b.setAttribute('aria-pressed',String(!off.has(name)));options();inspect(-1);
   },'qm-layer');
   b.prepend(dot);b.dataset.layer=name;b.setAttribute('aria-pressed',String(!off.has(name)));legend.append(b);
  }
  if(entries.some(f=>f.turnaroundSF))legend.append(create('span','qm-bulb','Dashed · provisional turnaround'));
  options();inspect(-1);view(z,dx,dy);
 }
 function paint(viewBox){
  state.box=viewBox;drawn=true;
  feature.disabled=feature.options.length<2;view(z,dx,dy);inspect(-1);
 }
 function reset(){exit();clearTile();clear();state=null;off.clear();session='';drawn=false;entries=[]}
 return {begin,paint,reset,exit};
}
