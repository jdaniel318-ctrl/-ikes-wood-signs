import {frontDirection,rect,edgeNames} from './takeoff-setbacks.mjs?v=lotgauge13';
import {mark,propertyMeasures} from './takeoff-property-measures.mjs?v=lotgauge13';

const amber='#904800',blue='#136289';
const points=ring=>ring.map(p=>p.join(',')).join(' ');
const yardName=role=>role==='Side street'?'Street side':role;
function feetText(feet){
  const feetShown=Math.max(0,feet),rounded=Number(feetShown.toFixed(2));
  const threshold=[.5,.6,1].find(v=>v===rounded&&Math.abs(v-feetShown)>1e-10);
  return (threshold?(feetShown<threshold?'under ':'over '):'')+rounded.toFixed(2)+' ft';
}

export function lotNotes(lot,row){
  if(!row)return [];
  const notes=[...(row.notes||[])];
  if(row.issue || !row.rings.length){
    notes.push({key:'outline',kind:'boundary',title:'Lot boundary and setbacks',
      detail:row.issue||'No buildable area was found with these setbacks.'});
  }
  if(lot.needsPlanReview && row.proposal?.uncertain){
    notes.push({key:'yards',kind:'yards',title:'Yard assignments',detail:row.proposal.reason,roles:row.proposal.reviewRoles});
  }else if(lot.needsPlanReview && !row.proposal && !row.issue){
    notes.push({key:'yards',kind:'yards',title:'Yard assignments',detail:'Check the traced property edges and assigned yards.',
      roles:[...new Set(lot.roles)]});
  }
  return notes;
}

export function notePanel(panel,repaint){
  const list=panel.querySelector('ul'),caption=panel.querySelector('[data-note-caption]');
  let currentLot,items=[],activeKey=null,signature='';
  function selected(){return items.find(n=>n.key===activeKey);}
  function render(){
    const note=selected();
    for(const button of list.querySelectorAll('button'))button.setAttribute('aria-pressed',String(button.dataset.key===activeKey));
    caption.replaceChildren();
    if(!note)return;
    const description=document.createElement('span');
    const sentences=[];
    if(note.kind==='placement'||note.kind==='saved')sentences.push('Dashed amber shows '+note.title+'.');
    if(note.detail)sentences.push(note.detail);
    description.textContent=sentences.join(' ');caption.append(description);
    if(note.limits?.length){
      const ul=document.createElement('ol');ul.className='noteClearances';ul.setAttribute('aria-label','Extra clearance from the setback line');
      for(const [role,feet] of note.limits){
        const li=document.createElement('li');li.textContent=yardName(role)+' · '+feetText(feet)+' beyond setback';ul.append(li);
      }
      caption.append(ul);
    }
  }
  panel.addEventListener('toggle',repaint);
  function update(lot,notes){
    if(currentLot!==lot){currentLot=lot;panel.open=false;activeKey=null;signature='';}
    const key=JSON.stringify(notes);panel.hidden=!notes.length;
    if(key===signature)return;
    signature=key;items=notes;if(!selected())activeKey=items[0]?.key;
    panel.querySelector('summary').textContent='Yard and placement notes ('+items.length+')';
    list.replaceChildren(...items.map(note=>{
      const el=document.createElement('li'),button=document.createElement('button');
      button.type='button';button.dataset.key=note.key;button.setAttribute('aria-controls','marks');
      button.textContent=[note.title,note.state].filter(Boolean).join(' · ');
      button.onclick=()=>{activeKey=note.key;render();repaint();};
      el.append(button);return el;
    }));
    render();
  }
  return {update,active:()=>panel.open&&!panel.hidden?selected():null};
}

