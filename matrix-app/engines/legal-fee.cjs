'use strict';
// Optional residential developer legal fee. Existing fixed-cost rows remain unchanged.
// All credits and advances are net fee amounts (excluding recoverable VAT), not sales.
// Paid advances are part of the total project expense, never an extra cost or deduction.
const M=require('./money.cjs'),money=M.money;
const amount=v=>(typeof v==='number'||typeof v==='string'&&/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(v.trim()))&&Number.isFinite(+v)&&+v>=0&&+v<=1e12?+v:NaN;
const isResidential=x=>['sale','garden','roof'].includes(x?.kind);
function parse(item,net,gross){
 if(item.calculation===undefined||item.calculation==='fixed')return null;
 const errors=[];
 if(item.calculation!=='percent_residential_sales')errors.push('שיטת חישוב שכר משפטי לא תקינה');
 const rate=amount(item.rate),buyerPayments=money(amount(item.buyerPayments)),advancePaid=money(amount(item.advancePaid));
 if(!Number.isFinite(rate)||rate>100)errors.push('יש להזין שיעור שכר טרחה משפטי תקין');
 if(!Number.isFinite(buyerPayments)||!Number.isFinite(advancePaid))errors.push('יש להזין תשלומי רוכשים ומקדמות ששולמו ללא מע״מ, גם אם 0');
 if(!['gross','net'].includes(item.revenueBasis)||typeof item.includeInKind!=='boolean')errors.push('נדרש בסיס שכר טרחה (ברוטו/נטו) והאם יחידות תמורה נוספות בעין נכללות בו');
 if(typeof item.source!=='string'||!item.source.trim())errors.push('נדרש מקור חוזי ותאריך לשכר טרחה תלוי מכר');
 if((item.payer||'buyer')==='seller'&&advancePaid>0)errors.push('מקדמה ששילם הקונה אינה מתיישבת עם עלות ששולמה במלואה על ידי המוכר');
 const base=item.revenueBasis==='net'?net:gross,contractFee=M.ratio([base,rate],100);
 if(!(base>=0)||!Number.isFinite(contractFee)||contractFee>1e12)errors.push('בסיס שכר טרחה משפטי אינו תקין');
 if(M.sum([buyerPayments,advancePaid])>contractFee)errors.push('תשלומי רוכשים ומקדמות חורגים משכר החוזי המחושב; יש ליישב את יתרת התשלום');
 const projectCost=Math.max(advancePaid,M.sum([contractFee,-buyerPayments])),remaining=M.sum([projectCost,-advancePaid]);
 return {errors,base,rate,contractFee,projectCost,remaining,buyerPayments,advancePaid,revenueBasis:item.revenueBasis,includeInKind:item.includeInKind};
}
function reprice(line,netDelta,grossDelta){
 if(!line?.legalFee||line.payer==='seller')return 0;
 const x=line.legalFee;
 const basis=Math.max(0,M.sum([x.base,x.revenueBasis==='net'?netDelta:grossDelta]));
 // Actual paid advances cannot disappear in a downside scenario. No refund is assumed.
 const fee=Math.max(x.advancePaid,M.sum([M.ratio([basis,x.rate],100),-x.buyerPayments]));
 return M.sum([fee,-line.amount]);
}
module.exports={parse,reprice,isResidential};
