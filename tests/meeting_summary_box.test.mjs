import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const box = require("../js/meetingSummaryBox.js");

// Shaped like the kiosk card notes on 29.11.2026: a call line, a pasted transcript without a separator,
// then the meeting paragraphs entered after the meeting.
const notes = [
  "26.11.2026: שוחחנו בטלפון, דובר על 3,000 ₪ + מע״מ ועמלה, תואמה פגישה ליום ראשון.",
  "",
  "פגישה עם ניר — היום, 29.11.2026, בשעה 15:00.",
  "",
  "תמלול שיחה 26.11",
  "תמלול מסודר של שיחת הטלפון.",
  "",
  "ניר: יש לי מחזור של 99 מיליון ₪.",
  "ברוך: אני יכול להבין אותך.",
  "",
  "ניר: כן.",
  "",
  "סיכום פגישה 29.11.2026 (מפי ברוך): קיוסק של כ-20 מ״ר. 3 עובדים, ובנוסף הבעלים.",
  "",
  "תוספת 29.11.2026: 60% מהמחזור הם סיגריות.",
  "",
  "הוצאות (מפי ניר, 29.11.2026): שכירות 4,500 ₪ ועוד מע״מ בחודש. ארנונה 800 ₪ בחודש.",
  "",
  "מחיר מבוקש (מפי ניר, 29.11.2026): 500,000 ₪ כולל מלאי.",
  "",
  "לעסק יש רישיון עסק, לפי ברוך, 29.11.2026."
].join("\n");

test("one box for the 29.11 meeting with every entered field and its label; transcript and the call note stay out", () => {
  const entries = box.entriesFor({ id: "b", notes }, []);
  assert.equal(entries.length, 1);
  const [entry] = entries;
  assert.equal(entry.date, "29.11.2026");
  assert.deepEqual(entry.fields.map(f => f.label), ["סיכום הפגישה", "תוספת", "הוצאות", "מחיר מבוקש", "הערה"]);
  assert.deepEqual(entry.fields.map(f => f.by), ["ברוך", "", "ניר", "ניר", "ברוך"]);
  assert.equal(entry.fields[2].value, "שכירות 4,500 ₪ ועוד מע״מ בחודש. ארנונה 800 ₪ בחודש.");
  assert.equal(entry.fields[4].value, "לעסק יש רישיון עסק.");
  const all = JSON.stringify(entries);
  assert.equal(all.includes("99 מיליון"), false);
  assert.equal(all.includes("שוחחנו בטלפון"), false);
});

test("the box is collapsed by default, titled «סיכום פגישה מתאריך», RTL, escaped", () => {
  const html = box.renderBoxes(box.entriesFor({ id: "b", notes: notes + "\n\nהערה 29.11.2026: <b>x</b>" }, []));
  assert.match(html, /<details class="bsd-ms"/);
  assert.equal(/<details[^>]*\sopen/.test(html), false);
  assert.match(html, /<summary>סיכום פגישה מתאריך 29\.11\.2026<span class="cnt">6 פרטים<\/span><\/summary>/);
  assert.match(html, /direction:rtl/);
  assert.match(html, /&lt;b&gt;x&lt;\/b&gt;/);
  assert.equal(box.renderBoxes(box.entriesFor({ id: "b", notes: "שיחה קצרה." }, [])), "");
});

test("each saved meeting row gets its own box with all its filled fields, newest first", () => {
  const meetings = [
    { id: "m1", meeting_date: "2026-11-20", meeting_type: "פגישה", start_time: "10:00:00", end_time: "11:00:00", location: "בעסק", summary_text: "סיכום א", decisions: "לשלוח הסכם", open_questions: "רווח נקי", requested_documents: "דוחות", next_action: "שיחה ביום ב׳", notes: "הערה" },
    { id: "m2", meeting_date: "2026-12-01", meeting_type: "שיחת טלפון", summary_text: "סיכום ב" },
    { id: "m3", meeting_date: "2026-12-02", summary_text: "נמחק", deleted_at: "2026-12-02T10:00:00Z" }
  ];
  const entries = box.entriesFor({ id: "b", notes: "" }, meetings);
  assert.deepEqual(entries.map(e => e.date), ["1.12.2026", "20.11.2026"]);
  assert.deepEqual(entries[1].fields.map(f => f.label), ["סוג פגישה", "שעה", "מקום", "סיכום הפגישה", "החלטות והמשך טיפול", "שאלות פתוחות", "מסמכים שהתבקשו", "הצעד הבא", "הערות"]);
  assert.equal(entries[1].fields[1].value, "10:00–11:00");
  const both = box.entriesFor({ id: "b", notes }, meetings);
  assert.equal(both.length, 3);
});

test("the business card mounts the boxes under the prep buttons, read-only, with this build", () => {
  const html = readFileSync("businesses.html", "utf8");
  const code = readFileSync("js/meetingSummaryBox.js", "utf8");
  assert.match(html, /<script src="js\/meetingSummaryBox\.js\?v=202611291815"><\/script>/);
  assert.ok(html.indexOf('id="bizMeetingSummaries"') > html.indexOf("דף הכנה לפגישה (הדפסה)"));
  assert.ok(html.indexOf('id="bizMeetingSummaries"') < html.indexOf('id="bizMeetingsList"'));
  assert.match(html, /loadBizMeetingSummaries\(bizId,/);
  assert.equal(/\.(update|insert|upsert|delete)\(/.test(code), false);
  assert.equal(JSON.parse(readFileSync("version.json", "utf8")).version, "202611291815");
  assert.match(html, /var PAGE_BUILD = '202611291815';/);
});
