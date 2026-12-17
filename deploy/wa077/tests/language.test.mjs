import test from 'node:test';
import assert from 'node:assert/strict';
import {englishText,englishName,signatureHtml,signature} from '../supabase/functions/whatsapp-send/language.ts';
import {englishPages,englishPdf} from '../supabase/functions/whatsapp-send/english-pdf.ts';
import {mapRecord} from '../supabase/functions/_shared/whatsapp-store.ts';
import {createSendHandler} from '../supabase/functions/whatsapp-send/handler.ts';
import {ADMIN,BIZ,FakeStore,cfg,record,graphOk} from './whatsapp/fakes.ts';
globalThis.Deno={env:{get:()=> 'synthetic'}};
const response=text=>Response.json({content:[{text}],stop_reason:'end_turn'});
const hebrew=/[א-ת]/;
test('all card types carry the preference independently of staff language',()=>{
 for(const t of ['leads','businesses','brokers'])for(const lang of ['he','en'])assert.equal(mapRecord(t,{owner_language:lang}).language,lang);
});
test('mixed and Hebrew only names do not appear in English salutations',()=>{
 assert.equal(englishName('שם פרטי (Anna Smith)'),'Anna');
 assert.equal(englishName('שם'),'there');
 assert.ok(!hebrew.test(signatureHtml+signature));
});
test('preserves a date, link and exact amount without disclosing them to translator',async()=>{
 const sample='שלום 22/12/2026 https://example.test/a?token=private 2,500';
 const t=await englishText(sample,async(u,i)=>{
  assert.doesNotMatch(i.body,/private|2,500|22\/12/);
  return response('Hello [[BSD0]] [[BSD1]] [[BSD2]]');
 });
 assert.equal(t,sample.replace('שלום','Hello'));
});
test('rejects Hebrew in translated text, changed amounts and missing placeholders',async()=>{
 for(const result of ['Hi ברוך','Hi 1200','Hello','Hello [[BSD0]] [[BSD0]]'])await assert.rejects(englishText('בוקר טוב 12',async()=>response(result)));
});
test('never retries a send when translation fails',async()=>{
 let calls=0;
 await assert.rejects(englishText('שלום',async()=>{calls++;return new Response('',{status:500})}));
 assert.equal(calls,2);
});
test('multi page mixed PDFs, empty pages and invalid files rejected',async()=>{
 assert.ok(englishPages(['Business report for the period','The company overview']));
 assert.ok(!englishPages(['Business report for the period','The company overview שלום']));
 assert.ok(!englishPages(['Business report for the period','']));
 assert.ok(!await englishPdf(new Uint8Array([0])));
});
test('an English record cannot send Hebrew agreement or reminder even via old clients',async()=>{
 const store=new FakeStore();store.addRecord(record({language:'en'}));
 const g=graphOk();
 const handler=createSendHandler({cfg:cfg(),store,access:{record:async()=>true,conversation:async()=>true,storagePath:async()=>true},fetch:g.f,origins:[]});
 const call=body=>handler(new Request('https://localhost/',{method:'POST',headers:{Authorization:'Bearer jwt-'+ADMIN},body:JSON.stringify({record:{table:'businesses',id:BIZ},...body})})).then(x=>x.json());
 for(const body of [{action:'send_agreement'},{action:'send_template',template:'bsd_signing_reminder'}])assert.equal((await call(body)).error,'english_only');
 assert.equal(store.messages.length,0);
});
