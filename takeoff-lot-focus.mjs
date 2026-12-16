const byId=id=>document.getElementById(id);

export function lotFocus({getZoom,setZoom,fitLot,onCancel}) {
  const dialog=byId('lotFocus'),view=byId('view'),paper=byId('paper');
  const stage=byId('planStage'),map=byId('focusMap');
  const slot=document.createElement('div');
  let previous=null,lastSize='';

  // An anchor is relative to the full sheet, independent of display zoom.
  function anchor(point) {
    const sheet=paper.getBoundingClientRect();
    return [(point.x-sheet.left)/sheet.width,(point.y-sheet.top)/sheet.height];
  }
  function center() {
    const port=view.getBoundingClientRect();
    return {x:port.left+view.clientLeft+view.clientWidth/2,y:port.top+view.clientTop+view.clientHeight/2};
  }
  function panTo(fixed,point) {
    const sheet=paper.getBoundingClientRect();
    view.scrollBy(sheet.left+fixed[0]*sheet.width-point.x,sheet.top+fixed[1]*sheet.height-point.y);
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
    const saved=previous;previous=null;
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
  byId('focusZoomIn').onclick=()=>adjustZoom(1.3);
  byId('focusZoomOut').onclick=()=>adjustZoom(1/1.3);
  byId('focusFit').onclick=fitLot;
  dialog.addEventListener('cancel',event=>{event.preventDefault();onCancel();});
  return {open,close,resized,anchor,camera};
}
