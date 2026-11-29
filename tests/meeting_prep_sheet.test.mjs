import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const sheet = require("../js/meetingPrepSheet.js");
const template = readFileSync("meeting-prep-sheet.template.html", "utf8");
const NOW = new Date("2026-11-29T13:30:00Z");

// A kiosk card shaped like the real 29.11 one (summary + notes with a pasted transcript and an open-questions list).
const kiosk = {
  id: "biz-kiosk",
  business_number: "BSD-B-2611-1127",
  internal_code: "BSD-BUS-20261129-001",
  internal_name: "המקום של ניר",
  owner_name: "ניר נחום",
  owner_phone: "0532745887",
  address: "ז׳בוטינסקי 63, פינת ביאליק, רמת גן",
  city: "רמת גן",
  field: "קיוסק / חנות נוחות",
  subcategory: "קיוסק וחנות נוחות עם לוטו",
  asking_price: 500000,
  annual_revenue: 8000000,
  employees_count: 3,
  years_active: 11,
  agreement_status: "אין הסכם",
  sale_reason: "למכירה מהירה. הבעלים רוצה להתמקד ברשת חנויות לבעלי חיים.",
  short_description: "קיוסק וחנות נוחות של כ-20 מ״ר. העסק פועל 11 שנים, עם 3 עובדים ובנוסף הבעלים.",
  internal_business_summary: [
    "תקציר מנהלים – המקום של ניר, רמת גן",
    "",
    "העסק",
    "קיוסק וחנות נוחות של כ-20 מ״ר בז׳בוטינסקי פינת ביאליק, רמת גן. המיקום מצוין, עם תנועת הולכי רגל ערה מאוד לאורך כל היום.",
    "",
    "תפעול",
    "בעסק עובדים 3 עובדים, ובנוסף הבעלים עובד בו. שעות הפעילות הן 8:00 עד חצות. בימי שישי פתוח עד כניסת שבת, והעסק נפתח שוב במוצאי שבת. נמכרים בו מוצרי קיוסק מכל הסוגים, ממתקים, קפה, סיגריות ולוטו. לעסק יש רישיון עסק.",
    "",
    "הכנסות שנתיות",
    "לוטו: רווח של 300 עד 350 אלף ₪ בשנה ברווח של 5%, כלומר מחזור לוטו של כ-6 עד 7 מיליון ₪.",
    "שאר המוצרים: מחזור של 2 עד 2.5 מיליון ₪ בשנה.",
    "מחזור שנתי כולל: כ-8 עד 9.5 מיליון ₪.",
    "",
    "הוצאות",
    "שכירות: 4,500 ₪ ועוד מע״מ בחודש, 54,000 ₪ ועוד מע״מ בשנה.",
    "ארנונה: 800 ₪ בחודש, 9,600 ₪ בשנה.",
    "משכורות כולל הבעלים: 35,000 ₪ בחודש, 420,000 ₪ בשנה.",
    "",
    "סיכום חודשי ושנתי",
    "מחזור: כ-670 עד 790 אלף ₪ בחודש, כ-8 עד 9.5 מיליון ₪ בשנה.",
    "רווח מלוטו ומסיגריות: כ-30 עד 37 אלף ₪ בחודש, כ-360 עד 440 אלף ₪ בשנה.",
    "",
    "מחיר מבוקש",
    "500,000 ₪, כולל המלאי. שווי המלאי מוערך בכ-100,000 ₪."
  ].join("\n"),
  notes: [
    "26.11.2026: שוחחנו בטלפון, דובר על 3,000 ₪ + מע״מ ועמלה, תואמה פגישה ליום ראשון.",
    "",
    "מה שסוכם איתנו: 3,000 ₪ + מע״מ, בקיזוז מהעמלה. בשיחה נאמר ששיעור העמלה הוא 5% מהמכירה, עם מינימום של 35,000 ₪.",
    "",
    "מה לברר",
    "• שכירות וחוזה: בשיחה נמסר שהנכסים שכורים, מול בעלים נוחים, בחוזים ארוכים ובלי עלייה כל שנה. צריך לדייק סכום.",
    "• מספר חברה (ח.פ.).",
    "",
    "שם העסק נרשם על סמך רישום ציבורי (ראו שדה pre_research).",
    "",
    "תמלול שיחה 26.11",
    "ניר: יש לי מחזור של 99 מיליון ₪ ושכירות של 777 ₪.",
    "ברוך: אנחנו גובים 3,000 ₪ לכל עסק.",
    "──────────",
    "",
    "מחירי שוק להשוואה",
    "אלה מחירים מבוקשים במודעות, לא עסקאות שנסגרו:",
    "• קיוסק עם לוטו בראשון לציון: 790 אלף ₪, על רווח של 250 אלף ₪ (בערך פי 3.2).",
    "• קיוסק עם לוטו בהרצליה: 280 אלף ₪ + מע״מ.",
    "• מקורות: דפי זהב https://www.d.co.il/80290012/25140/ ; Freepost https://www.freepost.co.il/listings/hamqom-shl-nyr"
  ].join("\n")
};
const calls = [{ id: "c1", started_at: "2026-11-26T08:42:10+00:00", ai_gist: null, ai_body: null }];

