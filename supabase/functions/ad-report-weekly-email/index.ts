import {englishPdf} from './english-pdf.ts';
// 14.12.2026 (ברוך): דוח פרסום שבועי, יום חמישי.
// נקרא רק מהשרת bsd-sale-file-builder אחרי שהדוח נשמר בתיקיית "דוחות פרסום" של העסק בדרייב.
// שולח עותק במייל לבעל העסק בלבד. לא לברוך ולא לאף אחד אחר.
// 14.12.2026 (גרסה 3): בכרטיס העסק יש סימון ליד כל מייל. נשלח לכל מייל מסומן:
//   owner_email (owner_email_active, ברירת מחדל מסומן) ו/או contact2_email (contact2_email_active, ברירת מחדל לא מסומן).
//   מייל לא מסומן לא מקבל. כל נמען מקבל מייל נפרד עם שמו בפתיחה. נוסח המייל עצמו לא השתנה.
//
// בטיחות:
// - הנמענים נקראים מכרטיס העסק כאן בשרת. המתקשר לא יכול לבחור לאן נשלח.
// - נשלח רק אם הכפתור "יצירה והפצת דוח פרסום" דולק לעסק (business_distribution_channels.ad_report).
// - לא נשלח למייל לא מסומן, אם אין אף מייל מסומן תקין, או אם כבר נשלח השבוע (ad_report_weekly_runs: sent/partial).
// - check_only=true: בודק הכול ומחזיר למי היה נשלח (מוסתר), בלי לשלוח.
// - רק מי שמחזיק במפתח השרת (service role) של Supabase יכול לקרוא לפונקציה. השרת שולח אותו כ-Bearer.
// 15.12.2026 (ברוך: «מאשר, באנגלית»): בעל עסק ש-businesses.owner_language שלו 'en' מקבל את אותו מייל באנגלית
//   (שולח «BSD Team», משמאל לימין). שאר בעלי העסקים מקבלים בדיוק את המייל העברי כמו קודם.
import { createClient } from "npm:@supabase/supabase-js@2";

