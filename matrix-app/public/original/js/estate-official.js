(function(scope){
'use strict';
function capacity(net,rule){
 const m=Number(net);
 if(!/^[0-9]+(?:\.\d{1,4})?$/.test(String(net))||!rule||!Number.isFinite(m)||m<rule.min||m>rule.max||
    ![rule.min,rule.max,rule.density,rule.main,rule.balcony].every(x=>Number.isFinite(x)&&x>0)||!Number.isInteger(rule.density))return null;
 const units=Math.floor((Math.round(m*10000)*rule.density+5000000)/10000000);
 return {units,area:units*rule.main,outdoor:units*rule.balcony};
}
async function lookup(sb,asset){
 const p=asset.payload;
   const r=await fetch('/api/estate/'+encodeURIComponent(asset.id)+'/official',{
    method:'POST',headers:{'Content-Type':'application/json'},body:'{}',credentials:'same-origin',signal:AbortSignal.timeout(65000),cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'});

   if(r.status===409)throw Error('identity');
   if(!r.ok)throw Error();
   const d=await r.json();
   if(d.rev!==asset.rev||d.block!==+p.block||d.parcel!==+p.parcel||!Array.isArray(d.rows))throw Error('identity');
 return d;
}
function bind({box,asset,sb,s,p,el,group,link,button,fmt}){
 if(p.market!=='IL')return;
 if(s.conclusion){
  const warning=el(box,'article');
  el(warning,'strong',s.conclusion,'az-warn');
  if(s.statusReason)el(warning,'p',s.statusReason);
  const g=group(warning,'מקורות, שטחים ותנאים לבדיקה');
  for(const t of [s.rights,s.footprint,s.conditions,s.serviceArea,s.metro,s.verification,s.history])if(t)el(g,'p',t);
  for(const [k,t] of [['cityInfo','דף מידע עירוני'],['zoningRules','הוראות מתוקנות'],['baseRules','תקנון תוכנית הבסיס'],['approvedDrawing','טבלת השטחים המאושרת'],['occupancySource','טופס 4'],['serviceRules','הוראות שטחי שירות ומרפסות'],['planningMap','מפת התחולה'],['measuredPlan','מפת המדידה']]){
   if(/^https:\/\/(?:handasi\.complot\.co\.il|archive\.gis-net\.co\.il)\//.test(s[k]))link(g,t,s[k]);
  }
  if(s.scenarioRule){
   const label=el(g,'label','הדמיה בלבד · שטח נטו לאחר הפקעות במ״ר ');
   const input=el(label,'input');input.inputMode='decimal';input.value=String(s.area);input.style.cssText='width:9em;font:inherit;padding:8px;max-width:100%';
   const out=el(g,'p','','az-warn');out.setAttribute('aria-live','polite');
   input.oninput=()=>{
    const x=capacity(input.value.trim().replace(',','.'),s.scenarioRule);
    out.textContent=x?'אם הוועדה תאשר צפיפות של '+s.scenarioRule.density+' דירות לדונם · '+x.units+' דירות בסך הכול · '+fmt(x.area)+' מ״ר עיקרי · '+fmt(x.outdoor)+' מ״ר מרפסות. החישוב אינו אישור זכויות ואינו משנה את נתוני העסקה.':'יש להזין שטח נטו בטווח התרחיש עד שטח החלקה הרשום.';
   };input.oninput();
  }
 }
 const dest=group(box,'בדיקה ישירה במאגרי הממשלה והוועדה המקומית');
 const actions=el(dest,'div','','az-row'),answer=el(dest,'div');answer.setAttribute('role','status');
 const b=button(actions,'בדיקת החלקה מול הרשויות',async()=>{
  if(b.disabled)return;
  b.disabled=true;answer.textContent='בודק את גבולות החלקה, הוועדה, התוכניות וסוגי הבעלות…';
  try{
   const d=await lookup(sb,asset);if(!box.isConnected)return;
   show(d);
  }catch(e){answer.textContent=e.message==='identity'?'זיהוי החלקה חסר או שפרטי הנכס השתנו. יש לרענן את הכרטיס ולבדוק את הגוש והחלקה.':'אין תשובה מלאה מהשרת. נסו שוב או פתחו את המקור ישירות.'}
  finally{b.disabled=false}
 },true);
 function show(d){
   answer.replaceChildren();
   const incomplete=d.rows.filter(v=>v.state==='unavailable'||v.state==='partial').length;
   el(answer,'strong',new Date(d.at).toLocaleString('he-IL',{timeZone:'Asia/Jerusalem'})+' · '+(d.rows.length-incomplete)+' מתוך '+d.rows.length+' בדיקות מלאות');
   el(answer,'p',[d.city,'גוש '+d.block,'חלקה '+d.parcel,d.area?'שטח רשום '+fmt(d.area)+' מ״ר':'שטח רשום חסר',d.sourceDate?'תאריך שכבת חלקות '+d.sourceDate.slice(0,10):''].filter(Boolean).join(' · '));
   if(d.shape&&d.area&&Math.abs(d.shape-d.area)>1)el(answer,'p','שטח הצורה במפה '+fmt(d.shape)+' מ״ר. לחישוב זכויות דרושה מדידה נטו מאושרת.','az-warn');
   if(d.localManual)el(answer,'p','הזיהוי הארצי זמין. יש לבדוק את תיק הבניין והתוכניות במערכת הוועדה המקומית בנפרד.','az-warn');
   for(const v of d.rows){
    const state={empty:'לא נמצאה התאמה בשכבה',ok:v.count+' רשומות',partial:'תוצאה חלקית',unavailable:'הבדיקה לא הושלמה'}[v.state];
    const row=group(answer,v.label+' · '+state);
    row.open=v.state==='unavailable'||v.state==='partial'||v.state==='ok'&&v.count<=3;
    for(const item of v.items||[])el(row,'p',item);
    if(/^https:\/\/(?:data\.gov\.il|ags\.iplan\.gov\.il|handasi\.complot\.co\.il)\//.test(v.source))link(row,'מקור הבדיקה',v.source);
   }
 }
 fetch('/api/estate/'+encodeURIComponent(asset.id)+'/official',{credentials:'same-origin',cache:'no-store'}).then(r=>r.ok?r.json():null).then(d=>{if(d&&d.rev===asset.rev&&box.isConnected&&!b.disabled&&Array.isArray(d.rows))show(d)}).catch(()=>{});
 b.disabled=!p.block||!p.parcel||asset.authorityConflict||asset.authorityOffline;
 el(dest,'p',b.disabled?'דרושים גוש וחלקה מזוהים וכרטיס מעודכן.':'בדיקה מול מקורות ציבוריים. התוצאה נשמרת בכרטיס ללא הפקת דוח. חפיפה במפה מחייבת בדיקת תחולה. סיווג בעלות אינו נסח. נתוני מסים נבדקים בנפרד.','az-caption');
}
const api={bind,capacity,lookup};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else scope.EstateOfficial=api;
})(globalThis);

