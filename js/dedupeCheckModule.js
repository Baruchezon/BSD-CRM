// מנגנון מניעת כפילויות משותף - עסקים וקונים (31.08.2026)
// נטען ע"י businesses.html / leads.html / intake-form.html / buyer-form.html.
// אחראי רק על ה-UI (באנר בזמן הקלדה + דיאלוג לפני שמירה); הבדיקה עצמה
// מתבצעת מול בסיס הנתונים דרך bsd_check_business_duplicate/
// bsd_check_lead_duplicate (RPC), והאכיפה האמיתית (חסימה בפועל) קיימת
// בטריגר בצד השרת - זה כאן הוא רק שכבת נוחות/אזהרה מוקדמת למשתמש.

function bsdDupDebounce(fn, ms){
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms || 500); };
}

function bsdDupIsStrong(level){
  return level === 'phone' || level === 'name_owner' || level === 'id_number';
}

// --- באנר "בזמן הקלדה" (לא חוסם) - מוצג בתוך קונטיינר שכבר קיים בטופס ---
function bsdRenderDupBanner(containerId, matches, openFnName){
  const el = document.getElementById(containerId);
  if (!el) return;
  if (!matches || !matches.length){ el.style.display = 'none'; el.innerHTML = ''; return; }
  const strong = matches.filter(m => bsdDupIsStrong(m.match_level));
  const weak = matches.filter(m => !bsdDupIsStrong(m.match_level));
  const shown = (strong.length ? strong : weak).slice(0, 3);
  const rows = shown.map(m => {
    const label = m.internal_name || m.full_name || 'ללא שם';
    const sub = [m.owner_name, m.owner_phone || m.phone, m.business_number || m.client_number, m.status]
      .filter(Boolean).join(' · ');
    return `<div style="padding:6px 0;border-top:1px solid rgba(0,0,0,.08);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
      <div><b>${esc(label)}</b>${m.is_archived ? ' <span style="color:#999;">(ארכיון)</span>' : ''}<div style="font-size:.75rem;color:#777;">${esc(sub)}</div></div>
      <button type="button" class="btn btn-ghost" style="padding:3px 10px;font-size:.72rem;white-space:nowrap;" onclick="${openFnName}('${m.id}')">📂 פתח כרטיס קיים</button>
    </div>`;
  }).join('');
  const isStrong = strong.length > 0;
  const bg = isStrong ? '#fdeceb' : '#fff8e1';
  const border = isStrong ? '#e08a80' : '#e0c168';
  const title = isStrong
    ? '⚠️ קיים כבר במערכת כרטיס שעשוי להתאים לפרטים שהוזנו:'
    : '🔎 נמצא כרטיס בעל שם דומה. בדוק לפני יצירת כרטיס חדש:';
  el.style.display = 'block';
  el.style.cssText = `display:block;background:${bg};border:1px solid ${border};border-radius:8px;padding:10px 12px;margin-bottom:10px;font-size:.82rem;color:#4a3220;`;
  el.innerHTML = `<div style="font-weight:700;margin-bottom:2px;">${title}</div>${rows}`;
}

