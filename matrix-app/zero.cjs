'use strict';
const W=require('./estate-write.cjs'),I=require('./integrations.cjs'),Z=require('./engines/zero.cjs'),S=require('./security.cjs'),Drive=require('./drive.cjs'),crypto=require('node:crypto'),Defaults=require('./zero-defaults.cjs');
const {clean,fmt,ils,percent,fail}=Z;
const esc=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const numeric=v=>v!==null&&v!==undefined&&String(v).trim()!==''&&Number.isFinite(+v)&&+v>=0;
async function asset(db,id){const a=await W.get(db,'estate_records',id);if(!a||a.kind!=='asset'||a.archived)throw fail(404,'נכס פעיל לא נמצא');return a}
const info=a=>({id:a.id,code:a.reference_code,title:a.title,rev:a.rev,type:a.payload.type,subtype:a.payload.subtype,currency:a.payload.currency,market:a.payload.market,city:a.payload.city,street:a.payload.street,house:a.payload.house,block:a.payload.block,parcel:a.payload.parcel,plan:a.payload.planRef,planStage:a.payload.planStage,permitStage:a.payload.permitStage,buildStage:a.payload.buildStage});
async function assets(db){return (await W.effective(db,'estate_records')).filter(x=>x.kind==='asset'&&!x.archived).map(info)}
async function history(db,id){return (await db(`select z.id,z.asset_rev,z.created_at,z.result->>'mode' as mode,z.result->'d'->>'profit' as profit, d.uploaded_at is not null as drive_saved from matrix_app.zero_reports z left join matrix_app.zero_drive d on d.report_id=z.id where z.asset_id=$1 order by z.created_at desc limit 100`,[id])).rows}
function prefill(ctx,book,forcedMode){
 const a=ctx.asset,p=a.payload,s=ctx.authority?.summary||{},r=p.renewal,m=p.feasibility;
 const mode=forcedMode||(p.type==='renewal'&&['evacuation','rebuild'].includes(p.subtype)?'renewal':p.type==='renewal'?'':p.type==='land'||p.subtype==='building'?'new_build':'');
 const model={mode,data:{},mix:[],costs:{},sources:{},flow:[],exception:''},origin={};
 const set=(k,v,src)=>{if(numeric(v)){model.data[k]=String(v);origin[k]=src}};
 // Only explicit, semantically matching inputs are transferred. Listing price is not land purchase cost.
 if(numeric(s.existingUnits)&&mode==='renewal')set('existing',s.existingUnits,'סיכום מקורות שמור בכרטיס, טעון אימות');
 // The lot number (s.lot) is not a square-metre area.
 if(r&&mode==='renewal'){
  for(const [k,old] of Object.entries({buildingCount:'buildings',workMonths:'work',parkingMachines:'machines',parkingLevyCount:'levy',months:'months',vat:'vat',totalHomes:'total',existing:'old',replacement:'returns',families:'families',rentMonths:'rentMonths',demolition:'demolition',plot:'plot',core:'core',basement:'basement',yard:'yard',limitHomes:'limit',limitBelow:'below'}))set(k,r[old],'תרחיש התחדשות שנשמר בכרטיס');
  // The old model distinguishes principal and service rights; do not equate them with gross area.
  if(numeric(r.core)&&numeric(r.storage))set('core',+r.core+ +r.storage,'ליבה ואחסנה שנשמרו בכרטיס');
  for(const x of Array.isArray(r.mix)?r.mix:[]){if(numeric(x.count)&&numeric(x.area)&&numeric(x.balcony)&&numeric(x.roof)){
    const owner=x.type==='owner';if(owner&&!numeric(x.extra))continue;
    // Garden price basis in legacy is combined with balconies. Retain in source notes rather than misstate built balcony area.
    if(+x.garden>0)continue;
    model.mix.push({kind:owner?'owner':'sale',label:clean(x.label,120),count:String(x.count),area:String(+x.area+(owner?+x.extra:0)),outside:String(+x.balcony+ +x.roof),priceMode:'sqm',rate:owner?'':String(x.price??''),outRate:owner?'':String(x.outPrice??''),tax:'gross',source:'תרחיש שמור בכרטיס; יש לאמת'});
  }}
  model.sources.planning=[r.plan,r.rights,r.file,r.date].filter(Boolean).join(' · ');model.sources.prices=clean(r.priceSource);model.sources.costSource=clean(r.costSource);model.sources.agreement=clean(r.agreement);
  // Transfer identical calculation bases only (never reuse a rate for a different quantity).
  for(const [k,old] of Object.entries({owner:'owner',commercial:'shop',core:'core',basement:'basement',yard:'yard',demolition:'demo',rent:'rent',moveOut:'out',moveBack:'back',residentLaw:'resLaw',contingency:'reserve',marketing:'marketing'})){
   if(k==='core'&&+r.storage>0)continue;if(numeric(r.rates?.[old]))model.costs[k]={rate:String(r.rates[old]),source:'תרחיש שמור בכרטיס'};
  }
 }
 if(m&&mode==='new_build'){
   set('vat',m.vat,'תחשיב היתכנות שמור בכרטיס');set('months',m.months,'תחשיב היתכנות שמור בכרטיס');
   if(m.mode==='budget')set('finance',m.finance,'תקציב מימון וערבויות משולב שנשמר בכרטיס');if(m.mode==='budget'&&numeric(m.finance))set('guarantees',0,'ערבויות כלולות לפי תחשיב קודם; יש לאמת');
   if(Array.isArray(m.units)&&m.units.length){for(const x of m.units){if(numeric(x[3])&&numeric(x[4])&&numeric(x[5]))model.mix.push({kind:'sale',label:clean(String(x[0]),120),count:'1',area:String(x[3]),outside:String(x[4]),priceMode:'unit',rate:String(x[5]),outRate:'',tax:'gross',source:'תחשיב שמור בכרטיס'})}if(model.mix.length===m.units.length)set('totalHomes',m.units.length,'תחשיב היתכנות שמור בכרטיס')}
   model.sources.prices=clean(m.source);
 }
 return Defaults.apply(ctx,{model,origin},book);
}
async function get(db,id){
 const ctx=await I.context(db,id),a=ctx.asset,latest=(await db('select model,asset_rev from matrix_app.zero_reports where asset_id=$1 order by created_at desc limit 1',[id])).rows[0];
 const book=(await db('select catalog from matrix_app.zero_pricebook order by created_at desc limit 1')).rows[0]?.catalog;
 const prior=prefill(ctx,book),modeDefaults=Object.fromEntries(['new_build','renewal'].map(mode=>[mode,prefill(ctx,book,mode).model])),sourceFacts=ctx.records.filter(x=>x.kind==='evidence').slice(0,80).map(x=>({title:clean(x.title,200),metric:clean(x.payload?.metric,100),value:clean(String(x.payload?.value??''),250),date:clean(x.payload?.asof||x.payload?.date,40),source:clean(x.payload?.source,350)}));
 const s=ctx.authority?.summary||{};
 return {asset:info(a),...prior,modeDefaults,pricebook:book?{revision:book.revision,label:book.label,rateCount:Object.keys(book.rates||{}).length}:null,previous:latest?{model:latest.model,revision:latest.asset_rev,current:latest.asset_rev===a.rev}:null,sourceFacts,sourceSummary:{plan:clean(String(s.planRef??a.payload.planRef??''),300),rights:clean(typeof s.rights==='string'?s.rights:'',1500),existingUnits:numeric(s.existingUnits?.value)?s.existingUnits.value:numeric(s.existingUnits)?s.existingUnits:null,checkedAt:ctx.authority?.checked_at||null,authorityNotes:ctx.collection?.notes?.slice(0,16)||[],fileCount:ctx.files.length},appraisals:ctx.files.filter(f=>f.section===5&&/^[a-zA-Z0-9_-]{10,150}$/.test(f.id||'')&&/\.pdf$/i.test(f.name||'')).map(f=>({id:f.id,name:clean(f.name,200),modified:f.modified||null})),fields:Z.fields,groups:Object.fromEntries(['new_build','renewal'].map(t=>[t,Z.rowsFor(t)])),history:await history(db,id),driveConfigured:Drive.configured()};
}
function assertType(a,model){
 if(a.payload.currency!=='ILS'||a.payload.market!=='IL')throw fail(422,'המחולל מיועד בשלב זה לפרויקטים בישראל בשקלים');
 if(a.payload.type==='renewal'&&a.payload.subtype==='strengthen')throw fail(422,'חיזוק ללא הריסה דורש מודל חיזוק נפרד, הקיים בכרטיס הנכס; אין לחשב אותו כפינוי בינוי');
 if(a.payload.type==='renewal'&&model?.mode!=='renewal')throw fail(422,'כרטיס התחדשות עירונית מצריך מסלול פינוי בינוי או תיקון סיווג הכרטיס');
}
async function evaluate(db,id,b){
 const a=await asset(db,id);if(a.rev!==b.rev)throw fail(409,'כרטיס הנכס השתנה. יש לרענן את הנתונים');
 assertType(a,b.model);
 return {a,result:Z.calculate(b.model)};
}
const labels={planning:'תכנון וזכויות',prices:'מחירי שיווק ומכר',costSource:'תקציב ועלויות',taxSource:'מסים ומע״מ',financeSource:'מקור מימון',agreement:'תמורות'};
const kind={sale:'דירות יזם',garden:'דירות גן',roof:'פנטהאוז',owner:'דירות תמורה',commercial:'מסחר ומשרדים',extra:'תקבולים נוספים'};
const table=(head,rows)=>'<table><thead><tr>'+head.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
function report(a,m,r,id,generated){
 const d=r.d;const src=Object.entries(r.sources).map(([k,v])=>[labels[k],v]);
 const summary=[['מכר כולל מע״מ',ils(d.gross)],['מע״מ מכר',ils(d.vatAmount)],['מכר נטו',ils(d.net)],['עלות בנייה ישירה',ils(d.direct)],['כל העלויות כולל מימון וערבויות',ils(d.cost)],['רווח יזמי לפני מס הכנסה',ils(d.profit)],['רווח ביחס לעלות',percent(d.onCost)],['רווח ביחס להכנסה',percent(d.margin)],['רווח שנתי ממוצע ₪ (לא תשואה שנתית)',ils(d.annual)],['רווח על ההון העצמי לכל התקופה',percent(d.onEquity)],['נקודת איזון כאחוז מהמכר נטו (עלויות קבועות)',percent(d.breakEven)],['שיא צורך במימון לפני הון עצמי',ils(d.peakFunding)]];
 let html='<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc('דוח אפס '+a.reference_code)+'</title><style>@page{size:A4;margin:15mm}body{font:14px Arial,sans-serif;line-height:1.45;color:#10261e;max-width:1000px;margin:25px auto;padding:14px}header{background:#10261e;color:#ead199;padding:20px;border-radius:6px}h1{font-size:27px;margin:5px 0}h2{color:#10261e;border-bottom:2px solid #c4a159;padding-bottom:5px;break-after:avoid}table{width:100%;border-collapse:collapse;margin:12px 0}th,td{padding:7px;border:1px solid #b7c4b9;text-align:right;overflow-wrap:anywhere}th{background:#e8ecdf}tr{break-inside:avoid}thead{display:table-header-group}p{overflow-wrap:anywhere}.warn{background:#f5e9ca;padding:12px}small{display:block}</style></head><body><header><strong>MATRIX | Powered by BSD</strong><h1>דוח אפס · '+esc(Z.method(r.mode))+'</h1><p>'+esc(a.reference_code+' · '+a.title)+'</p><small>גרסת מנוע '+Z.version+' · גרסת נכס '+esc(a.rev)+' · '+esc(generated)+' · '+esc(id)+'</small></header><p class="warn">טיוטת בדיקת כדאיות כלכלית בלבד. אינה שומת מקרקעין חתומה, אישור זכויות, החלטת רשות או אישור מימון. הנתונים מחייבים בדיקת שמאי, יועץ מס ובנק. אין להסתמך על פטור או זכות שלא אומתו.</p>';
 html+='<h2>זיהוי הנכס ומצב תכנוני</h2>'+table(['נתון','ערך'],[['כתובת',[a.payload.city,a.payload.street,a.payload.house].filter(Boolean).join(' ')],['גוש / חלקה',[a.payload.block,a.payload.parcel].filter(Boolean).join(' / ')||'טרם אומת'],['תוכנית',a.payload.planRef||'טרם אומתה'],...Object.entries(Z.fields).filter(([k])=>r.mode==='renewal'||!['existing','replacement','families','rentMonths'].includes(k)).map(([k,label])=>[label,['finance','guarantees','equity'].includes(k)?ils(d[k]):k==='vat'?percent(d[k]):fmt(d[k])])])+ (r.exception?'<p>'+esc(r.exception)+'</p>':'');
 html+='<h2>סיכום כלכלי בש״ח</h2>'+table(['מדד','תוצאה'],summary);
 html+='<h2>תמהיל, תמורות והכנסות</h2>'+table(['סוג','תיאור','כמות','מ״ר פנימי ליח׳','מ״ר חוץ ליח׳','סוג חוץ','מחיר לפי בסיס','מחיר חוץ למ״ר','מכר כולל מע״מ','מכר נטו','מקור'],r.mix.map(x=>[kind[x.kind],x.label,fmt(x.count),fmt(x.area),fmt(x.outside),({balcony:'מרפסת',roof:'מרפסת גג',garden:'גינה'})[x.outsideKind],ils(x.rate)+' / '+(x.basis==='unit'?'יחידה':'מ״ר'),ils(x.outRate),ils(x.gross),ils(x.net),x.source||'מקור כללי']));
 html+='<p>דירות תמורה: '+fmt(d.replacementCount)+' · דירות יזם: '+fmt(d.saleCount)+' · שטח תמורה: '+fmt(d.ownerArea)+' מ״ר · שטח הדירות ליזם: '+fmt(d.saleArea)+' מ״ר.</p>';
 for(const [g] of Z.rowsFor(r.mode)){const lines=r.lines.filter(x=>x.group===g);html+='<h2>'+esc(g)+'</h2>'+table(['סעיף','כמות / בסיס','מחיר / שיעור','עלות נטו','מקור'],[...lines.map(x=>[x.label,x.pct?ils(x.qty):fmt(x.qty),x.pct?percent(x.rate):ils(x.rate),ils(x.amount),x.source||'מקור כללי']),['סה״כ','','',ils(lines.reduce((s,x)=>s+x.amount,0)),'']])}
 html+='<h2>מימון וערבויות</h2>'+table(['סעיף','ש״ח'],[...(m.financeMode==='benchmark'?[['בסיס מימון משוער',ils(d.financeBase)],['שיעור תקציב מימון',percent(d.financePct)],['שיעור בטחונות מבנייה ישירה',percent(d.securityPct)],['שיעור ערבות חוק מכר ממכר ברוטו',percent(d.guaranteePct)]]:[]),...(m.financeMode==='rate'?[['אשראי ממוצע',ils(d.avgLoan)],['ריבית שנתית',percent(d.annualRate)],['עמלות',ils(d.bankFees)]]:[]),['עלות מימון ועמלות',ils(d.finance)],['ערבויות נוספות בלבד',ils(d.guarantees)],['סה״כ',ils(d.financeTotal)]]);
 html+='<h2>ניתוח רגישות</h2>'+table(['תרחיש','מכר נטו','עלות','רווח','רווח על עלות'],r.sensitivity.map(x=>[x.delta===undefined?'שינוי מכר '+x.sales+'% · עלות '+x.cost+'%':'שינוי מחיר למ״ר '+ils(x.delta)+' (מחירי מ״ר בלבד)',ils(x.net),ils(x.total),ils(x.profit),percent(x.onCost)]));
 html+='<h2>תזרים רבעוני נטו</h2>'+(r.flow.length?table(['רבעון','% הוצאה','% מכר','הוצאה','תקבול','יתרה מצטברת'],r.flow.map(x=>[x.quarter,percent(x.o),percent(x.r),ils(x.spend),ils(x.income),ils(x.cumulative)])):'<p>טרם הוזן תזרים רבעוני.</p>');
 html+=(m.pricebookRevision?'<p>מחירון הוצאות: '+esc(m.pricebookRevision)+' · '+(m.reviewedDefaults?'נבדק ואושר על ידי מפיק הדוח':'טרם אושר')+'</p>':'');
 html+='<h2>אסמכתאות והסתייגויות</h2>'+table(['תחום','מקור ותאריך'],src)+r.warnings.map(w=>'<p>'+esc(w)+'</p>').join('')+'<p>מחירון הוצאות היסטורי הוחל כברירת מחדל כאשר זמין. הכמויות מבוססות על הנכס והנחות עבודה; אין העברת מחירי מכר מעסקאות אחרות. יש לקבל אישור מקצועי לפני שימוש מחייב.</p></body></html>';
 return html;
}
async function save(db,user,id,b){
 if(!S.uuid(b.request_id))throw fail(400,'מזהה בקשה לא תקין');
 const {a,result}=await evaluate(db,id,b);if(!result.ready)throw fail(422,'יש להשלים את שגיאות החישוב לפני הפקה');
 if(b.model?.pricebookRevision&&b.model.reviewedDefaults!==true)throw fail(422,'יש לאשר שבדקת את מחירון ברירת המחדל והנחות העבודה לפני ההפקה');
 const hash=crypto.createHash('sha256').update(JSON.stringify({rev:b.rev,model:b.model})).digest('hex');
 const old=(await db('select asset_id,input_hash from matrix_app.zero_reports where id=$1',[b.request_id])).rows[0];
 if(old){if(old.asset_id!==id||old.input_hash!==hash)throw fail(409,'מזהה דוח כבר בשימוש');return {id:b.request_id,duplicate:true}}
 const html=report(a,b.model,result,b.request_id,new Intl.DateTimeFormat('he-IL',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Jerusalem'}).format(new Date()));
 if(Buffer.byteLength(html)>1_500_000)throw fail(413,'הדוח גדול מדי');
 await db('insert into matrix_app.zero_reports(id,asset_id,asset_rev,model,result,html,input_hash,actor) values($1,$2,$3,$4::jsonb,$5::jsonb,$6,$7,$8)',[b.request_id,id,a.rev,JSON.stringify(b.model),JSON.stringify(result),html,hash,user.id]);
 await db("insert into matrix_app.audit(user_id,asset_id,action,detail) values($1,$2,'zero_report_created',$3::jsonb)",[user.id,id,JSON.stringify({report:b.request_id,mode:result.mode,revision:a.rev})]);
 return {id:b.request_id,duplicate:false};
}
async function open(db,id,rid){await asset(db,id);const r=(await db('select html from matrix_app.zero_reports where id=$1 and asset_id=$2',[rid,id])).rows[0];if(!r)throw fail(404,'הדוח לא נמצא');return r.html}
async function syncDrive(db,user,id,rid){
 const a=await asset(db,id),r=(await db('select id,html from matrix_app.zero_reports where id=$1 and asset_id=$2',[rid,id])).rows[0];if(!r)throw fail(404,'הדוח לא נמצא');
 if(!Drive.configured())throw fail(503,'נדרשת הרשאת דרייב ייעודית; הדוח נשמר במטריקס');
 let row=(await db('select * from matrix_app.zero_drive where report_id=$1',[rid])).rows[0];
 if(row?.uploaded_at)return {saved:true};
 const folder=await Drive.zeroFolder(db,id);
 if(!row){const fileid=await Drive.generateId();await db('insert into matrix_app.zero_drive(report_id,file_id,folder_id) values($1,$2,$3) on conflict(report_id) do nothing',[rid,fileid,folder]);row=(await db('select * from matrix_app.zero_drive where report_id=$1',[rid])).rows[0]}
 if(row.folder_id!==folder)throw fail(409,'תיקיית היעד השתנתה; נדרשת בדיקה');
 const code=/^RE[0-9]{4,}$/.test(a.reference_code||'')?a.reference_code:'נכס';
 await Drive.uploadZero(row.file_id,folder,'דוח אפס '+code+' '+rid+'.html',r.html);
 await db('update matrix_app.zero_drive set uploaded_at=now() where report_id=$1 and uploaded_at is null',[rid]);
 await db("insert into matrix_app.audit(user_id,asset_id,action,detail) values($1,$2,'zero_report_drive_saved',$3::jsonb)",[user.id,id,JSON.stringify({report:rid})]);return {saved:true};
}
module.exports={assets,get,evaluate,save,open,report,prefill,syncDrive,history};
