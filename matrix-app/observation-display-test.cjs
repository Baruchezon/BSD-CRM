'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),F=require('./public/original/js/estate-findings.js'),fs=require('node:fs');
const h=(value,source,at='2025-01-01',extra={})=>({value,source,at,url:'https://example.com/source/'+encodeURIComponent(source),confirmed:true,...extra});
test('equal known areas and integers group for display only; all timestamps and sources retained',()=>{
 const r={key:'plot',received:'413.00',found:[h('413','A'),h('413.0 מ״ר','B','2025-02-01'),h('413 m²','C')],submitted:[]};
 const [g,...rest]=F.displayGroups(r);assert.equal(rest.length,0);assert.equal(g.value,'413');assert.equal(g.found.length,3);assert.equal(g.received.length,1);assert.equal(g.found[1].at,'2025-02-01');assert.equal(r.found[1].value,'413.0 מ״ר');
 assert.equal(F.displayGroups({key:'parcel',found:[h(26,'A'),h('026','B')],received:'',submitted:[]}).length,1)
});
test('different units, semantic scopes, explicit versions and missing values are not merged',()=>{
 const cases=[[h('413','A'),h('413 sqft','B')],[h('413','A',{},{version:'original'}),h('413','B',{},{version:'new'})],[h('413','A',{},{scope:'existing'}),h('413','B',{},{scope:'proposed'})],[h('לא ידוע','A'),h('לא ידוע','B')],[h('413.25','A'),h('413.2501','B')]];
 for(const found of cases)assert.equal(F.displayGroups({key:'plot',found,received:'',submitted:[]}).length,2);
 assert.equal(F.displayGroups({key:'request',found:[h('20250001/1','A'),h('20250001/2','B')],received:'',submitted:[]}).length,2);
});
test('raw differing source URL/time with same source/value kept, conflict set and no arbitrary winner',()=>{
 const p={market:'IL',city:'x',street:'y',house:'1',block:'111',parcel:'22',intake:{old:'6'}}, geo={municipal:{findings:{old:h('7','A','2025-01-01')}}};
 const r=F.rows({p,geo,documents:{hits:[{key:'old',...h('7','A','2025-02-01'),public:true,fileId:'doc-test-12345'}]}}).old;
 assert.equal(r.conflict,true);assert.equal(r.confirmed,undefined);assert.equal(r.found.length,2);assert.equal(F.displayGroups(r).length,2);
 assert.deepEqual(new Set(F.displayGroups(r).map(x=>x.value)),new Set(['6','7']))
});
test('decision coverage requires exact current distinct candidates and source file versions; backend provenance versions do not alter display units',()=>{
 const r={key:'old',received:'6',submitted:[],found:[h('7','A','2025-01-01',{fileId:'file-test-1234',sourceModified:'2025-01-01'})],conflict:true};
 const g={key:'old',observations:[{value:'6',version:'registry-v1',kind:'intake'},{value:'7',version:'file-v1',kind:'indexed',fileId:'file-test-1234',modified:'2025-01-01'}]};
 assert.equal(F.decisionCoverage(r,g),true);
 assert.equal(F.decisionCoverage(r,{...g,key:'total'}),false);
 assert.equal(F.decisionCoverage(r,{...g,observations:[g.observations[1]]}),false);
 assert.equal(F.decisionCoverage({...r,found:[{...r.found[0],sourceModified:'2025-01-02'}]},g),false);
 assert.equal(F.decisionCoverage({...r,found:[...r.found,h('8','new')]},g),false)
});
test('UI uses grouped values, explicit red/owner decision and source labels in report, no optimistic approval',()=>{
 const w=fs.readFileSync('public/original/js/estate-workspace.js','utf8'),css=fs.readFileSync('public/original/css/estate-workspace.css','utf8'),e=fs.readFileSync('public/original/js/estate.js','utf8');
 assert.match(w,/for\(const group of E\.displayGroups\(r\)\)/);assert.match(w,/field-conflicts/);assert.match(w,/reply\.status===409/);assert.match(w,/updated\.observationId!==candidate\.id/);assert.match(css,/background:#4c111b/);assert.match(e,/fieldDecisions/);assert.match(e,/הנחת עבודה בלבד/);
});
