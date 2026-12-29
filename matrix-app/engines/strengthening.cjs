'use strict';
// Reuse the existing EstateRenewal model of strengthening/extension, rather
// than treating preserved apartments as demolished/rebuilt units.
const R=require('../public/original/js/estate-renewal.js'),C=require('./consideration.cjs');
function calculate(property){
 if(property?.subtype!=='strengthen')return {mode:'strengthen',ready:false,errors:['נכס זה אינו במסלול חיזוק והרחבה'],sources:[],d:{}};
 const result=R.calculate(property),d=result.d;
 if(!result.ready)return {...result,mode:'strengthen',feasibility:C.screen(NaN,NaN)};
 const onCost=d.profit/d.cost*100,margin=d.net>0?d.profit/d.net*100:null;
 return {...result,mode:'strengthen',d:{...d,onCost,margin,retainedArea:d.original,extensionArea:d.ownerBuild},feasibility:C.screen(d.net,d.cost),warnings:['הכנסות מדירות היזם בלבד; שטח דירות קיים אינו בנייה חדשה. עלות חיזוק ושיפוץ ותוספות לדיירים מחושבת בנפרד.','18% הוא רף BSD פנימי, לא דרישה בנקאית או רגולטורית.']};
}
module.exports={calculate};
