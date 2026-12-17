// bsd-alert-auto v1 (05.12.2026) — automatic business alerts for self-registered subscribers.
// Cadence per subscriber: first email = up to 3 best matches; 3 days later a short personal
// follow-up in Baruch's name (skipped if the subscriber already replied/was contacted);
// 2 days after the follow-up = up to 2 more matches; repeat until matches run out.
// Matching uses businesses.taxonomy only (tagged 05.12.2026). Untagged businesses are skipped and reported.
// Real sending needs bsd_alert_auto_control.enabled = true AND business_alert_match_settings.sending_enabled
// (checked by business_alert_gate_send). {"dry":true} returns the full plan and touches nothing.
// Each business goes with its latest anonymous-summary PDF (confidentiality level 1, VIP-approved first);
// if none exists, the card text alone is sent (Baruch's rule).
// Sends only Sun-Thu 09:00-19:00 and Fri 09:00-13:00 Israel time.
// 12.12.2026: businesses whose VIP channel is switched off (business_distribution_channels.enabled=false) are skipped.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
const db = createClient(Deno.env.get("SUPABASE_URL") || "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "", { auth: { autoRefreshToken: false, persistSession: false } });
const RESEND = String(Deno.env.get("RESEND_API_KEY") || "");
const FROM = '"ברוך איזון | BSD" <info@bsd-bbi.co.il>';
const REPLY_TO = "baruch@bsd-bbi.co.il";
const UNSUB = "https://zcdlegcvfirwzitfxjcs.supabase.co/functions/v1/business-alert-unsubscribe";
const LOGO = "https://www.bsd-bbi.co.il/assets/bsd-asset-01-logo.png";
const SITE = "https://www.bsd-bbi.co.il/%D7%A2%D7%A1%D7%A7%D7%99%D7%9D-%D7%9C%D7%9E%D7%9B%D7%99%D7%A8%D7%94/";
const SLOGAN = "משביחים עסקים, מחברים הזדמנויות, מובילים עסקאות";
const DAY = 24 * 3600 * 1000;
const FOLLOWUP_AFTER = 3 * DAY, NEXT_AFTER_FOLLOWUP = 2 * DAY;
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json;charset=utf-8", "cache-control": "no-store" } });
const esc = (s: any) => String(s ?? "").replace(/[&<>"']/g, (c: string) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" } as any)[c]);
const clean = (s: any) => String(s ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
const list = (a: any) => Array.isArray(a) ? a.filter((x: any) => typeof x === "string" && x) : [];
const iso = (t: number) => new Date(t).toISOString();

// subcategory -> category (taxonomy-v1)
const SUB_CAT: Record<string, string> = {
  restaurant: "food", cafe: "food", fast_food: "food", bakery: "food", catering: "food", pub_bar: "food", juice_bar: "food", food_production: "food",
  supermarket: "grocery", minimarket: "grocery", produce: "grocery", deli: "grocery",
  fashion: "retail", beauty_products: "retail", general_store: "retail", ecommerce: "retail",
  import: "wholesale", wholesale: "wholesale", distribution: "wholesale",
  hair_salon: "beauty", cosmetics: "beauty", nails: "beauty", medical_aesthetics: "beauty",
  clinic: "health", complementary: "health", fitness: "health",
  garage: "auto", car_accessories: "auto", car_wash: "auto",
  contracting: "construction", hvac_electric: "construction", manufacturing: "construction",
  marketing_digital: "services", software_web: "services", cleaning_maintenance: "services", transport_tourism: "services",
  kindergarten: "education_leisure", classes: "education_leisure", leisure: "education_leisure",
};
const NEAR: Record<string, string[]> = { center: ["tel_aviv", "shfela", "sharon"], tel_aviv: ["center"], shfela: ["center"], sharon: ["center"], north: ["haifa"], haifa: ["north"] };
const REGION_HE: Record<string, string> = { tel_aviv: "תל אביב", center: "מרכז וגוש דן", sharon: "השרון", haifa: "חיפה והקריות", north: "הצפון", jerusalem: "ירושלים והסביבה", south: "הדרום", shfela: "השפלה" };

// exclusions written by the subscriber ("לא מזון", "בלי מסעדות")
const EXCL: [RegExp, (cats: string[], subs: string[]) => boolean][] = [
  [/מסעד|אוכל|מזון|פוד/, (c) => c.includes("food")],
  [/קפה/, (_c, s) => s.includes("cafe")],
  [/חנו|קמעונ|מסחר/, (c) => c.includes("retail") || c.includes("grocery")],
  [/מפעל|ייצור|תעשי/, (_c, s) => s.includes("manufacturing")],
];
function exclusions(text: string) {
  const out: string[] = []; const re = /(?:^|[\s,.;:(])(?:בלי|ללא|לא\s+(?:רוצה|מעוניין|מעוניינת|מחפש|מחפשת)?)\s*([^.,;\n|]{2,40})/g;
  let m; while ((m = re.exec(text))) out.push(m[1]);
  return out;
}

function match(s: any, b: any, cfg: any) {
  const tx = b.taxonomy || {};
  const bc = list(tx.categories), bs = list(tx.subcategories), br = list(tx.regions);
  const sc = list(s.categories), ss = list(s.subcategories), sr = list(s.regions);
  const subHit = ss.some((x) => bs.includes(x));
  // a category counts when the subscriber chose it broadly (no specific sub inside it)
  const catHit = sc.some((c) => bc.includes(c) && !ss.some((x) => SUB_CAT[x] === c));
  let sector = 0, sectorWhy = "";
  if (subHit) { sector = cfg.sector_weight; sectorWhy = "בתחום שבחרת"; }
  else if (catHit) { sector = Math.round(cfg.sector_weight * 0.8); sectorWhy = "בתחום שבחרת"; }
  else if (!sc.length && !ss.length) {
    const words = clean(s.looking_for).split(/\s+/).filter((w) => w.length > 3);
    if (words.length && words.some((w) => clean(b.anon_display_name + " " + b.anon_summary).includes(w))) { sector = Math.round(cfg.sector_weight * 0.6); sectorWhy = "בתחום שתיארת"; }
  }
  if (!sector) return { reject: "sector" };
  for (const ph of exclusions(clean(s.looking_for))) for (const [re, fn] of EXCL) if (re.test(ph) && fn(bc, bs)) return { reject: "excluded:" + ph.trim() };
  let loc = 0, locWhy = "";
  const all = !sr.length || sr.includes("all");
  if (all) { loc = Math.round(cfg.location_weight * 0.6); }
  else if (!br.length) { loc = Math.round(cfg.location_weight * 0.5); }
  else if (sr.some((r) => br.includes(r))) { loc = cfg.location_weight; locWhy = "באזור שבחרת"; }
  else if (sr.some((r) => (NEAR[r] || []).some((n) => br.includes(n)))) { loc = Math.round(cfg.location_weight * 0.6); locWhy = "באזור סמוך לאזור שבחרת"; }
  else return { reject: "region" };
  const price = Number(b.asking_price); const hasPrice = Number.isFinite(price) && price > 0;
  let budget = cfg.budget_weight, budgetWhy = "";
  if (!hasPrice) { budget = Math.round(cfg.budget_weight / 2); budgetWhy = "והמחיר לפי פנייה"; }
  else if (s.budget_open !== true) {
    const min = s.budget_min == null ? null : Number(s.budget_min), max = s.budget_max == null ? null : Number(s.budget_max);
    if (min && price < min * cfg.low) return { reject: "below_budget" };
    if (max && price > max * cfg.high) return { reject: "over_budget" };
    if (max && price > max) { budget = Math.round(cfg.budget_weight / 2); budgetWhy = "ומעט מעל התקציב שציינת"; }
    else if (max) budgetWhy = "ובתוך התקציב שציינת";
  }
  const score = sector + loc + budget;
  if (score < cfg.min) return { reject: "score_" + score };
  const why = "זה עסק " + [sectorWhy, locWhy, budgetWhy].filter(Boolean).join(", ") + ".";
  const region = br.map((r) => REGION_HE[r]).find(Boolean) || "";
  return { business: b, score, why, region };
}
function approved(b: any) {
  return b.public_listing_active === true && b.anon_card_active === true && b.listing_status === "active"
    && (b.distribution_status === "all_authorized" || b.distribution_status === "selective") && !b.is_archived
    && Boolean(b.business_number) && Boolean(clean(b.anon_summary) || clean(b.public_listing_marketing_text)) && Boolean(clean(b.anon_display_name));
}
// card text without identifying sentences (same rules as bsd-alert-digest v10)
const IDENT = [/מ["״']ר|מטר(?:ים)? רבוע|\bm2\b|\bsqm\b/i, /בע["״']?מ/, /ח\.פ|ח״פ|ח"פ|עוסק מורשה|עוסק פטור/, /רו["״']?ח|עו["״']?ד|רואה חשבון|עורך דין|ושות['׳]?/,
  /(?:נוסד|הוקם|הוקמה|משנת|מאז|בשנת)\s*\d{4}|\b(?:19|20)\d{2}\b/, /דור(?:ות)?\s|דור\s?(?:שני|שלישי|רביעי)/, /עוקבים|followers/i,
  /רחוב|רח['׳]\s|כתובת|קומה\s\d/, /הערה|פנימי|אנונימיות/, /רכבת קלה/, /\d{9}/];
function cardText(b: any, max = 380) {
  const raw = clean(b.public_listing_marketing_text) || clean(b.anon_summary);
  let out = "";
  for (const x of raw.split(/(?<=[.!?])\s+/)) { if (IDENT.some((r) => r.test(x))) continue; if ((out + " " + x).trim().length > max) break; out = (out + " " + x).trim(); }
  return out;
}
const gform = (a: any) => { a = String(a || "").toLowerCase(); return a === "f" || a === "female" ? "f" : a === "m" || a === "male" ? "m" : "n"; };
const G = (g: string, m: string, f: string, n: string) => g === "f" ? f : g === "m" ? m : n;

const SIGN = (extra = "") => `<p style="margin:18px 0 0 0;font-size:14.5px;line-height:1.6;color:#111c31;">ברוך איזון | BSD</p>
<p style="margin:2px 0 0 0;font-size:13px;line-height:1.7;color:#4d5b73;">נייד / וואטסאפ: 054-2424999 &nbsp;|&nbsp; משרד: 077-4446707<br><a href="https://www.bsd-bbi.co.il" style="color:#185a9d;text-decoration:none;">www.bsd-bbi.co.il</a> – אפשר גם להשאיר הודעה באתר</p>${extra}`;
const SIGN_TXT = "ברוך איזון | BSD\nנייד / וואטסאפ: 054-2424999 | משרד: 077-4446707\nwww.bsd-bbi.co.il – אפשר גם להשאיר הודעה באתר";
const footer = (unsub: string) => `<p style="margin:22px 0 0 0;font-size:11.5px;color:#7a8699;line-height:1.6;">קיבלת את המייל כי נרשמת באתר BSD לעדכונים על עסקים למכירה. <a href="${esc(unsub)}" style="color:#7a8699;">להסרה מרשימת התפוצה</a></p>`;
const wrap = (subject: string, inner: string) => `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><title>${esc(subject)}</title></head><body style="margin:0;padding:16px 0;background:#eef2f7;font-family:Arial,Helvetica,sans-serif;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="rtl"><tr><td align="center"><table role="presentation" width="620" cellpadding="0" cellspacing="0" style="max-width:620px;width:100%;background:#ffffff;border-radius:14px;border:1px solid #d9e2ed;"><tr><td style="padding:24px 26px;text-align:right;color:#111c31;font-size:15px;line-height:1.75;">${inner}</td></tr></table></td></tr></table></body></html>`;

function batchMail(s: any, picks: any[], unsub: string, first: boolean) {
  const g = gform(s.address_form), name = clean(s.first_name) || "", n = picks.length;
  const subject = n === 1 ? `${name}, עסק אחד שבחרתי עבורך` : `${name}, ${n === 2 ? "שני" : "שלושה"} עסקים שבחרתי עבורך`;
  const intro = first
    ? `עברתי על מה שביקשת: התחומים, האזור והתקציב. מתוך העסקים שבידינו כרגע בחרתי עבורך ${n === 1 ? "עסק אחד שנראה לי מתאים" : (n === 2 ? "שני עסקים" : "שלושה עסקים") + " שנראים לי מתאימים"}.`
    : `${n === 1 ? "מצאתי עוד עסק שנראה לי מתאים" : "מצאתי עוד " + (n === 2 ? "שני עסקים" : "שלושה עסקים") + " שנראים לי מתאימים"} ${G(g, "לך", "לך", "")} לפי מה שביקשת.`;
  const card = (m: any) => { const b = m.business; const price = Number(b.asking_price) > 0 ? Number(b.asking_price).toLocaleString("en-US") + " ₪" : "לפי פנייה";
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 14px 0;border:1px solid #dce4ef;border-radius:12px;"><tr><td style="padding:16px 18px;text-align:right;border-top:4px solid #c89b2c;border-radius:12px 12px 0 0;">
<p style="margin:0 0 4px 0;font-size:12px;color:#647087;">מספר עסק ${esc(b.business_number)}</p><p style="margin:0 0 8px 0;font-size:17px;font-weight:bold;color:#17365d;">${esc(b.anon_display_name)}</p>
${m.region ? `<p style="margin:0;font-size:14px;">אזור: ${esc(m.region)}</p>` : ""}<p style="margin:0 0 6px 0;font-size:14px;">מחיר מבוקש: <strong>${esc(price)}</strong></p>
<p style="margin:6px 0;font-size:14px;color:#17365d;"><strong>${G(g, "למה חשבתי עליך", "למה חשבתי עלייך", "למה זה מתאים")}:</strong> ${esc(m.why)}</p><p style="margin:0;font-size:14px;color:#33415c;">${esc(m.card)}</p>${m.file ? `<p style="margin:8px 0 0 0;font-size:13px;color:#647087;">📎 מצורף: תקציר אנונימי של העסק</p>` : ""}</td></tr></table>`; };
  const anyFile = picks.some((p) => p.file);
  const tail = (anyFile ? `${n === 1 ? "צירפתי תקציר אנונימי של העסק" : "צירפתי תקציר אנונימי של העסקים"}, כדי ${G(g, "שתוכל", "שתוכלי", "שאפשר")} להתרשם בשקט. ` : "") + `אם ${n === 1 ? "העסק מעניין" : "אחד מהם מעניין"} ${G(g, "אותך", "אותך", "")}, ${G(g, "תשיב", "תשיבי", "אפשר להשיב")} למייל הזה או ${G(g, "תתקשר", "תתקשרי", "להתקשר")} אליי, ואשלח תקציר מלא ופרטים נוספים. אנחנו גם עוזרים במימון רכישת העסק ומלווים עד החתימה.`;
  const inner = `<p style="margin:0 0 4px 0;font-size:13px;color:#c89b2c;font-weight:bold;"><img src="${LOGO}" width="38" height="38" alt="BSD" style="vertical-align:middle;border:0;margin-left:8px;">${SLOGAN}</p>
<p style="margin:14px 0 10px 0;">היי ${esc(name)},</p><p style="margin:0 0 14px 0;">${esc(intro)}</p>${picks.map(card).join("")}
<p style="margin:6px 0 6px 0;">${esc(tail)}</p><p style="margin:0;font-size:13.5px;color:#4d5b73;">פרטים מזהים של העסקים נמסרים לאחר חתימה על הסכם סודיות, כמקובל אצלנו. <a href="${SITE}" style="color:#185a9d;">לכל העסקים באתר</a></p>${SIGN()}${footer(unsub)}`;
  const text = [`היי ${name},`, "", intro, "", ...picks.flatMap((m, i) => [`${i + 1}) ${m.business.anon_display_name} (מספר עסק ${m.business.business_number})`, m.region ? "אזור: " + m.region : "", "מחיר מבוקש: " + (Number(m.business.asking_price) > 0 ? Number(m.business.asking_price).toLocaleString("en-US") + " ₪" : "לפי פנייה"), m.why, m.card, ""].filter((x) => x !== "")), tail, "", SIGN_TXT, "", "להסרה: " + unsub].join("\n");
  return { subject, html: wrap(subject, inner), text };
}
function followupMail(s: any, titles: string[], unsub: string) {
  const g = gform(s.address_form), name = clean(s.first_name) || "";
  const subject = "מה חשבת על העסקים ששלחתי?";
  const one = titles.length === 1;
  const p1 = one ? "לפני שלושה ימים שלחתי לך עסק שחשבתי שיכול להתאים לך:" : "לפני שלושה ימים שלחתי לך כמה עסקים שחשבתי שיכולים להתאים לך:";
  const p2 = `רציתי לשאול אם ${G(g, "הספקת", "הספקת", "הספקתם")} להציץ. ${one ? "הוא תפס לך את העין?" : "יש משהו שתפס לך את העין?"} אם ${one ? "הוא מעניין" : "אחד מהם מעניין"} אותך, אשמח לשלוח עוד פרטים או לקבוע שיחה קצרה.`;
  const p3 = `ואם ${one ? "זה לא" : "אף אחד מהם לא"} בול מה ${G(g, "שחיפשת", "שחיפשת", "שחיפשתם")}, ${G(g, "תכתוב", "תכתבי", "כתבו")} לי במילה מה כן, ואני אחפש בשבילך.`;
  const p4 = "תודה, ושיהיה המשך שבוע מצוין 🙂";
  const inner = `<p style="margin:0 0 12px 0;">היי ${esc(name)}, מה נשמע?</p><p style="margin:0 0 6px 0;">${esc(p1)}</p><ul style="margin:0 0 12px 0;padding-right:20px;">${titles.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
<p style="margin:0 0 10px 0;">${esc(p2)}</p><p style="margin:0 0 10px 0;">${esc(p3)}</p><p style="margin:0;">${esc(p4)}</p>${SIGN()}${footer(unsub)}`;
  const text = [`היי ${name}, מה נשמע?`, "", p1, ...titles.map((t) => "• " + t), "", p2, "", p3, "", p4, "", SIGN_TXT, "", "להסרה: " + unsub].join("\n");
  return { subject, html: wrap(subject, inner), text };
}

function israelNow() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Jerusalem", weekday: "short", hour: "numeric", hour12: false }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { day: p.weekday as string, hour: Number(p.hour) % 24 };
}
function sendingWindowOpen() {
  const { day, hour } = israelNow();
  if (day === "Sat") return false;
  if (day === "Fri") return hour >= 9 && hour < 13;
  return hour >= 9 && hour < 19;
}
async function anonFiles(ids: string[]) {
  const out = new Map<string, any>();
  if (!ids.length) return out;
  const r = await db.from("business_sale_files").select("id,business_id,file_name,storage_path,confidentiality_level,vip_approved_at,created_at").in("business_id", ids).eq("document_type", "anonymous_summary").is("deleted_at", null).order("created_at", { ascending: false });
  for (const f of r.data || []) {
    if (String(f.confidentiality_level) !== "1" || !f.storage_path || !/\.pdf$/i.test(String(f.file_name || ""))) continue;
    const cur = out.get(f.business_id);
    if (!cur || (!cur.vip_approved_at && f.vip_approved_at)) out.set(f.business_id, f);
  }
  return out;
}
async function attachmentsFor(files: any[]) {
  const atts: any[] = [];
  for (const f of files) {
    const dl = await db.storage.from("business-files").download(f.storage_path);
    if (!dl.data) continue;
    const bytes = new Uint8Array(await dl.data.arrayBuffer());
    if (bytes.length < 5 || String.fromCharCode(...bytes.slice(0, 4)) !== "%PDF") continue;
    let bin = ""; for (let i = 0; i < bytes.length; i += 16384) bin += String.fromCharCode(...bytes.subarray(i, i + 16384));
    atts.push({ filename: String(f.file_name).replace(/[\\/:*?"<>|]/g, " "), content: btoa(bin), content_type: "application/pdf", business_id: f.business_id });
  }
  return atts;
}
async function sendMail(to: string, m: any, unsub: string, key: string, attachments: any[] = []) {
  const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + RESEND, "Idempotency-Key": key },
    body: JSON.stringify({ from: FROM, reply_to: REPLY_TO, to: [to], subject: m.subject, html: m.html, text: m.text,
      headers: { "List-Unsubscribe": `<${unsub}>, <mailto:info@bsd-bbi.co.il?subject=unsubscribe>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      ...(attachments.length ? { attachments: attachments.map(({ filename, content, content_type }) => ({ filename, content, content_type })) } : {}) }) });
  const out = await r.json().catch(() => ({}));
  return { ok: r.ok && !!out?.id, id: out?.id || null, error: r.ok ? null : String(out?.message || r.status).slice(0, 200) };
}

async function run(opts: { dry: boolean; only?: string[] }) {
  const cfgR = await db.from("business_alert_match_settings").select("budget_low_ratio,budget_high_ratio,min_score,sector_weight,budget_weight,location_weight,sending_enabled").eq("id", true).single();
  const d: any = cfgR.data || {};
  const cfg = { low: Number(d.budget_low_ratio || 0.7), high: Number(d.budget_high_ratio || 1.3), min: Number(d.min_score || 60), sector_weight: Number(d.sector_weight || 50), budget_weight: Number(d.budget_weight || 30), location_weight: Number(d.location_weight || 20) };
  const ctl = await db.from("bsd_alert_auto_control").select("enabled").eq("id", true).single();
  const live = !opts.dry && ctl.data?.enabled === true && d.sending_enabled === true;
  if (!opts.dry && !live) return { ok: false, error: "auto_sending_disabled" };
  if (live && !sendingWindowOpen()) return { ok: true, skipped: "outside_sending_hours" };
  if (live && !RESEND) return { ok: false, error: "resend_missing" };

  const biz = await db.from("businesses").select("id,business_number,anon_display_name,anon_summary,public_listing_marketing_text,asking_price,listing_status,distribution_status,public_listing_active,anon_card_active,is_archived,taxonomy").eq("public_listing_active", true).eq("anon_card_active", true).limit(2000);
  if (biz.error) throw biz.error;
  const pub = await db.from("public_business_listings").select("business_number").limit(5000);
  const visible = new Set((pub.data || []).map((x: any) => x.business_number));
  // 12.12.2026 (ברוך, מרכז הבקרה): עסק שכפתור ה-VIP שלו כובה במפורש לא נשלח ללקוחות VIP.
  // עסק בלי שורת VIP ממשיך כמו קודם (אין שינוי התנהגות עד שמכבים).
  const vipOff = await db.from("business_distribution_channels").select("business_id").eq("channel", "vip").eq("enabled", false).limit(5000);
  if (vipOff.error) throw vipOff.error;
  const vipBlocked = new Set((vipOff.data || []).map((x: any) => x.business_id));
  const eligible = (biz.data || []).filter(approved).filter((b: any) => visible.has(b.business_number) && !vipBlocked.has(b.id));
  const untagged = eligible.filter((b: any) => !list(b.taxonomy?.categories).length).map((b: any) => b.business_number);
  const tagged = eligible.filter((b: any) => list(b.taxonomy?.categories).length);
  const titleOf = new Map((biz.data || []).map((b: any) => [b.business_number, clean(b.anon_display_name)]));

  let q = db.from("business_alert_subscribers").select("id,first_name,last_name,email,unsubscribe_token,status,consent_general,consent_email,legacy_no_consent,email_unsubscribed_at,archived_at,is_test,categories,subcategories,regions,budget_min,budget_max,budget_open,looking_for,address_form").eq("status", "active").eq("consent_email", true).eq("is_test", false).limit(500);
  if (opts.only?.length) q = q.in("id", opts.only);
  const subsR = await q; if (subsR.error) throw subsR.error;
  const subs = (subsR.data || []).filter((s: any) => s.consent_general === true && s.legacy_no_consent !== true && !s.archived_at && !s.email_unsubscribed_at && s.unsubscribe_token && /@/.test(String(s.email || "")));

  const now = Date.now(); const report: any[] = [];
  for (const s of subs) {
    const language=await db.rpc('bsd_english_contact',{p_email:s.email});
    if(language.error||language.data!==false){report.push({id:s.id,action:'skip',reason:'english_review_required'});continue;}
    const name = clean(s.first_name + " " + (s.last_name || ""));
    const sends = await db.from("business_alert_sends").select("business_number,status,sent_at,created_by,replied_at").eq("subscriber_id", s.id);
    const drafts = await db.from("vip_email_drafts").select("business_numbers,status,created_at").eq("subscriber_id", s.id).eq("status", "sent");
    const received = new Set<string>();
    let last = 0, lastAuto = 0, replied = 0;
    for (const x of sends.data || []) { if (x.status === "failed") continue; received.add(x.business_number); const t = Date.parse(x.sent_at); if (Number.isFinite(t)) { last = Math.max(last, t); if (x.created_by === "auto_v2") lastAuto = Math.max(lastAuto, t); } if (x.replied_at) replied = Math.max(replied, Date.parse(x.replied_at) || 0); }
    for (const x of drafts.data || []) { for (const n of x.business_numbers || []) received.add(n); last = Math.max(last, Date.parse(x.created_at) || 0); }
    try { const pr = await db.rpc("vip_build_client_profile", { p_subscriber_id: s.id }); for (const n of (pr.data?.received || [])) received.add(n); } catch (_) { /* optional */ }

    const matches: any[] = [];
    for (const b of tagged) { if (received.has(b.business_number)) continue; const m: any = match(s, b, cfg); if (!m.reject) matches.push(m); }
    matches.sort((a, b) => b.score - a.score || Number(a.business.asking_price || 9e15) - Number(b.business.asking_price || 9e15));
    for (const m of matches) m.card = cardText(m.business);
    const files = await anonFiles(matches.map((m) => m.business.id));
    for (const m of matches) m.file = files.get(m.business.id) || null;

    // what is due now
    let action = "none", due = now, size = 0;
    const lastAutoBatch = lastAuto && lastAuto >= last - 60000 ? lastAuto : 0; // our batch is the latest email
    let fu: any = null;
    if (lastAutoBatch) {
      const f = await db.from("bsd_alert_followups").select("status,created_at").eq("subscriber_id", s.id).eq("batch_sent_at", iso(lastAutoBatch)).maybeSingle();
      fu = f.data;
    }
    if (!lastAutoBatch) { action = "batch"; size = 3; due = last ? Math.max(now, last + 2 * DAY) : now; }
    else if (!fu) {
      const it = await db.from("business_alert_interactions").select("at").eq("subscriber_id", s.id).is("deleted_at", null).gt("at", iso(lastAutoBatch)).limit(1);
      const contacted = (it.data || []).length > 0 || replied > lastAutoBatch;
      action = contacted ? "skip_followup" : "followup"; due = lastAutoBatch + FOLLOWUP_AFTER;
    } else { action = "batch"; size = 2; due = Date.parse(fu.created_at) + NEXT_AFTER_FOLLOWUP; }
    if (action === "batch" && !matches.length) action = "none";

    // full plan for the report
    const plan: any[] = []; let t = due; let i = 0; let first = action === "batch" && size === 3;
    if (action === "followup" || action === "skip_followup") { plan.push({ at: iso(t), type: action === "followup" ? "followup" : "followup_skipped_contacted" }); t += NEXT_AFTER_FOLLOWUP; first = false; }
    while (i < matches.length) { const n = first ? 3 : 2; const chunk = matches.slice(i, i + n); plan.push({ at: iso(Math.max(t, now)), type: "batch", businesses: chunk.map((m) => ({ n: m.business.business_number, title: clean(m.business.anon_display_name), score: m.score, why: m.why, pdf: m.file?.file_name || null })) }); i += n; t = Math.max(t, now) + FOLLOWUP_AFTER; plan.push({ at: iso(t), type: "followup" }); t += NEXT_AFTER_FOLLOWUP; first = false; }
    const row: any = { subscriber: name, subscriber_id: s.id, received_before: received.size, matches_waiting: matches.length, next: action, due: iso(due), plan };
    if (opts.dry || due > now || action === "none") { report.push(row); continue; }

    const unsub = UNSUB + "?" + new URLSearchParams({ token: s.unsubscribe_token, channel: "email" }).toString();
    if (action === "skip_followup") {
      await db.from("bsd_alert_followups").upsert({ subscriber_id: s.id, batch_sent_at: iso(lastAutoBatch), business_numbers: [], status: "skipped_contact" }, { onConflict: "subscriber_id,batch_sent_at", ignoreDuplicates: true });
      row.done = "followup_skipped_contacted"; report.push(row); continue;
    }
    if (action === "followup") {
      const nums = (sends.data || []).filter((x: any) => x.created_by === "auto_v2" && Math.abs(Date.parse(x.sent_at) - lastAutoBatch) < 120000 && x.status === "sent").map((x: any) => x.business_number);
      const ins = await db.from("bsd_alert_followups").insert({ subscriber_id: s.id, batch_sent_at: iso(lastAutoBatch), business_numbers: nums, status: "reserved" }).select("id").single();
      if (ins.error) { row.done = "followup_already_claimed"; report.push(row); continue; }
      const m = followupMail(s, nums.map((n: string) => titleOf.get(n) || n), unsub);
      const r = await sendMail(s.email, m, unsub, "bsd-auto-fu-" + ins.data.id);
      await db.from("bsd_alert_followups").update({ status: r.ok ? "sent" : "failed", resend_id: r.id, error: r.error }).eq("id", ins.data.id);
      row.done = r.ok ? "followup_sent" : "followup_failed:" + r.error; report.push(row); continue;
    }
    // batch
    const picks = matches.slice(0, size);
    const gate = await db.rpc("business_alert_gate_send", { p_subscriber_id: s.id, p_channel: "email", p_purpose: "alert", p_business_number: null, p_match_pct: null }); // no business here: the gate would log its own send row
    const g0 = Array.isArray(gate.data) ? gate.data[0] : gate.data;
    if (gate.error || !g0?.allowed) { row.done = "gate_blocked:" + (g0?.reason || gate.error?.message); report.push(row); continue; }
    const sentAt = iso(now);
    const atts = await attachmentsFor(picks.filter((p: any) => p.file).map((p: any) => p.file));
    for (const p of picks) if (p.file && !atts.some((x: any) => x.business_id === p.business.id)) p.file = null;
    const m = batchMail(s, picks, unsub, size === 3);
    const rows = picks.map((p: any) => ({ subscriber_id: s.id, business_number: p.business.business_number, match_pct: Math.min(100, p.score), channel: "email", created_by: "auto_v2", status: "reserved", sent_at: sentAt, subject: m.subject, match_reason: p.why, recipient_email: s.email }));
    const claimed = await db.from("business_alert_sends").upsert(rows, { onConflict: "subscriber_id,business_number", ignoreDuplicates: true }).select("id");
    const ids = (claimed.data || []).map((x: any) => x.id);
    if (claimed.error || ids.length !== rows.length) { if (ids.length) await db.from("business_alert_sends").delete().in("id", ids).eq("status", "reserved"); row.done = "claim_conflict"; report.push(row); continue; }
    const r = await sendMail(s.email, m, unsub, "bsd-auto-batch-" + s.id + "-" + sentAt, atts);
    await db.from("business_alert_sends").update({ status: r.ok ? "sent" : "failed", resend_id: r.id, provider: "resend" }).in("id", ids);
    if (r.ok) for (const p of picks) { const f = p.file; if (f) await db.from("business_alert_sends").update({ file_id: f.id, file_name: f.file_name, content_source: "anon_file" }).eq("subscriber_id", s.id).eq("business_number", p.business.business_number); }
    row.done = r.ok ? "batch_sent:" + picks.map((p: any) => p.business.business_number).join(",") : "batch_failed:" + r.error;
    report.push(row);
  }
  return { ok: true, dry: opts.dry, live, sending_window_open: sendingWindowOpen(), businesses_considered: tagged.length, untagged_businesses: untagged, report };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false, error: "method" }, 405);
  try {
    const st = await db.from("bsd_alert_dispatch_auth").select("token").eq("id", true).single();
    const header = req.headers.get("x-bsd-dispatch-token") || ""; const expected = String(st.data?.token || "");
    const a = new TextEncoder().encode(header), b = new TextEncoder().encode(expected);
    let diff = a.length ^ b.length; for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] || 0) ^ (b[i] || 0);
    if (!expected || !header || diff) return json({ ok: false, error: "forbidden" }, 403);
    const body = await req.json().catch(() => ({}));
    return json(await run({ dry: body?.dry !== false, only: Array.isArray(body?.subscriber_ids) ? body.subscriber_ids.slice(0, 50) : undefined }));
  } catch (e) { console.error("bsd_alert_auto", e instanceof Error ? e.message : String(e)); return json({ ok: false, error: "failed", detail: String(e instanceof Error ? e.message : e).slice(0, 200) }, 500); }
});
