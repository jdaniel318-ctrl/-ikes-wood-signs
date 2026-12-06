/* Fleet Studio. All speech and speaker references are processed in this worker. */
'use strict';
const rate = 22050, size = 1024, hop = 256, bins = 513;
const windowFn = Float32Array.from({length:size}, (_,n) => .5 - .5 * Math.cos(2*Math.PI*n/size));
const cos = Float64Array.from({length:size/2}, (_,n) => Math.cos(-2*Math.PI*n/size));
const sin = Float64Array.from({length:size/2}, (_,n) => Math.sin(-2*Math.PI*n/size));
const reversal = Uint16Array.from({length:size}, (_,i) => {
  let j=0;
  for(let bit=0;bit<10;bit++){j=(j<<1)|(i&1);i>>=1;}
  return j;
});
function spectrum(x, timeFirst) {
  const frames = Math.max(1,Math.floor(x.length/hop));
  const out = new Float32Array(frames*bins), re=new Float64Array(size), im=new Float64Array(size);
  for(let f=0;f<frames;f++){
    for(let k=0;k<size;k++){
      let j=f*hop+k-384;
      if(j<0)j=-j;
      if(j>=x.length)j=Math.max(0,2*x.length-2-j);
      re[reversal[k]]=(x[j]||0)*windowFn[k];im[reversal[k]]=0;
    }
    for(let stride=2;stride<=size;stride*=2){
      const h=stride/2,step=size/stride;
      for(let start=0;start<size;start+=stride)for(let k=0;k<h;k++){
        const a=start+k,b=a+h,t=k*step;
        const r=cos[t]*re[b]-sin[t]*im[b],i=cos[t]*im[b]+sin[t]*re[b];
        re[b]=re[a]-r;im[b]=im[a]-i;re[a]+=r;im[a]+=i;
      }
    }
    for(let k=0;k<bins;k++)out[timeFirst?f*bins+k:k*frames+f]=Math.sqrt(re[k]*re[k]+im[k]*im[k]+.000001);
  }
  return new ort.Tensor('float32',out,timeFirst?[1,frames,bins]:[1,bins,frames]);
}
async function bytes(name){
  const r=await fetch(new URL(name,self.location.href));
  if(!r.ok)throw Error('Install all VoiceDesk files next to Fleet Studio.');
  return new Uint8Array(await r.arrayBuffer());
}
const report = message => self.postMessage({message});
function clean(x,sr){
  const out=new Float32Array(x.length), pole=Math.exp(-2*Math.PI*65/sr);
  const a=Math.exp(-1/(.012*sr)),r=Math.exp(-1/(.14*sr));
  let last=0,hp=0,env=0,peak=0;
  for(let i=0;i<x.length;i++){
    hp=pole*(hp+x[i]-last);last=x[i];
    const v=Math.abs(hp),c=v>env?a:r;env=c*env+(1-c)*v;
    const gain=env>.105?Math.pow(.105/env,.34):1;
    out[i]=hp*gain*1.45;peak=Math.max(peak,Math.abs(out[i]));
  }
  const ceiling=.93/Math.max(peak,.93);
  if(ceiling<1)for(let i=0;i<out.length;i++)out[i]*=ceiling;
  return out;
}
async function speaker(x){
  const ref=await ort.InferenceSession.create(await bytes('fleet-speaker.bin'),{executionProviders:['wasm']});
  try{
    const averaged=new Float32Array(256);let count=0;
    const groups=x.length>rate*12?4:1;
    for(let i=0;i<groups;i++){
      const begin=Math.floor(x.length*i/groups),end=Math.floor(x.length*(i+1)/groups);
      const span=Math.min(end-begin,rate*4),step=Math.floor(rate/4);
      let best=begin,energy=-1;
      for(let p=begin;p<=end-span;p+=step){
        let sum=0;for(let n=p;n<p+span;n+=8)sum+=x[n]*x[n];
        if(sum>energy){best=p;energy=sum;}
      }
      if(energy/Math.max(1,span/8)<.000003)continue;
      const inputs=spectrum(x.subarray(best,best+span),true);
      const result=await ref.run({spec:inputs});
      const se=Object.values(result)[0];for(let j=0;j<256;j++)averaged[j]+=se.data[j];
      se.dispose();inputs.dispose();count++;
    }
    if(!count)throw Error('The recording is too quiet to learn a voice profile.');
    return averaged.map(v=>v/count);
  }finally{await ref.release();}
}
async function convert(x,src,target,impression){
  const chunks=await Promise.all([0,1,2].map(n=>bytes('fleet-color-'+n+'.bin')));
  const model=new Uint8Array(chunks.reduce((n,c)=>n+c.length,0));let offset=0;
  for(const part of chunks){model.set(part,offset);offset+=part.length;}
  const vc=await ort.InferenceSession.create(model,{executionProviders:['wasm']});
  const se=v=>new ort.Tensor('float32',v,[1,256,1]);
  const from=se(src),to=se(Float32Array.from(target)),out=new Float32Array(x.length);
  let seed=19523;
  function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed+.5)/4294967296;}
  try{
    const span=hop*180, context=hop*25,blend=hop*4;
    for(let p=0;p<x.length;p+=span){
      const left=Math.max(0,p-context),end=Math.min(p+span,x.length);
      const right=Math.min(x.length,end+context+blend);
      const window=new Float32Array(Math.ceil((right-left)/hop)*hop);window.set(x.subarray(left,right));
      const spec=spectrum(window,false),frames=spec.dims[2];
      const noise=new Float32Array(192*frames);
      for(let j=0;j<noise.length;j+=2){
        const magnitude=Math.sqrt(-2*Math.log(random())),angle=2*Math.PI*random();
        noise[j]=magnitude*Math.cos(angle);if(j+1<noise.length)noise[j+1]=magnitude*Math.sin(angle);
      }
      const epsilon=new ort.Tensor('float32',noise,[1,192,frames]);
      const result=await vc.run({spec,noise:epsilon,src_se:from,tgt_se:to});
      const wave=Object.values(result)[0], samples=wave.data;
      for(let k=p;k<Math.min(x.length,end+blend);k++){
        const mix=p&&k<p+blend?(k-p)/blend:1;
        out[k]=out[k]*(1-mix)+samples[k-left]*mix;
      }
      wave.dispose();spec.dispose();epsilon.dispose();
      report('Shaping voice · '+Math.round(end/x.length*100)+'%');
    }
  }finally{from.dispose();to.dispose();await vc.release();}
  // Match speech level to the clean take, with one gain for the whole recording.
  let xx=0,yy=0,peak=0;
  for(let i=0;i<x.length;i++){xx+=x[i]*x[i];yy+=out[i]*out[i];peak=Math.max(peak,Math.abs(out[i]));}
  if(!Number.isFinite(yy)||yy<1e-7)throw Error('The voice model could not render this take.');
  const gain=Math.min(Math.sqrt(xx/yy),.93/Math.max(.001,peak),4);
  // Keep the high-frequency consonants from the performance. Blend the modeled
  // tone below the crossover, where a more forceful character is easiest to hear.
  const pole=Math.exp(-2*Math.PI*(impression?1750:1250)/rate);
  const amount=impression?.78:.45;
  let lowSource=0,lowConversion=0,mixedPeak=0;
  for(let i=0;i<out.length;i++){
    lowSource=(1-pole)*x[i]+pole*lowSource;
    lowConversion=(1-pole)*gain*out[i]+pole*lowConversion;
    out[i]=x[i]+amount*(lowConversion-lowSource);
    mixedPeak=Math.max(mixedPeak,Math.abs(out[i]));
  }
  if(mixedPeak>.94){const trim=.94/mixedPeak;for(let i=0;i<out.length;i++)out[i]*=trim;}
  return out;
}
self.onmessage=async({data})=>{
  try{
    const x=clean(data.samples,data.rate);
    if(data.style==='clean'){self.postMessage({samples:x,rate:data.rate},[x.buffer]);return;}
    report('Opening on-device voice model…');
    importScripts('ort.wasm.min.js');
    ort.env.wasm.numThreads=1;ort.env.wasm.proxy=false;
    ort.env.wasm.wasmPaths=new URL('./',self.location.href).href;
    const source=await speaker(x);
    if(data.style==='profile'){self.postMessage({profile:Array.from(source)});return;}
    let target=data.target;
    if(!target){
      const voices=JSON.parse(new TextDecoder().decode(await bytes('fleet-cast-characters.json?v=b1ac3a91a3d4')));
      const actor=voices[data.style];
      if(!actor)throw Error('Unknown voice.');
      const amount=data.impression ? .98 : .85;
      target=actor.map((v,i)=>v*amount+source[i]*(1-amount));
    }
    const out=await convert(x,source,target,data.impression);
    self.postMessage({samples:out,rate},[out.buffer]);
  }catch(e){self.postMessage({error:typeof e.message==='string'?e.message:'This device could not open the voice model.'});}
};
