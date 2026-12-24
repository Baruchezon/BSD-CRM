'use strict';
// Monetary amounts rounded to agorot at the line level. No default market, tax or price assumptions.
const version='2.1';
const groups=[
 ['קרקע ורכישה',[['land','קרקע או זכות יזמית','manual'],['broker','תיווך רכישה','percentManual'],['purchase','מס רכישה','percentManual'],['legalLand','משפטי רכישה','percentManual']]],
 ['בנייה ישירה',[['sale','בנייה דירות יזם רגילות כולל ממ״ד','standardArea'],['gardenHome','בנייה דירות גן','gardenHomeArea'],['roofHome','בנייה פנטהאוז','roofHomeArea'],['owner','בנייה דירות תמורה כולל ממ״ד','ownerArea','renewal'],['commercial','בנייה מסחר ומשרדים','commercialArea'],['balcony','בנייה מרפסות שמש','balconyArea'],['roofBalcony','בנייה מרפסות גג','roofOutsideArea'],['core','ליבה, מעברים ושטחי שירות','core'],['basement','חפירה, דיפון ומרתפי חניה','basement'],['yard','פיתוח חצר ותשתיות','yard'],['openParking','קומת עמודים מפולשת לחניה','manual'],['parking','מתקני חניה','manual'],['parkingDig','חפירה למתקני חניה','manual'],['carLift','מעליות רכב','manual'],['demolition','הריסה ופינוי פסולת','demolition'],['otherBuild','בנייה נוספת','manual']]],
 ['תמורות ופינוי דיירים',[['rent','שכירות חלופית למשק בית לחודש','rentUnits','renewal'],['moveOut','הובלה לפינוי','families','renewal'],['moveBack','הובלה לחזרה','families','renewal'],['residentLaw','עורך דין דיירים','existing','renewal'],['residentSupervision','פיקוח דיירים','manual','renewal'],['residentComp','פיצוי כספי ותמורות נוספות','manual','renewal'],['sign','החתמת דיירים','manual','renewal']]],
 ['תכנון ויועצים',[['authoritySupport','ליווי מול רשויות','manual'],['architect','אדריכל','manual'],['engineer','קונסטרוקטור','manual'],['survey','מדידות','manual'],['soil','ביסוס קרקע','manual'],['thermal','יועץ תרמי','manual'],['sprinklers','ספרינקלרים','manual'],['fire','בטיחות אש','manual'],['radiation','יועץ קרינה','manual'],['siteSafety','בטיחות באתר','manual'],['ac','מיזוג','manual'],['electric','חשמל','manual'],['ndt','בדיקות אל הרס','manual'],['acoustic','אקוסטיקה','manual'],['access','נגישות','manual'],['plumbing','אינסטלציה','manual'],['traffic','תנועה וחניה','manual'],['protection','מיגון','manual'],['green','פיתוח ובנייה ירוקה','manual'],['agronomist','אגרונום','manual'],['render','הדמיות','manual'],['signage','שילוט','manual'],['otherConsult','יועצים נוספים','manual'],['appraisal','שמאות','manual'],['legal','משפטי יזם','manual'],['management','ניהול ביצוע לחודש','months'],['supervision','פיקוח וניהול פרויקט','manual'],['accounting','הנהלת חשבונות וביקורת','manual']]],
 ['אגרות ומסים',[['permit','אגרות בנייה עילית לדירות יזם','manual'],['permitOwner','אגרות בנייה לדירות תמורה','manual','renewal'],['permitBelow','אגרות מרתפים','manual'],['permitOutside','אגרות מרפסות','manual'],['connections','חיבור תשתיות','manual'],['parkingLevy','כופר חניה','manual'],['better','היטל השבחה','percentManual'],['gain','מס שבח על העסקה','percentManual'],['exchangeVAT','מע״מ תמורה שאינו בר קיזוז','percentManual','renewal'],['otherTax','מסים, היטלים ומע״מ תשומות בלתי ניתן לקיזוז','manual']]],
 ['רזרבות ושיווק',[['contingency','בלתי צפוי כאחוז מבנייה ישירה','percentDirect'],['insurance','ביטוח כאחוז מבנייה ישירה','percentDirect'],['brokerSales','תיווך ושירותי שיווק לפי דירות יזם','manual'],['ads','פרסום','manual'],['marketing','שיווק כאחוז מתקבולי ברוטו','percentGross'],['other','שונות','manual']]]
];
const fields={buildingCount:'מספר בניינים מתוכנן',workMonths:'חודשי ביצוע',accountMonths:'חודשי הנהלת חשבונות',parkingMachines:'מספר מתקני חניה',openParkingArea:'מ״ר קומת חניה מפולשת',parkingLevyCount:'מספר חניות בכופר',ndtTests:'מספר בדיקות אל הרס',months:'תקופת הפרויקט בחודשים',vat:'מע״מ על מכירות חייבות באחוזים',totalHomes:'סה״כ דירות בבניין החדש',existing:'דירות קיימות',replacement:'דירות תמורה',families:'משקי בית לפינוי',rentMonths:'חודשי שכירות חלופית',demolition:'שטח להריסה במ״ר',plot:'שטח מגרש במ״ר',core:'ליבה ושירות עילי נוסף במ״ר',basement:'מרתפים במ״ר',yard:'פיתוח חצר במ״ר',limitHomes:'תקרת דירות מאושרת',limitAbove:'תקרת שטח עילי מקורה מכל הסוגים במ״ר',limitBelow:'תקרת מרתפים במ״ר',finance:'עלות מימון ועמלות לכל התקופה ללא כפל ערבויות',guarantees:'עלות ערבויות שאינה כלולה במימון',equity:'הון עצמי מתוכנן'};
const num=v=> (typeof v==='number'||typeof v==='string'&&v.trim()!=='')&&Number.isFinite(+v)&&+v>=0&&+v<=1e12?+v:NaN;
const money=v=>Math.round((v+Number.EPSILON)*100)/100;
const sum=xs=>money(xs.reduce((a,b)=>a+b,0));
const clean=(v,n=500)=>typeof v==='string'?v.trim().slice(0,n):'';
const fmt=v=>Number.isFinite(v)?new Intl.NumberFormat('he-IL',{maximumFractionDigits:2}).format(v):'חסר';
const ils=v=>Number.isFinite(v)?fmt(v)+' ש״ח':'חסר';
const percent=v=>Number.isFinite(v)?fmt(v)+'%':'לא ניתן לחשב';
const fail=(status,message)=>Object.assign(Error(message),{status});
const method=t=>t==='renewal'?'פינוי בינוי':t==='new_build'?'בנייה חדשה':'';
const rowsFor=t=>groups.map(([g,rows])=>[g,rows.filter(r=>!r[3]||r[3]===t)]).filter(g=>g[1].length);
function calculate(model){
 const m=model&&typeof model==='object'?model:{},mode=m.mode,errors=[],warnings=[],d={},mix=[],lines=[],required=[];
 const error=(s)=>{if(errors.length<150)errors.push(s)};
 if(!method(mode))error('יש לבחור סוג פרויקט');
 const isRenewal=mode==='renewal';
 for(const [k,label] of Object.entries(fields)){
   if(!isRenewal&&['existing','replacement','families','rentMonths'].includes(k)){d[k]=0;continue}
   const v=num(m.data?.[k]),optional=['plot','limitHomes','limitAbove','limitBelow','equity','buildingCount','workMonths','accountMonths','parkingMachines','openParkingArea','parkingLevyCount','ndtTests'].includes(k);
   d[k]=v;if(!Number.isFinite(v)&&!optional&&!(['rate','benchmark'].includes(m.financeMode)&&k==='finance'||m.financeMode==='benchmark'&&k==='guarantees'))error('נתון חסר: '+label);
   if(!Number.isFinite(v)&&optional)warnings.push('לא אומת: '+label);
 }
 for(const k of ['months','totalHomes','existing','replacement','families','rentMonths','limitHomes','buildingCount','workMonths','accountMonths','parkingMachines','parkingLevyCount','ndtTests'])if(Number.isFinite(d[k])&&!Number.isInteger(d[k]))error(fields[k]+' חייב להיות מספר שלם');
 if(!(d.months>=1&&d.months<=180))error('משך הפרויקט חייב להיות בין חודש ל 180 חודשים');
 if(d.vat>100)error('שיעור המע״מ אינו תקין');
 if(isRenewal&&(!(d.existing>0)||!(d.replacement>0)||d.replacement>d.totalHomes||!(d.demolition>0)||d.families>d.existing||d.rentMonths>d.months||(d.families>0&&!(d.rentMonths>0))||(d.families===0&&d.rentMonths>0)))error('בדיקת עקביות פינוי, תמורות ותקופות');
 if(isRenewal&&d.replacement!==d.existing&&!clean(m.exception))error('יש לתעד את ההפרש בין דירות קיימות לדירות תמורה');
 for(const k of ['planning','prices','costSource','taxSource','financeSource'])if(!clean(m.sources?.[k]))error('נדרש מקור ותאריך: '+({planning:'תכנון וזכויות',prices:'מחירי מכר',costSource:'עלויות',taxSource:'מיסוי ומע״מ',financeSource:'מימון'}[k]));
 if(isRenewal&&!clean(m.sources?.agreement))error('נדרש מקור להסכמות התמורה');
 if(!Array.isArray(m.mix)||!m.mix.length||m.mix.length>120)error('יש להוסיף תמהיל יחידות תקין');
 d.saleCount=0;d.replacementCount=0;d.saleArea=0;d.standardArea=0;d.gardenHomeArea=0;d.roofHomeArea=0;d.roofOutsideArea=0;d.gardenOutsideArea=0;d.ownerArea=0;d.commercialArea=0;d.balconyArea=0;d.gross=0;d.net=0;d.taxableGross=0;d.sellableM2=0;d.exteriorSellableM2=0;
 for(const [i,x] of (Array.isArray(m.mix)?m.mix.slice(0,120):[]).entries()){
   const kind=x?.kind,n=num(x?.count),area=num(x?.area),outside=num(x?.outside),label=clean(x?.label,120);
   if(!['sale','garden','roof','owner','commercial','extra'].includes(kind)||kind==='owner'&&!isRenewal||!label||!Number.isInteger(n)||n<1||n>10000||!Number.isFinite(area)||!Number.isFinite(outside)||kind!=='extra'&&area<=0||kind==='extra'&&(area!==0||outside!==0)){error('תמהיל, שורה '+(i+1));continue}
   const owner=kind==='owner',basis=x?.priceMode==='unit'?'unit':'sqm',tax=owner?'none':x?.tax;
   const rate=owner?0:num(x?.rate),outRate=owner||basis==='unit'||outside===0?0:num(x?.outRate);
   const invalidPrice=!owner&&(!Number.isFinite(rate)||rate<=0||!Number.isFinite(outRate)||!['gross','net','exempt'].includes(tax)||kind==='extra'&&basis!=='unit'||!Number.isFinite(d.vat));
   if(invalidPrice)error('מחיר, בסיס מע״מ או שיטת מחיר חסרים בשורה '+(i+1));
   if(tax==='exempt'&&!clean(x?.source,300))error('נדרש נימוק למכר פטור בשורה '+(i+1));
   const price=owner||invalidPrice?0:money(n*(basis==='unit'?rate:area*rate+outside*outRate)),gross=owner||invalidPrice?0:tax==='net'?money(price*(1+d.vat/100)):price,net=owner||invalidPrice?0:tax==='gross'?money(price/(1+d.vat/100)):price;
   if(!Number.isFinite(gross)||gross>1e12){error('סכום לא תקין בשורה '+(i+1));continue}
   if(['sale','garden','roof'].includes(kind)){d.saleCount+=n;d.saleArea+=n*area;d[kind==='garden'?'gardenHomeArea':kind==='roof'?'roofHomeArea':'standardArea']+=n*area}
   if(owner){d.replacementCount+=n;d.ownerArea+=n*area}
   if(kind==='commercial')d.commercialArea+=n*area;
   const outsideKind=['balcony','roof','garden'].includes(x.outsideKind)?x.outsideKind:'balcony';d[outsideKind==='garden'?'gardenOutsideArea':outsideKind==='roof'?'roofOutsideArea':'balconyArea']+=n*outside;d.gross+=gross;d.net+=net;
   if(!owner&&(['sale','garden','roof','commercial'].includes(kind))){d.sellableM2+=n*area;d.exteriorSellableM2+=n*outside}
   if(tax==='gross'||tax==='net')d.taxableGross+=gross;
   mix.push({label,kind,count:n,area,outside,outsideKind,rate,outRate,basis,tax,gross,net,source:clean(x.source,300)});
 }
 if(d.saleCount+d.replacementCount!==d.totalHomes||d.replacementCount!==d.replacement)error('סך הדירות בתמהיל אינו תואם לסך הדירות או דירות התמורה');
 if(!(d.net>0))error('אין תקבולי מכר מחושבים');
 if(Number.isFinite(d.limitHomes)&&d.totalHomes>d.limitHomes)error('חריגה מתקרת יחידות מאושרת');
 d.above=d.saleArea+d.ownerArea+d.commercialArea+d.core;
 if(Number.isFinite(d.limitAbove)&&d.above>d.limitAbove+0.001)error('חריגה משטח עילי מאושר');
 if(Number.isFinite(d.limitBelow)&&d.basement>d.limitBelow+0.001)error('חריגה משטח תת קרקעי מאושר');
 if(d.gardenOutsideArea>d.yard)error('שטחי גינות בתמהיל עולים על שטח פיתוח חצר');
 d.rentUnits=d.families*d.rentMonths;d.direct=0;d.once=1;d.appraisalUnits=isRenewal?d.existing:(Number.isFinite(d.buildingCount)?d.buildingCount:1);d.builtOutside=d.balconyArea+d.roofOutsideArea;
 const landQty=num(m.costs?.land?.qty),landRate=num(m.costs?.land?.rate);d.landValue=landQty===0?0:landQty*landRate;
 const autoAllowed=new Set(['once','totalHomes','saleCount','buildingCount','months','workMonths','accountMonths','existing','appraisalUnits','saleArea','ownerArea','basement','builtOutside','parkingMachines','openParkingArea','parkingLevyCount','ndtTests','landValue']);
 for(const [group,items] of rowsFor(mode))for(const [key,label,basis] of items){
   const item=m.costs?.[key]||{},pct=basis.startsWith('percent');
   const useAuto=(basis==='manual'||basis==='percentManual')&&(item.qty===undefined||item.qty===null||String(item.qty).trim()==='')&&autoAllowed.has(item.autoBasis);
   const qty=basis==='manual'||basis==='percentManual'?(useAuto?d[item.autoBasis]:num(item.qty)):basis==='percentDirect'?d.direct:basis==='percentGross'?d.gross:d[basis];
   // A zero quantity is a documented zero only if the manual quantity was explicitly provided; all nonzero bases require a rate.
   const suppliedRate=num(item.rate),rate=Number.isFinite(suppliedRate)?suppliedRate:qty===0?0:NaN;
   if(!Number.isFinite(qty)||!Number.isFinite(rate)||pct&&rate>100){error('עלות חסרה או לא תקינה: '+label);continue}
   if((['sale','gardenHome','roofHome','owner','commercial','demolition','rent'].includes(key))&&qty>0&&rate===0)error('נדרש מחיר חיובי: '+label);
   const amount=money(qty*rate/(pct?100:1));if(!Number.isFinite(amount)||amount>1e12){error('סכום חריג: '+label);continue}
   if(group==='בנייה ישירה')d.direct=money(d.direct+amount);
   lines.push({key,group,label,basis,qty,rate,pct,amount,autoBasis:useAuto?item.autoBasis:undefined,source:clean(item.source,300)});
 }
 if(!(d.direct>0))error('חסרות עלויות בנייה ישירה');
 if(m.financeMode==='benchmark'){
 const f=num(m.data?.financePct),s=num(m.data?.securityPct),g=num(m.data?.guaranteePct);if(![f,s,g].every(Number.isFinite)||Math.max(f,s,g)>100)error('שיעורי מימון וערבויות במחירון אינם תקינים');
 d.financePct=f;d.securityPct=s;d.guaranteePct=g;d.financeBase=sum(lines.map(x=>x.amount));d.finance=money(d.financeBase*f/100);d.guarantees=money(d.direct*s/100+d.gross*g/100);
 warnings.push('מימון לפי מחירון הרצליה: אחוז מכל ההוצאות לפני מימון וערבויות, וערבויות לפי בנייה ישירה ומכר ברוטו. בסיס המימון הוא אומדן אחיד ולא בהכרח נוסחת העסקה המקורית. אין מדובר בהצעת אשראי.');
 }
 if(m.financeMode==='rate'){const loan=num(m.data?.avgLoan),rate=num(m.data?.annualRate),fees=num(m.data?.bankFees);if(![loan,rate,fees].every(Number.isFinite)||rate>100)error('נתוני מימון: יתרה ממוצעת, ריבית שנתית ועמלות');d.avgLoan=loan;d.annualRate=rate;d.bankFees=fees;d.finance=money(loan*rate/100*d.months/12+fees)}
 d.financeTotal=money(d.finance+d.guarantees);d.cost=money(sum(lines.map(x=>x.amount))+d.financeTotal);d.gross=money(d.gross);d.net=money(d.net);d.vatAmount=money(d.gross-d.net);d.profit=money(d.net-d.cost);d.onCost=d.cost>0?d.profit/d.cost*100:NaN;d.margin=d.net>0?d.profit/d.net*100:NaN;d.annual=d.months>0?d.profit*12/d.months:NaN;d.onEquity=d.equity>0?d.profit/d.equity*100:NaN;d.breakEven=d.net>0?d.cost/d.net*100:NaN;
 if(!Number.isFinite(d.cost)||!(d.cost>0)||d.cost>1e12)error('סה״כ עלויות לא תקין');
 // Price sensitivity is recomputed with same VAT and variable marketing base; costs increase independently.
 const sensitivity=[];
 for(const [sales,cost] of [[-10,0],[-5,5],[0,0],[0,10],[5,0],[10,-5]]){const net=money(d.net*(1+sales/100)),variable=sum(lines.filter(x=>x.basis==='percentGross').map(x=>x.amount))*sales/100,finVariable=m.financeMode==='benchmark'?variable*d.financePct/100+d.gross*sales/100*d.guaranteePct/100:0,total=money((d.cost+variable+finVariable)*(1+cost/100));sensitivity.push({sales,cost,net,total,profit:money(net-total),onCost:total>0?(net-total)/total*100:NaN})}
 // Equivalent to the workbook's incremental price per square metre; only sqm-priced sale lines are affected.
 for(const delta of [-1000,-500,500,1000]){
  let grossDelta=0,netDelta=0,valid=true;
  for(const x of mix.filter(r=>r.kind!=='owner'&&r.basis==='sqm')){if(x.rate+delta<=0||(x.outside>0&&x.outRate+delta<0)){valid=false;break}const p=x.count*(x.area+x.outside)*delta;grossDelta+=x.tax==='net'?p*(1+d.vat/100):p;netDelta+=x.tax==='gross'?p/(1+d.vat/100):p}
  if(!valid||!mix.some(x=>x.kind!=='owner'&&x.basis==='sqm'))continue;const net=money(d.net+netDelta),variable=sum(lines.filter(x=>x.basis==='percentGross').map(x=>grossDelta*x.rate/100)),finVariable=m.financeMode==='benchmark'?variable*d.financePct/100+grossDelta*d.guaranteePct/100:0,total=money(d.cost+variable+finVariable);sensitivity.push({delta,net,total,profit:money(net-total),onCost:total>0?(net-total)/total*100:NaN})
 }
 const nQuarter=Number.isInteger(d.months)&&d.months<=180?Math.ceil(d.months/3):0,flow=[];
 if(Array.isArray(m.flow)&&m.flow.length){
  let out=0,ins=0,cumulative=0,peak=0;
  if(m.flow.length!==nQuarter)error('מספר רבעונים אינו תואם לתקופת הפרויקט');
  for(const [i,q] of m.flow.slice(0,60).entries()){
    const o=num(q.cost),r=num(q.revenue);if(!Number.isFinite(o)||!Number.isFinite(r)||o>100||r>100){error('תזרים רבעון '+(i+1));continue}
    const spend=money(d.cost*o/100),income=money(d.net*r/100);out+=o;ins+=r;cumulative=money(cumulative+income-spend);peak=Math.max(peak,-cumulative);flow.push({quarter:i+1,o,r,spend,income,cumulative})
  }
  if(Math.abs(out-100)>0.00001||Math.abs(ins-100)>0.00001)error('סכום אחוזי התזרים בכל צד חייב להיות 100');
  d.peakFunding=peak;
 }else warnings.push('לא הוזן תזרים רבעוני; אין אומדן לשיא צורך באשראי');
 if(d.saleCount>0&&d.sellableM2>0)d.avgPrice=d.gross/d.sellableM2;
 if(m.pricebookRevision)warnings.push('נעשה שימוש במחירון היסטורי ובהנחות עבודה הניתנים לשינוי. אין זה מחירון שוק עדכני או אישור מס. חריגים, שיעורי מס, תיווך וביטוח מחייבים בדיקה.');
 for(const a of Array.isArray(m.assumptions)?m.assumptions.slice(0,40):[])if(clean(a,500))warnings.push(clean(a,500));
 warnings.push('כל העלויות ללא מע״מ בר קיזוז. הוצאות מימון וערבויות הן תקציב לתקופה, לא הצעת בנק. רווח לפני מס הכנסה; חישוב רגישות אינו הערכת שווי.');
 return {version,mode,ready:errors.length===0,errors,warnings,d,mix,lines,sensitivity,flow,sources:Object.fromEntries(Object.entries(m.sources||{}).filter(([k])=>['planning','prices','costSource','taxSource','financeSource','agreement'].includes(k)).map(([k,v])=>[k,clean(v)])),exception:clean(m.exception,1000)};
}
module.exports={version,groups,fields,rowsFor,calculate,method,fmt,ils,percent,clean,fail};
