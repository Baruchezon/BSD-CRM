/* BSD Realty | Isolated analysis engine, v1.0.0. No network, storage or CRM mutations. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.BSDRealtyEvidence=api;})(typeof globalThis==='object'?globalThis:this,function(){
'use strict';
const VERSION='1.0.0';
const SOURCES=Object.freeze([
 {id:'transactions',he:'רשות המסים | עסקאות שבוצעו',en:'Israel Tax Authority | Closed transactions',url:'https://www.gov.il/he/service/real_estate_information',scope:'עסקאות מדווחות, לא מחירי מודעות'},
 {id:'purchase_tax',he:'רשות המסים | מחשבון מס רכישה',en:'Israel Tax Authority | Purchase tax simulator',url:'https://www.gov.il/he/service/real_eatate_taxsimulator',scope:'סכום לפי תאריך ומעמד הרוכש'},
 {id:'registry',he:'משרד המשפטים | נסח רישום',en:'Ministry of Justice | Land registry extract',url:'https://www.gov.il/he/service/land_registration_extract',scope:'זכויות והגבלות ביום הפקת הנסח'},
 {id:'planning',he:'מינהל התכנון | מידע תכנוני',en:'Planning Administration | Planning records',url:'https://www.gov.il/he/service/searching-for-plans-and-applications-in-planning-database',scope:'יש לאמת מול פרסומי הוועדה המקומית'},
 {id:'mortgage',he:'בנק ישראל | ריבית ממוצעת על משכנתאות',en:'Bank of Israel | Average mortgage rates',url:'https://boi.org.il/information/interestrates/mortgage',scope:'נתון ייחוס אפקטיבי שנתי, אינו הצעת מימון'},
 {id:'cbs',he:'הלמ״ס | מדדי מחירים',en:'CBS | Price indices',url:'https://www.cbs.gov.il/he/cbsNewBrand/Pages/%D7%9E%D7%93%D7%93%D7%99-%D7%9E%D7%97%D7%99%D7%A8%D7%99%D7%9D-%D7%91%D7%90%D7%9E%D7%A6%D7%A2%D7%95%D7%AA-API.aspx',scope:'מגמות כלליות ולא הערכת שווי לנכס'}
].map(x=>Object.freeze(x)));
const STATUS=Object.freeze({official:{he:'מקור רשמי שנבדק ידנית',en:'Official source manually reviewed',color:'green'},document:{he:'מסמך שנבדק ידנית',en:'Document manually reviewed',color:'blue'},assumption:{he:'הנחת עבודה',en:'Assumption',color:'amber'},missing:{he:'חסר או לא אומת',en:'Missing or unverified',color:'red'}});
const today=()=>new Date().toISOString().slice(0,10);
function number(v){if(v===null||v===undefined||typeof v==='boolean'||(typeof v==='string'&&v.trim()===''))return null;if(typeof v!=='number'&&typeof v!=='string')return null;const n=Number(v);return Number.isFinite(n)?n:null;}
const valid=(v,min=0,max=Infinity)=>{const n=number(v);return n!==null&&n>=min&&n<=max?n:null;};
const positive=v=>valid(v,Number.MIN_VALUE);
const div=(a,b)=>a===null||b===null||b===0?null:a/b;
function safeUrl(value){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}}
function evidenceStatus(e,asOf=today()){
 if(!e||e.status==='missing')return 'missing';
 if(e.status==='assumption')return 'assumption';
 if(!['official','document'].includes(e.status)||!String(e.source||'').trim()||!String(e.reference||'').trim()||!String(e.reviewer||'').trim()||!dateValid(e.date)||!dateValid(asOf)||e.date>asOf)return 'missing';
 if(e.status==='official'&&!safeUrl(e.url))return 'missing';
 return e.status;
}
function dateValid(s){if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===s;}
function mortgage(principal,annualRate,years,basis='nominal'){
 const p=valid(principal),r=valid(annualRate,0,100),y=valid(years,1/12,50);
 if(p===null||r===null||y===null||!['nominal','effective'].includes(basis)||!Number.isInteger(y*12+0) && Math.abs(y*12-Math.round(y*12))>1e-8)return null;
 const n=Math.round(y*12),i=basis==='effective'?Math.expm1(Math.log1p(r/100)/12):r/1200;
 const monthly=i===0?p/n:p*i/(-Math.expm1(-n*Math.log1p(i)));
 return {monthly,total:monthly*n,interest:monthly*n-p,months:n,monthlyRate:i};
}
function analyze(input={}){
 const p=positive(input.price),a=positive(input.area),rent=valid(input.rent),empty=valid(input.vacancy,0,12),opex=valid(input.annualExpenses),tax=valid(input.purchaseTax),legal=valid(input.legal),broker=valid(input.broker),renovation=valid(input.renovation),other=valid(input.other),loan=valid(input.loan);
 const extras=[tax,legal,broker,renovation,other],cost=p!==null&&extras.every(x=>x!==null)?p+extras.reduce((s,x)=>s+x,0):null;
 const financingValid=loan!==null&&p!==null&&loan<=p;
 const m=!financingValid?null:loan===0?{monthly:0,total:0,interest:0,months:0,monthlyRate:0}:mortgage(loan,input.rate,input.years,input.rateBasis||'nominal');
 const gross=rent===null?null:rent*12, effective=rent!==null&&empty!==null?rent*(12-empty):null,noi=effective!==null&&opex!==null?effective-opex:null;
 const equity=cost!==null&&financingValid?cost-loan:null, cash=noi!==null&&m?noi-m.monthly*12:null;
 const sale=positive(input.salePrice),selling=valid(input.sellingCosts),balance=valid(input.loanBalance),capitalTax=valid(input.capitalTax);
 return {pricePerSqm:div(p,a),totalCost:cost,equity,ltv:financingValid?100*loan/p:null,monthlyPayment:m?.monthly??null,totalInterest:m?.interest??null,totalMortgagePayments:m?.total??null,grossAnnualRent:gross,effectiveAnnualRent:effective,noi,grossYield:gross!==null&&p!==null?100*gross/p:null,netYieldOnCost:noi!==null&&cost!==null?100*noi/cost:null,cashFlowAnnual:cash,cashFlowMonthly:cash===null?null:cash/12,cashOnCash:cash!==null&&equity>0?100*cash/equity:null,breakEvenMonthlyRent:m&&opex!==null&&empty!==null&&empty<12?(m.monthly*12+opex)/(12-empty):null,saleProceeds:sale!==null&&selling!==null&&balance!==null&&capitalTax!==null?sale-selling-balance-capitalTax:null,
 warnings:[...(loan!==null&&p!==null&&loan>p?['loan_above_price']:[]),...(!m&&loan>0?['invalid_mortgage']:[])]};
}
function compare(rows,subject={},asOf=today()){
 const area=positive(subject.area),min=valid(subject.minimumComparables,3,100)??3;const seen=new Set();const rejects=[];const accepted=[];
 for(const [idx,row] of (Array.isArray(rows)?rows:[]).entries()){
 const price=positive(row.price),size=positive(row.area),id=String(row.transactionId||'').trim(),status=evidenceStatus(row.evidence,asOf);
 const why=[];
 if(row.kind!=='closed')why.push('asking_price');
 if(row.comparableConfirmed!==true)why.push('comparability_not_reviewed');
 if(!id||seen.has(id))why.push('missing_or_duplicate_id');
 if(price===null||size===null)why.push('invalid_amount_or_area');
 if(!dateValid(row.date)||row.date>asOf)why.push('invalid_transaction_date');
 if(status!=='official'&&status!=='document')why.push('no_reviewed_evidence');
 else if(row.evidence.date<row.date)why.push('evidence_predates_transaction');
 if(why.length){rejects.push({index:idx,reasons:why});continue;}
 seen.add(id);accepted.push({index:idx,transactionId:id,pricePerSqm:price/size});
 }
 const v=accepted.map(x=>x.pricePerSqm).sort((a,b)=>a-b);const n=v.length;const med=n?(n%2?v[(n-1)/2]:(v[n/2-1]+v[n/2])/2):null;
 const ready=area!==null&&n>=min;
 return {accepted,rejects,count:n,minimum:min,medianPerSqm:ready?med:null,lowEstimate:ready?v[0]*area:null,centralEstimate:ready?med*area:null,highEstimate:ready?v[n-1]*area:null,method:'unadjusted_range_and_median'};
}
function sensitivity(input, rentChange=10,rateChange=1){
 const d=valid(rentChange,0,100),s=valid(rateChange,0,10);if(d===null||s===null)return null;
 const rent=valid(input.rent),rate=valid(input.rate,0,100);
 return [ {name:'downside',input:{...input,rent:rent===null?null:rent*(1-d/100),rate:rate===null?null:rate+s}}, {name:'base',input:{...input}}, {name:'upside',input:{...input,rent:rent===null?null:rent*(1+d/100),rate:rate===null?null:Math.max(0,rate-s)}} ].map(x=>({name:x.name,result:analyze(x.input)}));
}
function assessment(keys,evidence,asOf=today()){
 const facts=Array.from(new Set(keys||[])).map(key=>({key,status:evidenceStatus(evidence?.[key],asOf)}));
 return {facts,complete:facts.length>0&&facts.every(x=>x.status==='official'||x.status==='document'),counts:Object.keys(STATUS).reduce((o,s)=>(o[s]=facts.filter(x=>x.status===s).length,o),{})};
}
return Object.freeze({VERSION,SOURCES,STATUS,number,safeUrl,dateValid,evidenceStatus,mortgage,analyze,compare,sensitivity,assessment});
});
