// ============================================================
// BSD CRM — מודול "תיק מכירה" בכרטיס עסק
// ------------------------------------------------------------
// טבלת business_sale_files (מטא-דאטה) + bucket business-files הקיים
// (נתיב: <businessId>/sale-file/<category>/<timestamp>__<שם מקודד>).
// הקטגוריות מנוהלות כאן בקוד (לא ב-DB) כדי שיהיה אפשר להוסיף
// קטגוריה חדשה בעתיד בלי migration - ר' סעיף 6 בהנחיות.
// שכבת ההרשאה האמיתית היא ה-RLS (migrations/2026-08-14_sale_file_module.sql);
// הבדיקות כאן הן נוחות ממשק בלבד ולא תחליף לה.
// ============================================================

// ------------------------------------------------------------------
// 6 buckets exactly as specified (29.08.2026), replacing the previous
// 6 raw-category tiles whose labels/mapping didn't match what's actually
// needed (e.g. market-research files had no tile of their own and landed
// under "מסמכים נוספים"; "מצגת אנונימית"/"הערכת שווי" didn't match the
// Sale File Builder's real document types). Each bucket carries the real
// DB (category, document_type) pair to WRITE when a file is filed into it
// (manual upload or category change) - see sfBucketKeyForFile() below for
// the READ side, which maps existing rows (including legacy ones written
// before this scheme, verified against real production data) into the
// same 6 buckets.
const SALE_FILE_CATEGORIES = [
  { key: 'anonymous_summary', label: 'תקציר אנונימי', icon: '🕶️', confidentiality: 1, dbCategory: 'exec_summary',     dbDocumentType: 'anonymous_summary' },
  { key: 'full_summary',      label: 'פרופיל עסק',     icon: '📋', confidentiality: 2, dbCategory: 'exec_summary',     dbDocumentType: 'internal_full_summary' },
  { key: 'market_research',   label: 'חקר שוק',        icon: '📊', confidentiality: 2, dbCategory: 'other',            dbDocumentType: 'market_research' },
  { key: 'economic_analysis', label: 'ניתוח כלכלי',    icon: '💰', confidentiality: 2, dbCategory: 'economic_analysis', dbDocumentType: null },
  { key: 'business_photo',    label: 'תמונות העסק',         icon: '🖼️', confidentiality: 1, dbCategory: 'business_photo',   dbDocumentType: null },
  { key: 'other',             label: 'קבצים נוספים',   icon: '📁', confidentiality: 2, dbCategory: 'other',            dbDocumentType: null },
];
const SALE_FILE_MAX_MB = 20;
const SF_VERSIONED_KEYS = ['anonymous_summary', 'full_summary', 'market_research', 'economic_analysis'];
let SF_VERSION_BY_CATEGORY = {};
const SALE_FILE_MAX_PHOTOS = 3;
const SALE_FILE_BUCKET = 'business-files';

function sfCategoryMeta(key){
  return SALE_FILE_CATEGORIES.find(c => c.key === key) || { key, label: key, icon: '📁', confidentiality: 2, dbCategory: 'other', dbDocumentType: null };
}

// Maps a real DB row (raw category + document_type, however it was written -
// including legacy rows from before this bucket scheme) to one of the 6
// display buckets above. Verified against every distinct (category,
// document_type) combination actually present in production before writing
// this (8 combos, 25 active rows) - not guessed:
//  business_photo/null, exec_summary/null, economic_analysis/null, other/null,
//  anon_presentation/null, exec_summary/anonymous_summary,
//  exec_summary/internal_full_summary, exec_summary/client_report.
function sfBucketKeyForFile(f){
  if (f.category === 'anon_presentation') return 'anonymous_summary'; // legacy raw category, pre-dates this scheme
  if (f.category === 'exec_summary'){
    // Only a real 'anonymous_summary' document_type counts as the anonymous
    // bucket; everything else under exec_summary (null, internal_full_summary,
    // short_summary, client_report) defaults to "פרופיל עסק" (formerly "תקציר מלא") - all of those are
    // internal/full-style documents, never anonymous ones.
    return f.document_type === 'anonymous_summary' ? 'anonymous_summary' : 'full_summary';
  }
  if (f.category === 'economic_analysis' || f.category === 'valuation') return 'economic_analysis';
  if (f.category === 'business_photo') return 'business_photo';
  if (f.category === 'other') return f.document_type === 'market_research' ? 'market_research' : 'other';
  return 'other'; // safety net for any category value not seen in the data above
}

// אבחון אמיתי של כשל העלאה - לא מסתפק בהודעה שהמערכת מציגה למשתמש.
// בודק: פרטי השגיאה המדויקים, האם יש session תקף בכלל, והאם יש חיבור רשת
// חי לשרת Supabase באותו רגע - ומציג הכל על המסך (alert חוסם כדי שאפשר
// לצלם מסך לפני שהוא נעלם) כי אין גישת Chrome Remote Debugging למכשיר.
async function sfDiagnoseUploadFailure(err, rawFile){
  const lines = ['--- אבחון שגיאת העלאה ---'];
  lines.push(`קובץ: ${rawFile ? rawFile.name : '?'} | גודל: ${rawFile ? rawFile.size : '?'} bytes | type: ${rawFile ? (rawFile.type || '(ריק)') : '?'}`);
  lines.push(`שם שגיאה (err.name): ${(err && err.name) || '?'}`);
  lines.push(`הודעת שגיאה (err.message): ${(err && err.message) || '?'}`);
  lines.push(`navigator.onLine: ${typeof navigator !== 'undefined' ? navigator.onLine : '?'}`);
  try {
    const { data: sessionData, error: sessErr } = await window.supabaseClient.auth.getSession();
    const s = sessionData && sessionData.session;
    lines.push(`יש session פעיל: ${!!s}`);
    if (s) lines.push(`ה-session פג תוקף ב: ${new Date(s.expires_at * 1000).toLocaleString('he-IL')}`);
    if (sessErr) lines.push(`שגיאת session: ${sessErr.message}`);
  } catch(e){ lines.push(`שגיאה בבדיקת session: ${e.message}`); }
  try {
    const t0 = Date.now();
    const res = await fetch(window.BSD_CONFIG.SUPABASE_URL + '/auth/v1/health');
    lines.push(`בדיקת חיבור לשרת (auth/v1/health): הצליחה - status ${res.status}, ${Date.now() - t0}ms`);
  } catch(e){ lines.push(`בדיקת חיבור לשרת (auth/v1/health): נכשלה - ${e.name}: ${e.message}`); }
  try {
    const t0 = Date.now();
    const res = await fetch(window.BSD_CONFIG.SUPABASE_URL + '/storage/v1/bucket/' + SALE_FILE_BUCKET, {
      headers: { 'apikey': window.BSD_CONFIG.SUPABASE_PUBLISHABLE_KEY, 'Authorization': 'Bearer ' + window.BSD_CONFIG.SUPABASE_PUBLISHABLE_KEY }
    });
    lines.push(`בדיקת חיבור ל-Storage bucket: status ${res.status}, ${Date.now() - t0}ms`);
  } catch(e){ lines.push(`בדיקת חיבור ל-Storage bucket: נכשלה - ${e.name}: ${e.message}`); }
  console.error(lines.join('\n'));
  return lines.join('\n');
}

function sfIsImageFile(file){
  if (!file) return false;
  const type = String(file.type || '').toLowerCase();
  if (type.startsWith('image/')) return true;
  if (type && type !== 'application/octet-stream') return false;
  return /\.(jpe?g|png|gif|webp|heic|heif|bmp)$/i.test(file.name || '');
}

function sfSaleFileStoragePath(bizId, categoryKey, fileName, now, rand){
  const extMatch = String(fileName || '').match(/\.[A-Za-z0-9]+$/);
  const safeExt = extMatch ? extMatch[0].toLowerCase() : '';
  const safeRand = rand || Math.random().toString(36).slice(2, 8);
  const stamp = now || Date.now();
  return `${bizId}/sale-file/${categoryKey}/${stamp}_${safeRand}${safeExt}`;
}

// Fields written for a manual upload. The bucket key (what the card shows)
// is not always the DB category: market research is other+document_type,
// which is also how the seller portal picks the latest file.
function sfManualUploadFields(categoryKey, rawFile, storedFile, path, bizId, userId){
  const cat = sfCategoryMeta(categoryKey);
  if (!SALE_FILE_CATEGORIES.some(c => c.key === categoryKey)) throw new Error('קטגוריה לא מזוהה');
  const ext = (String(rawFile.name || '').match(/\.[A-Za-z0-9]+$/) || [''])[0];
  return {
    business_id: bizId,
    category: cat.dbCategory,
    document_type: cat.dbDocumentType,
    file_name: rawFile.name,
    storage_path: path,
    file_type: rawFile.type || ext,
    file_size: storedFile.size,
    confidentiality_level: cat.confidentiality,
    uploaded_by: userId,
    source: 'manual_upload',
    status: 'active',
  };
}

function sfHebrewUploadError(message){
  const m = String(message || '');
  if (/document_type/i.test(m) && /check|constraint/i.test(m)) return 'סוג המסמך לא מורשה בשמירה. נסה שוב, או פנה למנהל. (' + m + ')';
  if (/row-level security|42501|permission denied|new row violates/i.test(m)) return 'אין הרשאה לשמור את הקובץ בתיק המכירה. צריך הרשאת העלאה (מנהל, או «העלאת קבצי תיק מכירה»).';
  if (/Failed to fetch|network error|Load failed/i.test(m)) return 'ההעלאה נכשלה בגלל בעיית רשת. בדוק את החיבור ונסה שוב.';
  if (/אין session|AuthSessionMissing|JWT|401/i.test(m)) return 'ההתחברות פגה. התחבר מחדש ונסה להעלות שוב.';
  return m || 'ההעלאה נכשלה';
}

function sfIsAdminOrManager(){
  return !!CURRENT_PROFILE && (CURRENT_PROFILE.role === 'admin' || CURRENT_PROFILE.role === 'manager');
}

function sfCanUpload(){
  if (!CURRENT_PROFILE) return false;
  return sfIsAdminOrManager() || !!CURRENT_PROFILE.can_upload_sale_files;
}

// ניהול (שינוי שם/קטגוריה/מחיקה) על קובץ ספציפי: admin/manager תמיד;
// מעבר לזה, ה-RLS (sale_files_upload_permitted_update) מתיר עדכון רק לקובץ
// שהמשתמש עצמו העלה - הכפתורים חייבים לשקף בדיוק את אותו תנאי, אחרת
// הכפתור מוצג אך הפעולה נכשלת בשרת בשקט.
function sfCanManageFile(file){
  if (sfIsAdminOrManager()) return true;
  return !!CURRENT_PROFILE && !!CURRENT_PROFILE.can_upload_sale_files && file.uploaded_by === CURRENT_PROFILE.id;
}

let SF_CURRENT_BIZ = null;
let SF_OPEN_CATEGORY = null;
let SF_FILES_BY_CATEGORY = {};
let SF_SEND_BUYERS_CACHE = null;
let SF_SEND_BROKERS_CACHE = null;   // 03.09.2026 (מודול מתווכים) - מקביל ל-SF_SEND_BUYERS_CACHE, לא מחליף אותו
// 05.09.2026 (שליחה לבעל העסק): מקביל ל-SF_SEND_BUYERS_CACHE/SF_SEND_BROKERS_CACHE,
// אבל תמיד אובייקט יחיד (לא מפתח לפי id) - יש בעל עסק אחד בלבד לכל עסק, אין בחירה מרשימה.
let SF_SEND_OWNER_CACHE = null;
let SF_SEND_RECIPIENT_TYPE = 'buyer';   // 'buyer' | 'broker' | 'owner' - איזה select/אזור גלוי כרגע במודאל השליחה
let SF_PENDING_SEND = null;             // הנמען והקבצים שנבחרו בתצוגה המקדימה — לא בתוך onclick
// 19.10.2026: חיפוש ידני במודאל «שליחת חומרים». הרשימה הריקה נשארת כל הקונים
// (כמו קודם); ברגע שמקלידים, הסינון רץ על כל הקונים הפעילים שנטענו — לא על
// חלון קצר של ה-select. SF_SEND_BUYER_ROWS הוא המערך המלא, לפי סדר השליפה.
let SF_SEND_BUYER_ROWS = [];
let SF_SEND_MATCH_BY_BUYER = {};
let SF_SEND_BUYER_HL = -1;

// 10.12.2026 (ברוך): בכל ריבוע מוצג גם הקובץ האחרון מאותו סוג שנמצא בתיק המכירה בגוגל דרייב
// (למשל חקר שוק שהמחולל הפיק). הקובץ לא מועתק למערכת — לחיצה מושכת אותו מהדרייב.
let SF_DRIVE_RESULT = null;
let SF_DRIVE_BIZ = null;
function sfDriveDocsFor(key){
  return SF_DRIVE_RESULT && window.BsdDriveDocs ? window.BsdDriveDocs.forTile(SF_DRIVE_RESULT, key) : [];
}
function sfDriveBadgeHtml(key){
  const docs = sfDriveDocsFor(key);
  if (!docs.length) return '';
  const latest = docs[0];
  const d = new Date(latest.modifiedTime);
  const short = Number.isFinite(d.getTime()) ? `${d.getDate()}.${d.getMonth() + 1}` : '';
  return `<div style="margin-top:4px;font-size:.66rem;font-weight:800;color:#fff;background:#17365D;border-radius:8px;padding:2px 6px;display:inline-block;">☁️ דרייב${short ? ' · ' + short : ''}</div>`;
}
function sfDriveRowsHtml(bizId, key){
  const docs = sfDriveDocsFor(key);
  return docs.length && window.BsdDriveDocs ? window.BsdDriveDocs.rowsHtml(bizId, docs) : '';
}
function sfCountText(n){ return `${n} ${n === 1 ? 'קובץ' : 'קבצים'}`; }
function sfApplyDriveDocs(bizId){
  if (SF_DRIVE_BIZ !== bizId) return;
  document.querySelectorAll('[data-sf-count]').forEach(el => {
    if(el.dataset.sfCount==='business_photo')return;
    el.textContent = sfCountText(Number(el.dataset.sfLocal || 0) + sfDriveDocsFor(el.dataset.sfCount).length);
  });
  document.querySelectorAll('[data-sf-drive-badge]').forEach(el => { el.innerHTML = sfDriveBadgeHtml(el.dataset.sfDriveBadge); });
  document.querySelectorAll('[data-sf-drive-rows]').forEach(el => { el.innerHTML = sfDriveRowsHtml(bizId, el.dataset.sfDriveRows); });
}
function sfLoadDriveDocs(bizId){
  if (!window.BsdDriveDocs) return;
  if (SF_DRIVE_BIZ !== bizId) SF_DRIVE_RESULT = null;
  SF_DRIVE_BIZ = bizId;
  window.BsdDriveDocs.list(bizId).then(result => {
    if (SF_DRIVE_BIZ !== bizId) return;
    SF_DRIVE_RESULT = result;
    sfApplyDriveDocs(bizId);
  }).catch(() => {});
}

