// Planning tools use only the values entered during this Harbor visit.
const usd = new Intl.NumberFormat('en-US', {style:'currency', currency:'USD'});
const number = new Intl.NumberFormat('en-US', {maximumFractionDigits:2});

const gearFields = [
  ['purchase','Purchase price ($)',6800,0,10000000,.01],
  ['resale','Resale value at end ($)',800,0,10000000,.01],
  ['years','Years in service',5,1,50,1],
  ['fixed','Annual fixed costs ($)',300,0,1000000,.01],
  ['ownedDay','Operating cost per working day ($)',20,0,100000,.01],
  ['rentDay','All-in rental cost per working day ($)',95,0,100000,.01],
  ['days','Expected working days per year',30,0,366,1]
];
const chargeFields = [
  ['mowers','Mowers returning to the carrier',4,1,100,1],
  ['energy','Battery energy to replace per mower (kWh)',.75,.01,100,.01],
  ['ports','Charging ports available',2,1,100,1],
  ['portPower','Maximum input per port (kW)',1.5,.01,250,.01],
  ['supply','Total power available for charging (kW)',3,.01,1000,.01],
  ['efficiency','Charging efficiency (%)',90,1,100,1],
  ['minutes','Minutes available before the next job',75,0,2880,1]
];

export function compareGear(v) {
  if (v.resale > v.purchase) throw new Error('Enter a resale value at or below the purchase price.');
  // Keep the threshold calculation in cents over the entire service life.
  const cents = dollars => Math.round(dollars * 100);
  const lifeFixed = cents(v.purchase) - cents(v.resale) + v.years * cents(v.fixed);
  const dailyGap = cents(v.rentDay) - cents(v.ownedDay);
  const own = (lifeFixed / v.years + cents(v.ownedDay) * v.days) / 100;
  const rent = cents(v.rentDay) * v.days / 100;
  const difference = Math.round((rent - own) * 100) / 100;
  const verdict = difference > 0 ? 'Owning costs ' + usd.format(difference) + ' less per year'
    : difference < 0 ? 'Renting costs ' + usd.format(-difference) + ' less per year'
    : 'Both options have the same annual cost';
  let threshold;
  if (dailyGap > 0) {
    const days = Math.ceil(lifeFixed / (dailyGap * v.years));
    threshold = days > 366 ? 'Beyond one year of working days' : days + (days === 1 ? ' working day' : ' working days') + ' per year';
  } else if (!lifeFixed && !dailyGap) {
    threshold = 'Equal at every usage level';
  } else if (!lifeFixed) {
    threshold = 'Equal at zero days only';
  } else {
    threshold = 'Owning stays more expensive';
  }
  return {verdict, metrics:[['Annual cost to own',usd.format(own)],['Annual cost to rent',usd.format(rent)],['When owning first matches or beats renting',threshold]]};
}

export function compareCharge(v) {
  const activePorts = Math.min(v.mowers, v.ports);
  const fullBatches = Math.floor(v.mowers / activePorts);
  const lastBatch = v.mowers % activePorts;
  const batchHours = count => count ? count * v.energy / (Math.min(v.supply, count * v.portPower) * v.efficiency / 100) : 0;
  const hours = fullBatches * batchHours(activePorts) + batchHours(lastBatch);
  const minutesNeeded = Math.ceil(hours * 60 - 1e-9);
  const spare = v.minutes - minutesNeeded;
  const verdict = spare > 0 ? spare + ' min to spare before the next job'
    : spare < 0 ? Math.abs(spare) + ' more min needed before the next job'
    : 'The charge estimate uses the whole window';
  const peak = Math.min(v.supply, activePorts * v.portPower);
  return {verdict, minutesNeeded, metrics:[['Estimated time to recharge',minutesNeeded + ' min'],['Charging batches',String(fullBatches + (lastBatch ? 1 : 0))],['Peak input used',number.format(peak) + ' kW'],['Battery energy restored',number.format(v.mowers * v.energy) + ' kWh']]};
}

