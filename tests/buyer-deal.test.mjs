import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const pdf=process.env.BSD_TEST_ANON_PATH ? readFileSync(process.env.BSD_TEST_ANON_PATH) : Buffer.from('%PDF-1.6\n'+'a'.repeat(1150)+'\n%%EOF');
function setup(){
 const u={id:randomUUID(),role:'admin',status:'active'};
 const b={id:randomUUID(),type:'buyer',full_name:'דני בדיקה',phone:'0500000000',requested_categories:'מסעדה, בית קפה',requested_area:'המרכז',owner_language:'he',agreement_status:'יש הסכם חתום',notes:'לעולם לא יוצג'};
 const z={id:randomUUID(),internal_name:'שם החנות הסודי',business_number:'BSD-B-2601-1234',owner_name:'בעלים סודי',listing_status:'active'};
 const doc={docType:'anonymous',name:'תקציר אנונימי – BSD-B-2601-1234 גרסה 6.pdf',mimeType:'application/pdf',id:'test_doc_anon_12345',modifiedTime:'2026-12-01T11:00:00Z'};
 const actions=[],rows=[],els={},calls=[],drafts=[];
 let uploaded,shared,popup,dialog;
 const element=()=>({children:[],dataset:{},append(...children){this.children.push(...children)},setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]},remove(){},scrollIntoView(){},focus(){},replaceChildren(){this.children=[]},addEventListener(){},showModal(){this.open=true;dialog=this},close(){this.open=false},querySelector(s){return els[s.slice(6,-1)]??=element()}});
 const document={body:element(),createElement:element,addEventListener(){},querySelector(){return null},querySelectorAll(){return []}};
 const sandbox={window:null,document,crypto:globalThis.crypto,console,URL,AbortSignal,File,Blob,CustomEvent,dispatchEvent(){},confirm:()=>true,open:()=>popup={location:{},closed:false,close(){this.closed=true}},
  MutationObserver:class{observe(){}},navigator:{canShare:()=>true,share:async data=>{shared=data}},
  BSD_CONFIG:{CONNECTED_DOCUMENTS_API_URL:'https://test.invalid',SUPABASE_URL:'https://test.invalid',SUPABASE_PUBLISHABLE_KEY:'test',WHATSAPP_API_UI:true},
  fetch:async (url,opts)=>{
   assert.equal(url.origin,'https://test.invalid');calls.push(url.pathname);
   if(url.pathname==='/rest/v1/bsd_buyer_followups'){
    assert.equal(opts.keepalive,true);const p=JSON.parse(opts.body);actions.push(['bsd_buyer_followups',p]);drafts.push(p);
    return new Response(null,{status:sandbox.failDraft?403:201});
   }
   if(url.pathname.endsWith('/anonymous-offer-link'))return Response.json({link:'https://test.invalid/a/Abcdef1234567890',expiresInDays:7});
   if(url.pathname.endsWith('/documents'))return Response.json({status:'linked',documents:[{id:'not_allowed',docType:'full'},doc]});
   assert.equal(url.pathname,'/api/connect360/businesses/'+z.id+'/documents/'+doc.id);
   return new Response(pdf,{headers:{'Content-Type':'application/pdf'}});
  },
  supabaseClient:{auth:{getSession:async()=>({data:{session:{user:u,access_token:'mock'}}})},rpc:async()=>({data:false}),
   from(table){
    const data={profiles:u,leads:b,businesses:z,matches:{id:'match',status:'משא ומתן'}}[table];
    return {select(){return this},eq(){return this},order(){return this},is(){return this},or(){return this},range:async()=>({data:[z]}),
     maybeSingle:async()=>({data:structuredClone(table==='anon_distributions'?(rows[0]||null):data)}),limit:async()=>({data:rows}),update(p){actions.push([table,p]);return this},
     insert(p){actions.push([table,p]);if(table==='bsd_buyer_followups')drafts.push(p);if(table==='anon_distributions')rows.unshift({...p,id:randomUUID(),sent_at:new Date().toISOString()});return table==='bsd_buyer_followups'?{select:()=>({single:async()=>sandbox.failDraft?({error:{message:'denied'}}):({data:{id:p.id}})})}:{error:null}}};
   }}};
 sandbox.window=sandbox;
 vm.createContext(sandbox);
 for(const name of ['whatsapp-api','drive-docs','anonSummarySend','buyer-deal'])vm.runInContext(read('js/'+name+'.js'),sandbox);
 const W=sandbox.BSDWhatsApp;
 const status={phone:'972500000000',window_open:true,name:b.full_name};
 W.call=async(a,payload)=>{
   if(a==='status')return {ok:true,record:status,mode:'live',configured:true};
   if(a==='list_templates')return {ok:true,templates:[{name:'bsd_anon_offer',header:'DOCUMENT',body:'היי {{1}} {{2}}'}]};
   actions.push([a,payload]);
   const pending=drafts.find(f=>f.id===payload.client_request_id&&f.channel==='077');
   if(pending&&!sandbox.noAck&&a!==sandbox.failAt&&['send_document','send_template'].includes(a))rows.push({id:pending.id,buyer_id:pending.buyer_id,business_id:pending.business_ids[0]});
   return {ok:a!==sandbox.failAt,id:randomUUID()};
 };
 W.uploadForSend=async(target,file)=>{uploaded=file;return {storage_path:'test',filename:file.name}};
 const api=sandbox.BSDBuyerDeal;
 return {api,b,z,u,doc,actions,rows,els,status,calls,sandbox,uploaded:()=>uploaded,shared:()=>shared,popup:()=>popup,dialog:()=>dialog,
   open:async(pick=false,quick=false)=>{await api.open({dataset:{dealBuyer:b.id,dealBusiness:pick?'':z.id,dealQuick:quick?'1':''}});if(pick)await els.options.children[0].onclick()},
   send:async channel=>{els.ok.checked=true;els.ok.onchange();await els[channel].onclick()}};
}
test('both pages wire buyer and business IDs to shared modal',()=>{
 assert.match(read('smart-matches.html'),/BSDBuyerDeal.button\(dealProfile,s.buyer_id,s.business_id,true\)/);
 assert.match(read('leads.html'),/BSDBuyerDeal\?\.button\(CURRENT_PROFILE,lead.id\)/);
 const {api,u,b,z}=setup();assert.match(api.button(u,b.id,z.id),/שלח עסקה/);
 assert.equal(api.button({...u,role:'viewer'},b.id,z.id),'');
});
test('077 sends personal message then exactly the unchanged PDF and records once',async()=>{
 const s=setup();await s.open();assert.match(s.els.msg.value,/היי דני, מה שלומך/);assert.match(s.els.msg.value,/מסעדה או בית קפה באזור המרכז/);
 assert.doesNotMatch(s.els.msg.value,/לעולם|סודי|בדיקה/);assert.equal(s.actions.length,0);
 await s.send('api');assert.equal(s.rows.length,1,s.els.result.textContent);
 assert.deepEqual(s.actions.slice(0,2).map(a=>a[0]),['send_text','send_document']);
 assert.equal(s.actions[0][1].phone,'+972500000000');
 assert.deepEqual(Buffer.from(await s.uploaded().arrayBuffer()),pdf);
 assert.match(s.rows[0].message,/077/);assert.equal(s.rows[0].summary_snapshot,null);
 assert.equal(s.actions.find(x=>x[0]==='matches')[1].status,undefined);
 await s.send('api');assert.equal(s.rows.length,1);
});
test('buyer picker and personal share only record on explicit confirmation',async()=>{
 const s=setup();await s.open(true);await s.send('personal');await s.els.share.onclick();
 assert.equal(s.shared().files.length,1);assert.deepEqual(Buffer.from(await s.shared().files[0].arrayBuffer()),pdf);
 assert.equal(s.shared().text,s.els.msg.value);assert.equal(s.rows.length,0);
 assert.match(s.els.chat.href,/wa.me\/972500000000/);await s.els.confirm.onclick();assert.equal(s.rows.length,1);assert.match(s.rows[0].message,/054/);
});
for(const [k,v] of [['docType','full'],['name','תקציר אנונימי BSD-B-2601-9999.pdf'],['name','תקציר אנונימי וחקר שוק.pdf'],['mimeType','text/html']]){
 test('unsafe file rejected before download '+v,async()=>{
   const s=setup();s.doc[k]=v;await s.open();assert.equal(s.calls.length,1);assert.equal(s.els.ready.hidden,true);assert.equal(s.actions.length,0);
 });
}
test('changed version, buyer and opt out block handoff',async()=>{
 for(const mutate of [s=>s.doc.modifiedTime='2026-12-27',s=>s.b.phone='0520000000',s=>s.b.whatsapp_opt_out_at='2026-01-01']){
  const s=setup();await s.open();mutate(s);await s.send('api');assert.equal(s.actions.length,0);assert.ok(!s.uploaded());
 }
});
test('closed window cannot send arbitrary text, approved template requires marketing opt in',async()=>{
 const s=setup();s.status.window_open=false;await s.open();await s.send('api');assert.equal(s.actions.length,0);
 Object.assign(s.status,{channel:'api',marketing_opt_in:true});await s.send('api');
 assert.equal(s.actions[0][0],'send_template');assert.equal(s.actions[0][1].template,'bsd_anon_offer');assert.ok(s.actions[0][1].document);
});
test('partial failure does not write a distribution or auto resend',async()=>{
 const s=setup();s.sandbox.failAt='send_document';await s.open();await s.send('api');await s.send('api');assert.equal(s.rows.length,0);
 assert.equal(s.actions.length,2);assert.match(s.els.result.textContent,/הטקסט התקבל/);
});
test('no agreement, unsupported language and missing anonymous file stop the handoff',async()=>{
 for(const mutate of [s=>s.b.agreement_status='אין הסכם',s=>s.b.owner_language='en',s=>s.sandbox.BsdDriveDocs.list=async()=>({status:'unlinked'}),s=>s.sandbox.BsdDriveDocs.list=async()=>({status:'linked',documents:[]})]){
  const s=setup();mutate(s);await s.open();if(s.els.ready.hidden===false)await s.send('personal');
  assert.ok(s.els.ready.hidden!==false||s.els.personal.disabled);assert.equal(s.actions.length,0);
 }
});
test('edits identifying the seller or the business do not leave the CRM',async()=>{
 for(const text of ['טלפון 0501234567','בעלים סודי','שם החנות הסודי']){
  const s=setup();await s.open();s.els.msg.value=text;await s.send('api');assert.equal(s.actions.length,0);assert.ok(!s.uploaded());
 }
});
test('checks version again after approval and upload',async()=>{
 const s=setup();await s.open();s.sandbox.confirm=()=>{s.doc.modifiedTime='2026-12-24';return true};
 await s.send('api');assert.equal(s.actions.length,0);
});
test('provider failure is not recorded as success',async()=>{
 const s=setup();await s.open();
 const w=s.sandbox.BSDWhatsApp,call=w.call;w.call=async(a,p)=>({...await call(a,p),message_status:'failed'});
 await s.send('api');assert.equal(s.actions.length,1);assert.equal(s.rows.length,0);
});

