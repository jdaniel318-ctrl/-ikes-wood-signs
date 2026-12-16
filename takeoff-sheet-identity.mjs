import {sheetText} from './takeoff-plan-reader.mjs?v=planview11';

// Drawn paths, their graphics state, positioned text and page coordinates identify a
// specific vector sheet even when a PDF is repackaged or its pages are reordered.
export async function sheetIdentity(page,ops){
 const list=await page.getOperatorList();
 const selected=new Set(['constructPath','transform','save','restore','paintFormXObjectBegin','paintFormXObjectEnd','clip','eoClip','setLineWidth','setDash','setStrokeRGBColor','setFillRGBColor'].map(k=>ops[k]));
 const paths=[];
 for(let i=0;i<list.fnArray.length;i++)if(selected.has(list.fnArray[i]))paths.push([list.fnArray[i],list.argsArray[i]]);
 const text=(await sheetText(page)).map(t=>[t.str,t.transform]);
 const data=JSON.stringify([page.view,page.rotate,page.userUnit,paths,text],(_k,v)=>ArrayBuffer.isView(v)?Array.from(v):v);
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data))),b=>b.toString(16).padStart(2,'0')).join('');
}
