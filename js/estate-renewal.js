(function(root){
'use strict';
// Shared with the worker. Only inputs are persisted. No historical rates or building assumptions.
const fields=[
 ['זכויות לפי מסמכי התכנון',{
  plan:'תב״ע בתוקף ומספר תוכנית',rights:'מקור הזכויות וסעיף בתקנון',file:'תיק בניין ומסמך שנבדק',date:'מועד בדיקה',
  plot:'שטח המגרש במ״ר',limit:'תקרת דירות לפי תכנון',main:'מ״ר עיקרי עילי מותרים',service:'מ״ר שירות עילי מותרים',below:'מ״ר תת קרקעיים מותרים',outLimit:'מ״ר מרפסות מותרים בנפרד',constraints:'קווי בניין, גובה, חניה ומגבלות'}],
 ['מצב קיים ותמורות',{
  oldBuildings:'בניינים קיימים',evacuate:'בניינים לפינוי',old:'דירות קיימות',people:'דיירים קיימים',families:'משקי בית לפינוי',demolition:'מ״ר להריסה',returns:'דירות תמורה או דירות נשמרות',agreement:'מקור לתמורות ופירוט חריגים',rentMonths:'חודשי שכירות חלופית'}],
 ['תכנון לביצוע',{
  buildings:'בניינים בסיום',total:'דירות בסיום כולל תמורה',months:'חודשי הפרויקט',work:'חודשי ביצוע',core:'לובי, ליבה ומעברים במ״ר',storage:'אחסנה ואשפה עילית במ״ר',commercial:'מסחר עילי עיקרי במ״ר',basement:'מרתפים וחניון במ״ר',yard:'פיתוח חצר כולל גינות במ״ר',parking:'כל החניות שייבנו',machines:'מקומות במתקן מתוך החניות',dig:'חפירת מתקנים במ״ק',cars:'מעליות רכב',levy:'חניות בכופר',feeNew:'מ״ר לחיוב באגרות חדשות',feeOld:'מ״ר לחיוב באגרות קיימות'}],
 ['תקבולים ובסיסי חישוב',{
  parkSell:'חניות למכירה בנפרד',parkPrice:'מחיר לחניה כולל מע״מ',extras:'תוספות ושדרוגים כולל מע״מ בש״ח',shopSales:'מכר מסחרי כולל מע״מ בש״ח',vat:'מע״מ על המכר באחוזים',purchaseBase:'בסיס מס רכישה בש״ח',exchangeBase:'בסיס מע״מ תמורה בש״ח',gainBase:'בסיס מס שבח בש״ח',betterBase:'בסיס היטל השבחה בש״ח',priceSource:'מקור מחירי מכר ותאריך',costSource:'מקור עלויות, מסים ומימון ותאריך',details:'פירוט תוספות והוצאות אחרות'}]
];
const strings=['plan','rights','file','date','constraints','agreement','priceSource','costSource','details'];
const counts='limit oldBuildings evacuate old people families returns rentMonths buildings total months work parking machines cars levy parkSell'.split(' ');
const positive='plot limit main oldBuildings old returns buildings total months work'.split(' ');
const types={owner:'תמורה לדיירים',sale:'יזם',garden:'גן ליזם',roof:'פנטהאוז ליזם'};
const costs=[
 ['בנייה ישירה',[
 ['sale','דירות יזם כולל ממ״ד, ללא גן','saleArea'],['owner','תמורה כולל ממ״ד או הרחבה בחיזוק','ownerBuild'],['garden','דירות גן ליזם','gardenArea'],['balcony','מרפסות שמש','balcony'],['roof','מרפסות גג','roofArea'],['yard','פיתוח חצר','yard'],['storage','אחסנה ואשפה','storage'],['core','שטחי ליבה','core'],['shop','מסחר','commercial'],['basement','מרתפי חניה','basement'],['dig','חפירה למתקנים','dig'],['machines','מתקני חניה','machines'],['cars','מעליות רכב','cars'],['strength','חיזוק ושיפוץ בניין קיים','kept'],['otherBuild','בנייה נוספת ותשתיות','once']]],
 ['רכישה ופינוי',[
 ['buy','רכישת הפרויקט','once'],['sign','החתמת דיירים','old'],['demo','הריסת מבנים','demolition'],['levy','כופר חניה','levy']]],
 ['תכנון ויועצים',[
 ['architect','אדריכל','total'],['engineering','קונסטרוקטור','buildings'],['thermal','יועץ תרמי','buildings'],['sprinklers','ספרינקלרים','total'],['fire','בטיחות אש','total'],['radiation','קרינה','buildings'],['safety','בטיחות באתר','work'],['ac','מיזוג אוויר','total'],['measure','מדידות','buildings'],['soil','ביסוס קרקע','buildings'],['electric','חשמל','total'],['ndt','בדיקות אל הרס','buildings'],['acoustic','אקוסטיקה','buildings'],['access','נגישות','buildings'],['plumbing','אינסטלציה','buildings'],['traffic','תנועה','buildings'],['protection','מיגון','total'],['green','פיתוח ובנייה ירוקה','buildings'],['agronomist','אגרונום','buildings'],['render','הדמיות','buildings'],['signage','שילוט','once']]],
 ['דיירים, פיקוח וליווי',[
 ['appraisal','שמאות','old'],['rent','שכירות למשק בית לחודש','rentUnits'],['out','הובלה לפינוי','families'],['back','הובלה לחזרה','families'],['supervision','פיקוח דיירים ויזם','work'],['management','ניהול ביצוע','work'],['audit','הנהלת חשבונות וביקורת','months'],['resLaw','עורך דין דיירים','old'],['devLaw','עורך דין יזם','developer'],['misc','הוצאות נוספות ופיצוי כספי','once']]],
 ['אגרות, מיסוי ורזרבות',[
 ['newFee','אגרות חדשות','feeNew'],['oldFee','אגרות קיימות','feeOld'],['underground','אגרות מרתפים','basement'],['outside','אגרות מרפסות','balconies'],['purchase','מס רכישה','purchaseBase',1],['exchange','מע״מ תמורה','exchangeBase',1],['gain','מס שבח','gainBase',1],['better','היטל השבחה','betterBase',1],['reserve','בלתי צפוי','direct',1],['insurance','ביטוח','direct',1]]],
 ['שיווק, ערבויות ומימון',[
 ['ads','פרסום','developer'],['marketing','שיווק','gross',1],['security','בטחונות','direct',1],['guarantee','ערבות חוק המכר','gross',1],['finance','מימון וליווי לכל התקופה','finBase',1]]]
];
const units={once:'פרויקט',kept:'בניין לחיזוק',old:'דירה קיימת',levy:'חניה',total:'דירה בסיום',buildings:'בניין',work:'חודש ביצוע',months:'חודש פרויקט',families:'משק בית',developer:'דירת יזם',rentUnits:'משק בית כפול חודשים',dig:'מ״ק',machines:'מקום',cars:'מעלית',direct:'בנייה ישירה',gross:'מכר כולל מע״מ',finBase:'בסיס ליווי',purchaseBase:'בסיס רכישה',exchangeBase:'בסיס תמורה',gainBase:'בסיס שבח',betterBase:'בסיס השבחה'};
const active=p=>p.market==='IL'&&p.type==='renewal';
const num=v=>(typeof v==='number'||typeof v==='string'&&/^\d+(?:\.\d{1,6})?$/.test(v.trim()))&&Number.isFinite(+v)&&+v>=0&&+v<1e12?+v:NaN;
const filled=v=>typeof v==='string'&&v.trim().length>0;
const whole=v=>Number.isInteger(v)&&v<=1000000;
function calculate(p,delta=0){
 const m=p.renewal||{},d={},errors=[],sources=[],lines=[],mix=[],strength=p.subtype==='strengthen';
 if(!active(p)||p.currency!=='ILS'||!['evacuation','rebuild','strengthen'].includes(p.subtype))sources.push('יש לבחור מסלול התחדשות שקלי מוגדר');
 if(![p.block,p.parcel].every(x=>/^\d{1,12}$/.test(x||'')))sources.push('גוש וחלקה');
 for(const [,group] of fields)for(const [k,label] of Object.entries(group)){
  if(strings.includes(k)){if(!filled(m[k])&&k!=='details')sources.push(label);continue}
  d[k]=num(m[k]);
  if(!Number.isFinite(d[k])||counts.includes(k)&&!whole(d[k])||positive.includes(k)&&!d[k]||k==='vat'&&d[k]>100)errors.push(label);
 }
 if(!/^\d{4}-\d\d-\d\d$/.test(m.date||'')||!Number.isFinite(Date.parse(m.date))||new Date(m.date).toISOString().slice(0,10)!==m.date||m.date>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Jerusalem'}))sources.push('נדרש תאריך בדיקה תקין שאינו עתידי');
 if(m.checked!==true||m.mode!==p.subtype)sources.push('אישור בדיקה מול מסמכי הנכס והסכמי התמורה');
 const check=(invalid,label)=>{if(invalid)errors.push(label)};
 d.developer=d.total-d.returns;
 check(d.total>d.limit,'חריגה ממספר הדירות המותר');
 check(d.developer<0,'דירות התמורה עולות על סך הדירות');
 check(d.evacuate>d.oldBuildings||!strength&&d.evacuate!==d.oldBuildings,'בדיקת בניינים לפינוי');
 check(strength?d.demolition>0||d.returns!==d.old:!d.demolition,'בדיקת הריסה או חיזוק');
 check(d.work>d.months||d.rentMonths>d.months||!!d.families!==!!d.rentMonths||d.families>0&&!d.evacuate,'בדיקת תקופות ופינוי');
 check(d.parkSell>d.parking||d.machines>d.parking||d.parkSell>0&&!d.parkPrice,'בדיקת מלאי ומחיר חניות');
 check(d.shopSales>0&&!d.commercial||d.yard>d.plot,'בדיקת שטחי מסחר וחצר');
 Object.assign(d,{once:1,kept:strength?d.oldBuildings:0,rentUnits:d.families*d.rentMonths,ownerArea:0,original:0,saleArea:0,gardenArea:0,roofArea:0,balcony:0,gardens:0,insideService:0,ownerCount:0,saleCount:0,homeSales:0});
 if(!Array.isArray(m.mix)||!m.mix.length||m.mix.length>150)errors.push('חסר תמהיל תקין');
 for(const [i,x] of (Array.isArray(m.mix)?m.mix.slice(0,150):[]).entries()){
  const t=x?.type,owner=t==='owner',n=num(x?.count),area=num(x?.area),extra=owner?num(x?.extra):0,inside=area+extra,service=num(x?.service),bal=num(x?.balcony),roof=num(x?.roof),garden=num(x?.garden),out=bal+roof+garden;
  const rate=owner?0:num(x?.price),outside=owner||out===0?0:num(x?.outPrice);
  if(!Object.hasOwn(types,t)||!filled(x?.label)||!whole(n)||n<1||!(area>0&&service<=inside&&out>=0)||!owner&&!(rate>0&&outside>=0)){
   errors.push('תמהיל בשורה '+(i+1));continue
  }
  const gross=owner?0:n*(inside*(rate+delta)+out*outside);
  d[owner?'ownerCount':'saleCount']+=n;
  d[owner?'ownerArea':t==='garden'?'gardenArea':'saleArea']+=n*inside;
  if(owner)d.original+=n*area;
  d.insideService+=service*n;d.balcony+=n*bal;d.roofArea+=n*roof;d.gardens+=n*garden;d.homeSales+=gross;
  mix.push({label:x.label,type:types[t],n,area,extra,inside,service,bal,roof,garden,rate,outside,gross});
 }
 d.ownerBuild=d.ownerArea-(strength?d.original:0);
 d.mainUsed=d.ownerArea+d.saleArea+d.gardenArea-d.insideService+d.commercial;
 d.serviceUsed=d.insideService+d.storage+d.core;
 d.balconies=d.balcony+d.roofArea;
 check(d.ownerCount!==d.returns||d.saleCount!==d.developer,'תמהיל הדירות אינו תואם לחלוקה');
 for(const [actual,cap,kind] of [['mainUsed','main','עיקרי'],['serviceUsed','service','שירות'],['basement','below','מרתף'],['balconies','outLimit','מרפסות'],['gardens','yard','גינות מול שטח פיתוח']])check(d[actual]>d[cap]+1e-6,'חריגה בשטח '+kind);
 d.gross=d.homeSales+d.parkSell*d.parkPrice+d.extras+d.shopSales;d.net=d.gross/(1+d.vat/100);
 d.direct=0;d.indirect=0;d.finBase=0;
 for(const [g,[group,entries]] of costs.entries())for(const [key,name,basis,percent] of entries){
  const qty=d[basis],rate=qty===0?0:num(m.rates?.[key]);
  const amount=qty*rate/(percent?100:1);
  if(qty>0&&(!Number.isFinite(amount)||percent&&rate>100||['owner','sale','garden','demo','strength','rent'].includes(key)&&rate===0))errors.push('תעריף · '+name);
  if(g===0)d.direct+=amount;else d.indirect+=amount;
  if(!['buy','sign','security','guarantee','finance'].includes(key))d.finBase+=amount;
  lines.push({key,group,name,basis,qty,rate,amount,percent:!!percent,unit:units[basis]||'מ״ר'});
 }
 if((d.extras||+m.rates?.misc||+m.rates?.otherBuild||d.returns!==d.old)&&!filled(m.details))sources.push('פירוט חריגים, תוספות ותמורות');
 d.cost=d.direct+d.indirect;d.profit=d.net-d.cost;d.margin=d.profit/d.cost*100;d.annual=d.profit*12/d.months;
 if(![d.cost,d.net,d.margin,d.profit,d.annual].every(Number.isFinite)||d.cost<=0||Math.max(d.cost,d.gross)>Number.MAX_SAFE_INTEGER)errors.push('טרם הושלם בסיס החישוב');
 return {d,lines,mix,errors,sources,ready:!errors.length&&!sources.length};
}
function sensitivity(p){return [-1000,-500,0,500,1000].map(delta=>{const r=calculate(p,delta);return {delta,...r.d,valid:r.ready&&r.mix.every(x=>!x.rate||x.rate+delta>0)}})}
const api={active,calculate,sensitivity,fields,types,strings,counts,costs};
if(typeof module==='object'&&module.exports)module.exports=api;else root.EstateRenewal=api;
})(globalThis);
