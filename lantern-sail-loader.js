/* Only fetch the race after the player chooses it in an open harbor. */
(() => {
  'use strict';
  const files={
  "lantern-sail.css": "sha384-LwfqHwzjiJYO8tqpoVV7cj7xYBRggKDYI+7t6TAXaqQjSLGV46moyf5NLfv7/jay",
  "fleet-replay.js": "sha384-qA/oxlQs3srHTz32DEgwHyIxEYAFF5U8WXJDiSWyj6+CFY0VzeCybEjp9izQ76x9",
  "lantern-sail-art.js": "sha384-hTSi7kV7G4TZDK3GcxHwG8+qqdne2yXcgMyy5hBRNhFsSGxF4CpaPPG1h9Y4h+xC",
  "lantern-sail-wind.js": "sha384-RtcTHG6p13XyPsB37fNSZA1PoUvKMzphpGnBgYfWs6SljR31zlXnvEuTklNfrmXY",
  "lantern-sail-race.js": "sha384-KYjo1iE5i39tufnE7vlKDivqeEhP9+kf+kbQ8t1F+P9DD0y4NX6bY5N1OKic5ejO",
  "lantern-sail-film.js": "sha384-VbGGvD8+jRwNQskGS2Q8T1EC7aAE5Y+WurGRKixPiKizQNR8tNA7rxJhz3jT4C0m",
  "lantern-sail-game.js": "sha384-IpPnIMassRHAODvXUg+rie3PeVF14KOwhnjVwyLmDK9vc+Mkc6Q/dkMp8xRzfcpO"
};
  const loaded=new Map();
  function load(name,integrity){
    if(loaded.has(name))return loaded.get(name);
    const promise=new Promise((resolve,reject)=>{
      const css=name.endsWith('.css');
      const el=document.createElement(css?'link':'script');
      el.integrity=integrity;el.crossOrigin='anonymous';
      if(css){el.rel='stylesheet';el.href=name;}else el.src=name;
      el.onload=resolve;
      el.onerror=()=>{el.remove();loaded.delete(name);reject(Error('Could not load the race'));};
      document.head.append(el);
    });
    loaded.set(name,promise);return promise;
  }
  async function open(button,source){
    if(!button || !source?.open || !['lantern-harbor','regattaPlayer'].includes(source.id) || button.dataset.sailPending)return;
    button.dataset.sailPending='1';
    let closed=false;
    const onClose=()=>{closed=true;};
    source.addEventListener('close',onClose,{once:true});
    try{
      for(const [name,integrity] of Object.entries(files))await load(name,integrity);
      if(!closed && source.open)await window.LanternSailGame.open(button,source);
    }catch{
      if(!closed && source.open){
        let status=source.querySelector('[data-sail-error]');
        if(!status){status=document.createElement('span');status.setAttribute('role','status');status.dataset.sailError='';source.querySelector('header').append(status);}
        status.textContent='Race unavailable. Try The Lantern Run again.';
      }
    }finally{
      source.removeEventListener('close',onClose);delete button.dataset.sailPending;
      if(window.LanternSailGame)source.querySelector('[data-sail-error]')?.remove();
    }
  }
  window.LanternSail={open};
  document.getElementById('lantern-sail-launch')?.addEventListener('click',event=>open(event.currentTarget,document.getElementById('lantern-harbor')));
})();
