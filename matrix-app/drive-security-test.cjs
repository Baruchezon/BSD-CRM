'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const S=require('./security.cjs'),G=require('./drive-oauth.cjs'),D=require('./drive.cjs');
const names=['MATRIX_DRIVE_SEAL_KEY','MATRIX_DRIVE_CLIENT_ID','MATRIX_DRIVE_CLIENT_SECRET','MATRIX_DRIVE_OWNER_EMAIL','MATRIX_DRIVE_FORBIDDEN_PARENT_IDS','MATRIX_DRIVE_PROJECT_NUMBER','MATRIX_DRIVE_PICKER_API_KEY'];
const dedicated='matrix-fixture@example.invalid',owner='personal-fixture@example.invalid';
const folder='fixtureAssetFolderABC',reportFolder='fixtureReportsFolderABC',pdf='fixturePDFDocumentABC',outside='fixtureOutsideFolderABC',newFile='fixtureNewReportFileABC';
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
 [reportFolder,{id:reportFolder,name:'דוחות שמאי ודוחות אפס',mimeType:mime,parents:[folder],capabilities:{canAddChildren:true}}],
 [pdf,{id:pdf,name:'מקור.pdf',mimeType:'application/pdf',parents:[folder],size:body.length,md5Checksum:hash(body),capabilities:{canDownload:true}}],
 [outside,{id:outside,name:'דוחות שמאי ודוחות אפס',mimeType:mime,parents:[],capabilities:{canAddChildren:true}}]
 ]);
 const db=async(q,p=[])=>{
  if(q.startsWith('insert into matrix_app.drive_oauth_states')){state={hash:p[0],cookie:p[1],session:p[2],actor:p[3],sealed_verifier:p[4]};return {rowCount:1,rows:[]}}
  if(q.startsWith('update matrix_app.drive_oauth_states')){if(consumed||p[0]!==state?.hash||p[1]!==state?.cookie)return {rowCount:0,rows:[]};consumed=true;return {rowCount:1,rows:[state]}}
  if(q.startsWith('insert into matrix_app.drive_oauth_credentials')){saved={sealed_refresh:p[0],scope:p[1]};return {rowCount:1,rows:[]}}
  if(q.startsWith('select sealed_refresh'))return {rows:saved?[saved]:[]};
  if(q.includes('estate_versions')&&p[0]==='estate_records')return {rows:[{payload:{kind:'asset',id:uid,archived:false}}]};
  if(q.includes('estate_versions')&&p[0]==='estate_deal_files')return {rows:[{payload:{folder,sections:[null,null,null,null,null,reportFolder],inventory:[{id:pdf},{id:outside}]}}]};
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
  if(id===newFile)return afterUpload?json({id:newFile,name:'דוח אפס fixture.html',mimeType:'text/html',parents:[reportFolder],md5Checksum:hash(Buffer.from(html)),trashed:false,permissions:perm}):json({},404);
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
