'use strict';
const S=require('./security.cjs'),crypto=require('node:crypto');
const SOURCE='https://zcdlegcvfirwzitfxjcs.supabase.co',ORIGIN='https://baruchezon.github.io';
const enabled=()=>process.env.MATRIX_SSO_ENABLED==='true'&&!!process.env.MATRIX_CONNECT360_PUBLIC_KEY;
const error=(status,message)=>Object.assign(Error(message),{status});
const challenge=v=>crypto.createHash('sha256').update(v).digest('base64url');
const valid=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{43}$/.test(v);
async function identity(token,request=fetch,key=process.env.MATRIX_CONNECT360_PUBLIC_KEY){
 if(!key||typeof token!=='string'||token.length>8000||!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token))throw error(403,'אימות קונקט 360 נדרש');
 const opts={headers:{apikey:key,Authorization:'Bearer '+token},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)};
 const u=await request(SOURCE+'/auth/v1/user',opts);if(!u.ok)throw error(403,'התחברות קונקט 360 אינה תקפה');
 const user=await u.json();if(!S.uuid(user.id)||!user.email_confirmed_at)throw error(403,'משתמש לא מאומת');
 const access=await request(SOURCE+'/rest/v1/rpc/estate_access',{...opts,method:'POST',body:'{}',headers:{...opts.headers,'Content-Type':'application/json'}});
 if(!access.ok||await access.json()!=='admin')throw error(403,'אין הרשאת מנהל נדל״ן');
 return user.id;
}
async function issue(db,b,origin,verify=identity){
 if(!enabled()||origin!==ORIGIN)throw error(403,'הכניסה האוטומטית טרם הופעלה');
 if(!valid(b.challenge))throw error(400,'בקשת כניסה לא תקינה');
 const uid=await verify(b.access_token);
 const r=await db("select l.matrix_user from matrix_app.sso_links l join matrix_app.users u on u.id=l.matrix_user where l.source_user=$1 and l.enabled and u.enabled and u.role='admin' and u.matrix_origin='owner' and u.archived_at is null",[uid]);
 if(!r.rowCount)throw error(403,'לא הוגדר חשבון מקושר');
 const ticket=S.token();
 await db("insert into matrix_app.sso_tickets(ticket_hash,matrix_user,source_user,challenge,expires_at) values($1,$2,$3,$4,now()+interval '60 seconds')",[S.hashToken(ticket),r.rows[0].matrix_user,uid,b.challenge]);
 return {ticket};
}
async function exchange(db,b,origin){
 if(!enabled()||origin!==ORIGIN||!valid(b.ticket)||!valid(b.verifier))throw error(403,'כרטיס כניסה אינו תקף');
 const r=await db("update matrix_app.sso_tickets t set used_at=now() from matrix_app.sso_links l,matrix_app.users u where t.ticket_hash=$1 and t.challenge=$2 and t.used_at is null and t.expires_at>now() and l.source_user=t.source_user and l.matrix_user=t.matrix_user and l.enabled and u.id=t.matrix_user and u.enabled and u.role='admin' and u.matrix_origin='owner' and u.archived_at is null returning t.matrix_user",[S.hashToken(b.ticket),challenge(b.verifier)]);
 if(!r.rowCount)throw error(403,'כרטיס פג תוקף או שכבר נוצל');
 const token=S.token(),id=r.rows[0].matrix_user;
 await db("insert into matrix_app.sessions(token_hash,user_id,expires_at) values($1,$2,now()+interval '8 hours')",[S.hashToken(token),id]);
 await db("update matrix_app.users set last_login=now() where id=$1",[id]);
 await db("insert into matrix_app.audit(user_id,action,detail) values($1,'connect360_sso','{}'::jsonb)",[id]);
 return token;
}
module.exports={enabled,identity,issue,exchange,challenge,ORIGIN};
