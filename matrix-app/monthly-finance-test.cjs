'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const Z=require('./engines/zero.cjs'),F=require('./engines/monthly-finance.cjs'),M=require('./engines/money.cjs');
function row(v={}){return {revenue:0,cost:0,equity:0,draw:0,repay:0,fees:0,guarantees:0,...v}}
function plan(basis='average'){return {costExcludesFinance:true,source:'Synthetic financing terms, 2026-01-01',interestBasis:basis,annualRate:12,bankFees:10,guaranteeMode:'separate',guarantees:5,facilityLimit:5000,rows:[row({cost:1000,equity:600,draw:500,fees:10,guarantees:5}),row({revenue:1700,repay:500})]}}
const context={months:2,revenue:1700,cost:1000,equity:600,source:'Synthetic loan offer'};
test('monthly financing exact principal/interest/fee/guarantee reconciliation across opening, average, closing',()=>{
 for(const [basis,a,b] of [['opening',0,5],['average',2.5,2.5],['closing',5,0]]){
 const r=F.calculate(plan(basis),context);assert.deepEqual(r.errors,[]);assert.equal(r.ready,true);assert.equal(r.summary.interestTotal,5);assert.equal(r.summary.finance,15);assert.equal(r.summary.guarantees,5);assert.equal(r.summary.peakDebt,500);assert.equal(r.summary.endingCash,1280);assert.equal(r.summary.endingDebt,0);assert.equal(r.flow[0].interest,a);assert.equal(r.flow[1].interest,b);assert.equal(r.flow[0].closingCash,85-a);assert.equal(r.flow[1].closingDebt,0);
 }
});
test('missing or unreconciled amounts are errors, not guesses',()=>{
 for(const change of [p=>delete p.costExcludesFinance,p=>delete p.rows[0].equity,p=>p.rows.pop(),p=>p.rows[1].revenue=1699.99,p=>p.rows[0].cost=999.99,p=>p.rows[0].equity=599.99,p=>p.rows[0].fees=9.99,p=>p.rows[0].guarantees=4.99,p=>p.rows[1].repay=499.99,p=>p.rows[1].repay=501,p=>p.rows[0].draw=1,p=>p.rows[0].repay=1,p=>p.facilityLimit=499.99,p=>p.rows[0].fees=10.001,p=>p.annualRate='',p=>p.source='',p=>p.interestBasis='guessed',p=>p.guaranteeMode='included']){
 const p=plan();change(p);const r=F.calculate(p,context);assert.equal(r.ready,false);assert.equal(r.summary,null);assert.deepEqual(r.flow,[]);
 }
});
test('included guarantees may not be paid twice',()=>{
 const p=plan();p.guaranteeMode='included';p.guarantees=0;p.rows[0].guarantees=0;p.bankFees=15;p.rows[0].fees=15;
 const r=F.calculate(p,context);assert.equal(r.ready,true);assert.equal(r.summary.finance,20);assert.equal(r.summary.guarantees,0);assert.equal(r.summary.endingCash,1280);
});
test('fractional annual rate rounds monthly interest to exact cents',()=>{
 const p=plan();p.annualRate=7.123;p.rows[0].draw=500.03;p.rows[1].repay=500.03;
 const r=F.calculate(p,context);assert.equal(r.ready,true);assert.equal(r.flow[0].interest,1.48);assert.equal(r.flow[1].interest,1.48);assert.equal(r.summary.interestTotal,2.96);assert.equal(r.summary.endingCash,1282.04);
});
function model(){
 const m={mode:'new_build',data:{months:2,vat:20,demolition:0,totalHomes:1,core:0,basement:0,yard:0,plot:1000,limitHomes:1,limitAbove:100,limitBelow:0,equity:600,finance:0,guarantees:0},mix:[{kind:'sale',count:1,label:'fixture',area:100,outside:0,priceMode:'unit',rate:2040,tax:'gross'}],sources:{planning:'fixture plan date',prices:'fixture market date',costSource:'fixture budget date',taxSource:'fixture tax date',financeSource:'fixture terms date'},costs:{}};
 for(const [,rows] of Z.rowsFor(m.mode))for(const [k] of rows)m.costs[k]={qty:0,rate:0};
 m.costs.sale.rate=10;return m;
}
test('canonical monthly report baseline and profit, no legacy duplicate, consideration reforecast required',()=>{
 const m=model();m.financeMode='monthly';m.monthlyFinance=plan();m.consideration={status:'additional',cash:100,extraCosts:0,source:'fixture'};
 const r=Z.calculate(m);assert.deepEqual(r.errors,[]);assert.equal(r.ready,true);assert.equal(r.d.net,1700);assert.equal(r.d.cost,1020);assert.equal(r.d.profit,680);assert.equal(r.monthlyFlow.length,2);assert.equal(r.d.monthlyFunding.interestTotal,5);assert.equal(r.consideration.after,null);assert.equal(r.consideration.maximumAdditionalCash,null);assert.ok(r.stress.allCosts.every(x=>x.monthlyFundingPolicy==='budget_scaled'));
 m.data.finance=1;assert.equal(Z.calculate(m).ready,false);
 m.data.finance=0;m.monthlyFinance.rows[0].cost+=1;const invalid=Z.calculate(m);assert.equal(invalid.ready,false);assert.equal(Number.isFinite(invalid.d.profit),false);assert.deepEqual(invalid.monthlyFlow,[]);
});
test('separate all-cost and direct construction stress grids, dependent reserve and marketing recalculate',()=>{
 const m=model();m.costs.land={qty:1,rate:200};m.costs.contingency.rate=5;m.costs.marketing.rate=2;
 const r=Z.calculate(m);assert.deepEqual(r.errors,[]);assert.equal(r.stress.allCosts.length,9);assert.equal(r.stress.directConstruction.length,9);
 for(const grid of Object.values(r.stress)){const base=grid.find(x=>x.sales===0&&x.cost===0);assert.equal(base.total,r.d.cost);assert.equal(base.profit,r.d.profit)}
 const all=r.stress.allCosts.find(x=>x.sales===-10&&x.cost===10),direct=r.stress.directConstruction.find(x=>x.sales===-10&&x.cost===10);
 assert.equal(all.net,1530);assert.equal(direct.net,1530);
 // 1000 direct + 50 reserve + 200 land + 36.72 marketing + 105 direct-dependent shock
 assert.equal(direct.total,1391.72);assert.equal(all.total,M.ratio([1286.72,110],100));assert.ok(all.total>direct.total);
});
