import {UUID_RE,twilioAuth,nextStatus,credentialsPresent,type WaConfig} from '../_shared/whatsapp.ts';
import type {SendDeps} from './handler.ts';

const fields='id,conversation_id,phone_e164,direction,status,is_test,provider_message_id,created_at,sent_at,delivered_at,read_at,failed_at,error_code';
const states=new Map(Object.entries({
  accepted:'accepted',queued:'accepted',sending:'accepted',sent:'sent',delivered:'delivered',read:'read',
  undelivered:'failed',failed:'failed',canceled:'failed'
}));
const fail=(error:string,status=409)=>({ok:false,status,error});
export async function verifyTwilio(cfg:WaConfig,row:any,fetcher:typeof fetch){
  const {accountSid,from}=cfg.twilio, sid=row.provider_message_id;
  if(cfg.provider!=='twilio'||!credentialsPresent(cfg)||from!=='972774446707'||!/^(MM|SM)[a-f0-9]{32}$/i.test(sid||''))return null;
  const response=await fetcher('https://api.twilio.com/2010-04-01/Accounts/'+accountSid+'/Messages/'+sid+'.json',{
    method:'GET',headers:{Authorization:twilioAuth(cfg)},redirect:'error',signal:AbortSignal.timeout(7000)
  });
  if(!response.ok)return null;
  const item=await response.json();
  if(item.sid!==sid||item.account_sid!==accountSid||item.from!=='whatsapp:+'+from||
     item.to!=='whatsapp:+'+row.phone_e164||item.direction!=='outbound-api')return null;
  const status=states.get(item.status);
  if(!status)return null;
  return {status,code:item.error_code==null?null:String(item.error_code).slice(0,12)};
}

// The client supplies only an internal message ID. Never take the provider ID or the destination from the client.
export async function deliveryStatus(deps:SendDeps,jwt:string,body:any,now:()=>Date){
  if(!deps.db||typeof body.message_id!=='string'||!UUID_RE.test(body.message_id))return fail('bad_message',400);
  const get=()=>deps.db.from('whatsapp_messages').select(fields).eq('id',body.message_id).eq('direction','outbound').maybeSingle();
  const first=await get();
  let row=first.data;
  if(first.error||!row?.conversation_id||!await deps.access.conversation(jwt,row.conversation_id))return fail('forbidden_conversation',403);
  const result=(check:string,providerStatus?:string)=>{
    const {provider_message_id,...message}=row;
    return {ok:true,status:200,message,check,checked_at:now().toISOString(),provider_status:providerStatus,
      can_verify:!!provider_message_id&&!row.is_test&&deps.cfg.provider==='twilio'};
  };
  if(body.verify!==true)return result('local');
  if(row.is_test||!row.provider_message_id)return result('unavailable');
  let verified;
  try{verified=await verifyTwilio(deps.cfg,row,deps.fetch)}catch{return result('unavailable')}
  if(!verified)return result('unavailable');
  const next=nextStatus(row.status,verified.status);
  if(next){
    // Do not invent a delivery/read timestamp from the verification time or overwrite a newer webhook.
    const patch:Record<string,unknown>={status:next};
    if(next==='failed'&&verified.code)patch.error_code=verified.code;
    const changed=await deps.db.from('whatsapp_messages').update(patch)
      .eq('id',row.id).eq('provider_message_id',row.provider_message_id).eq('status',row.status)
      .eq('phone_e164',row.phone_e164).eq('conversation_id',row.conversation_id);
    if(changed.error)return result('not_saved',verified.status);
    const current=await get();
    if(current.error||!current.data||current.data.provider_message_id!==row.provider_message_id||
       current.data.conversation_id!==row.conversation_id||current.data.phone_e164!==row.phone_e164)return fail('phone_changed');
    row=current.data;
  }
  return result(verified.status===row.status?'verified':'conflict',verified.status);
}
