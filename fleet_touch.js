/* One visual response for fleet controls. The control's native activation and
   its own workflow remain responsible for the action and its result. */
(function installFleetTouch(view) {
  'use strict';
  if (view.BlackFlagTouch) return;
  const doc = view.document;
  const controls = 'button, a[href], summary, input[type=submit], input[type=button], input[type=reset], [role=button]';
  let contact = null;
  let paint = null;

  function clearPaint() {
    paint?.cancel();
    paint = null;
  }
  function finish() {
    clearPaint();
    contact = null;
  }
  function targetFor(element) {
    const control = element?.closest?.(controls);
    if (!control || control.closest(':disabled, [aria-disabled=true], [inert], [draggable=true]')) return null;
    return control;
  }
  function show(control) {
    // A stationary inset line changes neither layout nor hit geometry. Cancelling
    // this effect restores the vessel's exact authored styles, including focus.
    if (!paint && control.animate) {
      const line = {outline: '3px solid currentColor', outlineOffset: '-4px'};
      paint = control.animate([line, line], {duration: 1, fill: 'both'});
    }
  }
  const observe = {capture: true, passive: true};
  doc.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    finish();
    const control = targetFor(event.target);
    if (!control) return;
    contact = {control, pointer: event.pointerId};
    show(control);
  }, observe);
  doc.addEventListener('pointermove', event => {
    if (!contact || event.pointerId !== contact.pointer) return;
    // Touch uses implicit pointer capture. Hit-test the current screen position.
    if (targetFor(doc.elementFromPoint(event.clientX, event.clientY)) === contact.control) show(contact.control);
    else clearPaint();
  }, observe);
  function endPointer(event) {
    if (event.pointerId === contact?.pointer) finish();
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) doc.addEventListener(type, endPointer, observe);
  doc.addEventListener('keydown', event => {
    if (event.repeat || event.altKey || event.metaKey || event.ctrlKey || !['Enter', ' '].includes(event.key)) return;
    const control = targetFor(event.target);
    if (!control || (event.key === ' ' && control.matches('a[href]:not([role=button])'))) return;
    finish();
    contact = {control, key: event.key};
    show(control);
  }, observe);
  doc.addEventListener('keyup', event => { if (event.key === contact?.key) finish(); }, observe);
  doc.addEventListener('focusout', event => { if (contact?.key && contact.control === event.target) finish(); }, observe);
  doc.addEventListener('visibilitychange', () => { if (doc.hidden) finish(); });
  view.addEventListener('blur', finish);
  view.addEventListener('pagehide', finish);

  // An opaque, offline player cannot import a script from its host. Include only
  // this self-contained presentation code in the already verified player document.
  function playerDocument(html) {
    const tag = '<script data-fleet-touch>(' + installFleetTouch.toString() + ')(window);<' + '/script>';
    const end = html.toLowerCase().lastIndexOf('</body>');
    return end < 0 ? html + tag : html.slice(0, end) + tag + html.slice(end);
  }
  view.BlackFlagTouch = Object.freeze({install: installFleetTouch, playerDocument});
})(window);
