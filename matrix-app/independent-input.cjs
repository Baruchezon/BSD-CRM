'use strict';
// Target-property appraisals/zero reports are sealed comparison material. This
// gate accepts only same-version canonical independent evidence, or explicitly
// entered assumptions. Free-text grade/source, legacy and prior result are not
// evidence of independence. No report contents are needed to classify a source.
const crypto=require('node:crypto');
const policy='source-purpose-v1';
const comparisonTypes=new Set(['valuation','zero_report','income_report','appraisal','financial_report']);
const planningTypes=new Set(['permit','permit_application','statutory_plan','floor_plan','area_schedule','survey']);
const norm=s=>String(s??'').normalize('NFKC').replace(/[\u200e\u200f\u202a-\u202e]/g,'').replace(/[^\p{L}\p{N}]/gu,'').toLowerCase();
const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/i.test(x)?x.toLowerCase():null;
const same=(a,b)=>typeof a==='string'&&a===b;
function digest(f){const x=f?.verifiedChecksum;return x?.verified===true&&x?.algorithm==='sha256'&&same(x.documentModified,f.modified)?sha(x.value):null;}
function type(f){return f?.documentIndex?.contentVerified===true&&same(f.documentIndex.fileModified,f.modified)&&f?.contentClassification?.verified===true&&same(f.contentClassification.documentModified,f.modified)&&f.contentClassification.type===f.documentIndex.type?f.documentIndex.type:null;}
function isBenchmarkFile(f){return comparisonTypes.has(type(f))||comparisonTypes.has(f?.documentIndex?.type)||comparisonTypes.has(f?.contentClassification?.type)||f?.section===5||/דוח\s*אפס|דו[״"]?ח\s*שמאי|שומת\s*מקרקעין|appraisal|zero[ _-]*report/i.test(f?.name||'');}
function registry(ctx){
 const files=Array.isArray(ctx?.files)?ctx.files:[],byId=new Map(),duplicates=new Set();for(const f of files){if(!f?.id)continue;if(byId.has(f.id))duplicates.add(f.id);else byId.set(f.id,f)}
 const blocked=files.filter(isBenchmarkFile);
 const blockedHashes=new Set(blocked.map(digest).filter(Boolean)),blockedIds=new Set(blocked.map(f=>f.id));
 for(const f of files)if(blockedHashes.has(digest(f)))blockedIds.add(f.id);
 const blockedNames=new Set(blocked.map(f=>norm(String(f.name||'').replace(/\.[^.]+$/,''))).filter(n=>n.length>=5));
 return {byId,duplicates,blockedIds,blockedHashes,blockedNames};
}
const allowedMetrics={siteArea:planningTypes,currentUnits:planningTypes,extraUnits:planningTypes,currentMain:planningTypes,currentService:planningTypes,basement:planningTypes,mainArea:planningTypes,serviceArea:planningTypes};
function assessRef(ctx,ref,metric='planning',reg=registry(ctx)){
 if(!ref||typeof ref!=='object'||ref.assetId!==ctx.asset?.id)return {ok:false,reason:'wrong_asset'};
 if(ref.purpose!=='independent_input'||!Array.isArray(ref.derivedFrom)||!ref.locator||typeof ref.locator!=='string')return {ok:false,reason:'unknown_lineage'};
 if(reg.blockedIds.has(ref.fileId)||reg.blockedHashes.has(sha(ref.sha256)))return {ok:false,reason:'comparison_only'};
 if(reg.duplicates.has(ref.fileId))return {ok:false,reason:'ambiguous_source'};
 const f=reg.byId.get(ref.fileId);if(!f)return {ok:false,reason:'unregistered_file'};
 if(!same(ref.modified,f.modified)||!digest(f)||digest(f)!==sha(ref.sha256))return {ok:false,reason:'stale_or_missing_digest'};
 const t=type(f);if(!t||!((allowedMetrics[metric]||planningTypes).has(t)))return {ok:false,reason:'unknown_or_wrong_document_type'};
 // Deductions cannot launder a comparison source or an unknown ancestor. Every
 // referenced source is separately tied to current file version + digest.
 for(const ancestor of ref.derivedFrom){if(!ancestor||typeof ancestor!=='object'||ancestor.fileId===ref.fileId||Array.isArray(ancestor.derivedFrom)&&ancestor.derivedFrom.length)return {ok:false,reason:'unknown_lineage'};const a=assessRef(ctx,{...ancestor,purpose:'independent_input',derivedFrom:[]},metric,reg);if(!a.ok)return {ok:false,reason:'derived_'+a.reason};}
 return {ok:true,sourceType:t,fileId:f.id,sha256:digest(f),modified:f.modified,locator:ref.locator};
}
function evidence(ctx){const reg=registry(ctx),accepted=[],excluded=[];for(const x of ctx.records||[]){if(x.kind!=='evidence')continue;const p=x.payload||{};const decision=sourceTextConflict(ctx,{sources:{note:[x.title,p.source,p.notes].filter(Boolean).join(' ')}})?{ok:false,reason:'comparison_only_text'}:Object.hasOwn(allowedMetrics,p.metric)?assessRef(ctx,p.sourceRef,p.metric,reg):{ok:false,reason:'unknown_metric'};if(decision.ok&&p.grade==='verified')accepted.push(x);else excluded.push({id:x.id||null,reason:decision.ok?'unverified_observation':decision.reason});}return {accepted,excluded};}
function prepareContext(ctx){const p=ctx.asset?.payload||{},ev=evidence(ctx);return {...ctx,asset:{...ctx.asset,payload:Object.fromEntries(['type','subtype','currency','market','city','street','house','block','parcel'].filter(k=>Object.hasOwn(p,k)).map(k=>[k,p[k]]))},records:ev.accepted,reviewed:[],authority:null,collection:null,files:[],visuals:[],measurements:[],excluded:ev.excluded};}
function comparisonOnly(ctx){const reg=registry(ctx);return [...reg.blockedIds].sort();}
function sourceTextConflict(ctx,model){const reg=registry(ctx),sources=[];const gather=x=>{if(typeof x==='string')sources.push(x);else if(Array.isArray(x))x.forEach(gather);else if(x&&typeof x==='object')Object.values(x).forEach(gather)};gather(model.sources);gather(Array.isArray(model.mix)?model.mix.map(x=>[x?.source,x?.plannedContractSource]):[]);gather(Object.values(model.costs||{}).map(x=>[x?.source,x?.evidence]));gather(model.financeBaseSource);gather(model.consideration?.source);gather(model.assumptions);gather(model.exception);gather(model.monthlyFinance?.source);gather(model.recommendations);gather(model.constructionCostSchedule);gather(model.professional);gather(Array.isArray(model.mix)?model.mix.map(x=>x?.pricing):[]);for(const s of sources){const n=norm(s);if([...reg.blockedIds].some(id=>s.includes(id))||[...reg.blockedHashes].some(h=>s.toLowerCase().includes(h))||[...reg.blockedNames].some(name=>n.includes(name))||/דוח\s*אפס|דו[״"]?ח\s*שמאי|שומת\s*מקרקעין|appraisal|zero[ _-]*report/i.test(s))return true;}return false;}
function valueHash(value){return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');}
// Direct editor changes are assumptions, not verified independent sources. UI
// records exact per-field value and current timestamp; server binds actor, asset
// and digest. A copied ancient model must be explicitly opted into review.
function modelPaths(model){const out=new Map();for(const [k,v] of Object.entries(model?.data||{}))if(v!==undefined&&v!==null&&String(v).trim()!=='')out.set('data.'+k,v);for(const [i,row] of (Array.isArray(model?.mix)?model.mix:[]).entries())for(const [k,v] of Object.entries(row||{}))if(v!==undefined&&v!==null&&String(v).trim()!=='')out.set('mix.'+i+'.'+k,v);for(const [k,row] of Object.entries(model?.costs||{}))for(const [f,v] of Object.entries(row||{}))if(v!==undefined&&v!==null&&String(v).trim()!=='')out.set('costs.'+k+'.'+f,v);for(const [k,v] of Object.entries(model?.sources||{}))if(v)out.set('sources.'+k,v);for(const k of ['financeMode','financeCostKeys','financeBaseSource','marketingRevenueBasis','consideration','flow','exception','strengthPlanningScope','monthlyFinance','assumptions','professional','constructionCostSchedule'])if(model?.[k]!==undefined&&model[k]!==null&&String(model[k]).trim()!=='')out.set(k,model[k]);return out;}
const metricForPath={'data.plot':'siteArea','data.existing':'currentUnits','data.basement':'basement'};
function baselineProofs(ctx){const accepted=evidence(ctx).accepted;const refs=metric=>accepted.filter(x=>x.payload.metric===metric).map(x=>({...assessRef(ctx,x.payload.sourceRef,metric),metric,valueHash:valueHash(x.payload.value)}));const out={};for(const [path,metric] of Object.entries(metricForPath)){const r=refs(metric);if(r.length)out[path]=r;}const d=[...refs('currentMain'),...refs('currentService')],c=[...refs('serviceArea'),...refs('basement')];if(d.length===2)out['data.demolition']=d;if(c.length===2)out['data.core']=c;const e=[...refs('currentUnits'),...refs('extraUnits')];if(e.length===2)out['data.totalHomes']=e;return out;}
function validateModel(ctx,model,{trustedDefaults=new Map(),actorId,now=new Date().toISOString()}={}){
 const errors=[],entries={},reg=registry(ctx),proofs=baselineProofs(ctx);if(sourceTextConflict(ctx,model))errors.push({path:'sources',reason:'comparison_only_text'});
 if(model?.professional?.researchPreflight?.assetId!==undefined&&model.professional.researchPreflight.assetId!==ctx.asset?.id)errors.push({path:'professional.researchPreflight.assetId',reason:'wrong_asset'});
 for(const [i,d] of (Array.isArray(model?.professional?.researchPreflight?.documents)?model.professional.researchPreflight.documents:[]).entries()){
  if(d?.sourceRef){const a=assessRef(ctx,d.sourceRef,'planning',reg);if(!a.ok)errors.push({path:'professional.researchPreflight.documents.'+i+'.sourceRef',reason:a.reason});
   else if(d.grade==='approved_document'&&(d.topic==='permit'&&a.sourceType!=='permit'||d.topic==='zoning'&&a.sourceType!=='statutory_plan'||d.topic==='rights'&&!['permit','statutory_plan'].includes(a.sourceType)))errors.push({path:'professional.researchPreflight.documents.'+i+'.grade',reason:'source_type_does_not_establish_approval'});}
 }

 if(model?.priorReportId&&!model.independence?.reviewedPrior)errors.push({path:'priorReportId',reason:'prior_model_requires_review'});
 for(const [path,value] of modelPaths(model)){
  const entry=model.independence?.policy===policy?model.independence.fields?.[path]:null,baseline=trustedDefaults.get(path);let result;
  if(entry?.kind==='file'){const decision=assessRef(ctx,entry.ref,entry.metric,reg);const known=evidence(ctx).accepted.some(x=>x.payload?.metric===entry.metric&&x.payload?.sourceRef?.fileId===entry.ref?.fileId&&x.payload?.sourceRef?.locator===entry.ref?.locator&&String(x.payload?.value)===String(value));if(!decision.ok||!known||metricForPath[path]!==entry.metric||JSON.stringify(entry.value)!==JSON.stringify(value))errors.push({path,reason:decision.ok?'unverified_or_changed_source_value':decision.reason});else result={kind:'independent_file',...decision};}
  else if(entry?.kind==='user'&&JSON.stringify(entry.value)===JSON.stringify(value)&&typeof entry.at==='string'&&Number.isFinite(Date.parse(entry.at))&&Date.parse(entry.at)<=Date.parse(now)+60000&&(!model.priorReportId||model.independence?.reviewedPrior===true)){result={kind:'user_assumption',actorId,enteredAt:entry.at};}
  else if(model.priorReportId&&model.independence?.reviewedPrior===true&&entry?.kind==='reviewed_prior'&&JSON.stringify(entry.value)===JSON.stringify(value)){result={kind:'reviewed_prior_assumption',actorId,enteredAt:now};}
  else if(baseline!==undefined&&JSON.stringify(baseline)===JSON.stringify(value)){result=proofs[path]?{kind:'independent_prefill',lineage:proofs[path]}:{kind:'server_default_assumption'};}
  else errors.push({path,reason:'unproven_input'});
  if(result)entries[path]={...result,valueHash:valueHash(value)};
 }
 return {policy,status:errors.length?'blocked':'ready_with_labeled_assumptions',entries,errors,excludedComparisonFileCount:reg.blockedIds.size,evaluatedAt:now};
}
function redact(result){const entries=Object.fromEntries(Object.entries(result.entries||{}).map(([k,v])=>[k,{kind:v.kind,valueHash:v.valueHash,...(v.enteredAt?{enteredAt:v.enteredAt}:{}),...(v.lineage?{sourceCount:v.lineage.length}:{})}]));return {...result,entries};}
module.exports={policy,isBenchmarkFile,redact,registry,assessRef,evidence,prepareContext,comparisonOnly,modelPaths,validateModel};
