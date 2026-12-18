import {sizeLabel} from './takeoff-property-measures.mjs?v=lotgauge13';
import {strokes} from './takeoff-plan-reader.mjs?v=planview11';
import {modelsOf} from './takeoff-fit-models.mjs?v=r41';

import {readFits,writeFits} from './takeoff-home-cache.mjs?v=perch19';

import {screenLot} from './takeoff-overview-worker.mjs?v=r41';
export function communityOverview(host) {
  const linework=new WeakMap(), finished=new WeakMap();
  let job=null,worker=null,rows=[],frame=0,phase='';
  const colors=['#185f93','#6d52a1','#17736f','#8c4262','#435480','#386a31'];
  let savedPreview=null;
  function stagePlacement(i,house){
    const row=rows[i],s=host.sheet();
    if(row && s) savedPreview={i,s,signature:JSON.stringify([s.scale,s.lots,modelsOf(host.project()),host.project().allowSmallTurns!==false]),row:{...row,house,notes:[],complete:false}};
  }
  function displayRow(i){
    if(savedPreview?.i===i && savedPreview.s===job?.s && savedPreview.signature===job.signature && !rows[i]?.complete)
      return savedPreview.row;
    return rows[i];
  }
  let modelColors=new Map(),legendKey='',listKey='';
  function legend(models) {
    const key=JSON.stringify(models);
    if(key===legendKey)return;legendKey=key;
    modelColors=new Map(models.map((m,i)=>[m.id,colors[i%colors.length]]));
    const target=document.getElementById('overviewModels');
    target.replaceChildren(...models.map(m=>{
      const label=document.createElement('span');label.textContent=m.name+' · '+m.width+' × '+m.depth+' ft';
      label.style.borderColor=modelColors.get(m.id);return label;
    }));
  }
  const panel=document.getElementById('overviewSummary');
  const progress=document.getElementById('overviewProgress');
  function stop() {worker?.terminate();worker=null;job=null;rows=[];phase='';}
  function schedulePaint() {
    if (frame) return;
    frame=requestAnimationFrame(()=>{frame=0;host.paint();});
  }
  async function inkFor(s){
    const src=host.project().sources[s.source];
    if(src?.type!=='pdf')return [];
    if(!linework.has(s)){
      const read=async()=>{
        const page=await (await host.sourceDoc(src)).getPage(s.page);
        return [...(await strokes(page,host.pdfLib())).values()].flat();
      };
      linework.set(s,read().catch(()=>{linework.delete(s);return [];}));
    }
    return linework.get(s);
  }
  async function screenRows(input){
    const {inferFrontages}=await import('./takeoff-frontage.mjs?v=yardsense18');
    const grouped=new Map(),project=host.project();
    for(const row of input){
      const s=project.sheets[row.sheetIndex];
      if(!row.lot.needsPlanReview||!s.scale||grouped.has(s))continue;
      // Reuse the exact yard assignments already shown on the current sheet.
      if(job?.s===s&&job.signature===JSON.stringify([s.scale,s.lots,modelsOf(project),project.allowSmallTurns!==false])&&
         s.lots.every((l,i)=>!l.needsPlanReview||rows[i])){
        grouped.set(s,rows.map(r=>r?.proposal));continue;
      }
      const ink=await inkFor(s);
      grouped.set(s,ink.length?inferFrontages(s.lots,s.scale,ink):[]);
    }
    return input.map(row=>{
      const s=project.sheets[row.sheetIndex];
      return {...row,lot:screenLot(row.lot,grouped.get(s)?.[row.lotIndex])};
    });
  }
  async function calculate(s,key,models,turns) {
    const needsInk=s.lots.some((l,i)=>!key.skip[i]&&l.needsPlanReview&&l.roles.includes('unset'));
    const ink=needsInk?await inkFor(s):[];
    if (job!==key) return;
    const retained=rows.flatMap((r,i)=>key.skip[i]?[{i,proposal:r.proposal,house:r.baseHouse}]:[]);
    const data={lots:s.lots,scale:s.scale,models,turns,ink,skip:key.skip,retained};
    const receive=m=>{
      if (job!==key) return;
      if (m.phase==='yards') rows[m.result.i]=m.result;
      if (m.phase==='fit') Object.assign(rows[m.i],{house:m.house,baseHouse:m.house,flags:m.flags,warning:m.warning,priority:m.priority,explanation:m.explanation,notes:m.notes,complete:true});
      if(m.phase==='fit'&&savedPreview?.i===m.i)savedPreview=null;
      if(m.phase==='done'){
        for(const r of rows)if(r)r.house=r.baseHouse;
        for(const {i,house} of m.turnsByLot||[])rows[i].house=house;
        finished.set(s,{signature:key.signature,rows});
        persistCompleted(s);
        host.yardTurnsReady?.();
      }
      phase=m.phase;
      if (phase==='done'||phase==='error') {worker?.terminate();worker=null;}
      schedulePaint();
    };
    async function locally() {
      worker?.terminate();worker=null;
      try {
        const {overviewResults}=await import('./takeoff-overview-worker.mjs?v=r41');
        if(job===key) await overviewResults(data,receive,()=>job===key);
      } catch {receive({phase:'error'});}
    }
    try {
      worker=new Worker(new URL('./takeoff-overview-worker.mjs?v=r41',import.meta.url),{type:'module'});
      worker.onmessage=e=>receive(e.data);
      worker.onerror=e=>{e.preventDefault();if(job===key)locally();};
      worker.postMessage(data);
    } catch {await locally();}
  }
  function persistCompleted(s){
    const fit=finished.get(s),scope=host.cacheKey(s);
    if(fit&&scope&&fit.stored!==scope){
      fit.stored=scope;writeFits(scope,fit.signature,fit.rows);
    }
  }
  async function resume(s,key,models,turns){
    const scope=host.cacheKey(s),memory=finished.get(s);
    const cached=memory?.signature===key.signature?memory.rows:scope?await readFits(scope,key.signature):null;
    if(job!==key)return;
    if(Array.isArray(cached)&&cached.length===s.lots.length&&Array.from(cached).every((r,i)=>r?.i===i&&Array.isArray(r.rings))){
      rows=cached;phase='done';finished.set(s,{signature:key.signature,rows,stored:scope});host.yardTurnsReady?.();schedulePaint();return;
    }
    await calculate(s,key,models,turns);
  }
  function update(s,selected) {
    panel.hidden=!s?.lots?.length || !s.scale || selected>=0;
    if (!s?.lots?.length || !s.scale) {stop();return;}
    const p=host.project(),models=modelsOf(p),turns=p.allowSmallTurns!==false;
    legend(models);
    const signature=JSON.stringify([s.scale,s.lots,models,turns]);
    if (job?.s!==s || job.signature!==signature) {
      if(savedPreview && (savedPreview.s!==s||savedPreview.signature!==signature))savedPreview=null;
      const topology=JSON.stringify(s.lots.map(l=>[l.points,l.roles]));
      const keys=s.lots.map(l=>JSON.stringify([l,s.scale,models,turns]));
      const retained=keys.map((k,i)=>{
        if(job?.s!==s || job.keys[i]!==k || !rows[i])return null;
        if(s.lots[i].needsPlanReview && topology!==job.topology)return null;
        return (phase==='done'||rows[i].complete)?rows[i]:null;
      });
      stop();rows=retained;phase='start';job={s,signature,keys,topology,skip:retained.map(Boolean)};resume(s,job,models,turns).catch(()=>{if(job?.s===s&&job.signature===signature){phase='error';schedulePaint();}});
    }
    if(panel.hidden)return;
    const envelopes=rows.filter(r=>r?.rings.length);
    const parts=[envelopes.length+' buildable outlines'];
    const houses=rows.filter(r=>r?.house).length;
    if(models.length)parts.push(houses+' house previews');
    else parts.push('Add a model in House types to see placements');
    const listings=rows.flatMap((row,i)=>{
      if(!row)return [];
      const notes=row.priority||[];
      if(!notes.length)return [];
      const h=row.house;
      return [[i,s.lots[i].name+(h?' — '+h.label+' · '+h.width+' × '+h.depth+' ft':''),notes.join(' · ')]];
    });
    parts.push(listings.length+' '+(listings.length===1?'lot':'lots')+' to review');
    const list=document.getElementById('overviewReviews'),listSignature=JSON.stringify(listings);
    list.hidden=!listings.length;
    if(listKey!==listSignature){
      listKey=listSignature;
      list.querySelector('summary').textContent='Review flags by lot ('+listings.length+')';
      const items=listings.map(([i,title,notes])=>{
        const item=document.createElement('li'),button=document.createElement('button');
        button.type='button';button.textContent=title;button.onclick=()=>host.openLot(i);
        item.append(button,document.createTextNode(' '+notes));return item;
      });
      list.querySelector('ul').replaceChildren(...items);
    }
    if(phase==='error')parts.push('Overview calculation interrupted. Reopen the community to retry.');
    else if(phase!=='done')parts.push(phase==='houses'||phase==='fit'?'Checking house sizes…':'Reading yard edges…');
    progress.textContent=parts.join(' · ');
  }
  function draw(l,i,unit,visible,detail,path,element) {
    const row=displayRow(i);
    if(!row||detail&&!row.preliminary)return;
    const thin=Math.min(1.3*unit,1.6), dash=[2.2*thin,1.6*thin].join(' ');
    if (row.issue) {
      path(l.points,'#9b661b',thin,{'stroke-dasharray':dash,'data-needs-yards':l.name});
      return;
    }
    if(visible)for(const points of row.rings){
      element('polygon',{points,fill:'none',stroke:'#00883f','stroke-width':thin,'stroke-linejoin':'round',
        ...(row.preliminary?{'stroke-dasharray':dash}:{}),'data-overview-envelope':l.name});
    }
    const h=row.house;
    if(h&&!detail){
      const color=h.label==='Custom'?'#4661bb':modelColors.get(h.id)||'#185f93';
      const box=element('polygon',{points:h.points,fill:color,'fill-opacity':.29,stroke:color,'stroke-width':thin,
        'data-overview-house':l.name});
      const title=document.createElementNS('http://www.w3.org/2000/svg','title');
      title.textContent=l.name+' · '+h.label+' · '+h.width+' × '+h.depth+' ft';box.append(title);
      sizeLabel(box.parentNode,h.home,job.s.scale,unit);
    }
    if(!detail&&row.priority?.length){
      const [x,y]=l.points[0];
      element('circle',{cx:x,cy:y,r:2.3*unit,fill:'#a96512',stroke:'white','stroke-width':.6*unit,'data-placement-warning':l.name});
    }
  }
  function finishedHouses(s){
    if(job?.s!==s||phase!=='done'||!s.lots?.length||!s.lots.every((_,i)=>rows[i]))return null;
    const p=host.project();
    if(job.signature!==JSON.stringify([s.scale,s.lots,modelsOf(p),p.allowSmallTurns!==false]))return null;
    return s.lots.map((lot,i)=>({sheet:s,index:i,yards:screenLot(lot,rows[i].proposal),house:rows[i].house||null}));
  }
  return {finishedHouses,persistCompleted,snapshot:()=>({rows,phase,signature:job?.signature}),update,draw,stop,screenRows,stagePlacement,placementsReady:()=>phase==='done',color:id=>modelColors.get(id)||'#185f93',row:displayRow};
}
