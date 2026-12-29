'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),P=require('./zero-pdf.cjs'),fs=require('node:fs');
test('PDF disabled without verified capability, no mislabeled HTML',async()=>{
 process.env.MATRIX_PDF_ENABLE='0';
 assert.equal(await P.available(),false);
 await assert.rejects(()=>P.render(P.probeHTML),{status:503});
 for(const x of ['<html><script>alert(1)</script></html>','<html><iframe src="https://evil.invalid"></iframe></html>','not html'])assert.throws(()=>P.safeHTML(x),{status:422});
 assert.equal(P.safeHTML(P.probeHTML),P.probeHTML);
 delete process.env.MATRIX_PDF_ENABLE;
 assert.throws(()=>P.checkedPDF(Buffer.from('<html>not pdf</html>')),{status:503});
});
test('authenticated report route requires same zero_view and only emits verified PDF as PDF',()=>{
 const s=fs.readFileSync(require.resolve('./server.cjs'),'utf8');
 assert.match(s,/needFeature\(id,'zero_view'\);const allViews/);
 assert.match(s,/format==='pdf'.*Zero.openPDF\(db,id,sub,user.role==='admin',view,user\)/);
 assert.match(s,/'Content-Type':'application\/pdf'/);
 assert.match(s,/Cache-Control':'no-store'/);
 const src=fs.readFileSync(require.resolve('./zero.cjs'),'utf8');
 assert.match(src,/openPDF\(db,id,rid,pilot=true,view='full',user=null\)[\s\S]*?const html=await open\(db,id,rid,pilot,view\);[\s\S]*?DocumentStore.pdf[\s\S]*?return PDF.render\(html\)/);
});
