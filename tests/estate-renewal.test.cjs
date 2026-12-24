const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../js/estate-renewal');
function sample(){
 const m={checked:true,mode:'evacuation',rates:{},mix:[]};
 for(const [,g] of R.fields)for(const k of Object.keys(g))m[k]=R.strings.includes(k)?'fixture':0;
 for(const [,g] of R.costs)for(const [k] of g)m.rates[k]=0;
 Object.assign(m,{limit:22,total:22,old:12,returns:12,oldBuildings:1,evacuate:1,buildings:1,people:30,families:12,rentMonths:20,months:36,work:24,plot:1100,main:2200,service:300,demolition:900,date:'2024-01-01',vat:18,parking:20,parkSell:4,parkPrice:50000,extras:100000});
 const unit={label:'A',area:100,service:10,balcony:0,roof:0,garden:0,price:30000};
 m.mix=[{...unit,type:'owner',count:12,area:80,extra:20},{...unit,type:'garden',count:2},{...unit,type:'sale',count:8}];
 Object.assign(m.rates,{owner:8000,sale:7000,garden:7500,rent:5000,demo:300,marketing:1,finance:5,buy:1000000,guarantee:1});
 return {market:'IL',currency:'ILS',type:'renewal',subtype:'evacuation',block:'1',parcel:'1',renewal:m};
}
test('returns built once, parking not units, developer sales only, basis and sensitivity',()=>{
 const p=sample(),r=R.calculate(p),d=r.d;
 assert.ok(r.ready,[r.errors,r.sources].join(' '));
 assert.equal(d.developer,10);assert.equal(d.mainUsed,1980);assert.equal(d.serviceUsed,220);
 assert.equal(d.direct,16700000);assert.equal(d.gross,30300000);
 assert.equal(d.finBase,16700000+1200000+270000+303000);
 assert.equal(d.cost,d.finBase*1.05+1303000);
 assert.equal(d.profit,30300000/1.18-d.cost);
 const s=R.sensitivity(p);assert.equal(s[4].gross,31300000);assert.equal(s[4].cost-d.cost,20500);
 p.renewal.rentMonths++;assert.equal(R.calculate(p).d.cost-d.cost,63000);
});
test('incomplete, invalid or inconsistent assumptions never clear review',()=>{
 for(const patch of [{limit:21},{checked:false},{date:'3000-01-01'},{service:219},{main:1979},{old:0},{total:22.5},{returns:11},{demolition:''},{plan:''},{parkSell:21},{mix:[]},{vat:101},{work:40},{rates:{}}]){
 const p=sample();Object.assign(p.renewal,patch);assert.equal(R.calculate(p).ready,false,JSON.stringify(patch))}
 const p=sample();delete p.renewal.rates.resLaw;assert.equal(R.calculate(p).ready,false);
 assert.equal(R.calculate({}).ready,false);
});
test('retained units charge extensions only and require separate strengthening costs',()=>{
 const p=sample();p.subtype='strengthen';Object.assign(p.renewal,{mode:p.subtype,demolition:0});p.renewal.rates.strength=200000;
 const r=R.calculate(p);assert.equal(r.ready,true);assert.equal(r.d.ownerBuild,240);assert.equal(r.d.ownerArea,1200);
});
