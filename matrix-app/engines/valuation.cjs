'use strict';
// An evidence-led comparable estimate, not a certified appraisal.
// Prices of closed transactions only; no default adjustment factors.
const num=v=>(typeof v==='number'||typeof v==='string'&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(v.trim()))&&Number.isFinite(+v)?+v:NaN;
const clean=(v,limit=500)=>typeof v==='string'?v.trim().slice(0,limit):'';
const M=require('./money.cjs'),money=M.money;
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v?Date.parse(v):NaN;
const adjustments={time:'מועד עסקה',location:'מיקום',floor:'קומה ומעלית',condition:'מצב וגיל',layout:'תכנון ושטח',extras:'חניה, מחסן ומרפסת',rights:'זכויות והיבט משפטי'};
const fields={area:'שטח פנימי עקבי במ״ר',askingPrice:'מחיר מבוקש ש״ח',asOf:'מועד ההערכה YYYY-MM-DD',areaBasis:'בסיס מדידת השטח (רישום/מדידה)',subjectSource:'תיאור הנכס ומקור (כולל קומה, מצב, חניה וכו׳)'};
function defaults(){return {mode:'valuation',data:{},comparables:[],remarks:''}}
function calculate(model={}){
 const d={},errors=[],warnings=[],rows=[],m=model.data||{};
 d.area=num(m.area);d.askingPrice=num(m.askingPrice);d.asOf=clean(m.asOf,10);d.areaBasis=clean(m.areaBasis);d.subjectSource=clean(m.subjectSource);
 if(!(d.area>0&&d.area<1e6)||!Number.isFinite(date(d.asOf))||!d.areaBasis||!d.subjectSource)errors.push('נדרש שטח תקין, בסיס מדידה, מועד הערכה ואסמכתא לנכס');
 if(!Number.isFinite(d.askingPrice)||d.askingPrice<=0)d.askingPrice=null;
 if(!Array.isArray(model.comparables)||model.comparables.length<3||model.comparables.length>30)errors.push('נדרשות לפחות שלוש עסקאות מכר סגורות, נפרדות ומאומתות');
 const seen=new Set(),unrounded=[];
 for(const [i,x] of (Array.isArray(model.comparables)?model.comparables.slice(0,30):[]).entries()){
  const id=clean(x.id,180),address=clean(x.address),source=clean(x.source),asOf=clean(x.asOf,10),saleDate=date(asOf),price=num(x.price),area=num(x.area),weight=num(x.weight),justification=clean(x.justification),basis=clean(x.areaBasis);
  if(!id||seen.has(id)||!address||!source||!Number.isFinite(saleDate)||saleDate>date(d.asOf)||!(price>0&&price<=1e12)||!(area>0&&area<=1e6)||!(weight>0&&weight<=100)||!justification||basis!==d.areaBasis||x.closed!==true){errors.push('עסקה '+(i+1)+': נדרש מקור עסקה סגורה, שטח בבסיס אחיד, תאריך, משקל ונימוק; אין כפילות');continue}
  seen.add(id);
  let net=0,absolute=0,valid=true;
  const details=[];
  for(const [k,l] of Object.entries(adjustments)){
   const p=num(x.adjustments?.[k]?.pct),e=clean(x.adjustments?.[k]?.source);
   if(!Number.isFinite(p)||Math.abs(p)>35||!e){errors.push('עסקה '+(i+1)+': התאמה או נימוק חסר – '+l);valid=false;continue}
   net+=p;absolute+=Math.abs(p);details.push({label:l,pct:p,source:e});
  }
  if(!valid)continue;
  if(absolute>35){errors.push('עסקה '+(i+1)+': סכום מוחלט של ההתאמות עולה על 35%; נדרשת עסקה דומה יותר');continue}
  if(date(d.asOf)-saleDate>730*864e5)warnings.push('עסקה '+(i+1)+' ישנה משנתיים; יש להסביר את הרלוונטיות והמשקל');
  const raw=price/area,adjusted=raw*(1+net/100);
  rows.push({id,address,source,asOf,price,area,weight,justification,raw:money(raw),adjusted:money(adjusted),adjustmentTotal:net,absolute,details});unrounded.push({adjusted,weight});
 }
 if(rows.length<3)errors.push('אין שלוש עסקאות תקפות לחישוב');
 const w=rows.reduce((s,x)=>s+x.weight,0);
 if(!errors.length&&w>0){
  const estimatePerSqm=unrounded.reduce((s,x)=>s+x.adjusted*x.weight,0)/w;
  d.estimatePerSqm=money(estimatePerSqm);
  d.estimate=money(estimatePerSqm*d.area);
  d.rangeLow=money(Math.min(...unrounded.map(x=>x.adjusted))*d.area);
  d.rangeHigh=money(Math.max(...unrounded.map(x=>x.adjusted))*d.area);
  d.askGap=d.askingPrice===null?null:money(d.askingPrice-d.estimate);
 }else Object.assign(d,{estimate:null,rangeLow:null,rangeHigh:null,askGap:null});
 warnings.push('אומדן השווי והטווח מחושבים מהמחירים המתואמים לפני עיגול תצוגה למ״ר.');
 warnings.push('טווח עסקאות מתואמות, לא רווח בר סמך; המשקלים וההתאמות מחייבים בדיקה מקצועית. אין לראות בהערכה שומה חתומה. אין להוסיף זכויות שכבר נכללו בהשוואה.');
 warnings.push('מס שבח תלוי בנתוני המוכר, תאריכי רכישה ומכירה, הוצאות ופטורים. השתמש במחשבון הרשמי ולא בשיעור קבוע; אין חישוב מס אוטומטי.');
 return {mode:'valuation',version:'1.0',ready:!errors.length,errors,warnings,d,rows,remarks:clean(model.remarks,1000)};
}
module.exports={calculate,defaults,fields,adjustments};
