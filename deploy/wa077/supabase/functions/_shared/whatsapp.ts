// BSD WhatsApp Cloud API (direct Meta, number +972 77-444-6707) - shared helpers + outbound core.
// Branch eldad/whatsapp-cloud-api (11.10.2026). NOT deployed. Inert until WHATSAPP_MODE is set (default "off").
// Nothing here talks to the network by itself: every Graph call goes through an injected fetch, every DB call
// through the WaStore interface (whatsapp-store.ts implements it with supabase-js + service role).
import { OPT_OUT_PAYLOAD, renderTemplateText, TEMPLATES, type TemplateDef } from './whatsapp-templates.ts';

export const DEFAULT_GRAPH_VERSION = 'v23.0';
export type WaMode = 'off' | 'simulate' | 'dry_run' | 'live';
export const WINDOW_MS = 24 * 3600_000;
export const MAX_DOCUMENT_BYTES = 100 * 1024 * 1024; // Cloud API document limit
export const MAX_INBOUND_BYTES = 100 * 1024 * 1024;

export interface WaConfig {
  mode: WaMode;                // WHATSAPP_MODE: off | simulate (no network) | dry_run (test numbers only) | live
  token: string;               // WHATSAPP_TOKEN - permanent System User token (whatsapp_business_messaging)
  phoneNumberId: string;       // WHATSAPP_PHONE_NUMBER_ID - 1346024128597094
  wabaId: string;              // WHATSAPP_WABA_ID - only needed by the template submission script
  graphVersion: string;        // WHATSAPP_GRAPH_VERSION (optional)
  testNumbers: string[];       // WHATSAPP_TEST_NUMBERS - comma separated, e.g. 972542424999 (dry_run allow-list)
  shortLinkBase: string;       // WHATSAPP_SHORT_LINK_BASE - fixed URL-button prefix approved by Meta (ends with /)
  requireOptInUtility: boolean;// WHATSAPP_REQUIRE_OPT_IN_UTILITY (default true): utility templates need opt-in too
  dailyLimit: number;          // WHATSAPP_DAILY_LIMIT - business-initiated templates per 24h (Meta tier starts at 250)
  userPerMinute: number;       // WHATSAPP_USER_PER_MINUTE
  // Provider (13.12.2026): 077-444-6707 runs through Twilio (BSD Twilio account). 'meta' = direct Cloud API (legacy).
  provider: 'meta' | 'twilio';
  twilio: { accountSid: string; keySid: string; keySecret: string; from: string; contentSids: Record<string, string>; statusCallback: string };
}

export function readConfig(env: (k: string) => string | undefined): WaConfig {
  const v = (k: string) => (env(k) || '').trim();
  const int = (k: string, d: number) => { const n = Number(v(k)); return Number.isInteger(n) && n > 0 ? n : d; };
  const modeRaw = v('WHATSAPP_MODE');
  const mode: WaMode = (['off', 'simulate', 'dry_run', 'live'] as const).includes(modeRaw as WaMode) ? modeRaw as WaMode : 'off';
  const gv = v('WHATSAPP_GRAPH_VERSION');
  const supa = v('SUPABASE_URL').replace(/\/+$/, '');
  let base = v('WHATSAPP_SHORT_LINK_BASE') || (supa ? supa + '/functions/v1/go/' : '');
  if (base && !base.endsWith('/')) base += '/';
  return {
    mode, token: v('WHATSAPP_TOKEN'), phoneNumberId: v('WHATSAPP_PHONE_NUMBER_ID'), wabaId: v('WHATSAPP_WABA_ID'),
    graphVersion: /^v\d{2}\.0$/.test(gv) ? gv : DEFAULT_GRAPH_VERSION,
    testNumbers: v('WHATSAPP_TEST_NUMBERS').split(',').map(s => toE164(s)).filter((s): s is string => !!s),
    shortLinkBase: base,
    requireOptInUtility: v('WHATSAPP_REQUIRE_OPT_IN_UTILITY') !== 'false',
    dailyLimit: int('WHATSAPP_DAILY_LIMIT', 200),
    userPerMinute: int('WHATSAPP_USER_PER_MINUTE', 10),
    provider: (v('WHATSAPP_PROVIDER') || (v('TWILIO_ACCOUNT_SID') ? 'twilio' : 'meta')) === 'twilio' ? 'twilio' : 'meta',
    twilio: {
      accountSid: v('TWILIO_ACCOUNT_SID'), keySid: v('TWILIO_API_KEY_SID'), keySecret: v('TWILIO_API_KEY_SECRET'),
      from: toE164(v('TWILIO_WA_FROM')) || '',
      contentSids: (() => { try { const o = JSON.parse(v('WHATSAPP_TWILIO_CONTENT_SIDS') || '{}'); return o && typeof o === 'object' ? o : {}; } catch { return {}; } })(),
      statusCallback: supa && v('TWILIO_WEBHOOK_KEY') ? `${supa}/functions/v1/whatsapp-webhook?k=${encodeURIComponent(v('TWILIO_WEBHOOK_KEY'))}` : '',
    },
  };
}

