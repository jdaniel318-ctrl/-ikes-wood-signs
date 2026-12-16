import {inside,nearestEdge} from './takeoff-setbacks.mjs?v=lotgauge13';

const byId=id=>document.getElementById(id);

export function lotFocus({getZoom,setZoom,fitLot,syncPlan,onCancel}) {
  const dialog=byId('lotFocus'),view=byId('view'),paper=byId('paper');
  const stage=byId('planStage'),map=byId('focusMap');
  const slot=document.createElement('div');
  let previous=null,editingLot=null,lastSize='';

  // An anchor is relative to the full sheet, independent of display zoom.
  function anchor(point) {
    const port=view.getBoundingClientRect(),sheet=paper.getBoundingClientRect();
    return [(point.x-port.left-view.clientLeft+view.scrollLeft-paper.offsetLeft)/sheet.width,
      (point.y-port.top-view.clientTop+view.scrollTop-paper.offsetTop)/sheet.height];
  }
  function center() {
    const port=view.getBoundingClientRect();
    return {x:port.left+view.clientLeft+view.clientWidth/2,y:port.top+view.clientTop+view.clientHeight/2};
  }
  // Allow a close look at any curb while keeping a piece of the selected lot
  // in the edit window. Use the actual edges, including on angled corner lots.
  function keepLotInView(x,y,sheet) {
    const units=byId('marks').viewBox.baseVal;
    const kx=sheet.width/units.width,ky=sheet.height/units.height;
    const cx=view.clientWidth/2,cy=view.clientHeight/2;
    const p=[(x+cx-paper.offsetLeft)/kx,(y+cy-paper.offsetTop)/ky];
    if(inside(p,editingLot.points))return [x,y];
    const edge=nearestEdge(p,editingLot),a=editingLot.points[edge],b=editingLot.points[(edge+1)%editingLot.points.length];
    const dx=b[0]-a[0],dy=b[1]-a[1];
    const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));
    const edgeX=paper.offsetLeft+(a[0]+t*dx)*kx-cx,edgeY=paper.offsetTop+(a[1]+t*dy)*ky-cy;
    const reachX=cx-Math.min(48,cx/4),reachY=cy-Math.min(48,cy/4);
    return [Math.max(edgeX-reachX,Math.min(edgeX+reachX,x)),Math.max(edgeY-reachY,Math.min(edgeY+reachY,y))];
  }
  function panTo(fixed,point) {
    const sheet=paper.getBoundingClientRect(),port=view.getBoundingClientRect();
    if(!sheet.width||!sheet.height)return;
    let x=paper.offsetLeft+fixed[0]*sheet.width-(point.x-port.left-view.clientLeft);
    let y=paper.offsetTop+fixed[1]*sheet.height-(point.y-port.top-view.clientTop);
    if(editingLot)[x,y]=keepLotInView(x,y,sheet);
    view.scrollTo({left:x,top:y,behavior:'instant'});
    syncPlan();
  }
  function camera(fixed,point,zoom) {
    if(zoom!=null&&Math.abs(zoom-getZoom())>.0001)setZoom(zoom);
    panTo(fixed,point);
  }
  function adjustZoom(factor) {
    const point=center();
    camera(anchor(point),point,getZoom()*factor);
  }
  const size=()=>view.clientWidth+'×'+view.clientHeight;
  function open(draft) {
    if(dialog.open)return;
    previous={zoom:getZoom(),center:anchor(center()),x:window.scrollX,y:window.scrollY,opener:document.activeElement};
    editingLot=draft.lot;
    byId('focusLotName').textContent=draft.lot.name;
    byId('focusHouse').textContent=draft.label+' · '+draft.home.width+' × '+draft.home.depth+' ft';
    slot.style.height=stage.getBoundingClientRect().height+'px';
    // Move the complete plan, including its registered civil layer and sharp PDF crop.
    stage.before(slot);map.prepend(stage);
    document.documentElement.classList.add('lot-focus-open');
    dialog.showModal();
    byId('focusLotName').focus({preventScroll:true});
    lastSize=size();fitLot();
  }
  function close() {
    if(!previous)return;
    const saved=previous;previous=null;editingLot=null;
    slot.replaceWith(stage);dialog.close();
    document.documentElement.classList.remove('lot-focus-open');
    setZoom(saved.zoom);panTo(saved.center,center());
    const opener=saved.opener;
    (opener?.isConnected&&opener!==document.body?opener:byId('adjustHouse')).focus({preventScroll:true});
    window.scrollTo(saved.x,saved.y);
  }
  function resized() {
    if(!dialog.open)return false;
    if(size()!==lastSize){lastSize=size();fitLot();}
    return true;
  }
  // The map handles touch itself, so the browser cannot fling the sheet
  // after a lift. Mouse wheels and trackpads use the same camera.
  view.addEventListener('wheel',event=>{
    if(!dialog.open)return;
    event.preventDefault();
    const point={x:event.clientX,y:event.clientY},fixed=anchor(point);
    const step=event.deltaMode===1?16:event.deltaMode===2?view.clientHeight:1;
    if(event.ctrlKey)camera(fixed,point,getZoom()*Math.exp(-event.deltaY*step*.01));
    else camera(fixed,{x:point.x-event.deltaX*step,y:point.y-event.deltaY*step});
  },{passive:false});
  byId('focusZoomIn').onclick=()=>adjustZoom(1.3);
  byId('focusZoomOut').onclick=()=>adjustZoom(1/1.3);
  byId('focusFit').onclick=fitLot;
  dialog.addEventListener('cancel',event=>{event.preventDefault();onCancel();});
  return {open,close,resized,anchor,camera};
}
