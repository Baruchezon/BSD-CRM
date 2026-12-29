'use strict';
const M=require('./money.cjs'),P=require('./professional-pricing.cjs');
const {n,source,date}=P;
const sum=M.sum,eq=(a,b)=>M.cents(a)===M.cents(b);
function allocate(total,percentages){let cumulative=0,prev=0;return percentages.map(p=>{cumulative+=p;const target=M.ratio([total,Math.abs(cumulative-100)<1e-6?100:cumulative],100),amount=sum([target,-prev]);prev=target;return amount});}
function forecast(plan,{months,direct,other,revenue,gross,equity,asOf}){
 const errors=[],warnings=[],fail=e=>errors.push('תזרים מקצועי: '+e),p=plan||{},f=p.terms||{};
 const limit=n(f.facilityLimit),annual=n(f.annualInterestPct),opening=n(f.openingFeePct),unused=n(f.unusedAnnualPct),guarantee=n(f.guaranteeAnnualPct),supervision=n(f.monthlySupervisionFee);
 if(!['quoted','assumption'].includes(f.status)||!source(f.source)||!date(f.asOf)||date(asOf)&&f.asOf>asOf||!['opening','closing','average'].includes(f.interestBasis)||!(limit>0)||M.money(limit)!==limit||![annual,opening,unused,guarantee].every(v=>Number.isFinite(v)&&v<=100)||!Number.isFinite(supervision)||M.money(supervision)!==supervision||!source(p.timingSource)||p.costExcludesFinance!==true||p.cashBasis!=='net_recoverable_vat_excluded')fail('נדרשים תנאי אשראי, תאריך, בסיס יתרה, מסגרת, עמלות, ערבויות ומקור לוח מפורשים');
 if(date(f.asOf)&&date(asOf)&&(Date.parse(asOf)-Date.parse(f.asOf))/86400000>90&&f.status==='quoted')fail('הצעת מימון ישנה מ-90 יום (כלל איכות פנימי) מחייבת הצעה מעודכנת או סימון הנחה');
 if(f.status==='assumption')warnings.push('תנאי המימון הוזנו כהנחת עבודה, אינם הצעת אשראי מחייבת.');
 if(![direct,other,revenue,gross,equity].every(v=>Number.isFinite(v)&&v>=0)||gross<revenue||!Number.isInteger(months)||months<1||months>180||!Array.isArray(p.rows)||p.rows.length!==months)fail('סכומי פרויקט או מספר חודשי לוח לא תקינים');
 const keys=['directPct','otherPct','salesPct','equityPct'],weights=Object.fromEntries(keys.map(k=>[k,[]])),exposures=[];
 for(const [i,r] of (Array.isArray(p.rows)?p.rows:[]).entries()){
  if(!r||typeof r!=='object'){fail('נתוני חודש חסרים');continue}
  if(r.month!==i+1)fail('סדר החודשים אינו תקין');
  for(const k of keys){const v=n(r[k]);if(!(v>=0&&v<=100))fail('חודש '+(i+1)+' — הקצאה חסרה או חריגה: '+k);weights[k].push(v);}
  const x=n(r.guaranteeExposurePct);if(!(x>=0&&x<=100))fail('חודש '+(i+1)+' — יתרת ערבות פעילה חסרה');exposures.push(x);
 }
 for(const k of keys)if(Math.abs(weights[k].reduce((a,b)=>a+b,0)-100)>1e-6)fail(k+' חייב להסתכם ל-100%');
 if(exposures.at(-1)!==0)fail('בתום הפרויקט נדרש לשחרר את יתרת הערבויות או להאריך לוח');
 if(errors.length)return {ready:false,errors,warnings};
 const alloc={direct:allocate(direct,weights.directPct),other:allocate(other,weights.otherPct),revenue:allocate(revenue,weights.salesPct),gross:allocate(gross,weights.salesPct),equity:allocate(equity,weights.equityPct)};
 let cash=0,debt=0,peakDebt=0,peakDebtMonth=null,peakRequired=0,receivedGross=0,receivedNet=0,injectedEquity=0,peakEquityMonth=null,interestTotal=0,feesTotal=0,guaranteesTotal=0,peakGuarantees=0;
 const rows=[],flow=[];
 for(let i=0;i<months;i++){
  const startDebt=debt,openingCash=cash,cost=sum([alloc.direct[i],alloc.other[i]]);
  receivedGross=sum([receivedGross,alloc.gross[i]]);receivedNet=sum([receivedNet,alloc.revenue[i]]);injectedEquity=sum([injectedEquity,alloc.equity[i]]);if(alloc.equity[i]>0)peakEquityMonth=i+1;
  const exposure=M.ratio([gross,exposures[i]],100);
  if(exposure>receivedGross){fail('חודש '+(i+1)+' — יתרת ערבות עולה על תקבולי ברוטו שנצברו');break}
  peakGuarantees=Math.max(peakGuarantees,exposure);
  const guarantees=M.ratio([exposure,guarantee],1200),origination=i===0?M.ratio([limit,opening],100):0;
  const at=end=>{
   const base=f.interestBasis==='opening'?startDebt:f.interestBasis==='closing'?end:(startDebt+end)/2;
   const interest=f.interestBasis==='average'?M.ratio([sum([startDebt,end]),annual],2400):M.ratio([base,annual],1200);
   const undrawn=M.ratio([Math.max(0,limit-base),unused],1200),fees=sum([origination,undrawn,supervision]);
   return {interest,undrawn,fees,closingCash:sum([openingCash,alloc.revenue[i],alloc.equity[i],end,-startDebt,-cost,-interest,-fees,-guarantees])};
  };
  const limitC=M.cents(limit);
  if(at(limit).closingCash<0){fail('חודש '+(i+1)+' — מסגרת אשראי אינה מכסה את הפער; אין להציג רווחיות מחושבת כאילו הפרויקט ממומן');break}
  let lo=0n,hi=limitC;while(lo<hi){const mid=(lo+hi)/2n;if(at(M.fromCents(mid)).closingCash>=0)hi=mid;else lo=mid+1n}
  debt=M.fromCents(lo);
  const calc=at(debt),draw=Math.max(0,sum([debt,-startDebt])),repay=Math.max(0,sum([startDebt,-debt]));
  cash=calc.closingCash;if(debt>peakDebt){peakDebt=debt;peakDebtMonth=i+1;}
  peakRequired=Math.max(peakRequired,sum([cost,calc.fees,calc.interest,guarantees,-alloc.revenue[i]]));
  interestTotal=sum([interestTotal,calc.interest]);feesTotal=sum([feesTotal,calc.fees]);guaranteesTotal=sum([guaranteesTotal,guarantees]);
  const row={month:i+1,revenue:alloc.revenue[i],cost,equity:alloc.equity[i],draw,repay,fees:calc.fees,guarantees};rows.push(row);
  flow.push({...row,grossReceipts:alloc.gross[i],netReceipts:alloc.revenue[i],cumulativeInjectedEquity:injectedEquity,constructionCost:alloc.direct[i],otherCost:alloc.other[i],openingDebt:startDebt,closingDebt:debt,openingCash,closingCash:cash,interest:calc.interest,openingFee:origination,unusedFee:calc.undrawn,supervisionFee:supervision,guaranteeExposure:exposure,guaranteeFee:guarantees});
 }
 if(rows.length!==months||debt!==0)fail('לא הושלם פירעון החוב; נדרש מקור נוסף או שינוי בפדיון/תזמון');
 if(errors.length)return {ready:false,errors,warnings,flow:[]};
 if(!eq(receivedGross,gross)||!eq(receivedNet,revenue)||!eq(injectedEquity,equity))return {ready:false,errors:['תזרים מקצועי: תקבולים/הון שנאספו בלוח אינם תואמים להכנסה/הון המתוכננים'],warnings,flow:[]};
 const expected=sum([equity,revenue,-direct,-other,-interestTotal,-feesTotal,-guaranteesTotal]);
 if(!eq(cash,expected))return {ready:false,errors:['תזרים מקצועי: יתרת מזומן אינה תואמת רווח והון'],warnings,flow:[]};
 warnings.push('תחזית חודשית: אחוזי מכר בלוח הם עיתוי גביית תקבולים מתוכנן, אינם מועד חתימת חוזי מכר ואינם הוכחת קבלת הכסף בפועל. מסגרת אשראי לרמת המזומן המינימלית ופירעון מעודפי תקבול, ללא תזמון יומי. בסיס נטו ללא מע״מ בר קיזוז; נדרשת תחזית נפרדת לפערי תזמון מע״מ וחשבוני מס בפועל. מסגרת ותנאים שהוזנו אינם אישור בנק.');
 return {ready:true,errors,warnings,flow,monthlyFinance:{costExcludesFinance:true,source:f.source+' · '+f.asOf,interestBasis:f.interestBasis,annualRate:annual,bankFees:feesTotal,guaranteeMode:'separate',guarantees:guaranteesTotal,facilityLimit:limit,rows},details:{terms:{...f},modeledRevenueGross:gross,modeledRevenueNet:revenue,collectedGross:receivedGross,collectedNet:receivedNet,peakGuarantees,peakDebt,peakDebtMonth,peakEquity:injectedEquity,peakEquityMonth,peakEquityBasis:'scheduled_injected_equity_not_additional_required_equity',peakSingleMonthNeed:peakRequired,finance:sum([interestTotal,feesTotal]),guarantees:guaranteesTotal,interest:interestTotal,fees:feesTotal,endingCash:cash,endingDebt:debt}};
}
module.exports={forecast,allocate};