function cleanEnv(v: string | undefined) {
  return (v || "").replace(/[^\x20-\x7E]/g, "").trim();
}
const SUPABASE_URL = cleanEnv(Deno.env.get("SUPABASE_URL"));
const SERVICE_ROLE_KEY = cleanEnv(Deno.env.get("SB_SERVICE_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
const RESEND_API_KEY = cleanEnv(Deno.env.get("RESEND_API_KEY"));
// כל צורות מפתח השרת שהפרויקט מכיר (מפתח JWT ישן ומפתחות secret חדשים).
const SERVER_KEYS: string[] = (() => {
  const out = [cleanEnv(Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")), cleanEnv(Deno.env.get("SB_SERVICE_KEY"))];
  try {
    const named = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
    for (const v of Object.values(named)) out.push(cleanEnv(String(v)));
  } catch { /* optional */ }
  return out.filter((k) => k.length > 20);
})();
const MAIL_FROM = "צוות BSD <info@bsd-bbi.co.il>";
const MAIL_REPLY_TO = "info@bsd-bbi.co.il";
const MAIL_FROM_EN = "BSD Team <info@bsd-bbi.co.il>";
const SIGNATURE_HTML_EN = '<div dir="ltr" style="margin-top:22px;padding-top:12px;border-top:1px solid #e3d9bf;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#1f2d3d;text-align:left">'
  + 'Best regards,<br><b>BSD Team</b><br><span style="color:#8a6d1f">Improving businesses, connecting opportunities, leading deals</span><br>'
  + '<a href="mailto:info@bsd-bbi.co.il" style="color:#0f5ea8;text-decoration:none">info@bsd-bbi.co.il</a> | <a href="https://www.bsd-bbi.co.il/" style="color:#0f5ea8;text-decoration:none">www.bsd-bbi.co.il</a></div>';
const LATIN = /[A-Za-z]/;
const HEBREW = /[֐-׿]/;
// English business name: a Latin legal name, else the Latin part in brackets of the internal name, else "your business".
export function englishBusinessName(legal: unknown, internal: unknown) {
  const l = String(legal ?? "").trim();
  if (l && LATIN.test(l) && !HEBREW.test(l)) return l;
  const m = /\(([^()]*[A-Za-z][^()]*)\)/.exec(String(internal ?? ""));
  return m && !HEBREW.test(m[1]) ? m[1].trim() : "your business";
}
export function latinFirstName(value: unknown) {
  const m = /\b([A-Za-z][A-Za-z'’-]{1,40})\b/.exec(String(value ?? ""));
  return m ? m[1] : "";
}
export function englishMail(name: string, bizName: string, dateText: string) {
  const html = '<div dir="ltr" style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.7;color:#1f2d3d;text-align:left">'
    + `<p>${name ? "Hello " + esc(name) + "," : "Hello,"}</p>`
    + `<p>Attached is the updated marketing activity report for ${esc(bizName)}${dateText ? ", as of " + esc(dateText) : ""}.</p>`
    + "<p>The report brings together the buyer matches we made, the advertising and the exposure of your business. You will receive it every Thursday.</p>"
    + "<p>We are here for any question.</p></div>" + SIGNATURE_HTML_EN;
  return { from: MAIL_FROM_EN, subject: `Weekly marketing activity report | ${bizName}`, html };
}
const SIGNATURE_HTML = '<div dir="rtl" style="margin-top:22px;padding-top:12px;border-top:1px solid #e3d9bf;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#1f2d3d;text-align:right">'
  + 'בברכה,<br><b>צוות BSD</b><br><span style="color:#8a6d1f">משביחים עסקים, מחברים הזדמנויות, מובילים עסקאות</span><br>'
  + '<span dir="ltr"><a href="mailto:info@bsd-bbi.co.il" style="color:#0f5ea8;text-decoration:none">info@bsd-bbi.co.il</a> | <a href="https://www.bsd-bbi.co.il/" style="color:#0f5ea8;text-decoration:none">www.bsd-bbi.co.il</a></span></div>';
const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
function looksLikeEmail(s: unknown): s is string {
  return typeof s === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());
}
function mask(email: string) {
  const [user, domain] = email.trim().split("@");
  return (user.length <= 2 ? user[0] + "*" : user.slice(0, 2) + "***") + "@" + domain;
}
function esc(s: unknown) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
}
// מפתח שרת שלא זהה לאחד מהמשתנים כאן (למשל מפתח JWT ישן מול מפתח חדש) נבדק מול שרת ההרשאות:
// רק מפתח service role מקבל 200 מרשימת המשתמשים של מנהל המערכת. מפתח ציבורי או מפתח משתמש נדחים.
async function isServiceKey(key: string) {
  if (key.length < 20) return false;
  try {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/admin/users?page=1&per_page=1`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
    await r.body?.cancel();
    return r.status === 200;
  } catch { return false; }
}
function safeEqual(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

if (Deno.env.get('BSD_NO_SERVE') !== '1') Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const bearer = cleanEnv((req.headers.get("authorization") || "").replace(/^Bearer\s+/i, ""));
  if (!bearer || !(SERVER_KEYS.some((k) => safeEqual(bearer, k)) || await isServiceKey(bearer))) {
    return json({ error: "unauthorized" }, 401);
  }
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "bad json" }, 400); }
  const businessId = String(body.business_id || "");
  const weekOf = String(body.week_of || "");
  const checkOnly = body.check_only === true;
  if (!/^[0-9a-f-]{36}$/i.test(businessId) || !/^\d{4}-\d{2}-\d{2}$/.test(weekOf)) return json({ error: "business_id and week_of required" }, 400);

  const { data: channel } = await supabase.from("business_distribution_channels")
    .select("enabled").eq("business_id", businessId).eq("channel", "ad_report").maybeSingle();
  if (channel?.enabled !== true) return json({ ok: false, email_status: "skipped_button_off" });

  const { data: biz, error: bizErr } = await supabase.from("businesses")
    .select("id,internal_name,legal_name,owner_name,owner_email,owner_email_active,contact2_name,contact2_email,contact2_email_active,is_archived,owner_language")
    .eq("id", businessId).maybeSingle();
  if (bizErr || !biz) return json({ error: "business not found" }, 404);

  const { data: run } = await supabase.from("ad_report_weekly_runs")
    .select("id,status,email_status").eq("business_id", businessId).eq("week_of", weekOf).maybeSingle();
  // partial = חלק מהנמענים כבר קיבלו: לא שולחים שוב, כדי שאף אחד לא יקבל פעמיים.
  if (run?.email_status === "sent" || run?.email_status === "partial") return json({ ok: true, email_status: "already_sent" });
  // עותק לדרייב קודם תמיד: בלי רשומת הרצה שהדוח נשמר בה בדרייב, לא נשלח מייל.
  if (!run?.id || !["drive_saved", "done"].includes(String((run as Record<string, unknown>).status || ""))) {
    return json({ ok: false, email_status: "skipped_no_drive_copy" });
  }
  if (biz.is_archived) return json({ ok: false, email_status: "skipped_archived" });

  async function record(fields: Record<string, unknown>) {
    if (checkOnly || !run?.id) return;
    await supabase.from("ad_report_weekly_runs").update({ ...fields, updated_at: new Date().toISOString() }).eq("id", run.id);
  }

  // נמענים: כל מייל מסומן בכרטיס. כפילות (אותו מייל פעמיים) נשלחת פעם אחת.
  type Recipient = { email: string; name: string };
  const recipients: Recipient[] = [];
  const candidates: Array<{ email: unknown; active: boolean; name: unknown }> = [
    { email: biz.owner_email, active: biz.owner_email_active !== false, name: biz.owner_name },
    { email: biz.contact2_email, active: biz.contact2_email_active === true, name: biz.contact2_name },
  ];
  let anyEmail = false;
  for (const c of candidates) {
    if (!looksLikeEmail(c.email)) continue;
    anyEmail = true;
    if (!c.active) continue;
    const email = c.email.trim();
    if (recipients.some((r) => r.email.toLowerCase() === email.toLowerCase())) continue;
    recipients.push({ email, name: String(c.name || "") });
  }
  if (!recipients.length) {
    const st = anyEmail ? "skipped_email_inactive" : "skipped_no_email";
    await record({ email_status: st });
    return json({ ok: false, email_status: st });
  }

  const pdf = String(body.pdf_base64 || "");
  if (!pdf) return json({ error: "pdf_base64 required" }, 400);
  if (Math.floor(pdf.length * 0.75) > MAX_ATTACHMENT_BYTES) return json({ error: "pdf too large" }, 400);
  const english = (biz as Record<string, unknown>).owner_language === "en";
  const fileName = english?"BSD Marketing Report.pdf":String(body.file_name || (english ? "BSD-Marketing-Report.pdf" : "BSD-דוח-פרסום.pdf")).replace(/[\\/:*?"<>|\r\n]/g, " ").slice(0, 120);
  const dateText = String(body.date_text || "").slice(0, 40);

  if (checkOnly) return json({ ok: true, email_status: "check_only", language: english ? "en" : "he", to: recipients.map((r) => mask(r.email)).join(", ") });

  if(english){
    let verified=false;
    try{verified=!/[^0-9a-z ,./:-]/i.test(dateText)&&await englishPdf(Uint8Array.from(atob(pdf),c=>c.charCodeAt(0)))}catch{}
    if(!verified)return json({error:'english_pdf_required'},409);
  }
  if(english){
    if(!run?.id)return json({error:'missing_report_run'},409);
    const cached=await supabase.storage.from('business-files').upload(businessId+'/seller-portal-ad-reports/en/'+run.id+'.pdf',Uint8Array.from(atob(pdf),c=>c.charCodeAt(0)),{contentType:'application/pdf',upsert:true});
    if(cached.error)return json({error:'english_portal_copy_failed'},503);
  }
  const bizName = biz.legal_name || biz.internal_name || "העסק";
  const sent: string[] = [];
  const errors: string[] = [];
  for (const r of recipients) {
    const firstName = r.name.trim().split(/\s+/)[0];
    const en = english ? englishMail(latinFirstName(r.name), englishBusinessName(biz.legal_name, biz.internal_name), dateText) : null;
    const html = en ? en.html : '<div dir="rtl" style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.7;color:#1f2d3d;text-align:right">'
      + `<p>${firstName ? "שלום " + esc(firstName) + "," : "שלום רב,"}</p>`
      + `<p>מצורף דוח הפעילות השיווקית המעודכן של ${esc(bizName)}${dateText ? ", נכון ל־" + esc(dateText) : ""}.</p>`
      + "<p>בדוח מרוכזות ההתאמות שעשינו לרוכשים, הפרסומים והחשיפה של העסק. הדוח נשלח אליך בכל יום חמישי.</p>"
      + "<p>לכל שאלה אנחנו כאן.</p></div>" + SIGNATURE_HTML;
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: en ? en.from : MAIL_FROM, reply_to: MAIL_REPLY_TO, to: [r.email],
        subject: en ? en.subject : `דוח פעילות שיווקית שבועי | ${bizName}`,
        html, attachments: [{ filename: fileName, content: pdf }],
      }),
    });
    if (res.ok) { sent.push(mask(r.email)); await res.body?.cancel(); }
    else errors.push(mask(r.email) + ": " + (await res.text()).slice(0, 200));
  }
  if (!sent.length) {
    await record({ email_status: "failed", error: "resend: " + errors.join(" | ").slice(0, 450) });
    return json({ ok: false, email_status: "failed" }, 502);
  }
  const status = errors.length ? "partial" : "sent";
  await record({ email_status: status, email_to_masked: sent.join(", "), emailed_at: new Date().toISOString(), ...(errors.length ? { error: "resend: " + errors.join(" | ").slice(0, 450) } : {}) });
  return json({ ok: true, email_status: status, to: sent.join(", ") });
});
