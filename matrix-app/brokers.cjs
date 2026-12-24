'use strict';
const S=require('./security.cjs');
const fail=(status,message)=>Object.assign(Error(message),{status});
const keys=['first_name','last_name','phone','email','office_name','city','address','referral','notes','license_number','website','specialties'];
const clean=(v,n)=>String(v??'').trim().slice(0,n);
const cols='id,'+keys.join(',')+',created_at,updated_at';
async function list(db){return (await db('select '+cols+' from matrix_app.brokers where source_id is null order by first_name,last_name')).rows}
async function save(db,b,id=null){
 const p=Object.fromEntries(keys.map(k=>[k,clean(b[k],k==='notes'?5000:k==='referral'?1000:254)]));
 p.phone=p.phone.replace(/[^\d+]/g,'').replace(/^\+?972/,'0');p.email=S.email(p.email);
 if(!p.first_name||!p.last_name||!/^\+?\d{9,15}$/.test(p.phone)||p.email&&!S.validEmail(p.email))throw fail(400,'שם פרטי, שם משפחה וטלפון תקין חובה. אם הוזן אימייל, עליו להיות תקין');
 const match=await db("select id from matrix_app.brokers where source_id is null and ($2::uuid is null or id<>$2) and (regexp_replace(phone,'[^0-9]','','g')=$1 or ($3<>'' and lower(email)=$3))",[p.phone.replace(/\D/g,''),id,p.email]);if(match.rowCount)throw fail(409,'מתווך עם הטלפון או האימייל הזה כבר קיים');
 const r= id?await db('update matrix_app.brokers set '+keys.map((k,i)=>k+'=$'+(i+1)).join(',')+',updated_at=now() where id=$'+(keys.length+1)+' and source_id is null returning '+cols,[...keys.map(k=>p[k]),id]):await db('insert into matrix_app.brokers('+keys.join(',')+') values('+keys.map((_,i)=>'$'+(i+1)).join(',')+') returning '+cols,keys.map(k=>p[k]));
 if(!r.rowCount)throw fail(404,'מתווך מקומי לא נמצא');return r.rows[0]
}
module.exports={list,save,keys};
