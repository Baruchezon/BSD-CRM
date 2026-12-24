'use strict';
const S=require('./security.cjs'),W=require('./estate-write.cjs'),O=require('./engines/estate-official'),D=require('./engines/estate-dossier'), R=require('./engines/estate-registers');
const fail=(status,message)=>Object.assign(Error(message),{status});
const pending=new Map();
async function activeAsset(db,id){const a=await W.get(db,'estate_records',id);if(!a||a.kind!=='asset'||a.archived)throw fail(404,'נכס פעיל לא נמצא');return a}
async function authority(db,user,id,fresh,check=O.inspect){
 const a=await activeAsset(db,id);
 if(!fresh){
   const r=await db('select result from matrix_app.authority_checks where asset_id=$1 and asset_rev=$2 order by checked_at desc limit 1',[id,a.rev]);
   return r.rows[0]?.result||null;
 }
 const legacy=await W.get(db,'estate_authority_sources',id);
 let p;try{p=O.identify(a,legacy)}catch{throw fail(409,'נדרשת התאמה של גוש וחלקה לפני הבדיקה')}
 const key=id+':'+a.rev;
 if(!pending.has(key)){
   if(pending.size>=2)throw fail(429,'בדיקות כבר מתבצעות. נסה שוב');
   pending.set(key,(async()=>{
     let value;try{value=await check(p,undefined,{street:String(a.payload.street||'').slice(0,160),house:String(a.payload.house||'').slice(0,20)})}catch(e){throw fail(e.message==='identity'?409:503,'לא התקבל זיהוי מאומת מהמקור הרשמי')}
     const current=await activeAsset(db,id);
     if(current.rev!==a.rev)throw fail(409,'כרטיס הנכס השתנה. יש לרענן ולבדוק מחדש');
     const result={...value,rev:a.rev};
     await db('insert into matrix_app.authority_checks(asset_id,asset_rev,result,actor) values($1,$2,$3::jsonb,$4)',[id,a.rev,JSON.stringify(result),user.id]);
     await db('insert into matrix_app.audit(user_id,asset_id,action,detail) values($1,$2,$3,$4::jsonb)',[user.id,id,'authority_check',JSON.stringify({revision:a.rev,complete:result.rows.filter(x=>['ok','empty'].includes(x.state)).length,total:result.rows.length})]);
     return result;
   })().finally(()=>pending.delete(key)));
 }
 return pending.get(key);
}
const pendingRegisters=new Map();
async function registers(db,user,id,picks,lookup=R.lookup){
 const a=await activeAsset(db,id);
 if(!Array.isArray(picks)||!picks.length||picks.length>8||picks.some(v=>!Number.isInteger(v)||v<0||v>7))throw fail(400,'בחירת מאגרים לא תקינה');
 const unique=[...new Set(picks)].sort();
 const old=await W.get(db,'estate_authority_sources',id);let p;
 try{p=O.identify(a,old)}catch{throw fail(409,'נדרש זיהוי חלקה מאומת')}
 const key=JSON.stringify([id,a.rev,unique]);
 if(!pendingRegisters.has(key)){
  if(pendingRegisters.size>=2)throw fail(429,'בדיקת מאגרים כבר מתבצעת');
  pendingRegisters.set(key,(async()=>{
    const until=Date.now()+45000;
    const publicRead=async url=>{const u=new URL(url);if(u.origin!=='https://www.over.org.il'||u.username||u.password||!u.pathname.startsWith('/api/'))throw Error('destination');const timeout=Math.min(12000,until-Date.now());if(timeout<200)throw Error('deadline');const res=await fetch(u,{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(timeout),referrerPolicy:'no-referrer'});if(!res.ok)throw Error('status');const parts=[];let size=0;for await(const x of res.body){size+=x.length;if(size>2500000)throw Error('size');parts.push(x)}return Buffer.concat(parts).toString('utf8')};
    let out;try{out=await lookup({...p,market:'IL',street:String(a.payload.street||'').slice(0,160),house:String(a.payload.house||'').slice(0,20)},unique,publicRead)}catch(e){throw fail(e.message==='mismatch'?409:503,'הארכיון הציבורי לא החזיר זיהוי מאומת')}
    if((await activeAsset(db,id)).rev!==a.rev)throw fail(409,'פרטי הנכס השתנו');
    const result={...out,revision:a.rev,verification:'public_archive_not_live_tax_authority'};
    await db('insert into matrix_app.register_checks(asset_id,asset_rev,picks,result,actor) values($1,$2,$3,$4::jsonb,$5)',[id,a.rev,unique,JSON.stringify(result),user.id]);
    await db('insert into matrix_app.audit(user_id,asset_id,action,detail) values($1,$2,$3,$4::jsonb)',[user.id,id,'public_registry_check',JSON.stringify({picks:unique,checks:out.checks.length,issues:out.issues.length})]);
    return result;
  })().finally(()=>pendingRegisters.delete(key)));
 }
 return pendingRegisters.get(key);
}
async function context(db,id){
 const asset=await activeAsset(db,id),records=(await W.effective(db,'estate_records')).filter(r=>!r.archived),
 visuals=(await W.effective(db,'estate_visuals')).filter(r=>r.asset_id===id),
 ids=new Set(visuals.map(v=>v.id)),measurements=(await W.effective(db,'estate_measurements')).filter(m=>ids.has(m.visual_id)),
 folder=await W.get(db,'estate_deal_files',id),authority=await W.get(db,'estate_authority_sources',id);
 const a=authority&&['market','city','street','house'].every(k=>asset.payload[k]===authority.inputs?.[k])?authority:null;
 const sourceRows=(await db("select payload from matrix_legacy.rows where table_name='estate_sources' and payload->>'asset_id'=$1 and payload->>'active'='true'",[id])).rows.map(x=>x.payload);
 const reviewed=sourceRows.flatMap(x=>(Array.isArray(x.notes)?x.notes:[]).map(n=>({...n,source:x.title})));
 const current=await db('select result from matrix_app.authority_checks where asset_id=$1 and asset_rev=$2 order by checked_at desc limit 1',[id,asset.rev]);
 const official=current.rows[0]?.result;
 const archive=(await db('select result from matrix_app.register_checks where asset_id=$1 and asset_rev=$2 order by checked_at desc limit 1',[id,asset.rev])).rows[0]?.result;
 // Saved source manifests are not live Drive verification; all reports are explicitly drafts until live indexing and full parity.
 const files=(folder?.inventory||[]).map(f=>({...f,state:f.state==='generated'?'generated':'snapshot'}));
 return {asset,reviewed,records:records.filter(r=>r.asset_id===id),visuals,measurements,files,investors:records.filter(r=>r.kind==='investor'),authority:a,scan:undefined,outdated:files.length||1,collection:official?{registers:archive,notes:['בדיקה ישירה מיום '+official.at+' · '+official.rows.filter(r=>['ok','empty'].includes(r.state)).length+' מתוך '+official.rows.length+' מקורות מלאים. תוצאות אינן אישור זכויות.',...official.rows.map(r=>r.label+' · '+r.state)]}:archive?{registers:archive,notes:archive.notes}:null};
}
async function reportReadiness(db,id){
 const ctx=await context(db,id);
 return Object.keys(D.titles).map(report=>{const value=D.make(report,ctx);return {report,state:value.html?'local_draft':'missing',size:value.html?Buffer.byteLength(value.html):0,reason:value.html?'הדוח ניתן להפקה כטיוטה בלבד ללא אימות דרייב':value.reason||'חסרים נתונים'}})
}
async function reports(db,user,id,b){
 if(!S.uuid(b.request_id)||!Array.isArray(b.picked)||!b.picked.length||b.picked.length>10||b.picked.some(k=>!Object.hasOwn(D.titles,k))||new Set(b.picked).size!==b.picked.length)throw fail(400,'בחירת דוחות לא תקינה');
 const ctx=await context(db,id),prior=(await db('select asset_id,asset_rev,array_agg(report order by report) as picks from matrix_app.local_reports where batch=$1 group by asset_id,asset_rev',[b.request_id])).rows;
 if(prior.length){if(prior[0].asset_id!==id||prior[0].asset_rev!==ctx.asset.rev||JSON.stringify(prior[0].picks)!==JSON.stringify([...b.picked].sort()))throw fail(409,'מזהה בקשה שכבר בשימוש');return b.request_id}
 for(const k of b.picked){
   const r=D.make(k,k==='plans'?{...ctx,illustrations:ctx.visuals.filter(v=>['site','section','floor','map'].includes(v.category)&&String(v.image||'').length<400000).slice(0,3)}:ctx),html=r.html?String(r.html).replace('<header><aside>','<header><aside>טיוטה מתוך תמונת מצב שמורה · טרם אומת הדרייב · '):null;
   if(html&&Buffer.byteLength(html)>2_000_000)throw fail(413,'הדוח גדול מדי');
   await db('insert into matrix_app.local_reports(asset_id,asset_rev,batch,report,state,reason,html,actor) values($1,$2,$3,$4,$5,$6,$7,$8)',[id,ctx.asset.rev,b.request_id,k,html?'local_draft':'missing',html?'טיוטה מקומית, טרם אומת הדרייב':r.reason||'חסרים נתונים מתועדים',html,user.id]);
 }
 await db('insert into matrix_app.audit(user_id,asset_id,action,detail) values($1,$2,$3,$4::jsonb)',[user.id,id,'local_report_draft',JSON.stringify({batch:b.request_id,reports:b.picked})]);
 return b.request_id;
}
async function listReports(db,id){
 await activeAsset(db,id);
 return (await db('select id,batch,report,state,reason,created_at,created_at as updated_at, asset_rev, html is not null as local_available from matrix_app.local_reports where asset_id=$1 order by created_at desc limit 100',[id])).rows;
}
async function getReport(db,id,report){
 await activeAsset(db,id);
 return (await db('select html from matrix_app.local_reports where asset_id=$1 and id=$2 and html is not null',[id,report])).rows[0]?.html||null;
}
module.exports={authority,registers,context,reportReadiness,reports,listReports,getReport};
