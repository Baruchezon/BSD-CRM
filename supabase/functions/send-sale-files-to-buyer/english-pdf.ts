// Extract text in the edge runtime. Refuse scans, unreadable pages, mixed scripts and non PDFs.
// Raster logos and handwritten marks are not covered by text extraction.
export function englishPages(pages:string[]){
  if(!pages.length)return false;
  return pages.every(page=>{
    const clean=page.normalize('NFKC');
    return !/(?=[\p{L}])\P{Script=Latin}|\uFFFD|\p{Co}/u.test(clean)
      && /\b(?:and|the|of|to|is|by|for|in|your|from|this|with|on|at|our|or|business|company|agreement|report|confidential|signature|signed|date|page|sales|total|revenue|financial|analysis|overview|price|contact)\b/i.test(clean)
      && (clean.match(/[a-z]/gi)||[]).length>=12;
  });
}
export async function englishPdf(input:Uint8Array|Blob){
  try{
    const bytes=input instanceof Uint8Array?input:new Uint8Array(await input.arrayBuffer());
    if(bytes.length>16000000||new TextDecoder().decode(bytes.subarray(0,5))!=='%PDF-')return false;
    const {extractText}=await import('npm:unpdf@1.4.0');
    const result=await extractText(bytes.slice(),{mergePages:false});
    return result.totalPages===result.text.length&&englishPages(result.text);
  }catch{return false}
}
export async function englishStored(db:any,path:string){
  const r=await db.storage.from('business-files').download(path);
  return !!r.data&&!r.error&&await englishPdf(r.data);
}
