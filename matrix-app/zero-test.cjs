'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),Z=require('./engines/zero.cjs'),A=require('./zero.cjs');
function model(mode='new_build'){
 const renewal=mode==='renewal',m={mode,data:{months:'12',vat:'20',totalHomes:renewal?'12':'10',existing:'2',replacement:'2',families:'2',rentMonths:'12',demolition:renewal?'200':'0',core:'0',basement:'0',yard:'0',plot:'1000',limitHomes:'12',limitAbove:'1500',limitBelow:'0',finance:'100000',guarantees:'20000',equity:'1000000'},mix:[{kind:'sale',count:'10',label:'דירות יזם',area:'100',outside:'10',priceMode:'sqm',rate:'12000',outRate:'6000',tax:'gross'}],costs:{},sources:{planning:'test plan 2026',prices:'test market 2026',costSource:'test budget',taxSource:'test tax',financeSource:'test bank',agreement:'test agreement'},flow:[{cost:25,revenue:0},{cost:25,revenue:0},{cost:25,revenue:30},{cost:25,revenue:70}]};
 for(const [,rows] of Z.rowsFor(mode))for(const [k,,basis] of rows)m.costs[k]={qty:'0',rate:'0'};
 m.costs.sale.rate='5000';m.costs.balcony.rate='1000';m.costs.land={qty:1,rate:1000000};m.costs.marketing.rate='1';
 if(renewal){m.mix.push({kind:'owner',count:2,label:'דירות תמורה',area:100,outside:10});m.costs.owner.rate='5000';m.costs.demolition.rate='100';m.costs.rent.rate='1000'}
 return m;
}
test('new build reconciles gross VAT net and project margin, variable marketing cost and flow',()=>{
 const r=Z.calculate(model());assert.deepEqual(r.errors,[]);assert.equal(r.ready,true);assert.equal(r.d.gross,12600000);assert.equal(r.d.net,10500000);assert.equal(r.d.direct,5100000);assert.equal(r.d.cost,6346000);assert.equal(r.d.profit,4154000);assert.equal(r.d.replacementCount,0);assert.equal(r.flow.at(-1).cumulative,r.d.profit);assert.equal(r.sensitivity.find(x=>x.sales===0&&x.cost===0).profit,r.d.profit);assert.equal(r.sensitivity.find(x=>x.delta===500).net,10958333.33)
});
test('evacuation replacement homes consume construction budget, never sales; rent and demolition calculated',()=>{
 const r=Z.calculate(model('renewal'));assert.deepEqual(r.errors,[]);assert.equal(r.d.gross,12600000);assert.equal(r.d.ownerArea,200);assert.equal(r.d.replacementCount,2);assert.equal(r.lines.find(x=>x.key==='owner').amount,1000000);assert.equal(r.lines.find(x=>x.key==='rent').amount,24000);assert.equal(r.lines.find(x=>x.key==='demolition').amount,20000);assert.equal(r.d.profit,3090000);
});
test('invalid data never create ready report',()=>{for(const f of [m=>delete m.data.vat,m=>m.mix[0].count='',m=>m.costs.land.qty='',m=>m.costs.sale.rate='0',m=>m.data.limitHomes=1,m=>m.flow[0].cost=10,m=>delete m.sources.taxSource,m=>m.mix[0].tax='exempt',m=>m.data.months=181]){const m=model();f(m);assert.equal(Z.calculate(m).ready,false)}const m=model('renewal');m.data.replacement=1;assert.equal(Z.calculate(m).ready,false)});
test('no listing price or unverified planning value promoted into financial inputs; report escapes HTML',()=>{const ctx={asset:{payload:{type:'renewal',subtype:'evacuation',price:9999999},rev:1}};const pre=A.prefill(ctx);assert.equal(pre.model.mode,'renewal');assert.equal(pre.model.costs.land,undefined);const m=model();m.mix[0].label='<script>alert(1)</script>';const r=Z.calculate(m);const html=A.report({reference_code:'RE0001',title:'fixture',rev:1,payload:{}},m,r,'id','date');assert.ok(!html.includes('<script>'));assert.ok(html.includes('&lt;script&gt;'));assert.ok(html.includes('טיוטת בדיקת כדאיות'))});
module.exports={model};
