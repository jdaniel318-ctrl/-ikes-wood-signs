// All installed quotes are stored in cents. Missing lines are unquoted.
// Revision IDs identify changes in physical scope only, independent of costing.
export function revision(data){
 const s=JSON.stringify(data);
 let a=2166136261,b=5381;
 for(let i=0;i<s.length;i++){
  a=Math.imul(a^s.charCodeAt(i),16777619);
  b=Math.imul(b,33)^s.charCodeAt(i);
 }
 return 'L'+(a>>>0).toString(36).padStart(7,'0')+(b>>>0).toString(36).padStart(7,'0');
}
export const lotKey=r=>JSON.stringify([r.code,r.name]);
export const scopeID=s=>revision(s.lots.map(r=>r.revision).sort());
export const validMoney=n=>Number.isSafeInteger(n)&&n>=0&&n<=99999999999;
export function cents(input){
 const s=String(input??'').trim();
 if(!s)return null;
 const m=s.match(/^\$?\s*(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/);
 if(!m)throw Error('Enter a positive amount or zero with up to two decimals.');
 const n=Number(m[1].replace(/,/g,''))*100+Number((m[2]||'').padEnd(2,'0'));
 if(!validMoney(n))throw Error('Amount exceeds the supported range.');
 return n;
}
export function makeBaseline(s,order){
 const lots=s.lots.map(r=>{
  const cost=order.lots[r.i]?.installed;
  if(!Number.isFinite(cost))throw Error('Missing installed estimate for '+r.name+'.');
  return {...r,key:lotKey(r),base:Math.round(cost*100)};
 });
 if(new Set(lots.map(r=>r.key)).size!==lots.length)throw Error('Duplicate lot numbers on a sheet. Resolve them before comparing.');
 const total=lots.reduce((n,r)=>n+r.base,0);
 if(!Number.isSafeInteger(total)||total!==Math.round(order.installed*100))throw Error('Installed estimates do not reconcile. Review the lot scope.');
 return {lots,total,version:scopeID(s)};
}
export function compareBid(base,bid){
 const all=base.lots.length,whole=bid.kind==='total';
 const rows=new Map(),lines=new Map();
 let quote=0,ours=0,matched=0,changed=0;
 if(whole){
  if(validMoney(bid.amount)&&bid.version===base.version&&all){
   quote=bid.amount;ours=base.total;matched=all;
  }else changed++;
 }else{
  for(const x of bid.rows){
   if(rows.has(x.key))throw Error('Duplicate lot in saved bid.');
   rows.set(x.key,x);
  }
  for(const r of base.lots){
   const x=rows.get(r.key);
   if(!x)continue;
   rows.delete(r.key);
   if(!validMoney(x.amount)||x.version!==r.revision){
    changed++;lines.set(r.key,{changed:true});continue;
   }
   lines.set(r.key,{amount:x.amount,delta:x.amount-r.base});
   matched++;ours+=r.base;quote+=x.amount;
  }
  changed+=rows.size;
 }
 const complete=all>0&&matched===all&&!changed;
 return {bid,lines,whole,complete,matched,changed,removed:[...rows.values()],ours:matched?ours:null,
  quote:matched?quote:null,delta:matched?quote-ours:null};
}
export function compareAll(base,bids){
 const rows=bids.map(b=>compareBid(base,b));
 const lowest=rows.filter(r=>r.complete).reduce((n,r)=>Math.min(n,r.quote),Infinity);
 const byLot=new Map();
 for(const row of rows)for(const [k,x] of row.lines)if(!x.changed)byLot.set(k,Math.min(x.amount,byLot.get(k)??Infinity));
 return {rows,lowest,byLot};
}
// Only physical scope and an empty reply cell may be sent to a contractor.
const original=['Community','Sheet','Lot','House and foundation','Placement','Heads','Zones','Trench ft','Sod sf','Scope ID','Installed bid USD (materials + labor + equipment)'];
const header=[...original.slice(0,-2),'Irrigation area','Sod reach target (%)',...original.slice(-2)];
const safe=w=>String(w).replace(/^\s*([=+@-])/,"'$1");
const identify=(s,r,legacy=false)=>[s.community,r.code,r.name,r.home,r.placement,r.heads,r.zones,r.trench.toFixed(1),r.sod,...(legacy?[]:[r.scopeLabel,r.reachTarget]),r.revision].map(safe);
export function blankBidCSV(s,only){
 const lines=[header];
 for(const r of s.lots)if(only==null||r.i===only)lines.push([...identify(s,r),'']);
 if(lines.length===1)throw Error('No lots selected.');
 const text=lines.map(row=>row.map(v=>'"'+v.replace(/"/g,'""')+'"').join(',')).join('\r\n');
 return new Blob(['\uFEFF',text,'\r\n'],{type:'text/csv;charset=utf-8'});
}
function parseCSV(input){
 const s=input.replace(/^\uFEFF/,'');
 const rows=[];
 let row=[],cell='',quoted=false,end=false;
 const bad=()=>{throw Error('Invalid CSV formatting. Use the original blank bid CSV.');};
 for(let i=0;i<=s.length;i++){
  const c=s[i];
  if(quoted){
   if(c===undefined)bad();
   if(c!=='"')cell+=c;
   else if(s[i+1]==='"'){cell+='"';i++;}
   else{quoted=false;end=true;}
  }else if(c===','||c==='\r'||c==='\n'||c===undefined){
   row.push(cell.trim());cell='';end=false;
   if(c!==','){
    if(row.some(Boolean))rows.push(row);
    row=[];if(c==='\r'&&s[i+1]==='\n')i++;
   }
  }else if(end)bad();
  else if(c==='"'){if(cell)bad();quoted=true;}
  else cell+=c;
 }
 return rows;
}
export function readBidCSV(s,text){
 const [cols,...body]=parseCSV(text);
 const legacy=JSON.stringify(cols)===JSON.stringify(original);
 if(!legacy&&JSON.stringify(cols)!==JSON.stringify(header))throw Error('Choose a completed AcornDoor blank bid CSV. Keep its original headers.');
 const available=new Map(s.lots.map(r=>[r.revision,r])),seen=new Set(),rows=[];
 for(const [i,cells] of body.entries()){
  const r=available.get(cells[cols.length-2]),at='Row '+(i+2)+'. ';
  if(cells.length!==cols.length||!r||!identify(s,r,legacy).every((v,j)=>v===cells[j]||(j===7&&cells[j]!==''&&Number(v)===Number(cells[j]))))
   throw Error(at+'Scope or lot details differ. Check the community and current plans.');
  if(seen.has(r.revision))throw Error(at+'Duplicate lot.');
  seen.add(r.revision);
  let amount;
  try{amount=cents(cells[cols.length-1]);}catch(e){throw Error(at+e.message);}
  rows.push({key:lotKey(r),version:r.revision,amount});
 }
 if(!rows.some(x=>x.amount!=null))throw Error('No installed bids found. Fill in the last column and try again.');
 return rows;
}
