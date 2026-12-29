'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const P=require('./public/original/js/matrix-provenance.js'), F=require('./public/original/js/estate-findings.js');
const src='source-test-file-123',copy='copy-test-file-12345',digest='e'.repeat(64),date='2025-01-01',modified='2025-01-02T10:00:00Z';
const evidence={original_file_id:src,local_origin_copy_id:copy,verified_sha256:digest,grade:'verified',authority:'ועדה מקומית',source_page:1,source_date:date};
const manifest={inventory:[{id:src,modified,origin_copy:{id:copy,source_id:src,source_modified:modified,sha256:digest,kind:'generated'},verifiedChecksum:{verified:true,algorithm:'sha256',value:digest,documentModified:modified}}],field_sources:{building_file:{...evidence,value:'1001'},permit_application:{...evidence,value:'20250001/2'},signed_permit:{value:null,grade:'pending',status:'לא אותר היתר חתום',status_asof:date}}};
const card={buildingFile:'1001',permitRef:'20250001'};
test('field evidence requires same current source and exact copy, preserves request revision',()=>{
 const v=P.fieldEvidence(manifest,card);assert.equal(v.building_file.url,'https://drive.google.com/file/d/'+copy+'/view');assert.equal(v.permit_application.value,'20250001/2');assert.equal(v.signed_permit.grade,'pending');assert.equal(v.signed_permit.url,undefined);
 for(const mutate of [m=>m.inventory[0].origin_copy.sha256='f'.repeat(64),m=>m.inventory[0].modified='new',m=>m.field_sources.building_file.local_origin_copy_id='wrong-file-12345',m=>m.inventory[0].verifiedChecksum.verified=false]){
  const m=structuredClone(manifest);mutate(m);assert.equal(P.fieldEvidence(m,card).building_file,undefined);
 }
 assert.equal(P.fieldEvidence(manifest,{...card,buildingFile:'9000'}).building_file,undefined);
});
test('imported permit ref never masquerades as signed permit; direct sources are attached to exact application',()=>{
 const v=P.fieldEvidence(manifest,card), claims=F.rows({p:card,s:{buildingFile:'1001'},fieldSources:v});
 assert.equal(claims.request.confirmed.value,'20250001/2');assert.equal(claims.request.confirmed.url,v.permit_application.url);
 assert.equal(claims.permitRef.found.length,0);assert.equal(claims.buildingFile.confirmed.url,v.building_file.url);
 const old=F.rows({p:card,s:{buildingFile:'1001'}});assert.equal(old.permitRef.found.length,0);assert.equal(old.request.found[0].value,'20250001');assert.equal(old.buildingFile.confirmed,undefined);
});
test('primary evidence link rejects generic municipal search, drive folders and credential links',()=>{
 for(const v of ['https://nes.bartech-net.co.il/SearchPermitApplication','https://nes.bartech-net.co.il/SearchBuildingArchive.aspx','https://drive.google.com/drive/folders/'+copy,'https://user:secret@nes.bartech-net.co.il/documents/123.pdf','javascript:alert(1)'])assert.equal(P.direct(v),'');
 assert.ok(P.direct('https://drive.google.com/file/d/'+copy+'/view'));assert.ok(P.direct('https://nes.bartech-net.co.il/PermitApplicationDetails?Entity_Number=20250001'));
});
test('verified origin copy is primary only for exact source version and matching checksum; unknown displays the actual registered folder',()=>{
 const file={...manifest.inventory[0],origin_copy:{...manifest.inventory[0].origin_copy},verifiedChecksum:{...manifest.inventory[0].verifiedChecksum}};
 assert.equal(P.documentFileId(file),copy);assert.equal(P.documentFileId({...file,modified:'changed'}),src);assert.equal(P.documentFileId({...file,origin_copy:{...file.origin_copy,sha256:'f'.repeat(64)}}),src);
 const unknown={id:src,modified,origin_evidence:{status:'primary_source_unlocated',registered_file_id:src,registered_parent_name:'תיק מקורי מאומת',source_modified:modified}};
 assert.equal(P.documentFileId(unknown),src);assert.match(P.fileLabel(unknown),/מקור ראשוני טרם אותר/);assert.match(P.fileLabel(unknown),/תיק מקורי מאומת/);
 assert.doesNotMatch(P.fileLabel({...unknown,modified:'changed'}),/תיק מקורי מאומת/);
});