async function loadSaleFileModule(bizId){
  SF_CURRENT_BIZ = bizId;
  const box = document.getElementById('saleFileModuleBox');
  if (!box) return;
  const { data, error } = await window.supabaseClient
    .from('business_sale_files')
    .select('*')
    .eq('business_id', bizId)
    .eq('status', 'active')
    .order('created_at', { ascending: false });
  if (error){
    box.innerHTML = `<span style="color:#b3402c;">שגיאה בטעינת תיק המכירה: ${esc(error.message)}</span>`;
    return;
  }
  // Versions per type (13.10.2026): how many PDFs of the type were ever saved
  // (active or retired, the old «תקציר קצר» type not counted). Same rule as the portal.
  SF_VERSION_BY_CATEGORY = {};
  try {
    const { data: allRows } = await window.supabaseClient
      .from('business_sale_files').select('id,category,document_type,file_name,file_type')
      .eq('business_id', bizId);
    (allRows || []).forEach(f => {
      if (f.document_type === 'short_summary') return;
      if (!(f.file_type === 'application/pdf' || /\.pdf$/i.test(f.file_name || ''))) return;
      const k = sfBucketKeyForFile(f);
      SF_VERSION_BY_CATEGORY[k] = (SF_VERSION_BY_CATEGORY[k] || 0) + 1;
    });
  } catch (_e) { SF_VERSION_BY_CATEGORY = {}; }
  SF_FILES_BY_CATEGORY = {};
  (data || []).forEach(f => {
    const bucket = sfBucketKeyForFile(f);
    (SF_FILES_BY_CATEGORY[bucket] = SF_FILES_BY_CATEGORY[bucket] || []).push(f);
  });
  renderSaleFileCards(bizId);
  sfLoadDriveDocs(bizId);
  // Sign every file in one request while the card is open, so צפייה does not
  // wait on createSignedUrl. Bytes are prefetched only after a category click.
  if (window.bsdPrefetchPrivateFiles){
    window.bsdPrefetchPrivateFiles(SALE_FILE_BUCKET, (data || []).map(f => f.storage_path)).catch(() => {});
  }
  // רענון הסימון "מצגת אנונימית: יש/אין" ברשימה הראשית של עסקים, אם היא טעונה כרגע
  if (typeof loadAnonPresentationIndicator === 'function' && typeof renderTable === 'function'){
    loadAnonPresentationIndicator().then(renderTable).catch(()=>{});
  }
}

function renderSaleFileCards(bizId){
  const box = document.getElementById('saleFileModuleBox');
  if (!box) return;
  box.innerHTML = `
    ${document.getElementById('bizDistributionFiles') ? '' : `
    <div style="display:flex;justify-content:flex-end;margin-bottom:8px;">
      <button type="button" class="btn btn-primary" style="font-size:.78rem;padding:6px 14px;" onclick="sfOpenSendModalForCurrentBiz('${bizId}')">📤 שלח לקונה / מתווך</button>
    </div>`}
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(100px,1fr));gap:8px;">
      ${SALE_FILE_CATEGORIES.map(cat => {
        const count = (SF_FILES_BY_CATEGORY[cat.key] || []).length;
        const ver = SF_VERSIONED_KEYS.includes(cat.key) && count ? Math.max(1, SF_VERSION_BY_CATEGORY[cat.key] || 1) : 0;
        return `
        <div class="sf-card" onclick="openSaleFileCategory('${bizId}','${cat.key}')" style="cursor:pointer;background:#fff;border:1px solid #e5e1d5;border-radius:10px;padding:10px 6px 12px;text-align:center;box-shadow:0 1px 4px rgba(14,27,52,.07);transition:transform .16s cubic-bezier(.34,1.56,.64,1),box-shadow .16s ease;min-height:70px;">
          <div style="font-size:1.15rem;margin-bottom:3px;">${cat.icon}</div>
          <div style="font-weight:700;font-size:.72rem;color:#0e1b34;line-height:1.3;">${esc(cat.label)}${ver ? ` <span class="sf-ver" style="color:#1a4d8f;">· גרסה ${ver}</span>` : ''}</div>
          <div data-sf-count="${cat.key}" data-sf-local="${count}" style="font-size:.68rem;color:#8a93ab;margin-top:3px;">${cat.key === 'business_photo' ? 'תמונות בדרייב' : sfCountText(count + sfDriveDocsFor(cat.key).length)}</div>
          <div data-sf-drive-badge="${cat.key}">${sfDriveBadgeHtml(cat.key)}</div>
        </div>`;
      }).join('')}
    </div>
    <div id="saleFileCategoryPanel" style="margin-top:14px;"></div>
  `;
  if (!document.getElementById('sfCardHoverStyle')){
    const style = document.createElement('style');
    style.id = 'sfCardHoverStyle';
    style.textContent = '.sf-card:hover{transform:translateY(-3px);box-shadow:0 8px 20px rgba(14,27,52,.16);}.sf-card:active{transform:translateY(1px) scale(.97);box-shadow:0 2px 6px rgba(14,27,52,.14);}';
    document.head.appendChild(style);
  }
}

// 30.08.2026: תוקן באג אמיתי שנמצא בבדיקה - openSendToBuyerModal הייתה
// פונקציה קיימת אבל בלי שום כפתור בממשק שקורא לה בפועל (קוד "יתום").
// הכפתור מעל נוסף עכשיו; העטיפה הזו רק פותרת את שם העסק מתוך ה-cache
// הגלובלי הקיים (ALL_BIZ) כדי לא לשנות את חתימת הפונקציה עצמה.
function sfOpenSendModalForCurrentBiz(bizId){
  const biz = (typeof ALL_BIZ !== 'undefined' ? ALL_BIZ : []).find(b => b.id === bizId);
  const bizName = (biz && (biz.internal_name || biz.anonymous_name)) || 'עסק';
  openSendToBuyerModal(bizId, bizName);
}

// ---------------------------------------------------------------
// תיעוד מקור/גרסה (26.08.2026) - קבצים שנוצרו אוטומטית ע"י מודול
// התקצירים משתייכים ל-version_group_id משותף; מציגים רק את הגרסה
// האחרונה כשורה ראשית, עם קישור להרחבת היסטוריית הגרסאות הקודמות.
// קבצים שהועלו ידנית (source='manual_upload' או ריק, קבצים ישנים
// מלפני המיגרציה) ממשיכים להתנהג בדיוק כמו קודם - שום שינוי התנהגות.
// ---------------------------------------------------------------
function sfGroupForDisplay(files){
  const grouped = {}; // version_group_id -> [files]
  const standalone = [];
  files.forEach(f => {
    if (f.version_group_id){
      (grouped[f.version_group_id] = grouped[f.version_group_id] || []).push(f);
    } else {
      standalone.push(f);
    }
  });
  const primaryRows = [];
  Object.values(grouped).forEach(group => {
    group.sort((a,b) => (b.version_number||1) - (a.version_number||1));
    primaryRows.push({ latest: group[0], history: group.slice(1) });
  });
  standalone.forEach(f => primaryRows.push({ latest: f, history: [] }));
  primaryRows.sort((a,b) => new Date(b.latest.created_at) - new Date(a.latest.created_at));
  return primaryRows;
}

function sfSourceBadge(f){
  if (f.source !== 'auto_generated') return '';
  const typeLabel = f.document_type === 'short_summary' ? 'תקציר קצר'
    : f.document_type === 'internal_full_summary' ? 'פרופיל עסק'
    : f.document_type === 'anonymous_summary' ? 'תקציר אנונימי'
    : 'נוצר אוטומטית';
  return `<span style="background:#eaf1fb;color:#1a4d8f;border-radius:6px;padding:1px 7px;font-size:.68rem;font-weight:700;white-space:nowrap;">🤖 ${esc(typeLabel)} · גרסה ${f.version_number||1}</span>`;
}

function toggleSfVersionHistory(groupId){
  const el = document.getElementById('sfHistory_' + groupId);
  if (el) el.style.display = el.style.display === 'none' ? 'block' : 'none';
}

function openSaleFileCategory(bizId, categoryKey){
  const cat = sfCategoryMeta(categoryKey);
  const files = SF_FILES_BY_CATEGORY[categoryKey] || [];
  const panel = document.getElementById('saleFileCategoryPanel');
  if (!panel) return;
  SF_OPEN_CATEGORY = categoryKey;
  const canUpload = sfCanUpload();
  const isPhotoCat = categoryKey === 'business_photo';
  const onAndroid = typeof isAndroidMobile === 'function' && isAndroidMobile();
  const rows = sfGroupForDisplay(files);
  const canSelectFiles = rows.some(r => sfCanManageFile(r.latest));
  // 30.08.2026: הוסר "הפקת תקציר PDF חדש" (היה כאן כפילות מיותרת מול
  // הפקת התקצירים הקיימת כבר במקום אחר בתיק המכירה - לפי הנחיה מפורשת).
  // generateAndSaveSummaryPdf עצמה לא נמחקה, רק הכפתורים כאן שקראו לה.
  panel.innerHTML = `
    <div style="background:#f7f5ef;border-radius:12px;padding:14px 16px;">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
        <div style="font-weight:700;color:#0e1b34;">${cat.icon} ${esc(cat.label)}</div>
        <button type="button" class="btn btn-ghost" style="padding:2px 10px;font-size:.75rem;" onclick="document.getElementById('saleFileCategoryPanel').innerHTML=''">סגור</button>
      </div>
      ${canSelectFiles ? `
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px;">
        <label style="display:flex;align-items:center;gap:6px;font-size:.8rem;font-weight:700;cursor:pointer;">
          <input type="checkbox" id="sfSelectAll" onchange="sfToggleSelectAll(this.checked)" style="width:16px;height:16px;margin:0;">
          בחר הכל
        </label>
        <button type="button" class="btn btn-ghost" style="padding:2px 10px;font-size:.75rem;color:#b3402c;" onclick="deleteSelectedSaleFiles()">מחק נבחרים</button>
      </div>` : ''}
      ${isPhotoCat ? '<div data-bsd-drive-photo-gallery></div>' : `<div data-sf-drive-rows="${categoryKey}">${sfDriveRowsHtml(bizId, categoryKey)}</div>`}
      ${isPhotoCat && rows.length ? '<strong>תמונות שנשמרו גם בכרטיס העסק</strong>' : ''}
      <div id="sfFilesList">
        ${rows.length === 0 && (isPhotoCat || sfDriveDocsFor(categoryKey).length) ? '' : rows.length === 0
          ? `<div style="color:#5a6172;font-size:.85rem;margin-bottom:10px;">לא קיים עדיין קובץ ${esc(cat.label)}</div>` +
            (canUpload ? `<button type="button" class="btn btn-primary" style="font-size:.8rem;padding:6px 14px;" onclick="document.getElementById('sfUploadInput').click()">📤 העלה קובץ מהמחשב</button>` : '')
          : rows.map(r => {
              const row = sfFileRow(r.latest, sfCanManageFile(r.latest), bizId, categoryKey);
              if (!r.history.length) return row;
              const gid = r.latest.version_group_id;
              return row + `
                <div style="padding:2px 0 8px;">
                  <a href="#" onclick="toggleSfVersionHistory('${gid}');return false;" style="font-size:.72rem;color:#8a93ab;text-decoration:underline;">🕘 היסטוריית גרסאות קודמות (${r.history.length})</a>
                  <div id="sfHistory_${gid}" style="display:none;margin-inline-start:12px;">
                    ${r.history.map(h => sfFileRow(h, false, bizId, categoryKey)).join('')}
                  </div>
                </div>`;
            }).join('')}
      </div>
      ${canUpload ? `
      <div style="margin-top:12px;border-top:1px solid #e5e1d5;padding-top:10px;">
        ${onAndroid ? `<div style="color:#5a6172;background:#f7f5ef;border-radius:8px;padding:8px 10px;font-size:.78rem;margin-bottom:8px;">בטלפון: בחר קובץ — ההעלאה מתחילה מיד. אם נפתחת רק גלריה, בחר «קבצים» / Files.</div>` : ''}
        <input type="file" id="sfUploadInput" multiple>
        <button type="button" class="btn btn-ghost" id="sfUploadBtn" style="margin-inline-start:8px;" onclick="uploadSaleFiles('${bizId}','${categoryKey}')">⬆️ העלה</button>
        ${isPhotoCat ? `<div style="font-size:.75rem;color:#8a93ab;margin-top:4px;">עד ${SALE_FILE_MAX_PHOTOS} תמונות סה"כ (תמונות ידחסו אוטומטית)</div>` : ''}
        <div id="sfUploadStatus" role="status" style="font-size:.78rem;color:#999;margin-top:4px;"></div>
      </div>` : ''}
    ${document.getElementById('bizDistributionFiles') ? '' : `
      <div style="margin-top:12px;border-top:1px solid #e5e1d5;padding-top:10px;text-align:end;">
        <button type="button" class="btn btn-primary" style="font-size:.78rem;padding:6px 14px;" onclick="sfOpenSendModalForCurrentBiz('${bizId}')">📤 שלח לקונה / מתווך</button>
      </div>`}
    </div>
  `;
  if (isPhotoCat) {
    const gallery=panel.querySelector('[data-bsd-drive-photo-gallery]');
    if(window.BsdBusinessPhotos) window.BsdBusinessPhotos.mount(gallery,bizId,{onCount:n=>{
      if(SF_CURRENT_BIZ!==bizId)return;
      const label=document.querySelector('[data-sf-count="business_photo"]');
      if(label) label.textContent=n+' תמונות בדרייב';
    }});
    else if(gallery)gallery.textContent='גלריית הדרייב לא נטענה. רענן את המערכת.';
  }
  warmSaleFilePreview(rows.map(r => r.latest && r.latest.storage_path).filter(Boolean).slice(0, 3));
  const uploadInput = document.getElementById('sfUploadInput');
  if (uploadInput){
    uploadInput.addEventListener('change', () => {
      if (uploadInput.files && uploadInput.files.length) uploadSaleFiles(bizId, categoryKey, { fromChange: true });
    });
  }
}

function warmSaleFilePreview(paths){
  if (!paths.length || !window.bsdPrefetchPrivateFiles) return;
  window.bsdPrefetchPrivateFiles(SALE_FILE_BUCKET, paths).then(() => {
    if (!window.bsdPeekPrivateFileUrl || !document.head) return;
    document.querySelectorAll('link[data-bsd-file-prefetch]').forEach(node => node.remove());
    paths.forEach(path => {
      const url = window.bsdPeekPrivateFileUrl(SALE_FILE_BUCKET, path);
      if (!url) return;
      const link = document.createElement('link');
      link.rel = 'prefetch';
      link.href = url;
      link.setAttribute('data-bsd-file-prefetch', '1');
      document.head.appendChild(link);
    });
  }).catch(() => {});
}

function sfFileRow(f, canManage, bizId, categoryKey){
  const isAuto = f.source === 'auto_generated';
  const updatedDiffers = f.updated_at && f.updated_at !== f.created_at;
  const pick = canManage
    ? `<input type="checkbox" class="sf-file-check" data-file-id="${esc(f.id)}" onchange="sfSyncSelectAll()" aria-label="בחר קובץ" style="width:16px;height:16px;flex:none;margin:0;">`
    : '';
  return `
    <div style="display:flex;align-items:center;justify-content:space-between;padding:7px 0;border-bottom:1px solid #e5e1d5;font-size:.83rem;flex-wrap:wrap;gap:4px;">
      ${pick}
      <span style="flex:1;min-width:160px;">📄 ${esc(f.file_name)} <span style="color:#8a93ab;font-size:.75rem;">${f.confidentiality_level === 1 ? '· אנונימי' : '· חסוי'}</span> ${sfSourceBadge(f)}
        <span style="color:#b3a98a;font-size:.7rem;">נוצר: ${fmtDateTime ? fmtDateTime(f.created_at) : ''}${updatedDiffers ? (' · עודכן: ' + fmtDateTime(f.updated_at)) : ''}${f.version_number ? (' · גרסה ' + f.version_number) : ''}${f.uploaded_by ? (' · ' + (typeof userName === 'function' ? userName(f.uploaded_by) : '')) : ''}</span>
      </span>
      <span style="display:flex;gap:4px;flex-wrap:wrap;">
        <button type="button" class="btn btn-ghost" style="padding:2px 8px;font-size:.72rem;" onclick="viewSaleFile('${f.id}','${esc(f.storage_path)}')">👁️ צפייה</button>
        <button type="button" class="btn btn-ghost" style="padding:2px 8px;font-size:.72rem;" onclick="downloadSaleFile('${esc(f.storage_path)}','${esc(f.file_name.replace(/'/g,''))}')">📂 הורדה</button>
        ${canManage ? `<button type="button" class="btn btn-ghost" style="padding:2px 8px;font-size:.72rem;" onclick="replaceSaleFile('${f.id}','${bizId}','${categoryKey}')" title="העלאת קובץ חדש במקום זה - הישן יוסר מהתיק ומהפורטל">🔄 החלף בקובץ חדש</button>` : ''}
        ${canManage && !isAuto ? `
        <button type="button" class="btn btn-ghost" style="padding:2px 8px;font-size:.72rem;" onclick="renameSaleFile('${f.id}','${esc(f.file_name.replace(/'/g,''))}')">✏️ שינוי שם</button>
        <button type="button" class="btn btn-ghost" style="padding:2px 8px;font-size:.72rem;" onclick="changeSaleFileCategory('${f.id}','${sfBucketKeyForFile(f)}')">🔀 שינוי קטגוריה</button>` : ''}
        ${canManage ? `<button type="button" class="btn btn-ghost" style="padding:2px 8px;font-size:.72rem;color:#b3402c;" onclick="deleteSaleFile('${f.id}')">מחק</button>` : ''}
      </span>
    </div>`;
}

