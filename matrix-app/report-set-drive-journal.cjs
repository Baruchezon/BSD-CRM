'use strict';
const Set=require('./report-set.cjs'),Snap=require('./report-snapshot.cjs'),Store=require('./report-set-store.cjs');
const fail=(status,message)=>Object.assign(Error(message),{status}),id=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{10,150}$/.test(x);
const aTable='matrix_app.zero_drive_publication_assets',pTable='matrix_app.zero_drive_publications',fTable='matrix_app.zero_drive_publication_files';
const enabled=()=>process.env.MATRIX_DRIVE_PDF_STAGE_ENABLED==='true';
async function run({pool,assetId,reportId,user,sessionCheck,assetLoader,scopeFactory,selectedArchive=null,stagingEnabled=enabled()}){
 if(!stagingEnabled||user?.role!=='admin'||typeof sessionCheck!=='function'||typeof scopeFactory!=='function')throw fail(403,'פרסום PDF בדרייב טרם הופעל');
 const c=await pool.connect(),q=(s,a=[])=>c.query(s,a);let locked=false,broken=false,fence=null;
 const tx=async fn=>{await q('BEGIN');try{const r=await fn();await q('COMMIT');return r}catch(e){try{await q('ROLLBACK')}catch{broken=true}throw e}};
 const one=async(s,a)=> (await q(s,a)).rows[0];
 const currentAsset=()=>assetLoader(q,assetId);
 const scoped=async()=>{if(!locked||broken||!await sessionCheck(q,user))throw fail(403,'הרשאת בעל החשבון אינה בתוקף');return currentAsset()};
 async function fenceGuard(){await scoped();if(fence===null)return;const row=await one('select fence from '+aTable+' where asset_id=$1',[assetId]);if(String(row?.fence)!==String(fence))throw fail(409,'נעילת פרסום השתנתה')}
 try{
  const acquired=await one('select pg_try_advisory_lock(hashtextextended($1,57392146)) as locked',[assetId]);if(acquired?.locked!==true)throw fail(409,'פרסום אחר בתהליך');locked=true;
  const asset=await scoped(),row=await Store.savedRow(q,assetId,reportId),set=await Store.load(q,assetId,reportId);if(!set||row.asset_rev!==asset.rev||set.assetRevision!==asset.rev)throw fail(409,'סט PDF לא זמין או גרסת נכס השתנתה');
  await Store.get(q,user,assetId,reportId);const d=Set.validatePrepared(set),cert=row.result?.reportVariants?.documentSetCertificate;
  if(!cert||cert.calculationHash!==set.calculationHash||cert.snapshotHash!==set.snapshotHash||cert.versionNo!==set.versionNo)throw fail(409,'תעודת סט לא תואמת');
  const scope=await scopeFactory({q,user,assetId,guard:fenceGuard}),destination=scope.destination;
  if(!id(destination)||!id(scope.assetParent)||destination===scope.assetParent)throw fail(409,'מיקום תיקייה לא תקין');
  let a=await one('select * from '+aTable+' where asset_id=$1',[assetId]);
  if(selectedArchive!==null&&(!id(selectedArchive)||selectedArchive===destination||selectedArchive===scope.assetParent||!await scope.verifySelectedArchive(selectedArchive)))throw fail(409,'תיקיית ארכיון שנבחרה לא אומתה');
  if(!a){await tx(async()=>{await q('insert into '+aTable+'(asset_id,destination,archive,archive_parent) values($1,$2,$3,$2)',[assetId,destination,selectedArchive])});a=await one('select * from '+aTable+' where asset_id=$1',[assetId]);}
  if(!a||a.destination!==destination||a.archive_parent!==destination||a.archive!==null&&!id(a.archive)||selectedArchive&&a.archive&&a.archive!==selectedArchive)throw fail(409,'תיקיית פרסום קיימת אינה תואמת');
  if(selectedArchive&&!a.archive){const x=await q('update '+aTable+' set archive=$2 where asset_id=$1 and archive is null returning *',[assetId,selectedArchive]);if(x.rowCount!==1)throw fail(409,'מיפוי ארכיון השתנה');a=x.rows[0];}
  fence=(await one('update '+aTable+' set fence=fence+1 where asset_id=$1 returning fence',[assetId])).fence;
  const remote=scope.transport({...d,setHash:set.setHash,destination,archive:a.archive});
  const rowsFor=async rid=>(await q('select * from '+fTable+' where report_id=$1 order by role',[rid])).rows;
  const prior=async()=>one('select * from '+aTable+' where asset_id=$1',[assetId]);
  const publication=async rid=>one('select * from '+pTable+' where report_id=$1 and asset_id=$2',[rid,assetId]);
  let p=await publication(reportId);
  const before=await prior();
  if(before.current_version>set.versionNo||before.current_version===set.versionNo&&before.current_hash!==set.setHash||p&&['archived','archive_pending'].includes(p.state))throw fail(409,'גרסה קודמת לא תוחלף');
  if(!p){
   // An unresolved reservation must resume; older archived-pending sets remain safe.
   if(await one('select report_id from '+pTable+" where asset_id=$1 and state='reserved' limit 1",[assetId]))throw fail(409,'יש לשחזר פרסום קודם');
   const ids={};for(const role of Set.ROLES){await fenceGuard();ids[role]=await scope.generateId()}
   if(Object.values(ids).some(x=>!id(x)||[a.archive,destination,scope.assetParent].includes(x))||new global.Set(Object.values(ids)).size!==4)throw fail(409,'מזהים שמורים לא תקינים');
   await tx(async()=>{await fenceGuard();await q('insert into '+pTable+'(report_id,asset_id,set_hash,version_no,asset_rev,descriptor,expected_prior,actor) values($1,$2,$3,$4,$5,$6::jsonb,$7,$8)',[reportId,assetId,set.setHash,d.versionNo,d.assetRevision,JSON.stringify(d),before.current_hash,user.id]);for(const x of d.artifacts)await q('insert into '+fTable+'(report_id,role,remote_id,name,sha256,size_bytes) values($1,$2,$3,$4,$5,$6)',[reportId,x.role,ids[x.role],x.name,x.sha256,x.bytes])});p=await publication(reportId);
  }
  const artifacts=await rowsFor(reportId);
  if(p.set_hash!==set.setHash||p.version_no!==d.versionNo||p.asset_rev!==d.assetRevision||Snap.hash(p.descriptor)!==Snap.hash(d)||artifacts.length!==4||!Set.ROLES.every(role=>artifacts.some(x=>x.role===role))||artifacts.some(x=>{const e=d.artifacts.find(y=>x.role===y.role);return !e||e.name!==x.name||e.bytes!==x.size_bytes||e.sha256!==x.sha256||!id(x.remote_id)}))throw fail(409,'הזמנת קבצים אינה תואמת');
  const actual=set.artifacts.map(x=>({...x,id:artifacts.find(y=>y.role===x.role).remote_id,parent:destination}));
  const match=(x,v)=>v?.id===x.id&&v.role===x.role&&v.name===x.name&&v.sha256===x.sha256&&v.bytes===x.bytes&&v.parent===destination&&v.mime==='application/pdf'&&v.private===true;
  await fenceGuard();await remote.ensureArchive();
  for(const x of actual){await fenceGuard();await remote.putExact(x);if(!match(x,await remote.verify(x)))throw fail(503,'קובץ לא אומת')}
  for(const x of actual){await fenceGuard();if(!match(x,await remote.verify(x)))throw fail(503,'סט לא אומת')}
  await tx(async()=>{
   await q('select pg_advisory_xact_lock(57392142)');await fenceGuard();await scope.assertMapping();if((await currentAsset()).rev!==d.assetRevision)throw fail(409,'גרסת נכס השתנתה');
   const k=await prior();if(p.state==='current'){if(k.current_hash!==set.setHash||k.current_version!==d.versionNo)throw fail(409,'גרסה פעילה לא תואמת');return}
   if(p.state!=='reserved'||k.current_hash!==p.expected_prior)throw fail(409,'גרסה קודמת השתנתה');
   if(k.current_hash){const old=await q('update '+pTable+" set state='archive_pending' where asset_id=$1 and set_hash=$2 and state='current' returning report_id",[assetId,k.current_hash]);if(old.rowCount!==1)throw fail(409,'סט קודם אינו תואם')}
   const next=await q('update '+pTable+" set state='current',published_at=now() where report_id=$1 and state='reserved' returning report_id",[reportId]);if(next.rowCount!==1)throw fail(409,'פרסום לא אומת');
   const switched=await q('update '+aTable+' set current_hash=$2,current_version=$3 where asset_id=$1 and current_hash is not distinct from $4::text and fence=$5 returning asset_id',[assetId,set.setHash,d.versionNo,p.expected_prior,fence]);if(switched.rowCount!==1)throw fail(409,'החלפת גרסה לא אומתה');
   await q("insert into matrix_app.audit(user_id,asset_id,action,detail) values($1,$2,'zero_drive_set_published',$3::jsonb)",[user.id,assetId,JSON.stringify({report:reportId,verified:4})]);
  });
  // The current pointer is committed; archive only trusted prior fully-published four roles.
  let archivePending=false;
  try{for(const prev of (await q('select * from '+pTable+" where asset_id=$1 and state='archive_pending' order by version_no",[assetId])).rows){
   if(prev.version_no>=d.versionNo||prev.set_hash===set.setHash)throw fail(409,'ארכיון לא תואם');
   if(!a.archive)throw fail(409,'תיקיית ארכיון טרם נבחרה');
   const oldfiles=await rowsFor(prev.report_id);
   if(oldfiles.length!==4||!Set.ROLES.every(k=>oldfiles.some(x=>x.role===k))||oldfiles.some(x=>actual.some(y=>y.id===x.remote_id)||!prev.descriptor.artifacts.some(y=>y.role===x.role&&y.name===x.name&&y.sha256===x.sha256&&y.bytes===x.size_bytes)))throw fail(409,'סט קודם לא תואם');
   for(const x of oldfiles){await fenceGuard();await remote.archiveExact({id:x.remote_id,name:x.name,role:x.role,bytes:x.size_bytes,sha256:x.sha256,from:destination,to:a.archive,reportId:prev.report_id,setHash:prev.set_hash})}
   await tx(async()=>{await fenceGuard();if((await prior()).current_hash!==set.setHash)throw fail(409,'גרסה השתנתה');const r=await q('update '+pTable+" set state='archived',archived_at=now() where report_id=$1 and state='archive_pending' returning report_id",[prev.report_id]);if(r.rowCount!==1)throw fail(409,'רישום ארכיון לא תואם')});
  }}catch{archivePending=true}
  return {saved:true,verified:4,archivePending,setHash:set.setHash,versionNo:d.versionNo};
 }finally{if(locked){try{const r=await one('select pg_advisory_unlock(hashtextextended($1,57392146)) as unlocked',[assetId]);if(r?.unlocked!==true)broken=true}catch{broken=true}}c.release(broken?new Error('Publication lock unavailable'):undefined)}
}
module.exports={run,enabled};