export function credentialsPresent(cfg: WaConfig): boolean {
  if (cfg.provider === 'twilio') { const t = cfg.twilio; return /^AC[0-9a-f]{32}$/.test(t.accountSid) && /^SK[0-9a-f]{32}$/.test(t.keySid) && !!t.keySecret && !!t.from; }
  return !!cfg.token && /^\d{5,30}$/.test(cfg.phoneNumberId);
}

// Server-side settings kept in the DB (wa_secrets.kv, readable only by service_role through wa_get_secrets()).
// They take precedence over function env vars, so mode / test numbers / template ids change without a redeploy.
export async function loadDbSettings(db: any): Promise<Record<string, string>> {
  const { data, error } = await db.rpc('wa_get_secrets');
  if (error) throw new Error('wa_get_secrets: ' + error.message);
  return (data && typeof data === 'object') ? data as Record<string, string> : {};
}
export function cachedEnv(db: any, ttlMs = 60_000) {
  let at = 0, vals: Record<string, string> = {};
  return async (): Promise<(k: string) => string | undefined> => {
    if (Date.now() - at > ttlMs) { try { vals = await loadDbSettings(db); at = Date.now(); } catch (e) { console.error((e as Error).message); } }
    const snap = vals;
    return (k: string) => (snap[k] !== undefined && snap[k] !== '' ? snap[k] : Deno.env.get(k));
  };
}

// ---------- Twilio transport ----------
export function twilioAuth(cfg: WaConfig): string { return 'Basic ' + btoa(cfg.twilio.keySid + ':' + cfg.twilio.keySecret); }
// Builds the Twilio Messages form. Templates go out as Content (ContentSid + ContentVariables, positional like Meta:
// body params 1..n, then the URL-button code, then the document path for document headers).
export function twilioForm(cfg: WaConfig, to: string, kind: 'template' | 'text' | 'document',
  o: { def?: TemplateDef; values?: string[]; urlCode?: string; documentLink?: string; text?: string; caption?: string }): URLSearchParams | { error: string } {
  const f = new URLSearchParams();
  f.set('From', 'whatsapp:+' + cfg.twilio.from);
  f.set('To', 'whatsapp:+' + to);
  if (cfg.twilio.statusCallback) f.set('StatusCallback', cfg.twilio.statusCallback);
  if (kind === 'template') {
    const def = o.def!;
    const sid = cfg.twilio.contentSids[def.name];
    if (!sid || !/^HX[0-9a-f]{32}$/.test(sid)) return { error: 'template_not_ready' };
    const vars: Record<string, string> = {};
    (o.values || []).forEach((v, i) => { vars[String(i + 1)] = v; });
    let n = (o.values || []).length;
    if (def.urlButton) { if (!o.urlCode || !validCode(def.name,o.urlCode)) return { error: 'url_code_required' }; vars[String(++n)] = o.urlCode; }
    if (def.header === 'DOCUMENT') { if (!o.documentLink) return { error: 'document_required' }; vars[String(++n)] = o.documentLink; }
    f.set('ContentSid', sid);
    f.set('ContentVariables', JSON.stringify(vars));
  } else if (kind === 'text') {
    f.set('Body', o.text || '');
  } else {
    if (!o.documentLink) return { error: 'document_required' };
    f.set('MediaUrl', o.documentLink);
    if (o.caption) f.set('Body', o.caption);
  }
  return f;
}
export async function twilioPost(cfg: WaConfig, f: typeof fetch, form: URLSearchParams, timeoutMs = 15000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await f(`https://api.twilio.com/2010-04-01/Accounts/${cfg.twilio.accountSid}/Messages.json`, {
      method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Authorization': twilioAuth(cfg) }, body: form });
    const body = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, body };
  } finally { clearTimeout(t); }
}

