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
const Research=require('./public/original/js/estate-research.js');
const researchPaths=new Set([
 Research.locator,Research.parcels+'/query',
 ...['Xplan/MapServer/1','Xplan/MapServer/4','gvulot_retzef/MapServer/3','Xplan_77_78/MapServer/1'].map(x=>Research.plans+x+'/query')
].map(x=>new URL(x).href));
function researchTransport(fetcher=fetch,deadline=Date.now()+42000){
 return async(base,args)=>{
  const u=new URL(base);
  if(u.username||u.password||u.search||u.hash||!researchPaths.has(u.href))throw Error('destination');
  // This closure is called only by the fixed engine, never with user-provided URLs.
  const allowed=new Set(['SingleLine','countryCode','locationType','maxLocations','outFields','geometry','inSR','geometryType','spatialRel','returnGeometry','where','outSR']);
  for(const [k,v] of Object.entries(args))if(!allowed.has(k)||String(v).length>512)throw Error('parameter');
  u.search=new URLSearchParams({...args,f:'json'}).toString();
  const timeout=Math.min(15000,deadline-Date.now());if(timeout<200)throw Error('deadline');
  const res=await fetcher(u,{method:'GET',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(timeout),headers:{Accept:'application/json'}});
  if(!res.ok||res.redirected||!res.body||!/^application\/(?:json|[^;]+\+json)(?:;|$)/i.test(res.headers.get('content-type')||''))throw Error('response');
  const limit=2500000;if(Number(res.headers.get('content-length'))>limit)throw Error('size');
  const reader=res.body.getReader(),chunks=[];let bytes=0;
  try{for(;;){const n=await reader.read();if(n.done)break;bytes+=n.value.byteLength;if(bytes>limit){await reader.cancel();throw Error('size')}chunks.push(Buffer.from(n.value))}}
  finally{reader.releaseLock()}
  const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if(!data||Array.isArray(data)||typeof data!=='object'||data.error)throw Error('shape');
  return data;
 };
}
const researchCityKey=v=>String(v??'').replace(/[^\p{L}\d]/gu,'').replace(/יי/g,'י').replace(/^תלאביב(?:יפו)?$/,'תלאביביפו');
const cadastralId=v=>/^[1-9]\d{0,7}$/.test(String(v??''));
const buildingId=v=>/^[1-9]\d{0,11}$/.test(String(v??''));
function candidateAuthority(asset,legacy){
 const p=asset.payload,s=legacy?.summary;
 if(legacy?.asset_id!==asset.id||!s||!['market','city','street','house'].every(k=>p[k]===legacy.inputs?.[k])||
  !p.city||!p.street||!p.house||!cadastralId(s.block)||!cadastralId(s.parcel))return null;
 if(['block','parcel','buildingFile'].some(k=>p[k]&&s[k]&&String(p[k])!==String(s[k])))return {conflict:true};
 if((p.block&&!cadastralId(p.block))||(p.parcel&&!cadastralId(p.parcel)))return {conflict:true};
 const file=String(p.buildingFile||s.buildingFile||'');
 if(file&&!buildingId(file))return null;
 return {block:Number(s.block),parcel:Number(s.parcel),city:p.city,file};
}
function exactMunicipalApplication(inspection,candidate){
 if(!inspection||inspection.block!==candidate.block||inspection.parcel!==candidate.parcel||
  researchCityKey(inspection.city)!==researchCityKey(candidate.city)||!Array.isArray(inspection.rows))return null;
 // O.inspect only puts applications into this field after independent exact
 // address, request number and cadastral identity checks in localRequest().
 const municipal=inspection.rows.find(r=>r.label==='ועדה מקומית · תיקי בניין ובקשות'&&['ok','partial'].includes(r.state)&&!r.changedParcels);
 if(!municipal||!Array.isArray(municipal.applications))return null;
 const matching=municipal.applications.filter(r=>{
  if(!buildingId(r?.id)||!buildingId(r?.file)||(candidate.file&&String(r.file)!==candidate.file))return false;
  try{
   const u=new URL(r.url);
   return u.origin==='https://handasi.complot.co.il'&&!u.username&&!u.password&&
    u.pathname==='/magicscripts/mgrqispi.dll'&&u.searchParams.get('appname')==='cixpa'&&
    u.searchParams.get('prgname')==='GetBakashaFile'&&u.searchParams.get('b')===String(r.id)&&
    u.searchParams.get('siteid')===String(inspection.site)&&u.searchParams.get('arguments')==='siteid,b';
  }catch{return false}
 });
 // If no previously known building file, don't choose among several files.
 if(!matching.length||new Set(matching.map(r=>String(r.file))).size!==1)return null;
 return {request:String(matching[0].id),buildingFile:String(matching[0].file),url:matching[0].url};
}
async function authorityAddressFallback(db,asset,p,result,transport,inspect){
 // No fallback from any parcel conflict/ambiguity, generic malformed cadastral
 // result, or unrelated service failure. Only a specifically failed geocode.
 if(!['address','unavailable'].includes(result.state)||!['no_exact_match','unavailable'].includes(result.addressLookup))return result;
 const candidate=candidateAuthority(asset,await W.get(db,'estate_authority_sources',asset.id));
 if(candidate?.conflict)return {state:'conflict',entries:[],issues:[]};
 if(!candidate)return result;
 const location={street:p.street,house:p.house};
 const [map,verified]=await Promise.allSettled([
  // Only cadastral identity; do not invent an address or pin. The by-id engine
  // uses a representative point within the actual parcel solely to screen plans.
  Research.research({...p,street:'',house:'',block:String(candidate.block),parcel:String(candidate.parcel)},transport,'parcel'),
  inspect({block:candidate.block,parcel:candidate.parcel,city:candidate.city},undefined,location)
 ]);
 const parcel=map.status==='fulfilled'?map.value:null, evidence=verified.status==='fulfilled'?exactMunicipalApplication(verified.value,candidate):null;
 if(parcel&&['ambiguous','conflict'].includes(parcel.state))return parcel;
 if(verified.status==='fulfilled'&&verified.value&&
    (verified.value.block!==candidate.block||verified.value.parcel!==candidate.parcel||
     researchCityKey(verified.value.city)!==researchCityKey(candidate.city)))return {state:'conflict',entries:[],issues:[]};
 if(verified.status==='rejected'&&verified.reason?.message==='identity')return {state:'conflict',entries:[],issues:[]};
 if(!evidence||parcel?.state!=='review'||parcel.cad?.block!==candidate.block||parcel.cad?.parcel!==candidate.parcel||
  parcel.cad?.suffix!==0||researchCityKey(parcel.cad.city)!==researchCityKey(candidate.city))return {...result,issues:['municipal_address_not_verified']};
 return {...parcel,source:'cadastral_municipal_exact_address_review',
  sourceLabel:'מקור חלקה לפי גוש וחלקה + בקשה עירונית מאומתת לכתובת השמורה (לא נקודת כתובת)',identityEvidence:evidence,
  verification:'parcel_and_exact_municipal_application',reviewNotes:['זיהוי לפי חלקה ומסמך בקשה עירוני, ללא נקודת כתובת מאומתת. תוכניות מפה הן מועמדות בלבד, לא אישור זכויות.']};
}
const pendingResearch=new Map();
async function researchAddress(db,user,id,b,fetcher=fetch,inspect=O.inspect){
 if(user?.role!=='admin')throw fail(403,'אין הרשאה');
 if(!S.uuid(id)||!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).some(k=>!['revision','basis'].includes(k))||
  !Number.isSafeInteger(b.revision)||!['auto','address','parcel'].includes(b.basis||'auto'))throw fail(400,'בקשת חקר לא תקינה');
 const a=await activeAsset(db,id);
 if(Number(a.rev)!==b.revision)throw fail(409,'כרטיס הנכס השתנה. יש לרענן');
 const p=Object.fromEntries(['market','city','street','house','block','parcel'].map(k=>[k,String(a.payload[k]??'').trim()]));
 if(p.market==='IL'&&(['city','street'].some(k=>p[k].length>160)||p.house.length>20||p.block.length>8||p.parcel.length>8||
  [p.city,p.street,p.house].some(v=>/[\x00-\x1f\x7f]/.test(v))))throw fail(400,'פרטי מיקום לא תקינים');
 const key=id+':'+a.rev+':'+(b.basis||'auto');
 if(!pendingResearch.has(key)){
  if(pendingResearch.size>=2)throw fail(429,'חקר נוסף כבר מתבצע');
  pendingResearch.set(key,(async()=>{
   const transport=researchTransport(fetcher);
   let result=await Research.research(p,transport,b.basis||'auto');
   if((b.basis||'auto')!=='parcel')result=await authorityAddressFallback(db,a,p,result,transport,inspect);
   if(Number((await activeAsset(db,id)).rev)!==b.revision)throw fail(409,'כרטיס הנכס השתנה. יש לרענן');
   return {...result,revision:b.revision,source:result.source||'public_map_point_review'};
  })().finally(()=>pendingResearch.delete(key)));
 }
 return pendingResearch.get(key);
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
 return {asset,reviewed,records:records.filter(r=>r.asset_id===id),visuals,measurements,files,investors:records.filter(r=>r.kind==='investor'),authority:a,manifest:folder,sourceRows,official,registry:archive,scan:undefined,outdated:files.length||1,collection:official?{registers:archive,notes:['בדיקה ישירה מיום '+official.at+' · '+official.rows.filter(r=>['ok','empty'].includes(r.state)).length+' מתוך '+official.rows.length+' מקורות מלאים. תוצאות אינן אישור זכויות.',...official.rows.map(r=>r.label+' · '+r.state)]}:archive?{registers:archive,notes:archive.notes}:null};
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
module.exports={authority,registers,researchAddress,researchTransport,context,reportReadiness,reports,listReports,getReport};
