(() => {
  // This snapshot lives only for the unlocked Admiral session that opened it.
  let summary=null, stamp=null;
  function publish(value,startedAt){
    summary=value;stamp=value?startedAt:null;
    window.dispatchEvent(new Event('darksky:fleet-summary-changed'));
  }
  window.FleetAcornSummary=()=>{
    const session=window.DarkSkyAdmiralSession?.status?.();
    if(!summary||!session?.reusable||!stamp||stamp!==session.startedAt)return null;
    return {...summary};
  };
  for(const type of ['darksky:admiral-session-ended','darksky:admiral-session-unavailable','pagehide'])
    addEventListener(type,()=>{summary=null;stamp=null;});
  function mountCatalogEntry() {
    const list=document.querySelector('#fleetCatalog [data-catalog-group="services"] .catalog-links');
    if(!list || list.querySelector('#catalogCommunityTakeoff'))return;
    const row=document.createElement('li');
    row.innerHTML='<button id="catalogCommunityTakeoff" type="button" class="catalog-row"><span aria-hidden="true">▱</span><span class="catalog-wording"><strong>AcornDoor</strong><small class="catalog-subtitle">Site estimating</small><span class="catalog-description">Review lot placements and estimate quantities across a community.</span></span><span class="catalog-arrow" aria-hidden="true">→</span></button>';
    list.append(row);
  }
  mountCatalogEntry();
  document.addEventListener('click', event=>{
    const entry=event.target.closest('#openCommunityTakeoff,#catalogCommunityTakeoff,[data-acorn-resume]');
    if(entry){openTool(entry);return;}
    if(!document.getElementById('catalogCommunityTakeoff')) requestAnimationFrame(mountCatalogEntry);
  });
  function openTool(button) {
    const session = window.DarkSkyAdmiralSession?.status?.();
    if (!session?.reusable) { alert('Open the Engine Room with your Admiral session to use Community takeoffs.'); return; }
    const room = document.createElement('dialog');
    room.setAttribute('aria-label','AcornDoor');
    room.style.cssText='box-sizing:border-box;width:100vw;height:100dvh;max-width:100vw;max-height:100dvh;padding:0;border:0;margin:auto;background:#f8f7f1';
    const frame=document.createElement('iframe');
    frame.title='AcornDoor';
    frame.style.cssText='width:100%;height:100%;border:0;display:block';
    room.append(frame);document.body.append(room);room.showModal();
    const resume=button.hasAttribute('data-acorn-resume')&&window.FleetAcornSummary();
    if(resume)frame.dataset.resumeProject=resume.id;
    frame.src='takeoff-tool.html?v=r71a'+(resume?'#resume-estimate':'');
    const watch=setInterval(()=>{
      const now=window.DarkSkyAdmiralSession?.status?.();
      if(!now?.reusable || now.startedAt!==session.startedAt || !button.getClientRects().length) room.close();
    },500);
    const receive=e=>{
      if(!room.open||e.source!==frame.contentWindow||e.origin!==location.origin)return;
      if(e.data==='close-community-takeoffs'){room.close();return;}
      const now=window.DarkSkyAdmiralSession?.status?.();
      if(!now?.reusable||now.startedAt!==session.startedAt||e.data?.type!=='acorn-estimate-snapshot')return;
      const item=e.data.value;
      if(item===null){publish(null);return;}
      if(typeof item?.id!=='string'||!item.id||item.id.length>128||typeof item.name!=='string')return;
      const {totalCents,unpriced,flagged}=item;
      if(![totalCents,unpriced,flagged].every(v=>Number.isSafeInteger(v)&&v>=0))return;
      publish({id:item.id,name:item.name.slice(0,120),totalCents,unpriced,flagged,updatedAt:Date.now()},now.startedAt);
    };
    room.addEventListener('cancel',e=>{e.preventDefault();frame.contentWindow.postMessage('request-takeoff-close',location.origin);});
    addEventListener('message',receive);
    room.addEventListener('close',()=>{clearInterval(watch);removeEventListener('message',receive);room.remove();button.focus();},{once:true});
  }
})();