function pages(html) {
  const body = html.slice(html.indexOf("<body>"));
  const p2 = body.indexOf('<div class="page p2">');
  return { body, page1: body.slice(0, p2), page2: body.slice(p2) };
}

test("kiosk card: page 1 opens with the details once, then the owner's figures, the talk and market research", () => {
  const data = sheet.buildMeetingSheet({ business: kiosk, meetings: [], calls, now: NOW });
  const html = sheet.renderHtml(template, data);
  const { body, page1, page2 } = pages(html);
  assert.equal(html.includes("{{"), false);
  assert.equal((html.match(/<div class="page"/g) || []).length, 1);
  assert.equal((html.match(/<div class="page p2"/g) || []).length, 1);
  assert.equal((body.match(/משביחים עסקים, מחברים הזדמנויות, מובילים עסקאות/g) || []).length, 2);
  // opening details printed exactly once in the whole document
  assert.equal((body.match(/המקום של ניר/g) || []).length, 1);
  assert.equal((body.match(/ניר נחום/g) || []).length, 1);
  assert.equal((body.match(/053-2745887/g) || []).length, 1);
  assert.equal((body.match(/ז׳בוטינסקי 63, פינת ביאליק, רמת גן/g) || []).length, 1);
  assert.equal(page2.includes("ניר נחום") || page2.includes("053-2745887"), false);
  // no codes, ids or field names anywhere in the printed body
  assert.equal(/BSD-[A-Z]/.test(body), false);
  assert.equal(/pre_research|internal_|_id\b|biz-kiosk/.test(body), false);
  // the owner's figures
  assert.match(page1, /נתונים שמסר הבעלים/);
  assert.match(page1, /כ-20 מ״ר/);
  assert.match(page1, /11 שנים/);
  assert.match(page1, /3 עובדים, ובנוסף הבעלים/);
  assert.match(page1, /8:00 עד חצות/);
  assert.match(page1, /נכנסת|כניסת שבת/);
  assert.match(page1, /ממתקים, קפה, סיגריות ולוטו/);
  assert.match(page1, /500,000 ₪, כולל מלאי/);
  assert.match(page1, /המיקום מצוין/);
  // the talk: date, terms, reason
  assert.match(page1, /מהות השיחה/);
  assert.match(page1, /שיחת טלפון 26\.11\.2026/);
  assert.match(page1, /3,000 ₪ \+ מע״מ, בקיזוז מהעמלה/);
  assert.match(page1, /5% מהמכירה, עם מינימום של 35,000 ₪/);
  assert.match(page1, /מצב ההסכם: אין הסכם/);
  assert.match(page1, /סיבת המכירה: למכירה מהירה/);
  // market research with links shown by site name
  assert.match(page1, /חקר שוק קצר/);
  assert.match(page1, /790 אלף ₪/);
  assert.match(page1, /280 אלף ₪/);
  assert.match(page1, /<a href="https:\/\/www\.d\.co\.il\/80290012\/25140\/">דפי זהב \(d\.co\.il\)<\/a>/);
  assert.match(page1, /ביקורות:/);
  // transcript lines and open questions never become facts
  assert.equal(body.includes("99 מיליון"), false);
  assert.equal(body.includes("777"), false);
  assert.equal(body.includes("צריך לדייק"), false);
  assert.match(template, /font-size:14pt/);
});

