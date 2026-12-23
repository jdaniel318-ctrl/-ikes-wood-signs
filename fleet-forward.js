/* R84 • Engine Room shortcuts. Workspace access still belongs to each launcher. */
(() => {
  'use strict';
  function install() {
    const panel = document.getElementById('enginePanel');
    const launchpad = panel?.querySelector('#clearDeckLaunchpad');
    const heading = launchpad?.querySelector('.clear-deck-brief');
    if (!heading || document.getElementById('fleetForward')) return;

    const board = document.createElement('section');
    board.id = 'fleetForward';
    board.setAttribute('aria-label', 'Pinned workspaces');
    board.hidden = true;
    const paths = {
      acorn: 'M3 20 10 4h4l7 16M8.5 15h7',
      joe: 'M4 5h16q1 0 1 1v14H3V6q0-1 1-1ZM7 3v4m10-4v4M3 10h18m-14 4h5m0 3h5',
      ike: 'M3 9h18v11H3zM6 9l6-6 6 6M8 14.5h8'
    };
    function tile(key, title, tag, action, button, notice) {
      // All markup here is static. Readbacks only enter the DOM through textContent.
      return `<article class="ff-tile ff-${key}">
        <div class="ff-top">
          <span class="ff-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[key]}"/></svg></span>
          <h4 class="ff-title">${title}</h4><span class="ff-version" title="Workspace release R84">R84</span>
        </div>
        <div class="ff-data" aria-live="polite" aria-atomic="true">
          <div class="ff-value"></div><div class="ff-detail"></div>
        </div>
        <div class="ff-bottom">
          <${tag} class="ff-open" ${button}><span class="ff-action">${action}</span><span aria-hidden="true">${tag === 'a' ? '↗' : '→'}</span></${tag}>
          <span class="ff-time"></span>
        </div>
        <div class="ff-notice" id="${notice}" role="status"></div>
      </article>`;
    }
    board.innerHTML =
      tile('acorn', 'AcornDoor', 'button', 'Open project', 'type="button" data-acorn-resume', 'fleetForwardAcornNotice') +
      tile('joe', 'ScheduleJoe', 'button', 'Open schedule', 'type="button" data-schedulejoe-open', 'fleetForwardJoeNotice') +
      tile('ike', 'Ike’s Wood Signs', 'a', 'Open owner shop',
        'href="./owner.html?project=ikes-wood-signs&amp;view=portal&amp;source=engine" target="_blank" rel="noopener noreferrer" aria-label="Open Ike’s owner shop in a new tab"',
        'fleetForwardIkeNotice');

    const refresh = document.createElement('button');
    refresh.type = 'button';
    refresh.id = 'fleetForwardRefresh';
    refresh.hidden = true;
    refresh.title = 'Refresh the estimate, saved schedules and Ike’s read-only order counts';
    refresh.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 4v6h-6M4 20v-6h6M4.5 9A8 8 0 0 1 20 10M4 14a8 8 0 0 0 15.5 1"/></svg><span>Refresh summaries</span>';
    // Manual, read-only comparison with the static files served alongside this
    // page. The manifest supplies hashes, never a URL or a method of access.
    const actions=document.createElement('div');
    actions.className='ff-actions';
    const check=document.createElement('button');
    check.type='button';
    check.id='ff-file-check';
    check.textContent='Check update';
    check.hidden=true;
    check.setAttribute('aria-haspopup','dialog');
    actions.append(check,refresh);
    heading.append(actions);
    const dialog=document.createElement('dialog');
    dialog.id='ff-file-report';
    dialog.setAttribute('aria-labelledby','ff-report-title');
    dialog.innerHTML=`<header><div><small>BLACK FLAG · R84</small><h3 id="ff-report-title">Check update</h3></div><button type="button" data-ff-close>Close</button></header>
      <p class="ff-status" role="status" aria-live="polite"></p>
      <progress aria-label="Files checked"></progress><p class="ff-explain"></p>
      <ul aria-label="Files to check"></ul>
      <button type="button" data-ff-repeat>Check again</button>`;
    document.body.append(dialog);
    const repeat=dialog.querySelector('[data-ff-repeat]');
    const status=dialog.querySelector('.ff-status'), progress=dialog.querySelector('progress');
    const message=dialog.querySelector('.ff-explain'), issues=dialog.querySelector('ul');
    const expectedFiles=/* UPDATE_LIST */["ADMIRAL_ENTITLEMENT_STATE_MODEL.json", "FLEET_COMMAND_MODEL.json", "FLEET_DOCTRINE_REGISTRY.json", "GOLDEN_VOYAGES.json", "RELEASE_INVENTORY.json", "RELEASE_SEAL.json", "captain.js", "countercraft.html", "countercraft_core.js", "countercraft_customer.js", "countercraft_owner.js", "fleet-forward.css", "fleet-forward.js", "fleet_supabase.js", "ike-r33-customer.css", "ike-r33-owner.css", "ike_shop.css", "ike_shop.js", "index.html", "manifest.webmanifest", "owner.html", "sw.js", "takeoff-approved-pdf.mjs", "takeoff-atlas-math.mjs", "takeoff-atlas-register.json", "takeoff-atlas-source.mjs", "takeoff-atlas.css", "takeoff-atlas.mjs", "takeoff-availability.mjs", "takeoff-batch.css", "takeoff-batch.mjs", "takeoff-berkley-grades.json", "takeoff-bid-allowances.mjs", "takeoff-bid-review.css", "takeoff-bid-review.mjs", "takeoff-bid-revisions.mjs", "takeoff-boundaries.mjs", "takeoff-communities.mjs", "takeoff-community-turn.mjs", "takeoff-custom-fits.css", "takeoff-custom-fits.mjs", "takeoff-custom-foundation.css", "takeoff-custom-foundation.mjs", "takeoff-custom-geometry.mjs", "takeoff-custom-sheet.mjs", "takeoff-custom-size.mjs", "takeoff-custom-worker.mjs", "takeoff-drawing-preview.mjs", "takeoff-drawings.mjs", "takeoff-estimate-extras.mjs", "takeoff-estimate-items.mjs", "takeoff-estimate.css", "takeoff-estimate.mjs", "takeoff-fit-models.mjs", "takeoff-fit-worker.mjs", "takeoff-full-plan.css", "takeoff-full-plan.mjs", "takeoff-grade-map.mjs", "takeoff-grade-model.mjs", "takeoff-grade.css", "takeoff-grade.mjs", "takeoff-haul.mjs", "takeoff-home-art.mjs", "takeoff-home-details.mjs", "takeoff-home-lines.mjs", "takeoff-home.css", "takeoff-home.mjs", "takeoff-house-plans.mjs", "takeoff-irrigation-bid-data.mjs", "takeoff-irrigation-bids.css", "takeoff-irrigation-bids.mjs", "takeoff-irrigation-community.mjs", "takeoff-irrigation-contractors.mjs", "takeoff-irrigation-cost-file.mjs", "takeoff-irrigation-costs.mjs", "takeoff-irrigation-export.mjs", "takeoff-irrigation-fastprice.mjs", "takeoff-irrigation-group.mjs", "takeoff-irrigation-houses.css", "takeoff-irrigation-houses.mjs", "takeoff-irrigation-hybrid.mjs", "takeoff-irrigation-index.mjs", "takeoff-irrigation-inputs.mjs", "takeoff-irrigation-install.mjs", "takeoff-irrigation-installer.mjs", "takeoff-irrigation-library.mjs", "takeoff-irrigation-model.mjs", "takeoff-irrigation-optimize.mjs", "takeoff-irrigation-options.mjs", "takeoff-irrigation-optprice.mjs", "takeoff-irrigation-optview.mjs", "takeoff-irrigation-policy.mjs", "takeoff-irrigation-prices.mjs", "takeoff-irrigation-refit.mjs", "takeoff-irrigation-reserve-ui.mjs", "takeoff-irrigation-reserve.mjs", "takeoff-irrigation-scenarios.mjs", "takeoff-irrigation-sheet.mjs", "takeoff-irrigation-tune.mjs", "takeoff-irrigation-value-ui.mjs", "takeoff-irrigation-value.mjs", "takeoff-irrigation-worker.mjs", "takeoff-irrigation.css", "takeoff-irrigation.mjs", "takeoff-launcher.js", "takeoff-layout-approval.mjs", "takeoff-ledger.mjs", "takeoff-lot-balance.mjs", "takeoff-lot-compare.mjs", "takeoff-lot-desk.css", "takeoff-lot-documents.mjs", "takeoff-lot-plan.mjs", "takeoff-lot-print.mjs", "takeoff-lot-studio.mjs", "takeoff-lot-touch.mjs", "takeoff-lot-view.css", "takeoff-lot-view.mjs", "takeoff-lots.mjs", "takeoff-map.mjs", "takeoff-mylot-areas.mjs", "takeoff-mylot-map.mjs", "takeoff-mylot-math.mjs", "takeoff-mylot-source.mjs", "takeoff-mylot.css", "takeoff-mylot.mjs", "takeoff-offered-map.mjs", "takeoff-overview-worker.mjs", "takeoff-overview.mjs", "takeoff-pdf-zip.mjs", "takeoff-placement-editor.mjs", "takeoff-plan-glass.mjs", "takeoff-profile.css", "takeoff-profile.mjs", "takeoff-quote-compare.css", "takeoff-quote-compare.mjs", "takeoff-quote-library.mjs", "takeoff-quote-request.css", "takeoff-quote-request.mjs", "takeoff-rate-book.mjs", "takeoff-reconcile.css", "takeoff-reconcile.mjs", "takeoff-recovery.css", "takeoff-recovery.mjs", "takeoff-run-map.css", "takeoff-run-map.mjs", "takeoff-sales-map.css", "takeoff-sales-map.mjs", "takeoff-sales.css", "takeoff-sales.mjs", "takeoff-scenarios.css", "takeoff-scenarios.mjs", "takeoff-scope.mjs", "takeoff-sheet-fits.mjs", "takeoff-sheet-window.mjs", "takeoff-site.css", "takeoff-site.mjs", "takeoff-tool.html", "takeoff-tool.mjs", "takeoff-turn.mjs", "takeoff-vendor-pdf.mjs", "takeoff-vendor-scope.mjs"]/* END_LIST */;
    let activeCheck=null;
    function cancelCheck(){
      activeCheck?.abort();activeCheck=null;
      issues.replaceChildren();
      status.textContent=message.textContent='';
      if(dialog.open)dialog.close();
    }
    dialog.querySelector('[data-ff-close]').onclick=cancelCheck;
    dialog.addEventListener('close',()=>{if(!dialog.open)cancelCheck()});
    async function compareFiles(){
      if(!current(generation)||!dialog.open||activeCheck)return;
      const stamp=session,controller=new AbortController();
      activeCheck=controller;
      const live=()=>activeCheck===controller&&dialog.open&&session===stamp&&activeSession()===stamp;
      const timer=setTimeout(()=>controller.abort(),45000);
      const release=window.__darkSkyVerifiedRelease;
      const report=(line,detail,state)=>{
        status.textContent=line;message.textContent=detail;dialog.dataset.state=state;
      };
      async function get(path){
        const url=new URL('./'+path,window.location.href);
        url.searchParams.set('fileCheck',String(batch));
        return fetch(url,{cache:'no-store',mode:'same-origin',credentials:'omit',redirect:'error',
          referrerPolicy:'no-referrer',signal:controller.signal});
      }
      const batch=Date.now();
      issues.replaceChildren();
      repeat.hidden=true;
      progress.max=expectedFiles.length;
      progress.value=0;
      progress.hidden=false;
      report('Reading the R84 manifest…','Checks the update files served by this site. No account or job data is sent.','busy');
      try {
        if(!release||release.build!=='8.8.20.282'||release.seal!=='zonecraft-8820282'||!window.crypto?.subtle){
          throw Error('Reopen the Engine Room over HTTPS and check the release number.');
        }
        const response=await get('DEPLOYMENT_MANIFEST.json');
        if(!response.ok)throw Error('The site did not return the deployment manifest.');
        const manifest=await response.json();
        if(!live())return;
        const files=manifest?.r84_update?.files;
        if(manifest.build!==release.build||manifest.release_seal!==release.seal||!files||
           expectedFiles.length!==Object.keys(files).length||!expectedFiles.length||
           !expectedFiles.every(path=>/^[a-f0-9]{64}$/.test(files[path])&&
              (!manifest.runtime_integrity?.files?.[path]||manifest.runtime_integrity.files[path]===files[path]))){
          throw Error('The manifest and this page disagree. Refresh once the site has finished updating.');
        }
        let next=0,done=0;
        const failures=[];
        const worker=async()=>{
          while(live()&&!controller.signal.aborted&&next<expectedFiles.length){
            const path=expectedFiles[next++];
            let error='';
            try {
              const file=await get(path);
              if(!file.ok)error=file.status===404?'File missing':'Could not read';
              else {
                const bytes=await file.arrayBuffer();
                const hash=await crypto.subtle.digest('SHA-256',bytes);
                const hex=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
                if(hex!==files[path])error='Different version';
                else if(path==='takeoff-launcher.js'){
                  const script=document.querySelector('script[src^="takeoff-launcher.js?"]');
                  const sum=new Uint8Array(await crypto.subtle.digest('SHA-384',bytes));
                  const actual='sha384-'+btoa(String.fromCharCode(...sum));
                  if(script?.getAttribute('integrity')!==actual)error='AcornDoor launcher does not match this page';
                  else if(typeof window.FleetAcornSummary!=='function')error='AcornDoor did not start. Reload this page';
                }
              }
            } catch { error='Could not read'; }
            if(!live())return;
            if(error)failures.push([path,error]);
            progress.value=++done;
            status.textContent='Checked '+done+' of '+expectedFiles.length+' files';
          }
        };
        await Promise.all(Array.from({length:4},worker));
        if(!live())return;
        if(controller.signal.aborted||done!==expectedFiles.length)throw Error('Check timed out. Try again when the site is reachable.');
        for(const [path,reason] of failures.sort()){
          const li=document.createElement('li'),b=document.createElement('b');
          b.textContent=reason;li.append(path+' ',b);issues.append(li);
        }
        if(failures.length)report(failures.length+(failures.length===1?' file needs attention':' files need attention'),
          'Wait for the update to finish and check again. If a file still differs, check the previous release and the ZoneCraft R84 update.','warn');
        else report('All '+done+' files match the R84 manifest','ZoneCraft · '+release.build+' · Update files only. Sign-in and live data require separate tests.','ok');
      } catch(error){
        if(live())report('Check incomplete',controller.signal.aborted?'The check timed out. Try again.':
          error instanceof SyntaxError||error instanceof TypeError?'Could not read the release. Try again once the site is available.':error.message,'warn');
      } finally {
        clearTimeout(timer);
        if(activeCheck===controller){
          if(!live())cancelCheck();
          else {activeCheck=null;repeat.hidden=false;progress.hidden=true;}
        }
      }
    }
    check.addEventListener('click',()=>{
      if(!current(generation)||dialog.open)return;
      dialog.showModal();void compareFiles();
    });
    repeat.onclick=()=>void compareFiles();

    heading.after(board);

    const acorn = board.querySelector('.ff-acorn');
    const joe = board.querySelector('.ff-joe');
    const ike = board.querySelector('.ff-ike');
    const dollars = new Intl.NumberFormat('en-US', {style:'currency', currency:'USD'});
    const counts = (...values) => values.every(v => Number.isSafeInteger(v) && v >= 0);
    const quantity = (n, label) => n + ' ' + label + (n === 1 ? '' : 's');
    const text = (node, value) => { if (node.textContent !== value) node.textContent = value; };
    function stamp(value) {
      if (!value) return '';
      const date = new Date(value);
      if (!Number.isFinite(+date)) return '';
      return date.toDateString() === new Date().toDateString()
        ? date.toLocaleTimeString('en-US', {hour:'numeric',minute:'2-digit'})
        : date.toLocaleDateString('en-US', {month:'short',day:'numeric',year:'2-digit'});
    }
    function paint(card, main, detail, at) {
      text(card.querySelector('.ff-value'), main);
      text(card.querySelector('.ff-detail'), detail);
      const time = card.querySelector('.ff-time');
      text(time, stamp(at));
      time.title = time.textContent ? 'As of ' + new Date(at).toLocaleString() : '';
    }

    let session = null, generation = 0;
    function activeSession() {
      try {
        if (!document.body.classList.contains('engine-mode') || document.body.classList.contains('boot-locked') ||
            launchpad.closest('.hidden,[hidden],[inert],[aria-hidden="true"]') ||
            window.BlackFlagAuth?.isUnlocked?.() !== true) return null;
        const state = window.DarkSkyAdmiralSession?.status?.();
        return state?.reusable && state.startedAt ? state.startedAt : null;
      } catch { return null; }
    }
    function clear() {
      generation++;
      session = null;
      cancelCheck();
      board.hidden = check.hidden = refresh.hidden = true;
      text(refresh.querySelector('span'), 'Refresh summaries');
      refresh.disabled = false;
      for (const card of [acorn, joe, ike]) {
        paint(card, '', '');
        text(card.querySelector('.ff-notice'), '');
      }
      text(acorn.querySelector('.ff-action'), 'Open project');
    }
    const current = token => !!session && generation === token && activeSession() === session;
    function projectSummary(token) {
      let item;
      try { item = window.FleetAcornSummary?.(); } catch {}
      if (!current(token)) return;
      if (!item?.id || !counts(item.totalCents, item.unpriced, item.flagged)) {
        paint(acorn, 'Site estimating', 'Open a project to see its estimate.');
        text(acorn.querySelector('.ff-action'), 'Open project');
        return;
      }
      const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim() : 'Last project';
      paint(acorn, name + ' · ' + dollars.format(item.totalCents / 100) + ' priced',
        item.unpriced + ' unpriced · ' + item.flagged + ' flagged', item.updatedAt);
      text(acorn.querySelector('.ff-action'), 'Resume estimate');
    }
    async function scheduleSummary(token) {
      let item;
      try { item = await window.ScheduleJoeSummary?.(); } catch {}
      if (!current(token)) return;
      if (!item || !counts(item.overdue, item.conflicts, item.scheduled, item.projects)) {
        paint(joe, 'Construction scheduling', 'No schedule summary on this device.');
        return;
      }
      if (!item.projects) {
        paint(joe, 'No active lots', 'Open a schedule to plan upcoming work.');
        return;
      }
      paint(joe, quantity(item.scheduled, 'task') + ' in the next 14 days',
        item.overdue + ' overdue · ' + quantity(item.conflicts, 'conflict') + ' · This device', item.updatedAt);
    }
    // Older Admiral decks keep their report formatter private. Count only the
    // three shop stages shown here and never save payloads or order references.
    function shopCounts(report, id) {
      if (report?.project_id !== id || report.support_role !== 'admiral' || !Array.isArray(report.records)) throw Error();
      const totals = {review:0, production:0, ready:0, at:report.read_at};
      for (const row of report.records) {
        const item = row?.payload;
        if (!item || typeof item !== 'object' || Array.isArray(item) || typeof row.status !== 'string' || !row.status.trim() ||
            (row.project_id != null && row.project_id !== id) ||
            (item.projectId && item.projectId !== id) || (item.isolation?.projectId && item.isolation.projectId !== id) ||
            (item.namespace && item.namespace !== 'bf.project.' + id)) throw Error();
        if (item.testMode === true) continue;
        const group = window.BlackFlagBusinessDeck.group(row);
        const status = row.status.trim().toLowerCase().replace(/[_-]+/g,' ');
        if (group === 'new' || ['reviewing','needs review','received','needs details','quote requested'].includes(status)) totals.review++;
        else if (group === 'inprogress' || ['in preparation','in fulfillment','on site','mitigation in progress'].includes(status)) totals.production++;
        else if (group === 'ready') totals.ready++;
      }
      return totals;
    }
    async function orderSummary(token) {
      // This is an explicit read, never a polling loop. The same Admiral report
      // validates scope, rejects malformed records and filters rehearsal orders.
      const id = 'ikes-wood-signs';
      try {
        const summarize = window.BlackFlagAdmiralDeck?.summarizeOrders || shopCounts;
        if (!window.DarkSkyReadShipWork || !await window.DarkSkyAdmiralIdentityStatus?.() || !current(token)) throw Error();
        const {review, production, ready, at} = summarize(await window.DarkSkyReadShipWork(id), id);
        if (!current(token)) return;
        if (!counts(review, production, ready)) throw Error();
        paint(ike, quantity(review, 'order') + ' for review', production + ' in production · ' + ready + ' ready', at || Date.now());
      } catch {
        if (current(token)) paint(ike, 'Shop counts unavailable', 'Open the owner shop to check orders.');
      }
    }
    function sync() {
      const stamp = activeSession();
      if (stamp === session) return;
      clear();
      if (!stamp) return;
      session = stamp;
      const token = generation;
      board.hidden = check.hidden = refresh.hidden = false;
      projectSummary(token);
      paint(ike, 'Orders & production', 'Refresh summaries to check orders.');
      paint(joe, 'Construction scheduling', 'Checking saved schedules…');
      void scheduleSummary(token);
    }
    refresh.addEventListener('click', async () => {
      sync();
      if (!session || refresh.disabled) return;
      const token = ++generation;
      refresh.disabled = true;
      text(refresh.querySelector('span'), 'Refreshing…');
      projectSummary(token);
      paint(joe, 'Construction scheduling', 'Checking saved schedules…');
      paint(ike, 'Orders & production', 'Checking shop counts…');
      try { await Promise.all([scheduleSummary(token), orderSummary(token)]); }
      finally {
        if (current(token)) {
          refresh.disabled = false;
          text(refresh.querySelector('span'), 'Refresh summaries');
        }
      }
    });
    for (const card of [joe, acorn]) {
      card.querySelector('.ff-open').addEventListener('click', event => {
        if (!current(generation)) {
          event.preventDefault();
          event.stopPropagation();
          clear();
          return;
        }
        const notice=card.querySelector('.ff-notice');
        if (card===acorn && typeof window.FleetAcornSummary!=='function') {
          event.preventDefault();
          text(notice,'AcornDoor did not load. Tap Check update, then reload this page.');
          return;
        }
        text(notice, '');
      });
    }
    function afterWorkspace(event) {
      if (!current(generation)) return;
      if (event.target?.id === 'bootstrapSchedule') void scheduleSummary(generation);
      projectSummary(generation);
    }
    document.addEventListener('close', afterWorkspace, true);
    window.addEventListener('darksky:fleet-summary-changed', afterWorkspace);
    const observer = new MutationObserver(sync);
    for (const node of [document.body, panel, launchpad]) {
      observer.observe(node, {attributes:true, attributeFilter:['class', 'hidden', 'inert', 'aria-hidden']});
    }
    for (const type of ['darksky:admiral-session-ended', 'darksky:admiral-session-unavailable', 'pagehide']) {
      window.addEventListener(type, clear);
    }
    for (const type of ['darksky:admiral-session-changed', 'darksky:command-route', 'pageshow', 'focus']) {
      window.addEventListener(type, sync);
    }
    sync();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install, {once:true});
  else install();
})();
