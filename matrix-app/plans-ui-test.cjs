const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const P=require('./public/original/js/estate-plan-list.js');
const files=[{name:'DEMO Presentation.pdf',id:'synthetic_001',section:0},{name:'דוגמה תוכניות.pdf',id:'synthetic_002',section:0},{name:'טבלאות שטחים דוגמה.pdf',id:'synthetic_003',section:0}];
test('plans, presentations and area schedules classified without inventing documents',()=>{
 const rows=P.list({inventory:files,E:{origin:()=>''}});
 assert.equal(rows.length,3);assert.equal(rows.find(x=>x.id==='synthetic_001').group,'מצגות');
 assert.equal(rows.find(x=>x.id==='synthetic_002').group,'שרטוטים');assert.equal(rows.find(x=>x.id==='synthetic_003').group,'שרטוטים');
 assert.equal(P.driveView('synthetic_002'),'https://drive.google.com/file/d/synthetic_002/view');assert.equal(P.driveView('../secrets'),'');
});
test('literal provenance requires affirmative stored metadata; uncertain files are not claimed received',()=>{
 assert.equal(P.provenance({state:'manual'}),'מקור לא אומת');
 assert.equal(P.provenance({state:'generated'}),'נוצר');
 assert.equal(P.provenance({provenance:'received'}),'התקבל');
 assert.equal(P.provenance({publicOrigin:'https://gisn.tel-aviv.gov.il/public.pdf'}),'נוצר');
 assert.equal(P.provenance({publicOrigin:'https://gisn.tel-aviv.gov.il.evil.test/a.pdf'}),'מקור לא אומת');
});
test('no old cross-origin bearer, no blocked iframe; browser opens exact private file by native link',()=>{
 const s=fs.readFileSync('public/original/js/estate-sheet.js','utf8'),p=fs.readFileSync('public/original/js/estate-plan-list.js','utf8');
 assert.doesNotMatch(s,/Authorization|Bearer|onrender|iframe|cdn.jsdelivr/);assert.match(s,/credentials:'same-origin'/);assert.match(p,/x.file\?link\(box,'',x.url\)/);assert.match(p,/חזרה לרשימת השרטוטים/);
});
test('actual authority names from exact URL, unknown originals not claimed supplied, no deceptive domain match',()=>{
 const M=require('./public/original/js/matrix-provenance.js');
 assert.equal(M.authority('https://gisn.tel-aviv.gov.il/file.pdf'),'עיריית תל אביב-יפו');
 assert.equal(M.authority('https://www.gov.il/apps/mapi/parcel_address/parcel_address.html'),'מרכז מיפוי ישראל');
 assert.equal(M.authority('https://mavat.iplan.gov.il/SV4/123'),'מינהל התכנון');
 assert.equal(M.authority('https://gisn.tel-aviv.gov.il.evil.test/a'),'');
 assert.match(M.fileLabel({state:'manual'}),/מקור לא אומת · Google Drive/);
 assert.match(M.fileLabel({provenance:'received',sourceName:'ספק דוגמה'}),/התקבל · ספק דוגמה/);
 assert.match(M.fileLabel({state:'generated'}),/נוצר · MATRIX/);
 assert.match(M.linkLabel('https://mavat.iplan.gov.il/','',true),/נוצר · מינהל התכנון/);
});
test('research observations retain explicit source and timestamp, entered field not relabeled as official',()=>{
 const E=require('./public/original/js/estate-findings.js');
 const p={intake:{block:'123'}};
 const rows=E.rows({p,geo:{municipal:{at:'2026-12-28T10:00:00Z',findings:{parcel:{value:'7',source:'עיריית תל אביב-יפו',url:'https://gisn.tel-aviv.gov.il/a'}}}}});
 assert.equal(rows.block.received,'123');assert.equal(rows.block.found.length,0);
 assert.equal(rows.parcel.found[0].provenance,'נוצר');assert.equal(rows.parcel.found[0].at,'2026-12-28T10:00:00Z');
 assert.equal(rows.parcel.found[0].source,'עיריית תל אביב-יפו');
});
test('received materials tab uses existing manifest IDs, verified content classification only, no generated duplicates',()=>{
 const M=require('./public/original/js/matrix-provenance.js');
 const original={id:'synthetic_xyz',name:'presentation.pdf',provenance:'received'};
 assert.equal(M.classification(original),'טרם סווג');
 assert.equal(M.classification({...original,contentClassification:{label:'שרטוט קומה 7',verified:false}}),'טרם סווג');
 assert.equal(M.classification({...original,contentClassification:{label:'שרטוט קומה 7',verified:true}}),'שרטוט קומה 7');
 assert.equal(M.materials([original,original,{id:'synthetic_zzz',name:'generated.pdf',state:'generated'}]).length,1);
 const js=fs.readFileSync('public/original/js/estate-workspace.js','utf8');assert.match(js,/received:'חומרים שהתקבלו'/);assert.match(js,/P.materials\(inventory\)/);assert.match(js,/P.classification\(f\)/);
});
test('verified same canonical row cross-lists by type, red comparisons use side-by-side source links',()=>{
 const f={id:'synthetic_plan_id',name:'original.pdf',modified:'2026-12-29',section:0,contentClassification:{verified:true,documentModified:'2026-12-29',type:'floor_plan'},documentIndex:{contentVerified:true,categories:['drawings','planning','received']}};
 assert.deepEqual(P.indexedGroups(f),['שרטוטים','תוכניות']);assert.equal(P.list({inventory:[f],E:{origin:()=>''}}).length,1);
 const s=fs.readFileSync('public/original/js/estate-plan-list.js','utf8');assert.match(s,/detail.open=pair.color==='red'/);assert.match(s,/driveView\(x.fileId\)/);assert.match(s,/side.modified/);
});
