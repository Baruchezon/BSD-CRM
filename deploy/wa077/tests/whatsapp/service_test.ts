import assert from 'node:assert/strict';
import { specialSend } from '../../supabase/functions/whatsapp-send/special.ts';
import { evaluateSaleFileAccess } from '../../supabase/functions/_shared/sale-file-send-rules.js';
import { refreshApproved } from '../../supabase/functions/whatsapp-send/approved.ts';
import { ADMIN,BARUCH,BIZ,FakeStore,cfg,record } from './fakes.ts';
import {digest} from '../../supabase/functions/_shared/portal-security.ts';
const signed='יש הסכם חתום';
async function setup({open=true,approval=false,status=signed,reject=false}={}){
 const store=new FakeStore(), r=record({agreement_status:status,channel:'personal',opt_in:false});
 const config=cfg({WHATSAPP_PROVIDER:'twilio',TWILIO_ACCOUNT_SID:'AC'+'a'.repeat(32),TWILIO_API_KEY_SID:'SK'+'b'.repeat(32),TWILIO_API_KEY_SECRET:'test',TWILIO_WA_FROM:'0774446707'});
 if(approval)config.twilio.contentSids.bsd_portal_requested_he='HX'+'1'.repeat(32);
 const conv=await store.conversation(BARUCH,{table:'businesses',id:BIZ});
 const now=new Date();if(open)conv.last_inbound_at=now.toISOString();
 const entry:any={},account:any={},calls:any[]=[];
 const db={from(table:string){
  const dest=table==='wa_delivery_links'?entry:account;
  const q:any={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:null}),insert:async(row:any)=>{Object.assign(dest,row);return {}},update:(row:any)=>{Object.assign(dest,row);return q}};
  return q;
 }};
 const f=async(_:string,init:any)=>{calls.push(init.body);return Response.json(reject?{code:63016}:{sid:'SM'+'1'.repeat(32)},{status:reject?400:201})};
 const body={purpose:'portal',confirmed_service:true,client_request_id:crypto.randomUUID()};
 const send=(extra={},role='admin')=>specialSend({db,cfg:config,store,fetch:f,access:{storagePath:()=>true}},{record:r,conv,to:BARUCH},{...body,...extra},{role},ADMIN,'test',now);
 return {send,store,account,entry,calls,conv,r,config};
}
Deno.test('open session: portal secret works and stays out of logs',async()=>{
 const x=await setup();assert.ok((await x.send()).ok);
 const body=x.calls[0].get('Body'),code=body.split('#activate=')[1];assert.equal(code.length,43);
 assert.equal(await digest(code),x.account.activation_token_hash);assert.ok(x.entry.message_id);
 assert.equal(JSON.stringify([x.store.messages,x.store.logs,x.store.convs,x.entry]).includes(code),false);
 assert.equal((await x.send()).error,'duplicate');assert.equal(x.calls.length,1);
});
Deno.test('no approved template and no inbound window: no change',async()=>{
 const x=await setup({open:false});assert.equal((await x.send()).error,'template_not_ready');assert.deepEqual(x.account,{});assert.equal(x.calls.length,0);
});
Deno.test('approved template, no session: code in correct variable',async()=>{
 const x=await setup({open:false,approval:true});assert.ok((await x.send()).ok);
 assert.equal(await digest(JSON.parse(x.calls[0].get('ContentVariables'))['2']),x.account.activation_token_hash);
});
Deno.test('provider rejection revokes link and leaves portal untouched',async()=>{
 const x=await setup({reject:true});assert.equal((await x.send()).ok,false);assert.ok(x.entry.revoked_at);assert.deepEqual(x.account,{});
});
Deno.test('unsigned or opted out or unauthorized or not confirmed',async()=>{
 const x=await setup({status:'אין הסכם'});assert.equal((await x.send()).error,'signed_agreement_required');
 assert.equal((await x.send({},'agent')).error,'forbidden_record');
 assert.equal((await x.send({confirmed_service:false})).error,'no_consent');
 x.r.opt_out_at=new Date().toISOString();assert.equal((await x.send()).error,'opted_out');assert.equal(x.calls.length,0);
});
Deno.test('document must belong to this conversation and be a PDF',async()=>{
 const x=await setup();const doc={storage_path:'whatsapp-outbound/other/test.pdf',filename:'QA.pdf'};
 const send=()=>x.send({purpose:'pdf',documents:[doc]});assert.equal((await send()).error,'forbidden_document');
 doc.storage_path='whatsapp-outbound/'+x.conv.id+'/test.pdf';x.store.objects.set(doc.storage_path,{size:123,mime:'text/plain'});
 assert.equal((await send()).error,'bad_document');x.store.objects.set(doc.storage_path,{size:123,mime:'application/pdf',version:'1'} as any);
 assert.ok((await send()).ok);assert.equal(x.entry.files[0].version,'1');assert.ok(x.calls[0].get('Body').includes('share077.html#'));
});
Deno.test('confidential sales files require a signed buyer and cannot go to broker',()=>{
 const check=(recipientType:string,agreementStatus:string)=>evaluateSaleFileAccess({recipientType,agreementStatus,file_ids:[BIZ],files:[{id:BIZ,confidentiality_level:2,document_type:'full'}]}).ok;
 assert.equal(check('buyer',signed),true);assert.equal(check('buyer','אין הסכם'),false);assert.equal(check('broker',signed),false);
});
Deno.test('an approved marketing template cannot replace a service template',async()=>{
 const x=await setup();await refreshApproved(x.config,async()=>Response.json({contents:[{friendly_name:'bsd_portal_requested_he',sid:'HXdcea8dafb1a5e68ea7f32e38cb747f47',approval_requests:{status:'approved',category:'MARKETING'}}]}));assert.equal(x.config.twilio.contentSids.bsd_portal_requested_he,undefined);
});
Deno.test('English card overrides a stale Hebrew 077 choice and never inserts a Hebrew name',async()=>{
 const x=await setup();x.r.language='en';x.r.name='שם פרטי Anna Example';
 assert.ok((await x.send({language:'he'})).ok);
 const body=x.calls[0].get('Body');assert.match(body,/Hello Anna,/);assert.match(body,/lang=en/);assert.doesNotMatch(body,/[א-ת]/);
});
Deno.test('Hebrew portal template alone is insufficient on an English card',async()=>{
 const x=await setup({open:false,approval:true});x.r.language='en';
 assert.equal((await x.send({language:'he'})).error,'template_not_ready');assert.equal(x.calls.length,0);
});