// E.164 digits without '+'. 050-1234567 -> 972501234567, 077-4446707 -> 972774446707. Other countries only when
// already international (+ / 00), never guessed.
export function toE164(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  const s = String(raw).replace(/[\u061c\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g,'').trim();
  if (!/^\+?[0-9().\p{Zs}\u2010-\u2015-]+$/u.test(s)) return null;
  const intl = s.startsWith('+') || s.startsWith('00');
  let d = s.replace(/\D/g, '');
  if (!d) return null;
  if (d.startsWith('00')) d = d.slice(2);
  else if (!intl && d.startsWith('0')) d = '972' + d.slice(1);
  if (d.startsWith('9720')) d = '972' + d.slice(4);
  if (d.startsWith('972')) return /^972(5\d{8}|[2-489]\d{7}|7\d{8})$/.test(d) ? d : null;
  if (!intl) return null;
  return /^[1-9]\d{7,14}$/.test(d) ? d : null;
}

// Meta rules for template parameters: no newlines/tabs, no more than 4 consecutive spaces, bounded length.
export function cleanParam(v: unknown, max = 60): string {
  const s = String(v ?? '').replace(/[\r\n\t\u2028\u2029]+/g, ' ').replace(/ {2,}/g, ' ').trim();
  return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s;
}
// No links / long numbers / e-mails / prices inside text parameters (keeps utility templates non-marketing).
export function safeTextParam(v: unknown, max = 60): string | null {
  const s = cleanParam(v, max);
  if (!s) return null;
  if (/https?:|www\.|\.co\b|\.com\b|@|\d{7,}|₪|\$|סיסמ/i.test(s)) return null;
  return s;
}
export function cleanFreeText(v: unknown, max = 4096): string {
  return String(v ?? '').replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);
}
export function safeFilename(name: unknown, fallback = 'file'): string {
  const s = String(name ?? '').normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').replace(/\s+/g, ' ').trim();
  const out = s.replace(/^\.+/, '').slice(-120);
  return out || fallback;
}
// Storage object keys: ASCII only (Supabase rejects some unicode keys); the original name is kept in the DB.
export function storageSafeName(name: string): string {
  const ext = (/\.([A-Za-z0-9]{1,8})$/.exec(name)?.[1] || 'bin').toLowerCase();
  const stem = name.replace(/\.[^.]*$/, '').normalize('NFKD').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return (stem || 'file') + '.' + ext;
}
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function validCode(name:string,code:string){return /^bsd_(portal_requested|documents)_(he|en)$/.test(name)?/^[A-Za-z0-9]{43}$/.test(code):SHORT_CODE_RE.test(code)}
export const SHORT_CODE_RE = /^[A-Za-z0-9]{8,16}$/;

// ---------- opt-out ----------
const STOP_WORDS = new Set(['הסר', 'הסרה', 'להסיר', 'הסירו', 'תסיר', 'תסירו', 'הסר אותי', 'הסירו אותי', 'תסירו אותי',
  'להסרה', 'הסר אותי מהרשימה', 'הפסק', 'הפסיקו', 'stop', 'unsubscribe', 'remove me', 'stop all']);
export function isStopMessage(text: unknown): boolean {
  const t = String(text ?? '').toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim();
  return t.length > 0 && t.length <= 24 && STOP_WORDS.has(t);
}

// ---------- 24h customer-service window ----------
export function windowOpen(lastInboundAt: string | null | undefined, now = new Date()): boolean {
  if (!lastInboundAt) return false;
  const t = Date.parse(lastInboundAt);
  return Number.isFinite(t) && now.getTime() - t < WINDOW_MS && t <= now.getTime() + 60_000;
}
export function windowClosesAt(lastInboundAt: string | null | undefined): string | null {
  if (!lastInboundAt) return null;
  const t = Date.parse(lastInboundAt);
  return Number.isFinite(t) ? new Date(t + WINDOW_MS).toISOString() : null;
}

