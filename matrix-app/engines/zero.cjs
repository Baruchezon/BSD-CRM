'use strict';
// Monetary amounts rounded to agorot at the line level. No default market, tax or price assumptions.
const version='2.9';
const targetOnCost=18;
const {LEGACY_ROWS,PROFESSIONAL_ROWS}=require('./cohort-limits.cjs');
const Consideration=require('./consideration.cjs');
const LegalFee=require('./legal-fee.cjs');
const M=require('./money.cjs'),RevenueCosts=require('./revenue-costs.cjs'),MonthlyFinance=require('./monthly-finance.cjs'),Stress=require('./stress.cjs'),ConstructionCostScope=require('./construction-cost-scope.cjs');
const groups=[
 ['קרקע ורכישה',[['land','עלות הרכישה','manual'],['broker','תיווך רכישה','percentManual'],['purchase','מס רכישה','percentManual'],['legalLand','משפטי רכישה','percentManual']]],
 ['בנייה ישירה',[['sale','בנייה דירות יזם רגילות כולל ממ״ד','standardArea'],['gardenHome','בנייה דירות גן','gardenHomeArea'],['roofHome','בנייה פנטהאוז','roofHomeArea'],['owner','בנייה דירות תמורה כולל ממ״ד','ownerArea','renewal'],['commercial','בנייה מסחר ומשרדים','commercialArea'],['balcony','בנייה מרפסות שמש','balconyArea'],['roofBalcony','בנייה מרפסות גג','roofOutsideArea'],['core','ליבה, מעברים ושטחי שירות','core'],['basement','חפירה, דיפון ומרתפי חניה','basement'],['yard','פיתוח חצר ותשתיות','yard'],['openParking','קומת עמודים מפולשת לחניה','manual'],['parking','מתקני חניה','manual'],['parkingDig','חפירה למתקני חניה','manual'],['carLift','מעליות רכב','manual'],['demolition','הריסה ופינוי פסולת','demolition'],['strength','חיזוק ושיפוץ מבנה קיים','manual','strengthen'],['otherBuild','בנייה נוספת','manual']]],
 ['תמורות ופינוי דיירים',[['rent','שכירות חלופית למשק בית לחודש','rentUnits','renewal'],['moveOut','הובלה לפינוי','families','renewal'],['moveBack','הובלה לחזרה','families','renewal'],['residentLaw','עורך דין דיירים','existing','renewal'],['residentSupervision','פיקוח דיירים','manual','renewal'],['residentComp','פיצוי כספי ותמורות נוספות','manual','renewal'],['sign','החתמת דיירים','manual','renewal']]],
 ['תכנון ויועצים',[['authoritySupport','ליווי מול רשויות','manual'],['architect','אדריכל','manual'],['engineer','קונסטרוקטור','manual'],['survey','מדידות','manual'],['soil','ביסוס קרקע','manual'],['thermal','יועץ תרמי','manual'],['sprinklers','ספרינקלרים','manual'],['fire','בטיחות אש','manual'],['radiation','יועץ קרינה','manual'],['siteSafety','בטיחות באתר','manual'],['ac','מיזוג','manual'],['electric','חשמל','manual'],['ndt','בדיקות אל הרס','manual'],['acoustic','אקוסטיקה','manual'],['access','נגישות','manual'],['plumbing','אינסטלציה','manual'],['traffic','תנועה וחניה','manual'],['protection','מיגון','manual'],['green','פיתוח ובנייה ירוקה','manual'],['agronomist','אגרונום','manual'],['render','הדמיות','manual'],['signage','שילוט','manual'],['otherConsult','יועצים נוספים','manual'],['appraisal','שמאות','manual'],['legal','משפטי יזם','manual'],['management','ניהול ביצוע לחודש','months'],['supervision','פיקוח וניהול פרויקט','manual'],['accounting','הנהלת חשבונות וביקורת','manual']]],
 ['אגרות ומסים',[['permit','אגרות בנייה עילית לדירות יזם','manual'],['permitOwner','אגרות בנייה לדירות תמורה','manual','renewal'],['permitBelow','אגרות מרתפים','manual'],['permitOutside','אגרות מרפסות','manual'],['connections','חיבור תשתיות','manual'],['parkingLevy','כופר חניה','manual'],['better','היטל השבחה','percentManual'],['gain','מס שבח על העסקה','percentManual'],['exchangeVAT','מע״מ תמורה שאינו בר קיזוז','percentManual','renewal'],['otherTax','מסים, היטלים ומע״מ תשומות בלתי ניתן לקיזוז','manual']]],
 ['רזרבות ושיווק',[['contingency','בלתי צפוי כאחוז מבנייה ישירה','percentDirect'],['insurance','ביטוח כאחוז מבנייה ישירה','percentDirect'],['brokerSales','תיווך ושירותי שיווק לפי דירות יזם','manual'],['ads','פרסום','manual'],['marketing','שיווק כאחוז מתקבולי ברוטו','percentGross'],['other','שונות','manual']]]
];
const fields={buildingCount:'מספר בניינים מתוכנן',workMonths:'חודשי ביצוע',accountMonths:'חודשי הנהלת חשבונות',parkingMachines:'מספר מתקני חניה',openParkingArea:'מ״ר קומת חניה מפולשת',parkingLevyCount:'מספר חניות בכופר',ndtTests:'מספר בדיקות אל הרס',months:'תקופת הפרויקט בחודשים',vat:'מע״מ על מכירות חייבות באחוזים',totalHomes:'סה״כ דירות בבניין החדש',existing:'דירות קיימות',replacement:'דירות תמורה',families:'משקי בית לפינוי',rentMonths:'חודשי שכירות חלופית',demolition:'שטח להריסה במ״ר',plot:'שטח מגרש במ״ר',core:'ליבה ושירות עילי נוסף במ״ר',basement:'מרתפים במ״ר',yard:'פיתוח חצר במ״ר',limitHomes:'תקרת דירות מאושרת',limitAbove:'תקרת שטח עילי מקורה מכל הסוגים במ״ר',limitBelow:'תקרת מרתפים במ״ר',finance:'עלות מימון ועמלות לכל התקופה ללא כפל ערבויות',guarantees:'עלות ערבויות שאינה כלולה במימון',equity:'הון עצמי מתוכנן'};
const num=v=> (typeof v==='number'||typeof v==='string'&&/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(v.trim()))&&Number.isFinite(+v)&&+v>=0&&+v<=1e12?+v:NaN;
const money=M.money,sum=M.sum;
const purchaseDefaults=Object.freeze({land:'purchase_cost_not_included',broker:'purchase_brokerage_default_zero',purchase:'purchase_tax_not_included',better:'betterment_levy_not_included'});
const purchaseDefaultText=Object.freeze({purchase_cost_not_included:'עלות הרכישה לא נלקחה בחשבון — אפס זמני בהנחת עבודה בלבד; יש לעדכן את מחיר הקרקע או הזכות היזמית בפועל.',purchase_brokerage_default_zero:'תיווך רכישה הוערך באפס זמני בלבד; ניתן לעדכן לפי הסכם בפועל.',purchase_tax_not_included:'מס רכישה לא נלקח בחשבון — חושב מס רכישה אפס זמני בהנחת עבודה בלבד; לא נקבע פטור או מס מאומת. יש לאמת את החבות והבסיס ולעדכן.',betterment_levy_not_included:'היטל השבחה לא נלקח בחשבון — אפס זמני בהנחת עבודה בלבד; אין בכך קביעת פטור. יש לאמת ולעדכן את החבות בפועל.'});
const blank=v=>v===undefined||v===null||typeof v==='string'&&v.trim()==='';
const clean=(v,n=500)=>typeof v==='string'?v.trim().slice(0,n):'';
const fmt=v=>Number.isFinite(v)?new Intl.NumberFormat('he-IL',{maximumFractionDigits:2}).format(v):'חסר';
const ils=v=>Number.isFinite(v)?fmt(v)+' ש״ח':'חסר';
const percent=v=>Number.isFinite(v)?fmt(v)+'%':'לא ניתן לחשב';
const fail=(status,message)=>Object.assign(Error(message),{status});
const method=t=>t==='renewal'?'פינוי בינוי':t==='strengthen'?'חיזוק והרחבה ללא הריסה':t==='new_build'?'בנייה חדשה':'';
const rowsFor=t=>groups.map(([g,rows])=>[g,rows.filter(r=>!r[3]||r[3]===t||t==='strengthen'&&r[3]==='renewal').map(r=>t==='strengthen'&&r[0]==='owner'?[r[0],'בנייה של תוספת פנימית לדירות נשמרות','ownerExtension',r[3]]:r)]).filter(g=>g[1].length);
function calculateLegacy(model,validatedLimit=LEGACY_ROWS){
 const rowLimit=validatedLimit===PROFESSIONAL_ROWS?PROFESSIONAL_ROWS:LEGACY_ROWS;
 const m=model&&typeof model==='object'?model:{},mode=m.mode,errors=[],warnings=[],d={},mix=[],lines=[],required=[];
 const error=(s)=>{if(errors.length<150)errors.push(s)};
 if(!method(mode))error('יש לבחור סוג פרויקט');
 if(m.financeMode!==undefined&&!['budget','rate','benchmark','selected_rates','monthly'].includes(m.financeMode))error('שיטת מימון לא תקינה');
 if(m.marketingRevenueBasis!==undefined&&!['gross','net'].includes(m.marketingRevenueBasis))error('בסיס שיווק לא תקין');
 const isStrength=mode==='strengthen',isRenewal=mode==='renewal'||isStrength;
 for(const [k,label] of Object.entries(fields)){
   if(!isRenewal&&['existing','replacement','families','rentMonths'].includes(k)){d[k]=0;continue}
   const v=num(m.data?.[k]),optional=['plot','limitHomes','limitAbove','limitBelow','equity','buildingCount','workMonths','accountMonths','parkingMachines','openParkingArea','parkingLevyCount','ndtTests'].includes(k);
   d[k]=v;if(!Number.isFinite(v)&&!optional&&!(['rate','benchmark','selected_rates','monthly'].includes(m.financeMode)&&k==='finance'||['benchmark','selected_rates','monthly'].includes(m.financeMode)&&k==='guarantees'))error('נתון חסר: '+label);
   if(!Number.isFinite(v)&&optional){if(m.data?.[k]!==undefined&&m.data[k]!==null&&String(m.data[k]).trim()!=='')error('ערך לא תקין: '+label);else warnings.push('לא אומת: '+label);}
 }
 for(const k of ['months','totalHomes','existing','replacement','families','rentMonths','limitHomes','buildingCount','workMonths','accountMonths','parkingMachines','parkingLevyCount','ndtTests'])if(Number.isFinite(d[k])&&!Number.isInteger(d[k]))error(fields[k]+' חייב להיות מספר שלם');
 if(!(d.months>=1&&d.months<=180))error('משך הפרויקט חייב להיות בין חודש ל 180 חודשים');
 if(d.vat>100)error('שיעור המע״מ אינו תקין');
 if(Number.isFinite(d.workMonths)&&(d.workMonths<1||d.workMonths>d.months))error('חודשי ביצוע חייבים להיות חיוביים ולא יותר ממשך הפרויקט');
 if(Number.isFinite(d.accountMonths)&&d.accountMonths>d.months)warnings.push('תקופת הנהלת החשבונות ארוכה מתקופת הפרויקט; יש לוודא שהיא כוללת סגירת חשבונות');
 if(Number.isFinite(d.buildingCount)&&d.buildingCount<1)error('נדרש לפחות בניין מתוכנן אחד');
 if(Number.isFinite(d.plot)&&(!(d.plot>0)||d.yard>d.plot))error('שטח פיתוח החצר אינו יכול לעלות על שטח המגרש');
 if(isRenewal&&(!(d.existing>0)||!(d.replacement>0)||d.replacement>d.totalHomes||(isStrength?d.demolition!==0:!(d.demolition>0))||d.families>d.existing||d.rentMonths>d.months||(d.families>0&&!(d.rentMonths>0))||(d.families===0&&d.rentMonths>0)))error('בדיקת עקביות פינוי, תמורות ותקופות');
 if(isStrength&&d.replacement!==d.existing)error('בחיזוק נדרש שימור כל הדירות הקיימות; יש לסווג פרויקט אחר אם אינן נשמרות');
 if(isRenewal&&d.replacement!==d.existing&&!clean(m.exception))error('יש לתעד את ההפרש בין דירות קיימות לדירות תמורה');
 for(const k of ['planning','prices','costSource','taxSource','financeSource'])if(!clean(m.sources?.[k]))error('נדרש מקור ותאריך: '+({planning:'תכנון וזכויות',prices:'מחירי מכר',costSource:'עלויות',taxSource:'מיסוי ומע״מ',financeSource:'מימון'}[k]));
 if(isRenewal&&!clean(m.sources?.agreement))error('נדרש מקור להסכמות התמורה');
 if(!Array.isArray(m.mix)||!m.mix.length||m.mix.length>rowLimit)error('יש להוסיף תמהיל יחידות תקין');
 d.saleCount=0;d.replacementCount=0;d.saleArea=0;d.standardArea=0;d.gardenHomeArea=0;d.roofHomeArea=0;d.roofOutsideArea=0;d.gardenOutsideArea=0;d.ownerArea=0;d.retainedArea=0;d.ownerExtension=0;d.commercialArea=0;d.balconyArea=0;d.gross=0;d.net=0;d.taxableGross=0;d.residentialGross=0;d.residentialNet=0;d.sellableM2=0;d.exteriorSellableM2=0;
 for(const [i,x] of (Array.isArray(m.mix)?m.mix.slice(0,rowLimit):[]).entries()){
   const kind=x?.kind,n=num(x?.count),area=num(x?.area),outside=num(x?.outside),label=clean(x?.label,120);
   if(!['sale','garden','roof','owner','commercial','extra'].includes(kind)||kind==='owner'&&!isRenewal||!label||!Number.isInteger(n)||n<1||n>10000||!Number.isFinite(area)||!Number.isFinite(outside)||kind!=='extra'&&area<=0||kind==='extra'&&(area!==0||outside!==0)){error('תמהיל, שורה '+(i+1));continue}
   const owner=kind==='owner',basis=x?.priceMode==='unit'?'unit':'sqm',tax=owner?'none':x?.tax;
   const rate=owner?0:num(x?.rate),outRate=owner||basis==='unit'||outside===0?0:num(x?.outRate);
   const invalidPrice=!owner&&(!['unit','sqm'].includes(x?.priceMode)||!Number.isFinite(rate)||rate<=0||!Number.isFinite(outRate)||!['gross','net','exempt'].includes(tax)||kind==='extra'&&basis!=='unit'||!Number.isFinite(d.vat));
   if(invalidPrice)error('מחיר, בסיס מע״מ או שיטת מחיר חסרים בשורה '+(i+1));
   if(tax==='exempt'&&!clean(x?.source,300))error('נדרש נימוק למכר פטור בשורה '+(i+1));
   const price=owner||invalidPrice?0:basis==='unit'?M.ratio([n,rate]):M.productsSum([[n,area,rate],[n,outside,outRate]]),gross=owner||invalidPrice?0:tax==='net'?M.ratio([price,100+d.vat],100):price,net=owner||invalidPrice?0:tax==='gross'?M.ratio([price,100],100+d.vat):price;
   if(!Number.isFinite(gross)||gross>1e12){error('סכום לא תקין בשורה '+(i+1));continue}
   if(LegalFee.isResidential({kind})){d.residentialGross=sum([d.residentialGross,gross]);d.residentialNet=sum([d.residentialNet,net]);d.saleCount+=n;d.saleArea+=n*area;d[kind==='garden'?'gardenHomeArea':kind==='roof'?'roofHomeArea':'standardArea']+=n*area}
   if(owner){
    d.replacementCount+=n;d.ownerArea+=n*area;
    if(isStrength){
      const retained=num(x.existingArea);
      if(!(retained>0)||retained>area||!clean(x.source,300))error('נדרש שטח פנימי קיים מאומת שאינו עולה על שטח הדירה אחרי הרחבה, בשורה '+(i+1));
      else {d.retainedArea+=n*retained;d.ownerExtension+=n*(area-retained)}
    }
   }
   if(kind==='commercial')d.commercialArea+=n*area;
   const outsideKind=['balcony','roof','garden'].includes(x.outsideKind)?x.outsideKind:'balcony';
   if(m.professional&&Array.isArray(x.outsideBreakdown)){
    const seen=new Set();let total=0;for(const part of x.outsideBreakdown){const a=num(part.area);if(!['balcony','roof','garden'].includes(part.kind)||seen.has(part.kind)||!(a>0)){error('פירוט שטח חוץ לא תקין בשורה '+(i+1));continue}seen.add(part.kind);total+=a;d[part.kind==='garden'?'gardenOutsideArea':part.kind==='roof'?'roofOutsideArea':'balconyArea']+=n*a}
    if(Math.abs(total-outside)>0.000001)error('שטח חוץ אינו תואם פירוט בשורה '+(i+1));
   }else d[outsideKind==='garden'?'gardenOutsideArea':outsideKind==='roof'?'roofOutsideArea':'balconyArea']+=n*outside;
   d.gross=sum([d.gross,gross]);d.net=sum([d.net,net]);
   if(!owner&&(['sale','garden','roof','commercial'].includes(kind))){d.sellableM2+=n*area;d.exteriorSellableM2+=n*outside}
   if(tax==='gross'||tax==='net')d.taxableGross=sum([d.taxableGross,gross]);
   mix.push({label,...(m.professional?{unitId:x.unitId}:{}),kind,count:n,area,outside,outsideKind,rate,outRate,basis,tax,gross,net,existingArea:isStrength&&owner?num(x.existingArea):null,source:clean(x.source,300)});
 }
 if(d.saleCount+d.replacementCount!==d.totalHomes||d.replacementCount!==d.replacement)error('סך הדירות בתמהיל אינו תואם לסך הדירות או דירות התמורה');
 if(!(d.net>0))error('אין תקבולי מכר מחושבים');
 if(!Number.isFinite(d.gross)||d.gross>1e12||d.net>1e12)error('סך תקבולי המכר חורג מטווח החישוב');
 if(Number.isFinite(d.limitHomes)&&d.totalHomes>d.limitHomes)error('חריגה מתקרת יחידות מאושרת');
 d.above=d.saleArea+d.ownerArea+d.commercialArea+d.core;
 if(isStrength){
   d.retainedCore=num(m.data?.retainedCore);
   if(!Number.isFinite(d.retainedCore))error('יש להזין שטח שירות וליבה קיים ונשמר בנפרד משטח חדש, גם אם 0');
   else d.above+=d.retainedCore;
 }
 if(isStrength&&Number.isFinite(d.limitAbove)&&m.strengthPlanningScope!=='total_including_retained')error('בחיזוק יש לציין אם תקרת השטח כוללת את המבנה הקיים ואת השירות הקיים; אין לערבב שטח חדש עם שטח כולל');
 if(!m.professional&&Number.isFinite(d.limitAbove)&&d.above>d.limitAbove+0.001)error('חריגה משטח עילי מאושר');
 if(isStrength&&Number.isFinite(d.limitBelow)){
  d.retainedBelow=num(m.data?.retainedBelow);
  if(!Number.isFinite(d.retainedBelow))error('יש להפריד מרתפים נשמרים לעומת בנייה חדשה כאשר הוזנה תקרה כוללת');
 }
 if(!m.professional&&Number.isFinite(d.limitBelow)&&d.basement+(isStrength?d.retainedBelow:0)>d.limitBelow+0.001)error('חריגה משטח תת קרקעי מאושר');
 if(d.gardenOutsideArea>d.yard)error('שטחי גינות בתמהיל עולים על שטח פיתוח חצר');
 d.rentUnits=d.families*d.rentMonths;d.direct=0;d.once=1;d.appraisalUnits=isRenewal?d.existing:d.buildingCount;d.builtOutside=d.balconyArea+d.roofOutsideArea;
 const landQty=num(m.costs?.land?.qty),landRate=num(m.costs?.land?.rate);d.landValue=landQty===0?0:landQty*landRate;
 if(blank(m.costs?.land?.qty)&&blank(m.costs?.land?.autoBasis)&&Number.isFinite(landRate))d.landValue=landRate;
 const autoAllowed=new Set(['once','totalHomes','saleCount','buildingCount','months','workMonths','accountMonths','existing','appraisalUnits','saleArea','ownerArea','basement','builtOutside','parkingMachines','openParkingArea','parkingLevyCount','ndtTests','landValue']);
 const costScope=ConstructionCostScope.parse(m.constructionCostSchedule,rowsFor(mode).filter(([g])=>g==='בנייה ישירה').flatMap(([,rs])=>rs.map(x=>x[0])),m.costs);
 if(costScope){
   costScope.errors.forEach(error);
   warnings.push('כתב כמויות בנייה מתוארך נפרד מתמהיל המכר. שטחי שיווק אינם משמשים כשטחי עלות; אין בכך אימות שטחי מכר, היתר או עדכניות כתב הכמויות.');
   if(!costScope.errors.length)d.constructionScope={source:costScope.source,sourceDate:costScope.sourceDate,scopeNote:costScope.scopeNote,totals:costScope.totals,nonOverlapConfirmed:true};
 }
 for(const [group,items] of rowsFor(mode))for(const [key,rawLabel,rawBasis] of items){
   if(costScope&&group==='בנייה ישירה'){
    if(costScope.errors.length)continue;
    const row=costScope.aggregate[key],label=key==='sale'&&row.components.length?'בנייה יזם לפי כתב כמויות (כולל ממ״ד)':rawLabel;
    d.direct=sum([d.direct,row.amount]);
    lines.push({key,group,label,basis:'documentedConstructionScope',qty:row.qty,rate:row.rate,pct:false,amount:row.amount,fullAmount:row.amount,payer:'buyer',source:costScope.source+' · '+costScope.sourceDate,unit:row.unit,constructionComponents:row.components,...(row.excludedReason?{excludedReason:row.excludedReason}:{})});
    continue;
   }
   let item=m.costs?.[key]||{};
   if(key==='better'&&item.calculation!==undefined&&!['fixed','percent'].includes(item.calculation)){error('שיטת חישוב היטל השבחה לא תקינה');continue}
   // Historic base × percentage is retained. A newly entered assessed amount
   // is a fixed shekel total, never interpreted as a percent or duplicated.
   const fixedLevy=key==='better'&&item.calculation==='fixed';
   const professionalDirectPct=m.professional&&item.calculation==='percent_direct'&&group==='תכנון ויועצים'&&rawBasis==='manual'&&key!=='legal';
   if(m.professional&&item.calculation==='percent_direct'&&!professionalDirectPct){error('אחוז ישיר אינו מתאים לסעיף: '+rawLabel);continue}
   if(professionalDirectPct&&(!blank(item.qty)||!blank(item.autoBasis))){error('אחוז ישיר דורש בסיס אחד בלבד: '+rawLabel);continue}
   const basis=professionalDirectPct?'percentDirect':fixedLevy?'manual':key==='marketing'&&m.marketingRevenueBasis==='net'?'percentNet':rawBasis,label=basis==='percentNet'?'שיווק כאחוז מתקבולי נטו':professionalDirectPct?rawLabel+' (% בנייה ישירה)':rawLabel;
   const pct=basis.startsWith('percent');
   if(fixedLevy&&(!blank(item.qty)&&num(item.qty)!==1||!blank(item.autoBasis))){error('סכום היטל השבחה חייב להיות סכום כולל אחד');continue}
   if(fixedLevy)item={...item,qty:1};
   if(key==='exchangeVAT'&&blank(item.qty)&&blank(item.rate)&&blank(item.autoBasis)){item={...item,qty:0,rate:0,source:'לא נכלל סכום נפרד כי לא הוזן; אפס זמני בלבד. אין קביעת פטור ממע״מ.'};warnings.push('מע״מ תמורה שאינו בר קיזוז: לא הוזן סכום נפרד; אפס זמני בלבד. אם תועדה עלות, היא כלולה בתחשיב.');}
   if(key==='legal'&&item.calculation!==undefined&&item.calculation!=='fixed'){
     const f=LegalFee.parse(item,d.residentialNet,d.residentialGross),payer=item.payer||'buyer';
     if(f.errors.length){f.errors.forEach(error);continue}
     if(!['buyer','seller'].includes(payer)){error('נדרש אימות זהות משלם: משפטי יזם');continue}
     const amount=payer==='seller'?0:f.projectCost;
     lines.push({key,group,label:'משפטי יזם כאחוז ממכר דירות יזם',basis:'percentResidentialSales',qty:f.base,rate:f.rate,pct:true,amount,fullAmount:f.projectCost,payer,source:clean(item.source,300),legalFee:f});
     warnings.push('שכר משפטי תלוי מכר מחושב מעל בסיס מגורים שהוגדר; מקדמה שכבר שולמה נכללת בעלות ואינה מתווספת שוב. תשלומי רוכשים ישירים מקוזזים מן השכר החוזי. אין הנחת החזר מקדמות בתרחישי ירידה.');
     continue;
   }
   const useAuto=(basis==='manual'||basis==='percentManual')&&(item.qty===undefined||item.qty===null||String(item.qty).trim()==='')&&autoAllowed.has(item.autoBasis);
   let qty=basis==='manual'||basis==='percentManual'?(useAuto?d[item.autoBasis]:num(item.qty)):basis==='percentDirect'?d.direct:basis==='percentGross'?d.gross:basis==='percentNet'?d.net:d[basis];
   // Only acquisition, brokerage, purchase tax and betterment levy may omit their unknown amounts. Explicitly
   // supplied malformed/negative values still fail; a valid positive amount is never overridden.
   const suppliedRate=num(item.rate);
   let rate=Number.isFinite(suppliedRate)?suppliedRate:qty===0&&blank(item.rate)?0:NaN,defaultAssumption;
   if(Object.hasOwn(purchaseDefaults,key)){
     const code=purchaseDefaults[key],invalidQty=!blank(item.qty)&&!Number.isFinite(num(item.qty)),
       invalidRate=!blank(item.rate)&&(!Number.isFinite(suppliedRate)||pct&&suppliedRate>100),
       invalidAuto=blank(item.qty)&&!blank(item.autoBasis)&&!autoAllowed.has(item.autoBasis),
       marked=item.defaultAssumption===code&&(key==='land'||fixedLevy?Number.isFinite(qty):qty===0)&&rate===0,
       explicitZero=(!blank(item.qty)&&num(item.qty)===0)||(!blank(item.rate)&&suppliedRate===0);
     if(!invalidQty&&!invalidRate&&!invalidAuto){
       if(marked){defaultAssumption=code}
       else if(explicitZero){if(!Number.isFinite(qty))qty=key==='land'?1:0;if(!Number.isFinite(rate))rate=0}
       else if(key==='land'&&blank(item.qty)&&blank(item.autoBasis)&&Number.isFinite(rate)&&rate>0){qty=1}
       else if(!Number.isFinite(qty)||!Number.isFinite(rate)||blank(item.rate)){
         defaultAssumption=code;
         // Retain valid supplied factor in the result and untouched model;
         // unresolved counterpart contributes zero, with mandatory warning.
         if(!Number.isFinite(qty))qty=0;if(!Number.isFinite(rate))rate=0;
         if(key==='land'&&blank(item.qty)&&blank(item.rate))qty=1;
       }
       if(defaultAssumption)warnings.push(purchaseDefaultText[code]);
     }
   }
   if(!Number.isFinite(qty)||!Number.isFinite(rate)||pct&&rate>100){error('עלות חסרה או לא תקינה: '+label);continue}
   if((['sale','gardenHome','roofHome','owner','commercial','demolition','rent','strength'].includes(key))&&qty>0&&rate===0)error('נדרש מחיר חיובי: '+label);
   const fullAmount=M.ratio([qty,rate],pct?100:1),payer=item.payer||'buyer';
   if(!['buyer','seller','unknown'].includes(payer)||payer==='unknown'||payer==='seller'&&!clean(item.source))error('נדרש אימות זהות משלם: '+label);
   if(isStrength&&key==='strength'&&(!(fullAmount>0)||!clean(item.source,300)))error('נדרש תקציב חיזוק ושיפוץ חיובי עם מקור ותאריך');
   const amount=payer==='seller'?0:fullAmount;if(key==='land')d.landValue=fullAmount;if(!Number.isFinite(fullAmount)||fullAmount>1e12){error('סכום חריג: '+label);continue}
   if(group==='בנייה ישירה')d.direct=sum([d.direct,amount]);
   lines.push({key,group,label,basis,qty,rate,pct,amount,fullAmount,payer,autoBasis:useAuto&&!defaultAssumption?item.autoBasis:undefined,source:defaultAssumption?purchaseDefaultText[defaultAssumption]:clean(item.source,300),...(defaultAssumption?{defaultAssumption}:{})});
 }
 if(isStrength)warnings.push('במסלול חיזוק שטח הדירות הקיים נשאר במניין הזכויות, אך רק שטח ההרחבה משמש בסיס לעלות הבנייה של הדירות. תקציב החיזוק והשיפוץ מוזן בנפרד; שטחי שירות, מרפסות ומרתפים חייבים להיות שטחים חדשים לביצוע בלבד.');
 if(!(d.direct>0))error('חסרות עלויות בנייה ישירה');
 if(m.financeMode==='benchmark'){
 const f=num(m.data?.financePct),s=num(m.data?.securityPct),g=num(m.data?.guaranteePct);if(![f,s,g].every(Number.isFinite)||Math.max(f,s,g)>100)error('שיעורי מימון וערבויות במחירון אינם תקינים');
 d.financePct=f;d.securityPct=s;d.guaranteePct=g;d.financeBase=sum(lines.map(x=>x.amount));d.finance=M.ratio([d.financeBase,f],100);d.guarantees=sum([M.ratio([d.direct,s],100),M.ratio([d.gross,g],100)]);
 warnings.push('מימון לפי מחירון הרצליה: אחוז מכל ההוצאות לפני מימון וערבויות, וערבויות לפי בנייה ישירה ומכר ברוטו. בסיס המימון הוא אומדן אחיד ולא בהכרח נוסחת העסקה המקורית. אין מדובר בהצעת אשראי.');
 }
 if(m.financeMode==='selected_rates'){
   const f=num(m.data?.financePct),s=num(m.data?.securityPct),g=num(m.data?.guaranteePct),securityBase=num(m.data?.securityBase),keys=m.financeCostKeys;
   if(![f,s,g,securityBase].every(Number.isFinite)||Math.max(f,s,g)>100||!Array.isArray(keys)||!keys.length||new Set(keys).size!==keys.length||keys.some(k=>!lines.some(x=>x.key===k))||!clean(m.financeBaseSource,500))error('נדרש בסיס מימון מפורט ומקור, סעיפים ייחודיים, שיעורים ובסיס בטחונות');
   d.financePct=f;d.securityPct=s;d.guaranteePct=g;d.securityBase=securityBase;d.financeCostKeys=Array.isArray(keys)?keys.filter(k=>lines.some(x=>x.key===k)):[];
   d.financeBase=sum(lines.filter(x=>d.financeCostKeys.includes(x.key)).map(x=>x.amount));
   d.finance=M.ratio([d.financeBase,f],100);d.guarantees=sum([M.ratio([securityBase,s],100),M.ratio([d.gross,g],100)]);
   warnings.push('המימון מחושב לפי רשימת סעיפים שהוזנה במפורש והערבויות לפי בסיס נפרד. אין להוסיף מימון או ערבויות שכבר כלולים בשורות העלות.');
 }
 let monthlyFlow=[];
 if(m.financeMode==='monthly'){
  for(const k of ['finance','guarantees'])if(!blank(m.data?.[k])&&num(m.data[k])!==0)error('מימון חודשי: תקציב מימון או ערבויות ישן אינו מתווסף ללוח; יש לנקות את '+fields[k]);
  const monthly=MonthlyFinance.calculate(m.monthlyFinance,{months:d.months,revenue:d.net,cost:sum(lines.map(x=>x.amount)),equity:d.equity,source:m.sources?.financeSource});
  monthly.errors.forEach(error);warnings.push(...monthly.warnings);
  if(monthly.ready){d.finance=monthly.summary.finance;d.guarantees=monthly.summary.guarantees;d.monthlyFunding=monthly.summary;monthlyFlow=monthly.flow}
  else{d.finance=NaN;d.guarantees=NaN}
 }
 if(m.financeMode==='rate'){const loan=num(m.data?.avgLoan),rate=num(m.data?.annualRate),fees=num(m.data?.bankFees);if(![loan,rate,fees].every(Number.isFinite)||rate>100)error('נתוני מימון: יתרה ממוצעת, ריבית שנתית ועמלות');d.avgLoan=loan;d.annualRate=rate;d.bankFees=fees;d.finance=sum([M.ratio([loan,rate,d.months],1200),money(fees)])}
 d.finance=money(d.finance);d.guarantees=money(d.guarantees);d.financeTotal=sum([d.finance,d.guarantees]);d.cost=sum([...lines.map(x=>x.amount),d.financeTotal]);d.gross=money(d.gross);d.net=money(d.net);d.vatAmount=sum([d.gross,-d.net]);d.profit=sum([d.net,-d.cost]);d.onCost=d.cost>0?d.profit/d.cost*100:NaN;d.margin=d.net>0?d.profit/d.net*100:NaN;d.annual=d.months>0?d.profit*12/d.months:NaN;d.onEquity=d.equity>0?d.profit/d.equity*100:NaN;d.breakEven=d.net>0?d.cost/d.net*100:NaN;
 if(!Number.isFinite(d.cost)||!(d.cost>0)||d.cost>1e12)error('סה״כ עלויות לא תקין');
 // Price sensitivity is recomputed with same VAT and variable marketing base; costs increase independently.
 const sensitivity=[];
 const salesVariable=(deltaNet,deltaGross,residentialNetDelta,residentialGrossDelta)=>RevenueCosts.change(m,d,lines,{net:deltaNet,gross:deltaGross,residentialNet:residentialNetDelta,residentialGross:residentialGrossDelta}).total;
 for(const [sales,cost] of [[-10,0],[-5,5],[0,0],[0,10],[5,0],[10,-5]]){const net=M.ratio([d.net,100+sales],100),total=M.ratio([sum([d.cost,salesVariable(net-d.net,M.ratio([d.gross,sales],100),M.ratio([d.residentialNet,sales],100),M.ratio([d.residentialGross,sales],100))]),100+cost],100);sensitivity.push({sales,cost,net,total,profit:money(net-total),onCost:total>0?(net-total)/total*100:NaN})}
 // Equivalent to the workbook's incremental price per square metre; only sqm-priced sale lines are affected.
 for(const delta of [-1000,-500,500,1000]){
  let grossDelta=0,netDelta=0,residentialGrossDelta=0,residentialNetDelta=0,valid=true;
  for(const x of mix.filter(r=>r.kind!=='owner'&&r.basis==='sqm')){if(x.rate+delta<=0||(x.outside>0&&x.outRate+delta<0)){valid=false;break}const price=M.productsSum([[x.count,x.area,x.rate+delta],[x.count,x.outside,x.outRate+delta]]),gross=x.tax==='net'?M.ratio([price,100+d.vat],100):price,net=x.tax==='gross'?M.ratio([price,100],100+d.vat):price;const gd=sum([gross,-x.gross]),nd=sum([net,-x.net]);grossDelta=sum([grossDelta,gd]);netDelta=sum([netDelta,nd]);if(LegalFee.isResidential(x)){residentialGrossDelta=sum([residentialGrossDelta,gd]);residentialNetDelta=sum([residentialNetDelta,nd])}}
  if(!valid||!mix.some(x=>x.kind!=='owner'&&x.basis==='sqm'))continue;const net=sum([d.net,netDelta]),total=sum([d.cost,salesVariable(netDelta,grossDelta,residentialNetDelta,residentialGrossDelta)]);sensitivity.push({delta,net,total,profit:money(net-total),onCost:total>0?(net-total)/total*100:NaN})
 }
 const nQuarter=Number.isInteger(d.months)&&d.months<=180?Math.ceil(d.months/3):0,flow=[];
 if(m.financeMode==='monthly'){
  if(Array.isArray(m.flow)&&m.flow.length)warnings.push('לוח רבעוני קודם אינו משמש בחישוב מימון חודשי; הלוח החודשי הוא המקור היחיד.');
  if(d.monthlyFunding)d.peakFunding=d.monthlyFunding.peakDebt;
 }else if(Array.isArray(m.flow)&&m.flow.length){
  let out=0,ins=0,cumulative=0,peak=0,allocatedCost=0,allocatedRevenue=0;
  if(m.flow.length!==nQuarter)error('מספר רבעונים אינו תואם לתקופת הפרויקט');
  for(const [i,q] of m.flow.slice(0,60).entries()){
    const o=num(q.cost),r=num(q.revenue);if(!Number.isFinite(o)||!Number.isFinite(r)||o>100||r>100){error('תזרים רבעון '+(i+1));continue}
    out+=o;ins+=r;const costTarget=M.ratio([d.cost,Math.abs(out-100)<=0.00001?100:out],100),revenueTarget=M.ratio([d.net,Math.abs(ins-100)<=0.00001?100:ins],100);const spend=sum([costTarget,-allocatedCost]),income=sum([revenueTarget,-allocatedRevenue]);allocatedCost=costTarget;allocatedRevenue=revenueTarget;cumulative=sum([cumulative,income,-spend]);peak=Math.max(peak,-cumulative);flow.push({quarter:i+1,o,r,spend,income,cumulative})
  }
  if(Math.abs(out-100)>0.00001||Math.abs(ins-100)>0.00001)error('סכום אחוזי התזרים בכל צד חייב להיות 100');
  d.peakFunding=peak;
 }else warnings.push('לא הוזן תזרים רבעוני; אין אומדן לשיא צורך באשראי');
 if(d.saleCount>0&&d.sellableM2>0)d.avgPrice=d.gross/d.sellableM2;
 if(m.pricebookRevision)warnings.push('נעשה שימוש במחירון היסטורי ובהנחות עבודה הניתנים לשינוי. אין זה מחירון שוק עדכני או אישור מס. חריגים, שיעורי מס, תיווך וביטוח מחייבים בדיקה.');
 for(const a of Array.isArray(m.assumptions)?m.assumptions.slice(0,40):[])if(clean(a,500))warnings.push(clean(a,500));
 warnings.push('תרחיש שינוי מחיר למ״ר מעלה או מוריד את תעריף הפנים והחוץ בכל השורות המבוססות על מ״ר, לא את מחירי היחידה. תרחיש עלויות באחוזים חל על כלל העלויות המחושבות.');
 warnings.push('אפס בבסיס מס או היטל הוא נתון שהוזן או הנחת עבודה לבדיקה, ואינו קביעת פטור. יש לאמת חבות ובסיס עם יועץ מס.');
 warnings.push('כל העלויות ללא מע״מ בר קיזוז. הוצאות מימון וערבויות הן תקציב לתקופה, לא הצעת בנק. רווח לפני מס הכנסה; חישוב רגישות אינו הערכת שווי.');
 const stress=errors.length?{allCosts:[],directConstruction:[]}:Stress.calculate(m,d,lines);
 if(m.financeMode==='monthly')warnings.push('תרחישי רגישות הם שינויים חשבונאיים בלבד: לוח משיכות, הון עצמי, תנאי אשראי ופירעון לא חושבו מחדש. אין לראות בהם תזרים או אישור מימון.');
 const feasibility=Consideration.screen(errors.length?NaN:d.net,d.cost,targetOnCost);
 const consideration=errors.length?null:Consideration.calculate(m,{d,mix,lines},targetOnCost);
 if(consideration){errors.push(...consideration.errors);warnings.push(...consideration.warnings);}
 warnings.push('רף בדיקה פנימי של BSD: 18% רווח לפני מס ביחס לכל עלויות הפרויקט. מעבר חשבונאי של הרף אינו אישור כדאיות, זכויות או מימון.');
 return {version,mode,ready:errors.length===0,feasibility,consideration,errors,warnings,d,mix,lines,sensitivity,stress,flow,monthlyFlow,sources:Object.fromEntries(Object.entries(m.sources||{}).filter(([k])=>['planning','prices','costSource','taxSource','financeSource','agreement'].includes(k)).map(([k,v])=>[k,clean(v)])),exception:clean(m.exception,1000)};
}
const Professional=require('./professional.cjs');
function calculate(model){return model&&Object.hasOwn(model,'professional')?Professional.calculate(model,calculateLegacy):calculateLegacy(model)}
module.exports={version,professionalVersion:Professional.version,groups,fields,rowsFor,calculate,method,fmt,ils,percent,clean,fail,purchaseDefaults,purchaseDefaultText};
