// PDF streams are already compressed. Write their contents directly to a ZIP
// so iPad can unpack a single download without a library or an external service.
const table=new Uint32Array(256);
for(let i=0;i<256;i++){
 let c=i;
 for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;
 table[i]=c;
}
function checksum(bytes){
 let crc=-1;
 for(const b of bytes)crc=table[(crc^b)&255]^(crc>>>8);
 return (crc^-1)>>>0;
}
export function pdfZip(){return makeZip(true);}
export function productionZip(){return makeZip(false);}
function makeZip(pdf){
 const parts=[],central=[],names=new Set(),enc=new TextEncoder();
 let position=0,dirBytes=0;
 const now=new Date(),time=(now.getHours()<<11)|(now.getMinutes()<<5)|(now.getSeconds()>>1);
 const date=(Math.max(0,Math.min(127,now.getFullYear()-1980))<<9)|((now.getMonth()+1)<<5)|now.getDate();
 function add(filename,data){
  if(names.size>=65534)throw Error('Split this export into smaller groups.');
  const ext=pdf?'.pdf':String(filename).match(/\.(csv|svg)$/i)?.[0].toLowerCase();
  if(!ext)throw Error('Expected a plan or takeoff.');
  let stem=String(filename).normalize('NFC').replace(pdf?/\.pdf$/i:/\.(csv|svg)$/i,'').replace(/[\u0000-\u001f<>:"/\\|?*]/g,'-').replace(/^[. ]+|[. ]+$/g,'').slice(0,150)||'Drawing';
  while(enc.encode(stem).length>220)stem=stem.slice(0,-1);
  let entry=stem+ext;
  for(let n=2;names.has(entry.toLowerCase());n++)entry=stem+' ('+n+')'+ext;
  const label=enc.encode(entry),payload=data instanceof Uint8Array?data:new Uint8Array(data);
  if(pdf&&(payload.length<5||String.fromCharCode(...payload.subarray(0,5))!=='%PDF-'))throw Error('A PDF could not be generated. Please retry.');
  if(position+dirBytes+payload.length+2*label.length+98>=0xffffffff)throw Error('Split this export into smaller groups.');
  names.add(entry.toLowerCase());
  const local=new DataView(new ArrayBuffer(30)),info=new DataView(new ArrayBuffer(46));
  local.setUint32(0,0x04034b50,true);
  local.setUint16(4,20,true);local.setUint16(6,0x0800,true);
  local.setUint16(10,time,true);local.setUint16(12,date,true);
  local.setUint32(14,checksum(payload),true);
  local.setUint32(18,payload.length,true);local.setUint32(22,payload.length,true);
  local.setUint16(26,label.length,true);
  info.setUint32(0,0x02014b50,true);info.setUint16(4,20,true);
  new Uint8Array(info.buffer).set(new Uint8Array(local.buffer,4),6);
  info.setUint32(42,position,true);central.push(info.buffer,label);
  dirBytes+=46+label.length;parts.push(local.buffer,label,payload);
  position+=30+label.length+payload.length;
 }
 function finish(){
  if(!names.size)throw Error('No files are available for this selection.');
  const end=new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);
  end.setUint16(8,names.size,true);end.setUint16(10,names.size,true);
  end.setUint32(12,dirBytes,true);end.setUint32(16,position,true);
  return new Blob([...parts,...central,end.buffer],{type:'application/zip'});
 }
 return {add,finish};
}
