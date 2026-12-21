// An illustrative site model in the same local frame as the fitted outline.
// Only the lot, fitted parts and paths come from plan geometry. The raised
// shapes, roof pitches, colors and plantings are decorative.
let serial=0;
const valid=(a,n=3)=>Array.isArray(a)&&a.length>=n&&a.every(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]));
const round=n=>+n.toFixed(2);
const pts=p=>p.map(q=>q.map(round).join(',')).join(' ');
const box=p=>{
 let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
 for(const [x,y] of p){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}
 return {l,r,t,b,w:r-l,d:b-t,x:(l+r)/2,y:(t+b)/2};
};
const corners=(l,t,r,b,h=0)=>[[l,t,h],[r,t,h],[r,b,h],[l,b,h]];
function inside([x,y],p){
 let hit=false;
 for(let i=0,j=p.length-1;i<p.length;j=i++){
  const [a,b]=p[i],[c,d]=p[j];
  if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)hit=!hit;
 }
 return hit;
}
function distance([x,y],p){
 let best=Infinity;
 for(let i=0,j=p.length-1;i<p.length;j=i++){
  const [a,b]=p[i],h=p[j][0]-a,v=p[j][1]-b;
  const t=Math.min(1,Math.max(0,((x-a)*h+(y-b)*v)/(h*h+v*v||1)));
  best=Math.min(best,Math.hypot(a+t*h-x,b+t*v-y));
 }
 return best;
}
const xml=(p,color,stroke,w=.6,open=false,extra='')=>`<${open?'polyline':'polygon'} points="${pts(p)}" fill="${color}"${stroke?' stroke="'+stroke+'" stroke-width="'+round(w)+'"':''}${extra}/>`;
const dot=(x,y,r,c)=>`<circle cx="${round(x)}" cy="${round(y)}" r="${round(r)}" fill="${c}"/>`;
const shift=(x,y,s=1)=>`translate(${round(x)} ${round(y)}) scale(${round(s)})`;
// Only the builder's classification can make a projection a room or a roof.
// A missing or unsupported finish stays an outline during internal review.
const finishes=new Set(['entry','patio','enclosed','covered']);
export function homeArt(item){
 if(!valid(item?.outline))return '';
 const land=item.outline,parts=(item.parts||[]).filter(a=>valid(a.points)).map(a=>({...box(a.points),kind:a.kind,points:a.points,
  finish:a.kind==='extra'&&finishes.has(a.finish)?a.finish:null}));
 const main=parts.find(p=>p.kind==='body'),garage=parts.find(p=>p.kind==='garage');
 if(!main)return '';
 const flat=parts.filter(p=>p.kind==='extra'&&p.finish!=='enclosed'&&p.finish!=='covered');
 const solid=parts.filter(p=>!flat.includes(p));
 const drive=valid(item.drivePath)?item.drivePath:[],walks=(item.walks||[]).filter(a=>valid(a)),sidewalks=(item.sidewalks||[]).filter(a=>valid(a));
 const prefix='hs'+(++serial)+'-',url=n=>'url(#'+prefix+n+')';
 // Look down a little farther when the roof would hide a rear patio.
 // Do not displace or enlarge the paving to make it visible.
 const rearDepth=Math.min(...flat.filter(p=>p.t<main.t-.01).map(p=>Math.min(p.d,main.t-p.t)));
 const yaw=.47,pitch=Math.min(.94,Math.max(.72,1/Math.hypot(1,rearDepth/17))),co=Math.cos(yaw),si=Math.sin(yaw),rise=Math.sqrt(1-pitch*pitch);
 const project=([x,y,z=0])=>[co*x-si*y,pitch*(si*x+co*y)-z*rise];
 // Keep raised edges in frame even for a tight rear corner. Street context
 // can extend beyond the parcel for blocks, so it never sets the zoom.
 const raised=parts.flatMap(a=>corners(a.l-1,a.t-1,a.r+1,a.b+1,11).concat([[a.x,a.t,19]]));
 const frame=box(land.concat(drive,walks.flat(),raised).map(project));
 const k=Math.min(638/frame.w,523/frame.d,12);
 if(!Number.isFinite(k)||k<=0)return '';
 const at=p=>{const [x,y]=project(p);return [354+(x-frame.x)*k,298+(y-frame.y)*k];};
 const face=(p,...args)=>xml(p.map(at),...args);
 const line=(p,c,w,extra)=>face(p,'none',c,w,true,extra);
 const shade=(p,dx,dy,z=0)=>face(p.map(([x,y])=>[x+dx,y+dy,z]),'#264c47');
 let seed=8943;
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const gradients=[
  ['soil','#bfb394','#897e6d'],['grass','#d4e6ae','#85b68d'],['paver','#fff9e8','#d9d4c8'],
  ['wall','#fffaf0','#f4e6d0'],['side','#dedacd','#b4bdb9'],['slate','#5e7992','#394e6a'],
  ['dark','#425c71','#273d55'],['light','#92a9b4','#677d92'],['amber','#edc591','#c38d65'],
  ['cedar','#d7a071','#a56749'],['honey','#ffe1a0','#d69e6d']
 ];
 let defs=gradients.map(([name,a,b])=>`<linearGradient id="${prefix+name}" x1="0" y1="0" x2=".85" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`).join('');
 defs+=`<filter id="${prefix}soft" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="9"/></filter><filter id="${prefix}blur" x="-25%" y="-25%" width="150%" height="150%"><feGaussianBlur stdDeviation="2.5"/></filter>
 <clipPath id="${prefix}site">${face(land,'white')}</clipPath>
 <pattern id="${prefix}lawn" patternUnits="userSpaceOnUse" width="48" height="70" patternTransform="rotate(${round(Math.atan2(si*pitch,co)*180/Math.PI)})">
 <rect width="24" height="70" fill="#f0f5c3" opacity=".11"/>${Array.from({length:32},()=>dot(rand()*48,rand()*70,rand()*.8+.2,rand()>.5?'#ffffff40':'#46874836')).join('')}</pattern>
 <pattern id="${prefix}tiles" patternUnits="userSpaceOnUse" width="16" height="9" patternTransform="rotate(-54)"><path d="M0 0H16M0 4.5H16M7 0V4.5M14 4.5V9" fill="none" stroke="#192e47" opacity=".24" stroke-width=".7"/></pattern>`;
 let out=`<rect width="720" height="620" fill="#f1f5ec"/><g opacity=".23" filter="${url('soft')}" transform="translate(9 22)">${face(land,'#344d49')}</g>`;
 // A cut-paper edge separates the fitted property from its surroundings.
 out+=`<g transform="translate(0 11)">${face(land,url('soil'),'#766f59',1)}</g><g transform="translate(0 6)">${face(land,'#b0a688','#d0c3a3',3)}</g><g transform="translate(0 3)">${face(land,'#719676','#719676',2)}</g>`;
 out+=face(land,url('grass'),'#719977',1.5)+face(land,url('lawn'),'#e7f1d2',1.5);
 const clip=`<g clip-path="${url('site')}">`;
 out+=clip;
 for(const p of sidewalks)out+=face(p,'#ebeadb','#a2ae9f',1.5);
 out+='</g>';
 for(const p of [drive,...walks])if(p.length)out+=`<g opacity=".31" transform="translate(1 3)">${face(p,'#667e6a','#667e6a',1.5)}</g>`;
 for(const p of walks)out+=face(p,'#f8f3df','#acafa3',1.2);
 for(const p of walks)out+=face(p,'#f8f3df','#f8f3df',.7);
 if(drive.length){
  out+=face(drive,url('paver'),'#a7aea1',1.25)+face(drive,'none','#fffef2',.8);
  const d=box(drive);
  defs+=`<clipPath id="${prefix}drive">${face(drive,'white')}</clipPath>`;
  out+=`<g clip-path="${url('drive')}">`;
  out+=line([[d.x,d.t],[d.x,d.b]],'#b6bbaf',.85);
  for(let i=1;i<12&&d.t+i*8<d.b;i++)out+=line([[d.l,d.t+i*8],[d.r,d.t+i*8]],'#b6bbaf',.85);
  out+='</g>';
 }

 // Layered canopy symbols keep the PDF rasterization light even on iPad.
 const palettes=[['#325e4d','#4a805f','#6f9f69','#99bd74'],['#315c50','#559074','#77aa80','#a1c684'],['#5c7950','#83a756','#adc862','#cdda7c'],['#426e59','#659467','#8fba71','#b9d989']];
 palettes.forEach(([dark,mid,light,shine],i)=>{
  let tree=dot(0,.08,.89,dark);
  for(let j=0;j<13;j++){
   const a=j*2*Math.PI/13,x=.69*Math.cos(a),y=.69*Math.sin(a),r=.22+.12*rand();
   tree+=dot(x,y,r,dark)+dot(x-.05,y-.1,r*.93,x+y>.45?mid:light);
  }
  tree+=dot(-.1,-.15,.69,mid);
  for(let j=0;j<16;j++){
   const a=j*2.4,x=(.58-.03*j)*Math.cos(a)-.12,y=(.58-.03*j)*Math.sin(a)-.14;
   tree+=dot(x,y,.2+rand()*.08,x+y>.24?mid:light)+dot(x-.07,y-.12,.08+rand()*.085,x+y>.1?light:shine);
  }
  defs+=`<g id="${prefix}tree${i}">${tree}</g>`;
 });
 // Do not place a canopy across the roof or paths. Shadows stay on the site.
 const occupied=parts.map(a=>a.points).concat(walks,sidewalks,drive.length?[drive]:[]);
 const bases=parts.flatMap(p=>p.points.map(([x,y])=>at([x,y,12])).concat(p.points.map(at)));
 const roof=box(bases);
 const trees=[],shrubs=[];
 function plant(x,y,r,small=false){
  const p=[x,y];
  if(!inside(p,land)||distance(p,land)<r*.73||occupied.some(poly=>inside(p,poly)||distance(p,poly)<r+.3))return;
  if([...trees,...shrubs].some(b=>Math.hypot(x-b.x,y-b.y)<(r+b.r)*(small ? .72 : .87)))return;
  const h=r*(small ? .18 : 1.03),top=at([x,y,h]),w=k*r;
  if(small&&trees.some(b=>Math.hypot(top[0]-b.top[0],top[1]-b.top[1])<(b.r+r*.3)*k))return;
  if(!small&&top[0]+w>roof.l&&top[0]-w<roof.r&&top[1]+w>roof.t-6&&top[1]-w<roof.b+5)return;
  if(top[0]-w<6||top[0]+w>714||top[1]-w<6||top[1]+w>607)return;
  (small?shrubs:trees).push({x,y,r,h,top,c:Math.floor(rand()*palettes.length)});
 }
 const lawn=box(land);
 // Sample near the perimeter, leaving the center of the backyard open.
 for(let i=0;i<180&&trees.length<8;i++){
  const x=lawn.l+rand()*lawn.w,y=lawn.t+rand()*lawn.d,r=3.8+rand()*3.3;
  if(distance([x,y],land)<r+5)plant(x,y,r);
 }
 for(const a of parts.filter(a=>a.kind==='body')){
  for(const side of [a.l-2.3,a.r+2.3])for(let i=0;i<10&&a.b-i*3.2>a.t;i++)if(i<3||i>5)plant(side,a.b-i*3.2,1.35+rand()*.72,true);
  for(let i=0;i<20&&a.l+i*3<a.r;i++)plant(a.l+i*3,a.b+2.5,1.35+rand()*.8,true);
 }
 for(const t of trees)for(let i=0;i<4;i++){
  const a=rand()*Math.PI*2;
  plant(t.x+(t.r+1.7)*Math.cos(a),t.y+(t.r+1.7)*Math.sin(a),1.2+rand()*1.45,true);
 }
 const plants=shrubs.concat(trees);
 out+=clip+`<g fill="#234939" opacity=".25" filter="${url('blur')}">`;
 for(const {x,y,r,h} of plants){
  const [u,v]=at([x+h*.75,y+h*.42]);
  out+=`<ellipse cx="${round(u)}" cy="${round(v)}" rx="${round(r*k*1.2)}" ry="${round(r*k*.92)}"/>`;
 }
 for(const a of solid)out+=shade(a.points,6,1.5);
 out+='</g><g opacity=".28">';
 for(const a of solid)out+=shade(a.points,1.4,1.1);
 out+='</g></g>';
 const drawPlant=({x,y,r,h,c})=>{
  const [u,v]=at([x,y,h]);
  return (h>2?line([[x,y,0],[x,y,h]],'#7d6d4d',r*k*.18):'')+`<use xlink:href="#${prefix}tree${c}" transform="${shift(u,v,k*r)}"/>`;
 };
 const foreground=t=>t.y>main.b||t.x>main.r;
 for(const t of shrubs)if(!foreground(t))out+=drawPlant(t);
 for(const t of trees)out+=drawPlant(t);
 const entry=walks.map(box).sort((a,b)=>a.t-b.t)[0];
 // Visible front and side surfaces of the massing model.
 function walls(a,z){
  const {l,r,t,b}=a;
  const front=(x1,x2,h1,h2,c,s,w)=>face([[x1,b,h1],[x2,b,h1],[x2,b,h2],[x1,b,h2]],c,s,w);
  let str=face([[r,t],[r,b],[r,b,z],[r,t,z]],url('side'),'#7f8984',.9)+front(l,r,0,z,url('wall'),'#8c9185',.85);
  for(let h=.9;h<z;h+=1.4)str+=line([[r,t,h],[r,b,h],[l,b,h]],'#5d675f',.7,' opacity=".2"');
  str+=line([[l,b,0],[l,b,z]],'#fffdf2',1.5)+line([[r,b,0],[r,b,z]],'#fffdf2',2);
  str+=line([[l,b,z-.35],[r,b,z-.35],[r,t,z-.35]],'#92998d',1.5);
  if(a.kind==='body'){
   const dep=a.d/Math.max(1,Math.round(a.d/10));
   for(let y=t+dep*.5;y<b-.5;y+=dep){
    if(dep<5)break;
    if(solid.some(p=>p!==a&&p.r>r+.01&&p.l<=r+.01&&y>p.t-1.5&&y<p.b+1.5))continue;
    const glass=(h,w,c,s)=>face([[r,y-w,h],[r,y+w,h],[r,y+w,7],[r,y-w,7]],c,s,1.6);
    str+=glass(2.5,1.48,'#537084','#f5f4e8')+glass(4.4,1.18,'#99b6bb');
    str+=line([[r,y,2.6],[r,y,6.9]],'#e5e9da',.9)+line([[r,y-1.4,4.6],[r,y+1.4,4.6]],'#edf2e7',.8);
   }
   for(let x=l+4;x<r-2;x+=7.8){
    if(entry&&Math.abs(x-entry.x)<3.5||parts.some(p=>p!==a&&p.b>=b-.01&&x>p.l-2.2&&x<p.r+2.2))continue;
    str+=front(x-1.55,x+1.55,2,7,'#708f9d','#fffefd',1.9)+front(x-1.3,x+1.3,4.5,6.8,'#a6cad0');
    str+=line([[x,b,2.4],[x,b,7]],'#f9fbf3',.8)+line([[x-1.5,b,4.4],[x+1.5,b,4.4]],'#fffef5',1);
   }
  }else if(a.kind==='garage'){
   const w=Math.min(a.w*.45,drive.length?box(drive).w/2:8),x=a.x;
   str+=front(x-w,x+w,0,7.4,'#d8bf98','#fbf9ec',2.5);
   for(let i=0;i<4;i++)str+=line([[x-w,b,i*1.8],[x+w,b,i*1.8]],'#987c60',.9);
   for(let i=0;i<5;i++)str+=front(x-w+w*(i*.4+.04),x-w+w*(i*.4+.36),5.7,6.85,'#526773');
  }
  return str;
 }
 function cap(a,z,porch=false){
  const e=Math.min(.8,a.w*.1,a.d*.1),l=a.l-e,r=a.r+e,t=a.t-e,b=a.b+e;
  let s=face(corners(l,t,r,b,z-.48),'#2c475c','#f6eedc',2.6);
  const A=[l,t,z],B=[r,t,z],C=[r,b,z],D=[l,b,z];
  const f=Math.min(a.d*.33,a.w*.55),height=z+Math.min(9,a.w*.21,a.d*.23);
  const P=[a.x,t+f,height],Q=[a.x,b-f,height];
  const pitch=(ps,col)=>{
   s+=face(ps,url(col),'#2c455a',1.1);
   if(!porch)s+=face(ps,url('tiles'));
  };
  pitch([A,B,P],porch?'amber':'slate');pitch([A,P,Q,D],porch?'honey':'light');
  pitch([B,P,Q,C],porch?'cedar':'dark');pitch([D,Q,C],porch?'amber':'slate');
  s+=line([D,Q,P,B],'#e2ece9',1.4,' opacity=".58"')+line([Q,C],'#d5e2df',1.15,' opacity=".49"');
  return s;
 }


 function canopy(a,z){
  let s=face(corners(a.l,a.t,a.r,a.b,.3),url('amber'),'#af865a',1);
  const inset=Math.min(.35,a.w/4,a.d/4);
  for(const [x,y] of corners(a.l+inset,a.t+inset,a.r-inset,a.b-inset))
   s+=line([[x,y],[x,y,z]],'#a48d71',k*.8)+line([[x-.12,y],[x-.12,y,z]],'#fff7e4',k*.5);
  return s+cap(a,z,true);
 }
 function paving(a){
  if(!a.finish)return face(a.points,'none','#546877',2,false,' stroke-dasharray="4 3"');
  const {l,t,r,b,w,d}=a,z=a.finish==='entry' ? .55 : .12;
  let s=face([[l,b],[r,b],[r,t],[r,t,z],[r,b,z],[l,b,z]],'#b1a58c','#9f9d89',1);
  s+=face(corners(l,t,r,b,z),url('paver'),'#fdfbf1',1.35);
  if(a.finish==='entry'){
   const step=b-Math.min(.8,d*.45);
   return s+line([[l,step,z],[r,step,z]],'#b7b3a7',.85);
  }
  // Patio control joints stop at the actual slab edges.
  const nx=Math.min(24,Math.round(w/4)),ny=Math.min(24,Math.round(d/4));
  for(let i=1;i<nx;i++){
   const x=l+i*w/nx;s+=line([[x,t,z],[x,b,z]],'#bcb5a8',.7);
  }
  for(let i=1;i<ny;i++){
   const y=t+i*d/ny;s+=line([[l,y,z],[r,y,z]],'#bcb5a8',.7);
  }
  return s;
 }
 // Ground first, then structures from far to near. Position controls
 // occlusion only, never whether a section has walls or a roof.
 for(const a of flat)out+=paving(a);
 const extensions=solid.filter(p=>p.kind==='porch'||p.kind==='extra')
  .sort((a,b)=>si*(a.x-b.x)+co*(a.y-b.y));
 const behind=a=>a.b<=main.t+.01||a.r<=main.l+.01||
  (a.t<main.t-.01&&a.r<=main.r+.01&&a.b<=main.b+.01);
 const addition=a=>a.kind==='porch'||a.finish==='covered'?canopy(a,8.8):walls(a,10)+cap(a,10);
 for(const a of extensions)if(behind(a))out+=addition(a);
 out+=walls(main,10);
 if(entry){
  const x=entry.x,y=main.b;
  out+=face([[x-1.65,y],[x+1.65,y],[x+1.65,y,7],[x-1.65,y,7]],'#a56749','#fffced',2.2);
  out+=face([[x-1.1,y,4],[x+1.1,y,4],[x+1.1,y,6.35],[x-1.1,y,6.35]],'#495969');
 }
 out+=cap(main,10);
 for(const a of extensions)if(!behind(a))out+=addition(a);
 if(garage){
  const a=garage,z=9.3,t=Math.max(a.t,Math.min(a.b-.05,main.b)),y=a.b+.9;
  out+=walls({...a,t},z);
  const l=a.l-.75,r=a.r+.75,h=z+Math.min(5,a.w*.23);
  const peak=[a.x,y,h],ridge=[a.x,Math.max(a.t,t-(h-10)*2),h];
  const L=[l,y,z],R=[r,y,z];
  out+=face([L,peak,R],url('wall'),'#e6e4d3',1.6);
  const left=[L,peak,ridge,[l,t,z]],right=[peak,R,[r,t,z],ridge];
  out+=face(left,url('light'),'#2b4559',1.2)+face(left,url('tiles'));
  out+=face(right,url('dark'),'#2b4559',1.2)+face(right,url('tiles'));
  out+=line([peak,ridge],'#dae1de',1.3)+line([L,peak,R],'#fffdf2',2.5);
  const [cx,cy]=at([a.x,y,z+(h-z)*.38]);
  out+=dot(cx,cy,k*.85,'#ded4bc')+dot(cx,cy,k*.6,'#53697a');
 }
 for(const a of shrubs)if(foreground(a))out+=drawPlant(a);
 return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="720" height="620" viewBox="0 0 720 620" stroke-linejoin="round" stroke-linecap="round" stroke="none" fill="none"><defs>${defs}</defs>${out}</svg>`;
}
