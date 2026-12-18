// Printable US Letter work schedules. All data entering this writer is on
// the outward-facing bid allowlist. The estimate is never passed to it.
import PDF from './takeoff-pdf-writer.mjs';
import {tradeLabels,tradeNotes,splitTrades,lineUnit,plainText,validDate} from './takeoff-vendor-scope.mjs?v=r42';
const {PDFDocument,PDFName,PDFHexString,PDFTextField,StandardFonts,TextAlignment,rgb}=PDF;
const key=PDFName.of('AcornDoorBid');
const pad=n=>String(n).padStart(3,'0');
const fieldNames=trade=>['Total'+trade,'Terms'+trade];
const decimal=n=>n.toLocaleString('en-US',{maximumFractionDigits:2});
const day=d=>d.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
const readable=v=>String(v??'').replace(/[″]/g,'"').replace(/[′]/g,"'").replace(/−/g,'-').replace(/[\u00a0\u202f]/g,' ');
const W=612,H=792,L=32,R=580,WIDTH=R-L;
const color=hex=>rgb(...hex.match(/../g).map(c=>parseInt(c,16)/255));
const ink=color('1c2f4a'),dim=color('4b6074'),line=color('cdd8e3');
const paper=color('ffffff'),pale=color('f4f7fb'),edge=color('9daec2'),fieldText=color('152c57'),wash=color('edf6f5');
const digest=async bytes=>{
  if(!globalThis.crypto?.subtle)throw Error('Open AcornDoor in a secure browser tab to use PDF bid sheets.');
  const data=typeof bytes==='string'?new TextEncoder().encode(bytes):bytes;
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),n=>n.toString(16).padStart(2,'0')).join('');
};
// Detect damaged or replaced static schedules, independent of editable form
// responses. A checksum is not proof of vendor identity or a digital signature.
async function pagePrints(doc){
  return Promise.all(doc.getPages().map(async p=>{
    const content=p.node.Contents();
    const streams=content instanceof PDF.PDFArray?content.asArray().map(ref=>doc.context.lookup(ref)):[content];
    if(!streams.length||streams.length>10)throw Error('Check the original PDF pages.');
    return Promise.all(streams.map(s=>digest(s.getContents())));
  }));
}
function wrap(value,font,size,w){
  const text=readable(value).trim();
  if(!text)return [];
  const lines=[];
  let line='';
  for(const token of text.split(/\s+/)){
    const next=line?line+' '+token:token;
    if(font.widthOfTextAtSize(next,size)<=w){line=next;continue}
    if(line)lines.push(line);
    line='';
    for(const c of token){
      if(font.widthOfTextAtSize(line+c,size)>w){lines.push(line);line='';}
      line+=c;
    }
  }
  if(line)lines.push(line);
  return lines;
}
// The supplier marks each cost once. Base rates alone drive the estimate.
// Never embed the private site plan or internal takeoff labels in the stationery.
const checks={
  walk:['Subgrade preparation','Stone base','Mobilization'],
  curb:['Subgrade preparation','Bedding','Mobilization']
};
const optionsForCost=['Included','Excluded','Separate'];
const controlsFor=trade=>Object.hasOwn(checks,trade)?checks[trade]:[];
const footerTop=735,deskEnd=589;
const ocean=color('102F49'),mint=color('86E2D3'),sea=color('00776E'),light=color('EAF1F7');
const rail=color('6B819A'),hint=color('48627B'),sky=color('235797');
// PDF readers may save the selected name as either /0 or (0). Check the
// stored value and the visible selections together so a separately quoted
// charge cannot disappear or silently come back as an inclusion.
function selectedCost(field,label){
  if(!field||typeof field.getSelected!=='function'||typeof field.getOptions!=='function'||
     JSON.stringify(field.getOptions())!==JSON.stringify(optionsForCost))throw Error(altered);
  const raw=field.acroField.dict.lookup(PDFName.of('V'));
  if(raw&&typeof raw.decodeText!=='function')throw Error(altered);
  const saved=raw?.decodeText()||'Off';
  const widgets=field.acroField.getWidgets();
  if(widgets.length!==optionsForCost.length)throw Error(altered);
  const on=widgets.map(w=>w.getOnValue()?.decodeText());
  if(new Set(on).size!==on.length||on.some(x=>!x||x==='Off'))throw Error(altered);
  const selected=on.includes(saved)?on.indexOf(saved):optionsForCost.indexOf(saved);
  if(selected<0&&saved!=='Off')throw Error(altered);
  const states=widgets.map(w=>w.getAppearanceState()?.decodeText());
  if(states.some(Boolean)&&states.some((v,i)=>(v||'Off')!==(i===selected?on[i]:'Off'))){
    throw Error('The saved answer and visible choice differ for '+label+'. Confirm the choice and save the editable PDF again.');
  }
  return optionsForCost[selected]||'';
}
function pagesFor(rows,available,reserve){
  // Lay out from the end so the subtotal and response fields stay with their
  // last line, even for a long schedule or a two-line public plan reference.
  const groups=[];
  let page=[],space=available-reserve;
  for(const row of [...rows].reverse()){
    if(row.height>space){
      if(!page.length)throw Error('Shorten the bid description to fit one sheet.');
      groups.unshift(page);page=[];space=available-29;
    }
    if(row.height>space)throw Error('Shorten the bid description to fit one sheet.');
    page.unshift(row);space-=row.height;
  }
  if(page.length)groups.unshift(page);
  // Fill leading pages first. Keep at least two rows at the end where possible.
  for(let i=0;i+1<groups.length;i++){
    let free=available-29-groups[i].reduce((s,r)=>s+r.height,0);
    while(groups[i+1].length>2&&free>=groups[i+1][0].height){
      const row=groups[i+1].shift();free-=row.height;groups[i].push(row);
    }
  }
  return groups;
}

