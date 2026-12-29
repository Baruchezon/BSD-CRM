'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const Z=require('./engines/zero.cjs'),M=require('./engines/money.cjs'),C=require('./engines/consideration.cjs'),I=require('./engines/income.cjs');
const {model}=require('./zero-test.cjs');
test('exact decimal line rounding and strict 18% boundary down/up to agorot',()=>{
 assert.equal(M.money(10.075),10.08);assert.equal(M.money(-10.075),-10.08);
 assert.equal(M.ratio([3,1.005]),3.02);assert.equal(M.productsSum([[2,1.001],[1,.003]]),2.01);
 const result=C.screen(100,84.75);assert.equal(result.status,'below');assert.equal(result.maxCostAtTarget,84.74);assert.equal(result.requiredNetAtCurrentCost,100.01);assert.equal(result.headroom,-.01);
 assert.equal(C.screen(100,84.74).status,'meets_arithmetic');
 assert.equal(M.maxCash(100,80,18,1.1),4.31);
 assert.equal(C.screen(100,M.sum([80,M.ratio([4.31,1.1])])).status,'meets_arithmetic');
 assert.equal(C.screen(100,M.sum([80,M.ratio([4.32,1.1])])).status,'below');
});
test('seller-paid marketing does not become a phantom saving or cost in sensitivity, including in-kind purchase',()=>{
 const m=model();m.costs.marketing={rate:1,payer:'seller',source:'synthetic seller-pays-contract'};
 const r=Z.calculate(m);assert.equal(r.ready,true);assert.equal(r.lines.find(x=>x.key==='marketing').amount,0);
 assert.equal(r.sensitivity.find(x=>x.sales===-10&&x.cost===0).total,r.d.cost);
 assert.equal(r.sensitivity.find(x=>x.delta===500).total,r.d.cost);
 m.consideration={status:'additional',cash:'0',extraCosts:'0',source:'synthetic purchase allocation',units:[{index:0,count:1}]};
 const after=Z.calculate(m);assert.equal(after.ready,true);assert.equal(after.consideration.after.variableReduction,0);assert.equal(after.consideration.after.cost,r.d.cost);assert.equal(after.consideration.after.net,9450000);
 m.financeMode='selected_rates';m.financeCostKeys=['sale','marketing'];m.financeBaseSource='synthetic financing source';Object.assign(m.data,{financePct:8,securityPct:1,securityBase:2000000,guaranteePct:1});m.consideration.financeAdditional=true;
 const financed=Z.calculate(m);assert.deepEqual(financed.errors,[]);assert.equal(financed.consideration.after.variableReduction,12600); // only guarantee reduction
});
test('quarter allocations reconcile exact revenue, expenses and final profit with uneven percentages',()=>{
 const m=model();m.costs.other={qty:1,rate:.01};m.mix[0].rate='12000.013';m.flow=[{cost:33.33,revenue:10},{cost:33.33,revenue:13.3},{cost:33.34,revenue:33.33},{cost:0,revenue:43.37}];
 const r=Z.calculate(m);assert.deepEqual(r.errors,[]);assert.equal(M.sum(r.flow.map(q=>q.spend)),r.d.cost);assert.equal(M.sum(r.flow.map(q=>q.income)),r.d.net);assert.equal(r.flow.at(-1).cumulative,r.d.profit);
 assert.equal(r.d.peakFunding,Math.max(0,...r.flow.map(q=>-q.cumulative)));
});
test('gross, net and evidenced exempt incomes do not tax owners or exempt proceeds; explicit development tax bases and no double rounding',()=>{
 const m=model('renewal'),res=m.mix[0];res.priceMode='unit';res.rate=1200000;res.tax='gross';
 m.mix.push({kind:'commercial',label:'synthetic commercial',count:1,area:50,outside:0,priceMode:'unit',rate:1000000,tax:'net'},{kind:'extra',label:'synthetic expressly exempt sale',count:1,area:0,outside:0,priceMode:'unit',rate:50000,tax:'exempt',source:'synthetic tax basis'});
 m.costs.commercial.rate=5000;
 m.costs.better={qty:123456.78,rate:50,source:'synthetic legal tax basis'};
 m.costs.purchase={qty:123456.78,rate:5,source:'synthetic legal tax basis'};
 m.costs.exchangeVAT={qty:0,rate:0,source:'synthetic assumption no charge, not law'};
 const r=Z.calculate(m);assert.deepEqual(r.errors,[]);
 assert.equal(r.d.gross,13250000);assert.equal(r.d.net,11050000);assert.equal(r.d.vatAmount,2200000);
 assert.equal(r.lines.find(x=>x.key==='better').amount,61728.39);assert.equal(r.lines.find(x=>x.key==='purchase').amount,6172.84);assert.equal(r.mix[1].gross,0);assert.equal(r.lines.find(x=>x.key==='owner').amount,1000000);
 assert.equal(r.d.profit,M.sum([r.d.net,-r.d.cost]));
 m.mix.at(-1).source='';assert.equal(Z.calculate(m).ready,false);
});
test('rejects explicit malformed unknown values and planning/period conflicts instead of silently converting to zero',()=>{
 for(const mutate of [m=>m.data.workMonths=13,m=>m.data.workMonths=0,m=>m.data.plot=0,m=>m.data.yard=1001,m=>m.data.limitHomes=-1,m=>m.data.limitAbove='junk',m=>m.data.buildingCount=0,m=>m.financeMode='junk',m=>m.mix[0].priceMode='bogus',m=>m.costs.other.rate=-100,m=>m.costs.other.qty=null,m=>m.consideration={status:'additional',source:'synthetic',cash:true,extraCosts:0},m=>m.consideration={status:'additional',source:'synthetic',cash:0,extraCosts:0,units:'not an array'}]){const m=model();mutate(m);assert.equal(Z.calculate(m).ready,false)}
 const m=model();m.costs.appraisal={rate:50,autoBasis:'appraisalUnits'};assert.equal(Z.calculate(m).ready,false);m.data.buildingCount=1;assert.equal(Z.calculate(m).ready,true);
});
test('benchmark cannot accept selected finance or marketing basis without independent evidence',()=>{
 const B=require('./engines/benchmark.cjs'),m=model();
 m.financeMode='selected_rates';m.financeCostKeys=['sale','marketing'];m.financeBaseSource='synthetic financing';Object.assign(m.data,{financePct:8,securityPct:1,securityBase:2000000,guaranteePct:1});m.marketingRevenueBasis='net';
 const r=Z.calculate(m),identity={assetKey:'synth-123',mode:'new_build',valuationDate:'2026-12-28',scopeId:'synthetic',considerationBasis:'before'},reference={...identity,sourceId:'synthetic-report',locator:'p1',precision:.01,outputs:{net:r.d.net,cost:r.d.cost,profit:r.d.profit}},source={sourceId:'synthetic-evidence',locator:'p1',sourceDate:'2026-12-27',validAsOf:'2026-12-28',basis:'synthetic sources',independence:'independent_input'},provenance={};
 for(const p of ['scope',...Object.keys(m.data).map(k=>'data.'+k),...m.mix.map((_,i)=>'mix.'+i),...r.lines.map(x=>'costs.'+x.key)])provenance[p]={...source};
 const incomplete=B.compare({identity,reference,model:m,provenance});assert.equal(incomplete.status,'incomplete');assert.deepEqual(incomplete.missing,['financeBase','marketingRevenueBasis']);
 provenance.financeBase=source;provenance.marketingRevenueBasis=source;assert.equal(B.compare({identity,reference,model:m,provenance}).status,'matches_report_precision');
});
test('income ceiling is conservative to an agora; annual cash uses exact roll-up and invalid debt is rejected',()=>{
 const m={mode:'income',propertyKind:'residential',data:{askingPrice:100,purchaseTax:0,closingFees:0,initialCapex:0,otherAnnualIncome:0,annualOperating:0,annualReserve:0,actualCollected:1,targetYield:18},rentRoll:[{label:'synth',count:1,leased:1,area:10,monthlyRent:.1,source:'synthetic',expiry:'2027-12-31'}],sources:{purchase:'synthetic',leases:'synthetic',operating:'synthetic'},rightsStatus:'unknown'};
 const r=I.calculate(m);assert.equal(r.ready,true);assert.equal(r.d.targetMaxPrice,5.55);assert.ok(100*r.d.cashAfterReserve/r.d.targetMaxPrice>=18);assert.ok(100*r.d.cashAfterReserve/(r.d.targetMaxPrice+.01)<18);
 m.data.loanAmount=0;m.data.annualDebtService=1;assert.equal(I.calculate(m).ready,false);
});
test('valuation keeps full comparable precision until total value and rejects booleans masquerading as numbers',()=>{
 const V=require('./engines/valuation.cjs'),m=V.defaults();m.data={area:100,asOf:'2026-12-28',areaBasis:'synth',subjectSource:'synth'};
 m.comparables=[100,200,300].map((x,i)=>({id:'fixture-'+i,address:'fixture '+i,asOf:'2026-12-01',price:x,area:3,weight:1,areaBasis:'synth',source:'synthetic',closed:true,justification:'synthetic',adjustments:Object.fromEntries(Object.keys(V.adjustments).map(k=>[k,{pct:0,source:'synthetic'}]))}));
 const r=V.calculate(m);assert.equal(r.ready,true);assert.equal(r.d.estimatePerSqm,66.67);assert.equal(r.d.estimate,6666.67);assert.equal(r.d.rangeLow,3333.33);assert.equal(r.d.rangeHigh,10000);
 m.comparables[0].adjustments.floor.pct=true;assert.equal(V.calculate(m).ready,false);
});
