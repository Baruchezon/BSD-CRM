// ============================================================
// 10.12.2026 (ברוך): מסמכי תיק המכירה מגוגל דרייב, מתוך כרטיס העסק.
// הקבצים לא מועתקים למערכת — כל פעולה מושכת אותם ברגע זה מהדרייב דרך
// שרת המחולל, שבודק הרשאה כמו בכל המערכת (מלאה = הכל, אנונימי = רק
// התקציר האנונימי). מוצג תמיד רק הקובץ האחרון מכל סוג.
// פעולות: צפייה, הורדה, הדפסה, שליחה בוואטסאפ / במייל.
// מטמון קצר כדי שפתיחה תהיה מהירה: הרשימה נטענת עם פתיחת הכרטיס,
// והקובץ עצמו נמשך מראש ברגע שהחלון שלו נפתח.
// ============================================================
(function () {
  'use strict';

  const LIST_TTL = 60000;
  const lists = new Map();   // bizId -> { at, promise }
  const blobs = new Map();   // fileId:modified -> Promise<Blob>
  const TILE_BY_TYPE = { market: 'market_research', anonymous: 'anonymous_summary', full: 'full_summary', economic: 'economic_analysis', valuation: 'economic_analysis', other: 'other' };
  const HEB_MONTHS = ['ינואר','פברואר','מרץ','אפריל','מאי','יוני','יולי','אוגוסט','ספטמבר','אוקטובר','נובמבר','דצמבר'];

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
  function when(iso) {
    const d = new Date(iso);
    if (!Number.isFinite(d.getTime())) return '';
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${d.getDate()} ${HEB_MONTHS[d.getMonth()]} ${d.getFullYear()}, ${hh}:${mm}`;
  }
  function apiBase() {
    const configured = window.BSD_CONFIG?.CONNECTED_DOCUMENTS_API_URL;
    if (!configured) return null;
    const base = new URL(configured);
    if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash) return null;
    return base.origin;
  }
  async function call(path, { timeout = 30000 } = {}) {
    const origin = apiBase();
    if (!origin) throw new Error('החיבור לדרייב אינו מוגדר');
    const { data, error } = await window.supabaseClient.auth.getSession();
    if (error || !data?.session?.access_token) throw new Error('נדרשת התחברות מחדש');
    const response = await fetch(new URL(path, origin), {
      headers: { Authorization: 'Bearer ' + data.session.access_token },
      cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(timeout),
    });
    if (response.status === 401) throw new Error('נדרשת התחברות מחדש');
    if (response.status === 403) throw Object.assign(new Error('אין הרשאה למסמכי העסק'), { forbidden: true });
    if (response.status === 404) throw new Error('המסמך כבר לא בתיק המכירה. ייתכן שהופקה גרסה חדשה — רענן ונסה שוב.');
    if (response.status === 503 && (await response.clone().json().catch(()=>null))?.code === 'DRIVE_AUTH_REQUIRED')
      throw Object.assign(new Error('יש לחדש את הרשאת Google Drive בקונקט.'), {renewDrive:true});
    if (!response.ok) throw new Error('לא ניתן לקרוא מסמכים מהדרייב כרגע');
    return response;
  }
  const route = bizId => '/api/connect360/businesses/' + encodeURIComponent(bizId) + '/documents';

  function list(bizId, { force = false } = {}) {
    const hit = lists.get(bizId);
    if (!force && hit && Date.now() - hit.at < LIST_TTL) return hit.promise;
    const promise = call(route(bizId)).then(r => r.json()).catch(error => {
      lists.delete(bizId);
      throw error;
    });
    lists.set(bizId, { at: Date.now(), promise });
    return promise;
  }
  function cached(bizId) {
    const hit = lists.get(bizId);
    return hit && Date.now() - hit.at < LIST_TTL ? hit.promise : null;
  }
  function invalidate(bizId) { lists.delete(bizId); }

  function fetchBlob(bizId, file) {
    const key = file.id + ':' + (file.modifiedTime || '');
    if (!blobs.has(key)) {
      if (blobs.size > 12) blobs.delete(blobs.keys().next().value);
      const promise = call(route(bizId) + '/' + encodeURIComponent(file.id) + '?inline=1', { timeout: 60000 })
        .then(r => r.blob())
        .then(blob => new Blob([blob], { type: file.mimeType || blob.type || 'application/pdf' }))
        .catch(error => { blobs.delete(key); throw error; });
      blobs.set(key, promise);
    }
    return blobs.get(key);
  }

  async function findFile(bizId, fileId) {
    const result = await list(bizId);
    return { result, file: (result.documents || []).find(doc => doc.id === fileId) };
  }

  const isMobile = () => window.matchMedia('(max-width: 820px)').matches || /iPhone|iPad|Android/i.test(navigator.userAgent);

  // ---------- חלון הקובץ ----------
  async function openViewer(bizId, fileId) {
    let found;
    try { found = await findFile(bizId, fileId); } catch (error) { alert(error.message); return; }
    const { result, file } = found;
    if (!file) { alert('המסמך כבר לא בתיק המכירה. רענן ונסה שוב.'); return; }
    const full = result.access === 'full';
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-label', file.label || 'מסמך');
    dialog.className = 'bsd-drive-viewer';
    const mobile = isMobile();
    Object.assign(dialog.style, {
      width: mobile ? '96vw' : 'min(1000px, 94vw)', maxWidth: '96vw', padding: '0', border: '0', borderRadius: '12px',
      boxShadow: '0 20px 60px rgba(0,0,0,.35)', direction: 'rtl',
    });
    const btn = 'display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px;padding:8px 14px;border-radius:10px;font-size:15px;font-weight:700;text-decoration:none;cursor:pointer;border:1px solid #17365D;';
    dialog.innerHTML = `
      <div style="background:#17365D;color:#fff;padding:12px 16px;display:flex;justify-content:space-between;align-items:center;gap:10px;">
        <div style="min-width:0;">
          <div style="font-weight:800;font-size:17px;">📄 ${escapeHtml(file.label || 'מסמך')}</div>
          <div style="font-size:12px;opacity:.85;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(file.name)} · ${escapeHtml(when(file.modifiedTime))}</div>
        </div>
        <button type="button" data-act="close" style="${btn}background:transparent;color:#fff;border-color:#fff;min-height:38px;">סגור</button>
      </div>
      <div style="padding:12px 16px;">
        <div data-role="status" role="status" style="font-size:14px;color:#17365D;margin-bottom:8px;">טוען את הקובץ מהדרייב…</div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
          <a data-act="open" target="_blank" rel="noopener" style="${btn}background:#17365D;color:#fff;" aria-disabled="true">👁️ צפייה</a>
          <a data-act="download" style="${btn}background:#fff;color:#17365D;" aria-disabled="true">⬇️ הורדה</a>
          <button type="button" data-act="print" style="${btn}background:#fff;color:#17365D;" disabled>🖨️ הדפסה</button>
          ${full ? `
          <button type="button" data-act="api077" style="${btn}background:#096044;color:white" disabled>שליחה לבעל העסק ב 077</button>
          <button type="button" data-act="whatsapp" style="${btn}background:#25D366;color:#fff;border-color:#25D366;" disabled>💬 וואטסאפ</button>
          <button type="button" data-act="email" style="${btn}background:#C89B2C;color:#fff;border-color:#C89B2C;" disabled>✉️ מייל</button>` : ''}
        </div>
        ${mobile ? '' : '<iframe data-role="preview" title="תצוגת המסמך" style="display:block;width:100%;height:68vh;border:1px solid #e5e1d5;border-radius:8px;background:#f7f5ef;"></iframe>'}
      </div>`;
    document.body.append(dialog);
    const q = selector => dialog.querySelector(selector);
    const status = q('[data-role="status"]');
    let objectUrl = null;
    dialog.addEventListener('close', () => {
      if (objectUrl) window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
      dialog.remove();
    }, { once: true });
    q('[data-act="close"]').addEventListener('click', () => dialog.close());
    dialog.showModal();

    let blob;
    try {
      blob = await fetchBlob(bizId, file);
    } catch (error) {
      status.style.color = '#b00020';
      status.textContent = error instanceof TypeError ? 'אין חיבור לדרייב כרגע' : error.message;
      return;
    }
    if (!dialog.open) return;
    objectUrl = URL.createObjectURL(blob);
    status.textContent = '';
    const open = q('[data-act="open"]');
    open.href = objectUrl;
    open.removeAttribute('aria-disabled');
    const download = q('[data-act="download"]');
    download.href = objectUrl;
    download.download = file.name;
    download.removeAttribute('aria-disabled');
    const preview = q('[data-role="preview"]');
    if (preview) preview.src = objectUrl;
    const print = q('[data-act="print"]');
    print.disabled = false;
    print.addEventListener('click', () => {
      try {
        if (preview?.contentWindow) { preview.contentWindow.focus(); preview.contentWindow.print(); return; }
      } catch { /* נופלים לפתיחה בלשונית */ }
      window.open(objectUrl, '_blank', 'noopener');
      status.textContent = 'הקובץ נפתח — להדפסה בחר «הדפס» או «שתף ← הדפס» בתצוגה שנפתחה.';
    });

    const fileObject = new File([blob], file.name, { type: blob.type || 'application/pdf' });
    const api077=q('[data-act="api077"]');
    if(api077&&fileObject.type==='application/pdf'){api077.disabled=false;api077.onclick=()=>window.BSDWhatsApp.sendPackage({table:'businesses',id:bizId},'pdf',{files:[fileObject]});}
    const message = `${file.label || 'מסמך'} — BSD Business Brokers Israel`;
    async function share(channel) {
      if(!await BSDLanguage.hebrewOnly('businesses',bizId))return;
      if (navigator.canShare?.({ files: [fileObject] })) {
        try {
          await navigator.share({ files: [fileObject], title: file.label || file.name, text: message });
          return;
        } catch (error) {
          if (error?.name === 'AbortError') return;
        }
      }
      // מחשב: הקובץ יורד, ונפתחת הודעה מוכנה — מצרפים אליה את הקובץ שירד.
      download.click();
      if (channel === 'whatsapp') window.open('https://wa.me/?text=' + encodeURIComponent(message + ' (הקובץ מצורף)'), '_blank', 'noopener');
      else window.location.href = 'mailto:?subject=' + encodeURIComponent(message) + '&body=' + encodeURIComponent('מצורף ' + (file.label || 'המסמך') + '.\n\nBSD Business Brokers Israel\n077-4446707 | www.bsd-bbi.co.il');
      status.textContent = 'הקובץ ירד למחשב. צרף אותו להודעה שנפתחה.';
    }
    for (const channel of ['whatsapp', 'email']) {
      const control = q(`[data-act="${channel}"]`);
      if (!control) continue;
      control.disabled = false;
      control.addEventListener('click', () => share(channel));
    }
  }

  // ---------- רשימת מסמכים בכרטיס ----------
  function rowsHtml(bizId, documents) {
    return documents.map(doc => `
      <button type="button" onclick="BsdDriveDocs.openViewer('${escapeHtml(bizId)}','${escapeHtml(doc.id)}')"
        style="display:flex;width:100%;justify-content:space-between;align-items:center;gap:8px;text-align:right;background:#fff;border:1px solid #d9e2ef;border-inline-start:4px solid #17365D;border-radius:8px;padding:10px 12px;margin-bottom:6px;cursor:pointer;min-height:48px;">
        <span style="min-width:0;">
          <span style="font-weight:800;color:#17365D;">☁️ ${escapeHtml(doc.label)}</span>
          <span style="display:block;font-size:12px;color:#5a6172;">גרסה אחרונה · ${escapeHtml(when(doc.modifiedTime))}</span>
        </span>
        <span style="white-space:nowrap;font-weight:700;color:#17365D;">פתח ›</span>
      </button>`).join('');
  }

  const ICONS = { market: '📊', full: '📋', anonymous: '🕶️', economic: '💰', valuation: '💰', other: '📄' };
  function tilesHtml(bizId, documents) {
    if (!documents.length) return '';
    return `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px;">` + documents.map(doc => {
      const d = new Date(doc.modifiedTime);
      const date = Number.isFinite(d.getTime()) ? `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}` : '';
      return `
      <button type="button" onclick="BsdDriveDocs.openViewer('${escapeHtml(bizId)}','${escapeHtml(doc.id)}')" title="${escapeHtml(doc.name)}"
        style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;min-height:110px;padding:12px 8px;background:#fff;border:1px solid #d9e2ef;border-top:4px solid #17365D;border-radius:12px;cursor:pointer;box-shadow:0 1px 4px rgba(14,27,52,.08);text-align:center;">
        <span style="font-size:1.6rem;line-height:1;">${ICONS[doc.docType] || '📄'}</span>
        <span style="font-weight:800;color:#17365D;font-size:.95rem;">${escapeHtml(doc.label)}</span>
        <span style="font-size:.75rem;color:#5a6172;">☁️ ${escapeHtml(date)}</span>
      </button>`;
    }).join('') + '</div>';
  }

  function forTile(result, tileKey) {
    return (result?.documents || []).filter(doc => (TILE_BY_TYPE[doc.docType] || 'other') === tileKey);
  }

  // Request the same business-scoped PDF shown in the sales folder.
  // Server rechecks access, folder membership and current version on download.
  async function anonymousPdf(bizId, doc) {
    if (!doc || doc.docType !== 'anonymous' || doc.mimeType !== 'application/pdf' || !/^[a-zA-Z0-9_-]{10,}$/.test(doc.id)) {
      throw new Error('אפשר לצרף תקציר אנונימי בפורמט PDF בלבד.');
    }
    const response = await call(route(bizId) + '/' + encodeURIComponent(doc.id) + '?inline=1', { timeout: 60000 });
    const blob = await response.blob();
    if (blob.size < 500 || blob.size > 16000000 || await blob.slice(0,5).text() !== '%PDF-' ||
        !(await blob.slice(-1024).text()).includes('%%EOF')) throw new Error('הקובץ אינו PDF תקין או גדול מדי לשליחה.');
    return blob;
  }
  window.BsdDriveDocs = { anonymousPdf, list, cached, invalidate, openViewer, rowsHtml, tilesHtml, forTile, when, TILE_BY_TYPE };

  // ---------- מקטע «מסמכים בגוגל דרייב» בכרטיס העסק: נטען לבד ----------
  async function fillSection(section, force) {
    const bizId = section.dataset.connectedDriveBusiness;
    const status = section.querySelector('[data-connected-drive-status]');
    const box = section.querySelector('[data-connected-drive-files]');
    if (!bizId || !status || !box) return;
    status.textContent = 'קורא את תיק המכירה מגוגל דרייב…';
    try {
      const result = await list(bizId, { force });
      if (result.status === 'unlinked') status.textContent = 'לעסק עדיין אין מחיצה בדרייב. היא נפתחת דרך «מחולל קבצי גוגל».';
      else if (result.status === 'missing') status.textContent = 'המחיצה «תיק מכירה» חסרה בדרייב. לחיצה על «מחולל קבצי גוגל» משלימה אותה.';
      else if (!result.documents.length) status.textContent = 'עדיין אין מסמכים בתיק המכירה בדרייב.';
      else status.textContent = '';
      box.innerHTML = tilesHtml(bizId, result.documents || []);
    } catch (error) {
      if (error.forbidden) { section.hidden = true; return; }
      status.textContent = error instanceof TypeError ? 'החיבור לדרייב אינו זמין כרגע' : error.message;
      if(error.renewDrive){
        const role=await Promise.resolve(window.supabaseClient.rpc('estate_access')).catch(()=>null);
        if(role?.data!=='admin'||!section.isConnected)return;
        const link=document.createElement('a');
        link.href='drive-renew.html';link.target='_blank';link.rel='noopener noreferrer';
        link.className='btn btn-primary';link.style.fontSize='18px';
        link.textContent='חידוש החיבור לדרייב';status.append(' ',link);
      }
    }
  }
  const seen = new WeakSet();
  function scan() {
    document.querySelectorAll('[data-connected-drive-business]').forEach(section => {
      if (seen.has(section)) return;
      seen.add(section);
      void fillSection(section, false);
    });
  }
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('click', event => {
    const refresh = event.target.closest?.('[data-connected-drive-refresh]');
    const section = refresh?.closest('[data-connected-drive-business]');
    if (!section) return;
    event.stopImmediatePropagation();
    void fillSection(section, true);
  }, true);
  if (document.readyState !== 'loading') scan(); else document.addEventListener('DOMContentLoaded', scan);
})();
