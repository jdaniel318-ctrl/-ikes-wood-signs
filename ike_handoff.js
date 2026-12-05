/* Ike's proof and artwork desk. The rehearsal has no storage or network transport. */
(function (g) {
  'use strict';
  const core = g.CountercraftCore, design = g.CarvewrightCore, fonts = g.IkeCarveFonts;
  const clone = value => structuredClone(value);
  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  function button(label, action, secondary = true) {
    const node = element('button', label, secondary ? 'cc-secondary' : '');
    node.type = 'button'; node.onclick = action; return node;
  }
  function photoFor(request) {
    return request.photos.find(photo => photo.id === request.board?.photoId) || request.photos[0];
  }
  function wording(snapshot) {
    return design.layerList(snapshot.request.design).filter(layer => layer.type === 'text')
      .map(layer => layer.text.value).join(' · ') || 'Artwork';
  }
  function figure(title, url) {
    const fig = element('figure', undefined, 'ike-proof-figure'), image = document.createElement('img');
    image.src = url; image.alt = title; fig.append(image, element('figcaption', title)); return fig;
  }
  function proofPair(host, original, current, revision) {
    const grid = element('div', undefined, 'ike-proof-pair');
    grid.append(figure('Customer’s original proof', original.request.proof.dataUrl));
    if (revision > 1) grid.append(figure('Revision ' + revision + ' proof', current.request.proof.dataUrl));
    else grid.append(figure('Original board photo', photoFor(original.request).dataUrl));
    host.append(grid);
  }
  function artCheck(snapshot) {
    core.checkBoard(snapshot, null, true);
    const request=snapshot.request;
    if(request.board)g.BoardcraftPhoto.checkHandoff(request.design,photoFor(request),request.board,snapshot.plankEvidence?.[0]?.boardArea,fonts);
    if (snapshot.lettering && !snapshot.lettering.resolved) throw Error('Confirm the agreed lettering with the customer first.');
    const layout = design.layout(snapshot.request.design, fonts);
    if (!layout.ok || layout.blank) throw Error(layout.errors.join(' ') || 'Add lettering or artwork first.');
    const geometry = g.CarvewrightPortable.normalizedContours(snapshot.request.design, fonts);
    if (!geometry.contours.length) throw Error('No closed contours found.');
    return geometry;
  }
  function save(body, mime, name) {
    const url = URL.createObjectURL(new Blob([body], {type:mime})), link = document.createElement('a');
    link.href = url; link.download = name; document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  function outlines(host, {snapshot, number, revision, approved, guard, verify}) {
    const active = () => host.isConnected && guard();
    const request = snapshot.request, result = design.layout(request.design, fonts);
    const h = element('h3','Carvewright outlines'), note = element('p', undefined, 'cc-note');
    host.append(h, note);
    if (!result.ok || result.blank) {note.textContent = 'This design has no valid artwork to inspect.'; return;}
    const frame = element('div', undefined, 'ike-outline-frame'), sheet = document.createElementNS('http://www.w3.org/2000/svg','svg');
    const stock = request.design.stock;
    sheet.setAttribute('viewBox', '0 0 '+stock.widthMm+' '+stock.heightMm);
    sheet.setAttribute('role','img'); sheet.setAttribute('aria-label','Letter outlines from the saved design');
    sheet.innerHTML = design.renderPaths(result); frame.append(sheet);host.append(frame);
    note.textContent = 'These lines follow the letter edges. Compare small details, such as the dot over an i and the inner curve of an R, with the filled proof.';
    const measured = core.checkBoard(snapshot);
    const info = element('p', undefined, 'cc-note');host.append(info);
    if (!measured) {
      const photo = g.IkeBoardProof.photoMeasurements(snapshot);
      info.textContent = photo ? photo.note + ' Confirm the plank dimensions before exporting.' :
        'Board size is provisional. Record the actual plank dimensions and review the proof before exporting.';
      return;
    }
    info.textContent = 'Measured board · '+measured.actualMm.map(n=>Number(n.toFixed(3))).join(' × ')+' mm. SVG keeps the font curves. DXF combines overlapping letters into closed outlines.';
    if (!approved) {host.append(element('p','Customer approval is needed for this revision before export.'));return;}
    const actions = element('div', undefined, 'cc-buttons'), status = element('p', undefined, 'cc-note');
    status.setAttribute('role','status');host.append(actions,status);
    let busy=false;
    for(const type of ['SVG','DXF']) {
      actions.append(button('Save '+type+' for VCarve',async () => {
        if (!active() || busy) return;
        busy=true;
        try {
          await verify();
          if (!active()) return;
          const geometry = artCheck(snapshot), d = request.design;
          const body = type === 'SVG' ? design.toSvg(d,fonts) : g.CarvewrightPortable.toDxf(d,fonts).text;
          save(body,type==='SVG'?'image/svg+xml':'application/dxf',number+'-r'+revision+'.'+type.toLowerCase());
          status.textContent = geometry.contours.length+' closed contours checked. Import in millimeters and compare the artwork size before toolpath setup.';
        } catch (error) {if(active()) status.textContent=error.message;}
        finally {busy=false;}
      }));
    }
  }

  // The customer form only reaches this notebook through an explicit private Engine rehearsal.
  function rehearsal() {
    const jobs = new Map(), byRequest = new Map();
    function receive(snapshot) {
      const key=snapshot.request.id;
      if(byRequest.has(key)) return byRequest.get(key);
      if(jobs.size>=2) throw Error('Both boards are in this rehearsal. End it to start a new pair.');
      const number='IKE-TEST-'+crypto.randomUUID().slice(0,8).toUpperCase()+'-'+(jobs.size+1);
      const stored={number, versions:[clone(snapshot)],accepted:1};
      jobs.set(number,stored);byRequest.set(key,number);return number;
    }
    function read(number) {
      const job=jobs.get(number);if(!job)throw Error('This test request is no longer open.');
      return clone(job);
    }
    function propose(number, expected, snapshot) {
      const job=jobs.get(number);if(!job||job.versions.length!==expected)throw Error('Reopen the current test revision.');
      if(job.versions.length>=8)throw Error('End this rehearsal before testing more revisions.');
      job.versions.push(clone(snapshot));
    }
    function accept(number,expected,snapshot) {
      const job=jobs.get(number);if(!job||job.versions.length!==expected)throw Error('The proposal changed. Review it again.');
      job.versions[expected-1]=clone(snapshot);job.accepted=expected;
    }
    return {receive,read,propose,accept,numbers:()=>Array.from(jobs.keys()),clear(){jobs.clear();byRequest.clear();}};
  }
  function shopTest({host,book,number,guard,showList}) {
    const active=()=>host.isConnected&&guard();
    const job=book.read(number), revision=job.versions.length, current=job.versions.at(-1);
    host.replaceChildren();host.append(button('Back to simulated orders',showList),element('h1',wording(current)),
      element('p',number+' · Revision '+revision+' · '+(job.accepted===revision?'Customer approved':'Proposed change')));
    const styles=design.layerList(current.request.design).filter(l=>l.type==='text'&&l.text.value.trim())
      .map(l=>fonts.fonts[l.text.fontId]?.name||l.text.fontId);
    host.append(element('p',[...new Set(styles)].join(' · ')+' · '+(current.request.customer.name||'Test customer'),'cc-note'));
    proofPair(host,job.versions[0],current,revision);
    const requestCard=element('section',undefined,'cc-card');
    requestCard.append(element('h2','Customer request'));
    requestCard.insertAdjacentHTML('beforeend',g.IkeBoardProof.requestDetails(current));
    requestCard.append(element('p','Finish · '+current.request.details.finish));
    host.append(requestCard);
    const photoSize=g.IkeBoardProof.photoMeasurements(current);
    const measurements=g.IkeBoardProof.inchesForReview(current.boardSpec?.actualMm || photoSize?.mm || []);
    const card=element('section',undefined,'cc-card'), tools=element('section',undefined,'cc-card');
    host.append(card,tools);card.append(element('h2','Ike’s board check'),
      element('p',photoSize ? photoSize.note+' Check these readings against this plank and fill in any missing dimension.' : current.boardSpec ? 'These dimensions were confirmed by the shop.' : 'This photo has no applied scale. Enter the dimensions from this plank.','cc-note'));
    const fields=element('div',undefined,'ike-measures'), indexes=['Length (in)','Width at center (in)','Thickness (in)'];
    const inputs=indexes.map((label,i)=>{const wrap=element('label',label),input=element('input');input.type='text';input.inputMode='decimal';
      input.value=measurements[i] || '';
      wrap.append(input);fields.append(wrap);return input;});
    const trace=g.IkeBoardProof.measurementOverlay(current);
    if(trace)card.insertAdjacentHTML('beforeend',trace);
    card.append(fields);
    const error=element('p',undefined,'cc-note');error.setAttribute('role','status');
    card.append(button(photoSize?'Confirm size and open Carvewright':'Open layout in Carvewright',()=>{
      if(!active())return;
      try{
        const mm=core.measurementsFromInches(inputs.map(n=>n.value));
        if(!mm)throw Error('Enter the three measurements from this plank in decimal inches.');
        const next=clone(current), r=next.request,p=photoFor(r),old=r.design.stock;
        const newFace=Math.abs(mm[0]-old.widthMm)>0.000001||Math.abs(mm[1]-old.heightMm)>0.000001;
        next.stockId=number;
        next.boardSpec={source:'shop-measured',stockId:number,stockRevision:revision+1,publicationRevision:1,species:old.species||'Shop board',actualMm:mm};
        r.design.stock={...old,id:number,species:next.boardSpec.species,widthMm:mm[0],heightMm:mm[1],thicknessMm:mm[2]};
        if(newFace||!r.board)r.board=g.BoardcraftPhoto.createBoard(r.design,p,r.board?.quarterTurns||0,next.plankEvidence?.[0]?.boardArea);
        g.CarvewrightStudio.openEmbedded({parent:host,guard:active,draft:r.design,measuredStock:next.boardSpec,
          boardPhoto:{photo:p,board:r.board,boardArea:next.plankEvidence?.[0]?.boardArea},onUse:async (draft,board,area)=>{
            g.BoardcraftPhoto.checkHandoff(draft,p,board,area,fonts);
            next.plankEvidence ||= [];
            const evidence=next.plankEvidence[0] ||= {photoId:p.id};
            evidence.boardArea=clone(area);delete evidence.needsPlacement;
            r.design=draft;r.board=board;core.checkBoard(next,null,true);
            next.request=await g.IkeShopCore.review(r,fonts);delete next.approval;
            if(!active())throw Error('Reopen the test request.');
            book.propose(number,revision,next);
          },onClose:()=>{if(active())shopTest({host,book,number,guard,showList});}});
      }catch(e){error.textContent=e.message;}
    },false),error);
    if(job.accepted!==revision) {
      const review=element('section',undefined,'cc-card');host.append(review);
      review.append(element('h3','Rehearse customer approval'),element('p','Compare the original and revised proofs above.','cc-note'));
      const consent=element('input');consent.type='checkbox';const label=element('label',undefined,'cc-check');
      label.append(consent,document.createTextNode('I approve the placement and wording shown in revision '+revision+'.'));
      review.append(label,button('Approve this test revision',async()=>{
        if(!active())return;
        try{if(!consent.checked)throw Error('Check the proof approval first.');
          const accepted=await core.approve(current,fonts);if(!active())return;
          book.accept(number,revision,accepted);shopTest({host,book,number,guard,showList});
        }catch(e){error.textContent=e.message;}
      }));
    }
    outlines(tools,{snapshot:current,number,revision,approved:job.accepted===revision,guard:active,
      verify:async()=>{if(!await g.IkeShopCore.approvalMatches(current.request,fonts) ||
        current.approval?.digest!==await core.approvalDigest(current))throw Error('The saved proof did not match this revision.');}});
  }
  g.IkeHandoff=Object.freeze({proofPair,outlines,rehearsal,shopTest,wording});
})(globalThis);
