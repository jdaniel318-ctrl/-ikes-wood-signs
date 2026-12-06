/* The active Studio session owns all takes. Microphone access begins on Record. */
(() => {
  'use strict';
  const audioFormats = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];
  const videoFormats = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm'];
  const AudioEngine = window.AudioContext || window.webkitAudioContext;
  const clock = seconds => Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
  const chooseFormat = list => list.find(type => window.MediaRecorder?.isTypeSupported(type));
  function recorderFor(stream, formats, rates) {
    for (const type of formats) {
      if (!window.MediaRecorder?.isTypeSupported(type)) continue;
      try { return new MediaRecorder(stream, {...rates, mimeType:type}); } catch {}
    }
    return new MediaRecorder(stream);
  }
  const stopTracks = stream => stream?.getTracks().forEach(track => track.stop());
  const closeAudio = context => { if (context && context.state !== 'closed') context.close().catch(()=>{}); };
  const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));

  function open(studio) {
    const dialog = document.createElement('dialog');
    dialog.className = 'fs-room fs-booth';
    dialog.setAttribute('aria-labelledby','fs-booth-title');
    dialog.innerHTML = `
      <header class="fs-head"><div><div><p class="fs-project-name"></p><h2 id="fs-booth-title">Record narration</h2></div></div><button data-back>Back to Studio</button></header>
      <section class="fs-booth-read">
        <div class="fs-booth-meta"><span data-count></span><span class="fs-booth-state"><i aria-hidden="true"></i><span data-state></span><span data-meter hidden role="img" aria-label="Microphone level"><b></b></span> <time>0:00</time></span></div>
        <div class="fs-cue-window" tabindex="0" aria-label="Teleprompter cue"><p data-words></p></div>
        <p class="fs-up-next"></p>
        <div class="fs-booth-tools">
          <label>Cue advance <select data-speed><option value="0">Tap each cue</option><option value="105">Auto · 105 words/min</option><option value="135">Auto · 135 words/min</option><option value="165">Auto · 165 words/min</option></select></label>
          <label>Text size <select data-size><option value="standard">Standard</option><option value="large" selected>Large</option><option value="xl">Extra large</option></select></label>
          <details data-edit><summary>Edit cue</summary><label>Words to read<textarea rows="3" maxlength="1500"></textarea></label></details>
        </div>
        <div class="fs-booth-foot">
          <div class="fs-booth-nav"><button data-prev>Previous cue</button><button data-next>Next cue →</button></div>
          <button class="fs-primary" data-record>Record take</button><button class="fs-primary" data-stop hidden>Finish take</button>
        </div>
      </section>
      <section class="fs-booth-review" hidden><h3>Your take</h3><p data-take-info></p>
        <audio controls preload="metadata" aria-label="Listen to your narration"></audio>
        <div class="fs-review-actions"><button data-arrange hidden class="fs-primary">Arrange shots</button><button data-export class="fs-primary">Make narrated video</button><a data-audio-save>Save voice</a><button data-project-save hidden>Save editable project</button><button data-retake>Record another take</button></div>
        <div data-film-wrap hidden><video playsinline controls preload="metadata" aria-label="Review your narrated video"></video>
        <div class="fs-review-actions"><a data-video-save class="fs-primary">Save video</a><button data-share hidden>Share video</button></div></div>
      </section>
      <p class="fs-booth-note" role="status" aria-live="polite"></p>`;
    document.body.append(dialog);
    const el = selector => dialog.querySelector(selector);
    el('.fs-project-name').textContent = studio.title;
    let state = 'ready', cue = 0, take = studio.take, capture = null, exporting = null, disposed = false;
    let pendingMeter=null, cutEditor=null;
    const shotEditor=!!(studio.shotEditor && window.FleetShotCut);
    let animation = 0, token = 0, audioURL = '', filmURL = '', wakeLock = null;
    const note = message => { const out=el('.fs-booth-note'); if(out.textContent!==message)out.textContent=message; };
    const permitted = () => !disposed && studio.current();
    const valid = id => permitted() && token === id;
    const words = i => studio.shots[i].script ?? studio.shots[i].caption;
    const slug = studio.title.normalize('NFKD').replace(/[^a-z0-9]+/gi,'-').replace(/^-|-$/g,'') || 'Fleet-Studio';
    const stopClock = () => cancelAnimationFrame(animation);
    function freeWake() {
      const lock = wakeLock;
      wakeLock = null;
      lock?.release().catch(()=>{});
    }
    function keepAwake(id) {
      navigator.wakeLock?.request('screen').then(lock => {
        if (valid(id) && ['countdown','recording','exporting'].includes(state)) wakeLock=lock;
        else lock.release().catch(()=>{});
      }).catch(()=>{});
    }
    function showCue() {
      const shot=studio.shots[cue];
      el('[data-count]').textContent = 'Cue ' + (cue+1) + ' of ' + studio.shots.length + ' · ' + shot.name;
      el('[data-words]').textContent = words(cue) || '…';
      el('.fs-cue-window').scrollTop=0;
      el('textarea').value=words(cue);
      el('.fs-up-next').textContent=cue+1<studio.shots.length?'Next · '+studio.shots[cue+1].name:'Final cue';
      el('[data-prev]').disabled=cue===0 || state!=='ready';
      dialog.classList.toggle('fs-final-cue',cue===studio.shots.length-1);
      el('[data-next]').disabled=cue===studio.shots.length-1 || !['ready','recording'].includes(state);
    }
    function setState(next) {
      state=next;
      const review=next==='review'||next==='exporting';
      dialog.dataset.phase=next;
      el('.fs-booth-read').hidden=review;
      el('.fs-booth-review').hidden=!review;
      el('[data-meter]').hidden=next!=='recording'||!capture?.analyser;
      el('[data-state]').textContent=({ready:'Ready',request:'Microphone',countdown:'Get ready',recording:'Recording',stopping:'Saving'})[next]||'';
      el('[data-back]').disabled=['recording','stopping','exporting'].includes(next);
      el('[data-record]').hidden=next!=='ready';
      el('[data-stop]').hidden=!['countdown','recording','stopping','request'].includes(next);
      el('[data-stop]').textContent=['request','countdown'].includes(next)?'Cancel':'Finish take';
      el('[data-stop]').disabled=next==='stopping';
      el('[data-speed]').disabled=next!=='ready';
      el('[data-edit]').hidden=next!=='ready';
      if(next!=='ready')el('[data-edit]').open=false;
      el('[data-arrange]').disabled=next==='exporting';
      el('[data-project-save]').disabled=next==='exporting';
      el('[data-retake]').disabled=next==='exporting';
      el('[data-export]').textContent=next==='exporting'?'Cancel video export':'Make narrated video';
      showCue();
    }
    function setCue(i) {
      if(i<0||i>=studio.shots.length||cue===i)return;
      cue=i;
      if(state==='recording')capture.marks.push({at:(performance.now()-capture.start)/1000,cue});
      showCue();
    }
    el('[data-prev]').onclick=()=>setCue(cue-1);
    el('[data-next]').onclick=()=>setCue(cue+1);
    el('[data-size]').onchange=e=>dialog.dataset.size=e.target.value;
    dialog.dataset.size='large';
    el('textarea').oninput=e=>{
      studio.shots[cue].script=e.target.value;
      el('[data-words]').textContent=e.target.value||'…';
    };
    function bindFile(a, blob, url, kind) {
      const ext=blob.type.includes('mp4')?(kind==='voice'?'m4a':'mp4'):'webm';
      a.href=url;
      a.download=slug+'-'+kind+'.'+ext;
    }
    function showTake(message) {
      if(!take)return;
      setState('review');
      el('audio').pause();el('video').pause();
      if(audioURL)URL.revokeObjectURL(audioURL);
      if(filmURL)URL.revokeObjectURL(filmURL);
      audioURL=URL.createObjectURL(take.blob);filmURL='';
      el('audio').src=audioURL;
      bindFile(el('[data-audio-save]'),take.blob,audioURL,'voice');
      el('[data-take-info]').textContent=clock(take.duration)+' · '+take.marks.length+' of '+take.shots.length+' cues recorded';
      el('[data-film-wrap]').hidden=!take.film;
      el('video').removeAttribute('src');el('video').load();
      if(take.film) {
        filmURL=URL.createObjectURL(take.film);
        el('video').src=filmURL;
        bindFile(el('[data-video-save]'),take.film,filmURL,'narrated');
        const file=new File([take.film],el('[data-video-save]').download,{type:take.film.type.split(';')[0]});
        el('[data-share]').hidden=!navigator.canShare?.({files:[file]});
        el('[data-share]').onclick=async()=>{
          try {await navigator.share({files:[file]});}
          catch(e){if(e.name!=='AbortError')note('Use Save video to keep a copy.');}
        };
      }
      const videoOK=!!AudioEngine && typeof HTMLCanvasElement.prototype.captureStream==='function' && !!chooseFormat(videoFormats);
      el('[data-arrange]').hidden=!shotEditor;
      el('[data-project-save]').hidden=!shotEditor;
      el('[data-export]').classList.toggle('fs-primary', !shotEditor);
      el('[data-export]').disabled=!videoOK;
      note(videoOK?message:'Voice is ready to save. Video export needs a browser with canvas and video recording support.');
    }
    el('[data-arrange]').onclick=()=>{
      if(!shotEditor||!take||!permitted()||state!=='review'||cutEditor)return;
      el('video').pause();
      cutEditor=window.FleetShotCut.edit(take,studio,el('audio'),boards=>{
        cutEditor=null;
        if(!permitted())return;
        if(boards){
          take.boards=boards;delete take.film;studio.onTake(take);
          showTake('Shot edits applied. Make the narrated video to review your cut.');
        }
        el('[data-arrange]').focus({preventScroll:true});
      });
    };
    el('[data-project-save]').onclick=async()=>{
      if(!take||!permitted()||state!=='review')return;
      const takeToSave=take;
      const button=el('[data-project-save]');button.disabled=true;
      try{
        const file=await window.FleetShotCut.encode(takeToSave,studio.projectData());
        const blob=new Blob([JSON.stringify(file)],{type:'application/json'});
        if(blob.size>96000000)throw Error('size');
        if(!permitted()||take!==takeToSave)return;
        studio.download(blob,slug+'-cut.json');
        note('Saved project prepared. Use Open storyboard in Fleet Studio to reopen the voice and shots together.');
      }catch{if(permitted())note('The editable file could not be prepared. Use Save voice to keep this take.');}
      finally{if(permitted())button.disabled=state==='exporting';}
    };
    el('audio').onplay=()=>el('video').pause();
    el('video').onplay=()=>el('audio').pause();
    el('[data-retake]').onclick=()=>{
      el('audio').pause();el('video').pause();cue=0;el('time').textContent='0:00';
      setState('ready');note('Your previous take stays available until you finish a new one.');
    };

    function stopCapture(message='') {
      ++token;stopClock();freeWake();closeAudio(pendingMeter);pendingMeter=null;
      if(state==='recording' && capture?.recorder.state!=='inactive') {
        capture.message=message;
        capture.duration=(performance.now()-capture.start)/1000;
        setState('stopping');capture.recorder.stop();return;
      }
      stopTracks(capture?.stream);closeAudio(capture?.meterContext);capture=null;
      if(!disposed){setState('ready');note(message||'Recording canceled.');}
    }
    el('[data-stop]').onclick=()=>stopCapture();
    function tickRecording() {
      if(!permitted()) {dispose();return;}
      if(state!=='recording')return;
      const elapsed=(performance.now()-capture.start)/1000;
      el('time').textContent=clock(elapsed);
      if(capture.analyser) {
        capture.analyser.getByteTimeDomainData(capture.samples);
        let peak=0;
        for(const sample of capture.samples)peak=Math.max(peak,Math.abs(sample-128)/128);
        capture.peak=Math.max(capture.peak,peak);
        el('[data-meter] b').style.transform='scaleX('+Math.min(1,peak*4)+')';
      }
      const last=capture.marks[capture.marks.length-1];
      const speed=Number(el('[data-speed]').value);
      if(speed){
        const span=Math.max(2.2,words(cue).trim().split(/\s+/).length*60/speed+0.65);
        const age=elapsed-last.at,view=el('.fs-cue-window');
        const progress=Math.min(1,Math.max(0,(age-.5)/Math.max(1,span-1.4)));
        if(view.scrollHeight>view.clientHeight)view.scrollTop=progress*(view.scrollHeight-view.clientHeight);
        if(age>=span)setCue(cue+1);
      }
      animation=requestAnimationFrame(tickRecording);
    }
    function releaseCapture(job) {
      stopTracks(job.stream);closeAudio(job.meterContext);
      if(capture===job)capture=null;
      stopClock();freeWake();
    }
    async function start() {
      if(!permitted()||state!=='ready')return;
      if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder) {
        note('Microphone recording needs Fleet Studio open in Safari over HTTPS.');return;
      }
      el('audio').pause();el('video').pause();
      const id=++token;
      cue=0;el('time').textContent='0:00';setState('request');note('Allow microphone access to start your take.');
      let stream, meterContext;
      try {
        // A level meter uses the input without routing it to the speakers.
        try {if(AudioEngine){meterContext=new AudioEngine();pendingMeter=meterContext;meterContext.resume().catch(()=>{});}}catch{}
        stream=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
        if(!valid(id)){stopTracks(stream);closeAudio(meterContext);return;}
        const recorder=recorderFor(stream,audioFormats,{audioBitsPerSecond:128000});
        const job={recorder,stream,parts:[],marks:[{at:0,cue:0}],message:'',failed:false};
        pendingMeter=null;capture=job;job.meterContext=meterContext;
        if(meterContext){
          try{
            job.analyser=meterContext.createAnalyser();job.analyser.fftSize=256;
            job.input=meterContext.createMediaStreamSource(stream);job.input.connect(job.analyser);
            job.samples=new Uint8Array(job.analyser.fftSize);job.peak=0;
          }catch{job.analyser=null;}
        }
        recorder.ondataavailable=e=>{if(e.data.size)job.parts.push(e.data);};
        recorder.onerror=()=>{job.failed=true;job.message='Recording was interrupted. Try another take.';};
        recorder.onstop=()=>{
          if(capture!==job){stopTracks(stream);return;}
          const duration=job.duration??(performance.now()-job.start)/1000;
          releaseCapture(job);
          if(!permitted())return;
          const blob=new Blob(job.parts,{type:recorder.mimeType||job.parts[0]?.type||'audio/mp4'});
          if(!blob.size||job.failed||duration<0.2){
            if(take)showTake('That take could not be saved. Your previous take is available.');
            else {setState('ready');note(job.message||'That take was too short. Tap Record take to try again.');}
            return;
          }
          take={blob,duration,marks:job.marks,images:studio.images.slice(),shots:studio.shots.map(s=>({...s})),lettered:studio.lettered};
          studio.onTake(take);
          if(job.analyser&&job.meterContext.state!=='suspended'&&job.peak<.012&&!job.message)job.message='The microphone level was very low. Listen before making the video.';
          showTake(job.message||'Listen to your take, then make the video. Save a copy before leaving Studio.');
        };
        stream.getAudioTracks()[0].addEventListener('ended',()=>{
          if(capture===job&&['countdown','recording'].includes(state))stopCapture('Microphone disconnected. Review the audio captured.');
        });
        setState('countdown');keepAwake(id);
        const deadline=performance.now()+3000;
        while(valid(id) && performance.now()<deadline){
          note('Starting in '+Math.ceil((deadline-performance.now())/1000)+'…');
          await new Promise(resolve=>setTimeout(resolve,100));
        }
        if(!valid(id)){stopTracks(stream);closeAudio(meterContext);return;}
        recorder.start(1000);job.start=performance.now();
        setState('recording');note(el('[data-speed]').value==='0'?'Read the cue, then tap Next cue.':'Cues advance automatically. Finish after your last line.');
        tickRecording();
      }catch(e){
        stopTracks(stream);closeAudio(meterContext);
        if(valid(id)){
          pendingMeter=null;capture=null;freeWake();setState('ready');
          note(e.name==='NotAllowedError'?'Microphone access was declined. Allow it in Safari’s website settings, then tap Record take.':'The microphone could not start. Check the input and tap Record take again.');
        }
      }
    }
    el('[data-record]').onclick=start;

    async function exportFilm() {
      if(state==='exporting'){exporting?.cancel();return;}
      if(!take||state!=='review'||!permitted())return;
      el('audio').pause();el('video').pause();
      const id=++token;
      let context,canvasStream,dest,source,recorder,aborted=false,raf=0,watchdog;
      let notifyCancel;
      const canceled=new Promise(resolve=>{notifyCancel=()=>resolve('canceled');});
      const job={cancel(){aborted=true;notifyCancel();}};
      exporting=job;setState('exporting');keepAwake(id);
      const live=()=>!aborted&&valid(id);
      try{
        context=new AudioEngine();
        await Promise.race([context.resume(),canceled]);if(!live())return;
        const buffer=await Promise.race([take.blob.arrayBuffer().then(bytes=>context.decodeAudioData(bytes)),canceled]);if(!live())return;
        const canvas=document.createElement('canvas');canvas.width=1280;canvas.height=720;
        const ctx=canvas.getContext('2d');
        const last=take.marks.length-1;
        // Fit tap timestamps to the actual decoded recording, including encoder padding.
        const marks=take.marks.map(m=>({cue:m.cue,at:Math.min(buffer.duration,m.at*buffer.duration/take.duration)}));
        const timings=take.boards ? window.FleetShotCut.buildBoardTimings(take.boards) : null;
        let mark=0;
        function draw(t) {
          if(timings){
            window.FleetShotCut.drawCut(ctx,take,timings,t*take.duration/buffer.duration,studio.paint);
            return;
          }
          while(mark<last&&marks[mark+1].at<=t)mark++;
          const m=marks[mark],end=marks[mark+1]?.at??buffer.duration;
          studio.paint(ctx,take.shots[m.cue],take.images[m.cue],Math.min(1,Math.max(0,(t-m.at)/Math.max(.001,end-m.at))),take.lettered);
        }
        draw(0);
        canvasStream=canvas.captureStream(24);dest=context.createMediaStreamDestination();
        source=context.createBufferSource();source.buffer=buffer;source.connect(dest);
        const stream=new MediaStream([...canvasStream.getVideoTracks(),...dest.stream.getAudioTracks()]);
        recorder=recorderFor(stream,videoFormats,{videoBitsPerSecond:4500000,audioBitsPerSecond:128000});
        const parts=[];
        recorder.ondataavailable=e=>{if(e.data.size)parts.push(e.data);};
        let mediaFailure;
        const stopped=new Promise(resolve=>{
          recorder.onstop=resolve;
          recorder.onerror=()=>{mediaFailure=true;resolve();};
        });
        // Start after a frame has been painted, and use the audio clock for every cut.
        await Promise.race([nextFrame(),canceled]);if(!live())return;
        recorder.start(1000);
        const startAt=context.currentTime+.08;
        source.onended=()=>{if(recorder.state==='recording'){draw(buffer.duration);recorder.stop();}};
        source.start(startAt);
        function frame(){
          if(!live())return;
          const t=Math.max(0,context.currentTime-startAt);
          draw(t);
          note('Making video · '+clock(Math.min(t,buffer.duration))+' / '+clock(buffer.duration)+'. Keep Studio on screen.');
          raf=requestAnimationFrame(frame);
        }
        frame();
        watchdog=setTimeout(()=>{if(live())job.cancel();},(buffer.duration+20)*1000);
        await Promise.race([stopped,canceled]);
        if(!live())return;
        if(mediaFailure||!parts.length)throw Error('No video');
        take.film=new Blob(parts,{type:recorder.mimeType||parts[0].type});
        studio.onTake(take);showTake('Play your film, then save or share it.');
      }catch{
        if(live())showTake('Video export could not finish. Your voice is ready to save or try again.');
      }finally{
        cancelAnimationFrame(raf);clearTimeout(watchdog);
        if(recorder?.state==='recording')recorder.stop();
        if(source){source.onended=null;try{source.stop();}catch{}source.disconnect();}
        stopTracks(canvasStream);stopTracks(dest?.stream);closeAudio(context);freeWake();exporting=null;
        if(aborted && permitted())showTake('Export stopped. Your voice take is ready.');
      }
    }
    el('[data-export]').onclick=exportFilm;
    function background(){
      if(!document.hidden)return;
      if(state==='exporting')exporting?.cancel();
      if(['request','countdown','recording'].includes(state))stopCapture('Studio left the screen. Check your take before continuing.');
      el('audio').pause();el('video').pause();
    }
    function dispose(){
      if(disposed)return;
      disposed=true;cutEditor?.dispose();++token;stopClock();freeWake();closeAudio(pendingMeter);pendingMeter=null;exporting?.cancel();
      const job=capture;capture=null;
      if(job?.recorder.state==='recording')job.recorder.stop();
      stopTracks(job?.stream);closeAudio(job?.meterContext);el('audio').pause();el('video').pause();
      if(audioURL)URL.revokeObjectURL(audioURL);
      if(filmURL)URL.revokeObjectURL(filmURL);
      document.removeEventListener('visibilitychange',background);
      if(dialog.open)dialog.close();
      dialog.remove();studio.onClose();
    }
    el('[data-back]').onclick=dispose;
    dialog.addEventListener('cancel',e=>{
      if(['recording','stopping','exporting'].includes(state)){e.preventDefault();return;}
      dispose();
    });
    document.addEventListener('visibilitychange',background);
    dialog.showModal();
    if(take)showTake('Your take is available for this Studio session.');
    else {setState('ready');note('Record from the first cue. Your voice stays on this device.');}
    return {dispose};
  }
  window.FleetVoice=Object.freeze({open});
})();
