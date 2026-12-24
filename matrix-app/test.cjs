const {test}=require('node:test');const a=require('node:assert/strict');const s=require('./security.cjs');
test('passwords salted and verified',async()=>{let h=await s.passwordHash('a-long-test-password');a.equal(await s.passwordVerify('a-long-test-password',h),true);a.equal(await s.passwordVerify('different-long-password',h),false);a.notEqual(h,await s.passwordHash('a-long-test-password'))});
test('tokens unique, stored by hash',()=>{a.notEqual(s.token(),s.token());a.match(s.hashToken('token'),/^[0-9a-f]{64}$/)});
test('external staging deny, revoked deny',()=>{delete process.env.MATRIX_EXTERNAL_ENABLED;a.equal(s.userAllowed({enabled:true,role:'member'}),false);a.equal(s.userAllowed({enabled:false,role:'admin'}),false);a.equal(s.userAllowed({enabled:true,role:'admin'}),true)});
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
