/* The verified Admiral doorway mounts this office. Only UI navigation and
   summarized, session-bound readbacks belong here. */
(() => {
  'use strict';
  const ike = 'ikes-wood-signs',
    voyage = 'bf-p-fc2816b8254a4845';
  // Harbor positions and artwork. Identity, working names and activity are server reads.
  const harbor = [
    [
      ike,
      'Ike’s Wood Signs',
      'ike_character.png',
      'Shop operations',
      'Orders to review',
      'In production',
      'pickup',
    ],
    [
      'bf-p-f92f87e8ec44',
      'Legacy Plumbing',
      'assets/legacy_plumbing_canonical_logo.jpeg',
      'Service work',
      'Requests to review',
      'Jobs in progress',
      'scheduled',
    ],
    [
      'bor-north-richmond',
      'Signal Restoration',
      'assets/signal_restoration_logo.png',
      'Restoration work',
      'New losses',
      'Jobs in progress',
      'scheduled',
    ],
    [
      'beccas-bloom-shop',
      'Becca’s Bloom Shop',
      'fleet-becca.webp',
      'Flower orders',
      'Orders to review',
      'In preparation',
      'ready',
    ],
    [voyage, 'VoyageKeeper Recovery Test', 'fleet-voyagekeeper.webp'],
    [
      'mugshot-after-dark',
      'Mugs After Dark',
      'fleet-mugs.webp',
      'Mug orders',
      'Designs to review',
      'In production',
      'ready',
    ],
    [
      'grizzly-bear',
      'Grizzly Bear',
      'fleet-grizzly.webp',
      'Equipment orders',
      'Orders to review',
      'In fulfillment',
      'ready',
    ],
    [
      'cloverwake',
      'Cloverwake',
      'fleet-cloverwake.webp',
      'Residential grounds',
      'Service requests',
      'Visits in progress',
      'scheduled',
    ],
    [
      'iron-and-acre',
      'Iron & Acre',
      'fleet-iron-and-acre.webp',
      'Commercial grounds',
      'Requests to review',
      'Work in progress',
      'scheduled',
    ],
  ];
  const ships = new Map(harbor.map((row) => [row[0], row]));
  const tabs = {
    fleet: 'My fleet',
    readiness: 'Readiness',
    access: 'People & access',
    billing: 'Billing & contracts',
    reports: 'Reports & recovery',
    engine: 'Engine Room',
  };
  const paths = {
    fleet: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
    readiness: 'M2 13h5l3-9 4 16 3-9 2 2h3',
    access:
      'M15 20v-2a5 5 0 0 0-10 0v2 M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M17 5a3 3 0 0 1 0 6 M19 15a4 4 0 0 1 3 4',
    billing: 'M3 5h18v14H3z M3 10h18 M6 15h4',
    reports: 'M4 20v-7 M10 20V7 M16 20V3 M22 20V9',
    engine: 'M12 4a8 8 0 1 0 .1 0z M12 4v6 M5 16l5-3 M19 16l-5-3 M12 10a2 2 0 1 0 .1 0z',
    programs: 'M3 4h7v7H3z M14 4h7v7h-7z M3 15h7v6H3z M14 15h7v6h-7z',
    lock: 'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3',
    menu: 'M3 6h18 M3 12h18 M3 18h18',
  };
  const icon = (key) =>
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    paths[key] +
    '"/></svg>';
  const esc = (value) =>
    String(value ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  const plural = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many);
  const stamp = (v) =>
    v && Number.isFinite(Date.parse(v))
      ? new Date(v).toLocaleString(undefined, {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        })
      : 'Time unavailable';
  const date = (v) =>
    v && Number.isFinite(Date.parse(v))
      ? new Date(v).toLocaleDateString(undefined, {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
          timeZone: 'UTC',
        })
      : 'Date unavailable';
  const btn = (action, label, kind = 'link', id = '') =>
    '<button type="button" class="' +
    kind +
    '" data-do="' +
    action +
    '" data-id="' +
    esc(id) +
    '">' +
    esc(label) +
    '</button>';
  const badge = (label, kind = '') => '<span class="badge ' + kind + '">' + esc(label) + '</span>';
  const muted = (text) => '<p class="muted">' + esc(text) + '</p>';
  const metric = (label, value) => '<div><dt>' + esc(label) + '</dt><dd>' + esc(value) + '</dd></div>';
  const panel = (title, body) => '<section class="card"><h2>' + esc(title) + '</h2>' + body + '</section>';
  const friendly = {
    'known-calibration-replay': 'Board orientation',
    'ike-style-b-truth': 'Finished sign proportions',
    'ike-face-grid-fit': 'Letter placement on the sign',
    'proof-signer-finalizer': 'Proof record incomplete',
  };
  const shipFor = (c) =>
    ships.has(c.project_id)
      ? c.project_id
      : c.id.startsWith('ike-') || c.id === 'known-calibration-replay'
        ? ike
        : '';
  function pickupInstant(value) {
    // A calendar day or an unzoned wall time cannot identify a pickup instant.
    const match = typeof value === 'string' && /^(\d{4})-(\d{2})-(\d{2})[T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/i.exec(value.trim());
    if (!match) return NaN;
    const [, year, month, day] = match.map(Number);
    const calendar = new Date(Date.UTC(year, month - 1, day));
    if (calendar.getUTCMonth() !== month - 1 || calendar.getUTCDate() !== day) return NaN;
    return Date.parse(value.trim().replace(' ', 'T'));
  }
  function summarizeOrders(result, id) {
    if (result?.project_id !== id || result.support_role !== 'admiral' || !Array.isArray(result.records))
      throw Error();
    let review = 0,
      production = 0,
      ready = 0,
      scheduled = 0,
      test = 0,
      other = 0,
      next = null;
    let uncertainPickup = false;
    let unclassifiedAt = Infinity;
    let unclassifiedTimeUnknown = false;
    const nextOrders = [];
    const now = Date.now();
    for (const row of result.records) {
      const p = row?.payload;
      if (
        !p ||
        typeof p !== 'object' ||
        typeof row.status !== 'string' ||
        !row.status.trim() ||
        (row.project_id != null && row.project_id !== id) ||
        (p.projectId && p.projectId !== id) ||
        (p.isolation?.projectId && p.isolation.projectId !== id) ||
        (p.namespace && p.namespace !== 'bf.project.' + id)
      )
        throw Error();
      if (p.testMode === true) {
        test++;
        continue;
      }
      const group = window.BlackFlagBusinessDeck.group(row);
      const status = row.status.trim().toLowerCase().replace(/[_-]+/g, ' ');
      if (
        group === 'new' ||
        ['reviewing', 'needs review', 'received', 'needs details', 'quote requested'].includes(status)
      )
        review++;
      else if (
        group === 'inprogress' ||
        ['in preparation', 'in fulfillment', 'on site', 'mitigation in progress'].includes(status)
      )
        production++;
      else if (group === 'ready') ready++;
      else if (status === 'scheduled' || status === 'confirmed') scheduled++;
      else if (group !== 'closed') other++;
      // A requested day, a ready status or a lead-time estimate is not a booked pickup.
      if (group !== 'closed') {
        const pickup = p.pickup;
        const pickupStatus = String(pickup?.status || '').trim().toLowerCase();
        if (pickupStatus && pickupStatus !== 'confirmed') continue;
        if (pickupStatus !== 'confirmed' && !p.confirmedPickupAt) continue;
        const value = pickupStatus === 'confirmed' && pickup.scheduledAt ? pickup.scheduledAt : p.confirmedPickupAt;
        const when = pickupInstant(value);
        // Legacy rows can carry a proposed/confirmed time without identifying
        // whether they came from a rehearsal. Never publish those as pickups.
        if (id === ike && p.testMode !== false) {
          if (!Number.isFinite(when)) unclassifiedTimeUnknown = true;
          else if (when >= now) unclassifiedAt = Math.min(unclassifiedAt, when);
          continue;
        }
        if (!Number.isFinite(when)) {
          uncertainPickup = true;
          continue;
        }
        if (when < now || (next !== null && when > next)) continue;
        if (when !== next) {
          next = when;
          nextOrders.length = 0;
        }
        if (id === ike) {
          const reference = [p.id, row.order_id, row.id].find(v => typeof v === 'string' && v.trim());
          nextOrders.push({ reference: reference?.trim() || null, status: row.status.trim() });
        }
      }
    }
    const classificationUnavailable = unclassifiedTimeUnknown ||
      (Number.isFinite(unclassifiedAt) && (next === null || unclassifiedAt <= next));
    if (uncertainPickup || classificationUnavailable) {
      next = null;
      nextOrders.length = 0;
    }
    return { review, production, ready, scheduled, test, other, next, at: result.read_at,
      pickupState: classificationUnavailable ? 'classification_unavailable'
        : uncertainPickup ? 'time_unavailable' : next === null ? 'none_confirmed' : 'confirmed',
      ...(id === ike ? { nextOrders } : {}) };
  }
  // This is a directory of installed tools. Membership, subscriptions and ship records
  // continue to come from their own registries when the corresponding workspace opens.
  const catalogGroups = [
    {name:'Shared services', key:'services', items:[
      ['Carvewright','carvewright','Sign design & CNC handoff','Position lettering on a board photo, as Ike does, then prepare outlines for the shop’s CNC software.','Open studio','catalogCarvewright'],
      ['Fleet Studio','studio','Video production','Make a customer pitch, a teaching moment or a game preview.','Open Fleet Studio','catalogStudio'],
      ['ScheduleJoe','schedulejoe','Construction scheduling','Plan lots, coordinate vendors and review construction schedules in Bootstrap Build.','Open schedules','catalogSchedule'],
      ['Quotes & invoices','quartermaster','Quartermaster','Build estimates and invoices from each business’s parts and pricing.','Open documents','catalogQuotes'],
      ['Fleet payments','payments','Billing & receipts','Review invoice links, service rates and payments for each business.','Open payments','catalogPayments','./fleet-payments.html'],
      ['Streetwise','streetwise','Field service','Look up a service address and review suggestions for a field visit.','Look up an address','catalogStreetwise','./streetwise.html']
    ]},
    {name:'Learning',key:'learning',items:[
      ['Wonderwake','wonderwake','Lantern Harbor','Choose an explorer, visit a learning station or continue a saved lesson in the family preview.','Enter Lantern Harbor','catalogWonderwake']
    ]},
    {name:'Games',key:'games',items:[
      ['Fleet Arcade','arcade','Game collection','Play Harbor Sluggers, Lantern Run, and more.','Browse arcade','catalogArcade'],
      ['Black Flag Regatta','regatta','Sunset Harbor','Choose your boat and race the currents of Sunset Harbor.','Enter race','catalogRegatta'],
      ['Stormwake','stormwake','Solo adventure','Set out on a solo adventure or pick up your last voyage.','Open adventure','catalogStormwake']
    ]},
    {name:'Travel',key:'travel',items:[
      ['Valley Notes','valley-notes','Private trip guide','Open the Shenandoah guide for places to visit, meals and trip plans.','Open trip guide','catalogValley','https://valley-notes-shenandoah-nov26.tv6m8ysvwt.chatgpt.site']
    ]}
  ];

  function mountCatalog(deck, onBack) {
    const page = document.createElement('section');
    page.id = 'fleetCatalog';
    page.hidden = true;
    page.setAttribute('aria-labelledby','catalogTitle');
    const attrs = {
      catalogWonderwake:'data-open-lantern aria-haspopup="dialog" aria-controls="lantern-harbor"',
      catalogArcade:'data-watch-arcade data-fleet-collection',
      catalogSchedule:'data-schedulejoe-open'
    };
    function catalogRow([name, mark, subtitle, detail, action, id, href]) {
      const tag = href ? 'a' : 'button';
      const target = href
        ? 'href="'+esc(href)+'" target="_blank" rel="noopener noreferrer"'
        : 'type="button" '+(attrs[id] || '');
      const label = name+' — '+action+(href ? ' (opens in a new tab)' : '');
      const availability = id === 'catalogCarvewright'
        ? '<small class="catalog-state">Local studio · registration pending</small>' : '';
      return '<li><'+tag+' class="catalog-row" id="'+id+'" '+target+' aria-label="'+esc(label)+'">'+
        '<img src="catalog-'+mark+'.webp" width="30" height="30" alt="">'+
        '<span class="catalog-wording"><strong>'+esc(name)+'</strong>'+
        '<small class="catalog-subtitle">'+esc(subtitle)+'</small>'+
        '<span class="catalog-description">'+esc(detail)+'</span>'+availability+'</span>'+
        '<span class="catalog-arrow" aria-hidden="true">'+(href ? '↗' : '→')+'</span></'+tag+'></li>';
    }
    function gameCard([name, , , detail, action, id]) {
      return '<li><button type="button" class="catalog-row" id="'+id+'" '+(attrs[id] || '')+
        ' aria-label="'+esc(name+' — '+action)+'" aria-describedby="'+id+'Description">'+
        '<span class="game-print" aria-hidden="true"></span>'+
        '<span class="game-copy"><strong class="game-name">'+esc(name)+'</strong>'+
        '<span class="game-description" id="'+id+'Description">'+esc(detail)+'</span></span>'+
        '<span class="game-launch">'+esc(action)+'<span class="game-chevron" aria-hidden="true">→</span></span>'+
        '</button></li>';
    }
    function catalogPanel(group) {
      const games = group.key === 'games';
      const overview = games
        ? '<ul class="catalog-links" data-games-overview><li><button type="button" class="catalog-row" id="catalogBrowseGames" aria-controls="catalogGameList">' +
          '<img src="catalog-regatta.webp" width="30" height="30" alt=""><span class="catalog-wording"><strong>See all ' + group.items.length +
          ' games</strong></span><span class="catalog-arrow" aria-hidden="true">→</span></button></li></ul>'
        : '';
      return '<section class="catalog-group" data-catalog-group="'+group.key+'" aria-labelledby="catalog-'+group.key+'">'+
        '<div class="catalog-panel-body"><h3 id="catalog-'+group.key+'">'+esc(group.name)+'</h3>'+
        overview+'<ul class="catalog-links"'+(games?' id="catalogGameList"':'')+'>'+group.items.map(games ? gameCard : catalogRow).join('')+'</ul></div>'+
        '<div class="catalog-art" aria-hidden="true"></div></section>';
    }
    const filters = [{name:'All',key:'all'}, ...catalogGroups].map(group =>
      '<button type="button" data-catalog-filter="'+group.key+'" aria-controls="catalogPanels" aria-pressed="'+(group.key==='all')+'">'+esc(group.name)+'</button>').join('');
    page.innerHTML = '<div class="catalog-bar"><div><img src="black_flag_platform_icon.png" width="36" height="36" alt=""><b>Black Flag</b></div><button type="button" id="catalogBack"></button></div>'+
      '<main class="catalog-main"><header class="catalog-title"><h2 id="catalogTitle" tabindex="-1">Services &amp; programs</h2></header>'+
      '<div class="catalog-filters" role="group" aria-label="Show category">'+filters+'</div><p id="catalogStatus" role="status"></p>'+
      '<div class="catalog-panels" id="catalogPanels">'+catalogGroups.map(catalogPanel).join('')+'</div></main>';
    deck.append(page);
    let home = '', returnScroll = 0;
    const status = page.querySelector('#catalogStatus');
    function select(key) {
      page.dataset.category = key;
      page.querySelector('[data-games-overview]').hidden = key !== 'all';
      page.querySelector('#catalogGameList').hidden = key === 'all';
      page.querySelectorAll('[data-catalog-filter]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.catalogFilter===key)));
      page.querySelectorAll('[data-catalog-group]').forEach(group => {group.hidden = key !== 'all' && group.dataset.catalogGroup !== key;});
    }
    function clear() {
      home = '';
      page.hidden = true;
      delete deck.dataset.catalog;
      status.textContent = '';
    }
    function back() {
      if (!home) return;
      const target = home;
      clear();
      onBack(target);
      if (target==='admiral') deck.scrollTop = returnScroll;
    }
    page.addEventListener('click',async event=>{
      const button = event.target.closest('button');
      if (!button || page.hidden) return;
      if (button.id==='catalogBrowseGames') {
        select('games');
        page.querySelector('#catalogGameList .catalog-row').focus();
        return;
      }
      if (button.id==='catalogBack') { back(); return; }
      if (button.dataset.catalogFilter) { select(button.dataset.catalogFilter); return; }
      const launch = {
        catalogCarvewright:()=>window.CarvewrightFleet?.open('catalog'),
        catalogStudio:()=>window.BlackFlagFleetStudio?.open(button) ?? false,
        catalogStormwake:()=>window.BlackFlagFUNProgram?.open(),
        catalogQuotes:()=>window.BlackFlagQuartermasterUI?.open()
      }[button.id];
      if (!launch) return;
      status.textContent = '';
      button.focus({preventScroll:true});
      const origin = home;
      try {
        const launched = await launch();
        if (launched===false && home===origin) status.textContent = 'This workspace could not open. Check your connection and try again.';
      } catch (_) {
        if (home===origin) status.textContent = 'This workspace could not open. Try again.';
      }
    });
    new MutationObserver(()=>{
      if (home && (deck.classList.contains('hidden') || deck.getAttribute('aria-hidden')==='true')) clear();
    }).observe(deck,{attributes:true,attributeFilter:['class','aria-hidden']});
    for (const event of ['darksky:admiral-session-ended','darksky:admiral-session-unavailable','pagehide'])
      window.addEventListener(event,clear);
    return {open(source) {
      if (!window.DarkSkyAdmiralSession?.status()?.reusable || deck.classList.contains('hidden')) return;
      home = source;
      returnScroll = deck.scrollTop;
      page.querySelector('#catalogBack').textContent = source==='engine'?'← Back to Engine Room':'← Back to Admiral Deck';
      page.hidden = false;
      deck.dataset.catalog = 'open';
      select('all');
      page.scrollTop = deck.scrollTop = 0;
      page.querySelector('#catalogTitle').focus({preventScroll:true});
    }, clear};
  }

  function mount(deck, api, css) {
    const host = document.createElement('div');
    host.id = 'admiralFleetOffice';
    host.hidden = true;
    deck.prepend(host);
    const root = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = css;
    root.append(style);
    const shell = document.createElement('div');
    shell.className = 'shell';
    root.append(shell);
    const nav = (key, label = tabs[key]) =>
      '<button class="nav" data-do="' + key + '">' + icon(key) + '<span>' + label + '</span></button>';
    shell.innerHTML =
      '<aside><div class="brand"><img src="black_flag_platform_icon.png" alt=""><div><strong>Black Flag</strong><small>Admiral workspace</small></div><button data-do="menu" aria-expanded="false" aria-controls="officeNav" aria-label="Workspace navigation">' +
      icon('menu') +
      '</button></div><nav id="officeNav" aria-label="Admiral workspace">' +
      Object.keys(tabs)
        .slice(0, 5)
        .map((k) => nav(k))
        .join('') +
      nav('programs', 'Services &amp; programs') +
      '<div class="utility">' +
      nav('engine') +
      '<small>Programs, tools &amp; Idea Dock</small>' +
      nav('lock', 'Lock workspace') +
      '</div></nav></aside><main><header><div class="crumb"></div><small class="session">Admiral session</small></header><div class="content"></div></main>';
    const content = root.querySelector('.content'),
      main = root.querySelector('main');
    const busy = Symbol('loading');
    const pending = new Map();
    let session = 0,
      generation = 0,
      page = 'fleet',
      selected = '',
      cache = new Map(),
      assessing = false,
      assessmentError = '',
      status = '';
    const current = () =>
      !!session &&
      !host.hidden &&
      !deck.classList.contains('hidden') &&
      deck.getAttribute('aria-hidden') !== 'true' &&
      window.DarkSkyAdmiralSession?.status().startedAt === session &&
      window.DarkSkyAdmiralSession.status().reusable;
    const name = (id) =>
      cache.get('watch')?.records?.find((v) => v.project_id === id)?.display_name ||
      ships.get(id)?.[1] ||
      'Fleet verification';
    const read = (key, fn) => {
      if (cache.has(key)) return;
      const ticket = generation,
        attempt = Symbol(key);
      pending.set(key, attempt);
      const active = () => ticket === generation && pending.get(key) === attempt && current();
      cache.set(key, busy);
      Promise.resolve()
        .then(() => {
          if (!active()) throw Error();
          return fn();
        })
        .then(
          (value) => {
            if (active()) {
              pending.delete(key);
              cache.set(key, value);
              paint();
            }
          },
          () => {
            if (active()) {
              pending.delete(key);
              cache.set(key, null);
              paint();
            }
          },
        );
    };
    const waiting = (key, label) =>
      cache.get(key) === busy
        ? 'Reading ' + label + '…'
        : label[0].toUpperCase() + label.slice(1) + ' unavailable';
    const stopped = () => {
      session = 0;
      generation++;
      pending.clear();
      cache.clear();
      root.querySelector('.crumb').replaceChildren();
      selected = '';
      assessing = false;
      assessmentError = '';
      status = '';
      host.hidden = true;
      delete deck.dataset.fleetOffice;
      content.replaceChildren();
    };
    function open() {
      stopped();
      const s = window.DarkSkyAdmiralSession?.status();
      if (!s?.reusable || !s.startedAt) return;
      session = s.startedAt;
      host.hidden = false;
      deck.dataset.fleetOffice = 'open';
      deck.setAttribute('aria-label', 'Admiral workspace');
      deck.removeAttribute('aria-labelledby');
      go('fleet');
    }
    function go(view, id = '') {
      if (!current()) return;
      page = view;
      selected = ships.has(id) ? id : '';
      status = '';
      root.querySelector('aside').classList.remove('expanded');
      root.querySelector('[data-do="menu"]').setAttribute('aria-expanded', 'false');
      if (page === 'fleet' || page === 'ship' || page === 'reports') {
        read('watch', () => window.DarkSkyReadAdmiralWatch());
        if (page === 'reports' && selected) read('spine', () => window.DarkSkyReadFleetSpine());
      }
      if (page === 'billing' || page === 'fleet' || (page === 'ship' && selected === voyage))
        read('billing', async () => {
          const d = await window.DarkSkyReadAdmiralBilling();
          if (
            d?.mode !== 'sandbox' ||
            !Array.isArray(d.accounts) ||
            !Array.isArray(d.to_check) ||
            d.accounts.some(
              (a) => !a?.project_id || !Array.isArray(a.invoices) || a.invoices.some((i) => !i?.event_type),
            )
          )
            throw Error();
          return d;
        });
      if (page === 'ship' && selected && selected !== voyage) {
        const id = selected;
        if (cache.get('orders/' + id) !== busy) cache.delete('orders/' + id);
        read('orders/' + id, async () => summarizeOrders(await api.orders(id), id));
      }
      if (page === 'access') {
        read('owners', async () => {
          const v = await window.DarkSkyReadOwnerRoster();
          if (!Array.isArray(v) || v.some((r) => !Array.isArray(r.owners))) throw Error();
          return v;
        });
        const scope = selected;
        read('appointments/' + scope, async () => {
          const d = await api.appointments(scope);
          if (
            !Array.isArray(d?.records) ||
            d.records.some((r) => !r?.project_id || (scope && r.project_id !== scope))
          )
            throw Error();
          return d.records;
        });
      }
      paint();
      deck.scrollTop = main.scrollTop = 0;
      content.querySelector('h1')?.focus({ preventScroll: true });
    }
    function readiness() {
      const r = api.assessment();
      if (
        !r?.runId ||
        !r.at ||
        !r.build ||
        !Array.isArray(r.checks) ||
        !r.checks.length ||
        r.checks.some((c) => !c?.id || !['fail', 'warn', 'pass'].includes(c.state)) ||
        new Set(r.checks.map((c) => c.id)).size !== r.checks.length
      )
        return null;
      const holds = r.checks.filter((c) => c.state === 'fail'),
        watch = r.checks.filter((c) => c.state === 'warn');
      if (holds.length !== r.criticalFailures || watch.length !== r.warnings) return null;
      return { r, holds, watch };
    }
    const assessmentTime = (a) =>
      a ? 'Last assessed ' + stamp(a.r.at) + ' · Build ' + a.r.build : 'Assessment unavailable';
    const groupHolds = (a) =>
      [...new Set(a.holds.map(shipFor))].map((id) => [id, a.holds.filter((c) => shipFor(c) === id)]);
    const title = (label, sub = '', art = '', action = '') =>
      '<div class="title">' +
      (art ? '<img src="' + art + '" alt="">' : '') +
      '<div><h1 tabindex="-1">' +
      esc(label) +
      '</h1>' +
      (sub ? muted(sub) : '') +
      '</div>' +
      action +
      '</div>';
    const findings = (rows) =>
      rows
        .map(
          (c) =>
            '<details class="finding" data-key="' +
            esc(c.id) +
            '"><summary><span><b>' +
            esc(c.id === 'known-calibration-replay' && c.state === 'warn' ? 'Board length estimate' : friendly[c.id] || c.label) +
            '</b>' +
            (friendly[c.id] ? '<small>' + esc(c.label) + '</small>' : '') +
            '</span>' +
            badge(c.state === 'fail' ? 'Hold' : 'Watch', c.state) +
            '</summary>' +
            muted(c.detail || 'Detail unavailable') +
            '</details>',
        )
        .join('');
    function invoiceAmount(i) {
      return window.BlackFlagVesselBilling.money(
        i.event_type === 'invoice.paid' ? i.paid_minor : i.due_minor,
        i.currency,
      );
    }
    function latestActivity() {
      const data = cache.get('billing');
      if (!data?.accounts) return muted(waiting('billing', 'sandbox receipts'));
      const latest = data.accounts
        .filter((a) => ships.has(a.project_id))
        .flatMap((a) => a.invoices.map((i) => ({ a, i })))
        .filter((x) => Number.isFinite(Date.parse(x.i.recorded_at)))
        .sort((x, y) => Date.parse(y.i.recorded_at) - Date.parse(x.i.recorded_at))[0];
      if (!latest) return muted('No linked sandbox receipts.');
      const { a, i } = latest;
      return (
        '<h2>' +
        esc(name(a.project_id)) +
        '</h2>' +
        muted(
          a.service +
            (i.billing_reason === 'subscription_cycle' ? ' renewal' : '') +
            ' · ' +
            invoiceAmount(i),
        ) +
        muted('Sandbox receipt recorded ' + date(i.recorded_at)) +
        btn('billing', 'View sandbox billing →', 'link', a.project_id)
      );
    }
    function fleet(a) {
      const rows = harbor
        .map(([id, , art]) => {
          const n = a?.holds.filter((c) => shipFor(c) === id).length;
          return (
            '<button class="ship" data-do="ship" data-id="' +
            id +
            '"><img alt="" src="' +
            art +
            '"><b>' +
            esc(name(id)) +
            '</b>' +
            (n ? badge(plural(n, 'hold'), 'fail') : '') +
            (id === voyage ? badge('Sandbox', 'sandbox') : '') +
            '<span class="arrow" aria-hidden="true">›</span></button>'
          );
        })
        .join('');
      const attention =
        (a
          ? '<div class="big"><strong>' +
            a.holds.length +
            '</strong> open holds</div>' +
            muted(assessmentTime(a)) +
            groupHolds(a)
              .map(
                ([id, items]) =>
                  '<div class="line"><span>' +
                  esc(name(id)) +
                  '</span><b class="coral">' +
                  items.length +
                  '</b></div>',
              )
              .join('') +
            muted(plural(a.r.checks.length, 'check') + ' · ' + plural(a.watch.length, 'watch item'))
          : muted('Assessment unavailable. Run readiness to see current holds.')) +
        btn('readiness', a?.holds.length ? 'Review holds →' : 'View readiness →', 'primary');
      return (
        title(
          'My fleet',
          plural(harbor.length, 'ship') +
            ' in the Harbor' +
            (cache.get('watch') === null ? ' · Live registry unavailable' : ''),
        ) +
        '<div class="columns"><section class="card directory"><h2>Ship directory</h2>' +
        rows +
        '</section><div class="stack"><button class="mobile-attention" data-do="readiness"><span><b>Needs attention</b><small>' +
        esc(
          a
            ? plural(a.holds.length, 'open hold') + ' · ' + plural(a.watch.length, 'watch item')
            : 'Assessment unavailable',
        ) +
        '</small></span><span class="arrow">›</span></button><section class="card attention"><small class="eyebrow">Fleet readiness</small><h2>Needs attention</h2>' +
        attention +
        '</section><section class="card"><small class="eyebrow">Latest billing activity</small>' +
        latestActivity() +
        '</section></div></div>'
      );
    }
    function operations(id, row) {
      if (id === voyage) {
        const b = cache.get('billing'),
          accounts = b?.accounts?.filter((a) => a.project_id === id);
        return panel(
          'Support test · Sandbox',
          accounts?.length
            ? accounts
                .map(
                  (a) =>
                    '<dl>' +
                    metric(a.service, window.BlackFlagVesselBilling.money(a.monthly_usd_minor, 'usd')) +
                    metric('Invoices', a.invoices.length) +
                    metric('Next test billing date', date(a.next_period_at)) +
                    '</dl>',
                )
                .join('')
            : muted(accounts ? 'No linked sandbox service.' : waiting('billing', 'sandbox billing')),
        );
      }
      const key = 'orders/' + id,
        o = cache.get(key),
        valid = o && o !== busy,
        missing = o === busy ? 'Reading…' : 'Count unavailable';
      const third =
        row[6] === 'pickup'
          ? [
              'Next pickup',
              !valid ? (o === busy ? 'Reading…' : 'Schedule unavailable')
                : o.pickupState === 'none_confirmed' ? 'No upcoming pickup confirmed in these orders'
                : o.pickupState === 'classification_unavailable' ? 'Schedule unavailable: an older record needs review'
                : o.pickupState === 'time_unavailable' ? 'Confirmed pickup time unavailable'
                : new Date(o.next).toLocaleString(undefined, {
                    month: 'short', day: 'numeric', year: 'numeric',
                    hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
                  }),
            ]
          : row[6] === 'scheduled'
            ? ['Scheduled', valid ? o.scheduled : missing]
            : ['Ready for pickup', valid ? o.ready : missing];
      return panel(
        row[3],
        '<dl>' +
          metric(row[4], valid ? o.review : missing) +
          metric(row[5], valid ? o.production : missing) +
          metric(...third) +
          '</dl>' +
          (id === ike && o?.nextOrders?.length
            ? '<details class="finding" data-key="ike-pickup-' + o.next + '"><summary>' +
              (o.nextOrders.length === 1 ? 'View pickup order' : 'View ' + o.nextOrders.length + ' pickup orders') +
              '</summary><dl>' + o.nextOrders.map(order =>
                metric(order.reference || 'Order reference unavailable', order.status)).join('') + '</dl></details>'
            : '') +
          muted(
            valid
              ? 'Fleet order records · ' +
                  stamp(o.at) +
                  (o.test ? ' · ' + plural(o.test, 'test order') + ' excluded' : '') +
                  (o.other ? ' · ' + plural(o.other, 'order') + ' with another status' : '')
              : waiting(key, 'order records'),
          ) +
          (o !== busy ? btn('refreshWork', 'Refresh work', 'link', id) : ''),
      );
    }
    function ship(a) {
      const id = selected,
        row = ships.get(id),
        own = a?.holds.filter((c) => shipFor(c) === id) || [],
        v = cache.get('watch')?.records?.find((v) => v.project_id === id);
      const notes =
        (v?.current_work ? muted(v.current_work) : '') +
        (v?.reported_at
          ? muted(
              'Captain report · ' +
                stamp(v.reported_at) +
                (Date.now() - Date.parse(v.reported_at) > 7 * 86400000 ? ' · Stale report' : ''),
            )
          : '');
      const issues =
        Number.isSafeInteger(v?.unresolved_issues) && v.unresolved_issues > 0
          ? muted(
              plural(v.unresolved_issues, 'reported issue') +
                (v.issue_summary ? ' · ' + v.issue_summary : ''),
            )
          : '';
      return (
        title(name(id), 'Ship report · Admiral read-only view', row[2]) +
        operations(id, row) +
        '<div class="columns report">' +
        panel(
          'Needs attention',
          (own.length ? badge(plural(own.length, 'hold'), 'fail') : '') +
            muted(assessmentTime(a)) +
            issues +
            (own.length ? findings(own) : a ? muted('No holds for this ship in this assessment.') : '') +
            btn('readiness', 'View fleet readiness →'),
        ) +
        panel(
          'Ship tools',
          tool('access', 'People & access', 'Owner and Captain assignments', id) +
            tool('billing', 'Billing & contracts', 'Services linked to this ship', id) +
            tool('reports', 'Reports & activity', 'Evidence and ship history', id),
        ) +
        '</div>' +
        (notes ? panel('Latest Captain report', notes) : '')
      );
    }
    function tool(action, label, detail, id = '') {
      return (
        '<button class="tool" data-do="' +
        action +
        '" data-id="' +
        esc(id) +
        '"><span><b>' +
        esc(label) +
        '</b><small>' +
        esc(detail) +
        '</small></span><span class="arrow">›</span></button>'
      );
    }
    function ready(a) {
      const run = btn('assess', assessing ? 'Assessing…' : 'Run assessment →', 'secondary');
      let html = title('Fleet readiness', assessmentTime(a), '', run);
      if (assessmentError) html += muted(assessmentError);
      if (!a) return html + panel('Assessment unavailable', muted('Run an assessment to check this build.'));
      const groups = groupHolds(a);
      // Only group dependencies explicitly identified by the readiness runner.
      const linked = a.holds.some((c) => c.id === 'proof-signer-finalizer')
        ? a.watch.filter((c) =>
            /^Blocked by upstream (?:Proof Signer|proof settlement)/i.test(c.detail || ''),
          )
        : [];
      const remaining = a.watch.filter((c) => !linked.includes(c));
      const watches = (rows, label, key) =>
        rows.length
          ? '<details class="card watch-group" data-key="' +
            key +
            '"><summary>' +
            label +
            ' (' +
            rows.length +
            ')</summary>' +
            findings(rows) +
            '</details>'
          : '';
      return (
        html +
        '<div class="numbers">' +
        [
          ['Open holds', a.holds.length, 'coral'],
          ['Watch items', a.watch.length, 'gold'],
          ['Checks assessed', a.r.checks.length, 'mint'],
        ]
          .map(([l, n, c]) => '<div class="card"><strong class="' + c + '">' + n + '</strong>' + l + '</div>')
          .join('') +
        '</div><div class="groups">' +
        (groups.length
          ? groups
              .map(
                ([id, rows]) =>
                  '<section class="card"><small class="eyebrow">' +
                  (id ? 'Ship findings' : 'Fleet findings') +
                  '</small><div class="between"><h2>' +
                  esc(name(id)) +
                  '</h2>' +
                  badge(plural(rows.length, 'hold'), 'fail') +
                  '</div>' +
                  findings(rows) +
                  (rows.some((c) => c.id === 'proof-signer-finalizer')
                    ? muted('The assessment could not confirm its saved proof record.') +
                      watches(linked, 'Related watch items', 'proof-watch')
                    : '') +
                  (id ? btn('ship', 'Open ship report →', 'secondary', id) : '') +
                  '</section>',
              )
              .join('')
          : panel('Open holds', muted('No open holds in this assessment.'))) +
        '</div>' +
        watches(remaining, linked.length ? 'Other watch items' : 'Watch items', 'watches')
      );
    }
    function billing() {
      const d = cache.get('billing');
      let html = title(tabs.billing, selected ? name(selected) : 'Fleet services');
      if (!d?.accounts)
        return (
          html +
          panel('Sandbox billing', muted(waiting('billing', 'sandbox receipts'))) +
          (d === busy ? '' : btn('refresh', 'Refresh receipts', 'secondary')) +
          (!selected ? btn('contracts', 'Open Contracts & Services →') : '')
        );
      const accounts = selected ? d.accounts.filter((a) => a.project_id === selected) : d.accounts;
      if (!accounts.length)
        html += panel(
          'Linked services',
          muted('No linked sandbox service for ' + (selected ? 'this ship.' : 'the fleet.')),
        );
      for (const a of accounts) {
        html +=
          '<section class="card"><div class="between"><small class="eyebrow">Linked service</small>' +
          badge('Sandbox', 'sandbox') +
          '</div><dl class="service">' +
          metric(a.vessel, a.service) +
          metric('Agreed monthly price', window.BlackFlagVesselBilling.money(a.monthly_usd_minor, 'usd')) +
          metric('Next test billing date', a.status === 'canceled' ? 'Canceled' : date(a.next_period_at)) +
          '</dl></section>';
        html +=
          '<section class="card"><div class="between"><h2>Invoice history</h2><small>' +
          plural(a.invoices.length, 'invoice') +
          '</small></div>' +
          a.invoices
            .map(
              (i) =>
                '<div class="invoice"><div><b>' +
                esc(i.invoice_number || i.invoice_id) +
                '</b><small>' +
                (i.billing_reason === 'subscription_cycle' ? 'Renewal · ' : '') +
                'Receipt recorded ' +
                esc(date(i.recorded_at)) +
                '</small></div><strong>' +
                esc(invoiceAmount(i)) +
                '</strong>' +
                badge(
                  window.BlackFlagVesselBilling.label(i.event_type),
                  i.event_type === 'invoice.paid' ? 'sandbox' : '',
                ) +
                '</div>',
            )
            .join('') +
          (!a.invoices.length ? muted('Awaiting the first invoice receipt.') : '') +
          '</section>';
      }
      html +=
        '<section class="card"><small class="eyebrow">Fleet billing · Sandbox</small><h2>' +
        plural(d.to_check.length, 'receipt') +
        ' awaiting assignment</h2>' +
        (d.to_check.length ? muted('A verified ship and service are needed to assign these receipts.') : '') +
        '</section>' +
        btn('refresh', 'Refresh receipts', 'secondary');
      return (
        html +
        (!selected
          ? btn('ledger', 'Open billing ledger →') + btn('contracts', 'Open Contracts & Services →')
          : '')
      );
    }
    function access() {
      const owners = cache.get('owners'),
        key = 'appointments/' + selected,
        captains = cache.get(key);
      const cards = (selected ? [selected] : harbor.map((r) => r[0]))
        .map((id) => {
          const v = owners?.find?.((r) => r.project_id === id),
            rows = captains?.filter?.((r) => r.project_id === id);
          const people = v
            ? v.owners
                .map((o) =>
                  esc((o.primary ? 'Primary owner' : 'Owner') + ' · ' + (o.email || 'Email unavailable')),
                )
                .join('<br>') || 'No active owner assignment'
            : esc(waiting('owners', 'owner assignment'));
          const crew = rows
            ? rows
                .map((r) => esc((r.candidate_email || 'Captain account') + ' · ' + r.status))
                .join('<br>') || 'No Captain appointment recorded'
            : esc(waiting(key, 'Captain appointments'));
          return panel(
            name(id),
            '<dl>' + metricHtml('Owner', people) + metricHtml('Captain', crew) + '</dl>',
          );
        })
        .join('');
      return (
        title(tabs.access, selected ? name(selected) : 'Fleet assignments') +
        cards +
        btn('refreshAccess', 'Refresh assignments', 'secondary') +
        (!selected ? btn('manage', 'Manage access →', 'secondary') : '')
      );
    }
    function metricHtml(l, sanitized) {
      return '<div><dt>' + l + '</dt><dd>' + sanitized + '</dd></div>';
    }
    function reports(a) {
      if (!selected)
        return (
          title(tabs.reports) +
          panel(
            'Fleet evidence',
            muted(assessmentTime(a)) +
              btn('readiness', 'View readiness') +
              (a && !a.r.retained ? btn('export', 'Download readiness report', 'secondary') : '') +
              btn('recovery', 'Export recovery snapshot', 'secondary'),
          )
        );
      const v = cache.get('watch')?.records?.find((r) => r.project_id === selected),
        sp = cache.get('spine'),
        vessel = sp?.vessels?.find((r) => r.project_id === selected);
      const events =
        vessel && Array.isArray(sp.recent_events)
          ? sp.recent_events.filter((e) => e.vessel_id === vessel.vessel_id)
          : null;
      return (
        title('Reports & activity', name(selected)) +
        panel(
          'Captain report',
          muted(v?.current_work || 'Current work unavailable') +
            muted(v?.reported_at ? 'Reported ' + stamp(v.reported_at) : 'Report date unavailable') +
            (v?.issue_summary ? muted(v.issue_summary) : ''),
        ) +
        panel(
          'Recent ship activity',
          events
            ? events
                .map(
                  (e) =>
                    '<div class="line"><b>' +
                    esc(String(e.event_type).replaceAll('_', ' ')) +
                    '</b><small>' +
                    esc(stamp(e.created_at)) +
                    '</small></div>',
                )
                .join('') || muted('No events for this ship in the latest fleet activity.')
            : muted(waiting('spine', 'ship activity')),
        ) +
        btn('downloadShip', 'Download ship report', 'secondary', selected)
      );
    }
    function engine() {
      return (
        title('Engine Room', 'Programs, tools & Idea Dock') +
        panel(
          'Fleet tools',
          tool('foundry', 'The Foundry', 'Open Idea Dock and fleet trials') +
            tool('govern', 'Build & Govern', 'Commission ships and manage fleet programs') +
            tool('programs', 'Services & programs', 'Carvewright, Wonderwake, Fleet Arcade and other workspaces') +
            tool('registry', 'Program reports', 'Review registered fleet programs and their activity'),
        ) +
        btn('exit', 'Return to Engine home →', 'secondary')
      );
    }
    function paint() {
      if (!current()) return;
      const a = readiness(),
        active = page === 'ship' ? 'fleet' : page;
      const focus = root.activeElement,
        previous = focus?.closest('[data-do]'),
        focusedFinding = focus?.closest('details')?.dataset.key,
        remembered = [...content.querySelectorAll('details[open]')].map((n) => n.dataset.key);
      root
        .querySelectorAll('.nav')
        .forEach((b) => b.setAttribute('aria-current', b.dataset.do === active ? 'page' : 'false'));
      root.querySelector('.crumb').innerHTML =
        'Admiral Deck <span>/</span> ' +
        (selected
          ? btn('fleet', 'My fleet') +
            ' <span>/</span> ' +
            (page === 'ship'
              ? 'Ship report'
              : btn('ship', name(selected), 'link', selected) + ' <span>/</span> ' + esc(tabs[page]))
          : esc(tabs[page]));
      content.innerHTML =
        { fleet, ship, readiness: ready, billing, access, reports, engine }[page](a) +
        (status ? '<p role="status">' + esc(status) + '</p>' : '');
      for (const d of content.querySelectorAll('details'))
        if (remembered.includes(d.dataset.key)) d.open = true;
      const run = content.querySelector('[data-do="assess"]');
      if (run) run.disabled = assessing;
      if (previous && !previous.isConnected)
        [...root.querySelectorAll('[data-do]')]
          .find((b) => b.dataset.do === previous.dataset.do && b.dataset.id === previous.dataset.id)
          ?.focus({ preventScroll: true });
      else if (focusedFinding)
        [...content.querySelectorAll('details')]
          .find((d) => d.dataset.key === focusedFinding)
          ?.querySelector('summary')
          ?.focus({ preventScroll: true });
      else if (focus?.tagName === 'H1') content.querySelector('h1')?.focus({ preventScroll: true });
    }
    async function action(key, id) {
      if (!current()) return;
      if (key === 'menu') {
        const expanded = root.querySelector('aside').classList.toggle('expanded');
        root.querySelector('[data-do="menu"]').setAttribute('aria-expanded', String(expanded));
        return;
      }
      if (key in tabs || (key === 'ship' && ships.has(id))) return go(key, id);
      if (key === 'refresh') {
        cache.delete('billing');
        return go(page, selected);
      }
      if (key === 'refreshAccess' && page === 'access') {
        cache.delete('owners');
        cache.delete('appointments/' + selected);
        return go(page, selected);
      }
      if (key === 'refreshWork' && page === 'ship' && id === selected) {
        cache.delete('orders/' + id);
        return go(page, id);
      }
      if (key === 'assess') {
        if (assessing) return;
        const ticket = generation;
        assessing = true;
        assessmentError = '';
        paint();
        try {
          await api.run();
        } catch {
          if (ticket === generation) assessmentError = 'Assessment could not finish. Try again.';
        } finally {
          if (ticket === generation) {
            assessing = false;
            paint();
          }
        }
        return;
      }
      if (key === 'downloadShip' && selected && id === selected) {
        const v = cache.get('watch')?.records?.find((v) => v.project_id === id),
          sp = cache.get('spine'),
          vid = sp?.vessels?.find((v) => v.project_id === id)?.vessel_id,
          a = readiness(),
          o = cache.get('orders/' + id);
        const report = {
          project_id: id,
          vessel: name(id),
          exported_at: new Date().toISOString(),
          current_work: v?.current_work ?? null,
          reported_at: v?.reported_at ?? null,
          unresolved_issues: v?.unresolved_issues ?? null,
          orders: o && o !== busy ? o : null,
          sandbox_services:
            cache
              .get('billing')
              ?.accounts?.filter((account) => account.project_id === id)
              .map((account) => ({
                service: account.service,
                monthly_usd_minor: account.monthly_usd_minor,
                invoice_count: account.invoices.length,
                next_test_billing: account.next_period_at,
              })) ?? null,
          assessment_at: a?.r.at ?? null,
          holds: a
            ? a.holds.filter((c) => shipFor(c) === id).map((c) => ({ id: c.id, label: c.label }))
            : null,
          recent_activity:
            vid && Array.isArray(sp?.recent_events)
              ? sp.recent_events
                  .filter((e) => e.vessel_id === vid)
                  .map((e) => ({ type: e.event_type, at: e.created_at }))
              : null,
        };
        const url = URL.createObjectURL(
            new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }),
          ),
          link = document.createElement('a');
        link.href = url;
        link.download = id + '-admiral-report.json';
        root.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        return;
      }
      if (key === 'export') {
        status = api.exportReport();
        paint();
        return;
      }
      if (key === 'recovery') {
        api.recovery();
        return;
      }
      if (key === 'lock') {
        api.lock();
        return;
      }
      if (key === 'programs') {
        root.querySelector('aside').classList.remove('expanded');
        root.querySelector('[data-do="menu"]').setAttribute('aria-expanded', 'false');
        api.tool(key);
        return;
      }
      if (['govern', 'manage', 'contracts', 'ledger', 'registry', 'exit', 'foundry'].includes(key)) {
        stopped();
        deck.setAttribute('aria-labelledby', 'admiralDeckTitle');
        api.tool(key);
      }
    }
    root.addEventListener('click', (event) => {
      const b = event.target.closest('button[data-do]');
      if (b) void action(b.dataset.do, b.dataset.id || '');
    });
    new MutationObserver(() => {
      if (session && (deck.classList.contains('hidden') || deck.getAttribute('aria-hidden') === 'true'))
        stopped();
    }).observe(deck, { attributes: true, attributeFilter: ['class', 'aria-hidden'] });
    for (const event of ['darksky:admiral-session-ended', 'darksky:admiral-session-unavailable'])
      window.addEventListener(event, stopped);
    window.addEventListener('pagehide', () => {
      if (session) {
        stopped();
        api.lock();
      }
    });
    window.addEventListener('darksky-admiral-background-readiness', () => {
      if (session) paint();
    });
    return { open };
  }
  window.BlackFlagAdmiralDeck = Object.freeze({ mount, mountCatalog });
})();
