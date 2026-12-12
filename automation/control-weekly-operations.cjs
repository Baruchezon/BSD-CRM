'use strict';
function planWeeklyOperations(input){
  const {business,policy,period,original,done={}}=input;
  const jobs=[];
  if(!business?.id||business.is_archived!==false||business.is_test!==false||!policy||policy.automation_enabled!==true)return jobs;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(period??'')||!Number.isFinite(Date.parse(period+'T00:00:00Z')))throw Error('Invalid reporting period');
  const add=(action,state,reason=null,fileId=null)=>{if(done[action]==='verified'||done[action]==='accepted'||done[action]==='running'||done[action]==='unknown')return;jobs.push({businessId:business.id,period,action,state,reason,fileId,key:[business.id,period,action].join(':')});};
  const portal=business.portal_active===true;
  if(policy.portal_update===true)add('portal_update',portal?'ready':'blocked',portal?null:'no_active_portal');
  const fileValid=original?.verified===true&&original.period===period&&/^[a-z\d_-]{10,128}$/i.test(original.id??'')&&original.folder==='דוחות פרסום';
  if(policy.report_generate===true&&!fileValid)add('report_generate',business.advertising_folder_verified===true?'ready':'blocked',business.advertising_folder_verified===true?null:'missing_or_ambiguous_folder');
  if(policy.report_publish===true)add('report_publish',!portal?'blocked':fileValid?'ready':'blocked',!portal?'no_active_portal':fileValid?null:'no_verified_original',fileValid?original.id:null);
  if(policy.report_email===true){
    const validRecipient=business.owner_email_active===true&&typeof business.owner_email==='string'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(business.owner_email.trim());
    add('report_email',!validRecipient?'blocked':fileValid?'ready':'blocked',!validRecipient?'no_verified_recipient':fileValid?null:'no_verified_original',fileValid?original.id:null);
  }
  return jobs;
}
async function runClaimedOperation(job,deps){
  if(!job||job.state!=='ready')return {status:'skipped'};
  const claim=await deps.claim(job.key,job);
  if(!claim)return {status:'skipped'};
  let started=false;
  try{
    const fresh=await deps.readCurrent(job.businessId,job.period);
    const eligible=planWeeklyOperations({...fresh,done:{...fresh.done,[job.action]:null}}).find(j=>j.key===job.key&&j.state==='ready');
    if(!eligible||eligible.fileId!==job.fileId){
      await deps.finish(claim,{status:'cancelled',reason:'policy_or_source_changed'});
      return {status:'cancelled'};
    }
    if(typeof deps.adapters?.[job.action]!=='function'){
      await deps.finish(claim,{status:'blocked',reason:'adapter_not_configured'});
      return {status:'blocked'};
    }
    // Persist boundary before external effect; never auto-retry an ambiguous effect.
    await deps.markStarted(claim);
    started=true;
    const result=await deps.adapters[job.action](eligible,{idempotencyKey:job.key,claim});
    if(!result?.receiptId||!['verified','accepted'].includes(result.status)){
      await deps.finish(claim,{status:'unknown',reason:'missing_provider_receipt'});
      return {status:'unknown'};
    }
    await deps.finish(claim,result);
    return {status:result.status};
  }catch(error){
    try{await deps.finish(claim,{status:started?'unknown':'blocked',reason:started?'effect_outcome_unverified':'preflight_failed'});}catch{}
    return {status:started?'unknown':'blocked'};
  }
}
module.exports={planWeeklyOperations,runClaimedOperation};
