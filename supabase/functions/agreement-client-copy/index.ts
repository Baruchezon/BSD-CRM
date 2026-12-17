import {englishPdf} from './english-pdf.ts';
// agreement-client-copy (13.12.2026, Baruch): e-mails the client a copy of the agreement he just signed.
// Called only by the DB trigger bsd_private.agreement_client_copy_notify (status «נשלח הסכם לחתימה» -> «יש הסכם חתום»),
// authenticated by header x-copy-key = AGREEMENT_COPY_KEY (wa_secrets.kv). verify_jwt = false.
// One copy per record + agreement number (agreement_client_copies unique key). Never touches the agreement itself.
// 15.12.2026 (Baruch: «מאשר, באנגלית»): a business owner whose businesses.owner_language is 'en' gets the same
// mail in English (sender «BSD Team»). Everyone else gets exactly the Hebrew mail as before.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const RESEND_API_KEY = (Deno.env.get('RESEND_API_KEY') || '').trim();
const MAIL_FROM = 'צוות BSD <info@bsd-bbi.co.il>';
const MAIL_FROM_EN = 'BSD Team <info@bsd-bbi.co.il>';
const MAIL_REPLY_TO = 'info@bsd-bbi.co.il';
const BUCKET = 'business-files';
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function timingSafeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a), eb = new TextEncoder().encode(b);
  let d = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) d |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return d === 0;
}
function b64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const res = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json' } });

export function mailBody(firstName: string, agreementNumber: string): string {
  return [
    `שלום ${firstName},`,
    '',
    'תודה שבחרת לעבוד עם BSD.',
    `מצורף העתק ההסכם החתום (מספר ${agreementNumber}) לשמירה אצלך.`,
    'מכאן אנחנו ממשיכים יחד, ונעדכן אותך בכל שלב.',
    '',
    'לכל שאלה אפשר לפנות אלינו:',
    'ברוך איזון, נייד: 054-2424999',
    'משרדי BSD: 077-4446707',
    'או להשאיר הודעה באתר: www.bsd-bbi.co.il',
    '',
    'צוות BSD',
    'BSD Business Brokers Israel · מחברים עסקים להזדמנויות',
    'info@bsd-bbi.co.il | www.bsd-bbi.co.il',
  ].join('\n');
}

