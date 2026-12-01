/* The private rehearsal and Ike's authenticated inbox read the same saved revision. */
(function (g) {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c =>
    ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));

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
  g.IkeBoardProof = Object.freeze({card});
})(globalThis);
