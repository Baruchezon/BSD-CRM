const {test}=require('node:test');const a=require('node:assert/strict');const s=require('./security.cjs');
test('passwords salted and verified',async()=>{let h=await s.passwordHash('a-long-test-password');a.equal(await s.passwordVerify('a-long-test-password',h),true);a.equal(await s.passwordVerify('different-long-password',h),false);a.notEqual(h,await s.passwordHash('a-long-test-password'))});
test('tokens unique, stored by hash',()=>{a.notEqual(s.token(),s.token());a.match(s.hashToken('token'),/^[0-9a-f]{64}$/)});
test('external staging deny, revoked deny',()=>{delete process.env.MATRIX_EXTERNAL_ENABLED;a.equal(s.userAllowed({enabled:true,role:'member'}),false);a.equal(s.userAllowed({enabled:false,role:'admin'}),false);a.equal(s.userAllowed({enabled:true,role:'admin',matrix_origin:'owner'}),true)});
test('origin exact, secure cookie',()=>{a.equal(s.sameOrigin('https://matrix.example','matrix.example'),true);a.equal(s.sameOrigin('https://evil.example','matrix.example'),false);a.match(s.sessionCookie('x'),/HttpOnly; Secure; SameSite=Strict/)});

test('email normalization and minimum eight characters',async()=>{a.equal(s.email(' Test@Example.COM '),'test@example.com');a.equal(s.validEmail('test@example.com'),true);a.equal(s.validEmail('not@email'),false);a.equal(s.validPassword('1234567'),false);a.equal(s.validPassword('Abcdef12'),true);const h=await s.passwordHash('Abcdef12');a.equal(await s.passwordVerify('Abcdef12',h),true)});

test('daily versions switch at 06:00 Israel time, including summer time',()=>{const v=require('./version.cjs');a.equal(v.businessDay(new Date('2026-12-24T03:59:00Z')),'2026-12-23');a.equal(v.businessDay(new Date('2026-12-24T04:00:00Z')),'2026-12-24');a.equal(v.businessDay(new Date('2027-06-24T02:59:00Z')),'2027-06-23');a.equal(v.businessDay(new Date('2027-06-24T03:00:00Z')),'2027-06-24');a.equal(v.displayVersion('2026-12-24',3,new Date('2026-12-24T07:00:00Z')).version,'1.3');a.equal(v.displayVersion('2026-12-24',3,new Date('2026-12-25T04:00:00Z')).version,'2.0');a.equal(v.nextMinor('2026-12-24',null),0);a.equal(v.nextMinor('2026-12-25',null),1);a.equal(v.nextMinor('2026-12-25',1),2)});