const trials = {
  gear: {name:'Gearwatch', heading:'Buy or rent equipment', photo:'fleet-cloverwake.webp',
    alt:'Robot mower working on a residential lawn', lead:'See how many working days make a mower, drain camera or drying fan worth owning.',
    fields:gearFields, calculate:compareGear,
    assumptions:'Purchase price less resale value is spread evenly across the years in service. Include insurance and storage in fixed costs, and energy and maintenance in daily costs. The comparison excludes financing and taxes.',
    next:'Compare against one rental quote and a season of working days.',
    observation:{label:'Quoted all-in rental cost per day ($)',max:100000,step:0.01,
      compare:(actual,v) => actual === v.rentDay ? 'Quote matches the entered rental rate.' :
        'Quote is ' + usd.format(Math.abs(actual-v.rentDay)) + (actual>v.rentDay?' above':' below') + ' the entered daily rate.'}},
  charge: {name:'ChargeTender', heading:'Plan a charging stop', photo:'fleet-iron-and-acre.webp',
    alt:'Grounds carrier with mower charging bays', lead:'Check whether the carrier can recharge the mowers between two jobs.',
    fields:chargeFields, calculate:compareCharge,
    assumptions:'Mowers start together in batches. Available input power is shared across occupied ports. The estimate assumes equal energy needs and steady charging power. Allow extra time for battery taper, temperature and loading.',
    next:'Time one actual recharge from return to ready, then compare it with the estimate.',
    observation:{label:'Measured time to recharge (min)',max:10080,step:1,
      compare:(actual,v,estimate) => {
        const delta = actual - estimate.minutesNeeded;
        return delta === 0 ? 'Observed time matches the estimate.' : 'Observed time was ' + Math.abs(delta) + ' min ' + (delta>0?'longer':'shorter') + ' than the estimate.';
      }}}
};

