/* Dark Sky 8.8.20.14 HarborMaster — shared browser-safe Supabase transport.
   This module accepts publishable keys only. It never accepts or stores a
   service-role key, password, or cross-vessel authority assertion. */
;(() => {
  'use strict';

  // DraftWatch fleet-wide single-line paste hygiene. Pasted outer whitespace is
  // trimmed after the browser performs the paste; internal spacing is preserved.
  // Passwords, dates, numeric controls and multiline text are intentionally excluded.
  if (!window.__blackFlagSingleLinePasteHygiene88180) {
    window.__blackFlagSingleLinePasteHygiene88180 = true;
    document.addEventListener('paste', event => {
      const n = event.target instanceof HTMLInputElement ? event.target : null;
      if (!n || n.hasAttribute('data-preserve-edge-space') || n.getAttribute('data-bf-trim') === 'preserve') return;
      const type = String(n.type || 'text').toLowerCase();
      if (!['text','email','search','url','tel'].includes(type)) return;
      window.setTimeout(() => {
        if (!n.isConnected) return;
        const cleaned = String(n.value || '').replace(/^[\s\u00a0]+|[\s\u00a0]+$/g, '');
        if (cleaned === n.value) return;
        n.value = cleaned;
        n.dispatchEvent(new Event('input', {bubbles:true}));
      }, 0);
    }, true);
  }

  // A customer handoff permanently fences this document's auth clients. A fresh
  // owner document is required; delayed login/refresh responses are revoked.
  const kioskClients = new Set();
  let kioskLocked = window.CountercraftPrivacy?.isLocked?.() === true;
  function lockKioskAuth(){kioskLocked=true;for(const client of kioskClients)client.lock();}
  window.addEventListener('countercraft:locked',lockKioskAuth);
  window.DarkSkyKioskAuth=Object.freeze({async seal(){lockKioskAuth();const results=await Promise.all([...kioskClients].map(c=>c.wait()));return results.every(Boolean);}});

  const DEFAULT_EXPIRY_SECONDS = 3600;
  const EXPIRY_SKEW_MS = 30_000;

  const cleanEmail = value => String(value || '').trim().toLowerCase();
  const parseJson = async response => {
    try { return await response.json(); } catch (_) { return null; }
  };
  const apiError = (problem, fallback) => {
    const message = problem?.message || problem?.msg || problem?.error_description || problem?.hint || fallback;
    const error = new Error(String(message || fallback).replaceAll('_', ' '));
    if (typeof problem?.code === 'string') error.code = problem.code;
    return error;
  };
  const safeSessionRead = key => {
    try { return JSON.parse(sessionStorage.getItem(key) || 'null'); } catch (_) { return null; }
  };
  const safeSessionWrite = (key, value) => {
    try { sessionStorage.setItem(key, JSON.stringify(value)); return true; } catch (_) { return false; }
  };
  const safeSessionRemove = key => {
    try { sessionStorage.removeItem(key); } catch (_) {}
  };

  // HarborMaster bounds this document's Admiral workspace. This is a client
  // defense, NOT a server session-expiry policy, token revocation or a role grant.
  const ADMIRAL_KEY = 'darkSkySupabaseAdmiralSessionV1';
  const IDLE_MS = 30 * 60_000;
  let admiralWindow = null, authGeneration = 0, refreshFlight = null;
  let endReason = 'new-document', lastReceipt = '', windowTimer = 0;
  let lastWall = Date.now(), monoBase = typeof performance !== 'undefined' ? performance.now() : 0, wallBase = lastWall;
  const pendingControllers = new Set();
  function windowNow() {
    const wall = Date.now(), mono = typeof performance !== 'undefined' ? performance.now() : monoBase;
    if (wall < lastWall - 2000 && admiralWindow) endWindow('clock-changed');
    lastWall = wall;
    return Math.max(wall, wallBase + Math.max(0, mono - monoBase));
  }
  function emitWindow(type = 'changed') {
    try { window.dispatchEvent(new CustomEvent('darksky:admiral-session-' + type)); } catch (_) {}
  }
  function endWindow(reason = 'signed-out') {
    authGeneration++;
    admiralWindow = null; endReason = reason;
    clearTimeout(windowTimer); windowTimer = 0;
    for (const controller of pendingControllers) controller.abort();
    pendingControllers.clear(); refreshFlight = null;
    safeSessionRemove(ADMIRAL_KEY);
    lastReceipt = reason === 'signed-out' ? 'Admiral access ended in this page.' : '';
    emitWindow('ended');
  }
  function scheduleIsOpen(panel) {
    if (!panel?.open || !panel.isConnected || panel.closest('[hidden],.hidden,[inert],[aria-hidden="true"]')) return false;
    const host = panel.closest('#bootstrapFleet, #admiralDeck');
    if (host?.id === 'bootstrapFleet') return document.getElementById('watchSecurityLayer')?.classList.contains('hidden') === true;
    return host?.id === 'admiralDeck';
  }
  function windowState() {
    const now = windowNow();
    if (admiralWindow && now >= admiralWindow.lastActivityAt + IDLE_MS) endWindow('idle');
    const w = admiralWindow;
    return Object.freeze({
      available: !!w, reusable: !!w && !!w.verifiedAt,
      startedAt: w?.startedAt || null, lastActivityAt: w?.lastActivityAt || null,
      checkedAt: w?.verifiedAt || null,
      idleRemainingMs: w ? Math.max(0, w.lastActivityAt + IDLE_MS - now) : 0,
      maximumRemainingMs: null,
      reason: endReason, receipt: lastReceipt,
      idleLimitMinutes: IDLE_MS / 60_000, maximumLimitMinutes: null,
      enforcement: 'browser-workspace-only', serverTimeoutVerified: false
    });
  }
  function scheduleWindow() {
    clearTimeout(windowTimer);
    if (!admiralWindow) return;
    const s = windowState();
    if (!s.available) return;
    windowTimer = setTimeout(() => { windowState(); emitWindow(); scheduleWindow(); }, Math.min(5000, s.idleRemainingMs));
  }
  function startWindow(session, generation) {
    if (generation !== authGeneration) throw new Error('Sign-in was cancelled. No workspace was opened.');
    if (!session?.user?.id) throw new Error('The account response did not identify a user.');
    const now = windowNow();
    admiralWindow = { userId: session.user.id, startedAt: now, lastActivityAt: now, verifiedAt: 0 };
    endReason = ''; lastReceipt = '';
    scheduleWindow(); emitWindow();
  }
  function allowSession(session) {
    if (!windowState().available || !session?.access_token || session?.user?.id !== admiralWindow?.userId) return false;
    return true;
  }
  function noteAuthority(userId) {
    if (!windowState().available || admiralWindow?.userId !== userId) return false;
    const first = !admiralWindow.verifiedAt;
    admiralWindow.verifiedAt = windowNow();
    if (first) lastReceipt = 'Commissioned Admiral authority verified. Secure workspace open.';
    emitWindow(); return true;
  }
  // Register the visible schedule after its account check. Opening the panel
  // does not count as input.
  function enterSchedule(panel, userId, startedAt) {
    if (!windowState().reusable || admiralWindow.userId !== userId || admiralWindow.startedAt !== startedAt) return;
    if (panel !== document.getElementById('bootstrapSchedule') || !scheduleIsOpen(panel)) return;
    const active = admiralWindow;
    active.schedulePanel = panel;
    scheduleWindow();
    return () => {
      if (admiralWindow !== active) return;
      active.schedulePanel = null;
      scheduleWindow();
    };
  }
  function noteResumed() {
    if (!windowState().reusable) return false;
    admiralWindow.lastActivityAt = windowNow();
    lastReceipt = 'Commissioned Admiral office reverified. No additional password entry was needed.';
    scheduleWindow(); emitWindow(); return true;
  }
  // The verified, opaque program host validates the frame/channel before this call.
  // Renew idle only: activity is not a new sign-in or a server authority check.
  function noteProgramActivity({userId, startedAt} = {}) {
    if (!windowState().reusable || document.visibilityState !== 'visible') return false;
    const deck = document.getElementById('admiralDeck'), session = safeSessionRead(ADMIRAL_KEY);
    if (!deck || deck.hidden || deck.inert || deck.classList.contains('hidden') || deck.getAttribute('aria-hidden') === 'true') return false;
    if (admiralWindow.userId !== userId || admiralWindow.startedAt !== startedAt || !session?.access_token || session.user?.id !== userId) return false;
    admiralWindow.lastActivityAt = windowNow();
    scheduleWindow();
    return true;
  }
  function cancelSignIn() {
    // Invalidate late login/verification responses without extending a live window.
    authGeneration++;
    for (const controller of pendingControllers) controller.abort();
    pendingControllers.clear(); refreshFlight = null;
    if (admiralWindow && !admiralWindow.verifiedAt) endWindow('cancelled');
  }
  function trustedActivity(event) {
    // Check the deadline before activity; a late click cannot revive a window.
    if (!windowState().reusable || !event.isTrusted || document.visibilityState !== 'visible') return;
    const target = event.target instanceof Element ? event.target : null;
    const panel = admiralWindow.schedulePanel;
    const host = panel?.contains(target) && scheduleIsOpen(panel) ? panel :
      target?.closest('#admiralDeck, #bootstrapFleet, #foundryWorkspace, #authorityLedger, #cgWorkspace, #enginePanel, #fleetCatalog');
    if (!host || host.hidden || host.inert || host.classList.contains('hidden') || host.getAttribute('aria-hidden') === 'true') return;
    // Contract editing uses the same idle policy, not a longer authority window.
    if (host.id === 'cgWorkspace' && window.DarkSkyCharterGuard?.isWorkspaceOpen?.() !== true) return;
    if (host.id === 'authorityLedger' && document.getElementById('authorityLedgerOfficeLabel')?.textContent?.trim() !== 'ADMIRAL') return;
    if (host.id === 'bootstrapFleet' && !document.getElementById('watchSecurityLayer')?.classList.contains('hidden')) return;
    admiralWindow.lastActivityAt = windowNow();
    scheduleWindow();
  }
  const inputEvents = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
  const captureInput = {capture: true, passive: true};
  for (const type of inputEvents) document.addEventListener(type, trustedActivity, captureInput);

  // Input in the plan iframe does not bubble into the Engine Room.
  document.addEventListener('load', event => {
    const frame = event.target;
    if (!(frame instanceof HTMLIFrameElement)) return;
    const selector = 'dialog[aria-label="Community takeoffs"], dialog[aria-label="AcornDoor"]';
    const dialog = frame.closest(selector);
    const plan = frame.contentDocument;
    if (!dialog || !plan || plan.URL !== frame.src) return;
    // Accept versioned and resume links only for the exact same-origin plan document.
    const expected = new URL('takeoff-tool.html', document.baseURI);
    const loaded = new URL(plan.URL);
    if (loaded.origin !== window.location.origin || loaded.origin === 'null' ||
        loaded.pathname !== expected.pathname || loaded.username || loaded.password) return;
    if (!windowState().reusable) return;
    const openedSession = admiralWindow;
    function onPlanInput(input) {
      if (!input.isTrusted || document.visibilityState !== 'visible' || plan.visibilityState !== 'visible') return;
      if (frame.closest(selector) !== dialog || plan.URL !== loaded.href || frame.src !== loaded.href) return;
      if (frame.contentDocument !== plan || !dialog.matches(':modal') || !frame.getClientRects().length) return;
      if (!windowState().reusable || admiralWindow !== openedSession) return;
      admiralWindow.lastActivityAt = windowNow();
      scheduleWindow();
    }
    for (const type of inputEvents) plan.addEventListener(type, onPlanInput, captureInput);
  }, true);
  document.addEventListener('visibilitychange', () => { windowState(); emitWindow(); });
  window.addEventListener('focus', () => { windowState(); emitWindow(); });
  window.addEventListener('pagehide', () => endWindow('document-left'));
  window.addEventListener('pageshow', e => { if (e.persisted) endWindow('document-restored'); });
  window.DarkSkyAdmiralSession = Object.freeze({
    status: windowState, end: endWindow, cancelSignIn, noteResumed, noteProgramActivity, enterSchedule,
    receipt: message => { lastReceipt = String(message || ''); emitWindow(); }
  });

  function create(options = {}) {
    const url = String(options.url || '').replace(/\/$/, '');
    const publishableKey = String(options.publishableKey || options.key || '');
    const sessionKey = String(options.sessionKey || 'darkSkySupabaseSessionV1');
    const build = String(options.build || '8.8.20.68');
    const admiral = sessionKey === ADMIRAL_KEY;
    // Owner and Captain clients opt into cancellation on sign-out.
    // Each client has its own generation to prevent late session writes.
    const guarded = options.guardSession === true && !admiral;
    let localGeneration=0,privacyFailed=false;const localRequests=new Set(),authRequests=new Set();
    if (!url || !publishableKey) throw new Error('Supabase publishable client configuration is incomplete.');
    const headers = (token = '', json = true) => {
      const value = { apikey: publishableKey };
      if (token) value.Authorization = `Bearer ${token}`;
      if (json) value['Content-Type'] = 'application/json';
      return value;
    };
    const readSession = () => {
      if(kioskLocked)return null;
      const s = safeSessionRead(sessionKey);
      return !admiral || allowSession(s) ? s : null;
    };
    const saveSession = data => {
      if(kioskLocked){if(data?.access_token)void revokeLate(data).catch(()=>{});throw new Error('Customer mode is active. Reopen owner sign-in after handoff.');}
      if (!data?.access_token) return null;
      const previous = safeSessionRead(sessionKey);
      const session = {
        access_token: data.access_token, refresh_token: data.refresh_token || '',
        expires_at: Date.now() + Math.max(60, Number(data.expires_in || DEFAULT_EXPIRY_SECONDS)) * 1000,
        user: data.user || (admiral ? previous?.user : null) || null, flow_type: data.flow_type || '', build
      };
      if (!safeSessionWrite(sessionKey, session)) throw new Error('The secure browser session could not be retained.');
      return session;
    };
    const clearSession = () => { if (admiral) endWindow('signed-out'); else {if(guarded){localGeneration++;for(const c of localRequests)c.abort();localRequests.clear();}safeSessionRemove(sessionKey);} };
    function revokeLate(data){
      const work=(async()=>{const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);try{const r=await fetch(`${url}/auth/v1/logout?scope=local`,{method:'POST',headers:headers(data.access_token,false),cache:'no-store',signal:controller.signal});if(!r.ok&&r.status!==401)throw new Error('Late sign-in could not be revoked.');}catch(e){privacyFailed=true;throw e;}finally{clearTimeout(timer);}})();
      authRequests.add(work);work.then(()=>authRequests.delete(work),()=>authRequests.delete(work));return work;
    }
    async function guardedBody(response,path){
      const body=await parseJson(response);
      if(kioskLocked){if(body?.access_token)await revokeLate(body);const error=new Error('Authentication cancelled for customer handoff.');error.privacyCancelled=true;throw error;}return body;
    }
    async function authOperation(fn){const work=fn();authRequests.add(work);try{return await work;}finally{authRequests.delete(work);}}
    kioskClients.add({lock(){localGeneration++;safeSessionRemove(sessionKey);},async wait(){let timer;try{return await Promise.race([(async()=>{while(authRequests.size)await Promise.allSettled([...authRequests]);return !privacyFailed;})(),new Promise(resolve=>timer=setTimeout(()=>resolve(false),14000))]);}finally{clearTimeout(timer);}}});
    async function request(path,init={},fallback='Supabase refused the request.'){
      if(kioskLocked)throw new Error('Customer mode is active. Reopen owner sign-in after handoff.');
      const auth=path.startsWith('/auth/');const work=baseRequest(path,init,fallback).catch(error=>{if(auth&&kioskLocked&&!error.privacyCancelled)privacyFailed=true;throw error;});
      if(auth)authRequests.add(work);try{return await work;}finally{authRequests.delete(work);}
    }
    async function baseRequest(path, init = {}, fallback = 'Supabase refused the request.') {
      // Guarded account clients cancel pending requests when local authority ends.
      if (guarded) {
        const generation=localGeneration,controller=new AbortController();localRequests.add(controller);let timer;
        try{return await Promise.race([(async()=>{
          const response=await fetch(`${url}${path}`,{cache:'no-store',...init,signal:controller.signal});const body=await guardedBody(response,path);
          if(generation!==localGeneration)throw new Error('Account request cancelled.');
          if(!response.ok){const error=apiError(body,fallback);error.status=response.status;throw error;}return body;
        })(),new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(new Error('Account request timed out. No automatic retry was made.'));},12000);})]);}
        finally{clearTimeout(timer);localRequests.delete(controller);}
      }
      if (!admiral) {
        const response = await fetch(`${url}${path}`, {cache:'no-store', ...init});
        const body = await guardedBody(response,path);
        if (!response.ok) {const error=apiError(body,fallback);error.status=response.status;throw error;}
        return body;
      }
      const controller = new AbortController(), generation = authGeneration;
      pendingControllers.add(controller);
      let timer;
      try {
        return await Promise.race([
          (async () => {
            const response = await fetch(`${url}${path}`, {cache:'no-store', ...init, signal:controller.signal});
            const body = await guardedBody(response,path);
            if (generation !== authGeneration) throw new Error('Admiral request cancelled. Reopen the intended workspace.');
            if (!response.ok) {const error=apiError(body,fallback);error.status=response.status;throw error;}
            return body;
          })(),
          new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(new Error('The server request timed out. No automatic retry was made. Check the saved result before repeating a command.'));},12000);})
        ]);
      } finally {clearTimeout(timer);pendingControllers.delete(controller);}
    }
    function refreshSession(session=readSession()){return authOperation(()=>baseRefreshSession(session));}
    async function baseRefreshSession(session = readSession()) {
      if (!session?.refresh_token || (admiral && !allowSession(session))) return null;
      if (admiral && refreshFlight) return refreshFlight;
      const work = async () => {
        const generation=authGeneration,local=localGeneration;
        try {
          const data = await request('/auth/v1/token?grant_type=refresh_token', {
            method:'POST',headers:headers(),body:JSON.stringify({refresh_token:session.refresh_token})
          }, 'The secure session expired. Sign in again.');
          if (admiral && !allowSession(session)) return null;
          if (admiral && data?.user?.id && data.user.id !== session.user?.id) {endWindow('account-changed');return null;}
          if(guarded && local!==localGeneration)return null;
          if(guarded && data?.user?.id && session.user?.id && data.user.id!==session.user.id){clearSession();return null;}
          // Refresh updates token material, never the workspace's sign-in/activity clocks.
          return saveSession(data);
        } catch (_) {if(guarded){if(local===localGeneration)clearSession();}else if(!admiral||generation===authGeneration)clearSession();return null;}
      };
      if (!admiral) return work();
      const flight=work();refreshFlight=flight;try{return await flight;}finally{if(refreshFlight===flight)refreshFlight=null;}
    }
    async function currentSession() {
      let session=readSession();
      if(session?.access_token && Number(session.expires_at)>Date.now()+EXPIRY_SKEW_MS)return session;
      if(session?.refresh_token)session=await refreshSession(session);
      return session?.access_token && (!admiral || allowSession(session))?session:null;
    }
    function signInWithPassword(email,password){return authOperation(()=>baseSignInWithPassword(email,password));}
    async function baseSignInWithPassword(email,password) {
      const normalized=cleanEmail(email);
      if(!normalized||!password)throw new Error('Enter the account email and password.');
      if(admiral)endWindow('signing-in');if(guarded)clearSession();
      const generation=authGeneration,local=localGeneration;
      try {
        const data=await request('/auth/v1/token?grant_type=password',{
          method:'POST',headers:headers(),body:JSON.stringify({email:normalized,password:String(password)})
        },'Email or password did not match.');
        if((admiral&&generation!==authGeneration)||(guarded&&local!==localGeneration))throw new Error('Sign-in was cancelled.');
        if((admiral||guarded) && !data?.user?.id)throw new Error('The server did not return a verified account identity.');
        const session=saveSession(data);
        if(admiral)startWindow(session,generation);
        return session;
      } catch(error) {if(admiral && generation===authGeneration)endWindow('sign-in-failed');throw error;}
    }
    function user(session=null){return authOperation(()=>baseUser(session));}
    async function baseUser(session=null) {
      session=session||await currentSession();if(!session?.access_token)return null;const local=localGeneration;
      try {
        const value=await request('/auth/v1/user',{headers:{...headers(session.access_token),Accept:'application/json'}},'The signed-in identity could not be verified.');
        if(admiral && (!allowSession(session)||value?.id!==session.user?.id)){endWindow('account-changed');return null;}
        if(guarded&&(local!==localGeneration||!value?.id||(session.user?.id&&value.id!==session.user.id))){if(local===localGeneration)clearSession();return null;}
        if(kioskLocked)return null;session.user=value;safeSessionWrite(sessionKey,session);return value;
      } catch(error) {if(guarded){if(local===localGeneration)clearSession();}else if(!admiral||[401,403].includes(error.status))clearSession();return null;}
    }
    async function verifyAdmiralAuthority() {
      if(!admiral)throw new Error('Admiral verification requires its separate session.');
      const session=await currentSession();if(!session?.access_token)return false;
      const generation=authGeneration;
      try {
        const person=await request('/auth/v1/user',{headers:{...headers(session.access_token),Accept:'application/json'}},'The account session could not be verified.');
        if(!person?.id||person.id!==session.user?.id){endWindow('account-changed');return false;}
        const rows=await request('/rest/v1/fleet_global_authorities?select=user_id,authority_role,active,revoked_at&user_id=eq.'+encodeURIComponent(person.id)+'&authority_role=eq.admiral&active=eq.true&revoked_at=is.null',{
          headers:{...headers(session.access_token),Accept:'application/json'}
        },'Active Admiral authority could not be verified.');
        if(generation!==authGeneration||!allowSession(session))return false;
        const ok=Array.isArray(rows)&&rows.length===1&&rows[0].user_id===person.id&&rows[0].authority_role==='admiral'&&rows[0].active===true&&rows[0].revoked_at===null;
        if(!ok){endWindow('authority-denied');return false;}
        return noteAuthority(person.id);
      } catch(error) {
        if([401,403].includes(error.status)){endWindow('authority-denied');return false;}
        if(generation===authGeneration && admiralWindow){admiralWindow.verifiedAt=0;endReason='verification-unavailable';emitWindow('unavailable');}
        throw new Error(error?.name==='AbortError'?'Admiral verification was cancelled. The workspace stays locked.':error?.message||'Server unavailable. The workspace stays locked.');
      }
    }
    async function signOut() {
      const session=safeSessionRead(sessionKey);
      if(guarded){clearSession();let timer;const controller=new AbortController();try{if(session?.access_token){timer=setTimeout(()=>controller.abort(),12000);const r=await fetch(`${url}/auth/v1/logout?scope=local`,{method:'POST',headers:headers(session.access_token,false),cache:'no-store',signal:controller.signal});return {localEnded:true,serverAcknowledged:r.ok};}}catch(_){}finally{clearTimeout(timer);}return {localEnded:true,serverAcknowledged:false};}
      if(!admiral){try{if(session?.access_token)await fetch(`${url}/auth/v1/logout`,{method:'POST',headers:headers(session.access_token,false),cache:'no-store'});}finally{safeSessionRemove(sessionKey);}return;}

      clearSession(); // End local reuse synchronously, including in-flight response acceptance.
      let serverAcknowledged=false;
      if(session?.access_token)try {
        if(admiral)await request('/auth/v1/logout?scope=local',{method:'POST',headers:headers(session.access_token,false)},'Server sign-out was not confirmed.');
        else await fetch(`${url}/auth/v1/logout`,{method:'POST',headers:headers(session.access_token,false),cache:'no-store'});
        serverAcknowledged=true;
      } catch (_) {}
      if(admiral&&!admiralWindow){lastReceipt=serverAcknowledged?'Admiral access ended here; the server acknowledged the sign-out request.':'Admiral access ended here. Server sign-out was not confirmed.';emitWindow();}
      return {localEnded:true,serverAcknowledged,immediateTokenRevocationVerified:false};
    }
    async function rpc(name,body={},fallback='Fleet Core refused the request.') {
      if(admiral && !(await verifyAdmiralAuthority()))throw new Error('Active Admiral authority and an unexpired workspace window are required.');
      const session=await currentSession();if(!session?.access_token)throw new Error('Authenticate the required Supabase account first.');
      return request(`/rest/v1/rpc/${encodeURIComponent(name)}`,{method:'POST',headers:{...headers(session.access_token),Accept:'application/json'},body:JSON.stringify(body)},fallback);
    }
    return Object.freeze({url,publishableKey,sessionKey,build,headers,readSession,saveSession,clearSession,refreshSession,currentSession,signInWithPassword,user,signOut,request,rpc,verifyAdmiralAuthority});
  }

  window.DarkSkySupabase = Object.freeze({ create, cleanEmail });
})();
// IRONBOUND_COORDINATOR_BEGIN
;(() => {
  'use strict';
  // No storage dependency, scheduled writes, replay loop, or authentication shortcut.
  // Only a preparation made in this document can authorize its single commit call.
  function create(client, onState = () => {}) {
    if (!client || typeof client.rpc !== 'function') throw new Error('Fleet Core commissioning transport is unavailable.');
    let phase = 'idle', busy = false, receipt = null, proof = null, sent = false, message = '';
    const copy = value => value == null ? value : JSON.parse(JSON.stringify(value));
    const snapshot = () => copy({phase, busy, receipt, proof, message});
    function emit(next, text = '') {
      phase = next; message = text;
      try { onState(snapshot()); } catch (_) { /* Presentation cannot change server truth. */ }
    }
    function start() {
      if (busy) throw new Error('A commissioning request is already in flight. No second command was sent.');
      busy = true;
    }
    function finish() { busy = false; try { onState(snapshot()); } catch (_) {} }
    function check(data, voyage, operation, expected = null) {
      if (!data || data.voyage_id !== voyage || data.operation_id !== operation ||
          data.receipt?.operation_id !== operation || data.receipt?.voyage_id !== voyage ||
          data.receipt?.intended_project_id !== data.intended_project_id ||
          data.receipt?.preview_fingerprint !== data.preview_fingerprint ||
          data.receipt?.command_state !== data.command_state ||
          (expected && (data.intended_project_id !== expected.intended_project_id ||
                        data.preview_fingerprint !== expected.preview_fingerprint))) {
        throw new Error('Fleet Core returned a mismatched operation. Reconciliation is required; nothing will be replayed.');
      }
      return data;
    }
    function verified(data) {
      return data.command_state === 'verified_created' && data.canonical_vessel_exists === true &&
        data.canonical_matches_operation === true && data.blueprint_verified === true &&
        data.vessel?.project_id === data.intended_project_id && data.project?.id === data.intended_project_id &&
        data.vessel?.namespace === data.project?.namespace && data.project?.published === false;
    }
    async function inspect(voyage, operation, expected = null) {
      return check(await client.rpc('read_commissioning_operation', {
        p_voyage_id: voyage, p_operation_id: operation
      }, 'The operation read-back is unavailable. Do not repeat the commission.'), voyage, operation, expected);
    }
    function accept(data, allowPrepared = false) {
      receipt = copy(data.receipt); proof = verified(data) ? copy(data) : null;
      if (proof) emit('verified', 'Fleet Core independently verified the vessel and its bound blueprint.');
      else if (['verified_not_created', 'cancelled'].includes(data.command_state) && data.canonical_vessel_exists === false)
        emit('closed', 'This operation is closed. Only a separately prepared, deliberate new operation is allowed.');
      else if (allowPrepared && data.command_state === 'prepared') emit('prepared', 'Prepared on Fleet Core. Review this identity before issuing it once.');
      else emit('uncertain', 'Preserved operation requires reconciliation. Automatic retry is forbidden.');
      return data;
    }
    async function prepare(voyage, fingerprint) {
      if (!['idle', 'closed'].includes(phase)) throw new Error('Read or reconcile the existing operation before preparing another.');
      start(); sent = false; proof = null;
      emit('preparing', 'Preparing one server-owned operation. No vessel is being created.');
      try {
        const result = await client.rpc('prepare_commissioning_operation', {
          p_voyage_id: voyage, p_expected_draft_fingerprint: fingerprint
        }, 'Preparation was not confirmed. Read the saved voyage; do not prepare again blindly.');
        check(result, voyage, result.operation_id);
        receipt = copy(result.receipt);
        const data = await inspect(voyage, result.operation_id, result);
        if (data.command_state !== 'prepared' || data.receipt?.detail?.protocol !== 'server-first-v1')
          throw new Error('The server did not confirm a new prepared operation. Reconcile the preserved receipt.');
        return accept(data, true);
      } catch (error) { emit('uncertain', String(error?.message || error)); throw error; }
      finally { finish(); }
    }
    async function commit() {
      if (phase !== 'prepared' || sent || !receipt) throw new Error('This operation cannot be sent again. Read or reconcile it first.');
      start(); sent = true; const expected = copy(receipt);
      emit('submitting', 'Sending this commissioning operation once. Automatic retry is forbidden.');
      try {
        await client.rpc('commit_commissioning_operation', {
          p_voyage_id: expected.voyage_id, p_operation_id: expected.operation_id,
          p_expected_fingerprint: expected.preview_fingerprint
        }, 'The command response is unconfirmed. Reconcile this same operation; do not resend it.');
        const data = await inspect(expected.voyage_id, expected.operation_id, expected);
        if (!verified(data)) throw new Error('Canonical vessel and bound blueprint were not both verified. Reconcile this operation.');
        return accept(data);
      } catch (error) { emit('uncertain', String(error?.message || error)); throw error; }
      finally { finish(); }
    }
    async function read(voyage, operation) {
      start();
      try { return accept(await inspect(voyage, operation)); }
      catch (error) { emit('uncertain', String(error?.message || error)); throw error; }
      finally { finish(); }
    }
    async function reconcile(voyage, operation) {
      start(); sent = true; emit('reconciling', 'Reading canonical Fleet Core truth. No commission is being sent.');
      try {
        await client.rpc('reconcile_commissioning_receipt', {p_voyage_id: voyage, p_operation_id: operation}, 'Reconciliation is unavailable. The operation remains held.');
        return accept(await inspect(voyage, operation));
      } catch (error) { emit('uncertain', String(error?.message || error)); throw error; }
      finally { finish(); }
    }
    return Object.freeze({snapshot, prepare, commit, read, reconcile});
  }
  window.BlackFlagCommissioning = Object.freeze({create, protocol: 'server-first-v1', autoRetry: false});
})();
// IRONBOUND_COORDINATOR_END