// Original, non-site-specific drafting detail. A circular turnaround and
// frontage lines are clipped to the ribbon, with no project geometry.
function drafting(pg,stroke){
  const {pushGraphicsState,popGraphicsState,rectangle,clip,endPath}=PDF;
  pg.pushOperators(pushGraphicsState(),rectangle(347,H-124,R-347,100),clip(),endPath());
  const angle=-.347,s=Math.sin(angle),c=Math.cos(angle);
  const point=(x,y)=>[509+x*c-y*s,67+y*c+x*s];
  const cyan=color('66C7C4'),aqua=color('337083'),blue=color('28526D'),grid=color('1C405B');
  function edge(x,y,u,v,col=blue,w=.54){stroke(...point(x,y),...point(u,v),col,w);}
  function arc(r,from,to,col,w,steps=94){
    let theta=from;
    for(let i=1;i<=steps;i++){
      const t=from+(to-from)*i/steps;
      edge(r*Math.cos(theta),r*Math.sin(theta),r*Math.cos(t),r*Math.sin(t),col,w);
      theta=t;
    }
  }
  for(let n=-180;n<=128;n+=11){edge(n,-120,n,110,grid,.34);edge(-190,n,120,n,grid,.34);}
  for(let k=0;k<9;k++){
    let t=(k-4)*Math.PI/5;
    edge(36*Math.cos(t),36*Math.sin(t),100*Math.cos(t),100*Math.sin(t),aqua,.66);
  }
  for(const side of [1,-1]){
    for(let j=-39;j>=-175;j-=25)edge(j,side*17,j,side*80,aqua,.59);
    edge(-190,side*61,-19,side*61,blue,.78);
    for(let j=-183;j< -50;j+=8)edge(j,side*13,j,side*17,aqua,.43);
    for(let j=-42;j>=-165;j-=25){
      for(const [x,y,u,v] of [[0,0,19,0],[19,0,19,28],[19,28,0,28],[0,28,0,0]])
        edge(j-x,side*(y+24),j-u,side*(v+24),blue,.5);
    }
  }
  for(const [r,h,col,w] of [[36,17,aqua,1],[32,13,cyan,1.1],[29,10,aqua,.83],[27,8,aqua,.72]]){
    const end=Math.PI-Math.asin(h/r),start=-Math.sqrt(r*r-h*h);
    arc(r,-end,end,col,w);
    for(const side of [1,-1])edge(-185,side*h,start,side*h,col,w);
  }
  for(let x=-184;x< -10;x+=11)edge(x,0,x+5,0,cyan,.67);
  for(let i=0;i<10;i++)arc(51,i*.628,i*.628+.39,blue,.72,9);
  edge(-6,0,6,0,cyan,.65);edge(0,-6,0,6,cyan,.65);
  for(let x=-186;x<=-139;x+=2){
    pg.drawRectangle({x:347+(x+186),y:H-124,width:2.2,height:100,color:ocean,opacity:Math.max(0,1-(x+186)/46)});
  }
  pg.pushOperators(popGraphicsState());
}

