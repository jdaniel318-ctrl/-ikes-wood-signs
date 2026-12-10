(() => {
  function mountCatalogEntry() {
    const list=document.querySelector('#fleetCatalog [data-catalog-group="services"] .catalog-links');
    if(!list || list.querySelector('#catalogCommunityTakeoff'))return;
    const row=document.createElement('li');
    row.innerHTML='<button id="catalogCommunityTakeoff" type="button" class="catalog-row"><span aria-hidden="true">▱</span><span class="catalog-wording"><strong>Community takeoffs</strong><small class="catalog-subtitle">Site estimating</small><span class="catalog-description">Measure community plans by trade and export quantities.</span></span><span class="catalog-arrow" aria-hidden="true">→</span></button>';
    list.append(row);
  }
  mountCatalogEntry();
  document.addEventListener('click', event=>{
    const entry=event.target.closest('#openCommunityTakeoff,#catalogCommunityTakeoff');
    if(entry){openTool(entry);return;}
    if(!document.getElementById('catalogCommunityTakeoff')) requestAnimationFrame(mountCatalogEntry);
  });
  function openTool(button) {
    const session = window.DarkSkyAdmiralSession?.status?.();
    if (!session?.reusable) { alert('Open the Engine Room with your Admiral session to use Community takeoffs.'); return; }
    const room = document.createElement('dialog');
    room.setAttribute('aria-label','Community takeoffs');
    room.style.cssText='box-sizing:border-box;width:100vw;height:100dvh;max-width:100vw;max-height:100dvh;padding:0;border:0;margin:auto;background:#f8f7f1';
    const frame=document.createElement('iframe');
    frame.title='Community takeoffs';
    frame.style.cssText='width:100%;height:100%;border:0;display:block';
    room.append(frame);document.body.append(room);room.showModal();
    frame.src='takeoff-tool.html';
    const watch=setInterval(()=>{
      const now=window.DarkSkyAdmiralSession?.status?.();
      if(!now?.reusable || now.startedAt!==session.startedAt || !button.getClientRects().length) room.close();
    },500);
    const receive=e=>{
      if(e.source===frame.contentWindow && e.origin===location.origin && e.data==='close-community-takeoffs')room.close();
    };
    room.addEventListener('cancel',e=>{e.preventDefault();frame.contentWindow.postMessage('request-takeoff-close',location.origin);});
    addEventListener('message',receive);
    room.addEventListener('close',()=>{clearInterval(watch);removeEventListener('message',receive);room.remove();button.focus();},{once:true});
  }
})();
