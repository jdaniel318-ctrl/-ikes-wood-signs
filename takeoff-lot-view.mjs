import {analyze,trial,exportBalance,surfaceNames} from './takeoff-lot-balance.mjs?v=r42';
import {included,delta} from './takeoff-grade-model.mjs?v=r42';
import {bindProfile} from './takeoff-profile.mjs?v=r42';
const fmt=(x,d=0)=>x.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
const net=v=>Math.abs(v)<.5?'Balanced':fmt(Math.abs(v))+' CY '+(v>0?'fill':'cut');
const label=v=>Math.abs(v)<.5?'Balanced':fmt(Math.abs(v))+(v>0?' fill':' cut');
const tone=v=>v<0?'gb-minus':'gb-plus';
const dataLine=(label,v)=>'<span>'+label+'<b>'+v+'</b></span>';
const paths=pts=>new Path2D('M'+pts.map(p=>p.join(' ')).join('L')+'Z');
const phase=(g,z)=>z<0?'All streets':g.labels[z];
const panel=`
 <div class="gb-head"><h3>Where the dirt goes</h3><div class="lb-actions"><select aria-label="Review area" data-lb-area></select><button type="button" data-lb-export>Lot CSV</button></div></div>
 <p class="lb-summary"></p>
 <div class="lb-strip"></div>
 <div class="lb-focus">
  <div class="lb-plan">
   <div class="lb-canvas"><canvas aria-label="Parcel map with numbered lots. Choose a lot on this map or in the adjacent list."></canvas></div>
   <p class="lb-key"><i></i>Fill <i></i>Cut <i></i>Outside selection</p>
  </div>
  <div class="lb-card">
   <div class="lb-picker"><button type="button" aria-label="Previous lot" data-lb-step="-1">‹</button><select aria-label="Inspect lot" data-lb-pick></select><button type="button" aria-label="Next lot" data-lb-step="1">›</button></div>
   <div class="lb-detail" aria-live="polite"></div>
  </div>
 </div>
 <div class="lb-trial">
  <div class="gb-head"><h3>What if the lots needed less fill?</h3><span>Trial only</span></div>
  <div class="lb-inputs">
   <label>Apply to<select data-lb-target><option value="all">All lot portions in view</option><option value="top">Five highest net fills</option><option value="current">Selected lot only</option></select></label>
   <label>Less fill per cell<select data-lb-inches>${[0,1,2,3,4,5,6,9,12].map(n=>'<option value="'+n+'" '+(n===6?'selected':'')+'>'+n+' in</option>').join('')}</select></label>
   <label>Delivered $ / loose CY<input type="number" inputmode="decimal" step=".01" min="0" max="100000" placeholder="Optional rate" data-lb-rate></label>
  </div>
  <div class="lb-out" aria-live="polite"></div><p class="lb-which"></p>
  <p>Only the fill in numbered lots can decrease. The trial stops at existing ground, holds cut and hard surfaces fixed and keeps your stripping allowance. It leaves the estimate unchanged. A designer must check drainage, utility cover, pads, easements and tie-ins before changing grades.</p>
 </div>
 <details class="lb-all"><summary>Compare lots</summary><p>Sorted by net fill. Areas follow the original plan boundaries and include only the portion inside the comparison. A lot that spans street areas appears in each for its share only. Choose All streets for its combined quantity.</p>
 <div class="gb-scroll"><table><thead><tr><th>Lot</th><th>SF in view</th><th>Lot share</th><th>Existing · ft</th><th>Finish · ft</th><th>Net · CY</th></tr></thead><tbody></tbody></table></div></details>
 <details><summary>How the areas are counted</summary>
 <p>The 5 ft grid is divided at the pavement, walk and lot lines. Each piece inherits the cell’s grade pair. Only the covered part receives a pavement or sidewalk deduction. Other ground includes verges, intersections outside the paved footprint and remaining work areas. Street areas use proximity to pavement, which can differ from a lot’s address.</p>
 <p>Original plan geometry is fixed to this revision. Later manual lot edits and house placements do not change these limits. A blank lot means the grade grid does not cover it. Rounded rows can differ slightly from the total.</p>
 <div class="gb-links">${[3,4,5,8,9,10].map(n=>'<button type="button" data-source="'+n+'">Open C-'+n+'</button>').join('')}</div></details>`;