// --- דיאלוג חוסם לפני שמירה בפועל ---
// options: { matches, entityLabel }
// מחזיר Promise שמתממש ל-{action:'cancel'} | {action:'open', id} | {action:'override', reason}
function bsdShowDupConfirmDialog(options){
  const matches = options.matches || [];
  const strong = matches.filter(m => bsdDupIsStrong(m.match_level));
  const list = (strong.length ? strong : matches).slice(0, 5);
  // Top-level let bindings are not properties of window.
  const profile = options.profile || (typeof CURRENT_PROFILE !== 'undefined' ? CURRENT_PROFILE : window.CURRENT_PROFILE);
  // 06.12.2026: לא חוסמים אף תפקיד - «להמשיך בכל זאת» זמין לכולם (הנחיית ברוך)
  const canOverride = true;

  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(14,27,52,.6);display:flex;align-items:center;justify-content:center;z-index:600;padding:20px;';
  const rowsHtml = list.map(m => {
    const label = m.internal_name || m.full_name || 'ללא שם';
    const sub = [m.owner_name, m.owner_phone || m.phone, m.business_number || m.client_number, m.status]
      .filter(Boolean).join(' · ');
    return `<div style="padding:8px 0;border-top:1px solid #eee;">
      <div><b>${esc(label)}</b>${m.is_archived ? ' <span style="color:#999;">(ארכיון)</span>' : ''}</div>
      <div style="font-size:.78rem;color:#777;">${esc(sub)}</div>
      <button type="button" class="btn btn-ghost" style="margin-top:4px;padding:3px 12px;font-size:.75rem;" data-open-id="${m.id}">📂 פתח כרטיס קיים</button>
    </div>`;
  }).join('');

  overlay.innerHTML = `
    <div style="background:#fff;border-radius:14px;max-width:480px;width:100%;padding:22px 24px;box-shadow:0 20px 60px rgba(0,0,0,.4);max-height:88vh;overflow-y:auto;">
      <div style="font-size:1.05rem;font-weight:800;color:#8a2c1f;margin-bottom:4px;">⚠️ כבר קיים כרטיס כזה</div>
      <div style="font-size:.85rem;color:#555;margin-bottom:10px;">בדוק את הכרטיסים הבאים לפני יצירת כרטיס חדש:</div>
      <div id="bsdDupList">${rowsHtml}</div>
      ${canOverride ? `
        <div style="margin-top:14px;border-top:1px solid #eee;padding-top:12px;">
          <label style="font-size:.78rem;color:#777;">המשך יצירת כרטיס נוסף עם אותם פרטים. ניתן להוסיף הערה:</label>
          <input type="text" id="bsdDupOverrideReason" placeholder="לדוגמה: שני עסקים שונים עם אותו טלפון" style="width:100%;margin-top:4px;padding:8px;border:1px solid #ccc;border-radius:6px;box-sizing:border-box;">
        </div>` : ''}
      <div style="display:flex;gap:8px;margin-top:16px;justify-content:flex-end;flex-wrap:wrap;">
        <button type="button" class="btn btn-navy" id="bsdDupOpenFirstBtn">לפתוח את הכרטיס המקורי</button>
        ${canOverride ? `<button type="button" class="btn btn-ghost" style="color:#a33;" id="bsdDupOverrideBtn">להמשיך בכל זאת</button>` : ''}
        <button type="button" class="btn btn-ghost" id="bsdDupCancelBtn">להתעלם</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);

  return new Promise((resolve) => {
    overlay.querySelectorAll('[data-open-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-open-id');
        overlay.remove();
        resolve({ action: 'open', id });
      });
    });
    overlay.querySelector('#bsdDupCancelBtn').addEventListener('click', () => {
      overlay.remove();
      resolve({ action: 'cancel' });
    });
    const openFirst = overlay.querySelector('#bsdDupOpenFirstBtn');
    if (openFirst && list[0]) openFirst.addEventListener('click', () => { overlay.remove(); resolve({ action: 'open', id: list[0].id }); });
    const overrideBtn = overlay.querySelector('#bsdDupOverrideBtn');
    if (overrideBtn){
      overrideBtn.addEventListener('click', () => {
        const reasonEl = overlay.querySelector('#bsdDupOverrideReason');
        const reason = (reasonEl ? reasonEl.value.trim() : '') || 'המשתמש אישר יצירת כרטיס נוסף לאחר התראת כפילות';
        overlay.remove();
        resolve({ action: 'override', reason });
      });
    }
  });
}

// מפרש שגיאת PostgREST הנובעת מהטריגר בשרת (ERRCODE='BSD01') לאובייקט
// matches אחיד, כדי שאותו דיאלוג ישמש גם כרשת ביטחון אם מסיבה כלשהי
// הבדיקה המוקדמת בצד הלקוח לא רצה/פספסה (למשל race בין שני משתמשים).
function bsdParseServerDupError(error){
  if (!error || error.code !== 'BSD01') return null;
  try {
    const match = JSON.parse(error.details);
    return [match];
  } catch(e){
    return [];
  }
}

// =============================================================================
// 06.12.2026 (הנחיה קבועה של ברוך): אזהרת כפילות לכל כרטיס אדם - לעולם לא חוסמת.
// «לא ניתן להקיש שני לקוחות על אותו טלפון או פרטים זהים. תמיד תראה התראה שכבר
// יש כזה ואל תחסום. תן אפשרות להמשיך, להיכנס לכרטיס המקורי או להתעלם».
// הבדיקה מתבצעת ב-RPC אחד על פני כל טבלאות האנשים (leads / businesses-owner /
// brokers): bsd_person_dup_scan. הטריגר בשרת רק מסמן (possible_duplicates) ולא חוסם.
//
// משמעות שלוש הכפתורים:
//   «להמשיך בכל זאת»        - ממשיכים בשמירה (כרטיס כפול בכוונה). נרשם ביומן הביקורת.
//   «לפתוח את הכרטיס המקורי» - עוברים לכרטיס הקיים (בלי לשמור).
//   «להתעלם»                - סוגרים את ההתראה ונשארים בעריכה; כלום לא נשמר ולא נכפית שום
//                              החלטה. ההתראה לא חוזרת על אותו זוג באותו session (בלשונית).
// =============================================================================
const BSD_DUP_KIND_LABEL = { buyer:'קונה', seller:'מוכר', partner:'שותף/משקיע', owner:'בעל עסק', broker:'מתווך' };
const BSD_DUP_LEVEL_LABEL = { phone:'אותו טלפון', email:'אותו אימייל', id_number:'אותה ת.ז/ח.פ', name_details:'אותו שם ופרטים' };
const BSD_DUP_ACK_KEY = 'bsdDupAck.v1';

function bsdDupAckLoad(){
  try { return JSON.parse(sessionStorage.getItem(BSD_DUP_ACK_KEY) || '{}') || {}; } catch (e) { return {}; }
}
function bsdDupAckSave(map){
  try { sessionStorage.setItem(BSD_DUP_ACK_KEY, JSON.stringify(map)); } catch (e) { /* storage blocked: warn again, never block */ }
}
// מפתח "זוג": הכרטיס שנבדק (או חתימה של פרטים לכרטיס חדש) + הכרטיס שנמצא
function bsdDupSelfKey(spec){
  if (spec.id) return spec.table + ':' + spec.id;
  const f = spec.fields || {};
  const sig = [bsdDupDigits(f.phone), bsdDupDigits(f.phone2), String(f.email || '').trim().toLowerCase(),
    String(f.full_name || '').trim().toLowerCase()].join('|');
  return 'new:' + spec.table + ':' + sig;
}
function bsdDupDigits(v){ const d = String(v || '').replace(/\D/g, ''); return d.length >= 7 ? d.slice(-9) : ''; }
function bsdDupPairKey(selfKey, m){ return selfKey + '>' + m.table + ':' + m.id; }
function bsdDupFilterAcked(selfKey, matches){
  const ack = bsdDupAckLoad();
  return (matches || []).filter(m => !ack[bsdDupPairKey(selfKey, m)]);
}
function bsdDupMarkAcked(selfKey, matches){
  const ack = bsdDupAckLoad();
  (matches || []).forEach(m => { ack[bsdDupPairKey(selfKey, m)] = Date.now(); });
  bsdDupAckSave(ack);
}

function bsdDupCardUrl(m){
  const base = m.table === 'businesses' ? 'businesses.html' : m.table === 'brokers' ? 'brokers.html' : 'leads.html';
  return base + '?open=' + encodeURIComponent(m.id);
}
function bsdDupMatchTitle(m){
  const kind = BSD_DUP_KIND_LABEL[m.kind] || 'כרטיס';
  const name = m.name || m.internal_name || 'ללא שם';
  return { kind, name };
}

// הבדיקה עצמה. spec = { table, id, kind, fields:{full_name, phone, phone2, email, id_number, city, company},
//   includeArchived, original } - ב-original (עריכה) משווים: אם שדות הזיהוי לא השתנו - לא בודקים.
async function bsdFindPersonDuplicates(spec){
  try {
    const sb = window.supabaseClient;
    if (!sb) return [];
    const f = spec.fields || {};
    if (spec.id && spec.original){
      const o = spec.original;
      const same = ['full_name','phone','phone2','email','id_number','city','company'].every(k => {
        const a = String(f[k] == null ? '' : f[k]).trim().toLowerCase();
        const b = String(o[k] == null ? '' : o[k]).trim().toLowerCase();
        return a === b;
      });
      if (same) return [];
    }
    const { data, error } = await sb.rpc('bsd_person_dup_scan', {
      p_table: spec.table, p_id: spec.id || null, p_kind: spec.kind || null,
      p_full_name: f.full_name || null, p_phone: f.phone || null, p_phone2: f.phone2 || null,
      p_email: f.email || null, p_id_number: f.id_number || null, p_city: f.city || null,
      p_company: f.company || null, p_include_archived: spec.includeArchived !== false
    });
    if (error || !Array.isArray(data)) return [];   // a failed check never blocks a save
    return data;
  } catch (e) { return []; }
}

// הדיאלוג: שלושה כפתורים לכולם (לא תלוי תפקיד). מחזיר {action:'continue'|'open'|'ignore', match}
function bsdShowPersonDupDialog(options){
  const matches = (options.matches || []).slice(0, 5);
  const overlay = document.createElement('div');
  overlay.setAttribute('role', 'alertdialog');
  overlay.setAttribute('aria-label', 'כבר קיים כרטיס כזה');
  overlay.dir = 'rtl';
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(14,27,52,.6);display:flex;align-items:center;justify-content:center;z-index:900;padding:16px;';
  const rows = matches.map((m, i) => {
    const t = bsdDupMatchTitle(m);
    const sub = [BSD_DUP_LEVEL_LABEL[m.match_level], m.phone, m.number, m.status, m.is_archived ? 'בארכיון' : ''].filter(Boolean).join(' · ');
    const biz = m.table === 'businesses' && m.internal_name ? ' · ' + m.internal_name : '';
    return `<div style="padding:7px 0;border-top:1px solid #eee;display:flex;justify-content:space-between;gap:8px;align-items:center;">
      <div style="min-width:0;"><b>${esc(t.name)}</b>${esc(biz)} <span style="color:#8a2c1f;font-size:.74rem;">(${esc(t.kind)})</span>
        <div style="font-size:.76rem;color:#777;">${esc(sub)}</div></div>
      ${matches.length > 1 ? `<button type="button" class="btn btn-ghost" style="padding:2px 10px;font-size:.72rem;white-space:nowrap;" data-open-idx="${i}">פתח</button>` : ''}
    </div>`;
  }).join('');
  overlay.innerHTML = `
    <div style="background:#fff;border-radius:14px;max-width:460px;width:100%;padding:18px 20px;box-shadow:0 20px 60px rgba(0,0,0,.4);max-height:88vh;overflow-y:auto;">
      <div style="font-size:1.05rem;font-weight:800;color:#8a2c1f;">⚠️ כבר קיים כרטיס כזה</div>
      <div style="font-size:.82rem;color:#555;margin:2px 0 8px;">${esc(options.intro || 'נמצא במערכת כרטיס עם אותו טלפון או פרטים זהים. הפעולה לא נחסמת - ההחלטה שלך:')}</div>
      <div>${rows}</div>
      <div style="display:flex;gap:6px;margin-top:14px;flex-wrap:wrap;justify-content:flex-start;">
        <button type="button" class="btn btn-navy" data-act="open">לפתוח את הכרטיס המקורי</button>
        <button type="button" class="btn btn-ghost" style="color:#a33;" data-act="continue">להמשיך בכל זאת</button>
        <button type="button" class="btn btn-ghost" data-act="ignore">להתעלם</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  return new Promise(resolve => {
    const done = (action, match) => { document.removeEventListener('keydown', onKey, true); overlay.remove(); resolve({ action, match: match || matches[0] }); };
    const onKey = ev => { if (ev.key === 'Escape'){ ev.stopPropagation(); done('ignore'); } };
    document.addEventListener('keydown', onKey, true);
    overlay.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => done(b.getAttribute('data-act'))));
    overlay.querySelectorAll('[data-open-idx]').forEach(b => b.addEventListener('click', () => done('open', matches[Number(b.getAttribute('data-open-idx'))])));
  });
}

