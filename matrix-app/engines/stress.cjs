'use strict';
const M=require('./money.cjs'),RevenueCosts=require('./revenue-costs.cjs');
function calculate(model,d,lines){
 if(!Number.isFinite(d.net)||!Number.isFinite(d.cost)||d.cost<=0)return {allCosts:[],directConstruction:[]};
 const allCosts=[],directConstruction=[];
 const steps=[-10,0,10];
 for(const sales of steps)for(const shock of steps){
  const net=M.ratio([d.net,100+sales],100),delta={net:M.sum([net,-d.net]),gross:M.ratio([d.gross,sales],100),residentialNet:M.ratio([d.residentialNet,sales],100),residentialGross:M.ratio([d.residentialGross,sales],100)};
  const change=RevenueCosts.change(model,d,lines,delta),repriced=M.sum([d.cost,change.total]);
  const all=M.ratio([repriced,100+shock],100);
  const finish=(scope,total)=>{const profit=M.sum([net,-total]);return {scope,sales,cost:shock,net,total,profit,onCost:total>0?profit/total*100:null,margin:net>0?profit/net*100:null,monthlyFundingPolicy:model.financeMode==='monthly'?(scope==='all_costs'?'budget_scaled':'held_fixed'):null}};
  allCosts.push(finish('all_costs',all));
  // A direct construction shock changes actual direct rows only, plus their
  // dependent contingency/insurance and specified funding/guarantee bases.
  const directLines=lines.filter(x=>x.group==='בנייה ישירה'&&x.payer!=='seller');
  const directDeltaLines=directLines.map(x=>({key:x.key,delta:M.sum([M.ratio([x.amount,100+shock],100),-x.amount])}));
  const directDelta=M.sum(directDeltaLines.map(x=>x.delta)),newDirect=M.sum([d.direct,directDelta]);
  const pctDirect=lines.filter(x=>x.basis==='percentDirect'&&x.payer!=='seller').map(x=>({key:x.key,delta:M.sum([M.ratio([newDirect,x.rate],100),-x.amount])}));
  const costChanges=[...directDeltaLines,...pctDirect];
  let fundingDelta=0,guaranteeDelta=0;
  if(['benchmark','selected_rates'].includes(model.financeMode)){
   const selected=x=>model.financeMode==='benchmark'||d.financeCostKeys?.includes(x.key);
   const newBase=M.sum([d.financeBase,...change.varying.filter(selected).map(x=>x.amount),...costChanges.filter(selected).map(x=>x.delta)]);
   fundingDelta=M.sum([M.ratio([newBase,d.financePct],100),-d.finance,-change.funding]);
   if(model.financeMode==='benchmark')guaranteeDelta=M.sum([M.ratio([newDirect,d.securityPct],100),-M.ratio([d.direct,d.securityPct],100)]);
  }
  directConstruction.push(finish('direct_construction',M.sum([repriced,...costChanges.map(x=>x.delta),fundingDelta,guaranteeDelta])));
 }
 return {allCosts,directConstruction};
}
module.exports={calculate};