function dot(layer,at,r,fill,unit){
  mark(layer,'circle',{cx:at[0],cy:at[1],r:r*unit,fill,stroke:'#fffdf4','stroke-width':unit});
}
function line(layer,a,b,color,width,dash){
  mark(layer,'line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],stroke:color,'stroke-width':width,
    ...(dash?{'stroke-dasharray':dash}:{})});
}
function yardOverlay(layer,lot,note,unit){
  const primary=new Set(frontDirection(lot).indices),labels=new Map();
  const wanted=new Set(note.roles||[]);
  lot.points.forEach((p,i)=>{
    const role=lot.roles[i];
    if(!wanted.has(role))return;
    const q=lot.points[(i+1)%lot.points.length],len=Math.hypot(q[0]-p[0],q[1]-p[1]);
    const isFront=role==='front'&&primary.has(i),color=isFront?blue:amber;
    const name=isFront?'Front':role==='front'?'Other frontage':yardName(edgeNames[role]||'Unassigned');
    line(layer,p,q,'white',5*unit);
    line(layer,p,q,color,3*unit,isFront?null:[6*unit,2*unit].join(' '));
    if(!labels.has(name)||len>labels.get(name).len)labels.set(name,{p:[(p[0]+q[0])/2,(p[1]+q[1])/2],color,len});
  });
  if(lot.apex!=null){
    const p=lot.points[lot.apex];dot(layer,p,4,amber,unit);labels.set('Rear tip',{p,color:amber});
  }
  for(const [name,{p,color}] of labels)mark(layer,'text',{x:p[0],y:p[1]-4*unit,'text-anchor':'middle','font-size':12*unit,
    fill:color,stroke:'white','stroke-width':3*unit,'paint-order':'stroke','data-note-yard':name},name);
}
// The rear-tip setback is parallel to the front chord and passes in front of the tip.
function tipWitness(lot,box){
  const {chord,origin}=frontDirection(lot),tip=lot.points[lot.apex];
  let nx=-chord[1],ny=chord[0];
  if((origin[0]-tip[0])*nx+(origin[1]-tip[1])*ny<0){nx=-nx;ny=-ny;}
  const depth=p=>(p[0]-tip[0])*nx+(p[1]-tip[1])*ny;
  const at=box.reduce((best,p)=>depth(p)<depth(best)?p:best);
  return {b:at,a:[at[0]-depth(at)*nx,at[1]-depth(at)*ny]};
}

export function drawNote(parent,lot,note,scale,unit){
  const layer=mark(parent,'g',{'pointer-events':'none','data-note-visual':note.kind,'aria-label':note.title});
  if(note.kind==='yards'){yardOverlay(layer,lot,note,unit);return;}
  if(!note.home){
    mark(layer,'polygon',{points:points(lot.points),fill:amber,'fill-opacity':.045,stroke:amber,'stroke-width':2.5*unit,'stroke-dasharray':[7*unit,3*unit].join(' ')});
    if(lot.roles.includes('unset'))yardOverlay(layer,lot,{roles:['unset']},unit);
    return;
  }
  const box=rect(note.home,scale),attrs={points:points(box),'stroke-linejoin':'round'};
  mark(layer,'polygon',{...attrs,fill:'none',stroke:'white','stroke-opacity':.82,'stroke-width':3.8*unit});
  mark(layer,'polygon',{...attrs,fill:'#eaa040','fill-opacity':.09,stroke:amber,'stroke-width':2.3*unit,
    'stroke-dasharray':[7*unit,4*unit].join(' '),'data-note-home':note.title});
  if(!note.limits?.length)return;
  const measures=new Map(propertyMeasures(lot,note.home,scale).map(w=>[w.role,w])),used=[];
  if(lot.apex!=null)measures.set('Rear tip',tipWitness(lot,box));
  note.limits.forEach(([role,feet],i)=>{
    const w=measures.get(role);if(!w)return;
    const [x,y]=w.b,dx=w.a[0]-x,dy=w.a[1]-y,length=Math.hypot(dx,dy);
    const angle=length?Math.atan2(dy,dx):Math.atan2(y-note.home.center[1],x-note.home.center[0]);
    const nx=Math.cos(angle),ny=Math.sin(angle);
    const end=[x+nx*feet/scale,y+ny*feet/scale];
    const g=mark(layer,'g',{'data-note-limit':role,'data-setback-slack':feet,'aria-label':yardName(role)+' '+feetText(feet)+' beyond setback'});
    line(g,w.b,end,amber,2*unit);
    let pin;
    for(const shift of [0,1,-1,2,-2,3,-3]){
      pin=[end[0]+(18*nx-19*shift*ny)*unit,end[1]+(18*ny+19*shift*nx)*unit];
      if(used.every(([px,py])=>Math.hypot(pin[0]-px,pin[1]-py)>18*unit))break;
    }
    used.push(pin);line(g,end,pin,amber,unit);dot(g,end,2.6,amber,unit);dot(g,pin,8.3,amber,unit);
    mark(g,'text',{x:pin[0],y:pin[1],dy:'.34em',fill:'white','font-size':11.4*unit,'font-weight':700,'text-anchor':'middle'},i+1);
  });
}
