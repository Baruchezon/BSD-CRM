// 11.12.2026 (Baruch): when preparing an agreement (seller business/lead, buyer lead, broker), read everything written
// about the business (card notes, notes history, meetings, phone calls, linked seller lead) and pull out
// the terms he promised the owner: opening fee, minimum success fee, commission % / tiers, other terms.
// Read-only: nothing is written here. Every value must come with a verbatim quote that exists in the sources.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const url = Deno.env.get('SUPABASE_URL') || '';
const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '', { auth: { persistSession: false } });
const apiKey = Deno.env.get('ANTHROPIC_API_KEY') || '';
const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization,apikey,content-type,x-client-info', 'Content-Type': 'application/json' };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FULL = new Set(['admin', 'manager']);

function phone9(v: unknown) { let d = String(v || '').replace(/\D/g, ''); if (d.startsWith('972')) d = d.slice(3); if (d.startsWith('0')) d = d.slice(1); return /^\d{8,9}$/.test(d) ? d.slice(0, 9) : ''; }
const norm = (s: string) => String(s || '').replace(/[\s"'״׳`,.\-–:;()]+/g, '').toLowerCase();
const fmtDate = (d: unknown) => { if (!d) return ''; const t = new Date(String(d)); return isNaN(+t) ? '' : t.toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem', day: '2-digit', month: '2-digit', year: 'numeric' }); };

async function soft(label: string, errs: string[], q: any) { try { const r = await q; if (r.error) throw r.error; return r.data || []; } catch (_) { errs.push(label); return []; } }


type Src = { label: string; date: string; ts: number; text: string };
const adder = (sources: Src[]) => (label: string, date: unknown, text: unknown) => { const t = String(text || '').trim(); if (!t) return; const ts = date ? +new Date(String(date)) || 0 : 0; sources.push({ label, date: fmtDate(date), ts, text: t }); };
const meetingText = (m: any) => [m.summary_text, typeof m.decisions === 'string' ? m.decisions : (m.decisions ? JSON.stringify(m.decisions) : ''), m.notes, m.raw_transcript].filter(Boolean).join('\n');

async function collectBusiness(db: any, b: any) {
  const errs: string[] = [];
  const seller = b.seller_id && UUID.test(b.seller_id) ? b.seller_id : null;
  const p9 = phone9(b.owner_phone);
  const callFilters: string[] = [];
  if (seller) callFilters.push('lead_id.eq.' + seller, `existing_lead_ids.cs.{${seller}}`);
  if (p9) callFilters.push('caller_phone9.eq.' + p9, 'destination_e164.ilike.%' + p9 + '%');
  const [notes, meetings, calls, leadNotes, leadRows] = await Promise.all([
    soft('היסטוריית הערות', errs, db.from('record_notes').select('id,note_text,created_at').eq('table_name', 'businesses').eq('record_id', b.id).order('created_at', { ascending: false }).limit(200)),
    soft('פגישות', errs, db.from('match_meetings').select('id,meeting_date,summary_text,decisions,notes,raw_transcript').eq('business_id', b.id).is('deleted_at', null).order('meeting_date', { ascending: false }).limit(60)),
    callFilters.length ? soft('שיחות טלפון', errs, db.from('phone_calls').select('id,started_at,ai_gist,ai_body,transcript').eq('is_test', false).or(callFilters.join(',')).order('started_at', { ascending: false }).limit(40)) : [],
    seller ? soft('הערות הליד', errs, db.from('record_notes').select('id,note_text,created_at').eq('table_name', 'leads').eq('record_id', seller).order('created_at', { ascending: false }).limit(100)) : [],
    seller ? soft('הליד המקושר', errs, db.from('leads').select('id,notes,meeting_summary,intake_conversation_summary,intake_conversation_notes,updated_at').eq('id', seller).limit(1)) : [],
  ]);
  const sources: Src[] = [];
  const add = adder(sources);
  add('הערות בכרטיס העסק', b.updated_at, b.notes);
  add('תיאור פנימי בכרטיס העסק', b.updated_at, b.short_description);
  for (const n of notes) add('הערה', n.created_at, n.note_text);
  for (const m of meetings) add('סיכום פגישה', m.meeting_date, [m.summary_text, typeof m.decisions === 'string' ? m.decisions : (m.decisions ? JSON.stringify(m.decisions) : ''), m.notes, m.raw_transcript].filter(Boolean).join('\n'));
  for (const c of calls) add('סיכום שיחת טלפון', c.started_at, [c.ai_gist, c.ai_body, c.transcript].filter(Boolean).join('\n'));
  for (const n of leadNotes) add('הערה בליד', n.created_at, n.note_text);
  for (const l of leadRows) { add('הערות הליד', l.updated_at, l.notes); add('סיכום פגישה בליד', l.updated_at, l.meeting_summary); add('סיכום שיחת קליטה', l.updated_at, [l.intake_conversation_summary, l.intake_conversation_notes].filter(Boolean).join('\n')); }
  sources.sort((a, b2) => b2.ts - a.ts); // newest first
  return { sources, errs };
}


async function collectLead(db: any, l: any) {
  const errs: string[] = [];
  const p9 = phone9(l.phone);
  const callFilters = ['lead_id.eq.' + l.id, `existing_lead_ids.cs.{${l.id}}`];
  if (p9) callFilters.push('caller_phone9.eq.' + p9, 'destination_e164.ilike.%' + p9 + '%');
  const [notes, meetings, calls] = await Promise.all([
    soft('היסטוריית הערות', errs, db.from('record_notes').select('id,note_text,created_at').eq('table_name', 'leads').eq('record_id', l.id).order('created_at', { ascending: false }).limit(200)),
    soft('פגישות', errs, db.from('match_meetings').select('id,meeting_date,summary_text,decisions,notes,raw_transcript').eq('buyer_id', l.id).is('deleted_at', null).order('meeting_date', { ascending: false }).limit(60)),
    soft('שיחות טלפון', errs, db.from('phone_calls').select('id,started_at,ai_gist,ai_body,transcript').eq('is_test', false).or(callFilters.join(',')).order('started_at', { ascending: false }).limit(40)),
  ]);
  const sources: Src[] = [];
  const add = adder(sources);
  add('הערות בכרטיס', l.updated_at, l.notes);
  add('סיכום פגישה בכרטיס', l.updated_at, l.meeting_summary);
  add('סיכום שיחת קליטה', l.updated_at, [l.intake_conversation_summary, l.intake_conversation_notes].filter(Boolean).join('\n'));
  for (const n of notes) add('הערה', n.created_at, n.note_text);
  for (const m of meetings) add('סיכום פגישה', m.meeting_date, meetingText(m));
  for (const c of calls) add('סיכום שיחת טלפון', c.started_at, [c.ai_gist, c.ai_body, c.transcript].filter(Boolean).join('\n'));
  sources.sort((a, b2) => b2.ts - a.ts);
  return { sources, errs };
}

async function collectBroker(db: any, br: any) {
  const errs: string[] = [];
  const p9 = phone9(br.phone);
  const matchIds = (await soft('התאמות', errs, db.from('matches').select('id').eq('broker_id', br.id).limit(60))).map((m: any) => m.id);
  const [notes, calls, meetings] = await Promise.all([
    soft('היסטוריית הערות', errs, db.from('record_notes').select('id,note_text,created_at').eq('table_name', 'brokers').eq('record_id', br.id).order('created_at', { ascending: false }).limit(200)),
    p9 ? soft('שיחות טלפון', errs, db.from('phone_calls').select('id,started_at,ai_gist,ai_body,transcript').eq('is_test', false).or('caller_phone9.eq.' + p9 + ',destination_e164.ilike.%' + p9 + '%').order('started_at', { ascending: false }).limit(40)) : [],
    matchIds.length ? soft('פגישות', errs, db.from('match_meetings').select('id,meeting_date,summary_text,decisions,notes,raw_transcript').in('match_id', matchIds).is('deleted_at', null).order('meeting_date', { ascending: false }).limit(40)) : [],
  ]);
  const sources: Src[] = [];
  const add = adder(sources);
  add('הערות בכרטיס המתווך', br.updated_at, [br.notes, br.short_note].filter(Boolean).join('\n'));
  add('תנאי עמלה שנרשמו בכרטיס', br.updated_at, br.commission_terms);
  for (const n of notes) add('הערה', n.created_at, n.note_text);
  for (const c of calls) add('סיכום שיחת טלפון', c.started_at, [c.ai_gist, c.ai_body, c.transcript].filter(Boolean).join('\n'));
  for (const m of meetings) add('סיכום פגישה', m.meeting_date, meetingText(m));
  sources.sort((a, b2) => b2.ts - a.ts);
  return { sources, errs };
}

const SYSTEM_SELLER = `אתה עוזר משפטי-מסחרי של BSD (תיווך עסקים). מוצגים לך סיכומי שיחות, פגישות והערות על עסק שבעליו עומד לחתום על הסכם התקשרות עם BSD (הסכם מוכר).
המשימה: לזהות רק תנאים מסחריים להסכם שסוכמו/הובטחו לבעל העסק על ידי ברוך / BSD:
1. דמי פתיחת תיק (תשלום חד-פעמי, ₪ לפני מע"מ). "ללא דמי פתיחה"/"פטור" = 0.
2. מינימום שכר הצלחה / מינימום עמלה (₪ לפני מע"מ). הברירת מחדל הרגילה היא 35,000 – לכן "מינימום 25" או "25 במקום 35" פירושו 25,000.
3. אחוז עמלת הצלחה (אחוז יחיד), או מדרגות עמלה (אחוז לכל מדרגת שווי עסקה).
4. כל תנאי מסחרי נוסף שסוכם להסכם (למשל חלוקה שונה של העמלה, תנאי תשלום, בלעדיות לתקופה מסוימת) – בניסוח קצר וברור שאפשר להכניס כ"הערות מיוחדות" בהסכם.
כללים מחייבים:
- רק מה שכתוב במפורש. אל תנחש ואל תשלים. אם לא כתוב – null.
- אם יש כמה ערכים לאותו תנאי – קח את האחרון לפי התאריך (המקורות ממוינים מהחדש לישן, החדש ראשון).
- לכל ערך חובה להחזיר quote: ציטוט מדויק, מילה במילה, קצר (עד 25 מילים) מתוך המקור, וגם את מספר המקור [N].
- אל תכלול מחיר מבוקש של העסק, שווי עסק, מחזור או רווח – אלה לא תנאי ההסכם.
- אל תכלול תנאים של הסכם קונה או של מתווך.`;

const SYSTEM_BUYER = `אתה עוזר משפטי-מסחרי של BSD (תיווך עסקים). מוצגים לך סיכומי שיחות, פגישות והערות על לקוח קונה/משקיע שעומד לחתום על הסכם התקשרות עם BSD (הסכם קונה).
המשימה: לזהות רק תנאים מסחריים להסכם הקונה שסוכמו/הובטחו לו על ידי ברוך / BSD:
1. דמי פתיחת תיק לקונה (₪ לפני מע"מ), אם סוכמו. "ללא"/"פטור" = 0.
2. מינימום שכר הצלחה / מינימום עמלה (₪ לפני מע"מ). הברירת מחדל הרגילה היא 35,000 – לכן "מינימום 25" או "25 במקום 35" פירושו 25,000.
3. אחוז עמלת הצלחה (אחוז יחיד), או מדרגות עמלה.
4. כל תנאי מסחרי נוסף שסוכם להסכם הקונה – בניסוח קצר וברור שאפשר להכניס כ"הערות מיוחדות" בהסכם.
כללים מחייבים:
- רק מה שכתוב במפורש. אל תנחש ואל תשלים. אם לא כתוב – null.
- אם יש כמה ערכים לאותו תנאי – קח את האחרון לפי התאריך (המקורות ממוינים מהחדש לישן, החדש ראשון).
- לכל ערך חובה להחזיר quote: ציטוט מדויק, מילה במילה, קצר (עד 25 מילים) מתוך המקור, וגם את מספר המקור [N].
- אל תכלול תקציב הקונה, מחירי עסקים, מחזור או רווח – אלה לא תנאי ההסכם.
- אל תכלול תנאים שסוכמו עם בעל עסק (מוכר) או עם מתווך.`;

const SYSTEM_BROKER = `אתה עוזר משפטי-מסחרי של BSD (תיווך עסקים). מוצגים לך סיכומי שיחות, פגישות והערות על מתווך שעומד לחתום על הסכם שיתוף פעולה עם BSD.
המשימה: לזהות רק תנאים שסוכמו עם המתווך על ידי ברוך / BSD:
1. broker_pct: האחוז שהמתווך מקבל מתוך העמלה שנגבתה (למשל "20% מהעמלה", "חצי מהעמלה" = 50, "70/30 לטובתו" = 70). שים במקום commission_pct.
2. כל תנאי נוסף שסוכם (מדרגות, חלוקה לפי סוג עסקה – הפניה מול טיפול מלא, מועדי תשלום) – בניסוח קצר וברור שאפשר להכניס כ"תנאים מיוחדים" בהסכם. שים ב-other_terms.
את opening_fee, min_fee ו-commission_tiers החזר null.
כללים מחייבים:
- רק מה שכתוב במפורש. אל תנחש. אם לא כתוב – null.
- אם יש כמה ערכים – קח את האחרון לפי התאריך (המקורות ממוינים מהחדש לישן).
- לכל ערך חובה quote: ציטוט מדויק מילה במילה, קצר (עד 25 מילים), ומספר המקור [N].
- אל תכלול תנאים של הסכם מוכר או קונה.`;

const TOOL = {
  name: 'report_agreement_terms',
  description: 'דיווח התנאים שנמצאו בסיכומים',
  input_schema: {
    type: 'object',
    properties: {
      opening_fee: { type: ['object', 'null'], properties: { value: { type: 'number' }, quote: { type: 'string' }, source: { type: 'integer' } }, required: ['value', 'quote', 'source'] },
      min_fee: { type: ['object', 'null'], properties: { value: { type: 'number' }, quote: { type: 'string' }, source: { type: 'integer' } }, required: ['value', 'quote', 'source'] },
      commission_pct: { type: ['object', 'null'], properties: { value: { type: 'number' }, quote: { type: 'string' }, source: { type: 'integer' } }, required: ['value', 'quote', 'source'] },
      commission_tiers: { type: ['object', 'null'], properties: { tiers: { type: 'array', items: { type: 'object', properties: { pct: { type: 'number' }, up_to: { type: ['number', 'null'] } }, required: ['pct', 'up_to'] } }, quote: { type: 'string' }, source: { type: 'integer' } }, required: ['tiers', 'quote', 'source'] },
      other_terms: { type: 'array', items: { type: 'object', properties: { text: { type: 'string' }, quote: { type: 'string' }, source: { type: 'integer' } }, required: ['text', 'quote', 'source'] } },
    },
    required: ['opening_fee', 'min_fee', 'commission_pct', 'commission_tiers', 'other_terms'],
  },
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  try {
    const auth = req.headers.get('Authorization') || '';
    const { data: u, error: ue } = await service.auth.getUser(auth.replace(/^Bearer\s+/i, ''));
    if (ue || !u.user) return json({ error: 'not_logged_in' }, 401);
    const body = await req.json().catch(() => ({}));
    const table = ['businesses', 'leads', 'brokers'].includes(body.record_table) ? body.record_table : 'businesses';
    const id = String(body.record_id || body.business_id || '');
    if (!UUID.test(id)) return json({ error: 'bad_id' }, 400);
    const { data: prof } = await service.from('profiles').select('role,status,can_send_agreement').eq('id', u.user.id).maybeSingle();
    if (prof?.status !== 'active' || (!FULL.has(prof?.role) && prof?.can_send_agreement !== true)) return json({ error: 'forbidden' }, 403);
    if (table === 'businesses') {
      const access = await service.rpc('has_full_business_access', { biz_id: id, uid: u.user.id });
      if (access.error || access.data !== true) return json({ error: 'forbidden' }, 403);
    }
    // Every read below runs with the caller's own permissions (RLS): a card they cannot open returns not_found.
    const db = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') || '', { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const { data: rec, error: re } = await db.from(table).select('*').eq('id', id).single();
    if (re || !rec) return json({ error: 'not_found' }, 404);
    const kind = table === 'brokers' ? 'broker' : (table === 'leads' && rec.type !== 'seller' ? 'buyer' : 'seller');
    const { sources, errs } = table === 'businesses' ? await collectBusiness(db, rec) : table === 'leads' ? await collectLead(db, rec) : await collectBroker(db, rec);
    const SYSTEM = kind === 'broker' ? SYSTEM_BROKER : kind === 'buyer' ? SYSTEM_BUYER : SYSTEM_SELLER;
    const empty = { opening_fee: null, min_fee: null, commission_pct: null, commission_tiers: null, other_terms: [] };
    if (!sources.length) return json({ ok: true, kind, terms: empty, source_count: 0, source_errors: errs });
    if (!apiKey) return json({ error: 'ai_not_configured' }, 503);

    // Newest first; cap the total so one call stays fast. Older material beyond the cap is reported.
    let budget = 140000; const used: typeof sources = []; let skipped = 0;
    for (const s of sources) { const t = s.text.slice(0, 30000); if (budget - t.length < 0) { skipped++; continue; } budget -= t.length; used.push({ ...s, text: t }); }
    const content = used.map((s, i) => `[${i + 1}] ${s.label}${s.date ? ' – ' + s.date : ''}:\n${s.text}`).join('\n\n----\n\n');

    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'claude-sonnet-5', max_tokens: 2000, system: SYSTEM, tools: [TOOL], tool_choice: { type: 'tool', name: TOOL.name }, messages: [{ role: 'user', content: 'מקורות (מהחדש לישן):\n\n' + content }] }),
    });
    if (!r.ok) { console.error('anthropic', r.status, await r.text().catch(() => '')); return json({ error: 'ai_failed' }, 502); }
    const res = await r.json();
    const out = res.content?.find((x: any) => x.type === 'tool_use')?.input;
    if (!out) return json({ error: 'ai_bad_output' }, 502);

    // Anti-invention guard: keep a value only if its quote really appears in the source it points to.
    const verify = (item: any) => {
      if (!item || typeof item !== 'object') return null;
      const src = used[Number(item.source) - 1];
      const q = norm(item.quote);
      if (!src || q.length < 3 || !norm(src.text).includes(q)) return null;
      return { ...item, source_label: src.label, source_date: src.date };
    };
    const num = (x: any, lo: number, hi: number) => { const v = verify(x); return v && Number.isFinite(+v.value) && +v.value >= lo && +v.value <= hi ? { ...v, value: +v.value } : null; };
    const tiersV = verify(out.commission_tiers);
    const tiersOk = tiersV && Array.isArray(tiersV.tiers) && tiersV.tiers.length >= 2 && tiersV.tiers.length <= 6 && tiersV.tiers.every((t: any) => +t.pct > 0 && +t.pct <= 50) ? tiersV : null;
    const terms = {
      opening_fee: num(out.opening_fee, 0, 200000),
      min_fee: num(out.min_fee, 0, 2000000),
      commission_pct: num(out.commission_pct, 0.1, kind === 'broker' ? 100 : 50),
      commission_tiers: tiersOk,
      other_terms: (Array.isArray(out.other_terms) ? out.other_terms : []).map(verify).filter(Boolean).slice(0, 6),
    };
    return json({ ok: true, kind, terms, source_count: used.length, skipped_sources: skipped, source_errors: errs });
  } catch (e) {
    console.error('extract-agreement-terms failed', e instanceof Error ? e.message : e);
    return json({ error: 'failed' }, 500);
  }
});
