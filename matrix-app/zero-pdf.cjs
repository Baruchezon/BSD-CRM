'use strict';
// Optional installed local Chromium, no remote rendering service. Gate the
// capability on an actual sandboxed Hebrew PDF self-test, not file existence.
const crypto=require('node:crypto');
const MAX_HTML=1500000,MAX_PDF=15*1024*1024;
const fail=(status,message)=>Object.assign(Error(message),{status});
let active=false,probePromise=null;
function checkedPDF(value){
 const b=Buffer.from(value);
 if(b.length<100||b.length>MAX_PDF||b.subarray(0,5).toString()!=='%PDF-'||!/%%EOF\s*$/.test(b.subarray(-256).toString('binary')))throw fail(503,'לא התקבל קובץ PDF תקין');
 return b;
}
function safeHTML(html){
 if(typeof html!=='string'||Buffer.byteLength(html)>MAX_HTML||!/<html\b/i.test(html)||/<(?:script|iframe|object|embed|form|base|link|video|audio)\b/i.test(html))throw fail(422,'תצוגת הדוח אינה כשירה להמרת PDF');
 // The underlying HTML is immutable and server-generated. Additional CSP prevents
 // all loads, scripts, fonts or connections from files/remote resources.
 const policy='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">';
 if(/<head\b[^>]*>/i.test(html))return html.replace(/<head\b[^>]*>/i,m=>m+policy);
 return html.replace(/<html\b[^>]*>/i,m=>m+'<head>'+policy+'</head>');
}
async function renderLocal(html,{puppeteer}={}){
 if(active)throw fail(429,'הפקת PDF נוספת מתבצעת; נסו שוב');
 const input=safeHTML(html);
 active=true;let browser;
 try{
  const pkg=puppeteer||await import('puppeteer'),client=pkg.default||pkg;
  // Explicitly do not inherit database URLs/keys or cloud credentials into Chromium.
  const env=Object.fromEntries(['PATH','HOME','LANG','LC_ALL','TMPDIR','FONTCONFIG_PATH','PUPPETEER_CACHE_DIR'].filter(k=>typeof process.env[k]==='string').map(k=>[k,process.env[k]]));
  const args=['--disable-background-networking','--disable-component-update','--disable-sync','--no-first-run','--disable-extensions','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND'];
  browser=await client.launch({headless:true,args,env,timeout:20000,protocolTimeout:20000});
  const page=await browser.newPage();await page.setJavaScriptEnabled(false);
  await page.setRequestInterception(true);
  page.on('request',request=>{const url=request.url();const action=url.startsWith('data:')||url==='about:blank'?request.continue():request.abort();void action.catch(()=>{})});
  await page.setContent(input,{waitUntil:'load',timeout:20000});
  await page.emulateMediaType('print');
  return checkedPDF(await page.pdf({format:'A4',printBackground:true,preferCSSPageSize:true,displayHeaderFooter:false,timeout:20000}));
 }catch(e){if(e?.status)throw e;throw fail(503,'מנוע PDF מקומי לא זמין או לא השלים המרה')}
 finally{if(browser)await browser.close().catch(()=>{});active=false}
}
const probeHTML='<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"></head><body><h1>בדיקת PDF בעברית</h1><p>עלות רכישה: 0 ₪</p></body></html>';
async function available(){
 if(process.env.MATRIX_PDF_ENABLE!=='1')return false;
 if(!probePromise)probePromise=renderLocal(probeHTML).then(()=>true,()=>false);
 return probePromise;
}
async function render(html){
 if(!await available())throw fail(503,'הפקת PDF טרם אומתה בשרת; ניתן לפתוח דוח HTML ולהדפיס');
 return renderLocal(html);
}
module.exports={render,available,renderLocal,checkedPDF,safeHTML,probeHTML};
