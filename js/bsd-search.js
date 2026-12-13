// 08.10.2026 (בקשת ברוך): חיפוש טלפון בכל הרשימות - בלי תלות במקפים, רווחים,
// סוגריים או קידומת +972 / 972 / 00972 במקום 0. "0525337339", "052-533 7339"
// ו-"+972 52-5337339" מוצאים את אותו כרטיס. תצוגה וסינון בלבד - לא משנה נתונים.
// בשימוש כ-OR נוסף לחיפוש הקיים, כך שחיפוש שעבד קודם ממשיך לעבוד בדיוק אותו דבר.
(function(root){
  const PREFIX = /^(?:00)?972/;
  // Stored phone -> plain local digits ("+972-52-533-7339" -> "0525337339").
  function phoneKey(v){
    let d = String(v == null ? '' : v).replace(/\D/g, '');
    if (PREFIX.test(d)){
      const rest = d.replace(PREFIX, '').replace(/^0/, '');
      if (rest.length >= 8) d = '0' + rest;
    }
    return d;
  }
  // Typed search -> digits to look for, or '' when the text is not a phone search
  // (letters, or fewer than 3 digits - so a short number never floods the list).
  function phoneQuery(q){
    const s = String(q == null ? '' : q).trim();
    if (!s || !/^[\d\s\-+().\/]+$/.test(s)) return '';
    let d = s.replace(/\D/g, '');
    if (d.length < 3) return '';
    if (PREFIX.test(d)){
      const rest = d.replace(PREFIX, '').replace(/^0/, '');
      if (rest.length >= 2) d = '0' + rest;
    }
    return d;
  }
  function phoneMatch(query, phones){
    const qd = phoneQuery(query);
    if (!qd) return false;
    return (phones || []).some(p => { const k = phoneKey(p); return !!k && k.includes(qd); });
  }
  // 18.10.2026 (בקשת ברוך, מרכז ההתאמות): נרמול טקסט עברי לחיפוש - ניקוד,
  // אותיות סופיות (ך/כ ם/מ ן/נ ף/פ ץ/צ), גרש/גרשיים/מרכאות, מקפים ורווחים כפולים,
  // אותיות גדולות/קטנות. "דקור", "דקור " ו-"ד'קור" מוצאים את אותו עסק.
  const FINALS = { 'ך':'כ', 'ם':'מ', 'ן':'נ', 'ף':'פ', 'ץ':'צ' };
  function normText(v){
    return String(v == null ? '' : v)
      .replace(/[\u0591-\u05C7]/g, '')
      .replace(/[ךםןףץ]/g, ch => FINALS[ch])
      .replace(/["'`\u05F3\u05F4\u2018\u2019\u201C\u201D]/g, '')
      .replace(/[\-_.,\/\\()|#:]+/g, ' ')
      // 10.12.2026: כמו החיפוש הכללי (crm_search_norm) - כל סימן אחר לרווח, וו/יי כפולים
      // כאות אחת ("אייס"="איס", "תקווה"="תקוה") ו"ראשון לציון" = "ראשלצ".
      .replace(/[^\p{L}\p{N}@\s]+/gu, ' ')
      .replace(/וו/g, 'ו').replace(/יי/g, 'י')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase()
      .replace(/ראשונ לציונ/g, 'ראשלצ');
  }
  // חיפוש ברשימה: כל מילה בכל סדר ובכל שדה, או טלפון בכל צורה.
  function listMatch(query, fields, phones){
    return textMatch(query, fields) || phoneMatch(query, phones || []);
  }
  // 13.12.2026 (בקשת ברוך): חיפוש מדויק. ביטוי במירכאות ("אחים איזון") = המילים צמודות
  // ובסדר הזה. מחוץ למירכאות: כל מילה בכל סדר ובכל שדה. ״ לבד (בע״מ) אינו מירכאות.
  const PHRASE_RE = /["\u201C\u201D]([^"\u201C\u201D]+)["\u201C\u201D]/g;
  function parseQuery(query){
    const raw = String(query == null ? '' : query);
    const phrases = [];
    raw.replace(PHRASE_RE, (m, inner) => { const n = normText(inner); if (n) phrases.push(n); return ' '; });
    const words = normText(raw.replace(PHRASE_RE, ' ')).split(' ').filter(Boolean);
    return { words, phrases };
  }
  // כל מילה בחיפוש צריכה להופיע איפשהו בשדות (בכל סדר), וכל ביטוי במירכאות - צמוד.
  // מספר עסק נמצא גם בלי הקידומת BSD-B (למשל "1088" או "2610-1088").
  function textMatch(query, fields){
    const raw = String(query == null ? '' : query).trim();
    if (!raw) return true;
    const { words, phrases } = parseQuery(raw);
    // "---" / גרשיים בלבד מתנרמלים למחרוזת ריקה. בלי הבדיקה הזו כל העסקים
    // והקונים היו נחשבים לתוצאה, כי חיפוש ריק = "בלי סינון".
    if (!words.length && !phrases.length) return false;
    const hay = normText((fields || []).filter(f => f != null && f !== '').join(' | '));
    const hayDigits = hay.replace(/\s+/g, '');
    return words.every(tok => hay.includes(tok) || (/^\d+$/.test(tok) && hayDigits.includes(tok)))
      && phrases.every(ph => hay.includes(ph));
  }
  // הדגשת המילים/הביטוי שחיפשו בתוך טקסט (מוחזר HTML בטוח). אותיות סופיות,
  // ניקוד וגרשיים לא משנים את ההתאמה, בדיוק כמו בחיפוש עצמו.
  function escHtml(v){
    return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }
  function highlight(text, query){
    const src = String(text == null ? '' : text);
    const { words, phrases } = parseQuery(query);
    const terms = phrases.concat(words).filter(t => t && t.length >= 2);
    if (!src || !terms.length) return escHtml(src);
    let norm = ''; const map = [];
    for (let i = 0; i < src.length; i++){
      let c = normText(src[i]);
      if (!c) { if (/\s|[-_.,\/\\()|#:]/.test(src[i])) c = ' '; else continue; }
      if (c === ' ' && norm.endsWith(' ')) continue;
      for (const ch of c){ norm += ch; map.push(i); }
    }
    const mark = new Array(src.length).fill(false);
    terms.forEach(t => {
      let from = 0, at;
      while ((at = norm.indexOf(t, from)) !== -1){
        for (let k = map[at]; k <= map[at + t.length - 1]; k++) mark[k] = true;
        from = at + 1;
      }
    });
    let out = '', open = false;
    for (let i = 0; i < src.length; i++){
      if (mark[i] && !open){ out += '<mark class="bsd-hl">'; open = true; }
      if (!mark[i] && open){ out += '</mark>'; open = false; }
      out += escHtml(src[i]);
    }
    return out + (open ? '</mark>' : '');
  }
  root.BSDSearch = { phoneKey, phoneQuery, phoneMatch, normText, textMatch, listMatch, parseQuery, highlight };
})(typeof window === 'undefined' ? globalThis : window);
