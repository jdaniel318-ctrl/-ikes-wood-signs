// Private irrigation picks are references into the latest fit run. Never save a
// takeoff, coordinates, or a customer decision as part of the production pick.
import {planIrrigation} from './takeoff-irrigation-model.mjs?v=r80a';
import {estimate} from './takeoff-mylot-math.mjs?v=r70';

const number=n=>Number.isFinite(n)?Math.round(n).toLocaleString('en-US'):'—';
const modelName=q=>[q.plan||'No house',q.foundation&&q.foundation!=='Unspecified'&&!q.plan?.includes(q.foundation)?q.foundation:''].filter(Boolean).join(' · ');
const hand=q=>[q.reverse?'Reverse':'Per plan',q.garage&&'Garage '+q.garage.toLowerCase(),q.porch?'With porch':'No porch'].filter(Boolean).join(' · ');
const rounded=(_,value)=>typeof value==='number'?+value.toFixed(5):value;
// Changes to the actual Lot quantities pick, the pose, or footprint dimensions
// restore the new upstream layout. Numeric yard inputs can change independently.
const baseId=(row,q)=>JSON.stringify([row.entryKey,q.plan,row.foundation,q.reverse,q.porch,q.kept,q.saved,q.source,row.t?.pose,
 row.model?.doorWidth,row.model?.parts.map(p=>[p.kind,p.x,p.y,p.w,p.d])],rounded);
const idFor=a=>JSON.stringify([a.key,!!a.reverse,!!a.porch]);
const same=(q,r)=>q.plan===r.plan&&q.foundation===r.foundation&&q.reverse===r.reverse&&q.porch===r.porch&&
 JSON.stringify([q.parts,q.drive,q.walks,q.boundary],rounded)===JSON.stringify([r.parts,r.drive,r.walks,r.boundary],rounded);

