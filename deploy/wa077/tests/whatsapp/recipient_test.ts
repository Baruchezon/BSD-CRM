import assert from 'node:assert/strict';
import {ADMIN,AGENT,BIZ,LEAD,FakeStore,cfg,record,BARUCH} from './fakes.ts';
import {createSendHandler} from '../../supabase/functions/whatsapp-send/handler.ts';
import {toE164} from '../../supabase/functions/_shared/whatsapp.ts';
const other='972500000021', phone='+'+other;
const card={table:'businesses',id:BIZ};
const signing_url='https://baruchezon.github.io/bsd-contracts/bsd-contract-signing-seller.html?d=demo';
const confirmed={phone,confirmed_phone:phone,confirmed_service:true,checked_card_phone:BARUCH};
const agreement={record:card,action:'send_agreement',signing_url,...confirmed};
function setup(){
 const store=new FakeStore(),source=store.addRecord(record()),requests:URLSearchParams[]=[];
 const flags={blocked:false,english:false,conflict:false,lookupError:false,access:true};
 const db={async rpc(name:string,args:any){
   if(name==='wa_match_phone')return {data:flags.conflict?[{kind:'leads',id:LEAD}]:[],error:flags.lookupError};
   if(name==='wa_phone_suppressed')return {data:flags.blocked||args.p_phones.some((n:string)=>store.suppressedPhones.has(n))};
   if(name==='bsd_english_contact')return {data:flags.english};
   throw Error(name);
 }};
 const config=cfg({WHATSAPP_PROVIDER:'twilio',TWILIO_ACCOUNT_SID:'AC'+'a'.repeat(32),TWILIO_API_KEY_SID:'SK'+'b'.repeat(32),TWILIO_API_KEY_SECRET:'test',TWILIO_WA_FROM:'0774446707'});
 for(const t of ['bsd_agreement_to_sign','bsd_signing_reminder','bsd_training_form'])config.twilio.contentSids[t]='HX'+'1'.repeat(32);
 const h=createSendHandler({db,cfg:config,store,origins:[],access:{record:async()=>flags.access,conversation:async()=>true,storagePath:async()=>true},
  fetch:async(url,init)=>{
    if(String(url).includes('ContentAndApprovals'))return Response.json({contents:[]});
    requests.push(init?.body as URLSearchParams);
    return Response.json({sid:'SM'+'1'.repeat(32)},{status:201});
  }});
 const call=async(body:any,user=ADMIN)=>await (await h(new Request('https://test.invalid',{method:'POST',headers:{authorization:'Bearer jwt-'+user},body:JSON.stringify({client_request_id:crypto.randomUUID(),...body})}))).json();
 return {call,store,source,requests,flags,config};
}
Deno.test('077 number formats preserve the destination and reject mixed or incomplete input',()=>{
 for(const input of ['050 000 0021','+972 (0)50 000 0021','00972-50-000-0021','972500000021','\u200f+972 50‑000‑0021\u200e'])assert.equal(toE164(input),other);
 for(const input of ['','05012','05abc00000021','+97250+0000021','500000021','0500000021 / 0500000022',null])assert.equal(toE164(input),null);
 assert.equal(toE164('+30 690 000 0021'),'306900000021');
});
Deno.test('077 preflight is read only. Agreement and retry use the corrected Twilio destination once',async()=>{
 const x=setup();
 const st=await x.call({action:'status',record:card,phone,check_phone:true});
 assert.equal(st.record.phone,other);assert.equal(st.record.corrected,true);
 assert.equal(x.store.convs.length+x.requests.length+x.store.messages.length,0);
 const req={...agreement,client_request_id:crypto.randomUUID()};
 const r=await x.call(req);assert.equal(r.ok,true,JSON.stringify(r));
 assert.equal((await x.call(req)).duplicate,true);
 assert.deepEqual(x.requests.map(f=>f.get('To')),['whatsapp:'+phone]);
 assert.equal(x.store.messages[0].phone_e164,other);assert.equal(x.store.messages[0].business_id,BIZ);
 assert.equal(x.store.logs[0].phone_snapshot,other);assert.deepEqual(x.source.phones,['054-2424999']);
 assert.equal((await x.call({action:'status',record:card})).record.phone,BARUCH);
 assert.equal((await x.call({...agreement,phone:'+'+BARUCH,confirmed_phone:undefined})).ok,true);
 assert.equal(x.requests[1].get('To'),'whatsapp:+'+BARUCH);
});
Deno.test('077 malformed, empty, unapproved, stale and unauthorized edits cannot fall back to the saved number',async()=>{
 const x=setup();
 for(const [patch,error] of [[{phone:''},'bad_phone'],[{phone:'052'},'bad_phone'],[{confirmed_phone:undefined},'confirm_phone'],[{confirmed_phone:'+972500000022'},'confirm_phone'],[{confirmed_service:false},'confirm_phone'],[{checked_card_phone:null},'phone_changed']] as const){
   assert.equal((await x.call({...agreement,...patch})).error,error);
 }
 assert.equal((await x.call({action:'send_text',record:card,...confirmed,text:'QA'},AGENT)).error,'phone_not_on_record');
 x.flags.access=false;assert.equal((await x.call(agreement)).error,'forbidden_record');
 assert.equal(x.requests.length+x.store.links.length+x.store.convs.length,0);
});
Deno.test('077 conflicting ownership, language rule, suppression, outages and test restrictions are enforced',async()=>{
 const x=setup();
 for(const [key,error] of [['conflict','phone_in_use'],['blocked','opted_out'],['lookupError','phone_check_failed'],['english','english_only']] as const){
   x.flags[key]=true;assert.equal((await x.call(agreement)).error,error);x.flags[key]=false;
 }
 x.store.suppressedPhones.add(BARUCH);assert.equal((await x.call(agreement)).error,'opted_out');x.store.suppressedPhones.clear();
 x.source.opt_out_at=new Date().toISOString();assert.equal((await x.call(agreement)).error,'opted_out');x.source.opt_out_at=null;
 x.config.mode='dry_run';assert.equal((await x.call(agreement)).error,'dry_run_number_not_allowed');x.config.mode='live';
 x.store.convs[0].record_id=LEAD;x.store.convs[0].record_table='leads';
 assert.equal((await x.call(agreement)).error,'phone_in_use');assert.equal(x.requests.length,0);
});
Deno.test('077 old conversation cannot supply the window, phone or document folder for a correction',async()=>{
 const x=setup();
 const old=await x.store.conversation(BARUCH,{table:'businesses',id:BIZ});old.last_inbound_at=new Date().toISOString();
 const body={action:'send_text',record:card,...confirmed,text:'QA'};
 assert.equal((await x.call({...body,conversation_id:old.id})).error,'phone_changed');
 assert.equal((await x.call(body)).error,'window_closed_use_template');
 assert.equal(x.requests.length,0);
 const dest=await x.store.conversation(other);dest.last_inbound_at=new Date().toISOString();
 assert.equal((await x.call(body)).ok,true);
 const upload=await x.call({...body,action:'upload_url',filename:'QA.pdf'});
 assert.equal(upload.conversation_id,dest.id);
 x.store.objects.set(upload.path,{size:21,mime:'application/pdf'});
 const doc={...body,action:'send_document',document:{storage_path:upload.path,filename:'QA.pdf'}};
 assert.equal((await x.call(doc)).ok,true);
 assert.deepEqual(x.requests.map(r=>r.get('To')),['whatsapp:'+phone,'whatsapp:'+phone]);
 assert.equal((await x.call({...doc,phone:'+'+BARUCH,confirmed_phone:undefined})).error,'forbidden_document');
 assert.equal(x.requests.length,2);
});
Deno.test('077 new phone on a card with no valid number and existing alternate numbers',async()=>{
 const x=setup();x.source.phones=['bad'];
 assert.equal((await x.call({...agreement,checked_card_phone:null})).ok,true);
 x.source.phones=['0542424999','0500000021'];
 assert.equal((await x.call({...agreement,confirmed_phone:undefined})).ok,true);
 assert.equal(x.requests.length,2);
});
Deno.test('077 marketing needs existing consent and confirmation for this number',async()=>{
 const x=setup();
 const msg={...agreement,action:'send_template',template:'bsd_training_form',url_target:'https://baruchezon.github.io/BSD-CRM/training-form.html?token=example'};
 assert.equal((await x.call({...msg,confirmed_marketing:true})).error,'no_marketing_consent');
 x.source.marketing_opt_in=true;
 assert.equal((await x.call(msg)).error,'no_marketing_consent');
 const res=await x.call({...msg,confirmed_marketing:true});assert.equal(res.ok,true,JSON.stringify(res));
 assert.equal(x.requests.length,1);
});
