'use strict';
// The baseline includes all building costs and any land cost already entered.
// Additional consideration must not include amounts already in the baseline.
// In-kind consideration removes gross/net sales; the construction budget stays unchanged.
const LegalFee=require('./legal-fee.cjs');
const M=require('./money.cjs'),RevenueCosts=require('./revenue-costs.cjs');
const n=v=>(typeof v==='number'||typeof v==='string'&&/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(v.trim()))&&Number.isFinite(+v)&&+v>=0&&+v<=1e12?+v:NaN;
const money=M.money;
const pct=(p,c)=>c>0?p/c*100:null;
function screen(net,cost,target=18){
 const b=M.boundary(net,cost,target);
 return {targetOnCost:target,status:!b?'incomplete':b.meets?'meets_arithmetic':'below',maxCostAtTarget:b?.maxCost??null,requiredNetAtCurrentCost:b?.requiredNet??null,headroom:b?.headroom??null};
}
function calculate(model,base,target=18){
 const c=model.consideration||{},status=c.status||'unknown';
 const {d,mix,lines}=base, before={net:d.net,cost:d.cost,profit:d.profit,onCost:d.onCost,margin:d.margin};
 const financing=model.financeMode==='benchmark'||model.financeMode==='selected_rates'&&c.financeAdditional===true?1+d.financePct/100:1;
 const result={status,before,after:null,errors:[],warnings:[],maximumAdditionalCash:M.maxCash(d.net,d.cost,target,financing)};
 if(model.financeMode==='monthly'){result.maximumAdditionalCash=null;result.warnings.push('בתזרים חודשי לא ניתן לקבוע תמורה מרבית ללא לוח מימון מחודש.');}
 if(!['unknown','included','additional'].includes(status)){result.errors.push('מצב תמורה אינו תקין');return result}
 if(status==='unknown'){if(model.financeMode==='selected_rates'&&typeof c.financeAdditional!=='boolean')result.maximumAdditionalCash=null;result.warnings.push('תמורה נוספת טרם ידועה. התוצאה היא לפני התמורה בלבד; אין להסיק שהעסקה ללא תמורה.');return result}
 if(!String(c.source||'').trim()){result.errors.push('נדרש מקור לתמורה');return result}
 if(status==='included'){result.after={...before};result.warnings.push('התמורה כבר כלולה בסעיפי הקרקע/תמורה. אין להוסיף שוב.');return result}
 const cash=money(n(c.cash)),fees=money(n(c.extraCosts)),allocation=Array.isArray(c.units)?c.units:[];
 if(c.units!==undefined&&!Array.isArray(c.units)){result.errors.push('רשימת יחידות תמורה אינה תקינה');return result}
 if(model.financeMode==='selected_rates'&&typeof c.financeAdditional!=='boolean'){result.errors.push('יש לציין אם תמורה נוספת והוצאותיה נכללות בבסיס המימון הנבחר');return result}
 if(!Number.isFinite(cash)||!Number.isFinite(fees)){result.errors.push('יש להזין תמורה במזומן ועלות נלווית נוספת, גם אם 0');return result}
 const seen=new Set();let lostNet=0,lostGross=0,lostResidentialNet=0,lostResidentialGross=0,units=0;
 for(const x of allocation){
  const i=n(x.index),count=n(x.count),row=mix[i];
  if(!Number.isInteger(i)||seen.has(i)||!row||!['sale','garden','roof','commercial'].includes(row.kind)||!Number.isInteger(count)||count<1||count>row.count){result.errors.push('כמות יחידות תמורה לא תקינה או כפולה');continue}
  seen.add(i);units+=count;const g=M.ratio([row.gross,count],row.count),lostN=M.ratio([row.net,count],row.count);lostGross=M.sum([lostGross,g]);lostNet=M.sum([lostNet,lostN]);if(LegalFee.isResidential(row)){lostResidentialGross=M.sum([lostResidentialGross,g]);lostResidentialNet=M.sum([lostResidentialNet,lostN])}
 }
 if(result.errors.length)return result;
 if(model.financeMode==='monthly'){result.afterStatus='requires_reforecast';result.warnings.push('תמורה נוספת משנה את התזרים החודשי: יש לשלב את התמורה והוצאותיה במודל ולחשב לוח מעודכן; אין תוצאה אחרי תמורה מאומתת.');return result}
 const delta=RevenueCosts.change(model,d,lines,{net:-lostNet,gross:-lostGross,residentialNet:-lostResidentialNet,residentialGross:-lostResidentialGross,inKind:true});
 const reduction=-delta.total;
 const net=M.sum([d.net,-lostNet]),fixedCost=M.sum([d.cost,M.ratio([fees,financing]),delta.total]),cost=M.sum([fixedCost,M.ratio([cash,financing])]),profit=M.sum([net,-cost]);
 if(!(cost>0)||!(net>=0)){result.errors.push('תוצאת תמורה אינה תקינה');return result}
 result.after={net,cost,profit,onCost:pct(profit,cost),margin:pct(profit,net),cash,fees,units,lostNet:money(lostNet),lostGross:money(lostGross),variableReduction:money(reduction),feasibility:screen(net,cost,target)};
 result.maximumAdditionalCash=M.maxCash(net,fixedCost,target,financing);
 result.warnings.push('עלות הבנייה נותרת לכל היחידות; התמורה בעין מפחיתה הכנסות ממכר. הוצאות מכר משתנות מחושבות מחדש. מסים, תזמון ותוספת מימון שלא כלולים בנוסחה מחייבים הזנה נפרדת.');
 return result;
}
module.exports={calculate,screen};
