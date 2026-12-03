// Wonderwake edition of the Sunset Harbor Regatta course and renderer.
(() => {
"use strict";
const Boats = [
  {name:"Copper Clipper",builder:"Legacy Plumbing",perk:"Quick off the line",speed:26.8,turn:1.24,accel:13,color:"#f89b68"},
  {name:"Petal Pusher",builder:"Becca’s Bloom Shop",perk:"Nimble in the turns",speed:26.3,turn:1.63,accel:9.7,color:"#f2c455"},
  {name:"Knot Today",builder:"Ike’s Wood Signs",perk:"Fast on the straights",speed:28.2,turn:1.15,accel:8.1,color:"#8ed9c3"}
];
const Art={waterline:.495};
"use strict";
const HarborView = (() => {
  const TAU = Math.PI * 2;
  const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
  function ellipse(ctx, x, y, rx, ry, fill) {
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
    ctx.fillStyle = fill; ctx.fill();
  }
  function random(index) {
    const n = Math.sin(index * 127.1 + 39.7) * 43758.5453;
    return n - Math.floor(n);
  }
  function stroke(ctx, points, width, color) {
    if (points.length < 2) return;
    ctx.beginPath(); ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length - 1; i++) {
      const a = points[i], b = points[i+1];
      ctx.quadraticCurveTo(a.x, a.y, (a.x+b.x)/2, (a.y+b.y)/2);
    }
    const end = points[points.length-1];
    ctx.lineTo(end.x, end.y); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
  }

  let harborPlate = null;
  // Resample the painting once at display resolution. The water strips then move
  // independently without rescaling the original detailed illustration every frame.
  function getPlate(ctx,w,h,waterline,art) {
    const density = Math.min(1.65,ctx.getTransform().a);
    if(harborPlate && harborPlate.w===w && harborPlate.h===h && harborPlate.density===density) return harborPlate;
    const cut=art.naturalHeight*Art.waterline;
    const scale=Math.max(w*1.20/art.naturalWidth,waterline/cut);
    const dw=art.naturalWidth*scale, skyHeight=cut*scale;
    const width=Math.ceil(w*1.20), canvas=document.createElement("canvas");
    canvas.width=Math.ceil(width*density);canvas.height=Math.ceil(h*density);
    const c=canvas.getContext("2d");c.scale(canvas.width/width,canvas.height/h);
    c.imageSmoothingEnabled=true;c.imageSmoothingQuality="high";
    const x=(width-dw)*.5;
    c.drawImage(art,0,0,art.naturalWidth,cut+1,x,waterline-skyHeight,dw,skyHeight+1);
    c.drawImage(art,0,cut,art.naturalWidth,art.naturalHeight-cut,x,waterline,dw,h-waterline);
    harborPlate={w,h,density,canvas,width,light:x+dw*.261};return harborPlate;
  }
  function backdrop(ctx, w, h, state, m) {
    const art=Art.harbor, waterline=m.horizon, t=state.clock;
    let lightX=w*.3;
    if (art.complete && art.naturalWidth) {
      const plate=getPlate(ctx,w,h,waterline,art);
      const approach=m.p.s/1200, zoom=1+.09*approach;
      const pan=w*(.037*Math.sin(approach*6.4)-m.p.x*.025);
      const origin=(w-plate.width*zoom)*.5+pan;
      const y=waterline*(1-zoom), dh=h*zoom;
      const screenWidth=plate.width*zoom;
      ctx.drawImage(plate.canvas,origin,y,screenWidth,dh);
      // Keep the quays and moored boats still. Only open water undulates.
      const start=waterline+(h-waterline)*.14;
      const bands=w<830?10:16;
      for(let row=0;row<bands;row++){
        const u=row/bands,v=(row+1)/bands;
        const top=start+(h-start)*u, height=(h-start)*(v-u);
        const shift=(Math.sin(t*1.25-u*14)+.55*Math.sin(t*1.78+u*26))*u*2.6;
        const heave=Math.sin(t*1.1-u*16)*u*1.7;
        const sourceY=(top-y-heave)/dh*plate.canvas.height;
        const sourceHeight=(height+1)/dh*plate.canvas.height;
        ctx.drawImage(plate.canvas,0,Math.max(0,sourceY),plate.canvas.width,sourceHeight,
          origin+shift,top,screenWidth,height+1);
      }
      lightX=origin+plate.light*zoom;
    }else{
      const sea=ctx.createLinearGradient(0,0,0,h);
      sea.addColorStop(0,"#c4d2cc");sea.addColorStop(.43,"#7aa4a5");sea.addColorStop(1,"#155263");
      ctx.fillStyle=sea;ctx.fillRect(0,0,w,h);
    }
    const glaze = ctx.createLinearGradient(0, waterline, 0, h);
    glaze.addColorStop(0,"rgba(2,44,49,0)");glaze.addColorStop(.5,"rgba(4,50,60,.12)");glaze.addColorStop(1,"rgba(2,47,58,.42)");
    ctx.fillStyle = glaze; ctx.fillRect(0,waterline,w,h-waterline);
    // Glints occupy fixed patches of water. They widen and drift past with the boats.
    const first = Math.floor((m.p.s-29)/3);
    for (let j=first; j<first+108; j++) {
      const s = j*3;
      for (let i=0; i<2; i++) {
        const seed = j*17+i*19, lane = random(seed)*5-2.5;
        const q = m.project(s,lane);
        if (q.y>h || q.x<0 || q.x>w) continue;
        const illum = clamp(1-Math.abs(q.x-lightX)/(w*.21),0,1);
        const glint = (1+Math.sin(t*1.9+seed))*.5;
        const width = (.014+.034*random(seed+4))*m.unit*q.scale;
        ctx.strokeStyle = illum>.5 ? 'rgba(255,229,166,'+(.07+glint*.23*illum)+')' : 'rgba(205,240,226,'+(.035+.12*glint)+')';
        ctx.lineWidth = clamp(q.scale*.95,.5,2);
        ctx.beginPath();ctx.moveTo(q.x-width,q.y);
        ctx.quadraticCurveTo(q.x,q.y-1.5*q.scale,q.x+width,q.y);ctx.stroke();
      }
    }
    ctx.strokeStyle="rgba(41,56,57,.65)";ctx.lineWidth=1.2;
    for (let i=0;i<4;i++) {
      const x=w*(.16+i*.16+Math.sin(t*.035+i)*.04), y=waterline*(.4+random(i+7)*.38);
      const wing=clamp(w*.004,2,6), lift=wing*(.35+Math.sin(t*2+i)*.38);
      ctx.beginPath();ctx.moveTo(x-wing*1.7,y-lift);ctx.quadraticCurveTo(x-wing*.65,y-lift-1,x,y+1);
      ctx.quadraticCurveTo(x+wing*.8,y-lift-1,x+wing*1.6,y-lift);ctx.stroke();
    }
  }

  function makeBuoy(red) {
    const canvas = document.createElement("canvas"); canvas.width=92;canvas.height=152;
    const c=canvas.getContext("2d");c.translate(46,134);
    ellipse(c,0,3,33,6,"rgba(12,50,50,.60)");
    const body=c.createLinearGradient(-29,0,30,0);
    body.addColorStop(0,red?"#913522":"#766134");body.addColorStop(.28,red?"#ef6541":"#d5a954");
    body.addColorStop(.46,red?"#ff9c67":"#ffdb86");body.addColorStop(.7,red?"#c34227":"#aa7a38");body.addColorStop(1,red?"#762f26":"#6f5937");
    c.beginPath();c.moveTo(-28,-6);c.bezierCurveTo(-29,-17,-20,-21,-17,-32);
    c.lineTo(-9,-71);c.quadraticCurveTo(0,-76,9,-71);c.lineTo(18,-31);
    c.bezierCurveTo(21,-20,29,-17,28,-6);c.bezierCurveTo(25,4,-24,5,-28,-6);c.closePath();
    c.fillStyle=body;c.fill();c.strokeStyle="#574a3b";c.lineWidth=1.5;c.stroke();
    if(red){
      const stripe=c.createLinearGradient(-17,0,15,0);stripe.addColorStop(0,"#cbba95");stripe.addColorStop(.43,"#fff2cb");stripe.addColorStop(1,"#bba98d");
      c.fillStyle=stripe;c.beginPath();c.moveTo(-12,-59);c.quadraticCurveTo(0,-55,12,-59);c.lineTo(15,-45);
      c.quadraticCurveTo(1,-40,-15,-45);c.closePath();c.fill();
    }
    ellipse(c,0,-8,28,4,"rgba(81,62,40,.52)");
    c.strokeStyle="#453e34";c.lineWidth=3;c.beginPath();c.moveTo(-6,-74);c.lineTo(-4,-90);c.lineTo(4,-90);c.lineTo(6,-74);c.stroke();
    c.fillStyle="#6c4929";c.fillRect(-1.6,-115,3.2,27);
    c.beginPath();c.moveTo(-1,-116);c.bezierCurveTo(5,-120,11,-109,19,-114);
    c.quadraticCurveTo(14,-105,1,-108);c.closePath();c.fillStyle=red?"#e35535":"#eab954";c.fill();
    return canvas;
  }
  let buoys;
  function buoy(ctx, point, size, red, time, seed) {
    if (!buoys) buoys=[makeBuoy(false),makeBuoy(true)];
    const height=size*point.scale, bob=Math.sin(time*1.9+seed);
    if (height<3) return;
    ctx.save();ctx.translate(point.x,point.y+height*.014*bob);
    ellipse(ctx,0,1,height*.22,height*.035,"rgba(10,52,56,.34)");
    ctx.rotate(.044*bob);ctx.drawImage(buoys[red?1:0],-height*.303,-height*.882,height*92/152,height);ctx.restore();
  }
  function current(ctx,m,s,x,t,unit) {
    const q=m.project(s,x), half=unit*.19*q.scale, depth=unit*.055*q.scale*q.scale;
    if (half<3) return;
    ctx.save();ctx.translate(q.x,q.y);ctx.scale(half, Math.max(2,depth));
    const glow=ctx.createRadialGradient(0,0,.03,0,0,1.2);
    glow.addColorStop(0,"rgba(124,255,229,.50)");glow.addColorStop(.6,"rgba(34,233,205,.18)");glow.addColorStop(1,"rgba(35,239,220,0)");
    ctx.fillStyle=glow;ctx.fillRect(-1.25,-1.25,2.5,2.5);ctx.restore();
    for(let i=0;i<3;i++){
      const wave=(i+(t*.65)%1)/3, center=m.project(s-7+wave*13,x);
      const dx=unit*.112*center.scale,dy=Math.max(1.2,.27*dx*center.scale);
      ctx.beginPath();ctx.moveTo(center.x-dx,center.y+dy);ctx.lineTo(center.x,center.y-dy*.25);ctx.lineTo(center.x+dx,center.y+dy);
      ctx.strokeStyle="rgba(7,100,99,.75)";ctx.lineWidth=clamp(dx*.15,1.6,6);ctx.stroke();
      ctx.strokeStyle="rgba(163,255,231,"+(.62+.3*Math.sin(Math.PI*wave))+")";ctx.lineWidth=clamp(dx*.075,1,4);ctx.stroke();
    }
  }
  function wake(ctx,m,r,baseSize,t) {
    if (r.trail.length<2 || r.v<2) return;
    const head=m.project(r.s,r.x), sides=[[],[]], hot=r.flow>0||r.boost>0;
    for(let i=r.trail.length-1;i>=0;i--){
      const mark=r.trail[i], age=r.s-mark.s;
      if(mark.s<m.near||age>(m.wide?46:27))break;
      const q=m.project(mark.s,mark.x);
      const spread=(baseSize*.19 + age*baseSize*.008)*q.scale;
      const curl=Math.sin(t*4+age*.52+r.phase)*q.scale*baseSize*.008;
      sides[0].push({x:q.x-spread+curl,y:q.y});sides[1].push({x:q.x+spread+curl,y:q.y});
    }
    if(sides[0].length<2) return;
    ctx.beginPath();const path=[...sides[0],...sides[1].slice().reverse()];
    path.forEach((q,i)=>i?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y));
    ctx.closePath();ctx.fillStyle=hot?"rgba(107,241,211,.20)":"rgba(170,222,215,.14)";ctx.fill();
    const scale=clamp(head.scale,.12,1.7);
    for(const side of sides){
      stroke(ctx,side,baseSize*.036*scale,hot?"rgba(139,244,217,.46)":"rgba(188,230,216,.39)");
      stroke(ctx,side,baseSize*.011*scale,"rgba(249,251,226,.78)");
    }
  }
  function racer(ctx,m,r,base,t) {
    const q=m.project(r.s,r.x),size=base*q.scale, art=r.player ? Art.player : Art.boats[r.id];
    ctx.save();ctx.translate(q.x,q.y+Math.sin(t*2.2+r.phase)*size*.006);
    ellipse(ctx,0,1,size*.28,size*.039,"rgba(1,32,37,.42)");
    if(r.player)window.LanternWind.drawWake(ctx,0,0,size,r.boost,t);
    ctx.rotate(clamp(r.dx*.075,-.14,.14)+Math.sin(t*2+r.phase)*.015+(r.player?window.LanternWind.heel(r.boost):0));
    if(art && (art.width || art.naturalWidth)){
      if(r.player)window.LanternWind.drawBoat(ctx,art,-size/2,-size*.937,size,r.boost);
      else ctx.drawImage(art,-size/2,-size*.937,size,size);
    }
    ctx.restore();
    const speed=clamp(r.v/29,0,1.3);
    ellipse(ctx,q.x,q.y+size*.003,size*.242,size*.012,"rgba(169,211,198,.28)");
    if(speed>.12){
      for(const side of [-1,1]){
        for(let i=0;i<9;i++){
          const f=(t*(1.3+.045*i)+random(i+r.id*19))%1;
          const reach=(.18+f*(.07+.09*random(i+5)))*size;
          const y=q.y-size*(.011+Math.sin(f*Math.PI)*(.017+.020*random(i+4)))*speed;
          const x=q.x+side*reach, radius=size*(.0028+.003*(1-f));
          ellipse(ctx,x,y,radius,radius*.65,"rgba(238,249,232,"+((1-f)*speed*.65)+")");
        }
      }
    }
    if(!r.player && size>38){
      const font=clamp(size*.075,9,13);
      ctx.font="600 "+font+"px system-ui, sans-serif";ctx.textAlign="center";ctx.textBaseline="middle";
      const label=Boats[r.id].name, tw=ctx.measureText(label).width+14, top=q.y-size*.93-17;
      ctx.fillStyle="rgba(10,41,45,.84)";ctx.beginPath();ctx.roundRect(q.x-tw/2,top,tw,font+8,8);ctx.fill();
      ctx.fillStyle="#fff7de";ctx.fillText(label,q.x,top+(font+8)/2);
    }
  }
  function anchoredBrig(ctx,q,height,facing,t,opacity) {
    const art=Art.brig;
    if(!art.complete || !art.naturalWidth)return;
    const h=height*q.scale, w=h*art.naturalWidth/art.naturalHeight;
    const waterY=q.y+Math.sin(t*.85)*h*.003;
    ctx.save();ctx.translate(q.x,waterY);ctx.scale(facing,1);
    ctx.globalAlpha=opacity;
    ellipse(ctx,-w*.06,0,w*.355,h*.011,"rgba(23,50,46,.55)");
    ctx.save();ctx.scale(1,-.48);ctx.globalAlpha*=.17;
    ctx.drawImage(art,-w*.50,-h*.955,w,h);ctx.restore();
    ctx.rotate(.0035*Math.sin(t*.79));ctx.drawImage(art,-w*.50,-h*.955,w,h);
    ctx.restore();
  }
  function finishLine(ctx,m,s,t) {
    const left=m.project(s,-1.08), right=m.project(s,1.08);
    const height=m.unit*.32*left.scale, cell=(right.x-left.x)/22;
    ctx.strokeStyle="#654a33";ctx.lineWidth=Math.max(1.5,4*left.scale);
    for(const q of [left,right]){ctx.beginPath();ctx.moveTo(q.x,q.y);ctx.lineTo(q.x,q.y-height*1.12);ctx.stroke();}
    for(let i=0;i<22;i++){
      const drop=j=>Math.sin(j/22*Math.PI)*height*.12 + Math.sin(j*.5+t*2)*height*.012;
      const x=left.x+i*cell,y=left.y-height,thick=Math.max(1.4, height*.05);
      for(let j=0;j<2;j++){
        ctx.fillStyle=(i+j)%2?"#23383b":"#ffefd0";
        ctx.beginPath();ctx.moveTo(x,y+drop(i)+j*thick);ctx.lineTo(x+cell+.4,y+drop(i+1)+j*thick);
        ctx.lineTo(x+cell+.4,y+drop(i+1)+(j+1)*thick);ctx.lineTo(x,y+drop(i)+(j+1)*thick);ctx.closePath();ctx.fill();
      }
    }
  }
  function draw(ctx,w,h,state,m,lanes,length) {
    ctx.save();ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="medium";ctx.lineCap="round";ctx.lineJoin="round";
    const t=state.clock,near=m.near,far=m.p.s+380,base=Math.min(w*.39,h*.36);
    backdrop(ctx,w,h,state,m);
    const dusk=ctx.createLinearGradient(0,0,0,h);
    dusk.addColorStop(0,"rgba(43,22,68,.39)");dusk.addColorStop(.44,"rgba(185,87,58,.14)");dusk.addColorStop(1,"rgba(10,26,50,.26)");
    ctx.fillStyle=dusk;ctx.fillRect(0,0,w,h);
    if (m.p.boost>0){
      const strength=Math.min(1,m.p.boost*2,(2.92-m.p.boost)*3);
      ctx.save();ctx.lineCap='round';ctx.strokeStyle='rgba(255,236,186,'+(.56*strength)+')';
      for(let i=0;i<18;i++){
        const side=i%2?1:-1,cycle=(t*1.2+i*.319)%1,reach=.17+cycle*.45;
        const x=w*(.50+side*reach),y=h*(.37+(.11+(i%7)*.09)*cycle);
        ctx.lineWidth=Math.max(1,h*.0022*cycle);
        ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+w*side*.042*cycle,y+h*.056*cycle);ctx.stroke();
      }
      ctx.restore();
    }
    const items=[];
    // Navigation marks are spaced out so the land and the racing line stay readable.
    for(let s=Math.max(18,18+Math.ceil((near-18)/53)*53);s<Math.min(far,length);s+=53){
      items.push({s,kind:"mark",x:-1.14},{s,kind:"mark",x:1.14});
    }
    for(const [s,x,hazard] of lanes)if(s>=near && s<=far)items.push({s,kind:"current",x},{s,kind:"buoy",x:hazard});
    for(const [s,x,size,direction] of [[145,1.83,1, -1],[665,-2.13,1.18,1],[1060,2.22,.86,-1]]){
      if(s>=near && s<=far)items.push({s,x,size,direction,kind:"brig"});
    }
    if(length<=far)items.push({s:length,kind:"finish"});
    for(const r of state.racers)if(r.s>=near && r.s<=far)items.push({s:r.s,kind:"boat",r});
    items.sort((a,b)=>b.s-a.s);
    for(const item of items){
      const {s,kind}=item;
      if(kind==="boat"){wake(ctx,m,item.r,base,t);racer(ctx,m,item.r,base,t);continue;}
      if(kind==="current"){current(ctx,m,s,item.x,t,m.unit);continue;}
      if(kind==="brig"){
        const alpha=clamp((far-s)/70,0,1);
        anchoredBrig(ctx,m.project(s,item.x),base*2.55*item.size,item.direction,t,alpha);continue;
      }
      if(kind==="finish"){finishLine(ctx,m,s,t);continue;}
      const red=kind==="buoy",q=m.project(s,item.x);
      buoy(ctx,q,Math.min(w,h)*(red?.154:.105),red,t,s+item.x);
    }
    ctx.restore();
  }
  return {draw};
})();
"use strict";
const Regatta = (() => {
  const LENGTH=1200, clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  const lanes=[
    [95,-.53,.27],[186,.46,-.40],[284,.14,.65],[371,-.60,.12],
    [455,.55,-.25],[549,-.16,-.72],[644,.48,-.20],[741,-.59,.22],
    [829,.04,.68],[919,.62,-.15],[1008,-.57,.17],[1110,.17,-.53]
  ];
  const stages=["START PIER","FORT BEND","MERCHANT QUAY","HOME STRETCH"];
  let state=null,controls={left:false,right:false,drag:null},events=()=>{};
  function emit(type,value){events(type,value)}
  function makeRacer(id,x,player,random){
    return {id,x,s:0,v:0,player,dx:0,boost:0,used:false,flow:0,slow:0,hit:0,done:null,
      trail:[],lastTrail:-5,passed:new Set(),collected:0,buoys:0,phase:random()*6,pace:.93+random()*.041,
      aim:x,route:Math.floor(random()*5),burstAt:600+random()*470};
  }
  function start(id,callback,random=Math.random){
    const ids=[0,1,2].filter(n=>n!==id);
    state={phase:"count",beforePause:"",clock:0,count:3.0,segment:0,flash:"",flashTime:0,
      racers:[makeRacer(id,0,true,random),makeRacer(ids[0],-.57,false,random),makeRacer(ids[1],.57,false,random)]};
    controls={left:false,right:false,drag:null};events=callback;
    emit("count",3);return state;
  }
  function notice(msg){state.flash=msg;state.flashTime=1.55;emit("notice",msg)}
  function gust(r=state?.racers[0]){
    if(!r||state.phase!=="racing"||r.used||r.done!==null)return false;
    r.used=true;r.boost=2.9;if(r.player){notice("POWER GUST!");emit("gust")}return true;
  }
  function pause(){if(!state||!["racing","count"].includes(state.phase))return false;state.beforePause=state.phase;state.phase="paused";resetControls();return true}
  function resume(){if(state?.phase==="paused")state.phase=state.beforePause}
  function resetControls(){controls.left=false;controls.right=false;controls.drag=null}
  function steering(side,value){controls[side]=value;if(value)controls.drag=null}
  function drag(x){controls.drag=x===null?null:clamp(x,-1,1)}
  function ai(r){
    const idx=lanes.findIndex(p=>p[0]+5>r.s), pattern=lanes[idx];
    let target=.51*Math.sin(r.phase+r.s*.012);
    if(pattern&&pattern[0]-r.s<67){
      const takesFlow=(idx+r.route)%4===1;
      target=takesFlow?pattern[1]:pattern[2]+(r.route%2?.44:-.45);
      if(!takesFlow&&(idx+r.route)%6===0)target=pattern[2];
    }
    if(r.s>r.burstAt&&!r.used)gust(r);
    return clamp((clamp(target,-.84,.84)-r.x)*2.6,-1,1);
  }
  function updateRacer(r,dt){
    if(r.done!==null)return;
    let steer=r.player?(controls.drag===null?Number(controls.right)-Number(controls.left):clamp((controls.drag-r.x)*3.8,-1,1)):ai(r);
    const boat=Boats[r.id],old=r.s,turn=steer*boat.turn*(.3+.7*Math.min(r.v/15,1));
    r.dx+=(turn-r.dx)*Math.min(1,dt*8);
    const drift=Math.sin(r.s/93+.7)*.055;
    r.x=clamp(r.x+(r.dx+drift)*dt,-1.07,1.07);
    const target=boat.speed*(r.player?1:r.pace)+(r.boost>0?14:0)+(r.flow>0?6.5:0)-(r.slow>0?11:0)-(Math.abs(r.x)>.91?5:0);
    const accel=target>r.v?boat.accel*(r.boost>0?2:1):11;
    r.v+=clamp(target-r.v,-accel*dt,accel*dt);r.s+=Math.max(0,r.v)*dt;
    if(r.s-r.lastTrail>=1.2){
      r.trail.push({s:r.s,x:r.x});r.lastTrail=r.s;
      if(r.trail.length>40)r.trail.shift();
    }
    for(let i=0;i<lanes.length;i++){
      let [s,flow,buoy]=lanes[i];
      if(r.s<s||old>s||r.passed.has(i))continue;
      r.passed.add(i);
      if(Math.abs(r.x-buoy)<.165){
        r.slow=1.35;r.v*=.74;r.hit=.6;r.buoys++;
        if(r.player){notice("BUOY CLIP");emit("hit")}
      }else if(Math.abs(r.x-flow)<.27){
        r.flow=2.3;r.collected++;if(r.player){notice("CURRENT CAUGHT");emit("flow")}
      }
    }
    for(const timer of ["hit","boost","flow","slow"])r[timer]=Math.max(0,r[timer]-dt);
    if(r.s>=LENGTH){r.done=state.clock-(r.s-LENGTH)/Math.max(r.v,1);r.s=LENGTH;}
  }
  function currentHint(){
    if(state?.phase!=="racing")return "";
    const p=state.racers[0],next=lanes.find(lane=>lane[0]>p.s);
    if(!next)return p.used?"Finish straight":"Finish straight · Power gust available";
    if(next[0]-p.s>64)return "";
    const offset=next[1]-p.x;
    if(Math.abs(offset)<.22)return "Hold course for the current";
    return offset<0?"← Current to port":"Current to starboard →";
  }
  function position(){
    const p=state.racers[0];
    return 1+state.racers.slice(1).filter(r=>r.done!==null?(p.done===null||r.done<p.done):r.s>p.s).length;
  }
  function tick(dt){
    if(!state)return;
    if(state.phase==="count"){
      const prev=Math.ceil(state.count);state.count-=dt;
      if(state.count<=0){state.phase="racing";notice("GO!");emit("go")}
      else if(Math.ceil(state.count)!==prev)emit("count",Math.ceil(state.count));
      return;
    }
    if(state.phase!=="racing")return;
    state.clock+=dt;state.flashTime=Math.max(0,state.flashTime-dt);
    state.racers.forEach(r=>updateRacer(r,dt));
    const p=state.racers[0],stage=Math.min(3,Math.floor(p.s/300));
    if(stage!==state.segment){state.segment=stage;emit("segment",stages[stage]);}
    if(p.done!==null){state.phase="finish";resetControls();emit("finish",{id:p.id,time:p.done,rank:position(),currents:p.collected,hits:p.buoys})}
  }
  const bend=s=>.56*Math.sin(s/171)-.29*Math.cos(s/99);
  function metrics(w,h,scene=state,view){
    const p=scene.racers[0],horizon=h*.42,bottom=horizon+(h-horizon)*.75;
    const unit=Math.min(w*.46,h*1.04);
    const rival=view?.rival===undefined?null:scene.racers.find(r=>r.id===view.rival);
    const wide=Boolean(view), cameraS=wide?Math.min(p.s,rival?.s??p.s)-24:p.s;
    const center=wide?(p.x+(rival?.x??0))*.44:p.x*.48;
    return {p,horizon,bottom,unit,wide,near:cameraS-30,project(s,x=0){
      const d=s-cameraS,k=1/(1+d/57);
      const shift=(bend(s)-bend(p.s))*Math.min(d/70,1)*.9;
      return {x:w*(.5-.14*(1-k))+unit*(x-center+shift)*k,y:horizon+(bottom-horizon)*k,scale:k};
    }};
  }
  function draw(context,width,height){
    if(!state)return;
    HarborView.draw(context,width,height,state,metrics(width,height),lanes,LENGTH);
  }
  function drawScene(ctx,w,h,scene,view){
    HarborView.draw(ctx,w,h,scene,metrics(w,h,scene,view),lanes,LENGTH);
  }
  function end(){resetControls();state=null;events=()=>{};Art.player=null;}
  return {start,tick,draw,drawScene,end,pause,resume,steering,drag,gust,position,currentHint,resetControls,length:LENGTH,get state(){return state}};
})();

  function snapshot(){
    const {clock,racers}=Regatta.state;
    return {clock,racers:racers.map(r=>{
      const {id,x,s,v,dx,boost,flow,hit,phase,player,trail,done}=r;
      return {id,x,s,v,dx,boost,flow,hit,phase,player,done,trail:trail.slice()};
    })};
  }
  window.LanternSailRace={model:Regatta,snapshot,setArt(images,player){
    Object.assign(Art,{harbor:images.harbor,brig:images.brig,boats:[images.copper,images.petal,images.knot],player});
  }};
})();
