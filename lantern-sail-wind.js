/* Animate the painted Copper Clipper using only its finished sprite as a texture.
   All dimensions below are in the 512 px art space from lantern-sail-art.js. */
(function (root) {
  'use strict';

  const SIZE = 512, GUST_SECONDS = 2.9;
  const X = 100, Y = 75, W = 308, H = 226;
  const start = [0, .993];
  const edges = [
    [.019, .684, .119, .431, .255, .283],
    [.400, .190, .617, .066, .756, .002],
    [.740, .236, .831, .455, .914, .628],
    [.962, .735, .995, .868, 1, .984],
    [.846, .814, .667, .764, .511, .757],
    [.325, .746, .124, .780, 0, .993]
  ];

  function sailPath(ctx) {
    ctx.beginPath();
    ctx.moveTo(X + W * start[0], Y + H * start[1]);
    for (const [ax, ay, bx, by, x, y] of edges) {
      ctx.bezierCurveTo(X + W*ax,Y + H*ay, X + W*bx,Y + H*by, X + W*x,Y + H*y);
    }
    ctx.closePath();
  }

  function maskCloth(ctx) {
    sailPath(ctx);
    ctx.clip();
    // The original gold-trimmed captain's hat sits in front of the sail.
    ctx.beginPath();
    ctx.rect(0, 0, SIZE, SIZE);
    ctx.moveTo(201, 273);
    ctx.bezierCurveTo(207, 260, 224, 259, 230, 249);
    ctx.bezierCurveTo(240, 230, 251, 226, 263, 227);
    ctx.bezierCurveTo(281, 224, 287, 247, 294, 252);
    ctx.bezierCurveTo(303, 258, 309, 261, 315, 269);
    ctx.lineTo(317, 307);ctx.lineTo(201, 307);ctx.closePath();
    ctx.clip('evenodd');
  }

  function smooth(x) {x=Math.max(0,Math.min(1,x)); return x*x*(3-2*x);}
  function gustStrength(remaining) {
    if (!(remaining>0 && remaining<GUST_SECONDS)) return 0;
    return smooth((GUST_SECONDS-remaining)/.29)*smooth(remaining/.65);
  }
  function heel(remaining) {
    const pressure=gustStrength(remaining), age=GUST_SECONDS-remaining;
    return pressure*(-.047+.043*Math.sin(age*5.15));
  }

  function drawBoat(ctx, sprite, x, y, size, remaining) {
    if (!sprite || !(size>0)) return;
    ctx.drawImage(sprite,x,y,size,size);
    const strength=gustStrength(remaining);
    if (strength<.004 || size<18) return;
    const age=GUST_SECONDS-remaining;
    ctx.save();
    ctx.translate(x,y);ctx.scale(size/SIZE,size/SIZE);
    maskCloth(ctx);
    // The belly swells forward while the physical bolt rope stays pinned. Drawing
    // one continuous texture avoids staircase edges across fine freehand lettering.
    // Use a slightly inset sail for the fabric so the original stitched hem remains.
    ctx.save();
    const pivotX=252, pivotY=181;
    ctx.translate(pivotX,pivotY);ctx.scale(.984,.984);ctx.translate(-pivotX,-pivotY);
    sailPath(ctx);ctx.clip();
    ctx.translate(pivotX,pivotY);
    const wave=Math.sin(age*5.25), twist=Math.sin(age*5.25-.96);
    ctx.transform(1+strength*(.092+.031*wave),strength*.039*twist,
      strength*(.037+.033*twist),1+strength*(.112-.030*wave),
      strength*(2.7+2.9*twist),strength*(-2.1+3.5*wave));
    ctx.drawImage(sprite,-pivotX,-pivotY,SIZE,SIZE);
    ctx.restore();

    // One moving fold catches the sun as the pressure wave travels across the sail.
    const crest=.5+.28*Math.sin(age*3.15);
    const sheen=ctx.createLinearGradient(X,Y+H*.7,X+W,Y+H*.27);
    const light=a=>'rgba(255,249,215,'+(a*strength)+')';
    const shade=a=>'rgba(89,56,50,'+(a*strength)+')';
    sheen.addColorStop(0,light(0));
    sheen.addColorStop(crest-.18,light(0));
    sheen.addColorStop(crest-.085,light(.10));
    sheen.addColorStop(crest,light(0));
    sheen.addColorStop(crest+.075,shade(.12));
    sheen.addColorStop(crest+.18,shade(0));
    sheen.addColorStop(1,shade(0));
    ctx.fillStyle=sheen;ctx.fillRect(X,Y,W,H);
    ctx.restore();
  }

  // Draw in water coordinates, before the boat's roll, so foam stays on the water.
  function drawWake(ctx,x,y,size,remaining,time) {
    const strength=gustStrength(remaining);
    if (strength<.015 || !(size>16)) return;
    ctx.save();
    ctx.translate(x,y);ctx.scale(size,size);
    ctx.lineCap='round';
    for (const side of [-1,1]) {
      for (let i=0; i<6; i++) {
        const phase=(time*(1.04+.041*i)+i*.367+(side===1?.21:0))%1;
        const envelope=Math.sin(Math.PI*phase)*strength;
        const origin=.196+.017*(i%3), spread=.13+.055*(i%2);
        const tip=side*(origin+spread*phase);
        const height=-.036-.085*Math.sin(Math.PI*phase)+.054*phase;
        ctx.beginPath();ctx.moveTo(tip-side*(.019+.009*phase),height-.002);
        ctx.quadraticCurveTo(tip-side*.008,height-.006,tip,height+.004);
        ctx.lineWidth=.005+.006*envelope;
        ctx.strokeStyle='rgba(243,255,240,'+(.70*envelope)+')';
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  const api=Object.freeze({gustStrength,heel,drawBoat,drawWake});
  if (typeof module==='object' && module.exports) module.exports=api;
  if (root) root.LanternWind=api;
})(typeof globalThis!=='undefined'?globalThis:this);
