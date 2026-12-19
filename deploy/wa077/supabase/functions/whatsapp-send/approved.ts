import {twilioAuth,type WaConfig} from '../_shared/whatsapp.ts';
const expected:Record<string,string>={"bsd_broker_deal_status_he":"HX031cb86205e0043d4bdce0dd7e62ca5c","bsd_portal_requested_he":"HXdcea8dafb1a5e68ea7f32e38cb747f47","bsd_portal_requested_en":"HX9e1fef70b4c0a29efda40c20a1fc6039","bsd_documents_he":"HX30592e1c07f37b1e1066dd2db1c2a258","bsd_documents_en":"HX1342b72688d06b8a20e354ca0d5f7f90"};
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
 Object.assign(cfg.twilio.contentSids,approved);
}
