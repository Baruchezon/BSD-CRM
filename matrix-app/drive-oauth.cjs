'use strict';
const crypto=require('node:crypto'),S=require('./security.cjs');
const ROOT='1CeU3T1P01Nw8QIMcWJR-JO32u6Oha1wq';
const CALLBACK='https://matrix-bsd.onrender.com/api/drive/callback';
const SCOPES=['https://www.googleapis.com/auth/drive.readonly','https://www.googleapis.com/auth/drive.file'];
const valid=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{43}$/.test(x);
const fail=(status,message)=>Object.assign(Error(message),{status});
const key=()=>Buffer.from(process.env.MATRIX_DRIVE_SEAL_KEY||'','base64url');
const ready=()=>!!process.env.MATRIX_DRIVE_CLIENT_ID&&!!process.env.MATRIX_DRIVE_CLIENT_SECRET&&key().length===32;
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
async function begin(db,user,sessionToken){
 if(!ready())throw fail(503,'טרם הוגדר לקוח Google OAuth ייעודי');
 if(user?.role!=='admin'||!valid(sessionToken))throw fail(403,'נדרשת כניסת מנהל');
 const state=S.token(),nonce=S.token(),verifier=S.token(),challenge=crypto.createHash('sha256').update(verifier).digest('base64url');
 await db("insert into matrix_app.drive_oauth_states(state_hash,cookie_hash,session_hash,actor,sealed_verifier,expires_at) values($1,$2,$3,$4,$5,now()+interval '10 minutes')",[S.hashToken(state),S.hashToken(nonce),S.hashToken(sessionToken),user.id,seal(verifier)]);
 const q=new URLSearchParams({client_id:process.env.MATRIX_DRIVE_CLIENT_ID,redirect_uri:CALLBACK,response_type:'code',scope:SCOPES.join(' '),access_type:'offline',prompt:'consent select_account',state,code_challenge:challenge,code_challenge_method:'S256'});
 return {url:'https://accounts.google.com/o/oauth2/v2/auth?'+q,cookie:nonceCookie(nonce)};
}
async function takeState(db,state,browser){
 if(!valid(state)||!valid(browser))throw fail(403,'בקשת ההרשאה אינה תקפה');
 const r=await db("update matrix_app.drive_oauth_states s set used_at=now() from matrix_app.users u,matrix_app.sessions t where s.state_hash=$1 and s.cookie_hash=$2 and s.used_at is null and s.expires_at>now() and u.id=s.actor and u.enabled and u.role='admin' and t.user_id=s.actor and t.token_hash=s.session_hash and t.expires_at>now() and t.last_seen>now()-interval '30 minutes' returning s.actor,s.sealed_verifier",[S.hashToken(state),S.hashToken(browser)]);
 if(!r.rowCount)throw fail(403,'ההרשאה פגה או שכבר נוצלה');return r.rows[0];
}
async function finish(db,query,browser,request=fetch){
 if(!ready())throw fail(503,'חיבור Google OAuth אינו מוגדר');
 if(query.getAll('state').length!==1||query.getAll('code').length!==1||query.get('error'))throw fail(400,'לא התקבל אישור מגוגל');
 const code=query.get('code');if(!code||code.length>2048)throw fail(400,'קוד אישור לא תקין');
 const row=await takeState(db,query.get('state'),browser);
 const verifier=unseal(row.sealed_verifier);
 const body=new URLSearchParams({code,client_id:process.env.MATRIX_DRIVE_CLIENT_ID,client_secret:process.env.MATRIX_DRIVE_CLIENT_SECRET,redirect_uri:CALLBACK,grant_type:'authorization_code',code_verifier:verifier});
 const response=await request('https://oauth2.googleapis.com/token',{method:'POST',body,redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw fail(503,'גוגל לא אישרה את ההרשאה');
 const data=await response.json(),scopes=String(data.scope||'').split(' ');
 if(typeof data.refresh_token!=='string'||typeof data.access_token!=='string'||!SCOPES.every(s=>scopes.includes(s)))throw fail(403,'נדרשות שתי ההרשאות שהוצגו במסך האישור');
 const root=new URL('https://www.googleapis.com/drive/v3/files/'+ROOT);root.search=new URLSearchParams({fields:'id,mimeType,ownedByMe,shared,trashed,capabilities(canAddChildren)'});
 const rootResponse=await request(root,{headers:{Authorization:'Bearer '+data.access_token},redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!rootResponse.ok)throw fail(403,'החשבון שנבחר אינו יכול לגשת לתיקיית עסקאות BSD');
 const m=await rootResponse.json();
 if(m.id!==ROOT||m.mimeType!=='application/vnd.google-apps.folder'||m.ownedByMe!==true||m.shared!==false||m.trashed!==false)throw fail(403,'יש לבחור בחשבון הבעלים של תיקיית העסקאות הפרטית');
 await db("insert into matrix_app.drive_oauth_credentials(sealed_refresh,scope,root_id,authorized_by) values($1,$2,$3,$4)",[seal(data.refresh_token),SCOPES.join(' '),ROOT,row.actor]);
 await db("insert into matrix_app.audit(user_id,action,detail) values($1,'matrix_drive_oauth_connected','{}'::jsonb)",[row.actor]);
 return true;
}
async function refreshToken(db){if(!ready()||!db)return null;const r=await db("select sealed_refresh from matrix_app.drive_oauth_credentials where root_id=$1 order by id desc limit 1",[ROOT]);return r.rows.length?unseal(r.rows[0].sealed_refresh):null}
module.exports={ROOT,CALLBACK,SCOPES,ready,seal,unseal,begin,finish,refreshToken,nonceCookie,browserNonce};