// ---------- Graph payloads ----------
export function templatePayload(to: string, def: TemplateDef, values: string[], opts: { urlCode?: string; document?: { link: string; filename: string } } = {}) {
  const components: unknown[] = [];
  if (def.header === 'DOCUMENT') {
    if (!opts.document) throw new Error('document_required');
    components.push({ type: 'header', parameters: [{ type: 'document', document: { link: opts.document.link, filename: opts.document.filename } }] });
  }
  if (values.length) components.push({ type: 'body', parameters: values.map(text => ({ type: 'text', text })) });
  let idx = 0;
  if (def.urlButton) {
    if (!opts.urlCode || !validCode(def.name,opts.urlCode)) throw new Error('url_code_required');
    components.push({ type: 'button', sub_type: 'url', index: String(idx++), parameters: [{ type: 'text', text: opts.urlCode }] });
  }
  for (const q of def.quickReplies) {
    components.push({ type: 'button', sub_type: 'quick_reply', index: String(idx++), parameters: [{ type: 'payload', payload: q.payload }] });
  }
  return { messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'template',
    template: { name: def.name, language: { code: def.language }, components } };
}
export function textPayload(to: string, body: string, replyTo?: string) {
  return { messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'text', text: { body, preview_url: false },
    ...(replyTo ? { context: { message_id: replyTo } } : {}) };
}
export function documentPayload(to: string, link: string, filename: string, caption?: string) {
  return { messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'document',
    document: { link, filename, ...(caption ? { caption: caption.slice(0, 1024) } : {}) } };
}

export async function graphPost(cfg: WaConfig, f: typeof fetch, path: string, payload: unknown, timeoutMs = 15000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await f(`https://graph.facebook.com/${cfg.graphVersion}/${path}`, {
      method: 'POST', signal: ctl.signal,
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.token }, body: JSON.stringify(payload) });
    const body = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, body };
  } finally { clearTimeout(t); }
}
// Graph media URLs are on Meta's hosts. The download sends the permanent system-user token, so anything else is refused.
export function allowedMediaUrl(raw: string): boolean {
  let u: URL;
  try { u = new URL(raw); } catch { return false; }
  if (u.protocol !== 'https:' || u.username || u.password) return false;
  const h = u.hostname.toLowerCase();
  return h === 'lookaside.fbsbx.com' || h === 'graph.facebook.com' || h.endsWith('.fbcdn.net');
}
export async function graphGet(cfg: WaConfig, f: typeof fetch, path: string, timeoutMs = 15000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await f(`https://graph.facebook.com/${cfg.graphVersion}/${path}`, { signal: ctl.signal, headers: { 'Authorization': 'Bearer ' + cfg.token } });
    const body = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, body };
  } finally { clearTimeout(t); }
}

// ---------- crypto ----------
export function timingSafeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a), eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0;
}
export async function hmacSha256Hex(secret: string, body: Uint8Array | string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const data = typeof body === 'string' ? new TextEncoder().encode(body) : body;
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, data as BufferSource));
  return Array.from(mac, b => b.toString(16).padStart(2, '0')).join('');
}
export async function sha256Base64(bytes: Uint8Array): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource));
  let s = ''; d.forEach(b => s += String.fromCharCode(b)); return btoa(s);
}
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
export function randomCode(len = 10): string {
  const b = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(b, x => ALPHABET[x % ALPHABET.length]).join('');
}

const RANK: Record<string, number> = { sending: 0, accepted: 1, sent: 2, delivered: 3, read: 4 };
// Status webhooks can arrive out of order; never move backwards.
export function nextStatus(current: string | null | undefined, incoming: string): string | null {
  if (incoming === 'failed') return current === 'failed' || current === 'read' || current === 'delivered' ? null : 'failed';
  if (!(incoming in RANK)) return null;
  if (current === 'failed' || current === 'simulated') return null;
  if (current && current in RANK && RANK[current] >= RANK[incoming]) return null;
  return incoming;
}

// ---------- outbound core ----------
export type RecordTable = 'leads' | 'businesses' | 'brokers' | 'training_leads';
export const RECORD_TABLES: RecordTable[] = ['leads', 'businesses', 'brokers', 'training_leads'];
export interface WaRecord {
  manualDestination?: string; // authorized only by the manual request handler
  language?: string;
  table: RecordTable; id: string; name: string | null; phones: (string | null)[];
  channel: 'personal' | 'api'; is_archived: boolean; lead_type: string | null; client_number: string | null;
  agreement_status: string | null; agreement_number: string | null;
  opt_in: boolean; opt_in_at: string | null; opt_out_at: string | null; marketing_opt_in: boolean;
}
export interface Conversation { id: string; phone_e164: string; record_table: RecordTable | null; record_id: string | null; last_inbound_at: string | null }
export interface MessageRow { id: string; status: string; provider_message_id?: string | null }

