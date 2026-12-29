'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),P=require('./zero-pdf.cjs'),N=require('./zero-pdf-native.cjs'),A=require('./zero.cjs'),Z=require('./engines/zero.cjs'),V=require('./zero-variants.cjs'),{model}=require('./zero-test.cjs');
const cp=require('node:child_process'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const a={reference_code:'RE0001',title:'נכס בדיקה רחובות',rev:1,payload:{city:'רחובות',street:'בדיקה',house:'7'}};
const strip=s=>s.replace(/[\u202a-\u202e\u2066-\u2069]/gu,'');
const poppler=cp.spawnSync('pdftotext',['-v']).status===0;
test('true PDF worker capability and same immutable synthetic full and short amounts',async()=>{
 assert.equal(await P.available(),true);
 const m=model();delete m.costs.land;delete m.costs.purchase;const r=Z.calculate(m);
 const full=A.report(a,m,r,'fixture','date').replace(V.contactFooter(),V.bars(r)+V.dossier({records:[],files:[],visuals:[]},false)+V.contactFooter());
 for(const html of [full,V.short(a,m,r,'fixture','date')]){
  const buf=await P.render(html);assert.equal(buf.subarray(0,5).toString(),'%PDF-');assert.ok(buf.length>10000);assert.ok(buf.includes(Buffer.from('/Type /Page')));assert.equal(buf.includes(Buffer.from('/JavaScript')),false);
  if(poppler){const out=cp.spawnSync('pdftotext',['-layout','-','-'],{input:buf,maxBuffer:8*1024*1024});assert.equal(out.status,0);const text=strip(out.stdout.toString());for(const s of ['עלות הרכישה לא נלקחה בחשבון','מס רכישה לא נלקח בחשבון','5,154,000','5,346,000','077-4446707'])assert.ok(text.includes(s),s);}
 }
});
test('HTML parsing inert, no external media, rejects unsupported sources, no duplicate actor access changes',async()=>{
 assert.throws(()=>N.blocks('<html><body><img src="https://example.invalid/secret"></body></html>'),{status:422});
 assert.throws(()=>N.blocks('<html><body><script>alert(1)</script></body></html>'),{status:422});
 assert.throws(()=>N.blocks('<html><body><img src="data:image/png;base64,AAAA"></body></html>'),{status:422});
 assert.deepEqual(N.runs('עלות הרכישה 1,234 ₪').map(s=>s.trim()),['₪','1,234','עלות הרכישה']);
 const p=P.renderLocal(P.probeHTML);await assert.rejects(()=>P.renderLocal(P.probeHTML),{status:429});await p;
});

const fixtureImages={'png': 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAFElEQVR4nGMM7dFhwAaYsIoOWgkA1z8BHbMkxn0AAAAASUVORK5CYII=', 'jpeg': '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwChRRRXzh5p/9k=', 'webp': 'UklGRjYAAABXRUJQVlA4ICoAAACQAQCdASoIAAgAAUAmJaACdLoAA5gA/ueL//lK/dl6Sd+36FGyiXzAAAA='};
test('synthetic PNG and JPEG included, unsupported evidence WebP fails closed',async()=>{
 for(const kind of ['png','jpeg']){
  const html='<html><body><figure><img src="data:image/'+kind+';base64,'+fixtureImages[kind]+'" alt="fixture"><figcaption>מסמך בדיקה</figcaption></figure></body></html>';
  const buf=await P.render(html);assert.ok(buf.includes(Buffer.from('/Subtype /Image')));assert.equal(buf.subarray(0,5).toString(),'%PDF-');
  if(poppler){const out=cp.spawnSync('pdftotext',['-layout','-','-'],{input:buf});assert.ok(strip(out.stdout.toString()).includes('מסמך בדיקה'));}
 }
 const webp='<html><body><img src="data:image/webp;base64,'+fixtureImages.webp+'"></body></html>';
 await assert.rejects(()=>P.render(webp),e=>e.status===422&&e.message.includes('WebP'));
});
