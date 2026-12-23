// Production only. These are editable estimating rates from the Dec 2026
// Berkley takeoff, not account quotes. No supplier is selected automatically.
const hd='Home Depot', low='Lowe’s', sw='Sprinkler Warehouse';
const hp='https://www.homedepot.com/p/', lp='https://www.lowes.com/pd/', sp='https://www.sprinklerwarehouse.com/';
const pipeUrl='https://www.homedepot.com/b/Plumbing-Pipe-Fittings-Pipe-PVC-Pipe-PVC-Schedule-40-Pipe/1/10-ft/N-5yc1vZbueoZ1z116t7Z1z1b2ty';
const offer=(supplier,pack,price,url,...steps)=>({
 supplier,pack,price,
 tiers:steps.map(([min,net])=>({min,discount:Math.round((1-net/price)*10000)/100})),
 ...(url?{url}:{})
});
const depot=(pack,price,id)=>offer(hd,pack,price,hp+id);
const lowes=(price,id)=>offer(low,1,price,lp+id);
const warehouse=(price,id,...steps)=>offer(sw,1,price,sp+id,...steps);
const allowance=(price,pack=1)=>offer('Allowance',pack,price);
const item=(group,id,name,unit,note,...offers)=>({id,name,group,unit,note,selected:0,offers});
const pipe='Pipe & supplies', fittings='Fittings', sprays='Sprinklers', valves='Supply & valves', controls='Controls';
const items=[
 item(pipe,'lateral','Zone lateral pipe','ft','1 in Class 200 PVC. Includes the pipe waste in Assumptions. Verify sizes and pressure ratings.',
  offer(hd,10,5.91,pipeUrl,[8,4.73])),
 item(pipe,'main','Mainline pipe','ft','1 in Schedule 40 PVC. Includes the pipe waste in Assumptions. Verify supply sizing and pressure rating.',
  offer(hd,10,9.68,pipeUrl,[8,7.74])),
 item(pipe,'sleeve','Crossing sleeve','ft','Budget per 10 ft length. Check each crossing, sleeve diameter and required material.',allowance(20,10)),
 item(pipe,'coupling','Straight coupling','ea','1 in plain-end pipe allowance. Count 75 per 1,000 lateral ft, rounded up per lot. Recheck for bell ends.',depot(25,12.52,307851996)),
 item(pipe,'cement','PVC cement & primer','set','Allow one 32 oz pair per lot with pipe. Confirm project yield.',
  offer(hd,1,33.25,'https://www.homedepot.com/b/Plumbing-Plumbing-Accessories/Oatey/32/N-5yc1vZbql8Z12zZ1z1bell')),
 item(fittings,'tee','Slip tee','ea','1 in. Counts branches after threaded head tees are deducted.',
  warehouse(1,'sch-40-pvc-tee-1-in-slip-401-010',[10,.95],[50,.93]),depot(10,8.99,307852210)),
 item(fittings,'outlet','Threaded outlet tee','ea','1 × ½ in. One per inline head.',
  warehouse(1.20,'sch-40-pvc-tee-1-in-x-1-in-x-1-2-in-slip-x-slip-x-fpt-402-130',[10,1.14],[50,1.12]),depot(1,3.58,203812423)),
 item(fittings,'elbow','90° slip elbow','ea','1 in. One per mapped mainline or lateral turn.',
  warehouse(.70,'sch-40-pvc-elbow-1-in-slip-406-010',[10,.67],[50,.65]),depot(15,12.09,311317449)),
 item(fittings,'riser','Terminal riser elbow','ea','1 × ½ in. One per head at a lateral end.',
  warehouse(1.40,'sch-40-pvc-elbow-1-in-x-1-2-in-slip-x-reducing-fpt-407-130',[10,1.33],[100,1.30]),depot(1,3.41,203812042)),
 item(sprays,'body','Pop-up spray body','ea','4 in Rain Bird 1804. Verify pressure regulation and nozzle compatibility.',
  warehouse(1.75,'rain-bird-1800-spray-head-4-in-1804'),depot(1,3.36,100342480)),
 item(sprays,'nozzle','Rotary nozzle allowance','ea','One blended price for all spray arcs and throws. See Materials for the mix. Confirm any discount applies across models.',
  warehouse(4.75,'product/lawn-irrigation/nozzles/rotary-nozzles'),depot(1,11.28,311281415)),
 item(sprays,'swing','Swing joint assembly','ea','½ in × 6 in. One per sprinkler.',
  warehouse(1.99,'hunter-plastic-swing-joint-1-2-in-x-6-in-mpt-x-mpt-sj-506'),lowes(3.79,'Rain-Bird-6-in-Preassembled-Flex-Pipe-Swing-Joint/4564746')),
 item(valves,'supply','Supply connection kit','set','Allowance for one tie-in and adapters per lot.',allowance(75)),
 item(valves,'isolation','Isolation valve','ea','1 in PVC ball valve. Verify supply size.',depot(1,5.81,319717752)),
 item(valves,'manifold','Valve manifold','set','Header, unions and adapters. Use a blended price for the listed outlet mix. Confirm each configuration.',allowance(50)),
 item(valves,'valve','Zone valve','ea','1 in electric inline valve, Orbit 57281L. One per zone.',lowes(15.68,'Orbit-1-in-Plastic-Electric-Inline-Irrigation-Valve/1000152387')),
 item(valves,'box','Valve box','ea','10 in round NDS 111BC. One per valve. Confirm box grouping.',lowes(14.88,'NDS-12-88-in-L-x-12-88-in-W-x-11-63-in-H-Round-Irrigation-Valve-Box/1060283')),
 item(valves,'backflow','Backflow prevention assembly','set','Use one approved assembly. Confirm type, size and enclosure with the water authority. RP is reduced pressure. Use a PVB only if permitted.',
  offer(hd+' · RP',1,597.01,hp+100198587),offer(hd+' · PVB',1,164.99,hp+100540809)),
 item(controls,'controller','Controller · up to 6 zones','ea','Rain Bird TRU6I indoor controller. Check mounting location.',depot(1,72.98,328261309)),
 item(controls,'controllerPlus','Controller · 7+ zones','ea','Allowance for one larger controller. Verify capacity for every zone and replace with the quoted price.',allowance(150)),
 item(controls,'sensor','Rain sensor','ea','Wired sensor. Check controller compatibility.',depot(1,25.11,203829203)),
 item(controls,'cable','Control cable · up to 6 zones','ft','18/7 cable. Six stations plus common. Check location and run length.',depot(1,.76,204724973)),
 item(controls,'cablePlus','Control cable · 7+ zones','ft','Allowance for larger cable. Verify conductor count, common and distance.',allowance(1.50)),
 item(controls,'wire','Waterproof wire connectors','ea','Two splices per zone valve.',depot(10,6.73,204755721))
];
const catalog=new Map(items.map(item=>[item.id,item]));
const whole=n=>Number.isInteger(n)&&n>=1&&n<=1000000;
const cents=n=>Math.round(n*100);
const decimal=(n,max)=>Number.isFinite(n)&&n>=.01&&n<=max&&cents(n)/100===n;
// Rate breaks apply to whole purchase packs. Round the pack first so the
// displayed net price multiplied by purchased packs always equals the bill.
const netCents=(price,discount)=>Math.round(cents(price)*(10000-cents(discount))/10000);
export function defaultBook(){return JSON.parse(JSON.stringify({version:1,items}));}

