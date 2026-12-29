'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),A=require('./zero.cjs'),Z=require('./engines/zero.cjs'),V=require('./zero-variants.cjs');
const {model:fixtureModel}=require('./zero-test.cjs'),Policy=require('./independent-input.cjs');
function model(){return fixtureModel()}
function attest(m){m.independence={policy:Policy.policy,fields:Object.fromEntries([...Policy.modelPaths(m)].map(([k,value])=>[k,{kind:'user',value,at:new Date().toISOString()}]))};return m;}
const ID='11111111-1111-4111-8111-111111111111',R='22222222-2222-4222-8222-222222222222',USER='33333333-3333-4333-8333-333333333333',BROKER='44444444-4444-4444-8444-444444444444';
const PNG='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR2kAAAAASUVORK5CYII=';
function mock(){
 const state={saved:null,set:null,artifacts:[],failArtifact:null,usedBytes:0,insert:0,contexts:0,brokerReads:0,a:{id:ID,kind:'asset',archived:false,rev:1,reference_code:'RE1234',title:'synthetic asset',payload:{market:'IL',currency:'ILS',type:'land',subtype:'plot',city:'synthetic city',street:'old street',house:'1',block:'1',parcel:'2',planRef:'PLAN-A',planStage:'effective',permitStage:'applied',buildStage:'vacant',deal:'full',origin:'agent',agentId:BROKER,ownerName:'PRIVATE OWNER <script>secret</script>',ownerPhone:'private-owner-phone',refPhone:'private-ref-phone'}},evidence:{kind:'evidence',asset_id:ID,title:'PRIVATE EVIDENCE <img src=x onerror=bad>',payload:{grade:'verified',value:'observed technical source',source:'PRIVATE SOURCE <script>bad</script>',asof:'2026-12-28'}},visuals:[{asset_id:ID,title:'Original stored plan',source:'synthetic source',category:'floor',status:'plan',image:PNG},{asset_id:ID,title:'invalid fake',source:'fake',category:'photo',image:'data:image/png;base64,AAAAAA=='},{asset_id:ID,title:'remote not stored',source:'remote',category:'photo',image:'https://private.invalid/file'}]};
 const db=async(q,args=[])=>{
  if(q.includes('from matrix_app.zero_reports where id=$1 and asset_id=$2')){
   if(!state.saved||state.saved.id!==args[0]||state.saved.asset_id!==args[1])return {rows:[]};
   const v=state.saved.result.reportVariants||{};
   if(q.includes('short_html'))return {rows:[{html:state.saved.html,mode:state.saved.result.mode,short_html:v.short,short_internal:args[2]?v.shortInternal:null,full_internal:args[2]?v.fullInternal:null,full_explanation:args[2]?v.fullExplanationInternal:null,short_explanation:args[2]?v.shortExplanationInternal:null,certificate:args[2]?v.documentSetCertificate:null}]};
   if(q.includes('select id,asset_id,asset_rev,model,result'))return {rows:[state.saved]};
 if(q.includes('select id,html,created_at'))return {rows:[{id:state.saved.id,html:state.saved.html,mode:state.saved.result.mode,has_set:!!v.documentSetCertificate}]};
 return {rows:[{model:state.saved.model,asset_rev:state.saved.asset_rev,mode:state.saved.result.mode}]};
  }
  if(q.includes('select asset_id,input_hash'))return {rows:state.saved&&state.saved.id===args[0]?[{asset_id:state.saved.asset_id,input_hash:state.saved.input_hash,mode:state.saved.result.mode,has_short:!!state.saved.result.reportVariants?.short,has_set:!!state.saved.result.reportVariants?.documentSetCertificate}]:[]};
  if(q.includes('select descriptor,set_hash from matrix_app.zero_document_sets'))return {rows:state.set&&state.set.report_id===args[1]&&state.set.asset_id===args[0]?[state.set]:[]};
 if(q.includes('select role,body,size_bytes,sha256 from matrix_app.zero_document_artifacts'))return {rows:state.artifacts.filter(x=>x.report_id===args[0])};
 if(q.includes('sum(size_bytes)'))return {rows:[{bytes:state.usedBytes+state.artifacts.reduce((n,x)=>n+x.size_bytes,0)}]};
 if(q.startsWith('select pg_advisory_xact_lock'))return {rows:[]};
 if(q.startsWith('insert into matrix_app.zero_document_sets')){const [report_id,asset_id,asset_rev,version_no,set_hash,descriptor]=args;state.set={report_id,asset_id,asset_rev,version_no,set_hash,descriptor:JSON.parse(descriptor)};return {rows:[]}}
 if(q.startsWith('insert into matrix_app.zero_document_artifacts')){const [report_id,role,body,size_bytes,sha256]=args;if(state.failArtifact===role)throw Error('DB failure');state.artifacts.push({report_id,role,body:Buffer.from(body),size_bytes,sha256});return {rows:[]}}
 if(q.includes('select count(*)'))return {rows:[{n:state.saved?1:0}]};
  if(q.startsWith('insert into matrix_app.zero_reports')){state.insert++;const [id,asset_id,asset_rev,model,result,html,input_hash]=args;state.saved={id,asset_id,asset_rev,model:JSON.parse(model),result:JSON.parse(result),html,input_hash};return {rows:[]}}
  if(q.includes('from matrix_app.estate_versions where table_name=$1 and row_id=$2')){
   const [t,id]=args;
   if(id!==ID)return {rows:[]};
   return {rows:t==='estate_records'?[{payload:structuredClone(state.a)}]:t==='estate_deal_files'?[{payload:{asset_id:ID,inventory:[{id:'synthetic_private_plan_id',name:'PRIVATE PLAN FILE',modified:'2026-12-28'}]}}]:[]};
  }
  if(q.includes('union all select latest.payload')){state.contexts++;return {rows:(args[0]==='estate_records'?[state.a,state.evidence]:args[0]==='estate_visuals'?state.visuals:[]).map(payload=>({payload:structuredClone(payload)}))}};
  if(q.includes('from matrix_legacy.rows')||q.includes('from matrix_app.authority_checks')||q.includes('from matrix_app.register_checks'))return {rows:[]};
  if(q.includes('select first_name,last_name')){state.brokerReads++;assert.equal(args[0],BROKER);return {rows:[{first_name:'PRIVATE BROKER',last_name:'Synthetic'}]}}
  if(q.includes('insert into matrix_app.audit'))return {rows:[]};
  throw Error('Unexpected query '+q);
 };
 const tx=async fn=>{const set=state.set,artifacts=state.artifacts.slice();try{return await fn(db)}catch(e){state.set=set;state.artifacts=artifacts;throw e}};return {state,db,tx};
}
test('one saved generation yields full and short exact financial numbers, immutable snapshots and no extra save',async()=>{
 const {state,db}=mock(),m=model();m.costs.legal={qty:1,rate:12345.67,source:'synthetic fee'};
 m.consideration={status:'additional',cash:123.45,extraCosts:2.34,source:'synthetic price',units:[]};
 m.reportVariants={short:'<script>malicious body</script>'};
 const r=Z.calculate(m),b={model:attest(m),rev:1,request_id:R},out=await A.save(db,{role:'admin',id:USER},ID,b);
 assert.deepEqual(out,{id:R,duplicate:false,variants:['full','short','full_explanation','short_explanation']});assert.equal(state.insert,1);
 const full=await A.open(db,ID,R,true),short=await A.open(db,ID,R,true,'short');
 for(const doc of [full,short]){assert.ok(doc.includes(R));assert.ok(doc.includes(Z.ils(r.d.cost)));assert.ok(doc.includes(Z.ils(r.d.profit)));assert.ok(doc.includes(Z.ils(r.consideration.after.profit)));assert.ok(doc.includes('גרסה 1'));assert.ok(!doc.includes('<script>'));assert.ok(!doc.includes('malicious body'));assert.ok(doc.includes('href="/"'))}
 assert.ok(full.includes(Z.ils(12345.67)));assert.ok(short.includes('עלויות לפי קבוצות'));assert.ok(full.includes(state.saved.result.reportVariants.calculationHash));assert.ok(short.includes(state.saved.result.reportVariants.calculationHash));
 assert.ok(full.includes('תמונה כלכלית'));assert.ok(full.includes(PNG));assert.ok(full.includes('Original stored plan'));assert.ok(!full.includes('invalid fake'));assert.ok(!full.includes('https://private.invalid/file'));
 assert.ok(short.includes('PRIVATE OWNER &lt;script&gt;secret&lt;/script&gt;'));assert.ok(short.includes('PRIVATE BROKER Synthetic'));assert.ok(!short.includes('private-owner-phone'));assert.ok(!short.includes('private-ref-phone'));
 assert.ok(!full.includes('PRIVATE EVIDENCE'));assert.ok(full.includes('PRIVATE PLAN FILE')); // untyped observations sealed/outside factual sections
 const contexts=state.contexts;state.a.rev=2;state.a.payload.street='NEW STREET';state.a.payload.ownerName='NEW OWNER';state.evidence.title='NEW EVIDENCE';state.visuals=[];
 assert.equal(await A.open(db,ID,R,true),full);assert.equal(await A.open(db,ID,R,true,'short'),short);
 const duplicate=await A.save(db,{role:'admin',id:USER},ID,b);assert.equal(duplicate.duplicate,true);assert.equal(state.insert,1);assert.equal(state.contexts,contexts);
 await assert.rejects(A.save(db,{role:'admin',id:USER},ID,{...b,model:{...m,exception:'changed'}}),e=>e.status===409);
});
test('external member cannot access admin-only source evidence, names, source media or internal variants',async()=>{
 const {state,db}=mock(),b={model:attest(model()),rev:1,request_id:R};await A.save(db,{role:'admin',id:USER},ID,b);
 for(const doc of [await A.open(db,ID,R,false),await A.open(db,ID,R,false,'short'),state.saved.html]){
  for(const marker of ['PRIVATE OWNER','PRIVATE BROKER','PRIVATE EVIDENCE','PRIVATE SOURCE','PRIVATE PLAN FILE',PNG])assert.ok(!doc.includes(marker),marker);
  assert.ok(doc.includes(Z.ils(state.saved.result.d.profit)));
 }
 await assert.rejects(A.open(db,ID,R,false,'not-a-view'),e=>e.status===400);
 await assert.rejects(A.open(db,ID,'55555555-5555-4555-8555-555555555555',false,'short'),e=>e.status===404);
 state.saved.result.mode='strengthen';await assert.rejects(A.open(db,ID,R,false,'short'),e=>e.status===404);
});
test('member generation does not capture internal parties, old generations never synthesize short',async()=>{
 const {state,db}=mock(),b={model:attest(model()),rev:1,request_id:R};await A.save(db,{role:'member',id:USER},ID,b);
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
 assert.ok(s.includes("await needFeature(id,'zero_view');const allViews=u.searchParams.getAll('view')"));assert.ok(s.includes("allViews.length>1||!['full','short','full_explanation','short_explanation'].includes(view)"));assert.ok(s.includes("view.endsWith('_explanation')&&user.role!=='admin'"));assert.ok(s.includes("Zero.open(db,id,sub,user.role==='admin',view)"));assert.ok(s.includes("img-src data:;"));assert.ok(s.includes("'Cache-Control':'no-store'"));
 const adapter=require('node:fs').readFileSync(require.resolve('./zero.cjs'),'utf8').split('async function syncDrive')[1];
 assert.ok(adapter.includes('r.html'));assert.ok(adapter.includes('if(r.has_set)throw fail(503'));
});

