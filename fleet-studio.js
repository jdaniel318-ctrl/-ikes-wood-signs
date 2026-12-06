/* Fleet Studio. All drafts are temporary; the catalog supplies the Admiral session. */
(() => {
  'use strict';
  const projects = {
    ike: {name: 'Ike’s Wood Signs', kind: 'Customer pitch', shots: [
      ["From Ike’s shop", "At Ike’s Wood Signs, you choose the font and placement.", 4, "Hold"],
      ["Your board", "Start with a photo of your board.", 4, "Hold"],
      ["Choose a font", "Choose your font and placement. Try Swash, Block, and Script.", 7, "Hold"],
      ["Choose placement", "Slide the name right where you want it.", 5, "Hold"],
      ["Send to Ike", "Send your design to Ike. He’ll review it and confirm the price.", 5, "Hold"]
    ]},
    voyage: {name: 'VoyageKeeper', kind: 'Walnut pilot', shots: [
      ['The workshop', 'Laurel Run Woodworks · Staunton, Virginia', 5, 'Hold', 'Step inside Laurel Run Woodworks. That’s Mara at the bench in Staunton, Virginia.'],
      ['Walnut grain', 'Solid walnut, shaped by hand', 5, 'Push in', 'Look at the grain where the light catches the edge. Mara rounds that edge by hand.'],
      ['The board', 'Walnut serving board · $68', 5, 'Hold', 'Here’s the finished serving board. In our VoyageKeeper sandbox, one board sells for sixty-eight dollars.'],
      ['The finish', 'An oil finish brings out the grain', 4, 'Track across', 'One last coat of oil, and the walnut darkens. Now let’s follow that sale back to the maker.'],
      ['Maker payout', 'Example payout · Sandbox order', 6, 'Hold', 'After the example fees, Mara’s share is sixty-three dollars and twenty-four cents. That’s the story of one board.']
    ]},
    liberty: {name:'VoyageKeeper', kind:'After Hours · Liberty Buzz', shots:[
      ["Liberty Bell", "The Liberty Buzz", 5, "Hold", "Philadelphia gave America the Liberty Bell. This one’s rechargeable."],
      ["Meet Dot", "Bell Works After Dark", 8, "Hold", "Meet Dot, founder of Bell Works After Dark. She makes the Liberty Buzz, a couples’ vibrator with three settings."],
      ["Three settings", "Life. Liberty. And the pursuit of happiness.", 3, "Hold", "Life. Liberty. And the pursuit of happiness."],
      ["Add to bag", "Add to bag", 3, "Hold", "On the iPad, tap Add to bag."],
      ["The price", "One Liberty Buzz · $69", 6, "Hold", "One Liberty Buzz. Sixty-nine dollars. The pricing committee met for eleven seconds."],
      ["Checkout", "Place the sandbox order", 6, "Hold", "Place the sandbox order. No card needed. No need to explain yourself to the bank."],
      ["Order received", "Follow the order to Dot’s desk", 7, "Hold", "The receipt gives you an order number. Follow it to Dot’s desk. Same order. One Liberty Buzz to pack."],
      ["Dot’s payout", "$69 sale · $64.17 to Dot", 10, "Hold", "Processing takes three dollars and forty-five cents. The marketplace takes one dollar and thirty-eight cents. Dot keeps sixty-four dollars and seventeen cents."],
      ["Pack the box", "Marked as packed", 10, "Hold", "Dot seals a plain brown box and taps Mark as packed. Shipping is discreet. The marching band has been asked to wait outside."],
      ["Maker desk", "Sale and payout, side by side", 4, "Hold", "Back on the maker desk, sale and payout sit side by side."],
      ["The receipt", "Everybody gets a receipt.", 7, "Hold", "The customer gets the pursuit of happiness. Dot gets sixty-four dollars and seventeen cents. Everybody gets a receipt."],
      ["Home run, Jack!", "Home run, Jack!", 6, "Hold", "Home run, Jack! Home run, Jack! Home run, Jack!"]
    ]},
    learn: {name: 'Wonderwake', kind: 'Teaching moment', shots: [
      ['The question','The boat needs three lights. Two are already on.',4,'Hold'],
      ['Count on','One more makes three. Watch the last lantern.',4,'Push in'],
      ['The result','Two and one more make three.',3,'Hold']
    ]},
    race: {name: 'Black Flag Regatta', kind: 'How to play', shots: [
      ['Find the current','Look for the cyan current ahead.',3,'Hold'],
      ['Make the turn','Hold a steering arrow or slide your finger toward the current.',4,'Track across'],
      ['See the result','Cross the glowing chevrons for speed.',3,'Push in']
    ]}
  };
  const moves=['Hold','Push in','Track across'];
  const originalIkeShots=[
      ['Finished sign','Look at the edge. Every board starts with its own shape.',4,'Push in'],
      ['Blank cedar','Start with a photo of your board.',4,'Hold'],
      ['Place the words','See the lettering on your own wood.',4,'Hold'],
      ['Check the curve','Ike can inspect these same letter shapes.',4,'Track across'],
      ['Shop review','Choose your placement. Ike reviews the design and confirms the price.',5,'Hold']
  ];
  const previousIkeShots=[
      ["From Ike’s shop", "What would you put on a sign of your own?", 4, "Hold"],
      ["Your board", "Start with a photo of your blank board.", 4, "Hold"],
      ["Place your words", "Type your words and place them on the wood.", 4, "Hold"],
      ["Choose a font", "Try Swash, Block, and Script on the very same board.", 8, "Hold"],
      ["Send to Ike", "Ike will review your design and confirm the price.", 5, "Hold"]
  ];
  const fresh=(key,version=3)=>{
    const rows=key!=='ike'?projects[key].shots:version===1?originalIkeShots:version===2?previousIkeShots:projects.ike.shots;
    return rows.map(([name,caption,seconds,move,script])=>({name,caption,seconds,move,...(script?{script}:{})}));
  };
  let active=null;
  function open(opener) {
    if(active?.dialog.open)return true;
    const catalog=opener?.closest('#fleetCatalog');
    const session=window.DarkSkyAdmiralSession?.status();
    if(!catalog||catalog.hidden||!session?.reusable)return false;
    const dialog=document.createElement('dialog');dialog.className='fs-room';
    dialog.setAttribute('aria-labelledby','fs-title');
    dialog.innerHTML=`<header class="fs-head"><div><img src="catalog-studio.webp" alt="" width="46" height="46"><h2 id="fs-title">Fleet Studio</h2></div><button data-back>Back to services</button></header>
      <div class="fs-inner"><div class="fs-project-bar"><div><label class="fs-key" for="fs-project">Production</label><select id="fs-project"></select></div><div class="fs-project-actions"><button data-cast>Voice cast</button><button data-load>Open storyboard</button><button data-booth class="fs-primary">Record narration</button></div></div>
      <div class="fs-grid"><section class="fs-player"><div class="fs-art"><canvas width="1280" height="720" aria-label="Storyboard preview"></canvas></div><p class="fs-mobile-caption"></p>
      <div class="fs-transport"><button type="button" data-narrate class="fs-primary" hidden>Play narrated pitch</button><button type="button" data-play>Play storyboard</button><output data-time aria-label="Play time"></output></div>
      <div class="fs-track" role="group" aria-label="Shots"></div><details data-finished><summary>Watch Ike’s narrated film</summary><video controls playsinline preload="none" poster="studio-ike-placement-1.webp" aria-label="Ike’s Wood Signs, narrated and captioned"></video></details></section>
      <section class="fs-edit"><h3>Edit shot</h3><p data-shot></p><label>On-screen caption<textarea maxlength="120" rows="3"></textarea></label>
      <div class="fs-fields"><label>Camera move<select data-move></select></label><label>Duration<select data-seconds></select></label></div>
      <h3>Export</h3><button data-film>Export silent MP4</button><a data-result hidden>Save MP4</a><button data-save>Save storyboard</button><input type="file" accept="application/json,.json" hidden>
      <p class="fs-note">Save the storyboard to keep editing later. Film exports use the captions and timing you choose.</p></section></div>
      <p class="fs-status" role="status" aria-live="polite"></p></div>`;
    const el=s=>dialog.querySelector(s), on=(selector,type,fn)=>el(selector).addEventListener(type,fn);
    const canvas=el('canvas'), ctx=canvas.getContext('2d'), status=el('.fs-status');
    const project=el('#fs-project'), note=msg=>{status.textContent=msg;};
    const opts=(list,items)=>items.forEach(([val,label])=>list.add(new Option(label,val)));
    opts(project,Object.entries(projects).map(([key,p])=>[key,p.name+' · '+p.kind]));
    opts(el('[data-move]'),moves.map(m=>[m,m]));
    opts(el('[data-seconds]'),Array.from({length:10},(_,i)=>[i+1,(i+1)+' s']));
    const drafts=new Map(), cache=new Map(), urls=new Set();
    let imported=null, booth=null, cast=null;
    const finishedFilms={ike:{src:'studio-ike-font-guide.mp4?voice=michael-1',title:'Ike’s narrated film',poster:'studio-ike-placement-1.webp'},
      liberty:{src:'studio-liberty-encore.mp4',title:'Liberty Buzz · Encore',poster:'studio-liberty-1.webp'}};
    const takes=new Map();
    const plannedVoices=new Map();
    function castVoice(){
      const voice=takes.has(key)?takes.get(key).voiceStyle:plannedVoices.get(key);
      return window.FleetCast?.hasPerformer?.(voice)?voice:undefined;
    }
    const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
    let key='ike', shots, selected=0, images=[], generation=0, frame=0, playing=false, time=0, start=0, pending=false;
    let exportJob=null,closed=false,ikeVersion=3;
    const letteringCut=()=>key==='ike'&&ikeVersion>=2;
    const total=()=>shots.reduce((sum,s)=>sum+s.seconds,0);
    const offset=i=>shots.slice(0,i).reduce((sum,s)=>sum+s.seconds,0);
    const fmt=n=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0');
    const current=()=>window.DarkSkyAdmiralSession?.status()?.reusable &&
      window.DarkSkyAdmiralSession.status().startedAt===session.startedAt &&
      !catalog.hidden && !catalog.closest('[aria-hidden="true"],.hidden');
    function photo(src){
      if(cache.has(src))return cache.get(src);
      const p=new Promise((ok,fail)=>{const img=new Image();img.onload=()=>ok(img);img.onerror=()=>{cache.delete(src);fail(Error('art'));};img.src=src;});
      cache.set(src,p);return p;
    }
    function controls(){
      const busy=!!exportJob||pending;
      for(const node of dialog.querySelectorAll('select,textarea,[data-save],[data-load],.fs-track button'))node.disabled=busy;
      el('[data-play]').disabled=busy||!images.length;
      const ike=key==='ike';
      const narration=el('[data-narrate]');
      narration.hidden=!finishedFilms[key];narration.disabled=busy;
      narration.textContent=ike?'Play narrated pitch':'Play Encore film';
      el('[data-cast]').disabled=busy||!images.length||!window.FleetCast?.hasPerformer;
      const narrator=castVoice();
      el('[data-cast]').textContent=narrator?'Voice cast · '+window.FleetCast.credit(narrator):'Voice cast';
      el('[data-play]').classList.toggle('fs-primary',!ike);
      el('[data-play]').textContent=playing?'Pause':ike?'Preview silent storyboard':'Play storyboard';
      el('[data-booth]').disabled=busy||!images.length;
      el('[data-booth]').textContent=takes.has(key)?'Open narration':'Record narration';
      el('[data-film]').disabled=pending||!images.length;
      el('[data-film]').textContent=exportJob?'Cancel export':'Export silent MP4';
    }
    function editor(){
      const s=shots[selected];
      el('[data-shot]').textContent=(selected+1)+' of '+shots.length+' · '+s.name;
      el('textarea').value=s.caption;el('[data-move]').value=s.move;el('[data-seconds]').value=s.seconds;
      [...el('.fs-track').children].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===selected)));
    }
    function caption(ctx,text,lettered,topEdge=554){
      ctx.fillStyle=lettered?'#173552':'#152e31';ctx.fillRect(0,topEdge,1280,720-topEdge);
      if(lettered){ctx.fillStyle='#ffda42';ctx.fillRect(0,554,1280,6);}
      ctx.font='32px system-ui,sans-serif';ctx.fillStyle='#fff6e7';
      // Wrap long words as well as ordinary sentences before drawing.
      let line='';const lines=[];
      for(const word of text.trim().split(/\s+/)){
        const candidate=line?line+' '+word:word;
        if(line&&ctx.measureText(candidate).width>1154){lines.push(line);line='';}
        for(const letter of word){
          if(ctx.measureText(line+letter).width>1154){lines.push(line);line='';}
          line+=letter;
        }
        line+=' ';
      }
      if(line.trim())lines.push(line.trim());
      const top=topEdge+(720-topEdge-(lines.length-1)*39)/2+10;
      lines.forEach((l,i)=>ctx.fillText(l.trim(),62,top+39*i));
    }
    function paintPilot(ctx, shot, art, progress) {
      const width = 1280, height = 720;
      const photo = art.base;
      const ledger = art.kind === 'payout';
      const pane = ledger ? 552 : width;
      const ease = progress * progress * (3 - 2 * progress);
      const zoom = motion.matches || shot.move === 'Hold' ? 1 : shot.move === 'Push in' ? 1 + .13 * ease : 1.15;
      const fit = Math.max(pane / photo.width, height / photo.height) * zoom;
      const sx = pane / fit, sy = height / fit;
      const pan = !motion.matches && shot.move === 'Track across' ? .18 + .64 * ease : .5;
      ctx.drawImage(photo, (photo.width - sx) * pan, (photo.height - sy) * .48, sx, sy, 0, 0, pane, height);
      if (ledger) {
        ctx.fillStyle = '#123634'; ctx.fillRect(pane, 0, width - pane, height);
        ctx.fillStyle = '#ead8ae'; ctx.font = 'bold 23px system-ui'; ctx.fillText('MAKER DESK  /  SANDBOX', 600, 98);
        ctx.fillStyle = '#fbefd5'; ctx.font = '76px Georgia'; ctx.fillText('$63.24', 596, 216);
        ctx.font = '29px system-ui'; ctx.fillText('Example maker payout', 600, 267);
        const fees = [['Board sale', '$68.00'], ['Processing · 5%', '−$3.40'], ['Marketplace · 2%', '−$1.36']];
        fees.forEach(([label, value], i) => {
          const y = 360 + i * 68;
          ctx.fillStyle = '#40615c'; ctx.fillRect(600, y - 41, 620, 1);
          ctx.fillStyle = '#fbefd5'; ctx.font = '27px system-ui'; ctx.fillText(label, 600, y);
          ctx.textAlign = 'right'; ctx.fillText(value, 1218, y); ctx.textAlign = 'left';
        });
      }
      const shade = ctx.createLinearGradient(0, ledger ? 510 : 325, 0, 720);
      shade.addColorStop(0, 'rgba(6,19,21,0)'); shade.addColorStop(1, 'rgba(6,19,21,.94)');
      ctx.fillStyle = shade; ctx.fillRect(0, ledger ? 510 : 325, width, ledger ? 210 : 395);
      ctx.font = '46px Georgia';
      const lines = [''];
      for (const ch of shot.caption.trim()) {
        const i = lines.length - 1;
        if (ctx.measureText(lines[i] + ch).width > 1150) {
          const space = lines[i].lastIndexOf(' ');
          if (space >= 0) {
            const word = lines[i].slice(space + 1); lines[i] = lines[i].slice(0, space); lines.push(word + ch);
          } else lines.push(ch);
        } else lines[i] += ch;
      }
      const first = 659 - (lines.length - 1) * 52;
      ctx.fillStyle = '#f3d294'; ctx.font = 'bold 19px system-ui'; ctx.fillText('VOYAGEKEEPER', 60, first - 59);
      ctx.fillStyle = '#fff5df'; ctx.font = '46px Georgia';
      lines.forEach((line, i) => ctx.fillText(line, 58, first + i * 52));
    }
    function paint(ctx,s,art,progress,lettered){
      if(art.voyage){paintPilot(ctx,s,art,progress);return;}
      const e=progress*progress*(3-2*progress);
      const scale=motion.matches||s.move==='Hold'?1:s.move==='Push in'?1+.052*e:1.056;
      const w=1280/scale,h=720/scale,x=(1280-w)*(s.move==='Track across'?e:.5);
      const drawingHeight=(720-h)*.42;
      const picture=Array.isArray(art)?art[Math.min(art.length-1,Math.floor(progress*art.length))]:art.base||art;
      ctx.drawImage(picture,x,drawingHeight,w,h,0,0,1280,720);
      if(art.ink){
        const ease=n=>{const t=Math.max(0,Math.min(1,n));return t*t*(3-2*t);};
        const distance=ease((progress-.06)/.26)-ease((progress-.45)/.35);
        const settled=1-(motion.matches?Number(distance>.5):distance);
        ctx.save();ctx.scale(1280/w,720/h);ctx.translate(-x,-drawingHeight);
        ctx.drawImage(art.ink,416+Math.round(-26*(1-settled)),288+Math.round(20*(1-settled)));
        ctx.restore();
      }
      caption(ctx,s.caption,lettered,art.card?614:554);
    }
    function draw(){
      if(!images.length)return;
      let i=0,at=time;
      while(i<shots.length-1&&at>=shots[i].seconds){at-=shots[i].seconds;i++;}
      if(i!==selected){selected=i;editor();}
      paint(ctx,shots[i],images[i],Math.min(1,at/shots[i].seconds),letteringCut());
      el('[data-time]').value=fmt(time)+' / '+fmt(total());
      const s=shots[i];
      canvas.setAttribute('aria-label',s.name+'. '+s.caption);
      el('.fs-mobile-caption').textContent=s.caption;
    }
    function stop(){playing=false;cancelAnimationFrame(frame);controls();}
    function tick(now){
      if(closed)return;
      if(!current()){dialog.close();return;}
      time=Math.min((now-start)/1000,total());draw();
      if(time>=total()){stop();return;}
      frame=requestAnimationFrame(tick);
    }
    function play(){
      if(!images.length||pending)return;
      el('video').pause();if(time>=total())time=0;
      playing=true;start=performance.now()-time*1000;draw();controls();frame=requestAnimationFrame(tick);
    }
    function clearFilm(){
      const link=el('[data-result]');
      if(link.hasAttribute('href')){URL.revokeObjectURL(link.href);urls.delete(link.href);}
      link.removeAttribute('href');link.hidden=true;
    }
    async function selectProject(next){
      clearFilm();
      stop();const token=++generation;pending=true;key=next;project.value=key;
      if(!drafts.has(key))drafts.set(key,fresh(key));
      shots=drafts.get(key);images=[];selected=0;time=0;ctx.clearRect(0,0,1280,720);
      el('.fs-art').classList.toggle('fs-card-art',key==='cards');
      const video=el('video');video.pause();
      video.removeAttribute('src');video.load();
      const film=finishedFilms[next], details=el('[data-finished]');
      details.open=false;details.hidden=!film;
      if(film){
        video.poster=film.poster;
        video.setAttribute('aria-label',film.title);
        details.querySelector('summary').textContent='Watch '+film.title;
      }
      const track=el('.fs-track');track.replaceChildren();
      shots.forEach((s,i)=>{const b=document.createElement('button');b.type='button';b.textContent=s.name;
        b.onclick=()=>{stop();time=offset(i);draw();};track.append(b);});
      editor();controls();note('Loading artwork…');
      try{
        const pics=await Promise.all(shots.map((_,i)=>{
          if(next==='liberty')return photo('studio-liberty-'+(i+1)+'.webp').then(base=>({base,card:true}));
          if(next==='voyage'){
            const kind=['maker','grain','board','finish','payout'][i];
            return photo('vk-walnut-'+(kind==='payout'?'maker':kind)+'.webp').then(base=>({base,kind,voyage:true}));
          }
          if(next==='cards')return {base:imported.images[i],card:true};
          if(!letteringCut())return photo('studio-'+next+'-'+(i+1)+'.webp');
          if(ikeVersion===2){
            const file='studio-ike-fonts-'+(i+1);
            if(i===3)return Promise.all(['swash','block','script'].map(face=>photo(file+'-'+face+'.webp?rev=centered-audio')));
            return photo(file+'.webp?rev=centered-audio');
          }
          const file='studio-ike-placement-'+(i+1);
          if(i===2)return Promise.all(['swash','block','script'].map(face=>photo(file+'-'+face+'.webp')));
          if(i===3)return Promise.all([photo(file+'.webp'),photo('studio-ike-placement-ink.webp')]).then(([base,ink])=>({base,ink}));
          return photo(file+'.webp');

        }));
        if(closed||token!==generation)return;
        images=pics;draw();note('');
      }catch{if(!closed&&token===generation)note('Artwork could not load. Reopen this production to retry.');}
      finally{if(!closed&&token===generation){pending=false;controls();}}
    }
    function download(blob,file){
      const url=URL.createObjectURL(blob);urls.add(url);const a=document.createElement('a');a.href=url;a.download=file;
      dialog.append(a);a.click();a.remove();setTimeout(()=>{URL.revokeObjectURL(url);urls.delete(url);},60000);
    }
    function cancelExport(){
      if(!exportJob)return;
      exportJob.cancelled=true;exportJob.worker?.terminate();exportJob.reject?.(Error('Stopped'));
    }
    async function record(){
      if(exportJob){cancelExport();return;}
      if(!images.length||pending||closed)return;
      stop();clearFilm();el('video').pause();
      const job={cancelled:false}, restore=time, fps=15, count=total()*fps;
      exportJob=job;controls();note('Preparing the MP4 encoder…');
      const work=document.createElement('canvas');work.width=960;work.height=540;
      const pixels=work.getContext('2d',{willReadFrequently:true});
      const interrupted=()=>closed||job.cancelled||!current();
      try{
        const worker=new Worker('fleet-studio-worker.js');
        job.worker=worker;
        const send=(message,transfer=[])=>new Promise((resolve,reject)=>{
          job.reject=reject;
          worker.onerror=()=>reject(Error('Encoder unavailable'));
          worker.onmessage=event=>event.data.type==='error'?reject(Error('Encoding failed')):resolve(event.data);
          worker.postMessage(message,transfer);
        });
        await send({type:'start',width:work.width,height:work.height,fps});
        for(let index=0;index<count;index++){
          if(interrupted())return;
          time=index/fps;draw();pixels.drawImage(canvas,0,0,work.width,work.height);
          const bytes=pixels.getImageData(0,0,work.width,work.height).data.buffer;
          await send({type:'frame',bytes},[bytes]);
          if(index%4===0)note('Exporting MP4 · '+Math.floor(index/count*100)+'%');
        }
        if(interrupted())return;
        const result=await send({type:'finish'});
        if(interrupted())return;
        const blob=new Blob([result.bytes],{type:'video/mp4'});
        const link=el('[data-result]'),url=URL.createObjectURL(blob);urls.add(url);
        link.href=url;link.download='Fleet-Studio-'+key+'.mp4';link.hidden=false;
        note('Your captioned film is ready. Choose Save MP4 to download it.');
      }catch{if(!closed)note('The MP4 could not be created. Try again or save your storyboard.');}
      finally{
        job.worker?.terminate();job.reject=null;
        work.width=work.height=1;
        exportJob=null;
        if(!closed){time=restore;draw();controls();if(job.cancelled)note('Export canceled. Your storyboard is still here.');}
      }
    }
    function openBooth(requestedVoice){
      if(!current()||closed||pending||exportJob||!images.length)return;
      stop();el('video').pause();
      const productionName=key==='cards'?imported.title:projects[key].name;
      booth=window.FleetVoice.open({title:productionName,shots,images,lettered:letteringCut(),paint,current,
        take:takes.get(key), requestedVoice:requestedVoice||(!takes.has(key)?castVoice():undefined),
        shotEditor:['voyage','cards','liberty'].includes(key), projectData, download,
        onTake:take=>{takes.set(key,take);controls();},
        onClose:()=>{booth=null;if(!closed)el('[data-booth]').focus({preventScroll:true});}
      });
    }
    on('[data-booth]','click',()=>openBooth());
    on('[data-cast]','click',()=>{
      if(cast||!current()||pending||exportJob||!images.length)return;
      stop();el('video').pause();
      cast=window.FleetCast.open({
        initial:castVoice(), current,
        use:id=>{
          if(!takes.has(key))plannedVoices.set(key,id);
          controls();openBooth(id);
        },
        clear:!takes.has(key)&&castVoice()?()=>{
          plannedVoices.delete(key);controls();note('Narrator choice cleared for this production.');
        }:undefined,
        closed:()=>{cast=null;if(!closed)el('[data-cast]').focus({preventScroll:true});}
      });
    });
    project.onchange=()=>selectProject(project.value);
    on('[data-play]','click',()=>playing?stop():play());on('[data-film]','click',record);
    on('textarea','input',e=>{stop();clearFilm();shots[selected].caption=e.target.value;time=offset(selected);draw();});
    on('[data-move]','change',e=>{stop();clearFilm();shots[selected].move=e.target.value;time=offset(selected);draw();});
    on('[data-seconds]','change',e=>{stop();clearFilm();shots[selected].seconds=Number(e.target.value);time=offset(selected);draw();});
    function projectData(){
      const data=key==='cards'?{schema:'fleet-studio/cards-1',title:imported.title,shots:shots.map((s,i)=>({...s,image:imported.sources[i]}))}:
        {schema:'fleet-studio/'+(key==='ike'?ikeVersion:1),production:key,shots};
      const narrator=castVoice();
      if(narrator)data.castVoice=narrator;
      return data;
    }
    on('[data-save]','click',()=>{
      download(new Blob([JSON.stringify(projectData())],{type:'application/json'}),'Fleet-Studio-'+key+'.json');
      note('Your storyboard is ready to save.');
    });
    on('[data-load]','click',()=>el('[type=file]').click());
    on('[type=file]','change',async e=>{
      const input=e.target,f=input.files[0];input.value='';if(!f||pending)return;
      const available=()=>!closed&&current()&&!exportJob;
      pending=true;controls();
      try{
        if(f.size>96000000)throw Error();
        const fileData=JSON.parse(await f.text());
        const hasVoice=fileData.schema===window.FleetShotCut?.schema && !!window.FleetShotCut;
        if(!hasVoice&&f.size>8000000)throw Error();
        const restored=hasVoice?window.FleetShotCut.decode(fileData):null;
        const d=hasVoice?fileData.project:fileData;
        if(!available())return;
        const custom=d.schema==='fleet-studio/cards-1';
        const version=['fleet-studio/1','fleet-studio/2','fleet-studio/3'].indexOf(d.schema)+1;
        if(!Array.isArray(d.shots))throw Error();
        const production=custom?'cards':d.production;
        if(restored&&!['voyage','liberty'].includes(production)&&!custom)throw Error();
        if(custom){
          if(typeof d.title!=='string'||!d.title.trim()||d.title.length>80||d.shots.length<1||d.shots.length>30)throw Error();
        }else if(!Object.hasOwn(projects,production)||!(version===1||(version>=2&&production==='ike')))throw Error();
        const defaults=custom?null:fresh(production,version);
        if(defaults&&d.shots.length!==defaults.length)throw Error();
        const rows=d.shots.map((s,i)=>{
          if(!s||typeof s.caption!=='string'||s.caption.length>120||!moves.includes(s.move)||!Number.isInteger(s.seconds)||s.seconds<1||s.seconds>10)throw Error();
          if(s.script!==undefined&&(typeof s.script!=='string'||s.script.length>1500))throw Error();
          if(custom&&(typeof s.name!=='string'||!s.name.trim()||s.name.length>80||typeof s.image!=='string'||!/^data:image\/webp;base64,[A-Za-z0-9+/]+=*$/.test(s.image)))throw Error();
          return {name:custom?s.name:defaults[i].name,caption:s.caption,move:s.move,seconds:s.seconds,...(s.script===undefined?{}:{script:s.script})};
        });
        if(custom){
          const sources=d.shots.map(s=>s.image);
          const pics=await Promise.all(sources.map(src=>new Promise((resolve,reject)=>{
            const img=new Image();img.onload=()=>img.width===1280&&img.height===720?resolve(img):reject(Error());img.onerror=reject;img.src=src;
          })));
          if(!available())return;
          imported={title:d.title,images:pics,sources};
          let opt=[...project.options].find(o=>o.value==='cards');
          if(!opt){opt=new Option('','cards');project.add(opt);}opt.text=d.title;
        }
        if(production==='ike')ikeVersion=version;
        if(window.FleetCast?.hasPerformer?.(d.castVoice))plannedVoices.set(production,d.castVoice);
        else plannedVoices.delete(production);
        drafts.set(production,rows);takes.delete(production);await selectProject(production);
        if(restored&&available()&&images.length){
          takes.set(key,{...restored,shots:rows.map(s=>({...s})),images:images.slice(),lettered:letteringCut()});
          controls();openBooth();
        }
      }catch{if(!closed)note('Choose a saved Fleet Studio storyboard. Your current production is still open.');}
      finally{pending=false;if(!closed)controls();}
    });
    on('[data-narrate]','click',()=>{
      if(!finishedFilms[key]||exportJob||!current())return;
      stop();
      const details=el('[data-finished]'),v=el('video');
      details.open=true;
      if(!v.getAttribute('src'))v.src=finishedFilms[key].src;
      if(v.ended)v.currentTime=0;
      v.play().catch(()=>{if(details.open&&!closed)note('Tap Play on the film to hear the narration.');});
      v.scrollIntoView({block:'nearest'});
    });
    on('[data-finished]','toggle',()=>{const v=el('video');if(finishedFilms[key]&&el('[data-finished]').open&&!v.getAttribute('src'))v.src=finishedFilms[key].src;
      if(!el('[data-finished]').open)v.pause();});
    on('video','play',()=>{if(exportJob)el('video').pause();else stop();});
    const end=()=>{if(dialog.open)dialog.close();};
    const background=()=>{if(document.hidden){if(exportJob)cancelExport();stop();el('video').pause();}};
    const events=['darksky:admiral-session-ended','darksky:admiral-session-unavailable','pagehide'];
    const observer=new MutationObserver(()=>{if(!current())end();});
    const unmount=()=>{
      closed=true;cast?.dispose();booth?.dispose();takes.clear();plannedVoices.clear();generation++;cancelExport();stop();el('video').pause();el('video').removeAttribute('src');el('video').load();
      events.forEach(e=>window.removeEventListener(e,end));document.removeEventListener('visibilitychange',background);
      observer.disconnect();urls.forEach(u=>URL.revokeObjectURL(u));dialog.remove();active=null;
      if(current()&&opener.isConnected)opener.focus({preventScroll:true});
    };
    document.body.append(dialog);active={dialog};on('[data-back]','click',end);dialog.addEventListener('close',unmount,{once:true});
    events.forEach(e=>window.addEventListener(e,end));document.addEventListener('visibilitychange',background);
    observer.observe(catalog,{attributes:true,attributeFilter:['hidden']});
    if(catalog.parentElement)observer.observe(catalog.parentElement,{attributes:true,attributeFilter:['aria-hidden','class']});
    dialog.showModal();selectProject('ike');return true;
  }
  window.BlackFlagFleetStudio=Object.freeze({open});
})();