function graphic(el,g,select){
 const cv=el.querySelector('canvas'),c=cv.getContext('2d');
 const image=document.createElement('canvas');image.width=g.w;image.height=g.h;
 const ic=image.getContext('2d'),plots=Object.entries(g.lotShapes).map(([id,s])=>({id:+id,path:paths(s.p),...s})),streets=g.roads.map(paths);
 let data=null,key=null,left,top,scale;
 function draw(){
  const {width:w,height:h}=cv.getBoundingClientRect();
  if(!data||w<40||h<40)return;
  const r=Math.min(3,devicePixelRatio||1);cv.width=w*r;cv.height=h*r;c.scale(r,r);
  const [x,y,b,t]=data.bounds;
  scale=Math.min((w-24)/(b-x+1),(h-24)/(t-y+1));
  left=(w-(x+b+1)*scale)/2;top=(h-(y+t+1)*scale)/2;
  c.save();c.translate(left,top);c.scale(scale,scale);
  c.imageSmoothingEnabled=true;c.drawImage(image,0,0);
  c.lineJoin='round';
  c.lineWidth=1/scale;c.strokeStyle='#94a4ba';
  plots.forEach(p=>c.stroke(p.path));
  for(const p of streets){
   c.lineWidth=2.6/scale;c.strokeStyle='#ffffffd5';c.stroke(p);
   c.lineWidth=1.05/scale;c.strokeStyle='#263957';c.stroke(p);
  }
  const focus=plots.find(p=>p.id===key);
  if(focus){
   c.fillStyle='#405c9926';c.fill(focus.path);
   c.lineWidth=4/scale;c.strokeStyle='white';c.stroke(focus.path);
   c.lineWidth=2.6/scale;c.strokeStyle='#253977';c.stroke(focus.path);
  }
  c.restore();
  const occupied=[];
  c.textBaseline='middle';c.textAlign='center';
  for(const p of [focus,...plots.filter(p=>p!==focus)]){
   if(!p||!data.lots.has(p.id))continue;
   const active=key===p.id;
   const mid=data.centers[p.id]||p.center;
   const x=left+mid[0]*scale,y=top+mid[1]*scale;
   if(!active&&(x<9||x>w-9||y<9||y>h-9||occupied.some(([a,b])=>Math.hypot(x-a,y-b)<20)))continue;
   occupied.push([x,y]);
   c.font='bold '+(active?13:11)+'px Arial, sans-serif';
   c.beginPath();c.arc(x,y,active?12:9,0,Math.PI*2);c.fillStyle=active?'#253977':'#ffffffed';c.fill();c.fillStyle=active?'white':'#283954';c.fillText(p.id,x,y+.5);
  }
 }
 cv.onclick=e=>{
  const r=cv.getBoundingClientRect(),u=(e.clientX-r.left-left)/scale,v=(e.clientY-r.top-top)/scale;
  const near=Object.entries(data.centers).map(([id,[a,b]])=>[+id,Math.hypot(u-a,v-b)*scale]).sort((a,b)=>a[1]-b[1])[0];
  if(near&&near[1]<=11){select(near[0]);return;}
  c.save();c.resetTransform();const p=plots.find(p=>data.lots.has(p.id)&&c.isPointInPath(p.path,u,v));c.restore();
  if(p)select(p.id);
 };
 const ro=new ResizeObserver(draw);ro.observe(cv);
 return {disconnect:()=>ro.disconnect(),set(id){key=id;draw();},paint(d,settings,id){
   const pix=ic.createImageData(g.w,g.h),centers={};
   let x=g.w,y=g.h,b=0,t=0;
   for(let i=0;i<g.cells.length;i++){
    const cell=g.cells[i],[u,v]=cell,inside=(d.zone===-1||cell[6]===d.zone)&&included(cell,settings);
    const diff=delta(cell,settings),p=Math.min(1,Math.sqrt(Math.abs(diff)/5));
    const col=diff>=0?[1,103,116]:[192,79,23];
    const rgb=inside?col.map(z=>Math.round(246+(z-246)*p)):[216,223,234];
    pix.data.set([...rgb,255],(v*g.w+u)*4);
    if(!inside)continue;
    x=Math.min(x,u);b=Math.max(b,u);y=Math.min(y,v);t=Math.max(t,v);
    const bits=g.land[i],r=typeof bits==='number'?[bits,cell[4]]:bits;
    for(let j=0;j<r.length;j+=2)if(r[j]>0){
      const w=r[j+1],s=centers[r[j]]??=[0,0,0];
      s[0]+=(u+.5)*w;s[1]+=(v+.5)*w;s[2]+=w;
    }
   }
   for(const [id,s] of Object.entries(centers))centers[id]=[s[0]/s[2],s[1]/s[2]];
   ic.putImageData(pix,0,0);
   data={bounds:[x,y,b,t],centers,lots:new Set(d.byLot.map(s=>s.id))};key=id;draw();
 }};
}