// Replace a file with a new version (11.10.2026, Baruch): works for EVERY file
// in the list - also documents that came from «יצירת מסמכים ותיק מכירה» or from
// the PDF generators (source='auto_generated'), which previously had no replace
// action at all. The new file joins the old one's version_group_id (version+1),
// keeps the old row's category/document_type/confidentiality, and the old row
// is then soft-deleted (status='deleted' - same as «מחק»; the bytes stay in
// storage and the row can be restored by setting status back to 'active').
// The seller portal shows only the newest active PDF per document type, so it
// switches to the new file immediately. For an anonymous summary that is
// published in VIP, VIP is re-pointed to the new file BEFORE the old one is
// retired; if that fails the old file is kept so VIP never points at nothing.
async function sfVipStatusFor(bizId){
  if (typeof window.BSDVIPAdminApi !== 'function' || !sfIsAdminOrManager()) return null;
  try { return await window.BSDVIPAdminApi('admin_business_status', { business_id: bizId }); } catch (_e){ return null; }
}

async function replaceSaleFile(fileId, bizId, categoryKey){
  if (!sfCanUpload()){ toast('אין לך הרשאת העלאת קבצים'); return; }
  const oldFile = sfAllActiveFiles().find(f => f.id === fileId);
  if (!oldFile){ toast('הקובץ המקורי לא נמצא'); return; }
  const input = document.createElement('input');
  input.type = 'file';
  input.onchange = async () => {
    const rawFile = input.files[0];
    if (!rawFile) return;
    if (rawFile.size > SALE_FILE_MAX_MB * 1024 * 1024){ toast(`הקובץ גדול מדי (מקסימום ${SALE_FILE_MAX_MB}MB)`); return; }
    if (!confirm(`להחליף את "${oldFile.file_name}" בקובץ "${rawFile.name}"?\n\nהקובץ הישן יוסר מתיק המכירה ומפורטל בעל העסק, והחדש יוצג במקומו.\n(הקובץ הישן נשמר בגיבוי וניתן לשחזר אותו.)`)) return;
    toast('מעלה את הקובץ החדש...');
    try {
      const groupId = oldFile.version_group_id || crypto.randomUUID();
      const { data: versionNum, error: verErr } = await window.supabaseClient.rpc('allocate_sale_file_version', { p_group_id: groupId });
      if (verErr) throw new Error('שגיאה בהקצאת מספר גרסה: ' + verErr.message);
      if (!oldFile.version_group_id){
        await window.supabaseClient.from('business_sale_files')
          .update({ version_group_id: groupId, version_number: oldFile.version_number || 1 }).eq('id', fileId);
      }
      const cat = sfCategoryMeta(categoryKey);
      const extMatch = rawFile.name.match(/\.[A-Za-z0-9]+$/);
      const safeExt = extMatch ? extMatch[0] : '';
      const safeRand = Math.random().toString(36).slice(2, 8);
      const path = `${bizId}/sale-file/${categoryKey}/${Date.now()}_${safeRand}${safeExt}`;
      const { error: upErr } = await bsdUploadFile(SALE_FILE_BUCKET, path, rawFile, { contentType: rawFile.type || undefined });
      if (upErr) throw new Error('שגיאה בהעלאת הקובץ: ' + upErr.message);
      const { error: dbErr } = await window.supabaseClient.from('business_sale_files').insert({
        business_id: bizId,
        category: oldFile.category || cat.dbCategory,
        document_type: oldFile.category ? (oldFile.document_type || null) : cat.dbDocumentType,
        file_name: rawFile.name, storage_path: path,
        file_type: rawFile.type || safeExt, file_size: rawFile.size,
        confidentiality_level: oldFile.confidentiality_level || cat.confidentiality, uploaded_by: CURRENT_PROFILE.id,
        version_group_id: groupId, version_number: versionNum,
      });
      if (dbErr) throw new Error('הקובץ הועלה אך רישום נכשל: ' + dbErr.message);
      const { data: newRows } = await window.supabaseClient.from('business_sale_files').select('id').eq('storage_path', path).limit(1);
      const newId = newRows && newRows[0] ? newRows[0].id : null;

      // VIP safety: never retire the file VIP is currently showing.
      let keepOld = '';
      if (oldFile.document_type === 'anonymous_summary' || sfBucketKeyForFile(oldFile) === 'anonymous_summary'){
        const st = await sfVipStatusFor(bizId);
        const pub = st && st.publication;
        if (pub && pub.enabled && pub.anonymous_file_id === fileId){
          try {
            if (!newId) throw new Error('לא נמצא מזהה הקובץ החדש');
            await window.BSDVIPAdminApi('admin_publish_business', { business_id: bizId, enabled: true, anonymous_file_id: newId });
            window.dispatchEvent(new CustomEvent('bsd:vip-publication-changed', { detail: { businessId: bizId, enabled: true } }));
          } catch (e){ keepOld = 'ה-VIP עדיין מציג את הקובץ הישן ולכן הוא לא הוסר: ' + ((e && e.message) || e); }
        }
      }
      let retired = false;
      if (!keepOld){
        const { error: delErr } = await window.supabaseClient.from('business_sale_files')
          .update({ status: 'deleted', deleted_at: new Date().toISOString() }).eq('id', fileId).eq('business_id', bizId);
        if (delErr) keepOld = 'הקובץ הישן לא הוסר: ' + delErr.message; else retired = true;
      }
      toast(keepOld ? ('⚠️ הקובץ החדש נשמר. ' + keepOld) : '✓ הקובץ הוחלף - בפורטל מוצג עכשיו הקובץ החדש');
      await sfLogAudit(bizId, 'replace_sale_file', { old_file_id: fileId, old_file_name: oldFile.file_name, new_file_id: newId, new_file_name: rawFile.name, new_version: versionNum, category: categoryKey, old_retired: retired, note: keepOld || null });
      await loadSaleFileModule(bizId);
      openSaleFileCategory(bizId, categoryKey);
    } catch (e) {
      toast('שגיאה: ' + e.message);
    }
  };
  input.click();
}

