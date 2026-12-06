/* Fleet Studio's reusable voice cast and recorded auditions. */
(() => {
  'use strict';
  const performers = [
    {id:'encore', name:'Donald J. Trump', credit:'Donald J. Trump · Encore', production:'VoyageKeeper · Liberty Buzz', line:'“The pricing committee met for eleven seconds.”'},
    {id:'elliott', name:'Sam Elliott', credit:'Sam Elliott', production:'VoyageKeeper · Walnut board', line:'“See that dark streak? Runs clear through the walnut.”'},
    {id:'coolidge', name:'Jennifer Coolidge', credit:'Jennifer Coolidge', production:'Home Run Jack', line:'“I can tell my accountant it was patriotic.”'},
    {id:'burton', name:'LeVar Burton', credit:'LeVar Burton', production:'Wonderwake', line:'“But look at those paw prints. Which way would you go?”'}
  ];
  function credit(id) {
    if (id === 'trump') return 'Trump';
    return performers.find(p => p.id === id)?.credit || '';
  }
  function addOptions(group) {
    for (const p of performers) group.append(new Option(p.credit, p.id));
    group.append(new Option('Trump · original preset', 'trump'));
  }
  function open({initial, current, use, closed}) {
    const panel = document.createElement('dialog');
    panel.className = 'fs-room fs-cast-room';
    panel.setAttribute('aria-labelledby', 'fs-cast-title');
    panel.innerHTML = `<header class="fs-head"><h2 id="fs-cast-title">Voice cast</h2><button data-close>Back to Studio</button></header>
      <div class="fs-cast-grid"><div role="group" aria-label="AI impressions" class="fs-cast-list"><h3>AI impressions</h3></div>
      <section class="fs-audition"><p data-production></p><h3 data-name></h3><p data-line></p>
      <audio controls preload="none" aria-label="Voice audition"></audio><p class="fs-cast-status" role="status"></p>
      <button class="fs-primary" data-use>Use for narration</button></section></div>`;
    const el = selector => panel.querySelector(selector);
    const player = el('audio');
    let selected, ended = false;
    function choose(p) {
      player.pause();
      selected = p;
      el('[data-production]').textContent = p.production;
      el('[data-name]').textContent = p.credit;
      el('[data-line]').textContent = p.line;
      el('.fs-cast-status').textContent = '';
      player.src = 'cast-' + p.id + '.m4a';
      player.setAttribute('aria-label', p.name + ' audition');
      for (const btn of el('.fs-cast-list').querySelectorAll('button')) {
        btn.setAttribute('aria-pressed', String(btn.value === p.id));
      }
    }
    function dispose() {
      if (ended) return;
      ended = true;
      player.pause(); player.removeAttribute('src'); player.load();
      document.removeEventListener('visibilitychange', onVisibility);
      if (panel.open) panel.close();
      panel.remove();
      closed();
    }
    const onVisibility = () => { if (document.hidden) player.pause(); };
    player.onerror = () => {if (!ended) el('.fs-cast-status').textContent = 'The audition could not load. Select the voice again to retry.';};
    for (const p of performers) {
      const button = document.createElement('button');
      button.type = 'button'; button.value = p.id; button.textContent = p.credit;
      button.onclick = () => { if (current()) choose(p); else dispose(); };
      el('.fs-cast-list').append(button);
    }
    el('[data-close]').onclick = dispose;
    el('[data-use]').onclick = () => {
      const id = selected.id;
      dispose();
      if (current()) use(id);
    };
    panel.addEventListener('cancel', e => { e.preventDefault(); dispose(); });
    document.addEventListener('visibilitychange', onVisibility);
    choose(performers.find(p => p.id === initial) || performers[0]);
    document.body.append(panel); panel.showModal();
    return {dispose};
  }
  window.FleetCast = Object.freeze({open, credit, addOptions});
})();
