'use strict';
const M=require('./money.cjs');
const n=x=> (typeof x==='number'||typeof x==='string'&&/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(x.trim()))&&Number.isFinite(+x)&&+x>=0&&+x<=1e12?+x:NaN;
const source=x=>typeof x==='string'&&x.trim().length>=3;
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const eq=(a,b)=>Math.abs(a-b)<0.000001;
const monthAge=(a,b)=>(Date.parse(b)-Date.parse(a))/86400000/30.4375;
const external=['balcony','roof','garden'],type=['sale','garden','roof','commercial'];
function makeArea(x,p,errors,where){
 const interior=n(x?.interior),outside=x?.exterior;
 if(!(interior>0)||!Array.isArray(outside)||outside.length>12){errors.push(where+' — חסר שטח פנימי או פירוט שטחי חוץ');return null}
 const seen=new Set(),parts=[];
 for(const z of outside){
  const k=z?.kind,area=n(z?.area),t=p.exteriorRules?.[k];
  if(!external.includes(k)||seen.has(k)||!(area>0)||!t){errors.push(where+' — שטח חוץ כפול, חסר או לא תקין');continue}
  seen.add(k);const first=n(t.firstM2),base=n(t.firstFactor),extra=n(t.marginalFactor);
  if(!(first>0)||!(base>0&&base<=1)||!(extra>=0&&extra<=base)||!source(t.source)){errors.push(where+' — חסרים מקדמי חוץ ותיעוד');continue}
  parts.push({kind:k,area,equivalent:M.productsSum([[Math.min(first,area),base],[Math.max(0,area-first),extra]]),rule:{firstM2:first,firstFactor:base,marginalFactor:extra,source:t.source}});
 }
 if(parts.length!==outside.length)return null;
 if(x.mamadIncluded!==true||!source(x.areaBasis)||!source(x.areaSource)){errors.push(where+' — נדרש בסיס שטח אחיד, מקור ואישור ממ״ד בפנים');return null}
 return {interior,externalArea:M.sum(parts.map(z=>z.area)),areaBasis:x.areaBasis,equivalent:M.sum([interior,...parts.map(z=>z.equivalent)]),parts,areaSource:x.areaSource};
}
function amenities(obj,where,errors){
 const amounts={};
 for(const k of ['parking','storage']){
  const a=obj?.[k];
  if(!a||!['none','separate','embedded'].includes(a.mode)){errors.push(where+' — יש לקבוע אם '+k+' כלול, נפרד או אינו קיים');continue}
  const q=n(a.quantity),v=n(a.grossUnitValue);
  if(!Number.isFinite(q)||!Number.isFinite(v)||!source(a.source)||a.mode==='none'&&(q!==0||v!==0)||a.mode==='embedded'&&(q<=0||v!==0)||a.mode==='separate'&&(!(q>0)||!(v>0))||k==='parking'&&!Number.isInteger(q)){errors.push(where+' — ערך נלווה לא תקין: '+k);continue}
  amounts[k]={mode:a.mode,quantity:q,grossUnitValue:v,amount:a.mode==='separate'?M.ratio([q,v]):0,source:a.source};
 }
 if(Object.keys(amounts).length!==2)return null;
 return {...amounts,total:M.sum(Object.values(amounts).map(x=>x.amount))};
}
function floorValue(base,level,p){return p.mode==='fixed_gross'?M.ratio([level-p.referenceFloor,p.amount]):M.ratio([base,level-p.referenceFloor,p.amount],100);}
function price(row,p,asOf){
 const errors=[],warnings=[],rows=[],cfg=row?.pricing||{},where='תמחור '+(row?.label||'?'),subject=cfg.subject||{};
 if(!type.includes(row?.kind)||!date(asOf)||!date(cfg.asOf)||cfg.asOf!==asOf||cfg.method!=='closed_comparables'||!source(cfg.locationSource)||!source(cfg.priceSource))errors.push(where+' — נדרשים תאריך אחיד, שיטת עסקאות בפועל ומקור');
 if(!Array.isArray(cfg.comparables)||cfg.comparables.length<2||cfg.comparables.length>30)errors.push(where+' — נדרשות לפחות שתי עסקאות בלתי תלויות');
 const floor=cfg.floor||{},floorNum=n(subject.floor);
 if(!['fixed_gross','percent_linear'].includes(floor.mode)||!Number.isFinite(n(floor.amount))||floor.mode==='percent_linear'&&n(floor.amount)>20||!Number.isInteger(floor.referenceFloor)||floor.referenceFloor<0||!Number.isInteger(floorNum)||!source(floor.source)||n(floor.amount)>0&&subject.elevator!==true)errors.push(where+' — תמחור קומה ללא בסיס, מעלית/אסמכתא או שיטה מפורשת');
 const sf={...floor,amount:n(floor.amount)},a=makeArea(subject,p,errors,where),sa=amenities(subject,where,errors);
 if(a&&(!eq(a.interior,n(row.area))||!eq(a.externalArea,n(row.outside))))errors.push(where+' — תמהיל ושטח נרמול אינם תואמים');
 if(row.priceMode!=='market'||(row.rate!==undefined&&row.rate!==null&&row.rate!=='')||(row.outRate!==undefined&&row.outRate!==null&&row.outRate!==''))errors.push(where+' — לא ניתן לשלב מחיר מכר ידני ומודל עסקאות');
 if(subject.kind!==row.kind)errors.push(where+' — סוג יחידת הנושא אינו תואם תמהיל');
 const seen=new Set(),transactionKeys=new Set();
 for(const c of Array.isArray(cfg.comparables)?cfg.comparables:[]){
  if(!c||typeof c!=='object'){errors.push(where+' — נתוני השוואה חסרים');continue}
  const tag=where+' · '+(c.id||'?'),start=errors.length;
  if(!source(c.id)||seen.has(c.id))errors.push(tag+' — מזהה עסקה חסר או כפול');
  seen.add(c.id);const txKey=[c.address,c.date,c.grossPrice,c.floor,c.interior].map(String).join('|').toLowerCase();
  if(transactionKeys.has(txKey))errors.push(tag+' — כפילות עסקה למרות מזהה שונה');transactionKeys.add(txKey);
  if(c.status!=='closed'||c.armLength!==true||!date(c.date)||!source(c.source)||!source(c.location)||!source(c.address)||c.kind!==subject.kind)errors.push(tag+' — עסקה לא סגורה, לא עצמאית, ללא מקור או מסוג שגוי');
  const age=date(c.date)&&date(asOf)?monthAge(c.date,asOf):NaN;
  if(!(age>=0&&age<=12))errors.push(tag+' — עסקה מחוץ לחלון 12 חודשים');
  if(c.locationMatch!=='same_micro_market'){
   if(c.locationMatch!=='proxy'||!source(c.proxyJustification))errors.push(tag+' — התאמה גיאוגרפית חסרה');
   else warnings.push(tag+' — השוואה משנית בלבד: '+c.proxyJustification);
  }
  const ca=makeArea(c,p,errors,tag),extras=amenities(c,tag,errors);
  if(ca&&a&&ca.areaBasis!==a.areaBasis)errors.push(tag+' — בסיס מדידת שטח שונה');
  if(extras&&sa)for(const k of ['parking','storage'])if((extras[k].mode==='embedded'||sa[k].mode==='embedded')&&(extras[k].mode!==sa[k].mode||extras[k].quantity!==sa[k].quantity))errors.push(tag+' — פריט כלול אינו בר השוואה: '+k);
  const gross=n(c.grossPrice),w=n(c.weight),cFloor=n(c.floor);
  if(!(gross>0)||!(w>0&&w<=100)||!Number.isInteger(cFloor)||sf.amount>0&&c.elevator!==true||c.priceTaxBasis!=='gross')errors.push(tag+' — מחיר עסקה חייב להיות כולל מע״מ, משקל וקומה מפורשים');
  if(errors.length!==start||!ca||!extras||!a||!sa)continue;
  const adjustments=Array.isArray(c.featureAdjustments)?c.featureAdjustments:[];
  if(c.featureAdjustments!==undefined&&!Array.isArray(c.featureAdjustments)||adjustments.length>8||adjustments.some(x=>!x||!['size','view','condition','specification','location'].includes(x.kind)||!source(x.source)||typeof x.grossAdjustment!=='number'||!Number.isFinite(x.grossAdjustment)||Math.abs(x.grossAdjustment)>gross*0.5)||new Set(adjustments.map(x=>x?.kind)).size!==adjustments.length){errors.push(tag+' — התאמות תכונות/מיקום חסרות או חריגות');continue}
  if(Math.abs(ca.interior/a.interior-1)>0.2&&!adjustments.some(x=>x.kind==='size')){errors.push(tag+' — פער שטח פנימי גדול מ-20% מחייב התאמת גודל מתועדת');continue}
  if(c.locationMatch==='proxy'&&!adjustments.some(x=>x.kind==='location')){errors.push(tag+' — השוואה משנית מחייבת התאמת מיקום מתועדת');continue}
  const stripped=M.sum([gross,-extras.total]),factor=1+(cFloor-sf.referenceFloor)*sf.amount/100;
  const floorNormalized=sf.mode==='fixed_gross'?M.sum([stripped,-floorValue(0,cFloor,sf)]):factor>0?M.ratio([stripped],factor):NaN;
  const normalized=M.sum([floorNormalized,...adjustments.map(x=>x.grossAdjustment)]);
  if(!(normalized>0)){errors.push(tag+' — מחיר מנורמל לא חיובי');continue}
  rows.push({id:c.id,date:c.date,address:c.address,source:c.source,location:c.location,locationMatch:c.locationMatch,weight:w,weightReason:c.weightReason||null,floor:cFloor,gross,amenities:extras,equivalentArea:ca.equivalent,area:ca,normalizedGross:normalized,floorNormalizedGross:floorNormalized,featureAdjustments:adjustments,grossPerEquivalentM2:normalized/ca.equivalent});
 }
 if(errors.length||rows.length<2)return {ready:false,errors,warnings,rows};
 if(new Set(rows.map(x=>x.weight)).size>1&&rows.some(x=>!source(x.weightReason)))return {ready:false,errors:[where+' — משקל שונה בין עסקאות מחייב נימוק מתועד לכל אחת'],warnings,rows};
 const wsum=rows.reduce((s,x)=>s+x.weight,0),rate=rows.reduce((s,x)=>s+x.grossPerEquivalentM2*x.weight,0)/wsum,base=M.ratio([a.equivalent,rate]),adjustment=floorValue(base,floorNum,sf),total=M.sum([base,adjustment,sa.total]);
 if(!(total>0&&total<=1e12))return {ready:false,errors:[where+' — תוצאת מחיר חריגה'],warnings,rows};
 return {ready:true,errors,warnings,rows,subject:{...a,floor:floorNum,amenities:sa},rate,base,floorAdjustment:adjustment,grossUnitPrice:total,source:cfg.priceSource,asOf};
}
module.exports={price,date,n,source};