export interface WaStore {
  record(table: RecordTable, id: string): Promise<WaRecord | null>;
  suppressed(e164: string): Promise<boolean>;
  conversation(e164: string, link?: { table: RecordTable; id: string } | null): Promise<Conversation>; // get or create
  conversationById(id: string): Promise<Conversation | null>;
  countOutbound(f: { sinceIso: string; sentBy?: string; templatesOnly?: boolean }): Promise<number>;
  byRequestId(id: string): Promise<MessageRow | null>;
  insertMessage(row: Record<string, unknown>): Promise<{ id: string } | { conflict: true }>;
  updateMessage(id: string, patch: Record<string, unknown>): Promise<void>;
  touchConversation(id: string, patch: Record<string, unknown>): Promise<void>;
  sendLog(row: Record<string, unknown>): Promise<void>;
}

export interface DeliverRequest {
  kind: 'template' | 'text' | 'document';
  to: string;                         // e164
  conversation: Conversation;
  record: WaRecord | null;            // null only for replies to an unlinked conversation (window must be open)
  sentBy: string | null;              // CRM user id (null = system, e.g. signed copy after signing)
  requestId: string;                  // idempotency key (uuid)
  template?: TemplateDef; values?: string[]; urlCode?: string;
  document?: { link: string; filename: string; storagePath?: string; mime?: string; size?: number };
  text?: string; caption?: string; replyTo?: string; privateLink?: boolean;
  purpose?: string;                   // free label kept in the log, e.g. agreement_to_sign
  manualUnlinkedUtility?: boolean;     // only set by the authenticated admin direct-send handler after explicit consent
}
export interface DeliverResult { ok: boolean; status: number; error?: string; id?: string; provider_message_id?: string | null; message_status?: string; duplicate?: boolean; simulated?: boolean }

const PREVIEW = (s: string) => s.replace(/\s+/g, ' ').slice(0, 140);