test('AI quick mode has only the two send choices and 054 opens the exact chat with a short link',async()=>{
 const s=setup();await s.open(false,true);
 assert.match(s.dialog().innerHTML,/שלח 054/);assert.match(s.dialog().innerHTML,/שלח 077/);
 assert.doesNotMatch(s.dialog().innerHTML,/data-share|data-copy|data-preview|data-confirm|data-picker|data-change/);
 const href=new URL(s.els.personal.href);
 assert.equal(s.els.personal.target,'_blank');assert.equal(s.actions.length,0);
 let prevented=false;s.els.personal.onclick({preventDefault(){prevented=true}});
 assert.equal(prevented,false);assert.equal(s.popup(),undefined);assert.equal(s.dialog().open,true);
 assert.equal(href.origin,'https://wa.me');assert.equal(href.pathname,'/972500000000');
 assert.match(href.searchParams.get('text'),/היי דני/);assert.match(href.searchParams.get('text'),/https:\/\/test.invalid\/a\/Abcdef1234567890/);
 assert.equal(s.rows.length,0);assert.equal(s.actions[0][0],'bsd_buyer_followups');
});
test('AI quick mode 077 uses original verified file flow and records once',async()=>{
 const s=setup();await s.open(false,true);await s.els.api.onclick();assert.equal(s.rows.length,1,s.els.result.textContent);
 assert.deepEqual(s.actions.map(a=>a[0]),['send_text','bsd_buyer_followups','send_document']);
 assert.equal(s.actions[1][1].contact_kind,'anonymous');assert.equal(s.actions[1][1].id,s.actions[2][1].client_request_id);
});

