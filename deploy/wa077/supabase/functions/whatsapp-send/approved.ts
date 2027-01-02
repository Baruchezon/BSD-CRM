import {twilioAuth,type WaConfig} from '../_shared/whatsapp.ts';
const expected:Record<string,string>={"bsd_payment_request_he":"HX77563af79217930a243f2bafe94968a7","bsd_broker_deal_status_he":"HX031cb86205e0043d4bdce0dd7e62ca5c","bsd_portal_requested_he":"HXdcea8dafb1a5e68ea7f32e38cb747f47","bsd_portal_requested_en":"HX9e1fef70b4c0a29efda40c20a1fc6039","bsd_documents_he":"HX30592e1c07f37b1e1066dd2db1c2a258","bsd_documents_en":"HX1342b72688d06b8a20e354ca0d5f7f90"};
let nextCheck=0, approved:Record<string,string>={};
export async function refreshApproved(cfg:WaConfig, f:typeof fetch){
 if(cfg.provider!=='twilio')return;
 if(Date.now()>nextCheck){
  nextCheck=Date.now()+180000;
  try{
   const r=await f('https://content.twilio.com/v1/ContentAndApprovals?PageSize=100',{headers:{Authorization:twilioAuth(cfg)},signal:AbortSignal.timeout(4000)});
   if(!r.ok)throw Error();
   const {contents}=await r.json();
   const safe:Record<string,string>={};
   for(const v of contents){
    const key=v.friendly_name;
    if(Object.hasOwn(expected,key)&&v.sid===expected[key]&&v.approval_requests?.status==='approved'&&v.approval_requests?.category==='UTILITY')safe[key]=v.sid;
   }
   approved=safe;
  }catch{approved={};}
 }
 delete cfg.twilio.contentSids.bsd_payment_request_he;
 Object.assign(cfg.twilio.contentSids,approved);
}

/** Payment approval is checked against its exact Content SID, independently of the paginated catalog.
 * Never enable the template from a cached, missing, or unverified provider response. */
export async function refreshPaymentApproval(cfg:WaConfig,f:typeof fetch):Promise<string>{
 const name='bsd_payment_request_he',sid=expected[name];
 delete cfg.twilio.contentSids[name];
 if(cfg.provider!=='twilio')return 'unavailable';
 try{
  const r=await f('https://content.twilio.com/v1/Content/'+sid+'/ApprovalRequests',{headers:{Authorization:twilioAuth(cfg)},signal:AbortSignal.timeout(5000)});
  if(!r.ok)return 'unavailable';
  const data=await r.json(),wa=data?.whatsapp;
  if(data?.sid!==sid||data?.account_sid!==cfg.twilio.accountSid||wa?.name!==name)return 'unavailable';
  const status=String(wa.status||'').toLowerCase();
  if(status==='approved'){
   if(wa.category!=='UTILITY')return 'wrong_category';
   cfg.twilio.contentSids[name]=sid;
   return 'approved';
  }
  return ['pending','received','rejected','paused','disabled','unsubmitted'].includes(status)?status:'unavailable';
 }catch{return 'unavailable';}
}
