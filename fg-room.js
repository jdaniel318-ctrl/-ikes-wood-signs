/* No media or keys are retained between screening-room sessions. */
(() => {
  'use strict';
  const release = 'vk-188';
  const assets = {
    ryan: {file: 'vk-ryan.sealed', label: 'Voyage Keeper for Ryan', duration: '1:32'},
    walk: {file: 'vk-walk.sealed', label: 'Voyage Keeper walkthrough', duration: '2:25'},
    market: {file: 'vk-market.sealed', label: 'Try the marketplace'}
  };
  const room = document.getElementById('fgPrivateRoom');
  if (!room) return;
  const stage = room.querySelector('[data-screen]');
  const status = room.querySelector('[role=status]');
  const controls = [...room.querySelectorAll('[data-asset]')];
  let disposePilot;
  let client, sessionStart, generation = 0, request, verifying = false, interval;
  const session = () => window.DarkSkyAdmiralSession?.status();
  function current() {
    const state = session(), deck = document.getElementById('admiralDeck');
    return room.open && state?.reusable && state.startedAt === sessionStart && deck?.isConnected &&
      !deck.hidden && !deck.classList.contains('hidden') && deck.getAttribute('aria-hidden') !== 'true';
  }
  const sound = room.querySelector('[data-sound]');
  const replay = room.querySelector('[data-replay]');
  const preference = 'blackFlag.fatherGeorge.entranceSound';
  try { sound.checked = localStorage.getItem(preference) !== 'off'; } catch { sound.checked=true; }
  let audioContext, callSource, callBuffer, played = false;
  function stopCall() {
    if (callSource) { try {callSource.stop();} catch {} callSource = null; }
  }
  function unlockSound() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!sound.checked || !Audio) return;
    try {
      audioContext ||= new Audio();
      if (audioContext.state !== 'running') void audioContext.resume().catch(()=>{});
    } catch { /* Replay remains available after the user's next gesture. */ }
  }
  function playCall() {
    if (!current() || !sound.checked || !callBuffer || !audioContext || audioContext.state !== 'running') return;
    stopCall(); callSource=audioContext.createBufferSource(); callSource.buffer=callBuffer;
    callSource.connect(audioContext.destination); callSource.start(); played=true;
  }
  sound.addEventListener('change', () => {
    try { localStorage.setItem(preference,sound.checked?'on':'off'); } catch {}
    replay.disabled = !sound.checked;
    if (!sound.checked) stopCall(); else unlockSound();
  });
  replay.addEventListener('click', async () => {
    unlockSound();
    if (audioContext) { try {await audioContext.resume();} catch {} }
    playCall();
  });
  function videoData(blob,signal) {
    // WebKit also plays this in-memory URL when its media loader requires byte-range reads.
    return new Promise((resolve, reject) => {
      const reader=new FileReader();
      const abort=()=>{reader.abort();reject(new DOMException('Cancelled','AbortError'));};
      signal.addEventListener('abort',abort,{once:true});
      reader.onload=()=>resolve(reader.result);
      reader.onerror=()=>reject(reader.error);
      reader.onloadend=()=>signal.removeEventListener('abort',abort);
      if (signal.aborted) abort(); else reader.readAsDataURL(blob);
    });
  }
  function clear() {
    ++generation;
    if(disposePilot){disposePilot();disposePilot=null;}
    room.classList.remove('vk-pilot-open');
    request?.abort(); request = null;
    const player = stage.querySelector('video');
    if (player) { player.pause(); player.removeAttribute('src'); player.load(); }
    stage.replaceChildren(); stage.hidden = true;
    stopCall();
    replay.hidden=true;
    controls.forEach(b => b.setAttribute('aria-pressed','false'));
  }
  function close() {
    clearInterval(interval); clear(); client = null; sessionStart = null;
    stopCall(); callBuffer=null; played=false;
    if (audioContext) {void audioContext.close().catch(()=>{});audioContext=null;}
    if (room.open) room.close();
  }
  async function refresh() {
    if (!current()) { close(); return; }
    if (verifying) return;
    verifying = true;
    const active = client;
    try {
      await active.rpc('fg_open_private_trial', {p_release: release});
      if (active === client && !current()) close();
    } catch { if (active === client) close(); }
    finally { verifying = false; }
  }
  async function show(id) {
    if (!Object.hasOwn(assets,id) || !current()) { close(); return; }
    clear();
    const attempt = generation, asset = assets[id], active = client;
    const valid = () => attempt === generation && current() && active === client;
    request = new AbortController();
    const signal = request.signal;
    status.textContent = 'Opening ' + asset.label + '…';
    try {
      const grant = await active.rpc('fg_open_private_trial', {p_release:release});
      if (!valid()) return;
      if (grant?.release !== release || typeof grant.key !== 'string') throw Error();
      const bytes = Uint8Array.from(atob(grant.key), c => c.charCodeAt(0));
      let key;
      try { key = await crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['decrypt']); }
      finally { bytes.fill(0); grant.key = ''; }
      if (!valid()) return;
      const response = await fetch(asset.file, {signal, cache:'no-store', credentials:'same-origin'});
      if (!response.ok) throw Error();
      const sealed = new Uint8Array(await response.arrayBuffer());
      if (!valid()) return;
      const plain = new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM', iv:sealed.slice(0,12),
        additionalData:new TextEncoder().encode(release + '/' + id)},key,sealed.subarray(12)));
      try {
        if (!valid()) return;
        if (id === 'market') {
          const frame = document.createElement('iframe');
          frame.title = 'Voyage Keeper marketplace simulation'; frame.setAttribute('sandbox','allow-scripts');
          const packageData=JSON.parse(new TextDecoder().decode(plain));
          frame.referrerPolicy='no-referrer'; frame.srcdoc= window.BlackFlagTouch?.playerDocument(packageData.html) ?? packageData.html;
          stage.append(frame);
          replay.hidden=false; replay.disabled=!sound.checked;
          const raw=Uint8Array.from(atob(packageData.entryCall), c => c.charCodeAt(0));
          const decode=async () => {
            if (!audioContext) return;
            try {
              const decoded=await audioContext.decodeAudioData(raw.buffer.slice(0));
              if (!valid()) return;
              callBuffer=decoded;
              if (!played) playCall();
            } catch { /* A missing audio device must not block shopping. */ }
          };
          if (audioContext) void decode();
          else {
            const loadOnDemand=()=>{ if (!valid()) return; unlockSound(); void decode(); };
            replay.addEventListener('click',loadOnDemand,{once:true,signal});
          }
        } else {
          const video = document.createElement('video');
          video.controls = true; video.playsInline = true; video.preload = 'metadata';
          video.setAttribute('controlslist','nodownload noremoteplayback');
          video.disableRemotePlayback = true;
          video.setAttribute('aria-label', asset.label);
          const url = await videoData(new Blob([plain], {type:'video/mp4'}),signal);
          if (!valid()) return;
          video.src=url; stage.append(video); video.load();
        }
        stage.hidden = false;
        controls.find(b=>b.dataset.asset===id).setAttribute('aria-pressed','true');
        status.textContent = id==='market' ? 'Fictional orders stay in this test until you leave it.' : asset.label + ' · ' + asset.duration;
      } finally { plain.fill(0); }
    } catch {
      if (valid()) status.textContent='This item could not open. Check your connection and select it again, or return to the Engine Room to sign in.';
    }
  }
  async function openPilot() {
    if(!current()){close();return;}
    clear();
    const attempt=generation, active=client;
    const valid=()=>current() && attempt===generation && active===client;
    status.textContent='Opening the walnut board pilot…';
    try {
      const grant=await active.rpc('fg_open_private_trial',{p_release:release});
      if(!valid())return;
      if(grant?.release!==release || typeof grant.key!=='string' || !grant.key)throw Error();
      grant.key='';
      const account=active.readSession()?.user?.id;
      if(!account)throw Error();
      const host=document.createElement('div');
      stage.replaceChildren(host);stage.hidden=false;
      disposePilot=window.VoyageKeeperWalnut.mount(host,account,valid);
      room.classList.add('vk-pilot-open');
      status.textContent='';
      room.scrollTop=0;
    } catch {
      if(valid()){clear();status.textContent='The pilot could not open. Check your connection, then tap Shop the walnut board to retry.';}
    }
  }
  function open(target) {
    close();
    const s=session(), config=window.BlackFlagV3Identity?.productionAuth?.readClientConfig?.();
    if (!s?.reusable || !config?.url || !config?.publishableKey) return;
    sessionStart=s.startedAt;
    client=window.DarkSkySupabase.create({url:config.url,publishableKey:config.publishableKey,sessionKey:'darkSkySupabaseAdmiralSessionV1'});
    room.showModal(); status.textContent='Choose a film or open the ten-maker trial.';
    controls[0].focus();
    interval=setInterval(refresh,30000);
    if(target==='walnut')void openPilot();
  }
  room.querySelector('[data-walnut]').addEventListener('click',()=>void openPilot());
  room.querySelector('[data-screenings]').addEventListener('click',()=>{
    clear();status.textContent='Choose a film or open the ten-maker trial.';controls[0].focus();
  });
  room.querySelector('[data-return]').addEventListener('click', () => {
    close(); document.getElementById('admiralDeckReturnBtn')?.click();
  });
  room.addEventListener('cancel', e => {e.preventDefault();room.querySelector('[data-return]').click();});
  controls.forEach(button=>button.addEventListener('click',()=>{
    if (button.dataset.asset==='market') unlockSound();
    void show(button.dataset.asset);
  }));
  window.addEventListener('darksky:admiral-session-ended',close);
  window.addEventListener('darksky:admiral-session-unavailable',close);
  window.addEventListener('pagehide',close);
  document.addEventListener('visibilitychange',()=>{if(room.open && !document.hidden) void refresh();});
  document.addEventListener('click',e=>{
    if (e.target.closest('#vkPilotLaunch')) window.DarkSkyOpenAdmiralGate?.('engine','vk-walnut');
    if (e.target.closest('#fgRoomLaunch')) window.DarkSkyOpenAdmiralGate?.('engine','fg-screening');
  });
  window.BlackFlagScreeningRoom=Object.freeze({open});
})();