test('trusted save and atomic four-PDF storage, exact bytes, retry, member isolation and disabled Drive',async()=>{
 const {state,db,tx}=mock(),admin={role:'admin',id:USER},member={role:'member',id:USER},Native=require('./zero-pdf-native.cjs');
 const out=await A.save(db,admin,ID,{model:attest(model()),rev:1,request_id:R});assert.equal(out.variants.length,4);assert.equal((await A.documentStatus(db,admin,ID,R)).state,'pending');
 await assert.rejects(A.open(db,ID,R,false,'full_explanation'),e=>e.status===404);await assert.rejects(A.documentStatus(db,member,ID,R),e=>e.status===403);
 state.failArtifact='short_explanation';await assert.rejects(A.prepareDocuments(db,admin,ID,R,tx,Native.render));assert.equal(state.set,null);assert.equal(state.artifacts.length,0);
 state.failArtifact=null;const r=await A.prepareDocuments(db,admin,ID,R,tx,Native.render);assert.equal(r.verified,4);assert.equal(r.driveAvailable,false);
 for(const role of out.variants){const pdf=await A.openPDF(db,ID,R,true,role,admin);assert.equal(Buffer.compare(pdf,state.artifacts.find(x=>x.role===role).body),0)}
 assert.equal((await A.prepareDocuments(db,admin,ID,R,tx,()=>{throw Error('no rerender')})).setHash,r.setHash);
 await assert.rejects(A.syncDrive(db,admin,ID,R,tx),e=>e.status===503);state.a.rev=2;assert.equal((await A.documentStatus(db,admin,ID,R)).verified,4);
 state.artifacts[0].body[25]^=1;await assert.rejects(A.documentStatus(db,admin,ID,R));
});
test('quota and stale report fail closed, saved HTML retained',async()=>{const {state,db,tx}=mock(),admin={role:'admin',id:USER},Native=require('./zero-pdf-native.cjs'),Store=require('./report-set-store.cjs');await A.save(db,admin,ID,{model:attest(model()),rev:1,request_id:R});state.usedBytes=Store.MAX_LOCAL;await assert.rejects(A.prepareDocuments(db,admin,ID,R,tx,Native.render),e=>e.status===507);assert.equal(state.artifacts.length,0);assert.ok((await A.open(db,ID,R,true,'short')).length>100);state.usedBytes=0;state.a.rev=2;await assert.rejects(A.prepareDocuments(db,admin,ID,R,tx,Native.render),e=>e.status===409)});
test('professional conditional property end-to-end: one immutable four-file result, exact role bytes, private references redacted',async()=>{
 const {state,db,tx}=mock(),admin={role:'admin',id:USER},Native=require('./zero-pdf-native.cjs'),Store=require('./report-set-store.cjs'),{demo}=require('./professional-engine-test.cjs');
 const m=demo(),pre=m.professional.researchPreflight;pre.assetId=ID;pre.documents=[];for(const k of Object.keys(pre.coverage))pre.coverage[k]={status:'missing',documentIds:[],note:'synthetic registered evidence unavailable',impact:'conditional scenario only'};for(const v of Object.values(m.professional.review)){v.status='assumption';v.note='conditional synthetic scenario, not verified'}
 // No user property data; explicitly conditional preflight with no fake approval.
 const b={model:attest(m),rev:1,request_id:R},evaluated=await A.evaluate(db,ID,b,true,USER);
 assert.equal(evaluated.result.ready,true,JSON.stringify(evaluated.result.errors));assert.equal(evaluated.result.professional.serverResearch.automaticResearchAvailable,false);
 const saved=await A.save(db,admin,ID,b);assert.equal(saved.variants.length,4);
 const result=await A.prepareDocuments(db,admin,ID,R,tx,Native.render);assert.equal(result.verified,4);assert.ok(result.files.find(x=>x.role==='full_explanation').pages<=2);assert.ok(result.files.find(x=>x.role==='short_explanation').pages<=2);
 for(const role of saved.variants){const bytes=await A.openPDF(db,ID,R,true,role,admin);assert.ok(bytes.length>100);assert.equal(Buffer.compare(bytes,state.artifacts.find(x=>x.role===role).body),0)}
 const publicFull=await A.open(db,ID,R,false,'full');assert.ok(!publicFull.includes('fixture closed contract A'));assert.ok(!publicFull.includes('fixture loan offer'));assert.ok(publicFull.includes(Z.ils(state.saved.result.d.gross)));
 await assert.rejects(A.open(db,ID,R,false,'full_explanation'),e=>e.status===404);
 assert.ok((await A.open(db,ID,R,true,'full')).includes('תזרים מחושב מחדש'));
});
test('actual authenticated HTTP handler with synthetic sessions: admin save four role PDFs, member/anonymous denial and scope',async()=>{
 const {state,db}=mock(),Module=require('node:module'),{Readable}=require('node:stream'),S=require('./security.cjs'),{demo}=require('./professional-engine-test.cjs'),aToken='A'.repeat(43),mToken='B'.repeat(43),admin={id:USER,role:'admin',enabled:true,matrix_origin:'owner'},member={id:'55555555-5555-4555-8555-555555555555',role:'member',enabled:true,matrix_origin:'matrix',permissions_configured:true,features:['view','zero_view'],asset_ids:[ID],all_assets:false};
 const query=async(q,args=[])=>{if(q.includes('from matrix_app.sessions s join matrix_app.users'))return {rows:args[0]===S.hashToken(aToken)?[admin]:args[0]===S.hashToken(mToken)?[member]:[]};if(/insert into matrix_app.audit/i.test(q)||q.startsWith('update matrix_app.sessions set last_seen')||['BEGIN','COMMIT','ROLLBACK'].includes(q))return {rows:[]};return db(q,args)};
 class MockPool{query(q,a){return query(q,a)}async connect(){return {query,release(){}}}async end(){}}
 const oldLoad=Module._load,oldDb=process.env.DATABASE_URL,oldExternal=process.env.MATRIX_EXTERNAL_ENABLED;let handle;
 try{process.env.DATABASE_URL='postgresql://synthetic.invalid/none';process.env.MATRIX_EXTERNAL_ENABLED='true';Module._load=function(id,...rest){if(id==='pg')return {Pool:MockPool};return oldLoad.call(this,id,...rest)};delete require.cache[require.resolve('./server.cjs')];handle=require('./server.cjs').handle;}finally{Module._load=oldLoad}
 const call=async(method,path,token,payload)=>{const req=Readable.from(payload?[Buffer.from(JSON.stringify(payload))]:[]);Object.assign(req,{method,url:path,headers:{host:'matrix.test',origin:'https://matrix.test','content-type':'application/json',cookie:token?'__Host-matrix='+token:''},socket:{remoteAddress:'127.0.0.1'}});const headers={},res={setHeader(k,v){headers[k]=v},writeHead(code,h={}){this.status=code;Object.assign(headers,h)},end(body){this.body=body}};try{await handle(req,res)}catch(err){res.status=err.status||500;res.body=Buffer.from(JSON.stringify({error:err.message}))}return {status:res.status,body:res.body,headers}};
 const base='/api/estate/'+ID+'/zero';
 try{assert.equal((await call('GET',base+'/'+R,null)).status,401);
 if(process.env.MATRIX_DRIVE_PDF_STAGE_ENABLED!=='true')assert.equal((await call('POST',base+'/'+R+'/drive-set',aToken,{confirm:true})).status,503);
 const m=demo(),pre=m.professional.researchPreflight;pre.assetId=ID;pre.documents=[];for(const k of Object.keys(pre.coverage))pre.coverage[k]={status:'missing',documentIds:[],note:'conditional fixture',impact:'not approved'};for(const v of Object.values(m.professional.review)){v.status='assumption';v.note='synthetic preliminary scenario'}
 const saved=await call('POST',base+'/save',aToken,{model:attest(m),rev:1,request_id:R});assert.equal(saved.status,200,String(saved.body));const data=JSON.parse(saved.body);assert.equal(data.documentSet.verified,4,JSON.stringify(data.documentSet));assert.equal(data.variants.length,4);
 for(const role of data.variants){const out=await call('GET',base+'/'+R+'?view='+role+'&format=pdf',aToken);assert.equal(out.status,200,String(out.body));assert.equal(out.headers['Content-Type'],'application/pdf');assert.equal(Buffer.compare(out.body,state.artifacts.find(x=>x.role===role).body),0)}
 assert.equal((await call('GET',base+'/'+R+'?view=full_explanation',mToken)).status,404);assert.equal((await call('GET',base+'/'+R+'/documents',mToken)).status,403);
 assert.equal((await call('GET','/api/estate/99999999-9999-4999-8999-999999999999/zero/'+R,mToken)).status,403);
 const external=await call('GET',base+'/'+R,mToken);assert.equal(external.status,200);assert.ok(!String(external.body).includes('fixture closed contract A'));assert.equal((await call('GET',base+'/'+R+'?view=full&format=pdf&download=1',mToken)).status,403);
 }finally{delete require.cache[require.resolve('./server.cjs')];if(oldDb===undefined)delete process.env.DATABASE_URL;else process.env.DATABASE_URL=oldDb;if(oldExternal===undefined)delete process.env.MATRIX_EXTERNAL_ENABLED;else process.env.MATRIX_EXTERNAL_ENABLED=oldExternal}
});