export function validateBook(raw){
 if(raw?.version!==1||!Array.isArray(raw.items)||raw.items.length!==items.length)return 'Check the price library version and material list.';
 const seen=new Set();
 for(const row of raw.items){
  const source=catalog.get(row?.id);
  if(!source||seen.has(row.id))return 'The price library has a missing or duplicate material.';
  seen.add(row.id);
  const error=message=>source.name+' · '+message;
  if(!Array.isArray(row.offers)||!row.offers.length||row.offers.length>12)return error('Use 1 to 12 supplier offers.');
  if(!Number.isInteger(row.selected)||row.selected<0||row.selected>=row.offers.length)return error('Choose a supplier.');
  for(const value of row.offers){
   if(typeof value?.supplier!=='string'||!value.supplier.trim()||value.supplier.trim().length>80||/[\x00-\x1f\x7f]/.test(value.supplier))return error('Enter a supplier name of 1 to 80 characters.');
   if(!whole(value.pack))return error('Pack size must be a whole number from 1 to 1,000,000.');
   if(!decimal(value.price,1000000))return error('Enter a price from $0.01 to $1,000,000 with up to two decimals.');
   if(!Array.isArray(value.tiers)||value.tiers.length>12)return error('Use up to 12 discount tiers per offer.');
   const mins=new Set();
   for(const tier of value.tiers){
    if(!whole(tier?.min))return error('Set the discount minimum to 1–1,000,000 whole packs.');
    if(mins.has(tier.min))return error('Use a different pack minimum for each tier.');
    mins.add(tier.min);
    if(!decimal(tier.discount,99.99))return error('Enter a discount from 0.01% to 99.99% with up to two decimals.');
    if(!netCents(value.price,tier.discount))return error('Keep the discounted pack price at $0.01 or more.');
   }
   const levels=value.tiers.slice().sort((a,b)=>a.min-b.min);
   if(levels.some((t,i)=>i&&t.discount<=levels[i-1].discount))return error('Use a larger discount at each higher pack minimum.');
  }
 }
 return '';
}
// The saved values can change suppliers, packs and rates only. Names, units,
// quantity mappings and all optional external links come from this catalog.
export function normalizeBook(raw){
 if(validateBook(raw))return defaultBook();
 const edits=new Map(raw.items.map(o=>[o.id,o]));
 return {version:1,items:items.map(source=>{
  const {offers,selected}=edits.get(source.id);
  return {...source,selected,offers:offers.map(o=>{
   const supplier=o.supplier.trim();
   const url=source.offers.find(v=>v.supplier===supplier)?.url;
   const tiers=o.tiers.map(({min,discount})=>({min,discount})).sort((a,b)=>a.min-b.min);
   return {supplier,pack:o.pack,price:o.price,tiers,...(url?{url}:{})};
  })};
 })};
}
const mapping=new Map(Object.entries({
 'Supply connection kit':'supply','Isolation valve':'isolation','Backflow prevention assembly':'backflow',
 'Mainline pipe':'main','Zone lateral pipe':'lateral','Crossing sleeve':'sleeve','Valve manifold':'manifold',
 'Zone valve':'valve','Valve box':'box','Branch / head tee':'tee','90° elbow':'elbow',
 'Terminal riser elbow':'riser','Swing joint assembly':'swing','Pop-up spray body':'body',
 'Irrigation controller':'controller','Rain sensor':'sensor','Control cable':'cable','Waterproof wire connectors':'wire'
}));
// Only physical data is exposed to the installer request. Keep offer metadata private.
export const quantityItems=Object.freeze(items.map(({id,group,name,unit})=>Object.freeze({id,group,name,unit})));
export function quantities(plan){
 if(plan?.error)return {error:String(plan.error)};
 if(!Array.isArray(plan?.materials)||!plan.materials.length)return {error:'No irrigation materials to price.'};
 const qty=Object.create(null);
 for(const m of plan.materials){
  const id=mapping.get(m?.name)||(/^(90|180|270|360)° spray nozzle · (short|medium|long)$/.test(m?.name)?'nozzle':null);
  if(!id)return {error:'No price mapping for '+String(m?.name||'an unnamed material')+'.'};
  if(!whole(m.qty)||catalog.get(id).unit!==m.unit)return {error:'Check the quantity and unit for '+m.name+'.'};
  qty[id]=(qty[id]||0)+m.qty;
 }
 // The takeoff already includes pipe waste and the controller wire allowance.
 if(qty.lateral)qty.coupling=Math.ceil(75*qty.lateral/1000);
 if(qty.lateral||qty.main)qty.cement=1;
 if(qty.tee){
  const inline=(qty.body||0)-(qty.riser||0);
  if(inline<0||inline>qty.tee)return {error:'Check the inline and terminal head counts.'};
  qty.tee-=inline;qty.outlet=inline;
 }
 if(qty.valve>6){
  for(const key of ['controller','cable'])if(qty[key]){
   qty[key+'Plus']=qty[key];delete qty[key];
  }
 }
 return {qty};
}
// Allocate each pooled line by actual takeoff quantity. Largest remainder
// distributes leftover pennies deterministically, including one-pack orders.
function shares(amount,members,qty){
 if(!amount||members.length===1)return members.map(()=>amount);
 let remaining=amount;
 const result=[],fractions=[];
 members.forEach(({n},index)=>{
  const product=amount*n;
  let part,rem;
  if(Number.isSafeInteger(product)){
   rem=product%qty;part=(product-rem)/qty;
  }else{
   const big=BigInt(amount)*BigInt(n);
   rem=Number(big%BigInt(qty));part=Number(big/BigInt(qty));
  }
  remaining-=part;
  result.push(part);fractions.push({index,rem});
 });
 if(remaining)fractions.sort((a,b)=>b.rem-a.rem||a.index-b.index);
 for(let i=0;i<remaining;i++)result[fractions[i].index]++;
 return result;
}
export function costOrder(plans,book=defaultBook()){
 const bad=validateBook(book);
 const failed=error=>({error,base:0,total:0,savings:0,lines:[],lots:plans.map(p=>({error:p?.error||error}))});
 if(bad)return failed(bad);
 const inputs=plans.map(quantities);
 const lots=inputs.map(({error})=>error?{error}:{total:0,savings:0,lines:[]});
 const lines=[];
 let total=0,base=0;
 for(const item of book.items){
  const {id}=item,{name,unit,group}=catalog.get(id);
  const members=[];
  let qty=0;
  inputs.forEach((input,index)=>{
   const n=input.qty?.[id];
   if(n){members.push({index,n});qty+=n;}
  });
  if(!qty)continue;
  const {supplier,pack,price,tiers}=item.offers[item.selected];
  const packs=Math.ceil(qty/pack);
  let min=0,discount=0;
  for(const tier of tiers)if(tier.min<=packs&&tier.min>min)({min,discount}=tier);
  const net=netCents(price,discount);
  const gross=cents(price)*packs,charge=net*packs;
  total+=charge;base+=gross;
  if(!Number.isSafeInteger(base)||base>Number.MAX_SAFE_INTEGER/2)return failed('Order too large for exact currency calculations. Check the rates and quantities.');
  const vendor=id==='backflow'&&catalog.get(id).offers.some(o=>o.supplier===supplier.trim())?hd:supplier.trim();
  const common={id,name,unit,group,vendor,supplier:supplier.trim(),pack,price,discount,min,netPrice:net/100};
  lines.push({...common,qty,packs,base:gross/100,total:charge/100,savings:(gross-charge)/100});
  const amounts=shares(charge,members,qty),saved=shares(gross-charge,members,qty);
  members.forEach(({index,n},j)=>{
   const lot=lots[index],value=amounts[j],saving=saved[j];
   lot.total+=value;lot.savings+=saving;
   lot.lines.push({...common,qty:n,total:value/100,savings:saving/100,base:(value+saving)/100});
  });
 }
 for(const lot of lots)if(!lot.error){
  lot.base=(lot.total+lot.savings)/100;lot.total/=100;lot.savings/=100;
 }
 return {total:total/100,base:base/100,savings:(base-total)/100,lines,lots};
}

// Keep the optimizer's trial orders on the same cent and quantity rules.
export {netCents,shares};
