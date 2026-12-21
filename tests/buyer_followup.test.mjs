import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const require=createRequire(import.meta.url);
const {transfers,description,message}=require('../js/buyer-followup.js');
const {describe}=require('../js/broker-followup.js');
const make=(business_id,row)=>({business_id,buyer_id:'buyer',...row});
test('match alone, pending and failed deliveries, other buyers and broker records are excluded',()=>{
  assert.deepEqual(transfers('buyer',[
    make('a',{status:'התאמה חדשה',created_at:'2026-10-01'}),
    make('b',{status:'הקונה מעוניין',last_action:'מתעניין בקבצים'}),
    make('c',{counterparty_type:'broker',status:'תקציר נשלח'}),
    make('d',{buyer_id:'other',material_sent_at:'2026-10-01'})
  ],[make('e',{delivery_status:'failed'}),make('f',{delivery_status:'pending'})]),[]);
});
test('combine file sends, VIP mail and summaries by business, newest first, no inferred timestamps',()=>{
  const rows=transfers('buyer',[
    make('a',{status:'תקציר נשלח',created_at:'2026-10-05'}),
    make('b',{material_sent_at:'2026-10-01',vip_email_sent_at:'2026-10-02'}),
    make('c',{last_action:'נשלחו לקונה שם קבצים: פרטי',last_action_at:'2026-10-03'}),
    make('d',{match_source:'אוטומטי - נשלחו קבצים במייל',status:'נקבעה פגישה'})
  ],[make('b',{delivery_status:'sent',sent_at:'2026-10-04'})]);
  assert.deepEqual(rows.map(r=>r.business_id),['b','c','a','d']);
  assert.equal(rows[0].time,Date.parse('2026-10-04'));
  assert.equal(rows[2].time,0);
});
test('draft uses anonymous labels only and never copies internal identifiers or owner details',()=>{
  const b={internal_name:'פנימי',business_number:'01234',owner_name:'בעלים',field:'מאפייה'};
  for(const value of ['פנימי','עסק 01234','בעלים','טלפון 050 123 4567','a@example.com']){
    assert.equal(description({...b,anon_display_name:value},describe),'המאפייה');
  }
  assert.equal(description({...b,anon_display_name:'חנות בצפון'},describe),'חנות בצפון');
  assert.equal(description({internal_name:'סודי'},describe),'');
});
test('greeting and prompts change with the selection',()=>{
  assert.equal(message('אורי',[]),'');
  assert.match(message('אורי',['המאפייה']),/^היי אורי, מה שלומך.*\n.*המאפייה/);
  const text=message('',['המאפייה','בית הקפה']);
  assert.match(text,/^היי, מה שלומך/);
  for(const part of ['המאפייה','בית הקפה','להתקדם','חסר לך מידע'])assert.ok(text.includes(part));
});
test('both editable cards use the same dialog, API and language helpers',()=>{
  for(const file of ['leads.html','leads-hub.html']){
    const src=readFileSync(new URL('../'+file,import.meta.url),'utf8');
    for(const script of ['whatsapp-api','customer-language','broker-followup','buyer-followup']){
      assert.ok(src.includes('src="js/'+script+'.js?'));
    }
    assert.ok(src.includes('BSDBuyerFollowup?.bind(modal,'));
  }
});
