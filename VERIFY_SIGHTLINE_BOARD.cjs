'use strict';
const assert=require('node:assert/strict');
const Flow=require('./countercraft_flow.js');
const core=require('./countercraft_core.js');
require('./ike_board_proof.js');
const proof=globalThis.IkeBoardProof;

const flow=Flow.create(), s=flow.state();
const photo=id=>({id,width:900,height:400,mime:'image/jpeg',sha256:'a'.repeat(64),dataUrl:'data:image/jpeg;base64,/9j/2Q=='});
const card={w:900,h:400,reference:[[20,20],[120,20],[120,80],[20,80]],
  across:[[10,200],[890,200]],down:[[450,10],[450,390]],endWidths:[[[54,12],[54,380]],[[846,15],[846,385]]]};
const [first,second]=['board-a','board-b'].map(photo);
flow.addPhoto(first);s.plankEvidence.push({photoId:first.id,sizeScan:{card}});
flow.applyPhotoSize({source:'photo-card',method:'sightline-single',referenceType:'index-3x5',lengthMm:630,widthMm:235,scalePhotoId:first.id,layoutOnly:true});
assert.deepEqual(proof.photoMeasurements(s).mm,[null,null,null]);
flow.addPhoto(second);s.plankEvidence.push({photoId:second.id,sizeScan:{card},scaleView:true});
flow.applyPhotoSize({source:'photo-card',method:'sightline-pair',referenceType:'index-3x5',lengthMm:609.6,widthMm:234.95,scalePhotoId:second.id,matchedPoints:40,profile:[215.9,238.125]});
assert.match(core.photoSizeNote(s),/Two Sightline photos/);
assert.deepEqual(proof.inchesForReview(proof.photoMeasurements(s).mm),['24','9.25','']);
assert.match(proof.measurementOverlay(s),/8.5 in \/ 9.4 in/);
const restored=Flow.create();restored.restore(s);
assert.match(core.photoSizeNote(restored.state()),/Two Sightline photos/);
s.request.photos[1]=photo('different');
assert.equal(proof.photoMeasurements(s),null);
assert.equal(proof.measurementOverlay(s),'');
flow.clearPhotoSize();assert.equal(core.photoSizeNote(s),'');
console.log('PASS board evidence, shop handoff, center and end overlays, restored and stale views');
