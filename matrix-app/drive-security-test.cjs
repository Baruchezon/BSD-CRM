'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const S=require('./security.cjs'),G=require('./drive-oauth.cjs'),D=require('./drive.cjs');
const names=['MATRIX_DRIVE_SEAL_KEY','MATRIX_DRIVE_CLIENT_ID','MATRIX_DRIVE_CLIENT_SECRET','MATRIX_DRIVE_OWNER_EMAIL','MATRIX_DRIVE_FORBIDDEN_PARENT_IDS','MATRIX_DRIVE_PROJECT_NUMBER','MATRIX_DRIVE_PICKER_API_KEY'];
const dedicated='matrix-fixture@example.invalid',owner='personal-fixture@example.invalid';
const folder='fixtureAssetFolderABC',receivedFolder='fixtureReceivedFolderABC',reportFolder='fixtureReportsFolderABC',pdf='fixturePDFDocumentABC',outside='fixtureOutsideFolderABC',newFile='fixtureNewReportFileABC';
const uid='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',admin={id:uid,role:'admin',email:owner};
const mime='application/vnd.google-apps.folder',body=Buffer.from('%PDF fixture'),html='<html>fixture</html>';
const hash=x=>crypto.createHash('md5').update(x).digest('hex');
const perm=[{type:'user',role:'owner',emailAddress:owner}];
const validRoot={id:G.ROOT,name:'עסקאות',mimeType:mime,ownedByMe:true,shared:false,trashed:false,owners:[{emailAddress:owner}],permissions:perm,capabilities:{canAddChildren:true}};
const json=(d,status=200)=>({ok:status>=200&&status<300,status,json:async()=>d});
async function withEnv(f){
 const old=names.map(k=>process.env[k]);
 Object.assign(process.env,{[names[0]]:S.token(),[names[1]]:'isolated-fixture-client',[names[2]]:'fixture-secret',[names[3]]:owner,[names[4]]:'fixtureRestrictedAncestorOne,fixtureRestrictedAncestorTwo',[names[5]]:'123456789012',[names[6]]:'fixture-picker-api-key-value'});
 try{await f()}finally{D.clearCache();D.configureStore(undefined);names.forEach((n,i)=>old[i]===undefined?delete process.env[n]:process.env[n]=old[i])}
}
function fixture(opt={}){
 const calls=[];let state,consumed=false,saved=null,uploads=0,afterUpload=false;
 const data=new Map([
 [folder,{id:folder,name:'נכס בדיקה',mimeType:mime,parents:[G.ROOT],capabilities:{canAddChildren:true}}],
 [reportFolder,{id:reportFolder,name:'קבצים שנוצרו',mimeType:mime,parents:[folder],ownedByMe:true,shared:false,owners:[{emailAddress:owner}],capabilities:{canAddChildren:true}}],
 [receivedFolder,{id:receivedFolder,name:'קבצים שהתקבלו',mimeType:mime,parents:[folder],ownedByMe:true,shared:false,owners:[{emailAddress:owner}],capabilities:{canAddChildren:true}}],
 [pdf,{id:pdf,name:'מקור.pdf',mimeType:'application/pdf',parents:[folder],size:body.length,md5Checksum:hash(body),capabilities:{canDownload:true}}],
 [outside,{id:outside,name:'קבצים שנוצרו',mimeType:mime,parents:[],capabilities:{canAddChildren:true}}]
 ]);
 const db=async(q,p=[])=>{
  if(q.startsWith('insert into matrix_app.drive_oauth_states')){state={hash:p[0],cookie:p[1],session:p[2],actor:p[3],sealed_verifier:p[4]};return {rowCount:1,rows:[]}}
  if(q.startsWith('update matrix_app.drive_oauth_states')){if(consumed||p[0]!==state?.hash||p[1]!==state?.cookie)return {rowCount:0,rows:[]};consumed=true;return {rowCount:1,rows:[state]}}
  if(q.startsWith('insert into matrix_app.drive_oauth_credentials')){saved={sealed_refresh:p[0],scope:p[1]};return {rowCount:1,rows:[]}}
  if(q.startsWith('select sealed_refresh'))return {rows:saved?[saved]:[]};
  if(q.includes('estate_versions')&&p[0]==='estate_records')return {rows:[{payload:{kind:'asset',id:uid,archived:false}}]};
  if(q.includes('estate_versions')&&p[0]==='estate_deal_files')return {rows:[{payload:{folder,sections:[null,null,null,null,null,reportFolder],origin_folders:{received:receivedFolder,generated:reportFolder},inventory:[{id:pdf},{id:outside}]}}]};
  return {rowCount:1,rows:[]};
 };
 const request=async(url,opts={})=>{
  const u=new URL(url),id=u.pathname.split('/').at(-1);calls.push({url:String(url),method:opts.method||'GET'});
  if(u.hostname==='oauth2.googleapis.com')return json({refresh_token:'fixture-refresh',access_token:'fixture-access',scope:opt.scope||G.SCOPES.join(' '),expires_in:3600});
  assert.equal(opts.headers.Authorization,'Bearer fixture-access');
  if(u.hostname==='openidconnect.googleapis.com')return json({email:opt.email||owner,email_verified:opt.verified!==false});
  if(u.hostname!=='www.googleapis.com')throw Error('unexpected destination');
  if(G.forbiddenParents().includes(id))return opt.parent===id?json({id}):opt.ambiguous?json({error:{errors:[{reason:'rateLimitExceeded'}]}},403):json({},404);
  if(u.pathname.startsWith('/upload/')){uploads++;assert.equal(opts.method,'POST');assert.match(opts.body.toString(),new RegExp(reportFolder));afterUpload=true;return json({id:newFile})}
  if(id===G.ROOT)return opt.notSelected?json({},404):json({...validRoot,...opt.root});
  if(id==='generateIds')return json({ids:[newFile]});
  if(id===newFile)return afterUpload?json({id:newFile,name:'דוח אפס fixture.html',mimeType:'text/html',parents:[reportFolder],md5Checksum:hash(Buffer.from(html)),modifiedTime:'2026-12-29T08:00:00Z',trashed:false,permissions:perm}):json({},404);
  if(id===pdf&&u.searchParams.get('alt')==='media')return {ok:true,status:200,body:(async function*(){yield body})()};
  if(data.has(id))return json({trashed:false,permissions:perm,...data.get(id)});
  return json({},404);
 };
 return {db,request,calls,data,setSaved:v=>{saved=v},saved:()=>saved,uploads:()=>uploads};
}
async function consent(f){
 const result=await G.begin(f.db,admin,S.token()),q=new URL(result.url).searchParams,nonce=result.cookie.match(/=([^;]+)/)[1];
 assert.equal(q.get('redirect_uri'),G.CALLBACK);assert.equal(q.get('login_hint'),owner);assert.equal(q.get('include_granted_scopes'),'false');assert.ok(!q.get('scope').includes('gmail'));assert.ok(q.get('scope').includes('drive.file'));assert.ok(!q.get('scope').split(' ').includes('https://www.googleapis.com/auth/drive'));q.set('code','fixture-code');
 return {q,nonce};
}
test('OAuth accepts existing verified owner only and requires Picker configuration',async()=>withEnv(async()=>{
 const f=fixture();const k=process.env.MATRIX_DRIVE_PICKER_API_KEY;delete process.env.MATRIX_DRIVE_PICKER_API_KEY;
 await assert.rejects(G.begin(f.db,admin,S.token()),e=>e.status===503);
 process.env.MATRIX_DRIVE_PICKER_API_KEY=k;assert.equal(G.ready(),true);
 await assert.rejects(G.begin(f.db,{...admin,email:dedicated},S.token()),e=>e.status===403);
 await assert.rejects(G.begin(f.db,{...admin,role:'member'},S.token()),e=>e.status===403);
 assert.equal(f.calls.length,0);
}));
test('OAuth binds exact owner, narrow scope, private root and inaccessible BSD parents before encrypted save',async()=>withEnv(async()=>{
 const f=fixture(),{q,nonce}=await consent(f);
 await assert.rejects(G.finish(f.db,q,S.token(),f.request),e=>e.status===403);
 assert.equal(await G.finish(f.db,q,nonce,f.request),true);
 assert.equal(await G.refreshToken(f.db),'fixture-refresh');
 assert.ok(!f.saved().sealed_refresh.includes('fixture-refresh'));
 assert.equal(JSON.parse(G.unseal(f.saved().sealed_refresh)).email,owner);
 assert.ok(f.calls.filter(c=>c.url.includes('/drive/v3/files/')).length===3);
 await assert.rejects(G.finish(f.db,q,nonce,f.request),e=>e.status===403);
}));
test('OAuth rejects wrong account, public ACL, wrong owner, accessible parent, quota error and broad scopes',async()=>withEnv(async()=>{
 for(const opt of [
 {email:dedicated},{verified:false},{root:{ownedByMe:false}},{root:{owners:[{emailAddress:dedicated}]}},
 {root:{shared:true}},{root:{permissions:[...perm,{type:'anyone',role:'reader'}]}},
 {root:{permissions:[...perm,{type:'user',role:'writer',emailAddress:dedicated}]}},
 {parent:G.forbiddenParents()[0]},{parent:G.forbiddenParents()[1]},{ambiguous:true},
 {scope:G.SCOPES.join(' ')+' https://www.googleapis.com/auth/gmail.send'},
 {scope:'https://www.googleapis.com/auth/drive.readonly'},
 {scope:G.SCOPES.join(' ')+' https://www.googleapis.com/auth/drive'}
 ]){const f=fixture(opt),{q,nonce}=await consent(f);await assert.rejects(G.finish(f.db,q,nonce,f.request),e=>e.status===403);assert.equal(f.saved(),null)}
}));
test('Legacy full-Drive credentials, mismatched scope and other identities fail closed',async()=>withEnv(async()=>{
 const f=fixture();
 f.setSaved({sealed_refresh:G.seal('legacy-token'),scope:G.SCOPES.join(' ')});assert.equal(await G.refreshToken(f.db),null);
 f.setSaved({sealed_refresh:G.seal(JSON.stringify({version:3,email:owner,refresh:'old'})),scope:G.SCOPES.join(' ')});assert.equal(await G.refreshToken(f.db),null);
 f.setSaved({sealed_refresh:G.seal(JSON.stringify({version:4,email:dedicated,refresh:'old'})),scope:G.SCOPES.join(' ')});assert.equal(await G.refreshToken(f.db),null);
 f.setSaved({sealed_refresh:G.seal(JSON.stringify({version:4,email:owner,refresh:'old'})),scope:'https://www.googleapis.com/auth/drive'});assert.equal(await G.refreshToken(f.db),null);
}));
test('Consent without selected root stores narrow token but blocks file access until explicit selection',async()=>withEnv(async()=>{
 const f=fixture({notSelected:true}),{q,nonce}=await consent(f);await G.finish(f.db,q,nonce,f.request);D.configureStore(f.db);
 assert.equal((await D.rootStatus(f.request)).status,'DRIVE_SELECTION_REQUIRED');
 const picker=await D.pickerToken(f.request);assert.equal(picker.rootSelected,false);
 await assert.rejects(D.media(f.db,uid,pdf,f.request),e=>e.status===409);
 await assert.rejects(D.validateSelection([folder],f.request),e=>e.status===409);
 const selected=fixture();
 assert.equal((await D.validateSelection([G.ROOT,folder,pdf],selected.request)).count,3);
 await assert.rejects(D.validateSelection([outside],selected.request),e=>e.status===403);
 assert.equal((await D.rootStatus(selected.request)).status,'DRIVE_CONNECTED');
}));
test('Drive reads only manifest files below the property, validates checksum, rejects shortcuts and public ACLs',async()=>withEnv(async()=>{
 const f=fixture(),{q,nonce}=await consent(f);await G.finish(f.db,q,nonce,f.request);D.configureStore(f.db);
 assert.equal((await D.rootStatus(f.request)).status,'DRIVE_CONNECTED');
 const r=await D.media(f.db,uid,pdf,f.request);assert.equal(r.type,'application/pdf');assert.deepEqual(r.data,body);
 await assert.rejects(D.media(f.db,uid,outside,f.request),e=>e.status===403);
 f.data.get(pdf).shortcutDetails={targetId:outside};await assert.rejects(D.media(f.db,uid,pdf,f.request),e=>e.status===403);delete f.data.get(pdf).shortcutDetails;
 f.data.get(pdf).permissions=[{type:'anyone',role:'reader'}];await assert.rejects(D.media(f.db,uid,pdf,f.request),e=>e.status===403);delete f.data.get(pdf).permissions;
 f.data.get(pdf).md5Checksum='bad';await assert.rejects(D.media(f.db,uid,pdf,f.request),e=>e.status===503);
 assert.equal(f.uploads(),0);
}));
test('Drive writes only within approved report folder, checks hash, and retries without duplicates',async()=>withEnv(async()=>{
 const f=fixture(),{q,nonce}=await consent(f);await G.finish(f.db,q,nonce,f.request);D.configureStore(f.db);
 assert.equal(await D.zeroFolder(f.db,uid,f.request),reportFolder);assert.equal(await D.generateId(f.request),newFile);
 await assert.rejects(D.uploadZero(newFile,outside,'דוח אפס fixture.html',html,f.request),e=>e.status===403);
 await assert.rejects(D.uploadZero(newFile,G.ROOT,'דוח אפס fixture.html',html,f.request),e=>e.status===403);
 assert.equal(f.uploads(),0);
 await D.uploadZero(newFile,reportFolder,'דוח אפס fixture.html',html,f.request);
 await D.uploadZero(newFile,reportFolder,'דוח אפס fixture.html',html,f.request);
 assert.equal(f.uploads(),1);
 assert.ok(f.calls.every(c=>c.method!=='DELETE'&&c.method!=='PATCH'));
}));
test('Refresh verifies isolation again and fails closed when Google parent access changes',async()=>withEnv(async()=>{
 const f=fixture(),{q,nonce}=await consent(f);await G.finish(f.db,q,nonce,f.request);D.configureStore(f.db);
 const unsafe=fixture({parent:G.forbiddenParents()[1]});
 assert.equal((await D.rootStatus(unsafe.request)).status,'DRIVE_UNAVAILABLE');
 await assert.rejects(D.media(f.db,uid,pdf,unsafe.request),e=>e.status===403);
 assert.equal(unsafe.uploads(),0);
}));
test('Manifest verification is metadata-only, requires owner root, rejects outside scope, and never writes Drive',async()=>withEnv(async()=>{
 const f=fixture();D.configureStore(f.db);
 const before=await D.verifyManifest(f.db,uid,{request:f.request});
 assert.equal(before.status,'DRIVE_AUTH_REQUIRED');assert.equal(f.calls.length,0);
 const {q,nonce}=await consent(f);await G.finish(f.db,q,nonce,f.request);f.calls.length=0;
 const checked=await D.verifyManifest(f.db,uid,{request:f.request});
 assert.equal(checked.status,'MANIFEST_ISSUES');assert.equal(checked.folder_status,'verified');assert.equal(checked.total,2);
 assert.deepEqual(checked.items,[{id:pdf,status:'verified',downloadable:true},{id:outside,status:'not_accessible'}]);
 assert.match(checked.manifest_version,/^[a-f0-9]{64}$/);assert.equal(checked.next_offset,null);
 assert.ok(!f.calls.some(x=>new URL(x.url).searchParams.has('alt')||new URL(x.url).pathname==='/drive/v3/files'||(x.method!=='GET'&&new URL(x.url).hostname!=='oauth2.googleapis.com')));
 await assert.rejects(D.verifyManifest(f.db,uid,{offset:'-1',request:f.request}),e=>e.status===400);
 assert.equal(f.uploads(),0);
}));
test('Manifest verification paginates registered IDs only and does not assert all files are verified on a partial page',async()=>withEnv(async()=>{
 const f=fixture(),{q,nonce}=await consent(f);await G.finish(f.db,q,nonce,f.request);D.configureStore(f.db);
 const ids=Array.from({length:12},(_,i)=>'fixtureManifestFile'+String(i).padStart(4,'0'));
 for(const id of ids)f.data.set(id,{id,name:'fixture',mimeType:'application/pdf',parents:[folder],capabilities:{canDownload:true}});
 const db=async(q,p)=>{const r=await f.db(q,p);if(q.includes('estate_versions')&&p?.[0]==='estate_deal_files')r.rows[0].payload.inventory=[...ids.map(id=>({id})),{id:'invalid'}];return r};
 const first=await D.verifyManifest(db,uid,{request:f.request});assert.equal(first.status,'MANIFEST_PARTIAL');assert.equal(first.next_offset,10);assert.equal(first.invalid_count,1);assert.equal(first.items.length,10);
 const second=await D.verifyManifest(db,uid,{offset:10,request:f.request});assert.equal(second.status,'MANIFEST_PARTIAL');assert.equal(second.next_offset,null);assert.equal(second.items.length,2);assert.equal(second.manifest_version,first.manifest_version);
 f.data.get(ids[11]).permissions=[{type:'anyone',role:'reader'}];const later=await D.verifyManifest(db,uid,{offset:10,request:f.request});assert.equal(later.items[1].status,'not_accessible');assert.equal(f.uploads(),0);
}));
function provisioningFixture(options={}){
 const f=fixture(options.rootLabel?{root:{name:options.rootLabel}}:options.notSelected?{notSelected:true}:{}),actor={...admin,matrix_origin:'owner'},ids=Array.from({length:3},(_,i)=>'fixtureReservedFolder'+i),created=new Map();
 let manifest={asset_id:uid,folder:null,sections:{},inventory:[],last_scan:null,issue:'check_connection',archive_status:null,...options.manifest},rev=1,commits=0,generated=0,posts=0,failCommit=false,failFinalize=!!options.failFinalize,interrupted=false;
 const calls=[];
 const qFor=(state)=>async(q,p=[])=>{
  if(q.startsWith('select 1 from matrix_legacy.rows'))return {rows:options.legacy?[{one:1}]:[]};
  if(q.includes('estate_versions')&&q.startsWith('select payload')&&p[0]==='estate_records')return {rows:[{payload:{kind:'asset',id:uid,archived:!!options.archived,reference_code:'RE1009'}}]};
  if(q.includes('estate_versions')&&q.startsWith('select payload')&&p[0]==='estate_deal_files')return {rows:[{payload:structuredClone(state.manifest)}]};
  if(q.startsWith('select coalesce(max(rev)'))return {rows:[{rev:state.rev+1}]};
  if(q.startsWith('insert into matrix_app.estate_versions')){state.manifest=JSON.parse(p[3]);state.rev=p[2];return {rowCount:1,rows:[]}};
  if(q.startsWith('select pg_advisory_xact_lock'))return {rows:[]};
  return f.db(q,p);
 };
 const db=(q,p)=>qFor({manifest,rev})(q,p);
 let chain=Promise.resolve();
 const runTx=async cb=>{
  const state={manifest:structuredClone(manifest),rev};const result=await cb(qFor(state));
  if(failCommit){failCommit=false;throw Error('fixture rollback');}
  if(failFinalize&&state.manifest.drive_provision?.state==='complete'){failFinalize=false;throw Error('fixture finalization rollback');}
  manifest=state.manifest;rev=state.rev;commits++;return result;
 };
 const tx=cb=>{const next=chain.then(()=>runTx(cb));chain=next.catch(()=>{});return next;};
 const request=async(url,opts={})=>{
  const u=new URL(url),id=u.pathname.split('/').at(-1);calls.push([opts.method||'GET',u.pathname]);
  if(u.hostname==='www.googleapis.com'&&id==='generateIds'){
   generated++;assert.equal(u.searchParams.get('count'),'3');assert.equal(posts,0);return json({ids:options.badIds?[...ids.slice(0,2),ids[0]]:ids});
  }
  if(u.hostname==='www.googleapis.com'&&u.pathname==='/drive/v3/files'&&opts.method==='POST'){
   const d=JSON.parse(opts.body);posts++;assert.equal(opts.headers.Authorization,'Bearer fixture-access');assert.deepEqual(manifest.drive_provision.ids,ids);assert.equal(manifest.drive_provision.state,'reserved');assert.ok(commits>=1);assert.ok(ids.includes(d.id));
   if(created.has(d.id))return json({},409);
   const data={...d,trashed:false,ownedByMe:true,shared:false,owners:[{emailAddress:owner}],permissions:perm,capabilities:{canAddChildren:true}};created.set(d.id,data);
   if(options.interrupt&&!interrupted){interrupted=true;throw Error('fixture connection lost after successful create');}
   return json({id:d.id},options.conflict?409:200);
  }
  if(ids.includes(id))return created.has(id)?json(structuredClone(created.get(id))):json({},404);
  return f.request(url,opts);
 };
 return {f,actor,ids,created,db,tx,request,calls,manifest:()=>manifest,counts:()=>({commits,generated,posts}),failCommit:()=>{failCommit=true}};
}
async function provisionConsent(x){const {q,nonce}=await consent(x.f);await G.finish(x.f.db,q,nonce,x.f.request);D.configureStore(x.db);}
test('Provisioning reserves three IDs durably, creates exact private folders, and repeated completed request never writes again',async()=>withEnv(async()=>{
 const x=provisioningFixture();await provisionConsent(x);
 const result=await D.provisionFolders(x.db,x.tx,x.actor,uid,{request:x.request});
 assert.equal(result.folder,x.ids[0]);assert.deepEqual(result.sections,{});assert.equal(result.origin_folders.received,x.ids[1]);assert.equal(result.origin_folders.generated,x.ids[2]);assert.equal(x.created.get(x.ids[1]).name,'קבצים שהתקבלו');assert.equal(x.created.get(x.ids[2]).name,'קבצים שנוצרו');
 assert.equal(x.manifest().last_scan,null);assert.equal(x.manifest().drive_provision.state,'complete');assert.equal(x.counts().generated,1);assert.equal(x.counts().posts,3);
 const again=await D.provisionFolders(x.db,x.tx,x.actor,uid,{request:x.request});assert.equal(again.reused,true);assert.equal(x.counts().posts,3);assert.equal(x.counts().generated,1);
 x.created.delete(x.ids[2]);await assert.rejects(D.provisionFolders(x.db,x.tx,x.actor,uid,{request:x.request}),e=>e.status===409);assert.equal(x.counts().posts,3);
}));
test('Interrupted create and HTTP 409 use the exact reserved IDs, with no duplicate folder creation',async()=>withEnv(async()=>{
 const x=provisioningFixture({interrupt:true,conflict:true});await provisionConsent(x);
 await assert.rejects(D.provisionFolders(x.db,x.tx,x.actor,uid,{request:x.request}),/fixture connection lost/);
 assert.equal(x.manifest().drive_provision.state,'reserved');assert.equal(x.manifest().folder,null);assert.equal(x.created.size,1);
 const result=await D.provisionFolders(x.db,x.tx,x.actor,uid,{request:x.request});assert.equal(result.folder,x.ids[0]);assert.equal(x.created.size,3);assert.equal(x.counts().generated,1);assert.equal(x.counts().posts,3);
}));
test('Final DB transaction failure retains reservation, and retry verifies already created folders without POST',async()=>withEnv(async()=>{
 const x=provisioningFixture({failFinalize:true});await provisionConsent(x);
 await assert.rejects(D.provisionFolders(x.db,x.tx,x.actor,uid,{request:x.request}),/fixture finalization rollback/);
 assert.equal(x.created.size,3);assert.equal(x.manifest().drive_provision.state,'reserved');assert.equal(x.manifest().folder,null);
 const r=await D.provisionFolders(x.db,x.tx,x.actor,uid,{request:x.request});assert.equal(r.status,'PROVISIONED');assert.equal(x.counts().generated,1);assert.equal(x.counts().posts,3);
}));
test('Provisioning fails closed before writes for rollback, legacy, existing manifest, wrong role, missing root or duplicate generated IDs',async()=>withEnv(async()=>{
 for(const option of [{legacy:true},{manifest:{folder:'fixtureAlreadyExisting'}},{manifest:{inventory:[{id:'fixtureExistingFile'}]}},{badIds:true},{rootLabel:'unknown root label'},{notSelected:true}]){
  const x=provisioningFixture(option);await provisionConsent(x);await assert.rejects(D.provisionFolders(x.db,x.tx,x.actor,uid,{request:x.request}));assert.equal(x.counts().posts,0);D.clearCache();
 }
 const x=provisioningFixture();await provisionConsent(x);x.failCommit();await assert.rejects(D.provisionFolders(x.db,x.tx,x.actor,uid,{request:x.request}),/fixture rollback/);assert.equal(x.counts().posts,0);assert.equal(x.manifest().drive_provision,undefined);
 await assert.rejects(D.provisionFolders(x.db,x.tx,{...x.actor,role:'member'},uid,{request:x.request}),e=>e.status===403);assert.equal(x.counts().posts,0);
 const y=provisioningFixture();D.clearCache();D.configureStore(y.db);await assert.rejects(D.provisionFolders(y.db,y.tx,y.actor,uid,{request:y.request}),e=>e.status===503);assert.equal(y.counts().generated,0);
}));
test('Concurrent provisioning requests reserve only one ID set and retries never create duplicate folders',async()=>withEnv(async()=>{
 const x=provisioningFixture();await provisionConsent(x);
 const results=await Promise.allSettled([D.provisionFolders(x.db,x.tx,x.actor,uid,{request:x.request}),D.provisionFolders(x.db,x.tx,x.actor,uid,{request:x.request})]);
 assert.ok(results.some(r=>r.status==='fulfilled'),JSON.stringify(results));
 const done=await D.provisionFolders(x.db,x.tx,x.actor,uid,{request:x.request});assert.equal(done.reused,true);assert.equal(x.created.size,3);assert.equal(x.counts().generated,1);
 assert.deepEqual([...x.created.keys()].sort(),[...x.ids].sort());
}));
test('Mismatched private metadata or ACL on interrupted reservation never generates replacement IDs or creates children',async()=>withEnv(async()=>{
 const x=provisioningFixture({interrupt:true});await provisionConsent(x);await assert.rejects(D.provisionFolders(x.db,x.tx,x.actor,uid,{request:x.request}));
 for(const alteration of [{name:'wrong label'},{parents:['fixtureOutsideParent']},{permissions:[{type:'anyone',role:'reader'}]},{appProperties:{matrixProvisionAsset:'different'}}]){
  const original=structuredClone(x.created.get(x.ids[0]));Object.assign(x.created.get(x.ids[0]),alteration);await assert.rejects(D.provisionFolders(x.db,x.tx,x.actor,uid,{request:x.request}),e=>e.status===409);x.created.set(x.ids[0],original);
 }
 assert.equal(x.counts().posts,1);assert.equal(x.counts().generated,1);assert.equal(x.manifest().folder,null);
}));
test('explicit existing origin folder mapping verifies both private direct children and never writes to Drive',async()=>withEnv(async()=>{
 const f=fixture(),{q,nonce}=await consent(f);await G.finish(f.db,q,nonce,f.request);D.configureStore(f.db);
 const u={...admin,matrix_origin:'owner'};
 const r=await D.mapOriginFolders(f.db,u,uid,{confirm:true,received:receivedFolder,generated:reportFolder},f.request);assert.equal(r.status,'ORIGIN_FOLDERS_MAPPED');assert.equal(r.filesMoved,0);assert.equal(r.reused,true);
 await assert.rejects(D.mapOriginFolders(f.db,u,uid,{confirm:true,received:reportFolder,generated:receivedFolder},f.request));
 f.data.get(receivedFolder).shared=true;await assert.rejects(D.mapOriginFolders(f.db,u,uid,{confirm:true,received:receivedFolder,generated:reportFolder},f.request));assert.equal(f.uploads(),0);
}));

