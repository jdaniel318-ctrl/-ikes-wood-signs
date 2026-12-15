// Only propose four yard runs when the facing edge has parallel linework
// outside the parcel and both flanking edges abut other numbered parcels.
function segments(points) {
  return points.map((a, i) => {
    const b = points[(i + 1) % points.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
    return {a, b, length, x: dx / length, y: dy / length};
  });
}
function indexLines(lines, cell) {
  const grid = new Map();
  for (const line of lines) {
    const steps = Math.max(1, Math.ceil(line.length / cell));
    let previous;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, x = line.a[0] + t * (line.b[0] - line.a[0]), y = line.a[1] + t * (line.b[1] - line.a[1]);
      const key = Math.floor(x / cell) + ',' + Math.floor(y / cell);
      if (key === previous) continue;
      previous = key;
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(line);
    }
  }
  return (x, y) => {
    const column = Math.floor(x / cell), row = Math.floor(y / cell), found = new Set();
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      for (const line of grid.get((column+i) + ',' + (row+j)) || []) found.add(line);
    }
    return found;
  };
}
function fourRuns(edges) {
  const starts = [];
  edges.forEach((edge, i) => {
    const prev = edges[(i + edges.length - 1) % edges.length];
    if (edge.x * prev.x + edge.y * prev.y < .80) starts.push(i);
  });
  if (starts.length !== 4) return null;
  return starts.map((start, i) => {
    const indices = [];
    for (let j = start; ; j = (j+1) % edges.length) {
      indices.push(j);
      if ((j+1) % edges.length === starts[(i+1) % 4]) return indices;
    }
  });
}
function offsetsAt(edge, x, y, sign, nearby) {
  const values = [];
  for (const line of nearby(x, y)) {
    const dot = line.x * edge.x + line.y * edge.y;
    if (Math.abs(dot) < .965) continue;
    const along = ((x - line.a[0])*edge.x + (y - line.a[1])*edge.y) / dot;
    if (along < 0 || along > line.length) continue;
    values.push(((line.a[0]+along*line.x-x)*edge.y - (line.a[1]+along*line.y-y)*edge.x) * sign);
  }
  return values;
}
export function inferFrontages(lots, scale, drawings) {
  const byLot = lots.map(l => segments(l.points));
  const neighbors = indexLines(byLot.flat(), 30 / scale);
  const ink = drawings.flatMap(([a,b]) => {
    const line = segments([a,b])[0];
    return line.length >= 3 / scale ? [line] : [];
  });
  const nearbyInk = indexLines(ink, 30 / scale);
  return byLot.map((edges,index) => {
    const rules=lots[index].rules;
    if (rules && rules.a!==rules.b) return null;
    const runs = fourRuns(edges);
    if (!runs) return null;
    const own = new Set(edges);
    const outside = (x,y) => [...neighbors(x,y)].filter(line => !own.has(line));
    const sign = Math.sign(edges.reduce((sum,{a,b}) => sum+a[0]*b[1]-b[0]*a[1],0));
    const stats = runs.map(indices => {
      let shared = 0, curb = 0, total = 0;
      for (const i of indices) {
        const edge = edges[i], samples = Math.max(1, Math.ceil(edge.length*scale/9));
        for (let j = 0; j < samples; j++) {
          const t = (j+.5)/samples, x = edge.a[0]+edge.x*edge.length*t, y = edge.a[1]+edge.y*edge.length*t;
          const weight = edge.length/samples;
          total += weight;
          if (offsetsAt(edge,x,y,sign,outside).some(d => Math.abs(d)*scale < 2)) { shared += weight; continue; }
          const offsets = offsetsAt(edge,x,y,sign,nearbyInk).map(d=>d*scale);
          if (offsets.some(d=>d>=4 && d<=24)) curb += weight;
        }
      }
      return {shared:shared/total,curb:curb/total};
    });
    const potential = stats.map((s,i)=>s.curb>=.65 && s.shared<.12 ? i : -1).filter(i=>i>=0);
    if (potential.length!==1) return null;
    const f=potential[0];
    if (stats[(f+1)%4].shared<.65 || stats[(f+3)%4].shared<.65 || stats[(f+2)%4].curb>.35) return null;
    const roles=Array(edges.length);
    ['front','a','rear','b'].forEach((role,j)=>runs[(f+j)%4].forEach(i=>roles[i]=role));
    return roles;
  });
}
