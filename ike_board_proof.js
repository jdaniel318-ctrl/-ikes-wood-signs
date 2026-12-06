/* The private rehearsal and Ike's authenticated inbox read the same saved revision. */
(function (g) {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c =>
    ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));

  const originalStyle = 'ike-style-b';
  const modeledStyle = 'ike-style-b-modeled';

  function stationStyle(service, privatePreview) {
    const fonts = g.IkeCarveFonts.fonts;
    if (privatePreview || service?.styleBAlphabetSha256 === fonts[modeledStyle].sourceSha256) return modeledStyle;
    if (service?.styleBSourceSha256 === fonts[originalStyle].sourceSha256) return originalStyle;
    return null;
  }

  function letteringNote(design) {
    const letters = new Set();
    let hasStyle = false;
    for (const layer of g.CarvewrightCore.layerList(design)) {
      if (layer.type !== 'text' || layer.text?.fontId !== modeledStyle) continue;
      const font = g.IkeCarveFonts.fonts[modeledStyle];
      for (const ch of layer.text.value) {
        if (!font.glyphs[ch]?.d) continue;
        hasStyle = true;
        if (!font.referenceCharacters.includes(ch)) letters.add(ch);
      }
    }
    if (letters.size) return 'Modeled from Ike’s SMOKE HOLE! lettering: ' + [...letters].join(' · ') + '.';
    return hasStyle ? 'Letter shapes from Ike’s finished SMOKE HOLE! sign.' : '';
  }