function adoptedFixture(options={}){
 const x=fixture(options),other='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',actor={...admin,matrix_origin:'owner'},stage='fixtureStagingParentABC';
 const title='רחוב הדוגמה 12 עיר בדיקה',record={kind:'asset',id:uid,archived:!!options.archived,reference_code:'RE1009',title,created_by:options.wrongCreator?other:uid};
 const privateFolder=(id,name,parent)=>({id,name,mimeType:mime,parents:[parent],ownedByMe:true,shared:false,owners:[{emailAddress:owner}],permissions:perm,capabilities:{canAddChildren:true}});
 x.data.set(folder,privateFolder(folder,options.staged?'דמו – '+title:title,options.staged?stage:G.ROOT));
 x.data.set(stage,privateFolder(stage,'דמו מטריקס – הכנת קליטה 2026-12-29',G.ROOT));
 let manifest={asset_id:uid,folder:null,sections:{},inventory:[],last_scan:null,issue:'check_connection',archive_status:null,...options.manifest},rev=1,stores=0,fail=false;
 const b={confirm:true,folder,received:receivedFolder,generated:reportFolder,staging:options.staged?stage:null};
 const qFor=state=>async(q,p=[])=>{
  if(q.startsWith('select pg_advisory_xact_lock'))return {rows:[]};
  if(q.startsWith('select 1 from matrix_legacy.rows'))return {rows:options.legacy?[{}]:[]};
  if(q.startsWith('select payload')&&q.includes('estate_versions')&&p[0]==='estate_records')return {rows:[{payload:record}]};
  if(q.startsWith('select payload')&&q.includes('estate_versions')&&p[0]==='estate_deal_files')return {rows:[{payload:structuredClone(state.manifest)}]};
  if(q.startsWith('select l.payload from matrix_legacy.rows'))return {rows:[{payload:state.manifest},...(options.otherMapping?[{payload:{asset_id:other,...options.otherMapping}}]:[])]};
  if(q.startsWith('select coalesce(max(rev)'))return {rows:[{rev:state.rev+1}]};
  if(q.startsWith('insert into matrix_app.estate_versions')){state.manifest=JSON.parse(p[3]);state.rev=p[2];state.stores++;return {rowCount:1,rows:[]}}
  return x.db(q,p);
 };
 const db=(q,p)=>qFor({manifest,rev,stores})(q,p);
 let chain=Promise.resolve();
 const tx=cb=>{const task=chain.then(async()=>{const state={manifest:structuredClone(manifest),rev,stores};const result=await cb(qFor(state));if(fail){fail=false;throw Error('fixture rollback')}manifest=state.manifest;rev=state.rev;stores=state.stores;return result});chain=task.catch(()=>{});return task};
 const request=async(url,opts={})=>{const u=new URL(url);assert.ok(u.hostname!=='www.googleapis.com'||!opts.method||opts.method==='GET','Adoption must not write to Google');return x.request(url,opts)};
 return {f:x,actor,stage,b,db,tx,request,manifest:()=>manifest,stores:()=>stores,fail:()=>{fail=true}};
}
test('Adopt direct or explicitly selected private staging child idempotently, never write to Drive or claim inventory',async()=>withEnv(async()=>{
 for(const staged of [false,true]){
  const x=adoptedFixture({staged});await provisionConsent(x);
  const result=await D.adoptFolders(x.db,x.tx,x.actor,uid,x.b,{request:x.request});
  assert.equal(result.status,'EXISTING_FOLDER_ADOPTED');assert.equal(result.filesMoved,0);assert.equal(result.reused,false);
  assert.deepEqual(x.manifest().origin_folders,{received:receivedFolder,generated:reportFolder});assert.equal(x.manifest().folder,folder);assert.deepEqual(x.manifest().inventory,[]);assert.equal(x.manifest().last_scan,null);
  const again=await D.adoptFolders(x.db,x.tx,x.actor,uid,x.b,{request:x.request});assert.equal(again.reused,true);assert.equal(x.stores(),1);
  D.clearCache();
 }
}));
test('Adoption rejects mismatching folder title, wrong hierarchy, sharing, incorrect children, and unselected parent',async()=>withEnv(async()=>{
 const x=adoptedFixture({staged:true});await provisionConsent(x);
 for(const [id,alteration] of [[folder,{name:'wrong name'}],[folder,{parents:[G.ROOT]}],[folder,{shared:true}],[folder,{ownedByMe:false}],[x.stage,{name:'not a staging folder'}],[x.stage,{parents:[outside]}],[receivedFolder,{name:'wrong origin'}],[reportFolder,{permissions:[...perm,{type:'user',role:'reader',emailAddress:'other@example.invalid'}]}]]){
  const old=structuredClone(x.f.data.get(id));Object.assign(x.f.data.get(id),alteration);
  await assert.rejects(D.adoptFolders(x.db,x.tx,x.actor,uid,x.b,{request:x.request}));x.f.data.set(id,old);assert.equal(x.stores(),0);
 }
 await assert.rejects(D.adoptFolders(x.db,x.tx,x.actor,uid,{...x.b,staging:null},{request:x.request}));
 await assert.rejects(D.adoptFolders(x.db,x.tx,x.actor,uid,{...x.b,received:'fixtureNotSelectedFolder'},{request:x.request}));
 assert.equal(x.stores(),0);
}));
test('Adoption respects existing mappings, reservation, foreign asset folder and roles; rollback/retry serializes',async()=>withEnv(async()=>{
 for(const options of [{legacy:true},{wrongCreator:true},{manifest:{folder:outside}},{manifest:{drive_provision:{state:'reserved'}}},{otherMapping:{folder}},{otherMapping:{origin_folders:{received:receivedFolder}}},{otherMapping:{drive_provision:{ids:[reportFolder]} }},{notSelected:true}]){
  const x=adoptedFixture(options);await provisionConsent(x);await assert.rejects(D.adoptFolders(x.db,x.tx,x.actor,uid,x.b,{request:x.request}));assert.equal(x.stores(),0);D.clearCache();
 }
 const x=adoptedFixture();await provisionConsent(x);
 await assert.rejects(D.adoptFolders(x.db,x.tx,{...x.actor,role:'member'},uid,x.b,{request:x.request}),e=>e.status===403);
 await assert.rejects(D.adoptFolders(x.db,x.tx,{...x.actor,matrix_origin:'connect'},uid,x.b,{request:x.request}),e=>e.status===403);
 x.fail();await assert.rejects(D.adoptFolders(x.db,x.tx,x.actor,uid,x.b,{request:x.request}),/fixture rollback/);assert.equal(x.stores(),0);
 const a=await Promise.all([D.adoptFolders(x.db,x.tx,x.actor,uid,x.b,{request:x.request}),D.adoptFolders(x.db,x.tx,x.actor,uid,x.b,{request:x.request})]);assert.equal(a.filter(z=>z.reused).length,1);assert.equal(x.stores(),1);
 x.f.data.get(folder).shared=true;await assert.rejects(D.adoptFolders(x.db,x.tx,x.actor,uid,x.b,{request:x.request}));assert.equal(x.stores(),1);
 D.clearCache();D.configureStore(undefined);await assert.rejects(D.adoptFolders(x.db,x.tx,x.actor,uid,x.b,{request:x.request}),e=>e.status===503);
}));

