/* A replay advances only while its player is visible and playing. */
(function (root) {
  'use strict';
  function clock(duration, rate = 1) {
    let time = 0, previous = null, running = false;
    return {
      get time() { return time; },
      get running() { return running; },
      get ended() { return time >= duration; },
      play() {
        if (running) return;
        if (time >= duration) time = 0;
        previous = null;
        running = true;
      },
      pause() { previous = null; running = false; },
      tick(now) {
        if (running && previous !== null) {
          time = Math.min(duration, time + Math.max(0, now - previous) * rate / 1000);
        }
        previous = now;
        if (time >= duration) running = false;
        return time;
      }
    };
  }
  root.FleetReplay = {clock};
})(typeof window === 'undefined' ? globalThis : window);
