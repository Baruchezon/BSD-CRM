const assert=require('node:assert/strict');
const D=require('../js/bsd-realty-dossier-panel.js');
const report=D.buildReport({property:{title:'<script>alert(1)</script>',area:100},finance:{price:2000000},evidence:{area:{status:'official',url:'javascript:alert(1)'}}},{lang:'en',asOf:'2026-12-23'});
assert.ok(report.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));assert.ok(!report.includes('<script>'));assert.ok(!report.includes('href="javascript:'));assert.ok(report.includes('Working draft'));assert.ok(report.includes('Missing data'));assert.ok(report.includes('ILS'));assert.ok(D.buildReport({},{}).includes('תיק נכס מקצועי'));console.log('BSD Realty dossier escaping and draft assertions passed');
