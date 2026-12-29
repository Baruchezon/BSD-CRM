'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const read=x=>fs.readFileSync('public/original/js/'+x,'utf8');
test('one prominent property-specific zero report entry and independent global calculator',()=>{
 const s=read('estate.js');assert.equal((s.match(/btn\("zeroReports",ic\("zero"\)\+L\("zero"\)/g)||[]).length,1);
 assert.match(s,/if \(k === "zeroReports"\)/);assert.match(s,/!admin\(\)\|\|r\?\.kind!=="asset"\|\|r\.archived/);
 assert.match(s,/segment==="zeroReports"&&focus===r\.id/);
 assert.match(s,/mod\.mount\(host,r\.id,\{initialReports:true,fixedAsset:r\.id/);
 assert.match(s,/if\(a===r\.id\)go\("open",r\.id\)/);assert.match(s,/if \(k === "zero" && admin\(\)\)/);
});
test('member sees a single zero-report action according to existing explicit permissions and no cross-asset route',()=>{
 const s=read('matrix-member.js');assert.match(s,/if\(has\('zero_calculate'\)\)zeroButton=btn\(actions,'דוח אפס'/);assert.match(s,/initialReports:true,fixedAsset:id,permissions:me\.features/);
 assert.match(s,/openAsset:other=>\{if\(other===id\)return card\(id\)\}/);
 assert.match(s,/else if\(has\('zero_view'\)\)zeroButton=btn\(actions,'דוח אפס'/);assert.match(s,/api\(base\+'\/zero'\)/);assert.match(s,/if\(r\.pdfAvailable===true\)/);assert.match(s,/has\('download'\)&&Array\.isArray\(r\.appraisals\)/);
});
