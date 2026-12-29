'use strict';
const W=require('./estate-write.cjs'),I=require('./integrations.cjs'),Z=require('./engines/zero.cjs'),S=require('./security.cjs'),Drive=require('./drive.cjs'),crypto=require('node:crypto'),Defaults=require('./zero-defaults.cjs'),Income=require('./engines/income.cjs'),Valuation=require('./engines/valuation.cjs');
const {clean,fmt,ils,percent,fail}=Z;
const Variants=require('./zero-variants.cjs'),PDF=require('./zero-pdf.cjs'),ReportSnapshot=require('./report-snapshot.cjs'),FullReport=require('./report-layout-v2.cjs'),ReportSet=require('./report-set.cjs'),DocumentStore=require('./report-set-store.cjs'),Preflight=require('./professional-preflight.cjs'),Independent=require('./independent-input.cjs');
const esc=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const numeric=v=>v!==null&&v!==undefined&&String(v).trim()!==''&&Number.isFinite(+v)&&+v>=0;
async function asset(db,id){const a=await W.get(db,'estate_records',id);if(!a||a.kind!=='asset'||a.archived)throw fail(404,'נכס פעיל לא נמצא');return a}
const info=a=>({id:a.id,code:a.reference_code,title:a.title,rev:a.rev,type:a.payload.type,subtype:a.payload.subtype,currency:a.payload.currency,market:a.payload.market,city:a.payload.city,street:a.payload.street,house:a.payload.house,block:a.payload.block,parcel:a.payload.parcel,plan:a.payload.planRef,planStage:a.payload.planStage,permitStage:a.payload.permitStage,buildStage:a.payload.buildStage});
async function assets(db){return (await W.effective(db,'estate_records')).filter(x=>x.kind==='asset'&&!x.archived).map(info)}
const pilotMode=m=>['income','valuation','strengthen'].includes(m);
async function history(db,id,pilot=true){const rows=(await db(`with ordered as (select z.*,row_number() over(order by z.created_at,z.id) as version_no from matrix_app.zero_reports z where asset_id=$1) select z.id,z.asset_rev,z.created_at,coalesce((z.result->'reportVariants'->'documentSetCertificate'->>'versionNo')::integer,z.version_no) as version_no,z.result->>'mode' as mode,coalesce(z.result->'consideration'->'after'->>'profit',z.result->'d'->>'profit') as profit,z.result->'d'->>'netYield' as net_yield,z.result->'d'->>'estimate' as estimate,(d.uploaded_at is not null and z.result->'reportVariants'->'documentSetCertificate' is null) as drive_saved,coalesce(jsonb_typeof(z.result->'reportVariants'->'short')='string',false) as has_short,($2::boolean and coalesce(jsonb_typeof(z.result->'reportVariants'->'documentSetCertificate')='object',false)) as has_set,case when $2::boolean then (select count(*)::int from matrix_app.zero_document_artifacts a where a.report_id=z.id) else 0 end as local_files from ordered z left join matrix_app.zero_drive d on d.report_id=z.id where ($2::boolean or coalesce(z.result->>'mode','') not in ('income','valuation','strengthen')) order by z.created_at desc,z.id desc limit 100`,[id,pilot])).rows;return rows.map(({has_set,local_files,...x})=>({...x,variants:pilot&&has_set?ReportSet.ROLES.slice():x.has_short?['full','short']:['full'],...(pilot&&has_set?{documentSet:{state:Number(local_files)===4?'prepared':'pending',verified:Number(local_files)===4?4:0,roles:Number(local_files)===4?ReportSet.ROLES.slice():[],driveAvailable:false}}:{})}))}

