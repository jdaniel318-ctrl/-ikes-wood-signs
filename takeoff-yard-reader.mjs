import {sheetText} from './takeoff-plan-reader.mjs?v=planview11';

const labels = [
  ['street', '(?:street[ -]side|side[ -]street|exterior side|corner side)'],
  ['front', 'front'], ['rear', 'rear'], ['a', '(?:side a|left side)'],
  ['b', '(?:side b|right side)'], ['both', '(?:interior side|side|sides)']
];
const measure = String.raw`(\d{1,3}(?:\.\d+)?)\s*(?:feet|foot|ft\.?|['′’](?:\s*[-–]?\s*(\d{1,2}(?:\.\d+)?)\s*["″”])?)`;
const criteria = labels.map(([key, role]) => [key, new RegExp(
  '^(?:(?:minimum|required|building|yard)\\s+)*(?:(?:setbacks?|yards?)\\s*[:–-]\\s*)?' +
  role + '(?:\\s+(?:yard|building|setbacks?|minimum|required|line|width|depth|each|yards))*' +
  '\\s*[.:=–-]*\\s*' + measure + '(?:\\s+(?:each|minimum|min\\.?))?\\s*[.;]?$','i')]);

function rowsOf(items) {
  const rows = new Map();
  for (const item of items) {
    const m=item.transform, h=Math.max(1,Math.hypot(m[2],m[3]));
    if (m[0]<=0 || Math.abs(m[1])>.05*Math.abs(m[0])) continue;
    const key=Math.round(m[5]*2)/2;
    if (!rows.has(key)) rows.set(key,[]);
    rows.get(key).push({x:m[4],end:m[4]+item.width,h,text:item.str.trim()});
  }
  const lines=[];
  for (const [y,row] of rows) {
    row.sort((a,b)=>a.x-b.x);
    let line='',last,start;
    for (const entry of row) {
      if (last && entry.x-last.end>Math.max(40,9*entry.h)) {lines.push({text:line,x:start,y,h:last.h});line='';}
      if(!line)start=entry.x;
      line+=(line?' ':'')+entry.text;last=entry;
    }
    if (line) lines.push({text:line,x:start,y,h:last.h});
  }
  return lines;
}
export function yardMentions(items, sheet) {
  const result=[];
  const rows=rowsOf(items);
  const contexts=rows.filter(r=>/^(?:(?:required|minimum|building|residential|yard)\s+)*(?:setbacks?|yards?)(?:\s+(?:schedule|requirements))?\s*(?:[(\[].*|:)?$/i.test(r.text));
  const below=(row,h)=>row.y<h.y && h.y-row.y<11*h.h && Math.abs(row.x-h.x)<5*h.h;
  const headers=rows.filter(r=>/^(?:(?:minimum|required|residential|building|yard)\s+)*(?:yards?|setbacks?)(?:\s+(?:requirements|schedule))?\s*(?:\(|\[|in\s+)\s*(?:ft\.?|feet)\s*[)\]]?[:\s]*$/i.test(r.text));
  for (const row of rows) {
    const unitsInHeading=headers.some(h=>below(row,h));
    const line=row.text.replace(/\.{2,}/g,' ').replace(/\s+/g,' ').trim();
    for (const part of line.split(/\s*[;|]\s*|,\s*(?=(?:rear|side|front|street|interior)\b)/i)) {
      if (!/\b(?:yards?|setbacks?)\b/i.test(line) && !unitsInHeading && !contexts.some(h=>below(row,h))) continue;
      for (const [key,re] of criteria) {
        const match=re.exec(part.trim()) || (unitsInHeading && re.exec(part.trim()+' ft'));
        if (!match || Number(match[2]||0)>=12) continue;
        const value=Number(match[1])+Number(match[2]||0)/12;
        for (const name of key==='both'?['a','b']:[key]) result.push({key:name,value,sheet,text:part.trim()});
        break;
      }
    }
  }
  return result;
}
export function resolveYards(mentions) {
  const values={};
  for (const found of mentions) {
    const key=found.key,group=values[key]??={sources:[],value:found.value};
    if (!group.sources.some(s=>s.sheet===found.sheet&&s.text===found.text)) group.sources.push(found);
    if (found.value!==group.value) group.value=null;
  }
  return values;
}
export async function readProjectYards(project, sourceDoc, onProgress) {
  const found=[];let missed=0,done=0;
  const pages=project.sheets.filter(s=>project.sources[s.source]?.type==='pdf');
  for (const s of pages) {
    onProgress(++done,pages.length);
    try {
      const doc=await sourceDoc(project.sources[s.source]),page=await doc.getPage(s.page);
      const label=s.pdfIntake?.code || s.title;
      found.push(...yardMentions(await sheetText(page),label));
    } catch { missed++; }
  }
  return {values:resolveYards(found),missed};
}
