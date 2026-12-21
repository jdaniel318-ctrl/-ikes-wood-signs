// Account access is always acquired by communityStore in the Engine Room.
// During an embedded launch, the new-project tools stay inert until the
// account has actually answered. No draft, project data or login is cached.
const $=id=>document.getElementById(id);
export function openingPanel(){
 const shell=$('appContent'),embedded=parent!==window;
 const engine=new URL('./index.html?surface=engine',location.href);
 const panel=document.createElement('section');
 panel.id='acRecovery';panel.hidden=true;
 panel.setAttribute('aria-labelledby','acReconnectTitle');
 panel.innerHTML=`<div class="ar-sheet">
  <div class="ar-brand"><span class="ac-mark" aria-hidden="true"><svg viewBox="0 0 38 38" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2.6"><path d="M8 28l8-19h6l8 19M13 22h12"/></svg></span>AcornDoor</div>
  <div role="status" aria-live="polite" aria-atomic="true"><h1 id="acReconnectTitle" tabindex="-1"></h1><p id="acReconnectText"></p></div>
  <progress id="acWaiting" aria-label="Opening saved projects"></progress>
  <div class="ar-actions">
   <button id="acRetry" type="button" class="ar-primary">Try again</button>
   <a id="acSignIn" target="_top">Sign in again</a>
   <button type="button" id="acPickAnother">Open Projects</button>
  </div>
  <button type="button" id="acBack">‹ Back to Engine Room</button>
 </div>`;
 shell.before(panel);
 $('acSignIn').href=engine.href;
 const copy={
  loading:['Opening your projects','Connecting to the Engine Room…'],
  account:['Reconnect to your account','AcornDoor couldn’t reach your signed-in account. Try again, or sign in through the Engine Room and reopen AcornDoor.'],
  service:['Your projects couldn’t load','Check your connection and try again. You don’t need to upload your plans again.'],
  missing:['Choose a saved project','Your last project isn’t on the list for this account. Check your sign-in or open Projects to choose another community.']
 };
 function show(state,{title,message,choose=false}={}){
  if(!embedded)return;
  const loading=state==='loading';
  shell.inert=true;shell.setAttribute('aria-hidden','true');
  panel.dataset.state=state;
  $('acReconnectTitle').textContent=title||copy[state][0];
  $('acReconnectText').textContent=message||copy[state][1];
  $('acWaiting').hidden=!loading;
  $('acRetry').hidden=loading;
  $('acSignIn').hidden=loading;
  $('acPickAnother').hidden=loading||!choose;
  panel.hidden=false;
  if(!loading)$('acReconnectTitle').focus({preventScroll:true});
 }
 function finish(){
  panel.hidden=true;shell.inert=false;shell.removeAttribute('aria-hidden');
  delete panel.dataset.state;
  $('acReconnectTitle').textContent='';$('acReconnectText').textContent='';
 }
 function progress(message){
  if(!panel.hidden&&panel.dataset.state==='loading')$('acReconnectText').textContent=message;
 }
 function localNotice(){
  if(embedded)return;
  const notice=document.createElement('div');
  notice.id='acLocalNotice';
  notice.textContent='Local session · Open the Engine Room to access saved communities. ';
  const link=document.createElement('a');link.href=engine.href;link.textContent='Open Engine Room';
  notice.append(link);$('acHome').prepend(notice);
 }
 show('loading');
 return {embedded,show,finish,progress,localNotice};
}

// A device bookmark is scoped to the signed-in account and saved project.
// Check its sheet and boundary against the freshly opened project before
// showing any label. A moved, replaced or reordered parcel needs a new tap.
function identify(p,sheet,lot){
 if(!Number.isInteger(sheet)||!Number.isInteger(lot)||sheet<0||lot<0)return null;
 const s=p.sheets[sheet],l=s?.lots?.[lot];
 if(!l||!s.scale||!Array.isArray(l.points)||!l.points.length)return null;
 const code=s.pdfIntake?.code||'Sheet '+(sheet+1);
 const token=JSON.stringify([s.source,s.page,code,s.scale,l.name,l.points]);
 return {sheet,lot,token,code,original:l};
}
async function fingerprint(token){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
 return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
}
export function lotBookmark({session,visit}){
 const b=document.createElement('button');
 b.id='acResumeLot';b.type='button';b.hidden=true;
 b.innerHTML='<span><strong></strong><small></small></span><span aria-hidden="true">›</span>';
 $('acCustomize').before(b);
 let ticket=0,active=null;
 function valid(ctx){
  const now=session();
  return ctx&&now&&now.store===ctx.store&&now.id===ctx.id&&now.project===ctx.project&&ctx.store.isCurrent();
 }
 function clear(){
  ++ticket;active=null;b.hidden=true;
  b.querySelector('strong').textContent='';b.querySelector('small').textContent='';
 }
 function display(ctx,ref){
  active={ctx,ref};
  b.querySelector('strong').textContent='Continue '+ref.original.name;
  b.querySelector('small').textContent='Lot quantities · '+ref.code;
  b.hidden=false;
 }
 function current(){
  if(!active||!valid(active.ctx))return null;
  const {ctx,ref}=active,now=identify(ctx.project,ref.sheet,ref.lot);
  if(!now||now.token!==ref.token||now.original!==ref.original)return null;
  return now;
 }
 b.onclick=()=>{
  const row=current();
  if(!row){clear();return;}
  visit({sheetIndex:row.sheet,lotIndex:row.lot,lot:row.original});
 };
 async function restore(){
  clear();
  const id=ticket,ctx=session();
  if(!valid(ctx))return;
  const saved=ctx.store.quantityBookmark(ctx.id);
  if(!saved||saved.v!==1)return;
  const ref=identify(ctx.project,saved.sheet,saved.lot);
  if(!ref)return;
  try{
   const digest=await fingerprint(ref.token);
   if(ticket===id&&valid(ctx)&&digest===saved.digest)display(ctx,ref);
  }catch{} // A browser without storage or Web Crypto can still open the project.
 }
 async function remember(sheet,lot){
  const ctx=session();
  if(!valid(ctx))return;
  const ref=identify(ctx.project,sheet,lot);
  if(!ref)return;
  const id=++ticket;
  display(ctx,ref);
  try{
   const digest=await fingerprint(ref.token);
   if(ticket===id&&valid(ctx)&&current())ctx.store.quantityBookmark(ctx.id,{v:1,sheet,lot,digest});
  }catch{}
 }
 return {restore,remember,current,clear,refresh(){if(active&&!current())clear();}};
}