export async function bidPDF(rows,options={}){
  if(!Array.isArray(rows)||!rows.length||rows.length>600)throw Error('Select between 1 and 600 bid lines.');
  const {ref='',due='',vendor='',reply='',plan=''}=options;
  if(!plainText(ref,60)||!plainText(reply,96)||!plainText(vendor,90)||!plainText(plan,70)||due&&!validDate(due))throw Error('Check the public bid details.');
  const doc=await PDFDocument.create(),form=doc.getForm();
  const regular=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold);
  const groups=splitTrades(rows),fields=new Map();
  const issued=day(new Date()),deadline=due?day(new Date(due+'T12:00:00')):'';
  try{regular.encodeText(readable([ref,vendor,reply,plan,...rows.flatMap(r=>[r.spec,r.notes])].join(' ')));}
  catch{throw Error('Use Western alphabet characters in the PDF fields or choose the HTML form.');}
  doc.setTitle([ref,groups.length===1?groups[0].title:'Scope pricing','Request for quote'].filter(Boolean).join(' · '));
  doc.setCreator('AcornDoor');doc.setProducer('AcornDoor');doc.setAuthor('AcornDoor');
  const index=[],sheets=[];
  const headerNotes=[];
  for(const [name,value] of [['Return to',reply],['Plans',plan]]){
    if(!value)continue;
    wrap(value,regular,9.5,WIDTH-63).forEach((s,i)=>headerNotes.push([i?'':name,s]));
  }
  for(const group of groups){
    const reminder=tradeNotes[group.trade]||'';
    const heading=158+headerNotes.length*13;
    const tableTop=heading+25+(reminder?15:0),bodyTop=tableTop+23;
    const details=group.rows.map(row=>{
      const {scope,spec,quantity,unit}=row;
      const number=pad(index.length+1);
      index.push({scope,trade:group.trade,spec,quantity,unit});
      const name=wrap(spec,bold,10.7,203);
      const note=row.notes||'';
      const notes=wrap(reminder&&note.startsWith(reminder)?note.slice(reminder.length):note,regular,9.5,WIDTH-50);
      const height=Math.ceil(Math.max(37,10+name.length*13)+(notes.length?notes.length*11.5+5:0)+3);
      return {number,name,notes,quantity:decimal(quantity),basis:lineUnit(row),height};
    });
    const reserve=controlsFor(group.trade).length?217:121;
    const pages=pagesFor(details,deskEnd-bodyTop,reserve);
    pages.forEach((list,i)=>sheets.push({group,list,at:i+1,count:pages.length,tableTop,bodyTop,heading,reminder,reserve}));
  }
  const data={version:2,ref,plan,lines:index};
  const refHash=await digest(JSON.stringify(data));
  const ticket=refHash.slice(0,4).toUpperCase()+'-'+refHash.slice(4,8).toUpperCase();
  for(const [n,{group,list,at,count,tableTop,bodyTop,heading,reminder,reserve}] of sheets.entries()){
    const pg=doc.addPage([W,H]);
    const box=(x,t,w,h,fill)=>pg.drawRectangle({x,y:H-t-h,width:w,height:h,color:fill});
    const stroke=(x,t,u,b,c=line,weight=.65)=>pg.drawLine({start:{x,y:H-t},end:{x:u,y:H-b},thickness:weight,color:c});
    function text(s,x,t,font=regular,size=10,c=ink,align='left',limit=WIDTH){
      s=readable(s);
      const natural=font.widthOfTextAtSize(s,size);
      if(natural>limit)size*=limit/natural;
      const offset=align==='right'?1:align==='center'?.5:0;
      pg.drawText(s,{x:x-offset*font.widthOfTextAtSize(s,size),y:H-t-size,font,size,color:c});
    }
    function field(key,label,x,t,w,h,{max=90,right=false,multi=false,value='',required=false,size=10.5}={}){
      let f=fields.get(key);
      if(!f){
        f=form.createTextField(key);fields.set(key,f);
        f.acroField.dict.set(PDFName.of('TU'),PDFHexString.fromText(label));
        f.setMaxLength(max);
        if(multi)f.enableMultiline();
        if(right)f.setAlignment(TextAlignment.Right);
        if(required)f.enableRequired();
        if(value)f.setText(readable(value));
      }
      // Draw a permanent edge so field boundaries survive printing.
      pg.drawRectangle({x:x-.35,y:H-t-h-.35,width:w+.7,height:h+.7,borderWidth:.5,borderColor:edge});
      f.addToPage(pg,{x,y:H-t-h,width:w,height:h,borderColor:edge,borderWidth:.55,
        backgroundColor:paper,textColor:fieldText,font:regular});
      const width=value?regular.widthOfTextAtSize(readable(value),size):0;
      f.setFontSize(width>w-6?size*(w-6)/width:size);
    }
    function section(label,y,tip=''){
      text(label,L,y,bold,13.6,ocean);
      if(tip)text(tip,R,y+3,regular,9.25,dim,'right',WIDTH-153);
    }
    function money(key,label,x,t,w,max=16){
      text('$',x-9,t+6,bold,10,hint);
      field(key,label,x,t,w,24,{max,right:true,size:11});
    }
    box(L,24,WIDTH,100,ocean);
    drafting(pg,stroke);
    stroke(344,24,R,24,ocean,.9);stroke(344,124,R,124,ocean,.9);
    // AcornDoor door mark, with a compact typographic lockup.
    const hx=L+16;
    stroke(hx,50,hx+4,39,mint,1.65);stroke(hx+4,39,hx+10,39,mint,1.65);
    stroke(hx+10,39,hx+14,50,mint,1.65);stroke(hx+2,46,hx+12,46,mint,1.45);
    text('AcornDoor',hx+20,36,bold,11.5,paper);
    stroke(hx+90,38,hx+90,50,color('54829A'),.65);
    text('REQUEST FOR QUOTE',hx+100,38,bold,9,mint);
    const title=ref||group.title;
    let titleSize=16,titleLines=wrap(title,bold,titleSize,296);
    while(titleLines.length>2&&titleSize>9){
      titleSize-=.5;titleLines=wrap(title,bold,titleSize,296);
    }
    if(titleLines.length===1)text(title,hx,54,bold,27,paper,'left',295);
    else titleLines.slice(0,2).forEach((s,i)=>text(s,hx,54+i*16,bold,titleSize,paper,'left',300));
    if(titleLines.length>2)throw Error('Use a shorter public bid reference for this PDF.');
    text((ref?group.title:'Unit price schedule')+(count>1?'   /   '+at+' of '+count:''),hx,90,bold,14,mint,'left',293);
    text('Issued',L,132,bold,9.2,dim);text(issued,L+34,131.7,regular,9.5,ink);
    if(deadline){
      text('Due',241,132,bold,9.2,sea);text(deadline,265,131.7,bold,9.5,sea);
    }
    text('Schedule  '+ticket,R,132,bold,9.25,dim,'right');
    headerNotes.forEach(([key,s],i)=>{
      if(key)text(key,L,146+i*13,bold,9.25,sea);
      text(s,L+60,146+i*13,regular,9.5);
    });
    stroke(L,heading-8,R,heading-8,line,.7);
    section('Unit pricing',heading,'Quote installed rates in USD. Leave blank for no bid. Enter $0 for no charge.');
    if(reminder)text(reminder,L,heading+18,bold,9.25,sea);
    box(L,tableTop,WIDTH,23,ocean);
    text('Item',L+8,tableTop+6,bold,9,paper);
    text('Work description',L+40,tableTop+6,bold,9,paper);
    text('Quantity',361,tableTop+6,bold,9,paper,'right');
    text('Unit price',420,tableTop+6,bold,9,paper,'center');
    text('Amount',523,tableTop+6,bold,9,paper,'center');
    let top=bodyTop;
    const finalPage=at===count;
    const padding=Math.max(0,Math.min(8,Math.floor((deskEnd-bodyTop-(finalPage?reserve:29)-list.reduce((s,r)=>s+r.height,0))/list.length)));
    for(const [i,item] of list.entries()){
      const {number,name,notes,quantity,basis,height}=item;
      const rowHeight=height+padding;
      if(i%2===0)box(L,top,WIDTH,rowHeight,pale);
      text(number,L+8,top+13,bold,9.3,sky);
      name.forEach((s,j)=>text(s,L+40,top+12+j*13,bold,10.7,ink));
      const single=quantity+' '+basis;
      if(bold.widthOfTextAtSize(single,10.7)<=83)text(single,361,top+12,bold,10.7,ocean,'right',83);
      else{
        text(quantity,361,top+5,bold,10.7,ocean,'right',79);
        text(basis,361,top+19,regular,9,dim,'right',79);
      }
      money('Rate'+number,'Unit price in USD per '+basis+' for line '+number,380,top+7,80);
      money('Amount'+number,'Optional amount in USD for line '+number,482,top+7,90,22);
      const ntop=top+Math.max(37,10+name.length*13);
      notes.forEach((s,j)=>text(s,L+40,ntop+j*11.5,regular,9.5,dim));
      stroke(L,top+rowHeight,R,top+rowHeight);
      top+=rowHeight;
    }
    const trade=group.trade;
    if(finalPage){
      const [sumName,termsName]=fieldNames(trade);
      box(L,top,WIDTH,39,wash);box(L,top,3,39,sea);
      text('Scope subtotal',L+10,top+12,bold,11.6,sea);
      text(count>1?'Total all '+count+' pages for this scope. Round each line to cents.':'Amounts and subtotal are optional. Round each line to cents.',L+108,top+13,regular,9,dim,'left',292);
      money(sumName,'Optional subtotal for '+group.title,457,top+7.5,115,25);
      top+=51;
      const labels=controlsFor(trade);
      if(labels.length){
        section('Scope details',top,'Choose one per row. List separate charges outside the subtotal.');
        top+=24;
        box(L,top,WIDTH,19,light);
        const xs=[206,264,323];
        text('Cost item',L+8,top+4,bold,8.8,hint);
        for(const [j,label] of optionsForCost.entries())text(label,xs[j],top+4,bold,8.8,hint,'center');
        text('Basis, thickness or separate price',369,top+4,bold,8.8,hint);
        top+=19;
        labels.forEach((label,i)=>{
          const groupName=trade+'Cost'+i;
          const groupField=form.createRadioGroup(groupName);
          groupField.acroField.dict.set(PDFName.of('TU'),PDFHexString.fromText(label+' for '+group.title));
          text(label,L+8,top+7,bold,9.8);
          for(const [j,choice] of optionsForCost.entries()){
            groupField.addOptionToPage(choice,pg,{x:xs[j]-7,y:H-top-19.5,width:14,height:14,borderWidth:.85,
              borderColor:rail,backgroundColor:paper,textColor:sea});
          }
          field(groupName+'Note',label+' basis or separate price',366,top+3,206,19,{max:70,size:9.5});
          top+=25;stroke(L,top,R,top);
        });
        top+=8;
        text('Exclusions and qualifications',L,top,bold,9.75,ink);
        if(groups.length>1)text('Count shared costs only once across scopes.',R,top,regular,9.15,dim,'right');
        top+=16;
      }else{
        section('Exclusions and qualifications',top);
        text('List separate charges here and keep them outside the subtotal.',L,top+20,regular,9.5,dim);
        top+=38;
      }
      const noteHeight=deskEnd-top;
      if(noteHeight<24)throw Error('Insufficient space for qualifications.');
      field(termsName,'Exclusions and qualifications for '+group.title,L,top,WIDTH,noteHeight,
        {multi:true,size:10,max:Math.max(76,Math.floor((noteHeight-4)/12)*78)});
    }else{
      text('Continues on the next page   /   '+group.title,R,top+8,bold,9.4,sea,'right');
    }
    const y=605;
    section('Contractor details',y,'Company and quote date are required. Use YYYY-MM-DD for dates.');
    function entry(key,label,left,t,w,options){
      text(label,left,t,bold,9.6,hint);
      field(key,label,left,t+15,w,24,options);
    }
    entry('Bidder','Company',L,y+25,289,{value:vendor,required:true});
    entry('QuoteDate','Quote date',334,y+25,125,{max:10,required:true});
    entry('Validity','Valid for (days)',468,y+25,112,{max:4});
    entry('Contact','Contact name and email',L,y+75,289,{max:100});
    entry('Start'+trade,'Earliest start',334,y+75,125,{max:40});
    entry('Duration'+trade,'Duration (workdays)',468,y+75,112,{max:20});
    stroke(L,footerTop,R,footerTop);
    text('Save and return this PDF with its fields editable.',L,footerTop+10,bold,9.6,ocean);
    text('Page '+(n+1)+' of '+sheets.length,R,footerTop+10,bold,9.4,sea,'right');
    if(n%4===3)await new Promise(done=>setTimeout(done,0));
  }
  form.updateFieldAppearances(regular);
  const record={...data,prints:await pagePrints(doc)};
  doc.catalog.set(key,PDFHexString.fromText(JSON.stringify({...record,check:await digest(JSON.stringify(record))})));
  return doc.save({updateFieldAppearances:false});
}

