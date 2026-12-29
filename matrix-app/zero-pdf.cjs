'use strict';
const path=require('node:path'),{Worker}=require('node:worker_threads');
const MAX_HTML=1500000,MAX_PDF=15*1024*1024;
const fail=(status,message)=>Object.assign(Error(message),{status});
let active=false,probePromise=null;
function checkedPDF(value){const b=Buffer.from(value);if(b.length<100||b.length>MAX_PDF||b.subarray(0,5).toString()!=='%PDF-'||!/%%EOF\s*$/.test(b.subarray(-256).toString('binary')))throw fail(503,'לא התקבל קובץ PDF תקין');return b;}
function safeHTML(html){if(typeof html!=='string'||Buffer.byteLength(html)>MAX_HTML||!/<html\b/i.test(html)||/<(?:script|iframe|object|embed|form|base|link|video|audio)\b/i.test(html))throw fail(422,'תצוגת הדוח אינה כשירה להמרת PDF');return html;}
async function renderLocal(html){if(active)throw fail(429,'הפקת PDF נוספת מתבצעת; נסו שוב');const input=safeHTML(html);active=true;let worker;
 try{return await new Promise((resolve,reject)=>{worker=new Worker(path.join(__dirname,'zero-pdf-worker.cjs'),{workerData:{html:input},env:{},resourceLimits:{maxOldGenerationSizeMb:112,maxYoungGenerationSizeMb:24,stackSizeMb:4}});const timeout=setTimeout(()=>reject(fail(503,'הפקת PDF חרגה מזמן העבודה')),15000);const finish=fn=>v=>{clearTimeout(timeout);fn(v)};worker.once('message',finish(msg=>{try{if(msg.bytes)resolve(checkedPDF(msg.bytes));else reject(fail(msg.status,msg.message));}catch(e){reject(e)}}));worker.once('error',finish(()=>reject(fail(503,'מנוע PDF מקומי לא זמין'))));worker.once('exit',finish(()=>reject(fail(503,'הפקת PDF לא הושלמה'))));});}finally{if(worker)await worker.terminate().catch(()=>{});active=false;}}
const probeHTML='<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"></head><body><h1>בדיקת PDF בעברית</h1><p>עלות הרכישה: 1,234 ₪</p><table><thead><tr><th>נתון</th><th>ערך</th></tr></thead><tbody><tr><td>מס רכישה</td><td>0 ₪</td></tr></tbody></table></body></html>';
async function available(){if(process.env.MATRIX_PDF_ENABLE==='0')return false;if(!probePromise)probePromise=renderLocal(probeHTML).then(()=>true,()=>false);return probePromise;}
async function render(html){if(!await available())throw fail(503,'הפקת PDF טרם אומתה בשרת; ניתן לפתוח דוח HTML ולהדפיס');return renderLocal(html);}
module.exports={render,available,renderLocal,checkedPDF,safeHTML,probeHTML};
