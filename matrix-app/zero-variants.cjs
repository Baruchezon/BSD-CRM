'use strict';
// One calculated result, two printable presentations, immutable at generation.
// Do not use client HTML, recalculate when opened, or fetch remote media.
const Z=require('./engines/zero.cjs'),M=require('./engines/money.cjs'),Catalog=require('./engines/estate-catalog.js');
const esc=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const clean=(v,n=280)=>typeof v==='string'?v.trim().slice(0,n):typeof v==='number'&&Number.isFinite(v)?String(v):'';
const value=(v,n)=>clean(v,n)||'טרם תועד';
const label=k=>Catalog.dictionary[k]?.[0]||({homeType:'מגורים',land:'קרקע',retail:'מסחר',industrial:'תעשייה',agent:'מתווך'}[k])||'טרם תועד';
const n=v=>Number.isFinite(v)?Z.fmt(v):'חסר';
const ils=Z.ils,pct=Z.percent;
const table=(head,rows)=>'<table><thead><tr>'+head.map(x=>'<th scope="col">'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
const text=(v,n=600)=>clean(v,n);
const pick=(rows,n)=>Array.isArray(rows)?rows.slice(0,n):[];
const zeroMode=r=>['new_build','renewal','strengthen'].includes(r?.mode);
const css='@page{size:A4 portrait;margin:12mm}*{box-sizing:border-box}body{font:14px Arial,sans-serif;color:#10261e;background:white;line-height:1.4;max-width:780px;margin:14px auto;padding:12px}header{background:#10261e;color:#ead199;border:1px solid #c4a159;padding:13px;border-radius:5px}h1{font-size:23px;margin:5px 0}h2{font-size:17px;margin:14px 0 5px;border-bottom:2px solid #c4a159;break-after:avoid}header a{color:inherit;text-decoration:none}small{display:block}table{width:100%;border-collapse:collapse;table-layout:fixed;margin:5px 0 10px}th,td{padding:5px;text-align:right;border:1px solid #b7c4b9;overflow-wrap:anywhere;word-break:normal;vertical-align:top}th{background:#e8ecdf}thead{display:table-header-group}tr{break-inside:avoid}p{overflow-wrap:anywhere;margin:6px 0}.warn{background:#f5e9ca;border:1px solid #c4a159;padding:8px}.compact th:first-child{width:44%}.compact td:not(:first-child){font-variant-numeric:tabular-nums}.group-total{font-weight:bold}.grid-tech th:first-child{width:37%}@media print{body{margin:0;padding:0;font-size:10.5pt}header{print-color-adjust:exact;-webkit-print-color-adjust:exact}th,td{padding:3px}h1{font-size:17pt}h2{font-size:12pt}}@media(max-width:470px){body{padding:5px}th,td{padding:3px;font-size:12px}}';
const brandLogo='data:image/webp;base64,'+require('node:fs').readFileSync(require('node:path').join(__dirname,'public','estate-wide.webp')).toString('base64');
const branding=()=>'<img src="'+brandLogo+'" alt="BSD נדל״ן" style="display:block;max-width:215px;width:100%;height:auto;margin:0 0 8px auto"><strong>BSD נדל״ן | MATRIX</strong>';
const contactFooter=()=>'<footer style="border-top:2px solid #c4a159;margin-top:20px;padding:12px 0;text-align:center;break-inside:avoid"><strong>BSD נדל״ן</strong><br><span dir="ltr">077-4446707</span> · <span>www.bsd-bbi.co.il</span><br><small>בדיקת כדאיות כלכלית בלבד; אינה שומת מקרקעין חתומה.</small></footer>';
const header=(a,r,id,generated,title)=>'<header><a href="/" aria-label="MATRIX · מסך הבית">'+branding()+'</a><h1>'+esc(title)+' · '+esc(Z.method(r.mode))+'</h1><p>'+esc(a.reference_code+' · '+a.title)+'</p><small>'+esc('גרסת מנוע '+(r.version||Z.version)+' · גרסת נכס '+a.rev+' · '+generated+' · '+id)+'</small></header>';
const disclaimer='<p class="warn">דוח אפס · טיוטת בדיקת כדאיות בלבד, אינה שומת מקרקעין, אישור זכויות, היתר או אישור מימון. כל נתון דורש אימות מקצועי; מספרים חסרים אינם אפס.</p>';
function purchaseAssumptions(r){return (r.lines||[]).filter(x=>x.defaultAssumption&&Object.hasOwn(Z.purchaseDefaultText,x.defaultAssumption)).map(x=>'<p class="warn">'+esc(Z.purchaseDefaultText[x.defaultAssumption])+'</p>').join('')}
function technical(a,r,internal=false,broker=''){
 const p=a.payload||{},d=r.d;
 const rows=[['כתובת',[p.city,p.street,p.house].map(x=>clean(x,150)).filter(Boolean).join(' ')||'טרם תועדה'],['גוש / חלקה',[clean(p.block),clean(p.parcel)].filter(Boolean).join(' / ')||'טרם אומת'],['סוג נכס / עסקה',label(p.subtype||p.type)+' · '+label(p.deal)],['מספר תיק בניין',value(p.buildingFile)],['מספר תוכנית / שלב',value(p.planRef)+' · '+label(p.planStage)],['בקשה או היתר / שלב',value(p.permitRef)+' · '+label(p.permitStage)],['מצב בנייה / אכלוס',label(p.buildStage)+' · '+label(p.occupancy)],['שטח מגרש (מ״ר)',n(d.plot)],['בניינים מתוכננים / חודשים',n(d.buildingCount)+' / '+n(d.months)],['יחידות בדוח: קיימות / תמורה / יזם / סה״כ',[d.existing,d.replacementCount,d.saleCount,d.totalHomes].map(n).join(' / ')],['שטח פנים יזם / תמורה (מ״ר)',n(d.saleArea)+' / '+n(d.ownerArea)],['שטח עילי מחושב / מרתפים (מ״ר)',n(d.above)+' / '+n(d.basement)],['מרפסות שמש / גג / גינות (מ״ר)',[d.balconyArea,d.roofOutsideArea,d.gardenOutsideArea].map(n).join(' / ')],['תקרת יחידות / שטח עילי / מרתף (כפי שהוזנה)',[d.limitHomes,d.limitAbove,d.limitBelow].map(n).join(' / ')]];
 if(internal){
  const pOrigin=p.intake?.origin||p.origin;
  const originName=({lawyer:'עורך דין',both:'מתווך ועורך דין',representative:'נציגות דיירים',organizer:'מארגן'}[pOrigin])||label(pOrigin);
  const referrer=p.origin==='owner'?clean(p.ownerName):p.origin==='agent'?clean(broker)||clean(p.intake?.contact):clean(p.referrer)||clean(p.intake?.contact);
  rows.push(['בעל הנכס (כפי שתועד בכרטיס)',value(p.ownerName)],['מקור הפניה',originName],['מביא העסקה (כפי שתועד)',value(referrer)],['מועד הפניה',value(p.refDate)]);
 }
 return rows;
}
function bars(r){
 const rows=[['מכר נטו',r.d.net],['כל העלויות',r.d.cost],['רווח יזמי לפני מס',r.d.profit]],scale=Math.max(1,...rows.map(x=>Math.abs(x[1])));
 return '<section aria-label="השוואת הכנסות, עלויות ורווח מתוך התחשיב השמור"><h2>תמונה כלכלית</h2><p>שקלים ללא מע״מ בר קיזוז · בסיס הדוח לפני תמורה נוספת, אם קיימת.</p>'+rows.map(([name,v])=>'<div style="margin:7px 0;break-inside:avoid"><strong>'+esc(name+' · '+ils(v))+'</strong><div role="presentation" style="height:12px;background:#eee;border:1px solid #aaa"><div style="height:100%;width:'+Math.min(100,Math.max(0,100*Math.abs(v)/scale)).toFixed(4)+'%;background:'+(v<0?'#8e3030':'#846525')+'"></div></div></div>').join('')+'</section>';
}
function image(v){
 if(!['site','floor','section','front','map','photo','satellite'].includes(v?.category)||!clean(v.source,450)||!clean(v.title,180))return null;
 const m=typeof v.image==='string'&&v.image.length<=220000&&v.image.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
 if(!m)return null;
 const bytes=Buffer.from(m[2],'base64'),sig=m[1]==='png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):m[1]==='jpeg'?bytes.subarray(0,3).equals(Buffer.from([255,216,255])):bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP';
 if(!sig||bytes.toString('base64')!==m[2]||bytes.length<12)return null;
 // The saved label/category is evidence of what was attached, not authentication of a photographic claim.
 return {src:'data:image/'+m[1]+';base64,'+m[2],title:clean(v.title,180),source:text(v.source,450),category:v.category,issued:clean(v.issued,40),status:clean(v.status,50)};
}
function dossier(ctx,internal=false){
 const records=pick(ctx?.records,1000).filter(x=>x?.kind==='evidence'),files=pick(ctx?.files,500),visuals=pick(ctx?.visuals,100),reviewed=pick(ctx?.reviewed,150),notes=pick(ctx?.collection?.notes,30);
 const evidence=records.filter(x=>x.payload?.grade==='verified');
 const summary='<h2>תיק הנכס בעת ההפקה</h2>'+table(['מקור','מצב'],[['ממצאים שסומנו מאומתים בכרטיס',evidence.length+' מתוך '+records.length],['מסמכים ברשימת התיק',files.length+' · רשימה שמורה; אינה אימות דרייב בזמן אמת'],['שרטוטים ותמונות ברשומה',visuals.length],['בדיקת מקורות רשויות שמורה',ctx?.authority?.checked_at?value(ctx.authority.checked_at):'טרם תועדה'],['שורות שעברו עיון במסמך',reviewed.length]])+'<p>ממצאים שנקלטו או סומנו מאומתים בכרטיס אינם מהווים אישור עצמאי לזכויות, שמאות או היתר בנייה. לא נשלפו מסמכים חדשים בזמן הפקה.</p>';
 if(!internal)return summary+'<h2>תמונות ושרטוטים</h2><p>מסמכים ותמונות מתוך התיק מוצגים בדוח הפנימי המורשה בלבד, ולא בתצוגה זו.</p>';
 const grade={verified:'סומן מאומת בכרטיס',pending:'ממתין לבדיקה',estimate:'אומדן',missing:'חסר'};
 const evid=records.slice(0,60).map(x=>{const p=x.payload||{};return [value(x.title,180),value(p.value,350),grade[p.grade]||'לא ידוע',value(p.asof||p.date,40),value(p.source,450)]});
 const sourceSummary=ctx?.authority?.summary||{};
 const rights=[['תוכנית שזוהתה בסיכום',value(sourceSummary.planRef,180)],['זכויות תכנון · מתוך תמונת מצב שמורה',value(sourceSummary.rights,900)],['שטח חלקה לפי סיכום מקורות (לא אושר מחדש)',value(sourceSummary.area,80)]];
 const fileRows=files.filter(x=>x?.name).slice(0,50).map(x=>[value(x.name,200),value(x.modified,40),x.state==='generated'?'הופק במערכת':'נרשם בתמונת תיק שמורה']);
 const unitRows=reviewed.filter(x=>clean(x.unit)&&clean(x.area)).slice(0,60).map(x=>[value(x.unit),value(x.floor),value(x.area),value(x.outdoor),value(x.source)+' · עמ׳ '+value(x.page)]);
 const images=visuals.map(image).filter(Boolean).slice(0,3);
 const imgHtml=images.length?images.map(x=>'<figure style="margin:12px 0;break-inside:avoid"><img style="display:block;max-width:100%;max-height:520px;margin:auto" src="'+x.src+'" alt="'+esc(x.title)+'"><figcaption>'+esc(x.title+' · '+x.source+' · '+(x.issued||'ללא מועד')+' · סיווג בכרטיס: '+x.category+(x.status?' / '+x.status:''))+'</figcaption></figure>').join('')+'<p>אלה קבצי תמונה שהיו שמורים בכרטיס במועד יצירת הדוח; אינם הוכחת אותנטיות או מותרות בנייה. דוח זה אינו ממציא נוף, מפה או תמונה.</p>':'<p>לא נמצא חומר תמונה/שרטוט תקין, מזוהה ומותר לשילוב בגודל הדוח בעת ההפקה. לא נוצרה תמונה ולא נשלף קישור חיצוני.</p>';
 return summary+'<h2>ממצאי תכנון שמורים</h2>'+table(['נתון','ממצא'],rights)+(notes.length?'<p>'+esc(notes.map(x=>text(x,500)).filter(Boolean).join(' · '))+'</p>':'<p>אין הערות בדיקה שמורות.</p>')+'<h2>אסמכתאות וממצאים שנקלטו</h2>'+(evid.length?table(['נתון','ממצא','מצב','תאריך','מקור'],evid):'<p>אין ממצאים מתועדים בכרטיס.</p>')+(unitRows.length?'<h2>שורות תמהיל מתוך מסמכים שנבדקו</h2>'+table(['יחידה','קומה','שטח','חוץ','מקור'],unitRows)+'<p>נתוני מסמך, לא תחליף לתמהיל המחושב בדוח ולא אישור היתר.</p>':'')+'<h2>מסמכים שנרשמו בתיק</h2>'+(fileRows.length?table(['שם מסמך','תאריך שינוי','מצב'],fileRows):'<p>אין מסמכי תיק רשומים בעת ההפקה.</p>')+'<h2>תמונות, מפות ושרטוטים מהתיק</h2>'+imgHtml;
}
function short(a,m,r,id,generated,internal=false,broker=''){
 const d=r.d,cons=r.consideration,summary=[['מכר ברוטו',ils(d.gross)],['מע״מ על מכר',ils(d.vatAmount)],['מכר נטו',ils(d.net)],['סה״כ בנייה ישירה',ils(d.direct)],['כל העלויות כולל מימון וערבויות',ils(d.cost)],['רווח יזמי לפני מס',ils(d.profit)],['רווח על עלות / על הכנסות',pct(d.onCost)+' / '+pct(d.margin)],['רף בדיקה פנימי (לא אישור מימון)',r.feasibility?.status==='meets_arithmetic'?'עומד בחישוב 18%':r.feasibility?.status==='below'?'מתחת ל-18%':'לא הושלם']];
 let html='<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc('דוח אפס תמציתי · '+a.reference_code)+'</title><style>'+css+'</style></head><body>'+header(a,r,id,generated,'דוח אפס תמציתי')+disclaimer+purchaseAssumptions(r)+'<h2>פרטי הנכס והתכנון</h2><div class="grid-tech">'+table(['נתון','ערך'],technical(a,r,internal,broker))+'</div><h2>סיכום כלכלי</h2>'+table(['מדד','תוצאה'],summary);
 html+='<h2>תמהיל הכנסות</h2><div class="compact">'+table(['קבוצה וכמות','שטח פנים / חוץ ליח׳ ותעריף','מכר ברוטו','מכר נטו'],r.mix.map(x=>[x.label+' · '+n(x.count)+' יח׳',n(x.area)+' / '+n(x.outside)+' מ״ר · '+(x.kind==='owner'?'תמורה ללא תקבול':ils(x.rate)+(x.basis==='unit'?' ליח׳':' למ״ר · חוץ '+ils(x.outRate))+' · '+({gross:'כולל מע״מ',net:'ללא מע״מ',exempt:'פטור לפי מקור'}[x.tax]||'חסר')),ils(x.gross),ils(x.net)]))+'</div>';
 html+='<h2>כל סעיפי ההוצאות · שקלים נטו</h2><div class="compact">';
 for(const group of [...new Set(r.lines.map(x=>x.group))]){
  const lines=r.lines.filter(x=>x.group===group);
  html+='<h2>'+esc(group)+'</h2>'+table(['סעיף','כמות / בסיס','תעריף / אחוז','עלות לקונה'],[...lines.map(x=>[x.label+(x.defaultAssumption?' · אפס זמני בהנחת עבודה':'')+(x.payer==='seller'?' · מוכר משלם':''),x.pct?ils(x.qty):n(x.qty),x.pct?pct(x.rate):ils(x.rate),ils(x.amount)]),['סה״כ '+group,'','',ils(M.sum(lines.map(x=>x.amount)))]]);
 }
 html+='</div><h2>מימון וערבויות</h2>'+table(['סעיף','עלות'],[['מימון ועמלות',ils(d.finance)],['ערבויות נוספות בלבד',ils(d.guarantees)],['סה״כ מימון וערבויות',ils(d.financeTotal)],['כל העלויות',ils(d.cost)]]);
 const legal=r.lines.find(x=>x.legalFee);
 if(legal){const f=legal.legalFee;html+='<h2>שכר משפטי · פירוט תשלום</h2>'+table(['נתון','ערך'],[['שכר חוזי',ils(f.contractFee)],['תשלומי רוכשים מקוזזים',ils(f.buyerPayments)],['מקדמות כלולות בעלות (לא מוסיפים שוב)',ils(f.advancePaid)],['יתרה לתשלום',ils(f.remaining)]])}
 if(cons){html+='<h2>תמורה נוספת</h2>'+table(['תרחיש','מכר נטו','הוצאות','רווח'],[['לפני תמורה נוספת',ils(cons.before.net),ils(cons.before.cost),ils(cons.before.profit)],['אחרי תמורה',ils(cons.after?.net),ils(cons.after?.cost),ils(cons.after?.profit)]])+table(['נתון','ערך'],[['רווח עלות אחרי תמורה',pct(cons.after?.onCost)],['מזומן נוסף',ils(cons.after?.cash)],['הוצאות נוספות',ils(cons.after?.fees)],['גריעת מכר נטו (תמורה בעין)',ils(cons.after?.lostNet)],['שינוי הוצאות מכר/מימון וערבויות כתוצאה מהתמורה',ils(cons.after?.variableReduction)],['תקרת מזומן נוסף לפי יעד 18%',ils(cons.maximumAdditionalCash)]])}
 // Preserve methodology and missing-data warnings while avoiding long line-level source text.
 html+='<h2>מקורות והנחות</h2>'+table(['תחום','אסמכתא'],Object.entries(r.sources||{}).map(([k,v])=>[({planning:'תכנון',prices:'מכר',costSource:'עלויות',taxSource:'מס ומע״מ',financeSource:'מימון',agreement:'תמורות'}[k]||k),v]))+'<p>'+esc((r.warnings||[]).filter(w=>typeof w==='string').join(' · '))+'</p><p>התחשיב מלא מבחינה חשבונית רק לפי המספרים שהוזנו; הדוח המלא באותה גרסה כולל את פירוט ההנחות, המקורות והרגישות.</p>'+contactFooter()+'</body></html>';
 return html;
}
module.exports={zeroMode,technical,bars,dossier,short,purchaseAssumptions,branding,contactFooter};