// Read only named AcroForm values. Never display or execute returned PDF content.
// Both unit rates and extensions use exact hundredths and half-up line rounding.
function cents(value,label,rate=false){
  if(!value)return null;
  const t=value.replace(/^\$\s*/,'');
  if(!/^(?:(?:\d{1,21}|\d{1,3}(?:,\d{3}){1,6})(?:\.\d{1,2})?|\.\d{1,2})$/.test(t))
    throw Error('Check '+label+'. Use USD with up to two decimal places or leave the box empty.');
  const [whole,fraction='']=t.replaceAll(',','').split('.');
  const n=BigInt(whole||'0')*100n+BigInt(fraction.padEnd(2,'0'));
  if(rate&&n>10000000000n)throw Error('Check '+label+'. The rate exceeds the supported limit.');
  return n;
}
const dollars=n=>'$'+(n/100n).toLocaleString('en-US')+'.'+String(n%100n).padStart(2,'0');
const invalid='Choose a completed AcornDoor bid PDF with its original fillable fields or a contractor rate JSON file.';
const altered='The bid schedule changed or lost some fields. Request a new copy saved from the original form.';
export async function readBid(file){
  if(file.size>12*1024*1024)throw Error('Use a completed bid PDF of 12 MB or less.');
  let doc,record,fields;
  try{
    doc=await PDFDocument.load(await file.arrayBuffer(),{updateMetadata:false,throwOnInvalidObject:true});
    const encoded=doc.catalog.get(key);
    if(!encoded||encoded.sizeInBytes()>2_000_000)throw Error();
    record=JSON.parse(encoded.decodeText());
    fields=doc.getForm().getFields();
  }catch{throw Error(invalid);}
  if(!Array.isArray(record?.lines)||!record.lines.length||record.lines.length>600||
    ![1,2].includes(record.version)||(record.version===2&&!plainText(record.plan,70))||!plainText(record.ref,60)||!Array.isArray(record.prints)||record.prints.length!==doc.getPageCount()||
    record.prints.length>600||record.prints.length<1)throw Error(altered);
  const {check,...schedule}=record;
  if(await digest(JSON.stringify(schedule))!==check)throw Error(altered);
  try{
    if(JSON.stringify(await pagePrints(doc))!==JSON.stringify(record.prints))throw Error();
  }catch{throw Error(altered);}
  const names=new Map();
  for(const field of fields){
    if(names.has(field.getName()))throw Error(altered);
    names.set(field.getName(),field);
  }
  function get(name,max=90,multi=false){
    const field=names.get(name);
    if(!(field instanceof PDFTextField))throw Error(altered);
    names.delete(name);
    const value=(field.getText()||'').trim();
    if(!plainText(multi?value.replace(/[\r\n]/g,' '):value,max))throw Error('Check the '+name+' field in the bid PDF.');
    return value;
  }
  const contractor=get('Bidder'),date=get('QuoteDate',10);
  if(!contractor)throw Error('Fill in the contractor name on the returned bid.');
  if(!validDate(date))throw Error('Enter the quote date as YYYY-MM-DD on the returned bid.');
  const contact=get('Contact',100),validity=get('Validity',4);
  if(validity&&!/^\d{1,4}$/.test(validity))throw Error('Enter quote validity in whole days or leave it blank.');
  const rates=[],terms=[],conditions=[],subtotals=new Map();
  for(const [i,{scope,trade,spec,unit,quantity}] of record.lines.entries()){
    if(!Object.hasOwn(tradeLabels,trade)||!plainText(spec,160)||!Number.isFinite(quantity)||
      quantity<=0||!Number.isSafeInteger(Math.round(quantity*100))||Math.abs(Math.round(quantity*100)/100-quantity)>1e-8)throw Error(altered);
    const number=pad(i+1),rate=cents(get('Rate'+number,16),'the rate on line '+number,true);
    const amount=cents(get('Amount'+number,22),'the amount on line '+number);
    if(!subtotals.has(trade))subtotals.set(trade,{total:0n,count:0});
    if(rate==null){
      if(amount!==null)throw Error('Line '+number+' has an amount without a unit price. Confirm the unit price with the contractor.');
      continue;
    }
    const cost=(BigInt(Math.round(quantity*100))*rate+50n)/100n;
    if(amount!==null&&amount!==cost)throw Error('Line '+number+' amount should be '+dollars(cost)+' at the entered rate. Confirm the discrepancy with the contractor.');
    const partial=subtotals.get(trade);partial.total+=cost;partial.count++;
    rates.push({scope,spec,unit,rate:Number(rate)/100,date});
  }
  if(!rates.length)throw Error('No unit prices were entered. Ask for a filled, editable PDF.');
  for(const [trade,{total,count}] of subtotals){
    const [sumName,termsName]=fieldNames(trade);
    const label=tradeLabels[trade];
    const subtotal=cents(get(sumName,25),'the '+label+' subtotal');
    if(subtotal!==null&&(subtotal!==total||!count))throw Error('Check the '+label+' subtotal. Entered rates extend to '+dollars(total)+'.');
    const answer=get(termsName,2000,true);
    if(record.version===2){
      const start=get('Start'+trade,40),duration=get('Duration'+trade,20);
      const items=controlsFor(trade).map((item,i)=>{
        const id=trade+'Cost'+i,field=names.get(id);
        const choice=selectedCost(field,item);
        names.delete(id);
        const note=get(id+'Note',70);
        return {label:item,choice,note};
      });
      conditions.push({trade,start,duration,items});
    }
    if(answer)terms.push({label,answer});
  }
  if(names.size)throw Error(altered);
  return {
    raw:{format:'AcornDoor contractor rates',version:1,contractor,rates},
    lines:record.lines,
    details:{ref:record.ref,contact,validity,terms,quoteDate:date,plan:record.version===2?record.plan:'',conditions}
  };
}
