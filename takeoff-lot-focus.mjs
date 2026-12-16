const byId=id=>document.getElementById(id);

export function lotFocus({getZoom,setZoom,fitLot,onCancel}) {
  const dialog=byId('lotFocus'),view=byId('view'),paper=byId('paper'),map=byId('focusMap');
  const originalSlot=document.createElement('div');
  originalSlot.hidden=true;
  view.before(originalSlot);
  let previous=null,lastSize='',paintFrame=0;
  const backdrop=byId('focusBackdrop'),plan=paper.querySelector('canvas');
  const ctx=backdrop.getContext('2d');
  // Paint only the visible plan area. A sheet-wide, highly magnified canvas can
  // exceed the browser's display surface when the editing view changes size.
  function paintBackground() {
    if(!dialog.open)return;
    const port=map.getBoundingClientRect(),sheet=plan.getBoundingClientRect();
    if(!port.width||!port.height||!sheet.width||!sheet.height)return;
    const ratio=Math.min(window.devicePixelRatio||1,2);
    const w=Math.round(port.width*ratio),h=Math.round(port.height*ratio);
    if(backdrop.width!==w||backdrop.height!==h){backdrop.width=w;backdrop.height=h;}
    ctx.setTransform(w/port.width,0,0,h/port.height,0,0);
    ctx.clearRect(0,0,port.width,port.height);
    const left=Math.max(sheet.left,port.left),top=Math.max(sheet.top,port.top);
    const width=Math.min(sheet.right,port.right)-left,height=Math.min(sheet.bottom,port.bottom)-top;
    if(width<=0||height<=0)return;
    const kx=plan.width/sheet.width,ky=plan.height/sheet.height;
    ctx.drawImage(plan,(left-sheet.left)*kx,(top-sheet.top)*ky,width*kx,height*ky,
                  left-port.left,top-port.top,width,height);
  }
  view.addEventListener('scroll',()=>{
    if(dialog.open&&!paintFrame)paintFrame=requestAnimationFrame(()=>{paintFrame=0;paintBackground();});
  },{passive:true});
  function fit() {fitLot();paintBackground();}

  function center() {
    const port=view.getBoundingClientRect(),sheet=paper.getBoundingClientRect();
    return [(port.left+view.clientLeft+view.clientWidth/2-sheet.left)/sheet.width,
            (port.top+view.clientTop+view.clientHeight/2-sheet.top)/sheet.height];
  }
  function centerOn(point) {
    const current=center();
    const sheet=paper.getBoundingClientRect();
    view.scrollTo(view.scrollLeft+(point[0]-current[0])*sheet.width,
                  view.scrollTop+(point[1]-current[1])*sheet.height);
  }
  function adjustZoom(factor) {
    const point=center();
    setZoom(getZoom()*factor);
    centerOn(point);paintBackground();
  }
  const size=()=>view.clientWidth+'×'+view.clientHeight;
  function open(draft) {
    if(dialog.open)return;
    previous={zoom:getZoom(),center:center(),x:window.scrollX,y:window.scrollY};
    byId('focusLotName').textContent=draft.lot.name;
    byId('focusHouse').textContent=draft.label+' · '+draft.home.width+' × '+draft.home.depth+' ft';
    originalSlot.style.height=view.getBoundingClientRect().height+'px';
    originalSlot.hidden=false;
    document.documentElement.classList.add('lot-focus-open');
    backdrop.after(view);
    dialog.showModal();
    byId('focusLotName').focus({preventScroll:true});
    lastSize=size();
    fit();
  }
  function close() {
    if(!previous)return;
    const saved=previous;
    previous=null;
    originalSlot.after(view);
    originalSlot.hidden=true;
    dialog.close();
    if(paintFrame){cancelAnimationFrame(paintFrame);paintFrame=0;}
    backdrop.width=1;backdrop.height=1;
    document.documentElement.classList.remove('lot-focus-open');
    setZoom(saved.zoom);
    centerOn(saved.center);
    byId('adjustHouse').focus({preventScroll:true});
    window.scrollTo(saved.x,saved.y);
  }
  function resized() {
    if(!dialog.open)return false;
    // Rotate the iPad or resize Split View while keeping the same draft in sheet coordinates.
    if(size()!==lastSize){lastSize=size();fit();}
    return true;
  }
  byId('focusZoomIn').onclick=()=>adjustZoom(1.3);
  byId('focusZoomOut').onclick=()=>adjustZoom(1/1.3);
  byId('focusFit').onclick=fit;
  dialog.addEventListener('cancel',event=>{event.preventDefault();onCancel();});
  return {open,close,resized};
}
