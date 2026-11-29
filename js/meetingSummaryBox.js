// «סיכום פגישה מתאריך …» boxes under the meeting-prep buttons in the business card (Baruch, 29.11.2026 17:55).
// Read-only: shows what was entered for a meeting, collapsed by default, one box per saved entry.
// Sources: (1) saved meeting rows (match_meetings) of the card; (2) the card's meeting summary: when the executive
// summary (internal_business_summary) or the notes carry a dated «סיכום פגישה DD.MM.YYYY» heading, the executive summary
// is shown in full with its headings (fallback: the notes text); (3) older dated meeting paragraphs in the card notes,
// e.g. «סיכום פגישה 29.11.2026 (מפי ברוך): …», «הוצאות (מפי ניר, 29.11.2026): …», «…, לפי ברוך, 29.11.2026.».
// It never writes and never changes the card.
(function (root) {
  const D = "(\\d{1,2})\\.(\\d{1,2})\\.(20\\d{2})";
  const DATE = new RegExp(D);
  const BY = "(?:מפי|לפי)\\s+([^,()]{2,25})";
  // «תווית 29.11.2026 (מפי X): ערך» / «תווית 29.11.2026: ערך»
  const LABEL_DATE = new RegExp("^([^:\\n()]{2,40}?)\\s+" + D + "(?:\\s*\\(" + BY + "\\))?\\s*:\\s*([\\s\\S]+)$");
  // «תווית (מפי X, 29.11.2026): ערך»
  const LABEL_BY_DATE = new RegExp("^([^:\\n()]{2,40}?)\\s*\\(" + BY + ",\\s*" + D + "\\)\\s*:\\s*([\\s\\S]+)$");
  // «…, לפי ברוך, 29.11.2026.» anywhere in the paragraph
  const INLINE_BY_DATE = new RegExp(",?\\s*" + BY + ",\\s*" + D + "\\.?");

  function present(v) { return v == null ? "" : String(v).trim(); }
  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function dateKey(d, m, y) { return `${Number(d)}.${Number(m)}.${y}`; }
  function sortKey(label) { const [d, m, y] = label.split(".").map(Number); return y * 10000 + m * 100 + d; }
  function isoToLabel(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(present(iso));
    return m ? dateKey(m[3], m[2], m[1]) : "";
  }
  function cleanLabel(label) {
    const text = present(label).replace(/[–—-]\s*$/, "").trim();
    if (/^סיכום פגישה$/.test(text)) return "סיכום הפגישה";
    return text;
  }
  // A pasted call transcript starts at a «תמלול…» heading and runs while its paragraphs are «שם: …» lines;
  // it ends at a separator line or at the first paragraph that is not a speaker line.
  const SPEAKER = /^[^\s:\d()]{2,12}(?:\s[^\s:\d()]{2,12})?\s*:/;
  function stripTranscript(text) {
    const out = [];
    let inside = false;
    let blank = false;
    present(text).split(/\r?\n/).forEach(raw => {
      const line = raw.trim();
      if (/^(תמלול|תמליל)/.test(line)) { inside = true; blank = false; return; }
      if (inside) {
        if (!line) { blank = true; return; }
        if (/^[─━\-_=]{3,}/.test(line)) { inside = false; return; }
        if (blank && !SPEAKER.test(line)) { inside = false; out.push(""); }
        else { blank = false; return; }
      }
      out.push(raw);
    });
    return out.join("\n");
  }
  // Dated paragraphs of the notes -> [{date, label, by, value, meetingHint}]
  function noteItems(notes) {
    const items = [];
    stripTranscript(notes).split(/\n\s*\n/).map(p => p.trim()).filter(Boolean).forEach(paragraph => {
      let m = LABEL_BY_DATE.exec(paragraph);
      if (m) {
        items.push({ date: dateKey(m[3], m[4], m[5]), label: cleanLabel(m[1]), by: present(m[2]), value: present(m[6]) });
        return;
      }
      m = LABEL_DATE.exec(paragraph);
      if (m && !DATE.test(m[1])) {
        items.push({ date: dateKey(m[2], m[3], m[4]), label: cleanLabel(m[1]), by: present(m[5]), value: present(m[6]), meetingHint: /פגישה/.test(m[1]) });
        return;
      }
      m = INLINE_BY_DATE.exec(paragraph);
      if (m) {
        const value = present(paragraph.replace(m[0], m[0].trim().endsWith(".") ? "." : "")).replace(/\s+\./g, ".").replace(/\.\.+/g, ".");
        items.push({ date: dateKey(m[2], m[3], m[4]), label: "הערה", by: present(m[1]), value });
      }
    });
    return items;
  }

  const MEETING_FIELDS = [
    ["meeting_type", "סוג פגישה"], ["title", "כותרת"], ["start_time", "שעה"], ["location", "מקום"],
    ["summary_text", "סיכום הפגישה"], ["decisions", "החלטות והמשך טיפול"], ["open_questions", "שאלות פתוחות"],
    ["requested_documents", "מסמכים שהתבקשו"], ["next_action", "הצעד הבא"], ["suggested_status", "סטטוס מוצע"], ["notes", "הערות"]
  ];
  function meetingEntry(row) {
    const fields = [];
    MEETING_FIELDS.forEach(([key, label]) => {
      let value = present(row && row[key]);
      if (!value) return;
      if (key === "start_time") {
        value = value.slice(0, 5);
        const end = present(row.end_time).slice(0, 5);
        if (end) value += "–" + end;
      }
      fields.push({ label, value });
    });
    const date = isoToLabel(row && row.meeting_date) || isoToLabel(row && row.created_at);
    return { key: "meeting:" + (row && row.id), date, source: "meeting", fields };
  }

  // «סיכום פגישה 29.11.2026» at the start of a line. Only a card that has such a dated heading gets a summary box,
  // so an ordinary executive summary (no meeting yet) is never shown as a meeting.
  const MEETING_HEAD = new RegExp("^\\s*סיכום (?:ה)?פגישה(?: מתאריך| מיום| מ-)?\\s+" + D + "(.*)$");
  function headIn(text) {
    const lines = present(text).split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const m = MEETING_HEAD.exec(lines[i]);
      // «סיכום פגישה 29.11.2026 (מפי ברוך): …» is a labelled paragraph, handled by noteItems(); a heading has no «:»
      if (m && !/:/.test(m[4])) return { index: i, date: dateKey(m[1], m[2], m[3]), rest: present(m[4]).replace(/^[,.\s–—-]+/, "") };
    }
    return null;
  }
  function isTitle(line) {
    const t = present(line);
    return !!t && t.length <= 40 && !/[.:!?,;]$/.test(t) && !/:\s/.test(t) && !/^[•\-–*·]/.test(t);
  }
  // Text -> blocks [{heading, lines:[{label, value} | {text}]}], keeping every line and heading as written.
  function blocksFrom(text, skipLine) {
    const blocks = [];
    let current = null;
    let blank = true;
    present(text).split(/\r?\n/).forEach((raw, index) => {
      if (index === skipLine) return;
      const line = raw.trim();
      if (!line) { blank = true; return; }
      if (blank && isTitle(line)) {
        current = { heading: line, lines: [] };
        blocks.push(current);
        blank = false;
        return;
      }
      if (!current || (blank && current.lines.length)) { current = { heading: "", lines: [] }; blocks.push(current); }
      const clean = line.replace(/^[•\-–*·]\s*/, "");
      const m = /^([^:]{2,30}):\s+(.+)$/.exec(clean);
      current.lines.push(m && !DATE.test(m[1]) ? { label: m[1].trim(), value: m[2].trim() } : { text: clean });
      blank = false;
    });
    return blocks.filter(b => b.heading || b.lines.length);
  }
  function summaryEntry(biz) {
    const summary = present(biz && biz.internal_business_summary);
    const notes = present(biz && biz.notes);
    const inSummary = headIn(summary);
    const inNotes = headIn(notes);
    const head = inSummary || inNotes;
    if (!head) return null;
    const useSummary = !!summary && (!!inSummary || !!inNotes);
    const source = useSummary ? summary : notes;
    const own = useSummary ? inSummary : inNotes;
    const blocks = blocksFrom(source, own ? own.index : -1);
    if (own && own.rest) blocks.unshift({ heading: "", lines: [{ text: own.rest }] });
    if (!blocks.length) return null;
    return { key: "summary:" + head.date, date: head.date, source: "summary", blocks };
  }

  // One entry per saved meeting row, one for the card's dated meeting summary, plus older dated note paragraphs.
  function entriesFor(biz, meetings) {
    const rows = (meetings || []).filter(m => m && !m.deleted_at);
    const entries = rows.map(meetingEntry).filter(e => e.fields.length && e.date);
    const summary = summaryEntry(biz);
    if (summary) entries.push(summary);
    const items = noteItems(biz && biz.notes);
    const meetingDates = new Set(rows.map(r => isoToLabel(r.meeting_date)).filter(Boolean));
    items.forEach(item => { if (item.meetingHint) meetingDates.add(item.date); });
    meetingDates.forEach(date => {
      if (summary && summary.date === date) return; // the summary box already covers this meeting
      const fields = items.filter(item => item.date === date).map(item => ({ label: item.label, value: item.value, by: item.by }));
      if (fields.length) entries.push({ key: "notes:" + date, date, source: "notes", fields });
    });
    const rank = e => (e.source === "summary" ? 0 : e.source === "notes" ? 1 : 2);
    return entries.sort((a, b) => sortKey(b.date) - sortKey(a.date) || rank(a) - rank(b));
  }

  const STYLE = `<style id="bsdMeetingSummaryStyle">
    .bsd-ms{border:1.5px solid #c9b27a;border-radius:10px;background:#fffdf7;margin:8px 0;direction:rtl;text-align:right}
    .bsd-ms>summary{cursor:pointer;list-style:none;padding:8px 12px;font-weight:800;color:#0e1b34;display:flex;align-items:center;gap:8px;font-size:.92rem}
    .bsd-ms>summary::-webkit-details-marker{display:none}
    .bsd-ms>summary:before{content:"◀";font-size:.7rem;color:#a07d2c;transition:transform .15s}
    .bsd-ms[open]>summary:before{transform:rotate(-90deg)}
    .bsd-ms .cnt{font-weight:500;color:#8a8368;font-size:.78rem;margin-right:auto}
    .bsd-ms dl{display:grid;grid-template-columns:max-content 1fr;gap:3px 10px;margin:0;padding:4px 12px 10px;font-size:.84rem;line-height:1.45}
    .bsd-ms dt{font-weight:700;color:#1e3a8a;white-space:nowrap}
    .bsd-ms dd{margin:0;white-space:pre-wrap;color:#17243a}
    .bsd-ms .by{color:#8a8368;font-weight:400;font-size:.76rem}
    .bsd-ms .sum{padding:2px 12px 10px;font-size:.84rem;line-height:1.5;color:#17243a}
    .bsd-ms .sum .h{font-weight:800;color:#0e1b34;margin:6px 0 1px;border-right:3px solid #c9b27a;padding-right:6px}
    .bsd-ms .sum p{margin:0 0 1px;white-space:pre-wrap}
    .bsd-ms .sum b{color:#1e3a8a}
    @media (max-width:600px){.bsd-ms dl{grid-template-columns:1fr}.bsd-ms dt{margin-top:4px}}
  </style>`;
  function renderBoxes(entries) {
    if (!entries || !entries.length) return "";
    const body = entry => entry.blocks
      ? `<div class="sum">${entry.blocks.map(b => (b.heading ? `<div class="h">${esc(b.heading)}</div>` : "")
          + b.lines.map(l => l.label ? `<p><b>${esc(l.label)}:</b> ${esc(l.value)}</p>` : `<p>${esc(l.text)}</p>`).join("")).join("")}</div>`
      : `<dl>${entry.fields.map(f => `<dt>${esc(f.label)}${f.by ? ` <span class="by">(מפי ${esc(f.by)})</span>` : ""}</dt><dd>${esc(f.value)}</dd>`).join("")}</dl>`;
    const count = entry => entry.blocks
      ? `${entry.blocks.filter(b => b.heading).length || entry.blocks.length} נושאים`
      : `${entry.fields.length} פרטים`;
    return STYLE + entries.map(entry => `<details class="bsd-ms" data-entry="${esc(entry.key)}">
  <summary>סיכום פגישה מתאריך ${esc(entry.date)}<span class="cnt">${count(entry)}</span></summary>
  ${body(entry)}
</details>`).join("\n");
  }
  function mount(box, biz, meetings) {
    if (!box) return;
    box.innerHTML = renderBoxes(entriesFor(biz, meetings));
  }

  const api = { entriesFor, noteItems, summaryEntry, blocksFrom, renderBoxes, mount };
  root.BSDMeetingSummary = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
