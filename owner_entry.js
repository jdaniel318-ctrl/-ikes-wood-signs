/* Shared owner entrance. The scoped owner workspace verifies membership again on entry. */
(async function openOwnerEntrance() {
  'use strict';
  const incoming = new URL(location.href);
  const project = incoming.searchParams.get('project');
  const view = incoming.searchParams.get('view');
  const params = new URLSearchParams(incoming.hash.slice(1));
  const authFields = ['type','access_token','refresh_token','expires_in','token_hash','code','error','error_code','error_description'];
  for (const key of authFields) {
    if (!params.has(key) && incoming.searchParams.has(key)) params.set(key, incoming.searchParams.get(key));
  }
  const clean = new URL('owners.html', incoming);
  for (const id of incoming.searchParams.getAll('project')) clean.searchParams.append('project', id);
  if (['vessel-billing','fleet-help'].includes(view)) clean.searchParams.set('view', view);
  history.replaceState(null, '', clean.pathname + clean.search);
  const el = id => document.getElementById(id);
  if (!window.CountercraftPrivacy) { el('message').textContent = 'The owner entrance could not load. Reconnect and reload.'; return; }
  if (window.CountercraftPrivacy.isLocked()) return;
  const form = el('login');
  const actions = el('actions');
  const validProject = id => typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,95}$/.test(id);
  const mixedScope = incoming.searchParams.getAll('project').length > 1;
  const hasCallback = authFields.some(key => params.has(key));
  let busy = false;
  let open = true;
  function screen(title, message, login = false) {
    if (!open) return;
    el('heading').textContent = title;
    el('message').textContent = message;
    el('status').textContent = '';
    actions.replaceChildren();
    form.hidden = !login;
  }
  function button(label, handler, secondary = false) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    if (secondary) b.className = 'secondary';
    b.addEventListener('click', handler);
    actions.append(b);
  }
  if (mixedScope || (project !== null && !validProject(project))) {
    screen('Check your owner link', 'Ask the person who invited you for a fresh vessel link.');
    button('Open the fleet owner entrance', () => location.replace(new URL('owners.html', incoming).href));
    return;
  }
  const branding = window.BlackFlagBusinessDeck;
  const vesselName = project ? branding?.publicOwnerNames?.get(project) : '';
  if (vesselName) {
    el('brandName').textContent = vesselName;
    const [mark] = branding.logoSources({id:project});
    if (mark) el('brandMark').src = mark;
    document.title = vesselName + ' · Owner sign-in';
  }
  function retire() {
    open = false;
    actions.replaceChildren();
    form.hidden = true;
    form.reset();
  }
  window.addEventListener('pagehide', retire);
  window.addEventListener('countercraft:locked', retire);
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
  if (!window.DarkSkySupabase) {
    screen('Sign-in could not load', 'Reconnect and reload this page.');
    return;
  }
  const client = window.DarkSkySupabase.create({
    url:'https://sjgqqtnuttnkwsoebbqf.supabase.co',
    publishableKey:'sb_publishable_gvWfIBQg4ew2RvVr6CpJSg_8y02QmKy',
    sessionKey:'darkSkySupabaseOwnerSessionV1', guardSession:true
  });
  function signedOut(message = 'Use the email assigned to your business.') {
    screen(vesselName ? 'Owner sign-in' : 'Owner entrance', message, true);
  }
  function enter(vessel) {
    if (!open || window.CountercraftPrivacy.isLocked()) return;
    const next = new URL('owner.html', incoming);
    next.searchParams.set('project', vessel.project_id);
    next.searchParams.set('source', 'invitation');
    next.searchParams.set('view', ['vessel-billing','fleet-help'].includes(view) ? view : 'portal');
    location.replace(next.href);
  }
  function switchAccount() {
    button('Use another account', async () => {
      screen('Signing out', 'Closing this owner session…');
      try { await client.signOut(); } finally { form.reset(); signedOut(); }
    }, true);
  }
  async function checkAssignment() {
    screen('Checking vessel access', 'Looking up your active owner assignment.');
    try {
      const session = await client.currentSession();
      if (!session) { signedOut(); return; }
      const user = await client.user(session);
      if (!open) return;
      if (!user?.id || !user.email_confirmed_at) {
        client.clearSession();
        signedOut('Sign in again using your verified owner email.');
        return;
      }
      const filters = new URLSearchParams({
        select:'vessel:fleet_vessels!inner(project_id,display_name)',
        user_id:'eq.' + user.id, role:'eq.project_owner', active:'eq.true', revoked_at:'is.null'
      });
      if (project !== null) filters.set('vessel.project_id', 'eq.' + project);
      const rows = await client.request('/rest/v1/fleet_memberships?' + filters, {headers:client.headers(session.access_token,false)});
      if (!open) return;
      if (!Array.isArray(rows)) throw new Error('Unexpected membership response');
      const unique = new Map();
      for (const {vessel} of rows) {
        if (validProject(vessel?.project_id) && (project === null || vessel.project_id === project)) unique.set(vessel.project_id,vessel);
      }
      const ships = [...unique.values()].sort((a,b) => (a.display_name || a.project_id).localeCompare(b.display_name || b.project_id));
      if (ships.length === 1) { enter(ships[0]); return; }
      if (ships.length) {
        screen('My ships','Choose the business you want to open.');
        for (const ship of ships) button(ship.display_name || ship.project_id, () => enter(ship));
      } else {
        screen('Awaiting vessel assignment', 'Ask the person who invited you to check your vessel assignment.');
        button('Check assignment again', checkAssignment);
        button('Get assignment help', () => {
          el('status').textContent = 'Reply to your invitation email and ask the sender to check Owner access on the Admiral Command Deck. Include the business name and the email you signed in with.';
        }, true);
      }
      switchAccount();
    } catch (error) {
      if (!open) return;
      if ([401,403].includes(error.status)) { client.clearSession(); signedOut('Please sign in again.'); return; }
      screen('Vessel access could not be checked','Check your connection and try again.');
      button('Try again', checkAssignment);
      switchAccount();
    }
  }
  function setBusy(value) {
    busy = value;
    el('submit').disabled = el('emailLink').disabled = value;
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || !el('email').reportValidity()) return;
    if (!el('password').value) { el('status').textContent = 'Enter your password or request an email link.'; el('password').focus(); return; }
    setBusy(true);
    try {
      await client.signInWithPassword(el('email').value.trim(), el('password').value);
      el('password').value = '';
      if (open) await checkAssignment();
    } catch { if (open) el('status').textContent = 'Sign-in could not finish. Check your details or request an email link.'; }
    finally { setBusy(false); }
  });
  el('emailLink').addEventListener('click', async () => {
    if (busy || !el('email').reportValidity()) return;
    setBusy(true);
    try {
      const redirect = new URL('account-return.html', clean);
      redirect.search = clean.search;
      await client.request('/auth/v1/otp?redirect_to=' + encodeURIComponent(redirect.href), {
        method:'POST', headers:client.headers(), body:JSON.stringify({email:el('email').value.trim(),create_user:false})
      });
      if (open) el('status').textContent = 'If this account can sign in, open the newest email link on this device.';
    } catch { if (open) el('status').textContent = 'The email request could not finish. Please try again.'; }
    finally { setBusy(false); }
  });
  if (hasCallback) {
    client.clearSession();
    try {
      if (['error','error_code','error_description'].some(key => params.has(key))) throw new Error('Expired');
      const type = params.get('type') || '';
      let data;
      if (params.get('access_token')) data = Object.fromEntries(params);
      else if (params.get('token_hash') && ['invite','magiclink','email','signup','recovery'].includes(type)) {
        data = await client.request('/auth/v1/verify', {method:'POST', headers:client.headers(), body:JSON.stringify({type,token_hash:params.get('token_hash')})});
      }
      if (!data?.access_token || !open) throw new Error('No usable credential');
      client.saveSession({...data,flow_type:type});
    } catch { signedOut('Open a fresh sign-in link or use your owner password.'); return; }
  }
  await checkAssignment();
})();
