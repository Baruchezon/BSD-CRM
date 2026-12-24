// דוחות חכמים – Connect 360 (12.12.2026).
// הבקשה החופשית נשלחת לפונקציית השרת smart-report, שמתרגמת אותה להגדרת דוח (לא SQL)
// ומריצה אותה בהרשאות המשתמש המחובר. הדף רק מציג, מייצא ל-PDF, מדפיס ומשתף.
(function(){
  'use strict';
  const STATE_KEY = 'bsd_smart_reports_state_v1';
  const $ = (id) => document.getElementById(id);
  let current = null; // התוצאה האחרונה מהשרת
  let busy = false;

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  // ---------- עיצוב ערכים ----------
  const DATE_TIME_KEYS = new Set(['created_at','updated_at','sent_at','signed_at','last_call_at','next_call_due','last_action_at','next_action_at','status_changed_at','meeting_date']);
  const DATE_ONLY_KEYS = new Set(['due_date']);
  const MONEY_KEYS = new Set(['asking_price','revenue','operating_profit','net_profit','budget','equity']);
  const PHONE_KEYS = new Set(['phone','phone2','buyer_phone']);
  const LTR_KEYS = new Set(['email','number','buyer_number','business_number','client_number']);
  const CODES = {
    stage: { in_progress: 'בטיפול' },
    call_status: { not_contacted: 'טרם נוצר קשר', awaiting_answer: 'ממתין לתשובה', contacted_followup: 'נוצר קשר, מעקב', meeting_set: 'נקבעה פגישה' },
    listing_status: { active: 'פעיל', archived: 'בארכיון', removed: 'הוסר', sold: 'נמכר' },
    priority: { high: 'גבוהה', normal: 'רגילה', low: 'נמוכה' },
  };
  const tzFmt = new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
  function fmtDateTime(v){
    const d = new Date(v); if (isNaN(d)) return String(v);
    const p = Object.fromEntries(tzFmt.formatToParts(d).map(x => [x.type, x.value]));
    const t = `${p.hour}:${p.minute}`;
    return `${p.day}.${p.month}.${p.year}` + (t === '00:00' ? '' : ' ' + t);
  }
  function fmtDateOnly(v){ const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${+m[3]}.${+m[2]}.${m[1]}` : String(v); }
  function fmt(key, v){
    if (v == null || v === '') return '';
    if (typeof v === 'boolean') return v ? 'כן' : 'לא';
    if (Array.isArray(v)) return v.filter(Boolean).join(', ');
    if (typeof v === 'object') return JSON.stringify(v);
    if (DATE_TIME_KEYS.has(key)) return fmtDateTime(v);
    if (DATE_ONLY_KEYS.has(key)) return fmtDateOnly(v);
    if (MONEY_KEYS.has(key) && !isNaN(+v)) return '₪' + Math.round(+v).toLocaleString('he-IL');
    if (key === 'match_percent' && !isNaN(+v)) return Math.round(+v) + '%';
    if (CODES[key] && CODES[key][v]) return CODES[key][v];
    return String(v);
  }
  // תאריכים ושעות נשארים בסדר הנכון גם בתוך טקסט עברי
  function ltrDates(html){ return String(html).replace(/\d{1,2}\.\d{1,2}\.\d{4}(?: \d{1,2}:\d{2})?/g, m => `<span class="sr-ltr">${m}</span>`); }
  function cellHtml(key, v){
    const t = esc(fmt(key, v));
    if (!t) return t;
    if (PHONE_KEYS.has(key) || LTR_KEYS.has(key) || DATE_TIME_KEYS.has(key) || DATE_ONLY_KEYS.has(key)) return `<span class="sr-ltr">${t}</span>`;
    return ltrDates(t);
  }
  function nowStamp(){ return fmtDateTime(new Date().toISOString()); }

  // ---------- קישור לכרטיס המלא ----------
  function rowUrl(r){
    if (!r || !r.id) return null;
    const id = encodeURIComponent(r.id);
    switch (r.entity){
      case 'businesses': return 'businesses.html?open=' + id;
      case 'leads': return 'leads.html?open=' + id;
      case 'brokers': return 'brokers.html?open=' + id;
      case 'matches': return 'match-detail.html?id=' + id;
      case 'tasks': return 'tasks.html?open=' + id;
    }
    return null;
  }
  function openRow(i){
    const r = current && current.rows[i]; const url = rowUrl(r);
    if (!url) return;
    saveState();
    location.href = url;
  }

  // ---------- שמירת מצב: חזרה בדיוק לאותו מקום ----------
  function saveState(){
    try {
      sessionStorage.setItem(STATE_KEY, JSON.stringify({ request: $('srRequest').value, result: current, scrollY: window.scrollY }));
    } catch(_) {}
  }
  function restoreState(){
    try {
      const st = JSON.parse(sessionStorage.getItem(STATE_KEY) || 'null');
      if (!st) return;
      $('srRequest').value = st.request || '';
      if (st.result) { current = st.result; renderResult(); }
      if (st.scrollY) requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, st.scrollY)));
    } catch(_) {}
  }

  function toast(msg){
    const t = $('srToast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, 3500);
  }
  function setStatus(html, isErr){ const s = $('srStatus'); s.innerHTML = html; s.classList.toggle('err', !!isErr); }

  // ---------- הפקת דוח ----------
  async function runReport(text){
    if (busy) return;
    text = String(text || '').trim();
    if (!text) { $('srRequest').focus(); return; }
    busy = true; $('srGo').disabled = true;
    setStatus('<span class="sr-spinner"></span>מכין את הדוח…');
    try {
      const { data, error } = await window.supabaseClient.functions.invoke('smart-report', { body: { request: text } });
      if (error) {
        let detail = '';
        try { const j = await error.context.json(); detail = j && (j.detail || j.error) || ''; } catch(_) {}
        throw new Error(detail || error.message || 'שגיאה');
      }
      if (!data || !Array.isArray(data.rows)) throw new Error('לא התקבלה תשובה תקינה');
      current = {...data, checked_at:data.checked_at || new Date().toISOString()};
      renderResult();
      setStatus('');
      saveState();
      $('srResult').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
      console.error('smart-report', e);
      setStatus('לא הצלחתי להפיק את הדוח כרגע. אפשר לנסות שוב בעוד רגע.', true);
    } finally {
      busy = false; $('srGo').disabled = false;
    }
  }

  function summaryParts(d){
    const parts = [{ n: d.total, label: d.total === 1 ? 'רשומה בדוח' : 'רשומות בדוח', main: true }];
    const kinds = Object.entries(d.by_kind || {});
    if (kinds.length > 1) kinds.sort((a,b) => b[1]-a[1]).forEach(([k, n]) => parts.push({ n, label: k }));
    (d.extras || []).forEach(x => parts.push({ n: x.total, label: x.label, gold: true }));
    return parts;
  }

  function renderResult(){
    const d = current; if (!d) return;
    $('srResult').hidden = false;
    $('srTitle').textContent = d.title || 'דוח';
    const und = (d.interpretation || []).map(x => `<span class="sr-chip">${ltrDates(esc(x))}</span>`).join('');
    $('srUnderstood').innerHTML = und ? `<span class="sr-u-label">כך הבנתי:</span>${und}` : '';

    const parts = summaryParts(d);
    let sum = parts.map(p => `<div class="sr-card${p.main ? ' sr-main-card' : ''}${p.gold ? ' sr-gold' : ''}"><b>${esc(p.n)}</b><span>${esc(p.label)}</span></div>`).join('');
    if (d.archived_excluded > 0) sum += `<span class="sr-note">עוד ${esc(d.archived_excluded)} בארכיון לא נכללו</span>`;
    if (d.total > d.rows.length) sum += `<span class="sr-note">מוצגות ${esc(d.rows.length)} הראשונות</span>`;
    $('srSummary').innerHTML = sum;

    const g = $('srGroups');
    if (d.group_by && Array.isArray(d.groups) && d.groups.length) {
      g.hidden = false;
      g.innerHTML = `<span><b>לפי ${esc(d.group_by.label)}:</b></span>` + d.groups.map(x => `<span>${esc(fmt(d.group_by.key, x.value))}: <b>${esc(x.count)}</b></span>`).join('');
    } else { g.hidden = true; g.innerHTML = ''; }

    const cols = d.columns || [];
    if (!d.rows.length) {
      const msg = d.not_understood ? 'לא הצלחתי להבין את הבקשה. אפשר לנסח אותה אחרת, למשל לפי אחת הדוגמאות.' : 'לא נמצאו רשומות שמתאימות לבקשה.';
      $('srTableWrap').innerHTML = `<div class="sr-empty">${esc(msg)}</div>`;
      $('srCards').innerHTML = `<div class="sr-empty">${esc(msg)}</div>`;
    } else {
      const head = '<tr><th>#</th>' + cols.map((c, i) => `<th class="sr-col-${i+1}">${esc(c.label)}</th>`).join('') + '</tr>';
      const body = d.rows.map((r, ri) => {
        const can = !!rowUrl(r);
        return `<tr data-i="${ri}" ${can ? 'tabindex="0" role="link" title="פתיחת הכרטיס המלא"' : ''}><td class="sr-num">${ri+1}</td>` +
          cols.map((c, i) => `<td class="sr-col-${i+1}${i === 0 ? ' sr-first' : ''}">${cellHtml(c.key, r[c.key])}</td>`).join('') + '</tr>';
      }).join('');
      $('srTableWrap').innerHTML = `<table class="sr-table"><thead>${head}</thead><tbody>${body}</tbody></table>`;
      $('srCards').innerHTML = d.rows.map((r, ri) => {
        const first = cols[0]; const rest = cols.slice(1);
        const dl = rest.map(c => { const v = cellHtml(c.key, r[c.key]); return v ? `<dt>${esc(c.label)}</dt><dd>${v}</dd>` : ''; }).join('');
        return `<div class="sr-rcard" data-i="${ri}" tabindex="0" role="link"><h3><span>${first ? cellHtml(first.key, r[first.key]) || '—' : ''}</span><small>${ri+1}</small></h3><dl>${dl}</dl></div>`;
      }).join('');
    }
    $('srChecked').innerHTML = 'נבדק מול המערכת: ' + ltrDates(esc((d.checked_at ? fmtDateTime(d.checked_at) : 'לא תועד מועד הבדיקה'))) + '. הדוח משקף את מועד הבדיקה. להפקת נתונים עדכניים לחץ הפק דוח. לחיצה על שורה פותחת את הכרטיס המלא.';
  }

  // ---------- PDF והדפסה: אותם עמודים בדיוק ----------
  const MONTHS = ['ינואר','פברואר','מרץ','אפריל','מאי','יוני','יולי','אוגוסט','ספטמבר','אוקטובר','נובמבר','דצמבר'];
  function hebDate(){
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', year: 'numeric' }).formatToParts(new Date()).map(x => [x.type, x.value]));
    return `${p.day} ${MONTHS[+p.month - 1]} ${p.year}`;
  }
  function sheetShell(){
    const s = document.createElement('div'); s.className = 'sr-sheet';
    s.innerHTML = `<div class="sr-sheet-head"><img src="bsd_logo.png" alt="BSD"><div class="sr-sh-brand"><b>BSD תיווך עסקים</b><span>משביחים עסקים. מחברים הזדמנויות. מובילים עסקאות.</span></div></div>
      <div class="sr-sheet-body"></div>
      <div class="sr-sheet-foot"><div class="sr-sf-row"><span>${esc(hebDate())}</span><span class="sr-sf-page"></span></div>
      <div class="sr-sf-tag">עסקים טובים יוצרים הזדמנויות. החלטות נכונות הופכות אותן להצלחה.</div>
      <div class="sr-sf-contact">www.bsd-bbi.co.il | info@bsd-bbi.co.il | 077-4446707</div></div>`;
    return s;
  }
  function buildSheets(){
    const d = current; const area = $('srPrintArea'); area.innerHTML = '';
    const cols = (d.columns || []).slice(0, 7);
    const AVAIL = 1123 - 96 - 78 - 22 - 14;
    const thead = '<thead><tr><th>#</th>' + cols.map(c => `<th>${esc(c.label)}</th>`).join('') + '</tr></thead>';
    let sheet = sheetShell(); area.appendChild(sheet);
    let body = sheet.querySelector('.sr-sheet-body');
    const parts = summaryParts(d);
    body.innerHTML = `<h1>${esc(d.title || 'דוח')}</h1>` +
      `<p class="sr-sh-req">הבקשה: ${esc(d.request || '')}</p>` +
      ((d.interpretation || []).length ? `<p class="sr-sh-und">כך הבנתי: ${ltrDates(esc(d.interpretation.join(' · ')))}</p>` : '') +
      `<div class="sr-sh-sum">${parts.map(p => `<div>${esc(p.label)}<b>${esc(p.n)}</b></div>`).join('')}${d.archived_excluded > 0 ? `<div>בארכיון, לא נכללו<b>${esc(d.archived_excluded)}</b></div>` : ''}</div>`;
    if (!d.rows.length) { body.insertAdjacentHTML('beforeend', '<p>לא נמצאו רשומות שמתאימות לבקשה.</p>'); }
    else {
      let table = document.createElement('table'); table.innerHTML = thead + '<tbody></tbody>'; body.appendChild(table);
      let tb = table.tBodies[0];
      d.rows.forEach((r, ri) => {
        const tr = document.createElement('tr');
        tr.innerHTML = `<td>${ri+1}</td>` + cols.map(c => `<td>${cellHtml(c.key, r[c.key])}</td>`).join('');
        tb.appendChild(tr);
        if (body.scrollHeight > AVAIL && tb.rows.length > 1) {
          tb.removeChild(tr);
          sheet = sheetShell(); area.appendChild(sheet);
          body = sheet.querySelector('.sr-sheet-body');
          table = document.createElement('table'); table.innerHTML = thead + '<tbody></tbody>'; body.appendChild(table);
          tb = table.tBodies[0]; tb.appendChild(tr);
        }
      });
    }
    const sheets = [...area.querySelectorAll('.sr-sheet')];
    sheets.forEach((s, i) => { s.querySelector('.sr-sf-page').textContent = `עמוד ${i+1} מתוך ${sheets.length}`; });
    return sheets;
  }
  async function waitImages(root){
    await Promise.all([...root.querySelectorAll('img')].map(img => img.complete ? null : new Promise(r => { img.onload = img.onerror = r; })));
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
  }
  let libsPromise = null;
  function loadScript(src){ return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('load ' + src)); document.head.appendChild(s); }); }
  function loadPdfLibs(){
    if (!libsPromise) libsPromise = (async () => {
      // עותק מקומי קודם, וגיבוי מהרשת אם הוא לא נטען
      const firstOf = async (srcs, ok) => { for (const src of srcs) { try { await loadScript(src); if (ok()) return; } catch (_) {} } throw new Error('pdf libs'); };
      if (typeof window.html2canvas !== 'function') await firstOf(['js/vendor/html2canvas-pro-1.5.8.min.js', 'https://cdn.jsdelivr.net/npm/html2canvas-pro@1.5.8/dist/html2canvas-pro.min.js'], () => typeof window.html2canvas === 'function');
      if (!window.jspdf || typeof window.jspdf.jsPDF !== 'function') await firstOf(['js/vendor/jspdf-2.5.1.umd.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'], () => !!(window.jspdf && typeof window.jspdf.jsPDF === 'function'));
    })().catch(e => { libsPromise = null; throw e; });
    return libsPromise;
  }
  function fileName(){
    const t = String(current.title || 'דוח').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60);
    return `${t} - ${hebDate()}.pdf`;
  }
  async function makePdfBlob(){
    await loadPdfLibs();
    const sheets = buildSheets();
    const area = $('srPrintArea');
    await waitImages(area);
    const pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
    for (let i = 0; i < sheets.length; i++) {
      const canvas = await window.html2canvas(sheets[i], { scale: 2, backgroundColor: '#ffffff', useCORS: true, width: 794, height: 1123, windowWidth: 794 });
      if (i) pdf.addPage();
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 210, 297);
    }
    area.innerHTML = '';
    return pdf.output('blob');
  }
  function download(blob, name){
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  async function withBtn(btn, label, fn){
    if (!current) return;
    const old = btn.textContent; btn.disabled = true; btn.textContent = label;
    try { await fn(); } catch (e) { console.error(e); toast('הפעולה לא הושלמה. אפשר לנסות שוב.'); }
    finally { btn.disabled = false; btn.textContent = old; }
  }

  async function onPdf(){ await withBtn($('srPdf'), 'מכין PDF…', async () => { download(await makePdfBlob(), fileName()); toast('קובץ ה-PDF ירד למכשיר'); }); }
  async function onPrint(){
    if (!current) return;
    buildSheets();
    await waitImages($('srPrintArea'));
    document.body.classList.add('sr-printing');
    const done = () => { document.body.classList.remove('sr-printing'); $('srPrintArea').innerHTML = ''; window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
    setTimeout(() => { if (!document.body.classList.contains('sr-printing')) return; if (!window.matchMedia('print').matches) done(); }, 1500);
  }
  async function onWhatsApp(){
    await withBtn($('srWa'), 'מכין קובץ…', async () => {
      const blob = await makePdfBlob();
      const name = fileName();
      const file = new File([blob], name, { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], title: current.title || 'דוח' }); } catch (e) { if (e && e.name !== 'AbortError') throw e; }
        return;
      }
      // מחשב בלי שיתוף קבצים: הקובץ יורד, ונפתח וואטסאפ בלי נמען – אתה בוחר למי ומצרף.
      download(blob, name);
      const text = `${current.title || 'דוח'} – ${current.total} רשומות (${hebDate()}). הקובץ מצורף.`;
      window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
      toast('הקובץ ירד למכשיר. בוואטסאפ בוחרים איש קשר ומצרפים אותו.');
    });
  }

  // ---------- דוחות שמורים ----------
  async function loadSaved(){
    const { data, error } = await window.supabaseClient.from('smart_report_saved').select('id,title,request').order('created_at', { ascending:false, nullsFirst:false }).order('id', { ascending:false }).limit(20);
    const wrap = $('srSavedWrap'), box = $('srSaved');
    if (error || !data || !data.length) { wrap.hidden = true; box.innerHTML = ''; return; }
    wrap.hidden = false;
    box.innerHTML = data.map(s => `<span class="sr-saved-item"><button type="button" data-run="${esc(s.id)}" title="${esc(s.request)}">${esc(s.title || s.request)}</button><button type="button" class="sr-saved-del" data-del="${esc(s.id)}" aria-label="מחיקת הדוח השמור ${esc(s.title || '')}" title="מחיקה מהרשימה">×</button></span>`).join('');
    box._data = data;
  }
  async function onSave(){
    if (!current) return;
    const { error } = await window.supabaseClient.from('smart_report_saved').insert({ title: current.title || current.request, request: current.request, last_run_at: new Date().toISOString() });
    if (error) { toast('השמירה לא הצליחה'); return; }
    toast('הדוח נשמר. בפעם הבאה מפיקים אותו בלחיצה אחת.');
    loadSaved();
  }

  // ---------- חיבור אירועים ----------
  function bind(){
    $('srForm').addEventListener('submit', (e) => { e.preventDefault(); runReport($('srRequest').value); });
    $('srRequest').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); runReport($('srRequest').value); } });
    document.querySelector('.sr-examples').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-q]'); if (!b) return;
      $('srRequest').value = b.dataset.q; runReport(b.dataset.q);
    });
    $('srSaved').addEventListener('click', async (e) => {
      const run = e.target.closest('[data-run]'), del = e.target.closest('[data-del]');
      const list = $('srSaved')._data || [];
      if (run) {
        const s = list.find(x => x.id === run.dataset.run); if (!s) return;
        $('srRequest').value = s.request; runReport(s.request);
        window.supabaseClient.from('smart_report_saved').update({ last_run_at: new Date().toISOString() }).eq('id', s.id).then(() => {});
      } else if (del) {
        await window.supabaseClient.from('smart_report_saved').delete().eq('id', del.dataset.del);
        loadSaved();
      }
    });
    const rowClick = (e) => { const el = e.target.closest('[data-i]'); if (el) openRow(+el.dataset.i); };
    const rowKey = (e) => { if (e.key !== 'Enter' && e.key !== ' ') return; const el = e.target.closest('[data-i]'); if (el) { e.preventDefault(); openRow(+el.dataset.i); } };
    ['srTableWrap','srCards'].forEach(id => { $(id).addEventListener('click', rowClick); $(id).addEventListener('keydown', rowKey); });
    $('srPdf').addEventListener('click', onPdf);
    $('srPrint').addEventListener('click', onPrint);
    $('srWa').addEventListener('click', onWhatsApp);
    $('srSave').addEventListener('click', onSave);
    let st; window.addEventListener('scroll', () => { clearTimeout(st); st = setTimeout(saveState, 250); }, { passive: true });
    window.addEventListener('pagehide', saveState);
  }

  document.addEventListener('DOMContentLoaded', async () => {
    // הגעה ממרכז הבקרה: "חזרה" מחזירה בדיוק לאותו מקום שם, והבקשה שנכתבה שם מופקת מיד.
    const params = new URLSearchParams(location.search);
    if (params.get('from') === 'cc') {
      document.querySelectorAll('.sr-back, .sr-brand').forEach(a => {
        a.href = 'control-center.html';
        if (a.classList.contains('sr-back')) a.textContent = 'חזרה למרכז הבקרה';
        a.addEventListener('click', (e) => { if (/control-center\.html/.test(document.referrer) && history.length > 1) { e.preventDefault(); saveState(); history.back(); } });
      });
    }
    try {
      const profile = await requireAuth();
      if (!profile) return;
    } catch (_) { return; }
    $('srAuth').hidden = true;
    $('srContent').hidden = false;
    bind();
    const q = (params.get('q') || '').trim();
    if (q) {
      params.delete('q');
      try { history.replaceState(null, '', location.pathname + (params.toString() ? '?' + params : '')); } catch(_) {}
      $('srRequest').value = q;
      runReport(q);
    } else {
      restoreState();
    }
    loadSaved();
  });
})();

