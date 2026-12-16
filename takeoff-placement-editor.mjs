import {turnAtFront} from './takeoff-yard-turns.mjs?v=yardsense18';
export {turnAtFront};
import {lotFocus} from './takeoff-lot-focus.mjs?v=lottouch25';
import {lotTouch} from './takeoff-lot-touch.mjs?v=lottouch25';
import {placementEntry,confirmApproval,setApproval,clearanceSummary} from './takeoff-fit-models.mjs?v=lotgauge13';
import {frontClearance} from './takeoff-setbacks.mjs?v=lotgauge13';

const $=id=>document.getElementById(id);
const clone=h=>({...h,center:[...h.center]});
const same=(a,b)=>a.angle===b.angle&&a.center.every((v,i)=>v===b.center[i]);

export function placementEditor({svg,context,position,redraw,controls,commit,say,available,getZoom,setZoom,fitLot}){
  let draft=null,drag=null,history=[],frame=0,suppressClick=false;
  const panel=$('placementEditor'),toolbar=$('gaugeTools');
  const screen=lotFocus({getZoom,setZoom,fitLot,onCancel:cancel});
  const gestures=lotTouch({
    view:$('view'),active:()=>!!draft&&$('lotFocus').open,home:()=>clone(draft.home),
    geometry:()=>svg.querySelector('[data-gauge-house]'),
    toSheet:p=>position({clientX:p.x,clientY:p.y}),screen,getZoom,rotated,
    preview(next){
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
  const entry=()=>placementEntry(draft.yards,draft.scale,draft.home,draft.id,draft.label);
  function render(){
    panel.hidden=!draft;svg.classList.toggle('adjusting-house',!!draft);
    if(!draft)return;
    $('useAutomatic').hidden=true;
    const e=entry(),tag=frontClearance(e.frontMargin);
    $('editDegrees').value=Number(draft.home.angle.toFixed(2));
    $('undoAdjustment').disabled=!history.length;
    const btn=$('keepPlacement');btn.disabled=!e.fits||same(draft.home,draft.start);
    btn.textContent=e.status==='pending'?'Approve and save…':'Save placement';
    let message;
    if(!e.fits)message=!e.inLot?'Outside the lot boundary. Move the box inside.':'Inside the '+e.role.toLowerCase()+' setback. Move the box inside the buildable area.';
    else if(e.status==='pending')message=(e.kind==='deeper'?'Deeper placement':'Tight placement')+' requires approval. '+clearanceSummary(e);
    else message=tag.label+(e.status==='approved'?' · Approved placement':'');
    const feedback=$('fitLabel');
    feedback.textContent=e.fits?(e.status==='pending'?'Approval needed':'Inside buildable area'):'Outside buildable area';
    feedback.parentElement.dataset.state=e.fits?(e.status==='pending'?'tight':'inside'):'outside';
    const out=$('adjustmentNote');if(out.textContent!==message)out.textContent=message;out.dataset.warning=String(!e.fits||e.status==='pending'||tag.low);
  }
  function clear(){
    gestures.cancel();
    if(frame){cancelAnimationFrame(frame);frame=0;}
    if(drag&&svg.hasPointerCapture?.(drag.pointer))svg.releasePointerCapture(drag.pointer);
    drag=null;draft=null;history=[];render();screen.close();
  }
  function update(){
    if(frame)return;
    frame=requestAnimationFrame(()=>{frame=0;render();redraw();});
  }
  function begin(){
    const c=context();if(!c?.home||!available())return false;
    draft={...c,start:clone(c.home),home:clone(c.home)};
    $('holdFrontOnTurn').checked=false;
    $('touchGuide').open=window.matchMedia('(min-width:821px) and (orientation:landscape)').matches;
    history=[];controls();render();redraw();return true;
  }
  function change(transform){
    if(!draft||gestures.busy())return;
    const next=transform(clone(draft.home));
    if(same(next,draft.home))return;
    history.push(clone(draft.home));draft.home=next;render();redraw();
  }
  function rotate(value){return ((value+180)%360+360)%360-180;}
  $('adjustHouse').onclick=()=>{if(begin())screen.open(draft);};
  $('undoAdjustment').onclick=()=>{if(history.length&&!gestures.busy()){draft.home=history.pop();render();redraw();}};
  function cancel(){clear();controls();redraw();say('Placement edit canceled.');}
  $('cancelAdjustment').onclick=cancel;
  $('keepPlacement').onclick=()=>{
    if(!draft||gestures.busy())return;
    $('useAutomatic').hidden=true;
    const e=entry();
    if(!e.fits||same(draft.home,draft.start))return;
    if(e.status==='pending'){
      if(!confirmApproval(draft.lot,e))return;
      setApproval(draft.yards,draft.scale,e,true);
      draft.lot.frontApprovals=draft.yards.frontApprovals;
    }
    const l=draft.lot;l.keptPlacement={modelId:draft.id,home:clone(draft.home)};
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
    if(!cancel)move(event);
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
  return {resized:screen.resized,active:()=>!!draft,home:()=>draft?.home,origin:()=>draft?.start,clear,
    skipClick:()=>suppressClick||!!draft,
    sync(c){saveNote.hidden=!c||!!draft||c.lot!==savedLot;updateSaveNote();
      toolbar.hidden=!c&&!draft;$('useAutomatic').hidden=!!draft||!c?.lot?.keptPlacement;
      $('adjustHouse').disabled=!c?.home;panel.hidden=!draft;}
  };
}
