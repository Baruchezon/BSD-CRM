'use strict';
// Owner decisions select recorded observations, not arbitrary client values.
// Source rows remain intact. A decision is an approved working assumption only.
const crypto=require('node:crypto'),W=require('./estate-write.cjs'),S=require('./security.cjs');
const E=require('./public/original/js/estate-findings.js'),P=require('./public/original/js/matrix-provenance.js'),N=require('./public/original/js/estate-national.js');
const Planning=require('./public/original/js/estate-planning.js');
function fail(status,message){throw Object.assign(Error(message),{status})}
const canon=v=>Array.isArray(v)?v.map(canon):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])])):v;
const hash=v=>crypto.createHash('sha256').update(JSON.stringify(canon(v))).digest('hex');
const text=(x,n=500)=>typeof x==='string'?x.trim().slice(0,n):'';
const own=(o,k)=>Object.hasOwn(o||{},k);
const fileId=s=>typeof s==='string'&&/^[-\w]{10,150}$/.test(s);
const safeURL=u=>P.authority(u)?u:null;
const valueOf=v=>{if(typeof v!=='string'&&typeof v!=='number')return '';const s=String(v).normalize('NFKC').trim();if(!s||s.length>300)return '';return /^\d+(?:\.\d+)?$/.test(s)&&Number.isFinite(+s)?String(+s):s};
const fieldUnit=k=>['plot','main','service','demolition','allowedArea'].includes(k)?'מ״ר':['old','people','total','returns','permitUnits','permitted','developerUnits'].includes(k)?'יחידות':['evacuate','buildings'].includes(k)?'מבנים':['oldFloors','floorMax','newFloors','demoFloors'].includes(k)?'קומות':'';
const tags={...E.tags,permitted:'דירות מאושרות לפי מסמך לבניין',allowedArea:'שטח מאושר לבניין',developerUnits:'דירות ליזם לפי הסכם'};
function assertOwner(user){if(!S.userAllowed(user)||user.role!=='admin'||user.matrix_origin!=='owner'||!S.uuid(user.id))fail(403,'נדרשת כניסת בעל החשבון')}
function build({asset,manifest,authority={},records=[],sourceRows=[],official=null}){
 const p=asset.payload||{},s=authority.summary||{},inventory=Array.isArray(manifest.inventory)?manifest.inventory:[];
 if(inventory.length>1000||sourceRows.length>1000||records.length>5000)fail(422,'היקף ראיות גדול; לא ניתן להכריע לפני בדיקה מדורגת');
 const map=new Map();for(const f of inventory){if(!fileId(f?.id))continue;if(map.has(f.id)&&hash(map.get(f.id))!==hash(f))fail(409,'רשימת מקורות סותרת');map.set(f.id,f)}
 const raw=sourceRows.filter(x=>x?.active===true&&x.asset_id===asset.id&&map.get(x.file_id)?.modified===x.modified&&typeof x.modified==='string'&&x.modified);
 // The existing browser scanner only uses one row for each file. Combine exact
 // same-version active rows to retain every actual page from the server ledger.
 const sourceMap=new Map();for(const r of raw){let x=sourceMap.get(r.file_id);if(!x){x={...r,passages:[]};sourceMap.set(r.file_id,x)}const pages=Array.isArray(r.passages)?r.passages:[];for(const page of pages)if(!x.passages.some(y=>hash(y)===hash(page)))x.passages.push(page)}
 for(const x of sourceMap.values())x.passages.sort((a,b)=>String(a.part||'').localeCompare(String(b.part||''),'he',{numeric:true})||hash(a).localeCompare(hash(b)));
 // Existing scanner shares exact property identity + typed field extraction.
 // Never use saved summary readings or research documentHits as substitute for raw pages.
 const previous=globalThis.EstatePlanning;globalThis.EstatePlanning=Planning;let documents;
 try{documents=E.scan(p,[...map.values()],[...sourceMap.values()],{})}finally{if(previous===undefined)delete globalThis.EstatePlanning;else globalThis.EstatePlanning=previous}
 const linked=records.filter(r=>r?.asset_id===asset.id&&!r.archived),research=N.restore(linked.filter(r=>r.kind==='research')).filter(r=>N.validVersion(r.payload,p,asset.rev)).sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))||String(b.id).localeCompare(String(a.id)))[0];
 const geo=research?.payload,verified=linked.filter(r=>r.kind==='evidence'&&r.payload?.grade==='verified'&&r.payload.checked===true&&text(r.payload.source)&&text(r.payload.asof)&&r.payload.asof<=new Date().toISOString().slice(0,10)).map(r=>r.payload);
 const fieldSources=P.fieldEvidence(manifest,p),rows=E.rows({p,s,geo,official:official||geo?.inspection,verified,fieldSources});
 const observations=new Map();
 const add=(k,v,o)=>{if(!own(tags,k))return;const ident=E.observationIdentity?.(k,{value:v,...o.qualifiers}),value=E.observationIdentity?ident?.value:valueOf(v);if(!value||!text(o.source))return;const qualifiers=Object.fromEntries(['unit','scope','semanticType','basis','stage'].filter(k=>o.qualifiers?.[k]!=null).map(k=>[k,text(String(o.qualifiers[k]),100)]));if(o.qualifiers?.version!=null)qualifiers.semanticVersion=text(String(o.qualifiers.version),100);const e={value,source:text(o.source),sourceDate:text(o.sourceDate,100)||null,version:text(o.version,128)||null,fileId:o.fileId||null,name:text(o.name)||null,modified:text(o.modified,100)||null,ref:text(o.ref,160)||null,url:safeURL(o.url),kind:o.kind,provenance:text(o.provenance,100)||null,...qualifiers};const id=hash([asset.id,k,e]);if(!observations.has(k))observations.set(k,new Map());observations.get(k).set(id,{id,...e})};
 const commonVersion=hash([asset.rev,p.survey||null,authority,official||null,research?.id||null,geo||null,linked.filter(x=>x.kind==='evidence').sort((a,b)=>String(a.id).localeCompare(String(b.id))),fieldSources]);
 for(const [key,r] of Object.entries(rows)){
  if(r.received!==''&&r.received!=null)add(key,r.received,{source:'מידע שהתקבל · קליטה',sourceDate:asset.updated_at||asset.created_at,version:hash([asset.rev,p.intake?.[key]]),kind:'intake',provenance:'התקבל'});
  for(const hit of [...r.found,...r.submitted])add(key,hit.value,{source:hit.source,sourceDate:hit.at,version:commonVersion,url:hit.url,kind:'recorded_observation',provenance:hit.provenance,qualifiers:hit});
 }
 for(const hit of documents.hits){const f=map.get(hit.fileId),source=sourceMap.get(hit.fileId);if(!f||!source)continue;const copy=P.documentFileId(f);add(hit.key,hit.value,{source:hit.source,sourceDate:f.sourceDateVerified===true?f.sourceDate:null,version:hash([f.id,f.modified,source.passages]),fileId:f.id,name:f.name,modified:f.modified,ref:hit.part,url:copy?'https://drive.google.com/open?id='+copy:null,kind:'indexed_document',provenance:P.detail(f).status,qualifiers:hit})}
 const out=[];for(const [key,items] of observations){const obs=[...items.values()].sort((a,b)=>a.id.localeCompare(b.id));const distinct=new Set(obs.map(x=>x.value));const prior=own(manifest.field_decisions,key)?manifest.field_decisions[key]:null;
  if(distinct.size<2&&!prior)continue;
  const evidenceHash=hash([asset.id,key,['market','city','street','house','block','parcel'].map(k=>p[k]??null),obs]);
  const chosen=prior&&prior.assetId===asset.id&&prior.key===key&&prior.evidenceHash===evidenceHash&&obs.find(x=>x.id===prior.observationId&&x.value===prior.value);
  out.push({key,label:tags[key],unit:fieldUnit(key),evidenceHash,observations:obs,decision:chosen?prior:null,previousDecision:prior&&!chosen?prior:null,status:chosen?'resolved':'conflict',stale:!!prior&&!chosen,distinctCount:distinct.size});
 }
 // A vanished field cannot silently continue as resolved. Preserve prior as stale.
 for(const [key,prior] of Object.entries(manifest.field_decisions||{}))if(own(tags,key)&&!observations.has(key))out.push({key,label:tags[key],unit:fieldUnit(key),evidenceHash:hash([asset.id,key,[]]),observations:[],decision:null,previousDecision:prior,status:'conflict',stale:true,distinctCount:0});
 return {assetId:asset.id,groups:out.sort((a,b)=>a.key.localeCompare(b.key))};
}
async function scopedRecords(db,id){return (await db("select l.payload from matrix_legacy.rows l where l.table_name='estate_records' and l.payload->>'asset_id'=$1 and l.payload->>'kind' in ('research','evidence') and not exists(select 1 from matrix_app.estate_versions v where v.table_name='estate_records' and v.row_id::text=l.payload->>'id') union all select latest.payload from (select distinct on (row_id) payload,row_id from matrix_app.estate_versions where table_name='estate_records' order by row_id,rev desc) latest where latest.payload->>'asset_id'=$1 and latest.payload->>'kind' in ('research','evidence')",[id])).rows.map(x=>x.payload)}
async function load(db,user,id){assertOwner(user);if(!S.uuid(id))fail(400,'מזהה נכס לא תקין');const asset=await W.get(db,'estate_records',id);if(asset?.id!==id||asset.kind!=='asset'||asset.archived)fail(404,'נכס פעיל לא נמצא');const manifest=await W.get(db,'estate_deal_files',id);if(manifest?.asset_id!==id)fail(404,'תיק הנכס לא נמצא');const authority=await W.get(db,'estate_authority_sources',id)||{};const sourceRows=(await db("select payload from matrix_legacy.rows where table_name='estate_sources' and payload->>'asset_id'=$1 and payload->>'active'='true'",[id])).rows.map(r=>r.payload);const records=await scopedRecords(db,id);const official=(await db('select result from matrix_app.authority_checks where asset_id=$1 and asset_rev=$2 order by checked_at desc limit 1',[id,asset.rev])).rows[0]?.result||null;return {asset,manifest,authority,sourceRows,records,official}}
async function list(db,user,id){return build(await load(db,user,id))}
async function resolve(db,user,id,b,{now=new Date().toISOString()}={}){
 assertOwner(user);if(!b||Object.keys(b).sort().join(',')!=='evidenceHash,key,observationId'||!own(tags,b.key)||!/^\p{ASCII_Hex_Digit}{64}$/u.test(b.evidenceHash)||!/^\p{ASCII_Hex_Digit}{64}$/u.test(b.observationId))fail(400,'נתוני הכרעה לא תקינים');
 const data=await load(db,user,id),group=build(data).groups.find(g=>g.key===b.key);
 if(!group||group.evidenceHash!==b.evidenceHash)fail(409,'המקורות השתנו; יש לרענן את ההכרעה');
 const chosen=group.observations.find(o=>o.id===b.observationId);if(!chosen||group.distinctCount<2)fail(409,'הנתון שנבחר אינו תצפית תקפה בקבוצת הפער');
 if(group.decision?.observationId===chosen.id)return {group,reused:true};
 const decision={version:1,assetId:id,key:b.key,observationId:chosen.id,value:chosen.value,evidenceHash:group.evidenceHash,observations:group.observations.map(o=>({id:o.id,value:o.value})),approvedBy:user.id,approvedAt:now,label:'הוכרע ע״י בעל החשבון',grade:'owner_approved_assumption'};
 const updated={...data.manifest,field_decisions:{...(data.manifest.field_decisions||{}),[b.key]:decision}};
 await W.store(db,'estate_deal_files',updated,user.id);
 await db('insert into matrix_app.audit(user_id,asset_id,action,detail) values($1,$2,$3,$4::jsonb)',[user.id,id,'field_conflict_resolved',JSON.stringify({key:b.key,evidenceHash:group.evidenceHash,observationId:chosen.id,value:chosen.value})]);
 return {group:build({...data,manifest:updated}).groups.find(g=>g.key===b.key),reused:false};
}
module.exports={build,list,resolve,assertOwner,valueOf};
