/* Sail coordinates are shared by the drawing table, Copper Clipper and replay. */
(function (root) {
  'use strict';

  // The silhouette follows the copper boat's original 512 px painting.
  const copperCanvasSize = 512;
  const fitted = {x: 100, y: 75, w: 308, h: 226};
  const sail = [
    ['M', 0, .993],
    ['C', .019, .684, .119, .431, .255, .283],
    ['C', .400, .190, .617, .066, .756, .002],
    ['C', .740, .236, .831, .455, .914, .628],
    ['C', .962, .735, .995, .868, 1, .984],
    ['C', .846, .814, .667, .764, .511, .757],
    ['C', .325, .746, .124, .780, 0, .993]
  ];

  function trace(ctx) {
    ctx.beginPath();
    for (const [op, ...v] of sail) {
      if (op === 'M') ctx.moveTo(...v);
      else ctx.bezierCurveTo(...v);
    }
    ctx.closePath();
  }

  // Sample the same boundary for pointer hit tests without touching the canvas.
  function outlineVertices() {
    const vertices = [[sail[0][1], sail[0][2]]];
    for (const [, a, b, c, d, endX, endY] of sail.slice(1)) {
      const [startX, startY] = vertices[vertices.length - 1];
      for (let i = 1; i <= 18; i++) {
        const t = i / 18, s = 1 - t;
        vertices.push([
          s*s*s*startX + 3*s*s*t*a + 3*s*t*t*c + t*t*t*endX,
          s*s*s*startY + 3*s*s*t*b + 3*s*t*t*d + t*t*t*endY
        ]);
      }
    }
    return vertices;
  }
  const vertices = outlineVertices();

  function contains(x, y) {
    let inside = false;
    for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
      const [ax, ay] = vertices[i], [bx, by] = vertices[j];
      if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
    }
    return inside;
  }

  function fabric(ctx, w, h) {
    ctx.save();
    ctx.scale(w, h);
    trace(ctx);
    ctx.clip();
    const light = ctx.createLinearGradient(.02, .8, .87, .32);
    for (const [position, color] of [
      [0, '#aa764d'], [.09, '#ddb789'], [.21, '#fff0c9'],
      [.37, '#f6dfb3'], [.53, '#f3d7a6'], [.68, '#fff1d1'],
      [.78, '#fff4dc'], [.9, '#ecc799'], [1, '#c68f63']
    ]) light.addColorStop(position, color);
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, 1, 1);

    // Broad curved panels stay readable on the small racing sprite.
    for (const [x, bend] of [[.28, -.17], [.49, -.16], [.72, -.11], [.89, -.06]]) {
      ctx.beginPath();
      ctx.moveTo(x+.16, -.1);
      ctx.bezierCurveTo(x+bend, .36, x+bend, .73, x+.09, 1.05);
      ctx.lineWidth = .0055;
      ctx.strokeStyle = 'rgba(106,74,45,.17)';
      ctx.stroke();
      ctx.translate(.006, 0);
      ctx.strokeStyle = 'rgba(255,255,240,.46)';
      ctx.lineWidth = .003;
      ctx.stroke();
      ctx.translate(-.006, 0);
    }

    // Low contrast woven lines give the sail a tactile surface at drawing size.
    ctx.lineWidth = .0019;
    ctx.strokeStyle = 'rgba(255,255,243,.23)';
    ctx.beginPath();
    for (let i=0; i<48; i++) {
      const y=(i+.6)/48;
      ctx.moveTo(0,y);
      ctx.bezierCurveTo(.26,y-.014,.68,y+.014,1,y-.006);
    }
    ctx.stroke();
    ctx.restore();
  }

  function paint(ctx, w, h, strokes) {
    ctx.save();
    ctx.scale(w, h);
    trace(ctx);
    ctx.clip();
    ctx.scale(1/w, 1/h);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const stroke of strokes || []) {
      const points = stroke.points;
      if (!points || !points.length) continue;
      if (!(stroke.width > 0) || typeof stroke.color !== 'string') continue;
      const baseWidth = Math.min(stroke.width, .24) * Math.min(w, h);
      ctx.strokeStyle = stroke.color;
      ctx.fillStyle = stroke.color;
      const [initialX, initialY, initialPressure] = points[0];
      const diameter = pressure => baseWidth * (Number.isFinite(pressure) && pressure > 0
        ? .65 + .55 * Math.min(1, pressure) : 1);
      if (points.length === 1) {
        ctx.beginPath();
        ctx.arc(initialX*w, initialY*h, diameter(initialPressure)/2, 0, Math.PI*2);
        ctx.fill();
        continue;
      }
      // Midpoint interpolation removes corners caused by a fast finger or Pencil.
      let lastX=initialX*w, lastY=initialY*h;
      for (let i=1; i<points.length; i++) {
        const previous=points[i-1], next=points[i], end=i===points.length-1;
        const x=(end?next[0]:(previous[0]+next[0])/2)*w;
        const y=(end?next[1]:(previous[1]+next[1])/2)*h;
        ctx.beginPath();ctx.moveTo(lastX,lastY);
        ctx.quadraticCurveTo(previous[0]*w,previous[1]*h,x,y);
        ctx.lineWidth=diameter(next[2]);
        ctx.stroke();lastX=x;lastY=y;
      }
    }
    ctx.restore();
  }

  function drawCloth(ctx, x, y, w, h, strokes) {
    if (!(w>0 && h>0)) return;
    ctx.save();
    ctx.translate(x, y);
    fabric(ctx, w, h);
    paint(ctx, w, h, strokes);
    // The folded hem and its little stitches sit on top of the paint.
    ctx.scale(w,h);
    trace(ctx);
    ctx.strokeStyle='rgba(99,62,38,.64)';
    ctx.lineWidth=.008;
    ctx.stroke();
    ctx.clip();
    ctx.translate(.5*.023,.45*.023);
    ctx.scale(.977,.977);
    trace(ctx);
    ctx.setLineDash([.009, .010]);
    ctx.lineWidth=.004;
    ctx.strokeStyle='rgba(136,93,54,.58)';
    ctx.stroke();
    ctx.restore();
  }

  function makeBoat(source, strokes, createCanvas) {
    const canvas = createCanvas(copperCanvasSize, copperCanvasSize);
    const ctx=canvas.getContext('2d');
    ctx.drawImage(source,0,0,copperCanvasSize,copperCanvasSize);
    drawCloth(ctx,fitted.x,fitted.y,fitted.w,fitted.h,strokes);
    // The hat overlaps the sail in the original painting; keep the child in front.
    ctx.save();ctx.beginPath();
    ctx.moveTo(205,272);ctx.bezierCurveTo(213,260,225,260,232,251);
    ctx.bezierCurveTo(242,234,251,229,262,230);
    ctx.bezierCurveTo(279,227,284,247,292,255);
    ctx.bezierCurveTo(300,261,306,261,312,271);
    ctx.lineTo(314,306);ctx.lineTo(204,306);ctx.closePath();ctx.clip();
    ctx.drawImage(source,0,0,copperCanvasSize,copperCanvasSize);ctx.restore();
    return canvas;
  }

  function starterDino() {
    const green='#256b59', dark='#14483f', mint='#a0ce85', honey='#d99948';
    return [
      // A brush-painted young sauropod with a curling tail, little feet and a grin.
      {color:green,width:.14,points:[[.33,.59],[.42,.545],[.51,.55],[.556,.60]]},
      {color:green,width:.086,points:[[.519,.58],[.574,.571],[.586,.514],[.589,.408],[.60,.314],[.624,.261],[.649,.26],[.687,.264]]},
      {color:green,width:.093,points:[[.627,.269],[.641,.244],[.674,.249],[.704,.27],[.708,.288],[.686,.301],[.644,.293]]},
      {color:green,width:.065,points:[[.357,.575],[.318,.576],[.284,.604],[.249,.612],[.211,.596],[.189,.565]]},
      {color:green,width:.059,points:[[.374,.594],[.36,.650],[.347,.692],[.366,.692]]},
      {color:green,width:.054,points:[[.423,.594],[.428,.646],[.428,.675],[.446,.676]]},
      {color:green,width:.060,points:[[.515,.603],[.529,.649],[.543,.694],[.564,.694]]},
      {color:green,width:.053,points:[[.487,.612],[.485,.652],[.489,.678],[.504,.68]]},
      {color:honey,width:.024,points:[[.35,.527],[.35,.493],[.371,.510]]},
      {color:honey,width:.026,points:[[.397,.492],[.407,.451],[.433,.477]]},
      {color:honey,width:.027,points:[[.456,.474],[.478,.434],[.490,.48]]},
      {color:honey,width:.023,points:[[.513,.493],[.536,.462],[.542,.518]]},
      {color:mint,width:.028,points:[[.36,.559],[.414,.531],[.477,.528],[.511,.543]]},
      {color:mint,width:.022,points:[[.593,.50],[.60,.41],[.605,.36]]},
      {color:'#fff6d8',width:.031,points:[[.66,.255]]},
      {color:dark,width:.019,points:[[.663,.254]]},
      {color:dark,width:.012,points:[[.699,.27]]},
      {color:dark,width:.012,points:[[.68,.288],[.686,.295],[.699,.29]]}
    ];
  }
  const api=Object.freeze({drawCloth,makeBoat,starterDino,contains});
  if (typeof module==='object' && module.exports) module.exports=api;
  if (root) root.LanternSailArt=api;
})(typeof globalThis!=='undefined'?globalThis:this);
