'use strict';
// Dedicated OAuth account, with access to BSD real-estate deals only. No Connect360 refresh token.
const S=require('./security.cjs'),W=require('./estate-write.cjs'),OAuth=require('./drive-oauth.cjs');
const ROOT=OAuth.ROOT;
const idOk=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{10,150}$/.test(x);
const error=(status,message)=>Object.assign(Error(message),{status});
let storeDb;
const configureStore=db=>{storeDb=db};
const configured=()=>OAuth.ready()&&!!storeDb;
const clearCache=()=>{cached=null;};
let cached,pending;
async function token(request=fetch){
 if(!configured())throw error(503,'נדרשת הרשאת Google Drive ייעודית');
 if(cached&&cached.until>Date.now()+60000)return cached.value;
 if(!pending)pending=(async()=>{
   const refresh=await OAuth.refreshToken(storeDb);if(!refresh)throw error(503,'נדרשת הרשאת Google Drive ייעודית');
   const body=new URLSearchParams({client_id:process.env.MATRIX_DRIVE_CLIENT_ID,client_secret:process.env.MATRIX_DRIVE_CLIENT_SECRET,refresh_token:refresh,grant_type:'refresh_token'});
   const r=await request('https://oauth2.googleapis.com/token',{method:'POST',body,redirect:'error',signal:AbortSignal.timeout(12000)});
   if(!r.ok)throw error(503,'הרשאת גוגל אינה זמינה');
   const d=await r.json();if(typeof d.access_token!=='string'||!Number.isFinite(d.expires_in))throw error(503,'תשובת אימות לא תקינה');
   cached={value:d.access_token,until:Date.now()+Math.min(3600,d.expires_in)*1000};return cached.value;
 })().finally(()=>pending=null);
 return pending;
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
 if(!configured())return {status:'DRIVE_AUTH_REQUIRED',checked_at:new Date().toISOString()};
 try{if(!await OAuth.refreshToken(storeDb))return {status:'DRIVE_AUTH_REQUIRED',checked_at:new Date().toISOString()};const m=await metadata(ROOT,request);if(m.mimeType!=='application/vnd.google-apps.folder')throw Error();return {status:'DRIVE_CONNECTED',checked_at:new Date().toISOString()}}catch{return {status:'DRIVE_UNAVAILABLE',checked_at:new Date().toISOString()}}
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
module.exports={rootStatus,media,ancestry,metadata,configured,configureStore,clearCache,ROOT};
