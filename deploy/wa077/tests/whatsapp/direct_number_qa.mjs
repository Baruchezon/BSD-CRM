import assert from 'node:assert/strict';
import { createSendHandler } from '../../supabase/functions/whatsapp-send/handler.ts';
import {readConfig} from '../../supabase/functions/_shared/whatsapp.ts';
const PHONE='972501234567',cid='11111111-1111-4111-8111-111111111111',user='22222222-2222-4222-8222-222222222222', now=new Date('2026-12-22T18:20:00Z');
const env={WHATSAPP_MODE:'live',WHATSAPP_PROVIDER:'twilio',TWILIO_ACCOUNT_SID:'AC'+'a'.repeat(32),TWILIO_API_KEY_SID:'SK'+'b'.repeat(32),TWILIO_API_KEY_SECRET:'mock-only',TWILIO_WA_FROM:'+972774446707',WHATSAPP_TWILIO_CONTENT_SIDS:JSON.stringify({bsd_lead_followup:'HX'+'c'.repeat(32),bsd_meeting_summary:'HX'+'d'.repeat(32)})};
const cfg=readConfig(k=>env[k]||'');
let role='admin',known=false,suppressed=false,hasConv=false,open=false,sendCount=0,rows=new Map(),requests=new Map();
const conv=()=>({id:cid,phone_e164:PHONE,record_table:null,record_id:null,last_inbound_at:open?now.toISOString():null});
const db={rpc:async(n)=>n==='wa_match_phone'?{data:known?[{kind:'leads',id:cid}]:[],error:null}:{data:false,error:null}};
const store={userFromJwt:async jwt=>jwt==='valid'?user:null,profile:async()=>({status:'active',role}),suppressed:async()=>suppressed,
conversationOrNull:async()=>hasConv?conv():null,conversation:async()=>{hasConv=true;return conv()},byRequestId:async id=>requests.get(id)||null,
insertMessage:async row=>{if(requests.has(row.client_request_id))return {conflict:true};const id=crypto.randomUUID();rows.set(id,row);requests.set(row.client_request_id,{id,status:row.status});return {id}},updateMessage:async(id,patch)=>{const row=rows.get(id);Object.assign(row,patch);requests.set(row.client_request_id,{id,status:row.status,provider_message_id:row.provider_message_id})},
countOutbound:async()=>0,touchConversation:async()=>{},sendLog:async()=>{}};
const fetcher=async(url,opt)=>{if(url.startsWith('https://content.twilio.com/'))return new Response(JSON.stringify({contents:[]}));sendCount++;assert.match(url,/api\.twilio\.com/);assert.equal(opt.body.get('From'),'whatsapp:+972774446707');assert.equal(opt.body.get('To'),'whatsapp:+'+PHONE);if(opt.body.has('ContentSid'))assert.equal(opt.body.get('ContentSid'),'HX'+'c'.repeat(32));return new Response(JSON.stringify({sid:'MM'+'e'.repeat(32)}),{status:201})};
const handler=createSendHandler({db,cfg,store,fetch:fetcher,access:{conversation:async()=>true,record:async()=>false,storagePath:async()=>false},origins:[],now:()=>now});
const run=async(action,extra={},jwt='valid')=>(await handler(new Request('https://test.invalid',{method:'POST',headers:{authorization:'Bearer '+jwt,'content-type':'application/json'},body:JSON.stringify({action,phone:'+'+PHONE,...extra})}))).json();
const send=(over={})=>run('send_direct',{phone:'+'+PHONE,confirmed_phone:'+'+PHONE,confirmed_service:true,client_request_id:crypto.randomUUID(),template:'bsd_lead_followup',values:{first_name:'בדיקה',topic:'בדיקת מסירה בלבד'},...over});
let r=await run('direct_status');assert.equal(r.ok,true);assert.equal(r.window_open,false);assert.equal(r.templates.length,2);
assert.equal((await run('direct_status',{},'invalid')).error,'unauthorized');
role='agent';assert.equal((await send()).error,'forbidden_role');role='admin';
known=true;assert.equal((await send()).error,'phone_in_use');known=false;
suppressed=true;assert.equal((await send()).error,'opted_out');suppressed=false;
assert.equal((await send({confirmed_service:false})).error,'no_consent');
assert.equal((await send({confirmed_phone:'+972509876543'})).error,'no_consent');
assert.equal((await send({template:'bsd_agreement_to_sign'})).error,'template_not_ready');
assert.equal((await send({template:'bsd_lead_followup',values:{first_name:'',topic:'test'}})).error,'bad_param');
assert.equal((await send({template:undefined,text:'בדיקה'})).error,'window_closed_use_template');
assert.equal(sendCount,0);assert.equal(hasConv,false);
const id=crypto.randomUUID();r=await send({client_request_id:id});assert.equal(r.ok,true);assert.equal(r.message_status,'accepted');assert.equal(sendCount,1);
assert.equal(rows.get(r.id).lead_id,null);assert.equal(rows.get(r.id).business_id,null);assert.equal(rows.get(r.id).purpose,'manual_number_077');assert.equal(rows.get(r.id).is_test,false);
r=await send({client_request_id:id});assert.equal(r.duplicate,true);assert.equal(sendCount,1);
open=true;r=await send({template:undefined,text:'שלום, בדיקה'});assert.equal(r.ok,true);assert.equal(sendCount,2);
console.log('PASS: direct status, admin auth, existing record protection, suppression, consent, destination check, approved template, closed-window text refusal, real transport mock, no lead, idempotence, open-window text');
