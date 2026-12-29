'use strict';
const Z=require('./engines/zero.cjs');
const numeric=x=>(typeof x==='number'||typeof x==='string'&&x.trim()!=='')&&Number.isFinite(+x)&&+x>=0;
const pos=x=>numeric(x)&&+x>0;
const rounded=x=>Math.round(x*100)/100;
const str=x=>String(rounded(+x));
const identical=(s,p)=>s?.location&&['market','city','street','house'].every(k=>String(s.location[k]||'').trim()&&String(s.location[k]).trim()===String(p[k]||'').trim())&&['block','parcel'].every(k=>!p[k]||String(s.location[k])===String(p[k]));
function median(xs){const a=xs.filter(pos).map(Number).sort((a,b)=>a-b);if(a.length<3)return null;const i=Math.floor(a.length/2);return a.length%2?a[i]:(a[i-1]+a[i])/2}
function applyPurchaseDefaults(model){
 if(!['renewal','new_build','strengthen'].includes(model.mode))return model;
 for(const [k,flag] of Object.entries(Z.purchaseDefaults)){
  const x=model.costs[k]??={};
  const blank=v=>v===undefined||v===null||typeof v==='string'&&v.trim()==='';
  if(blank(x.qty)&&blank(x.rate)||k==='land'&&numeric(x.qty)&&+x.qty>0&&blank(x.rate)){Object.assign(x,{qty:k==='land'?(blank(x.qty)?'1':x.qty):k==='better'?'1':'0',rate:'0',defaultAssumption:flag,source:Z.purchaseDefaultText[flag],...(k==='better'?{calculation:'fixed'}:{})});delete x.autoBasis}
 }
 return model;
}
function apply(ctx,input,book){
 const {model,origin}=input;applyPurchaseDefaults(model);const p=ctx.asset.payload,a=ctx.authority?.summary||{},d=model.data;
 const renewal=model.mode==='renewal',newBuild=model.mode==='new_build';if(!renewal&&!newBuild)return input;
 const assumptions=model.assumptions??=[];
 function note(v){if(!assumptions.includes(v))assumptions.push(v)}
 function set(k,v,source,estimated=false){if(numeric(v)&&!numeric(d[k])){d[k]=str(v);origin[k]=source;if(estimated)note(Z.fields[k]+': '+source);return true}return false}
 const evidence=(metric)=>{const found=(ctx.records||[]).filter(x=>x.kind==='evidence'&&x.payload?.metric===metric&&['verified','pending'].includes(x.payload?.grade)&&numeric(x.payload?.value));if(!found.length)return null;const values=[...new Set(found.map(x=>+x.payload.value))];if(values.length!==1)return null;const x=found.find(y=>y.payload.grade==='verified')||found[0];return {value:values[0],source:[x.payload.source,x.payload.asof,x.payload.grade==='verified'?'תועד בכרטיס':'טרם אומת'].filter(Boolean).join(' · '),confirmed:x.payload.grade==='verified'}};
 const surv=identical(p.survey,p)?p.survey:null;
 function survey(k,from='municipal'){const x=surv?.[from]?.findings?.[k];return numeric(x?.value)?{value:+x.value,confirmed:x.confirmed===true,source:[x.source,surv[from].at,x.confirmed===true?'זוהה במקור':'נדרש אימות מול המסמך'].filter(Boolean).join(' · ')}:null}
 function applyVal(k,x){if(x)set(k,x.value,x.source,!x.confirmed)}
 applyVal('plot',evidence('siteArea')||survey('plot'));
 // The authority summary area is the parcel area, NOT the lot number.
 if(pos(a.area))set('plot',a.area,'שטח חלקה בסיכום הרשויות השמור בכרטיס · '+(ctx.authority?.checked_at||''),true);
 if(renewal){
  applyVal('existing',evidence('currentUnits')||survey('old','register'));
  if(pos(a.existingUnits?.value))set('existing',a.existingUnits.value,a.existingUnits.source||'תיק בניין בכרטיס',true);
  if(pos(a.existingUnits))set('existing',a.existingUnits,'סיכום הרשויות השמור בכרטיס',true);
  if(pos(d.existing)){set('replacement',d.existing,'הנחת עבודה: דירת תמורה אחת לכל דירה קיימת',true);set('families',d.existing,'הנחת עבודה: משק בית אחד לכל דירה קיימת',true)}
 }
 const permit=survey('permitUnits'),total=survey('total');
 if(permit?.confirmed&&pos(permit.value)){set('totalHomes',permit.value,permit.source);set('limitHomes',permit.value,'מספר דירות לפי נתון היתר מזוהה בכרטיס · '+permit.source)}
 else applyVal('totalHomes',total);
 if(renewal&&pos(d.existing)&&!numeric(d.totalHomes)){const extra=evidence('extraUnits');if(extra)set('totalHomes',+d.existing+extra.value,'דירות קיימות בתוספת דירות מבוקשות לפי '+extra.source,true)}
 // A conditional planning scenario is not an approved ceiling.
 let scenarioArea,scenarioBalcony;
 if(a.scenarioRule&&pos(d.plot)&&+d.plot>=+a.scenarioRule.min&&+d.plot<=+a.scenarioRule.max&&pos(a.scenarioRule.density)&&pos(a.scenarioRule.main)){
  const n=Math.round(+d.plot*+a.scenarioRule.density/1000);
  set('totalHomes',n,'תרחיש צפיפות מותנה לפי סיכום תכנון בכרטיס; אינו אישור זכויות',true);
  scenarioArea=+a.scenarioRule.main;scenarioBalcony=numeric(a.scenarioRule.balcony)?+a.scenarioRule.balcony:undefined;
 }
 applyVal('demolition',survey('demolition'));
 const currentMain=evidence('currentMain'),currentService=evidence('currentService'),basement=evidence('basement'),main=evidence('mainArea'),service=evidence('serviceArea');
 if(renewal&&currentMain&&currentService)set('demolition',currentMain.value+currentService.value,'סכום שטח עיקרי ושירות קיימים לפי הכרטיס; יש לוודא שכל המבנה נהרס',true);
 applyVal('basement',basement);
 if(service&&basement&&service.value>=basement.value)set('core',service.value-basement.value,'שטחי שירות מבוקשים פחות מרתף לפי הכרטיס; יש לוודא שאין כפל ממ״ד או שירות בתוך דירה',true);
 if(!pos(d.demolition)&&newBuild&&p.buildStage==='vacant')set('demolition',0,'סיווג הכרטיס: קרקע פנויה',false);
 if(!model.sources.planning){
  const src=[p.planRef,p.permitRef,permit?.source,ctx.authority?.checked_at,main?.source].filter(Boolean);
  if(src.length)model.sources.planning=src.join(' · ').slice(0,500);
 }
 if(!book)return input;
 model.pricebookRevision=book.revision;model.reviewedDefaults=false;
 const rates=book.rates||{},params=book.parameters||{};
 let value=k=>params[k]?.value,source=k=>params[k]?.source||book.label;
 for(const k of ['months','workMonths','accountMonths','vat'])set(k,value(k),source(k)+' · ברירת מחדל לבדיקה',true);
 if(renewal)set('rentMonths',Math.min(+d.months,+value('rentMonths')),source('rentMonths')+' · לא יותר ממשך הפרויקט',true);
 set('buildingCount',1,'הנחת עבודה לבניין אחד; יש להתאים למספר הבניינים',true);
 for(const k of ['parkingMachines','openParkingArea','parkingLevyCount','ndtTests'])set(k,0,'לא נמצא היקף מתועד; אומדן זמני ללא סעיף זה, יש לבדוק אם נדרש',true);
 if(!model.sources.costSource)model.sources.costSource=book.label+' · תעריפים ללא מע״מ בר קיזוז; אינם הצעת מחיר עדכנית';
 if(!model.sources.taxSource)model.sources.taxSource=book.label+' · שיעורי המקור היסטוריים; נדרש אימות שיעור ובסיס מס פרטני';
 if(!model.sources.financeSource)model.sources.financeSource=book.label+' · תקציב מימון באחוזים, לא הצעת בנק';
 if(renewal&&!model.sources.agreement)model.sources.agreement='הנחת עבודה של BSD: דירת תמורה לכל דירה קיימת ותוספת 25 מ״ר בסך הכול; חלוקה משוערת 13 מ״ר פנימי (כולל ממ״ד) ו 12 מ״ר מרפסת. יש לאמת מול הסכם הדיירים.';
 if(!model.mix.length&&pos(d.totalHomes)){
  const existing=+d.existing,returns=renewal?+d.replacement:0,sales=+d.totalHomes-returns;
  let existingAvg,why;
  if(renewal&&pos(existing)){
   if(currentMain&&pos(currentMain.value)){existingAvg=currentMain.value/existing;why='שטח עיקרי קיים חלקי מספר הדירות; ממוצע משוער בלבד'}
   else if(pos(d.demolition)){existingAvg=+d.demolition/existing;why='קירוב ברוטו: שטח הריסה חלקי דירות קיימות; ייתכן שהשטח כולל שירות וליבה, יש לתקן לפי שטחי הדירות בפועל'}
   if(pos(existingAvg)&&pos(returns)){
    model.mix.push({kind:'owner',label:'דירות תמורה · אומדן ממוצע',count:str(returns),area:str(existingAvg+13),outside:'12',outsideKind:'balcony',priceMode:'unit',rate:'',outRate:'',tax:'gross',source:why+' · תוספת 13 פנימי ו 12 מרפסת לפי הנחת BSD'});
    note(why+' · תוספת 25 מ״ר בסך הכול, ללא כפל שטח. לא זכות חוזית מאומתת.');
   }
  }
  if(sales>0&&Number.isInteger(sales)){
   let saleArea=scenarioArea,areaSrc='תרחיש שטח עיקרי ליחידה מכרטיס הנכס; לא מפרט מכר';
   if(!pos(saleArea)&&main&&pos(main.value)&&model.mix.length){const ownerArea=model.mix.reduce((t,x)=>t+ +x.area*+x.count,0);if(main.value>ownerArea){saleArea=(main.value-ownerArea)/sales;areaSrc='קירוב שטח מבוקש פחות שטחי תמורה; יש לבדוק התאמת הגדרות שטח'}}
   if(!pos(saleArea)&&pos(value('saleM2'))){saleArea=value('saleM2');areaSrc=source('saleM2')+' · אומדן תמהיל בלבד, אינו זכות בנייה'}
   const outside=numeric(scenarioBalcony)?scenarioBalcony:value('balconyPerHome');
   const recentCut=new Date();recentCut.setUTCFullYear(recentCut.getUTCFullYear()-3);const cut=recentCut.toISOString().slice(0,10);
   const near=(ctx.collection?.registers?.nearby||[]).filter(x=>x.share===1&&x.nature==='דירה בבית קומות'&&x.date>=cut&&pos(x.amount)&&+x.area>=30&&+x.area<=250);
   const market=Array.isArray(a.marketSamples)?a.marketSamples.filter(x=>Array.isArray(x)&&pos(x[2])&&pos(x[4])).map(x=>+x[4]/+x[2]):[];
   const fromArchive=near.length>=3?median(near.map(x=>x.amount/x.area)):null,rate=fromArchive||median(market);
   const compareSource=fromArchive?'חציון עסקאות דירות שלמות בארכיון הרחוב שנשמר בכרטיס ('+near.length+' עסקאות; לא מידע חי ולא התאמות שמאיות)':rate?'חציון עסקאות בסביבת הנכס מסיכום הרשויות בכרטיס; אומדן בלבד':'טרם נמצא בסיס מחירי מכר מתאים';
   if(rate&&!model.sources.prices)model.sources.prices=compareSource+' · מחיר יחידה כולל מע״מ לצורך תרחיש; נדרש אימות והתאמות';
   if(pos(saleArea)&&numeric(outside)){model.mix.push({kind:'sale',label:'דירות יזם · תמהיל ממוצע משוער',count:str(sales),area:str(saleArea),outside:str(outside),outsideKind:'balcony',priceMode:'unit',rate:rate?str(saleArea*rate):'',outRate:'',tax:'gross',source:areaSrc+' · '+compareSource});note(areaSrc);if(rate)note(compareSource+'; לא ניתנה תוספת נפרדת למחיר המרפסת כדי להימנע מכפל');}
  }
 }
 const indoor=model.mix.filter(x=>x.kind!=='extra').reduce((t,x)=>t+(pos(x.area)&&pos(x.count)?+x.area*+x.count:0),0);
 if(indoor>0&&pos(value('coreRatio')))set('core',indoor*value('coreRatio'),source('coreRatio')+' · ליבה לפי יחס benchmark, לא היתר',true);
 if(pos(d.totalHomes)&&pos(value('basementPerHome')))set('basement',+d.totalHomes*value('basementPerHome'),source('basementPerHome')+' · ברירת מחדל לשטח חניה משוער; לא שטח מותר',true);
 if(pos(d.plot)&&pos(value('yardRatio')))set('yard',+d.plot*value('yardRatio'),source('yardRatio')+' · אומדן פיתוח חצר',true);
 for(const [,rows] of Z.rowsFor(model.mode))for(const [key,label,basis] of rows){
   const item=model.costs[key]??={};
   if(Object.hasOwn(Z.purchaseDefaults,key)||key==='exchangeVAT')continue; // never infer acquisition, purchase tax or betterment levy from a historical pricebook
   const r=rates[key];
   if(r&&numeric(r.rate)){
    if(!numeric(item.rate)){item.rate=String(r.rate);item.source=r.source}
    if((basis==='manual'||basis==='percentManual')&&!numeric(item.qty)&&r.autoBasis)item.autoBasis=r.autoBasis;
   }else if(!numeric(item.rate)&&!numeric(item.qty)&&basis==='manual'&&key!=='land'){
    item.qty='0';item.rate='0';item.source='לא תומחר בנפרד במחירון המקור; אפס זמני לביקורת. אם חל, יש להזין סכום.';
   }
   if(key==='land'&&!numeric(item.qty)){item.qty='1';item.source='יש להזין מחיר קרקע או זכות יזמית בפועל, או אפס מפורש אם לא נרכשת זכות';}
   if(key==='legalLand'&&!numeric(item.qty)){item.autoBasis='landValue';item.source=(item.source||'')+' · בסיס רכישה משוער לפי מחיר קרקע, ניתן להחלפה; יש לאמת בסיס מס';}
   if(key==='residentSupervision'&&(!numeric(item.rate)||+item.rate===0)){item.qty='0';item.rate='0';item.source='פיקוח דיירים ויזם כלול בסעיף פיקוח משולב מהמחירון'}
   if(key==='brokerSales'&&r)note('שימו לב לתיווך לפי יחידות יזם: '+Z.ils(+r.rate)+' ליחידה בפרויקט המקור. סכום חריג ותלוי בהסכם; יש לבדוק, לשנות או לאפס.');
   if(key==='insurance'&&r&&+r.rate===0)note('מחירון המקור לא הקצה תקציב ביטוח. יש להזין אומדן/הצעה לפני שימוש מחייב.');
 }
 if(!numeric(d.finance)&&!numeric(d.guarantees)){
  model.financeMode='benchmark';for(const k of ['financePct','securityPct','guaranteePct'])set(k,value(k),source(k)+' · אומדן תקציבי',true)
 }
 note('תעריפי המחירון היסטוריים, אינם מחירי שוק מחייבים. סעיפים חסרי תעריף הוצגו באפס זמני רק אם אין מחירון נפרד; יש לבדוק אם חלים. קרקע ובסיסי מס פרטניים אינם מומצאים.');
 return input;
}
module.exports={apply,applyPurchaseDefaults};
