'use strict';
const crypto=require('node:crypto'),S=require('./security.cjs'),Origin=require('./canonical-origin.cjs');
const ROOT='1CeU3T1P01Nw8QIMcWJR-JO32u6Oha1wq';
const CALLBACK=Origin.old+'/api/drive/callback';
// Same verified Google owner, entirely separate Cloud client and per-file grant.
// No Drive-wide or Gmail scopes. Existing files require explicit Google Picker selection.
const SCOPES=['openid','https://www.googleapis.com/auth/userinfo.email','https://www.googleapis.com/auth/drive.file'];
const forbiddenParents=()=>String(process.env.MATRIX_DRIVE_FORBIDDEN_PARENT_IDS||'').split(',').map(x=>x.trim()).filter(Boolean);
const validParents=()=>{const p=forbiddenParents();return p.length===2&&new Set(p).size===2&&p.every(id=>/^[a-zA-Z0-9_-]{10,150}$/.test(id)&&id!==ROOT)};
const ACCOUNT_VERSION=4;
const valid=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{43}$/.test(x);
const fail=(status,message)=>Object.assign(Error(message),{status});
const key=()=>Buffer.from(process.env.MATRIX_DRIVE_SEAL_KEY||'','base64url');
const owner=()=>S.email(process.env.MATRIX_DRIVE_OWNER_EMAIL||'');
const account=owner;
const ownerAdmin=user=>user?.role==='admin'&&S.validEmail(owner())&&S.email(user.email)===owner();
const pickerReady=()=>/^\d{6,30}$/.test(process.env.MATRIX_DRIVE_PROJECT_NUMBER||'')&&/^[a-zA-Z0-9_-]{20,100}$/.test(process.env.MATRIX_DRIVE_PICKER_API_KEY||'');
const ready=()=>!!process.env.MATRIX_DRIVE_CLIENT_ID&&!!process.env.MATRIX_DRIVE_CLIENT_SECRET&&S.validEmail(owner())&&validParents()&&key().length===32&&pickerReady();
function validScopes(value){
 const scopes=new Set(String(value||'').trim().split(/\s+/).filter(Boolean).map(s=>s==='email'?'https://www.googleapis.com/auth/userinfo.email':s));
 return scopes.size===SCOPES.length&&SCOPES.every(s=>scopes.has(s));
}
const optsFor=access=>({headers:{Authorization:'Bearer '+access},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
async function inaccessible(r){
 if(r.status===404)return true;
 if(r.status===403){try{const d=await r.json();return (d.error?.errors||[]).some(e=>['insufficientFilePermissions','notFound','appNotAuthorizedToFile'].includes(e.reason))}catch{}}
 return false;
}
async function verifyIdentityAndParents(access,request=fetch){
 if(!ready()||typeof access!=='string'||!access)throw fail(503,'חיבור Google ייעודי לא מוגדר');
 const identityResponse=await request('https://openidconnect.googleapis.com/v1/userinfo',optsFor(access));
 if(!identityResponse.ok)throw fail(403,'לא ניתן לאמת את חשבון Google');
 const identity=await identityResponse.json();
 if(identity.email_verified!==true||S.email(identity.email)!==owner())throw fail(403,'נדרש חשבון Google של בעל תיקיית העסקאות');
 // Probe only metadata IDs. A wide or ambiguous grant is rejected.
 for(const id of forbiddenParents()){
   const u=new URL('https://www.googleapis.com/drive/v3/files/'+id);u.search=new URLSearchParams({fields:'id'});
   const probe=await request(u,optsFor(access));
   if(!await inaccessible(probe))throw fail(403,'הפרדת ההרשאות לא אומתה: נדרשת חסימה לתיקיות BSD מחוץ לעסקאות');
 }
 return true;
}
async function verifyRoot(access,request=fetch){
 const root=new URL('https://www.googleapis.com/drive/v3/files/'+ROOT);
 root.search=new URLSearchParams({fields:'id,mimeType,ownedByMe,shared,trashed,owners(emailAddress),permissions(type,role,emailAddress),capabilities(canAddChildren)'});
 const response=await request(root,optsFor(access));
 if(!response.ok){
   if(await inaccessible(response))return false;
   throw fail(503,'לא ניתן לאמת גישה לתיקיית העסקאות');
 }
 const m=await response.json();
 if(m.id!==ROOT||m.mimeType!=='application/vnd.google-apps.folder'||m.ownedByMe!==true||m.shared!==false||m.trashed!==false||
    !Array.isArray(m.owners)||m.owners.length!==1||S.email(m.owners[0].emailAddress)!==owner()||
    !Array.isArray(m.permissions)||m.permissions.length!==1||m.permissions[0].type!=='user'||m.permissions[0].role!=='owner'||S.email(m.permissions[0].emailAddress)!==owner()||m.capabilities?.canAddChildren!==true)
   throw fail(403,'תיקיית העסקאות חייבת להיות פרטית ובבעלות החשבון המאושר');
 return true;
}
async function verifyIsolation(access,request=fetch){
 await verifyIdentityAndParents(access,request);
 return verifyRoot(access,request);
}
function seal(value){
 const k=key();if(k.length!==32)throw fail(503,'מפתח הצפנה לא הוגדר');
 const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',k,iv);
 const data=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);
 return [iv,cipher.getAuthTag(),data].map(x=>x.toString('base64url')).join('.');
}
function unseal(value){
 const [iv,tag,data,...extra]=String(value).split('.');
 if(!iv||!tag||!data||extra.length||key().length!==32)throw fail(503,'לא ניתן לפתוח הרשאה');
 const d=crypto.createDecipheriv('aes-256-gcm',key(),Buffer.from(iv,'base64url'));d.setAuthTag(Buffer.from(tag,'base64url'));
 return Buffer.concat([d.update(Buffer.from(data,'base64url')),d.final()]).toString('utf8');
}
const nonceCookie=(v,maxAge=600)=>'__Host-matrix-google='+v+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+maxAge;
function browserNonce(req){return (req.headers.cookie||'').match(/(?:^|;\s*)__Host-matrix-google=([a-zA-Z0-9_-]{43})(?:;|$)/)?.[1]||''}
async function begin(db,user,sessionToken,host){
 const callback=Origin.callback(host);
 if(!ready())throw fail(503,'טרם הוגדר לקוח Google OAuth ייעודי');
 if(!ownerAdmin(user)||!valid(sessionToken))throw fail(403,'נדרשת כניסת מנהל');
 const state=S.token(),nonce=S.token(),verifier=S.token(),challenge=crypto.createHash('sha256').update(verifier).digest('base64url');
 await db("insert into matrix_app.drive_oauth_states(state_hash,cookie_hash,session_hash,actor,sealed_verifier,expires_at) values($1,$2,$3,$4,$5,now()+interval '10 minutes')",[S.hashToken(state),S.hashToken(nonce),S.hashToken(sessionToken),user.id,seal(verifier)]);
 const q=new URLSearchParams({client_id:process.env.MATRIX_DRIVE_CLIENT_ID,redirect_uri:callback,response_type:'code',scope:SCOPES.join(' '),access_type:'offline',prompt:'consent',login_hint:account(),include_granted_scopes:'false',state,code_challenge:challenge,code_challenge_method:'S256'});
 return {url:'https://accounts.google.com/o/oauth2/v2/auth?'+q,cookie:nonceCookie(nonce)};
}
async function takeState(db,state,browser){
 if(!valid(state)||!valid(browser))throw fail(403,'בקשת ההרשאה אינה תקפה');
 const r=await db("update matrix_app.drive_oauth_states s set used_at=now() from matrix_app.users u,matrix_app.sessions t where s.state_hash=$1 and s.cookie_hash=$2 and s.used_at is null and s.expires_at>now() and u.id=s.actor and u.enabled and u.role='admin' and lower(btrim(u.email))=$3 and t.user_id=s.actor and t.token_hash=s.session_hash and t.expires_at>now() and t.last_seen>now()-interval '30 minutes' returning s.actor,s.sealed_verifier",[S.hashToken(state),S.hashToken(browser),owner()]);
 if(!r.rowCount)throw fail(403,'ההרשאה פגה או שכבר נוצלה');return r.rows[0];
}
async function finish(db,query,browser,request=fetch,host){
 const callback=Origin.callback(host);
 if(!ready())throw fail(503,'חיבור Google OAuth אינו מוגדר');
 if(query.getAll('state').length!==1||query.getAll('code').length!==1||query.get('error'))throw fail(400,'לא התקבל אישור מגוגל');
 const code=query.get('code');if(!code||code.length>2048)throw fail(400,'קוד אישור לא תקין');
 const row=await takeState(db,query.get('state'),browser);
 const verifier=unseal(row.sealed_verifier);
 const body=new URLSearchParams({code,client_id:process.env.MATRIX_DRIVE_CLIENT_ID,client_secret:process.env.MATRIX_DRIVE_CLIENT_SECRET,redirect_uri:callback,grant_type:'authorization_code',code_verifier:verifier});
 const response=await request('https://oauth2.googleapis.com/token',{method:'POST',body,redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw fail(503,'גוגל לא אישרה את ההרשאה');
 const data=await response.json();
 if(typeof data.refresh_token!=='string'||typeof data.access_token!=='string'||!validScopes(data.scope))throw fail(403,'ההרשאות שניתנו אינן תואמות את חיבור MATRIX הייעודי');
 // The owner must explicitly pick the root after consent. Never persist an
 // unexpected identity, extra scopes or access above the transactions folder.
 await verifyIsolation(data.access_token,request); // false means root still needs Picker selection
 const sealed=seal(JSON.stringify({version:ACCOUNT_VERSION,email:account(),refresh:data.refresh_token}));
 await db("insert into matrix_app.drive_oauth_credentials(sealed_refresh,scope,root_id,authorized_by) values($1,$2,$3,$4)",[sealed,SCOPES.join(' '),ROOT,row.actor]);
 await db("insert into matrix_app.audit(user_id,action,detail) values($1,'matrix_drive_oauth_consented','{}'::jsonb)",[row.actor]);
 return true;
}
async function refreshToken(db){
 if(!ready()||!db)return null;
 const r=await db("select sealed_refresh,scope from matrix_app.drive_oauth_credentials where root_id=$1 order by id desc limit 1",[ROOT]);
 const row=r.rows[0];if(!row||!validScopes(row.scope))return null;
 try{
   const g=JSON.parse(unseal(row.sealed_refresh));
   return g.version===ACCOUNT_VERSION&&g.email===account()&&typeof g.refresh==='string'&&g.refresh?g.refresh:null;
 }catch{return null}
}
module.exports={ROOT,CALLBACK,SCOPES,forbiddenParents,ready,account,owner,ownerAdmin,pickerReady,validScopes,verifyIdentityAndParents,verifyRoot,verifyIsolation,seal,unseal,begin,finish,refreshToken,nonceCookie,browserNonce};
