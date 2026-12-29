'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),Z=require('./engines/zero.cjs'),D=require('./zero-defaults.cjs'),A=require('./zero.cjs'),V=require('./zero-variants.cjs');
const {model}=require('./zero-test.cjs');
const taxFlag='purchase_tax_not_included',brokerFlag='purchase_brokerage_default_zero';
const line=(r,k)=>r.lines.find(x=>x.key===k);
const fixture={reference_code:'RE0001',title:'Synthetic property',rev:1,payload:{}};
test('both optional costs default editable zero and remain provisional even with historical pricebook rates',()=>{
 const ctx={asset:{payload:{type:'land',subtype:'plot'},rev:1}},pre=A.prefill(ctx);
 for(const [k,f] of [['purchase',taxFlag],['broker',brokerFlag]]){assert.deepEqual([pre.model.costs[k].qty,pre.model.costs[k].rate,pre.model.costs[k].defaultAssumption],['0','0',f]);assert.equal(pre.model.costs[k].autoBasis,undefined)}
 assert.equal(pre.model.costs.land.rate,'0');assert.equal(pre.model.costs.land.defaultAssumption,'purchase_cost_not_included');assert.equal(pre.model.costs.gain,undefined);
 const book={revision:'synthetic',label:'synthetic historical',rates:{broker:{rate:2,autoBasis:'landValue'},purchase:{rate:6,autoBasis:'landValue'}},parameters:{}};
 const b=A.prefill(ctx,book);assert.equal(b.model.costs.purchase.rate,'0');assert.equal(b.model.costs.broker.rate,'0');assert.equal(b.model.costs.land.rate,'0');
 const m={mode:'renewal',costs:{purchase:{qty:'10000',rate:'3'},broker:{qty:'0',rate:'0'}}};D.applyPurchaseDefaults(m);assert.deepEqual(m.costs.purchase,{qty:'10000',rate:'3'});assert.deepEqual(m.costs.broker,{qty:'0',rate:'0'});
});
test('legacy missing or uncomputable costs contribute zero, retain flags and exact same cost in both report variants',()=>{
 for(const m of [model(),model('renewal')]){
  const baseline=Z.calculate(m);delete m.costs.broker;delete m.costs.purchase;
  const r=Z.calculate(m);assert.equal(r.ready,true);assert.equal(r.d.cost,baseline.d.cost);assert.equal(r.d.profit,baseline.d.profit);
  assert.equal(line(r,'purchase').defaultAssumption,taxFlag);assert.equal(line(r,'broker').defaultAssumption,brokerFlag);assert.equal(line(r,'purchase').amount,0);
  const docs=[A.report(fixture,m,r,'fixture','date'),V.short(fixture,m,r,'fixture','date')];
  for(const html of docs){assert.match(html,/מס רכישה לא נלקח בחשבון/);assert.match(html,/אפס זמני בהנחת עבודה/);assert.ok(html.includes(Z.ils(r.d.cost)));assert.ok(html.includes(Z.ils(r.d.profit)));assert.ok(html.includes('לא נקבע פטור או מס מאומת'))}
 }
 const m=model();m.costs.purchase={rate:'6'};let r=Z.calculate(m);assert.equal(r.ready,true);assert.equal(line(r,'purchase').rate,6);assert.equal(line(r,'purchase').qty,0);assert.equal(line(r,'purchase').defaultAssumption,taxFlag);assert.equal(m.costs.purchase.qty,undefined);
 m.costs.purchase={qty:'1000000'};r=Z.calculate(m);assert.equal(line(r,'purchase').qty,1000000);assert.equal(line(r,'purchase').rate,0);assert.equal(line(r,'purchase').defaultAssumption,taxFlag);
});
test('explicit zero, positive amount, and zero tax rate are preserved and distinguished from assumptions',()=>{
 const m=model();m.costs.purchase={qty:'1000000',rate:'6',source:'verified synthetic'};m.costs.broker={qty:'1000000',rate:'2'};let r=Z.calculate(m);assert.equal(r.ready,true);assert.equal(line(r,'purchase').amount,60000);assert.equal(line(r,'broker').amount,20000);assert.equal(line(r,'purchase').defaultAssumption,undefined);
 assert.ok(!V.short(fixture,m,r,'i','d').includes('מס רכישה לא נלקח בחשבון'));
 m.costs.purchase={rate:'0'};m.costs.broker={qty:0,rate:0};r=Z.calculate(m);assert.equal(r.ready,true);assert.equal(line(r,'purchase').amount,0);assert.equal(line(r,'purchase').defaultAssumption,undefined);
 m.costs.purchase={qty:0,rate:0,defaultAssumption:taxFlag};r=Z.calculate(m);assert.equal(line(r,'purchase').defaultAssumption,taxFlag);
});
test('capital gains and legal land remain required, invalid explicit inputs never become assumptions',()=>{
 for(const k of ['gain','legalLand']){const m=model();delete m.costs[k];assert.equal(Z.calculate(m).ready,false,k)}
 for(const cost of [{qty:-5,rate:0},{qty:0,rate:-5},{qty:1,rate:101},{qty:'invalid',rate:0},{qty:0,rate:'x'},{autoBasis:'unknown',rate:6}]){const m=model();m.costs.purchase=cost;assert.equal(Z.calculate(m).ready,false,JSON.stringify(cost))}
});

