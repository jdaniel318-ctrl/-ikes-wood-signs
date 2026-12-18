// Printable US Letter work schedules. All data entering this writer is on
// the outward-facing bid allowlist. The estimate is never passed to it.
import PDF from './takeoff-pdf-writer.mjs';
import {tradeLabels,tradeNotes,splitTrades,lineUnit,plainText,validDate} from './takeoff-vendor-scope.mjs?v=r41';
const {PDFDocument,PDFName,PDFHexString,PDFTextField,StandardFonts,TextAlignment,rgb}=PDF;
const key=PDFName.of('AcornDoorBid');
const pad=n=>String(n).padStart(3,'0');
const fieldNames=trade=>['Total'+trade,'Terms'+trade];
const decimal=n=>n.toLocaleString('en-US',{maximumFractionDigits:2});
const day=d=>d.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
const readable=v=>String(v??'').replace(/[″]/g,'"').replace(/[′]/g,"'").replace(/−/g,'-').replace(/[\u00a0\u202f]/g,' ');
const W=612,H=792,L=36,R=576,WIDTH=R-L,BOTTOM=718;
const color=hex=>rgb(...hex.match(/../g).map(c=>parseInt(c,16)/255));
const ink=color('1c2f4a'),accent=color('4259ad'),teal=color('08796f'),dim=color('4b6074'),line=color('cdd8e3');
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
// Keep a complete work item together, with its price boxes and work notes.
// The last page reserves space for a scope subtotal and written exclusions.
function pagesFor(rows,available){
  const pages=[],sum=list=>list.reduce((n,l)=>n+l.height,0);
  let rest=rows.slice();
  while(sum(rest)>available-134){
    const current=[];
    while(rest.length>1&&sum(current)+rest[0].height<=available-35)current.push(rest.shift());
    if(!current.length)throw Error('Shorten the bid description to fit one sheet.');
    if(rest.length===1&&current.length>2&&rest[0].height+current.at(-1).height<=available-134)rest.unshift(current.pop());
    pages.push(current);
  }
  pages.push(rest);
  return pages;
}
export async function bidPDF(rows,options={}){
  if(!Array.isArray(rows)||!rows.length||rows.length>600)throw Error('Select between 1 and 600 bid lines.');
  const {ref='',due='',vendor='',reply=''}=options;
  if(!plainText(ref,60)||!plainText(reply,96)||!plainText(vendor,90)||due&&!validDate(due))throw Error('Check the public bid details.');
  const doc=await PDFDocument.create(),form=doc.getForm();
  const regular=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold);
  const groups=splitTrades(rows),fields=new Map();
  const issued=day(new Date()),deadline=due?day(new Date(due+'T12:00:00')):'';
  try{regular.encodeText(readable([ref,vendor,reply,...rows.flatMap(r=>[r.spec,r.notes])].join(' ')));}
  catch{throw Error('Use Western alphabet characters in the PDF fields or choose the HTML form.');}
  doc.setTitle([ref,groups.length===1?groups[0].title:'Scope pricing','Bid sheet'].filter(Boolean).join(' · '));
  doc.setCreator('AcornDoor');doc.setProducer('AcornDoor');doc.setAuthor('AcornDoor');
  const index=[],sheets=[];
  const reference=wrap(ref,bold,10.5,WIDTH),contact=wrap(reply?'Return to '+reply:'',regular,9.5,WIDTH);
  const detailsTop=117+reference.length*13+contact.length*12;
  for(const group of groups){
    const reminder=tradeNotes[group.trade]||'';
    const tableTop=detailsTop+116+(reminder?15:0),bodyTop=tableTop+26;
    const details=group.rows.map(row=>{
      const {scope,spec,quantity,unit}=row;
      const number=pad(index.length+1);
      index.push({scope,trade:group.trade,spec,quantity,unit});
      const name=wrap(spec,bold,10.5,190);
      const note=row.notes||'';
      const notes=wrap(reminder&&note.startsWith(reminder)?note.slice(reminder.length):note,regular,9,490);
      const height=Math.ceil(Math.max(40,10+name.length*13)+(notes.length?notes.length*11.5+5:0)+6);
      return {number,name,notes,quantity:decimal(quantity),basis:lineUnit(row),height};
    });
    const pages=pagesFor(details,BOTTOM-bodyTop);
    pages.forEach((list,i)=>sheets.push({group,list,at:i+1,count:pages.length,tableTop,bodyTop,reminder}));
  }
  const data={version:1,ref,lines:index};
  const refHash=await digest(JSON.stringify(data));
  const ticket=refHash.slice(0,4).toUpperCase()+'-'+refHash.slice(4,8).toUpperCase();
  for(const [n,{group,list,at,count,tableTop,bodyTop,reminder}] of sheets.entries()){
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
      // Some form editors replace widget appearances. Keep outlines on paper.
      pg.drawRectangle({x:x-.35,y:H-t-h-.35,width:w+.7,height:h+.7,borderWidth:.55,borderColor:edge});
      f.addToPage(pg,{x,y:H-t-h,width:w,height:h,borderColor:edge,borderWidth:.7,
        backgroundColor:paper,textColor:fieldText,font:regular});
      const width=value?regular.widthOfTextAtSize(readable(value),size):0;
      f.setFontSize(width>w-6?size*(w-6)/width:size);
    }
    // Compact AcornDoor masthead and a repeatable bid identity for every page.
    box(L,32,25,25,accent);
    stroke(41,51,46,38,paper,1.8);stroke(46,38,51,38,paper,1.8);
    stroke(51,38,56,51,paper,1.8);stroke(44,46,53,46,paper,1.6);
    text('AcornDoor',69,35,bold,15);
    stroke(161,35,161,54,line,.9);
    text('BID SHEET',173,39,bold,9.5,accent);
    text('Issued '+issued,R,39,regular,9.5,dim,'right');
    stroke(L,67,R,67);
    text(group.title,L,76,bold,23,ink,'left',365);
    text(deadline?'Due '+deadline:'Request for pricing',R,85,bold,11,teal,'right',157);
    let detailY=110;
    for(const s of reference){text(s,L,detailY,bold,10.5,accent);detailY+=13;}
    for(const s of contact){text(s,L,detailY,regular,9.5,dim);detailY+=12;}
    const y=detailsTop;
    text('Contractor',L,y,bold,9.25,dim);
    text('Quote date  /  YYYY-MM-DD',403,y,bold,9.25,dim);
    field('Bidder','Contractor name',L,y+15,353,24,{value:vendor,required:true});
    field('QuoteDate','Quote date in YYYY-MM-DD format',403,y+15,173,24,{max:10,required:true});
    text('Contact name and email',L,y+48,bold,9.25,dim);
    text('Valid for (days)',403,y+48,bold,9.25,dim);
    field('Contact','Contact name and email',L,y+63,353,23,{max:100});
    field('Validity','Quote validity in days',403,y+63,173,23,{max:4});
    text('Quote installed prices in USD unless stated otherwise. Leave blank for no bid. Zero means no charge.',L,y+96,regular,9.5,dim);
    if(reminder)text(reminder,L,y+111,bold,9.5,teal);
    box(L,tableTop,WIDTH,26,ink);
    text('No.',L+8,tableTop+8,bold,9,paper);
    text('Scope of work',74,tableTop+8,bold,9,paper);
    text('Quantity',349,tableTop+8,bold,9,paper,'right');
    text('Unit price',407,tableTop+8,bold,9,paper,'center');
    text('Amount',516,tableTop+8,bold,9,paper,'center');
    let top=bodyTop;
    const reserve=at===count?134:35;
    const padding=Math.max(0,Math.min(10,Math.floor((BOTTOM-bodyTop-reserve-list.reduce((s,r)=>s+r.height,0))/list.length)));
    for(const [i,item] of list.entries()){
      const {number,name,notes,quantity,basis,height}=item;
      const rowHeight=height+padding;
      if(i%2===0)box(L,top,WIDTH,rowHeight,pale);
      text(number,L+8,top+13,bold,9,accent);
      name.forEach((s,j)=>text(s,74,top+11+j*13,bold,10.5));
      text(quantity,349,top+8,bold,11,ink,'right',78);
      text(basis,349,top+22,regular,9,dim,'right',79);
      const ntop=top+Math.max(40,10+name.length*13);
      notes.forEach((s,j)=>text(s,74,ntop+j*11.5,regular,9,dim));
      field('Rate'+number,'Unit price in USD per '+basis+' for line '+number,362,top+9,90,26,{right:true,max:16});
      field('Amount'+number,'Optional amount in USD for line '+number,464,top+9,104,26,{right:true,max:22});
      stroke(L,top+rowHeight,R,top+rowHeight);
      top+=rowHeight;
    }
    if(at===count){
      const [sumName,termsName]=fieldNames(group.trade);
      box(L,top+7,WIDTH,42,wash);
      text('Scope subtotal',L+10,top+19,bold,11.5,teal);
      text('Add quoted amounts for '+(count>1?'all '+count+' pages of ':'')+'this scope.',L+110,top+21,regular,9,dim,'left',268);
      field(sumName,'Optional subtotal for '+group.title,439,top+15,129,26,{right:true,max:25});
      text('Exclusions, lead time and qualifications',L,top+62,bold,10,ink);
      const noteHeight=Math.min(176,BOTTOM-top-80);
      field(termsName,'Exclusions and qualifications for '+group.title,L,top+80,WIDTH,noteHeight,
        {multi:true,size:10,max:Math.max(120,Math.floor((noteHeight-9)/13)*74)});
    }else{
      text('Continues on the next page',R,top+12,bold,9,teal,'right');
    }
    stroke(L,729,R,729);
    text('Amounts and subtotals are optional. Round each amount to cents.',L,737,regular,9,dim,'left',340);
    text('Save and return the completed form with editable fields intact.',L,750,bold,9,ink,'left',340);
    text('Schedule '+ticket,R,737,regular,9,dim,'right');
    text('Page '+(n+1)+' of '+sheets.length,R,750,bold,9,accent,'right');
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
    record.version!==1||!plainText(record.ref,60)||!Array.isArray(record.prints)||record.prints.length!==doc.getPageCount()||
    record.prints.length>600||record.prints.length<1)throw Error(altered);
  const {check,...schedule}=record;
  if(await digest(JSON.stringify(schedule))!==check)throw Error(altered);
  try{
    if(JSON.stringify(await pagePrints(doc))!==JSON.stringify(record.prints))throw Error();
  }catch{throw Error(altered);}
  const names=new Map();
  for(const field of fields){
    if(!(field instanceof PDFTextField)||names.has(field.getName()))throw Error(altered);
    names.set(field.getName(),field);
  }
  function get(name,max=90,multi=false){
    const field=names.get(name);
    if(!field)throw Error(altered);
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
  const rates=[],terms=[],subtotals=new Map();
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
    if(answer)terms.push({label,answer});
  }
  if(names.size)throw Error(altered);
  return {
    raw:{format:'AcornDoor contractor rates',version:1,contractor,rates},
    lines:record.lines,
    details:{ref:record.ref,contact,validity,terms,quoteDate:date}
  };
}
