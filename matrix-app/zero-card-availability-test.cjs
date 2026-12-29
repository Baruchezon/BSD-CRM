'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),Z=require('./zero.cjs');
const id='12345678-1234-4123-8123-123456789abc',other='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const fake=(opts={})=>{const calls=[];return {calls,run:async(q,a)=>{calls.push([q,a]);if(q.includes('matrix_app.estate_versions')){
  const [table,k]=a;assert.equal(k,id);
  if(table==='estate_records')return {rows:opts.active===false?[]:[{payload:{id,kind:'asset',archived:false}}]};
  if(table==='estate_deal_files')return {rows:opts.files?[{payload:{asset_id:opts.other?other:id,inventory:opts.files}}]:[]}
 }if(q.includes('matrix_legacy.rows'))return{rows:[]};
 if(q.includes('select exists')){assert.equal(a[0],id);return{rows:[{available:opts.generated===true}]}}
 throw Error('unexpected query '+q);
}}};
const original={id:'appr-source-test-1234',name:'דוח אפס.pdf',documentIndex:{type:'zero_report',contentVerified:true,provenance:'received'}};
test('no actual received/generated report: disabled; does not read model, render PDF or touch data',async()=>{
 const d=fake();assert.deepEqual(await Z.reportAvailability(d.run,id,{view:true,download:true}),{assetId:id,available:false});
 assert.ok(d.calls.every(([q])=>/^select /i.test(q)));assert.equal(d.calls.some(([q])=>q.includes('zero_pricebook')),false);
});
test('saved generated or exact registered original enables only this scoped card',async()=>{
 const d=fake({generated:true});assert.equal((await Z.reportAvailability(d.run,id,{view:true})).available,true);
 const doc=fake({files:[original]});assert.equal((await Z.reportAvailability(doc.run,id,{download:true})).available,true);
 assert.equal(Z.reportDocuments([original]).length,1);
 const mismatch=fake({files:[original],other:true});assert.equal((await Z.reportAvailability(mismatch.run,id,{download:true})).available,false);
 const unrelated=fake({files:[{...original,documentIndex:{type:'permit',contentVerified:true}}]});assert.equal((await Z.reportAvailability(unrelated.run,id,{download:true})).available,false);
});
test('lack of view/download grants does not reveal private document availability',async()=>{
 const d=fake({generated:true,files:[original]});assert.equal((await Z.reportAvailability(d.run,id)).available,false);
 assert.ok(d.calls.every(([q,a])=>a[0]==='estate_records'));
 await assert.rejects(Z.reportAvailability(fake({active:false}).run,id),e=>e.status===404);
});
test('native disabled default and same-card server reply; header route and click recheck are independent',()=>{
 const s=fs.readFileSync('public/original/js/estate.js','utf8'),m=fs.readFileSync('public/original/js/matrix-member.js','utf8'),server=fs.readFileSync('server.cjs','utf8');
 assert.match(s,/disabled aria-disabled=/);assert.match(s,/zeroAction\.disabled=!available/);assert.match(s,/value\.assetId!==id/);assert.match(s,/if\(!await zeroCardAvailable\(r\.id\)\)/);
 assert.match(s,/segment!=="open"\|\|focus!==r\.id/);assert.match(s,/if \(k === "zero" && admin\(\)\)/);
 assert.match(m,/zeroButton\.disabled=true/);assert.match(m,/active!==id\|\|!zeroButton\.isConnected/);
 assert.match(server,/zeroAvailability&&m==='GET'/);assert.match(server,/if\(!view&&!calc\)deny\(403/);
});
