'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),Z=require('./engines/zero.cjs');
function fixture(){
 const mode='new_build',m={mode,data:{months:12,vat:20,totalHomes:2,demolition:0,core:20,basement:20,yard:50,finance:0,guarantees:0,equity:0},mix:[{kind:'sale',label:'fixture',count:2,area:100,outside:10,priceMode:'unit',rate:1200000,tax:'gross'}],sources:{planning:'fixture date',prices:'fixture date',costSource:'fixture date',taxSource:'fixture date',financeSource:'fixture date'},costs:{}};
 for(const [,rows] of Z.rowsFor(mode))for(const [k] of rows)m.costs[k]={qty:0,rate:0};
 const c=(id,key,qty,rate,unit='m2')=>({id,key,label:id,qty,rate,unit,source:'fictional dated plan'});
 const components=[c('primary','sale',180,3000),c('shelter','sale',10,3500),c('core','core',25,1000),c('balcony','balcony',20,500),c('basement','basement',20,1000),c('yard','yard',50,100)];
 const keys=Z.rowsFor(mode).filter(([g])=>g==='בנייה ישירה').flatMap(([,rows])=>rows.map(x=>x[0]));
 m.constructionCostSchedule={source:'synthetic scope',sourceDate:'2025-01-01',scopeNote:'cost area separate from sales area',nonOverlapConfirmed:true,components,excluded:keys.filter(k=>!components.some(x=>x.key===k)).map(key=>({key,reason:'explicit synthetic non-applicability'})),totals:{developerEnclosed:190,ownerEnclosed:0,serviceAbove:25,commercialEnclosed:0,coveredAbove:215,ordinaryBalcony:20,roofTerrace:0,basement:20,pilotis:0,yard:50}};
 return m;
}
test('separate documented cost quantity and mixed sale area do not overwrite one another',()=>{
 const m=fixture(),r=Z.calculate(m);assert.deepEqual(r.errors,[]);assert.equal(r.ready,true);assert.equal(r.d.saleArea,200);assert.equal(r.d.gross,2400000);assert.equal(r.d.net,2000000);assert.equal(r.d.direct,635000);assert.equal(r.d.constructionScope.totals.developerEnclosed,190);
 const line=r.lines.find(x=>x.key==='sale');assert.equal(line.amount,575000);assert.equal(line.constructionComponents.length,2);assert.equal(line.constructionComponents[1].amount,35000);assert.equal(r.d.profit,1365000);assert.equal(r.stress.directConstruction.find(x=>x.sales===0&&x.cost===0).total,r.d.cost);
});
test('reject duplicated, missing, mismatched, stale legacy, unconfirmed or invalid area quantities',()=>{
 for(const f of [m=>m.constructionCostSchedule.components.push(m.constructionCostSchedule.components[0]),m=>m.constructionCostSchedule.totals.coveredAbove=216,m=>m.constructionCostSchedule.excluded.pop(),m=>m.constructionCostSchedule.components[0].unit='lump',m=>m.constructionCostSchedule.components[0].qty=180.001,m=>m.constructionCostSchedule.nonOverlapConfirmed=false,m=>m.costs.sale.rate=3000,m=>m.constructionCostSchedule.sourceDate='2025-02-31',m=>m.constructionCostSchedule.components[0].source='',m=>m.constructionCostSchedule.excluded.push({key:'sale',reason:'duplicate'})]){
 const m=fixture();f(m);const r=Z.calculate(m);assert.equal(r.ready,false);assert.ok(r.errors.some(e=>e.startsWith('כתב כמויות נפרד:')));
 }
});
test('existing default cost path remains unaffected when no schedule provided',()=>{
 const m=fixture();delete m.constructionCostSchedule;m.costs.sale.rate=3000;m.costs.core.rate=1000;m.costs.balcony.rate=500;m.costs.basement.rate=1000;m.costs.yard.rate=100;
 const r=Z.calculate(m);assert.equal(r.ready,true);assert.equal(r.d.direct,655000);assert.equal(r.d.saleArea,200);assert.equal(r.d.constructionScope,undefined);
});