test('missing land purchase zero is explicitly provisional; positive and explicit zero preserved; exchange VAT only omitted if unset',()=>{
 const m=model('renewal');delete m.costs.land;delete m.costs.exchangeVAT;let r=Z.calculate(m);
 assert.equal(r.ready,true);assert.equal(line(r,'land').amount,0);assert.equal(line(r,'land').defaultAssumption,'purchase_cost_not_included');assert.equal(line(r,'exchangeVAT').amount,0);
 for(const html of [A.report(fixture,m,r,'id','date'),V.short(fixture,m,r,'id','date')]){assert.match(html,/עלות הרכישה לא נלקחה בחשבון/);assert.match(html,/BSD נדל״ן/);assert.match(html,/077-4446707/);assert.ok(html.includes('data:image/webp;base64,'));assert.ok(html.includes(Z.ils(r.d.cost)))}
 m.costs.land={qty:'1',rate:'1250000'};m.costs.exchangeVAT={qty:'100000',rate:'18'};r=Z.calculate(m);assert.equal(r.ready,true);assert.equal(line(r,'land').amount,1250000);assert.equal(line(r,'exchangeVAT').amount,18000);assert.equal(line(r,'land').defaultAssumption,undefined);
 assert.ok(!V.short(fixture,m,r,'id','date').includes('עלות הרכישה לא נלקחה בחשבון'));
 m.costs.land={qty:'1',rate:'0'};r=Z.calculate(m);assert.equal(line(r,'land').defaultAssumption,undefined);
 m.costs.land={qty:'1',rate:'0',defaultAssumption:'purchase_cost_not_included'};r=Z.calculate(m);assert.equal(line(r,'land').defaultAssumption,'purchase_cost_not_included');
 m.costs.land={qty:'1',rate:''};r=Z.calculate(m);assert.equal(line(r,'land').defaultAssumption,'purchase_cost_not_included');
 m.costs.land={qty:'1',rate:'-5'};assert.equal(Z.calculate(m).ready,false);
});

test('betterment levy is editable fixed zero in new models, with caution in both report variants and no capital gains default',()=>{
 const ctx={asset:{payload:{type:'land',subtype:'plot'},rev:1}},book={revision:'synthetic',label:'synthetic historical',rates:{better:{rate:50,autoBasis:'landValue'}},parameters:{}};
 const pre=A.prefill(ctx,book).model;assert.deepEqual([pre.costs.better.qty,pre.costs.better.rate,pre.costs.better.calculation,pre.costs.better.defaultAssumption],['1','0','fixed','betterment_levy_not_included']);assert.equal(pre.costs.better.autoBasis,undefined);assert.equal(pre.costs.gain?.defaultAssumption,undefined);
 for(const m of [model(),model('renewal')]){const baseline=Z.calculate(m);delete m.costs.better;const r=Z.calculate(m);assert.equal(r.ready,true);assert.equal(r.d.cost,baseline.d.cost);assert.equal(line(r,'better').amount,0);assert.equal(line(r,'better').defaultAssumption,'betterment_levy_not_included');for(const html of [A.report(fixture,m,r,'id','date'),V.short(fixture,m,r,'id','date')]){assert.match(html,/היטל השבחה לא נלקח בחשבון/);assert.match(html,/אין בכך קביעת פטור/);assert.ok(html.includes(Z.ils(r.d.profit)))}}
});
test('fixed entered levy or explicit zero preserves amount; historical percentage is preserved exactly',()=>{
 const m=model(),baseline=Z.calculate(m),explicit={qty:'1000000',rate:'12.5',source:'synthetic source'};
 m.costs.better=structuredClone(explicit);D.applyPurchaseDefaults(m);assert.deepEqual(m.costs.better,explicit);let r=Z.calculate(m);assert.equal(r.ready,true);assert.equal(line(r,'better').amount,125000);assert.equal(r.d.cost,baseline.d.cost+125000);
 m.costs.better={calculation:'fixed',qty:'1',rate:'125000',source:'synthetic assessment'};r=Z.calculate(m);assert.equal(r.ready,true);assert.equal(line(r,'better').amount,125000);assert.equal(line(r,'better').pct,false);assert.equal(line(r,'better').defaultAssumption,undefined);
 m.costs.better={calculation:'fixed',qty:'1',rate:'0'};r=Z.calculate(m);assert.equal(line(r,'better').defaultAssumption,undefined);assert.doesNotMatch(V.short(fixture,m,r,'id','date'),/היטל השבחה לא נלקח בחשבון/);
 m.costs.better={calculation:'fixed',qty:'1',rate:'0',defaultAssumption:'betterment_levy_not_included'};r=Z.calculate(m);assert.equal(line(r,'better').defaultAssumption,'betterment_levy_not_included');
 for(const cost of [{calculation:'fixed',qty:'0',rate:'10'},{calculation:'fixed',qty:'2',rate:'10'},{calculation:'fixed',qty:1,rate:-1},{calculation:'fixed',autoBasis:'landValue',rate:20},{calculation:'bad',rate:0},{qty:10,rate:101}]){m.costs.better=cost;assert.equal(Z.calculate(m).ready,false,JSON.stringify(cost))}
});
