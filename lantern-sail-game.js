(() => {
  'use strict';
  const {model, setArt}=window.LanternSailRace;
  const Art=window.LanternSailArt, Film=window.LanternSailFilm;
  const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
  const files={harbor:'regatta-harbor.webp',port:'lantern-harbor.webp',copper:'lantern-copper.webp',petal:'lantern-petal.webp',knot:'lantern-knot.webp',brig:'lantern-brig.webp'};
  let pendingAssets, active=null;
  function images(){
    if(!pendingAssets)pendingAssets=Promise.all(Object.entries(files).map(([name,src])=>new Promise((resolve,reject)=>{
      const image=new Image();
      image.onload=()=>resolve([name,image]);image.onerror=()=>reject(Error('Artwork unavailable'));image.src=src;
    }))).then(Object.fromEntries).catch(error=>{pendingAssets=null;throw error;});
    return pendingAssets;
  }
  const markup=`
    <div class="ls-shell">
      <header class="ls-bar"><button data-act="leave" aria-label="Return to the harbor">← Harbor</button><span>The Lantern Run</span><span class="ls-brand">Wonderwake</span></header>
      <main class="ls-work">
        <section class="ls-studio">
          <div class="ls-sheet"><canvas id="ls-cloth" width="720" height="600" aria-label="Draw on the sail using your finger or Pencil"></canvas></div>
          <div class="ls-kit"><h1>Paint your sail</h1><p>Draw with your finger or Pencil, or start with a dinosaur.</p>
          <div class="ls-colors" role="group" aria-label="Ink colors"></div>
          <div class="ls-tools"><button data-act="stamp">Dinosaur stamp</button><button data-act="undo" disabled>Undo</button></div>
          <button class="ls-gold" data-act="launch">Hoist my sail <span aria-hidden="true">↗</span></button></div>
        </section>
      </main>
      <div class="ls-water" hidden>
        <canvas id="ls-view" width="960" height="540" aria-label="Your boat racing across Lantern Harbor"></canvas>
        <div class="ls-hud"><span class="ls-place"></span><span class="ls-range"></span><div class="ls-course" role="img" aria-label="Course positions"><i></i><i></i><i></i></div><button data-act="pause" aria-label="Pause race">Pause</button></div>
        <div class="ls-caption" aria-live="polite"></div>
        <div class="ls-helm"><button data-steer="left" aria-label="Steer left">←</button><button class="ls-gold" data-act="gust">Catch the gust</button><button data-steer="right" aria-label="Steer right">→</button></div>
        <div class="ls-overlay" hidden><div><h2>Race paused</h2><button class="ls-gold" data-act="resume">Resume race</button></div></div>
      </div>
      <section class="ls-end" hidden><div class="ls-frame"><canvas id="ls-movie" width="960" height="540" aria-label="Your ten-second Lantern Run film"></canvas></div>
        <div class="ls-endtext"><div><h1>Your race film</h1><p class="ls-result"></p></div>
          <div class="ls-actions"><button data-act="play">Play film</button><button data-act="export" class="ls-gold">Save film</button><a class="ls-download" hidden download="My-Lantern-Run.mp4">Download MP4</a><button data-act="again">Paint &amp; race again</button></div>
        </div>
        <p class="ls-status" role="status"></p>
      </section>
    </div>`;
  const rank=['','1st','2nd','3rd'];
  async function open(opener,source){
    if(active || !source?.open)return;
    const dialog=document.createElement('dialog');
    dialog.id='lantern-sail';dialog.setAttribute('aria-label','The Lantern Run');
    dialog.innerHTML=markup;document.body.appendChild(dialog);
    const $=s=>dialog.querySelector(s), act=name=>$('[data-act="'+name+'"]');
    const session=new AbortController(), opts={signal:session.signal};
    const cloth=$('#ls-cloth'),water=$('#ls-view'),movie=$('#ls-movie');
    const strokes=[], actions=[], palette=[['Pine','#246345'],['Coral','#b84639'],['Ocean','#295e9a'],['Sun','#db8c14'],['Midnight','#162b3b']];
    let color=palette[0][1], phase='paint', art, run, loop=0, last=0, filmClock=0,playing=false,pointing=null,stroke=null;
    let playback=window.FleetReplay.clock(10), captionUntil=0;
    let worker, exportTimer, url, generation=0, pixelBudget=960, slowFrames=0;
    function stopExport(){
      generation++;clearTimeout(exportTimer);worker?.terminate();worker=null;
      if(url)URL.revokeObjectURL(url);url=null;
      const link=$('.ls-download');link.hidden=true;link.removeAttribute('href');
    }
    function dispose(){
      if(!active)return;
      cancelAnimationFrame(loop);stopExport();model.end();run=null;strokes.length=0;actions.length=0;
      session.abort();dialog.remove();active=null;
      if(source.open&&opener?.isConnected)opener.focus({preventScroll:true});
    }
    dialog.addEventListener('close',dispose,{once:true});
    function exit(){if(dialog.open)dialog.close();dispose();}
    active=dialog;source.addEventListener('close',exit,opts);
    window.addEventListener('pagehide',exit,opts);
    act('leave').onclick=exit;dialog.showModal();
    const inkBar=$('.ls-colors');
    for(const [name,hex] of palette){
      const button=document.createElement('button');
      button.type='button';button.setAttribute('aria-label',name+' ink');button.title=name;
      button.style.setProperty('--ink',hex);button.setAttribute('aria-pressed',String(hex===color));
      button.onclick=()=>{color=hex;for(const b of inkBar.children)b.setAttribute('aria-pressed',String(b===button));};
      inkBar.append(button);
    }
    function paint(){
      const ctx=cloth.getContext('2d');ctx.clearRect(0,0,cloth.width,cloth.height);
      Art.drawCloth(ctx,0,0,cloth.width,cloth.height,strokes);
      act('undo').disabled=!actions.length;
    }
    function position(event){
      const rect=cloth.getBoundingClientRect();
      return [(event.clientX-rect.left)/rect.width,(event.clientY-rect.top)/rect.height,event.pressure||.5];
    }
    cloth.onpointerdown=e=>{
      if(pointing!==null||e.button!==0||phase!=='paint')return;
      const p=position(e);
      if(Art.contains && !Art.contains(p[0],p[1]))return;
      e.preventDefault();pointing=e.pointerId;cloth.setPointerCapture(e.pointerId);
      actions.push(strokes.length);stroke={color,width:.018,points:[p]};strokes.push(stroke);paint();
    };
    cloth.onpointermove=e=>{
      if(e.pointerId!==pointing||!stroke)return;
      const samples=e.getCoalescedEvents?.();
      for(const event of (samples?.length?samples:[e])){
        const p=position(event),old=stroke.points.at(-1);
        if(Math.hypot(old[0]-p[0],old[1]-p[1])>.002)stroke.points.push(p);
      }
      paint();
    };
    cloth.onpointerup=cloth.onpointercancel=cloth.onlostpointercapture=()=>{pointing=null;stroke=null;};
    act('stamp').onclick=()=>{actions.push(strokes.length);strokes.push(...Art.starterDino());paint();};
    act('undo').onclick=()=>{if(actions.length)strokes.splice(actions.pop());paint();};
    function page(mode){
      phase=mode;dialog.dataset.page=mode;$('.ls-work').hidden=mode!=='paint';$('.ls-water').hidden=mode!=='race';$('.ls-end').hidden=mode!=='film';
    }
    function launch(){
      if(!art||phase!=='paint')return;
      const player=Art.makeBoat(art.copper,strokes,canvas);
      setArt(art,player);run=Film.record();run.player=player;run.images=art;
      const caption=$('.ls-caption'), pauseLayer=$('.ls-overlay');
      page('race');act('gust').disabled=true;pauseLayer.hidden=true;
      model.start(0,(type,value)=>{
        if(type==='count')captionUntil=Infinity;
        if(type==='go'||(type==='notice'&&value!=='GO!'))captionUntil=model.state.clock+(type==='go'?2.3:1.55);
        if(type==='count')caption.textContent='Sails up in '+value;
        if(type==='go'){act('gust').disabled=false;caption.textContent='Steer toward the glowing currents';}
        if(type==='notice'&&value!=='GO!')caption.textContent=({'POWER GUST!':'Wind in your sail!','BUOY CLIP':'Brushed a buoy','CURRENT CAUGHT':'Caught the current!'})[value]||value;
        if(type==='gust'){run.gustTime=model.state.clock;act('gust').disabled=true;act('gust').textContent='Gust used';}
        if(type==='finish')run.finish=value;
      });
      act('gust').textContent='Catch the gust';run.capture(true);
      act('pause').focus({preventScroll:true});last=0;loop=requestAnimationFrame(tick);
    }
    act('launch').onclick=launch;
    function paintRace(){
      const rect=water.getBoundingClientRect(),ratio=Math.min(window.devicePixelRatio||1,1.4,pixelBudget/Math.max(1,rect.width));
      const w=Math.max(1,Math.round(rect.width*ratio)),h=Math.max(1,Math.round(rect.height*ratio));
      if(water.width!==w||water.height!==h){water.width=w;water.height=h;}
      model.draw(water.getContext('2d'),w,h);
      $('.ls-place').textContent=rank[model.position()]+' / 3';
      $('.ls-range').textContent=Math.min(1200,Math.floor(model.state.racers[0].s))+' / 1200 m';
      const course=$('.ls-course'), racers=model.state.racers;
      for(let i=0;i<racers.length;i++)course.children[i].style.left=(100*racers[i].s/model.length)+'%';
      const positions=racers.map(r=>Math.floor(r.s/20)*20);
      const label='Course in meters. You '+positions[0]+', Petal '+positions[1]+', Knot '+positions[2];
      if(course.getAttribute('aria-label')!==label)course.setAttribute('aria-label',label);
      if(model.state.clock>=captionUntil && $('.ls-caption').textContent)$('.ls-caption').textContent='';
    }
    function tick(now){
      if(phase!=='race'||!dialog.open)return;
      const elapsed=last?(now-last)/1000:0;last=now;
      if(elapsed>.095)slowFrames++;else slowFrames=Math.max(0,slowFrames-1);
      if(slowFrames>=4 && pixelBudget>640){pixelBudget=Math.max(640,pixelBudget-160);slowFrames=0;}
      const dt=Math.min(elapsed,.5);
      for(let i=0;i<Math.ceil(dt*60);i++){
        model.tick(dt/Math.ceil(dt*60));run.capture();
        if(run.finish)break;
      }
      paintRace();
      if(run.finish){
        run.capture(true);page('film');
        $('.ls-result').textContent=rank[run.finish.rank]+' place · '+run.finish.time.toFixed(1)+' seconds';
        act('play').focus({preventScroll:true});
        if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){filmClock=9.8;still();filmClock=0;}else play();
        return;
      }
      if(model.state.phase!=='paused')loop=requestAnimationFrame(tick);
    }
    function pause(){
      if(phase!=='race'||!model.pause())return;
      cancelAnimationFrame(loop);$('.ls-overlay').hidden=false;act('resume').focus({preventScroll:true});
    }
    function resume(){
      if(phase!=='race'||model.state.phase!=='paused')return;
      model.resume();$('.ls-overlay').hidden=true;act('pause').focus({preventScroll:true});last=0;loop=requestAnimationFrame(tick);
    }
    act('pause').onclick=pause;act('resume').onclick=resume;act('gust').onclick=()=>model.gust();
    for(const button of dialog.querySelectorAll('[data-steer]')){
      const side=button.dataset.steer;
      button.onpointerdown=e=>{e.preventDefault();button.setPointerCapture(e.pointerId);model.steering(side,true);};
      button.onlostpointercapture=button.onpointercancel=button.onpointerup=()=>model.steering(side,false);
    }
    function drag(e){const rect=water.getBoundingClientRect();model.drag((e.clientX-rect.left)/rect.width*2-1);}
    water.onpointerdown=e=>{water.setPointerCapture(e.pointerId);drag(e);};
    water.onpointermove=e=>{if(water.hasPointerCapture(e.pointerId))drag(e);};
    water.onpointerup=water.onlostpointercapture=water.onpointercancel=()=>model.drag(null);
    dialog.addEventListener('keydown',e=>{
      if(phase!=='race'||model.state.phase==='paused')return;
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();model.steering(e.key==='ArrowLeft'?'left':'right',true);}
      if(e.code==='KeyG'&&!e.repeat){e.preventDefault();model.gust();}
    },opts);
    dialog.addEventListener('keyup',e=>{
      if(e.key==='ArrowLeft'||e.key==='ArrowRight')model.steering(e.key==='ArrowLeft'?'left':'right',false);
    },opts);
    function still(){Film.draw(movie.getContext('2d'),movie.width,movie.height,run,filmClock);}
    function stopFilm(){playback.pause();playing=false;cancelAnimationFrame(loop);act('play').textContent=filmClock>=10?'Replay film':'Play film';}
    function play(){
      if(playing){stopFilm();return;}
      if(filmClock>=10)filmClock=0;
      playback.play();playing=true;act('play').textContent='Pause film';
      function frame(now){
        if(!playing||phase!=='film')return;
        filmClock=playback.tick(now);still();
        if(filmClock>=10)stopFilm();else loop=requestAnimationFrame(frame);
      }
      loop=requestAnimationFrame(frame);
    }
    act('play').onclick=play;
    document.addEventListener('visibilitychange',()=>{if(document.hidden){pause();if(playing)stopFilm();}},opts);
    window.addEventListener('blur',()=>{if(phase==='race')pause();},opts);
    act('again').onclick=()=>{
      cancelAnimationFrame(loop);playing=false;filmClock=0;playback=window.FleetReplay.clock(10);stopExport();run=null;
      $('.ls-status').textContent='';act('export').hidden=false;act('export').disabled=false;
      page('paint');paint();act('launch').focus({preventScroll:true});
    };
    act('export').onclick=()=>{
      if(worker||!run||phase!=='film')return;
      if(playing)stopFilm();
      const attempt=++generation,w=768,h=432,fps=20,count=fps*10,buffer=canvas(w,h);
      const ctx=buffer.getContext('2d',{willReadFrequently:true}),status=$('.ls-status');
      const button=act('export');button.disabled=true;
      status.textContent='Preparing your film…';let n=0;
      function fail(){if(attempt!==generation)return;stopExport();button.disabled=false;status.textContent='The film could not be saved. Try Save film again.';}
      function deadline(){clearTimeout(exportTimer);exportTimer=setTimeout(fail,60000);}
      try{
        worker=new Worker('./fleet-studio-worker.js');worker.onerror=fail;
        worker.onmessage=({data})=>{
          if(generation!==attempt)return;
          deadline();
          try{
            if(data.type==='complete'){
              clearTimeout(exportTimer);worker.terminate();worker=null;
              url=URL.createObjectURL(new Blob([data.bytes],{type:'video/mp4'}));
              const link=$('.ls-download');link.href=url;link.hidden=false;button.hidden=true;
              status.textContent='Your 10-second film is ready.';link.focus({preventScroll:true});return;
            }
            if(data.type!=='ready'){fail();return;}
            if(n===count){worker.postMessage({type:'finish'});return;}
            Film.draw(ctx,w,h,run,n/fps);
            const bytes=ctx.getImageData(0,0,w,h).data.buffer;
            worker.postMessage({type:'frame',bytes},[bytes]);n++;
            if(n%10===0)status.textContent='Making your film · '+Math.round(n/count*100)+'%';
          }catch{fail();}
        };
        deadline();worker.postMessage({type:'start',width:w,height:h,fps});
      }catch{fail();}
    };
    paint();act('launch').disabled=true;
    async function load(){
      try{
        art=await images();if(session.signal.aborted)return;
        act('launch').disabled=false;act('launch').innerHTML='Hoist my sail <span aria-hidden="true">↗</span>';act('launch').onclick=launch;
      }catch{if(session.signal.aborted)return;act('launch').textContent='Retry loading harbor';act('launch').disabled=false;act('launch').onclick=load;}
    }
    await load();
  }
  window.LanternSailGame={open};
})();
