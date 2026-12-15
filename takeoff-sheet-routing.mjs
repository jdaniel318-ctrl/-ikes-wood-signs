// Use sheet descriptions and PDF destinations. A sheet number has no fixed meaning across projects.
export function sheetKind(text) {
 const name = text.replace(/_/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
 if (/\b(cover|index of sheets|sheet index|general notes)\b/.test(name)) return 'cover';
 if (/\b(profiles?|details?|calculations?|erosion|sediment|swppp|grading|drainage|utility layout|storm water compliance|stormwater compliance)\b/.test(name)) return 'other';
 if (/\boverall\b.*\b(plan|layout)\b|\b(overall site|overall lot)\b/.test(name)) return 'overall';
 if (/\b(record(?:ed)?|final|subdivision|preliminary) plat\b|^(?:plat|plat of subdivision)$|\b(lot|parcel) (plan|layout)\b/.test(name)) return 'plat';
 if (/\b(site|paving|roadway|street|pavement) (plan|layout)\b|\bgeometric (plan|layout)\b/.test(name)) return 'layout';
 if (/\b(development master plan|master plan|key plan)\b/.test(name)) return 'master';
 return '';
}
const labels = {cover:'Cover', overall:'Overall plan', plat:'Lot layout', layout:'Site layout', master:'Master plan'};
export function sheetLabel(s) {
 if(!/ · p\. \d+$/.test(s.title||''))return s.title;
 const info=s.pdfIntake, label=labels[info?.kind];
 if (label) return (info.code || 'Page '+s.page)+' · '+label;
 return info?.code && !s.title.startsWith(info.code+' · ') ? info.code+' · '+s.title : s.title;
}

export async function bookmarkSheets(doc) {
 const hints=new Map();
 let outline;
 try { outline=await doc.getOutline(); } catch { return hints; }
 const entries=[];
 function collect(items) {
  for (const item of items || []) {
   if (item.items?.length) collect(item.items);
   if (item.dest && sheetKind(item.title)) entries.push(item);
  }
 }
 collect(outline);
 for (const item of entries) {
  try {
   const dest=typeof item.dest==='string'?await doc.getDestination(item.dest):item.dest;
   if (!Array.isArray(dest)) continue;
   const index=Number.isInteger(dest[0])?dest[0]:await doc.getPageIndex(dest[0]);
   if (index<0 || index>=doc.numPages || hints.has(index+1)) continue;
   const codes=item.title.replace(/_/g,' ').match(/\b[A-Z]{1,3}[-.]\d{1,3}(?:\.\d+)?\b/gi) || [];
   hints.set(index+1,{kind:sheetKind(item.title),code:codes.at(-1)?.toUpperCase()||''});
  } catch { /* A broken bookmark does not invalidate the other destinations. */ }
 }
 return hints;
}

export function preferredSheet(sheets, mode) {
 const priority = mode==='lot' ? {plat:4,overall:4,layout:3,numbered:2,master:1}
                              : {layout:4,overall:3,plat:2,master:1};
 let choice=null, bestRank=0, bestCoverage=-1;
 for (const s of sheets) {
  const info=s.pdfIntake;
  const existing=mode==='lot'?s.lots?.length:s.marks?.length;
  const rank=existing?5:priority[info?.kind]||0;
  const coverage=existing || (mode==='lot'?info?.labelCount:0) || 0;
  if (rank && (rank>bestRank || rank===bestRank && coverage>bestCoverage)) {
   choice=s;bestRank=rank;bestCoverage=coverage;
  }
 }
 return choice;
}