// שמירה (יצירה/עריכה): מחזיר {proceed:boolean, override:string|null}. 'open' עובר לכרטיס (opts.openCard או ניווט).
// לעולם לא חוסם בגלל כשל בדיקה. ignore => proceed=false (נשארים בטופס, כלום לא נשמר, ולא מציקים שוב).
async function bsdGuardPersonSave(spec, opts){
  opts = opts || {};
  const found = await bsdFindPersonDuplicates(spec);
  const selfKey = bsdDupSelfKey(spec);
  const fresh = bsdDupFilterAcked(selfKey, found);
  if (!fresh.length) return { proceed: true, override: null };
  const decision = await bsdShowPersonDupDialog({ matches: fresh, intro: opts.intro });
  bsdDupMarkAcked(selfKey, fresh);
  if (decision.action === 'continue') return { proceed: true, override: 'המשתמש אישר המשך לאחר התראת כפילות (' + fresh.map(m => m.table + ':' + m.id).join(',') + ')' };
  if (decision.action === 'open'){
    if (typeof opts.openCard === 'function') opts.openCard(decision.match);
    else window.location.href = bsdDupCardUrl(decision.match);
    return { proceed: false, override: null, opened: true };
  }
  return { proceed: false, override: null, ignored: true };
}

// פתיחת כרטיס קיים: אותה התראה (בלי שמירה). continue/ignore = סוגרים וממשיכים לעבוד בכרטיס.
async function bsdWarnCardDuplicates(spec, opts){
  opts = opts || {};
  try {
    if (!spec || !spec.id) return;
    window.__bsdDupBusy = window.__bsdDupBusy || {};
    const busyKey = bsdDupSelfKey(spec);
    if (window.__bsdDupBusy[busyKey]) return;
    window.__bsdDupBusy[busyKey] = true;
    setTimeout(() => { delete window.__bsdDupBusy[busyKey]; }, 4000);
    const found = await bsdFindPersonDuplicates(Object.assign({}, spec, { original: null, includeArchived: false }));
    const selfKey = bsdDupSelfKey(spec);
    const fresh = bsdDupFilterAcked(selfKey, found);
    if (!fresh.length) return;
    const decision = await bsdShowPersonDupDialog({ matches: fresh, intro: 'לכרטיס הזה יש כרטיס נוסף עם אותו טלפון או פרטים זהים:' });
    bsdDupMarkAcked(selfKey, fresh);
    if (decision.action === 'open'){
      if (typeof opts.openCard === 'function') opts.openCard(decision.match);
      else window.location.href = bsdDupCardUrl(decision.match);
    }
  } catch (e) { /* a warning must never break opening a card */ }
}
