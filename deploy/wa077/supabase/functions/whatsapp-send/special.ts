import {englishName} from './language.ts';
import {englishStored} from './english-pdf.ts';
import {deliver,safeFilename,safeTextParam,UUID_RE,windowOpen,SHORT_CODE_RE} from '../_shared/whatsapp.ts';
import {TEMPLATES,AGREEMENT_KIND_LABELS} from '../_shared/whatsapp-templates.ts';
import {activationToken,digest,randomText,PENDING_ACTIVATION} from '../_shared/portal-security.ts';
import {saleFiles} from '../_shared/wa-files.ts';

const fail=(error:string,status=409)=>({ok:false,error,status});
function greeting(name:string,now=new Date()){
  const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jerusalem',hour:'2-digit',hourCycle:'h23'}).format(now));
  const wish=hour<5?'':hour<12?'בוקר טוב':hour<16?'צהריים טובים':hour<18?'אחר צהריים טובים':'ערב טוב';
  return name+(wish?', '+wish:'');
}
const signed='יש הסכם חתום';
export async function specialSend(deps:any,t:any,b:any,prof:any,userId:string,jwt:string,now:Date){
 const {db,cfg,store}=deps, {record:r,conv,to}=t, requestId=String(b.client_request_id||'');
 const purpose=String(b.purpose),manager=['admin','manager'].includes(prof.role);
 if(!r||!UUID_RE.test(requestId)||!['portal','sale','signed','pdf','broker','vip','presentations','anonymous','broker_followup'].includes(purpose))return fail('bad_record',400);
 if(!manager&&!['sale','broker','broker_followup'].includes(purpose))return fail('forbidden_record',403);
 if(r.is_archived)return fail('archived');
 if(b.confirmed_service!==true)return fail('no_consent',403);
 if(r.opt_out_at||await store.suppressed(to))return fail('opted_out',403);
 if(cfg.mode==='dry_run'&&!cfg.testNumbers.includes(to))return fail('dry_run_number_not_allowed',403);
 if(!['live','dry_run'].includes(cfg.mode)||cfg.provider!=='twilio')return fail('disabled');
 const previous=await store.byRequestId(requestId);
 if(previous)return fail('duplicate');
 const locked=r.language==='en';
 if(locked&&['vip','broker'].includes(purpose))return fail('english_only');
 const name=locked?englishName(r.name):safeTextParam(String(r.name||'').trim().split(/\s+/)[0],30)||'לקוח';
 // A single, explicitly requested service delivery, without changing the saved channel or marketing consent.
 const record={...r,channel:'api',opt_in:true};
 const base={to,conversation:conv,record,sentBy:userId,requestId,purpose};
 let code=activationToken(),files:any[]=[],account:any,lang=locked||b.language==='en'?'en':'he';
 const port=purpose==='portal';
 if(purpose==='broker_followup'){
   if(r.table!=='brokers'||(!manager&&prof.role!=='agent_authorized'))return fail('forbidden_record',403);
   if(locked||r.language!=='he'||await deps.db.rpc('bsd_english_contact',{p_phone:to}).then((q:any)=>q.error||q.data!==false))return fail('english_only');
   const template=TEMPLATES.bsd_broker_deal_status_he;
   if(cfg.twilio.contentSids[template.name]!=='HX031cb86205e0043d4bdce0dd7e62ca5c')return fail('template_not_ready');
   const {data:broker,error}=await db.from('brokers').select('first_name,full_name,created_by,handled_by,status,is_archived').eq('id',r.id).single();
   if(error||!broker||broker.is_archived||broker.status!=='פעיל'||(!manager&&![broker.created_by,broker.handled_by].includes(userId)))return fail('forbidden_record',403);
   const ids=b.business_ids;
   if(!Array.isArray(ids)||ids.length>30||ids.some((id:unknown)=>typeof id!=='string'||!UUID_RE.test(id))||new Set(ids).size!==ids.length)return fail('bad_param',400);
   if(b.code==='estate_transfer'){
     // These are handoff IDs, checked with the caller's estate permissions.
     if(!ids.length || !await deps.access.estateTransfers(jwt,r.id,ids))return fail('forbidden_record',403);
   }else{
   const deals=db.from('broker_deal_transfers').select('business_id').eq('broker_id',r.id);
   const links=await (ids.length?deals.in('business_id',ids):deals.limit(1));
   if(links.error||links.data?.length!==(ids.length||1)||(!ids.length&&b.deal_subject!=='העסקאות'))return fail('forbidden_record',403);
   }
   const first=safeTextParam((broker.first_name?.trim()||broker.full_name?.trim()||'').split(/\s+/)[0],30);
   const subject=safeTextParam(b.deal_subject,240);
   if(!first||!subject||subject!==b.deal_subject||!/^[-\p{L}\p{M}\d '".,()׳״\/]+$/u.test(subject))return fail('bad_param',400);
   const address=greeting(first,now);
   if(b.text!==template.body.replace('{{1}}',address).replace('{{2}}',subject))return fail('stale_broker_preview');
   return deliver(cfg,store,deps.fetch,{...base,kind:'template',template,values:[address,subject]},now);
 }
 if(port){
  if(r.table!=='businesses'||r.agreement_status!==signed)return fail('signed_agreement_required');
  const a=await db.from('seller_portal_accounts').select('id,status,activation_token_hash').eq('business_id',r.id).maybeSingle();
  if(a.error||a.data&&a.data.status!=='active')return fail('portal_blocked');
  account=a.data;
 }else if(purpose==='broker'){
  if(r.table!=='brokers'||(!manager&&!prof.can_send_agreement)||!SHORT_CODE_RE.test(b.code))return fail('forbidden_agreement');
  const link=await store.latestShortLink('agreement',r.table,r.id);
  if(!link||link.code!==b.code)return fail('bad_signing_url');
  return deliver(cfg,store,deps.fetch,{...base,kind:'template',template:TEMPLATES.bsd_agreement_to_sign,values:[name,AGREEMENT_KIND_LABELS.broker],urlCode:b.code},now);
 }else if(purpose==='vip'){
  if(r.table!=='leads'||!(await db.from('vip_accounts').select('id').eq('buyer_id',r.id).eq('status','active').maybeSingle()).data)return fail('vip_inactive');
  code=await store.createShortLink({kind:'vip',record_table:r.table,record_id:r.id,created_by:userId,target_url:'https://www.bsd-bbi.co.il/vip/',expires_at:new Date(+now+86400000).toISOString()});
  return deliver(cfg,store,deps.fetch,{...base,kind:'template',template:TEMPLATES.bsd_vip_link,values:[name],urlCode:code},now);
 }else if(purpose==='sale'){
  files=await saleFiles(db,userId,r,b.business_id,b.file_ids);
  if(!files)return fail('forbidden_document',403);
 }else if(purpose==='presentations'){
  const ids=b.business_ids;
  if(r.table!=='leads'||!['נשלח הסכם לחתימה',signed].includes(r.agreement_status)||!Array.isArray(ids)||!ids.length||ids.length>12||ids.some(i=>!UUID_RE.test(i)))return fail('forbidden_document',403);
  const a=await db.from('businesses').select('id,anon_presentation_path').in('id',ids).eq('is_archived',false);
  if(!a.data||a.data.length!==ids.length)return fail('forbidden_document',403);
  for(const id of ids){
    const path=a.data.find((x:any)=>x.id===id)?.anon_presentation_path;
    if(!path?.startsWith(id+'/anon/')||!path.endsWith('.pdf')||path.includes('..')||!await deps.access.storagePath(jwt,path))return fail('forbidden_document',403);
    files.push({path,name:'Presentation'+(files.length+1)+'.pdf',biz:id});
  }
 }else if(purpose==='signed'){
  const {data}=await db.from(r.table).select('agreement_pdf_path').eq('id',r.id).single();
  if(r.agreement_status!==signed||!data?.agreement_pdf_path||!await deps.access.storagePath(jwt,data.agreement_pdf_path))return fail('forbidden_document',403);
  files=[{path:data.agreement_pdf_path,name:'BSD-Agreement.pdf'}];
 }else{
  if((r.table==='brokers')!==(purpose==='anonymous')||!Array.isArray(b.documents)||!b.documents.length||b.documents.length>12)return fail('bad_document');
  if(purpose==='anonymous'){
   const ids=b.business_ids;
   if(!Array.isArray(ids)||ids.length!==b.documents.length||ids.some(i=>!UUID_RE.test(i)))return fail('forbidden_document',403);
   const a=await db.from('businesses').select('id,anon_summary').in('id',ids).eq('is_archived',false);
   if(a.data?.length!==ids.length||a.data.some((x:any)=>!x.anon_summary))return fail('forbidden_document',403);
  }
  for(const d of b.documents){
   const path=String(d.storage_path||'');
   if(!path.startsWith('whatsapp-outbound/'+conv.id+'/')||path.includes('..')||!await deps.access.storagePath(jwt,path))return fail('forbidden_document',403);
   const info=await store.objectInfo(path);
   if(!info||info.mime!=='application/pdf'||!info.size||info.size>16000000)return fail('bad_document');
   files.push({path,name:safeFilename(d.filename,'document.pdf'),biz:b.business_ids?.[files.length]});
  }
 }
 for(const file of files){
  const info=await store.objectInfo(file.path);
  if(!info?.version||!info.size)return fail('document_not_found');
  if(lang==='en'){
   if(!await englishStored(db,file.path))return fail('english_pdf');
   file.name='BSD Document '+(files.indexOf(file)+1)+'.pdf';
  }
  file.version=info.version;
 }
 const template=TEMPLATES['bsd_'+(port?'portal_requested':'documents')+'_'+lang];
 const available=!!cfg.twilio.contentSids[template.name];
 if(!available&&!windowOpen(conv.last_inbound_at,now))return fail('template_not_ready');
 const expiry=new Date(+now+(port?86400000:3600000)).toISOString(),token_hash=await digest(code);
 const links=()=>db.from('wa_delivery_links');
 const {error}=await links().insert({request_id:requestId,token_hash,record_table:r.table,record_id:r.id,actor_id:userId,purpose,files,expires_at:expiry,requested_by_client:true});
 if(error)return fail(error.code==='23505'?'duplicate':'record_failed');
 const prefix='https://baruchezon.github.io/BSD-CRM/'+(port?'portal/'+(lang==='en'?'?lang=en':'')+'#activate=':'share077.html'+(lang==='en'?'?lang=en':'')+'#');
 const text=template.body.replace('{{1}}',name)+'\n'+prefix+code;
 const result=await deliver(cfg,store,deps.fetch,available?{...base,kind:'template',template,values:[name],urlCode:code}:{...base,kind:'text',text,privateLink:true},now);
 if(!result.ok||result.duplicate||!result.id){
  await links().update({revoked_at:new Date().toISOString()}).eq('request_id',requestId);
  return result.duplicate?fail('duplicate'):result;
 }
 const saved=await links().update({message_id:result.id}).eq('request_id',requestId);
 if(saved.error)return fail('sent_not_saved',500);
 if(port){
  const pair={activation_token_hash:token_hash,activation_expires_at:expiry};
  const accounts=()=>db.from('seller_portal_accounts');
  if(account){
   let q=accounts().update(pair).eq('id',account.id).eq('status','active');
   q=account.activation_token_hash?q.eq('activation_token_hash',account.activation_token_hash):q.is('activation_token_hash',null);
   if(!(await q.select('id').maybeSingle()).data)return fail('sent_not_saved',500);
  }else{
   let created=false;
   for(let i=0;i<5;i++){
    const a=await accounts().insert({...pair,username:randomText(1,'123456789')+randomText(4,'0123456789'),business_id:r.id,created_by:userId,status:'active',password_hash:PENDING_ACTIVATION,must_change_password:true,temporary_expires_at:expiry});
    if(!a.error){created=true;break}if(a.error.code!=='23505')break;
   }
   if(!created)return fail('sent_not_saved',500);
  }
 }
 return result;
}
