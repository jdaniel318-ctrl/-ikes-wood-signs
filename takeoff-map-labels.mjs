// All coordinates here are in sheet units, including the occupied label boxes.
export function mapWindow(svg) {
  const view = svg.closest('#view');
  const world = svg.viewBox.baseVal;
  if (!view || !world.width) return null;
  const paper = svg.getBoundingClientRect(), port = view.getBoundingClientRect();
  if (!paper.width || !paper.height) return null;
  const x = value => world.x + (value - paper.left) * world.width / paper.width;
  const y = value => world.y + (value - paper.top) * world.height / paper.height;
  return [x(port.left), y(port.top), x(port.right), y(port.bottom)];
}

export function placeLabel(anchor, candidates, width, height, occupied, window, unit) {
  let best, lowest = Infinity;
  for (let [x, y] of candidates) {
    if (window && anchor[0] >= window[0] && anchor[0] <= window[2] &&
        anchor[1] >= window[1] && anchor[1] <= window[3]) {
      const pad = 5 * unit;
      x = Math.max(window[0] + width / 2 + pad, Math.min(window[2] - width / 2 - pad, x));
      y = Math.max(window[1] + height / 2 + pad, Math.min(window[3] - height / 2 - pad, y));
    }
    const box = [x - width / 2, y - height / 2, x + width / 2, y + height / 2];
    let overlap = 0;
    for (const other of occupied) {
      const w = Math.min(box[2], other[2]) - Math.max(box[0], other[0]) + 3 * unit;
      const h = Math.min(box[3], other[3]) - Math.max(box[1], other[1]) + 3 * unit;
      if (w > 0 && h > 0) overlap += w * h;
    }
    if (overlap < lowest) { best = box; lowest = overlap; }
    if (!overlap) break;
  }
  occupied.push(best);
  return best;
}
