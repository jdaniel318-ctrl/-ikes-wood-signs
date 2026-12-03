/* Fleet Studio's ten-second Lantern Harbor cut, driven by the player's actual run. */
(() => {
  'use strict';
  const Race = window.LanternSailRace;
  const clamp = (n,lo,hi) => Math.max(lo,Math.min(n,hi));
  function record() {
    const frames = [];
    let nextFrame = 0;
    return {
      frames, gustTime:null, finish:null,
      capture(force=false) {
        const time = Race.model.state.clock;
        if (!force && time < nextFrame) return;
        const frame = Race.snapshot();
        if (frames.length && frames[frames.length-1].clock===time) frames.pop();
        frames.push(frame);
        nextFrame = time+1/25-0.0005;
      }
    };
  }
  function at(run,t) {
    let lo=0,hi=run.frames.length-1;
    while(lo<hi){
      const mid=(lo+hi)>>1;
      if(run.frames[mid].clock<t) lo=mid+1;
      else hi=mid;
    }
    return run.frames[lo];
  }
  function highlight(run){
    if(run.highlight)return run.highlight;
    const finish=run.finish.time, final=run.frames.at(-1), me=final.racers[0];
    const rivals=final.racers.slice(1).map(r=>({
      id:r.id, gap:r.done==null?(me.s-r.s)/Math.max(1,r.v):Math.abs(finish-r.done)
    })).sort((a,b)=>Math.abs(a.gap)-Math.abs(b.gap));
    const close=rivals[0] && Math.abs(rivals[0].gap)<=.62;
    const late=run.frames.filter(f=>f.clock>=finish-4.8);
    let sweepStart=null;
    for(const frame of late){
      const boat=frame.racers[0];
      if(late.some(f=>f.clock>frame.clock && Math.abs(f.racers[0].x-boat.x)>.62)){
        sweepStart=frame.clock;
        break;
      }
    }
    const wide=run.finish.rank===1 && sweepStart!==null && !close;
    const start=wide?sweepStart:Math.max(0,finish-(close?2.5:3.3));
    const title=close?'Side by side':wide?'The victory sweep':['','First across!','Second across!','Third across!'][run.finish.rank];
    return run.highlight={title,start,view:close?{rival:rivals[0].id}:wide?{}:null};
  }
  function cover(ctx,image,w,h,zoom=1,anchor=.5){
    const scale=Math.max(w/image.width,h/image.height)*zoom;
    ctx.drawImage(image,(w-image.width*scale)*.5,(h-image.height*scale)*anchor,image.width*scale,image.height*scale);
  }
  function title(ctx,w,h,kicker,line){
    const gradient=ctx.createLinearGradient(0,h*.65,0,h);
    gradient.addColorStop(0,'rgba(3,14,24,0)');gradient.addColorStop(1,'rgba(3,14,24,.92)');
    ctx.fillStyle=gradient;ctx.fillRect(0,h*.65,w,h*.35);
    ctx.textAlign='left';ctx.textBaseline='alphabetic';ctx.fillStyle='#ffd18a';
    ctx.font='bold '+Math.round(h*.027)+'px system-ui, sans-serif';
    ctx.fillText(kicker,w*.054,h*.846);
    ctx.fillStyle='#fff4dd';ctx.font='bold '+Math.round(h*.072)+'px Georgia,serif';
    ctx.fillText(line,w*.05,h*.939,w*.9);
  }
  function harborLights(ctx,w,h,progress,t){
    // Paper lanterns rise over the quay. Each light leaves a short ripple beneath it.
    for(let i=0;i<30;i++){
      const delay=(i%7)*.075, lit=clamp((progress-delay)*3,0,1);
      if(!lit)continue;
      const x=w*((i+.4)/30+.009*Math.sin(i*7+t*.45)), y=h*(.54-.25*Math.abs(Math.sin(i*5.1))-.07*lit);
      const size=h*(.007+.006*((i*7)%11)/11), glow=ctx.createRadialGradient(x,y,0,x,y,size*4.2);
      glow.addColorStop(0,'rgba(255,188,71,'+(.84*lit)+')');glow.addColorStop(1,'rgba(255,165,56,0)');
      ctx.fillStyle=glow;ctx.fillRect(x-size*4.2,y-size*4.2,size*8.4,size*8.4);
      ctx.save();ctx.globalAlpha=lit;ctx.fillStyle='#ffce75';
      ctx.beginPath();ctx.ellipse(x,y,size*.57,size,0,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#fff3bd';ctx.fillRect(x-size*.13,y-size*.65,size*.26,size*1.3);
      ctx.fillStyle='#765332';ctx.fillRect(x-size*.35,y-size*.92,size*.7,size*.17);
      for(let j=0;j<3;j++){
        ctx.fillStyle='rgba(255,207,116,'+(.26/(1+j))+')';
        ctx.fillRect(x+Math.sin(t*2+i+j)*size,h*.69+j*size*1.7,size*(2.5-j*.5),size*.23);
      }
      ctx.restore();
    }
  }
  function rigged(ctx,w,h,run,t,home){
    ctx.save();cover(ctx,run.images.port,w,h,1.025+.023*t,.48);
    ctx.fillStyle=home?'rgba(10,21,46,.60)':'rgba(10,25,39,.36)';ctx.fillRect(0,0,w,h);
    if(home) harborLights(ctx,w,h,clamp(t/.82,0,1),t);
    const size=Math.min(w*.76,h*(home?.72:.80)), x=home?w*.59:w*.51;
    const y=home?h*.46:h*(.47-.018*Math.sin(t*1.3));
    const halo=ctx.createRadialGradient(x,y,1,x,y,size*.58);
    halo.addColorStop(0,'rgba(255,213,127,.42)');halo.addColorStop(1,'rgba(255,186,94,0)');
    ctx.fillStyle=halo;ctx.fillRect(x-size,y-size,size*2,size*2);
    const reflectionY=y+size*.405;
    ctx.save();ctx.translate(x,reflectionY);ctx.scale(1,-.21);ctx.globalAlpha=.20;
    ctx.drawImage(run.player,-size/2,-size*.905,size,size);ctx.restore();
    ctx.drawImage(run.player,x-size/2,y-size/2,size,size);
    ctx.restore();
  }
  function draw(ctx,w,h,run,seconds){
    const t=clamp(seconds,0,10);
    ctx.save();
    if(t<1.12){
      rigged(ctx,w,h,run,t,false);title(ctx,w,h,'WONDERWAKE  /  BLACK FLAG REGATTA','The Lantern Run');
    }else if(t<2.2){
      Race.model.drawScene(ctx,w,h,at(run,(t-1.12)*1.45));
      title(ctx,w,h,'BLACK FLAG REGATTA','Off the dock');
    }else if(t<4.65){
      const story=run.gustTime ?? run.finish.time*.56;
      const start=clamp(story-.70,0,Math.max(0,run.finish.time-3.25));
      Race.model.drawScene(ctx,w,h,at(run,start+t-2.2));
      title(ctx,w,h,'OUT ON THE WATER',run.gustTime===null?'You held your course':'You called the gust');
    }else if(t<8.75){
      const cut=highlight(run), progress=clamp((t-4.65)/3.84,0,1);
      Race.model.drawScene(ctx,w,h,at(run,cut.start+(run.finish.time-cut.start)*progress),cut.view);
      title(ctx,w,h,'THE FINISH LINE',cut.title);
    }else{
      rigged(ctx,w,h,run,t-8.75,true);
      title(ctx,w,h,'FLEET STUDIO   /   '+run.finish.time.toFixed(1)+' SEC','Home in Lantern Harbor');
    }
    // Short dissolves to black join the three takes and the closing portrait.
    let fade=Math.max(0,1-t/.18);
    for(const cut of [1.12,2.2,4.65,8.75])fade=Math.max(fade,1-Math.abs(t-cut)/.14);
    if(fade>0){ctx.fillStyle='rgba(4,17,27,'+(.62*fade)+')';ctx.fillRect(0,0,w,h);}
    ctx.restore();
  }
  window.LanternSailFilm={record,at,draw,rigged,highlight};
})();
