import assert from 'node:assert/strict';
import {ADMIN,AGENT,BIZ,LEAD,FakeStore,cfg,record} from './fakes.ts';
import {createSendHandler} from '../../supabase/functions/whatsapp-send/handler.ts';
const phone='972520000022',local='0520000022';
const request={phone:local,confirmed_phone:'+'+phone,confirmed_service:true,
  template:'bsd_lead_followup',values:{first_name:'בדיקה',topic:'בדיקת מסירה'}};
function setup(){
  const store=new FakeStore(), posts:URLSearchParams[]=[];
  const subject=store.addRecord(record({table:'leads',id:LEAD,phones:[local],is_archived:true,
    opt_in:false,opt_in_at:null,channel:'personal'}));
  const config=cfg({TWILIO_ACCOUNT_SID:'AC'+'f'.repeat(32),TWILIO_API_KEY_SID:'SK'+'b'.repeat(32),
    TWILIO_API_KEY_SECRET:'mock',TWILIO_WA_FROM:'0774446707'});
  config.twilio.contentSids.bsd_lead_followup='HX'+'0'.repeat(32);
  const flags={allow:true,dbError:false};
  const handler=createSendHandler({cfg:config,store,origins:[],
    db:{rpc:async(n:string)=>n==='wa_match_phone'?{data:Array.from(store.records.values(),r=>({kind:r.table,id:r.id,is_archived:r.is_archived})),error:flags.dbError}:{data:false}},
    access:{record:async()=>flags.allow,conversation:async()=>true,storagePath:async()=>false},
    fetch:async(_url,options)=>{posts.push(options?.body as URLSearchParams);return Response.json({sid:'MM'+'1'.repeat(32)},{status:201})}});
  const call=async(action:string,body:any={},user=ADMIN)=>(await handler(new Request('https://test.invalid',{
    method:'POST',headers:{Authorization:'Bearer jwt-'+user},body:JSON.stringify({action,phone:local,...body})}))).json();
  const send=(extras:any={},user=ADMIN)=>call('send_direct',{client_request_id:crypto.randomUUID(),...request,...extras},user);
  return {call,send,store,flags,subject,posts};
}
Deno.test('077 search and direct send agree on archived-only local and international numbers',async()=>{
  const x=setup(),before=structuredClone(x.subject);
  for(const input of [local,'+'+phone,'052 000 0022']){
    const match=await x.call('find_recipient',{phone:input});
    assert.deepEqual(match.records,[]);
    assert.deepEqual(match.direct,{allowed:true,reason:null,archived_only:true});
    assert.equal(JSON.stringify(match).includes(LEAD),false);
    const preview=await x.call('direct_status',{phone:input});
    assert.equal(preview.archived_only,true);assert.equal(preview.phone,phone);
    assert.equal(preview.templates[0].name,'bsd_lead_followup');
  }
  assert.equal(x.posts.length+x.store.messages.length+x.store.convs.length,0);
  const id=crypto.randomUUID();
  assert.equal((await x.send({client_request_id:id})).ok,true);
  assert.equal((await x.send({client_request_id:id})).duplicate,true);
  assert.deepEqual(x.posts.map(p=>p.get('To')),['whatsapp:+'+phone]);
  assert.equal(x.store.messages[0].lead_id,null);assert.equal(x.store.convs[0].record_id,null);
  assert.deepEqual(x.subject,before);
});
Deno.test('077 active matches override archives, including changes after preview',async()=>{
  const x=setup();
  assert.equal((await x.call('direct_status')).ok,true);
  x.store.addRecord(record({id:BIZ,phones:[local]}));
  const result=await x.call('find_recipient');
  assert.equal(result.records.length,1);assert.equal(result.records[0].id,BIZ);assert.equal(result.direct,undefined);
  assert.equal((await x.send()).error,'phone_in_use');
  x.flags.allow=false;
  assert.equal((await x.call('find_recipient')).direct.allowed,false);
  assert.equal(x.posts.length,0);
});
Deno.test('077 direct checks fail closed on archived opt-out, suppression, restricted records and lookup failure',async()=>{
  for(const reason of ['opt-out','suppressed','denied','error','linked']){
    const x=setup();
    if(reason==='opt-out')x.subject.opt_out_at=new Date().toISOString();
    if(reason==='suppressed')x.store.suppressedPhones.add(phone);
    if(reason==='denied')x.flags.allow=false;
    if(reason==='error')x.flags.dbError=true;
    if(reason==='linked')await x.store.conversation(phone,{table:'leads',id:LEAD});
    const lookup=await x.call('find_recipient');
    assert.ok(!lookup.ok||!lookup.direct?.allowed);
    const preview=await x.call('direct_status');
    assert.equal(preview.ok,false);
    assert.equal((await x.send()).error,preview.error);
    assert.equal(x.posts.length,0);
  }
});
Deno.test('077 manual permission, explicit consent, exact destination and window still required',async()=>{
  const x=setup();
  assert.equal((await x.send({},AGENT)).error,'forbidden_role');
  assert.equal((await x.send({confirmed_service:false})).error,'no_consent');
  assert.equal((await x.send({confirmed_phone:'0500000001'})).error,'no_consent');
  assert.equal((await x.send({template:null,text:'שלום'})).error,'window_closed_use_template');
  assert.equal((await x.send({template:'bsd_agreement_to_sign'})).error,'template_not_ready');
  assert.equal(x.posts.length,0);
});
