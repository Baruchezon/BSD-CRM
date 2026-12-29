'use strict';
const http=require('node:http'), fs=require('node:fs/promises'),path=require('node:path');
const {Pool}=require('pg'), S=require('./security.cjs'), V=require('./version.cjs'), Legacy=require('./legacy.cjs'), W=require('./estate-write.cjs'), I=require('./integrations.cjs'), Drive=require('./drive.cjs'), SSO=require('./sso.cjs'), DriveOAuth=require('./drive-oauth.cjs'), Zero=require('./zero.cjs'), M=require('./member-access.cjs'), Users=require('./users.cjs'), Brokers=require('./brokers.cjs'),WA=require('./invite-whatsapp.cjs');
if(!process.env.DATABASE_URL)throw Error('DATABASE_URL required');
const pool=new Pool({connectionString:process.env.DATABASE_URL, max:4, connectionTimeoutMillis:10000, idleTimeoutMillis:10000, statement_timeout:10000});
const db=(q,a=[])=>pool.query(q,a);
const ZeroRequest=require('./zero-request.cjs');
Drive.configureStore(db);
let release=null;
async function registerRelease(){
 const commit=process.env.RENDER_GIT_COMMIT; if(!/^[0-9a-f]{40}$/i.test(commit||''))throw Error('Missing release commit');
 const c=await pool.connect();try{await c.query('BEGIN');await c.query('select pg_advisory_xact_lock(57392141)');
 const found=await c.query('select release_day::text,minor from matrix_app.release_log where commit_sha=$1',[commit]);
 if(found.rowCount)release=found.rows[0];else{const day=V.businessDay();const r=await c.query('select max(minor) as last from matrix_app.release_log where release_day=$1::date',[day]);const minor=V.nextMinor(day,r.rows[0].last);await c.query('insert into matrix_app.release_log(commit_sha,release_day,minor) values($1,$2::date,$3)',[commit,day,minor]);release={release_day:day,minor}}
 await c.query('COMMIT');
 }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e}finally{c.release()}
}
const versionNow=()=>V.displayVersion(release?.release_day,release?.minor??0);
function deny(status,message){const e=Error(message);e.status=status;throw e}
function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data))}
function clean(v,n=300){return String(v??'').trim().slice(0,n)}
const audit=async(u,action,asset=null,detail={})=>db('INSERT INTO matrix_app.audit(user_id,asset_id,action,detail) VALUES($1,$2,$3,$4)',[u?.id||null,asset,action,JSON.stringify(detail)]);
async function body(req,limit=32768){if(!String(req.headers['content-type']||'').includes('application/json'))deny(415,'JSON required');let buffers=[],size=0;for await(const b of req){size+=b.length;if(size>limit)deny(413,'Too large');buffers.push(b)}try{let x=JSON.parse(Buffer.concat(buffers));if(!x||Array.isArray(x)||typeof x!=='object')throw Error();return x}catch{deny(400,'Invalid JSON')}}
function cookie(req){return (req.headers.cookie||'').match(/(?:^|;\s*)__Host-matrix=([a-zA-Z0-9_-]{43})(?:;|$)/)?.[1]||''}
async function session(req){const t=cookie(req);if(!t)return null;const r=await db('select u.id,u.username,u.email,u.display_name,u.role,u.enabled,u.matrix_origin,u.permissions_configured,u.archived_at,u.features,u.asset_ids,u.all_assets,s.created_at,s.last_seen from matrix_app.sessions s join matrix_app.users u on u.id=s.user_id where s.token_hash=$1 and s.expires_at>now() and s.last_seen>now()-interval \'30 minutes\'',[S.hashToken(t)]);const u=r.rows[0];if(!S.userAllowed(u))return null;await db('update matrix_app.sessions set last_seen=now() where token_hash=$1',[S.hashToken(t)]);return u}
async function requireUser(req){const u=await session(req);if(!u)deny(401,'נדרשת התחברות');return u}
function admin(u){if(u.role!=='admin')deny(403,'אין הרשאה')}
async function permitted(u,id,action){if(!S.uuid(id))deny(400,'מזהה לא תקין');if(u.role==='admin')return;const r=await db('select 1 from matrix_app.grants where user_id=$1 and asset_id=$2 and action=$3',[u.id,id,action]);if(!r.rowCount){await audit(u,'access_denied',id,{action});deny(403,'אין הרשאה לנכס')}}
async function rate(key,max=8){const r=await db("insert into matrix_app.login_attempts(key,attempts,window_start) values($1,1,now()) on conflict(key) do update set attempts=case when matrix_app.login_attempts.window_start<now()-interval '15 minutes' then 1 else matrix_app.login_attempts.attempts+1 end,window_start=case when matrix_app.login_attempts.window_start<now()-interval '15 minutes' then now() else matrix_app.login_attempts.window_start end returning attempts",[key]);if(r.rows[0].attempts>max)deny(429,'יותר מדי ניסיונות. נסה מאוחר יותר')}
async function login(req,res){const b=await body(req),name=S.email(b.email);if(!S.validEmail(name))deny(401,'פרטי התחברות לא תקינים');await rate('user:'+S.hashToken(name));await rate('ip:'+S.hashToken(req.socket.remoteAddress+'|'+String(req.headers['x-forwarded-for']||'').split(',').pop()),30);const r=await db('select id,username,display_name,role,enabled,matrix_origin,permissions_configured,archived_at,password_hash from matrix_app.users where lower(btrim(email))=$1',[name]);const u=r.rows[0];const fallback='00000000000000000000000000000000:'+ '0'.repeat(128);const ok=await S.passwordVerify(b.password,u?.password_hash||fallback);if(!ok||!S.userAllowed(u)){await audit(null,'login_failed');deny(401,'פרטי התחברות לא תקינים')}const t=S.token();await db("insert into matrix_app.sessions(token_hash,user_id,expires_at) values($1,$2,now()+interval '8 hours')",[S.hashToken(t),u.id]);await db('update matrix_app.users set last_login=now() where id=$1',[u.id]);await audit(u,'login');res.setHeader('Set-Cookie',S.sessionCookie(t));json(res,200,{ok:true})}
async function activate(req,res){
 const b=await body(req),email=S.email(b.email);
 if(typeof b.token!=='string'||!/^[a-zA-Z0-9_-]{43}$/.test(b.token)||!S.validPassword(b.password)||!S.validEmail(email))deny(400,'יש להזין אימייל תקין וסיסמה באורך 8 תווים לפחות');
 await rate('activate:'+S.hashToken(String(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',').pop()),20);
 const h=await S.passwordHash(b.password),t=S.token(),c=await pool.connect();
 try {
  await c.query('BEGIN');
  const r=await c.query("update matrix_app.users set email=$1,password_hash=$2,invite_hash=null,invite_until=null,last_login=now() where invite_hash=$3 and invite_until>now() and enabled and archived_at is null and ((role='admin' and matrix_origin='owner') or ($4::boolean and role='member' and matrix_origin='matrix' and permissions_configured and lower(btrim(email))=$1)) returning id",[email,h,S.hashToken(b.token),S.externalEnabled()]);
  if(!r.rowCount)deny(400,'הקישור אינו תקף או שהחשבון ממתין לפתיחת המערכת');
  const id=r.rows[0].id;
  await c.query('delete from matrix_app.sessions where user_id=$1',[id]);
  await c.query("insert into matrix_app.sessions(token_hash,user_id,expires_at) values($1,$2,now()+interval '8 hours')",[S.hashToken(t),id]);
  await c.query("insert into matrix_app.audit(user_id,action) values($1,'activated')", [id]);
  await c.query('COMMIT');
 }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e}finally{c.release()}
 res.setHeader('Set-Cookie',S.sessionCookie(t));json(res,200,{ok:true})
}
const safeAsset='a.id,a.title,a.reference_code,a.category,a.city,a.price,a.updated_at';
const adminAsset=safeAsset+',a.street,a.house,a.block,a.parcel,a.broker_id,a.origin';
const actions=['view','edit','report','upload','download'];
const files={
 '/':['public/index.html','text/html; charset=utf-8'],
 '/app.js':['public/app.js','text/javascript; charset=utf-8'],
 '/sso-finish.js':['public/sso-finish.js','text/javascript; charset=utf-8'],
 '/app.css':['public/app.css','text/css; charset=utf-8'],
 '/login-skyline.webp':['public/login-skyline.webp','image/webp'],
 '/matrix-logo':['public/matrix-brand.webp','image/webp'],
 '/bsd-logo':['public/estate-wide.webp','image/webp']
};
async function handle(req,res){
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Strict-Transport-Security','max-age=31536000');res.setHeader('X-Robots-Tag','noindex, nofollow, noarchive');res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
 const u=new URL(req.url,'https://matrix.invalid'),p=u.pathname,m=req.method;
 const version=versionNow();res.setHeader('X-Matrix-Version',version.version);res.setHeader('X-Matrix-Version-Day',version.day);
 if(m==='GET'&&p==='/api/version'){res.setHeader('Access-Control-Allow-Origin','*');return json(res,200,version)}
 if(m==='GET'&&p==='/healthz')return json(res,200,{ok:true,stage:'preview',pdfAvailable:await Zero.pdfAvailable(),drivePdfAvailable:false});
 if(m==='GET'&&p==='/original/brokers.html'){const who=await session(req);res.writeHead(302,{Location:who?.role==='admin'?'/?manage=1&tab=brokers':'/'});return res.end()}
 if(m==='GET'&&p==='/original/app.html'){res.writeHead(302,{Location:'/'});return res.end()}
 if(m==='GET'&&p.startsWith('/original/')){
  const rel=p.slice('/original/'.length);
  if(!/^(?:real-estate\.html|bridge\.(?:js|css)|(?:js|css|assets)\/[a-zA-Z0-9_.-]+\.(?:js|css|svg|webp|png))$/.test(rel))deny(404,'Not found');
  if(rel==='real-estate.html'){const who=await session(req);if(!who||who.role!=='admin'){res.writeHead(302,{Location:'/'});return res.end()}await audit(who,'original_preview_open');}
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self'; frame-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  const ct=rel.endsWith('.html')?'text/html; charset=utf-8':rel.endsWith('.css')?'text/css; charset=utf-8':rel.endsWith('.js')?'text/javascript; charset=utf-8':rel.endsWith('.svg')?'image/svg+xml':rel.endsWith('.webp')?'image/webp':'image/png';
  try{const content=await fs.readFile(path.join(__dirname,'public','original',rel));res.writeHead(200,{'Content-Type':ct});return res.end(content)}catch(e){deny(404,'Not found')}
 }
 if(m==='GET'&&files[p]){const [f,ct]=files[p];try{let x=await fs.readFile(path.join(__dirname,f));res.writeHead(200,{'Content-Type':ct});return res.end(x)}catch{deny(404,'Not found')}}
 if(m==='GET'&&['/drive-picker','/drive-picker.js'].includes(p)){
  const who=await requireUser(req);if(!DriveOAuth.ownerAdmin(who))deny(403,'בחירת קבצים זמינה לבעל החשבון בלבד');
  if(p==='/drive-picker'){
   res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self' https://apis.google.com https://www.gstatic.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://*.gstatic.com; connect-src 'self' https://*.googleapis.com https://apis.google.com https://docs.google.com; frame-src https://docs.google.com https://drive.google.com https://accounts.google.com; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
   res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(await fs.readFile(path.join(__dirname,'public','drive-picker.html')));
  }
  res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'});return res.end(await fs.readFile(path.join(__dirname,'public','drive-picker.js')));
 }
 if(p==='/api/drive/callback'&&m==='GET'){
  try{await DriveOAuth.finish(db,u.searchParams,DriveOAuth.browserNonce(req),fetch,req.headers.host);Drive.clearCache();res.setHeader('Set-Cookie',DriveOAuth.nonceCookie('',0));res.writeHead(303,{Location:'/drive-picker'});return res.end()}
  catch(e){res.setHeader('Set-Cookie',DriveOAuth.nonceCookie('',0));return json(res,e.status||503,{error:e.status?e.message:'חיבור Google לא הושלם'})}
 }
 if(p==='/api/sso/challenge'&&['OPTIONS','POST'].includes(m)){
  if(!SSO.enabled()||req.headers.origin!==SSO.ORIGIN)deny(403,'כניסה אוטומטית טרם הופעלה');
  res.setHeader('Access-Control-Allow-Origin',SSO.ORIGIN);res.setHeader('Vary','Origin');res.setHeader('Access-Control-Allow-Headers','Content-Type');res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
  if(m==='OPTIONS'){res.writeHead(204);return res.end()}
  await rate('sso:'+S.hashToken(String(req.socket.remoteAddress)+'|'+String(req.headers['x-forwarded-for']||'').split(',').pop()),20);
  return json(res,200,await SSO.issue(db,await body(req),req.headers.origin));
 }
 if(p==='/api/sso/exchange'&&m==='POST'){
  if(!SSO.enabled()||req.headers.origin!==SSO.ORIGIN)deny(403,'כניסה אוטומטית טרם הופעלה');
  if(!String(req.headers['content-type']).includes('application/x-www-form-urlencoded'))deny(415,'Invalid content');
  let buf=[],size=0;for await(const part of req){size+=part.length;if(size>2048)deny(413,'Too large');buf.push(part)}
  const params=new URLSearchParams(Buffer.concat(buf).toString());if(params.getAll('ticket').length!==1||params.getAll('verifier').length!==1||[...params].length!==2)deny(400,'Invalid form');
  const c=await pool.connect();try{await c.query('BEGIN');const t=await SSO.exchange((q,a=[])=>c.query(q,a),Object.fromEntries(params),req.headers.origin);await c.query('COMMIT');res.setHeader('Set-Cookie',S.sessionCookie(t));res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end('<!doctype html><html lang="he" dir="rtl"><meta charset="utf-8"><title>MATRIX</title><script src="/sso-finish.js" defer></script><a href="/original/real-estate.html">כניסה למטריקס</a></html>')}catch(e){await c.query('ROLLBACK').catch(()=>{});throw e}finally{c.release()}
 }
 if(!p.startsWith('/api/'))deny(404,'Not found');
 if(m!=='GET'&&!S.sameOrigin(req.headers.origin,req.headers.host))deny(403,'Invalid origin');
 if(m==='POST'&&p==='/api/login')return login(req,res);
 if(m==='POST'&&p==='/api/activate')return activate(req,res);
 const user=await requireUser(req);
 const tx=async fn=>{const c=await pool.connect();try{await c.query('BEGIN');const value=await fn((q,a=[])=>c.query(q,a));await c.query('COMMIT');return value}catch(e){await c.query('ROLLBACK').catch(()=>{});throw e}finally{c.release()}};
 const needFeature=async(id,f)=>{if(!S.uuid(id))deny(400,'מזהה נכס לא תקין');if(!M.allows(user,id,f)){await audit(user,'access_denied',id,{action:f});deny(403,'אין הרשאה לפעולה זו')}};
 if(p==='/api/users/catalog'&&m==='GET'){admin(user);return json(res,200,await Users.catalog(db))}
 if(p==='/api/users'){admin(user);if(m==='GET')return json(res,200,await Users.list(db,u.searchParams.get('archive')==='1'));if(m==='POST'){const b=await body(req);return json(res,201,await tx(q=>Users.save(q,user,b)))}}
 const waInvite=p.match(/^\/api\/users\/([a-f0-9-]{36})\/invite\/wa077$/i);
 if(waInvite&&m==='POST'){admin(user);if(!S.externalEnabled())deny(403,'הזמנות חיצוניות מושהות עד לאימות הרשאות');const b=await body(req);await rate('wa077-invite:'+waInvite[1],3);return json(res,200,await WA.send(db,user,waInvite[1],b))}
 const um=p.match(/^\/api\/users\/([a-f0-9-]{36})\/(access|block|disable|unblock|archive|restore|invite)$/i);
 if(um&&m==='POST'){admin(user);const b=await body(req);return json(res,200,await tx(q=>um[2]==='access'?Users.save(q,user,b,um[1]):Users.lifecycle(q,user,um[1],um[2]==='disable'?'block':um[2])))}
 if(p==='/api/brokers'){admin(user);if(m==='GET')return json(res,200,await Brokers.list(db));if(m==='POST'){const b=await body(req);const r=await tx(async q=>{await q('select pg_advisory_xact_lock(57392145)');return Brokers.save(q,b)});await audit(user,'broker_create',null,{broker_id:r.id});return json(res,201,r)}}
 const bm=p.match(/^\/api\/brokers\/([a-f0-9-]{36})$/i);
 if(bm&&m==='PATCH'){admin(user);const b=await body(req);const r=await tx(async q=>{await q('select pg_advisory_xact_lock(57392145)');return Brokers.save(q,b,bm[1])});await audit(user,'broker_edit',null,{broker_id:r.id});return json(res,200,r)}
 if(user.role==='member'){
  if(p==='/api/member/assets'&&m==='GET')return json(res,200,await M.list(db,user));
  const a=p.match(/^\/api\/member\/assets\/([a-f0-9-]{36})(?:\/(heartbeat))?$/i);
  if(a){const id=a[1];if(m==='GET'&&!a[2]){await needFeature(id,'view');const r=await M.detail(db,id);await audit(user,'asset_view',id);return json(res,200,r)}if(m==='PATCH'&&!a[2]){await needFeature(id,'edit');const b=await body(req);const r=await tx(async q=>{await q('select pg_advisory_xact_lock(57392142)');return M.patch(q,user,id,b)});return json(res,200,r)}if(m==='POST'&&a[2]){await needFeature(id,'view');await body(req);await audit(user,'asset_heartbeat',id,{estimated_active_seconds:30});return json(res,200,{ok:true})}}
  if(!['/api/me','/api/logout','/api/zero/assets'].includes(p)&&!/^\/api\/estate\/[a-f0-9-]{36}\/(?:zero(?:\/.*)?|official|registers|reports(?:\/.*)?|files|media\/.*)$/i.test(p)){await audit(user,'access_denied',null,{path:p.slice(0,200)});deny(403,'אין הרשאה לפעולה זו')}
 }

 if(p==='/api/drive/picker-token'&&m==='POST'){if(!DriveOAuth.ownerAdmin(user))deny(403,'בחירת קבצים זמינה לבעל החשבון בלבד');await body(req);await rate('drive-picker:'+user.id,20);await audit(user,'matrix_drive_picker_open');return json(res,200,await Drive.pickerToken())}
 if(p==='/api/drive/picker-selection'&&m==='POST'){if(!DriveOAuth.ownerAdmin(user))deny(403,'בחירת קבצים זמינה לבעל החשבון בלבד');const b=await body(req);const result=await Drive.validateSelection(b.ids);await audit(user,'matrix_drive_picker_selected',null,{count:result.count});return json(res,200,result)}
 if(p==='/api/drive/connect'&&m==='POST'){admin(user);await body(req);const result=await DriveOAuth.begin(db,user,cookie(req),req.headers.host);res.setHeader('Set-Cookie',result.cookie);return json(res,200,{url:result.url})}
 const provisionRoute=p.match(/^\/api\/estate\/([a-f0-9-]{36})\/drive-provision$/i);
 if(provisionRoute&&m==='POST'){admin(user);if(!DriveOAuth.ownerAdmin(user)||user.matrix_origin!=='owner')deny(403,'נדרשת כניסת בעל החשבון');const b=await body(req,1024);if(b.confirm!==true||Object.keys(b).length!==1)deny(400,'נדרש אישור מפורש ליצירת תיק חדש');return json(res,200,await Drive.provisionFolders(db,tx,user,provisionRoute[1]))}
 const adoptRoute=p.match(/^\/api\/estate\/([a-f0-9-]{36})\/drive-adopt$/i);
 if(adoptRoute&&m==='POST'){admin(user);if(!DriveOAuth.ownerAdmin(user)||user.matrix_origin!=='owner')deny(403,'נדרשת כניסת בעל החשבון');const b=await body(req,2048);return json(res,200,await Drive.adoptFolders(db,tx,user,adoptRoute[1],b))}
 const originFoldersRoute=p.match(/^\/api\/estate\/([a-f0-9-]{36})\/origin-folders$/i);
 if(originFoldersRoute&&m==='POST'){admin(user);if(!DriveOAuth.ownerAdmin(user)||user.matrix_origin!=='owner')deny(403,'נדרשת כניסת בעל החשבון');const b=await body(req,1024);return json(res,200,await tx(async q=>{await q('select pg_advisory_xact_lock(57392142)');return Drive.mapOriginFolders(q,user,originFoldersRoute[1],b)}))}
 const verifyManifestRoute=p.match(/^\/api\/estate\/([a-f0-9-]{36})\/drive-manifest$/i);
 if(verifyManifestRoute&&m==='GET'){admin(user);await needFeature(verifyManifestRoute[1],'download');return json(res,200,await Drive.verifyManifest(db,verifyManifestRoute[1],{offset:u.searchParams.get('offset')??0}))}
 const documentIndexRoute=p.match(/^\/api\/estate\/([a-f0-9-]{36})\/document-index$/i);
 if(documentIndexRoute&&m==='POST'){admin(user);if(!DriveOAuth.ownerAdmin(user)||user.matrix_origin!=='owner')deny(403,'נדרשת כניסת בעל החשבון');await needFeature(documentIndexRoute[1],'download');const b=await body(req,1024);return json(res,200,await tx(async q=>{await q('select pg_advisory_xact_lock(57392142)');return require('./document-index.cjs').refresh(q,user,documentIndexRoute[1],b)}))}
 const fieldConflictRoute=p.match(/^\/api\/estate\/([a-f0-9-]{36})\/field-conflicts$/i);
 if(fieldConflictRoute&&['GET','POST'].includes(m)){
  const F=require('./field-conflicts.cjs');F.assertOwner(user);const id=fieldConflictRoute[1];await needFeature(id,'download');
  if(m==='GET')return json(res,200,await tx(async q=>{await q('set transaction isolation level repeatable read read only');return F.list(q,user,id)}));
  const b=await body(req,2048);return json(res,200,await tx(async q=>{await q('select pg_advisory_xact_lock(57392142)');return F.resolve(q,user,id,b)}));
 }
 const mediaRoute=p.match(/^\/api\/estate\/([a-f0-9-]{36})\/media\/([a-zA-Z0-9_-]{10,150})$/i);
 if(mediaRoute&&m==='GET'){
  await needFeature(mediaRoute[1],'download');
  const f=await Drive.media(db,mediaRoute[1],mediaRoute[2]);await audit(user,'drive_download',mediaRoute[1],{file:mediaRoute[2]});
  res.writeHead(200,{'Content-Type':f.type,'Content-Disposition':'attachment','Content-Length':f.data.length});return res.end(f.data);
 }
 const addressResearchRoute=p.match(/^\/api\/estate\/([a-f0-9-]{36})\/research-address$/i);
 if(addressResearchRoute&&m==='POST'){admin(user);const b=await body(req,1024);return json(res,200,await I.researchAddress(db,user,addressResearchRoute[1],b))}
 const registersRoute=p.match(/^\/api\/estate\/([a-f0-9-]{36})\/registers$/i);
 if(registersRoute&&m==='POST'){await needFeature(registersRoute[1],'registers');const b=await body(req);return json(res,200,await I.registers(db,user,registersRoute[1],b.picks))}
 const officialRoute=p.match(/^\/api\/estate\/([a-f0-9-]{36})\/official$/i);
 if(officialRoute&&['GET','POST'].includes(m)){
  await needFeature(officialRoute[1],'authority');
  if(m==='POST')await body(req);
  return json(res,200,await I.authority(db,user,officialRoute[1],m==='POST'));
 }
 if(p==='/api/zero/assets'&&m==='GET'){if(!M.has(user,'zero_calculate')&&!M.has(user,'zero_view'))deny(403,'אין הרשאה');return json(res,200,(await Zero.assets(db)).filter(a=>M.scope(user,a.id)))}
 const zeroAvailability=p.match(/^\/api\/estate\/([a-f0-9-]{36})\/zero\/availability$/i);
 if(zeroAvailability&&m==='GET'){
  const id=zeroAvailability[1];if(!S.uuid(id))deny(400,'מזהה נכס לא תקין');
  const view=M.allows(user,id,'zero_view'),download=M.allows(user,id,'download'),calc=M.allows(user,id,'zero_calculate');
  if(!view&&!calc)deny(403,'אין הרשאה');
  return json(res,200,await Zero.reportAvailability(db,id,{pilot:user.role==='admin',view,download}));
 }
 const zeroRoute=p.match(/^\/api\/estate\/([a-f0-9-]{36})\/zero(?:\/(calculate|save|[a-f0-9-]{36}))?(?:\/(drive|drive-set|input|documents))?$/i);
 if(zeroRoute){
   const [,id,sub,sync]=zeroRoute;if(!S.uuid(id))deny(400,'מזהה נכס לא תקין');
   if(m==='GET'&&!sub){if(!M.allows(user,id,'zero_calculate')&&!M.allows(user,id,'zero_view')){await audit(user,'access_denied',id,{action:'zero'});deny(403,'אין הרשאה')}const r=await Zero.get(db,id,user.role==='admin');if(!M.allows(user,id,'zero_calculate'))return json(res,200,{asset:r.asset,history:r.history,pdfAvailable:r.pdfAvailable,drivePdfAvailable:false,...(M.allows(user,id,'download')?{appraisals:r.appraisals}: {})});if(!M.allows(user,id,'zero_view')){r.history=[];r.previous=null}if(!M.allows(user,id,'download'))r.appraisals=[];return json(res,200,r)}
   if(m==='POST'&&sub==='calculate'&&!sync){await needFeature(id,'zero_calculate');await audit(user,'zero_calculate',id);const b=await ZeroRequest.read(req,user.role);const {result}=await Zero.evaluate(db,id,b,user.role==='admin',user.id);return json(res,200,result)}
   if(m==='POST'&&sub==='save'&&!sync){await needFeature(id,'zero_save');const b=await ZeroRequest.read(req,user.role),c=await pool.connect();let result;try{await c.query('BEGIN');await c.query('select pg_advisory_xact_lock(57392143)');result=await Zero.save((q,a=[])=>c.query(q,a),user,id,b);await c.query('COMMIT')}catch(e){await c.query('ROLLBACK').catch(()=>{});throw e}finally{c.release()}if(user.role==='admin'&&result.variants?.includes('full_explanation')){try{result.documentSet=await Zero.prepareDocuments(db,user,id,result.id,tx)}catch{result.documentSet={state:'failed',verified:0,roles:[],driveAvailable:false,message:'הדוח נשמר; הפקת ארבעת קובצי PDF לא הושלמה. ניתן לנסות שוב.'}}}return json(res,200,result)}
   if(sub&&S.uuid(sub)&&sync==='documents'&&['GET','POST'].includes(m)){admin(user);await needFeature(id,'zero_view');if(m==='GET')return json(res,200,await Zero.documentStatus(db,user,id,sub));await needFeature(id,'zero_save');await body(req);return json(res,200,await Zero.prepareDocuments(db,user,id,sub,tx))}
   if(sub&&S.uuid(sub)&&m==='GET'&&sync==='input'){await needFeature(id,'zero_view');await needFeature(id,'zero_calculate');const value=await Zero.savedInput(db,id,sub,user.role==='admin');await audit(user,'zero_report_reopen',id,{report:sub});return json(res,200,value)}
   if(sub&&S.uuid(sub)&&m==='GET'&&!sync){await needFeature(id,'zero_view');const allViews=u.searchParams.getAll('view'),view=allViews[0]??'full';if(allViews.length>1||!['full','short','full_explanation','short_explanation'].includes(view))deny(400,'תצוגת דוח לא תקינה');if(view.endsWith('_explanation')&&user.role!=='admin')deny(404,'הדוח לא נמצא');const formats=u.searchParams.getAll('format'),format=formats[0]??'html',downloads=u.searchParams.getAll('download');if(formats.length>1||!['html','pdf'].includes(format)||downloads.length>1||downloads.some(v=>v!=='1')||format!=='pdf'&&downloads.length)deny(400,'פורמט דוח לא תקין');if(format==='pdf'){if(downloads.length)await needFeature(id,'download');const pdf=await Zero.openPDF(db,id,sub,user.role==='admin',view,user);await audit(user,'zero_report_view',id,{report:sub,view,format:'pdf'});res.writeHead(200,{'Content-Type':'application/pdf','Content-Disposition':(downloads.length?'attachment':'inline')+'; filename="MATRIX-'+sub+'-'+view+'.pdf"'+(pdf.matrixFileName?'; filename*=UTF-8\'\''+encodeURIComponent(pdf.matrixFileName):''),'Content-Length':pdf.length,'Cache-Control':'no-store'});return res.end(pdf)}const html=await Zero.open(db,id,sub,user.role==='admin',view);await audit(user,'zero_report_view',id,{report:sub,view});res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});return res.end(html)}
   if(sub&&S.uuid(sub)&&m==='POST'&&sync==='drive-set'){const J=require('./report-set-drive-journal.cjs');if(!J.enabled())deny(503,'פרסום סט PDF בדרייב טרם הופעל');admin(user);if(!DriveOAuth.ownerAdmin(user)||user.matrix_origin!=='owner')deny(403,'נדרשת כניסת בעל החשבון');await needFeature(id,'zero_drive');await needFeature(id,'download');const b=await body(req,1024);if(Object.keys(b).some(k=>!['confirm','archiveFolderId'].includes(k))||b.confirm!==true||b.archiveFolderId!==undefined&&typeof b.archiveFolderId!=='string')deny(400,'נדרש אישור לפרסום סט');const sessionCheck=async(q,u)=>{const r=await q("select u.id,u.email,u.role,u.enabled,u.matrix_origin,u.archived_at from matrix_app.sessions s join matrix_app.users u on u.id=s.user_id where s.token_hash=$1 and u.id=$2 and s.expires_at>now() and s.last_seen>now()-interval '30 minutes'",[S.hashToken(cookie(req)),u.id]);const x=r.rows[0];return x?.enabled===true&&!x.archived_at&&x.matrix_origin==='owner'&&DriveOAuth.ownerAdmin(x)};return json(res,200,await J.run({pool,assetId:id,reportId:sub,user,sessionCheck,assetLoader:W.asset,scopeFactory:Drive.reportSetScope,selectedArchive:b.archiveFolderId??null}))}
   if(sub&&S.uuid(sub)&&m==='POST'&&sync==='drive'){await needFeature(id,'zero_drive');await body(req);return json(res,200,await Zero.syncDrive(db,user,id,sub,tx))}
   deny(404,'הפעולה אינה זמינה');
 }
 const reportReadiness=p.match(/^\/api\/estate\/([a-f0-9-]{36})\/report-readiness$/i);
 if(reportReadiness&&m==='GET'){admin(user);if(!S.uuid(reportReadiness[1]))deny(400,'מזהה נכס לא תקין');return json(res,200,await I.reportReadiness(db,reportReadiness[1]));}
 const memberFiles=p.match(/^\/api\/estate\/([a-f0-9-]{36})\/files$/i);
 if(memberFiles&&m==='GET'){await needFeature(memberFiles[1],'download');const c=await I.context(db,memberFiles[1]);return json(res,200,{configured:Drive.configured(),files:c.files.filter(f=>/^[a-zA-Z0-9_-]{10,150}$/.test(f.id||'')).map(f=>({id:f.id,name:clean(f.name,200)}))})}
 const memberGenerate=p.match(/^\/api\/estate\/([a-f0-9-]{36})\/reports\/generate$/i);
 if(memberGenerate&&m==='POST'){await needFeature(memberGenerate[1],'report_generate');const b=await body(req);if(!Array.isArray(b.picked)||b.picked.includes('investors'))deny(403,'התאמות משקיעים מוגבלות למנהל');const result=await tx(async q=>{await q('select pg_advisory_xact_lock(57392143)');return I.reports(q,user,memberGenerate[1],b)});return json(res,200,{batch:result})}
 const reportRoute=p.match(/^\/api\/estate\/([a-f0-9-]{36})\/reports(?:\/([a-f0-9-]{36}))?$/i);
 if(reportRoute&&m==='GET'){
  await needFeature(reportRoute[1],'report_view');if(!S.uuid(reportRoute[1])||(reportRoute[2]&&!S.uuid(reportRoute[2])))deny(400,'מזהה לא תקין');
  if(!reportRoute[2])return json(res,200,(await I.listReports(db,reportRoute[1])).filter(x=>user.role==='admin'||x.report!=='investors'));
  if(user.role==='member'){const kind=(await db('select report from matrix_app.local_reports where id=$1 and asset_id=$2',[reportRoute[2],reportRoute[1]])).rows[0]?.report;if(kind==='investors')deny(403,'אין הרשאה לדוח התאמות משקיעים')}
  const html=await I.getReport(db,reportRoute[1],reportRoute[2]);if(!html)deny(404,'הדוח לא נמצא');
  res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
  await audit(user,'report_view',reportRoute[1],{report:reportRoute[2]});res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(html);
 }
 if(m==='POST'&&p==='/api/legacy/rpc'){
  admin(user);const b=await body(req);
  if(b.name==='queue_estate_reports'){
   const c=await pool.connect();try{await c.query('BEGIN');await c.query('select pg_advisory_xact_lock(57392143)');const result=await I.reports((q,a=[])=>c.query(q,a),user,b.args?.deal,b.args||{});await c.query('COMMIT');return json(res,200,{data:result,error:null})}catch(e){await c.query('ROLLBACK').catch(()=>{});if(e.status)return json(res,e.status,{error:e.message});throw e}finally{c.release()}
  }
  return json(res,200,await Legacy.rpc(db,user,b));
 }
 if(m==='POST'&&p==='/api/legacy/read'){admin(user);return json(res,200,await Legacy.read(db,user,await body(req)))}
 if(m==='POST'&&p==='/api/legacy/write'){
  admin(user);const b=await body(req,1600000),client=await pool.connect();
  try{await client.query('BEGIN');await client.query('select pg_advisory_xact_lock(57392142)');const result=await W.write((q,a=[])=>client.query(q,a),user,b,Legacy.projectRow);await client.query('COMMIT');return json(res,200,result)}
  catch(e){await client.query('ROLLBACK').catch(()=>{});if(['MATRIX_VALIDATION','MATRIX_SCOPE','MATRIX_IMMUTABLE','PGRST116'].includes(e.code))return json(res,200,{data:null,error:{code:e.code,message:e.message}});throw e}finally{client.release()}
 }
 if(m==='GET'&&p==='/api/me')return json(res,200,{id:user.id,username:user.email,displayName:user.display_name,role:user.role,preview:true,externalEnabled:S.externalEnabled(),features:user.features||[],asset_ids:user.asset_ids||[],all_assets:user.all_assets===true});
 if(m==='POST'&&p==='/api/logout'){await db('delete from matrix_app.sessions where token_hash=$1',[S.hashToken(cookie(req))]);await audit(user,'logout');res.setHeader('Set-Cookie',S.sessionCookie('',0));return json(res,200,{ok:true})}
 if(m==='GET'&&p==='/api/assets'){const r=user.role==='admin'?await db('select '+adminAsset+' from matrix_app.assets a where not archived order by updated_at desc limit 200'):await db('select '+safeAsset+" from matrix_app.assets a join matrix_app.grants g on g.asset_id=a.id where not a.archived and g.user_id=$1 and g.action='view' order by a.updated_at desc limit 200",[user.id]);return json(res,200,r.rows)}
 const assetMatch=p.match(/^\/api\/assets\/([a-f0-9-]{36})(?:\/(heartbeat))?$/i);
 if(assetMatch){const id=assetMatch[1];if(m==='GET'&&!assetMatch[2]){await permitted(user,id,'view');const r=await db('select '+(user.role==='admin'?adminAsset:safeAsset)+' from matrix_app.assets a where a.id=$1 and not archived',[id]);if(!r.rowCount)deny(404,'נכס לא נמצא');await audit(user,'asset_view',id);return json(res,200,r.rows[0])}if(m==='POST'&&assetMatch[2]){await permitted(user,id,'view');const b=await body(req);if(b.visible!==true)deny(400,'Invalid heartbeat');await audit(user,'asset_heartbeat',id,{estimated_active_seconds:30});return json(res,200,{ok:true})}if(m==='PATCH'&&!assetMatch[2]){await permitted(user,id,'edit');admin(user);const b=await body(req);const title=clean(b.title);if(!title)deny(400,'שם נכס חובה');if(!S.uuid(b.broker_id))deny(400,'יש לבחור מתווך');const r=await db('update matrix_app.assets set title=$2,broker_id=$3,city=$4,street=$5,house=$6,category=$7,price=$8,block=$9,parcel=$10,origin=$11,updated_at=now() where id=$1 returning id',[id,title,b.broker_id,clean(b.city),clean(b.street),clean(b.house),clean(b.category),clean(b.price),clean(b.block),clean(b.parcel),clean(b.origin)]);if(!r.rowCount)deny(404,'נכס לא נמצא');await audit(user,'asset_edit',id);return json(res,200,r.rows[0])}}
 if(m==='POST'&&p==='/api/assets'){admin(user);const b=await body(req);if(!clean(b.title)||!S.uuid(b.broker_id))deny(400,'שם נכס ומקור עסקה חובה');const r=await db('insert into matrix_app.assets(title,broker_id,city,street,house,category,price,block,parcel,origin,reference_code) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,\'MATRIX-\'||upper(substr(gen_random_uuid()::text,1,8))) returning id',[clean(b.title),b.broker_id,clean(b.city),clean(b.street),clean(b.house),clean(b.category),clean(b.price),clean(b.block),clean(b.parcel),clean(b.origin)]);await audit(user,'asset_create',r.rows[0].id);return json(res,201,r.rows[0])}
 if(m==='GET'&&p==='/api/audit'){admin(user);let id=u.searchParams.get('user'),from=u.searchParams.get('from'),to=u.searchParams.get('to');if(id&&!S.uuid(id))deny(400,'Invalid filter');let r=await db("select a.at,a.action,a.asset_id,a.detail,u.username,u.display_name from matrix_app.audit a left join matrix_app.users u on u.id=a.user_id where ($1::uuid is null or a.user_id=$1 or a.detail->>'member_id'=$1::text) and ($2::timestamptz is null or a.at >= $2) and ($3::timestamptz is null or a.at < $3) order by a.at desc limit 500",[id||null,from||null,to||null]);return json(res,200,r.rows)}
 if(m==='GET'&&p==='/api/migration'){admin(user);const r=await db('select name,rows,verified from matrix_app.migration_status order by name');return json(res,200,r.rows)}
 deny(404,'פעולה לא זמינה בסביבת הבדיקה');
}
const server=http.createServer((req,res)=>handle(req,res).catch(e=>{if(res.headersSent){res.end();return}if(e.code==='23505')return json(res,409,{error:'רשומה קיימת'});if(e.code==='23503')return json(res,400,{error:'מזהה מקושר אינו קיים'});if(!e.status)console.error('request failed',e.code||e.name);json(res,e.status||500,{error:e.status?e.message:'אירעה שגיאה. נסו שוב.'})}));
server.requestTimeout=30000;server.headersTimeout=10000;async function start(){const check=await db("select current_user='matrix_runtime' as role_ok, not has_schema_privilege(current_user,'matrix_private','USAGE') as archive_locked, not has_table_privilege(current_user,'matrix_app.audit','UPDATE') and not has_table_privilege(current_user,'matrix_app.audit','DELETE') as audit_locked, (select count(*) from matrix_app.migration_status where verified) as verified");const v=check.rows[0];if(!v.role_ok||!v.archive_locked||!v.audit_locked||Number(v.verified)!==14)throw Error('MATRIX database readiness verification failed');await registerRelease();console.log('MATRIX database readiness: restricted runtime and 14 verified snapshot files');console.log('MATRIX version '+versionNow().version);server.listen(Number(process.env.PORT||10000),'0.0.0.0',()=>console.log('MATRIX preview listening'));}if(require.main===module){start().catch(e=>{console.error('MATRIX startup failure',e.code||e.name);pool.end().finally(()=>process.exit(1))});process.on('SIGTERM',()=>{server.close(()=>pool.end().finally(()=>process.exit(0)));setTimeout(()=>process.exit(1),10000).unref()});}
module.exports={handle};
