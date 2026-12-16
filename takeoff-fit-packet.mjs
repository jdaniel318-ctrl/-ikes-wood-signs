import PDF from './takeoff-pdf-writer.mjs';
import {contours,rect,frontClearance} from './takeoff-setbacks.mjs?v=lotgauge13';
import {resolveChoice,size,choiceTitle,largestLabel,largestClear,clearanceSummary} from './takeoff-fit-models.mjs?v=lotgauge13';
const {rgb,PDFDocument,StandardFonts,pushGraphicsState,popGraphicsState,rectangle,clip,endPath,concatTransformationMatrix}=PDF;
const color=hex=>rgb(...hex.match(/../g).map(n=>parseInt(n,16)/255));
const ink=color('17352f'),sub=color('445c54'),green=color('00873d'),blue=color('175b91'),amber=color('8a460c'),line=color('c5d2c8'),white=rgb(1,1,1);
const yieldFrame=()=>new Promise(resolve=>setTimeout(resolve,0));
const round=n=>Number(n.toFixed(1));
function fitView(points,x,y,w,h){
 const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
 const xmin=Math.min(...xs),xmax=Math.max(...xs),ymin=Math.min(...ys),ymax=Math.max(...ys);
 const k=Math.min(w/Math.max(.01,xmax-xmin),h/Math.max(.01,ymax-ymin))*.80;
 return {k,ox:x+w/2-(xmin+xmax)/2*k,oy:y+h/2+(ymin+ymax)/2*k};
}
function polygon(page,points,view,options){
 if(!points.length)return;
 const d=points.map(([x,y],i)=>(i?'L':'M')+(x*view.k+view.ox).toFixed(3)+' '+(y*view.k-view.oy).toFixed(3)).join(' ')+' Z';
 page.drawSvgPath(d,{x:0,y:0,...options});
}
async function backdrop(doc,project,sheet,sourceDoc,cache){
 const key=sheet.source+'/'+sheet.page;if(cache.has(key))return cache.get(key);
 const src=project.sources[sheet.source],source=await sourceDoc(src);
 let bg;
 if(src.type==='pdf'){
  const page=await source.getPage(sheet.page),vp=page.getViewport({scale:1});
  try{
   const sourceKey='pdf/'+sheet.source;
   if(!cache.has(sourceKey))cache.set(sourceKey,await PDFDocument.load(src.data));
   const original=cache.get(sourceKey).getPage(sheet.page-1);
   if(page.getAnnotations&&(await page.getAnnotations({intent:'display'})).length)throw Error('Render visible annotations.');
   const [l,b,r,t]=vp.viewBox,embedded=await doc.embedPage(original,{left:l,bottom:b,right:r,top:t},[1,0,0,1,0,0]);
   await embedded.embed();
   bg={vector:embedded,transform:vp.transform};
  }catch{bg={rasterPage:page};}
 }else{
  let image;
  if(/^data:image\/png/i.test(src.data))image=await doc.embedPng(src.data);
  else if(/^data:image\/jpeg/i.test(src.data))image=await doc.embedJpg(src.data);
  else{
   const canvas=document.createElement('canvas');canvas.width=source.naturalWidth;canvas.height=source.naturalHeight;
   canvas.getContext('2d').drawImage(source,0,0);image=await doc.embedPng(canvas.toDataURL('image/png'));canvas.width=1;canvas.height=1;
  }
  bg={image,w:source.naturalWidth,h:source.naturalHeight};
 }
 cache.set(key,bg);return bg;
}
async function drawPlan(doc,page,bg,view,x,y,w,h){
 const {k,ox,oy}=view;
 page.pushOperators(pushGraphicsState(),rectangle(x,y,w,h),clip(),endPath());
 if(bg.vector){
  const [a,b,c,d,e,f]=bg.transform;
  page.pushOperators(concatTransformationMatrix(k*a,-k*b,k*c,-k*d,ox+k*e,oy-k*f));
  page.drawPage(bg.vector);
 }else if(bg.image){page.drawImage(bg.image,{x:ox,y:oy-bg.h*k,width:bg.w*k,height:bg.h*k});}
 else{
  const canvas=document.createElement('canvas'),pixelRatio=2;
  canvas.width=Math.ceil(w*pixelRatio);canvas.height=Math.ceil(h*pixelRatio);
  try{
   const viewport=bg.rasterPage.getViewport({scale:k*pixelRatio});
   await bg.rasterPage.render({canvasContext:canvas.getContext('2d'),viewport,transform:[1,0,0,1,(ox-x)*pixelRatio,(y+h-oy)*pixelRatio]}).promise;
   page.drawImage(await doc.embedJpg(canvas.toDataURL('image/jpeg',.92)),{x,y,width:w,height:h});
  }finally{canvas.width=1;canvas.height=1;}
 }
 page.pushOperators(popGraphicsState());
}
function lettering(doc,normal,bold,serif){
 const palette={normal,bold,serif},pending=[];
 function ascii(font,s){try{font.encodeText(s);return true;}catch{return false;}}
 function canvasFor(font,size){
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  ctx.font=(font===bold?'bold ':'')+size+'px '+(font===serif?'Georgia':'Arial');return {canvas,ctx};
 }
 function width(s,font,n){return ascii(font,s)?font.widthOfTextAtSize(s,n):canvasFor(font,n).ctx.measureText(s).width;}
 function wrap(s,font,n,max){
  const lines=[];let current='';
  for(const word of String(s).split(/\s+/)){
   if(!word)continue;
   if(current&&width(current+' '+word,font,n)>max){lines.push(current);current='';}
   if(width(word,font,n)>max){for(const ch of word){if(current&&width(current+ch,font,n)>max){lines.push(current);current='';}current+=ch;}}
   else current+=(current?' ':'')+word;
  }
  if(current)lines.push(current);return lines;
 }
 function text(page,s,x,y,n=10,style='normal',tone=ink){
  s=String(s);const font=palette[style];if(!s)return;
  if(ascii(font,s)){page.drawText(s,{x,y,size:n,font,color:tone});return;}
  const ratio=3,{canvas,ctx}=canvasFor(font,n*ratio),fontSpec=ctx.font;
  canvas.width=Math.ceil(ctx.measureText(s).width+3);canvas.height=Math.ceil(n*ratio*1.55);
  ctx.font=fontSpec;ctx.fillStyle='rgb('+[tone.red,tone.green,tone.blue].map(v=>Math.round(v*255)).join(',')+')';
  const baseline=n*ratio*1.15;ctx.fillText(s,0,baseline);
  const w=canvas.width/ratio,h=canvas.height/ratio;
  pending.push(doc.embedPng(canvas.toDataURL('image/png')).then(image=>page.drawImage(image,{x,y:y+baseline/ratio-h,width:w,height:h})));
 }
 return {text,wrap,pending};
}
export async function createPacket({project,rows,reviews,models,preferred='',manual=false,sourceDoc,progress=()=>{}}){
 if(!rows.length)throw Error('Add a traced lot before exporting.');
 const doc=await PDFDocument.create();
 doc.setTitle((project.name||'Community')+' | Lot fit');doc.setAuthor('Black Flag');
 const [normal,bold,serif]=await Promise.all([StandardFonts.Helvetica,StandardFonts.HelveticaBold,StandardFonts.TimesRoman].map(f=>doc.embedFont(f)));
 const {text,wrap,pending}=lettering(doc,normal,bold,serif),cache=new Map();
 for(const [index,row] of rows.entries()){
  progress(index+1,rows.length);if(index%3===0)await yieldFrame();
  const {lot,scale,sheetIndex}=row,sheet=project.sheets[sheetIndex],review=reviews[index],choice=resolveChoice(review,preferred,manual);
  const {drawing,explanation}=choice;
  const projectTitle=wrap(project.name||'Community',normal,10,585);
  const lotTitle=wrap(lot.name,serif,34,470);
  const heading=Math.max(0,lotTitle.length-1)*36+Math.max(0,projectTitle.length-1)*13;
  const modelBlocks=review.results.map(r=>({m:r,r,nameLines:wrap(r.label,bold,11,236),
   yardLines:r.home?wrap(clearanceSummary(r).split(' · ').slice(2).join(' · '),normal,9,245):[]
  })).sort((a,b)=>b.r.width*b.r.depth-a.r.width*a.r.depth);
  const fitTitle=wrap(review.reason?'Lot setup needs review':choiceTitle(choice),bold,15,705);
  const largest=largestClear(review);
  const qualifier=(lot.screeningNote?'Preliminary yard assignments · ':'')+(drawing?.id===largest?.id&&drawing?.status==='clear'?'Largest model that clears all buffers':largestLabel(review));
  const subTitle=wrap(review.reason?review.reason:qualifier,normal,10,705);
  const notes=wrap([lot.needsPlanReview?null:explanation,drawing?.status==='approved'?'Clearance exception approved for this placement.':null,lot.screeningNote?'Preliminary yards. '+lot.screeningNote:null,lot.note,review.reason].filter(Boolean).join(' '),normal,9,430);
  const rightHeight=modelBlocks.reduce((sum,b)=>sum+67+13*(b.nameLines.length-1)+11*Math.max(0,b.yardLines.length-1),0);
  const shown=drawing?wrap(drawing.label+'  /  '+size(drawing.home),bold,11,430):['No available footprint to show'];
  const headerH=96+heading+fitTitle.length*18+subTitle.length*13;
  const bodyH=Math.max(374,rightHeight+78);
  const noteSpace=73+44+shown.length*14+(notes.length&&drawing?13:0)+11*Math.max(0,notes.length-1);
  const pageHeight=Math.max(612,headerH+bodyH+76);
  const mapH=Math.min(410,bodyH-8,Math.max(240,pageHeight-headerH-noteSpace));
  const H=Math.max(pageHeight,headerH+mapH+noteSpace),page=doc.addPage([792,H]);
  const top=H-headerH,mapX=30,mapW=459,mapY=top-mapH;
  const drawLine=(x1,y1,x2,y2,c=line,thickness=.7)=>page.drawLine({start:{x:x1,y:y1},end:{x:x2,y:y2},color:c,thickness});
  let ty=H-25;
  for(const t of projectTitle){text(page,t,30,ty,10,'normal',sub);ty-=13;}
  text(page,'BLACK FLAG   /   LOT FIT',620,H-25,10,'bold',sub);ty-=26;
  for(const [i,t] of lotTitle.entries()){text(page,t,30,ty,34,'serif');ty-=i===lotTitle.length-1?23:36;}
  for(const t of fitTitle){text(page,t,30,ty,15,'bold',ink);ty-=18;}
  for(const t of subTitle){text(page,t,30,ty,10,'normal',sub);ty-=13;}
  const sheetLines=wrap(sheet.title,normal,10,225);for(const [i,t] of sheetLines.entries())text(page,t,520,H-63-i*11,10,'normal',sub);
  drawLine(30,top+5,762,top+5);
  const view=fitView(lot.points,mapX,mapY,mapW,mapH);
  const bg=await backdrop(doc,project,sheet,sourceDoc,cache);
  await drawPlan(doc,page,bg,view,mapX,mapY,mapW,mapH);
  page.drawRectangle({x:mapX,y:mapY,width:mapW,height:mapH,borderWidth:.65,borderColor:line});
  if(lot.needsPlanReview)polygon(page,lot.points,view,{borderColor:blue,borderWidth:1.3});
  if(scale&&!review.reason)for(const ring of contours(lot,scale))polygon(page,ring,view,{borderColor:green,borderWidth:1.6});
  if(drawing){
   const home=drawing.home,caption=size(home);
   polygon(page,rect(home,scale),view,{color:blue,opacity:.17,borderColor:blue,borderWidth:1.5});
   const fontSize=Math.min(9,.78*Math.min(home.width,home.depth)*view.k/scale/bold.widthOfTextAtSize(caption,1));
   const cx=view.ox+view.k*home.center[0],cy=view.oy-view.k*home.center[1];
   const width=bold.widthOfTextAtSize(caption,fontSize);
   page.drawRectangle({x:cx-width/2-1,y:cy-fontSize*.6,width:width+2,height:fontSize*1.2,color:white,opacity:.84});
   text(page,caption,cx-width/2,cy-fontSize*.33,fontSize,'bold',ink);
  }
  let labelY=mapY-18;
  drawLine(31,labelY+3,47,labelY+3,lot.needsPlanReview?blue:green,2);text(page,lot.needsPlanReview?'Outline for review':'Yard setback',52,labelY,9);
  if(drawing){drawLine(143,labelY+3,159,labelY+3,blue,2);text(page,'Shown footprint',164,labelY,9);}
  if(scale){
   const feet=[1,2,5,10,20,50,100,200,500,1000].filter(n=>n*view.k/scale<83).pop();
   if(feet){const w=feet*view.k/scale,x=482-w;drawLine(x,labelY+3,482,labelY+3,ink,1);
    for(const a of [x,482])drawLine(a,labelY,a,labelY+6,ink,1);
    text(page,feet+' ft',x,labelY-10,8,'normal',sub);}
  }
  labelY-=26;
  if(drawing){
   const turn=round(((drawing.home.angle-review.angle+540)%360)-180);
   const rotation=drawing.fromSaved?'Saved placement':turn?'Turned '+turn+'° from the primary frontage':'Aligned to the primary frontage';
   for(const t of wrap(rotation+' · '+frontClearance(drawing.frontMargin).label,bold,10,430)){
    text(page,t,30,labelY,10,'bold',drawing.status==='approved'?amber:ink);labelY-=13;
   }
  }
  for(const t of notes){text(page,t,30,labelY,9,'normal',sub);labelY-=11;}
  let y=top-20;
  text(page,'House types',512,y,23,'serif');y-=20;
  const count=review.results.filter(r=>r.status==='clear'||r.status==='approved').length;
  const pendingCount=review.results.filter(r=>r.status==='pending').length;
  text(page,review.reason?'Review lot setup':count+' of '+models.length+' available · '+pendingCount+' awaiting approval',513,y,10,'normal',sub);y-=12;
  for(const {m,r,nameLines,yardLines} of modelBlocks){
   drawLine(513,y,762,y);y-=15;
   for(const t of nameLines){text(page,t,513,y,11,'bold');y-=13;}
   text(page,size(m),513,y,10,'normal',sub);
   text(page,review.reason?'Review':r.status==='pending'?(r.kind==='deeper'?(r.declined?'Deeper option declined':'Deeper · approve first'):'Tight · approval required'):r.status==='approved'?'Approved on this lot':r.home?'Fits':'No placement found',612,y,10,'bold',r.status==='pending'||r.status==='approved'?amber:r.home?green:sub);y-=12;
   if(r.home){
    const tag=frontClearance(r.frontMargin);
    text(page,tag.label,513,y,10,'bold',tag.low||!tag.band?amber:ink);y-=13;
    for(const t of yardLines){text(page,t,513,y,9,'normal',sub);y-=11;}
   }
   y-=4;
  }
  const rules=lot.rules;
  const footer='Selected yards (ft)  ·  Front '+rules.front+'   /   Street side '+rules.street+'   /   Rear '+rules.rear+'   /   Sides '+rules.a+' and '+rules.b;
  drawLine(30,63,762,63);text(page,footer,30,49,9,'bold',sub);
  const search=project.allowSmallTurns!==false?'Search checks front alignment and turns up to 10° either way.':'Search checks front alignment.';
  text(page,search+' Extra clearances are measured from the buildable lines. Verify the plat, easements and house projections.',30,33,8,'normal',sub);
  text(page,'Front target 1 ft. At 6 in, warn. Below 6 in, beyond 1 ft, or under 1 ft extra on another yard requires approval.',30,17,8,'normal',sub);text(page,(index+1)+' / '+rows.length,716,17,9,'bold',sub);
 }
 if(rows.length>1){
  const ctx=doc.context,root=ctx.nextRef(),pages=doc.getPages(),refs=rows.map(()=>ctx.nextRef());
  rows.forEach((row,i)=>{
   const entry={Title:PDF.PDFHexString.fromText(row.lot.name),Parent:root,Dest:[pages[i].ref,'Fit']};
   if(i)entry.Prev=refs[i-1];if(i+1<rows.length)entry.Next=refs[i+1];
   ctx.assign(refs[i],ctx.obj(entry));
  });
  ctx.assign(root,ctx.obj({Type:'Outlines',First:refs[0],Last:refs[refs.length-1],Count:refs.length}));
  doc.catalog.set(PDF.PDFName.of('Outlines'),root);
 }
 await Promise.all(pending);return new Blob([await doc.save()],{type:'application/pdf'});
}
