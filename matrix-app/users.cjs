'use strict';
const M=require('./member-access.cjs'),S=require('./security.cjs'),Zero=require('./zero.cjs'),WA=require('./invite-whatsapp.cjs');
const fail=(status,message)=>Object.assign(Error(message),{status});
const clean=(v,n)=>String(v??'').trim().slice(0,n);
const cols="id,display_name,email,phone,role,enabled,last_login,password_hash is not null as activated,referral,notes,archived_at,features,asset_ids,all_assets";
async function list(db,archive){return (await db("select "+cols+" from matrix_app.users where matrix_origin in ('owner','matrix') and "+(archive?'archived_at is not null':'archived_at is null')+" order by created_at")).rows}
async function catalog(db){return {features:M.features,unavailable:M.unavailable,assets:await Zero.assets(db),wa077Configured:WA.configured()}}
async function save(db,actor,b,id=null){
 const display=clean(b.display_name,100),email=S.email(b.email),phone=clean(b.phone,40),referral=clean(b.referral,1000),notes=clean(b.notes,5000);
 if(!display||!S.validEmail(email))throw fail(400,'שם מלא ואימייל תקין נדרשים');
 const access=M.normalize(b);await M.checkAssets(db,access);
 if(id){const r=await db("update matrix_app.users set display_name=$2,phone=$3,referral=$4,notes=$5,features=$6,asset_ids=$7,all_assets=$8,permissions_configured=true where id=$1 and role='member' and matrix_origin='matrix' and archived_at is null and email=$9 returning id",[id,display,phone,referral,notes,access.features,access.asset_ids,access.all_assets,email]);if(!r.rowCount)throw fail(404,'משתמש מקומי לא נמצא או שלא ניתן לשנות אימייל');await db('delete from matrix_app.sessions where user_id=$1',[id]);await audit(db,actor,id,'user_permissions_updated',{...access});return {id};}
 const token=S.token(),name='member.'+S.token().toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,24);
 const r=await db("insert into matrix_app.users(username,display_name,email,phone,role,invite_hash,invite_until,matrix_origin,referral,notes,features,asset_ids,all_assets,permissions_configured) values($1,$2,$3,$4,'member',$5,now()+interval '24 hours','matrix',$6,$7,$8,$9,$10,true) returning id",[name,display,email,phone,S.hashToken(token),referral,notes,access.features,access.asset_ids,access.all_assets]);id=r.rows[0].id;await audit(db,actor,id,'user_invited',access);return {id,activationFragment:'#activate='+token,recipient:{display_name:display,email,phone}}
}
async function audit(db,actor,id,action,detail={}){await db('insert into matrix_app.audit(user_id,action,detail) values($1,$2,$3::jsonb)',[actor.id,action,JSON.stringify({member_id:id,...detail})])}
async function lifecycle(db,actor,id,action){
 if(!S.uuid(id)||id===actor.id)throw fail(400,'לא ניתן לשנות את חשבון המנהל');
 const u=(await db("select id,enabled,archived_at,display_name,email,phone,password_hash is not null as activated from matrix_app.users where id=$1 and matrix_origin='matrix' and role='member' for update",[id])).rows[0];if(!u)throw fail(404,'משתמש מטריקס לא נמצא');
 let token=null;
 if(action==='archive'){if(u.archived_at)throw fail(409,'המשתמש כבר בארכיון');await db('update matrix_app.users set enabled=false,archived_at=now(),invite_hash=null,invite_until=null where id=$1',[id]);}
 else if(action==='restore'){if(!u.archived_at)throw fail(409,'המשתמש אינו בארכיון');await db('update matrix_app.users set archived_at=null,enabled=false where id=$1',[id]);}
 else if(action==='block'){if(u.archived_at)throw fail(409,'המשתמש נמצא בארכיון');await db('update matrix_app.users set enabled=false,invite_hash=null,invite_until=null where id=$1',[id]);}
 else if(action==='unblock'||action==='invite'){
  if(u.archived_at||action==='invite'&&(!u.enabled||u.activated))throw fail(409,'לא ניתן להפעיל חשבון במצב זה');
  token=u.activated?null:S.token();await db("update matrix_app.users set enabled=true,invite_hash=$2,invite_until=case when $2::text is null then null else now()+interval '24 hours' end where id=$1",[id,token?S.hashToken(token):null]);
 }else throw fail(400,'פעולה לא מוכרת');
 await db('delete from matrix_app.sessions where user_id=$1',[id]);await audit(db,actor,id,'user_'+action);return {ok:true,...(token?{activationFragment:'#activate='+token,id,recipient:{display_name:u.display_name,email:u.email,phone:u.phone}}:{})}
}
module.exports={list,catalog,save,lifecycle};
