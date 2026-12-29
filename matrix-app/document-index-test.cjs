'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),I=require('./document-index.cjs');
const id='synthetic_file_123',modified='2026-12-20T09:30:00Z',now='2026-12-29T09:00:00Z';
const file={id,name:'שם מקורי.pdf',modified,state:'manual',section:0};
const manifest={asset_id:'11111111-1111-4111-8111-111111111111',inventory:[file],last_scan:'old'};
const row=(text,opts={})=>({file_id:id,modified,active:true,passages:[{part:'עמוד 1',text}],...opts});
const build=(fs,rows)=>I.buildIndex({...manifest,inventory:fs},rows,{now});
test('content header, not filename, gives repeated cross-list categories and exact original identity',()=>{
 const a=build([{...file,name:'מטעה מצגת.pdf',provenance:'received',sourceName:'ספק דוגמה'}],[row('פרויקט דוגמה\nתוכנית קומה 7\nמידות')]).inventory[0];
 assert.equal(a.name,'מטעה מצגת.pdf');assert.equal(a.documentIndex.originalTitle,a.name);
 assert.equal(a.documentIndex.fileId,id);assert.equal(a.contentClassification.label,'שרטוט קומה 7');assert.equal(a.contentClassification.verified,true);
 assert.deepEqual(a.documentIndex.categories,['drawings','planning','received']);assert.equal(a.documentIndex.provenance,'received');
 assert.equal(a.documentIndex.sourceName,'ספק דוגמה');assert.equal(a.documentIndex.sourceDate,null);assert.equal(a.documentIndex.fileModified,modified);
 assert.equal(a.contentClassification.scope,'document_type_only');
 assert.ok(!JSON.stringify(a.contentClassification).includes('פרויקט דוגמה'));assert.ok(!JSON.stringify(a.contentClassification).includes('מידות'));
});
test('unknown filename-only, stale version, inactive, wrong ID, body-only, ambiguity',()=>{
 for(const rows of [[],[row('היתר בנייה',{modified:'2025-01-01'})],[row('היתר בנייה',{active:false})],[row('היתר בנייה',{file_id:'synthetic_other'})],[row('היתר בנייה',{passages:[{part:'עמוד 2',text:'היתר בנייה'}]})],[row('בקשה להיתר בנייה\nהיתר בנייה')]]){
  const f=build([{...file,name:'היתר בנייה.pdf'}],rows).inventory[0];assert.equal(f.contentClassification.verified,false);assert.equal(f.documentIndex.type,'unknown');
 }
});
test('authority provenance from exact host only; no supplied inference from name; created document explicit',()=>{
 const a=build([{...file,publicOrigin:'https://gisn.tel-aviv.gov.il/doc.pdf'}],[]).inventory[0];
 assert.equal(a.documentIndex.provenance,'generated');assert.equal(a.documentIndex.sourceName,'עיריית תל אביב-יפו');
 assert.equal(build([{...file,publicOrigin:'https://gisn.tel-aviv.gov.il.evil.test/doc.pdf'}],[]).inventory[0].documentIndex.provenance,'unknown');
 assert.equal(build([{...file,state:'generated'}],[]).inventory[0].documentIndex.sourceName,'MATRIX');
});
test('exact duplicates compact, conflicting duplicates and invalid ids fail closed, no lost metadata',()=>{
 const a=build([file,{...file}],[]);assert.equal(a.inventory.length,1);assert.equal(a.last_scan,'old');assert.equal(a.inventory[0].section,0);
 assert.throws(()=>build([file,{...file,name:'conflict'}],[]),e=>e.status===409);
 assert.throws(()=>build([{...file,id:'../secret'}],[]),e=>e.status===422);
});
test('refresh unchanged file/evidence is idempotent including reviewed timestamp; stale classification is not promoted',()=>{
 const a=build([file],[row('היתר בנייה')]);const b=I.buildIndex(a,[row('היתר בנייה')],{now:'2027-01-01T00:00:00Z'});assert.deepEqual(a,b);
 const c=I.buildIndex({...a,inventory:[{...a.inventory[0],modified:'2026-12-21T00:00:00Z'}]},[row('היתר בנייה')],{now});assert.equal(c.inventory[0].contentClassification.verified,false);
});
test('owner-only, explicit confirmation, valid scope, metadata-only SQL and one transactional version on change',async()=>{
 const uid='22222222-2222-4222-8222-222222222222',u={id:uid,role:'admin',matrix_origin:'owner'};let saved=null,writes=0,queries=[];
 const db=async(q,p=[])=>{queries.push(q);
  if(q.includes("estate_versions where table_name=$1 and row_id=$2 order"))return {rows:p[0]==='estate_records'?[{payload:{id:manifest.asset_id,kind:'asset'}}]:saved?[{payload:saved}]:[]};
  if(q.includes("from matrix_legacy.rows where table_name=$1"))return {rows:[{payload:manifest}]};
  if(q.includes("table_name='estate_sources'"))return {rows:[{payload:row('טבלת שטחים')}]};
  if(q.includes('max(rev)'))return {rows:[{rev:1}]};
  if(q.includes('insert into matrix_app.estate_versions')){saved=JSON.parse(p[3]);writes++;return {rows:[]}};
  if(q.includes('insert into matrix_app.audit'))return {rows:[]};
  throw Error(q);
 };
 await assert.rejects(()=>I.refresh(db,{...u,role:'member'},manifest.asset_id,{confirm:true}),e=>e.status===403);
 await assert.rejects(()=>I.refresh(db,u,manifest.asset_id,{confirm:false}),e=>e.status===400);assert.equal(queries.length,0);
 const a=await I.refresh(db,u,manifest.asset_id,{confirm:true},{now});assert.equal(a.changed,true);assert.equal(a.classified,1);assert.equal(a.live_drive_checked,false);
 const b=await I.refresh(db,u,manifest.asset_id,{confirm:true},{now:'2027-01-01T00:00:00Z'});assert.equal(b.changed,false);assert.equal(writes,1);
 assert.ok(queries.some(q=>q.includes("payload->>'asset_id'=$1")&&q.includes("payload->>'file_id'=any")));
});
test('cross-origin comparison uses actual same-version fields and page references; red meaningful differences, gray partial matching',()=>{
 const received={...file,id:'synthetic_original',provenance:'received'},generated={...file,id:'synthetic_authority',provenance:'generated',publicOrigin:'https://gisn.tel-aviv.gov.il/permit.pdf'};
 const rows=[row('היתר בנייה\nמספר דירות: 12\nשטח עיקרי: 500',{file_id:received.id}),row('היתר בנייה\nמספר דירות: 14\nשטח עיקרי: 500',{file_id:generated.id})];
 const m=build([received,generated],rows);
 const p=I.comparisons(m.inventory,rows).pairs[0];
 assert.equal(p.color,'red');assert.equal(p.differences.length,1);assert.equal(p.differences[0].left.value,'12');assert.equal(p.differences[0].right.value,'14');assert.equal(p.differences[0].left.ref,'עמוד 1');
 assert.equal(p.preferred,null);assert.equal(I.comparisons(m.inventory,[]).pairs[0].color,'gray');
 assert.equal(I.comparisons(m.inventory,[row('מספר דירות: 12',{file_id:received.id}),row('מספר דירות: 12',{file_id:generated.id})]).pairs[0].color,'gray');
});
test('only exact recorded verified SHA256 gives green; no deduction from same filename or different/stale checksum',()=>{
 const left={...file,contentClassification:{type:'permit'},verifiedChecksum:{verified:true,documentModified:modified,algorithm:'sha256',value:'a'.repeat(64)}};
 const right={...left,id:'synthetic_other'};
 assert.equal(I.comparePair(left,right,[]).color,'green');
 assert.equal(I.comparePair(left,{...right,verifiedChecksum:{...right.verifiedChecksum,documentModified:'old'}},[]).color,'gray');
 assert.equal(I.comparePair(left,{...right,verifiedChecksum:{...right.verifiedChecksum,value:'b'.repeat(64)}},[]).color,'gray');
});
test('generated report registers same verified ID into canonical manifest once, preserves original entry',async()=>{
 const u={id:'22222222-2222-4222-8222-222222222222'},folder='fixtureGeneratedParent',entry={id:'fixtureReportGenerated',name:'דוח אפס בדיקה.html',modified,state:'generated',provenance:'generated',sourceName:'MATRIX',contentClassification:{type:'zero_report',label:'דוח אפס',verified:true,method:'system_generated',documentModified:modified,checkedAt:now,categories:['reports']}};
 let stored={...manifest,origin_folders:{generated:folder},inventory:[file]},writes=0;
 const db=async(q,p)=>{if(q.startsWith('select payload'))return {rows:[{payload:stored}]};if(q.includes('max(rev)'))return {rows:[{rev:1}]};if(q.startsWith('insert into matrix_app.estate_versions')){stored=JSON.parse(p[3]);writes++;return {rows:[]}}throw Error(q)};
 await I.registerGenerated(db,u,manifest.asset_id,entry,folder);assert.equal(writes,1);assert.equal(stored.inventory.length,2);assert.deepEqual(stored.inventory[0],file);assert.equal(stored.inventory[1].documentIndex.type,'zero_report');
 await I.registerGenerated(db,u,manifest.asset_id,entry,folder);assert.equal(writes,1);
 await assert.rejects(I.registerGenerated(db,u,manifest.asset_id,entry,'fixtureWrongFolder'),e=>e.status===409);
});
