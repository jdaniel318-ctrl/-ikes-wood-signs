// Read-only proof of the actual PDF bytes. Render one page at a time and
// release PDF.js, object URLs and backing stores when the viewer closes.
export function drawingPreview(blob,name,trigger,stillCurrent=()=>true,firstPage=1){
 if(!blob||blob.type!=='application/pdf'||!stillCurrent()||document.querySelector('#drawingProof'))return;
 const dialog=document.createElement('dialog');
 dialog.id='drawingProof';dialog.setAttribute('aria-labelledby','proofName');
 dialog.innerHTML=`<div class="proofBar"><div class="proofTitle"><small>AcornDoor • PDF preview</small><strong id="proofName"></strong></div>
   <a data-proof="download">Download</a><button data-proof="close" autofocus>Done</button></div>
  <div class="proofStage"><div class="proofCenter"><canvas hidden></canvas></div></div>
  <div class="proofFooter">
   <div class="proofNav"><button data-proof="back" aria-label="Previous page">‹</button><select data-proof="page" aria-label="Go to page"></select><button data-proof="next" aria-label="Next page">›</button></div>
   <div class="proofZoom"><button data-proof="minus" aria-label="Zoom out">−</button><button data-proof="fit">Fit page</button><button data-proof="plus" aria-label="Zoom in">+</button></div>
  </div><p class="proofNotice" role="status">Opening PDF…</p>`;
 const ui=key=>dialog.querySelector('[data-proof="'+key+'"]');
 const canvas=dialog.querySelector('canvas'),stage=dialog.querySelector('.proofStage');
 const notice=dialog.querySelector('.proofNotice'),nav=dialog.querySelector('.proofNav'),zoom=dialog.querySelector('.proofZoom');
 const select=ui('page'),url=URL.createObjectURL(blob);
 dialog.querySelector('#proofName').textContent=name;
 ui('download').href=url;ui('download').download=name;
 nav.hidden=zoom.hidden=true;
 document.body.append(dialog);
 let task,doc,render,closed=false,pageNo=1,level=0,revision=0,timer,seenSize='';
 const valid=()=>!closed&&dialog.open&&trigger?.isConnected&&stillCurrent();
 const steps=[1,1.35,1.8,2.5,3.5,5];
 const observe=new ResizeObserver(()=>{
  const size=[stage.clientWidth,stage.clientHeight].join('/');
  if(seenSize===size)return;
  seenSize=size;
  if(!doc||closed)return;
  clearTimeout(timer);timer=setTimeout(()=>draw(false),100);
 });
 function cleanup(){
  if(closed)return;
  closed=true;revision++;observe.disconnect();clearTimeout(timer);clearInterval(check);
  render?.cancel();task?.destroy().catch(()=>{});
  canvas.width=canvas.height=1;URL.revokeObjectURL(url);dialog.remove();
  if(trigger?.isConnected)trigger.focus({preventScroll:true});
 }
 function close(){if(dialog.open)dialog.close();cleanup();}
 const check=setInterval(()=>{if(!valid())close();},750);
 dialog.onclose=cleanup;
 dialog.oncancel=e=>{e.preventDefault();close();};
 ui('close').onclick=close;
 dialog.showModal();observe.observe(stage);
 function fail(){
  if(!valid())return;
  canvas.hidden=true;
  notice.textContent='Preview unavailable. Download the PDF and open it in Files.';
  notice.hidden=false;
 }
 async function draw(reset){
  if(!valid()||!doc)return;
  const current=++revision;
  render?.cancel();render=null;
  const num=pageNo;
  ui('back').disabled=num===1;ui('next').disabled=num===doc.numPages;
  ui('minus').disabled=level===0;ui('plus').disabled=level===steps.length-1;
  select.value=String(num);
  const cx=(stage.scrollLeft+stage.clientWidth/2)/Math.max(stage.scrollWidth,1);
  const cy=(stage.scrollTop+stage.clientHeight/2)/Math.max(stage.scrollHeight,1);
  canvas.hidden=true;
  notice.textContent='Drawing page '+num+'…';notice.hidden=false;
  try{
   const page=await doc.getPage(num);
   if(current!==revision||!valid())return;
   const base=page.getViewport({scale:1});
   const fit=Math.min((stage.clientWidth-24)/base.width,(stage.clientHeight-24)/base.height);
   const ratio=Math.max(.1,fit)*steps[level];
   const width=base.width*ratio,height=base.height*ratio;
   const density=Math.min(Math.max(devicePixelRatio||1,1.6),2.5,3500/Math.max(width,height),Math.sqrt(6800000/(width*height)));
   const viewport=page.getViewport({scale:ratio*density});
   canvas.style.width=width+'px';canvas.style.height=height+'px';
   canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
   const run=render=page.render({canvasContext:canvas.getContext('2d',{alpha:false}),viewport});
   await run.promise;
   if(current!==revision||!valid())return;
   render=null;page.cleanup();
   canvas.hidden=false;notice.hidden=true;
   canvas.setAttribute('aria-label',select.selectedOptions[0]?.textContent||'Page '+num);
   canvas.dataset.page=String(num);
   stage.scrollLeft=(reset ? .5 : cx)*stage.scrollWidth-stage.clientWidth/2;
   stage.scrollTop=reset?0:cy*stage.scrollHeight-stage.clientHeight/2;
  }catch(e){if(current===revision&&e.name!=='RenderingCancelledException')fail();}
 }
 function move(n){if(doc&&n>=1&&n<=doc.numPages&&n!==pageNo){pageNo=n;draw(true);}}
 function setLevel(value){if(value>=0&&value<steps.length){level=value;draw(!level);}}
 ui('back').onclick=()=>move(pageNo-1);ui('next').onclick=()=>move(pageNo+1);
 select.onchange=()=>move(Number(select.value));
 ui('minus').onclick=()=>setLevel(level-1);ui('plus').onclick=()=>setLevel(level+1);
 ui('fit').onclick=()=>setLevel(0);
 dialog.onkeydown=e=>{
  if(e.target===select||e.metaKey||e.altKey||e.ctrlKey)return;
  if(e.key==='ArrowLeft')move(pageNo-1);
  if(e.key==='ArrowRight')move(pageNo+1);
 };
 async function load(){
  const [pdf,bytes]=await Promise.all([import('./takeoff-pdf.min.mjs'),blob.arrayBuffer()]);
  if(!valid())return;
  pdf.GlobalWorkerOptions.workerSrc=new URL('./takeoff-pdf.worker.min.mjs',import.meta.url).href;
  task=pdf.getDocument({data:new Uint8Array(bytes),isEvalSupported:false,
   standardFontDataUrl:new URL('./',import.meta.url).href,wasmUrl:new URL('./',import.meta.url).href});
  const loaded=await task.promise;
  if(!valid())return;
  const outline=await loaded.getOutline().catch(()=>null);
  if(!valid())return;
  doc=loaded;
  if(Number.isInteger(firstPage)&&firstPage>0&&firstPage<=doc.numPages)pageNo=firstPage;
  for(let n=1;n<=doc.numPages;n++){
   const label=outline?.length===doc.numPages&&outline[n-1]?.title;
   const opt=new Option((label||'Page '+n)+' / '+doc.numPages,String(n));select.append(opt);
  }
  nav.hidden=doc.numPages<2;zoom.hidden=false;
  await draw(true);
 }
 load().catch(fail);
}
