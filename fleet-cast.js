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
  function hasPerformer(id) {
    return performers.some(performer => performer.id === id);
  }
  function addOptions(group) {
    for (const p of performers) group.append(new Option(p.credit, p.id));
    group.append(new Option('Trump · original preset', 'trump'));
  }
  function open({initial, current, use, clear, closed}) {
    const panel = document.createElement('dialog');
    panel.className = 'fs-room fs-cast-room';
    panel.setAttribute('aria-labelledby', 'fs-cast-title');
    panel.innerHTML = `<header class="fs-head"><div class="fs-cast-heading"><span>Fleet Studio</span><h2 id="fs-cast-title">Voice cast</h2></div><button data-close>Back to Studio</button></header>
      <div class="fs-cast-body">
        <section class="fs-audition" aria-labelledby="fs-performer">
          <div class="fs-portrait"><img data-portrait alt=""></div>
          <div class="fs-audition-copy">
            <p class="fs-impression-type" data-type></p><h3 id="fs-performer" data-name></h3>
            <div class="fs-cast-excerpt"><p data-production></p><blockquote data-line></blockquote></div>
            <div class="fs-audition-player">
              <button type="button" data-play aria-label="Play audition"><span aria-hidden="true"></span></button>
              <div class="fs-audition-progress">
                <div><label for="fs-cast-seek">Audition</label><span data-time></span></div>
                <input id="fs-cast-seek" type="range" min="0" max="1" value="0" step="0.01" aria-label="Audition position" disabled>
              </div>
            </div>
            <audio hidden preload="metadata" aria-label="Voice audition"></audio>
            <p class="fs-cast-status" role="status"></p>
            <button class="fs-primary" data-use>Use for narration</button>
          </div>
        </section>
        <div role="group" aria-label="AI impressions" class="fs-cast-list"></div>
        <button type="button" data-clear hidden>Clear narrator choice</button>
        <a class="fs-photo-credits" href="cast-portrait-credits.html" target="_blank" rel="noopener">Portrait credits</a>
      </div>`;
    const el = selector => panel.querySelector(selector);
    const player = el('audio');
    let selected, ended = false;
    const play = el('[data-play]');
    const seek = el('#fs-cast-seek');
    function clock(seconds) {
      const value = Math.floor(seconds);
      return Math.floor(value / 60) + ':' + String(value % 60).padStart(2, '0');
    }
    function updateTransport() {
      const ready = Number.isFinite(player.duration) && player.duration > 0;
      const position = player.currentTime || 0;
      play.setAttribute('aria-label', player.paused ? 'Play audition' : 'Pause audition');
      play.classList.toggle('is-playing', !player.paused);
      seek.disabled = !ready;
      seek.max = ready ? player.duration : 1;
      seek.value = position;
      seek.setAttribute('aria-valuetext', clock(position));
      el('[data-time]').textContent = ready ? clock(position) + ' / ' + clock(player.duration) : '';
    }
    for (const event of ['loadedmetadata', 'durationchange', 'timeupdate', 'pause', 'play', 'ended', 'emptied']) {
      player.addEventListener(event, updateTransport);
    }
    seek.oninput = () => {
      if (Number.isFinite(player.duration)) player.currentTime = Number(seek.value);
    };
    play.onclick = async () => {
      if (!player.paused) { player.pause(); return; }
      const audition = selected;
      try {
        if (player.error) player.load();
        el('.fs-cast-status').textContent = '';
        await player.play();
      } catch (error) {
        if (!ended && selected === audition && error.name !== 'AbortError') {
          el('.fs-cast-status').textContent = 'Could not play this audition. Tap play to try again.';
        }
      }
    };
    function choose(p) {
      player.pause();
      selected = p;
      el('[data-production]').textContent = p.production;
      el('[data-name]').textContent = p.name;
      el('[data-type]').textContent = p.id === 'encore' ? 'AI impression · Encore' : 'AI impression';
      const portrait = el('[data-portrait]');
      portrait.src = 'cast-portrait-' + p.id + '.webp';
      portrait.alt = 'Portrait of ' + p.name;
      el('[data-line]').textContent = p.line;
      el('.fs-cast-status').textContent = '';
      player.src = 'cast-' + p.id + '.m4a';
      player.setAttribute('aria-label', p.name + ' audition');
      player.load();
      updateTransport();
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
      button.type = 'button';
      button.value = p.id;
      button.setAttribute('aria-label', p.credit);
      const face = document.createElement('img');
      face.src = 'cast-portrait-' + p.id + '.webp';
      face.alt = '';
      const label = document.createElement('span');
      label.textContent = p.name;
      button.append(face, label);
      button.onclick = () => { if (current()) choose(p); else dispose(); };
      el('.fs-cast-list').append(button);
    }
    el('[data-close]').onclick = dispose;
    if (clear) {
      el('[data-clear]').hidden = false;
      el('[data-clear]').onclick = () => {
        dispose();
        if (current()) clear();
      };
    }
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
  window.FleetCast = Object.freeze({open, credit, hasPerformer, addOptions});
})();
