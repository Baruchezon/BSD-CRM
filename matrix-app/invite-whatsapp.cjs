'use strict';
const S=require('./security.cjs');
const fail=(status,message)=>Object.assign(Error(message),{status});
function e164(v){let n=String(v||'').trim().replace(/[^\d+]/g,'');if(n.startsWith('00'))n=n.slice(2);else if(n.startsWith('+'))n=n.slice(1);else if(n.startsWith('0'))n='972'+n.slice(1);return /^([1-9]\d{8,14})$/.test(n)?n:null}
function configured(){return /^\d{6,20}$/.test(process.env.MATRIX_WA077_PHONE_ID||'')&&!!process.env.MATRIX_WA077_TOKEN&&/^[a-z0-9_]{1,100}$/.test(process.env.MATRIX_WA077_INVITE_TEMPLATE||'')}
async function send(db,actor,id,b,request=fetch){
 if(!configured())throw fail(503,'טרם הוגדר חיבור עצמאי לקו 077');
 if(!S.uuid(id)||typeof b.token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(b.token)||b.consent!==true)throw fail(400,'נדרשת הזמנה תקפה ואישור הנמען לקבל הודעה');
 const u=(await db("select display_name,email,phone from matrix_app.users where id=$1 and matrix_origin='matrix' and role='member' and enabled and archived_at is null and password_hash is null and invite_hash=$2 and invite_until>now()",[id,S.hashToken(b.token)])).rows[0];
 if(!u)throw fail(404,'קישור ההפעלה אינו תקף');
 const to=e164(u.phone);if(!to)throw fail(400,'יש לעדכן מספר טלפון תקין בכרטיס המשתמש');
 const content={messaging_product:'whatsapp',to,type:'template',template:{name:process.env.MATRIX_WA077_INVITE_TEMPLATE,language:{code:'he'},components:[{type:'body',parameters:[{type:'text',text:u.display_name},{type:'text',text:u.email}]},{type:'button',sub_type:'url',index:'0',parameters:[{type:'text',text:b.token}]}]}};
 let response;
 try{response=await request('https://graph.facebook.com/v23.0/'+process.env.MATRIX_WA077_PHONE_ID+'/messages',{method:'POST',headers:{Authorization:'Bearer '+process.env.MATRIX_WA077_TOKEN,'Content-Type':'application/json'},body:JSON.stringify(content),redirect:'error',signal:AbortSignal.timeout(15000)});}catch{throw fail(503,'ספק וואטסאפ לא השיב. אין לשלוח שוב לפני בדיקת המצב')}
 if(!response.ok)throw fail(502,'ספק וואטסאפ דחה את ההודעה; בדוק את ההרשאה והתבנית');
 const result=await response.json(),messageId=result.messages?.[0]?.id;
 if(typeof messageId!=='string'||messageId.length>300)throw fail(502,'לא התקבל אישור קבלה מספק וואטסאפ');
 await db('insert into matrix_app.audit(user_id,action,detail) values($1,$2,$3::jsonb)',[actor.id,'invite_wa077_accepted',JSON.stringify({member_id:id,provider_message_id:messageId})]);return {accepted:true};
}
module.exports={e164,configured,send};
