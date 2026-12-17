import {englishPdf} from './english-pdf.ts';
import {portalDocuments,DOC_LABELS,REPORTS_LABEL} from './latest-files.ts';
import {MR_CATEGORY,MR_DIR,MR_MAX_BYTES,MR_MAX_RAW,validPeriod,decodeBase64,sha256Hex,isPdfBytes,publishShape} from './marketing-reports.ts';
import {buildOwnerMatches} from './matches.ts';
import {buildOwnerOutreach} from './outreach.ts';
import {buildTimeline} from './timeline.ts';
import {portalFirstName,ACCESS_EMAIL_SUBJECT,PORTAL_MAIL_NAME,PORTAL_MAIL_BCC,PREVIEW_PASSWORD,PREVIEW_USERNAME,MASKED_PASSWORD,accessEmailHtml,accessEmailText,bsdSender,validEmail,validResendId,accessEmailFor,portalFirstNameLatin,portalLink} from './access-email.ts';
import {localizePayload,portalLang} from './translate.ts';
import {digest,randomText,activationToken,validActivationToken,PENDING_ACTIVATION,strongPassword,hashPassword,verifyPassword,usableHash,sessionAllowed,fileAllowed,pathAllowed,clientIp,generatePassword,extraFileType,safeFileName,EXTRA_MAX_BYTES} from './security.ts';
type Options={origins:string[];portalUrl:string;phone:string;ipSalt:string;ipHeader?:string;activationHours?:number;pruneRate?:number;site?:string;mail?:{from?:string;apiKey?:string;fetch?:typeof fetch};translate?:{apiKey?:string;fetch?:typeof fetch;model?:string;timeoutMs?:number}};
// Rate limit ceilings per 15 minutes. Global ceilings bound abuse even if a
// caller can rotate or spoof its address.
const LIMITS={loginIp:30,loginUser:8,loginGlobalFailures:300,recoveryIp:5,recoveryGlobal:100,activateIp:20,activateGlobal:200,passwordChange:8,emailAccess:5,emailStatus:60};
const SIGNED='יש הסכם חתום';
const BUCKET='business-files';
const EXTRA_DIR='seller-portal-extra';
// Events shown in the simple admin screen: logins and file access.
const ACCESS_EVENTS=['login','document_view','document_download','report_view','report_download'];
const text=(v:unknown,n=1000)=>String(v??'').trim().slice(0,n);
const uuid=(v:unknown)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v));
const newUsername=()=>randomText(1,'123456789')+randomText(4,'0123456789');
const eligible=(b:any)=>!!b&&!b.is_archived&&b.agreement_status===SIGNED;
export function createHandler(db:any,opts:Options){
 const dummyHash=hashPassword('fixed-dummy-password-never-a-credential');
 const query=async(q:any)=>{const r=await q;if(r.error)throw new Error('database_error');return r.data;};
 // One place that issues a new random password + its PBKDF2 hash (used by «איפוס סיסמה ושליחה ב-WhatsApp» and «שליחה במייל»).
 const freshCredentials=async()=>{const password=generatePassword();return {password,creds:{password_hash:await hashPassword(password),must_change_password:false,temporary_expires_at:null,activation_token_hash:null,activation_expires_at:null}};};
 const event=async(account_id:string|null,event_type:string,file_id:string|null=null,actor_id:string|null=null,meta_file_id:string|null=null,extra_file_id:string|null=null)=>query(db.from('seller_portal_events').insert({account_id,event_type,file_id,actor_id,meta_file_id,...(extra_file_id?{extra_file_id}:{})}));
 // Legacy (v1) helpers, kept only so the previous admin screen keeps working until the new CRM pages are live.
 const normalize=(f:any,source='sale')=>source==='sale'?{...f,file_source:source}:{...f,file_source:source,file_name:f.display_name||f.original_filename,status:'active',deleted_at:null,document_type:f.category,portal_kind:'document'};
 const allFiles=async(id:string)=>{const registered=await query(db.from('business_sale_files').select('*').eq('business_id',id));const sale=registered.filter((f:any)=>f.status==='active'&&!f.deleted_at);const attachment=await query(db.from('business_file_meta').select('*').eq('business_id',id));const paths=new Set(registered.map((f:any)=>f.storage_path));return [...sale.map((f:any)=>normalize(f)),...attachment.filter((f:any)=>!paths.has(f.storage_path)).map((f:any)=>normalize(f,'attachment'))];};
 // v2: what a seller sees. Every query is filtered by the seller's own business id,
 // and every storage path is re-checked to start with "{business_id}/".
 const portalFiles=async(id:string)=>{
  const sale=await query(db.from('business_sale_files').select('id,business_id,category,document_type,file_name,file_type,file_size,storage_path,status,deleted_at,created_at,portal_visible,portal_kind,portal_period_from,portal_period_to,version_number,version_group_id').eq('business_id',id));
  const {documents,reports}=portalDocuments(sale,id);
  const extras=(await query(db.from('seller_portal_files').select('id,business_id,storage_path,file_name,mime_type,size_bytes,status,created_at').eq('business_id',id).eq('status','active'))).filter((f:any)=>f.business_id===id&&pathAllowed(f.storage_path,id)).sort((a:any,b:any)=>(Date.parse(b.created_at)||0)-(Date.parse(a.created_at)||0));
  return {documents,reports,extras};
 };
 // Buyers matched to the seller's OWN business (05.10.2026). Every query is scoped by
 // business id. Buyer rows include only display name, search criteria and agreement columns: never phone,
 // email, ID number or internal notes. Staff authors are profiles.full_name only.
 // Only notes marked visible_to_client are read.
 const ownerMatches=async(id:string)=>{
  const matches=(await query(db.from('matches').select('id,business_id,buyer_id,buyer_source,counterparty_type,status,legacy_status,status_changed_at,last_action_at,created_at,match_source').eq('business_id',id).limit(300))).filter((m:any)=>m.business_id===id&&m.buyer_id&&(m.counterparty_type??'buyer')==='buyer');
  if(!matches.length)return buildOwnerMatches({businessId:id,matches:[],buyers:[]});
  const mids=matches.map((m:any)=>m.id),bids=[...new Set(matches.map((m:any)=>m.buyer_id))];
  // performed_by / created_by join profiles for full_name only. Phone and email stay out of the select.
  const noteSelect='match_id,action_type,description,buyer_response,follow_up_date,occurred_at,created_at,visible_to_client,deleted_at,performed_by,created_by,performer:profiles!performed_by(full_name),creator:profiles!created_by(full_name)';
  const [buyers,permissions,anonSends,fullSends,history,notesRaw]=await Promise.all([
   query(db.from('leads').select('id,type,full_name,first_name,last_name,company,agreement_status,agreement_sent,agreement_signed_date,requested_field,requested_categories,requested_area,referred_by_agent_name').in('id',bids).eq('type','buyer')),
   query(db.from('seller_portal_match_permissions').select('match_id,visible,disclose_identity').in('match_id',mids)),
   query(db.from('anon_distributions').select('business_id,buyer_id,distribution_type,delivery_status,sent_at,created_at').eq('business_id',id).in('buyer_id',bids)),
   query(db.from('audit_log').select('record_id,details,occurred_at').eq('action','send_sale_files_to_buyer').eq('record_id',id).limit(500)),
   query(db.from('match_status_history').select('match_id,status,changed_at').in('match_id',mids)),
   query(db.from('match_activity_log').select(noteSelect).in('match_id',mids).eq('visible_to_client',true).is('deleted_at',null))]);
  const staffName=(v:unknown)=>{const s=String(v??'').replace(/\s+/g,' ').trim().slice(0,80);if(!s||s.includes('@')||(s.match(/\d/g)||[]).length>=6)return '';return s;};
  const actorIds=[...new Set((notesRaw||[]).flatMap((n:any)=>[n?.performed_by,n?.created_by].filter(uuid)))];
  const profiles=actorIds.length?await query(db.from('profiles').select('id,full_name').in('id',actorIds)):[];
  const nameById=new Map((profiles||[]).map((p:any)=>[p?.id,staffName(p?.full_name)]));
  const embedded=(rel:any)=>staffName((Array.isArray(rel)?rel[0]:rel)?.full_name);
  const notes=(notesRaw||[]).map((n:any)=>({match_id:n.match_id,action_type:n.action_type,description:n.description,buyer_response:n.buyer_response,follow_up_date:n.follow_up_date,occurred_at:n.occurred_at,created_at:n.created_at,visible_to_client:n.visible_to_client,deleted_at:n.deleted_at,author_name:(typeof n.performed_by==='string'&&nameById.get(n.performed_by))||(typeof n.created_by==='string'&&nameById.get(n.created_by))||embedded(n.performer)||embedded(n.creator)||''}));
  const fileIds=[...new Set(fullSends.flatMap((s:any)=>Array.isArray(s.details?.file_ids)?s.details.file_ids:[]).filter(uuid))];
  const files=fileIds.length?await query(db.from('business_sale_files').select('id,business_id,category,document_type,file_name').eq('business_id',id).in('id',fileIds)):[];
  return buildOwnerMatches({businessId:id,matches,buyers,permissions,anonSends,fullSends,files,history,notes});
 };
 // Proactive outreach for the seller's OWN business. The views have no phone,
 // email or company-notes columns. A failure here must not block the dashboard.
 const ownerOutreach=async(id:string)=>{
  const rows=(await query(db.from('seller_portal_outreach').select('id,business_id,contact_name,channel,reason,status,next_step,next_step_at,updated_at,created_at').eq('business_id',id).limit(200))).filter((r:any)=>r.business_id===id);
  const ids=rows.map((r:any)=>r.id).filter(uuid);
  const events=ids.length?await query(db.from('seller_portal_outreach_events').select('id,outreach_id,business_id,occurred_on,stage,note,visible_to_owner').in('outreach_id',ids).eq('business_id',id).limit(1000)):[];
  return buildOwnerOutreach({businessId:id,rows,events:(events||[]).filter((e:any)=>e.business_id===id)});
 };
 const publicFile=(f:any,kind:'document'|'advertising'|'extra')=>({id:f.id,file_source:kind==='extra'?'extra':'sale',name:kind==='document'?(f.display_name||f.file_name):f.file_name,version:kind==='document'?(f.doc_version||1):null,replaced_on:kind==='document'?(f.replaced_on||null):null,kind,bucket:kind==='document'?f.bucket:kind,type:kind==='document'?DOC_LABELS[f.bucket]:kind==='advertising'?REPORTS_LABEL:'קובץ נוסף',date:f.created_at,period_from:f.portal_period_from??null,period_to:f.portal_period_to??null,mime:kind==='extra'?f.mime_type:'application/pdf',size:kind==='extra'?f.size_bytes:f.file_size??null});
 // «איפה העסק מופץ» (08.10.2026): three channels from fields staff ALREADY tick per deal in the CRM.
 // VIP = «פרסום ללקוחות VIP» (vip_business_publications.enabled); agents = «הפצה לכל הסוכנים המורשים»
 // (distribution_status='all_authorized'); media = live on the BSD website (same rule as public_business_listings).
 // Booleans only: no names, prices, profit or location leave here.
 // Computed live on every dashboard request (every portal, existing and new; no per-business setup).
 // Certainty rule (Baruch, 08.10): a channel is true ONLY when its real field was read and is exactly the ticked value.
 // Missing row, null, other value or a read error -> false («טרם בוצע»), never ✓. Each read is independent.
 const ownerDistribution=async(id:string)=>{
  const sure=async(read:()=>Promise<boolean[]>,n:number)=>{try{return await read();}catch{return Array(n).fill(false);}};
  const [[vip],[agents,media]]=await Promise.all([
   sure(async()=>{const v=await query(db.from('vip_business_publications').select('business_id,enabled').eq('business_id',id).maybeSingle());return [!!v&&v.business_id===id&&v.enabled===true];},1),
   sure(async()=>{const b=await query(db.from('businesses').select('id,distribution_status,public_listing_active,anon_card_active,listing_status,is_archived').eq('id',id).maybeSingle());const own=!!b&&b.id===id;
    return [own&&b.distribution_status==='all_authorized',own&&b.public_listing_active===true&&b.anon_card_active===true&&b.listing_status==='active'&&b.is_archived===false];},2)]);
  const channels={vip:vip===true,agents:agents===true,media:media===true};
  const settings=await db.from('business_distribution_channels').select('channel,enabled,status').eq('business_id',id);
  const configured:Record<string,boolean>={};
  if(!settings.error)for(const row of settings.data||[])configured[row.channel]=row.enabled===true;
  return {channels,configured,started:channels.vip||channels.agents||channels.media};
 };
 // The ONE lookup used by the seller `file` action (and re-used in-process by verify_marketing_report):
 // a file is served only if it is in the business's own portal lists and its path is under "{business_id}/".
 const sellerFile=async(businessId:string,fileId:string,source?:string)=>{
  const portal=await portalFiles(businessId);const extra=source==='extra';
  const f=extra?portal.extras.find((x:any)=>x.id===fileId):[...portal.documents,...portal.reports].find((x:any)=>x.id===fileId);
  if(!f||f.business_id!==businessId||!pathAllowed(f.storage_path,businessId))return null;
  return {f,extra,portal};
 };
 const publicFiles=(p:{documents:any[];reports:any[];extras:any[]})=>[...p.documents.map(f=>publicFile(f,'document')),...p.reports.map(f=>publicFile(f,'advertising')),...p.extras.map(f=>publicFile(f,'extra'))];
 // Logins and file access per account, for the admin screen.
 const accessSummary=async(accounts:any[])=>{
  const ids=accounts.map(a=>a.id);
  const events=ids.length?await query(db.from('seller_portal_events').select('account_id,event_type,file_id,meta_file_id,extra_file_id,created_at').in('account_id',ids).in('event_type',ACCESS_EVENTS).order('created_at',{ascending:false}).limit(5000)):[];
  const pick=(k:string)=>[...new Set(events.map((e:any)=>e[k]).filter(Boolean))];
  const saleIds=pick('file_id'),extraIds=pick('extra_file_id'),metaIds=pick('meta_file_id');
  const sale=saleIds.length?await query(db.from('business_sale_files').select('id,file_name').in('id',saleIds)):[];
  const extra=extraIds.length?await query(db.from('seller_portal_files').select('id,file_name').in('id',extraIds)):[];
  const meta=metaIds.length?await query(db.from('business_file_meta').select('id,display_name,original_filename').in('id',metaIds)):[];
  const nameOf=(e:any)=>sale.find((f:any)=>f.id===e.file_id)?.file_name||extra.find((f:any)=>f.id===e.extra_file_id)?.file_name||(m=>m&&(m.display_name||m.original_filename))(meta.find((f:any)=>f.id===e.meta_file_id))||'קובץ שהוסר';
  const sorted=[...events].sort((x:any,y:any)=>Date.parse(y.created_at)-Date.parse(x.created_at));
  const out:Record<string,any>={};
  for(const a of accounts){
   const mine=sorted.filter((e:any)=>e.account_id===a.id),logins=mine.filter((e:any)=>e.event_type==='login'),files=mine.filter((e:any)=>e.event_type!=='login');
   out[a.id]={login_count:logins.length,last_login_at:logins[0]?.created_at||null,logins:logins.slice(0,30).map((e:any)=>e.created_at),download_count:files.filter((e:any)=>e.event_type.endsWith('_download')).length,view_count:files.filter((e:any)=>e.event_type.endsWith('_view')).length,files:files.slice(0,60).map((e:any)=>({name:nameOf(e),mode:e.event_type.endsWith('_download')?'download':'view',at:e.created_at}))};
  }
  return out;
 };
 const accountView=(a:any,summary:any)=>a?{id:a.id,business_id:a.business_id,username:a.username,status:a.status,created_at:a.created_at,pending:!usableHash(a.password_hash),...(summary||{login_count:0,last_login_at:null,logins:[],download_count:0,view_count:0,files:[]})}:null;
 return async(req:Request):Promise<Response>=>{
  const origin=req.headers.get('origin')||'';
  const headers:Record<string,string>={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin','X-Content-Type-Options':'nosniff','Access-Control-Allow-Headers':'content-type,authorization,x-seller-token,apikey','Access-Control-Allow-Methods':'POST, OPTIONS'};
  if(opts.origins.includes(origin))headers['Access-Control-Allow-Origin']=origin;
  const reply=(status:number,data:any)=>new Response(JSON.stringify(data),{status,headers});
  if(origin&&!opts.origins.includes(origin))return reply(403,{error:'forbidden'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST')return reply(405,{error:'method_not_allowed'});
  try{
   // Bodies over 16 KB are accepted only for publish_marketing_report (PDF up to 16 MB as base64) from a bearer-authenticated caller.
   if(Number(req.headers.get('content-length')||0)>MR_MAX_RAW){await req.body?.cancel().catch(()=>{});return reply(413,{error:'too_large'});}
   const raw=await req.text(),bearer=(req.headers.get('authorization')||'').startsWith('Bearer ');
   if(raw.length>16000&&(!bearer||raw.length>MR_MAX_RAW))return reply(413,{error:'too_large'});
   let b:any;try{b=JSON.parse(raw);}catch{return reply(400,{error:'invalid_request'});}
   if(!b||typeof b!=='object')return reply(400,{error:'invalid_request'});
   const action=text(b.action,40);
   if(raw.length>16000&&action!=='publish_marketing_report')return reply(413,{error:'too_large'});
   const ip=clientIp(req,opts.ipHeader??'cf-connecting-ip');
   const attempt=async(scope:string,max:number)=>query(db.rpc('seller_portal_take_attempt',{p_key:await digest(opts.ipSalt+scope),p_max:max}));
   const exceeded=async(scope:string,max:number)=>query(db.rpc('seller_portal_attempts_exceeded',{p_key:await digest(opts.ipSalt+scope),p_max:max}));
   // On-write housekeeping: occasionally prune expired rate-limit, session and activity rows.
   const prune=async()=>{if(Math.random()<(opts.pruneRate??0.02)){try{await query(db.rpc('seller_portal_prune'));}catch{}}};
   if(action==='activate'){
    // Legacy one-time link (accounts opened before 04.10.2026). New accounts get a password instead.
    if(!await attempt('activate:ip:'+ip,LIMITS.activateIp)||!await attempt('activate:global',LIMITS.activateGlobal))return reply(429,{error:'try_later'});
    const password=text(b.password,128);
    if(!validActivationToken(b.token))return reply(400,{error:'invalid_or_expired_link'});
    if(!strongPassword(password))return reply(400,{error:'strong_password_required'});
    const token=randomText(48),expires_at=new Date(Date.now()+8*3600000).toISOString();
    const rows=await query(db.rpc('seller_portal_activate',{p_token_hash:await digest(b.token),p_password_hash:await hashPassword(password),p_session_hash:await digest(token),p_session_expires:expires_at}));
    const row=Array.isArray(rows)?rows[0]:rows;
    if(!row?.account_id)return reply(400,{error:'invalid_or_expired_link'});
    return reply(200,{ok:true,token,username:row.username,must_change_password:false,expires_at});
   }
   if(action==='login'||action==='recovery'){
    await prune();
    if(!await attempt(action+':ip:'+ip,action==='login'?LIMITS.loginIp:LIMITS.recoveryIp))return reply(429,{error:'try_later'});
    if(action==='recovery'){
     if(!await attempt('recovery:global',LIMITS.recoveryGlobal))return reply(429,{error:'try_later'});
     if(!['username','password'].includes(b.kind)||!text(b.name,100)||!text(b.business,160)||!/^\+?[0-9 ()-]{7,25}$/.test(text(b.phone,25)))return reply(400,{error:'invalid_request'});
     await query(db.from('seller_portal_requests').insert({kind:b.kind,requester_name:text(b.name,100),business_name:text(b.business,160),phone:text(b.phone,25),message:text(b.message,2000)}));
     return reply(200,{ok:true,message:'הבקשה התקבלה ותועבר לצוות BSD'});
    }
    const username=text(b.username,5),password=text(b.password,128);
    if(!await attempt('login:username:'+username,LIMITS.loginUser))return reply(429,{error:'try_later'});
    if(await exceeded('login:global_failures',LIMITS.loginGlobalFailures))return reply(429,{error:'try_later'});
    const a=/^[1-9][0-9]{4}$/.test(username)?await query(db.from('seller_portal_accounts').select('*').eq('username',username).maybeSingle()):null;
    // Same expensive hash path for unknown users and accounts without a usable password.
    const dummy=await dummyHash;const stored=usableHash(a?.password_hash)?a.password_hash:dummy;const valid=await verifyPassword(password,stored)&&stored!==dummy;
    const business=a?await query(db.from('businesses').select('id,is_archived,agreement_status').eq('id',a.business_id).maybeSingle()):null;
    if(!valid||!a||a.status!=='active'||!eligible(business)||(a.must_change_password&&(!Number.isFinite(Date.parse(a.temporary_expires_at))||Date.parse(a.temporary_expires_at)<=Date.now()))){if(!valid)await attempt('login:global_failures',1000000);return reply(401,{error:'invalid_credentials'});}
    const token=randomText(48),expires_at=new Date(Date.now()+8*3600000).toISOString();
    await query(db.from('seller_portal_sessions').insert({account_id:a.id,token_hash:await digest(token),expires_at}));
    await event(a.id,'login');return reply(200,{ok:true,token,must_change_password:a.must_change_password,expires_at});
   }
   if(action.startsWith('admin_')){
    const auth=req.headers.get('authorization')||'';
    const r=await db.auth.getUser(auth.startsWith('Bearer ')?auth.slice(7):'');
    if(r.error||!r.data?.user)return reply(401,{error:'unauthorized'});
    const p=await query(db.from('profiles').select('id,role,status').eq('id',r.data.user.id).maybeSingle());
    if(!p||p.status!=='active'||!['admin','manager'].includes(p.role))return reply(403,{error:'forbidden'});
    if(action==='admin_overview'){
     // Simple admin screen: who has an account, when and how often they logged in, which files they opened.
     const accounts=(await query(db.from('seller_portal_accounts').select('id,business_id,username,status,created_at,password_hash'))).filter((a:any)=>a.status!=='deleted'&&a.business_id);
     const businesses=accounts.length?await query(db.from('businesses').select('id,internal_name,owner_name,owner_phone,agreement_status,is_archived').in('id',accounts.map((a:any)=>a.business_id))):[];
     const summary=await accessSummary(accounts);
     const requests=await query(db.from('seller_portal_requests').select('id,account_id,kind,requester_name,business_name,phone,message,status,created_at').order('created_at',{ascending:false}).limit(100));
     return reply(200,{ok:true,accounts:accounts.map((a:any)=>({...accountView(a,summary[a.id]),business:businesses.find((x:any)=>x.id===a.business_id)||null})),requests});
    }
    if(action==='admin_list'){
     const accounts=await query(db.from('seller_portal_accounts').select('id,business_id,username,status,client_update,client_updated_at,created_at'));
     const businesses=await query(db.from('businesses').select('id,internal_name,owner_name,owner_phone,agreement_status,is_archived'));
     const start=text(b.from,40)||new Date(Date.now()-30*86400000).toISOString();
     const end=text(b.to,40)||new Date().toISOString();
     if(!Number.isFinite(Date.parse(start))||!Number.isFinite(Date.parse(end)))return reply(400,{error:'invalid_request'});
     const lastLogins=await query(db.from('seller_portal_events').select('account_id,created_at').eq('event_type','login').order('created_at',{ascending:false}).limit(10000));
     const events=await query(db.from('seller_portal_events').select('id,account_id,event_type,file_id,meta_file_id,session_id,page,duration_seconds,created_at').gte('created_at',start).lte('created_at',end).order('created_at',{ascending:false}).limit(10000));
     const requests=await query(db.from('seller_portal_requests').select('*').order('created_at',{ascending:false}).limit(200));
     return reply(200,{ok:true,accounts,businesses,events,requests,last_logins:lastLogins,events_truncated:events.length===10000,activity_files:await query(db.from('business_sale_files').select('id,file_name').in('id',events.map((e:any)=>e.file_id).filter(Boolean))),activity_attachments:await query(db.from('business_file_meta').select('id,display_name,original_filename').in('id',events.map((e:any)=>e.meta_file_id).filter(Boolean))),portal_url:opts.portalUrl});
    }
    if(action==='admin_request'){
     if(!uuid(b.request_id))return reply(400,{error:'invalid_request'});
     await query(db.from('seller_portal_requests').update({status:'handled'}).eq('id',b.request_id));
     // Admin request handling is audited without retaining message content.
     await query(db.from('seller_portal_events').insert({event_type:'request_handled',actor_id:p.id}));return reply(200,{ok:true});
    }
    if(!uuid(b.business_id))return reply(400,{error:'invalid_request'});
    const business=await query(db.from('businesses').select('id,internal_name,owner_name,owner_phone,agreement_status,is_archived').eq('id',b.business_id).maybeSingle());
    if(!business)return reply(404,{error:'not_found'});
    let a=await query(db.from('seller_portal_accounts').select('id,business_id,username,status,created_at,password_hash').eq('business_id',business.id).maybeSingle());
    if(action==='admin_detail'){
     const live=a&&a.status!=='deleted'?a:null;
     const summary=live?(await accessSummary([live]))[live.id]:null;
     const portal=await portalFiles(business.id);
     const files=(await allFiles(business.id)).map(({storage_path:_path,...f}:any)=>f);
     return reply(200,{ok:true,account:a?accountView(a,summary):null,business,portal:{files:publicFiles(portal)},files,matches:[],permissions:[]});
    }
    if(action==='admin_open'){
     // One-click account opening / password reset. The random password is returned
     // once for the WhatsApp text and stored only as a PBKDF2 hash.
     if(!eligible(business))return reply(409,{error:'signed_agreement_required'});
     const {password,creds}=await freshCredentials();
     if(a){
      const restore=a.status==='deleted';let saved=false;
      for(let i=0;i<(restore?20:1);i++){
       const username=restore?newUsername():a.username;
       const result=await db.from('seller_portal_accounts').update({...creds,status:'active',...(restore?{username,client_update:null,client_updated_at:null}:{})}).eq('id',a.id);
       if(!result.error){a.username=username;saved=true;break;}if(result.error.code!=='23505')throw Error('database_error');
      }
      if(!saved)throw Error('username_capacity');
      await query(db.from('seller_portal_sessions').update({revoked_at:new Date().toISOString()}).eq('account_id',a.id).is('revoked_at',null));
     }else{
      for(let i=0;i<20;i++){
       const ins=await db.from('seller_portal_accounts').insert({business_id:business.id,username:newUsername(),status:'active',...creds,created_by:p.id}).select('id,username').single();
       if(!ins.error){a=ins.data;break;} if(ins.error.code!=='23505')throw new Error('database_error');
      }
      if(!a)throw new Error('username_capacity');
     }
     await event(a.id,'credentials_reset',null,p.id);
     // 15.12.2026: language of the ready WhatsApp text (owner_language). Hebrew response unchanged.
     const ol=await db.from('businesses').select('owner_language').eq('id',business.id).maybeSingle();
     if(ol.error||!ol.data)return reply(503,{error:'temporarily_unavailable'});
     const language=portalLang(ol.data.owner_language);
     return reply(200,{ok:true,username:a.username,password,name:portalFirstName(business.owner_name,business.internal_name),phone:business.owner_phone||'',contact_phone:opts.phone,site:opts.site||'www.bsd-bbi.co.il',...(language!=='he'?{language,name_latin:portalFirstNameLatin(business.owner_name,business.internal_name),portal_link:portalLink(opts.portalUrl,language)}:{})});
    }
    if(action==='admin_email_access'||action==='admin_email_preview'){
     // «שליחה במייל» (08.10.2026): emails the website link, username and a NEW password to the
     // owner email stored in the CRM. The old password cannot be re-sent (only its hash exists).
     // Order: send first; the new hash is committed ONLY after the email provider accepted the
     // email, so a failed send never changes the password that works today. The plaintext lives
     // only in this request (email body); it is never stored or logged.
     // admin_email_preview (08.10.2026, Baruch): the same checks and the same template, rendered
     // WITHOUT sending, without a new password and without touching the account or the log, so
     // the CRM can show the full email for approval first. A separate action name (not a flag),
     // so an older server can never mistake a preview request for a real send.
     // Every send also goes as a BCC copy to baruch@bsd-bbi.co.il (PORTAL_MAIL_BCC; the sender is
     // info@bsd-bbi.co.il since 09.10.2026, replies go to the sender), and audit_log keeps
     // subject + body with the password masked, for the «מיילים שנשלחו» list in the business card.
     const preview=action==='admin_email_preview';
     const audit=async(details:any)=>{const id=crypto.randomUUID();try{await query(db.from('audit_log').insert({id,action:'portal_access_email',table_name:'seller_portal_accounts',record_id:business.id,actor_id:p.id,details}));return id;}catch{return null;}};
     const live=!!a&&a.status==='active';
     if(!preview&&!live)return reply(409,{error:'account_required'});
     if(!eligible(business))return reply(409,{error:'signed_agreement_required'});
     const contact=await query(db.from('businesses').select('owner_email,owner_language').eq('id',business.id).maybeSingle());
     // 15.12.2026: English template for owners whose owner_language is 'en'; Hebrew unchanged.
     const tpl=accessEmailFor(contact?.owner_language);
     const to=String(contact?.owner_email??'').trim();
     if(!validEmail(to))return reply(409,{error:'email_missing'});
     const from=bsdSender(opts.mail?.from);
     if(!from||!opts.mail?.apiKey){if(!preview)await audit({status:'failed',to,reason:'sender_not_ready'});return reply(503,{error:'sender_not_ready'});}
     const bcc=to.toLowerCase()===PORTAL_MAIL_BCC?'':PORTAL_MAIL_BCC;
     const envelope={from:`${tpl.sender} <${from}>`,to:[to],...(bcc?{bcc:[bcc]}:{}),reply_to:from,subject:tpl.subject};
     const render=(username:string,password:string)=>{const m={name:tpl.name(business.owner_name,business.internal_name),username,password,phone:opts.phone,portalUrl:opts.portalUrl};return {html:tpl.html(m),text:tpl.text(m)};};
     if(preview){const c=render(live?a.username:tpl.previewUsername,tpl.previewPassword);return reply(200,{ok:true,preview:true,from:envelope.from,to,bcc,reply_to:from,subject:tpl.subject,html:c.html,text:c.text,username_known:live,password_note:tpl.previewPassword,language:contact?.owner_language||'he'});}
     if(!await attempt('email_access:business:'+business.id,LIMITS.emailAccess))return reply(429,{error:'try_later'});
     const {password,creds}=await freshCredentials();
     const real=render(a.username,password),masked=render(a.username,tpl.masked);
     const copy={subject:tpl.subject,bcc,body_text:masked.text,body_html:masked.html};
     let sent:any=null,reason='';
     try{
      const r=await (opts.mail.fetch??fetch)('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${opts.mail.apiKey}`,'Content-Type':'application/json'},body:JSON.stringify({...envelope,html:real.html,text:real.text})});
      const body:any=await r.json().catch(()=>({}));
      if(r.ok&&body?.id)sent=body;else reason=text(body?.message||body?.error||('http_'+r.status),300).split(password).join('***');
     }catch{reason='network_error';}
     if(!sent){const log_id=await audit({status:'failed',to,from,username:a.username,reason,...copy});return reply(502,{error:'send_failed',reason,log_id});}
     const resend_id=text(sent.id,100);
     // Email accepted: the new password becomes the working one (same fields as the WhatsApp reset).
     let saved=false;for(let i=0;i<2&&!saved;i++){try{const u=await db.from('seller_portal_accounts').update({...creds,status:'active'}).eq('id',a.id);saved=!u.error;}catch{saved=false;}}
     if(!saved){const log_id=await audit({status:'sent_not_saved',to,from,username:a.username,resend_id,...copy});return reply(500,{error:'sent_not_saved',log_id,resend_id});}
     try{await query(db.from('seller_portal_sessions').update({revoked_at:new Date().toISOString()}).eq('account_id',a.id).is('revoked_at',null));await event(a.id,'credentials_reset',null,p.id);}catch{}
     const log_id=await audit({status:'sent',to,from,username:a.username,resend_id,...copy});
     return reply(200,{ok:true,status:'sent',to,bcc,subject:tpl.subject,resend_id,log_id,sent_at:new Date().toISOString()});
    }
    if(action==='admin_email_status'){
     // Delivery status of one portal email (08.10.2026): asks Resend for that email's last_event
     // (sent / delivered / bounced ...). Resend answers with the whole email, password included:
     // only last_event is read; nothing else is kept or returned. A change is recorded as a new
     // audit_log row (portal_access_email_status); the original row is never edited.
     if(!uuid(b.log_id))return reply(400,{error:'invalid_request'});
     const row=await query(db.from('audit_log').select('id,record_id,details').eq('id',b.log_id).eq('action','portal_access_email').eq('record_id',business.id).maybeSingle());
     if(!row)return reply(404,{error:'not_found'});
     const rid=String(row.details?.resend_id??'');
     if(!validResendId(rid))return reply(409,{error:'no_resend_id'});
     if(!opts.mail?.apiKey)return reply(503,{error:'sender_not_ready'});
     if(!await attempt('email_status:business:'+business.id,LIMITS.emailStatus))return reply(429,{error:'try_later'});
     let last_event='',reason='';
     try{
      const r=await (opts.mail.fetch??fetch)('https://api.resend.com/emails/'+encodeURIComponent(rid),{method:'GET',headers:{Authorization:`Bearer ${opts.mail.apiKey}`}});
      const body:any=await r.json().catch(()=>({}));
      const ev=String(body?.last_event??'').trim().toLowerCase();
      if(r.ok&&/^[a-z_]{1,40}$/.test(ev))last_event=ev;else reason=r.ok?'no_status':'http_'+r.status;
     }catch{reason='network_error';}
     if(!last_event)return reply(502,{error:'status_unavailable',reason});
     const checked_at=new Date().toISOString();
     try{
      const prev=(await query(db.from('audit_log').select('details,occurred_at').eq('action','portal_access_email_status').eq('record_id',business.id).order('occurred_at',{ascending:false}).limit(500))).filter((x:any)=>x.details?.log_id===row.id).sort((x:any,y:any)=>String(y.details?.checked_at??'').localeCompare(String(x.details?.checked_at??'')))[0];
      if(prev?.details?.last_event!==last_event)await query(db.from('audit_log').insert({action:'portal_access_email_status',table_name:'seller_portal_accounts',record_id:business.id,actor_id:p.id,details:{log_id:row.id,resend_id:rid,last_event,checked_at}}));
     }catch{}
     return reply(200,{ok:true,log_id:row.id,last_event,checked_at});
    }
    if(action==='admin_upload_url'){
     // Extra files (images, Office, etc.) go straight from the CRM browser to a
     // server-chosen path through a signed upload URL; the API never trusts a
     // client path or content type.
     if(business.is_archived)return reply(409,{error:'archived'});
     const t=extraFileType(b.file_name),size=Number(b.size);
     if(!t)return reply(400,{error:'file_type_not_allowed'});
     if(!Number.isInteger(size)||size<1||size>EXTRA_MAX_BYTES)return reply(400,{error:'file_too_large'});
     const id=crypto.randomUUID(),path=`${business.id}/${EXTRA_DIR}/${id}.${t.ext}`;
     await query(db.from('seller_portal_files').insert({id,business_id:business.id,storage_path:path,file_name:safeFileName(b.file_name),mime_type:t.mime,size_bytes:size,status:'pending',uploaded_by:p.id}));
     const s=await db.storage.from(BUCKET).createSignedUploadUrl(path);
     if(s.error||!s.data?.token){await query(db.from('seller_portal_files').update({status:'deleted',deleted_at:new Date().toISOString()}).eq('id',id));throw Error('storage_error');}
     return reply(200,{ok:true,file_id:id,path,token:s.data.token,bucket:BUCKET,content_type:t.mime});
    }
    if(action==='admin_upload_done'||action==='admin_extra_delete'){
     if(!uuid(b.file_id))return reply(400,{error:'invalid_request'});
     const f=await query(db.from('seller_portal_files').select('*').eq('id',b.file_id).eq('business_id',business.id).maybeSingle());
     if(!f||!pathAllowed(f.storage_path,business.id))return reply(404,{error:'not_found'});
     const now=new Date().toISOString();
     if(action==='admin_extra_delete'){
      if(f.status==='deleted')return reply(200,{ok:true});
      await query(db.from('seller_portal_files').update({status:'deleted',deleted_at:now}).eq('id',f.id).eq('business_id',business.id));
      await db.storage.from(BUCKET).remove([f.storage_path]);
      await event(a?.id??null,'admin_extra_delete',null,p.id,null,f.id);return reply(200,{ok:true});
     }
     if(f.status!=='pending')return reply(409,{error:'invalid_state'});
     const dir=f.storage_path.slice(0,f.storage_path.lastIndexOf('/')),name=f.storage_path.slice(f.storage_path.lastIndexOf('/')+1);
     const listed=await db.storage.from(BUCKET).list(dir,{search:name,limit:10});
     const obj=(listed.data||[]).find((o:any)=>o.name===name);
     if(listed.error||!obj)return reply(409,{error:'upload_missing'});
     const size=Number(obj.metadata?.size);
     if(!(size>0&&size<=EXTRA_MAX_BYTES)){await db.storage.from(BUCKET).remove([f.storage_path]);await query(db.from('seller_portal_files').update({status:'deleted',deleted_at:now}).eq('id',f.id));return reply(400,{error:'file_too_large'});}
     await query(db.from('seller_portal_files').update({status:'active',size_bytes:size}).eq('id',f.id).eq('business_id',business.id));
     await event(a?.id??null,'admin_extra_upload',null,p.id,null,f.id);
     return reply(200,{ok:true,file:publicFile({...f,status:'active',size_bytes:size},'extra')});
    }
    if(action==='admin_credentials'){
     // Legacy one-time activation link (previous CRM screens). New screens use admin_open.
     if(!eligible(business))return reply(409,{error:'signed_agreement_required'});
     const secret=activationToken(),activation_token_hash=await digest(secret),activation_expires_at=new Date(Date.now()+(opts.activationHours??24)*3600000).toISOString();
     const pending={password_hash:PENDING_ACTIVATION,must_change_password:true,temporary_expires_at:activation_expires_at,activation_token_hash,activation_expires_at};
     if(a){
      const restore=a.status==='deleted';
      let saved=false;
      for(let i=0;i<(restore?20:1);i++){
       const username=restore?newUsername():a.username;
       const result=await db.from('seller_portal_accounts').update({...pending,...(restore?{status:'active',username}:{})}).eq('id',a.id);
       if(!result.error){a.username=username;saved=true;break;}if(result.error.code!=='23505')throw Error('database_error');
      }
      if(!saved)throw Error('username_capacity');
      await query(db.from('seller_portal_sessions').update({revoked_at:new Date().toISOString()}).eq('account_id',a.id).is('revoked_at',null));
     }else{
      for(let i=0;i<20;i++){
       const ins=await db.from('seller_portal_accounts').insert({business_id:business.id,username:newUsername(),status:'active',...pending,created_by:p.id}).select('id,username').single();
       if(!ins.error){a=ins.data;break;} if(ins.error.code!=='23505')throw new Error('database_error');
      }
      if(!a)throw new Error('username_capacity');
     }
     await event(a.id,'credentials_reset',null,p.id);
     const activation_url=opts.portalUrl.replace(/#.*$/,'')+'#activate='+secret;
     const contact=await query(db.from('businesses').select('owner_email').eq('id',business.id).maybeSingle());
     return reply(200,{ok:true,username:a.username,activation_url,activation_expires_at,portal_url:opts.portalUrl,phone:business.owner_phone,email:contact?.owner_email||'',name:portalFirstName(business.owner_name,business.internal_name),contact_phone:opts.phone});
    }
    if(action==='admin_preview'){
     // QA view-as-owner for admin/manager. A separate session flagged preview is
     // not a login: the owner's real sessions stay open, and seller calls below
     // skip login, file and activity counters.
     if(!a||a.status==='deleted')return reply(409,{error:'account_required'});
     if(a.status!=='active'||!eligible(business))return reply(409,{error:'preview_unavailable'});
     const token=randomText(48),expires_at=new Date(Date.now()+8*3600000).toISOString();
     await query(db.from('seller_portal_sessions').insert({account_id:a.id,token_hash:await digest(token),expires_at,preview:true,actor_id:p.id}));
     return reply(200,{ok:true,token,portal_url:opts.portalUrl,preview:true,business_name:business.internal_name||''});
    }
    if(!a)return reply(409,{error:'account_required'});
    if(action==='admin_delete'){
     await query(db.from('seller_portal_accounts').update({status:'deleted',password_hash:PENDING_ACTIVATION,must_change_password:true,temporary_expires_at:null,activation_token_hash:null,activation_expires_at:null,client_update:null,client_updated_at:null}).eq('id',a.id));
     await query(db.from('seller_portal_sessions').update({revoked_at:new Date().toISOString()}).eq('account_id',a.id));
    }else if(action==='admin_status'){
     if(a.status==='deleted')return reply(409,{error:'account_required'});
     if(!['active','blocked'].includes(b.status))return reply(400,{error:'invalid_request'});
     if(b.status==='active'&&!eligible(business))return reply(409,{error:'signed_agreement_required'});
     await query(db.from('seller_portal_accounts').update({status:b.status}).eq('id',a.id));
     await query(db.from('seller_portal_sessions').update({revoked_at:new Date().toISOString()}).eq('account_id',a.id));
    }else if(action==='admin_update'){
     await query(db.from('seller_portal_accounts').update({client_update:text(b.message,2000),client_updated_at:new Date().toISOString()}).eq('id',a.id));
    }else if(action==='admin_file'){
     // Legacy per-file switch. Since v2 documents appear automatically and this switch has no effect on them.
     if(!uuid(b.file_id)||typeof b.visible!=='boolean')return reply(400,{error:'invalid_request'});
     const table=b.file_source==='attachment'?'business_file_meta':'business_sale_files';
     const raw=await query(db.from(table).select('*').eq('id',b.file_id).eq('business_id',business.id).maybeSingle());const f=raw?normalize(raw,b.file_source==='attachment'?'attachment':'sale'):null;
     if(!f||!fileAllowed({...f,portal_visible:true},business.id))return reply(404,{error:'not_found'});
     await query(db.from(table).update({portal_visible:b.visible}).eq('id',f.id).eq('business_id',business.id));
    }else if(action==='admin_match'){
     if(!uuid(b.match_id))return reply(400,{error:'invalid_request'});
     const m=await query(db.from('matches').select('id,counterparty_type').eq('id',b.match_id).eq('business_id',business.id).maybeSingle());
     if(!m||m.counterparty_type!=='buyer'||!text(b.client_status,120)||typeof b.visible!=='boolean'||typeof b.disclose_identity!=='boolean')return reply(400,{error:'invalid_request'});
     await query(db.from('seller_portal_match_permissions').upsert({match_id:m.id,visible:b.visible,disclose_identity:b.disclose_identity,client_status:text(b.client_status,120),approved_by:p.id,approved_at:new Date().toISOString()}));
    }else return reply(400,{error:'invalid_action'});
    await event(a.id,action,null,p.id);return reply(200,{ok:true});
   }
   if(action==='publish_marketing_report'||action==='verify_marketing_report'){
    // Automatic weekly marketing reports (spec G2/G3). Only an active CRM profile with
    // can_publish_marketing_reports=true (the dedicated reports bot) may call these two actions.
    // Writes use the function's service role; the caller never gets storage or table rights.
    const auth=req.headers.get('authorization')||'';
    const r=await db.auth.getUser(auth.startsWith('Bearer ')?auth.slice(7):'');
    if(r.error||!r.data?.user)return reply(401,{error:'unauthorized'});
    const p=await query(db.from('profiles').select('id,role,status,can_publish_marketing_reports').eq('id',r.data.user.id).maybeSingle());
    if(!p||p.status!=='active'||p.role==='viewer'||p.can_publish_marketing_reports!==true)return reply(403,{error:'forbidden'});
    const runKey=(row:any)=>({business_id:row.business_id,period_from:row.period_from,period_to:row.period_to,report_type:'weekly'});
    const saveRun=async(values:any)=>{try{await query(db.from('marketing_report_runs').upsert({...values,updated_at:new Date().toISOString()},{onConflict:'business_id,period_from,period_to,report_type'}));return true;}catch{return false;}};
    const storedSha=async(path:string)=>{const d=await db.storage.from(BUCKET).download(path);if(d.error||!d.data)return null;const bytes=new Uint8Array(await d.data.arrayBuffer());return {bytes,sha:await sha256Hex(bytes)};};
    if(action==='publish_marketing_report'){
     const shape=publishShape(b);if(!shape.ok)return reply(400,{error:'invalid_request'});const v=shape.v;
     // 1) business exists and the display number belongs to this internal id
     const business=await query(db.from('businesses').select('id,business_number,is_archived,agreement_status').eq('id',v.business_id).maybeSingle());
     if(!business||business.id!==v.business_id||business.business_number!==v.business_number)return reply(409,{error:'business_mismatch'});
     // 2) not archived, signed agreement (same rule as portal login)
     if(!eligible(business))return reply(409,{error:'not_eligible'});
     // 3) an active seller-portal account
     const acct=await query(db.from('seller_portal_accounts').select('id,business_id,status').eq('business_id',business.id).maybeSingle());
     if(acct?.status==='blocked')return reply(409,{error:'blocked_portal'});
     if(!acct||acct.business_id!==business.id||acct.status!=='active')return reply(409,{error:'no_active_portal'});
     // 4) Friday..Thursday period
     if(!validPeriod(v.period_from,v.period_to))return reply(400,{error:'bad_period'});
     // 5) real PDF, size limit, sha256 matches the bytes
     const bytes=decodeBase64(v.pdf_base64);
     if(!bytes||bytes.length>MR_MAX_BYTES||!isPdfBytes(bytes)||await sha256Hex(bytes)!==v.sha256)return reply(400,{error:'invalid_pdf'});
     // 6) idempotency against the newest live version of this business+period (never overwrite or delete)
     const versions=async()=>(await query(db.from('business_sale_files').select('id,business_id,storage_path,version_number,version_group_id,status,deleted_at,created_at').eq('business_id',business.id).eq('portal_kind','advertising').eq('document_type','activity_report').eq('portal_period_from',v.period_from).eq('portal_period_to',v.period_to)))
      .filter((f:any)=>f.business_id===business.id&&f.status==='active'&&!f.deleted_at&&pathAllowed(f.storage_path,business.id)).sort((x:any,y:any)=>(y.version_number||1)-(x.version_number||1));
     const duplicateOf=async(list:any[])=>{const last=list[0];if(!last)return null;const s=await storedSha(last.storage_path);return s&&s.sha===v.sha256?last:null;};
     let list=await versions();let dup=await duplicateOf(list);
     if(dup)return reply(200,{ok:true,duplicate:true,file_id:dup.id,storage_path:dup.storage_path,version_number:dup.version_number,sha256:v.sha256});
     const latest=list[0];
     const version_number=latest?(latest.version_number||1)+1:1,version_group_id=latest?(latest.version_group_id||latest.id):crypto.randomUUID();
     const id=crypto.randomUUID(),path=`${business.id}/${MR_DIR}/${crypto.randomUUID()}.pdf`;
     const up=await db.storage.from(BUCKET).upload(path,new Blob([bytes as BlobPart],{type:'application/pdf'}),{contentType:'application/pdf',upsert:false});
     if(up.error)return reply(503,{error:'storage_error'});
     const ins=await db.from('business_sale_files').insert({id,business_id:business.id,category:MR_CATEGORY,file_name:v.file_name,storage_path:path,file_type:'application/pdf',file_size:bytes.length,confidentiality_level:2,uploaded_by:p.id,status:'active',source:'auto_generated',document_type:'activity_report',version_number,version_group_id,portal_visible:true,portal_kind:'advertising',portal_period_from:v.period_from,portal_period_to:v.period_to}).select('id').single();
     if(ins.error){
      // Same rule as portal-ad-reports.js: never leave an object without its row.
      await db.storage.from(BUCKET).remove([path]);
      if(ins.error.code==='23505'){list=await versions();dup=await duplicateOf(list);if(dup)return reply(200,{ok:true,duplicate:true,file_id:dup.id,storage_path:dup.storage_path,version_number:dup.version_number,sha256:v.sha256});return reply(409,{error:'conflict_retry'});}
      throw Error('database_error');
     }
     let audited=true;
     try{await query(db.from('audit_log').insert({action:'marketing_report_published',table_name:'business_sale_files',record_id:business.id,actor_id:p.id,details:{file_id:id,period_from:v.period_from,period_to:v.period_to,report_type:v.report_type,version_number,sha256:v.sha256}}));}catch{audited=false;}
     await saveRun({...runKey({business_id:business.id,period_from:v.period_from,period_to:v.period_to}),sale_file_id:id,sha256:v.sha256,pdf_status:'stored',portal_status:'uploaded_unverified',checks:{posts_in_period:v.posts_in_period,verify:null},last_verified_at:null,last_error:audited?null:'audit_log_failed'});
     return reply(200,{ok:true,duplicate:false,file_id:id,storage_path:path,version_number,sha256:v.sha256});
    }
    // verify_marketing_report: the six checks; the box counts a report as delivered only when all six are true.
    if(!uuid(b.business_id)||!uuid(b.file_id))return reply(400,{error:'invalid_request'});
    const bid=String(b.business_id).toLowerCase(),fid=String(b.file_id).toLowerCase();
    const row=await query(db.from('business_sale_files').select('id,business_id,category,document_type,file_name,file_type,storage_path,status,deleted_at,created_at,confidentiality_level,version_number,version_group_id,portal_visible,portal_kind,portal_period_from,portal_period_to').eq('id',fid).maybeSingle());
    if(!row)return reply(404,{error:'not_found'});
    const run=await query(db.from('marketing_report_runs').select('*').eq('business_id',bid).eq('period_from',row.portal_period_from).eq('period_to',row.portal_period_to).eq('report_type','weekly').maybeSingle()).catch(()=>null);
    const checks:any[]=[];const add=(n:number,name:string,ok:boolean,detail:any={})=>checks.push({check:n,name,ok,...detail});
    // 1) object exists under "<business_id>/", sha256 of the stored bytes (and equal to the published sha256, when known)
    const inPath=pathAllowed(row.storage_path,bid)&&String(row.storage_path).startsWith(`${bid}/${MR_DIR}/`);
    const stored=inPath?await storedSha(row.storage_path):null;
    add(1,'storage_object',!!stored&&isPdfBytes(stored.bytes)&&(!run?.sha256||run.sha256===stored.sha),{sha256:stored?.sha??null,reason:!inPath?'path_outside_business':!stored?'object_missing':!isPdfBytes(stored.bytes)?'not_pdf':run?.sha256&&run.sha256!==stored.sha?'sha256_mismatch':null});
    // 2) the DB row
    const bad=Object.entries({business_id:row.business_id===bid,category:row.category===MR_CATEGORY,document_type:row.document_type==='activity_report',portal_kind:row.portal_kind==='advertising',portal_visible:row.portal_visible===true,status:row.status==='active'&&!row.deleted_at,confidentiality_level:row.confidentiality_level===2,version:Number(row.version_number)>=1}).filter(([,ok])=>!ok).map(([k])=>k);
    add(2,'db_row',!bad.length,{version_number:row.version_number,reason:bad.length?'row_fields:'+bad.join(','):null});
    // 3) the owner's list shows it, newest period first
    const ownerPortal=await portalFiles(bid);const idx=ownerPortal.reports.findIndex((x:any)=>x.id===fid);
    const newestFirst=idx>=0&&ownerPortal.reports.slice(0,idx).every((x:any)=>String(x.portal_period_to)>String(row.portal_period_to));
    add(3,'owner_list',newestFirst,{position:idx,reason:idx<0?'not_listed_for_owner':!newestFirst?'not_newest_for_its_period':null});
    // 4) owner download through the same code path as the seller `file` action; the owner must be able to log in
    const business=await query(db.from('businesses').select('id,is_archived,agreement_status').eq('id',bid).maybeSingle());
    const acct=await query(db.from('seller_portal_accounts').select('id,status').eq('business_id',bid).maybeSingle());
    const own=await sellerFile(bid,fid);let ownSha:string|null=null;
    if(own){const s=await storedSha(own.f.storage_path);if(s&&isPdfBytes(s.bytes))ownSha=s.sha;}
    const canLogin=!!acct&&acct.status==='active'&&eligible(business);
    add(4,'owner_download',!!ownSha&&ownSha===stored?.sha&&canLogin,{sha256:ownSha,reason:!canLogin?'owner_cannot_log_in':!own?'not_served_to_owner':!ownSha?'download_failed':ownSha!==stored?.sha?'sha256_mismatch':null});
    // 5) cross-tenant: every OTHER active portal account gets 404 and does not see it in its list
    const others=(await query(db.from('seller_portal_accounts').select('id,business_id,status').eq('status','active'))).filter((a:any)=>a.business_id&&a.business_id!==bid);
    const leaks:string[]=[];
    for(const o of others){const hit=await sellerFile(o.business_id,fid);const listed=hit?true:publicFiles(await portalFiles(o.business_id)).some(x=>x.id===fid);if(hit||listed)leaks.push(o.id);}
    add(5,'cross_tenant',!leaks.length,{accounts_checked:others.length,reason:leaks.length?'visible_to_other_accounts:'+leaks.length:null});
    // 6) no public link: bucket still private; this path never creates signed or public URLs
    const bucket=await db.storage.getBucket(BUCKET);
    const priv=!bucket.error&&bucket.data?.public===false;
    add(6,'no_public_link',priv,{bucket_public:bucket.data?.public??null,signed_urls_created:0,reason:priv?null:bucket.error?'bucket_unreadable':'bucket_is_public'});
    const ok=checks.every(c=>c.ok),now=new Date().toISOString();
    await saveRun({...runKey({business_id:bid,period_from:row.portal_period_from,period_to:row.portal_period_to}),sale_file_id:row.id,sha256:run?.sha256??stored?.sha??null,pdf_status:stored?'stored':'missing',portal_status:ok?'uploaded_verified':'verify_failed',checks:{posts_in_period:run?.checks?.posts_in_period??null,verify:checks},last_verified_at:now,last_error:ok?null:checks.filter(c=>!c.ok).map(c=>`${c.check}:${c.reason}`).join('; ')});
    return reply(200,{ok,file_id:fid,verified_at:now,checks});
   }
   const token=req.headers.get('x-seller-token')||'';
   if(!token)return reply(401,{error:'unauthorized'});
   const s=await query(db.from('seller_portal_sessions').select('*').eq('token_hash',await digest(token)).maybeSingle());
   const a=s?await query(db.from('seller_portal_accounts').select('*').eq('id',s.account_id).maybeSingle()):null;
   const business=a?await query(db.from('businesses').select('id,internal_name,owner_name,owner_phone,city,is_archived,agreement_status,owner_language').eq('id',a.business_id).maybeSingle()):null;
   if(!sessionAllowed(s,a,business))return reply(401,{error:'unauthorized'});
   const preview=!!s.preview;
   await query(db.from('seller_portal_sessions').update({last_activity_at:new Date().toISOString()}).eq('id',s.id));
   if(action==='logout'){
    await query(db.from('seller_portal_sessions').update({revoked_at:new Date().toISOString()}).eq('id',s.id));return reply(200,{ok:true});
   }
   if(action==='change_password'){
    if(preview)return reply(403,{error:'preview_read_only'});
    const password=text(b.password,128);
    if(!strongPassword(password))return reply(400,{error:'strong_password_required'});
    if(!a.must_change_password){
     // Voluntary change from inside the portal: the current password is required.
     if(!await attempt('password:account:'+a.id,LIMITS.passwordChange))return reply(429,{error:'try_later'});
     if(!await verifyPassword(text(b.current_password,128),a.password_hash))return reply(400,{error:'wrong_current_password'});
    }
    await query(db.from('seller_portal_accounts').update({password_hash:await hashPassword(password),must_change_password:false,temporary_expires_at:null}).eq('id',a.id));
    await query(db.from('seller_portal_sessions').update({revoked_at:new Date().toISOString()}).eq('account_id',a.id).neq('id',s.id));
    await event(a.id,'password_changed');return reply(200,{ok:true});
   }
   if(a.must_change_password&&!preview)return reply(403,{error:'password_change_required'});
   if(action==='activity'){
    if(!['home','documents','matches','reports','business'].includes(b.page)||!['page_view','heartbeat'].includes(b.kind)||!Number.isInteger(b.seconds)||b.seconds<0||b.seconds>90)return reply(400,{error:'invalid_request'});
    // Preview is a management check. Do not add active time or page/heartbeat events.
    if(preview)return reply(200,{ok:true});
    await query(db.rpc('seller_portal_record_activity',{p_session:s.id,p_account:a.id,p_page:b.page,p_seconds:b.seconds,p_kind:b.kind}));return reply(200,{ok:true});
   }
   if(action==='dashboard'){
    // Own business only. Buyers: display name, agreement badge, stage, materials and
    // owner-visible notes for THIS business's matches. No contact details, other sellers, prices or commissions.
    const {is_archived:_arch,agreement_status:_agr,owner_language:_lang,...safeBusiness}=business;
    // 15.12.2026: language of the owner's portal. The owner's own choice on the page (b.lang)
    // wins; otherwise businesses.owner_language. 'he' leaves the payload exactly as before.
    const lang=preview?'he':business.owner_language==='en'?'en':['he','en','el'].includes(b.lang)?portalLang(b.lang):portalLang(business.owner_language);
    // The buyers table never blocks documents: on any error the dashboard still loads, without buyers.
    let owner:any={rows:[],activity:[],summary:{total:0,active:0,signed:0,full:0}};try{owner=await ownerMatches(business.id);}catch{owner.unavailable=true;}
    let outreach:any={rows:[],summary:{total:0}};try{outreach=await ownerOutreach(business.id);}catch{outreach.unavailable=true;}
    // Distribution never blocks the dashboard either: on any error all three channels are «טרם בוצע».
    let distribution:any;try{distribution=await ownerDistribution(business.id);}catch{distribution={channels:{vip:false,agents:false,media:false},started:false};}
    const pfiles=publicFiles(await portalFiles(business.id));
    if(lang==='en')for(const file of pfiles){
      if(file.kind==='advertising'){
        file.name='BSD Marketing Activity Report '+(file.period_to||'')+'.pdf';
        file.period_from=null;file.size=null;
      }
    }
    // «בשבוע האחרון» + «פרסומי מדיה». Precomputed by refresh_seller_portal_weekly_stats
    // (every 3 days). Real counts only. A missing row or a query error leaves both
    // blocks null and does not block the dashboard. Facebook rows come from
    // business_facebook_posts, which must be synced from Adam's posting log.
    // impressions stays null until he records a real number; the portal hides it.
    // Weekly figures are totals that include repeats: site_entries (sessions),
    // for_sale_views and business_views (count(*) page views). *_visitors stays
    // in the table and is not returned.
    let weekly:any=null,media:any=null;
    try{
      const w=await db.from('seller_portal_weekly_stats').select('site_entries,for_sale_views,business_views,window_start,window_end').eq('business_id',business.id).maybeSingle();
      if(!w.error&&w.data)weekly=w.data;
      const f=await db.from('business_facebook_posts').select('platform,group_name,status,member_count,impressions,posted_at').eq('business_id',business.id).order('posted_at',{ascending:false}).limit(1000);
      if(!f.error&&Array.isArray(f.data)){
        const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
        const part=(k:string)=>day.find(x=>x.type===k)?.value||'';
        const today=Date.UTC(Number(part('year')),Number(part('month'))-1,Number(part('day')));
        const start=new Date(today-7*86400000).toISOString().slice(0,10);
        const end=new Date(today).toISOString().slice(0,10);
        const localDate=(v:string)=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(v));
        const rows=f.data.filter((v:any)=>v.posted_at).map((v:any)=>({...v,posted_on:localDate(v.posted_at)}));
        const summarize=(rs:any[])=>({group_posts:rs.length,group_members:rs.reduce((n:number,v:any)=>n+(Number(v.member_count)||0),0),impressions:rs.some((v:any)=>v.impressions!=null)?rs.reduce((n:number,v:any)=>n+(Number(v.impressions)||0),0):null,published:rs.filter((v:any)=>['active','published'].includes(v.status)).length,pending:rs.filter((v:any)=>v.status==='pending_admin').length,posts:rs});
        const week=summarize(rows.filter((v:any)=>v.posted_on>=start&&v.posted_on<end));
        media={scope:'week',...week,cumulative:summarize(rows),window_start:start,window_end:end,truncated:f.data.length===1000};
      }
    }catch{}
    // 20.10.2026: «מה עשינו לאחרונה» — built only from rows already scoped to THIS business above.
    const timeline=buildTimeline({cards:owner.rows||[],outreach:outreach.rows||[],reports:pfiles.filter((f:any)=>f.kind==='advertising')});
    const payload={ok:true,preview,business:safeBusiness,files:pfiles,timeline,matches:owner.rows,match_activity:owner.activity||[],match_summary:owner.summary,...(owner.unavailable?{matches_unavailable:true}:{}),outreach:outreach.rows,outreach_summary:outreach.summary,...(outreach.unavailable?{outreach_unavailable:true}:{}),distribution,weekly,media,update:a.client_update?{message:a.client_update,date:a.client_updated_at}:null,contact:{phone:opts.phone}};
    if(lang==='he')return reply(200,{...payload,lang,owner_language:portalLang(business.owner_language)});
    const localized=await localizePayload(db,payload,lang,opts.translate||{});
    return reply(200,{...localized,lang,owner_language:portalLang(business.owner_language)});
   }
   if(action==='file'){
    if(!uuid(b.file_id)||!['view','download'].includes(b.mode))return reply(404,{error:'not_found'});
    const found=await sellerFile(business.id,b.file_id,b.file_source);
    if(!found)return reply(404,{error:'not_found'});
    const {f,extra}=found;
    // Stream the original file through the authenticated API. Never expose a bearer storage URL.
    let path=f.storage_path;
    if(!preview&&business.owner_language==='en'&&f.portal_kind==='advertising'&&f.portal_period_to){
     // Resolve only the authorised business and exact report week. Staff keep the original file.
     const run=await db.from('ad_report_weekly_runs').select('id').eq('business_id',business.id).eq('week_of',f.portal_period_to).in('email_status',['sent','partial']).maybeSingle();
     if(run.data?.id)path=business.id+'/seller-portal-ad-reports/en/'+run.data.id+'.pdf';
    }
    const r=await db.storage.from(BUCKET).download(path);if(r.error||!r.data)return reply(404,{error:'not_found'});
    const bytes=await r.data.arrayBuffer();
    if(!preview&&business.owner_language==='en'&&!await englishPdf(new Uint8Array(bytes)))return reply(422,{error:'english_pdf_required'});
    if(!extra&&new TextDecoder().decode(bytes.slice(0,5))!=='%PDF-')return reply(422,{error:'invalid_pdf'});
    const mime=extra?(extraFileType(f.storage_path)?.mime||'application/octet-stream'):'application/pdf';
    if(!preview)await event(a.id,(f.portal_kind==='advertising'?'report_':'document_')+(b.mode==='view'?'view':'download'),extra?null:f.id,null,null,extra?f.id:null);
    const inline=b.mode==='view'&&(mime==='application/pdf'||mime.startsWith('image/'));
    return new Response(bytes,{headers:{...headers,'Content-Type':mime,'Content-Disposition':`${inline?'inline':'attachment'}; filename="file"; filename*=UTF-8''${encodeURIComponent(!preview&&business.owner_language==='en'?'BSD Document.pdf':f.file_name)}`}});
   }
   if(action==='message'){
    if(preview)return reply(403,{error:'preview_read_only'});
    if(!text(b.message,2000))return reply(400,{error:'invalid_request'});
    await query(db.from('seller_portal_requests').insert({account_id:a.id,kind:'message',requester_name:business.owner_name||a.username,business_name:business.internal_name,phone:business.owner_phone||'',message:text(b.message,2000)}));await event(a.id,'message');return reply(200,{ok:true});
   }
   return reply(400,{error:'invalid_action'});
  }catch{return reply(503,{error:'temporarily_unavailable'});}
 };
}
