'use strict';
const M=require('./money.cjs');
const n=v=>(typeof v==='number'||typeof v==='string'&&/^\d+(?:\.\d+)?$/.test(v.trim()))&&Number.isFinite(+v)&&+v>=0&&+v<=1e12?+v:NaN;
const clean=(s,len=500)=>typeof s==='string'?s.trim().slice(0,len):'';
const equal=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&M.cents(a)===M.cents(b);
const sum=M.sum;
const areaKeys=new Set(['sale','gardenHome','roofHome','owner','commercial','core','balcony','roofBalcony','basement','yard','openParking','demolition']);
const coveredKeys=['sale','gardenHome','roofHome','owner','commercial','core'];
function parse(schedule,allowed,legacy){
 if(schedule===undefined)return null;
 const s=schedule&&typeof schedule==='object'?schedule:{},errors=[],byKey=new Map(),seen=new Set(),exclusions=new Map(),error=x=>errors.push('כתב כמויות נפרד: '+x);
 if(!clean(s.source)||!clean(s.scopeNote)||!/^\d{4}-\d{2}-\d{2}$/.test(s.sourceDate||'')||!Number.isFinite(Date.parse(s.sourceDate))||new Date(s.sourceDate).toISOString().slice(0,10)!==s.sourceDate)error('נדרשים מקור, תאריך ותחום כתב כמויות');
 if(s.nonOverlapConfirmed!==true)error('נדרש אישור מפורש שהכמויות אינן חופפות והעלות הישנה אינה נספרת שוב');
 if(!Array.isArray(s.components)||!s.components.length||s.components.length>150||!Array.isArray(s.excluded)||s.excluded.length>allowed.length)error('נדרשים רכיבים ופריטי החרגה מפורשים');
 for(const x of Array.isArray(s.components)?s.components.slice(0,150):[]){
  const id=clean(x?.id,100),key=x?.key,label=clean(x?.label,160),source=clean(x?.source,500),qty=n(x?.qty),rate=n(x?.rate),unit=x?.unit;
  if(!id||seen.has(id)||!allowed.includes(key)||!label||!source||!Number.isFinite(qty)||!(qty>0)||!Number.isFinite(rate)||!(rate>0)||!['m2','unit','lump','m3'].includes(unit)||areaKeys.has(key)&&unit!=='m2'||unit==='lump'&&qty!==1||unit==='unit'&&!Number.isInteger(qty)||['m2','m3'].includes(unit)&&M.money(qty)!==qty){error('רכיב לא תקין או כפול: '+(id||key||'?'));continue}
  seen.add(id);const amount=M.ratio([qty,rate]);if(!Number.isFinite(amount)||amount>1e12){error('סכום רכיב חורג: '+id);continue}
  const row={id,key,label,source,qty,rate,unit,amount};if(!byKey.has(key))byKey.set(key,[]);byKey.get(key).push(row);
 }
 for(const x of Array.isArray(s.excluded)?s.excluded.slice(0,allowed.length):[]){
  if(!allowed.includes(x?.key)||byKey.has(x.key)||exclusions.has(x.key)||!clean(x.reason,300)){error('החרגה לא תקינה או כפולה');continue}
  exclusions.set(x.key,clean(x.reason,300));
 }
 for(const key of allowed){
  if(!byKey.has(key)&&!exclusions.has(key))error('לא הוגדר רכיב בנייה: '+key);
  const old=legacy?.[key]||{};for(const k of ['qty','rate'])if(old[k]!==undefined&&old[k]!==null&&old[k]!==''&&n(old[k])!==0)error('יש לנקות עלות בנייה ישנה לפני כתב חדש: '+key);
  if(old.autoBasis||old.payer&&old.payer!=='buyer')error('בסיס או משלם ישן סותר את כתב הכמויות: '+key);
 }
 const area=k=>sum((byKey.get(k)||[]).map(x=>x.qty));
 const actual={developerEnclosed:sum(['sale','gardenHome','roofHome'].map(area)),ownerEnclosed:area('owner'),serviceAbove:area('core'),commercialEnclosed:area('commercial'),coveredAbove:sum(coveredKeys.map(area)),ordinaryBalcony:area('balcony'),roofTerrace:area('roofBalcony'),basement:area('basement'),pilotis:area('openParking'),yard:area('yard')};
 for(const [k,q] of Object.entries(actual))if(!equal(q,n(s.totals?.[k])))error('אי התאמה לסך השטח המוצהר: '+k);
 if(!(actual.developerEnclosed>0)||!(actual.coveredAbove>0))error('שטח מגורים יזם עילי חסר');
 let aggregate={};
 for(const key of allowed){
  const components=byKey.get(key)||[],amount=sum(components.map(x=>x.amount)),units=new Set(components.map(x=>x.unit)),rates=new Set(components.map(x=>x.rate));
  const simple=units.size===1&&rates.size===1;
  aggregate[key]={components,amount,qty:simple?sum(components.map(x=>x.qty)):components.length?1:0,rate:simple?components[0].rate:amount,unit:simple?components[0].unit:'lump',excludedReason:exclusions.get(key)||null};
 }
 return {errors,aggregate,totals:actual,source:clean(s.source),sourceDate:s.sourceDate,scopeNote:clean(s.scopeNote),nonOverlapConfirmed:s.nonOverlapConfirmed===true};
}
module.exports={parse};