test('AI quick mode permits anonymous offer without any agreement on both lines',async()=>{
 for(const status of [null,'אין הסכם','נשלח הסכם לחתימה']){
  const a=setup();a.b.agreement_status=status;await a.open(false,true);assert.equal(a.els.ready.hidden,false);a.els.personal.onclick({preventDefault(){throw Error('unexpected blocked navigation')}});assert.match(a.els.personal.href,/wa.me/);assert.equal(a.rows.length,0);
  const b=setup();b.b.agreement_status=status;await b.open(false,true);await b.els.api.onclick();assert.equal(b.rows.length,1,b.els.result.textContent);
 }
});
test('AI anonymous offer still rejects non-anonymous Drive files regardless of agreement',async()=>{
 const s=setup();s.b.agreement_status='אין הסכם';s.doc.docType='full';await s.open(false,true);assert.notEqual(s.els.ready?.hidden,false);assert.equal(s.actions.length,0);
});

test('054 opens directly on mobile without closing the dialog or awaiting failed tracking',async()=>{
 const s=setup();s.sandbox.navigator.userAgent='Mozilla/5.0 (Linux; Android 17)';s.sandbox.failDraft=true;await s.open(false,true);
 assert.equal(s.els.personal.target,'_self');assert.match(s.els.personal.href,/^https:\/\/wa.me\/972500000000\?text=/);
 let prevented=false;s.els.personal.onclick({preventDefault(){prevented=true}});assert.equal(prevented,false);assert.equal(s.popup(),undefined);assert.equal(s.dialog().open,true);
 await Promise.resolve();await Promise.resolve();await Promise.resolve();
 assert.equal(s.rows.length,0);assert.match(s.els.personal.href,/wa.me/);assert.equal(s.actions[0][0],'bsd_buyer_followups');
});
test('reopening WhatsApp twice keeps the same tracking draft and never sends automatically',async()=>{
 const s=setup();await s.open(false,true);s.els.personal.onclick({preventDefault(){throw Error('blocked')}});s.els.personal.onclick({preventDefault(){throw Error('blocked')}});
 assert.equal(s.actions.filter(a=>a[0]==='bsd_buyer_followups').length,1);assert.equal(s.rows.length,0);assert.equal(s.dialog().open,true);
});

test('077 tracks the document request before sending and waits for provider confirmation',async()=>{
 const s=setup();s.sandbox.noAck=true;await s.open(false,true);await s.els.api.onclick();
 assert.equal(s.rows.length,0);assert.equal(s.actions[1][1].id,s.actions[2][1].client_request_id);assert.match(s.els.result.textContent,/אישור הספק יעדכן/);
});
