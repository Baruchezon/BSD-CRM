'use strict';
// Same owner, per-file Google OAuth grant. No Connect360 token or Drive-wide grant.
const S=require('./security.cjs'),W=require('./estate-write.cjs'),OAuth=require('./drive-oauth.cjs');
const ROOT=OAuth.ROOT;
const idOk=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{10,150}$/.test(x);
const error=(status,message)=>Object.assign(Error(message),{status});
let storeDb;
const configureStore=db=>{storeDb=db};
const configured=()=>OAuth.ready()&&!!storeDb;
let cached,pending,generation=0;
const clearCache=()=>{generation++;cached=null;pending=null;};
async function token(request=fetch,allowUnselected=false){
 if(!configured())throw error(503,'נדרשת הרשאת Google Drive ייעודית');
 if(cached&&cached.until>Date.now()+60000){if(!allowUnselected&&!cached.root)throw error(409,'יש לבחור את תיקיית העסקאות ב Google');return cached.value;}
 if(!pending){const epoch=generation;const task=(async()=>{
   const refresh=await OAuth.refreshToken(storeDb);if(!refresh)throw error(503,'נדרשת הרשאת Google Drive ייעודית');
   const body=new URLSearchParams({client_id:process.env.MATRIX_DRIVE_CLIENT_ID,client_secret:process.env.MATRIX_DRIVE_CLIENT_SECRET,refresh_token:refresh,grant_type:'refresh_token'});
   const r=await request('https://oauth2.googleapis.com/token',{method:'POST',body,redirect:'error',signal:AbortSignal.timeout(12000)});
   if(!r.ok)throw error(503,'הרשאת גוגל אינה זמינה');
   const d=await r.json();if(typeof d.access_token!=='string'||!Number.isFinite(d.expires_in)||d.expires_in<=0||(d.scope&&!OAuth.validScopes(d.scope)))throw error(503,'תשובת אימות לא תקינה');
   const root=await OAuth.verifyIsolation(d.access_token,request);
   if(epoch!==generation)throw error(503,'הרשאת Google הוחלפה בזמן הבדיקה');
   cached={value:d.access_token,root,until:Date.now()+Math.min(300,d.expires_in)*1000};return cached;
 })();pending=task;task.then(()=>{if(pending===task)pending=null},()=>{if(pending===task)pending=null})}
 const result=await pending;if(!allowUnselected&&!result.root)throw error(409,'יש לבחור את תיקיית העסקאות ב Google');return result.value;
}
async function api(path,params={},request=fetch){
 const u=new URL('https://www.googleapis.com/drive/v3/'+path);u.search=new URLSearchParams(params);
 const r=await request(u,{headers:{Authorization:'Bearer '+await token(request)},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw error(r.status===404?404:503,'קובץ אינו זמין');
 return r;
}
async function metadata(id,request=fetch){
 if(!idOk(id))throw error(400,'מזהה קובץ אינו תקין');
 const r=await api('files/'+id,{fields:'id,name,mimeType,parents,trashed,size,md5Checksum,modifiedTime,permissions(type,role),capabilities(canDownload,canAddChildren),shortcutDetails'},request);
 const m=await r.json();if(m.id!==id||m.trashed!==false||m.shortcutDetails||!Array.isArray(m.permissions)||m.permissions.some(p=>p.type!=='user'))throw error(403,'הקובץ אינו בתחום גישה מאומת');
 return m;
}
async function ancestry(start,stop,request=fetch){
 if(!idOk(start)||!idOk(stop))throw error(403,'תחום תיקייה לא תקין');
 const seen=new Set();let current=start,first;
 for(let i=0;i<12;i++){
   if(seen.has(current))break;seen.add(current);
   const m=await metadata(current,request);first??=m;
   if(m.id===stop)return first;
   if(m.parents?.length!==1)break;
   current=m.parents[0];
 }
 throw error(403,'הקובץ מחוץ לתיק העסקה');
}
async function rootStatus(request=fetch){
 const status=(status)=>({status,checked_at:new Date().toISOString()});
 if(!configured())return status('DRIVE_AUTH_REQUIRED');
 try{
   if(!await OAuth.refreshToken(storeDb))return status('DRIVE_AUTH_REQUIRED');
   const root=await OAuth.verifyIsolation(await token(request,true),request);
   if(!root)clearCache();
   return status(root?'DRIVE_CONNECTED':'DRIVE_SELECTION_REQUIRED');
 }catch{clearCache();return status('DRIVE_UNAVAILABLE')}
}
async function pickerToken(request=fetch){
 const access=await token(request,true);
 const rootSelected=await OAuth.verifyIsolation(access,request);
 return {accessToken:access,rootSelected,root:ROOT,rootParent:'13hJXpD_V_2mXfviDM7UAuW7qrzFN20iD',appId:process.env.MATRIX_DRIVE_PROJECT_NUMBER,apiKey:process.env.MATRIX_DRIVE_PICKER_API_KEY};
}
async function validateSelection(ids,request=fetch){
 if(!Array.isArray(ids)||!ids.length||ids.length>100||ids.some(x=>!idOk(x)))throw error(400,'בחירת קבצים לא תקינה');
 clearCache();
 const access=await token(request,true);
 if(!await OAuth.verifyIsolation(access,request))throw error(409,'תחילה יש לבחור את תיקיית העסקאות');
 // Verify every selected ID belongs to the approved root. Files outside the root
 // are never fetched for content even if the owner accidentally selects them.
 for(const id of [...new Set(ids)])await ancestry(id,ROOT,request);
 return {ok:true,count:new Set(ids).size};
}
// Read-only check of the already registered manifest, not a Drive crawl.
// No file content, list operation, write, or persistent scan timestamp is used.
async function verifyManifest(db,id,{offset=0,request=fetch}={}){
 await W.asset(db,id);
 const f=await W.get(db,'estate_deal_files',id),checked_at=new Date().toISOString();
 const inventory=Array.isArray(f?.inventory)?f.inventory:[];
 const ids=[...new Set(inventory.map(x=>x?.id).filter(idOk))];
 const invalid_count=inventory.filter(x=>!idOk(x?.id)).length;
 const start=Number(offset);
 if(!Number.isSafeInteger(start)||start<0||start>ids.length)throw error(400,'מיקום בדיקה אינו תקין');
 const manifest_version=S.hashToken(JSON.stringify([f?.folder||'',ids,invalid_count]));
 const report={checked_at,status:'MANIFEST_UNAVAILABLE',folder_status:'not_verified',total:ids.length,invalid_count,manifest_version,offset:start,items:[],next_offset:null};
 const root=await rootStatus(request);
 if(root.status!=='DRIVE_CONNECTED')return {...report,status:root.status};
 if(!idOk(f?.folder)||f.folder===ROOT)return {...report,status:'MANIFEST_NOT_REGISTERED'};
 const classify=e=>[403,404].includes(e?.status)?'not_accessible':'unavailable';
 try{const m=await ancestry(f.folder,ROOT,request);if(m.mimeType!=='application/vnd.google-apps.folder')throw error(403,'תיקייה לא תקינה');report.folder_status='verified';}
 catch(e){return {...report,status:'MANIFEST_FOLDER_UNVERIFIED',folder_status:classify(e)};}
 const chunk=ids.slice(start,start+10);
 for(let i=0;i<chunk.length;i+=3){
  const results=await Promise.all(chunk.slice(i,i+3).map(async fid=>{
   try{if(fid===f.folder)throw error(403,'מזהה קובץ הוא התיקייה עצמה');const m=await ancestry(fid,f.folder,request);return {id:fid,status:'verified',downloadable:m.capabilities?.canDownload===true};}
   catch(e){return {id:fid,status:classify(e)};}
  }));report.items.push(...results);
 }
 report.next_offset=start+chunk.length<ids.length?start+chunk.length:null;
 report.status=report.next_offset!==null||start>0?'MANIFEST_PARTIAL':report.invalid_count===0&&report.items.every(x=>x.status==='verified')?'MANIFEST_VERIFIED':'MANIFEST_ISSUES';
 report.checked_at=new Date().toISOString();
 return report;
}
async function media(db,id,fid,request=fetch){
 await W.asset(db,id);
 const f=await W.get(db,'estate_deal_files',id);
 if(!f||!idOk(f.folder)||!idOk(fid)||!(f.inventory||[]).some(x=>x.id===fid))throw error(404,'הקובץ אינו רשום בתיק הנכס');
 const folder=await ancestry(f.folder,ROOT,request);if(folder.mimeType!=='application/vnd.google-apps.folder')throw error(403,'תיקיה לא תקינה');
 const m=await ancestry(fid,f.folder,request);
 const allowed=['application/pdf','image/jpeg','image/png','image/webp','image/avif'];
 if(!allowed.includes(m.mimeType)||m.capabilities?.canDownload!==true||!(+m.size>0)||+m.size>25000000)throw error(403,'סוג או גודל קובץ אינו נתמך');
 const r=await api('files/'+fid,{alt:'media'},request),parts=[];let size=0;
 for await(const bytes of r.body){size+=bytes.length;if(size>25000000)throw error(413,'קובץ גדול מדי');parts.push(bytes)}
 if(size!==+m.size)throw error(503,'הקובץ השתנה בזמן הקריאה');
 const data=Buffer.concat(parts);if(m.md5Checksum&&require('node:crypto').createHash('md5').update(data).digest('hex')!==m.md5Checksum)throw error(503,'אימות שלמות הקובץ נכשל');
 return {data,type:m.mimeType};
}
// A generated file ID is reserved in the database before upload. Retrying uses the same ID.
async function zeroFolder(db,id,request=fetch){
 await W.asset(db,id);
 const f=await W.get(db,'estate_deal_files',id),child=f?.origin_folders?.generated;
 if(!idOk(f?.folder)||!idOk(child))throw error(409,'תיקיית קבצים שנוצרו טרם אומתה בנכס; הדוח נשמר במטריקס');
 await ancestry(f.folder,ROOT,request);
 const m=await privateOriginFolder(child,f.folder,'generated',request);
 if(m.mimeType!=='application/vnd.google-apps.folder'||m.name!==ORIGIN_NAMES.generated||m.parents?.[0]!==f.folder||m.capabilities?.canAddChildren!==true)throw error(403,'תיקיית דוחות אפס אינה יעד כתיבה מאומת');
 return child;
}
async function generateId(request=fetch){
 const r=await api('files/generateIds',{count:'1',space:'drive',type:'files'},request),d=await r.json();
 if(!idOk(d.ids?.[0]))throw error(503,'לא התקבל מזהה קובץ');return d.ids[0];
}
// New MATRIX-only asset folders. This is deliberately not invoked by a read,
// a migration, an existing asset edit, or an unverified owner. The tx callback
// must COMMIT before resolving (and ROLLBACK on error); never wrap this whole
// function in a single transaction. All Google creates use persisted IDs.
const LEGACY_PROVISION_SECTIONS=Object.freeze([
 'שרטוטים ותוכניות','היתרים','תב״ע','חומרים נוספים','תמונות','דוחות שמאי ודוחות אפס'
]);
const ORIGIN_NAMES=Object.freeze({received:'קבצים שהתקבלו',generated:'קבצים שנוצרו'});
const PROVISION_SECTIONS=Object.freeze(Object.values(ORIGIN_NAMES));
const namesFor=version=>version===1?LEGACY_PROVISION_SECTIONS:version===2?PROVISION_SECTIONS:null;
const folderMapping=p=>p.version===1?{sections:Object.fromEntries(LEGACY_PROVISION_SECTIONS.map((_,i)=>[i,p.ids[i+1]]))}:{sections:{},origin_folders:{received:p.ids[1],generated:p.ids[2]}};
const mappingMatches=(f,p)=>{const m=folderMapping(p);return f.folder===p.ids[0]&&JSON.stringify(f.sections)===JSON.stringify(m.sections)&&(p.version===1||JSON.stringify(f.origin_folders)===JSON.stringify(m.origin_folders))};
const folderMime='application/vnd.google-apps.folder';
const plainObject=x=>x&&typeof x==='object'&&!Array.isArray(x);
function blankManifest(f){return !!f&&f.folder===null&&Array.isArray(f.inventory)&&f.inventory.length===0&&plainObject(f.sections)&&Object.keys(f.sections).length===0&&!f.origin_folders&&f.last_scan===null&&f.archive_status==null&&(!f.issue||f.issue==='check_connection');}
async function provisioningAsset(db,id){
 if(!S.uuid(id))throw error(400,'מזהה נכס לא תקין');
 // These tables include only the legacy snapshot and the local overlay; no private archive reads.
 const legacy=await db("select 1 from matrix_legacy.rows where (table_name='estate_records' and payload->>'id'=$1) or (table_name='estate_deal_files' and payload->>'asset_id'=$1) limit 1",[id]);
 if(legacy.rows.length)throw error(409,'לא ניתן ליצור תיק לנכס ממערכת המקור');
 const r=await W.asset(db,id),f=await W.get(db,'estate_deal_files',id);
 if(!/^RE[0-9]{1,16}$/.test(r.reference_code||'')||f?.asset_id!==id)throw error(409,'פרטי תיק הנכס החדש אינם תקינים');
 return {r,f,label:'MATRIX '+r.reference_code};
}
function validReservation(p,id,label){
 const ids=p?.ids,names=namesFor(p?.version),length=names?names.length+1:0;
 return plainObject(p)&&!!names&&p.asset===id&&p.root===ROOT&&p.label===label&&p.owner_hash===S.hashToken(OAuth.owner())&&
 Array.isArray(ids)&&ids.length===length&&ids.every(x=>idOk(x)&&x!==ROOT&&!OAuth.forbiddenParents().includes(x))&&new Set(ids).size===length&&
 JSON.stringify(p.names)===JSON.stringify([label,...names])&&['reserved','complete'].includes(p.state);
}
async function freshProvisionAccess(request){
 const access=await token(request);
 if(!await OAuth.verifyIsolation(access,request))throw error(409,'נדרשת בחירת תיקיית העסקאות ב־Google');
 const root=await metadata(ROOT,request);
 if(root.name!=='עסקאות'||root.mimeType!==folderMime||root.capabilities?.canAddChildren!==true)throw error(409,'שם או סוג תיקיית העסקאות אינם תואמים');
 return access;
}
async function verifiedProvisionFolder(fid,parent,name,asset,section,request){
 const response=await api('files/'+fid,{fields:'id,name,mimeType,parents,trashed,ownedByMe,shared,owners(emailAddress),permissions(type,role,emailAddress),capabilities(canAddChildren),appProperties,shortcutDetails'},request).catch(e=>{if(e.status===404)return null;throw e});
 if(!response)return false;
 const m=await response.json(),owner=OAuth.owner();
 if(m.id!==fid||m.name!==name||m.mimeType!==folderMime||m.trashed!==false||m.ownedByMe!==true||m.shared!==false||m.shortcutDetails||m.parents?.length!==1||m.parents[0]!==parent||m.capabilities?.canAddChildren!==true||
   !Array.isArray(m.owners)||m.owners.length!==1||S.email(m.owners[0]?.emailAddress)!==owner||!Array.isArray(m.permissions)||m.permissions.length!==1||m.permissions[0]?.type!=='user'||m.permissions[0]?.role!=='owner'||S.email(m.permissions[0]?.emailAddress)!==owner||
   m.appProperties?.matrixProvisionAsset!==asset||m.appProperties?.matrixProvisionSection!==section)throw error(409,'תיקיית Drive קיימת אינה תואמת להזמנה הפרטית; לא ייווצר עותק');
 return true;
}
async function ensureProvisionFolder(fid,parent,name,asset,section,parentLabel,request){
 const access=await freshProvisionAccess(request);
 if(parent!==ROOT&&!await verifiedProvisionFolder(parent,ROOT,parentLabel,asset,'0',request))throw error(409,'תיק הנכס אינו זמין');
 if(await verifiedProvisionFolder(fid,parent,name,asset,section,request))return;
 const r=await request('https://www.googleapis.com/drive/v3/files?fields=id',{method:'POST',headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},body:JSON.stringify({id:fid,name,mimeType:folderMime,parents:[parent],appProperties:{matrixProvisionAsset:asset,matrixProvisionSection:section}}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
 // POST may succeed but the response be lost, or a concurrent retry return 409.
 // Never generate a replacement ID. Re-read exact ID with full metadata.
 if(!r.ok&&r.status!==409)throw error(503,'יצירת תיקייה לא אומתה; ניתן לנסות שוב עם אותה הזמנה');
 if(!await verifiedProvisionFolder(fid,parent,name,asset,section,request))throw error(503,'לא התקבל אימות תיקייה; אין ליצור מזהה חלופי');
}
async function provisionFolders(db,tx,user,id,{request=fetch}={}){
 if(!OAuth.ownerAdmin(user)||user.matrix_origin!=='owner'||!S.uuid(user.id))throw error(403,'נדרשת כניסת מנהל בעל החשבון');
 if(typeof tx!=='function')throw error(503,'לא הוגדרה עסקת מסד נתונים');
 await freshProvisionAccess(request);
 const p=await tx(async q=>{
  // Same lock as MATRIX asset insert/update, ensuring archival and manifest writes serialize.
  await q('select pg_advisory_xact_lock(57392142)');
  const {f,label}=await provisioningAsset(q,id),existing=f.drive_provision;
  if(existing){
   if(!validReservation(existing,id,label))throw error(409,'הזמנת תיקיות אינה תקינה');
   if(existing.state==='complete'){
    if(!mappingMatches(f,existing))throw error(409,'שיוך קיים שונה מההזמנה');
    return existing;
   }
   if(!blankManifest(f))throw error(409,'קיים תיק או מלאי; יצירה חדשה חסומה');
   return existing;
  }
  if(!blankManifest(f))throw error(409,'קיים תיק או מלאי; יצירה חדשה חסומה');
  const response=await api('files/generateIds',{count:String(PROVISION_SECTIONS.length+1),space:'drive',type:'files'},request),ids=(await response.json()).ids;
  const next={version:2,asset:id,state:'reserved',root:ROOT,owner_hash:S.hashToken(OAuth.owner()),label,ids,names:[label,...PROVISION_SECTIONS]};
  if(!validReservation(next,id,label))throw error(503,'Google לא החזיר שלושה מזהים ייחודיים תקינים');
  await W.store(q,'estate_deal_files',{...f,drive_provision:next},user.id);
  return next;
 }); // durable reservation: transaction resolved before first POST
 // Re-read reservation before any write; protects against an incorrect adapter or stale record.
 const current=await provisioningAsset(db,id);
 if(!validReservation(current.f.drive_provision,id,current.label)||JSON.stringify(current.f.drive_provision.ids)!==JSON.stringify(p.ids))throw error(409,'הזמנת תיקיות טרם נשמרה');
 if(p.state==='complete'){
  const f=current.f;
  if(!mappingMatches(f,p))throw error(409,'שיוך קיים שונה מההזמנה');
  // A previously finalized folder must never be silently recreated after deletion.
  for(let i=0;i<p.ids.length;i++)if(!await verifiedProvisionFolder(p.ids[i],i===0?ROOT:p.ids[0],p.names[i],id,String(i),request))throw error(409,'תיקייה שכבר הוקמה אינה זמינה');
  return {status:'PROVISIONED',folder:p.ids[0],...folderMapping(p),reused:true};
 }
 if(!blankManifest(current.f)||current.f.drive_provision.state!=='reserved')throw error(409,'מצב ההזמנה השתנה; יש לרענן');
 for(let i=0;i<p.ids.length;i++){
  const live=await provisioningAsset(db,id);
  if(!blankManifest(live.f)||!validReservation(live.f.drive_provision,id,live.label)||JSON.stringify(live.f.drive_provision.ids)!==JSON.stringify(p.ids)||live.f.drive_provision.state!=='reserved')throw error(409,'מצב ההזמנה השתנה; יש לנסות שוב');
  await ensureProvisionFolder(p.ids[i],i===0?ROOT:p.ids[0],p.names[i],id,String(i),p.label,request);
 }
 await freshProvisionAccess(request);
 for(let i=0;i<p.ids.length;i++)if(!await verifiedProvisionFolder(p.ids[i],i===0?ROOT:p.ids[0],p.names[i],id,String(i),request))throw error(409,'לא התקבל אימות לכל התיקיות');
 return tx(async q=>{
  await q('select pg_advisory_xact_lock(57392142)');
  const {f,label}=await provisioningAsset(q,id),saved=f.drive_provision;
  if(!validReservation(saved,id,label)||JSON.stringify(saved.ids)!==JSON.stringify(p.ids))throw error(409,'ההזמנה השתנתה');
  const mapping=folderMapping(p);
  if(saved.state==='complete'){
   if(!mappingMatches(f,p))throw error(409,'שיוך קיים שונה מההזמנה');
   return {status:'PROVISIONED',folder:p.ids[0],...mapping,reused:true};
  }
  if(!blankManifest(f))throw error(409,'קיים שיוך; לא יידרס');
  await W.store(q,'estate_deal_files',{...f,folder:p.ids[0],...mapping,issue:null,drive_provision:{...saved,state:'complete',verified_at:new Date().toISOString()}},user.id);
  return {status:'PROVISIONED',folder:p.ids[0],...mapping,reused:false};
 });
}
async function privateOriginFolder(fid,parent,kind,request=fetch){
 if(!idOk(fid)||!idOk(parent)||fid===parent||!Object.hasOwn(ORIGIN_NAMES,kind))throw error(409,'מזהה תיקיית מקור לא תקין');
 await ancestry(fid,parent,request);
 const res=await api('files/'+fid,{fields:'id,name,mimeType,parents,trashed,ownedByMe,shared,owners(emailAddress),permissions(type,role,emailAddress),capabilities(canAddChildren),shortcutDetails'},request);
 const m=await res.json(),owner=OAuth.owner();
 if(m.id!==fid||m.name!==ORIGIN_NAMES[kind]||m.mimeType!==folderMime||m.trashed!==false||m.ownedByMe!==true||m.shared!==false||m.shortcutDetails||m.parents?.length!==1||m.parents[0]!==parent||m.capabilities?.canAddChildren!==true||!Array.isArray(m.owners)||m.owners.length!==1||S.email(m.owners[0]?.emailAddress)!==owner||!Array.isArray(m.permissions)||m.permissions.length!==1||m.permissions[0]?.type!=='user'||m.permissions[0]?.role!=='owner'||S.email(m.permissions[0]?.emailAddress)!==owner)throw error(409,'תיקיית המקור אינה תיקייה פרטית מאומתת של בעל החשבון');
 return m;
}
async function mapOriginFolders(db,user,id,body,request=fetch){
 if(!OAuth.ownerAdmin(user)||user.matrix_origin!=='owner'||!S.uuid(user.id))throw error(403,'נדרשת כניסת מנהל בעל החשבון');
 if(!body||body.confirm!==true||Object.keys(body).sort().join(',')!=='confirm,generated,received'||!idOk(body.received)||!idOk(body.generated)||body.received===body.generated)throw error(400,'יש לבחור שני מזהי תיקיות פרטיות שונים ולאשר מיפוי');
 await W.asset(db,id);const f=await W.get(db,'estate_deal_files',id);
 if(!idOk(f?.folder)||f.folder===ROOT)throw error(409,'תיק הנכס אינו רשום');
 await freshProvisionAccess(request);await ancestry(f.folder,ROOT,request);
 const origin_folders={received:body.received,generated:body.generated};
 for(const [kind,fid] of Object.entries(origin_folders)){
  const row=await privateOriginFolder(fid,f.folder,kind,request);
  if(row.mimeType!==folderMime||row.name!==ORIGIN_NAMES[kind]||row.parents?.length!==1||row.parents[0]!==f.folder||row.capabilities?.canAddChildren!==true)throw error(409,'תיקיית המקור אינה יעד מאומת ישיר בתיק הנכס');
 }
 if(f.origin_folders&&JSON.stringify(f.origin_folders)!==JSON.stringify(origin_folders))throw error(409,'מיפוי קיים לא יידרס');
 if(!f.origin_folders)await W.store(db,'estate_deal_files',{...f,origin_folders},user.id);
 return {status:'ORIGIN_FOLDERS_MAPPED',origin_folders,reused:!!f.origin_folders,filesMoved:0};
}
// Owner-selected existing folders: no Google writes, never reuse a foreign asset's mapping.
const adoptionName=s=>typeof s==='string'?s.normalize('NFC').trim().replace(/\s+/g,' '):'';
const stagingName=s=>/^דמו מטריקס – הכנת קליטה \d{4}-\d{2}-\d{2}$/.test(adoptionName(s));
async function privateAdoptionFolder(fid,parent,request){
 const rs=await api('files/'+fid,{fields:'id,name,mimeType,parents,trashed,ownedByMe,shared,owners(emailAddress),permissions(type,role,emailAddress),capabilities(canAddChildren),appProperties,shortcutDetails'},request);
 const m=await rs.json(),owner=OAuth.owner();
 if(m.id!==fid||m.mimeType!==folderMime||m.trashed!==false||m.ownedByMe!==true||m.shared!==false||m.shortcutDetails||m.parents?.length!==1||m.parents[0]!==parent||m.capabilities?.canAddChildren!==true||m.owners?.length!==1||S.email(m.owners[0]?.emailAddress)!==owner||m.permissions?.length!==1||m.permissions[0]?.type!=='user'||m.permissions[0]?.role!=='owner'||S.email(m.permissions[0]?.emailAddress)!==owner)throw error(409,'תיקיית Drive אינה תיקייה פרטית ישירה של בעל החשבון');
 return m;
}
const referencesFolder=(f,ids)=>[f.folder,...Object.values(f.sections||{}),...Object.values(f.origin_folders||{}),...(f.drive_provision?.ids||[]),f.drive_adoption?.folder,f.drive_adoption?.received,f.drive_adoption?.generated].some(x=>ids.includes(x));
async function adoptFolders(db,tx,user,id,b,{request=fetch}={}){
 if(!OAuth.ownerAdmin(user)||user.matrix_origin!=='owner'||!S.uuid(user.id))throw error(403,'נדרשת כניסת מנהל בעל החשבון');
 if(typeof tx!=='function')throw error(503,'לא הוגדרה עסקת מסד נתונים');
 if(!b||b.confirm!==true||Object.keys(b).sort().join(',')!=='confirm,folder,generated,received,staging'||(b.staging!==null&&!idOk(b.staging)))throw error(400,'יש לבחור ולאשר את תיק הנכס ואת שתי המחיצות ב־Google Picker');
 const ids=[b.folder,b.received,b.generated,...(b.staging?[b.staging]:[])];
 if(ids.some(x=>!idOk(x)||x===ROOT||OAuth.forbiddenParents().includes(x))||new Set(ids).size!==ids.length)throw error(400,'מזהי תיקיות אינם תקינים');
 const verify=async r=>{
  // Exact normalized property title, not address guessing. Demo prefix is allowed only under staged parent.
  const title=adoptionName(r.title);
  if(!title||r.created_by!==user.id)throw error(409,'נדרשת רשומת נכס מקומית של בעל החשבון עם כותרת תואמת');
  await freshProvisionAccess(request);
  if(b.staging){
   const stage=await privateAdoptionFolder(b.staging,ROOT,request);
   if(!stagingName(stage.name)||stage.appProperties?.matrixProvisionAsset)throw error(409,'תיקיית הכנת קליטה אינה תואמת את השורש המורשה');
  }
  const folder=await privateAdoptionFolder(b.folder,b.staging||ROOT,request);
  if(![title,...(b.staging?['דמו – '+title]:['MATRIX '+r.reference_code])].includes(adoptionName(folder.name))||folder.appProperties?.matrixProvisionAsset)throw error(409,'שם תיק הנכס אינו תואם לכותרת הכרטיס; לא בוצע שיוך');
  for(const kind of ['received','generated'])await privateOriginFolder(b[kind],b.folder,kind,request);
  return title;
 };
 return tx(async q=>{
  await q('select pg_advisory_xact_lock(57392142)');
  const {r,f}=await provisioningAsset(q,id);
  const previous=f.drive_adoption;
  const same=previous&&previous.folder===b.folder&&previous.received===b.received&&previous.generated===b.generated&&previous.staging===b.staging&&previous.owner_hash===S.hashToken(OAuth.owner())&&previous.asset===id&&f.folder===b.folder&&f.origin_folders?.received===b.received&&f.origin_folders?.generated===b.generated;
  if(f.drive_provision||(!same&&(!blankManifest(f)||previous)))throw error(409,'קיים תיק או הזמנה קודמת; לא יידרסו');
  // All effective mappings, including archived assets; serializes with provision and other manifest writes.
  const bound=await W.effective(q,'estate_deal_files');
  if(bound.some(row=>row.asset_id!==id&&referencesFolder(row,ids)))throw error(409,'אחת התיקיות כבר משויכת לנכס אחר');
  const title=await verify(r);
  if(same){
   if(previous.title!==title)throw error(409,'כותרת הנכס השתנתה; יש לבדוק התאמה');
   return {status:'EXISTING_FOLDER_ADOPTED',folder:b.folder,origin_folders:f.origin_folders,reused:true,filesMoved:0};
  }
  const origin_folders={received:b.received,generated:b.generated};
  const adoption={version:1,asset:id,root:ROOT,staging:b.staging,folder:b.folder,...origin_folders,title,owner_hash:S.hashToken(OAuth.owner()),verified_at:new Date().toISOString()};
  await W.store(q,'estate_deal_files',{...f,folder:b.folder,origin_folders,drive_adoption:adoption,issue:null},user.id);
  return {status:'EXISTING_FOLDER_ADOPTED',folder:b.folder,origin_folders,reused:false,filesMoved:0};
 });
}
async function uploadZero(id,folder,name,html,request=fetch){
 if(!idOk(id)||!idOk(folder)||typeof html!=='string'||Buffer.byteLength(html)>1500000)throw error(400,'קובץ לא תקין');
 // Validate the destination again at the actual write boundary, even on retries.
 const target=await ancestry(folder,ROOT,request);
 if(target.parents?.length!==1)throw error(403,'מיקום יעד הכתיבה אינו מאומת');
 await privateOriginFolder(folder,target.parents[0],'generated',request);
 if(folder===ROOT||target.mimeType!=='application/vnd.google-apps.folder'||target.name!==ORIGIN_NAMES.generated||target.capabilities?.canAddChildren!==true)throw error(403,'יעד הכתיבה אינו תיקיית דוחות אפס מאומתת');
 const crypto=require('node:crypto'),bytes=Buffer.from(html),checksum=crypto.createHash('md5').update(bytes).digest('hex');
 const verify=async()=>{let m;try{m=await metadata(id,request)}catch(e){if(e.status===404)return false;throw e}
 if(m.parents?.length!==1||m.parents[0]!==folder||m.name!==name||m.mimeType!=='text/html'||m.md5Checksum!==checksum)throw error(409,'תוכן או יעד הקובץ אינם תואמים לדוח');return m};
 const existing=await verify();if(existing)return existing;
 const boundary='matrix_'+crypto.randomBytes(18).toString('hex'),part=JSON.stringify({id,name,parents:[folder],mimeType:'text/html'});
 const data=Buffer.concat([Buffer.from('--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+part+'\r\n--'+boundary+'\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n'),bytes,Buffer.from('\r\n--'+boundary+'--\r\n')]);
 const res=await request('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',{method:'POST',headers:{Authorization:'Bearer '+await token(request),'Content-Type':'multipart/related; boundary='+boundary},body:data,redirect:'error',signal:AbortSignal.timeout(20000)});
 if(!res.ok&&res.status!==409)throw error(503,'כתיבה לדרייב נכשלה; הדוח נשמר במטריקס');
 const verified=await verify();if(!verified)throw error(503,'לא התקבל אימות שלמות לקובץ בדרייב');return verified;
}
// Stage-only private PDF transport, bound to current manifest and dedicated owner grant.
async function reportSetScope({q,user,assetId,guard,request=fetch}){
 if(!OAuth.ownerAdmin(user)||user.matrix_origin!=='owner')throw error(403,'נדרשת כניסת בעל החשבון');
 const read=async()=>{await guard();await W.asset(q,assetId);const f=await W.get(q,'estate_deal_files',assetId);if(!idOk(f?.folder)||!idOk(f?.origin_folders?.generated)||f.folder===ROOT||f.folder===f.origin_folders.generated)throw error(409,'תיקיית דוחות לא אומתה');return f};
 const manifest=await read(),assetParent=manifest.folder,destination=manifest.origin_folders.generated;
 const assertMapping=async()=>{const m=await read();if(m.folder!==assetParent||m.origin_folders.generated!==destination)throw error(409,'מיפוי תיקייה השתנה')};
 const authorize=async()=>{await assertMapping();const access=await freshProvisionAccess(request);await ancestry(assetParent,ROOT,request);await privateOriginFolder(destination,assetParent,'generated',request);await guard();return access};
 const verifySelectedArchive=async fid=>{if(!idOk(fid)||fid===destination||fid===assetParent)return false;await authorize();const r=await api('files/'+fid,{fields:'id,name,mimeType,parents,trashed,ownedByMe,shared,owners(emailAddress),permissions(type,role,emailAddress),capabilities(canAddChildren),shortcutDetails'},request);const m=await r.json(),owner=OAuth.owner();return m.id===fid&&m.name==='ישן'&&m.mimeType===folderMime&&m.parents?.length===1&&m.parents[0]===destination&&m.trashed===false&&m.ownedByMe===true&&m.shared===false&&!m.shortcutDetails&&m.capabilities?.canAddChildren===true&&m.owners?.length===1&&S.email(m.owners[0].emailAddress)===owner&&m.permissions?.length===1&&m.permissions[0].type==='user'&&m.permissions[0].role==='owner'&&S.email(m.permissions[0].emailAddress)===owner};
 await authorize();
 return {destination,assetParent,assertMapping,verifySelectedArchive,generateId:async()=>{await authorize();return generateId(request)},transport:d=>require('./report-set-drive-transport.cjs').transport({owner:OAuth.owner(),assetId,reportId:d.reportId,setHash:d.setHash,destination,archive:d.archive,archiveExisting:true,assetParent,authorize,request})};
}
module.exports={reportSetScope,rootStatus,pickerToken,validateSelection,verifyManifest,media,ancestry,metadata,configured,configureStore,clearCache,ROOT,zeroFolder,generateId,uploadZero,provisionFolders,mapOriginFolders,adoptFolders,PROVISION_SECTIONS,ORIGIN_NAMES};
