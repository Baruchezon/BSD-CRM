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
 const r=await api('files/'+id,{fields:'id,name,mimeType,parents,trashed,size,md5Checksum,permissions(type,role),capabilities(canDownload,canAddChildren),shortcutDetails'},request);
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
 const f=await W.get(db,'estate_deal_files',id),child=f?.sections?.[5];
 if(!idOk(f?.folder)||!idOk(child))throw error(409,'תיקיית דוחות שמאי ודוחות אפס אינה רשומה בנכס');
 await ancestry(f.folder,ROOT,request);
 const m=await ancestry(child,f.folder,request);
 if(m.mimeType!=='application/vnd.google-apps.folder'||m.name!=='דוחות שמאי ודוחות אפס'||m.parents?.[0]!==f.folder||m.capabilities?.canAddChildren!==true)throw error(403,'תיקיית דוחות אפס אינה יעד כתיבה מאומת');
 return child;
}
async function generateId(request=fetch){
 const r=await api('files/generateIds',{count:'1',space:'drive',type:'files'},request),d=await r.json();
 if(!idOk(d.ids?.[0]))throw error(503,'לא התקבל מזהה קובץ');return d.ids[0];
}
async function uploadZero(id,folder,name,html,request=fetch){
 if(!idOk(id)||!idOk(folder)||typeof html!=='string'||Buffer.byteLength(html)>1500000)throw error(400,'קובץ לא תקין');
 // Validate the destination again at the actual write boundary, even on retries.
 const target=await ancestry(folder,ROOT,request);
 if(folder===ROOT||target.mimeType!=='application/vnd.google-apps.folder'||target.name!=='דוחות שמאי ודוחות אפס'||target.capabilities?.canAddChildren!==true)throw error(403,'יעד הכתיבה אינו תיקיית דוחות אפס מאומתת');
 const crypto=require('node:crypto'),bytes=Buffer.from(html),checksum=crypto.createHash('md5').update(bytes).digest('hex');
 const verify=async()=>{let m;try{m=await metadata(id,request)}catch(e){if(e.status===404)return false;throw e}
 if(m.parents?.length!==1||m.parents[0]!==folder||m.name!==name||m.mimeType!=='text/html'||m.md5Checksum!==checksum)throw error(409,'תוכן או יעד הקובץ אינם תואמים לדוח');return true};
 if(await verify())return;
 const boundary='matrix_'+crypto.randomBytes(18).toString('hex'),part=JSON.stringify({id,name,parents:[folder],mimeType:'text/html'});
 const data=Buffer.concat([Buffer.from('--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+part+'\r\n--'+boundary+'\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n'),bytes,Buffer.from('\r\n--'+boundary+'--\r\n')]);
 const res=await request('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',{method:'POST',headers:{Authorization:'Bearer '+await token(request),'Content-Type':'multipart/related; boundary='+boundary},body:data,redirect:'error',signal:AbortSignal.timeout(20000)});
 if(!res.ok&&res.status!==409)throw error(503,'כתיבה לדרייב נכשלה; הדוח נשמר במטריקס');
 if(!await verify())throw error(503,'לא התקבל אימות שלמות לקובץ בדרייב');
}
module.exports={rootStatus,pickerToken,validateSelection,media,ancestry,metadata,configured,configureStore,clearCache,ROOT,zeroFolder,generateId,uploadZero};
