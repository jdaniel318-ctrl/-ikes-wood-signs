'use strict';
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const Core=require(process.cwd()+'/ike_shop_core.js');
const copy=v=>JSON.parse(JSON.stringify(v));
function add(ctx,file,name){
 const src=fs.readFileSync(file,'utf8'), start=src.indexOf('function '+name+'(');
 assert(start>-1);
 const rest=src.slice(start),end=rest.search(/\n {0,2}(?:async )?function /);
 vm.runInContext(rest.slice(0,end),ctx);
}
const reading={photoId:'photo-1',method:'customer-tape',lengthMm:598.4875,widthMm:234.95};
const stored=(feet,basis='selected')=>({species:'Cedar',feet,centsPerFoot:900,basis});
const counterState={request:{details:{quantity:1}},stockId:'',plankEvidence:[{species:{candidateId:'cedar'},sizeScan:{},pricingLengthFeet:2}]};
const context={flow:{state:()=>counterState},C:{price:(_p,_id,n)=>({quantity:n,totalCents:null}),photoSizeNote:()=>true},
  S:Core,preview:true,pub:{rates:[{species:'Cedar',centsPerFoot:900}]},g:{CountercraftRecognition:{species:()=>({speciesResolved:true,speciesName:'Cedar'}),pricingLength:()=>0}},
  invalidate:()=>{},priceFields:()=>{}};
vm.createContext(context); add(context,'countercraft_customer.js','currentPrice');add(context,'ike_shop.js','recordReading');
const checks=[];
function check(name,fn){try{fn();checks.push({name,pass:true})}catch(e){checks.push({name,pass:false,error:e.message})}}
check('counter: class first',()=>{assert.equal(context.currentPrice().totalCents,1800);counterState.plankEvidence[0].layoutSize=copy(reading);const q=context.currentPrice();assert.equal(q.totalCents,1800);assert.equal(q.measuredLengthMm,598.4875);counterState.request.details.quantity=2;assert.equal(context.currentPrice().totalCents,3600)});
check('counter: measurement first, select later',()=>{counterState.request.details.quantity=1;counterState.plankEvidence[0].layoutSize=copy(reading);counterState.plankEvidence[0].pricingLengthFeet=0;assert.equal(context.currentPrice().totalCents,null);counterState.plankEvidence[0].pricingLengthFeet=2;assert.equal(context.currentPrice().totalCents,1800)});
check('counter: fractional input is not a stock class',()=>{counterState.plankEvidence[0].pricingLengthFeet=2.5;assert.equal(context.currentPrice().totalCents,null)});
check('shop: class first',()=>{const s={request:{details:{quantity:2,plankQuote:stored(2)}}};context.recordReading(s,reading);assert.equal(Core.woodTotalCents(s.request.details.plankQuote,2),3600);assert.equal(s.request.details.plankMeasurement.widthMm,234.95)});
check('shop: photo price remains provisional when measurement lands',()=>{const s={request:{details:{quantity:1,plankQuote:stored(2,'photo')}}};context.recordReading(s,reading);assert.equal(Core.woodTotalCents(s.request.details.plankQuote,1),1800);assert.equal(s.request.details.plankQuote.basis,'photo')});
check('shop: measurement alone is not a stock price',()=>{const s={request:{details:{quantity:1,plankQuote:stored(0,'photo')}}};context.recordReading(s,reading);assert.equal(Core.woodTotalCents(s.request.details.plankQuote,1),null);assert.equal(s.request.details.plankMeasurement.lengthMm,598.4875)});
check('separate decimal price calculator math unchanged',()=>assert.equal(Core.woodTotalCents(stored(2.5),1),2250));
add(context,'ike_photo_size.js','photoEvidence');
check('photo match is only a suggestion and preserves independent measurements',()=>{
 const given={reference:'known',card:{quality:'fixture'},shopPaperReading:reading};
 const out=context.photoEvidence(given);
 assert.equal(out.reference,null);assert.equal(out.referenceCandidate,'known');
 assert.equal(out.shopPaperReading,reading);assert.equal(given.reference,'known');
 const existing={reference:null,referenceCandidate:'possible'};
 assert.equal(context.photoEvidence(existing),existing);
});
console.log(JSON.stringify(checks,null,2));if(checks.some(x=>!x.pass))process.exitCode=1;
