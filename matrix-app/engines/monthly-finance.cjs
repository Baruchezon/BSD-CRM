'use strict';
const M=require('./money.cjs');
const num=v=>(typeof v==='number'||typeof v==='string'&&/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(v.trim()))&&Number.isFinite(+v)&&+v>=0&&+v<=1e12?+v:NaN;
const cents=v=>{const n=num(v);return Number.isFinite(n)&&M.money(n)===n?n:NaN};
const present=v=>typeof v==='string'&&v.trim().length>0;
function calculate(plan,context){
 const p=plan&&typeof plan==='object'?plan:{},d=context||{},errors=[],warnings=[],flow=[];
 const error=s=>errors.push(s),eq=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&M.cents(a)===M.cents(b);
 const annualRate=num(p.annualRate),bankFees=cents(p.bankFees),guaranteeBudget=cents(p.guarantees),equityBudget=cents(d.equity);
 const interestBasis=p.interestBasis,guaranteeMode=p.guaranteeMode;
 const facilityLimit=p.facilityLimit===undefined||p.facilityLimit===null||p.facilityLimit===''?null:cents(p.facilityLimit);
 if(p.costExcludesFinance!==true)error('מימון חודשי: נדרש אישור מפורש שעלות הפרויקט בלוח אינה כוללת ריבית, עמלות וערבויות');
 if(!present(p.source)||!present(d.source))error('מימון חודשי: נדרש מקור לתנאי האשראי ותאריך');
 if(!['opening','average','closing'].includes(interestBasis)||!Number.isFinite(annualRate)||annualRate>100)error('מימון חודשי: נדרש בסיס יתרה ושיעור ריבית שנתית באחוזים');
 if(!Number.isFinite(bankFees)||!Number.isFinite(guaranteeBudget)||!['separate','included'].includes(guaranteeMode))error('מימון חודשי: נדרשים סכומי עמלות, ערבויות והגדרת הכללה');
 if(guaranteeMode==='included'&&guaranteeBudget!==0)error('מימון חודשי: ערבויות הכלולות בעמלות אינן תקציב נוסף; יש להזין אפס נוסף');
 if(facilityLimit!==null&&!Number.isFinite(facilityLimit))error('מימון חודשי: מסגרת האשראי אינה תקינה');
 if(!Number.isFinite(equityBudget))error('מימון חודשי: נדרש הון עצמי מתוכנן מפורש');
 if(!Number.isInteger(d.months)||d.months<1||d.months>180||!Array.isArray(p.rows)||p.rows.length!==d.months)error('מימון חודשי: מספר שורות חייב להתאים לתקופת הפרויקט');
 if(!Number.isFinite(d.revenue)||!Number.isFinite(d.cost))error('מימון חודשי: חסרים תקבולים ועלויות פרויקט להשוואה');
 if(errors.length)return {ready:false,errors,warnings,flow,summary:null};
 let cash=0,debt=0,peakDebt=0,interestTotal=0;
 const totals={revenue:0,cost:0,equity:0,draw:0,repay:0,fees:0,guarantees:0};
 for(const [i,r] of p.rows.entries()){
  const v=Object.fromEntries(Object.keys(totals).map(k=>[k,cents(r?.[k])]));
  if(r?.month!==undefined&&r.month!==i+1){error('מימון חודשי: סדר חודשי לוח שגוי '+(i+1));break}
  const missing=Object.keys(v).filter(k=>!Number.isFinite(v[k]));
  if(missing.length){error('מימון חודשי: חודש '+(i+1)+' — נדרש סכום מפורש בשדות '+missing.join(', '));break}
  if(v.draw>0&&v.repay>0)error('מימון חודשי: חודש '+(i+1)+' — משיכה ופירעון באותו חודש אינם מאפשרים לאמוד חשיפת יתרה לפי בסיס חודשי; נדרש לוח מתוקן או תקציב מוסכם');
  if(guaranteeMode==='included'&&v.guarantees!==0)error('מימון חודשי: כפל ערבות בחודש '+(i+1));
  const openingDebt=debt,openingCash=cash;
  debt=M.sum([debt,v.draw,-v.repay]);
  if(debt<0)error('מימון חודשי: פירעון עולה על יתרת חוב בחודש '+(i+1));
  const interest=interestBasis==='average'?M.ratio([M.sum([openingDebt,debt]),annualRate],2400):M.ratio([interestBasis==='opening'?openingDebt:debt,annualRate],1200);
  if(!Number.isFinite(interest)||interest<0)error('מימון חודשי: ריבית לא תקינה בחודש '+(i+1));
  cash=M.sum([openingCash,v.revenue,v.equity,v.draw,-v.cost,-v.repay,-v.fees,-v.guarantees,-interest]);
  if(cash<0)error('מימון חודשי: יתרת מזומן שלילית בחודש '+(i+1)+'; חסר מקור מימון מתועד');
  peakDebt=Math.max(peakDebt,openingDebt,debt);
  if(facilityLimit!==null&&peakDebt>facilityLimit)error('מימון חודשי: משיכה חורגת ממסגרת האשראי בחודש '+(i+1));
  for(const k of Object.keys(totals))totals[k]=M.sum([totals[k],v[k]]);
  interestTotal=M.sum([interestTotal,interest]);
  flow.push({month:i+1,...v,openingDebt,closingDebt:debt,interest,openingCash,closingCash:cash});
 }
 if(flow.length!==d.months)error('מימון חודשי: לוח חלקי');
 if(!eq(totals.revenue,d.revenue))error('מימון חודשי: סך התקבולים בלוח אינו שווה לתקבולי המכר ללא מע״מ');
 if(!eq(totals.cost,d.cost))error('מימון חודשי: סך עלויות בלוח אינו שווה לעלויות הפרויקט לפני מימון וערבויות');
 if(!eq(totals.equity,equityBudget))error('מימון חודשי: סך הון עצמי בלוח אינו שווה להון העצמי המתוכנן');
 if(!eq(totals.fees,bankFees))error('מימון חודשי: סך עמלות בלוח אינו שווה לתקציב העמלות');
 if(!eq(totals.guarantees,guaranteeMode==='included'?0:guaranteeBudget))error('מימון חודשי: סך ערבויות בלוח אינו שווה לתקציב הערבויות הנפרד');
 if(!eq(debt,0)||!eq(totals.draw,totals.repay))error('מימון חודשי: נותר חוב בסוף תקופת הפרויקט; יש לכלול פירעון סופי');
 if(errors.length)return {ready:false,errors,warnings,flow:[],summary:null};
 const finance=M.sum([interestTotal,bankFees]),guarantees=totals.guarantees;
 const expectedCash=M.sum([totals.equity,totals.revenue,-totals.cost,-finance,-guarantees]);
 if(!eq(cash,expectedCash))return {ready:false,errors:['מימון חודשי: אי התאמה חשבונאית ביתרת מזומן סופית'],warnings,flow:[],summary:null};
 warnings.push('מימון חודשי אומדן לפי יתרת פתיחה/סגירה/ממוצע חודשית שנבחרה, ריבית שנתית חלקי 12; אין עוגן יומי או ריבית מצטברת אוטומטית. תזמון תוך-חודשי, תנאי הבנק, מע״מ במזומן והוצאות אחרות מחייבים אימות נפרד.');
 if(facilityLimit===null)warnings.push('לא הוזנה מסגרת אשראי מאושרת; שיא יתרת חוב אינו אישור מסגרת בנק.');
 return {ready:true,errors,warnings,flow,summary:{source:p.source.trim().slice(0,500),costExcludesFinance:true,interestBasis,annualRate,bankFees,guaranteeMode,guarantees,interestTotal,finance,peakDebt,facilityLimit,endingDebt:debt,endingCash:cash,totals}};
}
module.exports={calculate};
