(async () => {
  'use strict';
  const status = document.getElementById('status');
  try {
    const bytes = await FleetProofLinks.open(FleetProofLinks.ike, location.hash);
    // Shopcraft writes preview.png as the first, uncompressed ZIP member.
    const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (bytes.length < 30 || header.getUint32(0, true) !== 0x04034b50 || header.getUint16(8, true) !== 0) throw Error();
    const nameLength = header.getUint16(26, true);
    const start = 30 + nameLength + header.getUint16(28, true);
    const end = start + header.getUint32(18, true);
    if (end > bytes.length || end <= start + 8 ||
        new TextDecoder().decode(bytes.subarray(30, 30 + nameLength)) !== 'preview.png' ||
        header.getUint32(start) !== 0x89504e47 || header.getUint32(start + 4) !== 0x0d0a1a0a) throw Error();
    const image = document.getElementById('proof');
    image.src = URL.createObjectURL(new Blob([bytes.subarray(start, end)], {type:'image/png'}));
    await image.decode();
    image.hidden = false;
    // Read the frozen price from the approved archive, including older orders that lack it.
    let offset=end;
    const decoder=new TextDecoder();
    while(offset+30<=bytes.length && header.getUint32(offset,true)===0x04034b50){
      const nameLength=header.getUint16(offset+26,true);
      const body=offset+30+nameLength+header.getUint16(offset+28,true);
      const next=body+header.getUint32(offset+18,true);
      if(next>bytes.length)break;
      if(decoder.decode(bytes.subarray(offset+30,offset+30+nameLength))==='request.json' && next-body<131072){
        const record=JSON.parse(decoder.decode(bytes.subarray(body,next)));
        if(typeof record.boardMeasurement==='string'){
          const face=document.getElementById('boardMeasurement');face.textContent=record.boardMeasurement;face.hidden=false;
        }
        if(typeof record.woodPrice==='string')document.getElementById('woodPrice').textContent='Wood price · '+record.woodPrice;
        break;
      }
      offset=next;
    }
    const download = document.getElementById('package');
    download.href = URL.createObjectURL(new Blob([bytes], {type:'application/zip'}));
    download.download = 'ike-order-' + location.hash.slice(1, 13) + '.zip';
    download.hidden = false;
    status.textContent = 'The ZIP includes this proof, the original board reference, sign details and editable artwork.';
  } catch (error) {
    status.textContent = 'This proof could not be opened. Use the full link from Ike’s order email. Links are available for 30 days.';
  }
})();
