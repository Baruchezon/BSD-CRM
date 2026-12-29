'use strict';
// One canonical metadata entry per (property, registered Drive file ID). This
// consumes only existing active, same-version extracted text; no Drive crawl,
// PDF download, external model, filename inference or new storage namespace.
const crypto=require('node:crypto'),W=require('./estate-write.cjs'),S=require('./security.cjs');
const P=require('./public/original/js/matrix-provenance.js');
const idOk=s=>typeof s==='string'&&/^[-\w]{10,150}$/.test(s);
const clean=v=>typeof v==='string'?v.trim().slice(0,160):'';
const date=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))?v:null;
const hash=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
function fail(status,message){throw Object.assign(Error(message),{status})}
const types=[
 ['permit_application','בקשה להיתר בנייה',['planning','permits'],/^בקשה להיתר בניי?ה(?:\s+(?:מספר|מס[׳"]?|\d).*)?$/u],
 ['permit','היתר בנייה',['planning','permits'],/^היתר בניי?ה(?:\s+(?:מספר|מס[׳"]?|\d).*)?$/u],
 ['statutory_plan','מסמכי תב״ע',['planning','zoning'],/^(?:הוראות (?:ה|ה?ת)כנית|תקנון (?:ה)?תכנית|תשריט (?:ה)?תכנית)(?:\s+(?:מספר|מס[׳"]?|\d).*)?$/u],
 ['floor_plan','שרטוט קומה',['drawings','planning'],/^(?:תכנית|תוכנית|שרטוט)\s+קומה\s+(?<floor>\d{1,2}|קרקע|מרתף|גג)(?:\s*(?:[-–]|[·:])\s*.*)?$/u],
 ['area_schedule','טבלת שטחים',['drawings','planning'],/^(?:טבלת|טבלאות|גיליון) שטחים(?:\s+(?:עיקריים|מוצעים|קיימים|בנויים))?$/u],
 ['valuation','דוח שמאי',['reports'],/^(?:שומת מקרקעין|דוח שמאי|חוות דעת שמאית)(?:\s+[-–:]\s*.*)?$/u],
 ['zero_report','דוח אפס',['reports'],/^דוח אפס(?:\s+[-–:]\s*.*)?$/u],
 ['presentation','מצגת פרויקט',['materials'],/^(?:מצגת פרויקט|project presentation|presentation of project)(?:\s+[-–:]\s*.*)?$/iu],
 ['agreement','הסכם',['materials','rights'],/^הסכם (?:מכר|התקשרות|תיווך|שיתוף|פינוי בינוי)(?:\s+[-–:]\s*.*)?$/u],
 ['survey','מפת מדידה',['drawings','planning'],/^(?:מפת מדידה|תשריט מדידה)(?:\s+[-–:]\s*.*)?$/u]
];
function headerLines(passages){
 const out=[];
 for(const p of (Array.isArray(passages)?passages:[]).slice(0,120)){
  // Header evidence only from explicitly numbered first page, never body text or filename.
  if(!p||!(/^עמוד\s+1$|^page\s+1$|^1$/iu.test(String(p.part||'').trim())||p.page===1))continue;
  if(typeof p.text!=='string')continue;
  const lines=p.text.slice(0,4000).normalize('NFKC').replace(/[\u200e\u200f\u202a-\u202e]/g,'').split(/[\r\n\f]/).map(s=>s.replace(/\s+/g,' ').trim()).filter(Boolean).slice(0,12);
  out.push(...lines.filter(x=>x.length<=160));
 }
 return out.slice(0,24);
}
function classify(file,passageRows,now){
 const matching=passageRows.filter(s=>s?.active===true&&s.file_id===file.id&&typeof file.modified==='string'&&file.modified&&s.modified===file.modified);
 const matches=[];
 for(const row of matching)for(const line of headerLines(row.passages))for(const [type,label,categories,rx] of types){
  const m=rx.exec(line);if(m)matches.push({type,label:m.groups?.floor?label+' '+m.groups.floor:label,categories,evidenceHash:hash(line)});
 }
 const unique=[...new Map(matches.map(x=>[x.type+'|'+x.label,x])).values()];
 if(unique.length!==1)return {type:'unknown',label:'טרם סווג',verified:false,source:'',categories:[],reason:unique.length?'conflicting_headers':'no_verified_header',inputFingerprint:hash([file.modified,matching.length,unique.map(x=>x.type+'|'+x.label)])};
 const x=unique[0],fingerprint=hash([file.modified,x.type,x.label,x.evidenceHash]);
 // Re-running unchanged content does not create a new version or timestamp.
 const old=file.contentClassification;
 if(old?.verified===true&&old?.inputFingerprint===fingerprint)return old;
 return {...x,verified:true,source:'חילוץ טקסט קיים · כותרת בעמוד 1',checkedAt:now,documentModified:file.modified,inputFingerprint:fingerprint,scope:'document_type_only'};
}
function metadata(file,sources,now){
 const d=P.detail(file),verifiedSource=d.source||null;
 const classification=classify(file,sources,now);
 // Explicit reviewed owner classification remains only when tied to this exact
 // registered file version; this route never accepts user-supplied classification.
 const existing=file.contentClassification;
 const c=existing?.verified===true&&['owner_review','system_generated'].includes(existing?.method)&&existing.documentModified===file.modified&&clean(existing.label)&&Array.isArray(existing.categories)?existing:classification;
 const p=d.status==='נוצר'?'generated':d.status==='התקבל'?'received':'unknown';
 const index={version:1,fileId:file.id,originalTitle:file.name,provenance:p,sourceName:verifiedSource,sourceDate:file.sourceDateVerified===true?date(file.sourceDate):null,fileModified:date(file.modified),type:c.type||'unknown',categories:[...new Set([...(Array.isArray(c.categories)?c.categories:[]),...(p==='received'?['received']:p==='unknown'?['unverified_source']:[])])].sort(),contentVerified:c.verified===true};
 return {...file,contentClassification:c,documentIndex:index};
}
function buildIndex(manifest,sources,{now=new Date().toISOString()}={}){
 if(!manifest||!Array.isArray(manifest.inventory))fail(404,'רשימת תיק הנכס חסרה');
 if(manifest.inventory.length>1000)fail(422,'רשימה גדולה; נדרשת בדיקה מדורגת');
 const grouped=new Map();
 for(const file of manifest.inventory){
  if(!idOk(file?.id)||!clean(file?.name))fail(422,'מזהה או שם קובץ חסר; לא שונתה רשימת המקור');
  const prev=grouped.get(file.id);
  // Never discard conflicting metadata. Exact duplicates can be compacted safely.
  if(prev&&hash(prev)!==hash(file))fail(409,'רשומות סותרות לאותו קובץ; נדרש בירור לפני איחוד');
  if(!prev)grouped.set(file.id,file);
 }
 const inventory=[...grouped.values()].map(f=>metadata(f,sources,now));
 return {...manifest,inventory};
}
// Same-version, exact typed fields only. Equal extracted subsets never prove
// identical documents; absent/ambiguous extraction stays neutral gray.
const compareFields=[
 ['units','מספר דירות',/^(?:מספר דירות|מספר יחידות דיור|סה[״"]?כ דירות)\s*[:=]\s*(\d{1,5})$/u,'יחידות'],
 ['principal','שטח עיקרי',/^שטח עיקרי(?: במ[״"]?ר)?\s*[:=]\s*(\d{1,9}(?:\.\d{1,3})?)\s*(?:מ[״"]?ר)?$/u,'מ״ר'],
 ['service','שטח שירות',/^שטח(?:י)? שירות(?: במ[״"]?ר)?\s*[:=]\s*(\d{1,9}(?:\.\d{1,3})?)\s*(?:מ[״"]?ר)?$/u,'מ״ר'],
 ['permitDate','תאריך היתר',/^תאריך היתר\s*[:=]\s*(\d{1,2}[./-]\d{1,2}[./-]\d{4}|\d{4}-\d{2}-\d{2})$/u,'תאריך'],
 ['expiry','תוקף היתר',/^תוקף היתר\s*[:=]\s*(\d{1,2}[./-]\d{1,2}[./-]\d{4}|\d{4}-\d{2}-\d{2})$/u,'תאריך'],
 ['floors','מספר קומות',/^(?:מספר קומות|קומות מאושרות)\s*[:=]\s*(\d{1,3})$/u,'קומות'],
 ['restriction','מגבלת בנייה',/^(?:מגבלת בנייה|מגבלות בנייה|הגבלת שימוש)\s*[:=]\s*(.{3,120})$/u,'טקסט']
];
function observedFields(file,rows){
 const out=new Map();
 for(const row of rows.filter(s=>s?.active===true&&s.file_id===file.id&&file.modified&&s.modified===file.modified)){
  for(const page of (Array.isArray(row.passages)?row.passages:[]).slice(0,120)){
   const ref=clean(String(page.part||page.page||''));if(!ref||typeof page.text!=='string')continue;
   for(const raw of page.text.slice(0,80000).split(/[\r\n\f]/).slice(0,300)){
    const line=raw.normalize('NFKC').replace(/[\u200e\u200f\u202a-\u202e]/g,'').replace(/\s+/g,' ').trim();
    for(const [key,label,re,unit] of compareFields){
     const m=re.exec(line);if(!m)continue;
     let v=m[1];if(unit==='תאריך'){const parsed=/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(v);if(parsed)v=parsed[3]+'-'+parsed[2].padStart(2,'0')+'-'+parsed[1].padStart(2,'0');if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)continue;}
     else if(unit!=='טקסט')v=String(Number(v));
     const item={key,label,value:v,unit,ref,fileId:file.id};if(!out.has(key))out.set(key,new Map());out.get(key).set(v,item);
    }
   }
  }
 }
 return new Map([...out].filter(([,v])=>v.size===1).map(([k,v])=>[k,[...v.values()][0]]));
}
function sameBytes(a,b){
 const get=f=>{const c=f.verifiedChecksum;return c?.verified===true&&c.documentModified===f.modified&&c.algorithm==='sha256'&&/^[a-f0-9]{64}$/i.test(c.value||'')?c.value.toLowerCase():null};
 const x=get(a),y=get(b);return !!x&&x===y;
}
function officialDate(f){
 const host=P.authority(f.publicOrigin);return host&&!['Google Drive','Google Maps','Gov.il'].includes(host)&&f.sourceDateVerified===true&&date(f.sourceDate)?Date.parse(f.sourceDate):null;
}
function comparePair(a,b,rows){
 const base={type:a.contentClassification.type,left:{id:a.id,name:a.name,modified:a.modified,source:P.detail(a).source||null,sourceDate:a.sourceDateVerified===true?date(a.sourceDate):null},right:{id:b.id,name:b.name,modified:b.modified,source:P.detail(b).source||null,sourceDate:b.sourceDateVerified===true?date(b.sourceDate):null}};
 const ad=officialDate(a),bd=officialDate(b),aDate=base.left.sourceDate?Date.parse(base.left.sourceDate):null,bDate=base.right.sourceDate?Date.parse(base.right.sourceDate):null;const preferred=ad!==null&&bDate!==null&&ad>bDate?a.id:bd!==null&&aDate!==null&&bd>aDate?b.id:null;
 if(sameBytes(a,b))return {...base,status:'identical',color:'green',reason:'verified_sha256_exact',preferred,differences:[]};
 const x=observedFields(a,rows),y=observedFields(b,rows),differences=[];
 for(const [key,left] of x){const right=y.get(key);if(right&&left.value!==right.value)differences.push({field:left.label,left,right})}
 return {...base,status:differences.length?'different':'unverified',color:differences.length?'red':'gray',reason:differences.length?'documented_field_differences':'insufficient_complete_verified_content',preferred,differences};
}
function comparisons(inventory,rows){
 const results=[];let truncated=false;
 const a=inventory.filter(f=>f.contentClassification?.verified===true&&f.contentClassification.documentModified===f.modified&&f.documentIndex?.provenance==='received').slice(0,100);
 const b=inventory.filter(f=>f.contentClassification?.verified===true&&f.contentClassification.documentModified===f.modified&&f.documentIndex?.provenance==='generated').slice(0,100);
 for(const left of a)for(const right of b){if(left.id===right.id||left.contentClassification.type!==right.contentClassification.type)continue;if(results.length>=50){truncated=true;break;}results.push(comparePair(left,right,rows))}
 return {pairs:results,truncated:truncated||a.length===100||b.length===100};
}
async function registerGenerated(db,user,id,entry,folder){
 const manifest=await W.get(db,'estate_deal_files',id);
 if(!manifest||manifest.origin_folders?.generated!==folder||!idOk(entry?.id)||!clean(entry?.name)||entry.state!=='generated'||entry.provenance!=='generated')fail(409,'יעד או מטא־נתוני מסמך שנוצר אינם מאומתים');
 const inventory=manifest.inventory||[],existing=inventory.find(x=>x.id===entry.id);
 if(existing){
  if(existing.name!==entry.name||existing.state!=='generated'||existing.modified!==entry.modified)fail(409,'מזהה המסמך כבר רשום עם נתונים אחרים');
  return {registered:true,reused:true};
 }
 const updated=buildIndex({...manifest,inventory:[entry]},[],{now:entry.contentClassification.checkedAt});
 // Do not reclassify previously indexed originals without their source rows.
 const fresh=updated.inventory.find(x=>x.id===entry.id);
 await W.store(db,'estate_deal_files',{...manifest,inventory:[...inventory,fresh],document_comparisons:null},user.id);
 return {registered:true,reused:false};
}
async function refresh(db,user,assetId,body,options={}){
 if(user?.role!=='admin'||user?.matrix_origin!=='owner'||!S.uuid(user.id))fail(403,'נדרשת כניסת מנהל בעל החשבון');
 if(!S.uuid(assetId)||body?.confirm!==true||Object.keys(body).length!==1)fail(400,'אישור מפורש לעדכון מדד המסמכים נדרש');
 const a=await W.get(db,'estate_records',assetId);
 if(!a||a.kind!=='asset'||a.archived)fail(404,'נכס פעיל לא נמצא');
 const manifest=await W.get(db,'estate_deal_files',assetId);if(!manifest||manifest.asset_id!==assetId)fail(404,'תיק הנכס לא נמצא');
 const rows=(await db("select payload from matrix_legacy.rows where table_name='estate_sources' and payload->>'asset_id'=$1 and payload->>'active'='true' and payload->>'file_id'=any($2::text[])",[assetId,[...new Set((manifest.inventory||[]).map(x=>x?.id).filter(idOk))]])).rows.map(x=>x.payload);
 const updated=buildIndex(manifest,rows,options);updated.document_comparisons=comparisons(updated.inventory,rows);
 const changed=hash(updated)!==hash(manifest);
 if(changed){
  await W.store(db,'estate_deal_files',updated,user.id);
  await db('insert into matrix_app.audit(user_id,asset_id,action,detail) values($1,$2,$3,$4::jsonb)',[user.id,assetId,'document_index_refresh',JSON.stringify({registered:updated.inventory.length,verified:updated.inventory.filter(f=>f.contentClassification.verified).length})]);
 }
 return {comparisons:updated.document_comparisons,changed,registered:updated.inventory.length,classified:updated.inventory.filter(f=>f.contentClassification.verified).length,unclassified:updated.inventory.filter(f=>!f.contentClassification.verified).length,source:'indexed_text_only',live_drive_checked:false};
}
module.exports={headerLines,classify,buildIndex,observedFields,comparePair,comparisons,registerGenerated,refresh};