test("kiosk card: page 2 fills the known money rows and leaves the rest as lines to write on", () => {
  const data = sheet.buildMeetingSheet({ business: kiosk, meetings: [], calls, now: NOW });
  const rows = Object.fromEntries(data.worksheet.map(row => [row.label, row.values]));
  assert.deepEqual(Object.keys(rows), ["רווח", "מחזור שנתי / חודשי", "מקורות הכנסה", "חוזה שכירות ולכמה זמן", "שכירות", "ארנונה", "הוצאות נוספות", "מלאי ועלותו", "תנאי רישיון עסק"]);
  assert.match(rows["רווח"].join(" "), /30 עד 37 אלף ₪ בחודש/);
  assert.match(rows["מחזור שנתי / חודשי"][0], /670 עד 790 אלף ₪ בחודש, כ-8 עד 9\.5 מיליון ₪ בשנה/);
  assert.equal(rows["מקורות הכנסה"].length, 2);
  assert.match(rows["מקורות הכנסה"][0], /^לוטו: /);
  assert.match(rows["חוזה שכירות ולכמה זמן"][0], /בחוזים ארוכים/);
  assert.equal(rows["שכירות"][0], "4,500 ₪ ועוד מע״מ בחודש, 54,000 ₪ ועוד מע״מ בשנה.");
  assert.equal(rows["ארנונה"][0], "800 ₪ בחודש, 9,600 ₪ בשנה.");
  assert.match(rows["הוצאות נוספות"][0], /^משכורות כולל הבעלים: 35,000 ₪/);
  assert.match(rows["מלאי ועלותו"][0], /100,000 ₪/);
  assert.equal(rows["תנאי רישיון עסק"][0], "לעסק יש רישיון עסק.");
  const { page2 } = pages(sheet.renderHtml(template, data));
  assert.match(page2, /נתונים כספיים/);
  assert.match(page2, /הערות נוספות/);
  assert.equal((page2.match(/<tr>/g) || []).length, 9);
});

test("a thin card prints every row with blank lines and invents nothing", () => {
  const data = sheet.buildMeetingSheet({
    business: { id: "x", internal_name: "מספרת דוגמה", owner_name: "דנה לוי", owner_phone: "052-1234567", field: "מספרה", city: "חולון" },
    meetings: [{ meeting_date: "2026-12-02", start_time: "10:00:00" }],
    now: NOW
  });
  const html = sheet.renderHtml(template, data);
  assert.equal(html.includes("{{"), false);
  assert.ok(data.worksheet.every(row => row.values.length === 0));
  assert.equal((pages(html).page2.match(/<div class="wl"><\/div>/g) || []).length, 18);
  assert.match(html, /2\.12\.2026 · 10:00/);
  assert.match(html, /עוד לא נעשה חקר שוק/);
  assert.ok(data.missing.includes("שטח") && data.missing.includes("שכירות"));
  assert.equal(/₪/.test(pages(html).body.replace(/<style[\s\S]*?<\/style>/, "")), false);
});

