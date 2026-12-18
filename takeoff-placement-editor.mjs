import {resizeBox,typedSize,trialHome,sameSize} from './takeoff-custom-size.mjs?v=r42';
import {turnAtFront} from './takeoff-yard-turns.mjs?v=yardsense18';
export {turnAtFront};
import {lotFocus} from './takeoff-lot-focus.mjs?v=steady26';
import {lotTouch} from './takeoff-lot-touch.mjs?v=r42';
import {placementEntry,confirmApproval,setApproval} from './takeoff-fit-models.mjs?v=r42';
import {frontClearance,findPlacement} from './takeoff-setbacks.mjs?v=lotgauge13';

const $=id=>document.getElementById(id);
const clone=h=>({...h,center:[...h.center]});
const same=(a,b)=>sameSize(a,b)&&a.angle===b.angle&&a.center.every((v,i)=>v===b.center[i]);

export function placementEditor({svg,models,context,position,redraw,controls,commit,say,available,getZoom,setZoom,fitLot,syncPlan}){
  let draft=null,drag=null,history=[],frame=0,suppressClick=false;
  const panel=$('placementEditor'),toolbar=$('gaugeTools');
  const sizing=()=>!!draft?.sizing;
  const custom=()=>!!draft&&(draft.created||draft.custom||!sameSize(draft.start,draft.home));
  const label=()=>custom()?'Custom':draft.label;
  const focus=$('lotFocus'),sizePanel=$('customPanel');
  const width=$('customWidth'),depth=$('customDepth'),note=$('customMessage');
  let typing=null,comparing=false;
  const original=$('showOriginal');
  function compare(on){
    if(on===comparing||!draft)return;
    if(on&&(draft.created||!changed()||gestures.busy()))return;
    comparing=on;
    original.setAttribute('aria-pressed',String(on));
    focus.classList.toggle('lot-before',on);
    const h=on?draft.start:draft.home;
    $('focusHouse').textContent=(on?'Original · '+draft.label:label())+' · '+h.width+' × '+h.depth+' ft';
    $('keepPlacement').disabled=on||!entry().fits||!changed()||!!typing?.invalid;
    redraw();
  }
  original.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0)return;
    e.preventDefault();document.activeElement?.blur();
    original.setPointerCapture(e.pointerId);compare(true);
  });
  original.oncontextmenu=e=>e.preventDefault();
  for(const type of ['pointerup','pointercancel','lostpointercapture','blur'])
    original.addEventListener(type,()=>compare(false));
  original.onkeydown=e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();compare(true);}};
  original.onkeyup=e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();compare(false);}};
  window.addEventListener('blur',()=>compare(false));
  document.addEventListener('visibilitychange',()=>{if(document.hidden)compare(false);});
  function notice(msg=''){note.textContent=msg;note.hidden=!msg;}
  function changed(){return draft&&(draft.created||!same(draft.home,draft.start));}
  const screen=lotFocus({getZoom,setZoom,fitLot,syncPlan,onCancel:cancel});
  const gestures=lotTouch({
    view:$('view'),active:()=>!!draft&&!comparing&&$('lotFocus').open,home:()=>clone(draft.home),
    geometry:()=>svg.querySelector('[data-gauge-house]'),
    toSheet:p=>position({clientX:p.x,clientY:p.y}),screen,getZoom,rotated,
    sizing,
    beforeTouch(){if(focus.contains(document.activeElement)&&document.activeElement.matches('input,select'))document.activeElement.blur();},
    sizeChange:(base,from,to,grip)=>resizeBox(base,draft.scale,from,to,grip,Number($('customStep').value)),
    preview(next){
      notice();
      if(!next){holdWarning();return;}
      if(!same(next,draft.home)){draft.home=next;render();redraw();}
    },
    finish(original,canceled){
      if(!draft)return;
      if(canceled)draft.home=original;
      else if(!same(original,draft.home))history.push(original);
      render();redraw();
    }
  });
  const saveNote=$('placementSaveStatus'),accountStatus=$('saveStatus');
  let savedLot=null;
  function updateSaveNote(){
    if(saveNote.hidden)return;
    saveNote.textContent=accountStatus.textContent;
    saveNote.dataset.warning=String(accountStatus.parentElement.dataset.state==='warning');
  }
  new MutationObserver(updateSaveNote).observe(accountStatus,{childList:true});
  const entry=()=>placementEntry(draft.yards,draft.scale,draft.home,custom()?null:draft.id,label());
  function render(){
    panel.hidden=!draft;svg.classList.toggle('adjusting-house',!!draft);
    if(!draft)return;
    $('useAutomatic').hidden=true;
    const e=entry(),tag=frontClearance(e.frontMargin);
    const h=draft.home;
    focus.dataset.mode=sizing()?'size':'move';
    $('customMode').setAttribute('aria-pressed',String(sizing()));
    $('moveMode').setAttribute('aria-pressed',String(!sizing()));
    sizePanel.hidden=!sizing();
    $('focusHouse').textContent=label()+' · '+h.width+' × '+h.depth+' ft';
    $('customArea').textContent=(h.width*h.depth).toLocaleString('en-US',{maximumFractionDigits:2})+' SF';
    for(const [input,value] of [[width,h.width],[depth,h.depth]])if(typing?.input!==input)input.value=value;
    $('customSeed').hidden=!draft.created;
    original.hidden=draft.created||!changed();
    $('touchGuide').querySelector('p').textContent=sizing()?
     'Drag a corner to resize both sides or an edge to change one. Drag inside to move. Pinch to zoom. Typed depth extends away from the frontage.':
     'Drag the box to move it. Drag the round arrow or twist over the house to turn it. Pinch to zoom.';
    $('editDegrees').value=Number(draft.home.angle.toFixed(2));
    $('undoAdjustment').disabled=!history.length;
    const btn=$('keepPlacement');btn.disabled=!e.fits||!changed()||!!typing?.invalid;
    btn.textContent=e.status==='pending'?'Approve and save…':custom()?'Save custom size':'Save placement';
    let message;
    if(!e.fits){
      const miss=-e.margin;
      message=!e.inLot?'The footprint crosses the property line.':e.role+' setback crossed by '+(miss<.005?'less than 0.01':miss.toFixed(2))+' ft.';
    }
    else if(e.status==='pending'){
      const under=Object.entries(e.margins).filter(([role,v])=>v<(role==='Front'?.5:1)-1e-10).sort((a,b)=>a[1]-b[1]);
      const [key,gap]=under[0]||['Front',e.frontMargin];
      const limit=key==='Front'?.5:1;
      message=under.length?key+' buffer '+(gap>=limit-.005?'under '+limit.toFixed(2):Math.max(0,gap).toFixed(2))+' ft · '+limit+' ft preferred':tag.label;
    }
    else message=tag.label+(e.status==='approved'?' · Approved placement':'');
    const feedback=$('fitLabel');
    feedback.textContent=e.fits?(e.status==='pending'?'Approval needed':'Inside buildable area'):'Outside buildable area';
    feedback.parentElement.dataset.state=e.fits?(e.status==='pending'?'tight':'inside'):'outside';
    const out=$('adjustmentNote');if(out.textContent!==message)out.textContent=message;out.dataset.warning=String(!e.fits||e.status==='pending'||tag.low);
  }
  function clear(){
    compare(false);typing=null;gestures.cancel();
    if(frame){cancelAnimationFrame(frame);frame=0;}
    if(drag&&svg.hasPointerCapture?.(drag.pointer))svg.releasePointerCapture(drag.pointer);
    drag=null;draft=null;history=[];render();screen.close();
  }
  function update(){
    if(frame)return;
    frame=requestAnimationFrame(()=>{frame=0;render();redraw();});
  }
  function begin(asSize=false){
    const c=context();if(!c?.yards||!available()||(!c.home&&!asSize))return false;
    const initial=c.home||trialHome(c.yards,c.scale,models());
    draft={...c,context:c,sizing:asSize,created:!c.home,start:clone(initial),home:clone(initial)};
    typing=null;notice();
    $('holdFrontOnTurn').checked=false;
    $('touchGuide').open=false;
    history=[];controls();render();redraw();return true;
  }
  function change(transform){
    if(!draft||gestures.busy())return;
    notice();const next=transform(clone(draft.home));
    if(same(next,draft.home))return;
    history.push(clone(draft.home));draft.home=next;render();redraw();
  }
  function rotate(value){return ((value+180)%360+360)%360-180;}
  function open(asSize){
    if(draft||!begin(asSize))return;
    screen.open(draft);render();redraw();panel.scrollTop=0;
  }
  $('adjustHouse').onclick=()=>open(false);
  $('lsCustom').onclick=()=>open(true);
  function setMode(size){
    if(!draft||gestures.busy())return;
    draft.sizing=size;notice();render();redraw();panel.scrollTop=0;
  }
  $('customMode').onclick=()=>setMode(true);
  $('moveMode').onclick=()=>setMode(false);
  // A whole edit, including several key presses, is one undo operation.
  for(const input of [width,depth]){
    input.oninput=()=>{
      if(!draft||!sizing()||gestures.busy())return;
      if(!typing)typing={input,base:clone(draft.home)};
      const n=input.valueAsNumber;
      typing.invalid=!Number.isFinite(n)||n<=0||!input.validity.valid;
      input.setAttribute('aria-invalid',String(typing.invalid));
      if(typing.invalid){notice('Enter positive feet with up to two decimal places.');$('keepPlacement').disabled=true;return;}
      const base=typing.base;
      draft.home=typedSize(base,draft.yards,draft.scale,input===width?n:base.width,input===depth?n:base.depth);
      notice();render();redraw();
    };
    input.onblur=()=>{
      if(!draft||!typing||input!==typing.input)return;
      if(typing.invalid){draft.home=typing.base;notice('Invalid size. Previous dimension restored.');}
      else if(!same(typing.base,draft.home))history.push(typing.base);
      typing=null;input.removeAttribute('aria-invalid');render();redraw();
    };
    input.onkeydown=e=>{
      if(e.key==='Enter'){e.preventDefault();input.blur();}
      if(e.key==='Escape'&&typing){e.preventDefault();draft.home=typing.base;typing=null;input.removeAttribute('aria-invalid');notice();input.blur();render();redraw();}
    };
  }
  $('sizeSteps').onclick=e=>{
    const step=e.target.closest('[data-step-ft]');if(!step)return;
    $('customStep').value=step.dataset.stepFt;
    for(const b of $('sizeSteps').children)b.setAttribute('aria-pressed',String(b===step));
  };
  $('customFind').onclick=()=>{
    if(!draft||gestures.busy())return;
    const {width,depth,angle}=draft.home;
    const next=findPlacement(draft.yards,{width,depth,angle},draft.scale);
    if(!next){notice('No fit found at this size and angle. Try a smaller size or turn the house.');return;}
    const was=same(next,draft.home);change(()=>next);
    notice(was?'Already at the recommended position.':'Placed at the same size and angle. Check the distances before saving.');
  };
  $('undoAdjustment').onclick=()=>{if(history.length&&!gestures.busy()){draft.home=history.pop();notice();render();redraw();}};
  function cancel(){clear();controls();redraw();say('Placement edit canceled.');}
  $('cancelAdjustment').onclick=cancel;
  $('keepPlacement').onclick=()=>{
    if(!draft||gestures.busy())return;
    $('useAutomatic').hidden=true;
    const e=entry();
    if(comparing||!e.fits||!changed()||typing?.invalid)return;
    if(e.status==='pending'){
      if(!confirmApproval(draft.lot,e))return;
      setApproval(draft.yards,draft.scale,e,true);
      draft.lot.frontApprovals=draft.yards.frontApprovals;
    }
    const l=draft.lot;l.keptPlacement={modelId:e.id,home:clone(draft.home),...(custom()?{custom:true}:{})};
    savedLot=l;commit(l,e);clear();controls();redraw();say(l.name+' · Placement updated.');
  };
  $('useAutomatic').onclick=()=>{
    const c=context();if(!c?.lot.keptPlacement||draft)return;
    delete c.lot.keptPlacement;commit(c.lot);say(c.lot.name+' · Automatic placement restored.');
  };
  function rotated(base,value){
    const angle=rotate(value);
    return $('holdFrontOnTurn').checked?turnAtFront(draft.yards,draft.scale,base,angle):{...base,angle};
  }
  function holdWarning(){
    $('adjustmentNote').textContent='This turn could not hold the front clearance. Try a smaller turn or release Hold front clearance.';
  }
  function turn(value){
    if(!draft||gestures.busy())return;
    const next=rotated(draft.home,value);
    if(next)change(()=>next);else holdWarning();
  }
  $('editDegrees').onchange=()=>{
    const field=$('editDegrees');
    if(Number.isFinite(field.valueAsNumber))turn(field.valueAsNumber);
    if(draft)field.value=Number(draft.home.angle.toFixed(2));
  };
  for(const b of panel.querySelectorAll('[data-turn]'))b.onclick=()=>{if(draft)turn(draft.home.angle+Number(b.dataset.turn));};
  for(const b of panel.querySelectorAll('[data-nudge]'))b.onclick=()=>change(h=>{
    const stepChoice=$('nudgeFeet').value;
    const step=(stepChoice==='inch'?1/12:Number(stepChoice))/draft.scale,dir=b.dataset.nudge.split(',').map(Number);
    return {...h,center:h.center.map((v,i)=>v+step*dir[i])};
  });
  svg.addEventListener('pointerdown',event=>{
    if($('lotFocus').open||event.button!==0||!event.isPrimary||drag||!event.target.closest('[data-gauge-house]')||(!draft&&!available()))return;
    const c=draft||context();if(!c)return;
    drag={pointer:event.pointerId,at:position(event),home:clone(c.home),wasEditing:!!draft,moved:false,
      client:[event.clientX,event.clientY]};
    svg.setPointerCapture(event.pointerId);
  });
  function move(event){
    if(drag?.pointer!==event.pointerId)return;
    if(!drag.moved){
      if(Math.hypot(event.clientX-drag.client[0],event.clientY-drag.client[1])<3)return;
      if(!draft&&!begin())return;
      history.push(clone(drag.home));drag.moved=true;
    }
    const p=position(event);
    draft.home={...drag.home,center:drag.home.center.map((v,i)=>v+p[i]-drag.at[i])};
    update();
  }
  svg.addEventListener('pointermove',move);
  function finish(event,cancel){
    if(drag?.pointer!==event.pointerId)return;
    const last=drag;drag=null;
    if(last.moved&&cancel){
      if(last.wasEditing){draft.home=last.home;history.pop();}else clear();
      controls();update();
    }
    suppressClick=!cancel;
    if(svg.hasPointerCapture?.(event.pointerId))svg.releasePointerCapture(event.pointerId);
    if(!cancel){
      if(last.moved&&!last.wasEditing&&draft)screen.open(draft);
      render();redraw();setTimeout(()=>{suppressClick=false;},0);}
  }
  svg.addEventListener('pointerup',e=>finish(e,false));
  svg.addEventListener('pointercancel',e=>finish(e,true));
  svg.addEventListener('lostpointercapture',e=>finish(e,true));
  return {custom,sizing,comparing:()=>comparing,originContext:()=>draft?.context,resized:screen.resized,active:()=>!!draft,home:()=>draft?.home,origin:()=>draft?.start,clear,
    skipClick:()=>suppressClick||!!draft,
    sync(c){saveNote.hidden=!c||!!draft||c.lot!==savedLot;updateSaveNote();
      $('lsCustom').disabled=!c?.yards||!!draft;
      $('lsCustom').title=c?.yards?'Resize a footprint for this lot':'Check the lot outline, yard assignments and scale first';
      toolbar.hidden=!c?.home&&!c?.lot?.keptPlacement&&!draft;$('useAutomatic').hidden=!!draft||!c?.lot?.keptPlacement;
      $('adjustHouse').disabled=!c?.home;panel.hidden=!draft;}
  };
}
