'use strict';
const S=require('./security.cjs'),W=require('./estate-write.cjs');
const features=[
 ['view','צפייה בכרטיסי נכסים שנבחרו'],
 ['edit','עריכת שם, מחיר והערות נכס'],
 ['zero_calculate','חישוב והכנת טיוטת דוח אפס'],
 ['zero_view','צפייה בדוחות אפס שמורים'],
 ['zero_save','הפקה ושמירת דוח אפס', ['zero_calculate','zero_view']],
 ['zero_drive','שמירת דוח אפס בדרייב',['zero_view']],
 ['authority','בדיקת נכס מול רשויות ומקורות רשמיים'],
 ['registers','בדיקת מאגרים ורישומים'],
 ['report_view','צפייה בדוחות נכס מקומיים'],
 ['report_generate','הפקת דוחות נכס כלליים ללא התאמת משקיעים',['report_view']],
 ['download','הורדת מסמכים מתיק הנכס'],
];
const unavailable=['העלאת מסמכים','ניהול מתווכים ומשקיעים','יצירת נכסים','מחיקת נכסים','ניהול משתמשים','התאמות משקיעים והפקת דוחות המכילים פרטי משקיעים','עריכת שרטוטים'];
const fail=(status,message)=>Object.assign(Error(message),{status});
function normalize(b){
 if(!Array.isArray(b.features)||new Set(b.features).size!==b.features.length||b.features.some(k=>!features.some(f=>f[0]===k)))throw fail(400,'הרשאות לא תקינות');
 if(!Array.isArray(b.asset_ids)||new Set(b.asset_ids).size!==b.asset_ids.length||b.asset_ids.length>500||b.asset_ids.some(x=>!S.uuid(x))||typeof b.all_assets!=='boolean')throw fail(400,'יש לבחור היקף נכסים');
 if(b.features.some(k=>k!=='view')&&!b.features.includes('view'))throw fail(400,'לשימוש בתכונות יש לאשר גם צפייה');
 for(const [k,_,deps=[]] of features)if(b.features.includes(k)&&deps.some(d=>!b.features.includes(d)))throw fail(400,'יש לסמן גם את הרשאות התלות');
 if(b.features.length&&!b.all_assets&&!b.asset_ids.length)throw fail(400,'יש לבחור לפחות נכס אחד');
 return {features:b.features,asset_ids:b.all_assets?[]:b.asset_ids,all_assets:b.all_assets};
}
const scope=(u,id)=>S.userAllowed(u)&&(u.role==='admin'||u.all_assets===true||Array.isArray(u.asset_ids)&&u.asset_ids.includes(id));
const allows=(u,id,f)=>scope(u,id)&&(u.role==='admin'||Array.isArray(u.features)&&u.features.includes('view')&&u.features.includes(f));
const has=(u,f)=>S.userAllowed(u)&&(u.role==='admin'||u.features?.includes('view')&&u.features?.includes(f));
async function checkAssets(db,access){if(access.all_assets||!access.asset_ids.length)return;const ids=new Set((await W.effective(db,'estate_records')).filter(x=>x.kind==='asset'&&!x.archived).map(x=>x.id));if(access.asset_ids.some(x=>!ids.has(x)))throw fail(400,'נכס שנבחר אינו פעיל');}
function project(a){const p=a.payload||{};return {id:a.id,title:a.title,reference_code:a.reference_code,rev:a.rev,city:p.city,street:p.street,house:p.house,category:p.type,price:p.price,block:p.block,parcel:p.parcel,notes:p.notes};}
async function list(db,u){return (await W.effective(db,'estate_records')).filter(a=>a.kind==='asset'&&!a.archived&&allows(u,a.id,'view')).map(project)}
async function detail(db,id){const a=await W.get(db,'estate_records',id);if(!a||a.kind!=='asset'||a.archived)throw fail(404,'נכס פעיל לא נמצא');return project(a)}
async function patch(db,u,id,b){if(!allows(u,id,'edit'))throw fail(403,'אין הרשאה');const a=await W.get(db,'estate_records',id);if(!a||a.kind!=='asset'||a.archived)throw fail(404,'נכס פעיל לא נמצא');if(!Number.isInteger(b.rev)||b.rev!==a.rev)throw fail(409,'כרטיס הנכס השתנה. יש לרענן');if(Object.keys(b).some(k=>!['rev','title','price','notes'].includes(k)))throw fail(400,'שדה שאינו מורשה');const title=String(b.title??a.title).trim(),p={...a.payload};if(!title||title.length>200)throw fail(400,'שם נכס אינו תקין');if(b.price!==undefined){let x=String(b.price).trim();if(x!==''&&(!/^\d{1,14}(?:\.\d{1,2})?$/.test(x)||!(+x>=0)))throw fail(400,'מחיר אינו תקין');p.price=x;}if(b.notes!==undefined){if(typeof b.notes!=='string'||b.notes.length>10000)throw fail(400,'הערות אינן תקינות');p.notes=b.notes;}const r={...a,title,payload:p,rev:a.rev+1,updated_by:u.id,updated_at:new Date().toISOString()};await W.validateRecord(db,r,a);await W.store(db,'estate_records',r,u.id);await db('insert into matrix_app.audit(user_id,asset_id,action,detail) values($1,$2,$3,$4::jsonb)',[u.id,id,'member_asset_edit',JSON.stringify({fields:Object.keys(b).filter(k=>k!=='rev')})]);return project(r)}
module.exports={features,unavailable,normalize,scope,allows,has,checkAssets,project,list,detail,patch};