test('legacy select projects JSON path and rejects unknown fields',()=>{let l=require('./legacy.cjs');a.deepEqual(l.projectRow({id:1,plan:{unit:'A'},secret:'x'},'id,unit:plan->>unit'),{id:1,unit:'A'});a.equal(l.field({id:1},'id; SELECT 1'),undefined);a.equal(l.predicate({a:2},{op:'eq',column:'a',value:2}),true)});
const EW=require('./estate-write.cjs'),Legacy=require('./legacy.cjs'),assert=a;
test('standalone record validation and optimistic revision safety',async()=>{
 const actor={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',role:'admin'};
 const data=new Map(),saved=[];
 const db=async(q,args=[])=>{
  if(q.includes('max(rev)'))return{rows:[{rev:1}]};
  if(q.startsWith('insert into matrix_app.estate_versions')){const row=JSON.parse(args[3]);data.set(args[1],row);saved.push(row);return{rows:[]}}
  if(q.includes('from matrix_app.estate_versions where table_name=$1 and row_id=$2'))return{rows:data.has(args[1])?[{payload:data.get(args[1])}]:[]};
  if(q.includes('matrix_app.audit'))return{rows:[]};
  return{rows:[]};
 };
 const b={table:'estate_records',operation:'insert',values:{kind:'task',title:'QA fixture',payload:{notes:'synthetic'},asset_id:null},single:'one',select:'*'};
 const created=await EW.write(db,actor,b,Legacy.projectRow);
 assert.equal(created.data.rev,1);assert.equal(created.data.title,'QA fixture');assert.equal(saved.length,1);
 const edit={...b,operation:'update',values:{title:'QA updated',payload:{notes:'changed'}},filters:[{op:'eq',column:'id',value:created.data.id},{op:'eq',column:'rev',value:1}]};
 const updated=await EW.write(db,actor,edit,Legacy.projectRow);assert.equal(updated.data.rev,2);
 await assert.rejects(EW.write(db,actor,edit,Legacy.projectRow),e=>e.code==='PGRST116');
 await assert.rejects(EW.write(db,{...actor,role:'member'},b,Legacy.projectRow),e=>e.code==='MATRIX_VALIDATION');
 await assert.rejects(EW.write(db,actor,{...b,table:'profiles'},Legacy.projectRow),e=>e.code==='MATRIX_VALIDATION');
});

test('authority verifies asset identity and fails closed on conflicting source',()=>{
 const O=require('./engines/estate-official');
 const row={kind:'asset',archived:false,payload:{market:'IL',city:'תל אביב',street:'fixture',house:'1',block:'123',parcel:'45'}};
 assert.deepEqual(O.identify(row),{block:123,parcel:45,city:'תל אביב'});
 assert.throws(()=>O.identify(row,{inputs:{market:'IL',city:'תל אביב',street:'fixture',house:'1'},summary:{block:'222'}}),/identity/);
 assert.throws(()=>O.identify({...row,archived:true}),/identity/);
});
test('report engine produces actual HTML draft and does not invent valuation',()=>{
 const D=require('./engines/estate-dossier');
 const ctx={asset:{title:'Synthetic QA property',reference_code:'QA',payload:{market:'IL',city:'Fixture',type:'land',currency:'ILS'}},records:[],outdated:1};
 const r=D.make('summary',ctx);assert.equal(r.state,'draft');assert.match(r.html,/Synthetic QA property/);assert.match(r.html,/טיוטה/);
 assert.equal(D.make('valuation',ctx).state,'missing');
});
test('Drive fails closed without dedicated OAuth',async()=>{
 const D=require('./drive.cjs');
 assert.equal(D.configured(),false);
 assert.equal((await D.rootStatus()).status,'DRIVE_AUTH_REQUIRED');
 await assert.rejects(D.metadata('bad'),e=>e.status===400);
});

test('SSO must fail closed until activated, strict origin and verified source administrator',async()=>{
 const X=require('./sso.cjs');
 assert.equal(X.enabled(),false);
 await assert.rejects(X.issue(()=>{throw Error('must not query')},{challenge:s.token()},'https://baruchezon.github.io'),e=>e.status===403);
 const uid='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',calls=[];
 const response=async(url,opts)=>{calls.push(url);return {ok:true,json:async()=>url.includes('/auth/v1/user')?{id:uid,email_confirmed_at:'2026-01-01'}:'admin'}};
 assert.equal(await X.identity('a.b.c',response,'public-fixture'),uid);
 assert.equal(calls.length,2);
 await assert.rejects(X.identity('a.b.c',async u=>({ok:true,json:async()=>u.includes('/auth/v1/user')?{id:uid,email_confirmed_at:'2026-01-01'}:'viewer'}),'public-fixture'),e=>e.status===403);
 assert.match(X.challenge(s.token()),/^[a-zA-Z0-9_-]{43}$/);
});

test('SSO staging ticket binds verifier, is single use and rejects unrelated origin',async()=>{
 const X=require('./sso.cjs'),uid='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',local='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 const before=process.env.MATRIX_SSO_ENABLED,key=process.env.MATRIX_CONNECT360_PUBLIC_KEY;
 process.env.MATRIX_SSO_ENABLED='true';process.env.MATRIX_CONNECT360_PUBLIC_KEY='test-public-key';
 const tickets=new Map(),sessions=[];
 const db=async(q,args=[])=>{
  if(q.startsWith('select l.matrix_user'))return {rowCount:args[0]===uid?1:0,rows:args[0]===uid?[{matrix_user:local}]:[]};
  if(q.startsWith('insert into matrix_app.sso_tickets')){tickets.set(args[0],{hash:args[0],matrix_user:args[1],challenge:args[3],used:false});return {rows:[],rowCount:1}}
  if(q.startsWith('update matrix_app.sso_tickets')){const t=tickets.get(args[0]);if(!t||t.used||t.challenge!==args[1])return {rows:[],rowCount:0};t.used=true;return {rows:[{matrix_user:t.matrix_user}],rowCount:1}}
  if(q.startsWith('insert into matrix_app.sessions'))sessions.push(args);return {rows:[],rowCount:1};
 };
 try{
  const verifier=s.token(),b={challenge:X.challenge(verifier),access_token:'synthetic'};
  await assert.rejects(X.issue(db,b,'https://example.invalid',async()=>uid),e=>e.status===403);
  const {ticket}=await X.issue(db,b,X.ORIGIN,async()=>uid);
  await assert.rejects(X.exchange(db,{ticket,verifier:s.token()},X.ORIGIN),e=>e.status===403);
  const session=await X.exchange(db,{ticket,verifier},X.ORIGIN);assert.match(session,/^[\w-]{43}$/);
  await assert.rejects(X.exchange(db,{ticket,verifier},X.ORIGIN),e=>e.status===403);
  assert.equal(sessions.length,1);
 }finally{if(before===undefined)delete process.env.MATRIX_SSO_ENABLED;else process.env.MATRIX_SSO_ENABLED=before;if(key===undefined)delete process.env.MATRIX_CONNECT360_PUBLIC_KEY;else process.env.MATRIX_CONNECT360_PUBLIC_KEY=key}
});
test('Google OAuth state tokens are encrypted and default integration is closed',()=>{
 const G=require('./drive-oauth.cjs'),old=process.env.MATRIX_DRIVE_SEAL_KEY;
 try{process.env.MATRIX_DRIVE_SEAL_KEY=s.token();const secret='synthetic-refresh-token',sealed=G.seal(secret);assert.ok(!sealed.includes(secret));assert.equal(G.unseal(sealed),secret);assert.notEqual(G.seal(secret),sealed);assert.throws(()=>G.unseal(sealed.slice(0,-3)+'abc'));assert.match(G.nonceCookie(s.token()),/Secure; HttpOnly; SameSite=Lax/);assert.equal(G.ready(),false)}
 finally{if(old===undefined)delete process.env.MATRIX_DRIVE_SEAL_KEY;else process.env.MATRIX_DRIVE_SEAL_KEY=old}
});
test('OAuth requires matching browser state, private owned folder and stores encrypted refresh only',async()=>{
 const G=require('./drive-oauth.cjs'),names=['MATRIX_DRIVE_SEAL_KEY','MATRIX_DRIVE_CLIENT_ID','MATRIX_DRIVE_CLIENT_SECRET'],old=names.map(k=>process.env[k]);let state,consumed=false,saved=null;
 try{
  process.env[names[0]]=s.token();process.env[names[1]]='fixture-client';process.env[names[2]]='fixture-secret';
  const admin={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',role:'admin'};
  const db=async(q,p=[])=>{
   if(q.startsWith('insert into matrix_app.drive_oauth_states')){state={hash:p[0],cookie:p[1],session:p[2],actor:p[3],sealed_verifier:p[4]};return {rowCount:1,rows:[]}}
   if(q.startsWith('update matrix_app.drive_oauth_states')){if(consumed||p[0]!==state.hash||p[1]!==state.cookie)return {rowCount:0,rows:[]};consumed=true;return {rowCount:1,rows:[state]}}
   if(q.startsWith('insert into matrix_app.drive_oauth_credentials'))saved=p[0];return {rowCount:1,rows:[]};
  };
  const result=await G.begin(db,admin,s.token()),params=new URL(result.url).searchParams,nonce=result.cookie.match(/=([^;]+)/)[1];params.set('code','fixture-code');
  assert.equal(params.get('redirect_uri'),G.CALLBACK);
  const request=async url=>({ok:true,json:async()=>String(url).includes('oauth2.googleapis.com')?{refresh_token:'fixture-refresh',access_token:'fixture-access',scope:G.SCOPES.join(' ')}:{id:G.ROOT,mimeType:'application/vnd.google-apps.folder',ownedByMe:true,shared:false,trashed:false}});
  await assert.rejects(G.finish(db,params,s.token(),request),e=>e.status===403);
  assert.equal(await G.finish(db,params,nonce,request),true);
  assert.equal(G.unseal(saved),'fixture-refresh');assert.ok(!saved.includes('fixture-refresh'));
  await assert.rejects(G.finish(db,params,nonce,request),e=>e.status===403);
 }finally{names.forEach((n,i)=>{if(old[i]===undefined)delete process.env[n];else process.env[n]=old[i]})}
});

require('./zero-test.cjs');

test('independent member authentication and deny by default',()=>{
 const M=require('./member-access.cjs'),id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',other='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 const user={role:'member',enabled:true,matrix_origin:'matrix',permissions_configured:true,features:['view','zero_calculate'],asset_ids:[id],all_assets:false};
 a.equal(s.userAllowed(user),true);a.equal(s.userAllowed({...user,matrix_origin:'legacy_disabled'}),false);
 a.equal(s.userAllowed({...user,archived_at:new Date()}),false);a.equal(s.userAllowed({...user,enabled:false}),false);a.equal(s.userAllowed({...user,permissions_configured:false}),false);
 a.equal(M.allows(user,id,'zero_calculate'),true);a.equal(M.allows(user,other,'zero_calculate'),false);a.equal(M.allows(user,id,'zero_save'),false);a.equal(M.allows(user,id,'edit'),false);a.equal(M.allows(user,id,'download'),false);
 a.throws(()=>M.normalize({features:['zero_save'],asset_ids:[id],all_assets:false}));a.throws(()=>M.normalize({features:['view','admin'],asset_ids:[id],all_assets:false}));a.throws(()=>M.normalize({features:['view'],asset_ids:[],all_assets:false}));
 a.deepEqual(M.normalize({features:['view'],asset_ids:[id],all_assets:false}).features,['view']);
});
test('archiving and blocking revoke sessions, restoring does not enable',async()=>{
 const U=require('./users.cjs'),calls=[],actor={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'},id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 let archived=false,enabled=true;
 const db=async(q,args)=>{calls.push(q);if(q.includes('for update'))return{rows:[{id,enabled,archived_at:archived?new Date():null,activated:true}]};if(q.includes('archived_at=now()')){archived=true;enabled=false}if(q.includes('archived_at=null')){archived=false;enabled=false}if(q.includes('set enabled=false'))enabled=false;return{rowCount:1,rows:[]}};
 await U.lifecycle(db,actor,id,'archive');a.equal(archived,true);a.equal(enabled,false);a.ok(calls.some(q=>q.includes('delete from matrix_app.sessions')));
 await U.lifecycle(db,actor,id,'restore');a.equal(archived,false);a.equal(enabled,false);
 await U.lifecycle(db,actor,id,'block');a.ok(calls.some(q=>q.includes('user_id,action,detail')));
 await a.rejects(U.lifecycle(db,actor,actor.id,'archive'),e=>e.status===400);
});
test('WhatsApp invitations use the exact pending recipient and fail closed without independent provider',async()=>{
 const WA=require('./invite-whatsapp.cjs'),id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',tok=s.token();
 a.equal(WA.e164('054-1234567'),'972541234567');a.equal(WA.e164('+972 54 1234567'),'972541234567');a.equal(WA.e164('123'),null);
 const saved=Object.fromEntries(['MATRIX_WA077_PHONE_ID','MATRIX_WA077_TOKEN','MATRIX_WA077_INVITE_TEMPLATE'].map(k=>[k,process.env[k]]));
 try{for(const k of Object.keys(saved))delete process.env[k];await a.rejects(WA.send(()=>{}, {id},id,{token:tok,consent:true}),e=>e.status===503);
 process.env.MATRIX_WA077_PHONE_ID='12345678';process.env.MATRIX_WA077_TOKEN='fake';process.env.MATRIX_WA077_INVITE_TEMPLATE='matrix_account_activation';
 let payload,log;const db=async(q,args)=>{if(q.startsWith('select')){a.equal(args[1],s.hashToken(tok));return{rows:[{display_name:'QA',email:'qa@example.invalid',phone:'0541234567'}]}}log=args[2];return{rows:[]}};
 const request=async(url,options)=>{a.equal(url,'https://graph.facebook.com/v23.0/12345678/messages');payload=JSON.parse(options.body);return{ok:true,json:async()=>({messages:[{id:'mock-provider-id'}]})}};
 await a.rejects(WA.send(db,{id},id,{token:tok,consent:false},request),e=>e.status===400);
 a.deepEqual(await WA.send(db,{id},id,{token:tok,consent:true},request),{accepted:true});a.equal(payload.to,'972541234567');a.equal(payload.template.components[1].parameters[0].text,tok);a.ok(!log.includes(tok));
 }finally{for(const [k,v] of Object.entries(saved))if(v===undefined)delete process.env[k];else process.env[k]=v}
});
