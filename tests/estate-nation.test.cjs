const test=require('node:test'),assert=require('node:assert/strict');
const N=require('../js/estate-national'),M=require('../js/estate-planning'),L=require('../js/estate-plan-list'),E=require('../js/estate-findings');
global.EstatePlanning=M;
const p={market:'IL',city:'בדיקה',house:'1',street:'בדיקה',block:'18',parcel:'12',intake:{}};
test('Research survives edits to price and contact but never moves across parcels',async()=>{
 const value={revision:7,addressKey:N.addressKey(p),state:'review',nested:{items:['בדיקה','!']}};
 assert.ok(N.validVersion(value,{...p,price:555},10));
 assert.ok(!N.validVersion(value,{...p,parcel:'4'},7));
 await assert.rejects(N.persist(value,async()=>({id:'wrong',payload:{}})),/save/);
 assert.ok(!N.validVersion({...value,state:'queued'},p,7));
});
test('Large research returns all documents after a reload, missing fragments cannot become a complete snapshot',async()=>{
 const payload={revision:2,state:'review',addressKey:N.addressKey(p),items:['ערך'.repeat(101000)]};
 const rows=[];await N.persist(payload,async data=>{
  const r={id:String(rows.length),asset_id:'sample',kind:'research',payload:structuredClone(data)};rows.push(r);return r;
 });
 assert.ok(rows.length>2);assert.deepEqual(N.restore(rows)[0].payload,payload);
 assert.equal(N.restore(rows.slice(1))[0].payload.state,'incomplete');
});
test('Request, approved project, developer allocation and residents remain distinct',()=>{
 const item=(value)=>({value:String(value),confirmed:true});
 const ctx={p,documents:{hits:[]},s:{existingUnits:{value:10,source:'מסמך'}},geo:{municipal:{findings:{permitRef:item(55),permitUnits:item(20),total:{value:'20',confirmed:false}}}}};
 const a=M.status(ctx,E);assert.equal(a.delta,10);assert.equal(a.rows.find(r=>r.key==='developerUnits').one,null);
 assert.equal(M.status({...ctx,official:{rows:[{changedParcels:true}]}},E).delta,null);
 assert.equal(M.status({...ctx,p:{...p,intake:{old:'8'}}},E).delta,null);
 delete ctx.geo.municipal.findings.total;assert.equal(M.status(ctx,E).delta,null);
});
test('A project in the same city is not a match without the same plan. Complex totals cannot approve a building',()=>{
 const official={renewal:{records:[{MisparTochnit:'11111'},{MisparTochnit:'22222',YachadMutza:'400'}]}};
 const geo={entries:[{number:'22222'}]};N.matchProjects(official,geo);
 assert.equal(official.renewal.records.length,1);assert.equal(M.status({p,geo,official},E).units.one,null);
});
test('Names, signatures and reporting must be explicit, traceable and bound to this address',()=>{
 const file={id:'testid987654',name:'חוזה',modified:'now',state:'indexed'};
 const scan=text=>E.scan(p,[file],[{file_id:file.id,modified:'now',passages:[{part:'5',text}]}]);
 const s='שם היזם: חברה לבדיקות\nסטטוס חתימות: חלקי\nדיווח לרשות המסים: לא דווח';
 const a=scan('גוש 18 חלקה 12\n'+s);assert.equal(a.hits.length,3);
 assert.equal(M.status({p,documents:a},E).rows.find(x=>x.key==='reported').one,'לא דווח');
 assert.equal(scan('כתובת הנכס: בדיקה 1, בדיקה\n'+s).hits.length,3);
 assert.equal(scan('גוש 18 חלקה 3\n'+s).hits.length,0);
 assert.equal(scan('כתובת הנכס: בדיקה 12, בדיקה\n'+s).hits.length,0);
 assert.equal(scan('גוש 18 חלקה 12\nאין לי מידע אם יש יזם').hits.length,0);
});
test('Document dates retain their meaning and general plans appear after drawings',()=>{
 const x=L.list({E,visuals:[{id:'123',title:'תכנית קומה',issued:'2021-01-01'}],geo:{entries:[{number:'תמא 1',name:'א',url:'https://mavat.iplan.gov.il/',updated:'2026-01-01'}]}});
 assert.equal(x[0].group,'שרטוטים');assert.equal(x[1].when,'עדכון במאגר');
 assert.match(L.age('2025-01-01',new Date('2026-01-02')),/שנה/);
});
test('A national address match requires a unique locality, parcel and house, with no private fields in the query',async()=>{
 const identity={gush:18,helka:12,gush_suffix:0,settlement:{name:p.city},addresses:[{street:p.street,house:1}]};
 const read=async url=>{assert.ok(!url.includes('confidential'));return {data:[{identity,parcel_key:'18-0-12'}],count:1,processed:true,query:{mode:'address'}}};
 assert.equal((await N.resolve({...p,block:'',parcel:'',contact:'confidential'},read)).cad.block,18);
 assert.equal(await N.resolve({...p,house:'2'},read),null);assert.equal((await N.resolve({...p,parcel:'2'},read)).state,'conflict');
});
