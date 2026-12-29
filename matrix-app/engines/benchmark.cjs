'use strict';
// Acceptance harness, not an appraisal. A numerical match is never accepted
// unless separately sourced model inputs and the report scope/date align.
const Z=require('./zero.cjs');
const nonempty=x=>typeof x==='string'&&x.trim().length>0;
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
function compare({identity,reference,model,provenance}={}){
 const issues=[],missing=[],scope=['assetKey','mode','valuationDate','scopeId','considerationBasis'];
 const bad=(s)=>issues.push(s);
 const require=(path)=>{
  const v=provenance?.[path];
  if(!v||!nonempty(v.sourceId)||!nonempty(v.locator)||!date(v.sourceDate)||!date(v.validAsOf)||!nonempty(v.basis)||v.independence!=='independent_input')missing.push(path);
  else if(v.sourceId===reference?.sourceId||Array.isArray(v.derivedFrom)&&v.derivedFrom.includes(reference?.sourceId))bad('reference_derived:'+path);
  else if(v.validAsOf!==identity?.valuationDate||v.sourceDate>identity?.valuationDate)bad('date_basis:'+path);
 };
 for(const k of scope){
  if(!nonempty(identity?.[k])||!nonempty(reference?.[k]))bad('missing_scope:'+k);
  else if(identity[k]!==reference[k])bad('scope_mismatch:'+k);
 }
 if(!date(identity?.valuationDate)||!date(reference?.valuationDate))bad('invalid_valuation_date');
 if(!nonempty(reference?.sourceId)||!nonempty(reference?.locator))bad('missing_reference_provenance');
 if(model?.mode!==identity?.mode)bad('model_mode_mismatch');
 require('scope');
 const result=Z.calculate(model);
 // Sources are collected independently here, not copied from target totals.
 for(const k of Object.keys(model?.data||{}))if(model.data[k]!==undefined&&String(model.data[k]).trim()!=='')require('data.'+k);
 for(const [i] of (Array.isArray(model?.mix)?model.mix:[]).entries())require('mix.'+i);
 for(const line of result.lines)require('costs.'+line.key);
 const fee=result.lines.find(x=>x.legalFee)?.legalFee;
 if(fee?.buyerPayments>0)require('costs.legal.buyerPayments');
 if(fee?.advancePaid>0)require('costs.legal.advancePaid');
 if(model?.financeMode==='selected_rates')require('financeBase');
 if(model?.marketingRevenueBasis!==undefined)require('marketingRevenueBasis');
 if(model?.consideration?.status&&model.consideration.status!=='unknown')require('consideration');
 const basis=model?.consideration?.status==='included'||model?.consideration?.status==='additional'?'after':'before';
 if(identity?.considerationBasis==='after'&&!result.consideration?.after)bad('after_consideration_incomplete');
 if(!['before','after'].includes(identity?.considerationBasis))bad('invalid_consideration_basis');
 if(identity?.considerationBasis==='before'&&model?.consideration?.status==='included')bad('baseline_already_includes_consideration');
 if(identity?.considerationBasis==='after'&&basis!=='after')bad('consideration_unresolved');
 const target=reference?.outputs||{};
 for(const k of ['net','cost','profit'])if(!Number.isFinite(target[k]))bad('reference_missing:'+k);
 const precision=reference?.precision;
 if(!Number.isFinite(precision)||precision<0.01||precision>10000)bad('reference_precision_missing');
 if(Number.isFinite(precision)&&Number.isFinite(target.net)&&Number.isFinite(target.cost)&&Number.isFinite(target.profit)&&Math.abs(target.net-target.cost-target.profit)>3*precision/2)bad('reference_arithmetic_inconsistent');
 if(!(target.cost>0)||!(target.net>0))bad('reference_base_invalid');
 if(!result.ready)bad('model_not_ready');
 if(issues.length||missing.length)return {status:'incomplete',issues,missing:[...new Set(missing)],engineErrors:result.errors,referenceOutputs:target,difference:null};
 const base=identity.considerationBasis==='after'?result.consideration.after:result.consideration.before;
 const outputs={net:base.net,cost:base.cost,profit:base.profit,onCost:base.profit/base.cost*100,onRevenue:base.profit/base.net*100};
 const ref={...target,onCost:target.profit/target.cost*100,onRevenue:target.profit/target.net*100};
 const difference=Object.fromEntries(Object.keys(outputs).map(k=>[k,outputs[k]-ref[k]]));
 const within=['net','cost','profit'].every(k=>Math.abs(difference[k])<=precision/2+0.00001);
 return {status:within?'matches_report_precision':'different',outputs,referenceOutputs:ref,difference,issues:[],missing:[],note:'Numerical comparison; document authenticity, valid rights and independent assumptions require human verification. Do not tune assumptions to force a match.'};
}
module.exports={compare};