function measure(a,base){
 const c=a.candidate,t=c?.t,fit=t?.fit;
 if(!c?.usable||c.parcelLabel==='mismatch'||!fit?.fits||!fit.inLot||!Number.isFinite(fit.margin)||fit.margin< -1e-9||
    !['fits','tight','review'].includes(t.state)||t.access?.blocked||t.access?.hits?.length||a.status==='hold')return null;
 const q=estimate({...c,originLabel:'Irrigation override'},base.settings);
 if(q.status==='hold')return null;
 // A prior tight-fit sales approval does not suppress a production field check.
 return {...q,foundation:a.foundation,irrigationOverride:true};
}
export function irrigationHouses({project,rows,data,base,dialog,active,inputs,changed}){
 const store=project.lotIrrigationHomes;
 const saved=new Map(store?.version===1&&Array.isArray(store.lots)?store.lots.filter(r=>typeof r?.key==='string').map(r=>[r.key,r]):[]);
 const original=i=>({...base[i],foundation:rows[i].foundation||''});
 const choices=i=>data.irrigationOptions(i).map(a=>({a,id:idFor(a),q:measure(a,base[i])}));
 function resolve(i){
  const o=original(i),r=saved.get(rows[i].key);
  if(!r)return o;
  if(r.base!==baseId(rows[i],o))return {...o,irrigationNotice:true};
  const pick=choices(i).find(p=>p.id===r.choice);
  if(pick?.q)return pick.q;
  // A removed model or newly blocked placement cannot silently contribute
  // a different home's quantities. Require an explicit replacement or reset.
  return {...o,plan:pick?.a.plan||r.name||'Previous house',status:'hold',irrigationOverride:true,
   reverse:pick?.a.reverse??!!r.reverse,porch:pick?.a.porch??!!r.porch,garage:'',foundation:pick?.a.foundation||'',
   source:'Irrigation override',parts:[],drive:[],walks:[],houseSF:null,
   reason:'This irrigation house is unavailable. Use Change house to check the layout or return to Lot quantities.'};
 }
 let results;
 function edit(i,done,drawing,preview){
  if(!active()||!dialog?.open||!rows[i]||dialog.querySelector('.ih-picker[open]'))return;
  results??=base.map((_,i)=>resolve(i));
  const current=results[i],o=original(i),key=rows[i].key,record=saved.get(key);
  const options=choices(i),groups=new Map();
  for(const item of options){
   const k=item.a.key;
   if(!groups.has(k))groups.set(k,[]);
   groups.get(k).push(item);
  }
  const selected=options.find(p=>current.irrigationOverride?p.id===record?.choice:
   p.a.key===rows[i].entryKey&&p.q&&same(current,p.q));
  const picker=document.createElement('dialog');
  picker.className='ih-picker';
  picker.setAttribute('aria-labelledby','ih-title');
  picker.innerHTML='<header><h2 id="ih-title"></h2><button type="button" data-ih="cancel">Cancel</button></header>'+
   '<div class="ih-body"><section class="ih-visual"><div data-ih="image"></div><strong data-ih="caption"></strong></section>'+
   '<section class="ih-fields"><label>House &amp; foundation<select data-ih="home"></select></label>'+
   '<label>Placement<select data-ih="variant"></select></label>'+
   '<div data-ih="compare" class="ih-compare"></div>'+
   '<p data-ih="review" role="status"></p></section></div>'+
   '<p data-ih="privacy"></p>'+
   '<footer><button type="button" data-ih="reset">Use Lot quantities</button>'+
   '<button type="button" class="lq-primary" data-ih="save">Update irrigation</button></footer>';
  dialog.append(picker);
  const get=k=>picker.querySelector('[data-ih="'+k+'"]');
  const home=get('home'),variant=get('variant'),button=get('save'),reset=get('reset'),note=get('review');
  picker.oncancel=e=>{e.preventDefault();e.stopPropagation();picker.close();};
  const refresh=()=>{if(picker.open)render();};
  dialog.addEventListener?.('ir-prices-ready',refresh);
  picker.onclose=()=>{dialog.removeEventListener?.('ir-prices-ready',refresh);picker.remove();};
  get('cancel').onclick=()=>picker.close();
  picker.querySelector('h2').textContent='Change house · '+[o.name,o.code].filter(Boolean).join(' · ');
  get('privacy').textContent='Updates this lot’s irrigation and community costs. '+(o.kept?'Lot quantities and customer choice stay on '+modelName(o)+'.':'Lot quantities and sales choices stay unchanged.')+' A new footprint resets equipment locations.';
  reset.hidden=!record;
  reset.title='Use '+modelName(o)+(o.plan?' · '+hand(o):'');
  for(const [key,list] of groups){
   const label=modelName(list[0].a);
   home.add(new Option(label+(list.some(it=>it.q)?'':' · Unavailable'),key));
  }
  if(selected)home.value=selected.a.key;
  function plan(q){
   if(!q||q.status==='hold')return null;
   try{return planIrrigation(q,inputs(i,q));}
   catch{return {error:'Check the yard, drive and house footprint.'};}
  }
  const prior=plan(current);
  let chosen;
  function render(){
   chosen=groups.get(home.value)?.find(opt=>opt.id===variant.value);
   const q=chosen?.q;
   const sameHouse=!!q&&same(q,current);
   const next=sameHouse?prior:plan(q);
   const img=get('image'),compare=get('compare');
   button.disabled=!q||sameHouse||!!next?.error;
   img.replaceChildren();compare.replaceChildren();
   get('caption').textContent='';
   note.classList.toggle('ih-warning',!!next?.error||q?.status!=='fit');
   if(!q){
    img.textContent='No usable placement';
    note.textContent=chosen?.a.reason||'Check this plan in Community fit before estimating.';
    return;
   }
   if(next?.error){
    img.textContent='Check layout';
    note.textContent=next.error;return;
   }
   if(drawing){
    const {view,artwork}=drawing(q,next,0,false);
    img.innerHTML='<svg viewBox="'+view.join(' ')+'" role="img" aria-label="Irrigation preview">'+artwork.replaceAll('ir-lot-edge','ih-lot-edge')+'</svg>';
   }
   get('caption').textContent=modelName(q)+' · '+(+next.coverage.toFixed(1))+'% sod reach';
   const costs=preview?.(next);
   for(const [label,before,after] of [
    ['Estimate','Current','Preview'],['Footprint (sf)',number(current.houseSF),number(q.houseSF)],
    ['Sod target (sf)',number(prior?.area),number(next.area)],
    ['Heads',number(prior?.heads?.length),number(next.heads.length)],
    ['Zones',number(prior?.zones?.length),number(next.zones.length)],
    ['Pipe (ft)',number(prior?.pipes?.reduce((a,b)=>a+b.length,0)),number(next.pipes.reduce((a,b)=>a+b.length,0))],...(costs?.rows||[])
   ]){
    const row=document.createElement('div');
    for(const s of [label,before,after]){
     const span=document.createElement('span');span.textContent=s;row.append(span);
    }
    compare.append(row);
   }
   note.textContent=q.status==='review'?'Review · '+(q.reason||'Confirm the layout in the field.'):
    sameHouse?'Current irrigation layout.':'The selected house meets the entered setbacks.';
   if(!sameHouse&&costs?.message)note.textContent=costs.message+' '+note.textContent;
  }
  function changeHouse(first){
   variant.replaceChildren();
   const list=groups.get(home.value)||[];
   for(const {a,id,q} of list){
    const v=q||{...a,garage:a.garage?.replace(/^garage\s*/i,'')};
    variant.add(new Option(hand(v)+(q?'':' · Unavailable'),id));
   }
   const match=first&&selected||list.find(p=>p.q&&p.q.reverse===current.reverse&&p.q.porch===current.porch)||list.find(p=>p.q);
   if(match)variant.value=match.id;
   home.disabled=!groups.size;variant.disabled=!list.length;
   render();
  }
  function apply(revert){
   if(!picker.open||!active()||!dialog.open||(!revert&&button.disabled))return;
   let next=o;
   if(!revert){
    const fresh=choices(i).find(p=>p.id===chosen?.id);
    if(!fresh?.q||!same(fresh.q,chosen.q)){
     note.classList.add('ih-warning');note.textContent='Layout changed. Reopen this lot to refresh the estimate.';button.disabled=true;return;
    }
    next=fresh.q;
   }
   if(revert||same(next,o)){
    saved.delete(key);next=o;
   }else saved.set(key,{key,base:baseId(rows[i],o),choice:chosen.id,name:next.plan,reverse:next.reverse,porch:next.porch});
   if(saved.size)project.lotIrrigationHomes={version:1,lots:[...saved.values()]};
   else delete project.lotIrrigationHomes;
   results[i]=next;
   picker.close();changed();done();
  }
  home.onchange=()=>changeHouse(false);variant.onchange=render;
  reset.onclick=()=>apply(true);button.onclick=()=>apply(false);
  changeHouse(true);picker.showModal();
 }
 return {resolve,get results(){return results??=base.map((_,i)=>resolve(i));},edit};
}