function scaleTrace(card,profile) {
 const pair = p=>p.map(n=>Number(n).toFixed(2)).join(',');
 const endMarks=[...card.across,...card.down].map(p=>'<circle cx="'+Number(p[0])+'" cy="'+Number(p[1])+'" r="3" fill="white"/>').join('');
 const widths=profile&&card.endWidths?card.endWidths.map(line=>'<polyline points="'+line.map(pair).join(' ')+'" stroke="#ffffff" stroke-dasharray="5 3"/>').join(''):'';
 return widths+'<polygon points="'+card.reference.map(pair).join(' ')+'" fill="none" stroke="#ffe760"/><polyline points="'+card.across.map(pair).join(' ')+'" stroke="#00eaff"/><polyline points="'+card.down.map(pair).join(' ')+'" stroke="#00eaff"/>'+endMarks;
}
function scaleImage(photo,card,profile=false) {
 const width=card?.w||photo.width,height=card?.h||photo.height;
 return '<svg class="cc-scale-image" role="img" aria-label="Scale photograph of your board" viewBox="0 0 '+Number(width)+' '+Number(height)+'"><image href="'+esc(photo.dataUrl)+'" width="100%" height="100%"/><g stroke-width="2.3" fill="none">'+(card?scaleTrace(card,profile):'')+'</g></svg>';
}
  function measurementOverlay(snapshot) {
    const primary=snapshot.plankEvidence?.[0], size=primary?.layoutSize;
    if(size?.source!=='photo-card'||!g.CountercraftCore.photoSizeNote(snapshot))return '';
    const paired=size.method==='sightline-pair', id=paired?primary.photoId:size.scalePhotoId;
    const photo=snapshot.request.photos.find(p=>p.id===id);
    const card=snapshot.plankEvidence.find(e=>e?.photoId===id)?.sizeScan?.card;
    const pointsValid=(line,n)=>Array.isArray(line)&&line.length===n&&line.every(pt=>Array.isArray(pt)&&pt.length===2&&pt.every(Number.isFinite));
    if(!photo||!card||!pointsValid(card.reference,4)||!pointsValid(card.down,2)||!pointsValid(card.across,2))return '';
    const profile=paired&&Array.isArray(size.profile)&&size.profile.length===2&&size.profile.every(Number.isFinite)
      &&Array.isArray(card.endWidths)&&card.endWidths.length===2&&card.endWidths.every(line=>pointsValid(line,2));
    const note=profile?' Widths at the dashed lines, 5% in from each end: '+size.profile.map(v=>(v/25.4).toFixed(1)+' in').join(' / ')+'.':'';
    return '<details class="cc-shop-edges"><summary>See where the board was measured</summary>'+scaleImage(photo,card,profile)+'<p>Blue marks length and center width.'+note+'</p></details>';
  }

  function photoMeasurements(snapshot) {
    const evidence = snapshot.plankEvidence?.[0];
    const size = evidence?.layoutSize;
    const note = g.CountercraftCore.photoSizeNote(snapshot);
    if (!note || !size || !evidence || evidence.photoId !== size.photoId) return null;
    if (size.source === 'matched-tape' && evidence.sizeScan?.reference !== size.referenceId) return null;
    if (size.source === 'photo-card' && !['index-3x5','index-4x6'].includes(size.referenceType)) return null;
    if(size.method==='sightline-single'&&size.layoutOnly)return {note,mm:[null,null,null]};
    if(size.source==='matched-tape')return {note:note+' Later tape photo reads about 24 in. Check the length on this board.',mm:[null,size.widthMm,size.thicknessMm]};
    if(size.method==='sightline-pair')return {note,mm:[size.lengthMm,size.widthMm,null].map(v=>v===null?null:Math.round(v/25.4*100)/100*25.4)};
    return {note, mm:[size.lengthMm, size.widthMm, size.source === 'matched-tape' ? size.thicknessMm : null]};
  }

  function inchesForReview(mm) {
    return mm.map(value => Number.isFinite(value) ? String(Number((value / 25.4).toFixed(8))) : '');
  }

  function requestDetails(snapshot) {
    const request = snapshot.request;
    const customer = request.customer || {};
    const preference = snapshot.contactPreference;
    const fields = [];
    for (const method of (preference === 'phone' ? ['phone', 'email'] : ['email', 'phone'])) {
      if (!customer[method]) continue;
      const label = method === 'phone' ? 'Phone' : 'Email';
      fields.push([method === preference ? label + ' (preferred)' : label, customer[method]]);
    }
    if (snapshot.requestedPickup) fields.push(['Requested pickup', snapshot.requestedPickup]);
    if (request.details?.notes) fields.push(['Customer note', request.details.notes]);
    if (!fields.length) return '';
    return '<dl class="cc-summary cc-order-details">' + fields.map(([label, value]) =>
      '<dt>' + esc(label) + '</dt><dd>' + esc(value) + '</dd>').join('') + '</dl>';
  }

  function woodLine(snapshot) {
    const p=snapshot.price || {};
    const inches=p.nominalInches || (p.pricingFeet>0 ? p.pricingFeet*12 : 0);
    const pieces=[];
    if(p.species) pieces.push(esc(p.species));
    if(inches>0 && p.basis!=='measured') pieces.push(esc(Number(inches.toFixed(2)))+' in stock');
    const feet=p.pricingFeet || inches/12;
    const rateTotal=Number.isFinite(feet) && feet>0 && p.centsPerFoot>0 && p.quantity>0
      ? Math.round(feet*p.centsPerFoot)*p.quantity : null;
    const prefix=p.totalCents!==rateTotal ? 'Request price ' : p.basis==='photo' ? 'About ' : '';
    const price=Number.isSafeInteger(p.totalCents)
      ? prefix+'$'+(p.totalCents/100).toFixed(2) : 'Wood price to confirm';
    if(p.quantity>1) pieces.push(esc(p.quantity)+' boards');
    pieces.push('<strong>'+price+'</strong>');
    return '<figcaption class="cc-board-price">'+pieces.join('<span aria-hidden="true"> · </span>')+'</figcaption>';
  }

  function card(snapshot, title) {
    const request = snapshot.request;
    const text = g.CarvewrightCore.layerList(request.design).filter(layer => layer.type === 'text');
    const labels = text.filter(layer => layer.text.value.trim()).map(layer =>
      g.IkeCarveFonts.fonts[layer.text.fontId]?.name || layer.text.fontId);
    const board = g.CountercraftCore.boardSummary(snapshot);
    const size = board.measured ? board.dimensions : g.CountercraftCore.photoSizeNote(snapshot) || 'Ike will confirm the dimensions';
    const fields = [
      ['Wording', text.map(layer => layer.text.value).join('\n') || 'Artwork only'],
      ['Lettering in proof', [...new Set(labels)].join(', ') || 'Artwork only'],
      ['Finish / quantity', request.details.finish + ' · ' + request.details.quantity],
      ['Lettering request', snapshot.lettering ? 'Ike Style ' + snapshot.lettering.style +
        (snapshot.lettering.resolved ? ' · matching proof proposed' : ' · matching proof needed') : 'As shown in proof'],
      ['Plank', snapshot.stockId || 'Photographed board']
    ];
    const source = letteringNote(request.design);
    if (source) fields.splice(2, 0, ['Style B letter shapes', source]);
    if (board.measured) fields.push(['Confirmed wood',board.species], ['Edge margin',board.marginInches + ' in']);
    for (const evidence of snapshot.plankEvidence || []) {
      if (evidence.species?.candidateName || evidence.length?.candidateFeet)
        fields.push(['Photo estimate', [evidence.species?.candidateName, evidence.length?.candidateFeet && evidence.length.candidateFeet + ' ft family'].filter(Boolean).join(' · ')]);
    }
    const photos = request.photos.map((photo, i) =>
      '<figure><a href="' + esc(photo.dataUrl) + '" target="_blank" rel="noopener"><img src="' + esc(photo.dataUrl) + '" alt="' + (i ? 'Additional reference photo' : 'Original board photograph') +
      '"></a><figcaption>' + (i ? 'Reference ' + i : 'Original board') + '</figcaption></figure>').join('');
    return '<section class="cc-card cc-shop-proof"><h3>' + esc(title) + '</h3><figure class="cc-proof-figure"><div class="cc-preview"><img src="' +
      esc(request.proof.dataUrl) + '" alt="Exact saved proof"></div>'+ woodLine(snapshot) + '</figure>' +
      (photos ? '<details><summary>Compare with the original board</summary>' + photos + '</details>' : '') +
      '<details class="cc-cut"><summary>Cut measurements</summary><p>' +
      esc(board.measured ? 'Shop-confirmed dimensions · '+inchesForReview(snapshot.boardSpec.actualMm).join(' × ')+' in' : 'Ike must confirm the cutting dimensions.')+'</p>'+
      (!board.measured && g.CountercraftCore.photoSizeNote(snapshot)?'<p>'+esc(size)+'</p>':'')+measurementOverlay(snapshot)+'</details><dl class="cc-summary">'  + fields.map(([label, value]) => '<dt>' + esc(label) + '</dt><dd>' + esc(value) + '</dd>').join('') + '</dl></section>';
  }
  g.IkeBoardProof = Object.freeze({card, woodLine, requestDetails, scaleImage, measurementOverlay, letteringNote, stationStyle, photoMeasurements, inchesForReview});
})(globalThis);
