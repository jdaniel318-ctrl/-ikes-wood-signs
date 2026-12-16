// Store immutable binary parts in a private bucket. The project row links the
// source only after every part has arrived. Older embedded sources still open.
const bucket = 'community-plan-parts';
const format = 'plan-parts-v1';
const partSize = 2 * 1024 * 1024;
const partName = index => String(index).padStart(8, '0');
const pageSize = 100;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function digest(blob) {
  const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function partsInPairs(count, action) {
  for (let i = 0; i < count; i += 2) {
    const pending = [action(i)];
    if (i + 1 < count) pending.push(action(i + 1));
    const results = await Promise.allSettled(pending);
    const failed = results.find(result => result.status === 'rejected');
    if (failed) throw failed.reason;
  }
}

export function planFiles({base, owner, authHeaders, checkSession, progress}) {
  const root = new URL('/storage/v1/', base);
  const originals = new WeakMap();
  const linked = new WeakMap(), embeddedHashes = new WeakMap();

  async function access(path, method, body, decode) {
    // Retry only safe reads, listings and create-only content-addressed parts.
    for (let attempt = 0; ; attempt++) {
      const headers = await authHeaders();
      if (body) headers['Content-Type'] = typeof body === 'string' ? 'application/json' : 'application/octet-stream';
      const abort = new AbortController();
      const timer = setTimeout(() => abort.abort(), 90000);
      try {
        const response = await fetch(new URL(path, root), {
          method, headers, body, cache: 'no-store', signal: abort.signal, redirect: 'error'
        });
        if (!response.ok) {
          const details = await response.json().catch(() => ({}));
          const error = Error('Plan storage returned ' + response.status + '.');
          error.status = response.status;
          error.duplicate = method === 'POST' && (response.status === 409 ||
            [details.error, details.code, details.message].some(s => /^(Duplicate|ResourceAlreadyExists|The resource already exists)\.?$/i.test(s)));
          throw error;
        }
        const result = decode === 'json' ? await response.json() :
          decode === 'blob' ? await response.blob() : null;
        checkSession();
        return result;
      } catch (error) {
        checkSession();
        if (attempt >= 2 || (error.status && error.status < 500 && error.status !== 429)) throw error;
      } finally { clearTimeout(timer); }
      await pause(500 * (attempt + 1));
    }
  }

  function folder(id, hash) {
    if (!/^[a-f0-9-]{36}$/.test(id) || !/^[a-f0-9]{64}$/.test(hash)) throw Error('Invalid saved plan reference.');
    return owner + '/' + id + '/' + hash;
  }

  async function inventory(prefix) {
    const stored = new Map();
    for (let offset = 0; ; offset += pageSize) {
      const body = JSON.stringify({prefix, offset, limit: pageSize, sortBy: {column:'name', order:'asc'}});
      const rows = await access('object/list/' + bucket, 'POST', body, 'json');
      for (const row of rows) stored.set(row.name, Number(row.metadata?.size));
      if (rows.length < pageSize) return stored;
    }
  }

  function note(verb, name, done, count) {
    progress?.(verb + ' ' + name + ' · ' + Math.round(100 * done / count) + '%');
  }

  async function save(id, source) {
    const cached = linked.get(source);
    if (cached?.id === id) return cached.ref;
    let blob = originals.get(source);
    if (!blob) {
      // Inline data is used only for older saved projects and portable backups.
      if (typeof source.data !== 'string' || !source.data.startsWith('data:')) throw Error('Invalid plan file.');
      blob = await (await fetch(source.data)).blob();
    }
    const hash = await digest(blob);
    const prefix = folder(id, hash);
    const count = Math.ceil(blob.size / partSize);
    if (!count) throw Error('The plan file is empty.');
    const mime = source.type === 'pdf' ? 'application/pdf' : blob.type;
    const ref = {name: source.name, type: source.type, format, mime, bytes: blob.size, sha256: hash};
    const stored = await inventory(prefix);
    let done = 0;
    await partsInPairs(count, async index => {
      const name = partName(index);
      const piece = blob.slice(index * partSize, (index + 1) * partSize);
      if (stored.get(name) !== piece.size) {
        try {
          await access('object/' + bucket + '/' + prefix + '/' + name, 'POST', piece);
        } catch (error) {
          if (!error.duplicate || (await inventory(prefix)).get(name) !== piece.size) throw error;
        }
      }
      note('Saving', source.name, ++done, count);
    });
    checkSession();
    linked.set(source, {id, ref});
    originals.delete(source);
    return ref;
  }

  async function open(id, ref) {
    if (ref && typeof ref.data === 'string'){
      if(ref.data.startsWith('data:')){
        try{embeddedHashes.set(ref,{id,hash:await digest(await (await fetch(ref.data)).blob())});}catch{/* Older inline files still open without a local placement cache. */}
      }
      return ref;
    }
    if (!ref || ref.format !== format || typeof ref.name !== 'string' ||
        !Number.isSafeInteger(ref.bytes) || ref.bytes <= 0 ||
        !(ref.type === 'pdf' && ref.mime === 'application/pdf' ||
          ref.type === 'image' && /^image\/(png|jpeg|webp)$/.test(ref.mime))) {
      throw Error('The saved plan reference is invalid.');
    }
    const prefix = folder(id, ref.sha256);
    const count = Math.ceil(ref.bytes / partSize);
    const parts = [];
    let done = 0;
    await partsInPairs(count, async index => {
      const path = 'object/authenticated/' + bucket + '/' + prefix + '/' + partName(index);
      const piece = await access(path, 'GET', undefined, 'blob');
      if (piece.size !== Math.min(partSize, ref.bytes - index * partSize)) throw Error('Incomplete plan download.');
      parts[index] = piece;
      note('Opening', ref.name, ++done, count);
    });
    const file = new Blob(parts, {type: ref.mime});
    if (await digest(file) !== ref.sha256) throw Error('The downloaded plan failed its integrity check. Reopen the community to retry.');
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(Error('The downloaded plan could not be opened.'));
      reader.readAsDataURL(file);
    });
    checkSession();
    const source = {name: ref.name, type: ref.type, data};
    linked.set(source, {id, ref});
    return source;
  }
  return {save, open, hash:(id,source)=>{const linkedFile=linked.get(source);const embedded=embeddedHashes.get(source);return linkedFile?.id===id?linkedFile.ref.sha256:embedded?.id===id?embedded.hash:null;}, track: (source, blob) => originals.set(source, blob)};
}
