// Printable two-page meeting-prep sheet (business card / seller card). Read-only: it never writes and never sends.
// 29.11.2026 rebuild (Baruch): page 1 = opening details once, a table of every figure the owner gave,
// a boxed «מהות השיחה» (what was said, terms, call date) and short market research with review links.
// Page 2 = financial worksheet rows (filled from the card when known, blank lines otherwise) + free lines.
// Everything comes from the card text and fields; nothing is invented. No codes, ids or field names are printed.
// 29.11.2026 18:11 (Baruch): the printout is prefilled again with every detail already known from the card fields,
// the card summaries and the seller's call notes; an unknown field stays empty with handwriting lines. Each value
// keeps the place it came from (data.sources, not printed) so it can be checked.
(function (root) {
  const TEMPLATE_VERSION = "202612230715";
  const SKIP_SECTION = /לברר|לבירור|לא אומת|לסייג|שאלות|משימות|מה חסר|חסר לנו|פתוחים/;
  const STAFF_SPEAKERS = ["ברוך", "יוסי", "אלדד", "רומן", "דנה", "אדם", "נציג", "מתווך", "סוכן"];
  const META = /קריאה בלבד|לא נשלח|לא נוצר|לא נפתח|נרשם על סמך|שעון ישראל|תועד מ|מפי ברוך|הנתונים נמסרו על ידי|הכרטיס|התמלול|הוקלט/;
  const TECH = /[A-Za-z]+_[A-Za-z_]+|\bBSD-[A-Z]|\bCRM\b|\bid\b|uuid|https?:\/\/|\bnull\b|\bundefined\b/i;

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[character]));
  }
  function present(value) {
    if (value == null) return "";
    return String(value).trim();
  }
  function money(value) {
    if (value == null || value === "") return "";
    const number = Number(value);
    if (!Number.isFinite(number) || number === 0) return "";
    return number.toLocaleString("en-US") + " ₪";
  }
  function phoneLabel(value) {
    let digits = String(value || "").replace(/\D/g, "");
    if (digits.startsWith("972")) digits = "0" + digits.slice(3);
    if (/^05\d{8}$/.test(digits)) return digits.slice(0, 3) + "-" + digits.slice(3);
    if (/^0[2-489]\d{7}$/.test(digits)) return digits.slice(0, 2) + "-" + digits.slice(2);
    if (/^07\d{8}$/.test(digits)) return digits.slice(0, 3) + "-" + digits.slice(3);
    return present(value);
  }
  function dateHe(iso) {
    const text = present(iso);
    if (!text) return "";
    const date = new Date(text.length <= 10 ? text + "T12:00:00" : text);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleDateString("he-IL", { day: "numeric", month: "numeric", year: "numeric", timeZone: "Asia/Jerusalem" });
  }

  // ---------- sentence tools (kept from the 15.11 sheet: never cut a word or a company number) ----------
  const ABBREV_BEFORE_DOT = /(?:ח\.פ|ע\.מ|ע\.ר|מס|רח|וכו['׳]?|בע["״']מ)$/;
  function isSentenceDot(source, dotIndex) {
    if (source[dotIndex] !== ".") return false;
    const prev = dotIndex > 0 ? source[dotIndex - 1] : "";
    if (/[0-9]/.test(prev)) {
      const after = source[dotIndex + 1];
      if (after == null || /\s/.test(after)) {
        // "... 9.5 מיליון ₪." ends a sentence; "9.5" does not
      } else return false;
    }
    let next = dotIndex + 1;
    if (next >= source.length) return true;
    if (!/\s/.test(source[next])) return false;
    while (next < source.length && /\s/.test(source[next])) next++;
    if (next >= source.length) return true;
    if (/[0-9]/.test(prev) && /[0-9]/.test(source[next])) return false;
    if (ABBREV_BEFORE_DOT.test(source.slice(0, dotIndex))) return false;
    if (dotIndex > 0 && /\p{L}/u.test(prev) && (dotIndex === 1 || !/\p{L}/u.test(source[dotIndex - 2]))) return false;
    return true;
  }
  function splitSentences(text) {
    const source = present(text).replace(/\s+/g, " ");
    const parts = [];
    let start = 0;
    for (let i = 0; i < source.length; i++) {
      if (!isSentenceDot(source, i)) continue;
      const piece = present(source.slice(start, i + 1));
      if (piece) parts.push(piece);
      start = i + 1;
    }
    const tail = present(source.slice(start));
    if (tail) parts.push(tail);
    return parts;
  }
  function clipAtBoundary(text, max) {
    const source = present(text).replace(/\s+/g, " ");
    if (!source || source.length <= max) return source;
    const window = source.slice(0, max + 1);
    let sentenceAt = -1;
    for (let i = 0; i < window.length; i++) if (i <= max && isSentenceDot(source, i)) sentenceAt = i;
    const wordAt = window.lastIndexOf(" ");
    let cut = -1;
    if (sentenceAt >= Math.floor(max * 0.4)) cut = sentenceAt + 1;
    else if (wordAt > 0) cut = wordAt;
    if (cut < 1) return source;
    return source.slice(0, cut).trim().replace(/[,;:–—-]+$/, "") + "…";
  }

  // ---------- reading the card text ----------
  function stripTranscript(text) {
    const lines = present(text).split(/\r?\n/);
    const out = [];
    let inTranscript = false;
    for (const raw of lines) {
      const line = raw.trim();
      if (/^(תמלול|תמליל)/.test(line)) { inTranscript = true; continue; }
      if (inTranscript && /^[─━\-_=]{3,}/.test(line)) { inTranscript = false; out.push(raw); continue; }
      if (inTranscript) continue;
      out.push(raw);
    }
    return out.join("\n");
  }
  function isSpeakerLine(line, ownerFirst) {
    const m = /^([^\s:•\-–]{2,12}(?:\s[^\s:]{2,12})?)\s*:\s/.exec(line);
    if (!m) return false;
    const who = m[1];
    if (ownerFirst && who === ownerFirst) return true;
    return STAFF_SPEAKERS.includes(who);
  }
  function isHeading(line) {
    const text = line.replace(/:$/, "").trim();
    if (!text || text.length > 45) return false;
    if (/^[•\-–*·]/.test(line)) return false;
    if (/[.!?]$/.test(line)) return false;
    if (/,/.test(text) && text.length > 25) return false;
    if (/\d{2,}/.test(text) && !/^\D*\d{1,2}\.\d{1,2}/.test(text)) return false;
    return /:$/.test(line) || !/:/.test(line);
  }
  // Text -> units {section, label, body, sentences, rank}
  function unitsFrom(text, rank, ownerFirst) {
    const units = [];
    let section = "";
    let blankBefore = true;
    let para = 0;
    stripTranscript(text).split(/\r?\n/).forEach(raw => {
      const line = raw.trim();
      if (!line) { if (!blankBefore) para++; blankBefore = true; return; }
      // a section heading covers its own block; after a blank line only bullets stay under it
      if (blankBefore && !/^[•\-–*·]/.test(line)) section = "";
      if (/^[─━_=]{3,}$/.test(line)) { section = ""; blankBefore = true; return; }
      if (isSpeakerLine(line, ownerFirst)) { blankBefore = false; return; }
      if (isHeading(line) && (blankBefore || /:$/.test(line))) {
        section = line.replace(/:$/, "").trim();
        blankBefore = false;
        return;
      }
      blankBefore = false;
      const clean = line.replace(/^[•\-–*·]\s*/, "").trim();
      const labelMatch = /^([^:]{2,30}):\s+(.+)$/.exec(clean);
      const label = labelMatch && !/\d{1,2}\.\d{1,2}\.\d{2,4}/.test(labelMatch[1]) ? labelMatch[1].trim() : "";
      const body = label ? labelMatch[2].trim() : clean;
      units.push({ section, label, body, line: clean, sentences: splitSentences(body), rank, para, src: "" });
    });
    return units;
  }
  function allowedSentence(unit, sentence) {
    if (TECH.test(sentence) || META.test(sentence)) return false;
    if (/\?/.test(sentence)) return false;
    if (/לא נמסר|לא ידוע|לא חושב|אין נתון/.test(sentence)) return false;
    if (SKIP_SECTION.test(unit.section) || SKIP_SECTION.test(unit.label)) {
      return /נמסר ש|נאמר ש|לדבריו/.test(sentence) && !/לברר|לבירור|צריך ל|לדייק/.test(sentence);
    }
    if (/^(לברר|לבירור|לשאול|לבדוק)/.test(sentence)) return false;
    return true;
  }

  function collectSources(ctx) {
    const { biz, lead, meetings, calls } = ctx;
    const ownerFirst = present((biz && biz.owner_name) || (lead && lead.full_name)).split(/\s+/)[0] || "";
    const texts = [];
    const tag = (list, src) => list.map(unit => Object.assign(unit, { src }));
    const add = (text, rank, src) => { if (present(text)) texts.push(...tag(unitsFrom(text, rank, ownerFirst), src)); };
    add(biz && biz.internal_business_summary, 1, "סיכום המנהלים בכרטיס");
    add(biz && biz.short_description, 2, "התיאור הקצר בכרטיס");
    add(lead && lead.meeting_summary, 3, "סיכום הפגישה בכרטיס המוכר");
    add(lead && lead.intake_conversation_summary, 3, "סיכום שיחת הקליטה");
    (meetings || []).slice().reverse().forEach(m => add(m && m.summary_text, 3, "פגישה שנשמרה" + (m && m.meeting_date ? " " + dateHe(m.meeting_date) : "")));
    (calls || []).forEach(c => {
      const when = c && c.started_at ? " " + dateHe(c.started_at) : "";
      add(c && c.ai_gist, 4, "סיכום שיחת טלפון" + when);
      add(c && c.ai_body, 4, "סיכום שיחת טלפון" + when);
    });
    // notes are appended over time: newest paragraphs last, so read them newest-first.
    // The business notes come first; the seller's notes (call summary written before the meeting) are read too,
    // ranked just below, so a call detail fills a field only when the newer card text does not have it.
    const bizNotes = present(biz && biz.notes);
    const leadNotes = present(lead && lead.notes);
    if (bizNotes) texts.push(...tag(unitsFrom(bizNotes, 5, ownerFirst).sort((a, b) => b.para - a.para), "הערות כרטיס העסק"));
    if (leadNotes && leadNotes !== bizNotes) texts.push(...tag(unitsFrom(leadNotes, 5.5, ownerFirst).sort((a, b) => b.para - a.para), "הערות כרטיס המוכר (סיכום השיחה)"));
    add(biz && biz.pre_research, 6, "מחקר מקדים בכרטיס");
    return { units: texts, ownerFirst };
  }

  function numbersOf(text) {
    return (String(text).match(/\d[\d,.]*/g) || []).map(n => n.replace(/[,.]$/, "").replace(/,/g, ""));
  }
  function words(text) {
    return new Set(String(text).replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(w => w.length > 1).map(w => w.replace(/^[והבלמש](?=\p{L}{3})/u, "")));
  }
  function similar(a, b) {
    const x = words(a);
    const y = words(b);
    if (!x.size || !y.size) return false;
    let common = 0;
    x.forEach(w => { if (y.has(w)) common++; });
    if (common / Math.min(x.size, y.size) < 0.6) return false;
    const na = numbersOf(a);
    const nb = numbersOf(b);
    if (!na.length && !nb.length) return true;
    const shared = na.filter(n => nb.includes(n)).length;
    return shared >= Math.ceil(Math.max(na.length, nb.length) / 2);
  }
  function keepLabel(rule, label) { return typeof rule.keepLabel === "function" ? rule.keepLabel(label || "") : !!rule.keepLabel; }
  function find(units, rule) {
    const hits = [];
    units.forEach((unit, unitIndex) => {
      const labelHit = rule.label && unit.label && rule.label.test(unit.label) && !(rule.notLabel && rule.notLabel.test(unit.label));
      const sectionHit = rule.section && unit.section && rule.section.test(unit.section);
      if (labelHit || (sectionHit && unit.label && !(rule.notLabel && rule.notLabel.test(unit.label)))) {
        const text = keepLabel(rule, unit.label) || sectionHit && !labelHit ? unit.label + ": " + unit.body : unit.body;
        if (!allowedSentence(unit, unit.body)) return;
        if (rule.digit && !/\d/.test(unit.body)) return;
        if (rule.not && rule.not.test(unit.body)) return;
        hits.push({ text, src: unit.src, score: 10 - unit.rank + (rule.score ? rule.score(unit.body) : 0), order: unitIndex });
        return;
      }
      if (!rule.text) return;
      unit.sentences.forEach((sentence, si) => {
        if (!rule.text.test(sentence)) return;
        if (rule.not && rule.not.test(sentence)) return;
        if (rule.digit && !/\d/.test(sentence)) return;
        if (!allowedSentence(unit, sentence)) return;
        let text = sentence;
        const lead = /^([^:]{2,30}):\s+(.+)$/.exec(text);
        if (lead && rule.label && rule.label.test(lead[1]) && !keepLabel(rule, lead[1])) text = lead[2];
        if (rule.follow) {
          const next = unit.sentences[si + 1];
          if (next && rule.follow.test(next) && !(rule.not && rule.not.test(next))) text += " " + next;
        }
        hits.push({ text, src: unit.src, score: 5 - unit.rank + (rule.score ? rule.score(sentence) : 0), order: unitIndex * 100 + si });
      });
    });
    hits.sort((a, b) => b.score - a.score || a.order - b.order);
    const picked = [];
    const seenNumbers = [];
    for (const hit of hits) {
      if (picked.length >= (rule.max || 1)) break;
      const nums = numbersOf(hit.text);
      const dup = picked.some(p => p.text === hit.text || similar(p.text, hit.text))
        || (nums.length && seenNumbers.some(set => nums.every(n => set.includes(n))));
      if (dup) continue;
      picked.push(hit);
      seenNumbers.push(nums);
    }
    return picked.map(p => ({ text: clipAtBoundary(rule.tidy ? rule.tidy(p.text) : p.text, rule.clip || 150), src: p.src }));
  }

  function findTexts(units, rule) { return find(units, rule).map(hit => hit.text); }

  const P1_RULES = [
    { key: "location", title: "מיקום", label: /^מיקום/, text: /מיקום|הולכי רגל|תנועת|קרבה ל|ליד ה|צמוד ל|פינת/, not: /פגישה|תואמה/, clip: 120,
      score: s => (/מיקום|הולכי רגל/.test(s) ? 3 : 0) },
    { key: "area", title: "שטח", label: /^שטח/, text: /(?:מ״ר|מ"ר|מ׳ר|מטר)/, digit: true, clip: 60,
      tidy: s => { const m = /(?:כ-?|כ־|בערך\s)?\d[\d,.]*\s*(?:מ״ר|מ"ר|מ׳ר|מטר(?:\sרבוע)?)/.exec(s); return m ? m[0] : s; } },
    { key: "employees", title: "עובדים", label: /^(עובדים|מספר עובדים|צוות)/, text: /\d+\s*עובדים/, digit: true, clip: 80,
      tidy: s => { const m = /\d+\s*עובדים(?:,?\s*ו?בנוסף\s[^.,;]+|\s*\+\s*[^.,;]+)?/.exec(s); return m ? m[0] : s; } },
    { key: "hours", title: "שעות פעילות", label: /^שעות/, text: /שעות (?:ה)?פעילות|פתוח (?:מ|ב|עד|כל)|\d{1,2}:\d{2}\s*(?:עד|–|-)/, not: /פגישה|תואמה|שיחה/,
      follow: /שישי|שבת|חג|נפתח|סגור/, clip: 140,
      tidy: s => s.replace(/^שעות (?:ה)?פעילות (?:הן|הם|:)?\s*/, "") },
    { key: "products", title: "מוצרים ושירותים", label: /^(מוצרים|מה נמכר)/, text: /נמכרים|מוצרי |מגוון מוצרים|תפריט|שירותי /, not: /למכירה|מוכר את|שאר המוצרים|מחזור|רווח/, clip: 140 },
    { key: "extras", title: "עוד בעסק", label: /^(מאפיינים|יתרונות)/, text: /Wolt|וולט|משלוחים|מקומות ישיבה|פינת ישיבה|חניה/, clip: 130 }
  ];
  const P2_RULES = [
    // the business's own profit only; a single product line's profit (e.g. «רווח הלוטו») goes to income sources
    { key: "profit", title: "רווח", label: /^(?:ה?רווח(?: (?:נקי|תפעולי|שנתי|חודשי|לפני\s.+|אחרי\s.+|הנקי|העסק))?)$/, text: /רווח (?:נקי|תפעולי|שנתי|חודשי|לפני|אחרי)|הרווח הנקי/, max: 2, keepLabel: true, clip: 160,
      score: s => (/\d/.test(s) ? 3 : 0) + (/חודש/.test(s) && /שנה/.test(s) ? 1 : 0) },
    { key: "turnover", title: "מחזור שנתי / חודשי", label: /^מחזור/, text: /מחזור (?:שנתי|חודשי|של)|מחזור כולל/, not: /לוטו|סיגריות|שאר המוצרים/, digit: true, clip: 160,
      score: s => (/חודש/.test(s) && /שנה/.test(s) ? 4 : 0) + (/שנתי כולל/.test(s) ? 2 : 0) },
    { key: "income", title: "מקורות הכנסה", label: /^(לוטו|סיגריות|שאר המוצרים|מכירות|הכנסה|הכנסות מ|שירותים|משלוחים|קפה|אוכל|מזון|רווח (?:ה|מ)(?!נקי|תפעולי))/, section: /הכנסות|מקורות הכנסה/,
      notLabel: /^(מחזור|סך הכול)/, text: /(?:בלי|ללא) (?:ה)?לוטו|^רווח (?:ה|מ)(?!נקי|תפעולי)/, follow: /^מתוך /, digit: true, max: 4, keepLabel: true, clip: 140 },
    { key: "lease", title: "חוזה שכירות ולכמה זמן", label: /^(חוזה|חוזה שכירות)/, text: /חוז(?:ה|ים)|אופציה|שנות שכירות/, not: /הסכם תיווך|הסכם עם|אין הסכם/, clip: 150 },
    { key: "rent", title: "שכירות", label: /^(שכירות|שכר דירה|דמי שכירות)/, text: /שכירות|שכר דירה/, not: /חוזה/, digit: true, clip: 140 },
    { key: "arnona", title: "ארנונה", label: /^ארנונה/, text: /ארנונה/, digit: true, clip: 120 },
    { key: "salaries", title: "משכורות", label: /^(משכורות|שכר עובדים|שכר)(?:\s|$)/, text: /משכורות|שכר עובדים/, digit: true, clip: 150,
      keepLabel: label => !/^(משכורות|שכר עובדים|שכר)$/.test(label.trim()) },
    { key: "expenses", title: "הוצאות נוספות", label: /^(חשמל|מים|ביטוח|הוצאות|סך הכול|סה״כ|הוצאות קבועות|הנהלת חשבונות)/, section: /הוצאות/,
      notLabel: /^(שכירות|ארנונה|משכורות|שכר)/, text: /חשמל|הוצאות קבועות|הנהלת חשבונות|ביטוח/, not: /משכורות|שכר עובדים/, digit: true, max: 3, keepLabel: true, clip: 150 },
    { key: "inventory", title: "מלאי ועלותו", label: /^מלאי/, text: /מלאי/, digit: true, clip: 110,
      tidy: s => { const m = /מלאי (?:בשווי|של|מוערך)[^.;]*?\d[\d,.]*\s*(?:אלף\s|מיליון\s)?₪/.exec(s); return m ? m[0] : s; },
      score: s => (/שווי המלאי|מלאי (?:של|בשווי|מוערך)/.test(s) ? 3 : 0) },
    { key: "license", title: "תנאי רישיון עסק", label: /^(רישיון|רשיון)/, text: /רישיון עסק|רשיון עסק|רישוי/, clip: 120,
      tidy: s => { const m = /(?:יש|קיים|עם) רישיון עסק(?: (?:לצמיתות|בתוקף[^,.;]*|ל-?\d[^,.;]*))?/.exec(s); return m ? m[0].replace(/^עם /, "יש ") : s; },
      score: s => (/יש רישיון|רישיון עסק לצמיתות|בתוקף/.test(s) ? 2 : 0) }
  ];

  function marketFrom(biz, units) {
    const lines = [];
    const reviews = [];
    const links = [];
    const brief = present(biz && biz.market_research_brief);
    const rev = present(biz && biz.market_reviews);
    const pushLink = (name, url) => {
      if (!url || links.some(l => l.url === url)) return;
      let host = "";
      try { host = new URL(url).hostname.replace(/^www\./, ""); } catch (_e) { return; }
      links.push({ name: present(name) || host, host, url });
    };
    const scanLinks = text => {
      String(text || "").split(/\n/).forEach(line => {
        const re = /([^\s;:,()•]+(?:\s[^\s;:,()•]+)?)?\s*(https?:\/\/[^\s;)]+)/g;
        let m;
        while ((m = re.exec(line))) {
          const name = present(m[1]).replace(/^(מקורות|מקור|קישור)$/, "");
          pushLink(/[a-z]/i.test(name) || /[\u0590-\u05FF]/.test(name) ? name : "", m[2].replace(/[.,]+$/, ""));
        }
      });
    };
    const noUrl = s => present(s.replace(/https?:\/\/\S+/g, "").replace(/\(\s*\)|\s+([,.;])/g, "$1").replace(/[;:,\s]+$/, ""));
    if (brief) splitSentences(brief).forEach(s => { const t = noUrl(s); if (t) lines.push(t); });
    if (rev) rev.split(/\n+/).forEach(s => { const t = noUrl(s.replace(/^[•\-–*·]\s*/, "")); if (t) reviews.push(t); });
    scanLinks(brief); scanLinks(rev); scanLinks(biz && biz.pre_research); scanLinks(stripTranscript(biz && biz.notes));
    if (!brief) {
      units.filter(u => u.rank >= 5).forEach(u => {
        const market = /מחירי שוק|חקר שוק|השוואה|עסקאות דומות|מתחרים/.test(u.section) || /^(חקר שוק|מחירי שוק)/.test(u.label);
        if (!market || /^(מקורות|מקור)$/.test(u.label)) return;
        const text = noUrl(u.label && /^(חקר שוק|מחירי שוק)/.test(u.label) ? u.body : u.line) + (/:$/.test(u.line) ? ":" : "");
        if (text && !TECH.test(text)) lines.push(text);
      });
      units.filter(u => u.rank >= 5).forEach(u => {
        if (/פרסם|מודעה/.test(u.line) && /₪/.test(u.line) && !SKIP_SECTION.test(u.section)) {
          const t = noUrl(u.line);
          if (t && !TECH.test(t)) lines.unshift(t);
        }
      });
    }
    if (!rev) {
      units.forEach(u => {
        if (/ביקורות|דירוג|כוכבים|גוגל מפות|Google/.test(u.line) && !/^\s*$/.test(u.line)) {
          const t = noUrl(u.line);
          if (t && !TECH.test(t) && !reviews.includes(t)) reviews.push(t);
        }
      });
    }
    const uniq = [];
    const seen = [];
    lines.forEach(line => {
      const nums = numbersOf(line).filter(n => n.length > 1);
      if (uniq.includes(line)) return;
      if (nums.length && seen.some(set => nums.every(n => set.includes(n)))) return;
      uniq.push(line);
      seen.push(nums);
    });
    return {
      lines: uniq.slice(0, 5).map(l => clipAtBoundary(l, 170)),
      reviews: reviews.slice(0, 2).map(l => clipAtBoundary(l, 150)),
      links: links.slice(0, 4)
    };
  }

  function contactDates(ctx, units) {
    const out = [];
    const add = (kind, date) => {
      if (!date) return;
      if (!out.some(o => o.kind === kind && o.date === date)) out.push({ kind, date });
    };
    (ctx.calls || []).forEach(c => add("שיחת טלפון", dateHe(c && c.started_at)));
    (ctx.meetings || []).forEach(m => {
      if (!m || !m.meeting_date) return;
      add("פגישה", dateHe(m.meeting_date));
    });
    const notes = stripTranscript([present(ctx.biz && ctx.biz.notes), present(ctx.lead && ctx.lead.notes)].filter(Boolean).join("\n"));
    notes.split(/\n/).forEach(line => {
      const m = /(\d{1,2})\.(\d{1,2})\.(20\d{2})/.exec(line);
      if (!m) return;
      const date = `${Number(m[1])}.${Number(m[2])}.${m[3]}`;
      if (/שוחחנו|שיחה (?:טלפונית|נכנסת|יוצאת)|שיחת טלפון|בטלפון/.test(line)) add("שיחת טלפון", date);
      else if (/פגישה/.test(line) && !/תואמה|נקבעה|תתקיים/.test(line)) add("פגישה", date);
    });
    const key = d => { const [dd, mm, yy] = d.date.split(".").map(Number); return yy * 10000 + mm * 100 + dd; };
    return out.sort((a, b) => key(a) - key(b)).slice(-4);
  }

  function termsFrom(biz, units) {
    const hits = [];
    units.forEach((unit, unitIndex) => {
      unit.sentences.forEach(sentence => {
        if (!/עמלה|דמי פתיחה|פתיחת תיק|בקיזוז|מקדמה|ריטיינר/.test(sentence)) return;
        if (!allowedSentence(unit, sentence)) return;
        let score = 6 - unit.rank;
        if (/%/.test(sentence)) score += 3;
        if (/₪/.test(sentence)) score += 2;
        if (/סוכם|נאמר|דובר/.test(sentence)) score += 1;
        if (/סוכם|בקיזוז/.test(sentence + " " + unit.label)) score += 2;
        if (/תואמה|נקבעה|פגישה/.test(sentence)) score -= 2;
        if (/לא נמסר|לא ידוע/.test(sentence)) score -= 4;
        const text = unit.label && unit.sentences[0] === sentence && !SKIP_SECTION.test(unit.label) ? unit.label + ": " + sentence : sentence;
        hits.push({ text, score, order: unitIndex });
      });
    });
    hits.sort((a, b) => b.score - a.score || a.order - b.order);
    const picked = [];
    const sets = [];
    for (const hit of hits) {
      if (picked.length >= 2) break;
      const nums = numbersOf(hit.text);
      if (picked.includes(hit.text) || (nums.length && sets.some(s => nums.every(n => s.includes(n))))) continue;
      picked.push(hit.text);
      sets.push(nums);
    }
    const agreement = present(biz && biz.agreement_status);
    const out = picked.map(t => clipAtBoundary(t, 170));
    if (agreement && !out.some(t => t.includes(agreement))) out.push("מצב ההסכם: " + agreement + ".");
    return out;
  }

  function discussedFrom(ctx, units) {
    const out = [];
    const reason = present(ctx.biz && ctx.biz.sale_reason) || present(ctx.lead && ctx.lead.sale_reason);
    if (reason && !TECH.test(reason)) out.push("סיבת המכירה: " + clipAtBoundary(reason, 170));
    const extra = findTexts(units, {
      text: /רק את|בלבד|בשלב הזה|מעוניין למכור|רוצה למכור|פעימה|גמיש|מכירה מהירה/,
      not: /עמלה|דמי פתיחה|₪ \+ מע״מ/, clip: 150, max: 6
    });
    extra.forEach(t => {
      if (t.length < 25 || out.length >= 3) return;
      const head = t.replace(/…$/, "").slice(0, 25);
      if (!out.some(o => o.includes(head) || similar(o, t))) out.push(t);
    });
    return out.slice(0, 3);
  }

  function nextMeeting(meetings, now) {
    const today = (now || new Date()).toISOString().slice(0, 10);
    return (meetings || [])
      .filter(item => item && !item.deleted_at && String(item.meeting_date || "") >= today)
      .sort((a, b) => String(a.meeting_date).localeCompare(String(b.meeting_date)) || String(a.start_time || "").localeCompare(String(b.start_time || "")))[0] || null;
  }
  function findLinkedBusiness(lead, businesses) {
    const list = businesses || [];
    if (!lead) return null;
    const live = item => item && item.is_archived !== true;
    return list.find(item => live(item) && item.id === lead.id)
      || (lead.business_id && list.find(item => live(item) && item.id === lead.business_id))
      || list.find(item => live(item) && item.seller_id === lead.id)
      || null;
  }
  function addressOf(record, lead) {
    const address = present(record && record.address);
    const city = present(record && record.city);
    if (address) return city && !address.includes(city) ? `${address}, ${city}` : address;
    if (city) return city;
    const la = present(lead && (lead.business_address || lead.address));
    const lc = present(lead && (lead.business_city || lead.city));
    if (la) return lc && !la.includes(lc) ? `${la}, ${lc}` : la;
    return lc;
  }

  function buildMeetingSheet({ business, lead, meetings, calls, now, logoSrc }) {
    const biz = business || null;
    const seller = lead || null;
    const ctx = { biz, lead: seller, meetings: meetings || [], calls: calls || [] };
    const { units } = collectSources(ctx);
    const upcoming = nextMeeting(meetings, now);
    const sources = {};
    const note = (label, src) => { if (src) sources[label] = src; };
    const pickField = pairs => { for (const [value, src] of pairs) if (present(value)) return { value: present(value), src }; return { value: "", src: "" }; };
    const nameHit = pickField([
      [biz && biz.internal_name, "כרטיס העסק: שם העסק"], [biz && biz.legal_name, "כרטיס העסק: שם רשום"],
      [seller && seller.business_name, "כרטיס המוכר: שם העסק"], [seller && seller.company, "כרטיס המוכר: חברה"],
      [seller && seller.lead_business_label, "כרטיס המוכר: תווית העסק"]]);
    const personHit = pickField([
      [biz && biz.owner_name, "כרטיס העסק: שם הבעלים"], [seller && seller.full_name, "כרטיס המוכר: שם מלא"],
      [[present(seller && seller.first_name), present(seller && seller.last_name)].filter(Boolean).join(" "), "כרטיס המוכר: שם"]]);
    const phoneHit = pickField([[biz && biz.owner_phone, "כרטיס העסק: טלפון הבעלים"], [seller && seller.phone, "כרטיס המוכר: טלפון"]]);
    const name = nameHit.value;
    const person = personHit.value;
    const phone = phoneLabel(phoneHit.value);
    const address = addressOf(biz, seller);
    note("שם העסק", nameHit.src); note("איש קשר", personHit.src); note("טלפון", phoneHit.src);
    note("כתובת", address ? (present(biz && (biz.address || biz.city)) ? "כרטיס העסק: כתובת ועיר" : "כרטיס המוכר: כתובת") : "");

    const facts = [];
    const fact = (label, value, src) => { facts.push({ label, value: present(value) }); if (present(value)) note(label, src); };
    const byKey = {};
    P1_RULES.forEach(rule => { byKey[rule.key] = find(units, rule)[0] || { text: "", src: "" }; });
    const sectorField = present(biz && biz.subcategory) ? "תת־קטגוריה" : "תחום";
    const sector = present(biz && (biz.subcategory || biz.field)) || present(seller && seller.business_field);
    fact("תחום", sector, sector ? (biz && (biz.subcategory || biz.field) ? "כרטיס העסק: " + sectorField : "כרטיס המוכר: תחום") : "");
    fact("מיקום", byKey.location.text, byKey.location.src);
    fact("שטח", byKey.area.text, byKey.area.src);
    const yearsField = biz && biz.years_active != null && biz.years_active !== "" ? `${biz.years_active} שנים` : "";
    fact("ותק", yearsField, "כרטיס העסק: שנות פעילות");
    if (byKey.employees.text) fact("עובדים", byKey.employees.text, byKey.employees.src);
    else fact("עובדים", biz && biz.employees_count != null && biz.employees_count !== "" ? String(biz.employees_count) : "", "כרטיס העסק: מספר עובדים");
    fact("שעות פעילות", byKey.hours.text, byKey.hours.src);
    fact("מוצרים", byKey.products.text, byKey.products.src);
    const priceSrc = biz && biz.asking_price ? "כרטיס העסק: מחיר מבוקש" : "כרטיס המוכר: מחיר מבוקש";
    const price = money((biz && biz.asking_price) || (seller && seller.asking_price));
    const stockUnit = units.find(u => /מחיר/.test(u.section + " " + u.label + " " + u.line) && /כולל (?:את )?(?:ה)?מלאי/.test(u.line) && u.rank < 5.5);
    fact("מחיר מבוקש", price ? price + (stockUnit ? ", כולל מלאי" : "") : "", priceSrc + (stockUnit ? "; «כולל מלאי»: " + stockUnit.src : ""));
    const market = marketFrom(biz, units);
    const overlap = (a, b) => { const x = words(a); const y = words(b); let c = 0; x.forEach(w => { if (y.has(w)) c++; }); return x.size && c / x.size >= 0.6; };
    if (byKey.extras.text && !market.lines.some(line => overlap(byKey.extras.text, line))) fact("עוד בעסק", byKey.extras.text, byKey.extras.src);

    const worksheet = P2_RULES.map(rule => {
      let hits = find(units, rule);
      if (rule.key === "turnover" && !hits.length && biz && biz.annual_revenue) hits = [{ text: money(biz.annual_revenue) + " בשנה", src: "כרטיס העסק: מחזור שנתי" }];
      if (rule.key === "profit" && biz) {
        const known = [
          biz.net_profit ? { text: "רווח נקי: " + money(biz.net_profit), src: "כרטיס העסק: רווח נקי" } : null,
          biz.operating_profit ? { text: "רווח תפעולי: " + money(biz.operating_profit), src: "כרטיס העסק: רווח תפעולי" } : null
        ].filter(Boolean);
        if (known.length) hits = known.concat(hits).slice(0, 2);
      }
      if (hits.length) sources[rule.title] = hits.map(h => h.src).filter((v, i, all) => v && all.indexOf(v) === i).join("; ");
      return { label: rule.title, values: hits.map(h => h.text) };
    });

    const dates = contactDates(ctx, units);
    const prepared = (now || new Date()).toLocaleDateString("he-IL", { day: "numeric", month: "numeric", year: "numeric", timeZone: "Asia/Jerusalem" });
    const meetingLine = upcoming
      ? [dateHe(upcoming.meeting_date), String(upcoming.start_time || "").slice(0, 5)].filter(Boolean).join(" · ")
      : "";
    return {
      logo_src: logoSrc || "assets/meeting-prep-logo.png",
      prepared_on: prepared,
      meeting_line: meetingLine,
      opening: { name, person, phone, address },
      facts,
      essence: { dates, discussed: discussedFrom(ctx, units), terms: termsFrom(biz, units) },
      market,
      worksheet,
      missing: facts.filter(f => !f.value).map(f => f.label).concat(worksheet.filter(w => !w.values.length).map(w => w.label)),
      sources
    };
  }

  // ---------- HTML ----------
  function blankLine() { return '<span class="wline"></span>'; }
  function cell(value) { return present(value) ? esc(value) : blankLine(); }
  function factsHtml(facts) {
    const short = item => present(item.value).length <= 32;
    const shorts = facts.filter(short);
    const longs = facts.filter(item => !short(item));
    const rows = [];
    for (let i = 0; i < shorts.length; i += 2) {
      const a = shorts[i];
      const b = shorts[i + 1];
      rows.push(b
        ? `<tr><th>${esc(a.label)}</th><td>${cell(a.value)}</td><th>${esc(b.label)}</th><td>${cell(b.value)}</td></tr>`
        : `<tr><th>${esc(a.label)}</th><td colspan="3">${cell(a.value)}</td></tr>`);
    }
    longs.forEach(a => rows.push(`<tr><th>${esc(a.label)}</th><td colspan="3">${cell(a.value)}</td></tr>`));
    return rows.join("\n");
  }
  function listHtml(items, cls) {
    return items.map(item => `<li class="${cls || ""}">${esc(item)}</li>`).join("\n");
  }
  function essenceHtml(essence) {
    const parts = [];
    const dates = essence.dates.length ? esc(essence.dates.map(d => `${d.kind} ${d.date}`).join(" · ")) : blankLine();
    parts.push(`<div class="erow"><b>תאריך השיחה:</b> ${dates}</div>`);
    parts.push(`<div class="erow"><b>מה דובר:</b>${essence.discussed.length ? `<ul>${listHtml(essence.discussed, "trim")}</ul>` : " " + blankLine()}</div>`);
    parts.push(`<div class="erow"><b>התנאים:</b>${essence.terms.length ? `<ul>${listHtml(essence.terms)}</ul>` : " " + blankLine()}</div>`);
    // what is already known from the calls is printed short; the meeting itself is written by hand below it
    parts.push(`<div class="erow"><b>בפגישה:</b> ${blankLine()}</div><div class="erow">${blankLine()}</div>`);
    return parts.join("\n");
  }
  function marketHtml(market) {
    const parts = [];
    if (market.lines.length) {
      let items = [];
      const flush = () => { if (items.length) parts.push(`<ul>${listHtml(items, "trim")}</ul>`); items = []; };
      market.lines.forEach(line => {
        if (/:$/.test(line)) { flush(); parts.push(`<div class="erow note">${esc(line)}</div>`); }
        else items.push(line);
      });
      flush();
    }
    else parts.push(`<div class="erow">עוד לא נעשה חקר שוק לעסק הזה. ${blankLine()}</div>`);
    const revText = market.reviews.length ? esc(market.reviews.join(" · ")) : "לא נמצאו ביקורות בכרטיס.";
    parts.push(`<div class="erow"><b>ביקורות:</b> ${revText}</div>`);
    if (market.links.length) {
      const links = market.links.map(l => `<a href="${esc(l.url)}">${esc(l.name === l.host ? l.host : l.name + " (" + l.host + ")")}</a>`).join(" · ");
      parts.push(`<div class="erow links"><b>קישורים:</b> <bdi>${links}</bdi></div>`);
    }
    return parts.join("\n");
  }
  function worksheetHtml(rows) {
    return rows.map(row => {
      const body = row.values.length
        ? row.values.map(v => `<div class="known">${esc(v)}</div>`).join("") + '<div class="wl"></div>'
        : '<div class="wl"></div><div class="wl"></div>';
      return `<tr><th>${esc(row.label)}</th><td>${body}</td></tr>`;
    }).join("\n");
  }
  // blank:true (17:55 build) prints every figure, the talk box and the money rows as empty lines. Since 18:11 the card
  // buttons print the prefilled sheet; blank:true stays available for an empty copy.
  function blankData(data) {
    return {
      ...data,
      facts: (data.facts || []).map(f => ({ label: f.label, value: "" })),
      essence: { dates: [], discussed: [], terms: [] },
      worksheet: (data.worksheet || []).map(w => ({ label: w.label, values: [] }))
    };
  }
  function fill(template, input) {
    const data = input && input.blank ? blankData(input) : input;
    const o = data.opening || {};
    const repl = {
      TEMPLATE_VERSION,
      LOGO_SRC: esc(data.logo_src || "assets/meeting-prep-logo.png"),
      TITLE_NAME: esc(o.name || o.person || ""),
      PREPARED_ON: esc(data.prepared_on || ""),
      MEETING: cell(data.meeting_line),
      BUSINESS_NAME: cell(o.name),
      PERSON: cell(o.person),
      PHONE: present(o.phone) ? `<span class="tel">${esc(o.phone)}</span>` : blankLine(),
      ADDRESS: cell(o.address),
      FACTS_HTML: factsHtml(data.facts || []),
      ESSENCE_HTML: essenceHtml(data.essence || { dates: [], discussed: [], terms: [] }),
      MARKET_HTML: marketHtml(data.market || { lines: [], reviews: [], links: [] }),
      WORKSHEET_HTML: worksheetHtml(data.worksheet || []),
      FOOT_1: data.blank ? "דף ריק למילוי בפגישה." : "לא הומצא נתון. מה שלא נמסר נשאר ריק למילוי.",
      FOOT_2: data.blank ? "למילוי ביד בפגישה." : "מה שידוע מהשיחות כבר כתוב. השאר למילוי ביד."
    };
    let out = String(template || "");
    Object.keys(repl).forEach(key => { out = out.split("{{" + key + "}}").join(repl[key]); });
    return out;
  }
  function renderHtml(template, data) { return fill(template, data); }

  // ---------- loading (read-only) ----------
  function logoUrl() {
    if (typeof location === "undefined" || !location.href) return "assets/meeting-prep-logo.png";
    return new URL("assets/meeting-prep-logo.png", location.href).href;
  }
  async function templateText() {
    const url = new URL("meeting-prep-sheet.template.html?v=" + TEMPLATE_VERSION, location.href);
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) throw new Error("template");
    return response.text();
  }
  async function soft(promise) {
    try { const res = await promise; return res && !res.error ? res.data : null; } catch (_e) { return null; }
  }
  async function meetingsFor(column, id) {
    if (!id || !root.supabaseClient) return [];
    const data = await soft(root.supabaseClient.from("match_meetings")
      .select("id,meeting_date,start_time,end_time,location,summary_text,meeting_type,notes,deleted_at")
      .eq(column, id).is("deleted_at", null).order("meeting_date", { ascending: true }));
    return data || [];
  }
  function phone9(v) {
    let d = String(v || "").replace(/\D/g, "");
    if (d.startsWith("972")) d = d.slice(3);
    if (d.startsWith("0")) d = d.slice(1);
    return /^\d{8,9}$/.test(d) ? d.slice(0, 9) : "";
  }
  async function callsFor(leadId, phone) {
    if (!root.supabaseClient) return [];
    const p9 = phone9(phone);
    const filters = [];
    if (leadId) filters.push("lead_id.eq." + leadId);
    if (p9) filters.push("caller_phone9.eq." + p9, "destination_e164.ilike.%" + p9 + "%");
    if (!filters.length) return [];
    const data = await soft(root.supabaseClient.from("phone_calls").select("id,started_at,ai_gist,ai_body")
      .eq("is_test", false).or(filters.join(",")).order("started_at", { ascending: false }).limit(6));
    return data || [];
  }
  async function leadFor(id) {
    if (!id || !root.supabaseClient) return null;
    return soft(root.supabaseClient.from("leads")
      .select("id,type,full_name,first_name,last_name,phone,business_name,company,lead_business_label,notes,meeting_summary,intake_conversation_summary,sale_reason,asking_price")
      .eq("id", id).maybeSingle());
  }
  function printHtml(html) {
    // A real in-page preview survives async data loading and mobile popup blockers.
    const old = document.getElementById('bsdMeetingSheetPreview');
    if (old) old.remove();
    const overlay = document.createElement('div');
    overlay.id = 'bsdMeetingSheetPreview';
    overlay.dir = 'rtl';
    overlay.setAttribute('role','dialog');
    overlay.setAttribute('aria-label','תצוגת דף הכנה לפגישה');
    overlay.setAttribute('aria-modal','true');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:1000010;background:#e8edf3;display:flex;flex-direction:column;font-family:Arial,sans-serif;color:#172554';
    const toolbar = document.createElement('div');
    toolbar.style.cssText = 'display:flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap;padding:12px;background:#10233f;color:#fff;flex:none';
    const title = document.createElement('strong'); title.textContent = 'דף הכנה לפגישה';
    const button = (label, fn, color) => { const b=document.createElement('button'); b.type='button'; b.textContent=label; b.style.cssText='border:0;border-radius:9px;padding:10px 15px;font:700 16px Arial;cursor:pointer;background:'+color+';color:#10233f'; b.onclick=fn; return b; };
    const frame = document.createElement('iframe');
    frame.title = 'תצוגה מקדימה של דף הפגישה';
    frame.style.cssText = 'border:0;width:100%;flex:1;min-height:0;background:white';
    const msg=document.createElement('span'); msg.setAttribute('role','status'); msg.textContent='טוען תצוגה…';
    const close = () => { overlay.remove(); document.removeEventListener('keydown', escape); };
    const escape = e => { if(e.key==='Escape'){e.preventDefault();close();} };
    const print = button('הדפסה / שמירה כ PDF', () => {
      try { frame.contentWindow.focus(); frame.contentWindow.print(); }
      catch(e) { msg.textContent='ההדפסה לא נפתחה. השתמש בפתיחה בחלון נפרד.'; }
    }, '#e6c86a');
    const separate = button('פתח בחלון נפרד', () => {
      const url = URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
      const w = window.open(url,'_blank');
      if (!w) msg.textContent='הדפדפן חסם פתיחת חלון; אפשר להדפיס כאן.';
      setTimeout(()=>URL.revokeObjectURL(url),120000);
    }, '#fff');
    print.disabled=true;
    frame.onload = async () => {
      try { if (frame.contentDocument.fonts && frame.contentDocument.fonts.ready) await frame.contentDocument.fonts.ready; } catch (_) {}
      if (!overlay.isConnected) return;
      print.disabled=false; msg.textContent='מוכן לצפייה ולהדפסה';
    };
    toolbar.append(title,print,separate,button('סגור',close,'#fff'),msg);
    overlay.append(toolbar,frame);
    document.body.appendChild(overlay);
    document.addEventListener('keydown',escape);
    frame.srcdoc=html;
    return overlay;
  }
  async function openSheet(data) {
    printHtml(renderHtml(await templateText(), { ...data, logo_src: logoUrl() }));
  }
  async function openFromBusiness(business) {
    if (!business || !business.id) return;
    const [meetings, calls, lead] = await Promise.all([
      meetingsFor("business_id", business.id),
      callsFor(business.seller_id, business.owner_phone),
      leadFor(business.seller_id)
    ]);
    await openSheet(buildMeetingSheet({ business, lead, meetings, calls, now: new Date(), logoSrc: logoUrl() }));
  }
  async function openFromSeller(lead) {
    if (!lead || !lead.id) return;
    const business = await loadLinkedBusiness(lead);
    const lists = await Promise.all([
      meetingsFor("buyer_id", lead.id),
      business && business.id ? meetingsFor("business_id", business.id) : Promise.resolve([])
    ]);
    const seen = new Set();
    const meetings = lists.flat().filter(item => {
      const key = item && (item.id || [item.meeting_date, item.start_time, item.location].join("|"));
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const calls = await callsFor(lead.id, lead.phone || (business && business.owner_phone));
    await openSheet(buildMeetingSheet({ business, lead, meetings, calls, now: new Date(), logoSrc: logoUrl() }));
  }
  // The same physical page contract applies to all meeting forms, including buyer and estate cards.
  function twoPageHtml(title, first, second, extraCss = '') {
    const css = `@page{size:A4;margin:0}*{box-sizing:border-box}
      html,body{margin:0;padding:0;background:#fff;color:#172554;font:14pt/1.25 Arial,sans-serif}
      .bsd-paper-page{display:flex;flex-direction:column;position:relative;width:208mm;height:294mm;padding:8mm 10mm 7mm;overflow:hidden;background:white}
      .bsd-paper-content{flex:1;min-height:0;overflow:hidden}
      .bsd-paper-footer{flex:none;display:flex;justify-content:space-between;border-top:1px solid #cbd5e1;padding-top:2mm;font:14pt/1.15 Arial,sans-serif}
      .bsd-paper-page h1{font-size:18pt;margin:0 0 5px;overflow-wrap:anywhere}.bsd-paper-page h2{font-size:16pt;margin:6px 0 3px}
      .bsd-paper-page table{border-collapse:collapse;width:100%;table-layout:fixed}
      .bsd-paper-page th,.bsd-paper-page td{padding:2px 5px;border:1px solid #cbd5e1;text-align:right;vertical-align:top;overflow-wrap:anywhere}
      .bsd-paper-page th{width:30%;background:#eef2f7}.bsd-paper-page p{margin:2px 0 5px;white-space:pre-wrap;overflow-wrap:anywhere}
      .bsd-paper-page .lines{min-height:33mm;background:repeating-linear-gradient(white,white 8mm,#b0b5bf 8.1mm,white 8.3mm)}
      .bsd-paper-page .value-box{overflow-wrap:anywhere}.bsd-paper-page .line{height:18px}.bsd-paper-page .write-box{min-height:6mm}
      .bsd-paper-page.compact .line{height:12px}.bsd-paper-page.compact .write-box{min-height:4mm}.bsd-paper-page.compact .lines{min-height:18mm}
      .bsd-paper-page.compact th,.bsd-paper-page.compact td{padding:1px 4px;line-height:1.15!important}
      .bsd-paper-page.compact h2{margin:3px 0 2px}
      @media screen{html{background:#e8edf3}.bsd-paper-page{margin:12px auto;box-shadow:0 2px 12px #cbd5e1}}
      @media screen and (max-width:820px){.bsd-paper-page{width:100%;height:auto;padding:12px;margin:0 0 12px}.bsd-paper-content{overflow:visible}}
      @media print{html,body{width:208mm;height:auto;min-height:0;margin:0!important;padding:0!important;overflow:visible}.bsd-paper-page{width:208mm;height:294mm;max-height:294mm;margin:0!important;overflow:hidden;box-shadow:none;break-inside:avoid;page-break-inside:avoid;break-after:auto;page-break-after:auto}.bsd-paper-page+.bsd-paper-page{break-before:page;page-break-before:always}}`;
    const page = (html, n) => `<div class="bsd-paper-page"><div class="bsd-paper-content">${html}</div><div class="bsd-paper-footer"><span class="bsd-paper-note">BSD | דף לפגישה</span><strong>עמוד ${n} מתוך 2</strong></div></div>`;
    // Keep the original card and edited summary untouched; only abbreviate unusually long print-copy text.
    const fit = `<script>(function(){var printing=false;function restore(){document.querySelectorAll('[data-original-text]').forEach(function(x){x.textContent=x.dataset.originalText;delete x.dataset.originalText});document.querySelectorAll('.bsd-paper-page').forEach(function(p){p.classList.remove('compact');p.querySelector('.bsd-paper-note').textContent='BSD | דף לפגישה'})}function fit(){restore();if(!printing&&!matchMedia('print').matches&&innerWidth<=820)return;document.querySelectorAll('.bsd-paper-page').forEach(function(p){var b=p.querySelector('.bsd-paper-content');if(b.scrollHeight<=b.clientHeight+1)return;p.classList.add('compact');var changed=false;var guard=180;while(b.scrollHeight>b.clientHeight+1&&guard--){var items=Array.from(b.querySelectorAll('.value-box,.bsd-paper-copy,.bsd-paper-field,.meeting-section p')).filter(function(x){return x.textContent.length>45});items.sort(function(a,c){return c.getBoundingClientRect().height-a.getBoundingClientRect().height||c.textContent.length-a.textContent.length});if(!items.length)break;var x=items[0];if(!('originalText' in x.dataset))x.dataset.originalText=x.textContent;var t=x.textContent;var n=Math.max(40,Math.floor(t.length*.65));var j=t.lastIndexOf(' ',n);x.textContent=t.slice(0,j>20?j:n).trim()+'…';changed=true}if(changed||b.scrollHeight>b.clientHeight+1)p.querySelector('.bsd-paper-note').textContent='מידע נוסף בכרטיס המקורי'})}addEventListener('load',fit);addEventListener('resize',fit);if(document.fonts)document.fonts.ready.then(fit);addEventListener('beforeprint',function(){printing=true;fit()});addEventListener('afterprint',function(){printing=false;fit()})})();<\/script>`;
    return '<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+'</title><style>'+extraCss+'\n'+css+'</style></head><body>'+page(first,1)+page(second,2)+fit+'</body></html>';
  }
  function simpleMeetingHtml(title, fields, sections) {
    const lines = fields.filter(([,v])=>v!==undefined&&v!==null&&String(v).trim()!=='').map(([label,value])=>'<tr><th>'+esc(label)+'</th><td class="bsd-paper-field">'+esc(value)+'</td></tr>').join('');
    const details = sections.filter(([,v])=>v&&String(v).trim()).map(([label,value])=>'<h2>'+esc(label)+'</h2><p class="bsd-paper-copy">'+esc(value)+'</p>').join('');
    return twoPageHtml('דף לפגישה', '<h1>דף הכנה לפגישה | '+esc(title)+'</h1><table>'+lines+'</table><h2>הערות מהפגישה</h2><div class="lines"></div>', '<h1>סיכום פגישה | '+esc(title)+'</h1>'+details+'<h2>החלטות והמשך טיפול</h2><div class="lines"></div>');
  }
  async function openFromLead(lead) {
    if (!lead || !lead.id) throw Error('יש לפתוח כרטיס שמור');
    if (lead.type === 'seller') return openFromSeller(lead);
    const meetings=await meetingsFor('buyer_id',lead.id);
    const calls=await callsFor(lead.id,lead.phone);
    return printHtml(simpleMeetingHtml(lead.full_name || [lead.first_name,lead.last_name].filter(Boolean).join(' '),
      [['סוג כרטיס',lead.type==='partner'?'משקיע / שותף':'קונה או ליד'],['טלפון',phoneLabel(lead.phone)],['דוא״ל',lead.email],['עיר',lead.city],['תחום מבוקש',lead.requested_field],['אזור מבוקש',lead.requested_area],['סטטוס',lead.status],['הסכם',lead.agreement_status]],
      [['מה הלקוח מחפש',lead.intake_customer_wants],['מהות השיחה',lead.intake_conversation_summary],['פרטים חשובים',lead.intake_important_details],['הערות',lead.notes],['פגישות קודמות',meetings.map(m=>[dateHe(m.meeting_date),m.summary_text||m.notes].filter(Boolean).join(' · ')).join('\n')],['סיכומי שיחות',calls.map(c=>[dateHe(c.started_at),c.ai_gist].filter(Boolean).join(' · ')).join('\n')]]));
  }
  async function openFromEstate(record) {
    if (!record || !record.id || !['asset','investor'].includes(record.kind)) throw Error('נדרש כרטיס נכס או רוכש שמור');
    const p=record.payload||{};
    const labels={city:'עיר',street:'רחוב',house:'מספר',zone:'אזור',block:'גוש',parcel:'חלקה',phone:'טלפון',email:'דוא״ל',status:'סטטוס',areas:'אזורים מבוקשים',budget:'תקציב',price:'מחיר מבוקש',rent:'שכירות',currency:'מטבע'};
    return printHtml(simpleMeetingHtml(record.title,[['סוג כרטיס',record.kind==='asset'?'נכס נדל״ן':'רוכש / משקיע'],['קוד נכס',record.reference_code],...Object.entries(labels).map(([key,label])=>[label,p[key]])],[['הערות',p.notes],['תנאים',p.terms],['מקור מידע',p.source]]));
  }
  async function loadLinkedBusiness(lead) {
    if (!lead || !root.supabaseClient) return findLinkedBusiness(lead, []);
    const db = root.supabaseClient;
    const same = await soft(db.from("businesses").select("*").eq("id", lead.id).maybeSingle());
    if (same) return same;
    if (lead.business_id) {
      const linked = await soft(db.from("businesses").select("*").eq("id", lead.business_id).maybeSingle());
      if (linked) return linked;
    }
    const rows = (await soft(db.from("businesses").select("*").eq("seller_id", lead.id).limit(5))) || [];
    return rows.find(item => item && item.is_archived !== true) || null;
  }

  const api = {
    TEMPLATE_VERSION, fill, blankData, buildMeetingSheet, renderHtml, findLinkedBusiness, openFromBusiness, openFromSeller, openFromLead, openFromEstate, openHtml:printHtml, twoPageHtml, simpleMeetingHtml,
    _internal: { splitSentences, clipAtBoundary, unitsFrom, stripTranscript, phoneLabel }
  };
  root.BSDMeetingSheet = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
