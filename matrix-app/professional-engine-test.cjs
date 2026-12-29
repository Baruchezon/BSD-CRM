'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),Z=require('./engines/zero.cjs'),P=require('./engines/professional-pricing.cjs'),I=require('./independent-input.cjs'),M=require('./engines/money.cjs');
const day='2026-12-29';
const area=(x={})=>({interior:100,exterior:[{kind:'balcony',area:10},{kind:'garden',area:50}],mamadIncluded:true,areaBasis:'architect permit comparable basis A',areaSource:'fixture plan p1',...x});
const amenities=(extra={})=>({parking:{mode:'separate',quantity:1,grossUnitValue:100000,source:'fixture matching parking'},storage:{mode:'none',quantity:0,grossUnitValue:0,source:'fixture plan'},...extra});
const topics=['title','zoning','permit','drawings','rights','assetScope'];
function demo(){
 const m={mode:'new_build',data:{months:3,vat:20,demolition:0,totalHomes:1,core:0,basement:0,yard:50,plot:500,limitHomes:1,limitAbove:100,limitBelow:0,equity:300000,finance:0,guarantees:0},
 mix:[{unitId:'unit-1',kind:'garden',count:1,label:'fixture garden',area:100,outside:60,priceMode:'market',tax:'gross',pricing:{
  method:'closed_comparables',asOf:day,locationSource:'fixture map',priceSource:'fixture closed sales',
  floor:{mode:'fixed_gross',referenceFloor:0,amount:25000,source:'fixture matched floor pairs'},subject:{...area(),...amenities(),floor:1,elevator:true,kind:'garden'},
  comparables:[
   {id:'comp-a',status:'closed',armLength:true,date:'2026-11-10',source:'fixture closed contract A',address:'fixture 1',location:'fixture N',locationMatch:'same_micro_market',kind:'garden',...area(),...amenities(),floor:0,elevator:true,grossPrice:2500000,priceTaxBasis:'gross',weight:1},
   {id:'comp-b',status:'closed',armLength:true,date:'2026-12-10',source:'fixture closed contract B',address:'fixture 2',location:'fixture N',locationMatch:'same_micro_market',kind:'garden',...area(),...amenities(),floor:2,elevator:true,grossPrice:2550000,priceTaxBasis:'gross',weight:1}
 ]}}],sources:{planning:'fixture permit',prices:'fixture market date',costSource:'fixture budget date',taxSource:'fixture tax date',financeSource:'fixture terms date'},costs:{},marketingRevenueBasis:'net',financeMode:'monthly',
 professional:{schema:'professional-v1',asOf:day,location:'fixture N',projectType:'new_build_land',researchPreflight:{assetId:'fixture-asset',asOf:day,selectedType:'new_build_land',classificationBasis:'synthetic land construction',searches:['received','generated','official'].map(scope=>({scope,date:day,note:'synthetic inventory search'})),documents:topics.map(topic=>({id:'fixture-'+topic,topic,provenance:'official',grade:'approved_document',date:day,source:'fixture registry',locator:topic})),coverage:Object.fromEntries(topics.map(topic=>[topic,{status:'documented',documentIds:['fixture-'+topic],note:'fixture checked',impact:'fixture documented basis'}]))},planningReconciliation:{limitScope:'total_permitted',retainedAboveGross:0,retainedBelowGross:0,date:day,source:'fixture permit area schedule'},
 review:Object.fromEntries(['title','planning','unitProgram','costBasis','market','tax','finance'].map(k=>[k,{status:'source_documented',date:day,source:'fixture '+k,note:'synthetic document'}])),
 exteriorRules:{balcony:{firstM2:100,firstFactor:.5,marginalFactor:.5,source:'fixture balcony paired sales'},garden:{firstM2:40,firstFactor:.3,marginalFactor:.1,source:'fixture garden paired sales'},roof:{firstM2:30,firstFactor:.35,marginalFactor:.18,source:'fixture roof paired sales'}},
 financeForecast:{timingSource:'fixture milestone plan',costExcludesFinance:true,cashBasis:'net_recoverable_vat_excluded',terms:{status:'quoted',source:'fixture loan offer',asOf:day,facilityLimit:1500000,annualInterestPct:12,openingFeePct:1,unusedAnnualPct:1.2,guaranteeAnnualPct:1.2,monthlySupervisionFee:100,interestBasis:'average'},rows:[{month:1,directPct:60,otherPct:50,salesPct:0,equityPct:100,guaranteeExposurePct:0},{month:2,directPct:40,otherPct:50,salesPct:20,equityPct:0,guaranteeExposurePct:20},{month:3,directPct:0,otherPct:0,salesPct:80,equityPct:0,guaranteeExposurePct:0}]}
 },consideration:{status:'unknown'}};
 for(const [,rows] of Z.rowsFor(m.mode))for(const [k] of rows)m.costs[k]={qty:0,rate:0};
 m.costs.contingency.rate=5;m.costs.marketing.rate=2;
 const proof={status:'documented',source:'fixture verified budget',date:day,note:'explicit synthetic method'};
 for(const k of ['contingency','marketing'])m.costs[k].evidence=proof;
 for(const [k,v] of Object.entries(m.costs))if(!v.evidence)v.evidence={status:'not_applicable',source:'fixture scope',date:day,note:'synthetic zero line'};
 m.costs.architect={calculation:'percent_direct',rate:2.5,evidence:proof,source:proof.source};
 const scope=Z.rowsFor(m.mode).find(([g])=>g==='בנייה ישירה')[1].map(x=>x[0]);
 const components=[['gardenHome',100,8000],['balcony',10,2500],['yard',50,350]].map(([k,qty,rate])=>({id:k,label:k,key:k,qty,rate,unit:'m2',source:'fixture plan p1',rateBasis:{status:'quoted',source:'fixture contractor',asOf:day,location:'fixture N',type:k,vatBasis:'net_recoverable_vat_excluded'}}));
 m.constructionCostSchedule={source:'fixture drawings',sourceDate:day,scopeNote:'new direct areas, no overlapping work',nonOverlapConfirmed:true,components,excluded:scope.filter(k=>!components.some(c=>c.key===k)).map(key=>({key,reason:'not applicable in synthetic fixture'})),totals:{developerEnclosed:100,ownerEnclosed:0,serviceAbove:0,commercialEnclosed:0,coveredAbove:100,ordinaryBalcony:10,roofTerrace:0,basement:0,pilotis:0,yard:50}};
 return m;
}
test('professional comparables equivalent area incl tiered garden and one separate parking: exact price',()=>{
 const m=demo(),r=P.price(m.mix[0],m.professional,day);assert.deepEqual(r.errors,[]);assert.equal(r.subject.equivalent,118);assert.equal(r.rows[0].normalizedGross,2400000);assert.equal(r.rows[1].normalizedGross,2400000);assert.equal(r.grossUnitPrice,2525000);assert.equal(r.floorAdjustment,25000);
});
test('professional screen: gross VAT once, costs source-separated, all 16 scenarios reforecast and reconcile',()=>{
 const r=Z.calculate(demo());assert.deepEqual(r.errors,[]);assert.equal(r.ready,true);assert.equal(r.version,'3.0');assert.equal(r.d.gross,2525000);assert.equal(r.d.net,2104166.67);assert.equal(r.d.direct,842500);assert.equal(r.lines.find(x=>x.key==='architect').amount,21062.50);assert.equal(r.d.gardenOutsideArea,50);assert.equal(r.d.balconyArea,10);assert.equal(r.d.cost,M.sum([...r.lines.map(x=>x.amount),r.d.finance,r.d.guarantees]));assert.equal(r.d.profit,M.sum([r.d.net,-r.d.cost]));assert.equal(r.monthlyFlow.length,3);assert.equal(r.d.monthlyFunding.endingDebt,0);assert.ok(r.d.monthlyFunding.peakDebt>0);assert.equal(r.stress.directConstruction.length,16);
 const base=r.stress.directConstruction.find(x=>x.sales===0&&x.cost===0),high=r.stress.directConstruction.find(x=>x.sales===-10&&x.cost===10);assert.equal(base.total,r.d.cost);assert.equal(base.profit,r.d.profit);assert.equal(high.ready,true);assert.ok(high.finance!==base.finance);assert.ok(high.profit<base.profit);assert.equal(r.professional.independentVerification,false);assert.equal(r.d.onEquity,r.d.profit/300000*100);
});
test('invalid inputs fail closed instead of reverting legacy',()=>{
 for(const mutate of [
 m=>m.mix[0].pricing.comparables[0].status='asking',
 m=>m.mix[0].pricing.comparables[0]=null,
 m=>m.mix=[null],
 m=>m.constructionCostSchedule.components={},
 m=>m.professional.financeForecast.rows[0]=null,
 m=>m.mix[0].pricing.comparables[0].locationMatch='proxy',
 m=>m.mix[0].pricing.comparables[0].date='2024-01-01',
 m=>m.mix[0].pricing.comparables[0].priceTaxBasis='net',
 m=>m.mix[0].pricing.comparables[0].areaBasis='incompatible basis',
 m=>m.mix[0].pricing.comparables[0].kind='roof',
 m=>m.mix[0].pricing.comparables[0].id='comp-b',
 m=>m.mix[0].pricing.comparables[0].weight=2,
 m=>m.mix[0].pricing.subject.mamadIncluded=false,
 m=>m.mix[0].pricing.subject.parking.mode='embedded',
 m=>m.mix[0].pricing.subject.parking.grossUnitValue=0,
 m=>m.mix[0].rate=123,
 m=>m.mix[0].count=2,
 m=>m.professional.review.planning.status='missing',
 m=>delete m.constructionCostSchedule.components[0].rateBasis,
 m=>m.constructionCostSchedule.components[0].rateBasis.location='different region',
 m=>delete m.costs.architect.evidence,
 m=>m.monthlyFinance={},
 m=>m.data.finance=100,
 m=>m.professional.financeForecast.rows[0].directPct=50,
 m=>m.professional.financeForecast.rows[0].guaranteeExposurePct=99,
 m=>m.professional.financeForecast.terms.facilityLimit=1,
 m=>m.consideration={status:'additional',source:'fixture',cash:1,extraCosts:0}
 ]){const m=demo();mutate(m);const r=Z.calculate(m);assert.equal(r.ready,false,JSON.stringify(mutate.toString())+JSON.stringify(r.errors));assert.deepEqual(r.d,{});}
});
test('comparison sources nested in profile and contract date cannot evade provenance',()=>{
 const m=demo();m.mix[0].pricing.comparables[0].source='דוח אפס ישן';const r=I.validateModel({asset:{id:'x'},files:[],records:[]},m);assert.ok(r.errors.some(x=>x.reason==='comparison_only_text'));
 const metadata=demo();metadata.mix[0].plannedContractDate=day;metadata.mix[0].plannedContractSource='דוח אפס קודם';assert.ok(I.validateModel({asset:{id:'fixture-asset'},files:[],records:[]},metadata).errors.some(x=>x.reason==='comparison_only_text'));
 assert.ok(I.modelPaths(m).has('professional'));assert.ok(I.modelPaths(m).has('constructionCostSchedule'));assert.ok(I.modelPaths(m).has('mix.0.pricing'));
});
test('future/stale funding and assumptions',()=>{
 const m=demo();m.professional.financeForecast.terms.asOf='2027-01-01';assert.equal(Z.calculate(m).ready,false);const stale=demo();stale.professional.financeForecast.terms.asOf='2026-01-01';assert.equal(Z.calculate(stale).ready,false);stale.professional.financeForecast.terms.status='assumption';assert.equal(Z.calculate(stale).professional.status,'conditional_estimate');const q=demo();q.professional.review.tax.status='assumption';assert.equal(Z.calculate(q).professional.status,'conditional_estimate');
});
function addDirect(m,key,qty,rate){m.constructionCostSchedule.components.push({id:key,label:key,key,qty,rate,unit:'m2',source:'fixture permit p2',rateBasis:{status:'quoted',source:'fixture contractor',asOf:day,location:'fixture N',type:key,vatBasis:'net_recoverable_vat_excluded'}});m.constructionCostSchedule.excluded=m.constructionCostSchedule.excluded.filter(x=>x.key!==key);}
function extendCosts(m){for(const [,rows] of Z.rowsFor(m.mode))for(const [k] of rows)if(!m.costs[k])m.costs[k]={qty:0,rate:0,evidence:{status:'not_applicable',source:'fixture scope',date:day,note:'synthetic zero'}}}
test('distinct teardown acquisition vs owner replacement renewal',()=>{
 const m=demo();m.professional.projectType='teardown_acquisition';m.professional.researchPreflight.selectedType='teardown_acquisition';m.data.demolition=80;addDirect(m,'demolition',80,350);
 const acq=Z.calculate(m);assert.deepEqual(acq.errors,[]);assert.equal(acq.ready,true);assert.equal(acq.d.replacementCount,0);assert.equal(acq.d.direct,870500);assert.equal(acq.d.net,2104166.67);assert.equal(acq.lines.some(x=>x.key==='rent'),false);
 const r=demo();r.mode='renewal';r.professional.projectType='redevelopment_with_owner_replacement';r.professional.researchPreflight.selectedType='redevelopment_with_owner_replacement';r.data={...r.data,totalHomes:2,existing:1,replacement:1,families:1,rentMonths:3,demolition:80,limitHomes:2,limitAbove:200};r.sources.agreement='fixture owner agreements';r.mix.push({unitId:'owner-1',kind:'owner',label:'fixture returned apartment',count:1,area:100,outside:0});
 extendCosts(r);addDirect(r,'owner',100,8000);addDirect(r,'demolition',80,350);r.constructionCostSchedule.totals.ownerEnclosed=100;r.constructionCostSchedule.totals.coveredAbove=200;
 const proof={status:'documented',source:'fixture tenant agreement',date:day,note:'fixture fixed liability'};r.costs.rent={rate:5000,qty:0,evidence:proof};r.costs.moveOut={rate:1000,qty:0,evidence:proof};r.costs.moveBack={rate:1000,qty:0,evidence:proof};r.data.equity=800000;r.professional.financeForecast.terms.facilityLimit=2000000;
 const reb=Z.calculate(r);assert.deepEqual(reb.errors,[]);assert.equal(reb.ready,true);assert.equal(reb.d.saleCount,1);assert.equal(reb.d.replacementCount,1);assert.equal(reb.d.direct,1670500);assert.equal(reb.d.net,acq.d.net);assert.equal(reb.mix.find(x=>x.kind==='owner').gross,0);assert.equal(reb.lines.find(x=>x.key==='rent').amount,15000);assert.equal(reb.lines.find(x=>x.key==='moveOut').amount,1000);assert.equal(reb.lines.find(x=>x.key==='moveBack').amount,1000);assert.ok(reb.d.cost>acq.d.cost);
 const over=structuredClone(r);over.data.limitAbove=199;assert.equal(Z.calculate(over).ready,false);const falseOwner=structuredClone(m);falseOwner.professional.projectType='redevelopment_with_owner_replacement';assert.equal(Z.calculate(falseOwner).ready,false);const noDemo=structuredClone(m);noDemo.data.demolition=0;assert.equal(Z.calculate(noDemo).ready,false);
});
test('research preflight distinguishes missing/proposed and documented approvals',()=>{
 const m=demo();m.professional.researchPreflight.coverage.permit={status:'missing',documentIds:[],note:'not retrieved',impact:'unit count and area are proposed only'};assert.equal(Z.calculate(m).ready,false);m.professional.review.planning.status='assumption';m.professional.review.planning.note='initial proposal despite permit not retrieved';const r=Z.calculate(m);assert.equal(r.ready,true);assert.equal(r.professional.status,'conditional_estimate');assert.equal(r.professional.researchPreflight.status,'preliminary_scenario');assert.equal(r.professional.researchPreflight.independentlyVerified,false);
 const no=demo();no.professional.researchPreflight.searches.pop();assert.equal(Z.calculate(no).ready,false);const fake=demo();fake.professional.researchPreflight.documents.find(x=>x.topic==='permit').grade='proposed_document';assert.equal(Z.calculate(fake).ready,false);fake.professional.researchPreflight.documents.find(x=>x.topic==='permit').grade='factual_reference';assert.equal(Z.calculate(fake).ready,false);
 const wrong=I.validateModel({asset:{id:'different-real-asset'},files:[],records:[]},demo());assert.ok(wrong.errors.some(x=>x.reason==='wrong_asset'));
});
test('retained structure extension and strengthening costs, not duplicate new construction',()=>{
 const m=demo();m.mode='strengthen';m.professional.projectType='strengthen_with_retained';m.professional.researchPreflight.selectedType='strengthen_with_retained';m.data={...m.data,totalHomes:2,existing:1,replacement:1,families:0,rentMonths:0,demolition:0,limitAbove:210,limitHomes:2,retainedCore:10,retainedBelow:0};m.strengthPlanningScope='total_including_retained';m.sources.agreement='fixture strengthen contract';m.professional.planningReconciliation.retainedAboveGross=90;
 m.mix.push({unitId:'owner-retained',kind:'owner',label:'fixture retained',count:1,area:100,existingArea:80,outside:0,source:'fixture existing and extension plans'});extendCosts(m);addDirect(m,'owner',20,6200);addDirect(m,'strength',1,100000);m.constructionCostSchedule.components.find(x=>x.key==='strength').unit='lump';m.constructionCostSchedule.totals.ownerEnclosed=20;m.constructionCostSchedule.totals.coveredAbove=120;
 const r=Z.calculate(m);assert.deepEqual(r.errors,[]);assert.equal(r.ready,true);assert.equal(r.d.retainedArea,80);assert.equal(r.d.ownerExtension,20);assert.equal(r.lines.find(x=>x.key==='owner').amount,124000);assert.equal(r.lines.find(x=>x.key==='strength').amount,100000);assert.equal(r.professional.planningReconciliation.totalAboveGross,210);assert.equal(r.mix.find(x=>x.kind==='owner').net,0);
});
test('base financed but adverse scenario exceeds cap',()=>{
 const m=demo();m.professional.financeForecast.terms.facilityLimit=300000;const r=Z.calculate(m);assert.equal(r.ready,true);const base=r.stress.directConstruction.find(x=>x.sales===0&&x.cost===0),worse=r.stress.directConstruction.find(x=>x.sales===-10&&x.cost===10);assert.equal(base.ready,true);assert.equal(worse.ready,false);assert.equal(worse.profit,null);assert.equal(worse.net,null);assert.ok(worse.errors.length>0);
});
test('registered permit application cannot masquerade as issued permit',()=>{
 const m=demo(),f={id:'application-id',modified:'2026-12-29',name:'application.pdf',documentIndex:{contentVerified:true,type:'permit_application',fileModified:'2026-12-29'},contentClassification:{verified:true,type:'permit_application',documentModified:'2026-12-29'},verifiedChecksum:{verified:true,algorithm:'sha256',documentModified:'2026-12-29',value:'a'.repeat(64)}};m.professional.researchPreflight.documents.find(x=>x.topic==='permit').sourceRef={assetId:'fixture-asset',fileId:f.id,modified:f.modified,sha256:'a'.repeat(64),purpose:'independent_input',derivedFrom:[],locator:'p1'};const bad=I.validateModel({asset:{id:'fixture-asset'},files:[f],records:[]},m);assert.ok(bad.errors.some(x=>x.reason==='source_type_does_not_establish_approval'));m.mix={};assert.doesNotThrow(()=>I.validateModel({asset:{id:'fixture-asset'},files:[f],records:[]},m));assert.equal(Z.calculate(m).ready,false);
});
test('same model contracts and sale dates, different collection timing: no invented subsidy or revenue',()=>{
 const initial=demo();initial.mix[0].plannedContractDate=day;initial.mix[0].plannedContractSource='synthetic contract signed-date scenario only';const ordinary=structuredClone(initial),backloaded=structuredClone(initial);
 ordinary.professional.financeForecast.rows.forEach((r,i)=>r.salesPct=[20,40,40][i]);backloaded.professional.financeForecast.rows.forEach((r,i)=>r.salesPct=[0,20,80][i]);const invariant=structuredClone(ordinary);invariant.professional.financeForecast.rows.forEach((r,i)=>r.salesPct=backloaded.professional.financeForecast.rows[i].salesPct);assert.deepEqual(invariant,backloaded);
 const a=Z.calculate(ordinary),b=Z.calculate(backloaded);assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);assert.equal(a.ready,true);assert.equal(b.ready,true);assert.equal(a.d.gross,b.d.gross);assert.equal(a.d.net,b.d.net);assert.deepEqual(a.professional.pricing,b.professional.pricing);assert.equal(a.professional.pricing[0].plannedContractDate,day);assert.equal(a.professional.pricing[0].contractDateGrade,'planned_assumption');
 for(const result of [a,b]){const f=result.professional.finance;assert.equal(f.modeledRevenueGross,result.d.gross);assert.equal(f.modeledRevenueNet,result.d.net);assert.equal(f.collectedGross,result.d.gross);assert.equal(f.collectedNet,result.d.net);assert.equal(M.sum(result.monthlyFlow.map(x=>x.grossReceipts)),result.d.gross);assert.equal(M.sum(result.monthlyFlow.map(x=>x.netReceipts)),result.d.net);assert.equal(M.sum(result.monthlyFlow.map(x=>x.equity)),f.peakEquity);assert.equal(f.endingDebt,0);assert.equal(result.d.guarantees,M.sum(result.monthlyFlow.map(x=>x.guaranteeFee)));}
 assert.ok(b.professional.finance.peakDebt>a.professional.finance.peakDebt);assert.ok(b.professional.finance.interest>a.professional.finance.interest);assert.ok(b.d.finance>a.d.finance);assert.ok(b.d.profit<a.d.profit);assert.equal(a.professional.finance.peakEquity,b.professional.finance.peakEquity);assert.equal(a.professional.finance.peakEquityMonth,1);assert.equal(b.professional.finance.peakEquityMonth,1);assert.equal(a.professional.finance.peakDebtMonth,null);assert.equal(b.professional.finance.peakDebtMonth,1);assert.equal(a.d.guarantees,b.d.guarantees);assert.equal(a.d.guarantees,505);assert.equal(a.d.finance,19800);assert.equal(b.d.finance,24527.04);assert.equal(b.professional.finance.peakDebt,275977.32);
 const tightOrdinary=structuredClone(ordinary),tightLate=structuredClone(backloaded);tightOrdinary.professional.financeForecast.terms.facilityLimit=150000;tightLate.professional.financeForecast.terms.facilityLimit=150000;assert.equal(Z.calculate(tightOrdinary).ready,true);const blocked=Z.calculate(tightLate);assert.equal(blocked.ready,false);assert.deepEqual(blocked.d,{});assert.ok(blocked.errors.some(e=>e.includes('מסגרת אשראי')));
});
module.exports={demo};

