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
  async function request(query, method='GET', body, target=endpoint) {
    const headers = await authHeaders();
    checkSession();
    const url = new URL(target);
    for (const [name,value] of Object.entries(query)) url.searchParams.set(name,value);
    if (body !== undefined) Object.assign(headers, {'Content-Type':'application/json', Prefer:'return=representation'});
    const abort = new AbortController();
    const timer = setTimeout(()=>abort.abort(),60000);
    try {
      const response = await fetch(url,{method,headers,body,signal:abort.signal,cache:'no-store',redirect:'error'});
      checkSession();
      if (!response.ok) {
        const reason = response.status===401 || response.status===403 ? 'Check your Admiral sign-in.' :
          response.status===409 && target!==endpoint ? 'That entry already exists.' :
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
  // Read the signed-in user's plan definitions without opening any community.
  // The active project's in-memory plans may be newer than its saved version.
  async function libraryPlans(activeId) {
    checkSession();
    if (typeof activeId !== 'string' || !activeId) throw Error('Open a community first.');
    const select = ['id','name','owner_id','models:project_data->customFits->models',
      'communityBoxes:project_data->communityBoxes','housePlans:project_data->housePlans',
      'communityFoundations:project_data->communityFoundations'].join(',');
    const projects = [], seen = new Set([activeId]), limit = 100;
    const array = value => Array.isArray(value) ? value : [];
    for (let offset = 0; ; offset += limit) {
      const page = await request({select,owner_id:'eq.'+owner,id:'neq.'+activeId,order:'id.asc',limit,offset});
      if (!Array.isArray(page)) throw Error('Could not read saved plans. Try again.');
      for (const row of page) {
        if (row?.owner_id !== owner || typeof row.id !== 'string' || !row.id || seen.has(row.id)) continue;
        seen.add(row.id);
        const types = row.communityFoundations;
        projects.push({
          id:row.id, name:typeof row.name === 'string' ? row.name : '',
          models:array(row.models).filter(m=>typeof m?.id === 'string' && m.model).map(({id,model})=>({id,model})),
          communityBoxes:array(row.communityBoxes), housePlans:array(row.housePlans),
          communityFoundations:types && typeof types === 'object' && !Array.isArray(types) ? types : {}
        });
      }
      if (page.length < limit) break;
    }
    checkSession();
    return projects;
  }
  // These lists are separate from project backups. The service enforces
  // manager access, and we also check ownership and scope on every response.
  const accounts = new URL('acorn_plan_accounts',endpoint);
  const plans = new URL('acorn_library_plans',endpoint);
  const accountFields = 'id,name,manager_id,active,member_id';
  const planFields = 'id,account_id,name,foundation,parts,door_width,box_only';
  const named = v => typeof v==='string' && !!v.trim();
  function accountRecord(row){
    if(row?.manager_id!==owner || row.active!==true || !named(row.id) || !named(row.name))return null;
    return {id:row.id,name:row.name,linked:!!row.member_id};
  }
  function planFieldsOnly(plan){
    if(!named(plan?.name) || !['Unspecified','Crawl','Slab','Basement'].includes(plan.foundation) ||
       !Array.isArray(plan.parts) || !plan.parts.length || plan.parts.length>12 ||
       (plan.door_width!=null && !Number.isFinite(plan.door_width)) ||
       (plan.box_only!=null && typeof plan.box_only!=='boolean'))return null;
    const parts=[];
    for(const part of plan.parts){
      if(!part || !['body','garage','porch','extra'].includes(part.kind))return null;
      const {kind,x,y,w,d}=part;
      if(![x,y,w,d].every(Number.isFinite) || x<0 || y<0 || w<=0 || d<=0)return null;
      parts.push({kind,x,y,w,d});
    }
    return {name:plan.name.trim(),foundation:plan.foundation,parts,door_width:plan.door_width??null,box_only:plan.box_only??false};
  }
  function planRecord(row,accountId){
    if(row?.account_id!==accountId || !named(row.id))return null;
    const data=planFieldsOnly(row);
    return data && {id:row.id,account_id:accountId,...data};
  }
  async function libraryRows(target,query,record){
    const result=new Map(),limit=100;
    for(let offset=0;;offset+=limit){
      const page=await request({...query,order:'name.asc,id.asc',limit,offset},'GET',undefined,target);
      if(!Array.isArray(page))throw Error('Could not read the builder library. Try again.');
      for(const row of page){
        const item=record(row);
        if(item)result.set(item.id,item);
      }
      if(page.length<limit)break;
    }
    checkSession();
    return [...result.values()];
  }
  function builderAccounts(){
    return libraryRows(accounts,{select:accountFields,manager_id:'eq.'+owner,active:'eq.true'},accountRecord);
  }
  async function newBuilder(name){
    checkSession();
    if(!named(name))throw Error('Enter a builder name.');
    const rows=await request({select:accountFields},'POST',JSON.stringify({name:name.trim()}),accounts);
    const item=Array.isArray(rows)&&rows.length===1&&accountRecord(rows[0]);
    checkSession();
    if(!item)throw Error('Could not verify the new builder. Refresh the builder list.');
    return item;
  }
  async function requireBuilder(accountId){
    checkSession();
    if(!named(accountId) || !(await builderAccounts()).some(b=>b.id===accountId)){
      throw Error('Choose an active builder you manage.');
    }
    checkSession();
  }
  async function builderPlans(accountId){
    await requireBuilder(accountId);
    return libraryRows(plans,{select:planFields,account_id:'eq.'+accountId},row=>planRecord(row,accountId));
  }
  async function addBuilderPlan(accountId,plan){
    checkSession();
    const data=planFieldsOnly(plan);
    if(!data)throw Error('Check the plan name, foundation and dimensions.');
    await requireBuilder(accountId);
    const body=JSON.stringify({account_id:accountId,...data});
    const rows=await request({select:planFields},'POST',body,plans);
    const item=Array.isArray(rows)&&rows.length===1&&planRecord(rows[0],accountId);
    checkSession();
    if(!item)throw Error('Could not verify the saved plan. Refresh the builder library.');
    return item;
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
  // View preferences never enter a project record or the buyer approval list.
  function quantityBookmark(id,entry){
    if(!id||!isCurrent())return null;
    const key='acorn.quantity.v1.'+JSON.stringify([endpoint.origin,owner,id]);
    try{
      if(entry)localStorage.setItem(key,JSON.stringify(entry));
      return JSON.parse(localStorage.getItem(key));
    }catch{return null;}
  }
  return {list,open,save,last,remember,rememberView,view,lastReview,quantityBookmark,cacheScope,readFoundation,trackSource:files.track,
    libraryPlans,builderAccounts,newBuilder,builderPlans,addBuilderPlan,checkSession,isCurrent};
}
