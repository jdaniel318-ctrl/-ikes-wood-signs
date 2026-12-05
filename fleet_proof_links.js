/* A shop supplies its own RPCs and review page. The email carries the decryption key
   in the URL fragment. Only encrypted bytes and their digest reach the proof store. */
(function (root) {
  'use strict';
  const ike = Object.freeze({
    backend: 'https://sjgqqtnuttnkwsoebbqf.supabase.co',
    publicKey: 'sb_publishable_gvWfIBQg4ew2RvVr6CpJSg_8y02QmKy',
    saveRpc: 'ike_save_order_proof', readRpc: 'ike_open_order_proof', viewer: 'ike-proof.html'
  });
  const maxBytes = 20 * 1024 * 1024;
  function base64(bytes) {
    const chunks = [];
    for (let i = 0; i < bytes.length; i += 0x6000) {
      chunks.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 0x6000))));
    }
    return chunks.join('');
  }
  function decode(text) { return Uint8Array.from(atob(text), c => c.charCodeAt(0)); }
  function hex(bytes) { return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join(''); }
  async function rpc(profile, name, input, fetcher, guard, timeoutMs = 45000) {
    if (guard && !guard()) throw Error('The shop session changed.');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetcher(profile.backend + '/rest/v1/rpc/' + name, {
        method: 'POST', headers: {apikey: profile.publicKey, 'Content-Type': 'application/json'},
        credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
        signal: controller.signal, body: JSON.stringify(input)
      });
      if (!response.ok) throw Error('The proof service could not complete the request.');
      return await response.json();
    } finally { clearTimeout(timer); }
  }
  async function save(profile, bytes, guard, fetcher = fetch) {
    if (!bytes.length || bytes.length > maxBytes) throw Error('The proof package is too large.');
    const key = await crypto.subtle.generateKey({name: 'AES-GCM', length: 256}, true, ['encrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encrypted = await crypto.subtle.encrypt({name: 'AES-GCM', iv}, key, bytes);
    const sealed = new Uint8Array(iv.length + encrypted.byteLength);
    sealed.set(iv); sealed.set(new Uint8Array(encrypted), iv.length);
    const id = hex(await crypto.subtle.digest('SHA-256', sealed));
    const secret = hex(await crypto.subtle.exportKey('raw', key));
    const result = await rpc(profile, profile.saveRpc, {p_id: id, p_data: base64(sealed)}, fetcher, guard);
    if (result !== id) throw Error('The saved proof could not be confirmed.');
    const link = new URL(profile.viewer, root.location.href);
    link.hash = id + '.' + secret;
    return link.href;
  }
  async function open(profile, fragment, fetcher = fetch) {
    const match = /^#([0-9a-f]{64})\.([0-9a-f]{64})$/.exec(fragment);
    if (!match) throw Error('Open the complete proof link from the order email.');
    const data = await rpc(profile, profile.readRpc, {p_id: match[1]}, fetcher);
    if (typeof data !== 'string' || !data.length) throw Error('This proof link is unavailable or has expired.');
    // PostgreSQL may fold base64 into lines.
    const text = data.replace(/\s/g, '');
    if (text.length > Math.ceil((maxBytes + 28) / 3) * 4) throw Error('Invalid proof size.');
    const sealed = decode(text);
    if (hex(await crypto.subtle.digest('SHA-256', sealed)) !== match[1]) throw Error('The stored proof could not be verified.');
    const rawKey = Uint8Array.from(match[2].match(/../g), v => parseInt(v, 16));
    const key = await crypto.subtle.importKey('raw', rawKey, {name: 'AES-GCM'}, false, ['decrypt']);
    return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM', iv:sealed.subarray(0,12)}, key, sealed.subarray(12)));
  }
  async function ikeRates(guard) {
    return rpc(ike, 'ike_order_shop_rates', {}, fetch, guard, 5000);
  }
  root.FleetProofLinks = Object.freeze({ike, save, open, ikeRates});
})(globalThis);
