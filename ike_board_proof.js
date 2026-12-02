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

  function photoMeasurements(snapshot) {
    const evidence = snapshot.plankEvidence?.[0];
    const size = evidence?.layoutSize;
    const note = g.CountercraftCore.photoSizeNote(snapshot);
    if (!note || !size || !evidence || evidence.photoId !== size.photoId) return null;
    if (size.source === 'matched-tape' && evidence.sizeScan?.reference !== size.referenceId) return null;
    if (size.source === 'photo-card' && !['index-3x5','index-4x6'].includes(size.referenceType)) return null;
    return {note, mm:[size.lengthMm, size.widthMm, size.source === 'matched-tape' ? size.thicknessMm : null]};
  }

  function inchesForReview(mm) {
    return mm.map(value => Number.isFinite(value) ? String(Number((value / 25.4).toFixed(8))) : '');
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
      ['Plank', snapshot.stockId || 'Photographed board'], ['Board size', size],
      ['Requested pickup', snapshot.requestedPickup || 'No preference'], ['Notes', request.details.notes || 'None']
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
    return '<section class="cc-card cc-shop-proof"><h3>' + esc(title) + '</h3><div class="cc-preview"><img src="' +
      esc(request.proof.dataUrl) + '" alt="Exact saved proof"></div>' +
      (photos ? '<details><summary>Compare with the original board</summary>' + photos + '</details>' : '') +
      '<dl class="cc-summary">' + fields.map(([label, value]) => '<dt>' + esc(label) + '</dt><dd>' + esc(value) + '</dd>').join('') + '</dl></section>';
  }
  g.IkeBoardProof = Object.freeze({card, letteringNote, stationStyle, photoMeasurements, inchesForReview});
})(globalThis);
