/* Fleet Studio voice-first shot editing. ArtCraft source and license in fleet-artcraft-notice.txt. */
(() => {
  'use strict';
  const moves = ['Hold', 'Push in', 'Track across'];
  const maxBoards = 100;
  const minSpan = 0.15;
  const slug = 'fleet-studio/narrated-cut-1';
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  // Adapted from ArtCraft PageStoryboard/Storyboard.tsx and StoryboardStore.ts.
  // The browser audio element supplies the clock. Board times are seconds from the start of the take.
  const buildBoardTimings = boards => {
    let t = 0;
    return boards.map(board => {
      const startTime = t;
      t += board.duration;
      return {board, startTime};
    });
  };
  const syncShotNumbers = boards => boards.map((b, i) => ({ ...b, shotNumber: i + 1 }));
  const formatTime = s => {
    const clamped = Math.max(0, s);
    const mins = Math.floor(clamped / 60);
    const secs = (clamped % 60).toFixed(1);
    return mins > 0 ? mins + ':' + secs.padStart(4, '0') : secs + 's';
  };
  function atTime(timings, t) {
    return timings.find(({board, startTime}) => t >= startTime && t < startTime + board.duration)
      || timings[timings.length - 1];
  }
  function boardStore(boards) {
    let state = {boards: syncShotNumbers(boards), selectedBoardId: boards[0].id};
    return {
      get() { return state; },
      selectBoard(id) { state = {...state, selectedBoardId: id}; },
      updateBoard(id, patch) {
        state = {...state, boards: state.boards.map(b => b.id === id ? {...b, ...patch} : b)};
      },
      replace(next, selected) { state = {boards: syncShotNumbers(next), selectedBoardId: selected}; }
    };
  }
  function cueBoards(take) {
    return syncShotNumbers(take.marks.map((m, i) => {
      const shot = take.shots[m.cue];
      return {id: crypto.randomUUID(), title: shot.name, source: m.cue, dialogue: shot.script ?? shot.caption,
        caption: shot.caption, action: shot.move, duration: (take.marks[i + 1]?.at ?? take.duration) - m.at};
    }).filter(b => b.duration > 0));
  }
  function drawCut(ctx, take, timings, time, paint) {
    const {board, startTime} = atTime(timings, time);
    const shot = {...take.shots[board.source], caption: board.caption, move: board.action};
    const progress = clamp((time - startTime) / board.duration, 0, 1);
    paint(ctx, shot, take.images[board.source], progress, take.lettered);
  }

  function edit(take, studio, audio, onClose) {
    const panel = document.createElement('dialog');
    panel.className = 'fs-room fs-cut';
    panel.setAttribute('aria-labelledby', 'fs-cut-title');
    panel.innerHTML = `<header class="fs-head"><div><div><p class="fs-project-name"></p><h2 id="fs-cut-title">Arrange shots</h2></div></div><button data-done class="fs-primary">Use these shots</button></header>
      <div class="cut-work"><section aria-label="Film preview">
        <canvas width="1280" height="720" aria-label="Shot preview"></canvas>
        <div class="cut-play"><button data-play>Play take</button><output></output></div>
        <label class="cut-clock">Position in narration<input data-position type="range" min="0" step="0.01" value="0"></label>
        <div class="cut-actions"><button data-split>Split shot here</button><button data-move-cut>Move selected cut here</button></div>
        <p class="fs-note">Pause on a word to place a cut. Your voice runs continuously.</p>
      </section><section class="cut-inspector" aria-label="Selected shot"><h3>Edit shot</h3><p data-selected></p>
        <label>Picture<select data-source></select></label><label>Camera move<select data-motion></select></label>
        <label>On-screen caption<textarea data-caption rows="2" maxlength="120"></textarea></label>
        <button data-remove>Remove selected cut</button>
      </section></div>
      <div class="cut-sequence"><h3>Shot order</h3><div data-track aria-label="Shots"></div>
      <p data-status role="status"></p><button data-cancel>Discard shot edits</button></div>`;
    const el = s => panel.querySelector(s);
    el('.fs-project-name').textContent = studio.title;
    document.body.append(panel);
    const ctx = el('canvas').getContext('2d');
    const store = boardStore((take.boards || cueBoards(take)).map(b => ({...b})));
    const position = el('[data-position]');
    position.max = take.duration;
    take.shots.forEach((s, i) => el('[data-source]').add(new Option(s.name, i)));
    moves.forEach(m => el('[data-motion]').add(new Option(m, m)));
    let timings, frame = 0, cursor = 0, dirty = false, gone = false;
    const selected = () => timings.find(({board}) => board.id === store.get().selectedBoardId);
    const audioLength = () => Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : take.duration;
    const canDivide = (t, start, end) => t >= start + minSpan && t <= end - minSpan;
    function render() {
      const {board} = selected();
      const here = atTime(timings, cursor);
      el('[data-split]').disabled = timings.length >= maxBoards || !canDivide(cursor, here.startTime, here.startTime + here.board.duration);
      const idx = board.shotNumber - 1;
      el('[data-move-cut]').disabled = !idx || !canDivide(cursor, timings[Math.max(0,idx-1)].startTime, selected().startTime + board.duration);
      el('[data-remove]').disabled = !idx;
      position.value = cursor;
      el('output').textContent = formatTime(cursor) + ' / ' + formatTime(take.duration);
      drawCut(ctx, take, timings, cursor, studio.paint);
      el('[data-play]').textContent = audio.paused ? 'Play take' : 'Pause';
    }
    function seek(t) {
      audio.pause();
      cursor = clamp(t, 0, take.duration);
      try { audio.currentTime = cursor * audioLength() / take.duration; } catch {}
      render();
    }
    function refresh() {
      timings = buildBoardTimings(store.get().boards);
      const {board} = selected();
      const track = el('[data-track]');
      track.replaceChildren();
      for (const {board: b, startTime} of timings) {
        const button = document.createElement('button');
        button.type = 'button';
        button.setAttribute('aria-pressed', String(b.id === board.id));
        button.textContent = b.shotNumber + ' · ' + take.shots[b.source].name + ' · ' + formatTime(startTime);
        button.onclick = () => { store.selectBoard(b.id); refresh(); seek(startTime); };
        track.append(button);
      }
      el('[data-source]').value = board.source;
      el('[data-motion]').value = board.action;
      el('[data-caption]').value = board.caption;
      el('[data-selected]').textContent = 'Shot ' + board.shotNumber + ' · ' + formatTime(selected().startTime) + ' to ' + formatTime(selected().startTime + board.duration);
      render();
    }
    function change(patch) {
      dirty = true;
      store.updateBoard(selected().board.id, patch);
      refresh();
    }
    el('[data-source]').onchange = e => {
      const index = Number(e.target.value);
      seek(selected().startTime);
      change({source: index, title: take.shots[index].name});
    };
    el('[data-motion]').onchange = e => { seek(selected().startTime); change({action: e.target.value}); };
    el('[data-caption]').oninput = e => {
      dirty = true;
      store.updateBoard(selected().board.id, {caption: e.target.value});
      timings = buildBoardTimings(store.get().boards);
      if (atTime(timings, cursor).board.id !== selected().board.id) seek(selected().startTime);
      else render();
    };
    el('[data-split]').onclick = () => {
      audio.pause();
      const {board, startTime} = atTime(timings, cursor);
      const duration = cursor - startTime;
      if (!canDivide(cursor, startTime, startTime + board.duration) || timings.length >= maxBoards) return;
      const left = {...board, duration};
      const right = {...board, id: crypto.randomUUID(), duration: board.duration - duration};
      const list = store.get().boards.slice();
      list.splice(board.shotNumber - 1, 1, left, right);
      store.replace(list, right.id);
      dirty = true; refresh();
      el('[data-status]').textContent = 'Shot split. Choose a picture for the new shot.';
    };
    el('[data-move-cut]').onclick = () => {
      audio.pause();
      const {board, startTime} = selected();
      const prev = timings[board.shotNumber - 2];
      if (!prev || !canDivide(cursor, prev.startTime, startTime + board.duration)) return;
      store.updateBoard(prev.board.id, {duration: cursor - prev.startTime});
      change({duration: startTime + board.duration - cursor});
      el('[data-status]').textContent = 'Cut moved to ' + formatTime(cursor) + '.';
    };
    el('[data-remove]').onclick = () => {
      const {board} = selected();
      const prev = timings[board.shotNumber - 2];
      if (!prev) return;
      audio.pause();
      store.updateBoard(prev.board.id, {duration: prev.board.duration + board.duration});
      store.replace(store.get().boards.filter(b => b.id !== board.id), prev.board.id);
      dirty = true; refresh();
    };
    position.oninput = e => seek(Number(e.target.value));
    function tick() {
      if (gone) return;
      if (!studio.current()) { close(false); return; }
      cursor = clamp(audio.currentTime * take.duration / audioLength(), 0, take.duration);
      render();
      if (!audio.paused) frame = requestAnimationFrame(tick);
    }
    const halt = () => { cancelAnimationFrame(frame); if (!gone) render(); };
    const play = () => { cancelAnimationFrame(frame); tick(); };
    audio.addEventListener('playing', play);
    audio.addEventListener('pause', halt);
    el('[data-play]').onclick = async () => {
      if (!audio.paused) { audio.pause(); return; }
      if (cursor >= take.duration - 0.02) seek(0);
      try { await audio.play(); } catch { el('[data-status]').textContent = 'Playback could not start. Open your take and try again.'; }
    };
    function close(apply) {
      if (gone) return;
      gone = true;
      cancelAnimationFrame(frame); audio.pause();
      audio.removeEventListener('pause', halt); audio.removeEventListener('playing', play);
      if (panel.open) panel.close();
      panel.remove();
      try { audio.currentTime = 0; } catch {}
      onClose(apply && dirty ? store.get().boards : null);
    }
    el('[data-done]').onclick = () => close(true);
    el('[data-cancel]').onclick = () => close(false);
    panel.addEventListener('cancel', e => {e.preventDefault(); close(false);});
    panel.showModal(); refresh(); seek(0);
    return {dispose: () => close(false)};
  }

  function validBoards(rows, duration, count) {
    if (!Array.isArray(rows) || !rows.length || rows.length > maxBoards) throw Error('Invalid shot list');
    const out = rows.map(b => {
      if (!b || !Number.isInteger(b.source) || b.source < 0 || b.source >= count ||
          !Number.isFinite(b.duration) || b.duration <= 0 || !moves.includes(b.action) ||
          typeof b.caption !== 'string' || b.caption.length > 120) throw Error('Invalid shot');
      return {id: crypto.randomUUID(), source: b.source, action: b.action, caption: b.caption, duration: b.duration};
    });
    if (Math.abs(out.reduce((sum, b) => sum + b.duration, 0) - duration) > .001) throw Error('Invalid shot timing');
    return syncShotNumbers(out);
  }
  function asData(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(Error('Read failed'));
      reader.onload = () => resolve(reader.result);
      reader.readAsDataURL(blob);
    });
  }
  async function encode(take, project) {
    return {schema: slug, project, duration: take.duration, marks: take.marks,
      voiceStyle:take.voiceStyle||'raw',targetProfile:take.targetProfile,
      boards: take.boards || cueBoards(take), voice: await asData(take.blob)};
  }
  function validProfile(v){
    return Array.isArray(v)&&v.length===256&&v.every(n=>Number.isFinite(n)&&Math.abs(n)<100);
  }
  function decode(data) {
    const duration = data.duration, count = data.project?.shots?.length;
    if (data.schema !== slug || !Number.isFinite(duration) || duration < .2 || !Number.isInteger(count) || count < 1 || count > 30 ||
        !Array.isArray(data.marks) || !data.marks.length || data.marks.length > count ||
        typeof data.voice !== 'string') throw Error('Invalid take');
    const comma = data.voice.indexOf(',');
    const head = data.voice.slice(0, comma).toLowerCase();
    if (!/^data:audio\/(mp4|webm)(?:;codecs=[a-z0-9.,="-]+)?;base64$/.test(head)) throw Error('Unknown audio format');
    let last = -1;
    const marks = data.marks.map((m, i) => {
      if (!Number.isFinite(m.at) || m.at <= last || m.at >= duration || m.cue !== i || (!i && m.at !== 0)) throw Error('Invalid cues');
      last = m.at; return {at:m.at, cue:m.cue};
    });
    const bytes = Uint8Array.from(atob(data.voice.slice(comma + 1)), c => c.charCodeAt(0));
    if (!bytes.length) throw Error('Empty recording');
    const targetProfile=validProfile(data.targetProfile)?data.targetProfile:undefined;
    const voiceStyle=(['raw','clean','mate','story'].includes(data.voiceStyle)||!!window.FleetCast.credit(data.voiceStyle))||(data.voiceStyle==='custom'&&targetProfile)?data.voiceStyle:'raw';
    return {duration, marks, voiceStyle,targetProfile,boards: validBoards(data.boards, duration, count),
      blob: new Blob([bytes], {type:head.slice(5, -7)})};
  }
  window.FleetShotCut = Object.freeze({edit, cueBoards, buildBoardTimings, drawCut, encode, decode, validProfile, schema: slug});
})();