const share=s=>s.area/s.full<.0005?'<0.1%':fmt(Math.min(100,s.area/s.full*100),1)+'%';
const money=n=>n.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0});
export function bindLots(el,profileSection,g,download){
 el.innerHTML=panel;
 const $=s=>el.querySelector(s),picker=$('[data-lb-pick]'),area=$('[data-lb-area]'),target=$('[data-lb-target]'),rate=$('[data-lb-rate]');
 const profile=bindProfile(profileSection,g);
 const art=graphic(el,g,id=>choose(id,true));
 let zone=1,selected=null,d,m,o;
 area.innerHTML=[-1,0,1,2,3,4].map(z=>'<option value="'+z+'">'+phase(g,z)+'</option>').join('');
 function simulate(){
  const top=target.value==='top',single=target.value==='current';
  const group=single?d.byLot.filter(s=>s.id===selected):top?d.byLot.filter(s=>s.net>0).slice(0,5):d.byLot;
  const depth=Number($('[data-lb-inches]').value),t=trial(o,m,group,depth);
  const showPrice=rate.value!==''&&rate.validity.valid;
  const scope=single||top?(group.length?'Lot'+(group.length>1?'s ':' ')+group.map(s=>s.id).join(', '):'No qualifying lots'):group.length+' lot portions';
  $('.lb-which').textContent=phase(g,zone)+' · '+scope+' · '+depth+' in maximum reduction.'+
   (rate.validity.valid?(showPrice?' Price applies to avoided imports only.':''):' Enter a valid nonnegative rate up to $100,000.');
  const haul=(v,count)=>fmt(v)+' loose CY<small>'+fmt(count)+' load'+(count===1?'':'s')+'</small>';
  $('.lb-out').innerHTML=dataLine('Less fill on site',fmt(t.reduction)+' CY<small>after compaction</small>')+
   dataLine('Bring in · site',haul(t.inLCY,t.inLoads))+dataLine('Haul off · site',haul(t.outLCY,t.outLoads))+
   dataLine('Fewer deliveries',haul(t.lessLoose,t.fewerLoads));
  if(showPrice)$('.lb-which').textContent+=' Estimated delivery cost avoided '+money(t.lessLoose*rate.valueAsNumber)+'.';
 }
 function choose(id,redraw){
  const s=d.byLot.find(x=>x.id===id);
  selected=s?.id??null;
  if(s)picker.value=s.id;
  $('.lb-detail').innerHTML=!s?'<p>No compared lot area here.</p>':
   '<div class="lb-net '+tone(s.net)+'">'+net(s.net)+'</div><p>'+fmt(s.area)+' SF · '+share(s)+' of Lot '+s.id+' in view</p>'+
   '<div class="lb-pair">'+dataLine('Avg. existing',fmt(s.existing,2)+' ft')+dataLine('Avg. finish',fmt(s.finish,2)+' ft')+'</div>'+
   '<p>'+fmt(s.deep)+' SF with 4 ft or more of fill.'+(s.sparse>.5?' Includes '+fmt(s.sparse)+' SF of edge or sparse data.':'')+'</p>'+
   (o.strip?'<p>Net fill includes '+fmt(o.strip,2)+' in of stripping. Average elevations follow the plan.</p>':'');
  for(const b of el.querySelectorAll('[data-lb-id]'))b.setAttribute('aria-pressed',Number(b.dataset.lbId)===selected);
  if(redraw)art.set(selected);
  simulate();
 }
 function refresh(settings,result){
  o=settings;m=result;d=analyze(g,o,m,zone);
  area.value=zone;
  const {scope,byLot,works}=d,balance=scope.fill-scope.cut;
  $('.lb-summary').innerHTML='<b>'+phase(g,zone)+' · '+net(balance)+'</b> over '+fmt(scope.area/43560,2)+' acres before soil losses. '+
    (zone===-1?'All compared areas combined.':'Each area follows the nearest pavement. Lot totals include only the part in this area.');
  $('.lb-strip').innerHTML=[3,1,2,0].map(i=>dataLine(surfaceNames[i],'<strong class="'+tone(works[i].net)+'">'+net(works[i].net)+'</strong>')).join('');
  picker.innerHTML=byLot.map(s=>'<option value="'+s.id+'">Lot '+s.id+'</option>').join('');
  for(const b of el.querySelectorAll('.lb-picker > *'))b.disabled=!byLot.length;
  $('.lb-all summary').textContent='Compare '+byLot.length+' lots by net fill';
  $('.lb-all tbody').innerHTML=byLot.map(s=>'<tr><th><button type="button" data-lb-id="'+s.id+'">Lot '+s.id+'</button></th><td>'+fmt(s.area)+'</td><td>'+share(s)+'</td><td>'+fmt(s.existing,2)+'</td><td>'+fmt(s.finish,2)+'</td><td class="'+tone(s.net)+'">'+label(s.net)+'</td></tr>').join('');
  choose(byLot.some(s=>s.id===selected)?selected:byLot[0]?.id,false);
  art.paint(d,o,selected);
  profile.show(zone);
 }
 function changeZone(z){
  if(z===zone)return;
  zone=z;selected=null;refresh(o,m);
 }
 el.oninput=e=>{e.stopPropagation();if(e.target===rate)simulate();};
 el.onchange=e=>{
  e.stopPropagation();
  if(e.target===area)changeZone(+area.value);
  else if(e.target===picker)choose(+picker.value,true);
  else simulate();
 };
 el.onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  const {lbStep,lbId,lbExport}=b.dataset;
  if(lbStep&&d.byLot.length){
   const ix=d.byLot.findIndex(x=>x.id===selected);
   choose(d.byLot[(ix+Number(lbStep)+d.byLot.length)%d.byLot.length].id,true);
  }
  if(lbId){choose(+lbId,true);$('.lb-focus').scrollIntoView({block:'center'});}
  if(lbExport!==undefined)download('Berkley-LotBalance-R42.csv',new Blob([exportBalance(g,o,m)],{type:'text/csv;charset=utf-8'}));
 };
 return {refresh,zone:changeZone,close(){art.disconnect();}};
}
