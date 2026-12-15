import {strokes} from './takeoff-plan-reader.mjs?v=planview11';
import {modelsOf} from './takeoff-fit-models.mjs?v=planintake6';

export function communityOverview(host) {
  const linework=new WeakMap();
  let job=null,worker=null,rows=[],frame=0,phase='';
  const colors=['#185f93','#6d52a1','#17736f','#8c4262','#435480','#386a31'];
  let modelColors=new Map(),legendKey='';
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
  async function calculate(s,key,models,turns,preferred) {
    const src=host.project().sources[s.source];
    const needsInk=s.lots.some((l,i)=>!key.skip[i] && l.needsPlanReview && l.roles.every(r=>r==='unset'));
    let ink=[];
    if (needsInk && src?.type==='pdf') {
      if (!linework.has(s)) {
        const read=async()=>{
          const page=await (await host.sourceDoc(src)).getPage(s.page);
          return [...(await strokes(page,host.pdfLib())).values()].flat();
        };
        linework.set(s,read().catch(()=>{linework.delete(s);return [];}));
      }
      ink=await linework.get(s);
    }
    if (job!==key) return;
    const data={lots:s.lots,scale:s.scale,models,turns,ink,preferred,skip:key.skip};
    const receive=m=>{
      if (job!==key) return;
      if (m.phase==='yards') rows[m.result.i]=m.result;
      if (m.phase==='fit') Object.assign(rows[m.i],{house:m.house,warning:m.warning,explanation:m.explanation,complete:true});
      phase=m.phase;
      if (phase==='done'||phase==='error') {worker?.terminate();worker=null;}
      schedulePaint();
    };
    async function locally() {
      worker?.terminate();worker=null;
      try {
        const {overviewResults}=await import('./takeoff-overview-worker.mjs?v=planview11');
        if(job===key) await overviewResults(data,receive,()=>job===key);
      } catch {receive({phase:'error'});}
    }
    try {
      worker=new Worker(new URL('./takeoff-overview-worker.mjs?v=planview11',import.meta.url),{type:'module'});
      worker.onmessage=e=>receive(e.data);
      worker.onerror=e=>{e.preventDefault();if(job===key)locally();};
      worker.postMessage(data);
    } catch {await locally();}
  }
  function update(s,selected) {
    panel.hidden=!s?.lots?.length || !s.scale || selected>=0;
    if (!s?.lots?.length || !s.scale) {stop();return;}
    const p=host.project(),models=modelsOf(p),turns=p.allowSmallTurns!==false;
    legend(models);
    const signature=JSON.stringify([s.scale,s.lots,models,turns,p.featuredHouseId]);
    if (job?.s!==s || job.signature!==signature) {
      const topology=JSON.stringify(s.lots.map(l=>l.points));
      const keys=s.lots.map(l=>JSON.stringify([l,s.scale,models,turns,p.featuredHouseId]));
      const retained=keys.map((k,i)=>{
        if(job?.s!==s || job.keys[i]!==k || !rows[i])return null;
        if(s.lots[i].needsPlanReview && topology!==job.topology)return null;
        return (phase==='done'||rows[i].complete)?rows[i]:null;
      });
      stop();rows=retained;phase='start';job={s,signature,keys,topology,skip:retained.map(Boolean)};calculate(s,job,models,turns,p.featuredHouseId).catch(()=>{if(job?.s===s&&job.signature===signature){phase='error';schedulePaint();}});
    }
    if(panel.hidden)return;
    const envelopes=rows.filter(r=>r?.rings.length), pending=rows.filter(r=>r?.issue).length;
    const houses=rows.filter(r=>r?.house&&!r.house.offer).length,offers=rows.filter(r=>r?.warning).length;
    const parts=[envelopes.length+' buildable outlines',pending+' need yard review'];
    if(models.length)parts.push(houses+' house preview'+(houses===1?'':'s'),offers+' with a placement to review');
    else parts.push('Add a model in House types to see placements');
    if(phase==='error')parts.push('Overview calculation interrupted. Reopen the community to retry.');
    else if(phase!=='done')parts.push(phase==='houses'||phase==='fit'?'Checking house sizes…':'Reading yard edges…');
    progress.textContent=parts.join(' · ');
  }
  function draw(l,i,unit,visible,detail,path,element) {
    const row=rows[i];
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
    if(h){
      const color=h.offer?'#a96512':modelColors.get(h.id)||'#185f93';
      const box=element('polygon',{points:h.points,fill:color,'fill-opacity':h.offer ? .06 : .29,stroke:color,'stroke-width':thin,
        ...(h.offer?{'stroke-dasharray':dash}:{}),'data-overview-house':l.name});
      const title=document.createElementNS('http://www.w3.org/2000/svg','title');
      title.textContent=l.name+' · '+h.label+' · '+h.width+' × '+h.depth+' ft';box.append(title);
    }
    if(row.warning){
      const [x,y]=l.points[0];
      element('circle',{cx:x,cy:y,r:2.3*unit,fill:'#a96512',stroke:'white','stroke-width':.6*unit,'data-placement-warning':l.name});
    }
  }
  return {update,draw,stop,row:i=>rows[i]};
}
