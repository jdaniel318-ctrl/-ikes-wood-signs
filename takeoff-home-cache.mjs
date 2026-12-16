// Completed placements only. The caller supplies an authenticated account, project,
// source digest and page key; the signature covers all geometry and fit settings.
const version='yard-turns-18.1';
let connection;
function canonical(signature){
  const sort=value=>{
    if(Array.isArray(value))return value.map(sort);
    if(!value||typeof value!=='object')return value;
    return Object.fromEntries(Object.keys(value).sort().map(key=>[key,sort(value[key])]));
  };
  return JSON.stringify(sort(JSON.parse(signature)));
}
function database(){
  if(!connection)connection=new Promise(resolve=>{
    const req=indexedDB.open('AcornDoor-placements',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('sheets');
    req.onsuccess=()=>{req.result.onversionchange=()=>{req.result.close();connection=null;};resolve(req.result);};
    req.onerror=req.onblocked=()=>resolve(null);
  });
  return connection;
}
export async function readFits(key,signature){
  try{
    const db=await database();
    if(!db)return null;
    const record=await new Promise((ok,fail)=>{
      const req=db.transaction('sheets').objectStore('sheets').get(key);
      req.onsuccess=()=>ok(req.result);req.onerror=()=>fail(req.error);
    });
    return record?.version===version&&record.signature===canonical(signature)?record.rows:null;
  }catch{return null;}
}
export async function writeFits(key,signature,rows){
  try{
    const db=await database();
    if(db)db.transaction('sheets','readwrite').objectStore('sheets').put({version,signature:canonical(signature),rows},key);
  }catch{/* Storage is optional. The open sheet still holds its fitted placements. */}
}
