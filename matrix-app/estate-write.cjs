'use strict';
const crypto=require('node:crypto');
const S=require('./security.cjs');
const keys={estate_records:'id',estate_visuals:'id',estate_measurements:'id',estate_deal_files:'asset_id',estate_report_jobs:'id',estate_authority_sources:'asset_id'};
const asText=x=>typeof x==='string'?x.trim():'';
function fail(code,message){const e=Error(message);e.code=code;throw e}
const need=(x,m)=>{if(!x)fail('MATRIX_VALIDATION',m)};
const obj=x=>x&&typeof x==='object'&&!Array.isArray(x);
const owns=(v,list)=>obj(v)&&Object.keys(v).every(k=>list.includes(k));
const title=(s,n)=>typeof s==='string'&&s.trim().length>=1&&s.trim().length<=n;
const bounds=(v,a,b)=>Number.isFinite(+v)&&+v>=a&&+v<=b;
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const date=(v)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const kinds=['asset','investor','evidence','scenario','report','task','activity','research'];
const classes={homeType:['flat','garden','penthouse','duplex','villa','cottage','building','other'],land:['plot','farm','reserve','tradeLot','other'],renewal:['evacuation','strengthen','rebuild','other'],retail:['hall','shop','office','offices','mall','showroom','clinic','hotel','restaurant','warehouse','other'],industrial:['factory','workshop','warehouse','logistics','other'],other:['mixed','parking','other']};
const flags={planStage:['unknown','noPlan','prepare','submitted','deposit','objections','approved','effective','rejected','na'],permitStage:['unknown','prePermit','info','applied','conditions','design','fees','issued','rejected','expired','na'],buildStage:['unknown','vacant','existing','demolition','buildingNow','complete','na'],occupancy:['unknown','unoccupied','occupied','na'],formStage:['unknown','awaiting','form4','authorised','finished','na'],origin:['owner','agent','friend','client','developer','web','internal','other']};
async function effective(db,table){
 const key=keys[table]; if(!key)fail('MATRIX_SCOPE','טבלה מחוץ למערכת');
 return (await db("select l.payload from matrix_legacy.rows l where l.table_name=$1 and not exists(select 1 from matrix_app.estate_versions v where v.table_name=$1 and v.row_id::text=l.payload->>$2) union all select latest.payload from (select distinct on (row_id) payload,row_id from matrix_app.estate_versions where table_name=$1 order by row_id,rev desc) latest",[table,key])).rows.map(x=>x.payload)
}
async function get(db,table,id){if(!S.uuid(id))return null;const key=keys[table];if(!key)return null;const local=await db('select payload from matrix_app.estate_versions where table_name=$1 and row_id=$2 order by rev desc limit 1',[table,id]);if(local.rows.length)return local.rows[0].payload;const b=await db('select payload from matrix_legacy.rows where table_name=$1 and payload->>$2=$3 limit 1',[table,key,id]);return b.rows[0]?.payload||null}
async function asset(db,id){const r=await get(db,'estate_records',id);need(r&&r.kind==='asset'&&!r.archived,'נכס מקושר אינו פעיל');return r}
async function store(db,table,row,actor){let id=row[keys[table]];const r=await db('select coalesce(max(rev),0)+1 as rev from matrix_app.estate_versions where table_name=$1 and row_id=$2',[table,id]);await db('insert into matrix_app.estate_versions(table_name,row_id,rev,payload,actor) values($1,$2,$3,$4::jsonb,$5)',[table,id,r.rows[0].rev,JSON.stringify(row),actor]);return row}
async function reference(db){const r=await db("select coalesce(max(n),1000)+1 as n from (select substring(payload->>'reference_code' from '^RE([0-9]+)$')::bigint n from matrix_legacy.rows where table_name='estate_records' union all select substring(payload->>'reference_code' from '^RE([0-9]+)$')::bigint from matrix_app.estate_versions where table_name='estate_records') x");return 'RE'+String(r.rows[0].n)}
async function validateRecord(db,r,old){
 need(kinds.includes(r.kind),'סוג רשומה אינו תקין');need(title(r.title,200),'כותרת חובה');need(obj(r.payload)&&Buffer.byteLength(JSON.stringify(r.payload))<500000,'נתוני הרשומה גדולים מדי או אינם תקינים');
 const p=r.payload;
 if(r.asset_id)await asset(db,r.asset_id);
 if(['evidence','report','research'].includes(r.kind))need(r.asset_id,'נדרש נכס מקושר');
 if(old&&['research','activity','referral','report'].includes(old.kind))fail('MATRIX_IMMUTABLE','רשומה זו אינה ניתנת לשינוי');
 if(r.kind==='evidence'){need(['verified','pending','estimate','missing'].includes(p.grade),'דירוג מקור לא תקין');if(p.grade==='verified')need(asText(p.source)&&asText(String(p.value??''))&&date(p.asof)&&p.asof<=today()&&String(p.checked)==='true','חסרים פרטי אימות')}
 if(['asset','investor'].includes(r.kind)){
 need(asText(p.city)&&classes[p.type]&&(classes[p.type].includes(p.subtype)||(r.kind==='investor'&&!p.subtype)),'סוג נכס או עיר חסרים');
 need(['full','part','partner','combo','lease','longLease','option','rights','shares','swap','other','study'].includes(p.deal),'סוג עסקה לא תקין');
 }
 if(r.kind==='asset'){
 for(const [k,list] of Object.entries(flags))need(list.includes(p[k]),'נדרש סטטוס או מקור עסקה: '+k);
 if(p.origin==='agent'){need(S.uuid(p.agentId),'יש לבחור מתווך');const available=await db("select 1 from matrix_app.brokers where id=$1::uuid or source_id=$1::uuid union all select 1 from matrix_legacy.rows where table_name='brokers' and payload->>'id'=$1::text and payload->>'broker_scope' in ('estate','both')",[p.agentId]);need(available.rows.length,'מתווך אינו רשום')}
 if(!['owner','agent','internal'].includes(p.origin))need(asText(p.referrer),'יש להזין מקור עסקה');
 if(p.origin==='owner'||String(p.unidentified)!=='true')need(asText(p.ownerName),'פרטי בעל נכס חסרים');
 if(p.deal!=='study')need(asText(p.terms),'תנאי עסקה חסרים');
 if(String(p.offered)==='true')need(p.deal!=='study'&&Number(p[p.deal==='lease'?'rent':'price'])>0,'יש להזין מחיר');
 }
 if(r.kind==='investor')need(['private','company'].includes(p.buyerKind)&&asText(p.areas)&&Number(p.budget)>0&&Number(p.minBudget||0)<=Number(p.budget)&&p.deal!=='study','פרטי משקיע חסרים');
 if(r.kind==='activity'){const buyer=await get(db,'estate_records',p.investorId);need(buyer?.kind==='investor'&&!buyer.archived&&['mail','call','wa','meeting','delivery'].includes(p.event)&&date(p.date)&&p.date<=today(),'פעילות אינה תקינה');if(p.event==='delivery')need(r.asset_id&&['mail','wa','other'].includes(p.channel)&&String(p.confirmed)==='true','יש לאשר מסירת חומר')}
}
function makeRecord(user,kind,name,payload,asset_id,now,reference_code=null){return {id:crypto.randomUUID(),kind,title:name.trim(),payload,asset_id:asset_id||null,archived:false,created_by:user.id,updated_by:user.id,created_at:now,updated_at:now,rev:1,reference_code}}
async function write(db,user,b,projectRow){
 need(user?.role==='admin','אין הרשאה');
 const t=b.table,op=b.operation,v=b.values,now=new Date().toISOString();
 need(['estate_records','estate_visuals','estate_measurements'].includes(t)&&['insert','update'].includes(op),'פעולה אינה נתמכת');
 need(obj(v),'בקשה לא תקינה');
 let r,old;
 if(t==='estate_records'){
  if(op==='update'){
   need(owns(v,['title','payload','archived']),'שדות עדכון אינם תקינים');
   const fs=Array.isArray(b.filters)?b.filters:[];const id=fs.find(f=>f.op==='eq'&&f.column==='id')?.value,rev=fs.find(f=>f.op==='eq'&&f.column==='rev')?.value;
   need(S.uuid(id)&&Number.isInteger(+rev)&&fs.length===2,'נדרשת גרסת רשומה לעדכון');old=await get(db,t,id);if(!old||old.rev!==+rev)fail('PGRST116','הרשומה השתנתה. רענן לפני שמירה');
   r={...old,...v,rev:old.rev+1,updated_at:now,updated_by:user.id};if(v.archived!==undefined)need(typeof v.archived==='boolean','סטטוס ארכיון לא תקין');await validateRecord(db,r,old);
  }else{
   need(owns(v,['kind','title','payload','asset_id'])&&title(v.title,200)&&obj(v.payload),'פרטי רשומה חסרים');
   r=makeRecord(user,v.kind,v.title,v.payload,v.asset_id,now,v.kind==='asset'?await reference(db):null);await validateRecord(db,r);
  }
  await store(db,t,r,user.id);
  if(r.kind==='asset'){
   const p=r.payload,q=old?.payload||{},changed=keys=>!old||keys.some(k=>String(p[k]??'')!==String(q[k]??''));
   if(changed(['origin','agentId','referrer','refPhone','refDate'])){let referral=makeRecord(user,'referral',r.title,{origin:p.origin,agentId:p.agentId,referrer:p.referrer,refPhone:p.refPhone,refDate:p.refDate,ownerName:p.origin==='owner'?p.ownerName:null},r.id,now);await store(db,t,referral,user.id)}
   if(changed(['market','city','street','house','block','parcel'])){const research=makeRecord(user,'research',r.title,{state:'queued',revision:r.rev,entries:[],issues:[],intake:Object.fromEntries(['block','parcel','planStage','permitStage','usage','capacity'].map(k=>[k,p[k]??null]))},r.id,now);await store(db,t,research,user.id)}
   if(!old)await store(db,'estate_deal_files',{asset_id:r.id,folder:null,sections:{},inventory:[],last_scan:null,issue:'check_connection',attempts:0,lease:null,due:now,archive_status:null},user.id);
  }
 }else if(t==='estate_visuals'){
  need(op==='insert'&&owns(v,['asset_id','title','category','sheet','source','url','issued','status','image','seq']),'העלאת שרטוט אינה תקינה');
  await asset(db,v.asset_id);need(title(v.title,180)&&title(v.source,450)&&String(v.sheet||'').length<=180,'נדרשים שם שרטוט ומקור');
  need(['floor','site','front','section','illustration','render','satellite','photo','other','map'].includes(v.category)&&['published','proposal','plan','render','photo','other'].includes(v.status),'סוג שרטוט אינו תקין');
  need(!v.url||(typeof v.url==='string'&&v.url.startsWith('https://')&&v.url.length<2000),'קישור אינו תקין');need(!v.issued||date(v.issued),'תאריך שרטוט אינו תקין');
  need(typeof v.image==='string'&&v.image.length<1200000&&/^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/]+=*$/.test(v.image),'תמונה אינה תקינה');
  const duplicate=(await effective(db,t)).some(x=>x.asset_id===v.asset_id&&x.title===v.title&&x.source===v.source&&String(x.sheet||'')===String(v.sheet||''));need(!duplicate,'השרטוט כבר רשום');
  r={...v,sheet:v.sheet||'',url:v.url||null,issued:v.issued||null,seq:Number.isInteger(v.seq)?v.seq:100,id:crypto.randomUUID(),created_by:user.id,created_at:now};await store(db,t,r,user.id);
 }else{
  need(op==='insert'&&owns(v,['visual_id','label','mode','width','height','calibration','metres','points']),'מדידה אינה תקינה');
  const drawing=await get(db,'estate_visuals',v.visual_id);need(drawing&&['site','floor','section','front','illustration'].includes(drawing.category)&&!['render','photo'].includes(drawing.status),'השרטוט אינו מיועד למדידה');await asset(db,drawing.asset_id);
  need(title(v.label,96)&&['area','length'].includes(v.mode)&&Number.isInteger(v.width)&&Number.isInteger(v.height)&&bounds(v.width,1,65000)&&bounds(v.height,1,65000)&&bounds(v.metres,.0001,1000000),'פרטי מדידה לא תקינים');
  const point=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&p[0]>=0&&p[0]<=v.width&&p[1]>=0&&p[1]<=v.height;need(Array.isArray(v.calibration)&&v.calibration.length===2&&v.calibration.every(point)&&JSON.stringify(v.calibration[0])!==JSON.stringify(v.calibration[1]),'כיול אינו תקין');
  need(Array.isArray(v.points)&&v.points.every(point)&&(v.mode==='length'?v.points.length===2:v.points.length>=3&&v.points.length<=256),'נקודות מדידה לא תקינות');
  r={...v,id:crypto.randomUUID(),created_at:now,created_by:user.id};await store(db,t,r,user.id);
 }
 await db('insert into matrix_app.audit(user_id,asset_id,action,detail) values($1,$2,$3,$4::jsonb)',[user.id,t==='estate_records'?(r.kind==='asset'?r.id:r.asset_id):t==='estate_visuals'?r.asset_id:null,t+'.'+op,JSON.stringify({record:r.id})]);
 return {data:b.single?projectRow(r,b.select):[projectRow(r,b.select)],error:null};
}
module.exports={effective,get,write,validateRecord,store,keys,asset};
