import test from 'node:test';
import assert from 'node:assert/strict';
import scheduler from '../automation/control-weekly-operations.cjs';
import buyerModule from '../js/control-buyer-summary.js';
const {planWeeklyOperations,runClaimedOperation}=scheduler;
const {summarizeBuyer}=buyerModule;
const base={business:{id:'biz-1',is_archived:false,is_test:false,portal_active:true,advertising_folder_verified:true,owner_email_active:true,owner_email:'owner@example.test'},policy:{automation_enabled:true,portal_update:true,report_generate:true,report_publish:true,report_email:true},period:'2026-12-11'};
const original={verified:true,period:base.period,id:'report_file_0001',folder:'דוחות פרסום'};
test('weekly planner reuses verified original, blocks missing sources and recipients, respects pause',()=>{
  const jobs=planWeeklyOperations({...base,original});
  assert.equal(jobs.length,3);assert.ok(jobs.every(j=>j.state==='ready'));
  assert.equal(planWeeklyOperations({...base,policy:{...base.policy,automation_enabled:false}}).length,0);
  assert.equal(planWeeklyOperations({...base,business:{...base.business,is_archived:true}}).length,0);
  assert.equal(planWeeklyOperations({...base,original:null}).find(j=>j.action==='report_email').state,'blocked');
  assert.equal(planWeeklyOperations({...base,original:{...original,period:'2026-12-04'}}).find(j=>j.action==='report_email').state,'blocked');
  assert.ok(planWeeklyOperations({...base,original,done:{report_email:'unknown'}}).every(j=>j.action!=='report_email'));
  assert.equal(planWeeklyOperations({...base,original,business:{...base.business,owner_email_active:false}}).find(j=>j.action==='report_email').state,'blocked');
  assert.equal(planWeeklyOperations({...base,original,business:{...base.business,portal_active:false}}).find(j=>j.action==='report_publish').state,'blocked');
});
test('executor requires exclusive claim, current permission, receipt, and does not retry ambiguous effects',async()=>{
  const job=planWeeklyOperations({...base,original}).find(j=>j.action==='report_email');
  let effects=0;
  const deps={claim:async()=>'claim-1',readCurrent:async()=>({...base,original}),markStarted:async()=>{},finish:async()=>{},adapters:{report_email:async()=>{effects++;return {status:'accepted',receiptId:'provider-id'}}}};
  assert.equal((await runClaimedOperation(job,deps)).status,'accepted');assert.equal(effects,1);
  assert.equal((await runClaimedOperation(job,{...deps,claim:async()=>null})).status,'skipped');assert.equal(effects,1);
  assert.equal((await runClaimedOperation(job,{...deps,readCurrent:async()=>({...base,original,policy:{...base.policy,report_email:false}})})).status,'cancelled');assert.equal(effects,1);
  assert.equal((await runClaimedOperation(job,{...deps,adapters:{report_email:async()=>{throw Error('timeout')}}})).status,'unknown');
  assert.equal((await runClaimedOperation(job,{...deps,adapters:{report_email:async()=>({status:'accepted'})}})).status,'unknown');
});
test('buyer history is scoped, date-validated and newest first',()=>{
  const b={id:'buyer-a',full_name:'A',agreement_signed:true};
  const m=[{buyer_id:'buyer-a',counterparty_type:'buyer',business_id:'biz-a',material_type:'תקציר אנונימי',material_sent_at:'2026-12-01T00:00:00Z'},{buyer_id:'buyer-a',counterparty_type:'buyer',business_id:'biz-b',vip_email_sent_at:'2026-12-04T00:00:00Z'},{buyer_id:'buyer-b',counterparty_type:'buyer',business_id:'biz-c',vip_email_sent_at:'2026-12-11T00:00:00Z'},{buyer_id:'buyer-a',counterparty_type:'broker',business_id:'biz-d',vip_email_sent_at:'2026-12-11T00:00:00Z'},{buyer_id:'buyer-a',counterparty_type:'buyer',material_sent_at:'invalid'}];
  const v=summarizeBuyer(b,m);
  assert.equal(v.history.length,2);assert.equal(v.vip,'2026-12-04T00:00:00Z');assert.equal(v.material,'2026-12-01T00:00:00Z');assert.equal(v.agreement,true);assert.equal(summarizeBuyer(b,[]).last,null);assert.equal(v.history[0].businessId,'biz-b');
});
