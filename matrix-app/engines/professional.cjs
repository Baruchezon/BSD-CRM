'use strict';
const M=require('./money.cjs'),Pricing=require('./professional-pricing.cjs'),Finance=require('./professional-finance.cjs');
const {n,date,source}=Pricing;
const {LEGACY_ROWS,PROFESSIONAL_ROWS}=require('./cohort-limits.cjs');
const version='3.0',schema='professional-v1';
const projectModes={new_build_land:'new_build',teardown_acquisition:'new_build',redevelopment_with_owner_replacement:'renewal',strengthen_with_retained:'strengthen'};
const docs=['title','planning','unitProgram','costBasis','market','tax','finance'];
const preflightTopics=['title','zoning','permit','drawings','rights','assetScope'];
const outputBlock=(model,errors,warnings=[])=>({version,mode:model?.mode,ready:false,errors,warnings,d:{},lines:[],mix:[],sensitivity:[],stress:{allCosts:[],directConstruction:[]},flow:[],monthlyFlow:[],professional:{schema,status:'blocked'}});
function preflight(p,model,errors,warnings){
 const research=p.researchPreflight||{},coverage={},documentIndex=new Map(),seen=new Set();
 if(!source(research.assetId)||research.asOf!==p.asOf||research.selectedType!==p.projectType||!source(research.classificationBasis))errors.push('תחקיר מקדים: נדרש זיהוי נכס, יום מחקר ונימוק הסיווג לאחר בדיקת המסמכים');
 if(!Array.isArray(research.searches)||research.searches.length>20)errors.push('תחקיר מקדים: חסר רישום חיפוש במסמכים ובמקורות');
 else {
  for(const item of research.searches){if(!item||!['received','generated','official'].includes(item.scope)||!date(item.date)||item.date>p.asOf||!source(item.note))errors.push('תחקיר מקדים: חיפוש לא תקין או ללא פירוט');else seen.add(item.scope);}
  if(['received','generated','official'].some(k=>!seen.has(k)))errors.push('תחקיר מקדים: נדרשת בדיקת שלושת תחומי המקור — התקבל, נוצר ורשות רשמית');
 }
 if(!Array.isArray(research.documents)||research.documents.length>120)errors.push('תחקיר מקדים: חסר מלאי מסמכים שנבדק');
 for(const file of Array.isArray(research.documents)?research.documents:[]){
  if(!file||!source(file.id)||documentIndex.has(file.id)||!preflightTopics.includes(file.topic)||!['received','generated','official'].includes(file.provenance)||!['approved_document','proposed_document','unverified_copy','factual_reference'].includes(file.grade)||!date(file.date)||file.date>p.asOf||!source(file.source)||!source(file.locator)){errors.push('תחקיר מקדים: מסמך לא תקין או כפול');continue}
  documentIndex.set(file.id,file);
 }
 for(const topic of preflightTopics){
  const item=research.coverage?.[topic];
  if(!item||!['documented','proposed','missing','conflict'].includes(item.status)||!source(item.note)||!source(item.impact)||!Array.isArray(item.documentIds)||item.documentIds.some(id=>!documentIndex.has(id)||documentIndex.get(id).topic!==topic)){errors.push('תחקיר מקדים: חסרים מצב כיסוי, מסמכים והשלכות עבור '+topic);continue}
  if(item.status==='documented'&&(!item.documentIds.length||!item.documentIds.some(id=>(['permit','zoning','rights'].includes(topic)?['approved_document']:['approved_document','factual_reference']).includes(documentIndex.get(id).grade))))errors.push('תחקיר מקדים: אין מסמך עובדתי/מאושר תואם לכיסוי '+topic);
  if(item.status!=='documented')warnings.push('תחקיר מקדים '+topic+' · '+item.status+': '+item.impact);
  coverage[topic]=item;
 }
 if(Object.values(coverage).some(x=>x.status!=='documented')&&p.review?.planning?.status!=='assumption')errors.push('תחקיר מקדים: תכנון חסר/מוצע/סותר מחייב סימון ההנחה ותרחיש עבודה ראשוני');
 return {assetId:research.assetId,asOf:research.asOf,selectedType:research.selectedType,classificationBasis:research.classificationBasis,searches:research.searches,documents:[...documentIndex.values()],coverage,status:Object.values(coverage).some(x=>x.status!=='documented')?'preliminary_scenario':'declared_documented',independentlyVerified:false};
}
function prepare(model){
 const p=model.professional||{},errors=[],warnings=[],verdicts={},details=[];
 // The original remains intact for source/evidence validation and persistence.
 // Scenario arithmetic never needs the duplicated provenance or comparable input payload.
 const {mix:inputMix,independence:inputProvenance,professional:inputProfessional,...arithmetic}=model;
 const normalized={...structuredClone(arithmetic),professional:{schema},mix:[]};
 if(p.schema!==schema||!date(p.asOf)||!source(p.location)||projectModes[p.projectType]!==model.mode)errors.push('מודל מקצועי: גרסה, תאריך בסיס, אזור והתאמה בין מסלול פרויקט לסיווג נדרשים');
 const research=preflight(p,model,errors,warnings),pr=p.planningReconciliation||{};
 if(pr.limitScope!=='total_permitted'||!source(pr.source)||!date(pr.date)||pr.date>p.asOf||![n(pr.retainedAboveGross),n(pr.retainedBelowGross),n(model.data?.limitAbove),n(model.data?.limitBelow),n(model.data?.limitHomes)].every(Number.isFinite))errors.push('מודל מקצועי: נדרשת התאמת כתב הכמויות לזכויות/תקרות היתר כוללות, ובחיזוק גם שטח מבנה נשמר');
 if(model.mode!=='strengthen'&&(n(pr.retainedAboveGross)!==0||n(pr.retainedBelowGross)!==0))errors.push('מודל מקצועי: אין לכלול מבנה נשמר במסלול הריסה או בנייה חדשה');
 const demolition=n(model.data?.demolition);
 if(['teardown_acquisition','redevelopment_with_owner_replacement'].includes(p.projectType)?!(demolition>0):demolition!==0)errors.push('מודל מקצועי: סוג הפרויקט אינו תואם היקף ההריסה');
 for(const k of docs){
  const x=p.review?.[k];
  if(!x||!['source_documented','assumption'].includes(x.status)||!date(x.date)||x.date>p.asOf||!source(x.source)||!source(x.note))errors.push('מודל מקצועי: חסר מסמך או הנחת עבודה מתועדת עבור '+k);
  else{verdicts[k]={status:x.status,date:x.date,source:x.source,note:x.note};if(x.status==='assumption')warnings.push('הנחת עבודה: '+k+' · '+x.note)}
 }
 if(model.marketingRevenueBasis!=='net')errors.push('מודל מקצועי: בסיס שיווק על תמורה נטו ללא מע״מ נדרש; בסיס חוזי אחר מחייב חישוב נפרד');
 if(model.financeMode!=='monthly'||!p.financeForecast||model.monthlyFinance!==undefined)errors.push('מודל מקצועי: תחזית מימון חודשית אחת בלבד; אין להזין לוח ישן במקביל');
 if(model.flow?.length)errors.push('מודל מקצועי: אין לצרף תזרים רבעוני ישן לתחזית חודשית');
 if(!Array.isArray(model.constructionCostSchedule?.components)||!model.constructionCostSchedule?.nonOverlapConfirmed)errors.push('מודל מקצועי: נדרש כתב כמויות בנייה נפרד מתמהיל המכר, עם מניעת חפיפה');
 for(const c of Array.isArray(model.constructionCostSchedule?.components)?model.constructionCostSchedule.components:[]){
  if(!c||typeof c!=='object'){errors.push('מודל מקצועי: רכיב בנייה לא תקין');continue}
  const rb=c.rateBasis;
  if(!rb||!['quoted','market_benchmark','assumption'].includes(rb.status)||!source(rb.source)||!date(rb.asOf)||rb.asOf>p.asOf||!source(rb.location)||!source(rb.type)||rb.vatBasis!=='net_recoverable_vat_excluded')errors.push('מודל מקצועי: חסר בסיס מחיר בנייה לפי סוג/מיקום, תאריך וללא מע״מ בר קיזוז: '+c.id);
  else{
   if(rb.location!==p.location&&!source(rb.locationAdjustment))errors.push('מודל מקצועי: מחיר בנייה מחוץ לאזור הפרויקט מחייב הסבר התאמה: '+c.id);
   if(rb.status==='assumption')warnings.push('מחיר בנייה בהנחת עבודה: '+c.label);
  }
 }
 if(date(model.constructionCostSchedule?.sourceDate)&&model.constructionCostSchedule.sourceDate>p.asOf)errors.push('מודל מקצועי: כתב כמויות מתוארך לאחר יום החישוב');
 if(!Array.isArray(model.mix)||!model.mix.length||model.mix.length>PROFESSIONAL_ROWS)errors.push('מודל מקצועי: נדרש תמהיל יחידות תקין עד 1,000 שורות נפרדות');
 if(model.data?.finance!==undefined&&n(model.data.finance)!==0||model.data?.guarantees!==undefined&&n(model.data.guarantees)!==0)errors.push('מודל מקצועי: אין להזין מימון או ערבויות ישנים בנוסף לתחזית');
 for(const [i,row] of (Array.isArray(inputMix)?inputMix.slice(0,PROFESSIONAL_ROWS):[]).entries()){
  if(!row||typeof row!=='object'){errors.push('מודל מקצועי: שורת תמהיל לא תקינה');continue}
  const {pricing:inputPricing,...unit}=row;normalized.mix[i]=structuredClone(unit);
  if(inputMix.length>LEGACY_ROWS&&n(row.count)!==1)errors.push('מודל מקצועי מורחב: כל שורה היא יחידה או תקבול יחיד, ללא קיבוץ');
  if(row.kind==='owner'){
   if(row.rate!==undefined&&row.rate!==null&&row.rate!==''&&n(row.rate)!==0||row.pricing!==undefined)errors.push('מודל מקצועי: דירת בעלים נשמרת אינה מכירה');
   continue;
  }
  if(row.kind==='extra'){if(row.priceMode!=='unit'||!source(row.source)||!['gross','net','exempt'].includes(row.tax))errors.push('מודל מקצועי: תקבול נוסף מחייב מקור ובסיס מס');continue}
  if(row.count===undefined||n(row.count)!==1)errors.push('מודל מקצועי: יחידת מכר בודדת בכל שורה; אין לאגד קומות, שטחים או הצמדות');
  if(row.tax!=='gross')errors.push('מודל מקצועי: עסקאות השוואה לפי מחיר כולל מע״מ, ממוסה פעם אחת. חריגי מס מחייבים טיפול נפרד');
  const priced=Pricing.price(row,p,p.asOf);
  errors.push(...priced.errors);warnings.push(...priced.warnings);
  if(!priced.ready)continue;
  if(row.plannedContractDate!==undefined&&(!date(row.plannedContractDate)||!source(row.plannedContractSource))){errors.push('מודל מקצועי: מועד חוזה מתוכנן מחייב תאריך והנחת עבודה מתועדת');continue}
  details.push({index:i,unitId:row.unitId,label:row.label,...priced,...(row.plannedContractDate!==undefined?{plannedContractDate:row.plannedContractDate,plannedContractSource:row.plannedContractSource,contractDateGrade:'planned_assumption'}:{})});
  normalized.mix[i]={...unit,priceMode:'unit',rate:priced.grossUnitPrice,outRate:0,source:priced.source,outsideBreakdown:priced.subject.parts.map(x=>({kind:x.kind,area:x.area}))};
 }
 if(!details.length)errors.push('מודל מקצועי: חסר תמחור מכירה פרטני');
 const ids=new Set();
 for(const row of Array.isArray(inputMix)?inputMix.slice(0,PROFESSIONAL_ROWS):[]){const id=typeof row?.unitId==='string'?row.unitId.trim().normalize('NFC'):'';if(!source(id)||id.length>160||id!==row.unitId||ids.has(id))errors.push('מודל מקצועי: מזהה יחידה חסר או כפול בתמהיל');ids.add(id)}
 normalized.data={...normalized.data,finance:0,guarantees:0};normalized.financeMode='budget';
 return {errors,warnings,verdicts,details,normalized,research};
}
function evaluateScenario(normalized,p,legacy,sales,shock){
 const work=structuredClone(normalized);work.consideration={status:'unknown'};
 for(const row of work.mix)if(!['owner','extra'].includes(row.kind))row.rate=M.ratio([+row.rate,100+sales],100);
 for(const c of work.constructionCostSchedule.components)c.rate=M.ratio([+c.rate,100+shock],100);
 const initial=legacy(work,PROFESSIONAL_ROWS);if(!initial.ready)return {ready:false,errors:initial.errors};
 const baseCost=M.sum(initial.lines.map(x=>x.amount)),other=M.sum([baseCost,-initial.d.direct]);
 const finance=Finance.forecast(p.financeForecast,{months:initial.d.months,direct:initial.d.direct,other,revenue:initial.d.net,gross:initial.d.gross,equity:initial.d.equity,asOf:p.asOf});
 if(!finance.ready)return {ready:false,errors:finance.errors};
 work.financeMode='monthly';work.monthlyFinance=finance.monthlyFinance;
 const out=legacy(work,PROFESSIONAL_ROWS);if(!out.ready)return {ready:false,errors:out.errors};
 if(M.cents(out.d.finance)!==M.cents(finance.details.finance)||M.cents(out.d.guarantees)!==M.cents(finance.details.guarantees))return {ready:false,errors:['תחזית מקצועית אינה תואמת מאמת יתרות המימון']};
 return {ready:true,result:out,finance};
}
function calculate(model,legacy){
 if(Array.isArray(model?.mix)&&model.mix.length>PROFESSIONAL_ROWS)return outputBlock(model,['מודל מקצועי: מעל 1,000 שורות יחידות נפרדות']);
 const prep=prepare(model),p=model.professional;
 if(prep.errors.length)return outputBlock(model,prep.errors,prep.warnings);
 const base=evaluateScenario(prep.normalized,p,legacy,0,0);
 if(!base.ready)return outputBlock(model,base.errors,prep.warnings);
 const out=base.result,scope=out.d.constructionScope?.totals,pr=p.planningReconciliation;
 if(!scope)return outputBlock(model,['מודל מקצועי: כתב כמויות לא הושלם'],prep.warnings);
 const totalAbove=M.sum([scope.coveredAbove,n(pr.retainedAboveGross)]),totalBelow=M.sum([scope.basement,n(pr.retainedBelowGross)]);
 const demolitionQty=M.sum(model.constructionCostSchedule.components.filter(c=>c.key==='demolition').map(c=>+c.qty));
 if(totalAbove>n(model.data.limitAbove)+0.001||totalBelow>n(model.data.limitBelow)+0.001||Math.abs(demolitionQty-n(model.data.demolition))>0.001)return outputBlock(model,['מודל מקצועי: היקף כתב הכמויות כולל מבנה נשמר חורג מתקרת זכויות/הריסה'],prep.warnings);
 if(model.mode==='renewal'&&!(scope.ownerEnclosed>0))return outputBlock(model,['מודל מקצועי: פרויקט הריסה ובנייה עם דירות תמורה מחייב עלות בנייתן בכתב הכמויות'],prep.warnings);
 if(model.mode==='strengthen'&&(!out.lines.some(x=>x.key==='strength'&&x.amount>0)||!(n(pr.retainedAboveGross)>0)))return outputBlock(model,['מודל מקצועי: חיזוק מחייב תקציב חיזוק ומדידת שטח קיים נשמר'],prep.warnings);
 const indirectEvidence=[],unknownZero=[];
 for(const line of out.lines.filter(x=>x.group!=='בנייה ישירה')){
  const proof=model.costs?.[line.key]?.evidence;
  const valid=proof&&['quoted','documented','assumption','not_applicable'].includes(proof.status)&&source(proof.source)&&date(proof.date)&&proof.date<=p.asOf&&source(proof.note);
  if(line.fullAmount>0&&(!valid||proof.status==='not_applicable'))return outputBlock(model,['מודל מקצועי: חסר מקור ותאריך לחישוב עלות '+line.label],prep.warnings);
  if(!valid){if(line.fullAmount===0)unknownZero.push(line.key);continue}
  if(proof.status==='assumption')prep.warnings.push('עלות בהנחת עבודה: '+line.label);
  indirectEvidence.push({key:line.key,label:line.label,amount:line.amount,quantity:line.qty,rate:line.rate,basis:line.basis,evidence:proof});
 }
 if(unknownZero.length)prep.warnings.push('סעיפי אפס ללא אסמכתת אי-תחולה: '+unknownZero.join(', ')+'. אין להסיק פטור או אי-תחולה.');
 const c=model.consideration||{status:'unknown'};
 if(c.status==='additional')return outputBlock(model,['מודל מקצועי: תמורה נוספת משנה מכירות ותזרים; נדרשת תחזית נפרדת לאחר תמורה, לא שימוש בלוח לפני תמורה'],prep.warnings);
 if(!['unknown','included'].includes(c.status||'unknown'))return outputBlock(model,['מודל מקצועי: מצב תמורה אינו תקין'],prep.warnings);
 if(c.status==='included'&&!source(c.source))return outputBlock(model,['מודל מקצועי: נדרש מקור לתמורה הכלולה'],prep.warnings);
 if(c.status==='included')out.consideration={...out.consideration,status:'included',after:{...out.consideration.before}};
 const sensitivity=[];
 for(const sales of [-10,-5,0,5])for(const cost of [-5,0,5,10]){
  const s=sales===0&&cost===0?base:evaluateScenario(prep.normalized,p,legacy,sales,cost),row={scope:'direct_construction',sales,cost,monthlyFundingPolicy:'reforecast',ready:s.ready};
  if(!s.ready)sensitivity.push({...row,net:null,total:null,profit:null,onCost:null,margin:null,onEquity:null,errors:s.errors});
  else {const d=s.result.d;sensitivity.push({...row,net:d.net,total:d.cost,profit:d.profit,onCost:d.onCost,margin:d.margin,onEquity:Number.isFinite(d.onEquity)?d.onEquity:null,finance:d.finance,guarantees:d.guarantees,peakDebt:s.finance.details.peakDebt,peakDebtMonth:s.finance.details.peakDebtMonth,peakEquity:s.finance.details.peakEquity,peakEquityMonth:s.finance.details.peakEquityMonth})}
 }
 out.version=version;out.monthlyFlow=base.finance.flow;out.d.monthlyFunding={...out.d.monthlyFunding,...base.finance.details};out.d.peakFunding=base.finance.details.peakDebt;
 out.stress={allCosts:[],directConstruction:sensitivity};out.sensitivity=sensitivity;
 out.warnings=out.warnings.filter(x=>!x.includes('תרחישי רגישות')&&!x.includes('תרחיש שינוי מחיר למ״ר')&&!x.includes('תמורה נוספת טרם ידועה'));
 out.warnings.push(...prep.warnings,...base.finance.warnings,'תרחישי הרגישות משנים מחיר מכר ליחידות היזם בלבד ועלויות בנייה ישירות. עלויות תלויות ומימון מחושבים מחדש; תרחיש בלתי ממומן מסומן כחסום.','רווח יזמי לפני מס הכנסה. שיעור על העלות = רווח חלקי כלל העלויות; מרווח = רווח חלקי מכר נטו; ROE = רווח לכל התקופה חלקי ההון שהוזרם בפועל בתחזית, לא תשואה שנתית. 18% הוא יעד עסקי פנימי, לא סף סטטוטורי או אישור מימון.');
 if((c.status||'unknown')==='unknown')out.warnings.push('התוצאה היא לפני תמורה נוספת; לא נקבע כי אין תמורה.');
 const defaulted=out.lines.filter(x=>x.defaultAssumption).map(x=>x.key),caveats=p.financeForecast.terms.status==='assumption'||Object.values(prep.verdicts).some(x=>x.status==='assumption')||defaulted.length>0||prep.warnings.length>0;
 out.professional={schema,status:caveats?'conditional_estimate':'documented_estimate',asOf:p.asOf,location:p.location,projectType:p.projectType,researchPreflight:prep.research,planningReconciliation:{...pr,newAboveGross:scope.coveredAbove,newBelowGross:scope.basement,totalAboveGross:totalAbove,totalBelowGross:totalBelow,limitAbove:n(model.data.limitAbove),limitBelow:n(model.data.limitBelow),limitHomes:n(model.data.limitHomes)},review:prep.verdicts,pricing:prep.details,constructionRateBasis:model.constructionCostSchedule.components.map(c=>({id:c.id,qty:c.qty,rate:c.rate,unit:c.unit,quantitySource:c.source,rateBasis:c.rateBasis})),finance:base.finance.details,indirectEvidence,assumedZeroCostKeys:unknownZero,assumedCostKeys:defaulted,independentVerification:false,profitDefinitions:{onCost:'profit / total project cost',margin:'profit / net revenue',onEquity:'profit / injected equity (period total)'},references:['https://www.gov.il/he/service/real_estate_information/','https://landvalue.org.il/index2.php?id=20313']};
 return out;
}
module.exports={calculate,version,schema,prepare,evaluateScenario};