function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}
function button(text, cls, action) {
  const b = el('button',text,cls);
  b.type = 'button';
  b.addEventListener('click',action);
  return b;
}
function download(host, name, text) {
  const url = URL.createObjectURL(new Blob([text], {type:'text/plain;charset=utf-8'}));
  const a = el('a');
  a.href = url;
  a.download = name;
  // Bypass the directory's navigation handler for a local file download.
  a.addEventListener('click', event => event.stopPropagation(), {once:true});
  host.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function metricList(items) {
  const dl = el('dl',undefined,'dock-metrics');
  for (const [label,value] of items) {
    const row = el('div');
    row.append(el('dt',label), el('dd',value)); dl.append(row);
  }
  return dl;
}
function buildTrial(host, trial) {
  const heading = el('h2',trial.heading);
  const hint = el('p','Start with the example, then enter your own figures.','dock-muted');
  const form = el('form',undefined,'dock-trial');
  form.autocomplete = 'off';
  const fields = el('div',undefined,'dock-fields');
  const inputs = {};
  for (const [key,title,sample,min,max,step] of trial.fields) {
    const label = el('label',title);
    const input = el('input');
    input.type = 'number'; input.inputMode = step === 1 ? 'numeric' : 'decimal';
    input.min = min; input.max = max; input.step = step; input.required = true;
    input.defaultValue = sample; input.name = key;
    label.append(input); fields.append(label); inputs[key] = input;
  }
  const result = el('section',undefined,'dock-result');
  result.setAttribute('aria-label','Trial estimate');
  const summary = el('h3');
  summary.setAttribute('aria-live','polite');
  const metrics = el('div');
  const note = el('p',trial.next,'dock-next');
  const confirmation = el('p',undefined,'dock-muted');
  confirmation.setAttribute('role','status');
  const check = el('details',undefined,'dock-check');
  const observedLabel = el('label',trial.observation.label);
  const observed = el('input'); observed.type = 'number'; observed.name = 'observation';
  observed.min = 0; observed.max = trial.observation.max; observed.step = trial.observation.step;
  observed.inputMode = trial.observation.step === 1 ? 'numeric' : 'decimal';
  observed.placeholder = 'Optional';
  const referenceLabel = el('label','Source or field note');
  const reference = el('input'); reference.maxLength = 200; reference.placeholder='For example, a dated quote or a timed stop';
  const comparison = el('p',undefined,'dock-next');
  observedLabel.append(observed); referenceLabel.append(reference);
  check.append(el('summary','Add a field check'),observedLabel,referenceLabel,comparison);
  const exportBtn = button('Download trial brief','dock-action',() => {
    if (!update()) { form.reportValidity(); return; }
    const values = Object.fromEntries(Object.entries(inputs).map(([k,i])=>[k,i.valueAsNumber]));
    const {verdict,metrics:items} = trial.calculate(values);
    const lines = [trial.name + ' | Black Flag Fleet Idea Dock','Planning estimate',new Date().toISOString().slice(0,10),'',verdict,
      ...items.map(([k,v]) => k + ': ' + v),'','Inputs',...trial.fields.map(([key,label])=>label + ': ' + inputs[key].value),'',trial.assumptions,'','Field check',
      observed.value === '' ? 'No measurement supplied.' : trial.observation.label + ': ' + observed.value,
      comparison.textContent,reference.value.trim(),trial.next];
    download(host,trial.name+'-trial.txt',lines.join('\n')+'\n');
    confirmation.textContent = 'Download requested. Keep the brief in Files for Admiral review.';
  });
  result.append(el('p','Planning estimate','dock-label'),summary,metrics,note,check,exportBtn,confirmation);
  const left = el('div');
  const assumptions = el('details',undefined,'dock-assumptions');
  assumptions.append(el('summary','How this is calculated'),el('p',trial.assumptions));
  left.append(fields,assumptions);
  const reset = button('Restore example','dock-secondary',() => { form.reset(); update(); });
  left.append(reset); form.append(left,result);
  function update() {
    confirmation.textContent = '';
    let estimate;
    const values = {};
    try {
      for (const [key,title] of trial.fields) {
        const input = inputs[key];
        if (!input.validity.valid || !Number.isFinite(input.valueAsNumber)) {
          throw new Error('Check “' + title + '” to update the estimate.');
        }
        values[key] = input.valueAsNumber;
      }
      estimate = trial.calculate(values);
      if (!observed.validity.valid) throw new Error('Check the field measurement to update the comparison.');
    } catch (error) {
      summary.textContent = error.message;
      comparison.textContent = ''; metrics.replaceChildren(); note.hidden = true; exportBtn.disabled = true;
      return false;
    }
    comparison.textContent = observed.value === '' ? '' : trial.observation.compare(observed.valueAsNumber,values,estimate);
    summary.textContent = estimate.verdict;
    metrics.replaceChildren(metricList(estimate.metrics));
    note.hidden = false; exportBtn.disabled = false;
    return true;
  }
  form.addEventListener('submit',e=>e.preventDefault());
  form.addEventListener('input',update);
  host.append(heading,hint,form); update();
}

function buildBrief(host) {
  host.append(el('h2','Draft a fleet idea'),el('p','Write a brief you can keep in Files. The Harbor clears your entries when it locks.','dock-muted'));
  const form = el('form',undefined,'dock-brief');
  form.autocomplete = 'off';
  const entries = [
    ['Working name','What would you call it?',80],
    ['Who would use it?','A customer group, ship or crew role',180],
    ['What would it improve?','Describe one recurring problem',480],
    ['First trial','What would you try on one job?',480],
    ['Measure of success','What result would justify a second trial?',320]
  ];
  const inputs = entries.map(([label,placeholder,max],i) => {
    const wrap = el('label',label), input = el(i < 2 ? 'input' : 'textarea');
    input.maxLength = max; input.required = true; input.placeholder = placeholder;
    input.addEventListener('input',()=>{ input.setCustomValidity(''); status.textContent=''; });
    wrap.append(input); form.append(wrap);
    return input;
  });
  const save = el('button','Download idea brief','dock-action'); save.type='submit';
  const status = el('p',undefined,'dock-muted'); status.setAttribute('role','status');
  form.append(save,status);
  form.addEventListener('submit', e=>{
    e.preventDefault();
    const missing = inputs.find(i=>!i.value.trim());
    if (missing) { missing.setCustomValidity('Enter a few words.'); missing.reportValidity(); return; }
    const text = ['Black Flag | Fleet idea brief',new Date().toISOString().slice(0,10),'',...entries.flatMap(([label],i)=>[label,inputs[i].value.trim(),''])].join('\n');
    download(host,'Fleet-idea-brief.txt',text);
    status.textContent = 'Download requested. Keep the brief in Files for Admiral review.';
  });
  host.append(form);
}

export function mount(panel, returnToHarbor) {
  const header = el('header',undefined,'dock-header');
  const h1 = el('h1','Fleet Idea Dock');
  h1.tabIndex = -1;
  const back = button('Back to Harbor','dock-back',returnToHarbor);
  header.append(h1,back);
  const intro = el('p','Try a service on sample numbers, or draft an idea for the Admiral.','dock-intro');
  const nav = el('div',undefined,'dock-choices');
  nav.setAttribute('role','group'); nav.setAttribute('aria-label','Choose a trial or draft an idea');
  const body = el('div',undefined,'dock-work');
  const choices = [];
  const pages = new Map();
  function select(key, move) {
    for (const [k,b] of choices) b.setAttribute('aria-pressed',String(k===key));
    if (!pages.has(key)) {
      const work = el('section',undefined,'dock-sheet');
      if (key === 'brief') buildBrief(work); else buildTrial(work,trials[key]);
      pages.set(key,work); body.append(work);
    }
    for (const [id,work] of pages) work.hidden = id !== key;
    if (move) {
      const heading = pages.get(key).querySelector('h2');
      heading.tabIndex = -1; heading.focus({preventScroll:true});
      heading.scrollIntoView({block:'nearest'});
    }
  }
  for (const [k,trial] of Object.entries(trials)) {
    const b = button('', 'dock-choice',()=>select(k,true));
    const photo = el('img'); photo.alt = ''; photo.src = trial.photo;
    const words = el('span'); words.append(el('strong',trial.name),el('span',trial.lead));
    b.append(photo,words); choices.push([k,b]); nav.append(b);
  }
  const draft = button('Draft an idea','dock-draft',()=>select('brief',true));
  choices.push(['brief',draft]); nav.append(draft);
  panel.replaceChildren(header,intro,nav,body);
  select('gear',false);
}
