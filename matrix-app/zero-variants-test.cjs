'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),A=require('./zero.cjs'),Z=require('./engines/zero.cjs'),V=require('./zero-variants.cjs');
const {model}=require('./zero-test.cjs');
const ID='11111111-1111-4111-8111-111111111111',R='22222222-2222-4222-8222-222222222222',USER='33333333-3333-4333-8333-333333333333',BROKER='44444444-4444-4444-8444-444444444444';
const PNG='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR2kAAAAASUVORK5CYII=';
function mock(){
 const state={saved:null,insert:0,contexts:0,brokerReads:0,a:{id:ID,kind:'asset',archived:false,rev:1,reference_code:'RE1234',title:'synthetic asset',payload:{market:'IL',currency:'ILS',type:'land',subtype:'plot',city:'synthetic city',street:'old street',house:'1',block:'1',parcel:'2',planRef:'PLAN-A',planStage:'effective',permitStage:'applied',buildStage:'vacant',deal:'full',origin:'agent',agentId:BROKER,ownerName:'PRIVATE OWNER <script>secret</script>',ownerPhone:'private-owner-phone',refPhone:'private-ref-phone'}},evidence:{kind:'evidence',asset_id:ID,title:'PRIVATE EVIDENCE <img src=x onerror=bad>',payload:{grade:'verified',value:'observed technical source',source:'PRIVATE SOURCE <script>bad</script>',asof:'2026-12-28'}},visuals:[{asset_id:ID,title:'Original stored plan',source:'synthetic source',category:'floor',status:'plan',image:PNG},{asset_id:ID,title:'invalid fake',source:'fake',category:'photo',image:'data:image/png;base64,AAAAAA=='},{asset_id:ID,title:'remote not stored',source:'remote',category:'photo',image:'https://private.invalid/file'}]};
 const db=async(q,args=[])=>{
  if(q.includes('from matrix_app.zero_reports where id=$1 and asset_id=$2')){
   if(!state.saved||state.saved.id!==args[0]||state.saved.asset_id!==args[1])return {rows:[]};
   const v=state.saved.result.reportVariants||{};
   if(q.includes('short_html'))return {rows:[{html:state.saved.html,mode:state.saved.result.mode,short_html:v.short,short_internal:args[2]?v.shortInternal:null,full_internal:args[2]?v.fullInternal:null}]};
   return {rows:[{model:state.saved.model,asset_rev:state.saved.asset_rev,mode:state.saved.result.mode}]};
  }
  if(q.includes('select asset_id,input_hash'))return {rows:state.saved&&state.saved.id===args[0]?[{asset_id:state.saved.asset_id,input_hash:state.saved.input_hash,mode:state.saved.result.mode,has_short:!!state.saved.result.reportVariants?.short}]:[]};
  if(q.includes('select count(*)'))return {rows:[{n:state.saved?1:0}]};
  if(q.startsWith('insert into matrix_app.zero_reports')){state.insert++;const [id,asset_id,asset_rev,model,result,html,input_hash]=args;state.saved={id,asset_id,asset_rev,model:JSON.parse(model),result:JSON.parse(result),html,input_hash};return {rows:[]}}
  if(q.includes('from matrix_app.estate_versions where table_name=$1 and row_id=$2')){
   const [t,id]=args;
   if(id!==ID)return {rows:[]};
   return {rows:t==='estate_records'?[{payload:structuredClone(state.a)}]:t==='estate_deal_files'?[{payload:{inventory:[{name:'PRIVATE PLAN FILE',modified:'2026-12-28'}]}}]:[]};
  }
  if(q.includes('union all select latest.payload')){state.contexts++;return {rows:(args[0]==='estate_records'?[state.a,state.evidence]:args[0]==='estate_visuals'?state.visuals:[]).map(payload=>({payload:structuredClone(payload)}))}};
  if(q.includes('from matrix_legacy.rows')||q.includes('from matrix_app.authority_checks')||q.includes('from matrix_app.register_checks'))return {rows:[]};
  if(q.includes('select first_name,last_name')){state.brokerReads++;assert.equal(args[0],BROKER);return {rows:[{first_name:'PRIVATE BROKER',last_name:'Synthetic'}]}}
  if(q.includes('insert into matrix_app.audit'))return {rows:[]};
  throw Error('Unexpected query '+q);
 };
 return {state,db};
}
test('one saved generation yields full and short exact financial numbers, immutable snapshots and no extra save',async()=>{
 const {state,db}=mock(),m=model();m.costs.legal={qty:1,rate:12345.67,source:'synthetic fee'};
 m.consideration={status:'additional',cash:123.45,extraCosts:2.34,source:'synthetic price',units:[]};
 m.reportVariants={short:'<script>malicious body</script>'};
 const r=Z.calculate(m),b={model:m,rev:1,request_id:R},out=await A.save(db,{role:'admin',id:USER},ID,b);
 assert.deepEqual(out,{id:R,duplicate:false,variants:['full','short']});assert.equal(state.insert,1);
 const full=await A.open(db,ID,R,true),short=await A.open(db,ID,R,true,'short');
 for(const doc of [full,short]){assert.ok(doc.includes(R));assert.ok(doc.includes(Z.ils(r.d.cost)));assert.ok(doc.includes(Z.ils(r.d.profit)));assert.ok(doc.includes(Z.ils(r.consideration.after.profit)));assert.ok(doc.includes(Z.ils(12345.67)));assert.ok(doc.includes('גרסה 1'));assert.ok(!doc.includes('<script>'));assert.ok(!doc.includes('malicious body'));assert.ok(doc.includes('href="/"'))}
 assert.ok(full.includes('תמונה כלכלית'));assert.ok(full.includes(PNG));assert.ok(full.includes('Original stored plan'));assert.ok(!full.includes('invalid fake'));assert.ok(!full.includes('https://private.invalid/file'));
 assert.ok(short.includes('PRIVATE OWNER &lt;script&gt;secret&lt;/script&gt;'));assert.ok(short.includes('PRIVATE BROKER Synthetic'));assert.ok(!short.includes('private-owner-phone'));assert.ok(!short.includes('private-ref-phone'));
 assert.ok(full.includes('PRIVATE EVIDENCE &lt;img src=x onerror=bad&gt;'));assert.ok(full.includes('PRIVATE PLAN FILE'));
 const contexts=state.contexts;state.a.rev=2;state.a.payload.street='NEW STREET';state.a.payload.ownerName='NEW OWNER';state.evidence.title='NEW EVIDENCE';state.visuals=[];
 assert.equal(await A.open(db,ID,R,true),full);assert.equal(await A.open(db,ID,R,true,'short'),short);
 const duplicate=await A.save(db,{role:'admin',id:USER},ID,b);assert.equal(duplicate.duplicate,true);assert.equal(state.insert,1);assert.equal(state.contexts,contexts);
 await assert.rejects(A.save(db,{role:'admin',id:USER},ID,{...b,model:{...m,exception:'changed'}}),e=>e.status===409);
});
test('external member cannot access admin-only source evidence, names, source media or internal variants',async()=>{
 const {state,db}=mock(),b={model:model(),rev:1,request_id:R};await A.save(db,{role:'admin',id:USER},ID,b);
 for(const doc of [await A.open(db,ID,R,false),await A.open(db,ID,R,false,'short'),state.saved.html]){
  for(const marker of ['PRIVATE OWNER','PRIVATE BROKER','PRIVATE EVIDENCE','PRIVATE SOURCE','PRIVATE PLAN FILE',PNG])assert.ok(!doc.includes(marker),marker);
  assert.ok(doc.includes(Z.ils(state.saved.result.d.profit)));
 }
 await assert.rejects(A.open(db,ID,R,false,'not-a-view'),e=>e.status===400);
 await assert.rejects(A.open(db,ID,'55555555-5555-4555-8555-555555555555',false,'short'),e=>e.status===404);
 state.saved.result.mode='strengthen';await assert.rejects(A.open(db,ID,R,false,'short'),e=>e.status===404);
});
test('member generation does not capture internal parties, old generations never synthesize short',async()=>{
 const {state,db}=mock(),b={model:model(),rev:1,request_id:R};await A.save(db,{role:'member',id:USER},ID,b);
 assert.equal(state.brokerReads,0);assert.equal(state.saved.result.reportVariants.shortInternal,undefined);assert.equal(state.saved.result.reportVariants.fullInternal,undefined);
 assert.ok(!state.saved.html.includes('PRIVATE EVIDENCE'));
 delete state.saved.result.reportVariants;await assert.rejects(A.open(db,ID,R,true,'short'),e=>e.status===404);
 assert.equal(await A.open(db,ID,R,true),state.saved.html);
 const duplicate=await A.save(db,{role:'member',id:USER},ID,b);assert.deepEqual(duplicate.variants,['full']);
});
test('missing image explicit; no invented image, source links, or arbitrary data URL; short shows every cost line and amount',()=>{
 const {state}=mock(),m=model(),r=Z.calculate(m),short=V.short(state.a,m,r,R,'fixture generation',true,'broker');
 for(const row of r.lines){assert.ok(short.includes(row.label),row.label);assert.ok(short.includes(Z.ils(row.amount)),row.key)}
 const full=V.dossier({asset:state.a,records:[],files:[],visuals:[{title:'not image',source:'source',category:'photo',image:'data:text/html;base64,PHNjcmlwdD4='}]},true);
 assert.match(full,/לא נמצא חומר תמונה/);assert.ok(!full.includes('<img '));assert.ok(!full.includes('data:text/html'));
});
test('yield and appraisal existing full-only saved formats require no additional source context',async()=>{
 const {state,db}=mock();state.a.payload.type='retail';
 const m={mode:'income',propertyKind:'commercial',data:{askingPrice:100000,purchaseTax:0,closingFees:0,initialCapex:0,otherAnnualIncome:0,annualOperating:0,annualReserve:0},rentRoll:[{label:'fixture',count:1,leased:1,area:10,monthlyRent:1000,source:'synth'}],sources:{purchase:'synth',leases:'synth',operating:'synth'},rightsStatus:'unknown'};
 const b={model:m,rev:1,request_id:R};
 const saved=await A.save(db,{role:'admin',id:USER},ID,b);assert.deepEqual(saved.variants,['full']);assert.equal(state.contexts,0);assert.equal(state.saved.result.reportVariants,undefined);await assert.rejects(A.open(db,ID,R,true,'short'),e=>e.status===404);assert.ok((await A.open(db,ID,R,true)).includes('דוח עסקת תשואה'));
});
test('served variant route requires existing zero_view and validates query; no network source image or public cache',()=>{
 const s=require('node:fs').readFileSync(require.resolve('./server.cjs'),'utf8');
 assert.ok(s.includes("await needFeature(id,'zero_view');const allViews=u.searchParams.getAll('view')"));assert.ok(s.includes("allViews.length>1||!['full','short'].includes(view)"));assert.ok(s.includes("Zero.open(db,id,sub,user.role==='admin',view)"));assert.ok(s.includes("img-src data:;"));assert.ok(s.includes("'Cache-Control':'no-store'"));
 const adapter=require('node:fs').readFileSync(require.resolve('./zero.cjs'),'utf8').split('async function syncDrive')[1];
 assert.ok(adapter.includes('r.html'));assert.ok(!adapter.includes('reportVariants'));
});
