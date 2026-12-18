// Keep pricing identities stable while separating subcontractor packages.
// Site allowances belong to "site" in the price book, even when a different
// vendor installs the work. Each activity can appear in only one package.
export const tradeLabels = {
  site:'Earthwork & site', erosion:'Erosion control', trench:'Utility trench',
  water:'Water', sanitary:'Sanitary', storm:'Storm', curb:'Curb & gutter',
  pave:'Asphalt', walk:'Sidewalks & ramps', drive:'Driveways & aprons',
  landscape:'Site restoration', signs:'Signs & striping', general:'General conditions',
  other:'Other work'
};
const siteTrades = {
  silt:'erosion',inlets:'erosion',entrances:'erosion',dike:'erosion',traps:'erosion',culvert:'erosion',
  trench:'trench',bed:'trench',drive:'drive',topsoil:'landscape',seed:'landscape',
  stop:'signs',signs:'signs',paint:'signs',mob:'general',test:'general'
};
export function tradeOf(item){
  const key=String(item.key||'').replace(/^site:/,'');
  return item.scope==='site'&&Object.hasOwn(siteTrades,key)?siteTrades[key]:item.scope;
}
export const lineUnit = row => row.basis||(row.unit==='TON'?'US ton':row.unit);
// Include this once on each printed page and with each stand-alone CSV line.
export const tradeNotes={water:'Confirm which fittings and connections are included in pipe rates to avoid overlap.'};
export function splitTrades(rows){
  const groups=[];
  for(const trade of Object.keys(tradeLabels)){
    const list=rows.filter(r=>(r.trade||r.scope)===trade);
    if(list.length)groups.push({trade,title:tradeLabels[trade],rows:list});
  }
  if(groups.reduce((n,g)=>n+g.rows.length,0)!==rows.length)throw Error('Check the scope on each bid item.');
  return groups;
}
export const plainText = (s,limit) => typeof s==='string'&&s.length<=limit&&!/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(s);
export const validDate = d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
// The rate-sheet schema stores CY. Show the specific basis beside every
// quantity and price field and retain it in the returned specification.
export const siteUnits={'site:cut':'bank CY','site:fill':'compacted CY','site:import':'compacted CY','site:export':'bank CY',
  'site:importLoose':'loose CY','site:exportLoose':'loose CY','site:trench':'bank CY','site:bed':'placed CY','site:topsoil':'placed CY'};
export const itemUnit=item=>siteUnits[item.key]||lineUnit(item);
