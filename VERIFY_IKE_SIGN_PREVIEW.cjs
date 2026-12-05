'use strict';
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const scripts = name => fs.readFileSync(path.join(__dirname, name), 'utf8');
const customer = scripts('countercraft_customer.js');
const fonts = require('./carve_fonts.js');
const design = require('./carvewright_core.js');
const context = {
  C: require('./countercraft_core.js'), D: design, F: fonts,
  g: {CarvewrightCore: design, IkeCarveFonts: fonts},
  esc: text => String(text ?? '').replaceAll('<', '&lt;'),
  preview: true, sampleStock: {id:'SAMPLE-24'}, fieldError: '', proofMarkup: () => '<svg>customer proof</svg>',
  words: d => d.text.value, money: () => 'Ike will confirm the price', currentPrice: () => ({totalCents:null})
};
vm.createContext(context);
const functions = (source, names) => {
  for (const name of names) {
    const start = source.indexOf('function '+name+'(');
    assert(start >= 0, name);
    const rest = source.slice(start);
    const match = /\n(?:async )?function |\nconst |\n  function /.exec(rest);
    vm.runInContext(rest.slice(0, match ? match.index : rest.length),context);
  }
};
functions(customer, ['woodPriceText','isStyleB','styleNote','savedSpecs','contactStep','reviewWoodPrice','reviewStep']);
const draft = design.createDraft();
draft.text.fontId = 'ike-style-b-modeled';
draft.text.value = 'Andie Rose';
const state = {request:{design:draft,details:{finish:'Painted',notes:'<note>'},customer:{name:'Example',email:'sample@example.invalid'}}, contactPreference:'email',requestedPickup:'Before Saturday'};
context.flow={state:()=>state};
context.snapshot=()=>state;
assert.equal(context.styleNote(),'');
assert.match(context.savedSpecs(state),/Ike’s Style B/);
assert.doesNotMatch(context.reviewStep(state),/modeled|SMOKE HOLE|rack|outline|Edge margin|Sightline/i);
assert.match(context.reviewStep(state),/Before Saturday/);
assert.match(context.reviewStep(state),/customer proof/);
assert.match(context.reviewStep(state),/&lt;note>/);
assert.match(context.contactStep(state),/customer proof/);
assert.match(context.contactStep(state),/<details[^>]* open>/);
draft.text.fontId='ike-style-b';draft.text.value='SMOKE HOLE!';
assert.equal(context.styleNote(),'');
draft.text.value='Andie Rose';
assert.match(context.styleNote(),/Choose another lettering style/);
vm.runInContext(scripts('ike_board_proof.js'),context);
context.CarvewrightCore=design;context.IkeCarveFonts=fonts;
draft.text.fontId='ike-style-b-modeled';
assert.match(context.IkeBoardProof.letteringNote(draft),/SMOKE HOLE/);
const details = context.IkeBoardProof.requestDetails;
assert.match(details(state), /Email \(preferred\)/);
assert.match(details(state), /&lt;note&gt;/);
assert.match(details(state), /Requested pickup<\/dt><dd>Before Saturday/);
const phoneFirst = structuredClone(state);
phoneFirst.request.customer.phone = '555-0100';
phoneFirst.contactPreference = 'phone';
phoneFirst.requestedPickup = '';
phoneFirst.request.details.notes = '';
const contact = details(phoneFirst);
assert(contact.indexOf('Phone (preferred)') < contact.indexOf('Email'));
assert.doesNotMatch(contact, /Requested pickup|Customer note/);
assert.equal(details({request:{}}), '');
const studio=scripts('carvewright_studio.js');
context.catalog=()=>require('./fleet_design_assets.js');context.fontPreview=()=>'<svg></svg>';
functions(studio,['fontCards']);
assert.doesNotMatch(context.fontCards(['ike-style-b-modeled','ike-style-b'],true).replace(/<[^>]*>/g,''),/modeled|SMOKE HOLE/);
assert.match(context.fontCards(['ike-style-b-modeled'],false).replace(/<[^>]*>/g,''),/modeled/);
console.log('PASS customer lettering, contact preview, review, unsupported letters and shop lettering notes');