// Every gate is here, so whatsapp-send and complete-signed-agreement cannot bypass one.
export async function deliver(cfg: WaConfig, store: WaStore, f: typeof fetch, req: DeliverRequest, now = new Date()): Promise<DeliverResult> {
  if (cfg.mode === 'off') return { ok: false, status: 503, error: 'disabled' };
  if (cfg.mode !== 'simulate' && !credentialsPresent(cfg)) return { ok: false, status: 503, error: 'not_configured' };
  if (!UUID_RE.test(req.requestId)) return { ok: false, status: 400, error: 'client_request_id_required' };
  const prev = await store.byRequestId(req.requestId);
  if (prev) return { ok: ['accepted','sent','delivered','read','simulated'].includes(prev.status), status: 200, duplicate: true, id: prev.id, message_status: prev.status, provider_message_id: prev.provider_message_id };

  const to = toE164(req.to) || (/^[1-9]\d{7,14}$/.test(req.to)?toE164('+'+req.to):null);
  if (!to) return { ok: false, status: 422, error: 'bad_phone' };
  const inWindow = windowOpen(req.conversation.last_inbound_at, now);
  const isTemplate = req.kind === 'template';
  const def = req.template;

  let messageType = req.kind === 'template' ? 'template' : req.kind === 'document' ? 'document' : 'free_text';
  let text = '';
  let payload: unknown;
  try {
    if (isTemplate) {
      if (!def || !TEMPLATES[def.name]) return { ok: false, status: 400, error: 'unknown_template' };
      text = renderTemplateText(def, req.values || []);
      payload = templatePayload(to, def, req.values || [], { urlCode: req.urlCode, document: req.document });
    } else if (req.kind === 'text') {
      text = cleanFreeText(req.text);
      if (!text) return { ok: false, status: 400, error: 'empty_text' };
      payload = textPayload(to, text, req.replyTo);
    } else {
      if (!req.document?.link) return { ok: false, status: 400, error: 'document_required' };
      if ((req.document.size || 0) > MAX_DOCUMENT_BYTES) return { ok: false, status: 413, error: 'document_too_large' };
      text = req.caption ? cleanFreeText(req.caption, 1024) : '';
      payload = documentPayload(to, req.document.link, safeFilename(req.document.filename, 'document.pdf'), text || undefined);
    }
  } catch (e) {
    return { ok: false, status: 400, error: (e as Error).message };
  }

  const base: Record<string, unknown> = {
    event_kind: 'outbound_attempt', direction: 'outbound', message_type: messageType, template_name: def?.name ?? null,
    template_params: isTemplate ? (req.values || []) : null, phone_e164: to, raw_phone_input: to, message_text: req.privateLink ? text.split('\n')[0] : text,
    conversation_id: req.conversation.id, client_request_id: req.requestId, sent_by: req.sentBy,
    lead_id: req.record?.table === 'leads' ? req.record.id : null,
    business_id: req.record?.table === 'businesses' ? req.record.id : null,
    broker_id: req.record?.table === 'brokers' ? req.record.id : null,
    training_lead_id: req.record?.table === 'training_leads' ? req.record.id : null,
    media_filename: req.document?.filename ?? null, media_mime: req.document?.mime ?? (req.document ? 'application/pdf' : null),
    media_size: req.document?.size ?? null, storage_path: req.document?.storagePath ?? null,
    purpose: req.purpose ?? null, is_test: cfg.mode !== 'live', processing_status: 'done',
  };
  const refuse = async (status: number, error: string): Promise<DeliverResult> => {
    const r = await store.insertMessage({ ...base, status: 'refused', error_code: error, error_message: error });
    return { ok: false, status, error, id: 'id' in r ? r.id : undefined };
  };

  // ---- feature flag per record (the 054 -> API switch) ----
  // 13.12.2026 (Baruch): an engagement agreement is a service message the client asked for. It may go out from 077
  // to any CRM card (no 054->API channel switch, no separate WhatsApp opt-in); opt-out / removal still block it.
  const agreementSend = isTemplate && !!def?.needsAgreementPermission;
  const directUtility = isTemplate && req.manualUnlinkedUtility === true && !!req.sentBy && !req.record && !req.conversation.record_id && req.conversation.phone_e164 === to && def?.category === 'UTILITY' && ['bsd_lead_followup','bsd_meeting_summary','bsd_payment_request_he'].includes(def.name) && !def.urlButton && !def.header;
  if (req.record) {
    if (req.record.channel !== 'api' && !agreementSend) return refuse(409, 'record_not_on_api_channel');
    if(req.record.opt_out_at&&(!req.record.opt_in_at||Date.parse(req.record.opt_out_at)>=Date.parse(req.record.opt_in_at)))return refuse(403,'opted_out');
    if (req.record.is_archived) return refuse(409, 'archived');
    const phones = req.record.phones.map(toE164).filter(Boolean);
    if (req.conversation.phone_e164 !== to || (!phones.includes(to) &&
        !(req.sentBy && req.record.manualDestination === to))) return refuse(403, 'phone_not_on_record');
  } else if (isTemplate && !directUtility) {
    return refuse(400, 'record_required_for_template');
  }
  // ---- mode: dry_run sends only to the test numbers (Baruch's own phone) ----
  if (cfg.mode === 'dry_run' && !cfg.testNumbers.includes(to)) return refuse(403, 'dry_run_number_not_allowed');
  // ---- 24h window / consent ----
  if (!isTemplate && !inWindow) return refuse(409, 'window_closed_use_template');
  const suppressed = await store.suppressed(to);
  if (suppressed) return refuse(403, 'opted_out');
  if (isTemplate) {
    const r = req.record;
    if (r) {
      const optedOut = !!r.opt_out_at && (!r.opt_in_at || Date.parse(r.opt_out_at) >= Date.parse(r.opt_in_at));
      if (optedOut) return refuse(403, 'opted_out');
      if (def!.category === 'MARKETING' && !r.marketing_opt_in) return refuse(403, 'no_marketing_consent');
      if (def!.category === 'UTILITY' && cfg.requireOptInUtility && !r.opt_in && !inWindow && !agreementSend) return refuse(403, 'no_consent');
      if (def!.needsAgreementPermission && r.agreement_status === 'יש הסכם חתום' && def!.name !== 'bsd_agreement_signed_copy') return refuse(409, 'already_signed');
    } else if (!directUtility) return refuse(400, 'record_required_for_template');
    // ---- rate limits (business-initiated only) ----
    const t = now.getTime();
    if (!inWindow && await store.countOutbound({ sinceIso: new Date(t - 86400_000).toISOString(), templatesOnly: true }) >= cfg.dailyLimit) return refuse(429, 'rate_limited_daily');
  }
  if (req.sentBy && await store.countOutbound({ sinceIso: new Date(now.getTime() - 60_000).toISOString(), sentBy: req.sentBy }) >= cfg.userPerMinute) return refuse(429, 'rate_limited_user');

  // ---- record the attempt first (idempotent), then send ----
  const ins = await store.insertMessage({ ...base, status: 'sending' });
  if ('conflict' in ins) {
    const p = await store.byRequestId(req.requestId);
    return { ok: !!p && ['accepted','sent','delivered','read','simulated'].includes(p.status), status: 200, duplicate: true, id: p?.id, message_status: p?.status };
  }
  const id = ins.id;
  const nowIso = now.toISOString();
  let status = 'accepted', providerId: string | null = null, errCode: string | null = null, errMsg: string | null = null;
  if (cfg.mode === 'simulate') {
    status = 'simulated'; providerId = 'sim.' + id;
  } else {
    try {
      if (cfg.provider === 'twilio') {
        const form = twilioForm(cfg, to, req.kind, { def, values: req.values, urlCode: req.urlCode, documentLink: req.document?.link,
          text: req.kind === 'text' ? text : undefined, caption: req.kind === 'document' ? (text || undefined) : undefined });
        if ('error' in form) { status = 'failed'; errCode = form.error; errMsg = form.error; }
        else {
          const r = await twilioPost(cfg, f, form);
          if (r.ok && r.body?.sid) providerId = String(r.body.sid);
          else { status = 'failed'; errCode = String(r.body?.code ?? r.status); errMsg = cleanParam(r.body?.message || 'twilio error', 500); }
        }
      } else {
        const r = await graphPost(cfg, f, `${cfg.phoneNumberId}/messages`, payload);
        if (r.ok && r.body?.messages?.[0]?.id) providerId = String(r.body.messages[0].id);
        else { status = 'failed'; errCode = String(r.body?.error?.code ?? r.status); errMsg = cleanParam(r.body?.error?.error_data?.details || r.body?.error?.message || 'graph error', 500); }
      }
    } catch (e) {
      status = 'uncertain'; errCode = 'network'; errMsg = cleanParam((e as Error).message, 300); // may or may not have been sent
    }
  }
  await store.updateMessage(id, { status, provider_message_id: providerId, error_code: errCode, error_message: errMsg,
    sent_at: status === 'failed' ? null : nowIso, failed_at: status === 'failed' ? nowIso : null, uncertain_at: status === 'uncertain' ? nowIso : null });
  if (status === 'accepted') {
    await store.touchConversation(req.conversation.id, { last_message_at: nowIso, last_message_preview: PREVIEW((req.privateLink ? text.split('\n')[0] : text) || req.document?.filename || ''), last_direction: 'outbound' });
    if (req.record && req.sentBy && (req.record.table === 'leads' || req.record.table === 'businesses')) {
      await store.sendLog({ entity_type: req.record.table === 'leads' ? 'lead' : 'business', entity_id: req.record.id,
        template_key: 'api:' + (def?.name || messageType), message_text: (req.privateLink ? text.split('\n')[0] : text) || req.document?.filename || '-', phone_snapshot: to,
        opened_by: req.sentBy, confirmed_sent: true, confirmed_by: req.sentBy, confirmed_at: nowIso }).catch(() => {});
    }
  }
  return { ok: status !== 'failed' && status !== 'uncertain', status: status === 'failed' ? 502 : 200, id, provider_message_id: providerId, message_status: status,
    simulated: status === 'simulated', error: status === 'uncertain' ? 'uncertain' : status === 'failed' ? (errCode === '131047' || errCode === '63016' ? 'window_closed_use_template' : errCode === 'template_not_ready' ? 'template_not_ready' : 'send_failed') : undefined };
}

export { OPT_OUT_PAYLOAD };