function legacyPrefill(ctx,book,forcedMode){
 const a=ctx.asset,p=a.payload,s=ctx.authority?.summary||{},r=p.renewal,m=p.feasibility;
 const mode=forcedMode??(p.type==='renewal'&&['evacuation','rebuild'].includes(p.subtype)?'renewal':p.type==='renewal'&&p.subtype==='strengthen'?'strengthen':p.type==='renewal'?'':p.type==='land'||p.subtype==='building'?'new_build':'');
 const model={mode,data:{},mix:[],costs:{},sources:{},flow:[],exception:''},origin={};
 if(mode==='valuation')return {model:Valuation.defaults(),origin};
 if(mode==='income')return {model:Income.defaults(a),origin};
 const set=(k,v,src)=>{if(numeric(v)){model.data[k]=String(v);origin[k]=src}};
 // Only explicit, semantically matching inputs are transferred. Listing price is not land purchase cost.
 if(numeric(s.existingUnits)&&['renewal','strengthen'].includes(mode))set('existing',s.existingUnits,'סיכום מקורות שמור בכרטיס, טעון אימות');
 // The lot number (s.lot) is not a square-metre area.
 if(r&&['renewal','strengthen'].includes(mode)){
  for(const [k,old] of Object.entries({buildingCount:'buildings',workMonths:'work',parkingMachines:'machines',parkingLevyCount:'levy',months:'months',vat:'vat',totalHomes:'total',existing:'old',replacement:'returns',families:'families',rentMonths:'rentMonths',demolition:'demolition',plot:'plot',core:'core',basement:'basement',yard:'yard',limitHomes:'limit',limitBelow:'below'}))set(k,r[old],'תרחיש התחדשות שנשמר בכרטיס');
  // The old model distinguishes principal and service rights; do not equate them with gross area.
  if(numeric(r.core)&&numeric(r.storage))set('core',+r.core+ +r.storage,'ליבה ואחסנה שנשמרו בכרטיס');
  for(const x of Array.isArray(r.mix)?r.mix:[]){if(numeric(x.count)&&numeric(x.area)&&numeric(x.balcony)&&numeric(x.roof)){
    const owner=x.type==='owner';if(owner&&!numeric(x.extra))continue;
    // Garden price basis in legacy is combined with balconies. Retain in source notes rather than misstate built balcony area.
    if(+x.garden>0)continue;
    model.mix.push({kind:owner?'owner':'sale',label:clean(x.label,120),count:String(x.count),area:String(+x.area+(owner?+x.extra:0)),...(mode==='strengthen'&&owner?{existingArea:String(x.area)}:{}),outside:String(+x.balcony+ +x.roof),priceMode:'sqm',rate:owner?'':String(x.price??''),outRate:owner?'':String(x.outPrice??''),tax:'gross',source:'תרחיש שמור בכרטיס; יש לאמת'});
  }}
  model.sources.planning=[r.plan,r.rights,r.file,r.date].filter(Boolean).join(' · ');model.sources.prices=clean(r.priceSource);model.sources.costSource=clean(r.costSource);model.sources.agreement=clean(r.agreement);
  // Transfer identical calculation bases only (never reuse a rate for a different quantity).
  for(const [k,old] of Object.entries({owner:'owner',commercial:'shop',core:'core',basement:'basement',yard:'yard',demolition:'demo',rent:'rent',moveOut:'out',moveBack:'back',residentLaw:'resLaw',contingency:'reserve',marketing:'marketing'})){
   if(k==='core'&&+r.storage>0)continue;if(mode==='strengthen'&&['demolition','core','basement','yard','owner'].includes(k))continue;if(numeric(r.rates?.[old]))model.costs[k]={rate:String(r.rates[old]),source:'תרחיש שמור בכרטיס'};
  }
 }
 if(m&&mode==='new_build'){
   set('vat',m.vat,'תחשיב היתכנות שמור בכרטיס');set('months',m.months,'תחשיב היתכנות שמור בכרטיס');
   if(m.mode==='budget')set('finance',m.finance,'תקציב מימון וערבויות משולב שנשמר בכרטיס');if(m.mode==='budget'&&numeric(m.finance))set('guarantees',0,'ערבויות כלולות לפי תחשיב קודם; יש לאמת');
   if(Array.isArray(m.units)&&m.units.length){for(const x of m.units){if(numeric(x[3])&&numeric(x[4])&&numeric(x[5]))model.mix.push({kind:'sale',label:clean(String(x[0]),120),count:'1',area:String(x[3]),outside:String(x[4]),priceMode:'unit',rate:String(x[5]),outRate:'',tax:'gross',source:'תחשיב שמור בכרטיס'})}if(model.mix.length===m.units.length)set('totalHomes',m.units.length,'תחשיב היתכנות שמור בכרטיס')}
   model.sources.prices=clean(m.source);
 }
 Defaults.applyPurchaseDefaults(model);
 // Historical demolition pricebooks are not safe defaults for retained structures.
 if(mode==='strengthen'){
  model.assumptions=['מסלול חיזוק בפיילוט; שטח נשמר, הרחבה ותקציב חיזוק הם בסיסים נפרדים. יש לבדוק שהשטחים שהועברו כוללים רק עבודות חדשות לפני תמחור. לא מוחל מחירון הריסה ובנייה.'];
  return {model,origin};
 }
 return Defaults.apply(ctx,{model,origin},book);
}
function prefill(ctx,book,forcedMode){
 const mode=forcedMode??(ctx.asset.payload.type==='renewal'&&['evacuation','rebuild'].includes(ctx.asset.payload.subtype)?'renewal':ctx.asset.payload.type==='renewal'&&ctx.asset.payload.subtype==='strengthen'?'strengthen':ctx.asset.payload.type==='land'||ctx.asset.payload.subtype==='building'?'new_build':'');
 if(['income','valuation'].includes(mode))return legacyPrefill(ctx,undefined,mode);
 const out=legacyPrefill(Independent.prepareContext(ctx),undefined,mode);out.model.financeMode='budget';out.model.consideration={status:'unknown',units:[]};out.model.independence={policy:Independent.policy,fields:{}};return out;
}
const reportDocuments=files=>files.filter(f=>(f.section===5||f.documentIndex?.contentVerified===true&&['valuation','zero_report'].includes(f.documentIndex.type))&&/^[a-zA-Z0-9_-]{10,150}$/.test(f.id||'')&&/\.pdf$/i.test(f.name||'')).map(f=>({id:f.id,name:clean(f.name,200),modified:f.modified||null,provenance:['received','generated','unknown'].includes(f.documentIndex?.provenance)?f.documentIndex.provenance:'unknown',sourceDate:f.documentIndex?.sourceDate||null,sourceName:clean(f.documentIndex?.sourceName||'',200),verifiedType:f.documentIndex?.contentVerified===true?f.documentIndex.type||null:null}));
async function reportAvailability(db,id,{pilot=true,view=false,download=false}={}){
 const a=await asset(db,id);
 // Scope is one existing active property. No report bytes, PDF probe, model,
 // pricebook, images, or other assets are read just to determine button state.
 const [local,manifest]=await Promise.all([
  view?db("select exists(select 1 from matrix_app.zero_reports where asset_id=$1 and length(coalesce(html,''))>0 and ($2::boolean or coalesce(result->>'mode','') not in ('income','valuation','strengthen'))) as available",[id,pilot]):Promise.resolve({rows:[]}),
  download?W.get(db,'estate_deal_files',id):Promise.resolve(null)
 ]);
 const generated=local.rows[0]?.available===true,original=manifest?.asset_id===id&&reportDocuments(manifest.inventory||[]).length>0;
 return {assetId:a.id,available:generated||original};
}
async function get(db,id,pilot=true){
 const ctx=await I.context(db,id),a=ctx.asset,latest=(await db(`select asset_rev from matrix_app.zero_reports where asset_id=$1 and ($2::boolean or coalesce(result->>'mode','') not in ('income','valuation','strengthen')) order by created_at desc limit 1`,[id,pilot])).rows[0];
 const book=null; // pricebook input provenance is not currently typed; no automatic rates
 const prior=!pilot&&ctx.asset.payload.subtype==='strengthen'?prefill(ctx,book,''):prefill(ctx,book),modeDefaults=Object.fromEntries(['new_build','renewal',...(pilot?['strengthen']:[]),'income','valuation'].map(mode=>[mode,prefill(ctx,book,mode).model])),sourceFacts=Independent.evidence(ctx).accepted.slice(0,80).map(x=>({title:clean(x.title,200),metric:clean(x.payload?.metric,100),value:clean(String(x.payload?.value??''),250),date:clean(x.payload?.asof||x.payload?.date,40),source:clean(x.payload?.source,350)}));
 const s={};
 return {asset:info(a),pdfAvailable:await PDF.available(),drivePdfAvailable:false,professionalAvailable:pilot===true&&!!Z.professionalVersion,professionalResearchDocuments:pilot?Preflight.collect(ctx):undefined,documentSetAvailable:pilot===true,monthlyFinanceAvailable:true,...prior,modeDefaults,pricebook:book?{revision:book.revision,label:book.label,rateCount:Object.keys(book.rates||{}).length}:null,previous:latest?{revision:latest.asset_rev,current:latest.asset_rev===a.rev,requiresReview:true}:null,sourceFacts, incomeFields:Income.fields,incomeSourceFields:Income.sourceFields,incomeKinds:Income.types,valuationFields:Valuation.fields,valuationAdjustments:Valuation.adjustments,sourceSummary:{plan:clean(String(s.planRef??a.payload.planRef??''),300),rights:clean(typeof s.rights==='string'?s.rights:'',1500),existingUnits:numeric(s.existingUnits?.value)?s.existingUnits.value:numeric(s.existingUnits)?s.existingUnits:null,checkedAt:null,authorityNotes:[],fileCount:ctx.files.length},appraisals:reportDocuments(ctx.files),fields:Z.fields,strengthFields:pilot?{existingArea:'שטח פנימי קיים ליחידה נשמרת',retainedCore:'שטח שירות וליבה קיים שנשאר',retainedBelow:'שטח מרתף קיים שנשאר',strengthPlanningScope:'בסיס זכויות כולל מבנה קיים'}:undefined,groups:Object.fromEntries(['new_build','renewal',...(pilot?['strengthen']:[])].map(t=>[t,Z.rowsFor(t)])),history:await history(db,id,pilot),pilotModes:pilot,driveConfigured:Drive.configured()};
}
function assertType(a,model){
 if(a.payload.currency!=='ILS'||a.payload.market!=='IL')throw fail(422,'המחולל מיועד בשלב זה לפרויקטים בישראל בשקלים');
 if(model?.mode==='valuation'&&a.payload.type!=='homeType')throw fail(422,'אומדן השוואתי זה מיועד לדירות מגורים');
 if(model?.mode==='income'&&['renewal','land'].includes(a.payload.type))throw fail(422,'עסקת תשואה דורשת כרטיס נכס קיים');
 if(a.payload.type==='renewal'&&a.payload.subtype==='strengthen'&&model?.mode!=='strengthen')throw fail(422,'חיזוק ללא הריסה דורש מודל חיזוק נפרד; אין לחשב אותו כפינוי בינוי');
 if(model?.mode==='strengthen'&&(a.payload.type!=='renewal'||a.payload.subtype!=='strengthen'))throw fail(422,'דוח חיזוק מחייב כרטיס חיזוק והרחבה ללא הריסה');
 if(a.payload.type==='renewal'&&a.payload.subtype!=='strengthen'&&model?.mode!=='renewal')throw fail(422,'כרטיס התחדשות עירונית מצריך מסלול פינוי בינוי או תיקון סיווג הכרטיס');
}
async function evaluate(db,id,b,pilot=true,actorId=null){
 if(b.model&&Object.hasOwn(b.model,'professional')&&(!pilot||!Z.professionalVersion||b.model.professional?.researchPreflight?.assetId!==id))throw fail(403,'מסלול מקצועי מחייב מנהל, מנוע פעיל ותחקיר תואם');
 if(!pilot&&pilotMode(b.model?.mode))throw fail(403,'מסלול זה בפיילוט למנהל בלבד');
 const a=await asset(db,id);if(a.rev!==b.rev)throw fail(409,'כרטיס הנכס השתנה. יש לרענן את הנתונים');
 assertType(a,b.model);
 // Reject comparison-only or unproven inputs BEFORE running the construction
 // arithmetic. A blocked model cannot produce numbers even in a partial view.
 let sourceContext,guard,preflight;
 if(Variants.zeroMode({mode:b.model?.mode})){sourceContext=await I.context(db,id);if(sourceContext.asset?.id!==id||sourceContext.asset.rev!==a.rev)throw fail(409,'כרטיס הנכס השתנה');if(b.model?.professional){preflight=Preflight.validate(sourceContext,b.model);if(preflight.errors.length)return {a,result:{mode:b.model.mode,version:Z.professionalVersion,ready:false,errors:preflight.errors,warnings:[preflight.refs.reason],d:{},mix:[],lines:[],sensitivity:[],flow:[],professional:{schema:'professional-v1',status:'blocked',serverResearch:preflight.refs}},sourceContext}}const defaults=Independent.modelPaths(prefill(sourceContext,null,b.model.mode).model);guard=Independent.validateModel(sourceContext,b.model,{trustedDefaults:defaults,actorId});if(guard.errors.length)return {a,result:{mode:b.model.mode,version:Z.version,ready:false,errors:guard.errors.map(x=>'מקור עצמאי חסר או אסור: '+x.path+' ('+x.reason+')'),warnings:[],d:{},mix:[],lines:[],sensitivity:[],flow:[],independence:pilot?guard:Independent.redact(guard)}};}
 const result=b.model?.mode==='income'?Income.calculate(b.model):b.model?.mode==='valuation'?Valuation.calculate(b.model):Z.calculate(b.model);
 if(preflight&&result.professional){result.professional.serverResearch={scope:preflight.refs.scope,assetId:id,assetRevision:a.rev,liveDriveVerified:false,registeredDocumentCount:preflight.refs.documents.length,automaticResearchAvailable:false,reason:preflight.refs.reason};result.warnings.push(preflight.refs.reason)}
 if(guard){result.independence=pilot?guard:Independent.redact(guard);result.warnings.push('התחשיב אינו משתמש בדוחות שמאי או דוחות אפס שהתקבלו. נתונים שהוזנו ידנית מסומנים כהנחות ולא כעובדות מאומתות.');}
 return {a,result,sourceContext};
}
const labels={planning:'תכנון וזכויות',prices:'מחירי שיווק ומכר',costSource:'תקציב ועלויות',taxSource:'מסים ומע״מ',financeSource:'מקור מימון',agreement:'תמורות'};
const kind={sale:'דירות יזם',garden:'דירות גן',roof:'פנטהאוז',owner:'דירות תמורה',commercial:'מסחר ומשרדים',extra:'תקבולים נוספים'};
const table=(head,rows)=>'<table><thead><tr>'+head.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
function incomeReport(a,m,r,id,generated){
 const d=r.d,amount=v=>v===null?'לא ידוע':ils(v),pr=v=>v===null?'לא ידוע':percent(v),rows=[
 ['מחיר רכישה מבוקש',amount(d.askingPrice)],['מס רכישה',amount(d.purchaseTax)],['עלויות נלוות',amount(d.closingFees)],['השקעה ראשונית',amount(d.initialCapex)],['עלות כוללת לקונה',amount(d.allIn)],['יחידות',fmt(d.units)],['יחידות מושכרות',fmt(d.leased)],['תפוסה לפי יחידות',pr(d.occupancy)],['תפוסה לפי שטח',pr(d.areaOccupancy)],['שכירות שנתית חוזית',amount(d.contractualAnnual)],['בסיס הכנסה',d.incomeBasis],['הכנסה שנתית כוללת',amount(d.gross)],['תפעול שנתי',amount(d.annualOperating)],['רזרבה שנתית',amount(d.annualReserve)],['NOI לפני רזרבה',amount(d.noi)],['הכנסה לאחר רזרבה',amount(d.cashAfterReserve)],['תשואה ברוטו ממחיר מבוקש',pr(d.grossYieldPrice)],['תשואה ברוטו מהשקעת הקונה',pr(d.grossYieldAllIn)],['תשואה נטו NOI מהשקעת הקונה',pr(d.netYield)],['תשואה לאחר רזרבה',pr(d.netYieldAfterReserve)],['תשואה היסטורית למוכר, ברוטו',pr(d.sellerHistoricalYield)],['תשואה מדווחת',pr(d.sellerClaim)],['תשואה על הון לאחר שירות חוב ורזרבה',pr(d.cashOnCash)],['מחיר מרבי לפי תשואת יעד (עלויות קבועות)',amount(d.targetMaxPrice)]];
 return '<!doctype html><html lang="he" dir="rtl"><meta charset="utf-8"><title>דוח תשואה '+esc(a.reference_code)+'</title><style>@page{size:A4;margin:15mm}body{font:14px Arial;line-height:1.5;color:#15281e;margin:20px}h2{border-bottom:2px solid #b8954a}table{width:100%;border-collapse:collapse;margin:12px 0}td,th{border:1px solid #aab7ac;padding:7px;text-align:right}th{background:#eee}tr{break-inside:avoid}</style><h1>MATRIX | דוח עסקת תשואה</h1><p>'+esc(a.reference_code+' · '+a.title+' · '+generated+' · '+id)+'</p><p>טיוטת היתכנות בלבד, לא שומה או אישור מימון. כל הסכומים על בסיס אחיד ללא מע״מ בר קיזוז והזכויות העתידיות אינן כלולות בהכנסה.</p><h2>סיכום לקונה</h2>'+table(['מדד','תוצאה'],rows)+'<h2>תמהיל שכירות</h2>'+table(['סוג','כמות','מושכר','מ״ר ליחידה','שכירות חודשית ליחידה','שכירות שוק ליחידה','מועד סיום','מקור'],r.roll.map(x=>[x.label,fmt(x.count),fmt(x.leased),fmt(x.area),amount(x.monthlyRent),amount(x.marketRent),x.expiry||'לא ידוע',x.source]))+'<h2>זכויות ותכנון</h2>'+table(['היבט','נתון'],[['טענת המוכר',r.planningClaim||'לא נמסר'],['ממצאי חקר שהוזנו',r.planningVerified||'טרם הוזנו'],['מצב',{unknown:'לא נבדק',none:'לא נמצאו זכויות נוספות לפי המקור',potential:'אפשרות טעונת אימות',verified:'זכויות נוספות לפי אסמכתא שהוזנה'}[r.rightsStatus]||'לא נבדק'],['מקור',r.rightsSource||'חסר']])+'<h2>רגישות</h2>'+table(['הכנסה %','הוצאות %','NOI','תשואה NOI','אחרי רזרבה'],r.sensitivity.map(x=>[x.rent,x.expense,amount(x.noi),pr(x.netYield),pr(x.netYieldAfterReserve)]))+'<h2>מקורות והסתייגויות</h2>'+table(['תחום','מקור'],Object.entries(r.sources).map(([k,v])=>[Income.sourceFields[k],v||'חסר']))+r.warnings.map(w=>'<p>'+esc(w)+'</p>').join('')+'<p>'+esc(r.remarks)+'</p></html>';
}
function report(a,m,r,id,generated){
 if(r.mode==='valuation'){
 const d=r.d;
 return '<!doctype html><html lang="he" dir="rtl"><meta charset="utf-8"><title>אומדן שווי MATRIX</title><style>body{font:14px Arial;line-height:1.5;color:#242424;margin:25px}h2{border-bottom:2px solid #b8954a}table{width:100%;border-collapse:collapse}td,th{border:1px solid #ccc;padding:7px;text-align:right;overflow-wrap:anywhere}tr{break-inside:avoid}</style><h1>MATRIX | אומדן שווי BSD</h1><p>'+esc(a.reference_code+' · '+a.title+' · '+generated+' · '+id)+'</p><h2>אומדן השוואתי</h2>'+table(['מדד','ערך'],[['מועד הערכה',d.asOf],['שטח',fmt(d.area)+' מ״ר'],['בסיס שטח',d.areaBasis],['מקור ותיאור',d.subjectSource],['אומדן',ils(d.estimate)],['טווח',ils(d.rangeLow)+' – '+ils(d.rangeHigh)],['מחיר מבוקש',ils(d.askingPrice)]])+'<h2>עסקאות סגורות</h2>'+table(['כתובת','מועד','מחיר','שטח','מחיר מתואם למ״ר','משקל','מקור'],r.rows.map(x=>[x.address,x.asOf,ils(x.price),fmt(x.area),ils(x.adjusted),fmt(x.weight),x.source]))+r.rows.map(x=>'<h2>'+esc(x.address)+'</h2><p>'+esc(x.justification)+'</p>'+table(['התאמה','שיעור','אסמכתא'],x.details.map(t=>[t.label,percent(t.pct),t.source]))).join('')+r.warnings.map(w=>'<p>'+esc(w)+'</p>').join('')+'<p>'+esc(r.remarks)+'</p><a href="https://www.gov.il/he/service/real_estate_selfshuma">מחשבון מס שבח רשמי</a></html>';
 }
 if(r.mode==='income')return incomeReport(a,m,r,id,generated);
 const d=r.d;const src=Object.entries(r.sources).map(([k,v])=>[labels[k],v]);
 const summary=[['מכר כולל מע״מ',ils(d.gross)],['מע״מ מכר',ils(d.vatAmount)],['מכר נטו',ils(d.net)],['עלות בנייה ישירה',ils(d.direct)],['כל העלויות כולל מימון וערבויות',ils(d.cost)],['רווח יזמי לפני מס הכנסה',ils(d.profit)],['רווח ביחס לעלות',percent(d.onCost)],['רווח ביחס להכנסה',percent(d.margin)],['רווח שנתי ממוצע ₪ (לא תשואה שנתית)',ils(d.annual)],['רווח על ההון העצמי לכל התקופה',percent(d.onEquity)],['נקודת איזון כאחוז מהמכר נטו (עלויות קבועות)',percent(d.breakEven)],['שיא צורך במימון לפני הון עצמי',ils(d.peakFunding)]];
 let html='<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc('דוח אפס '+a.reference_code)+'</title><style>@page{size:A4;margin:15mm}body{font:14px Arial,sans-serif;line-height:1.45;color:#10261e;max-width:1000px;margin:25px auto;padding:14px}header{background:#10261e;color:#ead199;padding:20px;border-radius:6px}h1{font-size:27px;margin:5px 0}h2{color:#10261e;border-bottom:2px solid #c4a159;padding-bottom:5px;break-after:avoid}table{width:100%;border-collapse:collapse;margin:12px 0}th,td{padding:7px;border:1px solid #b7c4b9;text-align:right;overflow-wrap:anywhere}th{background:#e8ecdf}tr{break-inside:avoid}thead{display:table-header-group}p{overflow-wrap:anywhere}.warn{background:#f5e9ca;padding:12px}small{display:block}</style></head><body><header><a href="/" style="color:inherit;text-decoration:none" aria-label="MATRIX · מסך הבית">'+Variants.branding()+'</a><h1>דוח אפס · '+esc(Z.method(r.mode))+'</h1><p>'+esc(a.reference_code+' · '+a.title)+'</p><small>גרסת מנוע '+Z.version+' · גרסת נכס '+esc(a.rev)+' · '+esc(generated)+' · '+esc(id)+'</small></header><p class="warn">טיוטת בדיקת כדאיות כלכלית בלבד. אינה שומת מקרקעין חתומה, אישור זכויות, החלטת רשות או אישור מימון. הנתונים מחייבים בדיקת שמאי, יועץ מס ובנק. אין להסתמך על פטור או זכות שלא אומתו.</p>';
 html+=Variants.purchaseAssumptions(r);
 html+='<h2>זיהוי הנכס ומצב תכנוני</h2>'+table(['נתון','ערך'],[['כתובת',[a.payload.city,a.payload.street,a.payload.house].filter(Boolean).join(' ')],['גוש / חלקה',[a.payload.block,a.payload.parcel].filter(Boolean).join(' / ')||'טרם אומת'],['תוכנית',a.payload.planRef||'טרם אומתה'],...Object.entries(Z.fields).filter(([k])=>['renewal','strengthen'].includes(r.mode)||!['existing','replacement','families','rentMonths'].includes(k)).map(([k,label])=>[label,['finance','guarantees','equity'].includes(k)?ils(d[k]):k==='vat'?percent(d[k]):fmt(d[k])])])+ (r.exception?'<p>'+esc(r.exception)+'</p>':'');
 html+='<h2>סיכום כלכלי בש״ח</h2>'+table(['מדד','תוצאה'],summary);
 if(r.mode==='strengthen')html+='<h2>הפרדת שטחים בחיזוק</h2>'+table(['נתון','שטח מ״ר'],[['דירות קיימות נשמרות',fmt(d.retainedArea)],['הרחבה חדשה לדירות נשמרות',fmt(d.ownerExtension)],['שטח שירות קיים נשמר',fmt(d.retainedCore)],['שטח שירות חדש לביצוע',fmt(d.core)]]);
 if(r.feasibility?.status!=='incomplete'&&r.feasibility)html+='<p class="warn">'+esc(r.feasibility.status==='below'?'מתחת לרף ההיתכנות הפנימי 18% על העלות':'עומד חשבונאית ברף 18% על העלות — ללא אישור כדאיות')+'</p>'+table(['רף פנימי','ערך'],[['עלות מרבית ב-18% לפי הכנסות נטו',ils(r.feasibility.maxCostAtTarget)],['מכר נטו נדרש לפי עלויות קבועות',ils(r.feasibility.requiredNetAtCurrentCost)],['פער לעלות המרבית',ils(r.feasibility.headroom)]]);
 if(r.consideration){const c=r.consideration;html+='<h2>תמורה ותקרת רכישה</h2>'+table(['תרחיש','מכר נטו','עלות','רווח','רווח על העלות'],[['לפני תמורה נוספת',ils(c.before.net),ils(c.before.cost),ils(c.before.profit),Number(c.before.onCost).toFixed(5)+'%'],['אחרי תמורה',ils(c.after?.net),ils(c.after?.cost),ils(c.after?.profit),c.after?Number(c.after.onCost).toFixed(5)+'%':'טרם ידוע']])+'<p>תקרת מזומן נוספת לפי יעד 18%: '+esc(ils(c.maximumAdditionalCash))+' · לפי הנחות ותקציב שהוזנו.</p><p>'+esc(m.consideration?.source||'תמורה טרם תועדה')+'</p>';}
 if(m.recommendations&&typeof m.recommendations==='object'){
   const changed=[];
   for(const x of r.lines){const old=m.recommendations.costs?.[x.key];if(old&&old.rate!==null&&String(old.rate)!==String(x.rate))changed.push([x.label,clean(String(old.rate),40),fmt(x.rate),clean(old.source),x.source]);}
   for(const [i,x] of r.mix.entries()){const old=m.recommendations.mix?.[i];if(old&&old.label===x.label&&old.rate!==null&&String(old.rate)!==String(x.rate))changed.push(['מכר · '+x.label,clean(String(old.rate),40),fmt(x.rate),clean(old.source),x.source])}
   if(changed.length)html+='<h2>שינויים מהנתונים המוצעים</h2>'+table(['סעיף','ערך מוצע','ערך שנבחר','מקור מוצע','מקור/עדכון'],changed);
 }
 html+='<h2>תמהיל, תמורות והכנסות</h2>'+table(['סוג','תיאור','כמות','מ״ר פנימי ליח׳','מ״ר חוץ ליח׳','סוג חוץ','מחיר לפי בסיס','מחיר חוץ למ״ר','מכר כולל מע״מ','מכר נטו','מקור'],r.mix.map(x=>[kind[x.kind],x.label,fmt(x.count),fmt(x.area),fmt(x.outside),({balcony:'מרפסת',roof:'מרפסת גג',garden:'גינה'})[x.outsideKind],ils(x.rate)+' / '+(x.basis==='unit'?'יחידה':'מ״ר'),ils(x.outRate),ils(x.gross),ils(x.net),x.source||'מקור כללי']));
 html+='<p>דירות תמורה: '+fmt(d.replacementCount)+' · דירות יזם: '+fmt(d.saleCount)+' · שטח תמורה: '+fmt(d.ownerArea)+' מ״ר · שטח הדירות ליזם: '+fmt(d.saleArea)+' מ״ר.</p>';
 for(const [g] of Z.rowsFor(r.mode)){const lines=r.lines.filter(x=>x.group===g);html+='<h2>'+esc(g)+'</h2>'+table(['סעיף','כמות / בסיס','מחיר / שיעור','עלות נטו','מקור'],[...lines.map(x=>[x.label+(x.defaultAssumption?' · אפס זמני בהנחת עבודה':''),x.pct?ils(x.qty):fmt(x.qty),x.pct?percent(x.rate):ils(x.rate),ils(x.amount),(x.payer==='seller'?'משולם על ידי המוכר · '+ils(x.fullAmount)+' · ':'')+(x.source||'מקור כללי')]),['סה״כ','','',ils(lines.reduce((s,x)=>s+x.amount,0)),'']])}
 const legalLine=r.lines.find(x=>x.legalFee);
 if(legalLine){const f=legalLine.legalFee;html+='<h2>פירוט שכר טרחה משפטי תלוי מכר</h2>'+table(['נתון','ערך'],[['בסיס מכר מגורים',f.revenueBasis==='gross'?'ברוטו כולל מע״מ':'נטו ללא מע״מ'],['כולל יחידות תמורה נוספות בעין',f.includeInKind?'כן':'לא'],['בסיס כספי',ils(f.base)],['שיעור',percent(f.rate)],['שכר חוזי לפני קיזוזים',ils(f.contractFee)],['תשלומי רוכשים ישירים בפועל (נטו)',ils(f.buyerPayments)],['עלות כוללת לפרויקט לפני הקצאת משלם',ils(f.projectCost)],['מקדמות שכבר שולמו על חשבון השכר (נטו)',ils(f.advancePaid)],['יתרת שכר לאחר מקדמות',ils(f.remaining)],['עלות לקונה בדוח',ils(legalLine.amount)],['מקור',legalLine.source]])+'<p>המקדמות כלולות בסך העלות, ולא נוספו שוב; יתרת השכר מוצגת למידע בלבד ולא כעלות נוספת.</p>'; }
 html+='<h2>מימון וערבויות</h2>'+table(['סעיף','ש״ח'],[...(['benchmark','selected_rates'].includes(m.financeMode)?[['בסיס מימון משוער',ils(d.financeBase)],...(m.financeMode==='selected_rates'?[['סעיפי בסיס מימון',d.financeCostKeys.join(', ')],['מקור ההקצאה',m.financeBaseSource],['בסיס בטחונות',ils(d.securityBase)]]:[]),['שיעור תקציב מימון',percent(d.financePct)],['שיעור בטחונות',percent(d.securityPct)],['שיעור ערבות חוק מכר ממכר ברוטו',percent(d.guaranteePct)]]:[]),...(m.financeMode==='rate'?[['אשראי ממוצע',ils(d.avgLoan)],['ריבית שנתית',percent(d.annualRate)],['עמלות',ils(d.bankFees)]]:[]),['עלות מימון ועמלות',ils(d.finance)],['ערבויות נוספות בלבד',ils(d.guarantees)],['סה״כ',ils(d.financeTotal)]]);
 html+='<h2>ניתוח רגישות</h2>'+table(['תרחיש','מכר נטו','עלות','רווח','רווח על עלות'],r.sensitivity.map(x=>[x.delta===undefined?'שינוי מכר '+x.sales+'% · עלות '+x.cost+'%':'שינוי מחיר למ״ר '+ils(x.delta)+' (מחירי מ״ר בלבד)',ils(x.net),ils(x.total),ils(x.profit),percent(x.onCost)]));
 html+='<h2>תזרים רבעוני נטו</h2>'+(r.flow.length?table(['רבעון','% הוצאה','% מכר','הוצאה','תקבול','יתרה מצטברת'],r.flow.map(x=>[x.quarter,percent(x.o),percent(x.r),ils(x.spend),ils(x.income),ils(x.cumulative)])):'<p>טרם הוזן תזרים רבעוני.</p>');
 html+=(m.pricebookRevision?'<p>מחירון הוצאות: '+esc(m.pricebookRevision)+' · '+(m.reviewedDefaults?'נבדק ואושר על ידי מפיק הדוח':'טרם אושר')+'</p>':'');
 html+='<h2>אסמכתאות והסתייגויות</h2>'+table(['תחום','מקור ותאריך'],src)+r.warnings.map(w=>'<p>'+esc(w)+'</p>').join('')+'<p>מחירון הוצאות היסטורי הוחל כברירת מחדל כאשר זמין. הכמויות מבוססות על הנכס והנחות עבודה; אין העברת מחירי מכר מעסקאות אחרות. יש לקבל אישור מקצועי לפני שימוש מחייב.</p>'+Variants.contactFooter()+'</body></html>';
 return html;
}
async function save(db,user,id,b){
 if(!S.uuid(b.request_id))throw fail(400,'מזהה בקשה לא תקין');
 const hash=crypto.createHash('sha256').update(JSON.stringify({rev:b.rev,model:b.model})).digest('hex');
 const old=(await db(`select asset_id,input_hash,result->>'mode' as mode,coalesce(jsonb_typeof(result->'reportVariants'->'short')='string',false) as has_short,coalesce(jsonb_typeof(result->'reportVariants'->'documentSetCertificate')='object',false) as has_set from matrix_app.zero_reports where id=$1`,[b.request_id])).rows[0];
 if(old){
  if(old.asset_id!==id||old.input_hash!==hash)throw fail(409,'מזהה דוח כבר בשימוש');
  await asset(db,id);
  if(user.role!=='admin'&&pilotMode(old.mode))throw fail(404,'הדוח לא נמצא');
  return {id:b.request_id,duplicate:true,variants:user.role==='admin'&&old.has_set?ReportSet.ROLES.slice():old.has_short?['full','short']:['full']};
 }
 const {a,result,sourceContext}=await evaluate(db,id,b,user.role==='admin',user.id);if(!result.ready)throw fail(422,'יש להשלים את שגיאות החישוב לפני הפקה');
 if(b.model?.pricebookRevision&&b.model.reviewedDefaults!==true)throw fail(422,'יש לאשר שבדקת את מחירון ברירת המחדל והנחות העבודה לפני ההפקה');
 const versionNo=Number((await db('select count(*)::int as n from matrix_app.zero_reports where asset_id=$1',[id])).rows[0]?.n||0)+1;
 const generated='גרסה '+versionNo+' · '+new Intl.DateTimeFormat('he-IL',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Jerusalem'}).format(new Date());
 let html=report(a,b.model,result,b.request_id,generated),savedResult=result;
 const variants=['full'];
 if(Variants.zeroMode(result)){
  // Capture only the saved asset scope; never re-fetch on open or use current mutable context.
  const ctx=sourceContext;
  if(!ctx.asset||ctx.asset.id!==a.id||ctx.asset.rev!==a.rev)throw fail(409,'כרטיס הנכס השתנה. יש לרענן את הנתונים');
  const generatedAt=new Date().toISOString(),publicSnapshot=ReportSnapshot.capture(ctx,b.model,result,{internal:false,generatedAt});
  html=FullReport.full(a,b.model,result,b.request_id,generated,ctx,publicSnapshot);
  const reportVariants={schema:2,generated,snapshotHash:publicSnapshot.snapshotHash,calculationHash:publicSnapshot.calculationHash,short:FullReport.short(a,b.model,result,b.request_id,generated,ctx,publicSnapshot)};
  // Internal parties and any detailed evidence/media are only captured on an
  // authorized admin generation. Member-generated documents remain redacted.
  if(user.role==='admin'){
   let broker='';
   if(a.payload.origin==='agent'&&S.uuid(a.payload.agentId)){
    const match=(await db('select first_name,last_name from matrix_app.brokers where id=$1 and source_id is null',[a.payload.agentId])).rows[0];
    if(match)broker=[match.first_name,match.last_name].filter(x=>typeof x==='string').join(' ').slice(0,200);
   }
   const internalSnapshot=ReportSnapshot.capture(ctx,b.model,result,{internal:true,generatedAt});
   reportVariants.shortInternal=FullReport.short(a,b.model,result,b.request_id,generated,ctx,internalSnapshot,{internal:true,broker});
   reportVariants.fullInternal=FullReport.full(a,b.model,result,b.request_id,generated,ctx,internalSnapshot,{internal:true,broker});
   // Snapshot content is server-readable only; public/member open routes return
   // the redacted variant HTML, never this private metadata object.
   reportVariants.snapshotInternal=internalSnapshot;
   const envelope={id:b.request_id,asset_id:id,asset_rev:a.rev,model:b.model,result:{...result,reportSnapshot:publicSnapshot,reportVariants}};
   reportVariants.fullExplanationInternal=ReportSet.explanation({row:envelope,asset:a,s:internalSnapshot,r:result,role:'full_explanation',versionNo});
   reportVariants.shortExplanationInternal=ReportSet.explanation({row:envelope,asset:a,s:internalSnapshot,r:result,role:'short_explanation',versionNo});
   reportVariants.documentSetCertificate=ReportSet.certificate({row:envelope,asset:a,admin:true,versionNo});
  }
  if(Object.values(reportVariants).some(v=>typeof v==='string'&&Buffer.byteLength(v)>1_500_000))throw fail(413,'הדוח גדול מדי');
  // Result HTML is generated exclusively by server renderers from the same engine result.
  savedResult={...result,reportSnapshot:publicSnapshot,reportVariants};
  variants.push('short');if(user.role==='admin')variants.push('full_explanation','short_explanation');
 }
 if(Buffer.byteLength(html)>1_500_000||Buffer.byteLength(JSON.stringify(savedResult))>5_000_000)throw fail(413,'הדוח גדול מדי');
 await db('insert into matrix_app.zero_reports(id,asset_id,asset_rev,model,result,html,input_hash,actor) values($1,$2,$3,$4::jsonb,$5::jsonb,$6,$7,$8)',[b.request_id,id,a.rev,JSON.stringify(b.model),JSON.stringify(savedResult),html,hash,user.id]);
 await db("insert into matrix_app.audit(user_id,asset_id,action,detail) values($1,$2,'zero_report_created',$3::jsonb)",[user.id,id,JSON.stringify({report:b.request_id,mode:result.mode,revision:a.rev,variants})]);
 return {id:b.request_id,duplicate:false,variants};
}
async function savedInput(db,id,rid,pilot=true){
 const a=await asset(db,id),row=(await db(`select model,asset_rev,created_at,result->>'mode' as mode from matrix_app.zero_reports where id=$1 and asset_id=$2`,[rid,id])).rows[0];
 if(!row||!pilot&&pilotMode(row.mode))throw fail(404,'הדוח לא נמצא');
 return {model:row.model,assetRevision:row.asset_rev,current:row.asset_rev===a.rev,createdAt:row.created_at};
}
async function open(db,id,rid,pilot=true,view='full'){
 if(!ReportSet.ROLES.includes(view))throw fail(400,'תצוגת דוח לא תקינה');if(!pilot&&view.endsWith('_explanation'))throw fail(404,'הדוח לא נמצא');await asset(db,id);
 const r=(await db(`select html,result->>'mode' as mode,result->'reportVariants'->>'short' as short_html,case when $3::boolean then result->'reportVariants'->>'shortInternal' end as short_internal,case when $3::boolean then result->'reportVariants'->>'fullInternal' end as full_internal,case when $3::boolean then result->'reportVariants'->>'fullExplanationInternal' end as full_explanation,case when $3::boolean then result->'reportVariants'->>'shortExplanationInternal' end as short_explanation,case when $3::boolean then result->'reportVariants'->'documentSetCertificate' end as certificate from matrix_app.zero_reports where id=$1 and asset_id=$2`,[rid,id,pilot])).rows[0];
 if(!r||!pilot&&pilotMode(r.mode)||view!=='full'&&!['new_build','renewal','strengthen'].includes(r.mode))throw fail(404,'הדוח לא נמצא');
 const html=view==='full'?(pilot&&r.full_internal?r.full_internal:r.html):view==='short'?(pilot&&r.short_internal?r.short_internal:r.short_html):pilot&&r.certificate?r[view]:null;
 if(typeof html!=='string'||!html)throw fail(404,'גרסת המסמך לא נשמרה');if(pilot&&r.certificate){const keys={full:'fullSHA256',short:'shortSHA256',full_explanation:'fullExplanationSHA256',short_explanation:'shortExplanationSHA256'};if(ReportSet.sha(Buffer.from(html))!==r.certificate[keys[view]])throw fail(409,'גרסה אינה תואמת לתעודה')}return html;
}
async function openPDF(db,id,rid,pilot=true,view='full',user=null){const html=await open(db,id,rid,pilot,view);if(pilot&&user?.role==='admin'){const bytes=await DocumentStore.pdf(db,user,id,rid,view);if(bytes)return bytes;}return PDF.render(html)}
async function prepareDocuments(db,user,id,rid,tx,render){return DocumentStore.prepare(db,tx,user,id,rid,asset,render)}
async function documentStatus(db,user,id,rid){await asset(db,id);return DocumentStore.get(db,user,id,rid)}
async function syncDrive(db,user,id,rid,tx){
 const a=await asset(db,id),r=(await db(`select id,html,created_at,result->>'mode' as mode,coalesce(jsonb_typeof(result->'reportVariants'->'documentSetCertificate')='object',false) as has_set from matrix_app.zero_reports where id=$1 and asset_id=$2`,[rid,id])).rows[0];if(!r||user.role!=='admin'&&pilotMode(r.mode))throw fail(404,'הדוח לא נמצא');
 if(r.has_set)throw fail(503,'שמירת סט PDF בדרייב אינה זמינה; הדוח נשמר במטריקס');
 if(!Drive.configured())throw fail(503,'נדרשת הרשאת דרייב ייעודית; הדוח נשמר במטריקס');
 let row=(await db('select * from matrix_app.zero_drive where report_id=$1',[rid])).rows[0];
 if(row?.uploaded_at)return {saved:true};
 const folder=await Drive.zeroFolder(db,id);
 if(!row){const fileid=await Drive.generateId();await db('insert into matrix_app.zero_drive(report_id,file_id,folder_id) values($1,$2,$3) on conflict(report_id) do nothing',[rid,fileid,folder]);row=(await db('select * from matrix_app.zero_drive where report_id=$1',[rid])).rows[0]}
 if(row.folder_id!==folder)throw fail(409,'תיקיית היעד השתנתה; נדרשת בדיקה');
 const code=/^RE[0-9]{4,}$/.test(a.reference_code||'')?a.reference_code:'נכס';
 const name=(r.mode==='income'?'דוח תשואה ':r.mode==='valuation'?'אומדן שווי ':'דוח אפס ')+code+' '+rid+'.html';
 const verified=await Drive.uploadZero(row.file_id,folder,name,r.html);
 if(typeof tx!=='function'||!verified||!verified.modifiedTime)throw fail(503,'הקובץ אומת אך רישום תאריך הקובץ טרם הושלם; ניתן לנסות שוב');
 const label=r.mode==='income'?'דוח תשואה':r.mode==='valuation'?'אומדן שווי':'דוח אפס';
 const entry={id:row.file_id,name,modified:verified.modifiedTime,state:'generated',provenance:'generated',sourceName:'MATRIX',sourceDate:r.created_at?new Date(r.created_at).toISOString():null,sourceDateVerified:!!r.created_at,contentClassification:{type:r.mode==='income'?'income_report':r.mode==='valuation'?'valuation':'zero_report',label,verified:true,method:'system_generated',source:'MATRIX',documentModified:verified.modifiedTime,checkedAt:new Date().toISOString(),categories:['reports'],scope:'document_type_only'}};
 await tx(async q=>{await q('select pg_advisory_xact_lock(57392142)');await require('./document-index.cjs').registerGenerated(q,user,id,entry,folder);await q('update matrix_app.zero_drive set uploaded_at=now() where report_id=$1 and uploaded_at is null',[rid]);await q("insert into matrix_app.audit(user_id,asset_id,action,detail) values($1,$2,'zero_report_drive_saved',$3::jsonb)",[user.id,id,JSON.stringify({report:rid})])});
 return {saved:true};
}
module.exports={assets,get,evaluate,save,open,openPDF,pdfAvailable:PDF.available,savedInput,report,prefill,syncDrive,history,reportAvailability,reportDocuments,prepareDocuments,documentStatus};
