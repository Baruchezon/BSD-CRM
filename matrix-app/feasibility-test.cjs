'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),Z=require('./engines/zero.cjs'),I=require('./engines/income.cjs'),V=require('./engines/valuation.cjs'),C=require('./engines/consideration.cjs'),A=require('./zero.cjs');
const {model}=require('./zero-test.cjs');
test('18% exact boundary, not rounded into pass; missing or zero cost never pass',()=>{
 assert.equal(C.screen(11800000,10000000).status,'meets_arithmetic');
 assert.equal(C.screen(11799999,10000000).status,'below');
 assert.equal(C.screen(11800000,0).status,'incomplete');
 const delayed=C.screen(11800000,10300000);assert.equal(delayed.status,'below');
 assert.ok(Math.abs((11800000-10300000)/10300000*100-14.5631068)<1e-6);
});
test('unknown consideration does not equal zero, in-kind removes only sale revenue and variable costs',()=>{
 const m=model(),base=Z.calculate(m);assert.equal(base.consideration.after,null);
 m.consideration={status:'additional',cash:0,extraCosts:0,source:'synthetic test',units:[{index:0,count:3}]};
 const r=Z.calculate(m);assert.deepEqual(r.errors,[]);assert.equal(r.d.direct,base.d.direct);
 assert.equal(r.consideration.after.lostNet,3150000);assert.equal(r.consideration.after.net,7350000);
 assert.equal(r.consideration.after.cost,base.d.cost-37800);
 assert.equal(r.consideration.after.units,3);
 m.consideration.cash=100000;assert.equal(Z.calculate(m).consideration.after.cost,r.consideration.after.cost+100000);
 m.consideration.units.push({index:0,count:1});assert.equal(Z.calculate(m).ready,false);
});
test('seller-paid cost preserved; unknown payer unresolved',()=>{
 const m=model();m.costs.land={qty:1,rate:1000000,payer:'seller',source:'synthetic contract'};const r=Z.calculate(m);assert.equal(r.ready,true);const line=r.lines.find(x=>x.key==='land');assert.equal(line.fullAmount,1000000);assert.equal(line.amount,0);assert.equal(line.payer,'seller');
 m.costs.land.payer='unknown';assert.equal(Z.calculate(m).ready,false);
});
function income(){return {mode:'income',propertyKind:'commercial',data:{askingPrice:10000000,purchaseTax:350000,closingFees:150000,initialCapex:0,otherAnnualIncome:0,annualOperating:200000,annualReserve:0,actualCollected:900000,targetYield:8,sellerPurchase:2000000,sellerClaim:18},rentRoll:[{label:'synthetic offices',count:10,leased:9,area:100,monthlyRent:100000/12,marketRent:100000/12,source:'synthetic leases',expiry:'2027-12-31'}],sources:{purchase:'synthetic asking quote',leases:'synthetic collection ledger',operating:'synthetic costs',market:'synthetic comparables'},rightsStatus:'unknown'}}
test('buyer all-in denominator, actual collections vs contracted, target maximum price',()=>{
 const r=I.calculate(income());assert.deepEqual(r.errors,[]);assert.equal(r.d.allIn,10500000);assert.equal(r.d.noi,700000);assert.equal(r.d.netYield,700000/10500000*100);assert.equal(r.d.targetMaxPrice,8250000);assert.equal(r.d.occupancy,90);assert.ok(r.d.sellerHistoricalYield>r.d.netYield);
 const m=income();delete m.data.purchaseTax;assert.equal(I.calculate(m).ready,false);m.data.purchaseTax=350000;m.rightsStatus='verified';assert.equal(I.calculate(m).ready,false);
 const html=A.report({reference_code:'RE0001',title:'<script>bad</script>'},income(),r,'id','date');assert.ok(!html.includes('<script>'));assert.ok(html.includes('דוח עסקת תשואה'));
});
test('valuation requires separate closed transactions and evidenced adjustments',()=>{
 const m=V.defaults();m.data={area:100,askingPrice:3500000,asOf:'2026-12-28',areaBasis:'registered area',subjectSource:'synthetic fixture'};
 m.comparables=[29000,30000,31000].map((v,i)=>({id:'synthetic-'+i,address:'fixture '+i,asOf:'2026-10-01',price:v*100,area:100,areaBasis:'registered area',weight:1,source:'synthetic closed transaction',closed:true,justification:'similar fixture',adjustments:Object.fromEntries(Object.keys(V.adjustments).map(k=>[k,{pct:0,source:'synthetic no observed difference'}]))}));
 const r=V.calculate(m);assert.deepEqual(r.errors,[]);assert.equal(r.d.estimate,3000000);assert.equal(r.d.rangeLow,2900000);assert.equal(r.d.rangeHigh,3100000);assert.equal(r.d.askGap,500000);
 const html=A.report({reference_code:'RE0002',title:'fixture'},m,r,'id','date');assert.ok(html.includes('אומדן שווי'));
 m.comparables[2].id=m.comparables[0].id;assert.equal(V.calculate(m).ready,false);m.comparables[2].id='other';m.comparables[2].adjustments.floor.pct=36;assert.equal(V.calculate(m).ready,false);
});
test('pilot calculations deny members before a database read',async()=>{
 let queried=false;const db=async()=>{queried=true;throw Error('unexpected query')};
 for(const mode of ['income','valuation'])await assert.rejects(A.evaluate(db,'test',{model:{mode}},false),e=>e.status===403);
 assert.equal(queried,false);
});
test('saved versions can be reopened only through matching asset and pilot access',async()=>{
 const id='00000000-0000-4000-8000-000000000001',rid='00000000-0000-4000-8000-000000000002';
 const stored={mode:'income',data:{askingPrice:1000}};
 const db=async(q,a)=>{if(q.includes('estate_versions'))return {rows:[{payload:{kind:'asset',archived:false,rev:2}}]};if(q.includes('zero_reports')){assert.deepEqual(a,[rid,id]);return {rows:[{model:stored,mode:'income',asset_rev:1,created_at:'2026-12-28'}]}}throw Error(q)};
 const old=await A.savedInput(db,id,rid,true);assert.equal(old.current,false);assert.deepEqual(old.model,stored);
 await assert.rejects(A.savedInput(db,id,rid,false),e=>e.status===404);
});
test('manual adjustment appears in saved report without changing original rate',()=>{
 const m=model();m.recommendations={costs:{sale:{rate:5000,source:'synthetic original'}},mix:[]};m.costs.sale.rate=4000;
 const r=Z.calculate(m);assert.equal(r.ready,true);assert.equal(m.recommendations.costs.sale.rate,5000);
 const html=A.report({reference_code:'RE0001',title:'fixture',rev:1,payload:{}},m,r,'id','גרסה 2');assert.ok(html.includes('שינויים מהנתונים המוצעים'));assert.ok(html.includes('synthetic original'));assert.ok(html.includes('גרסה 2'));
});
test('custom host is opt-in and OAuth callback bound to exact approved host',()=>{
 const O=require('./canonical-origin.cjs');
 assert.equal(O.callback('matrix-bsd.onrender.com',{}),'https://matrix-bsd.onrender.com/api/drive/callback');
 assert.throws(()=>O.callback('matrix.bsd-bbi.co.il',{}));
 const env={MATRIX_CANONICAL_ORIGIN:'https://matrix.bsd-bbi.co.il'};
 assert.equal(O.callback('matrix.bsd-bbi.co.il',env),'https://matrix.bsd-bbi.co.il/api/drive/callback');
 assert.equal(O.callback('matrix-bsd.onrender.com',env),'https://matrix-bsd.onrender.com/api/drive/callback');
 for(const h of ['evil.example','matrix.bsd-bbi.co.il.example','matrix.bsd-bbi.co.il:443','matrix.bsd-bbi.co.il/path'])assert.throws(()=>O.callback(h,env));
 assert.throws(()=>O.configured({MATRIX_CANONICAL_ORIGIN:'https://evil.example'}));
});
test('strengthening distinct from demolition: no charge to rebuild preserved area, include extensions and reinforcement',()=>{
 const R=require('./public/original/js/estate-renewal.js'),S=require('./engines/strengthening.cjs');
 const m={mode:'strengthen',checked:true,rates:{},mix:[]};
 for(const [,group] of R.fields)for(const k of Object.keys(group))m[k]=R.strings.includes(k)?'synthetic evidence':0;
 Object.assign(m,{date:'2026-12-28',plot:1000,limit:4,main:1000,service:300,below:0,outLimit:100,oldBuildings:1,old:2,returns:2,buildings:1,total:4,months:12,work:12,vat:18});
 m.mix=[{type:'owner',label:'retained',count:2,area:70,extra:15,service:0,balcony:0,roof:0,garden:0},{type:'sale',label:'new sale',count:2,area:100,service:0,balcony:0,roof:0,garden:0,price:20000,outPrice:0}];
 for(const [,entries] of R.costs)for(const [k] of entries)m.rates[k]=0;
 m.rates.sale=6000;m.rates.owner=6000;m.rates.strength=500000;
 const p={market:'IL',currency:'ILS',type:'renewal',subtype:'strengthen',block:'1234',parcel:'1',renewal:m};
 const r=S.calculate(p);assert.deepEqual(r.errors,[]);assert.deepEqual(r.sources,[]);assert.equal(r.ready,true);
 assert.equal(r.d.retainedArea,140);assert.equal(r.d.extensionArea,30);assert.equal(r.d.direct,1880000);assert.equal(r.d.gross,4000000);
 m.demolition=140;assert.equal(S.calculate(p).ready,false);
});
test('central strength model budgets only new extension, retains total planning footprint, distinct verified reinforcement',()=>{
 const m=model('renewal');m.mode='strengthen';m.data.demolition=0;m.data.retainedCore=45;m.data.retainedBelow=0;m.data.rentMonths=0;m.data.families=0;m.strengthPlanningScope='total_including_retained';
 m.mix[1].existingArea=70;m.mix[1].source='synthetic signed retained area';m.costs.strength={qty:1,rate:400000,source:'synthetic engineering quote'};
 const r=Z.calculate(m);assert.deepEqual(r.errors,[]);assert.equal(r.d.retainedArea,140);assert.equal(r.d.ownerExtension,60);assert.equal(r.d.ownerArea,200);assert.equal(r.d.above,1245);assert.equal(r.lines.find(x=>x.key==='owner').amount,300000);assert.equal(r.lines.find(x=>x.key==='strength').amount,400000);assert.equal(r.d.net,10500000);
 assert.equal(r.d.direct,5820000);
 m.consideration={status:'additional',cash:100000,extraCosts:0,source:'synthetic contract',units:[{index:0,count:1}]};
 const after=Z.calculate(m);assert.equal(after.ready,true);assert.equal(after.d.direct,r.d.direct);assert.equal(after.consideration.after.lostNet,1050000);
 m.data.limitAbove=1244;assert.equal(Z.calculate(m).ready,false);m.data.limitAbove=1500;
 for(const change of [x=>delete x.mix[1].existingArea,x=>x.mix[1].existingArea=101,x=>delete x.data.retainedCore,x=>delete x.data.retainedBelow,x=>x.data.demolition=1,x=>x.costs.strength.rate=0,x=>delete x.costs.strength.source,x=>x.strengthPlanningScope='new only']){
  const copy=structuredClone(m);change(copy);assert.equal(Z.calculate(copy).ready,false);
 }
 const html=A.report({reference_code:'RE0001',title:'fixture',rev:1,payload:{}},m,after,'id','גרסה 2');assert.ok(html.includes('חיזוק והרחבה ללא הריסה'));assert.ok(html.includes('הפרדת שטחים בחיזוק'));
});
test('documented net marketing, selected finance base, and separate guarantee denominator',()=>{
 const m=model();m.marketingRevenueBasis='net';m.financeMode='selected_rates';m.financeCostKeys=['sale','marketing'];m.financeBaseSource='synthetic bank allocation';m.data.financePct=8;m.data.securityPct=1;m.data.securityBase=2000000;m.data.guaranteePct=1;
 const r=Z.calculate(m);assert.deepEqual(r.errors,[]);assert.equal(r.lines.find(x=>x.key==='marketing').amount,105000);assert.equal(r.d.financeBase,5105000);assert.equal(r.d.finance,408400);assert.equal(r.d.guarantees,146000);
 assert.equal(r.consideration.maximumAdditionalCash,null);
 m.consideration={status:'additional',cash:100000,extraCosts:10000,source:'synthetic',financeAdditional:true,units:[{index:0,count:1}]};
 const q=Z.calculate(m);assert.deepEqual(q.errors,[]);assert.equal(q.consideration.after.lostNet,1050000);assert.equal(q.consideration.after.variableReduction,23940);assert.equal(q.consideration.after.cost,q.d.cost+118800-23940);
 m.consideration.financeAdditional=false;assert.equal(Z.calculate(m).consideration.after.cost,q.d.cost+110000-23940);
 delete m.consideration.financeAdditional;assert.equal(Z.calculate(m).ready,false);
 delete m.consideration;m.financeCostKeys=['sale','sale'];assert.equal(Z.calculate(m).ready,false);
});
test('strengthen is admin pilot and cannot be used as demolition or unrelated asset',async()=>{
 let queried=false;await assert.rejects(A.evaluate(async()=>{queried=true;throw Error('unexpected query')},'asset',{model:{mode:'strengthen'}},false),e=>e.status===403);assert.equal(queried,false);
 const db=async()=>({rows:[{payload:{kind:'asset',archived:false,rev:1,payload:{currency:'ILS',market:'IL',type:'renewal',subtype:'strengthen'}}}]});
 await assert.rejects(A.evaluate(db,'00000000-0000-4000-8000-000000000001',{rev:1,model:{mode:'renewal'}},true),e=>e.status===422);
});
test('benchmark gate refuses incomplete sources, mismatched dates/scopes and report-derived inputs',()=>{
 const B=require('./engines/benchmark.cjs'),m=model(),r=Z.calculate(m);
 const identity={assetKey:'synthetic-123',mode:m.mode,valuationDate:'2026-12-28',scopeId:'synthetic-proposal-v3',considerationBasis:'before'};
 const reference={...identity,sourceId:'synthetic-appraisal',locator:'p1',precision:1,outputs:{net:r.d.net,cost:r.d.cost,profit:r.d.profit}};
 const provenance={};const source={sourceId:'synthetic-independent-contract',locator:'schedule',sourceDate:'2026-12-27',validAsOf:'2026-12-28',basis:'synthetic validated inputs',independence:'independent_input'};
 for(const p of ['scope',...Object.keys(m.data).map(k=>'data.'+k),...m.mix.map((_,i)=>'mix.'+i),...r.lines.map(x=>'costs.'+x.key)])provenance[p]={...source};
 assert.equal(B.compare({identity,reference,model:m,provenance}).status,'matches_report_precision');
 const missing=structuredClone(provenance);delete missing['costs.sale'];
 assert.equal(B.compare({identity,reference,model:m,provenance:missing}).status,'incomplete');
 assert.equal(B.compare({identity,reference:{...reference,valuationDate:'2026-12-27'},model:m,provenance}).status,'incomplete');
 provenance['mix.0'].sourceId=reference.sourceId;
 assert.equal(B.compare({identity,reference,model:m,provenance}).status,'incomplete');
 provenance['mix.0'].sourceId=source.sourceId;
 const changed=structuredClone(m);changed.mix[0].rate=12500;
 assert.equal(B.compare({identity,reference,model:changed,provenance}).status,'different');
});
test('legal fee opt-in: developer residential sales only, net/gross and credits; advance included once',()=>{
 const m=model();m.mix.push({kind:'commercial',count:1,label:'synthetic shop',area:50,outside:0,priceMode:'unit',rate:1200000,tax:'gross'});m.costs.commercial.rate=5000;
 m.costs.legal={qty:1,rate:9000};const fixed=Z.calculate(m);assert.deepEqual(fixed.errors,[]);assert.equal(fixed.lines.find(x=>x.key==='legal').amount,9000);
 m.costs.legal={qty:999,calculation:'percent_residential_sales',rate:2,revenueBasis:'gross',buyerPayments:12000,advancePaid:50000,includeInKind:true,source:'synthetic contract and payment records'};
 const r=Z.calculate(m);assert.deepEqual(r.errors,[]);const x=r.lines.find(x=>x.key==='legal');
 assert.equal(r.d.residentialGross,12600000);assert.equal(r.d.gross,13800000);assert.equal(x.legalFee.contractFee,252000);assert.equal(x.amount,240000);assert.equal(x.legalFee.remaining,190000);assert.equal(r.d.cost,fixed.d.cost-9000+240000);
 m.costs.legal.revenueBasis='net';const q=Z.calculate(m);assert.equal(q.ready,true);assert.equal(q.lines.find(x=>x.key==='legal').amount,198000);
 const html=A.report({reference_code:'RE0001',title:'fixture',rev:1,payload:{}},m,q,'id','גרסה 2');assert.ok(html.includes('פירוט שכר טרחה משפטי תלוי מכר'));assert.ok(html.includes('מקדמות שכבר שולמו'));
});
test('legal fee reprices with sales and financing, keeps credit fixed; sqm sensitivity excludes unit-price sales',()=>{
 const m=model();m.costs.legal={calculation:'percent_residential_sales',rate:2,revenueBasis:'gross',buyerPayments:12000,advancePaid:50000,includeInKind:true,source:'synthetic contract'};
 m.financeMode='selected_rates';m.financeCostKeys=['sale','legal'];m.financeBaseSource='synthetic allocation';Object.assign(m.data,{financePct:10,securityPct:0,securityBase:0,guaranteePct:0});
 const r=Z.calculate(m);assert.deepEqual(r.errors,[]);assert.equal(r.d.financeBase,5240000);
 const up=r.sensitivity.find(x=>x.sales===5&&x.cost===0);assert.equal(up.total-r.d.cost,6300+12600+1260);
 const sqm=r.sensitivity.find(x=>x.delta===500);assert.equal(sqm.total-r.d.cost,5500+11000+1100);
 m.mix[0].priceMode='unit';m.mix[0].rate=1260000;const unit=Z.calculate(m);assert.equal(unit.ready,true);assert.ok(!unit.sensitivity.some(x=>x.delta!==undefined));
});
test('legal fee treatment of in-kind consideration must be explicit; retained project cost never double counts advance',()=>{
 const m=model();m.costs.legal={calculation:'percent_residential_sales',rate:2,revenueBasis:'net',buyerPayments:10000,advancePaid:40000,includeInKind:true,source:'synthetic contract'};
 m.consideration={status:'additional',cash:0,extraCosts:0,source:'synthetic consideration',units:[{index:0,count:3}]};
 const included=Z.calculate(m);assert.deepEqual(included.errors,[]);assert.equal(included.consideration.after.variableReduction,37800);
 m.costs.legal.includeInKind=false;const excluded=Z.calculate(m);assert.equal(excluded.ready,true);assert.equal(excluded.consideration.after.variableReduction,37800+63000);
 m.consideration.units[0].count=10;const all=Z.calculate(m);assert.equal(all.ready,true);assert.equal(all.consideration.after.variableReduction,126000+160000); // 40k paid stays in cost
});
test('legal fee rejects missing bases, invalid credit, nonconfirmed payer, and invalid calculations',()=>{
 const m=model(),good={calculation:'percent_residential_sales',rate:2,revenueBasis:'net',buyerPayments:10000,advancePaid:40000,includeInKind:true,source:'synthetic contract'};
 for(const mutate of [x=>delete x.revenueBasis,x=>delete x.includeInKind,x=>delete x.source,x=>x.rate=101,x=>delete x.advancePaid,x=>x.buyerPayments=200000,x=>x.payer='unknown',x=>x.payer='seller',x=>x.calculation='junk']){m.costs.legal=structuredClone(good);mutate(m.costs.legal);assert.equal(Z.calculate(m).ready,false)}
 m.costs.legal={...good,payer:'seller',advancePaid:0};const r=Z.calculate(m);assert.equal(r.ready,true);assert.equal(r.lines.find(x=>x.key==='legal').amount,0);assert.equal(r.sensitivity.find(x=>x.sales===5&&x.cost===0).total-r.d.cost,6300);
});
test('legal fee configuration survives version snapshots and benchmark requires independent payment evidence',async()=>{
 const m=model();m.costs.legal={calculation:'percent_residential_sales',rate:2,revenueBasis:'net',buyerPayments:10000,advancePaid:40000,includeInKind:true,source:'synthetic contract'};
 const r=Z.calculate(m),snapshot=JSON.parse(JSON.stringify(m));assert.deepEqual(Z.calculate(snapshot),r);
 const id='00000000-0000-4000-8000-000000000001',rid='00000000-0000-4000-8000-000000000002';
 const db=async(q)=>q.includes('estate_versions')?{rows:[{payload:{kind:'asset',archived:false,rev:2}}]}:{rows:[{model:snapshot,asset_rev:1,created_at:'2026-12-28',mode:'new_build'}]};
 const reopened=await A.savedInput(db,id,rid,true);assert.deepEqual(reopened.model.costs.legal,m.costs.legal);
 const B=require('./engines/benchmark.cjs'),identity={assetKey:'synthetic-123',mode:m.mode,valuationDate:'2026-12-28',scopeId:'synthetic',considerationBasis:'before'},reference={...identity,sourceId:'synthetic-appraisal',locator:'p1',precision:1,outputs:{net:r.d.net,cost:r.d.cost,profit:r.d.profit}},provenance={};
 const source={sourceId:'synthetic-independent-contract',locator:'schedule',sourceDate:'2026-12-27',validAsOf:'2026-12-28',basis:'synthetic evidence',independence:'independent_input'};
 for(const p of ['scope',...Object.keys(m.data).map(k=>'data.'+k),...m.mix.map((_,i)=>'mix.'+i),...r.lines.map(x=>'costs.'+x.key)])provenance[p]={...source};
 const incomplete=B.compare({identity,reference,model:m,provenance});assert.equal(incomplete.status,'incomplete');assert.ok(incomplete.missing.includes('costs.legal.advancePaid'));assert.ok(incomplete.missing.includes('costs.legal.buyerPayments'));
 provenance['costs.legal.advancePaid']=source;provenance['costs.legal.buyerPayments']=source;
 assert.equal(B.compare({identity,reference,model:m,provenance}).status,'matches_report_precision');
});
