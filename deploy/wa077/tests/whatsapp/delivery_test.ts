import assert from 'node:assert/strict';
import {ADMIN,BIZ,BARUCH,LEAD,VIEWER,FakeStore,cfg,record} from './fakes.ts';
import {createSendHandler} from '../../supabase/functions/whatsapp-send/handler.ts';

const sid='MM'+'c'.repeat(32),account='AC'+'a'.repeat(32);
function setup(over:any={}){
  const store=new FakeStore();store.addRecord(record());
  const row:any={id:BIZ,conversation_id:LEAD,provider_message_id:sid,phone_e164:BARUCH,status:'sent',direction:'outbound',...over.row};
  let gets=0;
  const db={from(table:string){
    assert.equal(table,'whatsapp_messages');
    let patch:any=null,match=true;
    return {
      select(){return this},update(p:any){patch=p;return this},
      eq(k:string,v:string){match=match&&row[k]===v;return this},
      maybeSingle(){return {data:match?{...row}:null}},
      then(done:any){if(match&&patch)Object.assign(row,patch);done({})}
    };
  },rpc:async()=>({data:[{kind:'businesses',id:BIZ}]})};
  const config=cfg({TWILIO_ACCOUNT_SID:account,TWILIO_API_KEY_SID:'SK'+'b'.repeat(32),TWILIO_API_KEY_SECRET:'test',TWILIO_WA_FROM:'+972774446707'});
  const h=createSendHandler({store,db,cfg:config,origins:[],access:{record:async()=>!over.deny,conversation:async(_,id)=>id===LEAD&&!over.deny,storagePath:async()=>false},
    fetch:async(url,opts)=>{
      assert.equal(opts?.method,'GET');assert.equal(opts?.redirect,'error');
      assert.equal(String(url),'https://api.twilio.com/2010-04-01/Accounts/'+account+'/Messages/'+sid+'.json');gets++;
      if(over.network)throw Error();
      if(over.race)row.status='read';
      return Response.json({sid,account_sid:account,from:'whatsapp:+972774446707',to:'whatsapp:+'+BARUCH,direction:'outbound-api',status:'delivered',...over.item});
    }});
  const call=async(body:any={},user=ADMIN)=>(await h(new Request('https://local.invalid',{method:'POST',headers:{Authorization:'Bearer jwt-'+user},body:JSON.stringify({action:'delivery_status',message_id:BIZ,verify:true,...body})}))).json();
  return {call,row,gets:()=>gets};
}
Deno.test('status only reads the authorized stored SID, excludes provider IDs, never invents times',async()=>{
  const s=setup();assert.equal((await s.call({verify:false})).check,'local');assert.equal(s.gets(),0);
  const r=await s.call({phone:'+12345678',provider_message_id:'bad'});
  assert.deepEqual([r.check,r.message.status,r.message.delivered_at,r.message.provider_message_id,s.gets()],['verified','delivered',undefined,undefined,1]);
});
Deno.test('no verification for denied, invalid, inbound, test or unknown messages',async()=>{
  for(const opts of [{deny:true},{row:{direction:'inbound'}},{row:{is_test:true}},{row:{provider_message_id:null}},{row:{provider_message_id:'bad'}}]){
    const s=setup(opts);assert.notEqual((await s.call()).check,'verified');assert.equal(s.gets(),0);
  }
  const s=setup();assert.equal((await s.call({},VIEWER)).ok,false);assert.equal((await s.call({message_id:'bad'})).ok,false);assert.equal(s.gets(),0);
});
Deno.test('a different destination, account, direction, sender or SID can never confirm receipt',async()=>{
  for(const field of ['to','from','account_sid','sid','direction','status']){
    const s=setup({item:{[field]:'different'}});assert.equal((await s.call()).check,'unavailable');assert.equal(s.row.status,'sent');
  }
  const s=setup({network:true});assert.equal((await s.call()).check,'unavailable');assert.equal(s.row.status,'sent');
});
Deno.test('a simultaneous read event cannot be downgraded, errors retain their codes',async()=>{
  const s=setup({race:true});assert.equal((await s.call()).check,'conflict');assert.equal(s.row.status,'read');
  const f=setup({item:{status:'undelivered',error_code:63016}});await f.call();assert.deepEqual([f.row.status,f.row.error_code],['failed','63016']);
  const p=setup({row:{status:'delivered'},item:{status:'read'}});assert.equal((await p.call()).message.status,'read');
});
Deno.test('find recipient checks phone, card and access before returning matches',async()=>{
  const body={action:'find_recipient',phone:'+'+BARUCH};
  const s=setup();assert.equal((await s.call(body)).records[0].id,BIZ);
  assert.deepEqual((await setup({deny:true}).call(body)).records,[]);
  assert.deepEqual((await s.call({...body,phone:'0540000000'})).records,[]);
  assert.equal((await s.call({...body,phone:'123'})).ok,false);assert.equal(s.gets(),0);
});
