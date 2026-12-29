'use strict';
const M=require('./money.cjs'),LegalFee=require('./legal-fee.cjs');
// Recompute each variable line to cents; seller-financed costs are not a buyer cost.
function change(model,d,lines,delta){
 const varying=lines.filter(x=>x.payer!=='seller'&&['percentGross','percentNet'].includes(x.basis)).map(x=>({
  key:x.key,amount:M.sum([M.ratio([Math.max(0,x.qty+(x.basis==='percentNet'?delta.net:delta.gross)),x.rate],100),-x.amount])
 }));
 const legal=lines.find(x=>x.legalFee);
 if(legal&&!(delta.inKind&&legal.legalFee.includeInKind))varying.push({key:legal.key,amount:LegalFee.reprice(legal,delta.residentialNet,delta.residentialGross)});
 let funding=0,guarantees=0;
 if(['benchmark','selected_rates'].includes(model.financeMode)){
  const deltaBase=M.sum(varying.filter(x=>model.financeMode==='benchmark'||d.financeCostKeys.includes(x.key)).map(x=>x.amount));
  funding=M.sum([M.ratio([M.sum([d.financeBase,deltaBase]),d.financePct],100),-d.finance]);
  const security=model.financeMode==='benchmark'?d.direct:d.securityBase;
  guarantees=M.sum([M.ratio([security,d.securityPct],100),M.ratio([Math.max(0,d.gross+delta.gross),d.guaranteePct],100),-d.guarantees]);
 }
 return {total:M.sum([...varying.map(x=>x.amount),funding,guarantees]),varying,funding,guarantees};
}
module.exports={change};
