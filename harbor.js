/* The Harbor PIN unlocks the directory for this visit. Vessel access is checked
   separately by the existing owner and Captain sign-in pages. */
(() => {
  'use strict';
  const privacy = window.CountercraftPrivacy;
  if (privacy?.isLocked()) return;
  const byId = id => document.getElementById(id);
  const gate = byId('gate');
  const form = byId('pin-form');
  const pin = byId('pin');
  const unlock = byId('unlock');
  const notice = byId('notice');
  const lock = byId('lock');
  const directory = byId('directory');
  if (!privacy) {
    notice.textContent = 'The Harbor could not load. Reconnect and reload.';
    return;
  }
  const endpoint = 'https://sjgqqtnuttnkwsoebbqf.supabase.co/rest/v1/rpc/open_fleet_harbor';
  const publishableKey = 'sb_publishable_gvWfIBQg4ew2RvVr6CpJSg_8y02QmKy';
  const projectId = /^[a-z0-9][a-z0-9-]{0,95}$/;
  const localArtwork = /^(?:assets\/)?[a-zA-Z0-9_-]+\.(?:png|jpe?g|webp)$/i;
  const offline = 'Reconnect to the internet to unlock the Harbor.';
  const pilotOrigin = 'https://black-flag-grounds.tv6m8ysvwt.chatgpt.site';
  const hostedHarbor = document.documentElement?.hasAttribute('data-grounds-harbor');
  const fleetBase = hostedHarbor
    ? 'https://jdaniel318-ctrl.github.io/-ikes-wood-signs/' : '';
  const grounds = new Map([
    ['cloverwake', {art:'fleet-cloverwake.webp', path:'/cloverwake'}],
    ['iron-and-acre', {art:'fleet-iron-and-acre.webp', path:'/iron-and-acre'}]
  ]);
  let request = null;

  function closeDirectory(message = '') {
    request?.abort();
    request = null;
    directory.hidden = true;
    directory.replaceChildren();
    lock.hidden = true;
    pin.value = '';
    pin.disabled = false;
    pin.removeAttribute('aria-invalid');
    unlock.disabled = false;
    unlock.textContent = 'Unlock Harbor';
    gate.hidden = false;
    notice.textContent = message;
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function door(label, path, className, accessibleName) {
    const link = element('a', className, label);
    link.href = path;
    link.setAttribute('aria-label', accessibleName);
    return link;
  }

  function shipCard(vessel) {
    const business = grounds.get(vessel.project_id);
    const card = element('article', 'ship');
    const art = element('div', 'ship-art');
    const initials = vessel.display_name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('');
    const monogram = element('span', 'monogram', initials);
    art.setAttribute('aria-hidden', 'true');
    art.append(monogram);
    if (typeof vessel.art_path === 'string' && localArtwork.test(vessel.art_path)) {
      const image = element('img');
      monogram.hidden = true;
      image.alt = '';
      image.addEventListener('error', () => { image.hidden = true; monogram.hidden = false; }, {once:true});
      image.src = business ? (hostedHarbor ? '/' : '') + business.art : fleetBase + vessel.art_path;
      art.append(image);
    }
    const info = element('div', 'ship-info');
    const roles = element('div', 'roles');
    const scope = encodeURIComponent(vessel.project_id);
    roles.append(
      door('Owner sign-in', fleetBase + 'owners.html?project=' + scope, 'role-link', vessel.display_name + ' owner sign-in'),
      door('Captain sign-in', fleetBase + 'owner.html?surface=vessel-captain&project=' + scope, 'role-link captain', vessel.display_name + ' Captain sign-in')
    );
    info.append(element('h3', '', vessel.display_name), roles);
    if (business) {
      const pilot = door('Open grounds pilot', pilotOrigin + business.path + '?from=harbor',
        'role-link', 'Open the ' + vessel.display_name + ' grounds pilot');
      info.append(pilot);
    }
    card.append(art, info);
    return card;
  }

  function openDirectory(vessels) {
    const validVessels = Array.isArray(vessels) && vessels.every(vessel =>
      vessel && typeof vessel.project_id === 'string' && projectId.test(vessel.project_id)
      && typeof vessel.display_name === 'string' && vessel.display_name.trim().length > 0);
    if (!validVessels) throw new Error('Invalid directory');
    const hero = element('div', 'directory-head');
    const title = element('h1', '', 'Fleet Harbor');
    title.tabIndex = -1;
    hero.append(title);
    const ships = element('section', 'ships');
    ships.append(element('h2', '', 'Choose your ship' + (vessels.length ? ' (' + vessels.length + ')' : '')));
    const grid = element('div', 'ship-grid');
    for (const vessel of vessels) grid.append(shipCard(vessel));
    if (vessels.length === 0) ships.append(element('p', '', 'No vessel entrances are listed yet.'));
    ships.append(grid);
    const engine = element('section', 'engine');
    const engineArt = element('img');
    engineArt.src = (hostedHarbor ? '/' : '') + 'engine-brasswork.webp';
    engineArt.alt = '';
    const engineInfo = element('div', 'engine-info');
    engineInfo.append(element('h2', '', 'Engine Room'), element('p', '', 'Fleet operations and Admiral programs, including Wonderwake.'));
    engine.append(engineArt, engineInfo, door('Enter Engine Room', fleetBase + 'index.html?engine=1', 'engine-link', 'Enter the Black Flag Engine Room'));
    directory.replaceChildren(hero, engine, ships);
    if (!hostedHarbor) {
      const ideas = element('button', 'lock-button', 'Open Idea Dock');
      ideas.type = 'button';
      const tools = element('div', 'harbor-idea-entry');
      tools.style.marginBlock = '.45rem';
      tools.append(ideas);
      engineInfo.append(tools);
      const panel = element('section', 'idea-dock');
      panel.hidden = true;
      directory.append(panel);
      ideas.addEventListener('click', async () => {
        ideas.disabled = true;
        ideas.textContent = 'Opening Idea Dock…';
        try {
          const dock = await import('./fleet-idea-dock.mjs');
          if (!directory.contains(panel) || directory.hidden || document.hidden || privacy.isLocked()) return;
          if (!document.getElementById('idea-dock-style')) {
            const sheet = document.createElement('link');
            sheet.id = 'idea-dock-style';
            sheet.rel = 'stylesheet';
            sheet.href = './fleet-idea-dock.css';
            document.head.append(sheet);
          }
          dock.mount(panel, () => { closeDirectory(); pin.focus(); window.scrollTo(0, 0); });
          hero.hidden = engine.hidden = ships.hidden = true;
          panel.hidden = false;
          window.scrollTo(0, 0);
          panel.querySelector('h1').focus({preventScroll:true});
        } catch {
          ideas.textContent = 'Retry opening Idea Dock';
          return;
        } finally {
          ideas.disabled = false;
        }
        ideas.textContent = 'Open Idea Dock';
      });
    }
    gate.hidden = true;
    directory.hidden = false;
    lock.hidden = false;
    title.focus({preventScroll:true});
  }

  // Clearing the directory on departure also clears the PIN and cancels late responses.
  // Nothing that could reopen the Harbor is written into browser storage or a URL.
  directory.addEventListener('click', event => {
    const link = event.target.closest('a[href]');
    if (!link) return;
    event.preventDefault();
    const destination = link.href;
    closeDirectory();
    window.location.assign(destination);
  });
  directory.addEventListener('auxclick', event => {
    if (event.target.closest('a[href]')) {
      // Let the user open a new tab, but leave this tab locked.
      window.setTimeout(closeDirectory, 0);
    }
  });
  lock.addEventListener('click', () => { closeDirectory(); pin.focus(); });
  window.addEventListener('pagehide', () => closeDirectory());
  window.addEventListener('pageshow', event => { if (event.persisted) closeDirectory(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) closeDirectory(); });
  window.addEventListener('blur', () => { if (!directory.hidden || request) closeDirectory(); });
  window.addEventListener('offline', () => closeDirectory(offline));
  window.addEventListener('countercraft:locked', () => closeDirectory());

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (request || privacy.isLocked() || document.hidden) return;
    if (navigator.onLine === false) { closeDirectory(offline); return; }
    if (!/^[0-9]{4}$/.test(pin.value)) {
      notice.textContent = 'Enter exactly four digits.';
      pin.setAttribute('aria-invalid', 'true');
      pin.focus();
      return;
    }
    pin.removeAttribute('aria-invalid');
    const payload = JSON.stringify({p_pin: pin.value});
    const attempt = new AbortController();
    request = attempt;
    pin.value = '';
    pin.disabled = true;
    unlock.disabled = true;
    unlock.textContent = 'Unlocking…';
    notice.textContent = '';
    const timeout = window.setTimeout(() => {
      if (request === attempt) closeDirectory('The Harbor took too long to respond. Try again.');
    }, 15000);
    try {
      const response = await fetch(endpoint, {
        method: 'POST', headers: {apikey: publishableKey, 'Content-Type':'application/json'},
        credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', redirect: 'error',
        signal: attempt.signal, body: payload
      });
      if (!response.ok) throw new Error('Service unavailable');
      const data = await response.json();
      if (request !== attempt || document.hidden || privacy.isLocked()) return;
      if (data?.status === 'open') {
        openDirectory(data.vessels);
      } else if (data?.status === 'locked') {
        closeDirectory('That PIN did not open the Harbor. Check the four digits.');
        pin.setAttribute('aria-invalid', 'true');
        pin.focus();
      } else if (data?.status === 'limited') {
        closeDirectory('Too many attempts. Try again in three minutes.');
      } else if (data?.status === 'unavailable') {
        closeDirectory('The Harbor PIN has not been set. Contact the Admiral.');
      } else {
        throw new Error('Unexpected response');
      }
    } catch {
      if (request === attempt) closeDirectory('The Harbor could not be opened. Check your connection and try again.');
    } finally {
      window.clearTimeout(timeout);
      if (request === attempt) request = null;
    }
  });
  closeDirectory(navigator.onLine === false ? offline : '');
})();
