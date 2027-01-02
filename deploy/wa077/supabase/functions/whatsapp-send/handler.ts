import {deliveryStatus} from './delivery.ts';
import {resolveRecipient,belongsElsewhere,cardNumbers} from './recipient.ts';
import {englishText} from './language.ts';
import {englishStored} from './english-pdf.ts';
// whatsapp-send - every outbound WhatsApp from the CRM (Cloud API, +972 77-444-6707). NOT deployed.
// Deploy with verify_jwt = true. Caller = active CRM user (Supabase JWT). Actions:
//   status, list_templates, send_template, send_agreement, send_text, send_document, upload_url, media_url
// All sending goes through deliver() in _shared/whatsapp.ts: mode (off/simulate/dry_run/live), per-record
// channel flag ('api'), phone-on-record, 24h window, consent/opt-out, rate limits, idempotency, logging.
import {refreshApproved,refreshPaymentApproval} from './approved.ts';
import { specialSend } from './special.ts';
import {
  cleanFreeText, deliver, randomCode, RECORD_TABLES, safeFilename, safeTextParam, SHORT_CODE_RE, storageSafeName, toE164, UUID_RE,
  windowClosesAt, windowOpen, type Conversation, type RecordTable, type WaConfig, type WaRecord, credentialsPresent } from '../_shared/whatsapp.ts';
import { AGREEMENT_KIND_LABELS, TEMPLATES, type TemplateDef } from '../_shared/whatsapp-templates.ts';

export interface Access {
  record(jwt: string, table: RecordTable, id: string): Promise<boolean>;
  conversation(jwt: string, conversationId: string): Promise<boolean>;
  storagePath(jwt: string, path: string): Promise<boolean>;
}
export interface SendDeps {
  db?: any;
  cfg: WaConfig; store: any; access: Access; fetch: typeof fetch; origins: string[]; now?: () => Date;
  allowedTargetHosts?: string[];
}

const SEND_ROLES = new Set(['admin', 'manager', 'agent_authorized', 'agent', 'user']);
const FULL = new Set(['admin', 'manager']);
export const DEFAULT_TARGET_HOSTS = ['baruchezon.github.io', 'www.bsd-bbi.co.il', 'bsd-bbi.co.il'];
export const SIGNING_PAGES: Record<string, string> = {
  'bsd-contract-signing-seller.html': 'seller', 'bsd-contract-signing-buyer.html': 'buyer', 'bsd-contract-signing-broker.html': 'broker',
};
const LINK_KIND: Record<string, string> = {
  bsd_agreement_to_sign: 'agreement', bsd_signing_reminder: 'agreement', bsd_portal_access: 'portal', bsd_vip_link: 'vip', bsd_training_form: 'training',
};
const LINK_TTL_DAYS: Record<string, number> = { agreement: 60, portal: 3, vip: 14, training: 30 };

export function firstName(name: string | null | undefined): string {
  return safeTextParam(String(name || '').trim().split(/\s+/)[0], 30) || 'לקוח';
}

// Long signing URL -> short-link target. The record id travels inside the redirect target (rid=), never in the message.
export function agreementTarget(url: string, table: RecordTable, id: string, hosts: string[]): { target: string; kind: string } | null {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'https:' || !hosts.includes(u.hostname)) return null;
  const page = u.pathname.split('/').pop() || '';
  const kind = SIGNING_PAGES[page];
  if (!kind || !u.pathname.startsWith('/bsd-contracts/')) return null;
  if ((kind === 'broker') !== (table === 'brokers')) return null;
  u.searchParams.set('rid', id);
  u.searchParams.set('rt', table);
  return { target: u.toString(), kind };
}
export function linkTarget(url: string, hosts: string[]): string | null {
  try { const u = new URL(url); return u.protocol === 'https:' && hosts.includes(u.hostname) ? u.toString() : null; } catch { return null; }
}

