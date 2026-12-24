const {test}=require('node:test'),assert=require('node:assert/strict');
const helper=require('../js/followup-visibility.js'),f=require('../js/followup-center.js'),inv=require('../js/followup-invoices.js');
const key='businesses:business';
const pending=f.business({id:'business',owner_name:'לקוח',internal_name:'שם העסק',agreement_status:'נשלח הסכם לחתימה',agreement_email_sent_at:'2026-11-20',updated_at:'2026-11-20'});
const signed={...pending,agreement_status:'יש הסכם חתום',updated_at:'2026-12-24'};
const blank=new Map(),sig=r=>f.recordSignature(r,blank,blank);
test('pending legacy agreement is classified correctly and restored when signed',()=>{
 assert(f.olderPending(pending,blank,{from:'2026-12-18',to:'2026-12-24'}));
 assert(!f.olderPending(signed,blank,{from:'2026-12-18',to:'2026-12-24'}));
 assert(helper.isHidden(new Map([[key,sig(pending)]]),key,sig(pending)));
 assert(!helper.isHidden(new Map([[key,sig(pending)]]),key,sig(signed)));
});
test('agreement event signature detects a signature even before the primary card updates',()=>{
 const events=new Map([[key,{sent_at:'2026-11-20',signed_at:'2026-12-24'}]]);
 assert(f.effectiveSigned(pending,events));
 assert.notEqual(sig(pending),f.recordSignature(pending,events,blank));
});
test('status, tasks, meetings and invoice changes invalidate hidden snapshots; sync stamp does not',()=>{
 const l=f.lead({id:'lead',full_name:'אדם',lead_call_status:'not_contacted'});
 assert.notEqual(sig(l),sig({...l,lead_call_status:'spoken'}));
 assert.notEqual(f.taskSignature({status:'פתוחה',due_date:'2026-12-24'}),f.taskSignature({status:'פתוחה',due_date:'2026-12-25'}));
 const event={start_at:'2026-12-24T09:00',title:'פגישה',location:'משרד'};
 assert.equal(f.meetingSignature(event),f.meetingSignature({...event,synced_at:'new'}));
 assert.notEqual(f.meetingSignature(event),f.meetingSignature({...event,location:'אחר'}));
 const invoice={id:'x',total:100,paid:0,remaining:100,credited:0};
 assert.notEqual(inv.invoiceSignature(invoice),inv.invoiceSignature({...invoice,paid:50,remaining:50}));
});
test('name area only displays a real business name, not requested field or activity summary',()=>{
 assert.equal(f.displayBusinessName(f.lead({id:'a',full_name:'אדם',requested_field:'ייצור והרכבה',notes:'תיאור'})),'');
 assert.equal(f.displayBusinessName(f.lead({id:'a',full_name:'אדם',business_name:'חברה'})),'חברה');
 assert.equal(f.displayBusinessName(pending),'שם העסק');
});
function mockDb(){
 const rows=new Map(),calls=[];
 return {rows,calls,from(table){assert.equal(table,'bsd_followup_visibility'); const q={filters:{},op:'select',
 select(){return this},eq(k,v){this.filters[k]=v;return this},order(){return this},range(){return this},upsert(v){this.op='upsert';this.value=v;return this},update(v){this.op='update';this.value=v;return this},
 single(){return this},then(resolve){let matches=[...rows.values()].filter(r=>Object.entries(this.filters).every(([k,v])=>r[k]===v));calls.push(this.op);if(this.op==='upsert'){rows.set(this.value.owner_id+':'+this.value.record_key,this.value);return resolve({data:this.value,error:null})}if(this.op==='update'){for(const r of matches)Object.assign(r,this.value);return resolve({error:null})}return resolve({data:matches,error:null})}};return q}};
}
test('visibility persists across reloads, history is restored when status changes and cannot re-hide on reversal',async()=>{
 const db=mockDb(),a=helper.create(db,'owner'),b=helper.create(db,'owner'),other=helper.create(db,'other');
 await a.set(key,sig(pending),true);await b.load();await other.load();
 assert(b.hidden(key,sig(pending)));assert(!other.hidden(key,sig(pending)));
 await b.reconcile([[key,sig(signed)]],['businesses:']);
 assert(!b.hidden(key,sig(signed)));
 await a.load();assert(!a.hidden(key,sig(pending)));
 await a.set(key,sig(pending),true);await a.set(key,sig(pending),false);assert(!a.hidden(key,sig(pending)));
});
test('reconciliation is scoped; disappearance of a paid invoice is restored only in the invoice scope',async()=>{
 const db=mockDb(),a=helper.create(db,'owner'),id='invoices:one';await a.set(id,'old',true);await a.set(key,sig(pending),true);
 await a.reconcile([[key,sig(pending)]],['businesses:']);assert(a.hidden(id,'old'));
 await a.reconcile([],['invoices:']);assert(!a.hidden(id,'old'));assert(a.hidden(key,sig(pending)));
});