// English first name: the Latin part of the owner's name («מריאנה … – Marianna Zoge» -> «Marianna»).
export function latinFirstName(value: unknown): string {
  const m = /\b([A-Za-z][A-Za-z'’-]{1,40})\b/.exec(String(value ?? ''));
  return m ? m[1] : '';
}

export function mailBodyEn(firstName: string, agreementNumber: string): string {
  return [
    firstName ? `Hello ${firstName},` : 'Hello,',
    '',
    'Thank you for choosing to work with BSD.',
    `Attached is a copy of the signed agreement (number ${agreementNumber}) for your records.`,
    'From here we continue together, and we will keep you updated at every stage.',
    '',
    'For any question you can reach us:',
    'Baruch Ezon, mobile: +972 54-242-4999',
    'BSD office: +972 77-444-6707',
    'Or leave a message on our website: www.bsd-bbi.co.il',
    '',
    'BSD Team',
    'BSD Business Brokers Israel · Connecting businesses with opportunities',
    'info@bsd-bbi.co.il | www.bsd-bbi.co.il',
  ].join('\n');
}

export function mailFor(lang: string, ownerName: unknown, agreementNumber: string) {
  if (lang === 'en') {
    return { from: MAIL_FROM_EN, subject: `Your signed agreement with BSD (number ${agreementNumber})`, text: mailBodyEn(latinFirstName(ownerName), agreementNumber) };
  }
  const name = String(ownerName || '').trim().split(/\s+/)[0] || 'לקוח יקר';
  return { from: MAIL_FROM, subject: `ההסכם החתום שלך עם BSD (מספר ${agreementNumber})`, text: mailBody(name, agreementNumber) };
}

if (Deno.env.get('BSD_NO_SERVE') !== '1') Deno.serve(async (req) => {
  if (req.method !== 'POST') return res({ ok: false }, 405);
  const { data: settings } = await db.rpc('wa_get_secrets');
  const key = String((settings as Record<string, string> | null)?.AGREEMENT_COPY_KEY || '');
  if (!key || !timingSafeEqual(req.headers.get('x-copy-key') || '', key)) return res({ ok: false, error: 'unauthorized' }, 401);
  const body = await req.json().catch(() => ({}));
  const table = String(body?.table || '');
  const id = String(body?.id || '');
  if (!['businesses', 'leads'].includes(table) || !UUID_RE.test(id)) return res({ ok: false, error: 'bad_request' }, 400);

  const cols = table === 'businesses'
    ? 'id,owner_name,owner_email,owner_language,agreement_status,agreement_number,agreement_pdf_path'
    : 'id,owner_language,full_name,first_name,email,agreement_status,agreement_number,agreement_pdf_path';
  const { data: r, error } = await db.from(table).select(cols).eq('id', id).maybeSingle();
  if (error || !r) return res({ ok: false, error: 'record_not_found' }, 404);
  const rec = r as Record<string, any>;
  if (rec.agreement_status !== 'יש הסכם חתום' || !rec.agreement_pdf_path || !rec.agreement_number) return res({ ok: true, skipped: 'not_signed' });

  let recipients: string[] = [];
  if (table === 'businesses') {
    const { data: list } = await db.rpc('business_owner_recipient_emails', { p_business_id: id });
    recipients = Array.isArray(list) ? list : [];
    if (!recipients.length && rec.owner_email) recipients = [rec.owner_email];
  } else if (rec.email) recipients = [rec.email];
  recipients = [...new Set(recipients.map((e) => String(e || '').trim().toLowerCase()).filter((e) => EMAIL_RE.test(e)))].slice(0, 3);

  const claim = await db.from('agreement_client_copies')
    .insert({ record_table: table, record_id: id, agreement_number: rec.agreement_number, recipients, status: recipients.length ? 'sending' : 'no_email' })
    .select('id').maybeSingle();
  if (claim.error) return res({ ok: true, skipped: 'already_handled' }); // unique key: one copy per agreement
  const rowId = claim.data!.id;
  if (!recipients.length) return res({ ok: true, skipped: 'no_email' });

  try {
    if (!RESEND_API_KEY) throw new Error('RESEND_API_KEY is not configured');
    const { data: file, error: dErr } = await db.storage.from(BUCKET).download(rec.agreement_pdf_path);
    if (dErr || !file) throw new Error('pdf download failed');
    const pdf = new Uint8Array(await file.arrayBuffer());
    const lang = rec.owner_language === 'en' ? 'en' : 'he';
    if(lang==='en'&&(!await englishPdf(pdf)||/[^a-z0-9._/ -]/i.test(String(rec.agreement_number))))throw Error('English agreement required');
    const mail = mailFor(lang, table === 'businesses' ? rec.owner_name : (rec.first_name || rec.full_name), rec.agreement_number);
    const r2 = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': `client-copy/${table}/${id}/${rec.agreement_number}` },
      body: JSON.stringify({ from: mail.from, to: recipients, reply_to: MAIL_REPLY_TO,
        subject: mail.subject, text: mail.text,
        attachments: [{ filename: `BSD-agreement-${rec.agreement_number}.pdf`, content: b64(pdf) }] }),
    });
    const j = await r2.json().catch(() => ({}));
    if (!r2.ok) throw new Error(String(j?.message || j?.error || `HTTP ${r2.status}`));
    await db.from('agreement_client_copies').update({ status: 'sent', sent_at: new Date().toISOString() }).eq('id', rowId);
    return res({ ok: true, sent: recipients.length });
  } catch (e) {
    const msg = (e as Error).message.slice(0, 500);
    await db.from('agreement_client_copies').update({ status: 'failed', error: msg }).eq('id', rowId);
    return res({ ok: false, error: msg }, 500);
  }
});