export function createSendHandler(deps: SendDeps) {
  const now = deps.now || (() => new Date());
  const hosts = deps.allowedTargetHosts?.length ? deps.allowedTargetHosts : DEFAULT_TARGET_HOSTS;
  const cors = (req: Request) => {
    const o = req.headers.get('origin') || '';
    return { 'Access-Control-Allow-Origin': deps.origins.includes(o) ? o : (deps.origins[0] || 'null'), 'Vary': 'Origin',
      'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
  };
  const json = (req: Request, status: number, body: Record<string, unknown>) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'Content-Type': 'application/json; charset=utf-8' } });

  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
    if (req.method !== 'POST') return json(req, 405, { ok: false, error: 'method_not_allowed' });
    const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
    if (!jwt) return json(req, 401, { ok: false, error: 'unauthorized' });
    const userId = await deps.store.userFromJwt(jwt).catch(() => null);
    if (!userId) return json(req, 401, { ok: false, error: 'unauthorized' });
    const prof = await deps.store.profile(userId);
    if (!prof || prof.status !== 'active' || !SEND_ROLES.has(String(prof.role))) return json(req, 403, { ok: false, error: 'forbidden_role' });
    let body: any;
    try { body = await req.json(); } catch { return json(req, 400, { ok: false, error: 'bad_json' }); }
    const action = String(body?.action || '');
    const cfg = deps.cfg;

    const loadRecord = async (): Promise<WaRecord | Response> => {
      const table = body?.record?.table as RecordTable, id = String(body?.record?.id || '');
      if (!RECORD_TABLES.includes(table) || !UUID_RE.test(id)) return json(req, 400, { ok: false, error: 'bad_record' });
      if (!(await deps.access.record(jwt, table, id))) return json(req, 403, { ok: false, error: 'forbidden_record' });
      const r = await deps.store.record(table, id);
      if (!r) return json(req, 404, { ok: false, error: 'record_not_found' });
      return r;
    };
    const phoneError = (code:string) => json(req,
      code==='bad_phone'?422:['phone_check_failed','disabled'].includes(code)?503:['opted_out','phone_not_on_record','dry_run_number_not_allowed'].includes(code)?403:409,
      {ok:false,error:code});
    async function englishPhone(phone:string){
      if(!deps.db?.rpc)return false;
      const {data,error}=await deps.db.rpc('bsd_english_contact',{p_phone:phone});
      if(error||typeof data!=='boolean')throw Error('language_unavailable');
      return data;
    }
    if(action==='prepare_personal'){
      const to=toE164(body.phone)||toE164('+'+String(body.phone));
      if(!to||typeof body.text!=='string')return json(req,400,{ok:false,error:'bad_phone'});
      const r=body.record?await loadRecord():null;
      if(r instanceof Response)return r;
      try{
        const en=r?.language==='en'||await englishPhone(to);
        return json(req,200,{ok:true,text:en?await englishText(body.text,deps.fetch):body.text,language:en?'en':'he'});
      }catch{return json(req,409,{ok:false,error:'language_unavailable'})}
    }
    const target = async (): Promise<{ conv: Conversation; record: WaRecord | null; to: string } | Response> => {
      if (body?.conversation_id) {
        if (body.record || body.confirmed_phone) return phoneError('phone_changed');
        const cid = String(body.conversation_id);
        if (!UUID_RE.test(cid)) return json(req, 400, { ok: false, error: 'bad_conversation' });
        if (!(await deps.access.conversation(jwt, cid))) return json(req, 403, { ok: false, error: 'forbidden_conversation' });
        const conv = await deps.store.conversationById(cid);
        if (!conv) return json(req, 404, { ok: false, error: 'conversation_not_found' });
        if (Object.hasOwn(body,'phone') && toE164(body.phone)!==conv.phone_e164) return phoneError('phone_changed');
        const record = conv.record_table && conv.record_id ? await deps.store.record(conv.record_table, conv.record_id) : null;
        if(conv.record_id&&!record)return json(req,409,{ok:false,error:'record_not_found'});
        try{
          if(record?.language!=='en'&&await englishPhone(conv.phone_e164)){
            if(!record)return json(req,409,{ok:false,error:'link_english_card'});
            record.language='en';
          }
        }catch{return json(req,409,{ok:false,error:'language_unavailable'})}
        return { conv, record, to: conv.phone_e164 };
      }
      const r = await loadRecord();
      if (r instanceof Response) return r;
      const result=await resolveRecipient(r,body,FULL.has(prof.role),deps,false);
      if (!result.to) return phoneError(result.error || 'bad_phone');
      const {to,corrected,record}=result;
      if(r.table==='brokers'&&deps.db&&(await deps.db.from('brokers').select('status').eq('id',r.id).single()).data?.status!=='פעיל')return json(req,403,{ok:false,error:'broker_blocked'});
      // Avoid relinking a contact's existing inbox or moving history during a one-off send.
      const conv = await deps.store.conversation(to, corrected ? null : { table: r.table, id: r.id });
      if (!conv || conv.phone_e164!==to || (corrected && belongsElsewhere(conv,r))) return phoneError('phone_in_use');
      return { conv, record, to };
    };
    const documentFrom = async (d: any, conv: Conversation) => {
      const path = String(d?.storage_path || '');
      if (!path || path.includes('..') || path.startsWith('/')) return { error: 'bad_document' };
      if (!(await deps.access.storagePath(jwt, path))) return { error: 'forbidden_document' };
      if (path.startsWith('whatsapp-outbound/') && !path.startsWith(`whatsapp-outbound/${conv.id}/`)) return { error: 'forbidden_document' };
      const info = await deps.store.objectInfo(path);
      if (!info) return { error: 'document_not_found' };
      const filename = safeFilename(d?.filename || path.split('/').pop(), 'document.pdf');
      const link = await deps.store.signedUrl(path, 3600);
      return { link, filename, storagePath: path, mime: info.mime, size: info.size };
    };
    const reply = (r: any) => json(req, r.status || (r.ok ? 200 : 400), r);


    // A direct service message never restores, links or sends on behalf of an archived card.
    // Apply the same decision at search, preview and send, including opt-outs in the archive.
    async function directBlock(to:string,matches:any[],conv:Conversation|null):Promise<string|null>{
      if(!FULL.has(prof.role))return 'forbidden_role';
      if(to==='972774446707'||to===cfg.twilio.from)return 'self_phone';
      if(cfg.provider!=='twilio'||cfg.twilio.from!=='972774446707'||!credentialsPresent(cfg)||
         !['live','dry_run'].includes(cfg.mode))return 'disabled';
      if(cfg.mode==='dry_run'&&!cfg.testNumbers.includes(to))return 'dry_run_number_not_allowed';
      if(matches.some(m=>m?.is_archived!==true))return 'phone_in_use';
      if(conv&&(conv.phone_e164!==to||conv.record_id||!await deps.access.conversation(jwt,conv.id)))return 'phone_in_use';
      if(await deps.store.suppressed(to))return 'opted_out';
      for(const m of matches){
        if(!RECORD_TABLES.includes(m.kind)||!UUID_RE.test(m.id)||!await deps.access.record(jwt,m.kind,m.id))return 'phone_in_use';
        const r=await deps.store.record(m.kind,m.id);
        if(!r||r.is_archived!==true||!cardNumbers(r).includes(to))return 'phone_check_failed';
        if(r.opt_out_at&&!(Date.parse(r.opt_in_at)>Date.parse(r.opt_out_at)))return 'opted_out';
      }
      return null;
    }
    // Payment templates can only carry a link issued for this exact request by the finance server.
    async function verifiedPayment(to:string,record:{table:string,id:string}|null):Promise<string[]|null>{
      const p=body.payment,key=String(body.crm_apikey||'');
      if(!FULL.has(prof.role)||cfg.provider!=='twilio'||body.confirmed_service!==true||toE164(body.confirmed_phone)!==to||!p||!key.startsWith('sb_publishable_')||!UUID_RE.test(String(p.request_id||''))||toE164('+'+String(p.phone||'').replace(/^\+/,''))!==to)return null;
      if(record?(p.record?.table!==record.table||p.record?.id!==record.id):p.record!=null)return null;
      try{
        const res=await deps.fetch('https://qwpgxoxgxuyvjfrfshea.supabase.co/functions/v1/nexus-bsd-payment-link',{method:'POST',headers:{'content-type':'application/json','authorization':'Bearer '+jwt,'x-crm-apikey':key},body:JSON.stringify({action:'verify',request_id:p.request_id,name:p.name,phone:p.phone,email:p.email,description:p.description,amount_agorot:p.amount_agorot,record:p.record??null,receipt_requested:p.receipt_requested===true}),signal:AbortSignal.timeout(10000)});
        if(!res.ok)return null;
        const v=await res.json(),url=new URL(v.url),host=url.hostname;
        if(v.ok!==true||!Number.isSafeInteger(v.amount_agorot)||v.amount_agorot<1||v.amount_agorot>1000000000||url.protocol!=='https:'||url.username||url.password||url.port||url.hash||!((host==='baruchezon.github.io'&&url.pathname==='/BSD-CRM/payment-checkout.html'&&[...url.searchParams.keys()].length===1&&UUID_RE.test(url.searchParams.get('k')||''))||host==='secure.cardcom.solutions'||host==='secure.cardcom.co.il'||(host.endsWith('.invoice4u.co.il')&&!['private.invoice4u.co.il','api.invoice4u.co.il','account.invoice4u.co.il'].includes(host)))||/login|auth|admin|refund/i.test(url.pathname)||url.pathname==='/'||url.toString().length>2000)return null;
        return [(v.amount_agorot/100).toFixed(2),url.toString()];
      }catch{return null;}
    }
    if (action === 'direct_status' || action === 'send_direct') {
      await refreshApproved(cfg,deps.fetch);
      if (!FULL.has(prof.role)) return json(req,403,{ok:false,error:'forbidden_role'});
      const paymentStatus=(body.payment_check===true||body.template==='bsd_payment_request_he')?await refreshPaymentApproval(cfg,deps.fetch):null;
      const to=toE164(body.phone);
      if (!to || body.record || body.conversation_id) return phoneError('bad_phone');
      if(!deps.db)return phoneError('phone_check_failed');
      const allowedTemplates=['bsd_lead_followup','bsd_meeting_summary','bsd_payment_request_he'];
      let conv: Conversation|null;
      let english=false,archivedOnly=false;
      try {
        const {data,error}=await deps.db.rpc('wa_match_phone',{p_e164:to});
        if(error || !Array.isArray(data)) return phoneError('phone_check_failed');
        conv=await deps.store.conversationOrNull(to);
        const blocked=await directBlock(to,data,conv);
        if(blocked)return phoneError(blocked);
        archivedOnly=data.length>0;
        english=await englishPhone(to);
      }catch{return phoneError('phone_check_failed')}
      const open=windowOpen(conv?.last_inbound_at,now());
      const templates=english?[]:allowedTemplates.filter(n=>!!cfg.twilio.contentSids[n]).map(n=>TEMPLATES[n]).filter(Boolean);
      if(action==='direct_status')return json(req,200,{ok:true,phone:to,archived_only:archivedOnly,payment_template_status:paymentStatus,window_open:open,window_closes_at:windowClosesAt(conv?.last_inbound_at),templates:templates.map(t=>({name:t.name,description:t.description,body:t.body,params:t.params})),language:english?'en':'he'});
      if(body.confirmed_service!==true || toE164(body.confirmed_phone)!==to) return json(req,403,{ok:false,error:'no_consent'});
      if(!UUID_RE.test(String(body.client_request_id||'')))return json(req,400,{ok:false,error:'client_request_id_required'});
      let kind:'text'|'template', def:TemplateDef|undefined, values:string[]|undefined, text:string|undefined;
      if(body.template){
        def=templates.find(t=>t.name===body.template);
        if(!def)return json(req,409,{ok:false,error:'template_not_ready',payment_template_status:paymentStatus});
        kind='template';values=[];
        if(def.name==='bsd_payment_request_he'){const verified=await verifiedPayment(to,null);if(!verified)return json(req,403,{ok:false,error:'payment_not_verified'});values=verified;}
        else for(const p of def.params){
          const raw=body.values?.[p.key];
          const val=typeof raw==='string'&&raw.trim().length<=p.max?safeTextParam(raw,p.max):null;
          if(!val||(/date/.test(p.key)&&!/^\d{2}\.\d{2}\.20\d{2}$/.test(val)))return json(req,400,{ok:false,error:'bad_param'});
          values.push(val);
        }
      }else{
        if(!open)return json(req,409,{ok:false,error:'window_closed_use_template'});
        if(typeof body.text!=='string'||body.text.length>1600)return json(req,400,{ok:false,error:'too_long'});
        text=cleanFreeText(body.text,1600);
        if(!text)return json(req,400,{ok:false,error:'empty_text'});
        if(english&&/[\u0590-\u05ff]/.test(text))return json(req,409,{ok:false,error:'english_only'});
        kind='text';
      }
      try {
        const current=await deps.store.conversation(to,null);
        if(!current||current.phone_e164!==to||current.record_id||!await deps.access.conversation(jwt,current.id))return phoneError('phone_in_use');
        return reply(await deliver(cfg,deps.store,deps.fetch,{kind,to,conversation:current,record:null,sentBy:userId,
          requestId:body.client_request_id,template:def,values,text,manualUnlinkedUtility:kind==='template',purpose:'manual_number_077'},now()));
      }catch{return json(req,503,{ok:false,error:'uncertain'})}
    }

    if(action==='delivery_status'){
      try{return reply(await deliveryStatus(deps,jwt,body,now))}
      catch{return json(req,503,{ok:false,error:'delivery_unavailable'})}
    }
    if(action==='find_recipient'){
      const to=toE164(body.phone);
      if(!to||!deps.db)return phoneError('bad_phone');
      const {data,error}=await deps.db.rpc('wa_match_phone',{p_e164:to});
      if(error||!Array.isArray(data))return phoneError('phone_check_failed');
      const records=[];
      for(const m of data.filter((v:any)=>!v.is_archived).slice(0,30)){
        if(!RECORD_TABLES.includes(m.kind)||!await deps.access.record(jwt,m.kind,m.id))continue;
        const r=await deps.store.record(m.kind,m.id);
        if(r&&!r.is_archived&&cardNumbers(r).includes(to))records.push({table:r.table,id:r.id,name:r.name,phone:to});
      }
      const conv=await deps.store.conversationOrNull(to);
      const cid=conv&&await deps.access.conversation(jwt,conv.id)?conv.id:null;
      let direct;
      if(!records.length&&FULL.has(prof.role)){
        try{
          const reason=await directBlock(to,data,conv);
          direct={allowed:!reason,reason,archived_only:!reason&&data.length>0};
        }catch{return phoneError('phone_check_failed')}
      }
      return json(req,200,{ok:true,records,conversation_id:cid,direct});
    }
    if(action==='broker_target'&&deps.db&&SHORT_CODE_RE.test(body.code)){
      const {data}=await deps.db.from('whatsapp_short_links').select('record_id').eq('code',body.code).eq('kind','agreement').eq('record_table','brokers').is('revoked_at',null).gt('expires_at',now().toISOString()).maybeSingle();
      if(!data||!await deps.access.record(jwt,'brokers',data.record_id))return json(req,403,{ok:false,error:'forbidden_record'});
      return json(req,200,{ok:true,record_id:data.record_id});
    }
    if(deps.db&&['status','send_package','send_template','list_templates'].includes(action))await refreshApproved(cfg,deps.fetch);
    if (action === 'status') {
      const out: Record<string, unknown> = { ok: true, mode: cfg.mode, configured: cfg.mode === 'simulate' || credentialsPresent(cfg), provider: cfg.provider,
        test_numbers: cfg.testNumbers.map(n => n.slice(0, 5) + '•••' + n.slice(-3)) };
      if(body.payment_check===true&&FULL.has(prof.role))out.payment_template_status=await refreshPaymentApproval(cfg,deps.fetch);
      if (body?.record) {
        const r = await loadRecord();
        if (r instanceof Response) return r;
        const result=await resolveRecipient(r,body,FULL.has(prof.role),deps,true);
        if (!result.to && body.check_phone===true) return phoneError(result.error || 'bad_phone');
        const to=result.to || null;
        const conv = to ? (result.corrected ? result.conv : await deps.store.conversationOrNull(to)) : null;
        // Status is used by every channel picker and must reflect the central suppression list,
        // including when the number still matches the original card.
        let suppressed=false;
        try{if(to)suppressed=await deps.store.suppressed(to);}catch{return phoneError('phone_check_failed');}
        out.ready=Object.keys(cfg.twilio.contentSids);
        out.test_allowed=!!to&&cfg.testNumbers.includes(to);
        out.record = { name:r.name, language:result.record?.language || r.language,
          card_phone:cardNumbers(r)[0] || null, corrected:!!result.corrected, channel: r.channel, phone: to, opt_in: r.opt_in, opted_out: suppressed || (!!r.opt_out_at && (!r.opt_in_at || r.opt_out_at >= r.opt_in_at)),
          marketing_opt_in: r.marketing_opt_in, conversation_id: conv?.id ?? null, linked_here: conv?.record_table===r.table && conv?.record_id===r.id,
          window_open: windowOpen(conv?.last_inbound_at, now()), window_closes_at: windowClosesAt(conv?.last_inbound_at) };
      }
      return json(req, 200, out);
    }
    if (action === 'list_templates') {
      return json(req, 200, { ok: true, templates: Object.values(TEMPLATES).filter(t=>t.name!=='bsd_payment_request_he').filter(t=>!/^bsd_(broker_deal_status|portal_requested|documents)_/.test(t.name)).filter(t=>cfg.provider!=='twilio'||(cfg.twilio.contentSids[t.name]&&!/^bsd_(portal|documents)/.test(t.name))).map(t => ({ name: t.name, category: t.category, description: t.description,
        header: t.header || null, url_button: t.urlButton?.text || null, body: t.body,
        params: t.params.map(p => ({ key: p.key, label: p.label, max: p.max, options: t.fixedValues?.[p.key] || null })) })) });
    }

    if(action==='send_package'){
      if(!deps.db||body.conversation_id||!body.phone)return json(req,400,{ok:false,error:'bad_record'});
      const t=await target();if(t instanceof Response)return t;
      try{return reply(await specialSend(deps,t,body,prof,userId,jwt,now()));}
      catch{return json(req,500,{ok:false,error:'uncertain'});}
    }
    if (action === 'send_template' || action === 'send_agreement') {
      const tName = action === 'send_agreement' ? 'bsd_agreement_to_sign' : String(body?.template || '');
      if(tName==='bsd_broker_deal_status_he')return json(req,403,{ok:false,error:'forbidden_record'});
      const def: TemplateDef | undefined = Object.hasOwn(TEMPLATES, tName) ? TEMPLATES[tName] : undefined;
      if(tName==='bsd_payment_request_he'&&FULL.has(prof.role)){
        const paymentStatus=await refreshPaymentApproval(cfg,deps.fetch);
        if(paymentStatus!=='approved')return json(req,409,{ok:false,error:'template_not_ready',payment_template_status:paymentStatus});
      }
      if(cfg.provider==='twilio'&&(/^bsd_(portal|documents)/.test(tName)||!cfg.twilio.contentSids[tName]))return json(req,409,{ok:false,error:'template_not_ready'});
      if (!def) return json(req, 400, { ok: false, error: 'unknown_template' });
      if (def.needsAgreementPermission && !FULL.has(prof.role) && prof.can_send_agreement !== true) return json(req, 403, { ok: false, error: 'forbidden_agreement' });
      const t = await target();
      if (t instanceof Response) return t;
      if (!t.record) return json(req, 400, { ok: false, error: 'record_required_for_template' });
      const r = t.record;
      if(r.language==='en')return json(req,409,{ok:false,error:'english_only'});
      const verifiedPaymentValues=tName==='bsd_payment_request_he'?await verifiedPayment(t.to,{table:r.table,id:r.id}):null;
      if(tName==='bsd_payment_request_he'&&!verifiedPaymentValues)return json(req,403,{ok:false,error:'payment_not_verified'});
      if(action==='send_agreement'&&cfg.provider==='twilio'&&(!body.confirmed_service||!body.phone))return json(req,403,{ok:false,error:'no_consent'});
      if(action==='send_agreement'&&r.agreement_status==='יש הסכם חתום'&&r.table!=='brokers'&&deps.db){
        const {data}=await deps.db.from(r.table).select('agreement_resend_at').eq('id',r.id).single();
        if(data?.agreement_resend_at&&body.confirmed_service===true)r.agreement_status='נשלח הסכם לחתימה';
      }
      if(cfg.provider==='twilio'&&tName==='bsd_vip_link'){
        if(r.table!=='leads'||!(await deps.db.from('vip_accounts').select('id').eq('buyer_id',r.id).eq('status','active').maybeSingle()).data)return json(req,409,{ok:false,error:'vip_inactive'});
        body.url_target='https://www.bsd-bbi.co.il/vip/';
      }
      if(cfg.provider==='twilio'&&body.confirmed_service===true&&def.category==='UTILITY'&&r.opt_in&&!r.opt_out_at)r.channel='api';
      // ---- parameter values: built from the DB where possible, the rest validated ----
      const given = (body?.values && typeof body.values === 'object') ? body.values : {};
      const values: string[] = [];
      for (const p of def.params) {
        let v: string | null = null;
        // the agreement kind is derived from the signing page below (never typed by the user)
        if(tName==='bsd_payment_request_he')v=verifiedPaymentValues![def.params.indexOf(p)];
        else if (def.name === 'bsd_agreement_to_sign' && p.key === 'agreement_kind') { values[def.params.indexOf(p)] = ''; continue; }
        else if (p.key === 'first_name') v = firstName(r.name);
        else if (p.key === 'client_number') v = safeTextParam(r.client_number, p.max);
        else if (p.key === 'agreement_number') v = safeTextParam(given.agreement_number || r.agreement_number, p.max);
        else if (def.fixedValues?.[p.key]) {
          const code = String(given[p.key] ?? '');
          v = Object.hasOwn(def.fixedValues[p.key], code) ? def.fixedValues[p.key][code] : null;
        } else if (/date/.test(p.key)) {
          v = /^(0[1-9]|[12]\d|3[01])\.(0[1-9]|1[0-2])\.20\d\d$/.test(String(given[p.key] || '')) ? String(given[p.key]) : null;
        } else v = safeTextParam(given[p.key], p.max);
        if (!v) return json(req, 400, { ok: false, error: 'bad_param', param: p.key });
        values[def.params.indexOf(p)] = v;
      }
      // ---- URL button: short link carrying the record id (no long raw link in the message) ----
      let urlCode: string | undefined;
      if (def.urlButton) {
        const kind = LINK_KIND[def.name] || 'other';
        let targetUrl: string | null = null;
        if (kind === 'agreement' && (action === 'send_agreement' || body?.url_target)) {
          const a = agreementTarget(String(body?.signing_url || body?.url_target || ''), r.table, r.id, hosts);
          if (!a) return json(req, 400, { ok: false, error: 'bad_signing_url' });
          targetUrl = a.target;
          if (def.name === 'bsd_agreement_to_sign') {
            const idx = def.params.findIndex(p => p.key === 'agreement_kind');
            values[idx] = AGREEMENT_KIND_LABELS[r.table === 'leads' && r.lead_type === 'partner' ? 'partner' : a.kind];
          }
        } else if (kind === 'agreement') {
          const last = await deps.store.latestShortLink('agreement', r.table, r.id);
          if (!last) return json(req, 409, { ok: false, error: 'no_agreement_link_to_remind' });
          urlCode = last.code;
        } else {
          targetUrl = linkTarget(String(body?.url_target || ''), hosts);
          if (!targetUrl) return json(req, 400, { ok: false, error: 'bad_url_target' });
        }
        if (targetUrl) {
          const days = LINK_TTL_DAYS[kind] || 14;
          urlCode = await deps.store.createShortLink({ target_url: targetUrl, kind, record_table: r.table, record_id: r.id, created_by: userId,
            expires_at: new Date(now().getTime() + days * 86400_000).toISOString() });
        }
        if (!urlCode || !SHORT_CODE_RE.test(urlCode)) return json(req, 500, { ok: false, error: 'short_link_failed' });
      }
      const missing = def.params.findIndex((_p, i) => !values[i]);
      if (missing >= 0) return json(req, 400, { ok: false, error: def.name === 'bsd_agreement_to_sign' ? 'bad_signing_url' : 'bad_param', param: def.params[missing].key });
      let document;
      if (def.header === 'DOCUMENT') {
        const d = await documentFrom(body?.document, t.conv);
        if ('error' in d) return json(req, 400, { ok: false, error: d.error });
        document = d;
      }
      const res = await deliver(cfg, deps.store, deps.fetch, { kind: 'template', to: t.to, conversation: t.conv, record: r, sentBy: userId,
        requestId: String(body?.client_request_id || ''), template: def, values, urlCode, document, purpose: def.name }, now());
      return reply({ ...res, short_code: urlCode || null });
    }

    if (action === 'send_text') {
      const t = await target();
      if (t instanceof Response) return t;
      if(t.record&&windowOpen(t.conv.last_inbound_at,now())&&!t.record.opt_out_at)t.record.channel='api';
      if(cfg.provider==='twilio'&&String(body?.text||'').length>1600)return json(req,400,{ok:false,error:'too_long'});
      let text = cleanFreeText(body?.text);
      if(text&&t.record?.language==='en'){
        try{text=await englishText(text,deps.fetch)}catch{return json(req,409,{ok:false,error:'language_unavailable'})}
        if(text.length>1600)return json(req,400,{ok:false,error:'too_long'});
      }
      if (!text) return json(req, 400, { ok: false, error: 'empty_text' });
      const replyTo = body?.reply_to && /^wamid\.[A-Za-z0-9+/=_-]{10,200}$/.test(String(body.reply_to)) ? String(body.reply_to) : undefined;
      return reply(await deliver(cfg, deps.store, deps.fetch, { kind: 'text', to: t.to, conversation: t.conv, record: t.record, sentBy: userId,
        requestId: String(body?.client_request_id || ''), text, replyTo, purpose: 'reply' }, now()));
    }
    if (action === 'send_document') {
      const t = await target();
      if (t instanceof Response) return t;
      if(cfg.provider==='twilio'&&(!FULL.has(prof.role)||t.record?.table==='brokers'))return json(req,403,{ok:false,error:'forbidden_document'});
      if(t.record&&windowOpen(t.conv.last_inbound_at,now())&&!t.record.opt_out_at)t.record.channel='api';
      if(cfg.provider==='twilio'&&!String(body.document?.storage_path||'').startsWith('whatsapp-outbound/'+t.conv.id+'/'))return json(req,403,{ok:false,error:'forbidden_document'});
      const d = await documentFrom(body?.document, t.conv);
      if ('error' in d) return json(req, 400, { ok: false, error: d.error });
      if(t.record?.language==='en'){
        if(!await englishStored(deps.db,body.document.storage_path))return json(req,409,{ok:false,error:'english_pdf'});
        d.filename='BSD Document.pdf';
        if(body.caption)try{body.caption=await englishText(body.caption,deps.fetch)}catch{return json(req,409,{ok:false,error:'language_unavailable'})}
      }
      return reply(await deliver(cfg, deps.store, deps.fetch, { kind: 'document', to: t.to, conversation: t.conv, record: t.record, sentBy: userId,
        requestId: String(body?.client_request_id || ''), document: d, caption: body?.caption ? String(body.caption) : undefined, purpose: 'document' }, now()));
    }
    if (action === 'upload_url') {
      const t = await target();
      if (t instanceof Response) return t;
      const name = safeFilename(body?.filename, 'file.pdf');
      const path = `whatsapp-outbound/${t.conv.id}/${randomCode(8)}-${storageSafeName(name)}`;
      const up = await deps.store.signedUploadUrl(path);
      return json(req, 200, { ok: true, conversation_id: t.conv.id, path: up.path || path, token: up.token, filename: name });
    }
    if (action === 'media_url') {
      const mid = String(body?.message_id || '');
      if (!UUID_RE.test(mid)) return json(req, 400, { ok: false, error: 'bad_message' });
      const m = await deps.store.message(mid);
      if (!m || !m.storage_path) return json(req, 404, { ok: false, error: 'no_media' });
      if (!m.conversation_id || !(await deps.access.conversation(jwt, m.conversation_id))) return json(req, 403, { ok: false, error: 'forbidden_conversation' });
      const url = await deps.store.signedUrl(m.storage_path, 300, body?.download ? safeFilename(m.media_filename, 'file') : undefined);
      return json(req, 200, { ok: true, url, filename: m.media_filename, mime: m.media_mime, size: m.media_size });
    }
    return json(req, 400, { ok: false, error: 'unknown_action' });
  };
}
