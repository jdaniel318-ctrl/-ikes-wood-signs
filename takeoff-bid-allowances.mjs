const items = [
 {key:'mobilization', label:'Extra mobilizations', quantityLabel:'Additional visits', unit:'visit'},
 {key:'haul', label:'Extra haul trips', quantityLabel:'Additional trips', unit:'trip'}
];
const currency = new Intl.NumberFormat('en-US', {style:'currency', currency:'USD'});

function valueOf(input) {
 if (typeof input !== 'number' && (typeof input !== 'string' || !input.trim())) return null;
 const n = Number(input);
 return Number.isFinite(n) && n >= 0 ? n : null;
}

function readLine(item, saved = {}) {
 const quantity = valueOf(saved?.quantity);
 const rate = valueOf(saved?.rate);
 const rateCents = rate == null ? null : Math.round(rate * 100);
 const enabled = saved?.enabled === true;
 const complete = Number.isSafeInteger(quantity) && Number.isSafeInteger(rateCents)
  && Math.abs(rate - rateCents / 100) < 1e-8 && Number.isSafeInteger(quantity * rateCents);
 return {...item, enabled, quantity, rate, cents:enabled && complete ? quantity * rateCents : null};
}

export function bidAllowances(settings = {}) {
 const rows = items.map(item => readLine(item, settings?.allowances?.[item.key]));
 const active = rows.filter(row => row.enabled);
 const priced = active.filter(row => row.cents != null);
 return {
  rows, enabled:active.length, priced:priced.length, pending:active.length - priced.length,
  cents:priced.reduce((sum,row) => sum + row.cents, 0)
 };
}

export function allowancesMarkup(settings) {
 const a = bidAllowances(settings);
 const value = number => number == null ? '' : String(number);
 return '<details class="qa-card" data-bid-allowances' + (a.enabled ? ' open' : '') + '><summary>Job allowances</summary>' +
  '<p class="qa-note">Add only visits or hauling excluded from the installed prices. These costs apply once to the job.</p>' +
  a.rows.map(r => '<div class="ad-allowance-row"><label class="ad-allowance-toggle">' +
   '<input type="checkbox" data-allowance-toggle="' + r.key + '"' + (r.enabled ? ' checked' : '') + '>' + r.label + '</label>' +
   (r.enabled ? '<form data-allowance-form="' + r.key + '" class="ad-allowance-inputs">' +
    '<label>' + r.quantityLabel + '<input type="number" name="quantity" inputmode="numeric" min="0" step="1" value="' + value(r.quantity) + '"></label>' +
    '<label>Dollars per ' + r.unit + '<input type="number" name="rate" inputmode="decimal" min="0" step="0.01" value="' + value(r.rate) + '"></label>' +
    '<button type="submit">Apply allowance</button></form><p class="qa-note">' +
    (r.cents != null ? currency.format(r.cents / 100) + ' included' : 'Awaiting quantity or rate') + '</p>' : '') + '</div>'
  ).join('') + '</details>';
}

export function bindAllowances(root, settings = {}, onChange) {
 function update(key, patch) {
  const allowances = settings?.allowances || {};
  onChange({...settings, allowances:{...allowances, [key]:{...allowances[key], ...patch}}});
 }
 for (const checkbox of root.querySelectorAll('[data-allowance-toggle]')) {
  checkbox.onchange = () => update(checkbox.dataset.allowanceToggle, {enabled:checkbox.checked});
 }
 for (const form of root.querySelectorAll('[data-allowance-form]')) {
  form.onsubmit = event => {
   event.preventDefault();
   if (!form.reportValidity()) return;
   const q = form.elements.namedItem('quantity'), r = form.elements.namedItem('rate');
   const quantity = valueOf(q.value), rate = valueOf(r.value);
   const line = readLine({}, {enabled:true, quantity, rate});
   if (quantity != null && rate != null && line.cents == null) {
    r.setCustomValidity('Enter a quantity and rate within the supported dollar range.');
    r.reportValidity();
    r.setCustomValidity('');
    return;
   }
   update(form.dataset.allowanceForm, {quantity, rate});
  };
 }
}
