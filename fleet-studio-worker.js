/* One worker, encoder and private memory filesystem per export. */
'use strict';
let encoder;
self.onmessage=async ({data})=>{
  try{
    if(data.type==='start'){
      importScripts('studio-mp4-encoder.js');
      encoder=await HME.createH264MP4Encoder();
      encoder.width=data.width;encoder.height=data.height;encoder.frameRate=data.fps;
      encoder.quantizationParameter=24;encoder.initialize();
      self.postMessage({type:'ready'});
    }else if(data.type==='frame'){
      encoder.addFrameRgba(new Uint8Array(data.bytes));
      self.postMessage({type:'ready'});
    }else if(data.type==='finish'){
      encoder.finalize();
      const bytes=encoder.FS.readFile(encoder.outputFilename);
      self.postMessage({type:'complete',bytes:bytes.buffer},[bytes.buffer]);
    }
  }catch{
    self.postMessage({type:'error'});
  }
};
