import {lotPlan} from './takeoff-lot-plan.mjs?v=r71a';

// One approved placement per customer document. Build only the vector lot
// plan. No draft artwork, underlying foundation sheets or attachments.
const plain=value=>String(value??'').normalize('NFC')
 .replace(/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/gu,' ').replace(/\s+/g,' ').trim();
const polygon=p=>Array.isArray(p)&&p.length>=3&&p.every(xy=>Array.isArray(xy)&&xy.length>=2&&Number.isFinite(xy[0])&&Number.isFinite(xy[1]));
const pine='#173f38',muted='#4c665e',paper='#fbfaf6',rule='#c8d6cf';
const lines=new Set(['Front','Left','Right','Rear','Street side','Side','Rear tip']);

function handout({project,lot,items}){
 if(!Array.isArray(items)||items.length!==1||!Array.isArray(items[0]?.previews)||items[0].previews.length!==1)
  throw Error('Choose one home and one placement first.');
 const [home]=items,[p]=home.previews;
 const names=[project,lot,home.name].map(plain);
 if(!names[1]||!names[2]||names.some(n=>n.length>200||/(?:sq(?:uare)?\.?\s*(?:ft|feet|foot)\b|ft\s*(?:²|\^?2)|\d\s*s\.?\s*f\b|\$\s*\d)/i.test(n)))
  throw Error('Check the community, lot and home names before exporting.');
 if(!polygon(p?.outline)||!polygon(p.drivePath)||!Array.isArray(p.parts)||p.parts.filter(part=>part?.kind==='body').length!==1||p.parts.filter(part=>part?.kind==='garage').length!==1||
    !p.parts.every(part=>polygon(part?.points))||p.porch!==p.parts.some(part=>part.kind==='porch'))
  throw Error('Check the selected placement before exporting.');
 if(p.parts.some(s=>!['garage','body','extra','porch'].includes(s.kind)||
  s.kind==='extra'&&!['enclosed','covered','patio','entry'].includes(s.finish)))throw Error('Check drawing details first.');
 const preview={outline:p.outline,parts:p.parts.map(({kind,points,finish})=>kind==='extra'?{kind,points,finish}:{kind,points}),drivePath:p.drivePath,
  walks:p.walks||[],sidewalks:p.sidewalks||[],curbs:p.curbs||[],porch:p.porch};
 const distances=Array.isArray(p.distances)?p.distances
  .filter(d=>lines.has(d?.label)&&Number.isFinite(d.feet)&&d.feet>=0)
  .slice(0,4).map(d=>({label:d.label,feet:d.feet,segment:d.segment})):[];
 return {names,preview,distances};
}

export async function approvedPDF(input){
 const {names:[community,lot,name],preview,distances}=handout(input);
 const {default:P}=await import('./takeoff-pdf-writer.mjs');
 const doc=await P.PDFDocument.create(),W=612,H=792,pad=36,end=W-pad;
 doc.setTitle('AcornDoor | Home placement');
 doc.setCreator('AcornDoor');doc.setProducer('AcornDoor');
 const page=doc.addPage([W,H]);
 const regular=await doc.embedFont(P.StandardFonts.Helvetica);
 const bold=await doc.embedFont(P.StandardFonts.HelveticaBold);
 const display=await doc.embedFont(P.StandardFonts.TimesRoman);
 const colors=new Map(),color=hex=>{
  if(!colors.has(hex))colors.set(hex,P.rgb(...hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255)));
  return colors.get(hex);
 };
 function stroke(x,y,r,b,c,width=.75){
  page.drawLine({start:{x,y:H-y},end:{x:r,y:H-b},color:color(c),thickness:width,lineCap:P.LineCapStyle.Round});
 }
 function rounded(x,y,w,h,r){
  const l=x,t=H-y,b=t-h,z=x+w,k=.55228475*r;
  return [P.moveTo(l+r,t),P.lineTo(z-r,t),P.appendBezierCurve(z-r+k,t,z,t-r+k,z,t-r),
   P.lineTo(z,b+r),P.appendBezierCurve(z,b+r-k,z-r+k,b,z-r,b),P.lineTo(l+r,b),
   P.appendBezierCurve(l+r-k,b,l,b+r-k,l,b+r),P.lineTo(l,t-r),P.appendBezierCurve(l,t-r+k,l+r-k,t,l+r,t),P.closePath()];
 }
 async function text(x,y,s,font,size,max,align='left',c=pine){
  if(!s)return;
  const left=w=>align==='center'?x-w/2:align==='right'?x-w:x;
  let width=Infinity;
  try{width=font.widthOfTextAtSize(s,size);}catch{/* Unsupported font character. */}
  if(width*10/size>max){
   // Render names with uncommon characters or a long title at print resolution.
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
   const k=4,style=()=> (font===bold?'bold ':'')+(size*k)+'px '+(font===display?'Georgia, serif':'Arial, sans-serif');
   try{
    ctx.font=style();
    size=Math.max(10,Math.min(size,size*(max-2)*k/ctx.measureText(s).width));
    ctx.font=style();
    const w=Math.min(max-2,ctx.measureText(s).width/k);
    canvas.width=Math.ceil((w+2)*k);canvas.height=Math.ceil(size*1.65*k);
    ctx.font=style();ctx.fillStyle=c;ctx.fillText(s,k,size*1.15*k,w*k);
    const img=await doc.embedPng(canvas.toDataURL('image/png'));
    page.drawImage(img,{x:left(w)-1,y:H-y+size*1.15-img.height/k,width:img.width/k,height:img.height/k});
    return;
   }finally{canvas.width=canvas.height=1;}
  }
  if(width>max){size*=max/width;width=max;}
  page.drawText(s,{x:left(width),y:H-y,size,font,color:color(c)});
 }

 page.drawRectangle({x:0,y:0,width:W,height:H,color:color(paper)});
 page.pushOperators(P.pushGraphicsState(),P.setFillingColor(color(pine)),...rounded(pad,31,28,28,7),P.fill(),P.popGraphicsState());
 stroke(42.5,52,47.5,38,paper,1.9);stroke(47.5,38,52.5,38,paper,1.9);
 stroke(52.5,38,57.5,52,paper,1.9);stroke(45,47,55,47,paper,1.9);
 await text(73,51,'AcornDoor',bold,17,115);
 await text(end,50,community,bold,16,360,'right');
 stroke(pad,71,end,71,rule);
 await text(pad,124,name,display,53,360);
 await text(end,121,lot,bold,22,160,'right');
 await text(pad,149,'Lot plan',bold,14,360,'left',muted);
 const cx=k=>{const xs=preview.parts.find(p=>p.kind===k).points.map(pt=>pt[0]);return (Math.min(...xs)+Math.max(...xs))/2;};
 const delta=cx('garage')-cx('body');
 if(Math.abs(delta)>.01)await text(end,149,delta>0?'Garage on the right':'Garage on the left',regular,12,235,'right',muted);
 await lotPlan({P,page,preview,distances,text,regular,bold,stroke,color,rounded});
 return new Blob([await doc.save()],{type:'application/pdf'});
}