function largeCohort(count){
 const m=demo(),row=m.mix[0];m.mix=Array.from({length:count},(_,i)=>({...structuredClone(row),unitId:'synthetic-unit-'+(i+1),label:'synthetic unit '+(i+1)}));
 Object.assign(m.data,{totalHomes:count,limitHomes:count,limitAbove:100*count,yard:50*count,plot:500*count,equity:300000*count});
 for(const c of m.constructionCostSchedule.components)c.qty*=count;
 for(const k of ['developerEnclosed','coveredAbove','ordinaryBalcony','yard'])m.constructionCostSchedule.totals[k]*=count;
 m.professional.financeForecast.terms.facilityLimit*=count;return m;
}
test('504 individually priced synthetic units: no truncation, exact totals, finance, all stresses and provenance',()=>{
 const m=largeCohort(504),t=performance.now(),r=Z.calculate(m);
 assert.deepEqual(r.errors,[]);assert.equal(r.ready,true);assert.equal(r.d.saleCount,504);assert.equal(r.mix.length,504);assert.equal(r.professional.pricing.length,504);assert.equal(new Set(r.mix.map(x=>x.unitId)).size,504);assert.deepEqual(r.professional.pricing.map(x=>x.unitId),m.mix.map(x=>x.unitId));
 assert.equal(r.d.gross,2525000*504);assert.equal(r.d.net,2104166.67*504);assert.equal(r.d.direct,842500*504);
 assert.equal(r.d.cost,M.sum([...r.lines.map(x=>x.amount),r.d.finance,r.d.guarantees]));assert.equal(r.d.profit,M.sum([r.d.net,-r.d.cost]));assert.equal(r.professional.finance.collectedNet,r.d.net);assert.equal(r.professional.finance.collectedGross,r.d.gross);assert.equal(r.professional.finance.endingDebt,0);assert.equal(r.stress.directConstruction.length,16);assert.equal(r.stress.directConstruction.find(x=>x.sales===0&&x.cost===0).total,r.d.cost);
 const ctx={asset:{id:'fixture-asset'},records:[],files:[]};const paths=I.modelPaths(m);m.independence={policy:I.policy,fields:Object.fromEntries([...paths].map(([k,value])=>[k,{kind:'user',value,at:day+'T00:00:00.000Z'}]))};
 const guard=I.validateModel(ctx,m,{actorId:'fixture-admin',now:day+'T01:00:00.000Z'});assert.deepEqual(guard.errors,[]);assert.equal(Object.keys(guard.entries).length,paths.size);delete m.independence.fields['mix.503.pricing'];assert.ok(I.validateModel(ctx,m,{actorId:'fixture-admin',now:day+'T01:00:00.000Z'}).errors.some(x=>x.path==='mix.503.pricing'&&x.reason==='unproven_input'));
 m.mix[503].pricing.comparables[0].source='דוח אפס ישן';assert.ok(I.validateModel(ctx,m).errors.some(x=>x.reason==='comparison_only_text'));
 console.log('synthetic 504 model+provenance bytes',Buffer.byteLength(JSON.stringify(m)),'result bytes',Buffer.byteLength(JSON.stringify(r)),'elapsed ms',Math.round(performance.now()-t));
});
test('1000 distinct rows at the bound, 1001 and duplicates/grouping fail closed; legacy row cap unchanged',()=>{
 const m=largeCohort(1000),r=Z.calculate(m);assert.deepEqual(r.errors,[]);assert.equal(r.ready,true);assert.equal(r.mix.length,1000);assert.equal(r.professional.pricing.length,1000);assert.equal(r.d.gross,2525000*1000);
 const over=largeCohort(1001),o=Z.calculate(over);assert.equal(o.ready,false);assert.deepEqual(o.d,{});assert.match(o.errors[0],/1,000/);
 for(const mutate of [
 x=>x.mix[503].unitId=x.mix[0].unitId,x=>x.mix[503].unitId='synthetic-unit-1 ',x=>x.mix[503].count=2,x=>{x.mix[503]={unitId:'grouped-owner',kind:'owner',count:2,label:'grouped owner',area:100,outside:0}},x=>{x.mix[503]={unitId:'grouped-extra',kind:'extra',count:2,label:'grouped extra',area:0,outside:0,priceMode:'unit',rate:1000,tax:'gross',source:'fixture extra'}},x=>x.mix[503].pricing.comparables[0].status='asking'
 ]){const x=largeCohort(504);mutate(x);const y=Z.calculate(x);assert.equal(y.ready,false);assert.deepEqual(y.d,{});}
 const legacy=largeCohort(121);delete legacy.professional;legacy.financeMode='budget';for(const x of legacy.mix){x.priceMode='unit';x.rate=2525000;delete x.pricing}assert.equal(Z.calculate(legacy).ready,false);
});
test('measure saved HTML and JSON for a synthetic 504-unit professional cohort',async()=>{
 const Snap=require('./report-snapshot.cjs'),Layout=require('./report-layout-v2.cjs'),Set=require('./report-set.cjs'),PDF=require('./zero-pdf.cjs'),Native=require('./zero-pdf-native.cjs');
 const m=largeCohort(504),r=Z.calculate(m),asset={id:'fixture-asset',rev:1,kind:'asset',reference_code:'RE0000',title:'synthetic cohort',payload:{type:'land',market:'IL',city:'synthetic',street:'synthetic',house:'1'}},ctx={asset,files:[],records:[],sourceRows:[],visuals:[]},paths=I.modelPaths(m);
 m.independence={policy:I.policy,fields:Object.fromEntries([...paths].map(([k,value])=>[k,{kind:'user',value,at:day+'T00:00:00.000Z'}]))};r.independence=I.validateModel(ctx,m,{actorId:'fixture-admin',now:day+'T01:00:00.000Z'});assert.deepEqual(r.independence.errors,[]);
 const s=Snap.capture(ctx,m,r,{internal:true,generatedAt:day+'T00:00:00Z'}),pub=Snap.capture(ctx,m,r,{internal:false,generatedAt:day+'T00:00:00Z'}),id='fixture-report',html=Layout.full(asset,m,r,id,'synthetic',ctx,pub),vr={schema:2,snapshotInternal:s,snapshotHash:pub.snapshotHash,calculationHash:s.calculationHash,short:Layout.short(asset,m,r,id,'synthetic',ctx,pub),fullInternal:Layout.full(asset,m,r,id,'synthetic',ctx,s,{internal:true}),shortInternal:Layout.short(asset,m,r,id,'synthetic',ctx,s,{internal:true})},row={id,asset_id:asset.id,asset_rev:1,model:m,result:{...r,reportSnapshot:pub,reportVariants:vr}},req={row,asset,admin:true,versionNo:1};
 vr.fullExplanationInternal=Set.explanation({row,asset,s,r,role:'full_explanation',versionNo:1});vr.shortExplanationInternal=Set.explanation({row,asset,s,r,role:'short_explanation',versionNo:1});vr.documentSetCertificate=Set.certificate(req);
 const sizes=Object.fromEntries([['fullPublic',html],...Object.entries(vr).filter(([,v])=>typeof v==='string')].map(([k,v])=>[k,Buffer.byteLength(v)]));
 const checks={};for(const k of ['fullInternal','shortInternal','fullExplanationInternal','shortExplanationInternal'])try{PDF.safeHTML(vr[k]);Native.blocks(vr[k]);checks[k]='parser accepted'}catch(e){checks[k]=e.message}
 console.log('synthetic saved report capacity',JSON.stringify({sizes,savedResult:Buffer.byteLength(JSON.stringify(row.result)),checks}));
 assert.ok(Object.values(sizes).every(v=>v<=1500000));assert.ok(Buffer.byteLength(JSON.stringify(row.result))<=5000000);
 const Cohort=require('./report-cohort.cjs'),records=Cohort.records(r),profiles=new Map(records.profiles.map(x=>[x.id,x.value])),comps=new Map(records.comparables.map(x=>[x.id,x.value]));
 assert.equal(records.units.length,504);assert.deepEqual(records.units.map(x=>x.unit.unitId),m.mix.map(x=>x.unitId));assert.equal(records.profiles.length,1);assert.equal(records.comparables.length,2);
 for(let i=0;i<records.units.length;i++){const u=records.units[i],original=r.professional.pricing[i],{comparisonRefs,...profile}=profiles.get(u.ref),{index,unitId,label,rows,...rest}=original;assert.deepEqual(profile,rest);assert.deepEqual(comparisonRefs.map(ref=>comps.get(ref)),rows);assert.equal(u.unit.gross,original.grossUnitPrice);assert.ok(vr.fullInternal.includes(u.unit.unitId+' · '+u.unit.label));}
 assert.equal(M.sum(records.units.map(x=>x.unit.gross)),r.d.gross);assert.equal(M.sum(records.units.map(x=>x.unit.net)),r.d.net);
 assert.ok(!vr.shortInternal.includes('synthetic-unit-504'));assert.ok(vr.shortInternal.includes('סיכום לפי סוג'));
 const distinct=structuredClone(r);distinct.professional.pricing[503].rows[0].source+=' distinct source';distinct.professional.pricing[503].rows[0].address+=' distinct address';const unique=Cohort.records(distinct);assert.equal(unique.comparables.length,3);assert.equal(unique.profiles.length,2);assert.ok(Cohort.appendix(distinct).includes('distinct address'));
 assert.ok(Object.values(checks).every(x=>x==='parser accepted'));
 // Real four-artifact native worker and certificate/hash consistency. Optional
 // environment gate for slow offline capacity checks, same production renderer.
 if(process.env.MATRIX_MEASURE_LARGE_PDF==='1'){
  const prepared=await Set.prepare({...req,render:PDF.renderLocal});const descriptor=Set.validatePrepared(prepared);assert.equal(descriptor.artifacts.length,4);assert.deepEqual(descriptor.artifacts.map(x=>x.role),Set.ROLES);assert.ok(descriptor.artifacts.every(x=>x.pages<=100));assert.ok(descriptor.artifacts.find(x=>x.role==='short').pages<=4);console.log('large PDF verified four role set',JSON.stringify(descriptor.artifacts.map(({role,pages,bytes,sha256})=>({role,pages,bytes,sha256}))));
 }
 assert.equal(r.d.saleCount,504);assert.ok(vr.fullInternal.includes('synthetic unit 504'));assert.ok(vr.fullInternal.includes('synthetic unit 1'));assert.ok(r.professional.pricing.every(x=>x.rows.length===2));
});
test('zero route request bound permits only admin professional large payloads',async()=>{
 const Q=require('./zero-request.cjs'), {Readable}=require('node:stream');
 function input(obj,headers={},raw){const b=raw||Buffer.from(JSON.stringify(obj));const req=Readable.from([b.subarray(0,123),b.subarray(123)]);req.headers={'content-type':'application/json',...headers};return req}
 const b={model:{professional:{schema:'professional-v1'},mix:Array.from({length:504},(_,i)=>({unitId:'synthetic-'+i,pad:'x'.repeat(600)}))}};
 assert.equal((await Q.read(input(b),'admin')).model.mix.length,504);
 await assert.rejects(()=>Q.read(input(b,{'content-length':'1'}),'member'),{status:413});
 await assert.rejects(()=>Q.read(input({model:{mix:[]},padding:'x'.repeat(Q.NORMAL_BYTES)}),'admin'),{status:413});
 await assert.rejects(()=>Q.read(input({model:{mix:Array(121).fill({})}}),'admin'),{status:422});
 await assert.rejects(()=>Q.read(input({model:{professional:{schema:'professional-v1'},mix:Array(1001).fill({})}}),'admin'),{status:413});
 await assert.rejects(()=>Q.read(input(b,{'content-length':String(Q.PROFESSIONAL_BYTES+1)}),'admin'),{status:413});
 await assert.rejects(()=>Q.read(input(b,{'content-length':'1'},Buffer.alloc(Q.PROFESSIONAL_BYTES+1,32)),'admin'),{status:413});
 await assert.rejects(()=>Q.read(input({}, {}, Buffer.from('{')),'admin'),{status:400});
 await assert.rejects(()=>Q.read(input({}, {'content-type':'text/plain'}),'admin'),{status:415});
});