// ---------------------------------------------------------------
// דחיסת תמונה (canvas) - לקטגוריית תמונות העסק בלבד, לפני העלאה.
// ---------------------------------------------------------------
function sfCompressImage(file, maxDim = 1600, quality = 0.8){
  return new Promise((resolve, reject) => {
    const img = new Image();
    const reader = new FileReader();
    reader.onload = e => { img.src = e.target.result; };
    reader.onerror = reject;
    img.onload = () => {
      let { width, height } = img;
      if (width > maxDim || height > maxDim){
        const scale = maxDim / Math.max(width, height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      canvas.getContext('2d').drawImage(img, 0, 0, width, height);
      canvas.toBlob(blob => {
        if (!blob){ reject(new Error('דחיסת התמונה נכשלה')); return; }
        resolve(new File([blob], file.name, { type: 'image/jpeg' }));
      }, 'image/jpeg', quality);
    };
    img.onerror = reject;
    reader.readAsDataURL(file);
  });
}

let SF_UPLOAD_BUSY = false;

async function uploadSaleFiles(bizId, categoryKey, opts){
  opts = opts || {};
  if (!sfCanUpload()){ toast('אין לך הרשאת העלאת קבצים'); return; }
  const input = document.getElementById('sfUploadInput');
  const statusEl = document.getElementById('sfUploadStatus');
  const uploadBtn = document.getElementById('sfUploadBtn');
  if (!input){ toast('חלון ההעלאה נסגר. פתח את הקטגוריה מחדש ובחר קובץ.'); return; }
  const files = Array.from(input.files || []);
  if (!files.length){
    if (!opts.fromChange) toast('יש לבחור קובץ קודם');
    return;
  }
  if (SF_UPLOAD_BUSY) return;
  SF_UPLOAD_BUSY = true;
  if (typeof bsdSetButtonLoading === 'function') bsdSetButtonLoading(uploadBtn, true, 'מעלה...');

  let okCount = 0, failCount = 0;
  const errorMessages = [];
  const uploadedNames = [];
  try {
    if (categoryKey === 'business_photo'){
      const existing = (SF_FILES_BY_CATEGORY['business_photo'] || []).length;
      if (existing + files.length > SALE_FILE_MAX_PHOTOS){
        const msg = `ניתן להעלות עד ${SALE_FILE_MAX_PHOTOS} תמונות סה"כ (קיימות ${existing})`;
        toast(msg);
        if (statusEl) statusEl.innerHTML = `<span style="color:#b3402c;">${esc(msg)}</span>`;
        return;
      }
    }

    for (const rawFile of files){
      // אין accept="image/*" על ה-input: ב-Chrome באנדרואיד זה פותח רק את
      // בוחר התמונות בלי «קבצים». הסינון לתמונות נעשה כאן, אחרי הבחירה,
      // וגם כשהטלפון לא מדווח סוג קובץ (רק לפי הסיומת).
      if (categoryKey === 'business_photo' && !sfIsImageFile(rawFile)){
        const msg = `"${rawFile.name}" אינו קובץ תמונה - דולג (קטגוריה זו מיועדת לתמונות בלבד)`;
        toast(msg); errorMessages.push(msg); failCount++; continue;
      }
      if (rawFile.size > SALE_FILE_MAX_MB * 1024 * 1024){
        const msg = `הקובץ "${rawFile.name}" גדול מדי (מקסימום ${SALE_FILE_MAX_MB}MB) - דולג`;
        toast(msg); errorMessages.push(msg); failCount++; continue;
      }
      let file = rawFile;
      if (categoryKey === 'business_photo' && sfIsImageFile(rawFile)){
        try { file = await sfCompressImage(rawFile); }
        catch(e){ /* אם הדחיסה נכשלת, מעלים את הקובץ המקורי במקום לחסום */ }
      }
      if (statusEl) statusEl.textContent = `מעלה את "${rawFile.name}"...`;
      const path = sfSaleFileStoragePath(bizId, categoryKey, rawFile.name);
      try {
        const { error: upErr } = await bsdUploadFile(SALE_FILE_BUCKET, path, file, {
          contentType: file.type || undefined,
          onProgress: pct => { if (statusEl) statusEl.textContent = `מעלה את "${rawFile.name}" - ${pct}%`; }
        });
        if (upErr){
          console.error('sale-file storage upload error:', upErr, { bizId, categoryKey, fileName: rawFile.name });
          await sfDiagnoseUploadFailure(upErr, rawFile);
          const msg = `שגיאה בהעלאת "${rawFile.name}": ${sfHebrewUploadError(upErr.message)}`;
          toast(msg); errorMessages.push(msg); failCount++;
          continue;
        }
        const row = sfManualUploadFields(categoryKey, rawFile, file, path, bizId, CURRENT_PROFILE && CURRENT_PROFILE.id);
        const { error: dbErr } = await window.supabaseClient.from('business_sale_files').insert(row);
        if (dbErr){
          console.error('sale-file DB insert error:', dbErr, { bizId, categoryKey, fileName: rawFile.name });
          const msg = `הקובץ "${rawFile.name}" הועלה אך לא נרשם בכרטיס: ${sfHebrewUploadError(dbErr.message)}`;
          toast(msg); errorMessages.push(msg); failCount++; continue;
        }
        okCount++;
        uploadedNames.push(rawFile.name);
      } catch(e){
        console.error('sale-file unexpected upload exception:', e, { bizId, categoryKey, fileName: rawFile.name });
        const msg = `שגיאה בלתי צפויה בהעלאת "${rawFile.name}": ${sfHebrewUploadError(e && e.message ? e.message : String(e))}`;
        toast(msg); errorMessages.push(msg); failCount++;
      }
    }
    if (okCount){
      const summary = `הועלו בהצלחה ${okCount} ${okCount === 1 ? 'קובץ' : 'קבצים'}${failCount ? `, ${failCount} נכשלו` : ''}`;
      toast(summary);
      if (failCount && statusEl) statusEl.innerHTML = `<span style="color:#b3402c;">${errorMessages.map(esc).join('<br>')}</span>`;
      await sfLogAudit(bizId, 'upload_sale_files', { category: categoryKey, file_names: uploadedNames, count: okCount });
      try {
        await loadSaleFileModule(bizId);
        openSaleFileCategory(bizId, categoryKey);
      } catch (refreshErr) {
        toast('הקבצים נשמרו, אבל רענון הרשימה נכשל. סגור ופתח את הקטגוריה שוב. ' + ((refreshErr && refreshErr.message) || ''));
      }
      if (failCount && typeof alert === 'function') alert('חלק מהקבצים לא הועלו:\n\n' + errorMessages.join('\n'));
    } else if (failCount){
      if (statusEl) statusEl.innerHTML = `<span style="color:#b3402c;">${errorMessages.map(esc).join('<br>')}</span>`;
      if (typeof alert === 'function') alert('ההעלאה נכשלה:\n\n' + errorMessages.join('\n'));
    }
  } catch (e) {
    const msg = 'ההעלאה נעצרה: ' + sfHebrewUploadError(e && e.message ? e.message : String(e));
    toast(msg);
    if (statusEl) statusEl.innerHTML = `<span style="color:#b3402c;">${esc(msg)}</span>`;
    console.error('[uploadSaleFiles]', e);
  } finally {
    SF_UPLOAD_BUSY = false;
    try { input.value = ''; } catch (_e) {}
    if (typeof bsdSetButtonLoading === 'function') bsdSetButtonLoading(uploadBtn, false);
  }
}

async function viewSaleFile(fileId, path){
  return window.bsdOpenPrivateFile({ bucket:SALE_FILE_BUCKET, path, label:'הקובץ' });
}

async function downloadSaleFile(path, suggestedName){
  return window.bsdOpenPrivateFile({ bucket:SALE_FILE_BUCKET, path, downloadName:suggestedName || true, label:'הקובץ' });
}

async function renameSaleFile(fileId, currentName){
  const newName = prompt('שם חדש לקובץ:', currentName);
  if (!newName || newName.trim() === currentName) return;
  const { error } = await window.supabaseClient.from('business_sale_files')
    .update({ file_name: newName.trim(), updated_at: new Date().toISOString() }).eq('id', fileId);
  if (error){ toast('שגיאה בשינוי שם: ' + error.message); return; }
  toast('שם הקובץ עודכן');
  await sfLogAudit(SF_CURRENT_BIZ, 'rename_sale_file', { file_id: fileId, old_name: currentName, new_name: newName.trim() });
  await loadSaleFileModule(SF_CURRENT_BIZ);
}

async function changeSaleFileCategory(fileId, currentBucketKey){
  const options = SALE_FILE_CATEGORIES.map(c => `${c.key} - ${c.label}`).join('\n');
  const input = prompt(`הקלד את מפתח הקטגוריה החדשה:\n${options}`, currentBucketKey);
  if (!input) return;
  const newCat = sfCategoryMeta(input.trim());
  if (!SALE_FILE_CATEGORIES.some(c => c.key === newCat.key)){ toast('קטגוריה לא מזוהה'); return; }
  const { error } = await window.supabaseClient.from('business_sale_files')
    .update({ category: newCat.dbCategory, document_type: newCat.dbDocumentType, confidentiality_level: newCat.confidentiality, updated_at: new Date().toISOString() }).eq('id', fileId);
  if (error){ toast('שגיאה בשינוי קטגוריה: ' + error.message); return; }
  toast('הקטגוריה עודכנה');
  await sfLogAudit(SF_CURRENT_BIZ, 'change_sale_file_category', { file_id: fileId, old_bucket: currentBucketKey, new_bucket: newCat.key });
  await loadSaleFileModule(SF_CURRENT_BIZ);
}

function sfToggleSelectAll(checked){
  document.querySelectorAll('#saleFileCategoryPanel .sf-file-check').forEach(box => { box.checked = !!checked; });
  sfSyncSelectAll();
}

function sfSyncSelectAll(){
  const boxes = Array.from(document.querySelectorAll('#saleFileCategoryPanel .sf-file-check'));
  const all = document.getElementById('sfSelectAll');
  if (!all) return;
  const picked = boxes.filter(box => box.checked).length;
  all.checked = boxes.length > 0 && picked === boxes.length;
  all.indeterminate = picked > 0 && picked < boxes.length;
}

async function deleteSelectedSaleFiles(){
  const ids = Array.from(document.querySelectorAll('#saleFileCategoryPanel .sf-file-check:checked')).map(el => el.dataset.fileId).filter(Boolean);
  const chosen = ids.map(id => sfAllActiveFiles().find(f => f.id === id)).filter(Boolean);
  if (!chosen.length){ toast('לא נבחרו קבצים למחיקה'); return; }
  const list = chosen.map(f => '• ' + f.file_name).join('\n');
  const lead = chosen.length === 1
    ? `למחוק את "${chosen[0].file_name}" מתיק המכירה?`
    : `למחוק ${chosen.length} קבצים שנבחרו מתיק המכירה?\n\n${list}`;
  const tail = (chosen.length === 1 ? 'הקובץ יוסר' : 'הקבצים יוסרו') + ' גם מפורטל בעל העסק. (נשמר בגיבוי וניתן לשחזר.)';
  if (!confirm(`${lead}\n\n${tail}`)) return;

  let vipFileId = null;
  if (chosen.some(f => sfBucketKeyForFile(f) === 'anonymous_summary')){
    const st = await sfVipStatusFor(SF_CURRENT_BIZ);
    if (st && st.publication && st.publication.enabled) vipFileId = st.publication.anonymous_file_id || null;
  }
  const blocked = [];
  const deletable = [];
  chosen.forEach(file => {
    if (vipFileId && file.id === vipFileId) blocked.push(file.file_name);
    else deletable.push(file);
  });
  if (!deletable.length){
    toast('⚠️ הקבצים שנבחרו מוצגים כרגע ב-VIP - השתמש ב«🔄 החלף בקובץ חדש» במקום מחיקה');
    return;
  }
  const { error } = await window.supabaseClient.from('business_sale_files')
    .update({ status: 'deleted', deleted_at: new Date().toISOString() })
    .in('id', deletable.map(f => f.id))
    .eq('business_id', SF_CURRENT_BIZ);
  if (error){ toast('שגיאה במחיקה: ' + error.message); return; }
  toast(blocked.length
    ? `נמחקו ${deletable.length} קבצים. לא נמחקו (מוצגים ב-VIP): ${blocked.join(', ')}`
    : (deletable.length === 1 ? 'הקובץ נמחק' : `נמחקו ${deletable.length} קבצים`));
  await sfLogAudit(SF_CURRENT_BIZ, 'delete_sale_file', {
    file_ids: deletable.map(f => f.id),
    file_names: deletable.map(f => f.file_name),
    blocked_vip: blocked
  });
  const cat = SF_OPEN_CATEGORY;
  await loadSaleFileModule(SF_CURRENT_BIZ);
  if (cat) openSaleFileCategory(SF_CURRENT_BIZ, cat);
}

async function deleteSaleFile(fileId){
  // שולפים את שם הקובץ לפני המחיקה כדי שהתיעוד יהיה קריא (לא רק מזהה טכני)
  const fileBeingDeleted = sfAllActiveFiles().find(f => f.id === fileId);
  if (!confirm(`למחוק את "${fileBeingDeleted ? fileBeingDeleted.file_name : 'הקובץ'}" מתיק המכירה?\n\nהקובץ יוסר גם מפורטל בעל העסק. (נשמר בגיבוי וניתן לשחזר.)`)) return;
  // 11.10.2026: לא מוחקים תקציר אנונימי שה-VIP מציג כרגע - אחרת ב-VIP נשאר קישור שבור.
  if (fileBeingDeleted && sfBucketKeyForFile(fileBeingDeleted) === 'anonymous_summary'){
    const st = await sfVipStatusFor(SF_CURRENT_BIZ);
    if (st && st.publication && st.publication.enabled && st.publication.anonymous_file_id === fileId){
      toast('⚠️ הקובץ הזה מוצג כרגע ב-VIP - השתמש ב«🔄 החלף בקובץ חדש» במקום מחיקה');
      return;
    }
  }
  const { error } = await window.supabaseClient.from('business_sale_files')
    .update({ status: 'deleted', deleted_at: new Date().toISOString() }).eq('id', fileId);
  if (error){ toast('שגיאה במחיקה: ' + error.message); return; }
  toast('הקובץ נמחק');
  await sfLogAudit(SF_CURRENT_BIZ, 'delete_sale_file', { file_id: fileId, file_name: fileBeingDeleted ? fileBeingDeleted.file_name : null, category: fileBeingDeleted ? fileBeingDeleted.category : null });
  await loadSaleFileModule(SF_CURRENT_BIZ);
}

// ============================================================
// שלב 7 — שליחת חומרי תיק מכירה לקונה
// ------------------------------------------------------------
// שולח קישורים חתומים (לא מצרף קבצים גולמיים למייל) - פשוט, לא
// תלוי במגבלת גודל של Gmail, ועובד זהה לקובץ אחד או לכמה קבצים.
// חוסם קבצים ברמת סודיות 2 (חסוי) אם אין לקונה הסכם חתום - נאכף
// גם ב-UI וגם בפועל (קבצים חסויים פשוט לא נכנסים לרשימת הנבחרים).
// ============================================================
const SF_SIGNED_URL_SECONDS = 60 * 60 * 24 * 7; // שבוע

async function sfLogAudit(bizId, action, details){
  try {
    await window.supabaseClient.from('audit_log').insert({
      table_name: 'business_sale_files', record_id: bizId, action,
      actor_id: CURRENT_PROFILE ? CURRENT_PROFILE.id : null, details
    });
  } catch(e){ /* audit_log אופציונלי - לא חוסם את השליחה עצמה */ }
}

function sfAllActiveFiles(){
  return Object.values(SF_FILES_BY_CATEGORY).flat();
}

// 30.08.2026: שודרג לפי הנחיה מפורשת (מנגנון הרשאות קשיח, לא רק אזהרת
// ממשק). שינויים עיקריים מול הגרסה הקודמת:
//  - רשימת הקונים מציגה גם טלפון וגם סטטוס התאמה לעסק הזה (לא רק שם),
//    וסטטוס ההסכם מוצג בלשון 3 המצבים המדויקת (אין הסכם / הסכם נשלח /
//    הסכם חתום) ולא רק "חתום/לא חתום".
//  - נוסף שלב תצוגה מקדימה (sfShowSendPreview) עם נושא ותוכן ניתנים
//    לעריכה, לפני שנשלח בפועל - השליחה בפועל היא רק מתוך התצוגה המקדימה.
//  - השליחה עברה לפונקציית שרת ייעודית וקשיחה, send-sale-files-to-buyer
//    (supabase/functions/send-sale-files-to-buyer) - הלקוח שולח רק
//    business_id/buyer_id/file_ids/נושא/פתיח; הבדיקה שקובץ חסוי מותר רק
//    לקונה עם הסכם חתום מתבצעת שם, בשרת, מול ה-DB בזמן אמת - לא ניתנת
//    לעקיפה מקריאת API ישירה. הנטרול כאן בממשק (sfOnBuyerChange) נשאר
//    כפי שהיה כרשת ביטחון/חוויית משתמש בלבד, לא כהגנה יחידה.
function sfBuyerDisplayName(b){
  return (b && (b.full_name || [b.first_name, b.last_name].filter(Boolean).join(' '))) || '(ללא שם)';
}

function sfBuyerOptionLabel(b){
  const name = sfBuyerDisplayName(b);
  const match = SF_SEND_MATCH_BY_BUYER[b.id];
  const extra = [match ? `התאמה: ${match}` : null, b.email ? null : 'אין אימייל'].filter(Boolean).join(' · ');
  return name + (extra ? ' — ⚠️ ' + extra : '');
}

// שם / טלפון / מספר לקוח / קוד פנימי. עברית, רישיות ורווחים דרך BSDSearch;
// טלפון בלי תלות במקפים, ב-0 מוביל או בקידומת 972.
function sfBuyerMatchesQuery(b, q){
  const fields = [b.full_name, b.first_name, b.last_name, b.phone, b.phone2, b.client_number, b.internal_code];
  const S = window.BSDSearch;
  if (!S){
    const flat = String(q || '').trim().toLowerCase().replace(/\s+/g, '');
    if (!flat) return true;
    const hay = fields.filter(v => v != null && v !== '').join(' ').toLowerCase().replace(/[\s\-]/g, '');
    const qDigits = String(q).replace(/\D/g, '');
    return hay.includes(flat) || (qDigits.length >= 3 && hay.replace(/\D/g, '').includes(qDigits));
  }
  if (S.textMatch(q, fields) || S.phoneMatch(q, [b.phone, b.phone2])) return true;
  const flatQ = S.normText(q).replace(/ /g, '');
  if (!flatQ) return false;
  const flatHay = S.normText(fields.filter(v => v != null && v !== '').join(' ')).replace(/ /g, '');
  return flatHay.includes(flatQ);
}

function sfFilterBuyers(query){
  const rows = SF_SEND_BUYER_ROWS || [];
  if (!String(query || '').trim()) return rows.slice();
  return rows.filter(b => sfBuyerMatchesQuery(b, query));
}

// כל הקונים שאינם בארכיון, מעבר לתקרת 1000 של PostgREST. אותו סינון type/archive כמו קודם.
async function sfFetchActiveBuyers(){
  const all = [];
  for (let start = 0; ; start += 1000){
    const { data, error } = await window.supabaseClient.from('leads')
      .select('id, full_name, first_name, last_name, email, phone, phone2, client_number, internal_code, agreement_status')
      .eq('type', 'buyer').eq('is_archived', false)
      .order('full_name', { ascending: true }).order('id', { ascending: true })
      .range(start, start + 999);
    if (error) return { data: null, error };
    const rows = data || [];
    if (rows.length && all.some(r => r.id === rows[0].id)) break;
    all.push(...rows);
    if (rows.length < 1000) break;
  }
  return { data: all, error: null };
}

function sfRebuildBuyerSelect(query){
  const sel = document.getElementById('sfSendBuyer');
  if (!sel) return;
  const prev = sel.value;
  const rows = sfFilterBuyers(query);
  sel.innerHTML = '<option value="">— בחר קונה —</option>' + rows.map(b =>
    `<option value="${esc(b.id)}">${esc(sfBuyerOptionLabel(b))}</option>`).join('');
  if (prev && rows.some(b => String(b.id) === String(prev))) sel.value = prev;
  else sel.value = '';
  if (sel.value !== prev && SF_SEND_RECIPIENT_TYPE === 'buyer') sfOnBuyerChange();
  return rows;
}

function sfPaintBuyerSearchHighlight(){
  const suggest = document.getElementById('sfSendBuyerSuggest');
  if (!suggest) return;
  const buttons = [...suggest.querySelectorAll('[data-buyer-id]')];
  buttons.forEach((btn, i) => {
    btn.style.background = i === SF_SEND_BUYER_HL ? '#f2efe4' : '#fff';
  });
  const cur = buttons[SF_SEND_BUYER_HL];
  if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest' });
}

function sfRenderBuyerSuggest(query, rows){
  const suggest = document.getElementById('sfSendBuyerSuggest');
  const meta = document.getElementById('sfSendBuyerSearchMeta');
  if (!suggest) return;
  const trimmed = String(query || '').trim();
  if (!trimmed){
    suggest.style.display = 'none';
    suggest.innerHTML = '';
    SF_SEND_BUYER_HL = -1;
    if (meta) meta.textContent = '';
    return;
  }
  const total = (SF_SEND_BUYER_ROWS || []).length;
  if (meta) meta.textContent = rows.length ? `${rows.length} מתוך ${total} קונים` : `אין התאמה מתוך ${total} קונים`;
  if (!rows.length){
    SF_SEND_BUYER_HL = -1;
    suggest.style.display = 'block';
    suggest.innerHTML = '<div style="padding:8px 10px;color:#8a93ab;font-size:.8rem;">לא נמצאו קונים</div>';
    return;
  }
  if (SF_SEND_BUYER_HL < 0 || SF_SEND_BUYER_HL >= rows.length) SF_SEND_BUYER_HL = 0;
  suggest.style.display = 'block';
  suggest.innerHTML = rows.map(b => {
    const metaLine = [b.client_number, b.internal_code, b.phone].filter(Boolean).join(' · ');
    return `<button type="button" data-buyer-id="${esc(b.id)}" style="display:block;width:100%;text-align:right;background:#fff;border:0;border-bottom:1px solid #f0ede4;padding:8px 10px;cursor:pointer;font-family:inherit;">` +
      `<div style="font-weight:700;font-size:.84rem;color:#0e1b34;">${esc(sfBuyerDisplayName(b))}</div>` +
      (metaLine ? `<div style="font-size:.75rem;color:#5a6172;">${esc(metaLine)}</div>` : '') +
      `</button>`;
  }).join('');
  sfPaintBuyerSearchHighlight();
}

function sfApplyBuyerSearch(query){
  SF_SEND_BUYER_HL = String(query || '').trim() ? 0 : -1;
  const rows = sfRebuildBuyerSelect(query);
  sfRenderBuyerSuggest(query, rows || []);
}

function sfClearBuyerSearchUi(){
  const input = document.getElementById('sfSendBuyerSearch');
  if (input) input.value = '';
  SF_SEND_BUYER_HL = -1;
  sfApplyBuyerSearch('');
}

function sfSelectSendBuyer(id){
  const sel = document.getElementById('sfSendBuyer');
  if (!sel) return;
  const buyer = (SF_SEND_BUYER_ROWS || []).find(b => String(b.id) === String(id));
  if (!buyer) return;
  const input = document.getElementById('sfSendBuyerSearch');
  if (input) input.value = '';
  SF_SEND_BUYER_HL = -1;
  sfRebuildBuyerSelect('');
  sel.value = buyer.id;
  sfRenderBuyerSuggest('', SF_SEND_BUYER_ROWS);
  sfOnBuyerChange();
}

function sfBuyerSearchKeydown(e){
  const suggest = document.getElementById('sfSendBuyerSuggest');
  if (e.key === 'Escape'){
    e.preventDefault();
    sfClearBuyerSearchUi();
    return;
  }
  const buttons = suggest ? [...suggest.querySelectorAll('[data-buyer-id]')] : [];
  if (!buttons.length || suggest.style.display === 'none') return;
  if (e.key === 'ArrowDown'){
    e.preventDefault();
    SF_SEND_BUYER_HL = Math.min(buttons.length - 1, SF_SEND_BUYER_HL + 1);
    sfPaintBuyerSearchHighlight();
  } else if (e.key === 'ArrowUp'){
    e.preventDefault();
    SF_SEND_BUYER_HL = Math.max(0, SF_SEND_BUYER_HL - 1);
    sfPaintBuyerSearchHighlight();
  } else if (e.key === 'Enter'){
    e.preventDefault();
    const idx = SF_SEND_BUYER_HL >= 0 ? SF_SEND_BUYER_HL : 0;
    const btn = buttons[idx];
    if (btn) sfSelectSendBuyer(btn.getAttribute('data-buyer-id'));
  }
}

async function openSendToBuyerModal(bizId, bizName){
  // מגן הכרחי: אם ניסיון קודם השאיר overlay ישן בדף (למשל אחרי שגיאה שלא
  // נסגרה), פתיחה חוזרת הייתה יוצרת שני אלמנטים עם אותם id - ואז
  // getElementById בכל הפונקציות למטה היה עלול לתפוס בטעות את הישן/הנסתר
  // במקום את זה שבאמת רואים, וגורם לתחושת "לא קורה כלום" בלחיצה על שלח.
  document.querySelectorAll('#sfSendOverlay').forEach(el => el.remove());

  const files = sfAllActiveFiles();
  if (!files.length){ toast('אין עדיין קבצים בתיק המכירה לשליחה'); return; }

  // 03.09.2026 (מודול מתווכים, שלב 3): נטען גם רשימת מתווכים לצד רשימת
  // הקונים הקיימת - לפי הנחיה מפורשת (סעיף 6 בפרומפט הראשון + סעיף 6
  // בפרומפט השני): "בשליחת מסמך... צריך להיות אפשר לבחור: קונה או מתווך".
  // מתווכים חסומים (status='חסום') לא מוצגים כלל ברשימת הבחירה - לא ניתן
  // לבחור אותם כנמען חדש (דרישה מפורשת בסבב 3, סעיף 6).
  // 05.09.2026 (שליחה לבעל העסק): נטענים גם פרטי בעל העסק (owner_name/phone/
  // email - עמודות על שורת ה-business עצמה, אין טבלה נפרדת) - במקביל לקונים/
  // מתווכים, לפי אותה שיטה בדיוק. שליפה ישירה מהטבלה (לא מ-ALL_BIZ שנטען כבר
  // בדף) כדי להבטיח נתונים עדכניים גם אם ה-cache הכללי מיושן.
  const [{ data: buyers, error }, { data: bizMatches }, { data: brokers, error: brokersErr }, { data: bizOwnerRow, error: ownerErr }] = await Promise.all([
    sfFetchActiveBuyers(),
    window.supabaseClient.from('matches').select('buyer_id, broker_id, counterparty_type, status').eq('business_id', bizId),
    window.supabaseClient.from('brokers')
      .select('id, full_name, first_name, last_name, email, phone, agreement_status, status')
      .eq('is_archived', false).neq('status', 'חסום').order('full_name'),
    window.supabaseClient.from('businesses').select('id, owner_name, owner_phone, owner_email').eq('id', bizId).maybeSingle(),
  ]);
  if (error){ toast('שגיאה בטעינת רשימת קונים: ' + error.message); return; }
  if (brokersErr){ console.error('[openSendToBuyerModal] שגיאה בטעינת מתווכים (לא חוסם את מסלול הקונה):', brokersErr); }
  if (ownerErr){ console.error('[openSendToBuyerModal] שגיאה בטעינת פרטי בעל העסק (לא חוסם את מסלול הקונה/מתווך):', ownerErr); }
  SF_SEND_OWNER_CACHE = bizOwnerRow ? {
    id: bizId, full_name: bizOwnerRow.owner_name || '', phone: bizOwnerRow.owner_phone || '', email: bizOwnerRow.owner_email || '',
  } : null;
  const matchStatusByBuyer = {};
  const matchStatusByBroker = {};
  (bizMatches || []).forEach(m => {
    if (m.counterparty_type === 'broker' && m.broker_id) matchStatusByBroker[m.broker_id] = m.status;
    else if (m.buyer_id) matchStatusByBuyer[m.buyer_id] = m.status;
  });
  SF_SEND_BUYERS_CACHE = {};
  SF_SEND_BUYER_ROWS = buyers || [];
  SF_SEND_BUYER_HL = -1;
  SF_SEND_BUYER_ROWS.forEach(b => { SF_SEND_BUYERS_CACHE[b.id] = b; });
  SF_SEND_BROKERS_CACHE = {};
  (brokers || []).forEach(b => { SF_SEND_BROKERS_CACHE[b.id] = b; });
  SF_SEND_RECIPIENT_TYPE = 'buyer';

  const overlay = document.createElement('div');
  overlay.id = 'sfSendOverlay';
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(14,27,52,.55);display:flex;align-items:flex-start;justify-content:center;overflow-y:auto;z-index:150;padding:40px 20px;';
  SF_SEND_MATCH_BY_BUYER = matchStatusByBuyer;
  const buyerOptions = SF_SEND_BUYER_ROWS.map(b => `<option value="${esc(b.id)}">${esc(sfBuyerOptionLabel(b))}</option>`).join('');
  const brokerOptions = (brokers || []).map(b => {
    const name = b.full_name || [b.first_name, b.last_name].filter(Boolean).join(' ') || '(ללא שם)';
    const match = matchStatusByBroker[b.id];
    const extra = [match ? `התאמה: ${match}` : null, b.email ? null : 'אין אימייל'].filter(Boolean).join(' · ');
    return `<option value="${b.id}">${esc(name)} (מתווך)${extra ? ' — ⚠️ ' + esc(extra) : ''}</option>`;
  }).join('');
  overlay.innerHTML = `
    <div id="sfSendModalBody" style="background:#fff;border-radius:14px;max-width:520px;width:100%;padding:26px;box-shadow:0 20px 60px rgba(0,0,0,.4);font-family:inherit;">
      <h3 style="margin:0 0 14px;color:var(--navy);border-right:4px solid var(--gold);padding-right:10px;">📤 שליחת חומרים</h3>
      <div style="display:flex;gap:8px;margin-bottom:14px;" id="sfRecipientTypeToggle">
        <button type="button" id="sfTypeBuyerBtn" onclick="sfSwitchRecipientType('buyer')" style="flex:1;padding:9px;border-radius:8px;border:1px solid #2b6fc9;background:#2b6fc9;color:#fff;cursor:pointer;font-family:inherit;font-weight:700;">🧍 קונה</button>
        <button type="button" id="sfTypeBrokerBtn" onclick="sfSwitchRecipientType('broker')" style="flex:1;padding:9px;border-radius:8px;border:1px solid #7a3fd1;background:#fff;color:#7a3fd1;cursor:pointer;font-family:inherit;font-weight:700;">🔵 מתווך / סוכן</button>
        <button type="button" id="sfTypeOwnerBtn" onclick="sfSwitchRecipientType('owner')" style="flex:1;padding:9px;border-radius:8px;border:1px solid #1f7a45;background:#fff;color:#1f7a45;cursor:pointer;font-family:inherit;font-weight:700;">🏠 בעל העסק</button>
      </div>
      <div class="field" id="sfSendBuyerField"><label>קונה</label>
        <input type="text" id="sfSendBuyerSearch" autocomplete="off" placeholder="חיפוש: שם, טלפון, מספר לקוח או קוד פנימי" style="width:100%;box-sizing:border-box;margin-bottom:4px;padding:8px 10px;border:1px solid #d8d3c4;border-radius:8px;font-family:inherit;font-size:.9rem;">
        <div id="sfSendBuyerSearchMeta" style="font-size:.72rem;color:#8a93ab;min-height:0;margin-bottom:4px;"></div>
        <div id="sfSendBuyerSuggest" style="display:none;max-height:220px;overflow-y:auto;border:1px solid #e5e1d5;border-radius:8px;margin-bottom:6px;background:#fff;"></div>
        <select id="sfSendBuyer" onchange="sfOnBuyerChange()"><option value="">— בחר קונה —</option>${buyerOptions}</select>
      </div>
      <div class="field" id="sfSendBrokerField" style="display:none;"><label>מתווך / סוכן</label>
        <select id="sfSendBroker" onchange="sfOnBrokerChange()"><option value="">— בחר מתווך —</option>${brokerOptions}</select>
        ${!brokerOptions ? '<div style="font-size:.75rem;color:#8a93ab;margin-top:4px;">אין מתווכים פעילים במערכת. אפשר להוסיף במסך מתווכים / סוכנים.</div>' : ''}
      </div>
      <div class="field" id="sfSendOwnerField" style="display:none;">
        <label>בעל העסק</label>
        <div id="sfSendOwnerBox" style="background:#f7f5ef;border-radius:8px;padding:10px 12px;font-size:.85rem;"></div>
      </div>
      <div id="sfSendBuyerDetails" style="font-size:.8rem;margin:6px 0;color:#5a6172;"></div>
      <div id="sfSendAgreementNote" style="font-size:.8rem;margin:8px 0;font-weight:700;"></div>
      <div style="font-weight:700;font-size:.85rem;color:var(--navy);margin-top:10px;">בחר קבצים לשליחה:</div>
      <div id="sfSendFilesList" style="max-height:220px;overflow-y:auto;margin:8px 0;border:1px solid #e5e1d5;border-radius:8px;padding:8px;">
        ${files.map(f => {
          const cat = sfCategoryMeta(sfBucketKeyForFile(f));
          return `
          <label style="display:flex;align-items:center;gap:8px;padding:5px 2px;font-size:.83rem;cursor:pointer;" onclick="sfOnFileLabelClick(event,this)">
            <input type="checkbox" class="sfSendFileChk" data-type="${esc(f.document_type || '')}" data-conf="${f.confidentiality_level}" value="${f.id}" data-name="${esc(f.file_name)}" data-cat="${esc(cat.label)}" data-path="${esc(f.storage_path)}" style="width:auto;">
            ${cat.icon} ${esc(f.file_name)} <span style="color:#8a93ab;font-size:.75rem;">(${esc(cat.label)}${f.confidentiality_level === 2 ? ' · חסוי' : ' · אנונימי'})</span>
          </label>`;
        }).join('')}
      </div>
      <div id="sfSendStatus" style="font-size:.8rem;min-height:18px;margin-top:6px;"></div>
      <div class="modal-actions" style="display:flex;justify-content:flex-end;gap:10px;margin-top:14px;">
        <button type="button" class="btn btn-ghost" onclick="document.getElementById('sfSendOverlay').remove()">ביטול</button>
        <button type="button" class="btn btn-primary" id="sfSendBtn" onclick="sfShowSendPreview('${bizId}','${esc((bizName || 'עסק').replace(/'/g,''))}')">המשך לתצוגה מקדימה</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  const buyerSearch = document.getElementById('sfSendBuyerSearch');
  if (buyerSearch){
    buyerSearch.addEventListener('input', () => sfApplyBuyerSearch(buyerSearch.value));
    buyerSearch.addEventListener('keydown', sfBuyerSearchKeydown);
  }
  const buyerSuggest = document.getElementById('sfSendBuyerSuggest');
  if (buyerSuggest){
    buyerSuggest.addEventListener('mousedown', (e) => {
      const btn = e.target.closest('[data-buyer-id]');
      if (!btn) return;
      e.preventDefault();
      sfSelectSendBuyer(btn.getAttribute('data-buyer-id'));
    });
  }
  sfOnBuyerChange();
}

// 03.09.2026 (מודול מתווכים, שלב 3): החלפת סוג הנמען בתוך אותו מודאל -
// לא פותח מודאל חדש, רק מחליף איזה select גלוי ואיזה onChange חל, לפי
// הדרישה שהבחירה בין קונה למתווך תהיה ברורה ובולטת (סעיף 9 בסבב 2:
// "לא להציג רשימה שבה כולם נראים אותו הדבר").
// 05.09.2026 (שליחה לבעל העסק): נוסף מצב שלישי 'owner', לצד buyer/broker
// הקיימים - לא נוגע בלוגיקה הקיימת של שני המצבים האחרים, רק מוסיף ענף מקביל.
function sfSwitchRecipientType(type){
  SF_SEND_RECIPIENT_TYPE = type;
  const buyerBtn = document.getElementById('sfTypeBuyerBtn');
  const brokerBtn = document.getElementById('sfTypeBrokerBtn');
  const ownerBtn = document.getElementById('sfTypeOwnerBtn');
  const buyerField = document.getElementById('sfSendBuyerField');
  const brokerField = document.getElementById('sfSendBrokerField');
  const ownerField = document.getElementById('sfSendOwnerField');
  // איפוס כל שלושת הכפתורים למצב "לא פעיל" לפני שמדגישים את הנבחר - מונע
  // מצב שבו שני כפתורים נשארים מודגשים יחד.
  buyerBtn.style.background = '#fff'; buyerBtn.style.color = '#2b6fc9';
  brokerBtn.style.background = '#fff'; brokerBtn.style.color = '#7a3fd1';
  ownerBtn.style.background = '#fff'; ownerBtn.style.color = '#1f7a45';
  buyerField.style.display = 'none'; brokerField.style.display = 'none'; ownerField.style.display = 'none';
  if (type === 'broker'){
    brokerBtn.style.background = '#7a3fd1'; brokerBtn.style.color = '#fff';
    brokerField.style.display = '';
    sfClearBuyerSearchUi();
    document.getElementById('sfSendBuyer').value = '';
    sfOnBrokerChange();
  } else if (type === 'owner'){
    ownerBtn.style.background = '#1f7a45'; ownerBtn.style.color = '#fff';
    ownerField.style.display = '';
    sfClearBuyerSearchUi();
    document.getElementById('sfSendBuyer').value = '';
    document.getElementById('sfSendBroker').value = '';
    sfOnOwnerSelect();
  } else {
    buyerBtn.style.background = '#2b6fc9'; buyerBtn.style.color = '#fff';
    buyerField.style.display = '';
    document.getElementById('sfSendBroker').value = '';
    sfOnBuyerChange();
  }
}

// 05.09.2026 (שליחה לבעל העסק): מקבילה ל-sfOnBuyerChange/sfOnBrokerChange,
// אבל אין כאן select - בעל העסק אחד בלבד, מוצג ישירות מ-SF_SEND_OWNER_CACHE.
// החלטת עיצוב מפורשת: בעל העסק תמיד רואה הכל, כולל קבצים ברמת סודיות 2
// ("חסוי"), בלי תלות ב-agreement_status - כי זה המידע שלו, אין כאן מושג
// של הסכם סודיות מולו כמו שיש מול קונה/מתווך חיצוניים.
function sfOnOwnerSelect(){
  const box = document.getElementById('sfSendOwnerBox');
  const note = document.getElementById('sfSendAgreementNote');
  const detailsEl = document.getElementById('sfSendBuyerDetails');
  const checkboxes = Array.from(document.querySelectorAll('.sfSendFileChk'));
  const owner = SF_SEND_OWNER_CACHE;
  if (!owner){
    box.innerHTML = '<span style="color:#b3402c;">לא נמצאו פרטי בעל עסק שמורים לעסק הזה.</span>';
    if (note) note.textContent = '';
    if (detailsEl) detailsEl.textContent = '';
    checkboxes.forEach(c => { c.disabled = true; c.checked = false; c.closest('label').style.opacity = '.45'; });
    return;
  }
  box.innerHTML = `<div><b>${esc(owner.full_name || 'בעל העסק')}</b></div><div>📞 ${esc(owner.phone || 'אין טלפון')} · 📧 ${esc(owner.email || 'אין אימייל')}</div>`;
  if (detailsEl) detailsEl.textContent = '';
  if (note) note.innerHTML = '<span style="color:#1f7a45;">✅ בעל העסק - גישה מלאה לכל הקבצים, כולל חסויים (ללא צורך בהסכם סודיות)</span>';
  checkboxes.forEach(c => { c.disabled = false; c.closest('label').style.opacity = '1'; });
}

// לחיצה על label של קובץ חסוי המנוטרל (checkbox disabled) לא עושה כלום
// מבחינת הדפדפן - כך שהמשתמש רואה "שום דבר לא קרה" בלי הסבר. זה מציג את
// ההודעה המפורשת שנדרשה בהנחיה ("לא ניתן לשלוח קובץ זה...") בכל לחיצה כזו.
function sfOnFileLabelClick(ev, labelEl){
  const chk = labelEl.querySelector('.sfSendFileChk');
  if (chk && chk.disabled){
    ev.preventDefault();
    const who = SF_SEND_RECIPIENT_TYPE === 'broker' ? 'למתווך' : 'לקונה';
    toast(`לא ניתן לשלוח קובץ זה. ${who} אין הסכם סודיות חתום. (${chk.dataset.name})`);
  }
}

function sfOnBuyerChange(){
  const sel = document.getElementById('sfSendBuyer');
  const buyerId = sel.value;
  const note = document.getElementById('sfSendAgreementNote');
  const detailsEl = document.getElementById('sfSendBuyerDetails');
  const checkboxes = Array.from(document.querySelectorAll('.sfSendFileChk'));
  const buyer = buyerId && SF_SEND_BUYERS_CACHE ? SF_SEND_BUYERS_CACHE[buyerId] : null;
  if (!buyer){
    note.textContent = '';
    if (detailsEl) detailsEl.textContent = '';
    checkboxes.forEach(c => { c.disabled = false; c.closest('label').style.opacity = '1'; });
    return;
  }
  if (detailsEl){
    detailsEl.textContent = `📞 ${buyer.phone || 'אין טלפון'} · 📧 ${buyer.email || 'אין אימייל'}`;
  }
  const status = buyer.agreement_status || 'אין הסכם';
  const signed = status === 'יש הסכם חתום';
  if (signed){
    note.innerHTML = '<span style="color:#1f7a45;">✅ הסכם סודיות חתום, ניתן לשלוח חומר מלא</span>';
    checkboxes.forEach(c => { c.disabled = false; c.closest('label').style.opacity = '1'; });
  } else {
    const statusLabel = status === 'נשלח הסכם לחתימה' ? 'הסכם נשלח לחתימה (טרם נחתם)' : 'אין הסכם';
    note.innerHTML = `<span style="color:#b3402c;">🚫 ${esc(statusLabel)} — ניתן לשלוח חומר אנונימי בלבד</span>`;
    checkboxes.forEach(c => {
      const confidential = c.dataset.conf === '2';
      c.disabled = confidential;
      if (confidential) c.checked = false;
      c.closest('label').style.opacity = confidential ? '.45' : '1';
    });
  }
}

// 03.09.2026 (מודול מתווכים, שלב 3): מקבילה מדויקת ל-sfOnBuyerChange, לא
// נוגעת בה. אותה בדיוק לוגיקת חסימת קבצים חסויים לפי agreement_status -
// לפי הנחיה מפורשת ש"ישתמש באותו מנגנון אבטחה והרשאות של קונה ככל שניתן".
// ה-badge "🔵 מתווך" מוצג תמיד ליד השם שנבחר, לפי דרישת הסימון הבולט.
function sfOnBrokerChange(){
  const sel = document.getElementById('sfSendBroker');
  const brokerId = sel.value;
  const note = document.getElementById('sfSendAgreementNote');
  const detailsEl = document.getElementById('sfSendBuyerDetails');
  const checkboxes = Array.from(document.querySelectorAll('.sfSendFileChk'));
  const broker = brokerId && SF_SEND_BROKERS_CACHE ? SF_SEND_BROKERS_CACHE[brokerId] : null;
  if (!broker){
    note.textContent = '';
    if (detailsEl) detailsEl.textContent = '';
    checkboxes.forEach(c => { c.disabled = false; c.closest('label').style.opacity = '1'; });
    return;
  }
  if (detailsEl){
    detailsEl.innerHTML = `<span style="background:#7a3fd1;color:#fff;font-weight:800;font-size:.68rem;padding:2px 8px;border-radius:10px;">🔵 מתווך / סוכן</span> · 📞 ${esc(broker.phone || 'אין טלפון')} · 📧 ${esc(broker.email || 'אין אימייל')}`;
  }
  note.textContent = 'למתווך אפשר להעביר תקציר אנונימי בלבד.';
  checkboxes.forEach(c => {
    c.disabled = c.dataset.conf !== '1' || c.dataset.type !== 'anonymous_summary';
    if (c.disabled) c.checked = false;
    c.closest('label').style.opacity = c.disabled ? '.45' : '1';
  });
}

// 11.10.2026 (Baruch): the real/internal name may appear in the email subject,
// the email body, and the WhatsApp text (both channels send this preview)
// ONLY for the business owner, or for a buyer whose agreement_status is
// exactly «יש הסכם חתום» (the same marker sfOnBuyerChange already uses).
// A broker, a buyer without that status, or a buyer whose status cannot be
// read, gets anonymous_name. Empty anonymous name → «העסק». Never guess.
function sfMessageBizName(biz, recipientType, agreementStatus){
  const anon = (biz && String(biz.anonymous_name || '').trim()) || 'העסק';
  const internal = biz && String(biz.internal_name || '').trim();
  const owner = recipientType === 'owner';
  const buyerSigned = recipientType === 'buyer' && agreementStatus === 'יש הסכם חתום';
  if ((owner || buyerSigned) && internal) return internal;
  return anon;
}

// שלב תצוגה מקדימה (סעיף 5 בהנחיה) - נושא ותוכן ניתנים לעריכה, לפני שנשלח
// בפועל. השליחה בפועל (sfConfirmSend) קוראת רק ל-Edge Function הקשיחה;
// שום קישור/קובץ לא נבחר או נבנה כאן - רק טקסט חופשי לעריכה.
function sfShowSendPreview(bizId, bizName){
  const statusEl = document.getElementById('sfSendStatus');
  const fail = (msg) => {
    toast(msg);
    if (statusEl) statusEl.innerHTML = `<span style="color:#b3402c;">${esc(msg)}</span>`;
  };
  try {
    const recipientType = SF_SEND_RECIPIENT_TYPE === 'broker' ? 'broker' : (SF_SEND_RECIPIENT_TYPE === 'owner' ? 'owner' : 'buyer');
    let recipientId, recipient, recipientLabel;
    if (recipientType === 'broker'){
      const brokerSel = document.getElementById('sfSendBroker');
      recipientId = brokerSel.value;
      if (!recipientId){ fail('יש לבחור מתווך'); return; }
      recipient = SF_SEND_BROKERS_CACHE[recipientId];
      if (!recipient){ fail('פרטי המתווך לא נטענו. סגור ופתח את המסך מחדש.'); return; }
      recipientLabel = '🔵 מתווך / סוכן';
    } else if (recipientType === 'owner'){
      // 05.09.2026 (שליחה לבעל העסק): אין select לבחור ממנו - הנמען הוא
      // תמיד בעל העסק היחיד של ה-bizId הזה. recipientId מוגדר כ-bizId עצמו
      // כדי לשמור על אותה חתימת פונקציה (sfConfirmSend/sfConfirmSendWhatsApp)
      // בלי לשנות אותה - השרת מזהה בעל עסק לפי business_id ולא לפי recipientId נפרד.
      // אימייל חסר לא חוסם את המסך: אפשר עדיין לבחור WhatsApp אם יש טלפון.
      recipientId = bizId;
      recipient = SF_SEND_OWNER_CACHE;
      if (!recipient){ fail('לא נמצאו פרטי בעל עסק שמורים לעסק הזה.'); return; }
      recipientLabel = '🏠 בעל העסק';
    } else {
      const buyerSel = document.getElementById('sfSendBuyer');
      recipientId = buyerSel.value;
      if (!recipientId){ fail('יש לבחור קונה'); return; }
      recipient = SF_SEND_BUYERS_CACHE[recipientId];
      if (!recipient){ fail('פרטי הקונה לא נטענו. סגור ופתח את המסך מחדש.'); return; }
    }

    const selected = Array.from(document.querySelectorAll('.sfSendFileChk:checked'));
    if (!selected.length){ fail('יש לבחור לפחות קובץ אחד מהרשימה למעלה (סמן ✔️ ליד הקובץ)'); return; }
    // 05.09.2026: בעל העסק תמיד "signed" - החלטת עיצוב מפורשת (ראו sfOnOwnerSelect).
    const signed = recipientType === 'owner' ? true : recipient.agreement_status === 'יש הסכם חתום';
    const blockedNow = selected.filter(c => recipientType === 'broker'
      ? c.dataset.conf !== '1' || c.dataset.type !== 'anonymous_summary'
      : !signed && c.dataset.conf === '2');
    if (blockedNow.length){
      // רשת ביטחון בממשק בלבד - השרת יחסום את זה בכל מקרה גם אם זה נעקף
      const who = recipientType === 'broker' ? 'למתווך' : 'לקונה';
      fail(recipientType === 'broker' ? 'אפשר לשלוח למתווך תקציר אנונימי בלבד.'
        : `לא ניתן לשלוח את הקבצים הבאים: ${blockedNow.map(c=>c.dataset.name).join(', ')}. ${who} אין הסכם סודיות חתום.`);
      return;
    }
    if (statusEl) statusEl.textContent = '';

    const recipientName = recipient.full_name || [recipient.first_name, recipient.last_name].filter(Boolean).join(' ') || (recipientType === 'broker' ? 'מתווך' : (recipientType === 'owner' ? 'בעל העסק' : 'קונה'));
    const fileIds = selected.map(c => c.value);
    // bizName above is the staff label (internal name on the card). The text
    // that is actually emailed / opened in WhatsApp uses messageBizName.
    const bizForName = (typeof ALL_BIZ !== 'undefined' ? ALL_BIZ : []).find(b => b && b.id === bizId);
    const messageBizName = sfMessageBizName(bizForName, recipientType, recipient ? recipient.agreement_status : undefined);
    const defaultSubject = `חומרי מכירה${signed ? ' - ' + messageBizName : ' (אנונימי)'}`;
    const defaultBody = `שלום ${recipientName},\n\nמצורפים קישורים להורדת החומרים בנוגע ל${messageBizName} (בתוקף לשבוע):`;
    const phoneOk = sfNormalizePhoneForWa(recipient.phone).valid;
    const emailMissingNote = recipient.email ? '' : `<div style="color:#b3402c;font-weight:700;margin-bottom:8px;">אין כתובת אימייל שמורה. «שלח מייל» לא יישלח עד שתוסיף אימייל בכרטיס. אפשר לבחור WhatsApp אם יש טלפון תקין.</div>`;
    const phoneMissingNote = phoneOk ? '' : `<div style="color:#8a5a00;font-weight:700;margin-bottom:8px;">אין מספר טלפון תקין ל-WhatsApp. אפשר לשלוח במייל אם יש כתובת.</div>`;

    SF_PENDING_SEND = {
      bizId, recipientId, recipientType, fileIds,
      recipient: {
        email: recipient.email || '',
        phone: recipient.phone || '',
        full_name: recipient.full_name || '',
        first_name: recipient.first_name || '',
        last_name: recipient.last_name || '',
        agreement_status: recipient.agreement_status,
        status: recipient.status,
      },
    };

    const body = document.getElementById('sfSendModalBody');
    body.innerHTML = `
      <h3 style="margin:0 0 14px;color:var(--navy);border-right:4px solid var(--gold);padding-right:10px;">📄 תצוגה מקדימה לפני שליחה</h3>
      <div style="background:#f7f5ef;border-radius:8px;padding:10px 12px;margin-bottom:12px;font-size:.85rem;">
        <div><b>${esc(recipientName)}</b> ${recipientType==='broker' ? `<span style="background:#7a3fd1;color:#fff;font-weight:800;font-size:.68rem;padding:2px 8px;border-radius:10px;">${recipientLabel}</span>` : (recipientType==='owner' ? `<span style="background:#1f7a45;color:#fff;font-weight:800;font-size:.68rem;padding:2px 8px;border-radius:10px;">${recipientLabel}</span>` : '')} · ${esc(recipient.email || 'אין אימייל')} · ${esc(recipient.phone || 'אין טלפון')}</div>
        <div style="color:#5a6172;">${esc(bizName)}</div>
      </div>
      ${emailMissingNote}
      ${phoneMissingNote}
      <div style="font-weight:700;font-size:.85rem;color:var(--navy);margin-bottom:6px;">קבצים מצורפים:</div>
      <div style="margin-bottom:12px;font-size:.83rem;">
        ${selected.map(c => `<div>📄 ${esc(c.dataset.name)} <span style="color:#8a93ab;font-size:.75rem;">(${esc(c.dataset.cat)})</span></div>`).join('')}
      </div>
      <div class="field"><label>נושא</label>
        <input type="text" id="sfPreviewSubject" value="${esc(defaultSubject)}">
      </div>
      <div class="field"><label>תוכן ההודעה</label>
        <textarea id="sfPreviewBody" rows="5" style="width:100%;">${esc(defaultBody)}</textarea>
      </div>
      <div style="font-size:.75rem;color:#5a6172;margin-top:8px;">בחר ערוץ: מייל יוצא מהשרת אל כתובת הנמען. WhatsApp פותח צ׳אט במכשיר שלך — צריך ללחוץ «שליחה» שם. בשני הערוצים הקבצים הם קישורי הורדה לשבוע, לא קובץ מצורף. אין כאן שליחה אוטומטית דרך WhatsApp של מטא.</div>
      <div id="sfSendStatus" role="alert" style="font-size:.85rem;min-height:18px;margin-top:6px;"></div>
    <div class="modal-actions" style="display:flex;justify-content:flex-end;gap:10px;margin-top:14px;flex-wrap:wrap;">
      <button type="button" class="btn btn-ghost" onclick="document.getElementById('sfSendOverlay').remove()">ביטול</button>
      <button type="button" class="btn btn-secondary" onclick="sfSend077()">שליחה ב 077</button>
      <button type="button" class="btn btn-secondary" id="sfSendWaBtn" onclick="sfConfirmSendWhatsApp()">📱 שלח בWhatsApp</button>
      <button type="button" class="btn btn-primary" id="sfSendBtn" onclick="sfConfirmSend()">📤 שלח מייל ל${recipientType==='broker' ? 'מתווך' : (recipientType==='owner' ? 'בעל העסק' : 'קונה')}</button>
    </div>`;
  } catch(e){
    console.error('sfShowSendPreview error:', e);
    fail('שגיאה בפתיחת התצוגה המקדימה: ' + ((e && e.message) ? e.message : String(e)));
  }
}

// 03.09.2026: תוקן באג אמיתי שדווח - לחיצה על "שלח מייל לקונה" הייתה יכולה
// להישאר תקועה לצמיתות על "שולח..." בלי שום הודעה, כי ה-await על
// functions.invoke() לא היה מוגבל בזמן: אם הבקשה ברשת נתקעת (ולא רק נכשלת),
// ה-Promise פשוט לא נפתר ולעולם לא מגיע ל-catch. sfWithClientTimeout מבטיח
// שגם אם invoke() עצמו נתקע, הפונקציה כאן תמיד תסתיים תוך 25 שניות עם
// הודעת שגיאה אמיתית - הכפתור לעולם לא יישאר תקוע.
function sfWithClientTimeout(promise, ms, label){
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`הבקשה נתקעה ולא קיבלה תשובה תוך ${Math.round(ms/1000)} שניות (${label}). בדוק את החיבור לאינטרנט ונסה שוב.`)), ms);
    promise.then((v) => { clearTimeout(timer); resolve(v); },
                 (e) => { clearTimeout(timer); reject(e); });
  });
}

// wa.me breaks or drops the message when the URL is too long. Signed file
// links are long, so a long message is copied and the chat opens with a
// short note telling the user to paste.
const SF_WA_URL_LIMIT = 1800;

function sfPlanWhatsAppDelivery(e164, introText, links, english=false){
  const messageText = String(introText || 'שלום,') + '\n\n' + (links || []).map(l => `${l.name}:\n${l.url}`).join('\n\n');
  const fullUrl = `https://wa.me/${e164}?text=${encodeURIComponent(messageText)}`;
  if (fullUrl.length <= SF_WA_URL_LIMIT){
    return {
      mode: 'full', url: fullUrl, copyText: null, messageText,
      toast: 'נפתחה שיחת WhatsApp. לחץ «שליחה» בתוך הוואטסאפ — הקבצים הם קישורי הורדה, לא צירוף.',
      notice: 'נפתחה שיחת WhatsApp עם מספר הנמען, ההודעה וקישורי ההורדה. הקבצים לא מצורפים כקובץ. יש ללחוץ «שליחה» בתוך WhatsApp כדי שההודעה באמת תישלח.',
    };
  }
  const short = english?'Hello, I am sharing the requested documents from BSD.':'שלום, קישורי ההורדה הוכנו. ההודעה ארוכה מדי לקישור של WhatsApp — הדבק אותה כאן (אם לא הועתקה, היא מוצגת במסך השליחה) ואז לחץ שליחה.';
  return {
    mode: 'clipboard',
    url: `https://wa.me/${e164}?text=${encodeURIComponent(short)}`,
    copyText: messageText,
    messageText,
    toast: 'נפתחה שיחת WhatsApp. ההודעה עם קישורי ההורדה הועתקה — הדבק אותה בצ׳אט ולחץ «שליחה».',
    notice: 'וואטסאפ לא מקבל הודעה ארוכה כל כך בתוך הקישור. נפתחה השיחה עם הנמען, וההודעה המלאה עם קישורי ההורדה (בתוקף לשבוע) מוכנה להדבקה. הקבצים עצמם לא מצורפים.',
  };
}

function sfNavigatePreparedWindow(win, url){
  try {
    if (win && !win.closed){
      win.location.href = url;
      return true;
    }
  } catch (_e){}
  try {
    const opened = window.open(url, '_blank', 'noopener');
    return !!(opened && !opened.closed);
  } catch (_e){
    return false;
  }
}

async function sfCopyText(text){
  try {
    if (navigator.clipboard && navigator.clipboard.writeText){
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (_e){}
  return false;
}

function sfTakePendingSend(bizId, recipientId, fileIds, recipientType){
  const pending = SF_PENDING_SEND || null;
  let ids = null;
  if (Array.isArray(fileIds) && fileIds.length) ids = fileIds;
  else if (typeof fileIds === 'string' && fileIds){
    try { const parsed = JSON.parse(fileIds); if (Array.isArray(parsed)) ids = parsed; } catch (_e){}
  }
  const type = recipientType || (pending && pending.recipientType) || 'buyer';
  return {
    bizId: bizId || (pending && pending.bizId) || null,
    recipientId: recipientId || (pending && pending.recipientId) || null,
    fileIds: ids || (pending && pending.fileIds) || [],
    recipientType: type === 'broker' ? 'broker' : (type === 'owner' ? 'owner' : 'buyer'),
    recipient: pending && pending.recipient,
  };
}

function sfResolveRecipient(send){
  if (send.recipient) return send.recipient;
  if (send.recipientType === 'broker') return SF_SEND_BROKERS_CACHE ? SF_SEND_BROKERS_CACHE[send.recipientId] : null;
  if (send.recipientType === 'owner') return SF_SEND_OWNER_CACHE;
  return SF_SEND_BUYERS_CACHE ? SF_SEND_BUYERS_CACHE[send.recipientId] : null;
}

function sfMissingEmailMessage(recipientType){
  if (recipientType === 'broker') return 'למתווך הזה אין כתובת אימייל שמורה - יש להוסיף אחת בכרטיס המתווך קודם';
  if (recipientType === 'owner') return 'לבעל העסק הזה אין כתובת אימייל שמורה - יש להוסיף אחת בכרטיס העסק (לשונית "בעלים ויצירת קשר") קודם';
  return 'לקונה הזה אין כתובת אימייל שמורה - יש להוסיף אחת בכרטיס הקונה קודם';
}

function sfShowSendFeedback(msg, isError){
  if (typeof toast === 'function') toast(msg);
  const statusEl = document.getElementById('sfSendStatus');
  if (statusEl){
    statusEl.setAttribute('role', 'alert');
    statusEl.innerHTML = `<span style="color:${isError ? '#b3402c' : '#1f7a45'};font-weight:700;">${esc(msg)}</span>`;
  }
}

async function sfReadInvokeContext(err){
  if (!err) return null;
  const ctx = err.context;
  if (!ctx) return null;
  if (typeof ctx.json === 'function'){
    try {
      const clone = typeof ctx.clone === 'function' ? ctx.clone() : ctx;
      return await clone.json();
    } catch (_e){
      try { const t = await ctx.text(); return t ? { message: t.slice(0, 400) } : null; } catch (_e2){ return null; }
    }
  }
  if (typeof ctx === 'string'){
    try { return JSON.parse(ctx); } catch (_e){ return { message: ctx.slice(0, 400) }; }
  }
  if (typeof ctx === 'object') return ctx;
  return null;
}

async function sfDescribeInvokeFailure(result, err){
  const chunks = [];
  const push = v => { if (v && typeof v === 'string' && v.trim()) chunks.push(v.trim()); };
  push(result && (result.error || result.message));
  const body = await sfReadInvokeContext(err);
  if (body) push(body.error || body.message || body.msg);
  const status = Number((err && (err.status || err.statusCode)) || (body && body.status) || (err && err.context && err.context.status) || 0);
  const msg = err && err.message ? String(err.message) : '';
  if (status === 401 || /jwt|unauthorized|invalid jwt|לא מחובר/i.test(msg + ' ' + chunks.join(' '))){
    return 'ההתחברות פגה. התחבר מחדש ונסה שוב. שום דבר לא נשלח.';
  }
  if (/Failed to fetch|Failed to send a request to the Edge Function|NetworkError|Load failed|הבקשה נתקעה/i.test(msg)){
    return msg.includes('הבקשה נתקעה') ? msg : 'אין חיבור לשרת. בדוק את האינטרנט ונסה שוב. שום דבר לא נשלח.';
  }
  const hebrew = chunks.find(c => /[\u0590-\u05FF]/.test(c));
  if (hebrew) return hebrew;
  if (chunks.length) return chunks[0];
  if (msg && !/non-2xx/i.test(msg)) return msg;
  return 'השליחה נכשלה בשרת בלי פירוט. שום דבר לא נשלח. בדוק אימייל של הנמען, הסכם חתום לקבצים חסויים, ושמפתח המייל מוגדר.';
}

function sfInvokeEdge(name, invokeBody){
  const call = () => {
    if (window.BSDSession && typeof window.BSDSession.invoke === 'function'){
      return window.BSDSession.invoke(name, { body: invokeBody });
    }
    return window.supabaseClient.functions.invoke(name, { body: invokeBody });
  };
  return sfWithClientTimeout(call(), 25000, name);
}

async function sfConfirmSend(bizId, recipientId, fileIds, recipientType){
  const send = sfTakePendingSend(bizId, recipientId, fileIds, recipientType);
  bizId = send.bizId;
  recipientId = send.recipientId;
  fileIds = send.fileIds;
  recipientType = send.recipientType;
  const btn = document.getElementById('sfSendBtn');
  const statusEl = document.getElementById('sfSendStatus');
  if (!bizId || !recipientId || !fileIds.length){
    sfShowSendFeedback('פרטי השליחה חסרים. סגור את החלון, בחר נמען וקבצים, ונסה שוב. שום דבר לא נשלח.', true);
    return;
  }
  const recipient = sfResolveRecipient(send);
  if (!recipient || !recipient.email){
    sfShowSendFeedback(sfMissingEmailMessage(recipientType), true);
    return;
  }
  if (btn && typeof bsdSetButtonLoading === 'function') bsdSetButtonLoading(btn, true, 'שולח...');
  try {
    const subjectEl = document.getElementById('sfPreviewSubject');
    const bodyEl = document.getElementById('sfPreviewBody');
    if (!subjectEl || !bodyEl) throw new Error('תצוגת השליחה נסגרה. פתח אותה מחדש.');
    const subject = subjectEl.value.trim();
    const introText = bodyEl.value;
    if (!subject) throw new Error('נושא המייל לא יכול להיות ריק');

    if (statusEl) statusEl.textContent = 'שולח מייל...';
    console.log('[sfConfirmSend] קורא ל-send-sale-files-to-buyer', { bizId, recipientId, recipientType, fileIds });
    // כל הבדיקה האמיתית (סטטוס הסכם, רמת סודיות כל קובץ, שליפת האימייל,
    // בניית קישורי ההורדה) מתבצעת בתוך send-sale-files-to-buyer בשרת -
    // לא כאן. הלקוח שולח רק מזהים וטקסט חופשי לעריכה.
    // 03.09.2026 (מודול מתווכים, שלב 3): recipient_type/broker_id נוספו
    // כפרמטרים אופציונליים - כשrecipientType='buyer' (ברירת המחדל, המצב
    // היחיד שהיה קיים קודם) הבקשה זהה לחלוטין למה שנשלח קודם.
    const invokeBody = { business_id: bizId, file_ids: fileIds, subject, intro_text: introText, reply_to: (typeof CURRENT_PROFILE !== 'undefined' && CURRENT_PROFILE && CURRENT_PROFILE.email) || undefined, recipient_type: recipientType };
    // 05.09.2026 (שליחה לבעל העסק): אין buyer_id/broker_id למקרה owner - הזיהוי
    // נעשה ע"י השרת אך ורק לפי business_id (הבעלים היחיד של אותו עסק).
    if (recipientType === 'broker') invokeBody.broker_id = recipientId;
    else if (recipientType !== 'owner') invokeBody.buyer_id = recipientId;
    const { data: sendResult, error: sendErr } = await sfInvokeEdge('send-sale-files-to-buyer', invokeBody);
    console.log('[sfConfirmSend] תשובה התקבלה', { sendResult, sendErr });
    if (sendErr || sendResult?.error || sendResult?.dry_run){
      if (sendResult?.dry_run && !sendErr){
        const configured = sendResult.resend_configured ? 'מפתח המייל מוגדר בשרת.' : 'מפתח המייל חסר בשרת — שליחה אמיתית תיכשל.';
        throw new Error(`בדיקה בלבד: המייל לא נשלח אל ${sendResult.to || 'הנמען'}. ${configured}`);
      }
      throw new Error(await sfDescribeInvokeFailure(sendResult, sendErr));
    }

    // 03.09.2026: תיעוד ההתאמה עצמו קורה בשרת (בתוך send-sale-files-to-buyer,
    // רק אחרי הצלחה אמיתית מ-Resend) - כאן רק מציגים למשתמש את אחת משתי
    // ההודעות המדויקות שנדרשו, לפי match_action שהפונקציה מחזירה. נוסח
    // הקונה נשאר בדיוק כפי שהיה (לא שינוי טקסט קיים); למתווך נוסף נוסח
    // מדויק כפי שנדרש במפורש בהנחיה ("ההתאמה החדשה נוצרה ותועדה" / "השליחה
    // נוספה להתאמה קיימת").
    // 05.09.2026: לבעל העסק אין מושג "התאמה" (matches שייך רק לקונה/מתווך) -
    // השרת מדלג במכוון על תיעוד ה-matches במקרה הזה ומחזיר match_action='skipped'.
    const matchMsg = recipientType === 'owner'
      ? 'הקבצים נשלחו בהצלחה לבעל העסק.'
      : recipientType === 'broker'
      ? (sendResult?.match_action === 'created' ? 'ההתאמה החדשה נוצרה ותועדה.' : sendResult?.match_action === 'updated' ? 'השליחה נוספה להתאמה קיימת.' : 'החומרים נשלחו בהצלחה')
      : (sendResult?.match_action === 'created' ? 'השליחה בוצעה ונוצרה התאמה חדשה.' : sendResult?.match_action === 'updated' ? 'השליחה בוצעה והפעילות נוספה להתאמה הקיימת.' : 'החומרים נשלחו בהצלחה');
    toast(matchMsg);
    const overlay = document.getElementById('sfSendOverlay');
    if (overlay) overlay.remove();
  } catch(e){
    console.error('[sfConfirmSend] שגיאה:', e);
    const msg = (e && e.message) ? e.message : String(e);
    sfShowSendFeedback(msg, true);
  } finally {
    // finally ולא רק בתוך ה-catch: מבטיח שהכפתור תמיד חוזר למצב רגיל,
    // גם אם ייפול חריג לא צפוי שלא נתפס במפורש למעלה.
    if (btn && typeof bsdSetButtonLoading === 'function') bsdSetButtonLoading(btn, false);
  }
}

// 03.09.2026: ערוץ שליחה נוסף - WhatsApp - לצד המייל הקיים, לפי הנחיה
// מפורשת. פונקציה עצמאית לגמרי, לא נוגעת ב-sfConfirmSend/send-sale-files-to-buyer
// (מנגנון המייל שעובד) בשום צורה - אותו קונה/קבצים/טקסט שכבר נבחרו במסך,
// רק ערוץ פתיחה שונה.
//
// נורמליזציית טלפון מקומית (לא תלויה בטעינת js/waSendModule.js בדף
// המארח, כדי שהפונקציה לעולם לא תיפול עם ReferenceError בדף שלא טוען
// את זה) - אותה לוגיקה בדיוק כמו waNormalizePhone הקיים (0->972,
// תמיכה במספר שכבר מתחיל ב-972).
function sfNormalizePhoneForWa(phone){
  if (typeof waNormalizePhone === 'function') return waNormalizePhone(phone);
  if (!phone || !String(phone).trim()) return { valid:false, reason:'missing', e164:null };
  const d = String(phone).replace(/\D/g,'');
  if (!d) return { valid:false, reason:'missing', e164:null };
  if (d.startsWith('972')){
    const rest = d.slice(3);
    return rest.length === 9 ? { valid:true, reason:null, e164:d } : { valid:false, reason:'invalid', e164:null };
  }
  if (d.startsWith('0')){
    return (d.length === 9 || d.length === 10) ? { valid:true, reason:null, e164:'972' + d.slice(1) } : { valid:false, reason:'invalid', e164:null };
  }
  return { valid:false, reason:'invalid', e164:null };
}

// 03.09.2026: תיעוד אוטומטי במרכז ההתאמות - לפי הנחיה מפורשת. פונקציה
// עצמאית חדשה, לא נוגעת בשום קוד קיים - נקראת רק אחרי ששליחה (מייל או
// WhatsApp) כבר הצליחה בפועל. בודקת buyer_id+business_id (לא שמות) כדי
// למנוע כפילות, לפי אותו דפוס שכבר קיים בקוד (למשל confirmAddBuyerToMatch
// ב-businesses.html). אם קיימת התאמה - מעדכנת רק last_action/last_action_at
// (לא נוגעת בסטטוס/הערות/פגישות קיימים). אם לא - יוצרת התאמה חדשה עם
// סטטוס קיים ומתאים ("חומרים מלאים נשלחו"). כשל כאן לעולם לא מוצג
// כשגיאת שליחה - השליחה עצמה כבר הושלמה בהצלחה לפני הקריאה לפונקציה הזו.
async function sfDocumentMatchAfterSend(bizId, recipientId, fileIds, channelLabel, recipientType){
  recipientType = recipientType === 'broker' ? 'broker' : (recipientType === 'owner' ? 'owner' : 'buyer');
  // 05.09.2026 (שליחה לבעל העסק): דילוג מכוון - matches הוא מושג ששייך רק
  // לקונה/מתווך (התאמה בין עסק לצד חיצוני); אין "התאמה" מול בעל העסק עצמו.
  if (recipientType === 'owner') return { action: 'skipped' };
  try {
    const allFiles = sfAllActiveFiles();
    const fileNames = fileIds.map(id => {
      const f = allFiles.find(x => x.id === id);
      return f ? f.file_name : null;
    }).filter(Boolean).join(', ');

    if (recipientType === 'broker'){
      // 03.09.2026 (מודול מתווכים, שלב 3): ענף מקביל לגמרי לענף הקונה
      // למטה - לא נוגע בו. כותב ל-broker_id/counterparty_type='broker'
      // (לא buyer_id), ומתעד גם ב-broker_document_log (מעקב עסקים
      // ומסמכים שהועברו - סעיף 5 בהנחיה הראשונה, אין מקבילה כזו לקונים).
      const broker = SF_SEND_BROKERS_CACHE ? SF_SEND_BROKERS_CACHE[recipientId] : null;
      const brokerName = broker ? (broker.full_name || [broker.first_name, broker.last_name].filter(Boolean).join(' ') || 'מתווך') : 'מתווך';
      const actionText = `נשלחו למתווך ${brokerName} קבצים: ${fileNames} (${channelLabel})`;
      const nowIso = new Date().toISOString();

      const { data: existing, error: findErr } = await window.supabaseClient
        .from('matches').select('id').eq('business_id', bizId).eq('broker_id', recipientId).maybeSingle();
      if (findErr) throw findErr;

      let matchId, action;
      if (existing){
        const { error: updErr } = await window.supabaseClient.from('matches')
          .update({ last_action: actionText, last_action_at: nowIso }).eq('id', existing.id);
        if (updErr) throw updErr;
        matchId = existing.id; action = 'updated';
      } else {
        const { data: newMatch, error: insErr } = await window.supabaseClient.from('matches').insert({
          business_id: bizId, broker_id: recipientId, counterparty_type: 'broker', status: 'תקציר נשלח',
          match_source: `אוטומטי - נשלחו קבצים ב${channelLabel}`,
          last_action: actionText, last_action_at: nowIso,
          created_by: (typeof CURRENT_PROFILE !== 'undefined' && CURRENT_PROFILE ? CURRENT_PROFILE.id : null),
        }).select('id').single();
        if (insErr) throw insErr;
        matchId = newMatch?.id; action = 'created';
      }

      try {
        const channelKey = channelLabel === 'WhatsApp' ? 'whatsapp' : 'email';
        const docLogRows = fileIds.map(id => {
          const f = allFiles.find(x => x.id === id);
          return {
            broker_id: recipientId, business_id: bizId, match_id: matchId || null,
            file_id: id, file_name: f ? f.file_name : null, document_type: f ? (f.document_type || f.category || null) : null,
            channel: channelKey, sent_by: (typeof CURRENT_PROFILE !== 'undefined' && CURRENT_PROFILE ? CURRENT_PROFILE.id : null),
          };
        });
        await window.supabaseClient.from('broker_document_log').insert(docLogRows);
      } catch (logErr) {
        console.error('[sfDocumentMatchAfterSend] כשל בכתיבה ל-broker_document_log (לא חוסם - ההתאמה כבר תועדה):', logErr);
      }

      return { action };
    }

    const buyer = SF_SEND_BUYERS_CACHE ? SF_SEND_BUYERS_CACHE[recipientId] : null;
    const buyerName = buyer ? (buyer.full_name || [buyer.first_name, buyer.last_name].filter(Boolean).join(' ') || 'קונה') : 'קונה';
    const actionText = `נשלחו לקונה ${buyerName} קבצים: ${fileNames} (${channelLabel})`;
    const nowIso = new Date().toISOString();

    const { data: existing, error: findErr } = await window.supabaseClient
      .from('matches').select('id').eq('business_id', bizId).eq('buyer_id', recipientId).maybeSingle();
    if (findErr) throw findErr;

    if (existing){
      const { error: updErr } = await window.supabaseClient.from('matches')
        .update({ last_action: actionText, last_action_at: nowIso }).eq('id', existing.id);
      if (updErr) throw updErr;
      return { action: 'updated' };
    }
    const { error: insErr } = await window.supabaseClient.from('matches').insert({
      business_id: bizId, buyer_id: recipientId, status: 'חומרים מלאים נשלחו',
      match_source: `אוטומטי - נשלחו קבצים ב${channelLabel}`,
      last_action: actionText, last_action_at: nowIso,
      created_by: (typeof CURRENT_PROFILE !== 'undefined' && CURRENT_PROFILE ? CURRENT_PROFILE.id : null),
    });
    if (insErr) throw insErr;
    return { action: 'created' };
  } catch (e) {
    console.error('[sfDocumentMatchAfterSend] שגיאה (לא חוסמת - השליחה כבר בוצעה בהצלחה):', e);
    return { action: 'failed' };
  }
}

async function sfConfirmSendWhatsApp(bizId, recipientId, fileIds, recipientType){
  const send = sfTakePendingSend(bizId, recipientId, fileIds, recipientType);
  bizId = send.bizId;
  recipientId = send.recipientId;
  fileIds = send.fileIds;
  recipientType = send.recipientType;
  const btn = document.getElementById('sfSendWaBtn');
  const statusEl = document.getElementById('sfSendStatus');
  const recipient = sfResolveRecipient(send);
  if (!bizId || !recipientId || !fileIds.length || !recipient){
    sfShowSendFeedback('פרטי השליחה חסרים. סגור את החלון, בחר נמען וקבצים, ונסה שוב. שום צ׳אט לא נפתח.', true);
    return;
  }
  if (recipientType === 'broker' && recipient.status === 'חסום'){
    sfShowSendFeedback('מתווך זה חסום - לא ניתן לשלוח אליו חומרים חדשים', true);
    return;
  }

  // בדיקת טלפון תקין - לפני הכל, לפני פתיחת שום חלון ולפני כל קריאת רשת
  const phoneCheck = sfNormalizePhoneForWa(recipient.phone);
  if (!phoneCheck.valid){
    const who = recipientType === 'broker' ? 'למתווך' : (recipientType === 'owner' ? 'לבעל העסק' : 'לקונה');
    const cardName = recipientType === 'broker' ? 'המתווך' : (recipientType === 'owner' ? 'העסק (לשונית בעלים)' : 'הקונה');
    const msg = phoneCheck.reason === 'missing'
      ? `${who} הזה אין מספר טלפון שמור - יש להוסיף אחד בכרטיס ${cardName} קודם`
      : `מספר הטלפון של ${cardName} אינו תקין ל-WhatsApp - יש לתקן אותו בכרטיס ${cardName}`;
    sfShowSendFeedback(msg, true);
    return;
  }

  // חלון ריק נפתח סינכרונית, בתוך אותו קליק - לפני כל await - כדי לא
  // להיחסם ע"י חוסם פופ-אבים בנייד (אותו באג שכבר נתקל בו ותוקן בעבר
  // באותה מסך בדיוק: חלון WhatsApp אחד ויחיד, נפתח מיד עם הלחיצה).
  const win = window.open('', '_blank');

  if (btn && typeof bsdSetButtonLoading === 'function') bsdSetButtonLoading(btn, true, 'מכין...');
  try {
    const subjectEl = document.getElementById('sfPreviewSubject');
    const bodyEl = document.getElementById('sfPreviewBody');
    const introText = (bodyEl ? bodyEl.value : '') || (subjectEl ? subjectEl.value : '') || 'שלום,';

    console.log('[sfConfirmSendWhatsApp] קורא ל-get-sale-files-signed-links', { bizId, recipientId, recipientType, fileIds });
    const linkBody = { intro_text:introText, business_id: bizId, file_ids: fileIds, recipient_type: recipientType };
    // 05.09.2026: אין buyer_id/broker_id למקרה owner - זהה לטיפול המקביל ב-sfConfirmSend.
    if (recipientType === 'broker') linkBody.broker_id = recipientId;
    else if (recipientType !== 'owner') linkBody.buyer_id = recipientId;
    const { data: linkResult, error: linkErr } = await sfInvokeEdge('get-sale-files-signed-links', linkBody);
    console.log('[sfConfirmSendWhatsApp] תשובה התקבלה', { linkResult, linkErr });
    if (linkErr || linkResult?.error){
      throw new Error(await sfDescribeInvokeFailure(linkResult, linkErr));
    }
    const links = Array.isArray(linkResult?.links) ? linkResult.links : [];
    if (!links.length) throw new Error('לא נמצאו קבצים זמינים לשליחה');

    const serverPhone = sfNormalizePhoneForWa(linkResult && linkResult.buyer_phone);
    const e164 = serverPhone.valid ? serverPhone.e164 : phoneCheck.e164;
    const plan = sfPlanWhatsAppDelivery(e164, linkResult.english?linkResult.intro:introText, links, linkResult.english);
    let copied = false;
    if (plan.copyText) copied = await sfCopyText(plan.copyText);
    const opened = sfNavigatePreparedWindow(win, plan.url);

    const fallback = `<div style="margin-top:8px;"><a href="${esc(plan.url)}" target="_blank" rel="noopener" style="font-weight:700;">פתח את WhatsApp</a></div>`;
    const pasteBox = plan.copyText ? `<textarea readonly rows="6" style="width:100%;margin-top:8px;font-size:.78rem;">${esc(plan.copyText)}</textarea>` : '';
    if (opened && plan.mode === 'full'){
      sfShowSendFeedback(plan.toast, false);
      if (statusEl) statusEl.innerHTML += `<div style="color:#1f7a45;font-weight:400;margin-top:4px;">${esc(plan.notice)}</div>`;
    } else if (opened && copied){
      sfShowSendFeedback(plan.toast, false);
      if (statusEl) statusEl.innerHTML += `<div style="color:#1f7a45;font-weight:400;margin-top:4px;">${esc(plan.notice)}</div>${pasteBox}`;
    } else if (opened){
      sfShowSendFeedback('נפתחה שיחת WhatsApp, אבל ההעתקה נכשלה. העתק את ההודעה מהתיבה למטה, הדבק בצ׳אט ולחץ «שליחה».', true);
      if (statusEl) statusEl.innerHTML += pasteBox;
    } else {
      try { if (win && !win.closed) win.close(); } catch (_e){}
      sfShowSendFeedback('הדפדפן חסם את חלון הוואטסאפ. לחץ על «פתח את WhatsApp» במסך הזה. שום הודעה לא נשלחה עד שתלחץ שליחה בתוך WhatsApp.', true);
      if (statusEl) statusEl.innerHTML += fallback + pasteBox;
    }

    // תיעוד רק אם חלון הוואטסאפ באמת נפתח. חסימת חלון אינה שליחה.
    if (recipientType !== 'owner' && opened){
      sfDocumentMatchAfterSend(bizId, recipientId, fileIds, 'WhatsApp', recipientType).then((matchResult) => {
        if (recipientType === 'broker'){
          if (matchResult.action === 'created') toast('ההתאמה החדשה נוצרה ותועדה.');
          else if (matchResult.action === 'updated') toast('השליחה נוספה להתאמה קיימת.');
        } else {
          if (matchResult.action === 'created') toast('השליחה בוצעה ונוצרה התאמה חדשה.');
          else if (matchResult.action === 'updated') toast('השליחה בוצעה והפעילות נוספה להתאמה הקיימת.');
        }
      });
    }
  } catch(e){
    console.error('[sfConfirmSendWhatsApp] שגיאה:', e);
    const msg = (e && e.message) ? e.message : String(e);
    if (win && !win.closed){ try { win.close(); } catch(_e){} }
    sfShowSendFeedback(msg, true);
  } finally {
    if (btn && typeof bsdSetButtonLoading === 'function') bsdSetButtonLoading(btn, false);
  }
}

// ---------------------------------------------------------------
// שמירת PDF שנוצר אוטומטית ע"י מודול התקצירים (26.08.2026) - קטגוריה
// קיימת (exec_summary/"תקציר מנהלים"), בלי קטגוריה חדשה. גרסה חדשה בכל
// הפקה, אף פעם לא דורס קובץ קודם. מספר הגרסה מוקצה אטומית דרך
// allocate_sale_file_version() כדי שלא ייווצר מרוץ בין שתי הפקות
// מקבילות לאותו סוג מסמך.
// documentType: 'short_summary' | 'internal_full_summary'
// ---------------------------------------------------------------
// 05.10.2026: opts.pathTag (אופציונלי) - טביעת אצבע של הטקסט שממנו נבנה ה-PDF,
// נשמרת בסוף הנתיב (_h<tag>.pdf) כדי לדעת בוודאות אם ה-PDF תואם לתקציר הנוכחי.
// מחזיר גם את מזהה הרשומה החדשה (id) כדי שאפשר יהיה להצביע עליה מה-VIP.

const SF_FILE_LABELS = {
  anonymous_summary: 'תקציר אנונימי',
  internal_full_summary: 'פרופיל עסק', // 14.12.2026 (ברוך): «פרופיל עסק» מחליף את «תקציר מלא»
  market_research: 'חקר שוק',
  valuation: 'ניתוח כלכלי והערכת שווי',
  economic_analysis: 'ניתוח כלכלי והערכת שווי',
};
const SF_HEB_MONTHS = ['ינואר','פברואר','מרץ','אפריל','מאי','יוני','יולי','אוגוסט','ספטמבר','אוקטובר','נובמבר','דצמבר'];
function sfHebDateNow(){
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', year: 'numeric' }).formatToParts(new Date());
  const g = t => Number((parts.find(x => x.type === t) || {}).value || 0);
  return `${g('day')} ${SF_HEB_MONTHS[g('month')-1]} ${g('year')}`;
}
function sfSafeBusinessName(name){
  return String(name || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
}
async function sfGeneratedDisplayName(bizId, documentType, humanLabel, versionNum, opts){
  const label = SF_FILE_LABELS[documentType];
  if (!label) return `${humanLabel} - גרסה ${versionNum}.pdf`;
  let businessNumber = opts && opts.businessNumber;
  let businessName = opts && opts.businessName;
  if ((!businessNumber || !businessName) && bizId && window.supabaseClient){
    try {
      const { data } = await window.supabaseClient.from('businesses').select('business_number, internal_name').eq('id', bizId).maybeSingle();
      if (data){
        businessNumber = businessNumber || data.business_number || '';
        businessName = businessName || data.internal_name || '';
      }
    } catch (_e) { /* ממשיכים עם מה שיש */ }
  }
  const num = businessNumber || 'ללא-מספר';
  let base;
  if (documentType === 'anonymous_summary') base = `${label} – ${num}`;
  else {
    const safe = sfSafeBusinessName(businessName);
    base = `${label} – ${num}` + (safe ? ` – ${safe}` : '') + ` – ${sfHebDateNow()}`;
  }
  if (Number(versionNum) >= 2) base += ` גרסה ${versionNum}`;
  return `${base}.pdf`;
}

async function saveAutoGeneratedSummaryPdf(bizId, documentType, blob, humanLabel, opts){
  const { data: existing, error: findErr } = await window.supabaseClient
    .from('business_sale_files')
    .select('version_group_id')
    .eq('business_id', bizId)
    .eq('document_type', documentType)
    .eq('status', 'active')
    .order('version_number', { ascending: false })
    .limit(1);
  if (findErr) throw new Error('שגיאה באיתור גרסה קודמת: ' + findErr.message);

  const groupId = (existing && existing[0] && existing[0].version_group_id) || crypto.randomUUID();

  const { data: versionNum, error: verErr } = await window.supabaseClient.rpc('allocate_sale_file_version', { p_group_id: groupId });
  if (verErr) throw new Error('שגיאה בהקצאת מספר גרסה: ' + verErr.message);

  const fileName = await sfGeneratedDisplayName(bizId, documentType, humanLabel, versionNum, opts);
  const tag = opts && /^[0-9a-f]{8,64}$/i.test(String(opts.pathTag || '')) ? `_h${String(opts.pathTag).toLowerCase()}` : '';
  const path = `${bizId}/sale-file/exec_summary/${Date.now()}_v${versionNum}${tag}.pdf`;

  const { error: upErr } = await window.supabaseClient.storage.from(SALE_FILE_BUCKET).upload(path, blob, { contentType: 'application/pdf', upsert: false });
  if (upErr) throw new Error('שגיאה בהעלאת הקובץ: ' + upErr.message);

  const { error: dbErr } = await window.supabaseClient.from('business_sale_files').insert({
    business_id: bizId,
    category: 'exec_summary',
    file_name: fileName,
    storage_path: path,
    file_type: 'application/pdf',
    file_size: blob.size,
    // תקציר אנונימי הוא המסמך היחיד שמותר לפרסום ללקוחות VIP ולכן
    // נשמר ברמת סודיות 1. כל שאר התקצירים נשארים פנימיים ברמה 2.
    confidentiality_level: documentType === 'anonymous_summary' ? 1 : 2,
    // CURRENT_PROFILE מוגדר ב-let ולכן אינו window.CURRENT_PROFILE - בלי זה נשמר תמיד null.
    uploaded_by: (typeof CURRENT_PROFILE !== 'undefined' && CURRENT_PROFILE ? CURRENT_PROFILE.id : (window.CURRENT_PROFILE ? window.CURRENT_PROFILE.id : null)),
    source: 'auto_generated',
    document_type: documentType,
    version_number: versionNum,
    version_group_id: groupId,
  });
  if (dbErr) throw new Error('שגיאה בשמירת רשומת הקובץ: ' + dbErr.message);

  await sfLogAudit(bizId, 'generate_summary_pdf', { document_type: documentType, version_number: versionNum, path_tag: (opts && opts.pathTag) || null });
  let id = null;
  try {
    const { data: rows } = await window.supabaseClient.from('business_sale_files').select('id').eq('storage_path', path).limit(1);
    id = rows && rows[0] ? rows[0].id : null;
  } catch (_e){}
  return { versionNum, path, fileName, id };
}

async function sfSend077(){
 const {bizId,recipientId,fileIds,recipientType}=sfTakePendingSend();
 if(!bizId||!recipientId||!fileIds.length)return alert('יש לבחור קבצים ונמען');
 const table=recipientType==='owner'?'businesses':recipientType==='broker'?'brokers':'leads';
 const id=table==='businesses'?bizId:recipientId;
 const pending=SF_PENDING_SEND;
 if(await window.BSDWhatsApp.sendPackage({table,id},'sale',{business_id:bizId,file_ids:[...fileIds]})&&pending===SF_PENDING_SEND){
  if(recipientType!=='owner')await sfDocumentMatchAfterSend(bizId,recipientId,fileIds,'WhatsApp 077',recipientType);
 }
}

