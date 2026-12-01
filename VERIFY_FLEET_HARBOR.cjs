'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'harbor.js'), 'utf8');
const page = fs.readFileSync(path.join(__dirname, 'harbor.html'), 'utf8');
const endpoint = 'https://sjgqqtnuttnkwsoebbqf.supabase.co/rest/v1/rpc/open_fleet_harbor';
const sample = {project_id:'fixture-boat', display_name:'Fixture Boat', art_path:'assets/fixture.webp'};

class Events {
  handlers = new Map();
  addEventListener(name, callback) { this.handlers.set(name, callback); }
  fire(name, extra = {}) { return this.handlers.get(name)?.({preventDefault() {}, ...extra}); }
}
class Element extends Events {
  constructor(tag = 'div') {
    super();
    this.tag = tag;
    this.children = [];
    this.attributes = new Map();
    this.value = '';
    this.textContent = '';
  }
  append(...items) { this.children.push(...items); }
  replaceChildren(...items) { this.children = items; }
  focus() { this.focused = true; }
  setAttribute(key, value) { this.attributes.set(key, value); }
  removeAttribute(key) { this.attributes.delete(key); }
  closest(selector) { return selector === 'a[href]' && this.href ? this : null; }
  descendants() { return [this, ...this.children.flatMap(child => child.descendants())]; }
}

function harness(fetch) {
  const els = Object.fromEntries([...page.matchAll(/ id="([\w-]+)"/g)].map(match => [match[1], new Element()]));
  const document = Object.assign(new Events(), {hidden:false, getElementById:id=>els[id], createElement:tag=>new Element(tag)});
  const opened = [];
  const window = Object.assign(new Events(), {setTimeout, clearTimeout, location:{assign:href=>opened.push(href)}, CountercraftPrivacy:{isLocked:()=>false}});
  const calls = [];
  const navigator = {onLine:true};
  vm.runInNewContext(source, {window, document, navigator, AbortController, fetch:async (url, opts)=>{
    calls.push({url, opts});
    return fetch(url, opts);
  }});
  function submit(pin) { els.pin.value = pin; return els['pin-form'].fire('submit'); }
  function assertLocked() {
    assert.equal(els.directory.hidden, true);
    assert.equal(els.directory.children.length, 0);
    assert.equal(els.pin.value, '');
    assert.equal(els.lock.hidden, true);
  }
  return {els, window, document, calls, opened, navigator, submit, assertLocked};
}
const reply = data => ({ok:true, json:async()=>data});

(async () => {
  const h = harness(async () => reply({status:'open', vessels:[sample]}));
  h.assertLocked();
  assert.equal(h.calls.length, 0, 'Opening the Harbor must not fetch a directory');
  await h.submit('12x4');
  assert.equal(h.calls.length, 0);
  await h.submit('0437');
  assert.equal(h.els.directory.hidden, false);
  assert.equal(h.calls[0].url, endpoint);
  assert.equal(h.calls[0].opts.cache, 'no-store');
  assert.equal(h.calls[0].opts.credentials, 'omit');
  assert.equal(h.calls[0].opts.body, JSON.stringify({p_pin:'0437'}));
  assert.equal(h.els.pin.value, '');
  const links = h.els.directory.descendants().filter(el=>el.href);
  assert.deepEqual(links.map(el=>el.href), ['index.html?engine=1','owners.html?project=fixture-boat', 'owner.html?surface=vessel-captain&project=fixture-boat']);
  h.els.directory.fire('click', {target:links[1]});
  h.assertLocked();
  assert.deepEqual(h.opened, [links[1].href]);
  h.window.fire('pageshow',{persisted:true});
  h.assertLocked();
  await h.submit('0437');
  h.window.fire('pagehide');
  h.assertLocked();
  await h.submit('0437');
  h.document.hidden = true;
  h.document.fire('visibilitychange');
  h.assertLocked();
  assert.equal(h.calls.length, 3);

  for (const status of ['locked','limited','unavailable','unknown']) {
    const denied = harness(async()=>reply({status,vessels:[sample]}));
    await denied.submit('0000');
    denied.assertLocked();
    assert(denied.els.notice.textContent);
  }
  const invalid = harness(async()=>reply({status:'open', vessels:[{...sample, project_id:'../../a'}]}));
  await invalid.submit('0000');
  invalid.assertLocked();
  const network = harness(async()=>{throw new Error('network unavailable');});
  await network.submit('0437'); network.assertLocked();
  network.navigator.onLine = false;
  await network.submit('0437'); network.assertLocked();
  assert.equal(network.calls.length, 1);
  let resolve;
  const delayed = harness(async()=>new Promise(ready=>{resolve=ready;}));
  const pending = delayed.submit('0437');
  delayed.window.fire('pagehide');
  resolve(reply({status:'open',vessels:[sample]}));
  await pending;
  delayed.assertLocked();
  assert.equal(delayed.calls[0].opts.signal.aborted, true);
  const isolated = harness(async()=>reply({status:'open',vessels:[{...sample,art_path:'https://untrusted.example/x.png'}]}));
  await isolated.submit('0437');
  assert(isolated.els.directory.descendants().filter(el=>el.src).every(el=>!el.src.includes('://')));
  assert(!/localStorage|sessionStorage|indexedDB/.test(source), 'The directory and grant belong only in memory');
  console.log('PASS Harbor locks on return, rejects stale and failed responses, and renders only server-scoped staff doors.');
})().catch(error=>{ console.error(error); process.exitCode=1; });
