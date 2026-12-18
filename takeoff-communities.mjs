// Use the same account and session as the Engine Room that opened this tool.
import {planFiles} from './takeoff-plan-files.mjs?v=perch19';

export function communityStore(host, progress) {
  if (!host || host === window) return null;
  const gate = host.DarkSkyAdmiralSession;
  const config = host.BlackFlagV3Identity?.productionAuth?.readClientConfig?.();
  const stamp = gate?.status()?.startedAt;
  if (!stamp || !gate.status().reusable || !config?.url || !config.publishableKey) return null;
  const client = host.DarkSkySupabase.create({...config, sessionKey:'darkSkySupabaseAdmiralSessionV1', build:host.__darkSkyVerifiedRelease?.build});
  const owner = client.readSession()?.user?.id;
  if (!owner) return null;
  const endpoint = new URL('/rest/v1/community_takeoff_projects',config.url);
  const fields = 'id,name,revision,updated_at,write_id';
  const isCurrent = () => gate.status()?.reusable && gate.status().startedAt === stamp && client.readSession()?.user?.id === owner;
  function checkSession() {
    if (!isCurrent()) throw Error('Reopen Community takeoffs from your signed-in Engine Room.');
  }
  async function authHeaders() {
    checkSession();
    const session = await client.currentSession();
    checkSession();
    if (session?.user?.id !== owner || !session.access_token) throw Error('Sign in again through the Engine Room.');
    return {apikey:config.publishableKey, Authorization:'Bearer '+session.access_token};
  }
  const files = planFiles({base:config.url, owner, authHeaders, checkSession, progress});
  async function request(query, method='GET', body) {
    const headers = await authHeaders();
    const url = new URL(endpoint);
    for (const [name,value] of Object.entries(query)) url.searchParams.set(name,value);
    if (body !== undefined) Object.assign(headers, {'Content-Type':'application/json', Prefer:'return=representation'});
    const abort = new AbortController();
    const timer = setTimeout(()=>abort.abort(),60000);
    try {
      const response = await fetch(url,{method,headers,body,signal:abort.signal,cache:'no-store'});
      checkSession();
      if (!response.ok) {
        const reason = response.status===401 || response.status===403 ? 'Check your Admiral sign-in.' :
          response.status===413 ? 'The project exceeds the service upload limit. Export a backup.' : 'Please retry.';
        const error = Error('Community service returned '+response.status+'. '+reason);
        error.status = response.status;
        throw error;
      }
      const result = await response.json();
      checkSession();
      return result;
    } finally { clearTimeout(timer); }
  }
  async function list(){
    const rows=[];
    for (;;) {
      const page = await request({select:fields,order:'updated_at.desc,id.asc',limit:200,offset:rows.length});
      rows.push(...page);
      if(page.length<200)return rows;
    }
  }
  // Foundation PDFs use the same private file service as plans, in a separate
  // list. Download on demand so a missing foundation cannot block Project home.
  const foundationLinks=new WeakMap();
  async function readFoundation(src){
    if(typeof src?.data==='string')return src;
    const link=foundationLinks.get(src);
    if(!link)throw Error('Choose the foundation PDF again.');
    const opened=await files.open(link.id,link.ref);
    checkSession();
    src.data=opened.data;
    return src;
  }
  async function saveFoundation(id,src){
    const link=foundationLinks.get(src);
    if(link?.id===id)return link.ref;
    const ref=await files.save(id,await readFoundation(src));
    foundationLinks.set(src,{id,ref});
    return ref;
  }
  async function open(id) {
    const [row] = await request({select:fields+',sources,project_data',id:'eq.'+id});
    if (!row) throw Error('This community is no longer available to this account.');
    const sources = [];
    for (const ref of row.sources) sources.push(await files.open(id, ref));
    checkSession();
    if (sources.length) progress?.('Opening saved sheets…');
    const project={...row.project_data,name:row.name,sources};
    if(Array.isArray(project.foundationFiles))project.foundationFiles=project.foundationFiles.map(ref=>{
      const src={type:'pdf',name:ref?.name||'Foundation.pdf'};
      foundationLinks.set(src,{id,ref});return src;
    });
    return {row,project};
  }
  async function save(write) {
    const {id,revision,token}=write;
    const payload = {...write.payload};
    if (write.sources) {
      payload.sources = [];
      for (const source of write.sources) payload.sources.push(await files.save(id, source));
    }
    if(write.foundationFiles){
      const refs=[];
      for(const src of write.foundationFiles)refs.push(await saveFoundation(id,src));
      payload.project_data={...payload.project_data,foundationFiles:refs};
    }
    const body = JSON.stringify(payload);
    let rows;
    try {
      rows = revision ? await request({id:'eq.'+id,revision:'eq.'+revision,select:fields},'PATCH',body)
                      : await request({select:fields},'POST',body);
    } catch (error) {
      if(error.status!==409)throw error;
    }
    if(rows?.length)return rows[0];
    // A previous request may have committed before its response reached this device.
    const [latest]=await request({id:'eq.'+id,select:fields});
    if(latest?.write_id===token)return latest;
    const conflict=Error('A newer version was saved elsewhere. Save your edits as a separate community.');
    conflict.conflict=true;
    throw conflict;
  }
  const lastKey='blackflag.takeoffs.last.'+owner;
  function remember(id) {try{localStorage.setItem(lastKey,id);}catch{}}
  function last(){try{return localStorage.getItem(lastKey);}catch{return null;}}
  function rememberView(id,sheet,lot,task){
    try{localStorage.setItem(lastKey+'.'+id,JSON.stringify({sheet,lot,task}));}catch{}
  }
  function view(id){
    try{return JSON.parse(localStorage.getItem(lastKey+'.'+id));}catch{return null;}
  }
  function cacheScope(id,source){
    const hash=files.hash(id,source);
    return isCurrent()&&hash ? [endpoint.origin,owner,id,hash] : null;
  }
  function lastReview(id,entry){
    const key=lastKey+'.review.'+id;
    try{
      if(entry)localStorage.setItem(key,JSON.stringify(entry));
      return JSON.parse(localStorage.getItem(key));
    }catch{return null;}
  }
  return {list,open,save,last,remember,rememberView,view,lastReview,cacheScope,readFoundation,trackSource:files.track};
}
