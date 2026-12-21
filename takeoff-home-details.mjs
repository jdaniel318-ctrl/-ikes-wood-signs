// Classification affects the drawing, never the fitted rings or the takeoff.
// A section is identified in foundation order, not by its position on screen.
// The optional porch is separate from any permanent projections.
import {drawingPreview} from './takeoff-drawing-preview.mjs?v=r71a';
const labels=new Map([['enclosed','Enclosed room'],['patio','Open patio'],['covered','Covered porch'],['entry','Entry step']]);
const colors={body:'#405673',garage:'#c0d3e2',porch:'#bb7440',entry:'#cfcabb',patio:'#dcc29f',covered:'#bb7440',enclosed:'#405673'};
const esc=t=>String(t??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function box(points){
 const x=points.map(p=>p[0]),y=points.map(p=>p[1]);
 const l=Math.min(...x),t=Math.min(...y),r=Math.max(...x),b=Math.max(...y);
 return {l,t,r,b,w:r-l,d:b-t,x:(l+r)/2,y:(t+b)/2};
}
export function detailsFor(project,a){
 const q=a.q,parts=q.parts,extra=parts.filter(p=>p.kind==='extra');
 const model=project.customFits?.models?.find(m=>'plan.'+m.id===a.key);
 const source=model?.model||a.candidate?.model;
 const signature=JSON.stringify([a.key,source?.name,source?.foundationType,source?.doorWidth,
  source?.parts?.map(({kind,x,y,w,d})=>[kind,x,y,w,d]),model?.file,model?.page]);
 const stored=project.homeDrawingDetails?.[a.key];
 const saved=stored?.version===1&&stored.signature===signature&&Array.isArray(stored.finishes)&&stored.finishes.length===extra.length;
 const main=box(parts.find(p=>p.kind==='body').points);
 const sections=extra.map((part,i)=>{
  const r=box(part.points);
  // Only a section on the existing measured entry path can default to a stoop.
  const atDoor=q.entrySource==='Front stoop'&&q.entry&&q.entry[0]>=r.l-.001&&q.entry[0]<=r.r+.001&&Math.abs(q.entry[1]-r.b)<.001&&r.b>main.b;
  const finish=saved&&labels.has(stored.finishes[i])?stored.finishes[i]:
   atDoor&&r.d<=6.01&&r.w<=12.01?'entry':'';
  const side=r.t<main.t-.01?'Rear':r.b>main.b+.01?'Front':r.x<main.x?'Left':'Right';
  return {part,r,side,finish};
 });
 let index=0;
 const shapes=parts.map(({kind,points})=>kind==='extra'?{kind,points,finish:sections[index++].finish}:{kind,points});
 return {model,signature,sections,shapes,ready:sections.every(s=>s.finish)};
}

function projectionMap(parts,focus){
 const bounds=box(parts.flatMap(p=>p.points));
 const scale=Math.min(268/bounds.w,308/bounds.d);
 const px=x=>160+(x-bounds.x)*scale,py=y=>172+(y-bounds.y)*scale;
 const pt=([x,y])=>px(x)+','+py(y);
 const body=parts.find(p=>p.kind==='body');
 const bases=[body,...parts.filter(p=>p!==body)];
 const badges=[],extra=parts.filter(p=>p.kind==='extra');
 let svg='<svg viewBox="0 0 320 362" role="img" aria-label="Selected foundation with numbered sections, street at bottom">';
 for(const p of bases){
  const r=box(p.points),i=extra.indexOf(p),picked=i>=0&&i===focus,fill=colors[p.finish||p.kind]||'#ffe6a8';
  svg+='<polygon points="'+p.points.map(pt).join(' ')+'" fill="'+fill+'" stroke="'+(picked?'#2748c1':'#2d4a62')+'" stroke-width="'+(picked?3:1.3)+'"/>';
  if(i>=0){
   const x=px(r.x),y=py(r.y);
   badges.push('<circle cx="'+x+'" cy="'+y+'" r="11" fill="'+(picked?'#304eb6':'#fff')+'" stroke="#334d96" stroke-width="1.4"/><text x="'+x+'" y="'+(y+4.5)+'" text-anchor="middle" font-size="13" font-weight="700" fill="'+(picked?'#fff':'#334d96')+'">'+(i+1)+'</text>');
  }else if(r.w*scale>46&&r.d*scale>18&&p.kind!=='body'){
   svg+='<text x="'+px(r.x)+'" y="'+(py(r.y)+4)+'" font-size="12" text-anchor="middle" font-weight="650" fill="'+(p.kind==='garage'?'#213858':'#fff')+'">'+(p.kind==='garage'?'Garage':'Porch')+'</text>';
  }
 }
 return svg+badges.join('')+'<path d="M20 340H300" stroke="#becbdd"/><text x="160" y="357" font-size="12" text-anchor="middle" fill="#475c73">Street</text></svg>';
}
export function editDrawing({project,a,host,showModal,valid,back,done,preview}){
 const details=detailsFor(project,a),{sections,shapes,model,signature}=details;
 if(!sections.length||!valid())return;
 const source=Number.isInteger(model?.file)&&project.foundationFiles?.[model.file];
 const choices=[['','Choose a type'],...labels.entries()].map(([v,t])=>'<option value="'+v+'">'+t+'</option>').join('');
 const fmt=n=>n.toLocaleString('en-US',{maximumFractionDigits:2});
 const page=model?.page||1;
 const d=showModal('hd-dialog','Check drawing',`
 <div class="hd-content">
  <div class="hd-sketch"><div data-hd="drawing"></div></div>
  <div class="hd-fields">
   <h3>${esc(a.plan)}</h3><p>${esc(a.garage)} · ${a.porch?'With optional porch':'Without optional porch'}</p>
   <p>Match each numbered section to the foundation plan. The garage and any optional porch are already drawn.</p>
   ${source?'<button data-hd="source">View foundation PDF · Page '+esc(page)+'</button>':''}
   ${sections.map(({side,r},i)=>`<label><span><b>${i+1}</b> ${side} · ${fmt(r.w)} × ${fmt(r.d)} ft</span><select data-hd-part="${i}">${choices}</select></label>`).join('')}
   <p class="hd-note">These details apply to this plan across ${esc(project.name||'this community')}, including reversed layouts. Measurements, estimates and sales approvals stay the same.</p>
   <p role="status"></p>
  </div>
 </div>
 <div class="hd-footer"><button data-hd="back">Back</button><button class="lq-primary" data-hd="save" disabled>${preview?'Save & preview PDF':'Save drawing details'}</button></div>`);
 const get=k=>d.querySelector('[data-hd="'+k+'"]');
 const note=d.querySelector('[role=status]'),save=get('save');
 const controls=Array.from(d.querySelectorAll('select'));
 const active=()=>valid()&&d.open&&save.isConnected;
 const refresh=i=>{
  const extra=shapes.filter(s=>s.kind==='extra');
  controls.forEach((el,j)=>{extra[j].finish=el.value;});
  get('drawing').innerHTML=projectionMap(shapes,i);
  save.disabled=controls.some(el=>!labels.has(el.value));
 };
 controls.forEach((el,i)=>{
  el.value=sections[i].finish;
  el.onfocus=el.onchange=()=>refresh(i);
 });
 refresh(Math.max(0,sections.findIndex(p=>!p.finish)));
 get('back').onclick=back;
 if(source)get('source').onclick=async e=>{
  const button=e.currentTarget;button.disabled=true;note.textContent='Opening the foundation plan…';
  try{
   const blob=await host.source(source);
   if(!active())return;
   note.textContent='';
   drawingPreview(blob,source.name||'Foundation.pdf',button,active,page);
  }catch{if(active())note.textContent='Could not open the foundation PDF. Check the original plan before saving.';}
  finally{button.disabled=false;}
 };
 save.onclick=()=>{
  if(!active())return;
  const finishes=controls.map(el=>el.value);
  if(finishes.some(v=>!labels.has(v)))return;
  if(detailsFor(project,a).signature!==signature){
   note.textContent='The foundation changed. Reopen the lot and check this drawing again.';return;
  }
  const existing=project.homeDrawingDetails;
  project.homeDrawingDetails={...(existing&&typeof existing==='object'&&!Array.isArray(existing)?existing:{}),
   [a.key]:{version:1,signature,finishes}};
  host.modified();done();
 };
}
