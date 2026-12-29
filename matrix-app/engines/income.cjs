'use strict';
// Annual property-income analysis. All monetary inputs use a consistent net-of-recoverable-VAT basis.
// Contractual run rate is not represented as independently verified collections.
const types={residential:'מגורים',commercial:'מסחר ומשרדים',industrial:'תעשייה ולוגיסטיקה'};
const fields={askingPrice:'מחיר רכישה מבוקש ₪',purchaseTax:'מס רכישה ₪',closingFees:'תיווך, משפטי ועלויות רכישה נוספות ₪',initialCapex:'השקעה ראשונית נדרשת ₪',otherAnnualIncome:'הכנסה שנתית נוספת ₪',annualOperating:'הוצאות תפעול שנתיות לבעלים ₪',annualReserve:'רזרבה שנתית לתיקונים והשקעות ₪',actualCollected:'גביית שכירות בפועל ב-12 חודשים ₪ (אם אומתה)',sellerPurchase:'מחיר רכישה היסטורי של המוכר ₪ (אם ידוע)',sellerClaim:'תשואה שנתית מדווחת על ידי המוכר % (אם נמסרה)',targetYield:'תשואה נטו מינימלית של הקונה % (אם הוגדרה)',annualDebtService:'שירות חוב שנתי ₪ (אם נבדק)',loanAmount:'סכום מימון ₪ (אם נבדק)'};
const sourceFields={purchase:'מחיר ועלויות רכישה · מקור ותאריך',leases:'חוזי שכירות/גבייה · מקור ותאריך',operating:'הוצאות תפעול · מקור ותאריך',planning:'זכויות, תב״ע, היתר · מקור ותאריך',market:'עסקאות/שכירות להשוואה · מקור ותאריך'};
const clean=(v,n=500)=>typeof v==='string'?v.trim().slice(0,n):'';
const n=v=>typeof v==='number'||typeof v==='string'&&/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(v.trim())?Number.isFinite(+v)&&+v>=0&&+v<=1e12?+v:NaN:NaN;
const M=require('./money.cjs'),round=M.money;
const pct=(a,b)=>b>0?a/b*100:null;
function defaults(asset={}){
 const p=asset.payload||{};
 const category=p.type==='homeType'?'residential':p.type==='industrial'?'industrial':p.type==='retail'?'commercial':'';
 return {mode:'income',propertyKind:category,data:{},rentRoll:[],sources:{},planningClaim:'',planningVerified:'',rightsStatus:'unknown',rightsSource:'',remarks:''};
}
function calculate(model){
 const m=model||{},d={},errors=[],warnings=[],roll=[];
 const required=['askingPrice','purchaseTax','closingFees','initialCapex','otherAnnualIncome','annualOperating','annualReserve'];
 for(const k of Object.keys(fields)){const v=n(m.data?.[k]);d[k]=Number.isFinite(v)?v:null;if(required.includes(k)&&d[k]===null)errors.push('נתון חסר: '+fields[k]);else if(m.data?.[k]!==undefined&&String(m.data[k]??'').trim()!==''&&d[k]===null)errors.push('ערך לא תקין: '+fields[k]);}
 if(!types[m.propertyKind])errors.push('יש לבחור סוג נכס מניב');
 if(!(d.askingPrice>0))errors.push('מחיר הרכישה חייב להיות חיובי');
 if(d.targetYield!==null&&(!(d.targetYield>0)||d.targetYield>100))errors.push('תשואת יעד אינה תקינה');
 if(d.sellerClaim!==null&&d.sellerClaim>100)errors.push('תשואה מדווחת אינה תקינה');
 for(const k of ['purchase','leases','operating'])if(!clean(m.sources?.[k]))errors.push('נדרש '+sourceFields[k]);
 for(const k of ['planning','market'])if(!clean(m.sources?.[k]))warnings.push('חסר: '+sourceFields[k]);
 if(!['unknown','none','potential','verified'].includes(m.rightsStatus))errors.push('מצב זכויות לא תקין');
 if(['potential','verified','none'].includes(m.rightsStatus)&&!clean(m.rightsSource))errors.push('יש לציין מקור ותאריך למצב זכויות');
 if(!Array.isArray(m.rentRoll)||!m.rentRoll.length||m.rentRoll.length>120)errors.push('יש להזין תמהיל יחידות ושכירות');
 let units=0,leased=0,totalArea=0,leasedArea=0,monthlyContractedRent=0,marketMonthly=0,marketComplete=true;
 for(const [i,row] of (Array.isArray(m.rentRoll)?m.rentRoll.slice(0,120):[]).entries()){
  const label=clean(row.label,120),count=n(row.count),occupied=n(row.leased),area=n(row.area),rent=n(row.monthlyRent),market=n(row.marketRent),source=clean(row.source,300),expiry=clean(row.expiry,80);
  if(!label||!Number.isInteger(count)||count<1||count>10000||!Number.isInteger(occupied)||occupied>count||!(area>0)||!Number.isFinite(rent)||occupied===0&&rent!==0||!source){errors.push('שורת שכירות '+(i+1)+' חסרה או לא תקינה');continue}
  if(row.marketRent!==undefined&&String(row.marketRent??'').trim()!==''&&!Number.isFinite(market))errors.push('מחיר שכירות להשוואה לא תקין בשורה '+(i+1));
  if(occupied>0&&!expiry)warnings.push('לא תועד מועד/טווח סיום חוזים בשורה '+(i+1));
  units+=count;leased+=occupied;totalArea+=count*area;leasedArea+=occupied*area;monthlyContractedRent+=occupied*rent;
  if(Number.isFinite(market))marketMonthly+=count*market;else marketComplete=false;
  roll.push({label,count,leased:occupied,area,monthlyRent:rent,marketRent:Number.isFinite(market)?market:null,expiry,source,annualRent:M.ratio([occupied,rent,12])});
 }
 if(!units)errors.push('אין יחידות תקינות לחישוב');
 if((d.loanAmount===null)!==(d.annualDebtService===null))errors.push('לניתוח ממונף נדרש סכום מימון ושירות חוב שנתי יחד');
 const allIn=required.every(k=>d[k]!==null)?M.sum([d.askingPrice,d.purchaseTax,d.closingFees,d.initialCapex]):null;
 if(d.loanAmount===0&&d.annualDebtService>0)errors.push('שירות חוב חיובי ללא יתרת מימון');
 if(d.loanAmount!==null&&!(allIn>d.loanAmount))errors.push('סכום המימון חייב להיות נמוך מעלות הרכישה הכוללת');
 const contractualAnnual=M.sum(roll.map(x=>x.annualRent));
 const annualRent=d.actualCollected!==null?d.actualCollected:contractualAnnual;
 const incomeBasis=d.actualCollected!==null?'גבייה בפועל ל-12 חודשים — כפי שתועד':'שכירות חוזית שנתית מחושבת — לא גבייה בפועל';
 if(d.actualCollected===null)warnings.push('גבייה בפועל טרם אומתה; החישוב משתמש בשכירות חוזית שנתית בלבד.');
 const gross=M.sum([annualRent,d.otherAnnualIncome??0]),operating=round(d.annualOperating??0),reserve=round(d.annualReserve??0),noi=M.sum([gross,-operating]),cashAfterReserve=M.sum([noi,-reserve]);
 Object.assign(d,{units,leased,totalArea,leasedArea,occupancy:pct(leased,units),areaOccupancy:pct(leasedArea,totalArea),contractualAnnual,annualRent,marketAnnual:marketComplete?round(marketMonthly*12):null,incomeBasis,gross,noi,cashAfterReserve,allIn,grossYieldPrice:pct(gross,d.askingPrice),grossYieldAllIn:pct(gross,allIn),netYield:pct(noi,allIn),netYieldAfterReserve:pct(cashAfterReserve,allIn),sellerHistoricalYield:pct(gross,d.sellerPurchase),equity:d.loanAmount!==null&&allIn!==null?round(allIn-d.loanAmount):null});
 d.cashOnCash=d.equity>0?pct(cashAfterReserve-d.annualDebtService,d.equity):null;
 d.targetMaxAllIn=d.targetYield>0&&cashAfterReserve>0?M.ratio([cashAfterReserve,100],d.targetYield,'floor'):null;
 d.targetMaxPrice=d.targetMaxAllIn!==null?Math.max(0,M.sum([d.targetMaxAllIn,-d.purchaseTax,-d.closingFees,-d.initialCapex])):null;
 if(d.targetYield!==null)warnings.push('תקרת מחיר לפי עלויות רכישה שהוזנו; אם הן משתנות עם המחיר, יש לחשב מחדש.');
 if(m.rightsStatus==='verified')warnings.push('תוספת זכויות לא תורגמה להכנסה: נדרש תרחיש פיתוח נפרד, היתר ועלות ביצוע.');
 if(marketComplete&&roll.length&& !clean(m.sources?.market))warnings.push('מחירי שכירות שוק שהוזנו עדיין ללא מקור כללי.');
 if(d.actualCollected!==null&&Math.abs(contractualAnnual-d.actualCollected)>Math.max(1,contractualAnnual*.05))warnings.push('פער בין שכירות חוזית שנתית לגבייה בפועל — לבדוק פיגורים, שינויי חוזים ותפוסה.');
 warnings.push('הנתונים מבוססים על מקורות שהוזנו; יש לאמתם מול אסמכתאות. אין אישור שווי/מימון. תשואה נטו לפני מימון ומס הכנסה.');
 const sensitivity=allIn>0?[[-10,10],[0,0],[10,0]].map(([rent,expense])=>{const v=round(gross*(1+rent/100)-operating*(1+expense/100));return {rent,expense,noi:v,netYield:pct(v,allIn),netYieldAfterReserve:pct(v-reserve,allIn)}}):[];
 return {mode:'income',version:'1.0',ready:!errors.length,errors,warnings,d,roll,sources:Object.fromEntries(Object.keys(sourceFields).map(k=>[k,clean(m.sources?.[k])])),propertyKind:m.propertyKind,planningClaim:clean(m.planningClaim,1200),planningVerified:clean(m.planningVerified,1200),rightsStatus:m.rightsStatus,rightsSource:clean(m.rightsSource,1000),remarks:clean(m.remarks,1000),sensitivity};
}
module.exports={calculate,defaults,types,fields,sourceFields};
