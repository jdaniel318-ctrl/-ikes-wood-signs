// Coordinates in feet, areas in square feet. Each ring is one solid, in
// either orientation. Groups are unions, with earlier groups taking priority.
// A region outside the property is never deducted from the property area.
export function partition(lot, groups = {}) {
  const names = Object.keys(groups);
  if (names.includes('remaining')) throw Error('The remaining area is reserved for the lot balance.');
  const check = p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);
  if (!Array.isArray(lot) || lot.length < 3 || !check(lot[0])) throw Error('Check the lot outline.');
  const [ox, oy] = lot[0];
  const edges = [], cuts = new Set();
  let rings = 0, extent = 1;
  function add(poly, group) {
    if (!Array.isArray(poly) || !poly.every(check)) throw Error('Check the points on the lot drawing.');
    if (poly.length < 3) return;
    const ring = rings++;
    for (let i = 0; i < poly.length; i++) {
      let [a, b] = poly[i], [c, d] = poly[(i+1) % poly.length];
      a -= ox; b -= oy; c -= ox; d -= oy;
      extent = Math.max(extent, Math.abs(a), Math.abs(b));
      cuts.add(a);
      // A vertical edge is a slab boundary, never a crossing within a slab.
      if (a === c) continue;
      if (a > c) { [a, c] = [c, a]; [b, d] = [d, b]; }
      edges.push({a, b, c, d, group, ring});
    }
  }
  add(lot, 0);
  names.forEach((name, i) => {
    if (!Array.isArray(groups[name])) throw Error('Each surface needs a list of outlines.');
    for (const poly of groups[name]) add(poly, i+1);
  });

  // Split at all segment endpoints and intersections. The vertical ordering
  // of boundaries cannot change inside one resulting slab. Working relative
  // to a lot corner avoids loss of precision on large survey coordinates.
  const at = (e, x) => x === e.a ? e.b : x === e.c ? e.d :
    e.b + ((x-e.a)/(e.c-e.a)) * (e.d-e.b);
  edges.sort((a,b) => a.a-b.a);
  for (let i = 0; i < edges.length; i++) {
    const p = edges[i];
    for (let j = i+1; j < edges.length && edges[j].a < p.c; j++) {
      const q = edges[j], l = q.a, r = Math.min(p.c, q.c);
      const dl = at(p, l)-q.b, dr = at(p, r)-at(q, r);
      if ((dl < 0 && dr > 0) || (dl > 0 && dr < 0)) {
        cuts.add(l + (r-l) * (dl/(dl-dr)));
      }
    }
  }

  const map = init => Object.fromEntries(names.map(name => [name,init()]));
  const inside = map(() => 0), outside = map(() => 0), gross = map(() => 0);
  const cells = map(() => []), outsideCells = map(() => []);
  cells.remaining = [];
  const xs = [...cuts].sort((a,b) => a-b);
  const parity = new Uint8Array(rings), counts = new Int32Array(names.length+1);
  let remaining = 0, total = 0, start = 0, active = [];
  const tol = Number.EPSILON * extent * 32;
  for (let i = 1; i < xs.length; i++) {
    const l = xs[i-1], r = xs[i], w = r-l;
    if (w <= tol) continue;
    while (start < edges.length && edges[start].a <= l) active.push(edges[start++]);
    active = active.filter(e => e.c >= r);
    parity.fill(0); counts.fill(0);
    for (const e of active) {
      e.left = at(e,l); e.right = at(e,r);
      e.mid = (e.left + e.right) / 2;
    }
    active.sort((a,b) => a.mid-b.mid);
    for (let j = 1; j < active.length; j++) {
      const lo = active[j-1], hi = active[j];
      // Toggle even on a shared edge. Per-ring parity and per-group counts
      // preserve overlaps between pieces of a foundation, a walk or a drive.
      parity[lo.ring] ^= 1;
      counts[lo.group] += parity[lo.ring] ? 1 : -1;
      if (hi.mid - lo.mid <= tol) continue;
      const left = Math.max(0, hi.left-lo.left), right = Math.max(0, hi.right-lo.right);
      const area = w * (left+right) / 2;
      let first = 0;
      for (let k = 1; k < counts.length; k++) if (counts[k]) {
        if (!first) first = k;
        gross[names[k-1]] += area;
      }
      const onLot = counts[0] > 0;
      if (!onLot && !first) continue;
      if (onLot) total += area;
      const owner = first ? names[first-1] : 'remaining';
      if (!first) remaining += area;
      else (onLot ? inside : outside)[owner] += area;

      // Consistent winding lets callers fill adjacent cells as one path.
      const cell = [[l+ox, lo.left+oy], [r+ox, lo.right+oy]];
      if (right > tol) cell.push([r+ox,hi.right+oy]);
      if (left > tol) cell.push([l+ox,hi.left+oy]);
      (onLot ? cells : outsideCells)[owner].push(cell);
    }
  }
  if (!(total > 0) || !Number.isFinite(total)) throw Error('The lot needs a measurable outline.');
  return {lot: total, inside, outside, remaining, gross, cells, outsideCells};
}