test("a seller card with no business card still prints from the lead", () => {
  const lead = { id: "lead-1", type: "seller", full_name: "אבי כהן", phone: "0501112233", business_name: "פיצה אבי", notes: "10.11.2026: שיחה טלפונית. שכירות: 6,000 ₪ בחודש." };
  const data = sheet.buildMeetingSheet({ business: null, lead, meetings: [], now: NOW });
  assert.equal(data.opening.name, "פיצה אבי");
  assert.equal(data.opening.phone, "050-1112233");
  assert.equal(data.worksheet.find(row => row.label === "שכירות").values[0], "6,000 ₪ בחודש.");
  assert.equal(data.essence.dates[0].date, "10.11.2026");
  const linked = sheet.findLinkedBusiness(lead, [{ id: "other" }, { id: "b", seller_id: "lead-1" }]);
  assert.equal(linked.id, "b");
});

test("clipping never cuts a word or a company number", () => {
  const { clipAtBoundary, splitSentences } = sheet._internal;
  const long = "חברה בע״מ ח.פ. 511863706 פועלת " + "מילה ".repeat(60);
  const cut = clipAtBoundary(long, 80);
  assert.ok(cut.endsWith("…"));
  assert.ok(long.replace(/\s+/g, " ").startsWith(cut.slice(0, -1)));
  assert.equal(splitSentences("ח.פ. 511863706. מחזור של 2.5 מיליון ₪. סוף.").length, 3);
});

test("the print buttons stay on the business card and the seller card, cache-busted with this build", () => {
  const businesses = readFileSync("businesses.html", "utf8");
  const leads = readFileSync("leads.html", "utf8");
  const version = JSON.parse(readFileSync("version.json", "utf8")).version;
  assert.equal(sheet.TEMPLATE_VERSION, "202611291815");
  assert.ok(version >= sheet.TEMPLATE_VERSION);
  assert.match(businesses, /meetingPrepSheet\.js\?v=202611291815/);
  assert.match(leads, /meetingPrepSheet\.js\?v=202611291815/);
  assert.match(businesses, /דף הכנה לפגישה \(הדפסה\)/);
  assert.match(leads, /דף הכנה לפגישה \(הדפסה\)/);
  assert.match(businesses, /BSDMeetingPrep\.open/);
  assert.match(businesses, /openFromBusiness/);
  assert.match(leads, /openFromSeller/);
  const code = readFileSync("js/meetingPrepSheet.js", "utf8");
  assert.match(code, /document\.fonts\.ready/);
  assert.equal(/\.(update|insert|upsert|delete)\(/.test(code), false, "the sheet is read-only");
});

test("the printed sheet is a blank form: nothing entered for the card or at the meeting is printed (Baruch 29.11 17:55)", () => {
  const data = sheet.buildMeetingSheet({ business: kiosk, meetings: [], calls, now: NOW });
  const html = sheet.renderHtml(template, { ...data, blank: true });
  const { body, page1, page2 } = pages(html);
  assert.equal(html.includes("{{"), false);
  // opening details stay, once
  assert.equal((body.match(/המקום של ניר/g) || []).length, 1);
  assert.match(page1, /053-2745887/);
  // no figure, term or money row value
  ["כ-20 מ״ר", "11 שנים", "3 עובדים", "8:00 עד חצות", "500,000", "3,000", "35,000", "4,500", "800 ₪", "100,000", "רישיון עסק.", "סיבת המכירה", "26.11.2026"]
    .forEach(value => assert.equal(body.includes(value), false, value));
  assert.equal((page2.match(/<div class="known">/g) || []).length, 0);
  assert.equal((page2.match(/<div class="wl"><\/div>/g) || []).length, 18);
  assert.match(page1, /נתונים שמסר הבעלים/);
  assert.match(page1, /מהות השיחה/);
  assert.match(page1, /דף ריק למילוי בפגישה/);
  // the card buttons always print blank
  assert.match(readFileSync("js/meetingPrepSheet.js", "utf8"), /blank: true, logo_src: logoUrl\(\)/);
});
