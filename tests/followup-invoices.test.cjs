const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs');
const f=require('../js/followup-invoices.js');
const row=(id,remaining,name)=>({id,remaining,customer_name:name,document_number:'10038',currency:'ILS',total:5900,paid:5900-remaining,credited:0});
const r1=row('00000000-0000-0000-0000-000000000001',740,'One'),r2=row('00000000-0000-0000-0000-000000000002',3540,'Two');
test('hide filter changes only visible total and leaves NEXUS total untouched',()=>{
 const rows=[r1,r2],snap={rows,total:4280,currency:'ILS',checked_at:'2026-12-24',source:'NEXUS BSD'};
 a.equal(f.validate(snap),snap);const q=f.split(rows,new Set([r1.id]));
 a.equal(q.visibleSum,3540);a.equal(q.hidden.length,1);a.equal(snap.total,4280);a.equal(f.split(rows,new Set()).visibleSum,4280);
 a.equal(f.split(rows,new Set(),'one').visible.length,1);
 a.match(f.money(740),/740.00 ₪/);
 a.throws(()=>f.validate({...snap,total:0}));a.throws(()=>f.validate({...snap,rows:[r1,r1],total:1480}));
});
test('debt section is in the existing weekly report before unsigned agreements, no new tab',()=>{
 const source=fs.readFileSync(require.resolve('../js/followup-center.js'),'utf8');
 const weekly=source.slice(source.indexOf("if(tab==='weekly')"),source.indexOf("}else if(tab==='newleads')"));
 a(weekly.indexOf('BSDFollowupInvoices?.render')>=0);
 a(weekly.indexOf('BSDFollowupInvoices?.render')<weekly.indexOf("once('מוכרים שנשלח להם הסכם ולא חתמו'"));
 const invoice=fs.readFileSync(require.resolve('../js/followup-invoices.js'),'utf8');
 a.match(invoice,/bsd_followup_invoice_visibility/);
 a.doesNotMatch(invoice,/\.from\('(?:businesses|leads|documents|payments)'\)/);
 const cc=fs.readFileSync(require.resolve('../control-center.html'),'utf8');
 a.doesNotMatch(cc,/ccAgList|ccShowHidden/);
});
test('existing update action hides linked CRM records only in weekly view without touching their cards',()=>{
 const {viewRows,viewHidden,visibilityWrites}=require('../js/followup-center.js');
 const contact={table:'businesses',id:'business',agreement_status:'נשלח הסכם לחתימה',members:[{table:'businesses',id:'business'},{table:'leads',id:'lead'}]};
 const other={table:'leads',id:'other'};
 const set=new Set(['leads:lead']);
 a.equal(viewHidden(contact,set),true);a.deepEqual(viewRows([contact,other],set,true),[other]);a.deepEqual(viewRows([contact,other],set,false),[contact,other]);
 const writes=visibilityWrites(contact,'owner',true,'time');a.equal(writes.length,2);a(writes.every(v=>v.hidden&&v.owner_id==='owner'));
 a.equal(contact.agreement_status,'נשלח הסכם לחתימה');
 const source=fs.readFileSync(require.resolve('../js/followup-center.js'),'utf8');
 a.match(source,/allowed.push\(viewHidden/);a.match(source,/from\('bsd_control_visibility'\).upsert\(write/);
});
