import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');
const old={id:'old',created_at:'2026-09-01',updated_at:'2026-12-20',internal_name:'AAA'};
const recent={id:'recent',created_at:'2026-12-19',updated_at:'2026-12-19',internal_name:'ZZZ'};
function evaluateSort(line,variable){
 const rows=[{...old},{...recent}];vm.runInNewContext(line,{[variable]:rows});assert.equal(rows[0].id,'recent');
}
test('broker active/archive lists and buyer/business preview lists sort by creation rather than edit',()=>{
 for(const file of ['brokers.html','brokers-preview.html']){
  const html=read(file);const line=html.split('\n').find(l=>l.includes('filtered.sort('));assert.ok(line,file);evaluateSort(line,'filtered');
  assert.match(html,/eq\('is_archived', false\)\.order\('created_at'/);assert.match(html,/eq\('is_archived', true\)\.order\('created_at'/);
 }
 for(const [file,body] of [['leads-preview.html','leadsBody'],['businesses-preview.html','bizBody']]){
  const html=read(file);const section=html.slice(html.indexOf('function renderTable(){'));const line=section.split('\n').find(l=>l.trim().startsWith('rows.sort('));assert.ok(line,file);evaluateSort(line,'rows');
  assert.match(html,/<option value="created_desc" selected>/);
 }
});
test('distribution, control center, open tasks and public listings have newest-first order',()=>{
 for(const [file,variable] of [['js/business-distribution.js','businesses'],['js/control-center-preview.js','businessRows'],['tasks.html','rows']]){
  const html=read(file);const line=html.split('\n').find(l=>l.trim().startsWith(variable+'.sort(')&&l.includes('created_at'));assert.ok(line,file);evaluateSort(line,variable);
 }
 assert.match(read('listings.html'),/ALL_LISTINGS = \(data \|\| \[\]\)\.sort\([^\n]*created_at/);
});
test('match groups are sorted by the original creation of the business or buyer, and branches by match creation',()=>{
 for(const file of ['matches-workspace.html','matches-workspace-preview.html']){
  const html=read(file),start=html.indexOf('function applySortMode('),end=html.indexOf('\n}',start)+2;
  const scope={sortMode:'recent'};vm.createContext(scope);vm.runInContext(html.slice(start,end),scope);
  for(const type of ['b','rec']){
   const groups=[{key:'old',[type]:old,lastActivity:old.updated_at},{key:'recent',[type]:recent,lastActivity:recent.updated_at}];
   scope.applySortMode(groups,()=>'',()=>0);assert.equal(groups[0].key,'recent',file);
  }
  assert.match(html,/s\.matches\.sort\([^\n]*created_at/);
 }
});
test('other registries with explicit date ordering use original creation',()=>{
 for(const file of ['js/valuation-requests.js','js/smartReports.js','site-content-editor.html','js/site-admin-v2.js','js/site-content-studio.js','i18n-admin.html']){
  assert.match(read(file),/\.order\('created_at', \{ ascending:false, nullsFirst:false \}\)/,file);
 }
 assert.match(read('vip-admin.html'),/rows=\(d\.accounts\|\|\[\]\)\.sort\([^\n]*created_at/);
 assert.match(read('js/portal-admin.js'),/data\.accounts\.slice\(\)\.sort\([^\n]*created_at/);
});
